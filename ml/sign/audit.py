"""Dataset audit utility for LinguaBridge Sign Translator (SLICE M1).

Inspects zipped or extracted datasets, detects modality and label source,
checks corruption, exact duplicates, perceptual near-duplicates, signer IDs,
runs MediaPipe HandLandmarker with web-app-equivalent settings, reports ASL J/Z
representation, proposes modeling/split decisions, and saves JSON + Markdown reports.
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
import hashlib
import json
import os
from pathlib import Path
import random
import re
import shutil
import statistics
from typing import Any, Callable, Iterable, Sequence
import zipfile

import cv2
import numpy as np
from PIL import Image, ImageOps

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".webp", ".tif", ".tiff"}
VIDEO_EXTS = {".mp4", ".avi", ".mov", ".mkv", ".webm", ".m4v"}
CSV_EXTS = {".csv", ".tsv", ".parquet"}
IGNORED_DIR_NAMES = {"__macosx", ".ipynb_checkpoints", ".git", ".ds_store"}
IGNORED_FILE_NAMES = {".ds_store", "thumbs.db", ".gitkeep"}

# Exact equivalent of frontend/src/features/sign/handTracker.ts
MEDIAPIPE_WEB_APP_SETTINGS: dict[str, Any] = {
    "model_file": "frontend/public/mediapipe/hand_landmarker.task",
    "num_hands": 2,
    "min_hand_detection_confidence": 0.5,
    "min_hand_presence_confidence": 0.5,
    "min_tracking_confidence": 0.5,
    "running_mode_static": "IMAGE",
    "running_mode_video": "VIDEO",
}

SIGNER_EXPLICIT_RE = re.compile(
    r"(?:^|[_\-/\\])(signer|subject|subj|person|participant|user|actor)[_-]?(\d{1,4})(?:[_\-.\s]|$)",
    re.IGNORECASE,
)
SIGNER_SHORT_RE = re.compile(
    r"(?:^|[_\-/\\])(s|p|u)(\d{1,3})(?:[_\-.]|$)",
    re.IGNORECASE,
)
HAND_PREFIX_RE = re.compile(r"^(hand\d+)[_\-]", re.IGNORECASE)

# Five non-overlapping bit bands summing to 64 bits: pigeonhole guarantee for Hamming <= 4
_DHASH_BAND_SHIFTS_MASKS: tuple[tuple[int, int], ...] = (
    (0, (1 << 13) - 1),
    (13, (1 << 13) - 1),
    (26, (1 << 13) - 1),
    (39, (1 << 13) - 1),
    (52, (1 << 12) - 1),
)


@dataclass(frozen=True)
class SampleRecord:
    path: Path
    relative_path: str
    label: str
    modality: str


@dataclass(frozen=True)
class DatasetScan:
    dataset_root: Path
    modality: str
    label_source: str
    records: list[SampleRecord]
    file_type_counts: dict[str, int]
    class_counts: dict[str, int]


def natural_sort_key(value: str) -> list[Any]:
    return [int(part) if part.isdigit() else part.lower() for part in re.split(r"(\d+)", value)]


def _percentile_median(values: Sequence[float | int]) -> float:
    if not values:
        return 0.0
    return float(statistics.median(values))


def _zip_signature(zips: Sequence[Path]) -> list[dict[str, Any]]:
    return [
        {"name": z.name, "size": z.stat().st_size, "mtime_ns": z.stat().st_mtime_ns}
        for z in sorted(zips)
    ]


def prepare_dataset_dir(source_dir: Path, extract_root: Path | None = None) -> tuple[Path, list[str]]:
    """Extracts zips in `source_dir` into fast local `extract_root` if needed, then resolves dataset root."""
    source_dir = Path(source_dir)
    if not source_dir.exists():
        raise FileNotFoundError(f"Dataset path does not exist: {source_dir}")

    zips = sorted(source_dir.glob("*.zip"))
    extracted_zips: list[str] = []
    if zips:
        target = Path(extract_root) if extract_root is not None else source_dir / "_extracted"
        target.mkdir(parents=True, exist_ok=True)
        manifest_path = target / ".extract_manifest.json"
        sig = _zip_signature(zips)
        cached_sig: list[dict[str, Any]] | None = None
        if manifest_path.exists():
            try:
                cached_sig = json.loads(manifest_path.read_text(encoding="utf-8"))
            except Exception:
                cached_sig = None

        if cached_sig != sig:
            if manifest_path.exists() and extract_root is not None:
                shutil.rmtree(target, ignore_errors=True)
                target.mkdir(parents=True, exist_ok=True)
            for zpath in zips:
                with zipfile.ZipFile(zpath, "r") as zf:
                    zf.extractall(target)
                extracted_zips.append(zpath.name)
            manifest_path.write_text(json.dumps(sig, indent=2), encoding="utf-8")
        else:
            extracted_zips = [z.name for z in zips]
        raw_root = target
    else:
        raw_root = source_dir

    return resolve_dataset_root(raw_root), extracted_zips


def _visible_children(directory: Path) -> tuple[list[Path], list[Path]]:
    dirs: list[Path] = []
    files: list[Path] = []
    for entry in sorted(directory.iterdir(), key=lambda p: p.name.lower()):
        if entry.name.startswith(".") or entry.name.lower() in IGNORED_DIR_NAMES:
            continue
        if entry.is_dir():
            dirs.append(entry)
        elif entry.is_file() and entry.name.lower() not in IGNORED_FILE_NAMES:
            files.append(entry)
    return dirs, files


def _dir_has_direct_media(directory: Path) -> bool:
    for entry in directory.iterdir():
        if entry.is_file() and entry.suffix.lower() in (IMAGE_EXTS | VIDEO_EXTS):
            return True
    return False


def resolve_dataset_root(root: Path) -> Path:
    """Unwraps single wrapper directories (common in Kaggle zips) down to the class/CSV root."""
    current = Path(root)
    for _ in range(5):
        dirs, files = _visible_children(current)
        media_files = [f for f in files if f.suffix.lower() in (IMAGE_EXTS | VIDEO_EXTS)]
        csv_files = [f for f in files if f.suffix.lower() in CSV_EXTS]
        if csv_files and not dirs:
            return current
        if len(dirs) == 1 and not media_files:
            current = dirs[0]
            continue
        # Some Kaggle zips contain a single class-containing subfolder alongside readme/csv
        if len(dirs) == 1 and not _dir_has_direct_media(current):
            current = dirs[0]
            continue
        # Unwrap nested duplicate folder (e.g. asl_dataset/ containing 0..z AND asl_dataset/)
        if len(dirs) > 1:
            child_names = {d.name.lower() for d in dirs}
            if current.name.lower() in child_names and len(dirs) > 2:
                break
        break
    return current


def _detect_csv_labels(csv_path: Path) -> tuple[list[SampleRecord], str]:
    import csv

    with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if not reader.fieldnames:
            return [], "unknown"
        lower_map = {col.lower().strip(): col for col in reader.fieldnames}
        label_col = next(
            (lower_map[c] for c in ("label", "class", "sign", "gesture", "target") if c in lower_map),
            None,
        )
        path_col = next(
            (lower_map[c] for c in ("path", "file", "filename", "image", "video") if c in lower_map),
            None,
        )
        if not label_col:
            return [], "unknown"

        records: list[SampleRecord] = []
        base_dir = csv_path.parent
        for idx, row in enumerate(reader):
            lbl = (row.get(label_col) or "").strip()
            if not lbl:
                continue
            if path_col and row.get(path_col):
                rel = row[path_col].strip()
                p = base_dir / rel
                ext = p.suffix.lower()
                mod = "videos" if ext in VIDEO_EXTS else ("images" if ext in IMAGE_EXTS else "landmark_csv")
                records.append(SampleRecord(path=p, relative_path=rel, label=lbl, modality=mod))
            else:
                records.append(
                    SampleRecord(
                        path=csv_path,
                        relative_path=f"{csv_path.name}#row={idx}",
                        label=lbl,
                        modality="landmark_csv",
                    )
                )
        return records, f"csv ({csv_path.name}:{label_col})"


def scan_dataset(dataset_root: Path) -> DatasetScan:
    """Walks dataset folders and determines modality, label source, and per-class distribution."""
    dataset_root = Path(dataset_root)
    type_counts: Counter[str] = Counter()
    image_records: list[SampleRecord] = []
    video_records: list[SampleRecord] = []
    csv_paths: list[Path] = []

    for dirpath, dirnames, filenames in os.walk(dataset_root):
        dirnames[:] = sorted(
            d for d in dirnames if not d.startswith(".") and d.lower() not in IGNORED_DIR_NAMES
        )
        current_dir = Path(dirpath)
        for fname in sorted(filenames):
            if fname.startswith(".") or fname.lower() in IGNORED_FILE_NAMES:
                continue
            fpath = current_dir / fname
            ext = fpath.suffix.lower()
            rel = str(fpath.relative_to(dataset_root)).replace("\\", "/")

            if ext in IMAGE_EXTS:
                type_counts["images"] += 1
                label = fpath.parent.name if fpath.parent != dataset_root else "unlabeled"
                # Handle Kaggle edge case: nested duplicate directory (e.g. asl_dataset/asl_dataset/a/1.jpg)
                parts = Path(rel).parts
                if len(parts) >= 2 and parts[0].lower() == dataset_root.name.lower():
                    label = parts[-2]
                image_records.append(SampleRecord(path=fpath, relative_path=rel, label=label, modality="images"))
            elif ext in VIDEO_EXTS:
                type_counts["videos"] += 1
                label = fpath.parent.name if fpath.parent != dataset_root else "unlabeled"
                video_records.append(SampleRecord(path=fpath, relative_path=rel, label=label, modality="videos"))
            elif ext in CSV_EXTS:
                type_counts["csv"] += 1
                csv_paths.append(fpath)
            else:
                type_counts[f"other:{ext or 'noext'}"] += 1

    if image_records and len(image_records) >= len(video_records):
        modality = "images"
        records = image_records
        label_source = "folder_names"
    elif video_records:
        modality = "videos"
        records = video_records
        label_source = "folder_names"
    elif csv_paths:
        csv_records, csv_src = _detect_csv_labels(csv_paths[0])
        modality = csv_records[0].modality if csv_records else "landmark_csv"
        records = csv_records
        label_source = csv_src
    else:
        modality = "unknown"
        records = []
        label_source = "unknown"

    # Check if folder_names ended up 'unlabeled' while a CSV annotation file sits alongside
    if label_source == "folder_names" and records and all(r.label == "unlabeled" for r in records) and csv_paths:
        csv_records, csv_src = _detect_csv_labels(csv_paths[0])
        if csv_records:
            records = csv_records
            label_source = csv_src

    counts = Counter(r.label for r in records)
    sorted_counts = {k: counts[k] for k in sorted(counts, key=natural_sort_key)}

    return DatasetScan(
        dataset_root=dataset_root,
        modality=modality,
        label_source=label_source,
        records=records,
        file_type_counts=dict(type_counts),
        class_counts=sorted_counts,
    )


def _compute_dhash64(rgb_img: Image.Image) -> int:
    gray = rgb_img.convert("L").resize((9, 8), Image.Resampling.BILINEAR)
    arr = np.asarray(gray, dtype=np.int16)
    diff = arr[:, 1:] > arr[:, :-1]
    bits = diff.reshape(-1)
    value = 0
    for idx, bit in enumerate(bits):
        if bit:
            value |= 1 << idx
    return int(value)


def _inspect_single_image(record: SampleRecord) -> dict[str, Any]:
    try:
        raw_bytes = record.path.read_bytes()
        sha256 = hashlib.sha256(raw_bytes).hexdigest()
        with Image.open(record.path) as img:
            img_upright = ImageOps.exif_transpose(img)
            width, height = img_upright.size
            mode = img_upright.mode
            rgb = img_upright.convert("RGB")
            dhash64 = _compute_dhash64(rgb)
        return {
            "ok": True,
            "record": record,
            "width": int(width),
            "height": int(height),
            "mode": str(mode),
            "sha256": sha256,
            "dhash64": dhash64,
        }
    except Exception as exc:
        return {
            "ok": False,
            "record": record,
            "error": f"{type(exc).__name__}: {exc}",
        }


def _inspect_single_video(record: SampleRecord) -> dict[str, Any]:
    cap = cv2.VideoCapture(str(record.path))
    try:
        if not cap.isOpened():
            return {"ok": False, "record": record, "error": "VideoCapture failed to open"}
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        ok_read, _ = cap.read()
        if not ok_read or width <= 0 or height <= 0:
            return {"ok": False, "record": record, "error": "Could not decode first frame"}
        duration = (frame_count / fps) if fps > 0 and frame_count > 0 else 0.0
        hasher = hashlib.sha256()
        with record.path.open("rb") as f:
            for chunk in iter(lambda: f.read(1 << 20), b""):
                hasher.update(chunk)
        return {
            "ok": True,
            "record": record,
            "width": width,
            "height": height,
            "fps": round(fps, 3),
            "frame_count": frame_count,
            "duration_sec": round(duration, 3),
            "sha256": hasher.hexdigest(),
        }
    finally:
        cap.release()


class _UnionFind:
    def __init__(self, n: int) -> None:
        self.parent = list(range(n))

    def find(self, x: int) -> int:
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def union(self, a: int, b: int) -> bool:
        ra, rb = self.find(a), self.find(b)
        if ra == rb:
            return False
        if ra < rb:
            self.parent[rb] = ra
        else:
            self.parent[ra] = rb
        return True


def _analyze_duplicates_and_clusters(
    valid_items: Sequence[dict[str, Any]],
    near_dup_max_hamming: int = 4,
) -> dict[str, Any]:
    """Computes exact SHA-256 duplicates and 64-bit dHash near-duplicate clusters."""
    sha_groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for item in valid_items:
        sha_groups[item["sha256"]].append(item)

    exact_clusters = [g for g in sha_groups.values() if len(g) > 1]
    exact_extra_files = sum(len(g) - 1 for g in exact_clusters)
    cross_class_exact = [
        {
            "sha256_prefix": g[0]["sha256"][:12],
            "classes": sorted({x["record"].label for x in g}, key=natural_sort_key),
            "sample_paths": [x["record"].relative_path for x in g[:4]],
        }
        for g in exact_clusters
        if len({x["record"].label for x in g}) > 1
    ]

    result: dict[str, Any] = {
        "exact_duplicate_clusters": len(exact_clusters),
        "exact_duplicate_extra_files": exact_extra_files,
        "cross_class_exact_duplicates": len(cross_class_exact),
        "cross_class_exact_examples": cross_class_exact[:10],
        "near_duplicate_method": f"64-bit dHash, Hamming <= {near_dup_max_hamming}",
        "near_duplicate_clusters": 0,
        "images_in_near_duplicate_clusters": 0,
        "near_duplicate_only_clusters": 0,
        "cross_class_near_duplicates": 0,
        "largest_cluster_size": max((len(g) for g in exact_clusters), default=1),
        "cross_class_near_examples": [],
    }

    has_dhash = bool(valid_items and "dhash64" in valid_items[0])
    if not has_dhash or len(valid_items) < 2:
        return result

    # Group by identical dHash64 first so exact perceptual matches merge in O(N)
    dhash_to_indices: dict[int, list[int]] = defaultdict(list)
    for idx, item in enumerate(valid_items):
        dhash_to_indices[item["dhash64"]].append(idx)

    n = len(valid_items)
    uf = _UnionFind(n)
    unique_hashes: list[int] = list(dhash_to_indices.keys())

    for hash_val, indices in dhash_to_indices.items():
        first_idx = indices[0]
        for other_idx in indices[1:]:
            uf.union(first_idx, other_idx)

    # Multi-index hash over unique dHash64 values (exact recall for Hamming <= 4)
    if near_dup_max_hamming > 0 and len(unique_hashes) > 1:
        band_tables: list[dict[int, list[int]]] = [defaultdict(list) for _ in _DHASH_BAND_SHIFTS_MASKS]
        for uid, hval in enumerate(unique_hashes):
            for band_idx, (shift, mask) in enumerate(_DHASH_BAND_SHIFTS_MASKS):
                band_tables[band_idx][(hval >> shift) & mask].append(uid)

        # Canonical representative index in valid_items for each unique hash
        rep_idx = [dhash_to_indices[h][0] for h in unique_hashes]
        for uid, hval in enumerate(unique_hashes):
            ri = rep_idx[uid]
            candidate_uids: set[int] = set()
            for band_idx, (shift, mask) in enumerate(_DHASH_BAND_SHIFTS_MASKS):
                for other_uid in band_tables[band_idx][(hval >> shift) & mask]:
                    if other_uid > uid:
                        candidate_uids.add(other_uid)
            for other_uid in candidate_uids:
                rj = rep_idx[other_uid]
                if uf.find(ri) == uf.find(rj):
                    continue
                if (hval ^ unique_hashes[other_uid]).bit_count() <= near_dup_max_hamming:
                    uf.union(ri, rj)

    clusters_by_root: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for idx, item in enumerate(valid_items):
        clusters_by_root[uf.find(idx)].append(item)

    multi_clusters = [c for c in clusters_by_root.values() if len(c) > 1]
    near_only_clusters = [c for c in multi_clusters if len({x["sha256"] for x in c}) > 1]
    cross_class_near = [
        {
            "cluster_size": len(c),
            "classes": sorted({x["record"].label for x in c}, key=natural_sort_key),
            "sample_paths": [x["record"].relative_path for x in c[:4]],
        }
        for c in near_only_clusters
        if len({x["record"].label for x in c}) > 1
    ]

    result.update(
        {
            "near_duplicate_clusters": len(multi_clusters),
            "images_in_near_duplicate_clusters": sum(len(c) for c in multi_clusters),
            "near_duplicate_only_clusters": len(near_only_clusters),
            "cross_class_near_duplicates": len(cross_class_near),
            "largest_cluster_size": max((len(c) for c in multi_clusters), default=1),
            "cross_class_near_examples": sorted(
                cross_class_near, key=lambda x: x["cluster_size"], reverse=True
            )[:10],
        }
    )
    return result


def inspect_media_files(
    scan: DatasetScan,
    near_dup_max_hamming: int = 4,
    max_workers: int = 8,
) -> tuple[dict[str, Any], list[dict[str, Any]], dict[str, Any]]:
    """Checks readability/corruption, resolutions (or video fps/duration), and duplicate clusters."""
    if scan.modality == "images":
        worker_fn: Callable[[SampleRecord], dict[str, Any]] = _inspect_single_image
    elif scan.modality == "videos":
        worker_fn = _inspect_single_video
    else:
        return (
            {
                "checked_files": len(scan.records),
                "corrupted_count": 0,
                "corrupted_samples": [],
            },
            [{"ok": True, "record": r, "sha256": ""} for r in scan.records],
            {
                "exact_duplicate_clusters": 0,
                "exact_duplicate_extra_files": 0,
                "cross_class_exact_duplicates": 0,
                "near_duplicate_method": "N/A",
                "near_duplicate_clusters": 0,
                "images_in_near_duplicate_clusters": 0,
                "near_duplicate_only_clusters": 0,
                "cross_class_near_duplicates": 0,
                "largest_cluster_size": 1,
            },
        )

    workers = max(1, min(max_workers, os.cpu_count() or 4))
    if workers == 1 or len(scan.records) < 32:
        results = [worker_fn(r) for r in scan.records]
    else:
        with ThreadPoolExecutor(max_workers=workers) as pool:
            results = list(pool.map(worker_fn, scan.records))

    valid_items = [r for r in results if r["ok"]]
    corrupted = [r for r in results if not r["ok"]]

    if scan.modality == "images":
        res_counts = Counter(f"{r['width']}x{r['height']}" for r in valid_items)
        widths = [r["width"] for r in valid_items]
        heights = [r["height"] for r in valid_items]
        modes = Counter(r["mode"] for r in valid_items)
        media_stats: dict[str, Any] = {
            "checked_files": len(results),
            "valid_files": len(valid_items),
            "corrupted_count": len(corrupted),
            "corrupted_samples": [
                {"path": c["record"].relative_path, "error": c["error"]} for c in corrupted[:20]
            ],
            "unique_resolutions_count": len(res_counts),
            "top_resolutions": [{"resolution": k, "count": v} for k, v in res_counts.most_common(8)],
            "width_range": [min(widths), max(widths)] if widths else None,
            "height_range": [min(heights), max(heights)] if heights else None,
            "image_modes": dict(modes),
        }
    else:
        res_counts = Counter(f"{r['width']}x{r['height']}" for r in valid_items)
        fps_vals = [r["fps"] for r in valid_items if r["fps"] > 0]
        dur_vals = [r["duration_sec"] for r in valid_items if r["duration_sec"] > 0]
        frame_vals = [r["frame_count"] for r in valid_items if r["frame_count"] > 0]
        media_stats = {
            "checked_files": len(results),
            "valid_files": len(valid_items),
            "corrupted_count": len(corrupted),
            "corrupted_samples": [
                {"path": c["record"].relative_path, "error": c["error"]} for c in corrupted[:20]
            ],
            "top_resolutions": [{"resolution": k, "count": v} for k, v in res_counts.most_common(8)],
            "fps_summary": {
                "min": min(fps_vals) if fps_vals else 0.0,
                "median": round(_percentile_median(fps_vals), 2),
                "max": max(fps_vals) if fps_vals else 0.0,
            },
            "duration_sec_summary": {
                "min": min(dur_vals) if dur_vals else 0.0,
                "median": round(_percentile_median(dur_vals), 2),
                "max": max(dur_vals) if dur_vals else 0.0,
            },
            "frame_count_median": int(round(_percentile_median(frame_vals))) if frame_vals else 0,
        }

    dup_stats = _analyze_duplicates_and_clusters(valid_items, near_dup_max_hamming=near_dup_max_hamming)
    return media_stats, valid_items, dup_stats


def inspect_signer_ids(records: Sequence[SampleRecord]) -> dict[str, Any]:
    """Detects explicit or hinted signer/subject IDs in paths/filenames; states clearly if unknown."""
    explicit_ids: set[str] = set()
    short_ids: set[str] = set()
    hand_prefix_classes: dict[str, set[str]] = defaultdict(set)

    for rec in records:
        m = SIGNER_EXPLICIT_RE.search(rec.relative_path)
        if m:
            explicit_ids.add(f"{m.group(1).lower()}_{m.group(2)}")
            continue
        m_short = SIGNER_SHORT_RE.search(rec.path.stem)
        if m_short:
            short_ids.add(f"{m_short.group(1).lower()}_{m_short.group(2)}")
        m_hand = HAND_PREFIX_RE.match(rec.path.stem)
        if m_hand:
            hand_prefix_classes[m_hand.group(1).lower()].add(rec.label)

    # A token like hand1..hand5 spanning >= 5 classes strongly hints at captured hands/signers
    multi_class_hand_tokens = sorted(
        tok for tok, lbls in hand_prefix_classes.items() if len(lbls) >= 5
    )

    sample_filenames = [r.relative_path for r in records[:10]]
    if len(explicit_ids) >= 2:
        return {
            "status": "detected",
            "signer_count": len(explicit_ids),
            "signers_preview": sorted(explicit_ids, key=natural_sort_key)[:20],
            "note": f"Detected {len(explicit_ids)} explicit signer/subject IDs from paths/filenames.",
            "sample_filenames": sample_filenames,
        }
    if multi_class_hand_tokens:
        return {
            "status": "hinted_prefix",
            "signer_count": len(multi_class_hand_tokens),
            "signers_preview": multi_class_hand_tokens[:20],
            "note": (
                "No explicit signer metadata; filename prefixes "
                f"({', '.join(multi_class_hand_tokens[:10])}) appear across >=5 classes and may "
                "reflect distinct hands/signers (verify visually before treating as true signer IDs)."
            ),
            "sample_filenames": sample_filenames,
        }
    if len(short_ids) >= 2 and len(short_ids) <= max(50, len(records) // 5):
        return {
            "status": "ambiguous_prefix",
            "signer_count": len(short_ids),
            "signers_preview": sorted(short_ids, key=natural_sort_key)[:15],
            "note": "Short prefix tokens found, but unverified; treat signer IDs as UNKNOWN unless confirmed.",
            "sample_filenames": sample_filenames,
        }
    return {
        "status": "unknown",
        "signer_count": None,
        "signers_preview": [],
        "note": "Signer/subject IDs are UNKNOWN (not present in folder names, filenames, or metadata).",
        "sample_filenames": sample_filenames,
    }


def _stratified_sample_records(
    records: Sequence[SampleRecord],
    total_samples: int = 200,
    seed: int = 42,
) -> list[SampleRecord]:
    if len(records) <= total_samples:
        return list(records)
    rng = random.Random(seed)
    by_class: dict[str, list[SampleRecord]] = defaultdict(list)
    for rec in records:
        by_class[rec.label].append(rec)

    classes = sorted(by_class.keys(), key=natural_sort_key)
    for cls in classes:
        rng.shuffle(by_class[cls])

    # Round-robin across shuffled classes so even 35-36 classes get balanced coverage for worst-10 ranking
    selected: list[SampleRecord] = []
    idx = 0
    while len(selected) < total_samples:
        added_any = False
        for cls in classes:
            if idx < len(by_class[cls]):
                selected.append(by_class[cls][idx])
                added_any = True
                if len(selected) >= total_samples:
                    break
        if not added_any:
            break
        idx += 1
    return selected


class MediaPipeTasksDetector:
    """Wrapper around MediaPipe Tasks HandLandmarker matching the web app's exact settings."""

    def __init__(self, model_path: Path, running_mode: str = "IMAGE") -> None:
        import mediapipe as mp
        from mediapipe.tasks import python as mp_python
        from mediapipe.tasks.python import vision as mp_vision

        model_path = Path(model_path)
        if not model_path.exists():
            raise FileNotFoundError(
                f"MediaPipe hand_landmarker.task not found at {model_path}. "
                "Expected web app model from frontend/public/mediapipe/hand_landmarker.task."
            )

        self._mp = mp
        mode_enum = (
            mp_vision.RunningMode.VIDEO if running_mode.upper() == "VIDEO" else mp_vision.RunningMode.IMAGE
        )
        options = mp_vision.HandLandmarkerOptions(
            base_options=mp_python.BaseOptions(model_asset_path=str(model_path)),
            running_mode=mode_enum,
            num_hands=MEDIAPIPE_WEB_APP_SETTINGS["num_hands"],
            min_hand_detection_confidence=MEDIAPIPE_WEB_APP_SETTINGS["min_hand_detection_confidence"],
            min_hand_presence_confidence=MEDIAPIPE_WEB_APP_SETTINGS["min_hand_presence_confidence"],
            min_tracking_confidence=MEDIAPIPE_WEB_APP_SETTINGS["min_tracking_confidence"],
        )
        self._landmarker = mp_vision.HandLandmarker.create_from_options(options)
        self._running_mode = running_mode.upper()

    def count_hands_rgb(self, rgb_array: np.ndarray, timestamp_ms: int = 0) -> int:
        mp_image = self._mp.Image(
            image_format=self._mp.ImageFormat.SRGB,
            data=np.ascontiguousarray(rgb_array, dtype=np.uint8),
        )
        if self._running_mode == "VIDEO":
            res = self._landmarker.detect_for_video(mp_image, int(timestamp_ms))
        else:
            res = self._landmarker.detect(mp_image)
        return len(res.hand_landmarks) if res and res.hand_landmarks else 0

    def close(self) -> None:
        if self._landmarker is not None:
            self._landmarker.close()
            self._landmarker = None

    def __enter__(self) -> "MediaPipeTasksDetector":
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        self.close()


def _detect_hands_on_record(
    rec: SampleRecord,
    detector: Any,
    modality: str,
) -> int:
    if modality == "images":
        with Image.open(rec.path) as img:
            rgb = np.asarray(ImageOps.exif_transpose(img).convert("RGB"), dtype=np.uint8)
        return int(detector.count_hands_rgb(rgb, 0))

    if modality == "videos":
        cap = cv2.VideoCapture(str(rec.path))
        try:
            frame_total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
            target_idx = max(0, frame_total // 2)
            if target_idx > 0:
                cap.set(cv2.CAP_PROP_POS_FRAMES, target_idx)
            ok, bgr = cap.read()
            if not ok:
                cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                ok, bgr = cap.read()
            if not ok or bgr is None:
                return 0
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            return int(detector.count_hands_rgb(rgb, 0))
        finally:
            cap.release()

    return 0


def audit_mediapipe_hands(
    valid_records: Sequence[SampleRecord],
    modality: str,
    detector: Any,
    sample_size: int = 200,
    seed: int = 42,
) -> dict[str, Any]:
    """Runs HandLandmarker on up to 200 stratified random samples; reports overall + 10 worst classes."""
    if modality not in {"images", "videos"} or not valid_records:
        return {
            "sample_size": 0,
            "detected_ge1_pct": 0.0,
            "zero_hands_pct": 0.0,
            "one_hand_pct": 0.0,
            "two_hands_pct": 0.0,
            "worst_10_classes": [],
            "per_class_detection": {},
            "settings_used": MEDIAPIPE_WEB_APP_SETTINGS,
        }

    samples = _stratified_sample_records(valid_records, total_samples=sample_size, seed=seed)
    hand_counts: list[int] = []
    per_class: dict[str, dict[str, int]] = defaultdict(lambda: {"tested": 0, "ge1": 0, "two": 0})
    errors = 0

    for rec in samples:
        try:
            count = _detect_hands_on_record(rec, detector, modality)
        except Exception:
            count = 0
            errors += 1
        hand_counts.append(count)
        per_class[rec.label]["tested"] += 1
        if count >= 1:
            per_class[rec.label]["ge1"] += 1
        if count >= 2:
            per_class[rec.label]["two"] += 1

    total = len(hand_counts)
    ge1 = sum(1 for c in hand_counts if c >= 1)
    zero = sum(1 for c in hand_counts if c == 0)
    one = sum(1 for c in hand_counts if c == 1)
    two = sum(1 for c in hand_counts if c >= 2)

    class_rows = []
    per_class_summary: dict[str, dict[str, Any]] = {}
    for cls in sorted(per_class, key=natural_sort_key):
        st = per_class[cls]
        pct = round(100.0 * st["ge1"] / st["tested"], 1) if st["tested"] else 0.0
        two_pct = round(100.0 * st["two"] / st["tested"], 1) if st["tested"] else 0.0
        row = {
            "class": cls,
            "tested": st["tested"],
            "detected_ge1": st["ge1"],
            "detection_pct": pct,
            "two_hands_pct": two_pct,
        }
        class_rows.append(row)
        per_class_summary[cls] = row

    worst_10 = sorted(class_rows, key=lambda r: (r["detection_pct"], -r["tested"], natural_sort_key(r["class"])))[:10]

    return {
        "sample_size": total,
        "errors": errors,
        "detected_ge1_pct": round(100.0 * ge1 / total, 1) if total else 0.0,
        "zero_hands_pct": round(100.0 * zero / total, 1) if total else 0.0,
        "one_hand_pct": round(100.0 * one / total, 1) if total else 0.0,
        "two_hands_pct": round(100.0 * two / total, 1) if total else 0.0,
        "worst_10_classes": worst_10,
        "per_class_detection": per_class_summary,
        "settings_used": MEDIAPIPE_WEB_APP_SETTINGS,
    }


def inspect_asl_jz(
    valid_records: Sequence[SampleRecord],
    detector: Any | None = None,
    seed: int = 42,
) -> dict[str, Any]:
    """Specifically audits how ASL 'J' and 'Z' classes appear in a static image dataset."""
    rng = random.Random(seed)
    classes_present = sorted({r.label for r in valid_records}, key=natural_sort_key)
    jz_summary: dict[str, Any] = {}

    for target_char in ("j", "z"):
        matching_labels = [lbl for lbl in classes_present if lbl.lower() == target_char]
        if not matching_labels:
            jz_summary[target_char.upper()] = {"present": False, "count": 0}
            continue
        cls_records = [r for r in valid_records if r.label in matching_labels]
        sample_subset = list(cls_records)
        if len(sample_subset) > 40:
            rng.shuffle(sample_subset)
            sample_subset = sample_subset[:40]

        det_counts: list[int] = []
        if detector is not None:
            for rec in sample_subset:
                try:
                    det_counts.append(_detect_hands_on_record(rec, detector, "images"))
                except Exception:
                    det_counts.append(0)

        ge1_pct = (
            round(100.0 * sum(1 for c in det_counts if c >= 1) / len(det_counts), 1)
            if det_counts
            else None
        )
        jz_summary[target_char.upper()] = {
            "present": True,
            "folder_labels": matching_labels,
            "count": len(cls_records),
            "sample_paths": [r.relative_path for r in sample_subset[:6]],
            "visual_paths": [str(r.path) for r in sample_subset[:4]],
            "mediapipe_tested": len(det_counts),
            "mediapipe_ge1_pct": ge1_pct,
        }

    return jz_summary


def build_decision(
    lang: str,
    scan: DatasetScan,
    media_stats: dict[str, Any],
    dup_stats: dict[str, Any],
    signer_info: dict[str, Any],
    mp_audit: dict[str, Any],
) -> dict[str, Any]:
    """Generates actionable modeling and data-hygiene decisions from the audit signals."""
    counts = list(scan.class_counts.values())
    median_count = _percentile_median(counts)

    if scan.modality == "videos":
        fps = media_stats.get("fps_summary", {}).get("median", 30.0) or 30.0
        med_frames = media_stats.get("frame_count_median", 30) or 30
        suggested_t = max(16, min(64, int(round(min(med_frames, fps * 1.5)))))
        temporal_mode = "sequence"
        temporal_reason = f"Video modality detected (median {med_frames} frames @ {fps} fps); suggested T={suggested_t}."
    else:
        suggested_t = 1
        temporal_mode = "static"
        temporal_reason = (
            "Static single-image dataset (fingerspelling/character level). "
            "No temporal motion sequence in training data."
        )

    lang_lower = lang.lower()
    if lang_lower == "isl":
        two_hand_note = (
            f"ISL signs regularly require both hands (MediaPipe saw 2 hands in {mp_audit.get('two_hands_pct', 0.0)}% "
            "and >=1 hand in "
            f"{mp_audit.get('detected_ge1_pct', 0.0)}% of sampled images); use 128-dim two-hand vector (slot 0 + slot 1)."
        )
        feature_scope = "hands_only"
        pose_reason = f"Hands-only sufficient for character-level fingerspelling (not body-relative words). {two_hand_note}"
    elif scan.modality == "videos":
        feature_scope = "hands_plus_upper_body_pose"
        pose_reason = (
            "Video/word-level signs often depend on where hands sit relative to face/torso; "
            "consider hands + upper-body pose landmarks."
        )
    else:
        feature_scope = "hands_only"
        pose_reason = (
            "Hands-only (128-dim landmark vector per FEATURES.md) is appropriate for static fingerspelling alphabets; "
            "upper-body pose is only needed for body-referenced word signs."
        )

    drop_or_merge: list[dict[str, str]] = []
    min_safe_samples = 20
    per_cls_mp = mp_audit.get("per_class_detection", {})
    for cls, count in scan.class_counts.items():
        if count < min_safe_samples:
            drop_or_merge.append(
                {"class": cls, "reason": f"too_few_samples ({count} < {min_safe_samples})"}
            )
        elif cls.lower() in {"nothing", "space", "del", "delete"}:
            drop_or_merge.append(
                {"class": cls, "reason": "non-character control class (review whether to exclude for alphabet model)"}
            )
        mp_row = per_cls_mp.get(cls)
        if mp_row and mp_row["tested"] >= 3 and mp_row["detection_pct"] < 50.0:
            drop_or_merge.append(
                {
                    "class": cls,
                    "reason": f"low_mediapipe_detection ({mp_row['detection_pct']}% on {mp_row['tested']} samples)",
                }
            )

    if signer_info["status"] == "detected":
        split_key = "signer_id"
        split_reason = "Explicit signer IDs found; group splits by signer_id to evaluate true unseen-signer accuracy."
    elif scan.modality == "videos":
        split_key = "video_id"
        split_reason = "Video dataset without signer IDs; split strictly at video level so frames never leak across splits."
    elif dup_stats.get("near_duplicate_clusters", 0) > 0 or dup_stats.get("exact_duplicate_extra_files", 0) > 0:
        split_key = "near_duplicate_cluster_id"
        split_reason = (
            "Signer IDs are unknown and exact/near-duplicate captures exist "
            f"({dup_stats.get('exact_duplicate_extra_files', 0)} extra exact + "
            f"{dup_stats.get('near_duplicate_only_clusters', 0)} near-dup clusters). "
            "Group train/val/test by exact/perceptual hash cluster ID (and verify any filename hand/capture prefix) "
            "so burst shots never leak across splits."
        )
    else:
        split_key = "file"
        split_reason = "No signer IDs or near-duplicate clusters found; stratified file-level split."

    realistic_target = (
        "Static alphabet target: >= 90% top-1 accuracy on unseen signers/capture groups. "
        "Note: if signer IDs are unknown in this dataset, group-split validation measures unseen capture clusters "
        "rather than guaranteed cross-person generalization — verify visually with live webcam checks."
    )
    if lang_lower == "asl":
        realistic_target += " Static images for dynamic letters J/Z represent a single snapshot pose rather than stroke motion."
    if median_count < 30:
        realistic_target += f" Caution: median samples/class is low ({median_count}); target may need augmentation or adjustment."

    return {
        "temporal_mode": temporal_mode,
        "suggested_T": suggested_t,
        "temporal_reason": temporal_reason,
        "feature_scope": feature_scope,
        "feature_scope_reason": pose_reason,
        "classes_to_merge_or_drop": drop_or_merge,
        "recommended_split_key": split_key,
        "split_key_reason": split_reason,
        "target_metric_notes": realistic_target,
    }


def render_markdown_report(report: dict[str, Any]) -> str:
    lang = report["language"].upper()
    scan = report["scan"]
    media = report["media_stats"]
    dups = report["duplicates"]
    signer = report["signer_info"]
    mp = report["mediapipe_audit"]
    dec = report["decision"]

    c_counts = list(scan["class_counts"].values())
    c_min = min(c_counts) if c_counts else 0
    c_med = int(round(_percentile_median(c_counts))) if c_counts else 0
    c_max = max(c_counts) if c_counts else 0

    lines: list[str] = [
        f"# Sign Dataset Audit — {lang}",
        "",
        f"- **Dataset root**: `{scan['dataset_root']}`",
        f"- **Source path**: `{report['source_dir']}` (zips: {', '.join(report['extracted_zips']) or 'none'})",
        f"- **Modality**: `{scan['modality']}`",
        f"- **Label source**: `{scan['label_source']}`",
        f"- **Classes**: `{scan['num_classes']}` ({', '.join(list(scan['class_counts'].keys())[:40])})",
        f"- **Total samples**: `{scan['total_samples']}` | **Per class (min / median / max)**: `{c_min} / {c_med} / {c_max}`",
        f"- **Corrupted files**: `{media.get('corrupted_count', 0)}`",
    ]

    if scan["modality"] == "images":
        top_res = ", ".join(f"{r['resolution']} ({r['count']})" for r in media.get("top_resolutions", [])[:5])
        lines.append(
            f"- **Image resolutions**: `{media.get('unique_resolutions_count', 0)}` unique | top: {top_res or 'n/a'} | modes: {media.get('image_modes', {})}"
        )
    elif scan["modality"] == "videos":
        lines.append(
            f"- **Video FPS (min/med/max)**: {media.get('fps_summary')} | **Duration s**: {media.get('duration_sec_summary')}"
        )

    lines.extend(
        [
            "",
            "## Duplicates & Near-Duplicates",
            f"- **Exact duplicates (SHA-256)**: `{dups['exact_duplicate_clusters']}` clusters, "
            f"`{dups['exact_duplicate_extra_files']}` extra copies, "
            f"`{dups['cross_class_exact_duplicates']}` cross-class",
            f"- **Near-duplicates ({dups['near_duplicate_method']})**: "
            f"`{dups['near_duplicate_clusters']}` total hash clusters "
            f"(`{dups['near_duplicate_only_clusters']}` perceptual-only beyond exact bytes), "
            f"`{dups['images_in_near_duplicate_clusters']}` samples in clusters (largest `{dups['largest_cluster_size']}`), "
            f"`{dups['cross_class_near_duplicates']}` cross-class clusters",
            "",
            "## Signer / Subject IDs",
            f"- **Status**: `{signer['status']}` — {signer['note']}",
            f"- **Sample relative paths**: `{', '.join(signer['sample_filenames'][:6])}`",
            "",
            "## MediaPipe HandLandmarker Check (Web App Settings)",
            f"- **Sampled**: `{mp['sample_size']}` stratified random samples (`num_hands=2`, `min_det=0.5`, `min_pres=0.5`)",
            f"- **>= 1 hand detected**: **`{mp['detected_ge1_pct']}%`** (`1 hand: {mp['one_hand_pct']}%`, `2 hands: {mp['two_hands_pct']}%`, `0 hands: {mp['zero_hands_pct']}%`)",
            "- **10 worst classes by detection %**:",
        ]
    )

    for row in mp.get("worst_10_classes", []):
        lines.append(
            f"  - `{row['class']}`: `{row['detection_pct']}%` ({row['detected_ge1']}/{row['tested']} >=1 hand, 2 hands: {row['two_hands_pct']}%)"
        )

    if report.get("asl_jz"):
        lines.extend(["", "## ASL J & Z Representation"])
        for ch, info in report["asl_jz"].items():
            if not info.get("present"):
                lines.append(f"- **Class `{ch}`**: NOT present in dataset")
            else:
                lines.append(
                    f"- **Class `{ch}`** (folders `{info['folder_labels']}`): `{info['count']}` samples, "
                    f"MediaPipe >=1 hand on `{info['mediapipe_tested']}` samples = `{info['mediapipe_ge1_pct']}%` | "
                    f"samples: `{', '.join(info['sample_paths'][:3])}`"
                )

    lines.extend(
        [
            "",
            "## DECISION",
            f"- **Temporal mode**: `{dec['temporal_mode']}` (suggested `T={dec['suggested_T']}`) — {dec['temporal_reason']}",
            f"- **Feature scope**: `{dec['feature_scope']}` — {dec['feature_scope_reason']}",
            f"- **Split key**: `{dec['recommended_split_key']}` — {dec['split_key_reason']}",
            f"- **Classes to merge/drop**: {dec['classes_to_merge_or_drop'] or 'None (all classes meet count & detection checks)'}",
            f"- **Target metric check**: {dec['target_metric_notes']}",
        ]
    )
    return "\n".join(lines) + "\n"


def save_audit_reports(report: dict[str, Any], output_dir: Path) -> tuple[Path, Path]:
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    json_path = output_dir / "audit_report.json"
    md_path = output_dir / "audit_report.md"

    json_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    md_path.write_text(render_markdown_report(report), encoding="utf-8")
    return json_path, md_path


def run_language_audit(
    lang: str,
    source_dir: Path,
    output_dir: Path,
    model_path: Path | None = None,
    extract_root: Path | None = None,
    sample_size: int = 200,
    seed: int = 42,
    near_dup_max_hamming: int = 4,
    detector: Any | None = None,
) -> dict[str, Any]:
    """Runs the complete SLICE M1 dataset audit for one language and writes JSON + Markdown outputs."""
    dataset_root, extracted_zips = prepare_dataset_dir(Path(source_dir), extract_root=extract_root)
    scan = scan_dataset(dataset_root)
    media_stats, valid_items, dup_stats = inspect_media_files(
        scan, near_dup_max_hamming=near_dup_max_hamming
    )
    valid_records = [item["record"] for item in valid_items]
    signer_info = inspect_signer_ids(valid_records or scan.records)

    owns_detector = False
    active_detector = detector
    if active_detector is None and scan.modality in {"images", "videos"} and valid_records:
        if model_path is None:
            raise ValueError("model_path is required when no pre-built detector is passed")
        run_mode = "VIDEO" if scan.modality == "videos" else "IMAGE"
        active_detector = MediaPipeTasksDetector(model_path=model_path, running_mode=run_mode)
        owns_detector = True

    try:
        mp_audit = audit_mediapipe_hands(
            valid_records=valid_records,
            modality=scan.modality,
            detector=active_detector,
            sample_size=sample_size,
            seed=seed,
        )
        asl_jz = (
            inspect_asl_jz(valid_records, detector=active_detector, seed=seed)
            if lang.lower() == "asl" and scan.modality == "images"
            else None
        )
    finally:
        if owns_detector and active_detector is not None:
            active_detector.close()

    rng = random.Random(seed)
    preview_pool = list(valid_records or scan.records)
    rng.shuffle(preview_pool)
    random_samples_12 = [
        {"label": r.label, "path": str(r.path), "relative_path": r.relative_path}
        for r in preview_pool[:12]
    ]

    decision = build_decision(
        lang=lang,
        scan=scan,
        media_stats=media_stats,
        dup_stats=dup_stats,
        signer_info=signer_info,
        mp_audit=mp_audit,
    )

    counts = list(scan.class_counts.values())
    report: dict[str, Any] = {
        "language": lang,
        "source_dir": str(source_dir),
        "extracted_zips": extracted_zips,
        "scan": {
            "dataset_root": str(scan.dataset_root),
            "modality": scan.modality,
            "label_source": scan.label_source,
            "num_classes": len(scan.class_counts),
            "total_samples": len(scan.records),
            "samples_per_class_summary": {
                "min": min(counts) if counts else 0,
                "median": round(_percentile_median(counts), 1),
                "max": max(counts) if counts else 0,
            },
            "file_type_counts": scan.file_type_counts,
            "class_counts": scan.class_counts,
        },
        "media_stats": media_stats,
        "duplicates": dup_stats,
        "signer_info": signer_info,
        "mediapipe_audit": mp_audit,
        "asl_jz": asl_jz,
        "random_samples_12": random_samples_12,
        "decision": decision,
    }

    json_path, md_path = save_audit_reports(report, output_dir=Path(output_dir))
    report["output_files"] = {"json": str(json_path), "markdown": str(md_path)}
    return report


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="LinguaBridge Sign Dataset Audit (SLICE M1)")
    parser.add_argument("--lang", required=True, help="Language code (e.g. asl, isl, bsl)")
    parser.add_argument("--source-dir", required=True, type=Path, help="Drive folder containing zip(s) or images")
    parser.add_argument("--output-dir", required=True, type=Path, help="Folder for audit_report.{json,md}")
    parser.add_argument(
        "--model-path",
        type=Path,
        default=Path("frontend/public/mediapipe/hand_landmarker.task"),
        help="Path to hand_landmarker.task (same weights as web app)",
    )
    parser.add_argument("--extract-root", type=Path, default=None, help="Fast local dir to unzip archives")
    parser.add_argument("--sample-size", type=int, default=200, help="MediaPipe sample count (default 200)")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args(list(argv) if argv is not None else None)

    report = run_language_audit(
        lang=args.lang,
        source_dir=args.source_dir,
        output_dir=args.output_dir,
        model_path=args.model_path,
        extract_root=args.extract_root,
        sample_size=args.sample_size,
        seed=args.seed,
    )
    print(render_markdown_report(report))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
