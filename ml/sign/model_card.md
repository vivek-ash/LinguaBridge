# LinguaBridge Sign Translator Model Card — ASL (`static`)

## Model Summary
- **Architecture**: `StaticSignMLP` (`136,346` trainable parameters, LayerNorm + GELU + Dropout)
- **ONNX Artifact**: `asl.onnx` (`550,108` bytes = **`0.525 MB`** < 10 MB)
- **ONNX Spec**: opset `17`, fixed `T=1`, dynamic `batch`, input `x: [batch, 1, 128]`, output `logits: [batch, 26]`
- **Feature Spec**: `docs/sign-translator/FEATURES.md` (v1.0), `pose=False` (hands-only `128`-dim wrist-centered / palm-scaled landmarks), `stride=1` (`live_window_stride=4`)
- **Labels (`26`)**: `A, B, C, D, E, F, G, H, I, J, K, L, M, N, O, P, Q, R, S, T, U, V, W, X, Y, Z`
- **PyTorch vs ONNX Parity (`200` `val` samples)**: argmax mismatches = `0` (`100.0%`), max abs diff = `1.91e-06` (`< 1e-4`), `batch=1` max abs diff = `4.77e-07`

## Calibration & Confidence Warning
- **Temperature (fitted strictly on VAL)**: `0.7691` (reduced VAL NLL `0.09838 -> 0.07982`, VAL ECE `0.02875 -> 0.00424`)
- **Confidence Threshold (fitted strictly on VAL)**: **`0.72`** (VAL coverage `98.22%`, VAL accepted precision `99.00%`)
- **OVER-CONFIDENCE WARNING**: Calibration (`T=0.7691`, `tau=0.72`) was fitted on single-signer validation frames sharing capture sessions with training data and is **over-confident on new unseen signers** (`external_test ECE = 0.18855` [~`0.19`], external accepted precision `77.18%` at `85.98%` coverage vs `99.01%` internal accepted precision).

## M4 Evaluation Metrics (Zero Tuning on Test or External)
| Set | Kept (Pre-Drop) | Classifier Top-1 | Classifier Top-3 | Macro-F1 | End-to-End Top-1 | @0.72 Precision (Cov.) | ECE | Gate |
| --- | --- | ---: | ---: | ---: | ---: | --- | ---: | :---: |
| **Internal TEST** | 8,751 (10,603) | 97.82% | 99.39% | 97.67% | **80.73%** | 99.01% (97.79%) | 0.00502 | Cls=`GO`, E2E=`NO-GO` |
| **External (`asl_dataset a-z`)** | 1,733 (1,815) | 71.32% | 81.53% | 66.45% | **68.10%** | 77.18% (85.98%) | **0.18855** | **`NO-GO`** |

- **CPU Latency (`batch=1`, PyTorch M4)**: mean `0.2311 ms`, p50 `0.2228 ms`, p95 `0.3033 ms`.

## Known Weak Classes (`asl_external` < 85% Recall & Internal Retention < 70%)
- **`known_weak_classes`**: `D, N, T, Z, M, C, U, X, F, V`
  - **`D`**: external recall `0.0%` (confused `70 -> X`), internal recall `98.1%` (MP retention `87.53%`)
  - **`N`**: external recall `0.0%` (confused `50 -> S`), internal recall `98.6%`, internal MediaPipe retention `48.27%`
  - **`T`**: external recall `0.0%` (confused `59 -> S`), internal recall `97.2%` (MP retention `83.77%`)
  - **`Z`**: external recall `0.0%` (confused `30 -> X, 16 -> G`), internal recall `99.2%` *(dynamic motion letter represented statically)*
  - **`M`**: external recall `3.2%` (confused `39 -> E, 15 -> S`), internal recall `84.9%`, internal MediaPipe retention `62.43%`
  - **`C`**: external recall `41.0%` (confused `23 -> O`), internal recall `99.0%` (MP retention `77.97%`)
  - **`U`**: external recall `58.6%` (confused `29 -> R`), internal recall `97.8%` (MP retention `88.47%`)
  - **`X`**: external recall `60.3%`, internal recall `100.0%` (MP retention `82.17%`)
  - **`F`**: external recall `71.4%`, internal recall `96.4%` (MP retention `98.43%`)
  - **`V`**: external recall `84.3%`, internal recall `98.0%` (MP retention `91.2%`)

## Limitations & Intended Use
1. **Single-signer training data**: `asl_alphabet_train` effectively reflects one signer/capture session, so subtle finger angles/bends do not generalize uniformly to new signers (`external_test` top-1 drops from `97.82%` to `71.32%` with failures on `D, N, T, Z, M, C, U, X`).
2. **Dynamic motion sign (`Z` and `J`)**: Letter `Z` involves a stroke gesture; this static `T=1` model only recognizes single static pose snapshots.
3. **MediaPipe 0-hand drops**: Closed-fist shapes (`N` `48.3%`, `M` `62.4%`) and darker lighting (`0.55x -> 88.0%` detected) cause MediaPipe 0-hand misses, pulling internal end-to-end accuracy down to `80.73%`.
4. **Calibration over-confidence**: Probabilities should not be interpreted as calibrated real-world certainty for unseen signers (`external ECE = 0.18855`).
5. **Scope**: Supports 26 uppercase ASL letters `A–Z` only (digits `0–9` and non-sign control classes excluded). Educational/prototype assistive tool, not certified ASL interpretation.

## Datasets, Licences & Citations
- **[train / val / internal_test] ASL Alphabet** (`GPL-2.0`)
  - Scope: 26 uppercase letters `A–Z` from `asl_alphabet_train` (`64,510` MediaPipe-detected frames out of `78,000`; control folders `nothing/del/space` and `asl_alphabet_test` excluded).
  - Citation: `grassknoted. (2018). ASL Alphabet [Dataset]. Kaggle. https://www.kaggle.com/datasets/grassknoted/asl-alphabet`
- **[external_test_only] American Sign Language (0-9, A-Z)** (`CC BY 4.0`)
  - Scope: Deduplicated letters `a–z` normalized to `A–Z` from `asl_dataset` (`1,733` detected frames out of `1,815`), evaluated strictly as held-out external benchmark; digits `0–9` excluded.
  - Citation: `Arikeri, P. (2022). American Sign Language (0-9, A-Z) [Dataset]. Kaggle. https://www.kaggle.com/datasets/prathumarikeri/american-sign-language-09az`
