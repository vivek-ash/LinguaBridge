"""Unit tests for ml/sign/features.py, extract.py, and split.py (SLICE M2)."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from ml.sign.extract import run_extraction
from ml.sign.features import (
    FRAME_FEATURE_LENGTH,
    _synth_hand,
    build_feature_window,
    build_golden_fixtures,
    extract_frame_features,
    flip_frame_features,
    normalize_hand,
)
from ml.sign.split import create_dataset_split


def test_features_normalization_and_flip_slot_swap() -> None:
    pts = _synth_hand(3, offset_x=0.1, offset_y=-0.05, scale=1.15)
    vec = normalize_hand(pts, mirror=False)
    assert vec.shape == (63,)
    assert vec.dtype == np.float32
    assert float(vec[0]) == 0.0 and float(vec[1]) == 0.0 and float(vec[2]) == 0.0

    frame = {
        "t": 10,
        "hands": [
            {"handedness": "Left", "score": 0.9, "landmarks": _synth_hand(1, -0.1, 0.0, 0.9)},
            {"handedness": "Right", "score": 0.95, "landmarks": _synth_hand(2, 0.1, -0.02, 1.05)},
        ],
    }
    raw_vec = extract_frame_features(frame, mirror=False)
    mirrored_vec = extract_frame_features(frame, mirror=True)
    flipped_aug = flip_frame_features(raw_vec)
    assert np.max(np.abs(mirrored_vec - flipped_aug)) <= 1e-6

    win = build_feature_window([raw_vec, mirrored_vec], window_size=2)
    assert win.shape == (2, FRAME_FEATURE_LENGTH)


def test_golden_fixture_structure() -> None:
    payload = build_golden_fixtures()
    assert payload["featureLength"] == FRAME_FEATURE_LENGTH
    assert len(payload["samples"]) >= 20


class _MockPaddingDetector:
    """Fails on small <=64px crops (marker r=240) and succeeds after 25% border padding."""

    def detect_rgb(self, rgb_array: np.ndarray, timestamp_ms: int = 0) -> dict:
        h, w = rgb_array.shape[:2]
        r_corner = int(rgb_array[0, 0, 0])
        if r_corner >= 220:
            # Fail unconditionally (0-hand drop test)
            return {"t": timestamp_ms, "hands": []}
        if r_corner >= 150 and w <= 64 and h <= 64:
            # Fail original tight 64x64 image, succeed once padded to ~96x96
            return {"t": timestamp_ms, "hands": []}
        return {
            "t": timestamp_ms,
            "hands": [{"handedness": "Right", "score": 0.94, "landmarks": _synth_hand(h + w)}],
        }


def _write_test_img(path: Path, bg_rgb: tuple[int, int, int], seed: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    img = Image.new("RGB", (64, 64), bg_rgb)
    draw = ImageDraw.Draw(img)
    draw.rectangle([16 + (seed % 10), 16, 48, 48], fill=(30, 180, (seed * 41) % 240))
    img.save(path, format="PNG")


def test_extract_resumable_padding_dedupe_and_leak_free_split(tmp_path: Path) -> None:
    asl_root = tmp_path / "src" / "asl_alphabet_train" / "asl_alphabet_train"
    for cls, base_seed in (("A", 1), ("B", 100), ("C", 200)):
        for idx in range(25):
            # Make half tight-border crops (r=160) rescued by 25% padding, and 2 un-detectable (r=230)
            if idx < 2:
                bg = (230, 10, 10)
            elif idx < 10:
                bg = (160, 20, 20)
            else:
                bg = (20, 30, 40)
            _write_test_img(asl_root / cls / f"{cls}{idx}.png", bg, base_seed + idx)

    # Filtered control/digit/test folders that MUST be ignored by scope='asl'
    _write_test_img(asl_root / "nothing" / "n1.png", (20, 30, 40), 900)
    _write_test_img(asl_root / "del" / "d1.png", (20, 30, 40), 901)
    _write_test_img(tmp_path / "src" / "asl_alphabet_test" / "A_test.png", (20, 30, 40), 902)
    _write_test_img(tmp_path / "src" / "asl_dataset" / "a" / "hand1_a.png", (20, 30, 40), 903)

    # Exact duplicate inside same class A (should drop 1) and cross-class A vs B (should drop both)
    (asl_root / "A" / "A24_dup.png").write_bytes((asl_root / "A" / "A24.png").read_bytes())
    (asl_root / "B" / "B_cross.png").write_bytes((asl_root / "A" / "A23.png").read_bytes())

    out_dir = tmp_path / "work" / "asl"
    res1 = run_extraction(
        lang="asl",
        source_dir=tmp_path / "src",
        output_dir=out_dir,
        chunk_size=15,
        detector=_MockPaddingDetector(),
    )

    summary = res1["summary"]
    assert summary["num_classes"] == 3
    assert summary["class_names"] == ["A", "B", "C"]
    assert summary["dedupe"]["exact_same_class_dropped"] == 1
    assert summary["dedupe"]["exact_cross_class_dropped"] == 2
    assert summary["detection"]["rescued_by_padding"] > 0
    assert summary["detection"]["dropped_zero_hands"] == 6

    # Resume check: second run must skip all cached chunks without recomputing
    res2 = run_extraction(
        lang="asl",
        source_dir=tmp_path / "src",
        output_dir=out_dir,
        chunk_size=15,
        detector=_MockPaddingDetector(),
    )
    assert res2["summary"]["cache"]["resumed_chunks"] == summary["cache"]["total_chunks"]
    assert res2["summary"]["cache"]["newly_processed_chunks"] == 0

    with np.load(out_dir / "features.npz", allow_pickle=False) as npz:
        assert npz["X"].ndim == 3 and npz["X"].shape[1:] == (1, FRAME_FEATURE_LENGTH)
        assert len(npz["source_file"]) == len(npz["y"])

    split = create_dataset_split(out_dir / "features.npz", seed=42)
    assert split["leak_check"]["leak_check_passed"] is True
    assert split["leak_check"]["group_overlap"] == 0
    assert split["leak_check"]["source_file_overlap"] == 0
    assert split["counts"]["train"] > 0 and split["counts"]["val"] > 0 and split["counts"]["test"] > 0


def test_consecutive_burst_block_split_and_external_scope(tmp_path: Path) -> None:
    from ml.sign.split import DROPPED_BUFFER_GROUP, assign_split_groups, format_and_save_retention_table

    # Simulate ISL/ASL consecutive burst frames where consecutive numbers share identical/near-identical dHash
    # across each 25-frame burst while non-consecutive bursts differ strongly (different bit patterns)
    y_labels = []
    source_files = []
    dhashes = []
    for cls in ("A", "B"):
        for num in range(120):
            burst_id = num // 25
            base_hash = (0xAAAAAAAAAAAAAAAA if cls == "A" else 0x5555555555555555) ^ (
                (burst_id * 0x0F0F0F0F0F0F0F0F) & ((1 << 64) - 1)
            )
            y_labels.append(cls)
            source_files.append(f"{cls}/{num}.jpg")
            dhashes.append(base_hash ^ (num % 2))

    groups, split_key, stats = assign_split_groups(
        y_labels=y_labels,
        source_files=source_files,
        signer_ids=["unknown"] * len(y_labels),
        video_ids=[""] * len(y_labels),
        dhashes=dhashes,
        seed=42,
    )
    assert split_key == "consecutive_number_block"
    assert stats["consecutive_check"]["is_consecutive_near_identical"] is True
    active_groups = {g for g in groups if g != DROPPED_BUFFER_GROUP}
    assert len(active_groups) >= 12
    assert stats["block_config"]["dropped_boundary_buffer_count"] > 0

    # Verify full buffered split end-to-end on synthetic consecutive .npz
    burst_npz = tmp_path / "burst_features.npz"
    n_tot = len(y_labels)
    np.savez_compressed(
        burst_npz,
        X=np.zeros((n_tot, 1, FRAME_FEATURE_LENGTH), dtype=np.float32),
        y=np.asarray([0 if c == "A" else 1 for c in y_labels], dtype=np.int64),
        class_names=np.asarray(["A", "B"], dtype=str),
        y_labels=np.asarray(y_labels, dtype=str),
        source_file=np.asarray(source_files, dtype=str),
        signer_id=np.asarray(["unknown"] * n_tot, dtype=str),
        video_id=np.asarray([""] * n_tot, dtype=str),
        frame_index=np.zeros(n_tot, dtype=np.int64),
        sha256=np.asarray([f"sha_{i}" for i in range(n_tot)], dtype=str),
        dhash64=np.asarray(dhashes, dtype=np.uint64),
        num_hands=np.ones(n_tot, dtype=np.int32),
        rescued_by_padding=np.zeros(n_tot, dtype=bool),
    )
    split_res = create_dataset_split(burst_npz, seed=42)
    assert split_res["leak_check"]["leak_check_passed"] is True
    assert split_res["leak_check"]["boundary_buffer_verified"] is True
    assert split_res["counts"]["dropped_boundary_buffer"] > 0
    assert (
        split_res["counts"]["train"]
        + split_res["counts"]["val"]
        + split_res["counts"]["test"]
        + split_res["counts"]["dropped_boundary_buffer"]
        == n_tot
    )

    # Verify asl_external picks asl_dataset letters a-z and drops digits 0-9 + retention table helper
    ext_root = tmp_path / "ext_src" / "asl_dataset" / "asl_dataset"
    _write_test_img(ext_root / "a" / "hand1_a.png", (20, 30, 40), 1)
    _write_test_img(ext_root / "0" / "hand1_0.png", (20, 30, 40), 2)
    ext_dir = tmp_path / "work" / "asl_external"
    ext_res = run_extraction(
        lang="asl_external",
        source_dir=tmp_path / "ext_src",
        output_dir=ext_dir,
        detector=_MockPaddingDetector(),
    )
    assert ext_res["summary"]["class_names"] == ["A"]
    assert ext_res["summary"]["num_classes"] == 1
    ret = format_and_save_retention_table(ext_dir / "extract_summary.json")
    assert Path(ret["markdown_path"]).exists()
    assert Path(ret["csv_path"]).exists()
    assert "| `A` |" in ret["markdown"]
