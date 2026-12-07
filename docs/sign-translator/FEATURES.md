# Sign Translator Feature Extraction Specification

This document is the single source of truth for converting MediaPipe `HandLandmarker` frames into fixed-size numerical feature vectors and temporal windows. Both implementations must produce identical `Float32` outputs within floating-point precision (`<= 1e-5`):

- TypeScript (browser inference): `frontend/src/features/sign/features.ts`
- Python (Colab training & evaluation): `ml/sign/features.py`

Golden JSON fixtures in `frontend/src/features/sign/__fixtures__/` cross-check both implementations.

---

## 1. Constants

| Constant | Value | Meaning |
| --- | --- | --- |
| `NUM_LANDMARKS` | `21` | MediaPipe landmarks per hand (`0..20`) |
| `COORDS_PER_LANDMARK` | `3` | `(x, y, z)` normalized coordinates |
| `HAND_FEATURE_COUNT` | `63` | `21 * 3` values per hand |
| `NUM_HAND_SLOTS` | `2` | Slot `0` = Left, Slot `1` = Right |
| `LANDMARK_VECTOR_LENGTH` | `126` | `2 * 63` landmark values |
| `PRESENCE_FLAG_COUNT` | `2` | `[leftPresent, rightPresent]` (`1` or `0`) |
| `FRAME_FEATURE_LENGTH` | `128` | `126 + 2` values per frame |
| `WRIST_INDEX` | `0` | Origin landmark |
| `PALM_REF_INDEX` | `9` | Middle finger MCP joint (primary scale reference) |
| `PALM_FALLBACK_INDEX` | `5` | Index finger MCP joint (degenerate scale fallback) |
| `PALM_EPSILON` | `1e-6` | Minimum valid palm size before fallback |
| `DEFAULT_WINDOW_SIZE` (`T`) | `30` | Number of consecutive frames per inference window |
| `DEFAULT_WINDOW_STRIDE` | `4` | New frames between predictions once window is full |

---

## 2. Per-Hand Normalization

Given `landmarks` of length `21` with `{ x, y, z }` and optional `mirror` boolean (default `false`):

1. **Optional horizontal mirror (for left-handed signers / augmentation)**:
   For each landmark `i in 0..20`:
   - `rx_i = mirror ? (1 - landmarks[i].x) : landmarks[i].x`
   - `ry_i = landmarks[i].y`
   - `rz_i = landmarks[i].z`

2. **Wrist translation (wrist becomes origin)**:
   Let wrist `w = (rx_0, ry_0, rz_0)`. For each `i in 0..20`:
   - `dx_i = rx_i - rx_0`
   - `dy_i = ry_i - ry_0`
   - `dz_i = rz_i - rz_0`
   (Landmark `0` is always `(0, 0, 0)`.)

3. **Palm size scaling**:
   Compute 3D Euclidean distance from wrist (`0`) to middle finger MCP (`9`):
   - `d9 = sqrt(dx_9^2 + dy_9^2 + dz_9^2)`
   - If `d9 >= 1e-6`, `palmSize = d9`.
   - Else compute distance to index finger MCP (`5`): `d5 = sqrt(dx_5^2 + dy_5^2 + dz_5^2)`. If `d5 >= 1e-6`, `palmSize = d5`, else `palmSize = 1.0`.

4. **Scale invariance division**:
   Write 63 `Float32` values in landmark index order (`i = 0..20`):
   - `out[3*i + 0] = dx_i / palmSize`
   - `out[3*i + 1] = dy_i / palmSize`
   - `out[3*i + 2] = dz_i / palmSize`

Because translation subtracts wrist `(rx_0, ry_0, rz_0)` and scaling divides by `palmSize`, normalized hand coordinates are invariant to screen position and uniform scale.

---

## 3. Two-Hand Frame Vector (`128` floats)

A frame `{ t, hands }` contains `0..N` detected hands, each with `{ handedness, score, landmarks }`. A hand is valid only if `landmarks.length === 21`.

1. **Effective handedness with `mirror`**:
   - If `mirror === false`: keep `handedness` as reported (`'Left' | 'Right' | 'Unknown'`).
   - If `mirror === true`: swap `'Left' <-> 'Right'` (`'Unknown'` stays `'Unknown'`).
   *(Swapping handedness together with mirroring `x -> 1 - x` maps a left-handed signer's dominant hand onto the right-hand slot with identical mirrored geometry.)*

2. **Slot assignment (`slot 0 = Left`, `slot 1 = Right`)**:
   - Pick the highest-`score` valid hand with effective handedness `'Left'` for **slot 0**.
   - Pick the highest-`score` valid hand with effective handedness `'Right'` for **slot 1**.
   - Remaining valid hands with effective handedness `'Unknown'` (highest `score` first) fill any unoccupied slot (`0` first, then `1`).

3. **Layout of `Float32Array(128)`**:
   - `[0 .. 62]`: normalized Left hand (`slot 0`), or all `0`s if missing.
   - `[63 .. 125]`: normalized Right hand (`slot 1`), or all `0`s if missing.
   - `[126]`: `leftPresent` (`1` if slot 0 is populated, else `0`).
   - `[127]`: `rightPresent` (`1` if slot 1 is populated, else `0`).

---

## 4. Temporal Window & Stride

- Maintain a FIFO window of length `T` frames (`windowSize`, default `30`), ordered chronologically from oldest (`row = 0`) to newest (`row = T - 1`).
- Flattened window tensor has shape `[T, 128]` in row-major order (`Float32Array(T * 128)`), where frame `r` occupies indices `[r * 128 .. (r + 1) * 128 - 1]`.
- `fill = min(pushedCount, T)`.
- Once `fill === T` (`isReady === true`), emit an inference trigger whenever `(totalFramesPushed - T) % stride === 0` (default `stride = 4`).
