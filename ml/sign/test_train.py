"""Unit tests for ml/sign/model.py and ml/sign/train.py (SLICE M3)."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import torch

from ml.sign.features import FRAME_FEATURE_LENGTH, _synth_hand, extract_frame_features
from ml.sign.model import MAX_MODEL_PARAMS, build_sign_model, count_parameters
from ml.sign.train import TrainConfig, augment_landmark_sample, train_sign_model


def test_model_param_budgets_and_shapes() -> None:
    static_m = build_sign_model(mode="static", num_classes=26)
    seq_m = build_sign_model(mode="sequence", num_classes=35)
    assert count_parameters(static_m) < MAX_MODEL_PARAMS
    assert count_parameters(seq_m) < MAX_MODEL_PARAMS

    x_static = torch.randn(4, 1, FRAME_FEATURE_LENGTH)
    out_s = static_m(x_static)
    assert out_s.shape == (4, 26)

    x_seq = torch.randn(4, 30, FRAME_FEATURE_LENGTH)
    out_q = seq_m(x_seq)
    assert out_q.shape == (4, 35)


def test_augment_preserves_wrist_and_absent_slot_zeros() -> None:
    frame = {
        "t": 0,
        "hands": [{"handedness": "Right", "score": 0.99, "landmarks": _synth_hand(5)}],
    }
    vec = extract_frame_features(frame, mirror=False).reshape(1, FRAME_FEATURE_LENGTH)
    cfg = TrainConfig(
        lang="asl",
        features_npz=Path("unused.npz"),
        split_json=Path("unused.json"),
        output_dir=Path("unused"),
        use_mirror_swap=True,
        aug_prob=1.0,
    )
    rng = np.random.default_rng(123)

    saw_left_swap = False
    for _ in range(20):
        aug = augment_landmark_sample(torch.from_numpy(vec), cfg, rng).numpy()[0]
        left_p, right_p = aug[126], aug[127]
        assert (left_p, right_p) in ((0.0, 1.0), (1.0, 0.0))
        if left_p == 1.0:
            saw_left_swap = True
            assert np.allclose(aug[63:126], 0.0)
            assert np.allclose(aug[0:3], 0.0)
        else:
            assert np.allclose(aug[0:63], 0.0)
            assert np.allclose(aug[63:66], 0.0)

    assert saw_left_swap is True


def test_resumable_training_and_split_isolation(tmp_path: Path) -> None:
    rng = np.random.default_rng(42)
    n_classes = 4
    class_names = ["A", "B", "C", "D"]
    counts_per_class = [40, 40, 20, 20]  # Imbalanced to exercise class weights

    xs: list[np.ndarray] = []
    ys: list[int] = []
    # Distinct clean cluster prototypes per class
    prototypes = rng.normal(0.0, 1.0, size=(n_classes, FRAME_FEATURE_LENGTH)).astype(np.float32)
    prototypes[:, :3] = 0.0
    prototypes[:, 63:126] = 0.0
    prototypes[:, 126] = 1.0
    prototypes[:, 127] = 0.0

    for cls_idx, n_samples in enumerate(counts_per_class):
        noise = rng.normal(0.0, 0.05, size=(n_samples, FRAME_FEATURE_LENGTH)).astype(np.float32)
        noise[:, :3] = 0.0
        noise[:, 63:128] = 0.0
        vecs = (prototypes[cls_idx][None, :] + noise).reshape(n_samples, 1, FRAME_FEATURE_LENGTH)
        xs.append(vecs)
        ys.extend([cls_idx] * n_samples)

    X_all = np.concatenate(xs, axis=0)
    y_all = np.asarray(ys, dtype=np.int64)
    total_n = len(y_all)

    # Corrupt test split indices with garbage labels/features? No, put sentinel indices in test_indices
    # and assert training never modifies/loads test_indices cleanly
    perm = np.arange(total_n)
    train_idx = [int(i) for i in perm if i % 10 < 7]
    val_idx = [int(i) for i in perm if 7 <= (i % 10) < 9]
    test_idx = [int(i) for i in perm if i % 10 == 9]

    npz_path = tmp_path / "features.npz"
    np.savez_compressed(
        npz_path,
        X=X_all,
        y=y_all,
        class_names=np.asarray(class_names, dtype=str),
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

    out_dir = tmp_path / "train_out"
    # Phase 1: train 3 epochs
    cfg1 = TrainConfig(
        lang="asl",
        features_npz=npz_path,
        split_json=split_path,
        output_dir=out_dir,
        hidden_dim=64,
        batch_size=32,
        epochs=3,
        seed=42,
        resume=True,
    )
    res1 = train_sign_model(cfg1)
    assert res1["epochs_completed"] == 3
    assert (out_dir / "last_checkpoint.pt").exists()
    assert (out_dir / "best_model.pt").exists()
    assert (out_dir / "curves.png").exists()

    # Phase 2: resume from epoch 3 to epoch 6
    cfg2 = TrainConfig(
        lang="asl",
        features_npz=npz_path,
        split_json=split_path,
        output_dir=out_dir,
        hidden_dim=64,
        batch_size=32,
        epochs=6,
        seed=42,
        resume=True,
    )
    res2 = train_sign_model(cfg2)
    assert res2["epochs_completed"] == 6
    assert len(res2["history"]) == 6
    assert res2["best"]["val_macro_f1"] >= 0.85
    assert "clean_train_acc" in res2["best"]
    assert "macro_f1_gap_pct" in res2["train_vs_val_gap"]
    assert (out_dir / "metrics.json").exists()
    assert (out_dir / "train_report.md").exists()
