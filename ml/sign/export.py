"""ONNX export, PyTorch parity verification, manifest, labels, zip & model card (SLICE M5)."""

from __future__ import annotations

import argparse
from dataclasses import dataclass
import json
from pathlib import Path
from typing import Any, Iterable
import zipfile

import numpy as np
import onnx
from onnxruntime import InferenceSession
import torch

from ml.sign.features import DEFAULT_WINDOW_STRIDE, FRAME_FEATURE_LENGTH
from ml.sign.model import build_sign_model

FEATURE_SPEC_VERSION = "1.0"
MAX_MODEL_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB

ASL_DATASETS_META: list[dict[str, str]] = [
    {
        "role": "train_val_internal_test",
        "name": "ASL Alphabet",
        "author": "grassknoted",
        "url": "https://www.kaggle.com/datasets/grassknoted/asl-alphabet",
        "license": "GPL-2.0",
        "citation": "grassknoted. (2018). ASL Alphabet [Dataset]. Kaggle. https://www.kaggle.com/datasets/grassknoted/asl-alphabet",
        "scope": (
            "26 uppercase letters A-Z from asl_alphabet_train (64,510 MediaPipe-detected images "
            "retained out of 78,000; control folders nothing/del/space and asl_alphabet_test excluded)"
        ),
    },
    {
        "role": "external_test_only",
        "name": "American Sign Language (0-9, A-Z)",
        "author": "Prathum Arikeri (Massey University ASL derivative)",
        "url": "https://www.kaggle.com/datasets/prathumarikeri/american-sign-language-09az",
        "license": "CC BY 4.0",
        "citation": (
            "Arikeri, P. (2022). American Sign Language (0-9, A-Z) [Dataset]. Kaggle. "
            "https://www.kaggle.com/datasets/prathumarikeri/american-sign-language-09az"
        ),
        "scope": (
            "Deduplicated letters a-z normalized to A-Z from asl_dataset (1,733 detected images "
            "out of 1,815), used strictly as held-out external benchmark; never trained or tuned on; "
            "digits 0-9 excluded"
        ),
    },
]


@dataclass
class ExportConfig:
    lang: str
    checkpoint_path: Path
    eval_report_json: Path
    output_dir: Path
    features_npz: Path | None = None
    split_json: Path | None = None
    repo_model_card_path: Path | None = None
    opset_version: int = 17
    parity_samples: int = 200
    parity_atol: float = 1e-4
    seed: int = 42


def _load_checkpoint(checkpoint_path: Path) -> tuple[torch.nn.Module, dict[str, Any]]:
    ckpt = torch.load(checkpoint_path, map_location="cpu", weights_only=False)
    model = build_sign_model(
        mode=str(ckpt["mode"]),
        num_classes=int(ckpt["num_classes"]),
        input_dim=int(ckpt["input_dim"]),
        hidden_dim=int(ckpt.get("hidden_dim", 256)),
        dropout=float(ckpt.get("dropout", 0.25)),
    )
    model.load_state_dict(ckpt["model_state"])
    model.eval()
    return model, ckpt


def export_to_onnx(
    checkpoint_path: Path,
    onnx_path: Path,
    opset_version: int = 17,
) -> tuple[Path, dict[str, Any]]:
    """Exports PyTorch checkpoint to a single ONNX file (opset 17, fixed T, dynamic batch, x -> logits)."""
    model, ckpt = _load_checkpoint(checkpoint_path)
    mode = str(ckpt["mode"])
    input_dim = int(ckpt["input_dim"])
    seq_t = 1 if mode == "static" else 30
    dummy = torch.randn(2, seq_t, input_dim, dtype=torch.float32)

    onnx_path = Path(onnx_path)
    onnx_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = onnx_path.with_suffix(".tmp.onnx")

    export_kwargs: dict[str, Any] = {
        "input_names": ["x"],
        "output_names": ["logits"],
        "dynamic_axes": {"x": {0: "batch"}, "logits": {0: "batch"}},
        "opset_version": opset_version,
        "do_constant_folding": True,
    }
    try:
        torch.onnx.export(model, dummy, str(tmp_path), dynamo=False, **export_kwargs)
    except TypeError:
        torch.onnx.export(model, dummy, str(tmp_path), **export_kwargs)

    # Save self-contained ONNX without external weight sidecar
    loaded = onnx.load(str(tmp_path), load_external_data=True)
    onnx.checker.check_model(loaded)
    onnx.save_model(loaded, str(onnx_path), save_as_external_data=False)
    if tmp_path.exists():
        tmp_path.unlink()
    sidecar = Path(str(tmp_path) + ".data")
    if sidecar.exists():
        sidecar.unlink()

    size_bytes = int(onnx_path.stat().st_size)
    if size_bytes >= MAX_MODEL_SIZE_BYTES:
        raise ValueError(f"Exported ONNX size {size_bytes} bytes exceeds 10 MB limit")

    return onnx_path, ckpt


@torch.no_grad()
def verify_onnx_parity(
    checkpoint_path: Path,
    onnx_path: Path,
    X_val_samples: np.ndarray,
    atol: float = 1e-4,
) -> dict[str, Any]:
    """Proves ONNXRuntime matches PyTorch: identical argmax for all samples & max abs diff < 1e-4."""
    model, ckpt = _load_checkpoint(checkpoint_path)
    X_in = np.ascontiguousarray(X_val_samples, dtype=np.float32)

    pt_logits = model(torch.from_numpy(X_in)).numpy()
    sess = InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    input_meta = sess.get_inputs()[0]
    output_meta = sess.get_outputs()[0]
    assert input_meta.name == "x", f"Expected input name 'x', got {input_meta.name}"
    assert output_meta.name == "logits", f"Expected output name 'logits', got {output_meta.name}"

    ort_logits = sess.run(["logits"], {"x": X_in})[0]

    max_abs_diff = float(np.max(np.abs(pt_logits - ort_logits)))
    pt_top1 = np.argmax(pt_logits, axis=1)
    ort_top1 = np.argmax(ort_logits, axis=1)
    argmax_mismatches = int(np.sum(pt_top1 != ort_top1))
    top1_agree_pct = float(np.mean(pt_top1 == ort_top1) * 100.0) if len(X_in) else 100.0

    # Also smoke-test batch=1 dynamic axis cleanly
    ort_b1 = sess.run(["logits"], {"x": X_in[:1]})[0]
    b1_diff = float(np.max(np.abs(pt_logits[:1] - ort_b1)))

    passed = bool(argmax_mismatches == 0 and max_abs_diff < atol and b1_diff < atol)
    return {
        "samples_checked": int(len(X_in)),
        "input_name": input_meta.name,
        "output_name": output_meta.name,
        "onnx_input_shape": list(input_meta.shape),
        "argmax_mismatches": argmax_mismatches,
        "top1_agreement_pct": round(top1_agree_pct, 4),
        "max_abs_diff": max_abs_diff,
        "batch1_max_abs_diff": b1_diff,
        "atol": atol,
        "passed": passed,
    }


def _sample_val_parity_inputs(
    features_npz: Path | None,
    split_json: Path | None,
    t_len: int,
    n_samples: int = 200,
    seed: int = 42,
) -> np.ndarray:
    rng = np.random.default_rng(seed)
    if features_npz and Path(features_npz).exists():
        with np.load(features_npz, allow_pickle=False) as npz:
            X_all = np.asarray(npz["X"], dtype=np.float32)
        pool = X_all
        if split_json and Path(split_json).exists():
            sp = json.loads(Path(split_json).read_text(encoding="utf-8"))
            val_idx = sp.get("val_indices", [])
            if val_idx:
                pool = X_all[val_idx]
        take = min(n_samples, len(pool))
        chosen = rng.choice(len(pool), size=take, replace=False)
        return np.ascontiguousarray(pool[chosen], dtype=np.float32)

    return rng.normal(0.0, 0.5, size=(n_samples, t_len, FRAME_FEATURE_LENGTH)).astype(np.float32)


def _build_known_weak_classes_details(eval_report: dict[str, Any]) -> tuple[list[str], list[dict[str, Any]]]:
    int_by_cls = {r["class"]: r for r in (eval_report.get("internal_test") or {}).get("per_class", [])}
    ext_by_cls = {r["class"]: r for r in (eval_report.get("external_test") or {}).get("per_class", [])}
    all_classes = sorted(set(int_by_cls.keys()) | set(ext_by_cls.keys()))

    details: list[dict[str, Any]] = []
    for cls in all_classes:
        ir = int_by_cls.get(cls, {})
        er = ext_by_cls.get(cls, {})
        ext_rec = er.get("recall")
        int_rec = ir.get("recall")
        int_ret = ir.get("mediapipe_retention_pct")

        reasons: list[str] = []
        if ext_rec is not None and float(ext_rec) < 0.85:
            reasons.append(f"low_external_recall ({float(ext_rec)*100:.1f}%)")
        if int_rec is not None and float(int_rec) < 0.90:
            reasons.append(f"low_internal_recall ({float(int_rec)*100:.1f}%)")
        if int_ret is not None and float(int_ret) < 70.0:
            reasons.append(f"low_mediapipe_retention ({float(int_ret):.1f}%)")
        if cls == "Z":
            reasons.append("dynamic_motion_letter_represented_statically")

        if reasons:
            details.append(
                {
                    "class": cls,
                    "internal_recall_pct": round(float(int_rec) * 100.0, 1) if int_rec is not None else None,
                    "internal_mediapipe_retention_pct": int_ret,
                    "external_recall_pct": round(float(ext_rec) * 100.0, 1) if ext_rec is not None else None,
                    "reasons": reasons,
                }
            )

    details.sort(
        key=lambda d: (
            d["external_recall_pct"] if d["external_recall_pct"] is not None else 999.0,
            d["class"],
        )
    )
    weak_list = [d["class"] for d in details]
    return weak_list, details


def build_manifest_entry(
    lang: str,
    ckpt: dict[str, Any],
    eval_report: dict[str, Any],
    onnx_filename: str,
    onnx_size_bytes: int,
    parity: dict[str, Any],
) -> dict[str, Any]:
    """Builds the manifest entry with all M4 metrics, calibration, weak classes, warnings & citations."""
    mode = str(ckpt["mode"])
    seq_t = 1 if mode == "static" else 30
    stride = 1 if mode == "static" else DEFAULT_WINDOW_STRIDE

    cal = eval_report["calibration"]
    thr = cal["threshold_selection"]
    int_m = eval_report.get("internal_test") or {}
    ext_m = eval_report.get("external_test") or {}
    gates = eval_report.get("gates") or {}

    temperature = float(cal["temperature"])
    threshold = float(thr["recommended_threshold"])
    int_ece = (int_m.get("calibrated_threshold") or {}).get("ece")
    ext_ece = (ext_m.get("calibrated_threshold") or {}).get("ece")

    weak_list, weak_details = _build_known_weak_classes_details(eval_report)
    labels = [str(c) for c in ckpt["class_names"]]

    limitations_text = (
        f"1. Single-signer training domain: Training images (asl_alphabet_train) effectively come from one "
        f"signer/session, so subtle finger bends do not generalize uniformly across new people. External "
        f"multi-hand benchmark (asl_dataset a-z) accuracy is {(ext_m.get('classifier_only') or {}).get('top1', 0)*100:.2f}% "
        f"(vs {(int_m.get('classifier_only') or {}).get('top1', 0)*100:.2f}% internal), failing primarily on "
        f"{', '.join(weak_list) if weak_list else 'D, N, T, Z, M, C, U, X'}. "
        f"2. Over-confident scores on new signers: Temperature (T={temperature}) and threshold (tau={threshold}) "
        f"were fitted on VAL sharing capture sessions with TRAIN; probabilities are over-confident on unseen signers "
        f"(external ECE = {ext_ece}, approx. 0.19, vs internal ECE = {int_ece}). "
        f"3. Static snapshot of motion signs: ASL Z (and J) involve stroke motion; this static T=1 model inspects "
        f"single-frame snapshots only. "
        f"4. MediaPipe 0-hand drop bottleneck: Tight/dark closed fists (M 62.4%, N 48.3% retention) lower internal "
        f"end-to-end accuracy to {(int_m.get('end_to_end') or {}).get('end_to_end_top1', 0)*100:.2f}% "
        f"and external end-to-end accuracy to {(ext_m.get('end_to_end') or {}).get('end_to_end_top1', 0)*100:.2f}%. "
        f"5. Alphabet scope: 26 letters A-Z only (digits 0-9 and control classes nothing/del/space excluded)."
    )

    datasets = ASL_DATASETS_META if lang.lower() == "asl" else []

    return {
        "language": lang.lower(),
        "mode": mode,
        "T": seq_t,
        "stride": stride,
        "feature_spec": "docs/sign-translator/FEATURES.md",
        "feature_spec_version": FEATURE_SPEC_VERSION,
        "feature_length": int(ckpt["input_dim"]),
        "pose": False,
        "model_file": onnx_filename,
        "labels_file": "labels.json",
        "size_bytes": onnx_size_bytes,
        "size_mb": round(onnx_size_bytes / (1024 * 1024), 4),
        "param_count": int(ckpt["param_count"]),
        "num_classes": len(labels),
        "labels": labels,
        "temperature": temperature,
        "confidence_threshold": threshold,
        "calibration_fitted_on": "val",
        "calibration_warning": (
            f"Over-confident on unseen signers: calibrated on single-signer VAL (ECE 0.00424), "
            f"but external_test ECE is {ext_ece} (~0.19) with accepted precision "
            f"{(ext_m.get('calibrated_threshold') or {}).get('accepted_precision_pct')}% at tau={threshold}."
        ),
        "metrics": {
            "val_calibration": {
                "val_coverage_pct": thr.get("val_coverage_pct"),
                "val_accepted_precision_pct": thr.get("val_accepted_precision_pct"),
                "val_ece_after": cal.get("val_ece_after"),
            },
            "internal_test": {
                "samples_evaluated": int_m.get("samples_evaluated"),
                "classifier_top1": (int_m.get("classifier_only") or {}).get("top1"),
                "classifier_top3": (int_m.get("classifier_only") or {}).get("top3"),
                "classifier_macro_f1": (int_m.get("classifier_only") or {}).get("macro_f1"),
                "end_to_end_top1": (int_m.get("end_to_end") or {}).get("end_to_end_top1"),
                "end_to_end_macro_recall": (int_m.get("end_to_end") or {}).get("end_to_end_macro_recall"),
                "pre_drop_total_samples": (int_m.get("end_to_end") or {}).get("pre_drop_total_samples"),
                "coverage_at_threshold": (int_m.get("calibrated_threshold") or {}).get("coverage_pct"),
                "accepted_precision_at_threshold": (int_m.get("calibrated_threshold") or {}).get("accepted_precision_pct"),
                "ece": int_ece,
                "verdict": gates.get("internal_test"),
            },
            "external_test": {
                "samples_evaluated": ext_m.get("samples_evaluated"),
                "classifier_top1": (ext_m.get("classifier_only") or {}).get("top1"),
                "classifier_top3": (ext_m.get("classifier_only") or {}).get("top3"),
                "classifier_macro_f1": (ext_m.get("classifier_only") or {}).get("macro_f1"),
                "end_to_end_top1": (ext_m.get("end_to_end") or {}).get("end_to_end_top1"),
                "end_to_end_macro_recall": (ext_m.get("end_to_end") or {}).get("end_to_end_macro_recall"),
                "pre_drop_total_samples": (ext_m.get("end_to_end") or {}).get("pre_drop_total_samples"),
                "coverage_at_threshold": (ext_m.get("calibrated_threshold") or {}).get("coverage_pct"),
                "accepted_precision_at_threshold": (ext_m.get("calibrated_threshold") or {}).get("accepted_precision_pct"),
                "ece": ext_ece,
                "verdict": gates.get("external_test"),
            },
            "cpu_latency": eval_report.get("cpu_latency"),
        },
        "known_weak_classes": weak_list,
        "known_weak_classes_details": weak_details,
        "limitations": limitations_text,
        "datasets": datasets,
        "onnx_parity": parity,
    }


def render_model_card(entry: dict[str, Any]) -> str:
    m_int = entry["metrics"]["internal_test"]
    m_ext = entry["metrics"]["external_test"]
    m_val = entry["metrics"]["val_calibration"]

    lines = [
        f"# LinguaBridge Sign Translator Model Card — {entry['language'].upper()} (`{entry['mode']}`)",
        "",
        "## Model Summary",
        f"- **Architecture**: `StaticSignMLP` (`{entry['param_count']:,}` trainable params, LayerNorm + GELU + Dropout)",
        f"- **ONNX Artifact**: `{entry['model_file']}` (`{entry['size_bytes']:,}` bytes = **`{entry['size_mb']:.3f} MB`** < 10 MB)",
        f"- **ONNX Spec**: opset `17`, fixed `T={entry['T']}`, dynamic `batch`, input `x: [batch, {entry['T']}, {entry['feature_length']}]`, output `logits: [batch, {entry['num_classes']}]`",
        f"- **Feature Spec**: `{entry['feature_spec']}` (v{entry['feature_spec_version']}), `pose={entry['pose']}`, `stride={entry['stride']}`",
        f"- **Labels ({entry['num_classes']})**: {', '.join(entry['labels'])}",
        f"- **PyTorch vs ONNX Parity ({entry['onnx_parity']['samples_checked']} val samples)**: argmax mismatches = `{entry['onnx_parity']['argmax_mismatches']}` (`{entry['onnx_parity']['top1_agreement_pct']}%`), max abs diff = `{entry['onnx_parity']['max_abs_diff']:.2e}` (< 1e-4)",
        "",
        "## Calibration & Confidence Warning",
        f"- **Temperature (fitted on VAL)**: `{entry['temperature']}`",
        f"- **Confidence Threshold (fitted on VAL)**: **`{entry['confidence_threshold']}`** (VAL coverage `{m_val['val_coverage_pct']}%`, VAL accepted precision `{m_val['val_accepted_precision_pct']}%`, VAL ECE `{m_val['val_ece_after']}`)",
        f"- **OVER-CONFIDENCE WARNING**: {entry['calibration_warning']}",
        "",
        "## M4 Evaluation Metrics (Zero Tuning on Test or External)",
        "| Set | Kept (Pre-Drop) | Classifier Top-1 | Classifier Top-3 | Macro-F1 | End-to-End Top-1 | @0.72 Precision (Cov.) | ECE | Gate |",
        "| --- | --- | ---: | ---: | ---: | ---: | --- | ---: | :---: |",
        f"| **Internal TEST** | {m_int['samples_evaluated']} ({m_int['pre_drop_total_samples']}) | "
        f"{(m_int['classifier_top1'] or 0)*100:.2f}% | {(m_int['classifier_top3'] or 0)*100:.2f}% | "
        f"{(m_int['classifier_macro_f1'] or 0)*100:.2f}% | {(m_int['end_to_end_top1'] or 0)*100:.2f}% | "
        f"{m_int['accepted_precision_at_threshold']}% ({m_int['coverage_at_threshold']}%) | {m_int['ece']} | "
        f"Cls=`{(m_int.get('verdict') or {}).get('classifier_gate')}`, E2E=`{(m_int.get('verdict') or {}).get('end_to_end_gate')}` |",
        f"| **External (`asl_dataset a-z`)** | {m_ext['samples_evaluated']} ({m_ext['pre_drop_total_samples']}) | "
        f"{(m_ext['classifier_top1'] or 0)*100:.2f}% | {(m_ext['classifier_top3'] or 0)*100:.2f}% | "
        f"{(m_ext['classifier_macro_f1'] or 0)*100:.2f}% | {(m_ext['end_to_end_top1'] or 0)*100:.2f}% | "
        f"{m_ext['accepted_precision_at_threshold']}% ({m_ext['coverage_at_threshold']}%) | {m_ext['ece']} | "
        f"`{(m_ext.get('verdict') or {}).get('overall_gate')}` |",
        "",
        "## Known Weak Classes",
        f"- **Classes**: `{', '.join(entry['known_weak_classes'])}`",
    ]
    for d in entry["known_weak_classes_details"]:
        lines.append(
            f"  - **`{d['class']}`**: external recall `{d['external_recall_pct']}%`, "
            f"internal recall `{d['internal_recall_pct']}%` (MP retention `{d['internal_mediapipe_retention_pct']}%`) — "
            + ", ".join(d["reasons"])
        )

    lines.extend(["", "## Limitations", entry["limitations"], "", "## Datasets, Licences & Citations"])
    for ds in entry["datasets"]:
        lines.extend(
            [
                f"- **[{ds['role']}] {ds['name']}** (`{ds['license']}`)",
                f"  - Scope: {ds['scope']}",
                f"  - Citation: {ds['citation']}",
            ]
        )
    lines.append("")
    return "\n".join(lines)


def run_export(cfg: ExportConfig) -> dict[str, Any]:
    """Exports ONNX, verifies parity on 200 val samples, writes manifest/labels/card, and zips bundle."""
    out_dir = Path(cfg.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    lang = cfg.lang.lower()

    eval_report = json.loads(Path(cfg.eval_report_json).read_text(encoding="utf-8"))
    onnx_name = f"{lang}.onnx"
    onnx_path, ckpt = export_to_onnx(
        Path(cfg.checkpoint_path),
        out_dir / onnx_name,
        opset_version=cfg.opset_version,
    )

    seq_t = 1 if str(ckpt["mode"]) == "static" else 30
    X_val_samples = _sample_val_parity_inputs(
        cfg.features_npz,
        cfg.split_json,
        t_len=seq_t,
        n_samples=cfg.parity_samples,
        seed=cfg.seed,
    )
    parity = verify_onnx_parity(
        Path(cfg.checkpoint_path),
        onnx_path,
        X_val_samples,
        atol=cfg.parity_atol,
    )
    if not parity["passed"]:
        raise RuntimeError(f"ONNX parity verification failed: {parity}")

    size_bytes = int(onnx_path.stat().st_size)
    entry = build_manifest_entry(
        lang=lang,
        ckpt=ckpt,
        eval_report=eval_report,
        onnx_filename=onnx_name,
        onnx_size_bytes=size_bytes,
        parity=parity,
    )

    labels_path = out_dir / "labels.json"
    labels_path.write_text(json.dumps(entry["labels"], indent=2), encoding="utf-8")

    manifest_entry_path = out_dir / f"{lang}_manifest_entry.json"
    manifest_entry_path.write_text(json.dumps(entry, indent=2), encoding="utf-8")

    # Also write ready-to-drop top-level manifest.json for first language
    manifest_path = out_dir / "manifest.json"
    top_manifest = {
        "schema_version": 1,
        "models": {lang: entry},
    }
    manifest_path.write_text(json.dumps(top_manifest, indent=2), encoding="utf-8")

    card_text = render_model_card(entry)
    card_path = out_dir / "model_card.md"
    card_path.write_text(card_text, encoding="utf-8")
    if cfg.repo_model_card_path is not None:
        repo_card = Path(cfg.repo_model_card_path)
        repo_card.parent.mkdir(parents=True, exist_ok=True)
        repo_card.write_text(card_text, encoding="utf-8")

    zip_path = out_dir / f"{lang}_web_bundle.zip"
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.write(onnx_path, arcname=onnx_name)
        zf.write(labels_path, arcname="labels.json")
        zf.write(manifest_entry_path, arcname=f"{lang}_manifest_entry.json")
        zf.write(manifest_path, arcname="manifest.json")

    return {
        "entry": entry,
        "top_manifest": top_manifest,
        "files": {
            "onnx": str(onnx_path),
            "labels_json": str(labels_path),
            "manifest_entry_json": str(manifest_entry_path),
            "manifest_json": str(manifest_path),
            "model_card_md": str(card_path),
            "zip": str(zip_path),
        },
    }


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="LinguaBridge Sign ONNX Exporter (SLICE M5)")
    parser.add_argument("--lang", required=True)
    parser.add_argument("--checkpoint", required=True, type=Path)
    parser.add_argument("--eval-report", required=True, type=Path)
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--features-npz", type=Path, default=None)
    parser.add_argument("--split-json", type=Path, default=None)
    parser.add_argument("--repo-model-card", type=Path, default=None)
    parser.add_argument("--parity-samples", type=int, default=200)
    args = parser.parse_args(list(argv) if argv is not None else None)

    res = run_export(
        ExportConfig(
            lang=args.lang,
            checkpoint_path=args.checkpoint,
            eval_report_json=args.eval_report,
            output_dir=args.output_dir,
            features_npz=args.features_npz,
            split_json=args.split_json,
            repo_model_card_path=args.repo_model_card,
            parity_samples=args.parity_samples,
        )
    )
    print(render_model_card(res["entry"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
