"""Unit tests for ml/sign/evaluate.py (SLICE M4)."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import torch

from ml.sign.evaluate import EvalConfig, run_evaluation
from ml.sign.features import FRAME_FEATURE_LENGTH
from ml.sign.train import TrainConfig, train_sign_model


def test_val_only_calibration_end_to_end_drops_and_external_isolation(tmp_path: Path) -> None:
    rng = np.random.default_rng(7)
    classes = ["A", "B", "C"]
    n_per = 30

    xs: list[np.ndarray] = []
    ys: list[int] = []
    proto = rng.normal(0.0, 1.0, size=(3, FRAME_FEATURE_LENGTH)).astype(np.float32)
    proto[:, :3] = 0.0
    proto[:, 63:126] = 0.0
    proto[:, 126] = 1.0
    proto[:, 127] = 0.0

    for c in range(3):
        noise = rng.normal(0.0, 0.04, size=(n_per, FRAME_FEATURE_LENGTH)).astype(np.float32)
        noise[:, :3] = 0.0
        noise[:, 63:128] = 0.0
        xs.append((proto[c][None, :] + noise).reshape(n_per, 1, FRAME_FEATURE_LENGTH))
        ys.extend([c] * n_per)

    X_all = np.concatenate(xs, axis=0)
    y_all = np.asarray(ys, dtype=np.int64)
    n_tot = len(y_all)

    train_idx = [i for i in range(n_tot) if i % 10 < 6]
    val_idx = [i for i in range(n_tot) if 6 <= (i % 10) < 8]
    test_idx = [i for i in range(n_tot) if i % 10 >= 8]

    npz_path = tmp_path / "features.npz"
    np.savez_compressed(
        npz_path,
        X=X_all,
        y=y_all,
        class_names=np.asarray(classes, dtype=str),
        source_file=np.asarray([f"{classes[y]}/{i}.jpg" for i, y in enumerate(ys)], dtype=str),
    )

    split_path = tmp_path / "split.json"
    split_path.write_text(
        json.dumps(
            {
                "leak_check": {"leak_check_passed": True},
                "train_indices": train_idx,
                "val_indices": val_idx,
                "test_indices": test_idx,
            }
        ),
        encoding="utf-8",
    )

    # Simulate 25% MediaPipe drop on class C so end-to-end drops below classifier-only!
    ext_summary_path = tmp_path / "extract_summary.json"
    ext_summary_path.write_text(
        json.dumps(
            {
                "detection": {
                    "per_class_retention": {
                        "A": {"total_after_dedupe": 30, "kept": 30},
                        "B": {"total_after_dedupe": 30, "kept": 30},
                        "C": {"total_after_dedupe": 40, "kept": 30},
                    }
                }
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
            hidden_dim=64,
            batch_size=16,
            epochs=6,
            seed=7,
        )
    )

    # Build mismatched external set (some shifted features) -> should evaluate separately & check NO-GO gate
    X_ext = X_all[:15].copy()
    X_ext[10:15] = X_all[0:5]  # deliberately mislabeled/confused features
    y_ext_lbls = [classes[i // 5] for i in range(15)]
    ext_npz_path = tmp_path / "ext_features.npz"
    np.savez_compressed(
        ext_npz_path,
        X=X_ext,
        y_labels=np.asarray(y_ext_lbls, dtype=str),
        source_file=np.asarray([f"ext/{i}.jpg" for i in range(15)], dtype=str),
    )
    ext_ext_summary = tmp_path / "ext_summary.json"
    ext_ext_summary.write_text(
        json.dumps(
            {
                "detection": {
                    "per_class_retention": {
                        "A": {"total_after_dedupe": 5, "kept": 5},
                        "B": {"total_after_dedupe": 5, "kept": 5},
                        "C": {"total_after_dedupe": 10, "kept": 5},
                    }
                }
            }
        ),
        encoding="utf-8",
    )

    eval_dir = tmp_path / "eval"
    rep = run_evaluation(
        EvalConfig(
            lang="asl",
            checkpoint_path=train_dir / "best_model.pt",
            features_npz=npz_path,
            split_json=split_path,
            output_dir=eval_dir,
            extract_summary_json=ext_summary_path,
            external_features_npz=ext_npz_path,
            external_extract_summary_json=ext_ext_summary,
        )
    )

    assert rep["calibration"]["temperature"] > 0
    assert rep["internal_test"]["classifier_only"]["top1"] >= 0.90
    # End-to-end MUST be strictly lower than classifier-only when MediaPipe dropped samples
    assert rep["internal_test"]["end_to_end"]["end_to_end_top1"] < rep["internal_test"]["classifier_only"]["top1"]
    assert rep["external_test"]["end_to_end"]["pre_drop_total_samples"] == 20
    assert rep["gates"]["external_test"]["overall_gate"] == "NO-GO"
    assert len(rep["gates"]["external_test"]["recommendations"]) >= 1
    assert rep["cpu_latency"]["p50_ms"] > 0
    assert (eval_dir / "eval_report.json").exists()
    assert (eval_dir / "eval_report.md").exists()
    assert (eval_dir / "confusion_matrix_test.png").exists()
    assert (eval_dir / "confusion_matrix_external.png").exists()
    assert (eval_dir / "calibration_reliability.png").exists()
    assert (eval_dir / "worst_classes_test.png").exists()
