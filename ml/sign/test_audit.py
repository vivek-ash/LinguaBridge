"""Unit tests for ml/sign/audit.py (SLICE M1)."""

from __future__ import annotations

import json
from pathlib import Path
import zipfile

import numpy as np
from PIL import Image, ImageDraw

from ml.sign.audit import (
    SampleRecord,
    inspect_signer_ids,
    run_language_audit,
)


class FakeDetector:
    """Deterministic HandLandmarker substitute for offline unit testing."""

    def __init__(self, fail_classes: set[str] | None = None, two_hand_classes: set[str] | None = None) -> None:
        self.fail_classes = fail_classes or set()
        self.two_hand_classes = two_hand_classes or set()

    def count_hands_rgb(self, rgb_array: np.ndarray, timestamp_ms: int = 0) -> int:
        # Encode synthetic detection failure cleanly in background red channel (robust to JPEG compression)
        r_val = int(rgb_array[0, 0, 0])
        if r_val >= 200:
            return 0
        return 1


def _make_img(path: Path, pattern_seed: int, marker_red: int = 10, size: tuple[int, int] = (64, 64)) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    img = Image.new("RGB", size, (marker_red, (pattern_seed * 37) % 240, (pattern_seed * 73) % 240))
    draw = ImageDraw.Draw(img)
    x0 = 8 + (pattern_seed * 7) % 24
    y0 = 8 + (pattern_seed * 11) % 24
    draw.rectangle([x0, y0, x0 + 20, y0 + 20], fill=(220, 180, 40))
    draw.line([(4, 60), (60 - (pattern_seed % 20), 12)], fill=(30, 210, 190), width=3)
    img.save(path, format="JPEG", quality=92)


def test_full_zip_audit_with_corrupt_duplicates_and_asl_jz(tmp_path: Path) -> None:
    # Build synthetic Kaggle-like zipped ASL dataset with wrapper folder
    raw_tree = tmp_path / "staging" / "asl_dataset"
    for idx in range(6):
        _make_img(raw_tree / "A" / f"img_{idx}.jpg", pattern_seed=idx + 1, marker_red=10)
    for idx in range(6):
        _make_img(raw_tree / "J" / f"img_{idx}.jpg", pattern_seed=100 + idx, marker_red=10)
    for idx in range(6):
        # Simulate failed MediaPipe detection in class Z
        _make_img(raw_tree / "Z" / f"img_{idx}.jpg", pattern_seed=200 + idx, marker_red=255)

    # Exact duplicate of A/img_0.jpg placed inside B/ (cross-class exact duplicate!)
    (raw_tree / "B").mkdir(parents=True, exist_ok=True)
    (raw_tree / "B" / "dup_exact.jpg").write_bytes((raw_tree / "A" / "img_0.jpg").read_bytes())
    _make_img(raw_tree / "B" / "uniq_1.jpg", pattern_seed=301, marker_red=10)
    # Near-duplicate (re-saved with minor pixel tweak + different quality -> different SHA, tiny dHash diff)
    with Image.open(raw_tree / "A" / "img_1.jpg") as im:
        im_copy = im.copy()
        im_copy.putpixel((0, 0), (10, 11, 12))
        im_copy.save(raw_tree / "A" / "img_1_neardup.jpg", format="JPEG", quality=75)

    # Corrupted JPEG in class A
    (raw_tree / "A" / "corrupt.jpg").write_bytes(b"not a real jpeg file")

    drive_asl = tmp_path / "drive" / "datasets" / "asl"
    drive_asl.mkdir(parents=True, exist_ok=True)
    zip_file = drive_asl / "asl.zip"
    with zipfile.ZipFile(zip_file, "w") as zf:
        for p in raw_tree.rglob("*"):
            if p.is_file():
                zf.write(p, arcname=str(p.relative_to(tmp_path / "staging")))

    out_dir = tmp_path / "drive" / "work" / "asl"
    extract_dir = tmp_path / "local_extract" / "asl"

    report = run_language_audit(
        lang="asl",
        source_dir=drive_asl,
        output_dir=out_dir,
        extract_root=extract_dir,
        sample_size=200,
        seed=42,
        detector=FakeDetector(),
    )

    assert report["scan"]["modality"] == "images"
    assert report["scan"]["label_source"] == "folder_names"
    assert report["scan"]["num_classes"] == 4
    assert report["media_stats"]["corrupted_count"] == 1
    assert report["duplicates"]["exact_duplicate_clusters"] == 1
    assert report["duplicates"]["cross_class_exact_duplicates"] == 1
    assert report["duplicates"]["near_duplicate_clusters"] >= 2
    assert report["asl_jz"]["J"]["present"] is True
    assert report["asl_jz"]["J"]["mediapipe_ge1_pct"] == 100.0
    assert report["asl_jz"]["Z"]["mediapipe_ge1_pct"] == 0.0
    assert report["mediapipe_audit"]["worst_10_classes"][0]["class"] == "Z"
    assert report["decision"]["temporal_mode"] == "static"
    assert report["decision"]["feature_scope"] == "hands_only"
    assert report["decision"]["recommended_split_key"] == "near_duplicate_cluster_id"
    assert (out_dir / "audit_report.json").exists()
    assert (out_dir / "audit_report.md").exists()

    saved_json = json.loads((out_dir / "audit_report.json").read_text(encoding="utf-8"))
    assert saved_json["language"] == "asl"


def test_signer_id_detection_variants(tmp_path: Path) -> None:
    explicit_recs = [
        SampleRecord(tmp_path / "A" / f"signer0{i}_a.jpg", f"A/signer0{i}_a.jpg", "A", "images")
        for i in range(1, 4)
    ]
    assert inspect_signer_ids(explicit_recs)["status"] == "detected"

    hand_hint_recs = [
        SampleRecord(
            tmp_path / cls / f"hand{h}_{cls}_crop.jpg",
            f"{cls}/hand{h}_{cls}_crop.jpg",
            cls,
            "images",
        )
        for cls in ("0", "1", "a", "b", "c")
        for h in (1, 2)
    ]
    assert inspect_signer_ids(hand_hint_recs)["status"] == "hinted_prefix"

    unknown_recs = [
        SampleRecord(tmp_path / "A" / f"{i}.jpg", f"A/{i}.jpg", "A", "images")
        for i in range(5)
    ]
    assert inspect_signer_ids(unknown_recs)["status"] == "unknown"
