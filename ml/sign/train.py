"""Training pipeline for LinguaBridge Sign Translator (SLICE M3).

Reads extracted features.npz and split.json (train + val ONLY; never touches test
or external sets), trains StaticSignMLP or SequenceSignBiGRU with training-only
augmentations (flip+slot-swap, +-15 deg rotation, 0.9..1.1 scale, gaussian noise),
class-balanced label-smoothed CrossEntropyLoss, AdamW + cosine schedule, early
stopping on val macro-F1, and per-epoch resumable Drive checkpoints.
"""

from __future__ import annotations

import argparse
from dataclasses import asdict, dataclass
import json
import math
from pathlib import Path
import random
from typing import Any, Iterable, Literal

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, Dataset

from ml.sign.features import FRAME_FEATURE_LENGTH, HAND_FEATURE_COUNT, LANDMARK_VECTOR_LENGTH
from ml.sign.model import build_sign_model, count_parameters


@dataclass
class TrainConfig:
    lang: str
    features_npz: Path
    split_json: Path
    output_dir: Path
    mode: Literal["static", "sequence"] = "static"
    hidden_dim: int = 256
    dropout: float = 0.25
    batch_size: int = 256
    epochs: int = 60
    lr: float = 1e-3
    weight_decay: float = 1e-2
    label_smoothing: float = 0.05
    early_stopping_patience: int = 12
    class_weight_power: float = 1.0
    use_mirror_swap: bool = True
    aug_prob: float = 0.8
    rotation_deg: float = 15.0
    scale_min: float = 0.9
    scale_max: float = 1.1
    noise_std: float = 0.015
    time_warp_prob: float = 0.0
    frame_drop_prob: float = 0.0
    seed: int = 42
    resume: bool = True
    num_workers: int = 0


def set_global_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def augment_landmark_sample(x: torch.Tensor, cfg: TrainConfig, rng: np.random.Generator) -> torch.Tensor:
    """Applies training-only geometric/noise augmentations to a `[T, 128]` tensor."""
    out = x.clone()
    t_len = out.shape[0]

    # Sequence-only temporal augmentations when T > 1
    if t_len > 1 and cfg.time_warp_prob > 0.0 and rng.random() < cfg.time_warp_prob:
        rate = float(rng.uniform(0.85, 1.15))
        src_idx = np.clip(np.round(np.linspace(0, t_len - 1, t_len) * rate).astype(int), 0, t_len - 1)
        out = out[torch.from_numpy(src_idx)]
    if t_len > 2 and cfg.frame_drop_prob > 0.0 and rng.random() < cfg.frame_drop_prob:
        keep_mask = rng.random(t_len) > 0.1
        if keep_mask.any():
            last_valid = 0
            for idx in range(t_len):
                if keep_mask[idx]:
                    last_valid = idx
                else:
                    out[idx] = out[last_valid]

    # Horizontal flip + Left<->Right hand slot swap
    if cfg.use_mirror_swap and rng.random() < 0.5:
        left_copy = out[:, :HAND_FEATURE_COUNT].clone()
        right_copy = out[:, HAND_FEATURE_COUNT:LANDMARK_VECTOR_LENGTH].clone()
        out[:, :HAND_FEATURE_COUNT] = right_copy
        out[:, HAND_FEATURE_COUNT:LANDMARK_VECTOR_LENGTH] = left_copy
        out[:, 0:LANDMARK_VECTOR_LENGTH:3] *= -1.0
        lp = out[:, LANDMARK_VECTOR_LENGTH].clone()
        rp = out[:, LANDMARK_VECTOR_LENGTH + 1].clone()
        out[:, LANDMARK_VECTOR_LENGTH] = rp
        out[:, LANDMARK_VECTOR_LENGTH + 1] = lp

    # Small in-plane 2D rotation (+-15 deg), scale (0.9..1.1), and Gaussian jitter on active slots
    if rng.random() < cfg.aug_prob:
        coords = out[:, :LANDMARK_VECTOR_LENGTH].view(t_len, 2, 21, 3)
        theta = math.radians(float(rng.uniform(-cfg.rotation_deg, cfg.rotation_deg)))
        cos_t, sin_t = math.cos(theta), math.sin(theta)
        cx = coords[..., 0].clone()
        cy = coords[..., 1].clone()
        coords[..., 0] = cx * cos_t - cy * sin_t
        coords[..., 1] = cx * sin_t + cy * cos_t

        sx = float(rng.uniform(cfg.scale_min, cfg.scale_max))
        sy = float(rng.uniform(cfg.scale_min, cfg.scale_max))
        sz = float(rng.uniform(cfg.scale_min, cfg.scale_max))
        coords[..., 0] *= sx
        coords[..., 1] *= sy
        coords[..., 2] *= sz

        if cfg.noise_std > 0.0:
            noise = torch.from_numpy(rng.normal(0.0, cfg.noise_std, size=coords.shape).astype(np.float32))
            coords += noise

        # Re-enforce exact wrist origin (index 0) and zero out absent hand slots
        coords[:, :, 0, :] = 0.0
        present = out[:, LANDMARK_VECTOR_LENGTH : LANDMARK_VECTOR_LENGTH + 2].view(t_len, 2, 1, 1)
        coords *= present

    return out


class SignLandmarkDataset(Dataset[tuple[torch.Tensor, torch.Tensor]]):
    """Dataset wrapper isolating a single split and enabling train-only augmentation."""

    def __init__(
        self,
        X: np.ndarray,
        y: np.ndarray,
        augment: bool = False,
        cfg: TrainConfig | None = None,
        seed: int = 42,
    ) -> None:
        self.X = torch.from_numpy(np.ascontiguousarray(X, dtype=np.float32))
        self.y = torch.from_numpy(np.ascontiguousarray(y, dtype=np.int64))
        self.augment = augment
        self.cfg = cfg
        self.seed = seed
        self._rng: np.random.Generator | None = None

    def _get_rng(self) -> np.random.Generator:
        if self._rng is None:
            worker_info = torch.utils.data.get_worker_info()
            worker_id = worker_info.id if worker_info is not None else 0
            self._rng = np.random.default_rng(self.seed + worker_id * 1009)
        return self._rng

    def __len__(self) -> int:
        return int(self.X.shape[0])

    def __getitem__(self, idx: int) -> tuple[torch.Tensor, torch.Tensor]:
        x_item = self.X[idx]
        if self.augment and self.cfg is not None:
            x_item = augment_landmark_sample(x_item, self.cfg, self._get_rng())
        return x_item, self.y[idx]


def compute_class_weights(y_train: np.ndarray, num_classes: int, power: float = 1.0) -> torch.Tensor:
    counts = np.bincount(y_train, minlength=num_classes).astype(np.float64)
    counts = np.maximum(counts, 1.0)
    raw = (float(len(y_train)) / (float(num_classes) * counts)) ** power
    normalized = raw / np.mean(raw)
    return torch.tensor(normalized, dtype=torch.float32)


def compute_classification_metrics(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    class_names: list[str],
) -> dict[str, Any]:
    num_classes = len(class_names)
    cm = np.zeros((num_classes, num_classes), dtype=np.int64)
    np.add.at(cm, (y_true, y_pred), 1)

    total = int(cm.sum())
    acc = float(np.trace(cm) / total) if total > 0 else 0.0

    per_class: list[dict[str, Any]] = []
    f1s: list[float] = []
    recalls: list[float] = []
    for c_idx, name in enumerate(class_names):
        tp = int(cm[c_idx, c_idx])
        support = int(cm[c_idx, :].sum())
        pred_pos = int(cm[:, c_idx].sum())
        recall = float(tp / support) if support > 0 else 0.0
        precision = float(tp / pred_pos) if pred_pos > 0 else 0.0
        f1 = float((2.0 * precision * recall) / (precision + recall)) if (precision + recall) > 0 else 0.0
        if support > 0:
            f1s.append(f1)
            recalls.append(recall)
        per_class.append(
            {
                "class": name,
                "support": support,
                "recall": round(recall, 4),
                "precision": round(precision, 4),
                "f1": round(f1, 4),
            }
        )

    macro_f1 = float(np.mean(f1s)) if f1s else 0.0
    macro_recall = float(np.mean(recalls)) if recalls else 0.0
    worst_5 = sorted(per_class, key=lambda r: (r["recall"], r["f1"], r["class"]))[:5]
    return {
        "accuracy": round(acc, 5),
        "macro_f1": round(macro_f1, 5),
        "macro_recall": round(macro_recall, 5),
        "per_class": per_class,
        "worst_5_by_recall": worst_5,
    }


@torch.no_grad()
def evaluate_loader(
    model: nn.Module,
    loader: DataLoader[tuple[torch.Tensor, torch.Tensor]],
    criterion: nn.Module,
    device: torch.device,
    class_names: list[str],
) -> dict[str, Any]:
    model.eval()
    total_loss = 0.0
    total_items = 0
    all_true: list[np.ndarray] = []
    all_pred: list[np.ndarray] = []

    for xb, yb in loader:
        xb = xb.to(device, non_blocking=True)
        yb = yb.to(device, non_blocking=True)
        logits = model(xb)
        loss = criterion(logits, yb)
        bs = int(yb.shape[0])
        total_loss += float(loss.item()) * bs
        total_items += bs
        all_true.append(yb.cpu().numpy())
        all_pred.append(logits.argmax(dim=1).cpu().numpy())

    y_true = np.concatenate(all_true) if all_true else np.zeros(0, dtype=np.int64)
    y_pred = np.concatenate(all_pred) if all_pred else np.zeros(0, dtype=np.int64)
    metrics = compute_classification_metrics(y_true, y_pred, class_names)
    metrics["loss"] = round(total_loss / max(1, total_items), 5)
    return metrics


def _save_curves_plot(history: list[dict[str, Any]], out_path: Path, lang: str) -> None:
    if not history:
        return
    epochs = [h["epoch"] for h in history]
    fig, axes = plt.subplots(1, 3, figsize=(15, 4.2))

    axes[0].plot(epochs, [h["train_loss"] for h in history], label="Train Loss")
    axes[0].plot(epochs, [h["val_loss"] for h in history], label="Val Loss")
    axes[0].set_title(f"{lang.upper()} Loss")
    axes[0].set_xlabel("Epoch")
    axes[0].legend()
    axes[0].grid(alpha=0.25)

    axes[1].plot(epochs, [h["train_acc"] * 100 for h in history], label="Train Acc %")
    axes[1].plot(epochs, [h["val_acc"] * 100 for h in history], label="Val Acc %")
    axes[1].set_title(f"{lang.upper()} Accuracy (%)")
    axes[1].set_xlabel("Epoch")
    axes[1].legend()
    axes[1].grid(alpha=0.25)

    axes[2].plot(epochs, [h["train_macro_f1"] * 100 for h in history], label="Train Macro-F1 %")
    axes[2].plot(epochs, [h["val_macro_f1"] * 100 for h in history], label="Val Macro-F1 %")
    axes[2].set_title(f"{lang.upper()} Macro-F1 (%)")
    axes[2].set_xlabel("Epoch")
    axes[2].legend()
    axes[2].grid(alpha=0.25)

    plt.tight_layout()
    tmp_png = out_path.with_suffix(".tmp.png")
    fig.savefig(tmp_png, dpi=140)
    plt.close(fig)
    tmp_png.replace(out_path)


def render_train_report_md(summary: dict[str, Any]) -> str:
    lang = summary["language"].upper()
    best = summary["best"]
    gap = summary["train_vs_val_gap"]
    lines = [
        f"# Sign Training Report — {lang} (SLICE M3)",
        "",
        f"- **Architecture**: `{summary['mode']}` (`{summary['param_count']:,}` params < 2,000,000)",
        f"- **Classes (`{summary['num_classes']}`)**: {', '.join(summary['class_names'])}",
        f"- **Dataset split**: `train={summary['splits']['train']}`, `val={summary['splits']['val']}` *(test & external untouched)*",
        f"- **Best epoch**: `{best['epoch']}` / `{summary['epochs_completed']}` (early stop patience `{summary['early_stopping_patience']}`)",
        f"- **Best Val Macro-F1**: **`{best['val_macro_f1']*100:.2f}%`** | **Best Val Acc**: **`{best['val_acc']*100:.2f}%`**",
        f"- **Train @ Best Epoch (clean eval / aug epoch)**: Acc `{best.get('clean_train_acc', best['train_acc'])*100:.2f}%` / `{best['train_acc']*100:.2f}%`, Macro-F1 `{best.get('clean_train_macro_f1', best['train_macro_f1'])*100:.2f}%` / `{best['train_macro_f1']*100:.2f}%`",
        f"- **Train vs Val Gap (clean eval)**: Acc `{gap['acc_gap_pct']:+.2f}%` | Macro-F1 `{gap['macro_f1_gap_pct']:+.2f}%`",
        "",
        "## Worst 5 Val Classes (Recall)",
    ]
    for r in summary["best_val_details"]["worst_5_by_recall"]:
        lines.append(
            f"- `{r['class']}`: recall `{r['recall']*100:.1f}%`, f1 `{r['f1']*100:.1f}%` (val n={r['support']})"
        )

    lines.extend(
        [
            "",
            "## Full Per-Class Val Recall",
            "| Class | Val Support | Recall | Precision | F1 |",
            "| --- | ---: | ---: | ---: | ---: |",
        ]
    )
    for r in summary["best_val_details"]["per_class"]:
        lines.append(
            f"| `{r['class']}` | {r['support']} | {r['recall']*100:.1f}% | {r['precision']*100:.1f}% | {r['f1']*100:.1f}% |"
        )
    return "\n".join(lines) + "\n"


def train_sign_model(cfg: TrainConfig) -> dict[str, Any]:
    """Runs resumable training on train+val splits only; saves checkpoints, curves, and metrics."""
    set_global_seed(cfg.seed)
    output_dir = Path(cfg.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    split_data = json.loads(Path(cfg.split_json).read_text(encoding="utf-8"))
    if not split_data.get("leak_check", {}).get("leak_check_passed", False):
        raise ValueError(f"Refusing to train: leak_check not PASSED in {cfg.split_json}")

    train_idx = np.asarray(split_data["train_indices"], dtype=np.int64)
    val_idx = np.asarray(split_data["val_indices"], dtype=np.int64)
    test_idx = set(split_data.get("test_indices", []))
    assert set(train_idx.tolist()).isdisjoint(test_idx), "Train overlaps test split"
    assert set(val_idx.tolist()).isdisjoint(test_idx), "Val overlaps test split"

    with np.load(cfg.features_npz, allow_pickle=False) as npz:
        X_all = np.asarray(npz["X"], dtype=np.float32)
        y_all = np.asarray(npz["y"], dtype=np.int64)
        class_names = [str(c) for c in npz["class_names"].tolist()]

    X_train, y_train = X_all[train_idx], y_all[train_idx]
    X_val, y_val = X_all[val_idx], y_all[val_idx]
    num_classes = len(class_names)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = build_sign_model(
        mode=cfg.mode,
        num_classes=num_classes,
        input_dim=int(X_all.shape[-1]),
        hidden_dim=cfg.hidden_dim,
        dropout=cfg.dropout,
    ).to(device)
    param_count = count_parameters(model)

    class_weights = compute_class_weights(y_train, num_classes, power=cfg.class_weight_power).to(device)
    train_criterion = nn.CrossEntropyLoss(weight=class_weights, label_smoothing=cfg.label_smoothing)
    val_criterion = nn.CrossEntropyLoss()

    optimizer = torch.optim.AdamW(model.parameters(), lr=cfg.lr, weight_decay=cfg.weight_decay)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(
        optimizer, T_max=max(1, cfg.epochs), eta_min=max(1e-6, cfg.lr * 0.01)
    )

    gen = torch.Generator()
    gen.manual_seed(cfg.seed)
    train_ds = SignLandmarkDataset(X_train, y_train, augment=True, cfg=cfg, seed=cfg.seed)
    val_ds = SignLandmarkDataset(X_val, y_val, augment=False, cfg=None, seed=cfg.seed)
    train_loader = DataLoader(
        train_ds,
        batch_size=cfg.batch_size,
        shuffle=True,
        num_workers=cfg.num_workers,
        pin_memory=(device.type == "cuda"),
        generator=gen,
    )
    val_loader = DataLoader(
        val_ds,
        batch_size=max(cfg.batch_size, 512),
        shuffle=False,
        num_workers=cfg.num_workers,
        pin_memory=(device.type == "cuda"),
    )

    last_ckpt_path = output_dir / "last_checkpoint.pt"
    best_ckpt_path = output_dir / "best_model.pt"

    start_epoch = 1
    best_val_f1 = -1.0
    best_epoch = 0
    best_train_acc = 0.0
    best_train_f1 = 0.0
    best_val_acc = 0.0
    best_val_details: dict[str, Any] = {}
    epochs_no_improve = 0
    history: list[dict[str, Any]] = []

    if cfg.resume and last_ckpt_path.exists():
        ckpt = torch.load(last_ckpt_path, map_location=device, weights_only=False)
        model.load_state_dict(ckpt["model_state"])
        optimizer.load_state_dict(ckpt["optimizer_state"])
        scheduler.load_state_dict(ckpt["scheduler_state"])
        start_epoch = int(ckpt["epoch"]) + 1
        best_val_f1 = float(ckpt["best_val_macro_f1"])
        best_epoch = int(ckpt["best_epoch"])
        best_train_acc = float(ckpt["best_train_acc"])
        best_train_f1 = float(ckpt["best_train_f1"])
        best_val_acc = float(ckpt["best_val_acc"])
        best_val_details = ckpt["best_val_details"]
        epochs_no_improve = int(ckpt["epochs_no_improve"])
        history = list(ckpt["history"])
        print(f"Resumed {cfg.lang.upper()} from epoch {ckpt['epoch']} (best val macro-F1={best_val_f1:.4f})")

    if epochs_no_improve >= cfg.early_stopping_patience:
        print(
            f"Already early-stopped at epoch {start_epoch - 1} "
            f"(best epoch={best_epoch}, val macro-F1={best_val_f1*100:.2f}%)."
        )
        start_epoch = cfg.epochs + 1

    for epoch in range(start_epoch, cfg.epochs + 1):
        model.train()
        running_loss = 0.0
        total_tr = 0
        tr_true_parts: list[np.ndarray] = []
        tr_pred_parts: list[np.ndarray] = []

        for xb, yb in train_loader:
            xb = xb.to(device, non_blocking=True)
            yb = yb.to(device, non_blocking=True)
            optimizer.zero_grad(set_to_none=True)
            logits = model(xb)
            loss = train_criterion(logits, yb)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=2.0)
            optimizer.step()

            bs = int(yb.shape[0])
            running_loss += float(loss.item()) * bs
            total_tr += bs
            tr_true_parts.append(yb.detach().cpu().numpy())
            tr_pred_parts.append(logits.detach().argmax(dim=1).cpu().numpy())

        scheduler.step()
        train_metrics = compute_classification_metrics(
            np.concatenate(tr_true_parts), np.concatenate(tr_pred_parts), class_names
        )
        train_loss = running_loss / max(1, total_tr)

        val_metrics = evaluate_loader(model, val_loader, val_criterion, device, class_names)
        current_lr = float(optimizer.param_groups[0]["lr"])

        epoch_row = {
            "epoch": epoch,
            "lr": round(current_lr, 7),
            "train_loss": round(train_loss, 5),
            "train_acc": train_metrics["accuracy"],
            "train_macro_f1": train_metrics["macro_f1"],
            "val_loss": val_metrics["loss"],
            "val_acc": val_metrics["accuracy"],
            "val_macro_f1": val_metrics["macro_f1"],
        }
        history.append(epoch_row)

        improved = val_metrics["macro_f1"] > (best_val_f1 + 1e-4)
        if improved:
            best_val_f1 = float(val_metrics["macro_f1"])
            best_epoch = epoch
            best_train_acc = float(train_metrics["accuracy"])
            best_train_f1 = float(train_metrics["macro_f1"])
            best_val_acc = float(val_metrics["accuracy"])
            best_val_details = val_metrics
            epochs_no_improve = 0

            tmp_best = output_dir / "best_model.tmp.pt"
            torch.save(
                {
                    "model_state": model.state_dict(),
                    "language": cfg.lang,
                    "mode": cfg.mode,
                    "input_dim": int(X_all.shape[-1]),
                    "hidden_dim": cfg.hidden_dim,
                    "dropout": cfg.dropout,
                    "num_classes": num_classes,
                    "class_names": class_names,
                    "param_count": param_count,
                    "best_epoch": best_epoch,
                    "best_val_macro_f1": best_val_f1,
                    "best_val_acc": best_val_acc,
                    "config": {k: str(v) if isinstance(v, Path) else v for k, v in asdict(cfg).items()},
                },
                tmp_best,
            )
            tmp_best.replace(best_ckpt_path)
        else:
            epochs_no_improve += 1

        # Save resumable checkpoint EVERY epoch
        tmp_last = output_dir / "last_checkpoint.tmp.pt"
        torch.save(
            {
                "epoch": epoch,
                "model_state": model.state_dict(),
                "optimizer_state": optimizer.state_dict(),
                "scheduler_state": scheduler.state_dict(),
                "best_val_macro_f1": best_val_f1,
                "best_epoch": best_epoch,
                "best_train_acc": best_train_acc,
                "best_train_f1": best_train_f1,
                "best_val_acc": best_val_acc,
                "best_val_details": best_val_details,
                "epochs_no_improve": epochs_no_improve,
                "history": history,
            },
            tmp_last,
        )
        tmp_last.replace(last_ckpt_path)

        print(
            f"Epoch {epoch:03d}/{cfg.epochs:03d} | lr={current_lr:.2e} | "
            f"tr_loss={train_loss:.4f} tr_acc={train_metrics['accuracy']*100:.2f}% tr_f1={train_metrics['macro_f1']*100:.2f}% | "
            f"va_loss={val_metrics['loss']:.4f} va_acc={val_metrics['accuracy']*100:.2f}% va_f1={val_metrics['macro_f1']*100:.2f}%"
            f"{' [*]' if improved else ''}"
        )

        if epochs_no_improve >= cfg.early_stopping_patience:
            print(f"Early stopping triggered at epoch {epoch} (no val macro-F1 gain for {cfg.early_stopping_patience} epochs)")
            break

    # Evaluate clean (unaugmented, eval mode) best checkpoint on train for exact train-vs-val gap
    if best_ckpt_path.exists():
        best_ckpt = torch.load(best_ckpt_path, map_location=device, weights_only=False)
        model.load_state_dict(best_ckpt["model_state"])
    clean_train_loader = DataLoader(
        SignLandmarkDataset(X_train, y_train, augment=False, cfg=None, seed=cfg.seed),
        batch_size=max(cfg.batch_size, 512),
        shuffle=False,
        num_workers=cfg.num_workers,
    )
    clean_train_metrics = evaluate_loader(model, clean_train_loader, val_criterion, device, class_names)

    curves_path = output_dir / "curves.png"
    _save_curves_plot(history, curves_path, cfg.lang)

    summary = {
        "language": cfg.lang,
        "mode": cfg.mode,
        "param_count": param_count,
        "num_classes": num_classes,
        "class_names": class_names,
        "splits": {"train": int(len(train_idx)), "val": int(len(val_idx))},
        "class_weights": {cls: round(float(w), 4) for cls, w in zip(class_names, class_weights.tolist())},
        "early_stopping_patience": cfg.early_stopping_patience,
        "epochs_completed": history[-1]["epoch"] if history else 0,
        "best": {
            "epoch": best_epoch,
            "val_macro_f1": best_val_f1,
            "val_acc": best_val_acc,
            "train_macro_f1": best_train_f1,
            "train_acc": best_train_acc,
            "clean_train_macro_f1": clean_train_metrics["macro_f1"],
            "clean_train_acc": clean_train_metrics["accuracy"],
        },
        "train_vs_val_gap": {
            "acc_gap_pct": round((clean_train_metrics["accuracy"] - best_val_acc) * 100.0, 3),
            "macro_f1_gap_pct": round((clean_train_metrics["macro_f1"] - best_val_f1) * 100.0, 3),
            "aug_epoch_acc_gap_pct": round((best_train_acc - best_val_acc) * 100.0, 3),
            "aug_epoch_f1_gap_pct": round((best_train_f1 - best_val_f1) * 100.0, 3),
        },
        "best_val_details": best_val_details,
        "history": history,
        "artifacts": {
            "best_model": str(best_ckpt_path),
            "last_checkpoint": str(last_ckpt_path),
            "curves_png": str(curves_path),
        },
    }

    (output_dir / "metrics.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    (output_dir / "train_report.md").write_text(render_train_report_md(summary), encoding="utf-8")
    return summary


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="LinguaBridge Sign Trainer (SLICE M3)")
    parser.add_argument("--lang", required=True)
    parser.add_argument("--features-npz", required=True, type=Path)
    parser.add_argument("--split-json", required=True, type=Path)
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--mode", default="static", choices=["static", "sequence"])
    parser.add_argument("--epochs", type=int, default=60)
    parser.add_argument("--batch-size", type=int, default=256)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--no-resume", action="store_true")
    args = parser.parse_args(list(argv) if argv is not None else None)

    cfg = TrainConfig(
        lang=args.lang,
        features_npz=args.features_npz,
        split_json=args.split_json,
        output_dir=args.output_dir,
        mode=args.mode,
        epochs=args.epochs,
        batch_size=args.batch_size,
        lr=args.lr,
        seed=args.seed,
        resume=not args.no_resume,
    )
    summary = train_sign_model(cfg)
    print(render_train_report_md(summary))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
