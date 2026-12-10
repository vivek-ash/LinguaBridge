"""Unit tests for ml/sign/export.py (SLICE M5)."""

from __future__ import annotations

import json
from pathlib import Path
import zipfile

import numpy as np

from ml.sign.export import ExportConfig, MAX_MODEL_SIZE_BYTES, run_export
from ml.sign.features import FRAME_FEATURE_LENGTH
from ml.sign.train import TrainConfig, train_sign_model


def test_onnx_export_opset17_fixed_t_parity_manifest_and_zip(tmp_path: Path) -> None:
    rng = np.random.default_rng(11)
    classes = list("ABCDEFGHIJKLMNOPQRSTUVWXYZ")
    n_c = len(classes)
    # Provide >= 200 validation samples
    xs = rng.normal(0.0, 0.5, size=(n_c * 14, 1, FRAME_FEATURE_LENGTH)).astype(np.float32)
    ys = np.repeat(np.arange(n_c, dtype=np.int64), 14)

    npz_path = tmp_path / "features.npz"
    np.savez_compressed(npz_path, X=xs, y=ys, class_names=np.asarray(classes, dtype=str))
    val_indices = list(range(n_c * 5, n_c * 13))  # 208 val samples
    split_path = tmp_path / "split.json"
    split_path.write_text(
        json.dumps(
            {
                "leak_check": {"leak_check_passed": True},
                "train_indices": list(range(0, n_c * 5)),
                "val_indices": val_indices,
                "test_indices": list(range(n_c * 13, n_c * 14)),
            }
        ),
        encoding="utf-8",
    )

    train_dir = tmp_path / "train"
    train_sign_model(
        TrainConfig(
            lang="asl",
            features_npz=npz_path,
            split_json=split_path,
            output_dir=train_dir,
            hidden_dim=128,
            batch_size=32,
            epochs=2,
            seed=11,
        )
    )

    weak_map = {"D": 0.0, "N": 0.0, "T": 0.0, "Z": 0.0, "M": 0.032, "C": 0.41, "U": 0.586, "X": 0.603}
    eval_report = {
        "language": "asl",
        "calibration": {
            "temperature": 0.7691,
            "val_ece_after": 0.00424,
            "threshold_selection": {
                "recommended_threshold": 0.72,
                "val_coverage_pct": 98.22,
                "val_accepted_precision_pct": 99.0,
            },
        },
        "internal_test": {
            "samples_evaluated": 8751,
            "classifier_only": {"top1": 0.9782, "top3": 0.9939, "macro_f1": 0.9767},
            "end_to_end": {
                "pre_drop_total_samples": 10603,
                "end_to_end_top1": 0.8073,
                "end_to_end_macro_recall": 0.8092,
            },
            "calibrated_threshold": {"coverage_pct": 97.79, "accepted_precision_pct": 99.01, "ece": 0.00502},
            "per_class": [
                {
                    "class": c,
                    "recall": 0.849 if c == "M" else 0.98,
                    "mediapipe_retention_pct": 62.4 if c == "M" else (48.3 if c == "N" else 88.0),
                }
                for c in classes
            ],
        },
        "external_test": {
            "samples_evaluated": 1733,
            "classifier_only": {"top1": 0.7132, "top3": 0.8153, "macro_f1": 0.6645},
            "end_to_end": {
                "pre_drop_total_samples": 1815,
                "end_to_end_top1": 0.6810,
                "end_to_end_macro_recall": 0.6791,
            },
            "calibrated_threshold": {"coverage_pct": 85.98, "accepted_precision_pct": 77.18, "ece": 0.18855},
            "per_class": [{"class": c, "recall": weak_map.get(c, 0.94)} for c in classes],
        },
        "gates": {
            "internal_test": {"classifier_gate": "GO", "end_to_end_gate": "NO-GO", "overall_gate": "NO-GO"},
            "external_test": {"classifier_gate": "NO-GO", "end_to_end_gate": "NO-GO", "overall_gate": "NO-GO"},
        },
    }
    eval_path = tmp_path / "eval_report.json"
    eval_path.write_text(json.dumps(eval_report), encoding="utf-8")

    exp_dir = tmp_path / "export"
    repo_card = tmp_path / "repo_model_card.md"
    res = run_export(
        ExportConfig(
            lang="asl",
            checkpoint_path=train_dir / "best_model.pt",
            eval_report_json=eval_path,
            output_dir=exp_dir,
            features_npz=npz_path,
            split_json=split_path,
            repo_model_card_path=repo_card,
            opset_version=17,
            parity_samples=200,
            parity_atol=1e-4,
        )
    )

    entry = res["entry"]
    onnx_file = Path(res["files"]["onnx"])
    zip_file = Path(res["files"]["zip"])
    assert onnx_file.exists() and onnx_file.name == "asl.onnx"
    assert onnx_file.stat().st_size < MAX_MODEL_SIZE_BYTES
    assert Path(res["files"]["labels_json"]).exists()
    assert Path(res["files"]["manifest_json"]).exists()
    assert repo_card.exists()

    # Exact ONNX contract & 200-sample parity
    parity = entry["onnx_parity"]
    assert parity["samples_checked"] == 200
    assert parity["input_name"] == "x"
    assert parity["output_name"] == "logits"
    assert parity["onnx_input_shape"][1:] == [1, FRAME_FEATURE_LENGTH]
    assert parity["argmax_mismatches"] == 0
    assert parity["max_abs_diff"] < 1e-4
    assert parity["passed"] is True

    # Manifest metadata checks
    assert entry["language"] == "asl"
    assert entry["mode"] == "static"
    assert entry["T"] == 1
    assert entry["pose"] is False
    assert entry["temperature"] == 0.7691
    assert entry["confidence_threshold"] == 0.72
    assert "0.18855" in entry["calibration_warning"]
    assert set(["D", "N", "T", "Z", "M", "C", "U", "X"]).issubset(set(entry["known_weak_classes"]))
    assert len(entry["datasets"]) == 2
    assert entry["datasets"][0]["license"] == "GPL-2.0"
    assert entry["datasets"][1]["license"] == "CC BY 4.0"

    with zipfile.ZipFile(zip_file, "r") as zf:
        names = set(zf.namelist())
        assert {"asl.onnx", "labels.json", "manifest.json", "asl_manifest_entry.json"}.issubset(names)
