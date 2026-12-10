"""Evaluation, calibration, robustness, and GO/NO-GO gating for Sign Translator (SLICE M4).

Fits temperature scaling and confidence threshold strictly on VAL, evaluates internal
TEST once and external test separately (never mixed), reports classifier-only AND
honest end-to-end accuracy (counting MediaPipe 0-hand drops as errors), tests
robustness (mirror, rotation, landmark noise, and optional image brightness),
benchmarks CPU latency, writes eval_report.{json,md} and PNG diagnostics, and issues
an honest per-set GO or NO-GO against the 90% target.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
import json
import math
from pathlib import Path
import time
from typing import Any, Iterable, Sequence

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from PIL import Image, ImageEnhance, ImageOps
import torch
import torch.nn as nn

from ml.sign.features import (
    FRAME_FEATURE_LENGTH,
    LANDMARK_VECTOR_LENGTH,
    extract_frame_features,
    flip_frame_features,
)
from ml.sign.model import build_sign_model

TARGET_ACCURACY = 0.90


@dataclass
class EvalConfig:
    lang: str
    checkpoint_path: Path
    features_npz: Path
    split_json: Path
    output_dir: Path
    extract_summary_json: Path | None = None
    external_features_npz: Path | None = None
    external_extract_summary_json: Path | None = None
    raw_images_root: Path | None = None
    external_raw_images_root: Path | None = None
    mediapipe_model_path: Path | None = None
    target_precision: float = 0.99
    min_threshold: float = 0.65
    target_top1_gate: float = TARGET_ACCURACY
    brightness_sample_size: int = 200
    seed: int = 42


def _load_model_from_checkpoint(checkpoint_path: Path, device: torch.device) -> tuple[nn.Module, dict[str, Any]]:
    ckpt = torch.load(checkpoint_path, map_location=device, weights_only=False)
    model = build_sign_model(
        mode=str(ckpt["mode"]),
        num_classes=int(ckpt["num_classes"]),
        input_dim=int(ckpt["input_dim"]),
        hidden_dim=int(ckpt.get("hidden_dim", 256)),
        dropout=float(ckpt.get("dropout", 0.25)),
    ).to(device)
    model.load_state_dict(ckpt["model_state"])
    model.eval()
    return model, ckpt


@torch.no_grad()
def _collect_logits(
    model: nn.Module,
    X: np.ndarray,
    device: torch.device,
    batch_size: int = 512,
) -> np.ndarray:
    model.eval()
    logits_parts: list[np.ndarray] = []
    n = int(X.shape[0])
    for start in range(0, n, batch_size):
        xb = torch.from_numpy(np.ascontiguousarray(X[start : start + batch_size], dtype=np.float32)).to(device)
        out = model(xb).cpu().numpy()
        logits_parts.append(out)
    return np.concatenate(logits_parts, axis=0) if logits_parts else np.zeros((0, 0), dtype=np.float32)


def _softmax_np(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    scaled = logits.astype(np.float64) / max(1e-6, float(temperature))
    scaled -= np.max(scaled, axis=1, keepdims=True)
    exps = np.exp(scaled)
    return (exps / np.sum(exps, axis=1, keepdims=True)).astype(np.float64)


def compute_ece(probs: np.ndarray, y_true: np.ndarray, n_bins: int = 10) -> float:
    if len(y_true) == 0:
        return 0.0
    conf = np.max(probs, axis=1)
    preds = np.argmax(probs, axis=1)
    correct = (preds == y_true).astype(np.float64)
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    for b in range(n_bins):
        lo, hi = edges[b], edges[b + 1]
        if b == 0:
            mask = (conf >= lo) & (conf <= hi)
        else:
            mask = (conf > lo) & (conf <= hi)
        if np.any(mask):
            ece += (np.sum(mask) / len(y_true)) * abs(float(np.mean(correct[mask])) - float(np.mean(conf[mask])))
    return float(ece)


def fit_temperature_scaling(logits_val: np.ndarray, y_val: np.ndarray) -> dict[str, Any]:
    """Fits scalar temperature T > 0 strictly on validation logits via L-BFGS."""
    logits_t = torch.from_numpy(np.ascontiguousarray(logits_val, dtype=np.float32))
    targets_t = torch.from_numpy(np.ascontiguousarray(y_val, dtype=np.int64))
    nll_fn = nn.CrossEntropyLoss()

    nll_before = float(nll_fn(logits_t, targets_t).item())
    probs_before = _softmax_np(logits_val, 1.0)
    ece_before = compute_ece(probs_before, y_val)

    log_temp = nn.Parameter(torch.zeros(1, dtype=torch.float32))
    optimizer = torch.optim.LBFGS([log_temp], lr=0.05, max_iter=150)

    def closure() -> torch.Tensor:
        optimizer.zero_grad()
        temp = torch.exp(log_temp).clamp(min=0.25, max=10.0)
        loss = nll_fn(logits_t / temp, targets_t)
        loss.backward()
        return loss

    optimizer.step(closure)
    temperature = float(torch.exp(log_temp).clamp(min=0.25, max=10.0).item())
    nll_after = float(nll_fn(logits_t / temperature, targets_t).item())
    probs_after = _softmax_np(logits_val, temperature)
    ece_after = compute_ece(probs_after, y_val)

    return {
        "temperature": round(temperature, 4),
        "val_nll_before": round(nll_before, 5),
        "val_nll_after": round(nll_after, 5),
        "val_ece_before": round(ece_before, 5),
        "val_ece_after": round(ece_after, 5),
    }


def choose_confidence_threshold(
    probs_val: np.ndarray,
    y_val: np.ndarray,
    target_precision: float = 0.99,
    min_threshold: float = 0.65,
) -> dict[str, Any]:
    """Selects confidence threshold on VAL ONLY to hit target precision while maximizing coverage."""
    conf = np.max(probs_val, axis=1)
    preds = np.argmax(probs_val, axis=1)
    correct = preds == y_val

    sweep: list[dict[str, float]] = []
    best_tau: float | None = None
    best_cov = -1.0

    for raw_t in np.linspace(0.40, 0.98, 59):
        tau = round(float(raw_t), 2)
        mask = conf >= tau
        cov = float(np.mean(mask)) if len(conf) else 0.0
        prec = float(np.mean(correct[mask])) if np.any(mask) else 0.0
        if tau in {0.50, 0.60, 0.65, 0.70, 0.75, 0.80, 0.85, 0.90, 0.95}:
            sweep.append(
                {
                    "threshold": tau,
                    "coverage_pct": round(cov * 100.0, 2),
                    "accepted_precision_pct": round(prec * 100.0, 2),
                }
            )
        if tau >= min_threshold and cov > 0.0 and prec >= target_precision:
            if cov > best_cov:
                best_cov = cov
                best_tau = tau

    hit_target = best_tau is not None
    if best_tau is None:
        # Fallback: maximize F-score / precision * sqrt(coverage) above min_threshold
        fallback_score = -1.0
        for raw_t in np.linspace(min_threshold, 0.98, 34):
            tau = round(float(raw_t), 2)
            mask = conf >= tau
            cov = float(np.mean(mask))
            if cov < 0.25:
                continue
            prec = float(np.mean(correct[mask]))
            score = prec * math.sqrt(cov)
            if score > fallback_score:
                fallback_score = score
                best_tau = tau
        if best_tau is None:
            best_tau = round(float(min_threshold), 2)

    final_mask = conf >= best_tau
    return {
        "recommended_threshold": float(best_tau),
        "target_precision": float(target_precision),
        "target_reached_on_val": hit_target,
        "val_coverage_pct": round(float(np.mean(final_mask)) * 100.0, 2),
        "val_accepted_precision_pct": round(
            float(np.mean(correct[final_mask])) * 100.0 if np.any(final_mask) else 0.0, 2
        ),
        "sweep": sweep,
    }


def _evaluate_predictions(
    logits: np.ndarray,
    y_true: np.ndarray,
    class_names: Sequence[str],
    temperature: float,
    threshold: float,
    retention_by_class: dict[str, dict[str, Any]] | None = None,
    exact_pre_drop_by_class: bool = False,
) -> tuple[dict[str, Any], np.ndarray]:
    """Computes classifier metrics, confused pairs, coverage, and honest end-to-end accuracy."""
    num_classes = len(class_names)
    probs = _softmax_np(logits, temperature)
    preds = np.argmax(probs, axis=1)
    conf = np.max(probs, axis=1)

    top1 = float(np.mean(preds == y_true)) if len(y_true) else 0.0
    k = min(3, num_classes)
    top3_idx = np.argsort(logits, axis=1)[:, -k:]
    top3 = float(np.mean([y_true[i] in top3_idx[i] for i in range(len(y_true))])) if len(y_true) else 0.0

    cm = np.zeros((num_classes, num_classes), dtype=np.int64)
    np.add.at(cm, (y_true, preds), 1)

    per_class: list[dict[str, Any]] = []
    f1s: list[float] = []
    recalls: list[float] = []
    e2e_recalls: list[float] = []
    total_pre_drop_expected = 0.0
    total_kept = int(len(y_true))
    total_correct = int(np.trace(cm))

    for c_idx, cls in enumerate(class_names):
        tp = int(cm[c_idx, c_idx])
        sup = int(cm[c_idx, :].sum())
        pred_pos = int(cm[:, c_idx].sum())
        rec = float(tp / sup) if sup > 0 else 0.0
        prec = float(tp / pred_pos) if pred_pos > 0 else 0.0
        f1 = float((2.0 * prec * rec) / (prec + rec)) if (prec + rec) > 0 else 0.0
        if sup > 0:
            f1s.append(f1)
            recalls.append(rec)

        cls_ret = None
        e2e_rec = None
        if retention_by_class and cls in retention_by_class:
            ret_row = retention_by_class[cls]
            after_dedupe = float(ret_row["total_after_dedupe"])
            kept_all = float(ret_row["kept"])
            ret_frac = (kept_all / after_dedupe) if after_dedupe > 0 else 0.0
            cls_ret = round(ret_frac * 100.0, 2)
            if exact_pre_drop_by_class:
                total_pre_drop_expected += after_dedupe
                e2e_rec = float(tp / after_dedupe) if after_dedupe > 0 else 0.0
            else:
                pre_for_split = (sup / ret_frac) if ret_frac > 0 else float(sup)
                total_pre_drop_expected += pre_for_split
                e2e_rec = rec * ret_frac
            if sup > 0:
                e2e_recalls.append(e2e_rec)

        per_class.append(
            {
                "class": cls,
                "support": sup,
                "correct": tp,
                "recall": round(rec, 4),
                "precision": round(prec, 4),
                "f1": round(f1, 4),
                "mediapipe_retention_pct": cls_ret,
                "end_to_end_recall": round(e2e_rec, 4) if e2e_rec is not None else None,
            }
        )

    macro_f1 = float(np.mean(f1s)) if f1s else 0.0
    macro_recall = float(np.mean(recalls)) if recalls else 0.0

    # Top 10 most confused off-diagonal pairs
    confused_pairs: list[dict[str, Any]] = []
    for t_idx in range(num_classes):
        row_sum = int(cm[t_idx, :].sum())
        for p_idx in range(num_classes):
            if t_idx == p_idx:
                continue
            cnt = int(cm[t_idx, p_idx])
            if cnt > 0:
                confused_pairs.append(
                    {
                        "true": class_names[t_idx],
                        "pred": class_names[p_idx],
                        "count": cnt,
                        "row_pct": round(100.0 * cnt / row_sum, 2) if row_sum > 0 else 0.0,
                    }
                )
    confused_pairs.sort(key=lambda r: (-r["count"], -r["row_pct"], r["true"], r["pred"]))

    worst_10 = sorted(per_class, key=lambda r: (r["recall"], r["f1"], r["class"]))[:10]

    acc_mask = conf >= threshold
    cov = float(np.mean(acc_mask)) if len(conf) else 0.0
    sel_prec = float(np.mean(preds[acc_mask] == y_true[acc_mask])) if np.any(acc_mask) else 0.0

    end_to_end_summary: dict[str, Any] | None = None
    if retention_by_class and total_pre_drop_expected > 0:
        e2e_top1 = float(total_correct / total_pre_drop_expected)
        e2e_macro = float(np.mean(e2e_recalls)) if e2e_recalls else 0.0
        dropped_est = max(0, int(round(total_pre_drop_expected - total_kept)))
        end_to_end_summary = {
            "mode": "exact_external_counts" if exact_pre_drop_by_class else "retention_adjusted_test_counts",
            "kept_samples": total_kept,
            "dropped_zero_hand_samples": dropped_est,
            "pre_drop_total_samples": int(round(total_pre_drop_expected)),
            "end_to_end_top1": round(e2e_top1, 5),
            "end_to_end_macro_recall": round(e2e_macro, 5),
        }

    result = {
        "samples_evaluated": total_kept,
        "classifier_only": {
            "top1": round(top1, 5),
            "top3": round(top3, 5),
            "macro_f1": round(macro_f1, 5),
            "macro_recall": round(macro_recall, 5),
        },
        "calibrated_threshold": {
            "threshold": threshold,
            "temperature": temperature,
            "coverage_pct": round(cov * 100.0, 2),
            "accepted_precision_pct": round(sel_prec * 100.0, 2),
            "ece": round(compute_ece(probs, y_true), 5),
        },
        "end_to_end": end_to_end_summary,
        "worst_10_classes": worst_10,
        "top_10_confused_pairs": confused_pairs[:10],
        "per_class": per_class,
    }
    return result, cm


def _rotate_and_noise_X(
    X: np.ndarray,
    angle_deg: float = 0.0,
    noise_std: float = 0.0,
    mirror_swap: bool = False,
    seed: int = 42,
) -> np.ndarray:
    """Applies deterministic evaluation-only robustness perturbations to [N, T, 128]."""
    out = np.asarray(X, dtype=np.float32).copy()
    if mirror_swap:
        out = flip_frame_features(out)

    if abs(angle_deg) > 1e-6:
        n_s, t_l, _ = out.shape
        coords = out[:, :, :LANDMARK_VECTOR_LENGTH].reshape(n_s, t_l, 2, 21, 3)
        rad = math.radians(angle_deg)
        c, s = math.cos(rad), math.sin(rad)
        cx = coords[..., 0].copy()
        cy = coords[..., 1].copy()
        coords[..., 0] = cx * c - cy * s
        coords[..., 1] = cx * s + cy * c
        coords[:, :, :, 0, :] = 0.0
        present = out[:, :, LANDMARK_VECTOR_LENGTH : LANDMARK_VECTOR_LENGTH + 2].reshape(n_s, t_l, 2, 1, 1)
        coords *= present

    if noise_std > 0.0:
        rng = np.random.default_rng(seed)
        n_s, t_l, _ = out.shape
        coords = out[:, :, :LANDMARK_VECTOR_LENGTH].reshape(n_s, t_l, 2, 21, 3)
        coords += rng.normal(0.0, noise_std, size=coords.shape).astype(np.float32)
        coords[:, :, :, 0, :] = 0.0
        present = out[:, :, LANDMARK_VECTOR_LENGTH : LANDMARK_VECTOR_LENGTH + 2].reshape(n_s, t_l, 2, 1, 1)
        coords *= present

    return out


def run_landmark_robustness(
    model: nn.Module,
    X: np.ndarray,
    y: np.ndarray,
    class_names: Sequence[str],
    device: torch.device,
) -> dict[str, Any]:
    """Tests model invariance under mirrored hands, rotations (+-12 deg), and landmark noise."""
    scenarios: list[tuple[str, np.ndarray]] = [
        ("clean", X),
        ("mirrored_left_right_swap", _rotate_and_noise_X(X, mirror_swap=True)),
        ("rotated_plus_12deg", _rotate_and_noise_X(X, angle_deg=12.0)),
        ("rotated_minus_12deg", _rotate_and_noise_X(X, angle_deg=-12.0)),
        ("landmark_noise_std_0.02", _rotate_and_noise_X(X, noise_std=0.02, seed=42)),
    ]
    out: dict[str, Any] = {}
    for name, X_pert in scenarios:
        logits = _collect_logits(model, X_pert, device)
        preds = np.argmax(logits, axis=1)
        acc = float(np.mean(preds == y)) if len(y) else 0.0
        cm = np.zeros((len(class_names), len(class_names)), dtype=np.int64)
        np.add.at(cm, (y, preds), 1)
        f1s = []
        for idx in range(len(class_names)):
            tp = int(cm[idx, idx])
            sup = int(cm[idx, :].sum())
            pp = int(cm[:, idx].sum())
            if sup > 0:
                p = tp / pp if pp > 0 else 0.0
                r = tp / sup
                f1s.append((2 * p * r / (p + r)) if (p + r) > 0 else 0.0)
        out[name] = {
            "top1_pct": round(acc * 100.0, 2),
            "macro_f1_pct": round((float(np.mean(f1s)) if f1s else 0.0) * 100.0, 2),
        }
    return out


def run_brightness_robustness(
    model: nn.Module,
    source_files: Sequence[str],
    y: np.ndarray,
    raw_images_root: Path,
    mediapipe_model_path: Path,
    device: torch.device,
    sample_size: int = 200,
    seed: int = 42,
) -> dict[str, Any] | None:
    """Optional end-to-end brightness check (brighter 1.4x / darker 0.55x) if raw images exist."""
    if not raw_images_root.exists() or not mediapipe_model_path.exists() or len(y) == 0:
        return None

    from ml.sign.extract import HandLandmarkerRunner

    rng = np.random.default_rng(seed)
    chosen = rng.choice(len(y), size=min(sample_size, len(y)), replace=False)

    factors = {"darker_0.55x": 0.55, "normal_1.0x": 1.0, "brighter_1.45x": 1.45}
    results: dict[str, Any] = {}

    with HandLandmarkerRunner(model_path=mediapipe_model_path, running_mode="IMAGE") as runner:
        for label, factor in factors.items():
            detected = 0
            correct = 0
            tested = 0
            for idx in chosen:
                img_path = raw_images_root / str(source_files[int(idx)])
                if not img_path.exists():
                    continue
                tested += 1
                with Image.open(img_path) as im:
                    rgb_img = ImageOps.exif_transpose(im).convert("RGB")
                    if abs(factor - 1.0) > 1e-3:
                        rgb_img = ImageEnhance.Brightness(rgb_img).enhance(factor)
                    rgb = np.asarray(rgb_img, dtype=np.uint8)
                frame = runner.detect_rgb(rgb, 0)
                if not frame.get("hands"):
                    continue
                detected += 1
                vec = extract_frame_features(frame, mirror=False).reshape(1, 1, FRAME_FEATURE_LENGTH)
                logits = _collect_logits(model, vec, device)
                if int(np.argmax(logits[0])) == int(y[int(idx)]):
                    correct += 1

            results[label] = {
                "tested": tested,
                "mediapipe_detected_pct": round(100.0 * detected / tested, 2) if tested else 0.0,
                "classifier_on_detected_pct": round(100.0 * correct / detected, 2) if detected else 0.0,
                "end_to_end_pct": round(100.0 * correct / tested, 2) if tested else 0.0,
            }
    return results


def measure_cpu_latency(checkpoint_path: Path, t_len: int = 1, runs: int = 400) -> dict[str, float]:
    """Benchmarks single-window CPU inference latency (ms per window)."""
    cpu = torch.device("cpu")
    model, _ = _load_model_from_checkpoint(checkpoint_path, cpu)
    sample = torch.randn(1, t_len, FRAME_FEATURE_LENGTH, device=cpu)
    with torch.no_grad():
        for _ in range(30):
            _ = model(sample)
        times_ms: list[float] = []
        for _ in range(runs):
            t0 = time.perf_counter()
            _ = model(sample)
            times_ms.append((time.perf_counter() - t0) * 1000.0)
    arr = np.asarray(times_ms, dtype=np.float64)
    return {
        "runs": runs,
        "mean_ms": round(float(np.mean(arr)), 4),
        "p50_ms": round(float(np.percentile(arr, 50)), 4),
        "p95_ms": round(float(np.percentile(arr, 95)), 4),
    }


def _save_confusion_matrix_png(cm: np.ndarray, class_names: Sequence[str], title: str, out_path: Path) -> None:
    row_sums = np.maximum(cm.sum(axis=1, keepdims=True), 1)
    norm_cm = cm.astype(np.float64) / row_sums
    fig, ax = plt.subplots(figsize=(11, 9.5))
    im = ax.imshow(norm_cm, cmap="YlOrRd", vmin=0.0, vmax=1.0)
    plt.colorbar(im, ax=ax, fraction=0.046, pad=0.04, label="Row-Normalized Recall")
    ticks = np.arange(len(class_names))
    ax.set_xticks(ticks)
    ax.set_yticks(ticks)
    ax.set_xticklabels(class_names, fontsize=8, rotation=45, ha="right")
    ax.set_yticklabels(class_names, fontsize=8)
    ax.set_xlabel("Predicted Class")
    ax.set_ylabel("True Class")
    ax.set_title(title)

    for i in range(len(class_names)):
        val = norm_cm[i, i] * 100.0
        txt_color = "white" if norm_cm[i, i] > 0.55 else "black"
        ax.text(i, i, f"{val:.0f}", ha="center", va="center", color=txt_color, fontsize=6.5)

    plt.tight_layout()
    fig.savefig(out_path, dpi=150)
    plt.close(fig)


def _save_calibration_plot(calib: dict[str, Any], logits_val: np.ndarray, y_val: np.ndarray, out_path: Path) -> None:
    temp = float(calib["temperature"])
    probs_before = _softmax_np(logits_val, 1.0)
    probs_after = _softmax_np(logits_val, temp)

    fig, axes = plt.subplots(1, 2, figsize=(11.5, 4.5))
    for probs, label in ((probs_before, f"Before (ECE={calib['val_ece_before']:.4f})"),
                         (probs_after, f"After T={temp:.2f} (ECE={calib['val_ece_after']:.4f})")):
        conf = np.max(probs, axis=1)
        correct = (np.argmax(probs, axis=1) == y_val).astype(np.float64)
        bins = np.linspace(0.0, 1.0, 11)
        xs, ys = [], []
        for b in range(10):
            m = (conf >= bins[b]) & (conf <= bins[b + 1]) if b == 0 else (conf > bins[b]) & (conf <= bins[b + 1])
            if np.any(m):
                xs.append(float(np.mean(conf[m])))
                ys.append(float(np.mean(correct[m])))
        axes[0].plot(xs, ys, marker="o", label=label)
    axes[0].plot([0, 1], [0, 1], "--", color="gray", label="Ideal")
    axes[0].set_title("VAL Reliability Diagram")
    axes[0].set_xlabel("Confidence")
    axes[0].set_ylabel("Accuracy")
    axes[0].legend(fontsize=8)
    axes[0].grid(alpha=0.25)

    sweep = calib["threshold_selection"]["sweep"]
    axes[1].plot([r["threshold"] for r in sweep], [r["accepted_precision_pct"] for r in sweep], marker="o", label="Accepted Precision %")
    axes[1].plot([r["threshold"] for r in sweep], [r["coverage_pct"] for r in sweep], marker="s", label="Coverage %")
    axes[1].axvline(calib["threshold_selection"]["recommended_threshold"], color="red", linestyle="--", label=f"Chosen tau={calib['threshold_selection']['recommended_threshold']}")
    axes[1].set_title("VAL Precision vs Coverage")
    axes[1].set_xlabel("Threshold")
    axes[1].set_ylabel("Percent (%)")
    axes[1].legend(fontsize=8)
    axes[1].grid(alpha=0.25)

    plt.tight_layout()
    fig.savefig(out_path, dpi=140)
    plt.close(fig)


def _save_worst_classes_visual(
    eval_res: dict[str, Any],
    source_files: Sequence[str],
    y_true: np.ndarray,
    preds: np.ndarray,
    class_names: Sequence[str],
    raw_images_root: Path | None,
    out_path: Path,
    title: str,
) -> None:
    """Saves 10 worst classes thumbnails (with missed examples if available) or recall bar chart."""
    worst_10 = eval_res["worst_10_classes"]
    worst_classes = [w["class"] for w in worst_10]

    # Try rendering a 2x5 thumbnail grid of real images from the 10 worst classes
    if raw_images_root is not None and raw_images_root.exists():
        fig, axes = plt.subplots(2, 5, figsize=(13, 5.6))
        rendered_any = False
        for ax, w in zip(axes.ravel(), worst_10):
            ax.axis("off")
            cls_idx = class_names.index(w["class"])
            cls_indices = np.where(y_true == cls_idx)[0]
            mis_indices = [i for i in cls_indices if int(preds[i]) != cls_idx]
            pick_idx = mis_indices[0] if mis_indices else (int(cls_indices[0]) if len(cls_indices) else None)
            if pick_idx is not None:
                img_path = raw_images_root / str(source_files[pick_idx])
                if img_path.exists():
                    with Image.open(img_path) as im:
                        ax.imshow(ImageOps.exif_transpose(im).convert("RGB"))
                    pred_lbl = class_names[int(preds[pick_idx])]
                    status = f"pred={pred_lbl}" if mis_indices else "sample"
                    ax.set_title(f"{w['class']}: rec={w['recall']*100:.1f}% ({status})", fontsize=9)
                    rendered_any = True
                    continue
            ax.set_title(f"{w['class']}: rec={w['recall']*100:.1f}%", fontsize=9)
        if rendered_any:
            fig.suptitle(title, fontsize=12, fontweight="bold")
            plt.tight_layout()
            fig.savefig(out_path, dpi=140)
            plt.close(fig)
            return
        plt.close(fig)

    # Fallback bar chart when raw images are absent locally
    fig, ax = plt.subplots(figsize=(9, 4.2))
    recalls = [w["recall"] * 100.0 for w in worst_10]
    ax.barh(worst_classes[::-1], recalls[::-1], color="#d97706")
    ax.set_xlim(0, 105)
    ax.axvline(90.0, color="red", linestyle="--", label="90% target")
    ax.set_xlabel("Recall (%)")
    ax.set_title(title)
    ax.legend()
    plt.tight_layout()
    fig.savefig(out_path, dpi=140)
    plt.close(fig)


def _assess_go_nogo(set_name: str, eval_res: dict[str, Any], target: float = TARGET_ACCURACY) -> dict[str, Any]:
    cls_top1 = float(eval_res["classifier_only"]["top1"])
    e2e = eval_res.get("end_to_end")
    e2e_top1 = float(e2e["end_to_end_top1"]) if e2e else cls_top1

    classifier_pass = cls_top1 >= target
    end_to_end_pass = e2e_top1 >= target
    overall_go = classifier_pass and end_to_end_pass

    recs: list[str] = []
    if not end_to_end_pass and e2e:
        recs.append(
            f"MediaPipe 0-hand drop bottleneck on {set_name}: classifier-only is {cls_top1*100:.2f}%, "
            f"but end-to-end drops to {e2e_top1*100:.2f}% because {e2e['dropped_zero_hand_samples']}/"
            f"{e2e['pre_drop_total_samples']} images yielded 0 hands. Do NOT relax MediaPipe thresholds blindly; "
            "add varied-scale / partial-occlusion / lighting-balanced capture frames or document camera distance/framing UX."
        )
    if not classifier_pass:
        worst_str = ", ".join(f"{w['class']} ({w['recall']*100:.1f}%)" for w in eval_res["worst_10_classes"][:5])
        pairs_str = ", ".join(f"{p['true']}->{p['pred']} ({p['count']})" for p in eval_res["top_10_confused_pairs"][:5])
        recs.append(
            f"Classifier Top-1 on {set_name} is {cls_top1*100:.2f}% (< {target*100:.0f}%). "
            f"Collect diverse multi-signer webcam data matching real camera angle/background (current train data comes from "
            f"few capture sessions); focus on weakest classes [{worst_str}] and top confusions [{pairs_str}]."
        )
        if not recs:
            recs.append("Retrain with multi-signer samples + domain randomization.")

    return {
        "set": set_name,
        "target_pct": round(target * 100.0, 1),
        "classifier_top1_pct": round(cls_top1 * 100.0, 2),
        "end_to_end_top1_pct": round(e2e_top1 * 100.0, 2) if e2e else None,
        "classifier_gate": "GO" if classifier_pass else "NO-GO",
        "end_to_end_gate": "GO" if end_to_end_pass else "NO-GO",
        "overall_gate": "GO" if overall_go else "NO-GO",
        "recommendations": recs,
    }


def render_eval_report_md(report: dict[str, Any]) -> str:
    cal = report["calibration"]
    thr = cal["threshold_selection"]
    lat = report["cpu_latency"]

    lines = [
        f"# Sign Evaluation & Calibration Report — {report['language'].upper()} (SLICE M4)",
        "",
        "## Calibration (Fitted on VAL ONLY)",
        f"- **Temperature scaling**: `T = {cal['temperature']}` | Val NLL `{cal['val_nll_before']} -> {cal['val_nll_after']}` | Val ECE `{cal['val_ece_before']} -> {cal['val_ece_after']}`",
        f"- **Chosen confidence threshold**: **`{thr['recommended_threshold']}`** (target precision `{thr['target_precision']*100:.1f}%`, target reached on val: `{thr['target_reached_on_val']}`)",
        f"- **VAL coverage @ threshold**: `{thr['val_coverage_pct']}%` | **VAL accepted precision**: `{thr['val_accepted_precision_pct']}%`",
        f"- **CPU Latency (`batch=1`)**: mean `{lat['mean_ms']} ms`, p50 `{lat['p50_ms']} ms`, p95 `{lat['p95_ms']} ms` per window",
        "",
    ]

    for key, label in (("internal_test", "Internal TEST Split (Untouched Until Now)"),
                       ("external_test", "External Test Set (asl_dataset a-z — Strictly Separate)")):
        res = report.get(key)
        if not res:
            continue
        cls_m = res["classifier_only"]
        e2e = res.get("end_to_end")
        cal_m = res["calibrated_threshold"]
        gate = report["gates"][key]

        lines.extend(
            [
                f"## {label}",
                f"- **Samples evaluated**: `{res['samples_evaluated']}` kept",
                f"- **Classifier-only (detected hands)**: Top-1 **`{cls_m['top1']*100:.2f}%`** | Top-3 `{cls_m['top3']*100:.2f}%` | Macro-F1 **`{cls_m['macro_f1']*100:.2f}%`**",
            ]
        )
        if e2e:
            lines.append(
                f"- **END-TO-END (counting {e2e['dropped_zero_hand_samples']} 0-hand MediaPipe drops as errors out of {e2e['pre_drop_total_samples']})**: "
                f"Top-1 **`{e2e['end_to_end_top1']*100:.2f}%`** | Macro-Recall `{e2e['end_to_end_macro_recall']*100:.2f}%` *({e2e['mode']})*"
            )
        lines.extend(
            [
                f"- **At threshold `tau={cal_m['threshold']}`**: Coverage `{cal_m['coverage_pct']}%` | Accepted Precision `{cal_m['accepted_precision_pct']}%` | ECE `{cal_m['ece']}`",
                f"- **VERDICT (`>= {gate['target_pct']}%`)**: Classifier=`{gate['classifier_gate']}`, End-to-End=`{gate['end_to_end_gate']}` -> **Overall: `{gate['overall_gate']}`**",
                "- **Top 10 Confused Pairs**: " + (
                    ", ".join(f"{p['true']}->{p['pred']} ({p['count']})" for p in res["top_10_confused_pairs"]) or "None"
                ),
                "- **Worst 10 Classes (Recall)**: " + ", ".join(
                    f"{w['class']} {w['recall']*100:.1f}%" for w in res["worst_10_classes"]
                ),
            ]
        )
        if gate["recommendations"]:
            lines.append("- **Recommendations**:")
            for rec in gate["recommendations"]:
                lines.append(f"  - {rec}")
        lines.append("")

        lines.append(f"### Full Per-Class Metrics — {key}")
        lines.append("| Class | Support | Precision | Recall | F1 | MP Retention | E2E Recall |")
        lines.append("| --- | ---: | ---: | ---: | ---: | ---: | ---: |")
        for r in res["per_class"]:
            ret_s = f"{r['mediapipe_retention_pct']:.1f}%" if r["mediapipe_retention_pct"] is not None else "n/a"
            e2e_s = f"{r['end_to_end_recall']*100:.1f}%" if r["end_to_end_recall"] is not None else "n/a"
            lines.append(
                f"| `{r['class']}` | {r['support']} | {r['precision']*100:.1f}% | {r['recall']*100:.1f}% | {r['f1']*100:.1f}% | {ret_s} | {e2e_s} |"
            )
        lines.append("")

    if report.get("robustness"):
        lines.append("## Robustness Checks")
        for set_k, rob in report["robustness"].items():
            lines.append(f"### `{set_k}` Landmark Perturbations")
            for scen, m in rob.items():
                lines.append(f"- `{scen}`: Top-1 `{m['top1_pct']}%`, Macro-F1 `{m['macro_f1_pct']}%`")
            lines.append("")
    if report.get("brightness_robustness"):
        lines.append("### Brightness Perturbations (End-to-End with MediaPipe)")
        for label_k, bm in report["brightness_robustness"].items():
            lines.append(
                f"- `{label_k}` (n={bm['tested']}): MP detected `{bm['mediapipe_detected_pct']}%`, "
                f"classifier on detected `{bm['classifier_on_detected_pct']}%`, end-to-end `{bm['end_to_end_pct']}%`"
            )
        lines.append("")

    return "\n".join(lines) + "\n"


def run_evaluation(cfg: EvalConfig) -> dict[str, Any]:
    """Runs VAL calibration + one-shot TEST evaluation + optional external set & robustness checks."""
    out_dir = Path(cfg.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    model, ckpt = _load_model_from_checkpoint(Path(cfg.checkpoint_path), device)
    class_names = [str(c) for c in ckpt["class_names"]]

    split_data = json.loads(Path(cfg.split_json).read_text(encoding="utf-8"))
    val_idx = np.asarray(split_data["val_indices"], dtype=np.int64)
    test_idx = np.asarray(split_data["test_indices"], dtype=np.int64)

    with np.load(cfg.features_npz, allow_pickle=False) as npz:
        X_all = np.asarray(npz["X"], dtype=np.float32)
        y_all = np.asarray(npz["y"], dtype=np.int64)
        src_all = npz["source_file"].tolist() if "source_file" in npz else [""] * len(y_all)
        npz_classes = [str(c) for c in npz["class_names"].tolist()]
        assert npz_classes == class_names, "Class order mismatch between checkpoint and features.npz"

    X_val, y_val = X_all[val_idx], y_all[val_idx]
    X_test, y_test = X_all[test_idx], y_all[test_idx]
    src_test = [src_all[i] for i in test_idx.tolist()]

    # 1. Calibration strictly on VAL
    logits_val = _collect_logits(model, X_val, device)
    temp_info = fit_temperature_scaling(logits_val, y_val)
    temperature = float(temp_info["temperature"])
    probs_val = _softmax_np(logits_val, temperature)
    thresh_info = choose_confidence_threshold(
        probs_val,
        y_val,
        target_precision=cfg.target_precision,
        min_threshold=cfg.min_threshold,
    )
    calibration = {**temp_info, "threshold_selection": thresh_info}
    chosen_tau = float(thresh_info["recommended_threshold"])
    _save_calibration_plot(calibration, logits_val, y_val, out_dir / "calibration_reliability.png")

    # Optional retention table for honest end-to-end math
    internal_ret = None
    if cfg.extract_summary_json and Path(cfg.extract_summary_json).exists():
        ext_sum = json.loads(Path(cfg.extract_summary_json).read_text(encoding="utf-8"))
        internal_ret = ext_sum.get("detection", {}).get("per_class_retention")

    # 2. Evaluate internal TEST ONCE
    logits_test = _collect_logits(model, X_test, device)
    test_preds = np.argmax(logits_test, axis=1)
    internal_eval, cm_test = _evaluate_predictions(
        logits_test,
        y_test,
        class_names,
        temperature=temperature,
        threshold=chosen_tau,
        retention_by_class=internal_ret,
        exact_pre_drop_by_class=False,
    )
    _save_confusion_matrix_png(
        cm_test, class_names, f"{cfg.lang.upper()} Internal TEST Confusion Matrix", out_dir / "confusion_matrix_test.png"
    )
    _save_worst_classes_visual(
        internal_eval,
        src_test,
        y_test,
        test_preds,
        class_names,
        cfg.raw_images_root,
        out_dir / "worst_classes_test.png",
        f"{cfg.lang.upper()} Internal TEST — 10 Worst Classes",
    )

    robustness: dict[str, Any] = {
        "internal_test": run_landmark_robustness(model, X_test, y_test, class_names, device)
    }
    gates: dict[str, Any] = {
        "internal_test": _assess_go_nogo("internal_test", internal_eval, target=cfg.target_top1_gate)
    }

    # 3. Evaluate EXTERNAL set separately if provided
    external_eval = None
    if cfg.external_features_npz and Path(cfg.external_features_npz).exists():
        with np.load(cfg.external_features_npz, allow_pickle=False) as ext_npz:
            X_ext = np.asarray(ext_npz["X"], dtype=np.float32)
            ext_y_labels = [str(l) for l in ext_npz["y_labels"].tolist()]
            ext_src = ext_npz["source_file"].tolist() if "source_file" in ext_npz else [""] * len(ext_y_labels)
        cls_to_idx = {c: i for i, c in enumerate(class_names)}
        keep_mask = [lbl in cls_to_idx for lbl in ext_y_labels]
        X_ext = X_ext[keep_mask]
        y_ext = np.asarray([cls_to_idx[lbl] for lbl, m in zip(ext_y_labels, keep_mask) if m], dtype=np.int64)
        src_ext = [s for s, m in zip(ext_src, keep_mask) if m]

        ext_ret = None
        if cfg.external_extract_summary_json and Path(cfg.external_extract_summary_json).exists():
            esum = json.loads(Path(cfg.external_extract_summary_json).read_text(encoding="utf-8"))
            ext_ret = esum.get("detection", {}).get("per_class_retention")

        logits_ext = _collect_logits(model, X_ext, device)
        ext_preds = np.argmax(logits_ext, axis=1)
        external_eval, cm_ext = _evaluate_predictions(
            logits_ext,
            y_ext,
            class_names,
            temperature=temperature,
            threshold=chosen_tau,
            retention_by_class=ext_ret,
            exact_pre_drop_by_class=True,
        )
        _save_confusion_matrix_png(
            cm_ext,
            class_names,
            f"{cfg.lang.upper()} EXTERNAL (asl_dataset) Confusion Matrix",
            out_dir / "confusion_matrix_external.png",
        )
        _save_worst_classes_visual(
            external_eval,
            src_ext,
            y_ext,
            ext_preds,
            class_names,
            cfg.external_raw_images_root,
            out_dir / "worst_classes_external.png",
            f"{cfg.lang.upper()} EXTERNAL — 10 Worst Classes",
        )
        robustness["external_test"] = run_landmark_robustness(model, X_ext, y_ext, class_names, device)
        gates["external_test"] = _assess_go_nogo("external_test", external_eval, target=cfg.target_top1_gate)

    # 4. Optional image brightness robustness + CPU latency benchmark
    brightness_rob = None
    if cfg.raw_images_root and cfg.mediapipe_model_path:
        brightness_rob = run_brightness_robustness(
            model,
            src_test,
            y_test,
            Path(cfg.raw_images_root),
            Path(cfg.mediapipe_model_path),
            device,
            sample_size=cfg.brightness_sample_size,
            seed=cfg.seed,
        )

    cpu_lat = measure_cpu_latency(Path(cfg.checkpoint_path), t_len=int(X_test.shape[1]))

    report: dict[str, Any] = {
        "language": cfg.lang,
        "checkpoint": str(cfg.checkpoint_path),
        "calibration": calibration,
        "cpu_latency": cpu_lat,
        "internal_test": internal_eval,
        "external_test": external_eval,
        "robustness": robustness,
        "brightness_robustness": brightness_rob,
        "gates": gates,
    }

    (out_dir / "eval_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    (out_dir / "eval_report.md").write_text(render_eval_report_md(report), encoding="utf-8")
    return report


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="LinguaBridge Sign Evaluator & Calibrator (SLICE M4)")
    parser.add_argument("--lang", required=True)
    parser.add_argument("--checkpoint", required=True, type=Path)
    parser.add_argument("--features-npz", required=True, type=Path)
    parser.add_argument("--split-json", required=True, type=Path)
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--extract-summary", type=Path, default=None)
    parser.add_argument("--external-features", type=Path, default=None)
    parser.add_argument("--external-summary", type=Path, default=None)
    args = parser.parse_args(list(argv) if argv is not None else None)

    report = run_evaluation(
        EvalConfig(
            lang=args.lang,
            checkpoint_path=args.checkpoint,
            features_npz=args.features_npz,
            split_json=args.split_json,
            output_dir=args.output_dir,
            extract_summary_json=args.extract_summary,
            external_features_npz=args.external_features,
            external_extract_summary_json=args.external_summary,
        )
    )
    print(render_eval_report_md(report))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
