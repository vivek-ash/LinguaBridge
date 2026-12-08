"""Resumable keypoint extraction & .npz dataset builder for LinguaBridge Sign (SLICE M2).

Uses the web app's exact MediaPipe HandLandmarker model and thresholds,
enforces M1 agreed class scopes & SHA-256 deduplication, retries 0-hand images
once with 25% border padding, saves resumable chunks to Drive, and packs X [N,T,128],
y, and source/signer/video/frame metadata into features.npz.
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
import re
from typing import Any, Callable, Iterable, Sequence

import cv2
import numpy as np
from PIL import Image, ImageOps

from ml.sign.audit import (
    HAND_PREFIX_RE,
    IGNORED_DIR_NAMES,
    IGNORED_FILE_NAMES,
    IMAGE_EXTS,
    MEDIAPIPE_WEB_APP_SETTINGS,
    SIGNER_EXPLICIT_RE,
    VIDEO_EXTS,
    _compute_dhash64,
    natural_sort_key,
    prepare_dataset_dir,
)
from ml.sign.features import (
    DEFAULT_WINDOW_SIZE,
    FRAME_FEATURE_LENGTH,
    build_golden_fixtures,
    extract_frame_features,
    mediapipe_result_to_frame,
)

STATIC_PADDING_RATIO = 0.25
RETENTION_WARN_THRESHOLD_PCT = 70.0
ASL_TRAIN_ALLOWED_CLASSES = {chr(c) for c in range(ord("A"), ord("Z") + 1)}
ISL_ALLOWED_CLASSES = {str(d) for d in range(1, 10)} | ASL_TRAIN_ALLOWED_CLASSES


@dataclass(frozen=True)
class CandidateSample:
    path: Path
    relative_path: str
    label: str
    modality: str
    signer_id: str
    video_id: str


@dataclass(frozen=True)
class DetectionSampleOutput:
    hands_frame: dict[str, Any] | None
    num_hands: int
    rescued_by_padding: bool
    dhash64: int
    frame_index: int = 0
    sequence_vectors: np.ndarray | None = None


def _infer_signer_id(relative_path: str, stem: str) -> str:
    m_exp = SIGNER_EXPLICIT_RE.search(relative_path)
    if m_exp:
        return f"{m_exp.group(1).lower()}_{m_exp.group(2)}"
    m_hand = HAND_PREFIX_RE.match(stem)
    if m_hand:
        return m_hand.group(1).lower()
    return "unknown"


def _locate_scoped_roots(extract_root: Path, scope: str) -> tuple[Path, list[Path]]:
    """Finds the target directory subtree(s) inside an extracted folder for a dataset scope."""
    scope_l = scope.lower()
    if scope_l == "asl":
        # Prefer asl_alphabet_train strictly (exclude asl_alphabet_test and asl_dataset)
        candidates = [
            p for p in extract_root.rglob("*")
            if p.is_dir() and p.name.lower() == "asl_alphabet_train"
        ]
        if candidates:
            # If nested asl_alphabet_train/asl_alphabet_train exists, choose innermost leaf wrapper
            deepest = max(candidates, key=lambda p: len(p.parts))
            return deepest, [deepest]
    elif scope_l == "asl_external":
        candidates = [
            p for p in extract_root.rglob("*")
            if p.is_dir() and p.name.lower() == "asl_dataset"
        ]
        if candidates:
            deepest = max(candidates, key=lambda p: len(p.parts))
            return deepest, [deepest]
    return extract_root, [extract_root]


def _normalize_label_for_scope(raw_label: str, scope: str) -> str | None:
    lbl = raw_label.strip()
    scope_l = scope.lower()
    if scope_l in ("asl", "asl_external"):
        upper = lbl.upper()
        if upper in ASL_TRAIN_ALLOWED_CLASSES:
            return upper
        return None
    if scope_l == "isl":
        upper = lbl.upper()
        if upper in ISL_ALLOWED_CLASSES:
            return upper
        return None
    return lbl or None


def collect_scoped_samples(dataset_root: Path, scope: str) -> tuple[list[CandidateSample], dict[str, int]]:
    """Walks dataset subtree for `scope`, applies agreed class filters, and counts skipped folders."""
    base_root, scan_roots = _locate_scoped_roots(dataset_root, scope)
    candidates: list[CandidateSample] = []
    skipped_reasons: Counter[str] = Counter()
    seen_paths: set[Path] = set()

    for scan_root in scan_roots:
        for dirpath, dirnames, filenames in os.walk(scan_root):
            dirnames[:] = sorted(
                d for d in dirnames
                if not d.startswith(".") and d.lower() not in IGNORED_DIR_NAMES
            )
            current_dir = Path(dirpath)
            rel_parts_lower = {p.lower() for p in current_dir.parts}
            if scope.lower() == "asl" and (
                "asl_alphabet_test" in rel_parts_lower or "asl_dataset" in rel_parts_lower
            ):
                continue

            for fname in sorted(filenames):
                if fname.startswith(".") or fname.lower() in IGNORED_FILE_NAMES:
                    continue
                fpath = current_dir / fname
                if fpath in seen_paths:
                    continue
                ext = fpath.suffix.lower()
                if ext in IMAGE_EXTS:
                    mod = "images"
                elif ext in VIDEO_EXTS:
                    mod = "videos"
                else:
                    continue

                seen_paths.add(fpath)
                raw_label = fpath.parent.name
                norm_label = _normalize_label_for_scope(raw_label, scope)
                if norm_label is None:
                    skipped_reasons[f"filtered_class:{raw_label}"] += 1
                    continue

                try:
                    rel = str(fpath.relative_to(base_root)).replace("\\", "/")
                except ValueError:
                    rel = str(fpath.relative_to(dataset_root)).replace("\\", "/")

                signer_id = _infer_signer_id(rel, fpath.stem)
                video_id = rel if mod == "videos" else ""
                candidates.append(
                    CandidateSample(
                        path=fpath,
                        relative_path=rel,
                        label=norm_label,
                        modality=mod,
                        signer_id=signer_id,
                        video_id=video_id,
                    )
                )

    candidates.sort(key=lambda c: c.relative_path)
    return candidates, dict(skipped_reasons)


def _hash_candidate(sample: CandidateSample) -> tuple[CandidateSample, str]:
    hasher = hashlib.sha256()
    with sample.path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            hasher.update(chunk)
    return sample, hasher.hexdigest()


def deduplicate_candidates_sha256(
    candidates: Sequence[CandidateSample],
    max_workers: int = 8,
) -> tuple[list[tuple[CandidateSample, str]], dict[str, int]]:
    """Removes exact byte duplicates and drops cross-class ambiguous hashes."""
    workers = max(1, min(max_workers, os.cpu_count() or 4))
    if workers == 1 or len(candidates) < 64:
        hashed = [_hash_candidate(c) for c in candidates]
    else:
        with ThreadPoolExecutor(max_workers=workers) as pool:
            hashed = list(pool.map(_hash_candidate, candidates))

    by_sha: dict[str, list[CandidateSample]] = defaultdict(list)
    for sample, sha in hashed:
        by_sha[sha].append(sample)

    unique_samples: list[tuple[CandidateSample, str]] = []
    same_class_dropped = 0
    cross_class_dropped = 0

    for sha in sorted(by_sha.keys()):
        group = sorted(by_sha[sha], key=lambda c: c.relative_path)
        distinct_labels = {c.label for c in group}
        if len(distinct_labels) > 1:
            cross_class_dropped += len(group)
            continue
        unique_samples.append((group[0], sha))
        same_class_dropped += len(group) - 1

    unique_samples.sort(key=lambda pair: pair[0].relative_path)
    stats = {
        "before_dedupe": len(candidates),
        "after_dedupe": len(unique_samples),
        "exact_same_class_dropped": same_class_dropped,
        "exact_cross_class_dropped": cross_class_dropped,
    }
    return unique_samples, stats


class HandLandmarkerRunner:
    """MediaPipe HandLandmarker wrapper aligned strictly with frontend/src/features/sign/handTracker.ts."""

    def __init__(self, model_path: Path, running_mode: str = "IMAGE") -> None:
        import mediapipe as mp
        from mediapipe.tasks import python as mp_python
        from mediapipe.tasks.python import vision as mp_vision

        model_path = Path(model_path)
        if not model_path.exists():
            raise FileNotFoundError(f"Missing MediaPipe hand_landmarker.task at {model_path}")

        self._mp = mp
        self._mode = running_mode.upper()
        mode_enum = (
            mp_vision.RunningMode.VIDEO if self._mode == "VIDEO" else mp_vision.RunningMode.IMAGE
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

    def detect_rgb(self, rgb_array: np.ndarray, timestamp_ms: int = 0) -> dict[str, Any]:
        mp_image = self._mp.Image(
            image_format=self._mp.ImageFormat.SRGB,
            data=np.ascontiguousarray(rgb_array, dtype=np.uint8),
        )
        if self._mode == "VIDEO":
            raw_res = self._landmarker.detect_for_video(mp_image, int(timestamp_ms))
        else:
            raw_res = self._landmarker.detect(mp_image)
        return mediapipe_result_to_frame(raw_res, t=timestamp_ms)

    def close(self) -> None:
        if self._landmarker is not None:
            self._landmarker.close()
            self._landmarker = None

    def __enter__(self) -> "HandLandmarkerRunner":
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        self.close()


def _pad_rgb_border(rgb_array: np.ndarray, pad_ratio: float = STATIC_PADDING_RATIO) -> np.ndarray:
    h, w = rgb_array.shape[:2]
    pad_y = max(1, int(round(h * pad_ratio)))
    pad_x = max(1, int(round(w * pad_ratio)))
    return cv2.copyMakeBorder(rgb_array, pad_y, pad_y, pad_x, pad_x, borderType=cv2.BORDER_REPLICATE)


def extract_single_image(sample: CandidateSample, detector: Any) -> DetectionSampleOutput:
    """Extracts landmarks for a single image; retries once with 25% border padding if 0 hands found."""
    with Image.open(sample.path) as img:
        upright = ImageOps.exif_transpose(img).convert("RGB")
        dhash64 = _compute_dhash64(upright)
        rgb = np.asarray(upright, dtype=np.uint8)

    frame = detector.detect_rgb(rgb, 0)
    hands = frame.get("hands", [])
    if hands:
        return DetectionSampleOutput(
            hands_frame=frame,
            num_hands=len(hands),
            rescued_by_padding=False,
            dhash64=dhash64,
            frame_index=0,
        )

    padded_rgb = _pad_rgb_border(rgb, STATIC_PADDING_RATIO)
    padded_frame = detector.detect_rgb(padded_rgb, 0)
    padded_hands = padded_frame.get("hands", [])
    if padded_hands:
        return DetectionSampleOutput(
            hands_frame=padded_frame,
            num_hands=len(padded_hands),
            rescued_by_padding=True,
            dhash64=dhash64,
            frame_index=0,
        )

    return DetectionSampleOutput(
        hands_frame=None,
        num_hands=0,
        rescued_by_padding=False,
        dhash64=dhash64,
        frame_index=0,
    )


def extract_single_video(
    sample: CandidateSample,
    detector: Any,
    target_t: int = DEFAULT_WINDOW_SIZE,
) -> DetectionSampleOutput:
    """Samples up to `target_t` evenly spaced frames from a video and extracts `[T, 128]` features."""
    cap = cv2.VideoCapture(str(sample.path))
    try:
        if not cap.isOpened():
            return DetectionSampleOutput(None, 0, False, 0, 0, None)
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0) or 30.0
        if total_frames <= 0:
            frames_bgr: list[np.ndarray] = []
            while True:
                ok, frame_bgr = cap.read()
                if not ok:
                    break
                frames_bgr.append(frame_bgr)
            total_frames = len(frames_bgr)
            if total_frames == 0:
                return DetectionSampleOutput(None, 0, False, 0, 0, None)
            indices = np.linspace(0, total_frames - 1, num=target_t, dtype=int)
            sampled_bgr = [frames_bgr[i] for i in indices]
        else:
            indices = np.linspace(0, total_frames - 1, num=target_t, dtype=int)
            sampled_bgr = []
            for idx in indices:
                cap.set(cv2.CAP_PROP_POS_FRAMES, int(idx))
                ok, frame_bgr = cap.read()
                if ok and frame_bgr is not None:
                    sampled_bgr.append(frame_bgr)
                elif sampled_bgr:
                    sampled_bgr.append(sampled_bgr[-1])

        if len(sampled_bgr) < target_t:
            return DetectionSampleOutput(None, 0, False, 0, 0, None)

        seq = np.zeros((target_t, FRAME_FEATURE_LENGTH), dtype=np.float32)
        detected_frames = 0
        max_hands = 0
        first_valid_frame: dict[str, Any] | None = None
        dhash64 = 0
        last_ts = 0

        for step_idx, bgr in enumerate(sampled_bgr):
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            if step_idx == 0:
                dhash64 = _compute_dhash64(Image.fromarray(rgb))
            ts_ms = max(last_ts + 1, int(round((indices[step_idx] * 1000.0) / fps)))
            last_ts = ts_ms
            frame = detector.detect_rgb(rgb, ts_ms)
            if frame.get("hands"):
                detected_frames += 1
                max_hands = max(max_hands, len(frame["hands"]))
                if first_valid_frame is None:
                    first_valid_frame = frame
            seq[step_idx] = extract_frame_features(frame, mirror=False)

        if detected_frames == 0:
            return DetectionSampleOutput(None, 0, False, dhash64, 0, None)

        return DetectionSampleOutput(
            hands_frame=first_valid_frame,
            num_hands=max_hands,
            rescued_by_padding=False,
            dhash64=dhash64,
            frame_index=int(indices[0]),
            sequence_vectors=seq,
        )
    finally:
        cap.release()


def _chunk_signature(chunk: Sequence[tuple[CandidateSample, str]]) -> str:
    h = hashlib.sha256()
    for sample, sha in chunk:
        h.update(sample.relative_path.encode("utf-8"))
        h.update(b":")
        h.update(sha.encode("utf-8"))
        h.update(b":")
        h.update(sample.label.encode("utf-8"))
        h.update(b"\n")
    return h.hexdigest()


def run_extraction(
    lang: str,
    source_dir: Path,
    output_dir: Path,
    model_path: Path | None = None,
    extract_root: Path | None = None,
    target_t: int = 1,
    chunk_size: int = 1000,
    detector: Any | None = None,
    scope: str | None = None,
    golden_samples_limit: int = 16,
    progress_cb: Callable[[str], None] | None = None,
) -> dict[str, Any]:
    """Extracts MediaPipe keypoints and normalized [N,T,128] features into resumable .npz storage."""
    log = progress_cb or (lambda msg: None)
    effective_scope = scope or lang
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    cache_dir = output_dir / "cache_chunks"
    cache_dir.mkdir(parents=True, exist_ok=True)

    dataset_root, extracted_zips = prepare_dataset_dir(Path(source_dir), extract_root=extract_root)
    candidates, skipped_folders = collect_scoped_samples(dataset_root, effective_scope)
    if not candidates:
        raise RuntimeError(f"No valid candidate samples found for scope '{effective_scope}' in {dataset_root}")

    unique_items, dedupe_stats = deduplicate_candidates_sha256(candidates)
    modality = unique_items[0][0].modality
    seq_t = 1 if modality == "images" else max(1, int(target_t))

    class_names = sorted({s.label for s, _ in unique_items}, key=natural_sort_key)
    class_to_idx = {name: i for i, name in enumerate(class_names)}

    owns_detector = False
    active_detector = detector
    if active_detector is None:
        if model_path is None:
            raise ValueError("model_path is required when detector is not provided")
        run_mode = "VIDEO" if modality == "videos" else "IMAGE"
        active_detector = HandLandmarkerRunner(model_path=Path(model_path), running_mode=run_mode)
        owns_detector = True

    chunks = [
        unique_items[start : start + chunk_size]
        for start in range(0, len(unique_items), chunk_size)
    ]

    kept_X: list[np.ndarray] = []
    kept_y: list[int] = []
    kept_y_labels: list[str] = []
    kept_sources: list[str] = []
    kept_signers: list[str] = []
    kept_videos: list[str] = []
    kept_frame_idx: list[int] = []
    kept_sha: list[str] = []
    kept_dhash: list[int] = []
    kept_num_hands: list[int] = []
    kept_rescued: list[bool] = []
    golden_candidates: list[dict[str, Any]] = []

    class_totals_after_dedupe: Counter[str] = Counter(s.label for s, _ in unique_items)
    class_initial_ok: Counter[str] = Counter()
    class_rescued_ok: Counter[str] = Counter()
    class_dropped: Counter[str] = Counter()
    resumed_chunks = 0
    processed_chunks = 0

    try:
        for chunk_idx, chunk in enumerate(chunks):
            chunk_sig = _chunk_signature(chunk)
            chunk_npz = cache_dir / f"chunk_{chunk_idx:05d}.npz"
            chunk_meta = cache_dir / f"chunk_{chunk_idx:05d}.json"

            loaded_from_cache = False
            if chunk_npz.exists() and chunk_meta.exists():
                try:
                    meta_obj = json.loads(chunk_meta.read_text(encoding="utf-8"))
                    if meta_obj.get("chunk_sig") == chunk_sig and int(meta_obj.get("target_t", -1)) == seq_t:
                        with np.load(chunk_npz, allow_pickle=False) as zdata:
                            if len(zdata["y_labels"]) > 0:
                                kept_X.append(zdata["X"])
                                kept_y_labels.extend(zdata["y_labels"].tolist())
                                kept_sources.extend(zdata["source_file"].tolist())
                                kept_signers.extend(zdata["signer_id"].tolist())
                                kept_videos.extend(zdata["video_id"].tolist())
                                kept_frame_idx.extend(zdata["frame_index"].tolist())
                                kept_sha.extend(zdata["sha256"].tolist())
                                kept_dhash.extend([int(v) for v in zdata["dhash64"].tolist()])
                                kept_num_hands.extend([int(v) for v in zdata["num_hands"].tolist()])
                                kept_rescued.extend([bool(v) for v in zdata["rescued_by_padding"].tolist()])
                        for k, v in meta_obj["class_initial_ok"].items():
                            class_initial_ok[k] += int(v)
                        for k, v in meta_obj["class_rescued_ok"].items():
                            class_rescued_ok[k] += int(v)
                        for k, v in meta_obj["class_dropped"].items():
                            class_dropped[k] += int(v)
                        for g in meta_obj.get("golden_samples", []):
                            if len(golden_candidates) < golden_samples_limit:
                                golden_candidates.append(g)
                        resumed_chunks += 1
                        loaded_from_cache = True
                except Exception:
                    loaded_from_cache = False

            if loaded_from_cache:
                continue

            c_X: list[np.ndarray] = []
            c_labels: list[str] = []
            c_sources: list[str] = []
            c_signers: list[str] = []
            c_videos: list[str] = []
            c_frame_idx: list[int] = []
            c_sha: list[str] = []
            c_dhash: list[int] = []
            c_num_hands: list[int] = []
            c_rescued: list[bool] = []
            c_init_cnt: Counter[str] = Counter()
            c_res_cnt: Counter[str] = Counter()
            c_drop_cnt: Counter[str] = Counter()
            c_golden: list[dict[str, Any]] = []

            for sample, sha in chunk:
                try:
                    if sample.modality == "images":
                        det = extract_single_image(sample, active_detector)
                    else:
                        det = extract_single_video(sample, active_detector, target_t=seq_t)
                except Exception:
                    det = DetectionSampleOutput(None, 0, False, 0, 0, None)

                if det.num_hands <= 0:
                    c_drop_cnt[sample.label] += 1
                    continue

                if det.rescued_by_padding:
                    c_res_cnt[sample.label] += 1
                else:
                    c_init_cnt[sample.label] += 1

                if det.sequence_vectors is not None:
                    mat = det.sequence_vectors
                else:
                    vec = extract_frame_features(det.hands_frame or {"hands": []}, mirror=False)
                    mat = vec.reshape(1, FRAME_FEATURE_LENGTH)

                c_X.append(mat)
                c_labels.append(sample.label)
                c_sources.append(sample.relative_path)
                c_signers.append(sample.signer_id)
                c_videos.append(sample.video_id)
                c_frame_idx.append(det.frame_index)
                c_sha.append(sha)
                c_dhash.append(det.dhash64)
                c_num_hands.append(det.num_hands)
                c_rescued.append(det.rescued_by_padding)

                if det.hands_frame is not None and len(c_golden) < 2:
                    c_golden.append(
                        {
                            "name": f"{lang}_{sample.label}_{Path(sample.relative_path).stem}",
                            "frame": det.hands_frame,
                        }
                    )

            chunk_X_arr = (
                np.stack(c_X, axis=0).astype(np.float32)
                if c_X
                else np.zeros((0, seq_t, FRAME_FEATURE_LENGTH), dtype=np.float32)
            )
            tmp_npz = cache_dir / f"chunk_{chunk_idx:05d}.tmp.npz"
            np.savez_compressed(
                tmp_npz,
                X=chunk_X_arr,
                y_labels=np.asarray(c_labels, dtype=str),
                source_file=np.asarray(c_sources, dtype=str),
                signer_id=np.asarray(c_signers, dtype=str),
                video_id=np.asarray(c_videos, dtype=str),
                frame_index=np.asarray(c_frame_idx, dtype=np.int64),
                sha256=np.asarray(c_sha, dtype=str),
                dhash64=np.asarray(c_dhash, dtype=np.uint64),
                num_hands=np.asarray(c_num_hands, dtype=np.int32),
                rescued_by_padding=np.asarray(c_rescued, dtype=bool),
            )
            tmp_npz.replace(chunk_npz)

            meta_payload = {
                "chunk_sig": chunk_sig,
                "target_t": seq_t,
                "class_initial_ok": dict(c_init_cnt),
                "class_rescued_ok": dict(c_res_cnt),
                "class_dropped": dict(c_drop_cnt),
                "golden_samples": c_golden,
            }
            tmp_json = cache_dir / f"chunk_{chunk_idx:05d}.tmp.json"
            tmp_json.write_text(json.dumps(meta_payload), encoding="utf-8")
            tmp_json.replace(chunk_meta)

            if len(chunk_X_arr) > 0:
                kept_X.append(chunk_X_arr)
                kept_y_labels.extend(c_labels)
                kept_sources.extend(c_sources)
                kept_signers.extend(c_signers)
                kept_videos.extend(c_videos)
                kept_frame_idx.extend(c_frame_idx)
                kept_sha.extend(c_sha)
                kept_dhash.extend(c_dhash)
                kept_num_hands.extend(c_num_hands)
                kept_rescued.extend(c_rescued)
            for k, v in c_init_cnt.items():
                class_initial_ok[k] += v
            for k, v in c_res_cnt.items():
                class_rescued_ok[k] += v
            for k, v in c_drop_cnt.items():
                class_dropped[k] += v
            for g in c_golden:
                if len(golden_candidates) < golden_samples_limit:
                    golden_candidates.append(g)

            processed_chunks += 1
            if processed_chunks % 5 == 0 or chunk_idx + 1 == len(chunks):
                log(
                    f"[{lang.upper()}] Chunk {chunk_idx + 1}/{len(chunks)} | "
                    f"kept={len(kept_y_labels)} | rescued_pad={sum(class_rescued_ok.values())} | "
                    f"dropped={sum(class_dropped.values())}"
                )
    finally:
        if owns_detector and active_detector is not None:
            active_detector.close()

    kept_y = [class_to_idx[lbl] for lbl in kept_y_labels]
    X_full = (
        np.concatenate(kept_X, axis=0).astype(np.float32)
        if kept_X
        else np.zeros((0, seq_t, FRAME_FEATURE_LENGTH), dtype=np.float32)
    )

    features_path = output_dir / "features.npz"
    np.savez_compressed(
        features_path,
        X=X_full,
        y=np.asarray(kept_y, dtype=np.int64),
        class_names=np.asarray(class_names, dtype=str),
        y_labels=np.asarray(kept_y_labels, dtype=str),
        source_file=np.asarray(kept_sources, dtype=str),
        signer_id=np.asarray(kept_signers, dtype=str),
        video_id=np.asarray(kept_videos, dtype=str),
        frame_index=np.asarray(kept_frame_idx, dtype=np.int64),
        sha256=np.asarray(kept_sha, dtype=str),
        dhash64=np.asarray(kept_dhash, dtype=np.uint64),
        num_hands=np.asarray(kept_num_hands, dtype=np.int32),
        rescued_by_padding=np.asarray(kept_rescued, dtype=bool),
    )

    per_class_retention: dict[str, dict[str, Any]] = {}
    flagged_under_70: list[dict[str, Any]] = []
    for cls in class_names:
        total_cls = class_totals_after_dedupe[cls]
        init_cls = class_initial_ok[cls]
        rescued_cls = class_rescued_ok[cls]
        kept_cls = init_cls + rescued_cls
        dropped_cls = class_dropped[cls]
        pct = round(100.0 * kept_cls / total_cls, 1) if total_cls else 0.0
        row = {
            "total_after_dedupe": total_cls,
            "initial_detected": init_cls,
            "rescued_by_padding": rescued_cls,
            "kept": kept_cls,
            "dropped_zero_hands": dropped_cls,
            "retention_pct": pct,
        }
        per_class_retention[cls] = row
        if pct < RETENTION_WARN_THRESHOLD_PCT:
            flagged_under_70.append({"class": cls, **row})

    total_deduped = len(unique_items)
    total_init = sum(class_initial_ok.values())
    total_rescued = sum(class_rescued_ok.values())
    total_kept = total_init + total_rescued
    total_dropped = sum(class_dropped.values())

    summary = {
        "language": lang,
        "scope": effective_scope,
        "dataset_root": str(dataset_root),
        "extracted_zips": extracted_zips,
        "modality": modality,
        "tensor_shape": list(X_full.shape),
        "num_classes": len(class_names),
        "class_names": class_names,
        "skipped_folders": skipped_folders,
        "dedupe": dedupe_stats,
        "detection": {
            "settings": MEDIAPIPE_WEB_APP_SETTINGS,
            "padding_retry_ratio": STATIC_PADDING_RATIO,
            "total_after_dedupe": total_deduped,
            "initial_detected": total_init,
            "rescued_by_padding": total_rescued,
            "total_kept": total_kept,
            "dropped_zero_hands": total_dropped,
            "initial_detection_pct": round(100.0 * total_init / total_deduped, 2) if total_deduped else 0.0,
            "final_retention_pct": round(100.0 * total_kept / total_deduped, 2) if total_deduped else 0.0,
            "flagged_under_70_pct": flagged_under_70,
            "per_class_retention": per_class_retention,
        },
        "cache": {
            "total_chunks": len(chunks),
            "resumed_chunks": resumed_chunks,
            "newly_processed_chunks": processed_chunks,
        },
        "features_npz": str(features_path),
    }

    summary_path = output_dir / "extract_summary.json"
    summary_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")

    return {
        "summary": summary,
        "summary_path": str(summary_path),
        "features_path": str(features_path),
        "golden_candidates": golden_candidates,
    }


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="LinguaBridge Sign Keypoint Extraction (SLICE M2)")
    parser.add_argument("--lang", required=True)
    parser.add_argument("--source-dir", required=True, type=Path)
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--scope", default=None)
    parser.add_argument("--model-path", type=Path, default=Path("frontend/public/mediapipe/hand_landmarker.task"))
    parser.add_argument("--extract-root", type=Path, default=None)
    parser.add_argument("--target-t", type=int, default=1)
    parser.add_argument("--chunk-size", type=int, default=1000)
    parser.add_argument("--golden-out", type=Path, default=None)
    args = parser.parse_args(list(argv) if argv is not None else None)

    res = run_extraction(
        lang=args.lang,
        source_dir=args.source_dir,
        output_dir=args.output_dir,
        model_path=args.model_path,
        extract_root=args.extract_root,
        target_t=args.target_t,
        chunk_size=args.chunk_size,
        scope=args.scope,
        progress_cb=print,
    )
    if args.golden_out is not None:
        args.golden_out.parent.mkdir(parents=True, exist_ok=True)
        args.golden_out.write_text(
            json.dumps(build_golden_fixtures(res["golden_candidates"]), indent=2),
            encoding="utf-8",
        )
    print(json.dumps(res["summary"], indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
