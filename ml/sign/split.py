"""Leak-free stratified group splitting for Sign Translator datasets (SLICE M2).

Splits extracted .npz samples 70/15/15 by signer ID, video ID, consecutive-number
capture blocks (when consecutive frame numbers are near-identical), or fixed-radius
non-chaining leader clusters — NEVER by arbitrary frame. Saves split.json and asserts
zero group or source-file overlap across train, val, and test.
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import random
import re
import statistics
from typing import Any, Iterable, Sequence

import numpy as np

from ml.sign.audit import natural_sort_key

DEFAULT_RATIOS: tuple[float, float, float] = (0.70, 0.15, 0.15)
TRAILING_INT_RE = re.compile(r"^(.*?)(\d+)$")
DROPPED_BUFFER_GROUP = "__DROPPED_BUFFER__"

# 7 non-overlapping bit slices covering all 64 bits -> pigeonhole guarantee for Hamming <= 6
_LEADER_BANDS: tuple[tuple[int, int], ...] = (
    (0, (1 << 9) - 1),
    (9, (1 << 9) - 1),
    (18, (1 << 9) - 1),
    (27, (1 << 9) - 1),
    (36, (1 << 9) - 1),
    (45, (1 << 9) - 1),
    (54, (1 << 10) - 1),
)


def _parse_numeric_stem(source_file: str) -> tuple[str, int] | None:
    stem = Path(source_file).stem
    m = TRAILING_INT_RE.match(stem)
    if not m:
        return None
    return m.group(1).lower(), int(m.group(2))


def analyze_consecutive_similarity(
    y_labels: Sequence[str],
    source_files: Sequence[str],
    dhashes: Sequence[int],
    near_hamming_thresh: int = 8,
    seed: int = 42,
) -> dict[str, Any]:
    """Checks whether consecutive file numbers per class are near-identical frames."""
    by_seq_bucket: dict[tuple[str, str], list[tuple[int, int, int]]] = defaultdict(list)
    by_class: dict[str, list[int]] = defaultdict(list)

    parsed_count = 0
    for idx, (lbl, src, dh) in enumerate(zip(y_labels, source_files, dhashes)):
        by_class[lbl].append(idx)
        parsed = _parse_numeric_stem(src)
        if parsed is not None:
            prefix, num = parsed
            by_seq_bucket[(lbl, prefix)].append((num, idx, int(dh)))
            parsed_count += 1

    consecutive_dists: list[int] = []
    for bucket_items in by_seq_bucket.values():
        if len(bucket_items) < 2:
            continue
        bucket_items.sort(key=lambda t: t[0])
        for i in range(len(bucket_items) - 1):
            num_a, _, dh_a = bucket_items[i]
            num_b, _, dh_b = bucket_items[i + 1]
            if 0 < (num_b - num_a) <= 2:
                consecutive_dists.append((dh_a ^ dh_b).bit_count())

    rng = random.Random(seed)
    random_dists: list[int] = []
    for cls, idxs in by_class.items():
        if len(idxs) < 2:
            continue
        sample_pairs = min(40, len(idxs))
        for _ in range(sample_pairs):
            a, b = rng.sample(idxs, 2)
            random_dists.append((int(dhashes[a]) ^ int(dhashes[b])).bit_count())

    n_total = len(y_labels)
    numeric_coverage_pct = round(100.0 * parsed_count / n_total, 1) if n_total else 0.0
    consec_near_pct = (
        round(100.0 * sum(1 for d in consecutive_dists if d <= near_hamming_thresh) / len(consecutive_dists), 1)
        if consecutive_dists
        else 0.0
    )
    consec_median = float(statistics.median(consecutive_dists)) if consecutive_dists else 64.0
    random_median = float(statistics.median(random_dists)) if random_dists else 64.0

    is_burst = (
        len(consecutive_dists) >= max(10, n_total // 4)
        and numeric_coverage_pct >= 60.0
        and consec_near_pct >= 55.0
        and consec_median < max(12.0, random_median)
    )

    return {
        "is_consecutive_near_identical": bool(is_burst),
        "numeric_coverage_pct": numeric_coverage_pct,
        "consecutive_pairs_checked": len(consecutive_dists),
        "consecutive_near_pct": consec_near_pct,
        "consecutive_median_hamming": round(consec_median, 2),
        "within_class_random_median_hamming": round(random_median, 2),
        "threshold_hamming": near_hamming_thresh,
    }


def _assign_consecutive_block_groups(
    y_labels: Sequence[str],
    source_files: Sequence[str],
    min_blocks_per_class: int = 20,
    max_block_size: int = 60,
    max_num_gap: int = 5,
    min_boundary_buffer: int = 10,
) -> tuple[list[str], dict[str, Any]]:
    """Groups samples into contiguous numeric index blocks per class/prefix with boundary buffers."""
    n = len(y_labels)
    group_ids = [""] * n
    by_class_prefix: dict[tuple[str, str], list[tuple[int, int]]] = defaultdict(list)

    for idx, (lbl, src) in enumerate(zip(y_labels, source_files)):
        parsed = _parse_numeric_stem(src)
        if parsed is None:
            group_ids[idx] = f"file::{lbl}::{src}"
        else:
            prefix, num = parsed
            by_class_prefix[(lbl, prefix)].append((num, idx))

    class_totals = Counter(y_labels)
    block_sizes_used: dict[str, int] = {}
    buffer_sizes_used: dict[str, int] = {}
    total_dropped_buffer = 0

    for (lbl, prefix), items in sorted(by_class_prefix.items()):
        items.sort(key=lambda x: x[0])
        block_size = max(5, min(max_block_size, max(1, class_totals[lbl] // min_blocks_per_class)))
        buffer_size = (
            min_boundary_buffer
            if block_size >= 2 * min_boundary_buffer
            else max(1, block_size // 2)
        )
        block_sizes_used[lbl] = block_size
        buffer_sizes_used[lbl] = buffer_size

        # Partition sorted items into contiguous runs separated by numeric gaps > max_num_gap
        runs: list[list[tuple[int, int]]] = []
        current_run: list[tuple[int, int]] = []
        prev_num: int | None = None
        for num, sample_idx in items:
            if prev_num is not None and (num - prev_num) > max_num_gap:
                runs.append(current_run)
                current_run = []
            current_run.append((num, sample_idx))
            prev_num = num
        if current_run:
            runs.append(current_run)

        block_idx = 0
        for run in runs:
            run_len = len(run)
            pos = 0
            while pos < run_len:
                end_keep = min(run_len, pos + block_size)
                gid = f"blk::{lbl}::{prefix or '_'}::{block_idx}"
                for k in range(pos, end_keep):
                    group_ids[run[k][1]] = gid

                if end_keep < run_len:
                    end_buf = min(run_len, end_keep + buffer_size)
                    for k in range(end_keep, end_buf):
                        group_ids[run[k][1]] = DROPPED_BUFFER_GROUP
                        total_dropped_buffer += 1
                    pos = end_buf
                else:
                    pos = end_keep
                block_idx += 1

    unique_bs = sorted(set(block_sizes_used.values()))
    unique_buf = sorted(set(buffer_sizes_used.values()))
    block_meta = {
        "block_size_min": unique_bs[0] if unique_bs else 0,
        "block_size_max": unique_bs[-1] if unique_bs else 0,
        "boundary_buffer_min": unique_buf[0] if unique_buf else 0,
        "boundary_buffer_max": unique_buf[-1] if unique_buf else 0,
        "dropped_boundary_buffer_count": total_dropped_buffer,
        "max_num_gap": max_num_gap,
        "block_size_by_class": {k: block_sizes_used[k] for k in sorted(block_sizes_used, key=natural_sort_key)},
        "buffer_size_by_class": {k: buffer_sizes_used[k] for k in sorted(buffer_sizes_used, key=natural_sort_key)},
    }
    return group_ids, block_meta


def _assign_leader_cluster_groups(
    dhashes: Sequence[int],
    radius: int = 6,
) -> tuple[list[str], int]:
    """Fixed-radius non-chaining leader clustering over 64-bit dHash values."""
    if radius > 6:
        raise ValueError("radius > 6 breaks the 7-band pigeonhole index invariant")

    n = len(dhashes)
    group_ids = [""] * n
    leader_hashes: list[int] = []
    band_tables: list[dict[int, list[int]]] = [defaultdict(list) for _ in _LEADER_BANDS]

    for idx in range(n):
        dh = int(dhashes[idx])
        candidate_leaders: set[int] = set()
        for band_i, (shift, mask) in enumerate(_LEADER_BANDS):
            for lid in band_tables[band_i].get((dh >> shift) & mask, ()):
                candidate_leaders.add(lid)

        matched_lid: int | None = None
        for lid in sorted(candidate_leaders):
            if (dh ^ leader_hashes[lid]).bit_count() <= radius:
                matched_lid = lid
                break

        if matched_lid is None:
            matched_lid = len(leader_hashes)
            leader_hashes.append(dh)
            for band_i, (shift, mask) in enumerate(_LEADER_BANDS):
                band_tables[band_i][(dh >> shift) & mask].append(matched_lid)

        group_ids[idx] = f"ldr::{matched_lid}"

    return group_ids, len(leader_hashes)


def assign_split_groups(
    y_labels: Sequence[str],
    source_files: Sequence[str],
    signer_ids: Sequence[str],
    video_ids: Sequence[str],
    dhashes: Sequence[int],
    seed: int = 42,
    leader_radius: int = 6,
) -> tuple[list[str], str, dict[str, Any]]:
    """Determines leak-safe group IDs following agreed M1/M2 split hierarchy."""
    n = len(y_labels)
    known_signers = {s for s in signer_ids if s and s != "unknown"}
    has_video_ids = any(bool(v) for v in video_ids)

    consec_stats = analyze_consecutive_similarity(y_labels, source_files, dhashes, seed=seed)

    # 1. Explicit signer metadata covering all samples
    if len(known_signers) >= 3 and all(s and s != "unknown" for s in signer_ids):
        return (
            [f"signer::{s}" for s in signer_ids],
            "signer_id",
            {"consecutive_check": consec_stats, "num_unique_groups": len(known_signers)},
        )

    # 2. Video clips -> split strictly by video_id
    if has_video_ids and all(bool(v) for v in video_ids):
        groups = [f"video::{v}" for v in video_ids]
        return (
            groups,
            "video_id",
            {"consecutive_check": consec_stats, "num_unique_groups": len(set(groups))},
        )

    # 3. Unknown signers on static images: consecutive-number blocks if burst, else leader clusters
    if consec_stats["is_consecutive_near_identical"]:
        groups, block_meta = _assign_consecutive_block_groups(y_labels, source_files)
        active_groups = {g for g in groups if g != DROPPED_BUFFER_GROUP}
        return (
            groups,
            "consecutive_number_block",
            {
                "consecutive_check": consec_stats,
                "num_unique_groups": len(active_groups),
                "block_config": block_meta,
            },
        )

    groups, num_leaders = _assign_leader_cluster_groups(dhashes, radius=leader_radius)
    return (
        groups,
        f"leader_dhash_r{leader_radius}",
        {"consecutive_check": consec_stats, "num_unique_groups": num_leaders},
    )


def stratified_group_split(
    y_labels: Sequence[str],
    group_ids: Sequence[str],
    ratios: tuple[float, float, float] = DEFAULT_RATIOS,
    seed: int = 42,
) -> tuple[list[int], list[int], list[int]]:
    """Assigns atomic groups to train/val/test preserving per-class ~70/15/15 proportions."""
    r_train, r_val, r_test = ratios
    if abs((r_train + r_val + r_test) - 1.0) > 1e-6:
        raise ValueError(f"Ratios must sum to 1.0, got {ratios}")

    group_to_indices: dict[str, list[int]] = defaultdict(list)
    for idx, gid in enumerate(group_ids):
        if gid == DROPPED_BUFFER_GROUP:
            continue
        group_to_indices[gid].append(idx)

    # Assign each group to its majority class stratum
    class_to_groups: dict[str, list[str]] = defaultdict(list)
    for gid, idxs in group_to_indices.items():
        majority_cls = Counter(y_labels[i] for i in idxs).most_common(1)[0][0]
        class_to_groups[majority_cls].append(gid)

    rng = random.Random(seed)
    split_names = ("train", "val", "test")
    split_indices: dict[str, list[int]] = {"train": [], "val": [], "test": []}

    for cls in sorted(class_to_groups.keys(), key=natural_sort_key):
        groups = sorted(class_to_groups[cls])
        rng.shuffle(groups)
        # Largest-first within ties? Shuffling keeps random unbiased capture distribution.
        cls_total = sum(len(group_to_indices[g]) for g in groups)
        targets = {"train": r_train * cls_total, "val": r_val * cls_total, "test": r_test * cls_total}
        counts = {"train": 0, "val": 0, "test": 0}
        group_counts = {"train": 0, "val": 0, "test": 0}

        remaining = list(groups)
        # If >= 3 groups exist in this class, guarantee val and test each receive at least 1 group
        if len(remaining) >= 3:
            for forced_split in ("val", "test"):
                gid = remaining.pop()
                idxs = group_to_indices[gid]
                split_indices[forced_split].extend(idxs)
                counts[forced_split] += len(idxs)
                group_counts[forced_split] += 1

        for gid in remaining:
            idxs = group_to_indices[gid]
            best_split = max(
                split_names,
                key=lambda s: (targets[s] - counts[s]) / max(1.0, targets[s]),
            )
            split_indices[best_split].extend(idxs)
            counts[best_split] += len(idxs)
            group_counts[best_split] += 1

    return (
        sorted(split_indices["train"]),
        sorted(split_indices["val"]),
        sorted(split_indices["test"]),
    )


def assert_no_leak(
    train_idx: Sequence[int],
    val_idx: Sequence[int],
    test_idx: Sequence[int],
    group_ids: Sequence[str],
    source_files: Sequence[str],
    sha256s: Sequence[str],
    total_n: int,
    y_labels: Sequence[str] | None = None,
    split_key_used: str = "",
    block_config: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Hard assertion verifying disjoint splits across indices, groups, source files, SHA-256, and block gaps."""
    dropped_idx = [i for i, gid in enumerate(group_ids) if gid == DROPPED_BUFFER_GROUP]
    tr_set, va_set, te_set, dr_set = set(train_idx), set(val_idx), set(test_idx), set(dropped_idx)
    assert len(tr_set) == len(train_idx), "Duplicate indices inside train split"
    assert len(va_set) == len(val_idx), "Duplicate indices inside val split"
    assert len(te_set) == len(test_idx), "Duplicate indices inside test split"
    assert tr_set.isdisjoint(va_set) and tr_set.isdisjoint(te_set) and va_set.isdisjoint(te_set), (
        "Index overlap across splits"
    )
    assert tr_set.isdisjoint(dr_set) and va_set.isdisjoint(dr_set) and te_set.isdisjoint(dr_set), (
        "Boundary buffer dropped index leaked into split"
    )
    assert len(tr_set) + len(va_set) + len(te_set) + len(dr_set) == total_n, (
        f"Split + buffer sizes do not cover dataset: "
        f"{len(tr_set) + len(va_set) + len(te_set) + len(dr_set)} != {total_n}"
    )

    tr_groups = {group_ids[i] for i in train_idx}
    va_groups = {group_ids[i] for i in val_idx}
    te_groups = {group_ids[i] for i in test_idx}
    assert DROPPED_BUFFER_GROUP not in (tr_groups | va_groups | te_groups)
    assert tr_groups.isdisjoint(va_groups), "Group leak between train and val"
    assert tr_groups.isdisjoint(te_groups), "Group leak between train and test"
    assert va_groups.isdisjoint(te_groups), "Group leak between val and test"

    tr_src = {source_files[i] for i in train_idx}
    va_src = {source_files[i] for i in val_idx}
    te_src = {source_files[i] for i in test_idx}
    assert tr_src.isdisjoint(va_src), "Source file leak between train and val"
    assert tr_src.isdisjoint(te_src), "Source file leak between train and test"
    assert va_src.isdisjoint(te_src), "Source file leak between val and test"

    tr_sha = {sha256s[i] for i in train_idx if sha256s[i]}
    va_sha = {sha256s[i] for i in val_idx if sha256s[i]}
    te_sha = {sha256s[i] for i in test_idx if sha256s[i]}
    assert tr_sha.isdisjoint(va_sha), "SHA-256 duplicate leak between train and val"
    assert tr_sha.isdisjoint(te_sha), "SHA-256 duplicate leak between train and test"
    assert va_sha.isdisjoint(te_sha), "SHA-256 duplicate leak between val and test"

    boundary_buffer_verified = False
    if split_key_used == "consecutive_number_block" and y_labels is not None and block_config:
        split_of: dict[int, str] = {}
        for i in train_idx:
            split_of[i] = "train"
        for i in val_idx:
            split_of[i] = "val"
        for i in test_idx:
            split_of[i] = "test"

        by_seq: dict[tuple[str, str], list[tuple[int, int]]] = defaultdict(list)
        for idx, (lbl, src) in enumerate(zip(y_labels, source_files)):
            parsed = _parse_numeric_stem(src)
            if parsed is not None:
                by_seq[(lbl, parsed[0])].append((parsed[1], idx))

        buf_map = block_config.get("buffer_size_by_class", {})
        max_gap = int(block_config.get("max_num_gap", 5))
        for (lbl, _), seq_items in by_seq.items():
            seq_items.sort(key=lambda x: x[0])
            expected_buf = int(buf_map.get(lbl, 10))
            last_kept_pos: int | None = None
            last_kept_split: str | None = None
            prev_num: int | None = None
            for pos, (num, sample_idx) in enumerate(seq_items):
                if prev_num is not None and (num - prev_num) > max_gap:
                    last_kept_pos = None
                    last_kept_split = None
                prev_num = num
                cur_split = split_of.get(sample_idx)
                if cur_split is None:
                    continue
                if last_kept_pos is not None and last_kept_split != cur_split:
                    assert (pos - last_kept_pos - 1) >= expected_buf, (
                        f"Boundary buffer violation in {lbl}: {last_kept_split}@{last_kept_pos} vs "
                        f"{cur_split}@{pos} (expected >= {expected_buf} dropped in between)"
                    )
                last_kept_pos = pos
                last_kept_split = cur_split
        boundary_buffer_verified = True

    return {
        "leak_check_passed": True,
        "group_overlap": 0,
        "source_file_overlap": 0,
        "sha256_overlap": 0,
        "dropped_boundary_buffer": len(dropped_idx),
        "boundary_buffer_verified": boundary_buffer_verified,
        "unique_groups": {"train": len(tr_groups), "val": len(va_groups), "test": len(te_groups)},
    }


def create_dataset_split(
    features_npz: Path,
    output_json: Path | None = None,
    ratios: tuple[float, float, float] = DEFAULT_RATIOS,
    seed: int = 42,
    leader_radius: int = 6,
) -> dict[str, Any]:
    """Creates a leak-free 70/15/15 split for a `features.npz` archive and writes `split.json`."""
    features_npz = Path(features_npz)
    with np.load(features_npz, allow_pickle=False) as data:
        y_labels = data["y_labels"].tolist()
        source_files = data["source_file"].tolist()
        signer_ids = data["signer_id"].tolist()
        video_ids = data["video_id"].tolist()
        dhashes = [int(v) for v in data["dhash64"].tolist()]
        sha256s = data["sha256"].tolist()
        class_names = data["class_names"].tolist()

    group_ids, split_key_used, group_stats = assign_split_groups(
        y_labels=y_labels,
        source_files=source_files,
        signer_ids=signer_ids,
        video_ids=video_ids,
        dhashes=dhashes,
        seed=seed,
        leader_radius=leader_radius,
    )

    train_idx, val_idx, test_idx = stratified_group_split(
        y_labels=y_labels,
        group_ids=group_ids,
        ratios=ratios,
        seed=seed,
    )
    dropped_idx = [i for i, gid in enumerate(group_ids) if gid == DROPPED_BUFFER_GROUP]

    leak_report = assert_no_leak(
        train_idx=train_idx,
        val_idx=val_idx,
        test_idx=test_idx,
        group_ids=group_ids,
        source_files=source_files,
        sha256s=sha256s,
        total_n=len(y_labels),
        y_labels=y_labels,
        split_key_used=split_key_used,
        block_config=group_stats.get("block_config"),
    )

    per_class: dict[str, dict[str, int]] = {}
    tr_cls = Counter(y_labels[i] for i in train_idx)
    va_cls = Counter(y_labels[i] for i in val_idx)
    te_cls = Counter(y_labels[i] for i in test_idx)
    dr_cls = Counter(y_labels[i] for i in dropped_idx)
    for cls in class_names:
        per_class[cls] = {
            "train": tr_cls[cls],
            "val": va_cls[cls],
            "test": te_cls[cls],
            "dropped_buffer": dr_cls[cls],
        }

    out_path = Path(output_json) if output_json is not None else features_npz.parent / "split.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)

    payload: dict[str, Any] = {
        "features_npz": str(features_npz),
        "seed": seed,
        "ratios": {"train": ratios[0], "val": ratios[1], "test": ratios[2]},
        "split_key_used": split_key_used,
        "group_stats": group_stats,
        "leak_check": leak_report,
        "counts": {
            "total": len(y_labels),
            "dropped_boundary_buffer": len(dropped_idx),
            "kept_after_buffer": len(train_idx) + len(val_idx) + len(test_idx),
            "train": len(train_idx),
            "val": len(val_idx),
            "test": len(test_idx),
        },
        "per_class_counts": per_class,
        "train_indices": train_idx,
        "val_indices": val_idx,
        "test_indices": test_idx,
        "dropped_buffer_indices": dropped_idx,
    }
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload


def format_and_save_retention_table(
    summary_json: Path,
    output_dir: Path | None = None,
) -> dict[str, Any]:
    """Formats full per-class retention table from extract_summary.json and writes .md + .csv to Drive."""
    import csv

    summary_json = Path(summary_json)
    summary = json.loads(summary_json.read_text(encoding="utf-8"))
    lang = str(summary.get("language", summary_json.parent.name)).upper()
    det = summary.get("detection", {})
    per_cls = det.get("per_class_retention", {})

    out_dir = Path(output_dir) if output_dir is not None else summary_json.parent
    out_dir.mkdir(parents=True, exist_ok=True)

    lines = [
        f"## Full Per-Class Retention Table — {lang}",
        "",
        "| Class | After Dedupe | Initial Detected | Rescued (+25% pad) | Final Kept | Dropped (0 hand) | Retention % | Flag (<70%) |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | :---: |",
    ]
    csv_rows: list[list[Any]] = [
        ["class", "total_after_dedupe", "initial_detected", "rescued_by_padding", "kept", "dropped_zero_hands", "retention_pct", "below_70_flag"]
    ]

    tot_after = tot_init = tot_resc = tot_kept = tot_drop = 0
    for cls in sorted(per_cls.keys(), key=natural_sort_key):
        r = per_cls[cls]
        after = int(r["total_after_dedupe"])
        init = int(r["initial_detected"])
        resc = int(r["rescued_by_padding"])
        kept = int(r["kept"])
        drop = int(r["dropped_zero_hands"])
        pct = float(r["retention_pct"])
        flag = "BELOW 70%" if pct < 70.0 else ""
        lines.append(f"| `{cls}` | {after} | {init} | {resc} | {kept} | {drop} | {pct:.1f}% | {flag} |")
        csv_rows.append([cls, after, init, resc, kept, drop, pct, bool(flag)])
        tot_after += after
        tot_init += init
        tot_resc += resc
        tot_kept += kept
        tot_drop += drop

    tot_pct = round(100.0 * tot_kept / tot_after, 2) if tot_after else 0.0
    lines.append(
        f"| **TOTAL ({len(per_cls)})** | **{tot_after}** | **{tot_init}** | **{tot_resc}** | "
        f"**{tot_kept}** | **{tot_drop}** | **{tot_pct:.2f}%** | |"
    )
    markdown_text = "\n".join(lines) + "\n"

    md_path = out_dir / "retention_table.md"
    csv_path = out_dir / "retention_table.csv"
    md_path.write_text(markdown_text, encoding="utf-8")
    with csv_path.open("w", encoding="utf-8", newline="") as f:
        csv.writer(f).writerows(csv_rows)

    return {
        "language": lang,
        "markdown": markdown_text,
        "markdown_path": str(md_path),
        "csv_path": str(csv_path),
    }


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="LinguaBridge Sign Leak-Free Split Builder (SLICE M2)")
    parser.add_argument("--features-npz", required=True, type=Path)
    parser.add_argument("--output-json", type=Path, default=None)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--leader-radius", type=int, default=6)
    args = parser.parse_args(list(argv) if argv is not None else None)

    res = create_dataset_split(
        features_npz=args.features_npz,
        output_json=args.output_json,
        seed=args.seed,
        leader_radius=args.leader_radius,
    )
    summary = {
        k: v
        for k, v in res.items()
        if k not in ("train_indices", "val_indices", "test_indices", "dropped_buffer_indices")
    }
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
