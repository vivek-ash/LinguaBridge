# Sign Translator — Progress & Baseline Log

- **Project**: LinguaBridge (React 19 + Vite + Tailwind 4 + framer-motion + zustand frontend; FastAPI + local ML backend)
- **Feature**: Sign Translator (camera -> MediaPipe HandLandmarker -> ONNX sign classifier -> English transcript -> existing `/api/translate` & `speakText`)
- **Feature Branch**: `feature/sign-translator`
- **Checkpoint Tag**: `checkpoint-before-sign-translator` (at `main` commit `c47ca07`)
- **Date Started**: 2026-12-04

---

## Baseline Results (SLICE S0, recorded on `main` @ `c47ca07`)

### Frontend (`frontend/`)
- `npm ci`: **PASSED** (exit code `0`, `added 229 packages in 24s`)
- `npm run lint` (`oxlint`): **PASSED with pre-existing warnings** (exit code `0`, `Found 34 warnings and 0 errors. Finished in 93ms on 58 files with 116 rules using 12 threads.`)
- `npm run build` (`tsc -b && vite build`): **PASSED** (exit code `0`, `✓ 2609 modules transformed.`, `✓ built in 1.94s`)
- `npm run test`: Not configured yet (will be added in a later slice per slice cards).

### Backend (`backend/`)
- `python -m pytest tests/`: Collected `15` items (`test_detection.py`: 3, `test_translation.py`: 3, `test_websocket.py`: 9).
  - `tests/test_detection.py`: **3/3 PASSED**.
  - `tests/test_translation.py` & `tests/test_websocket.py`: **NOT COMPLETED WITHOUT MODEL LOAD** — `test_translate_text_fallback` and `test_translate_api_function` call `translate_text(...)` without mocking `model_manager.get_nllb()`, which triggers loading `facebook/nllb-200-distilled-600M` (and HuggingFace fallback if local cache misses). Stopped per S0 rule without altering tests.

### Pre-Existing Issues Noted (Not Fixed)
- `backend/app/config.py` (line 16): hard-coded path `env_file=str(Path("F:/LinguaBridge/.env"))`.
- `frontend/`: 34 pre-existing `oxlint` warnings (`0` errors).

---

## Allowed Additive Edits to Existing Files (Rule 0)

All other work must be in **new files only**. Existing files may ONLY receive **additive** edits (add lines only; never rewrite, reformat, or reorder):

1. `frontend/src/components/layout/Sidebar.tsx`: one entry in `navItems` (after the Video entry)
2. `frontend/src/components/layout/MobileNav.tsx`: one entry in `items`, and `grid-cols-6` becomes `grid-cols-7`
3. `frontend/src/components/common/CommandPalette.tsx`: one entry in the `pages` list
4. `frontend/src/App.tsx`: one lazy import and one `<Route>` inside the `<Layout />` route
5. `frontend/src/lib/constants.ts`: one `ROUTES` key
6. `frontend/src/i18n/en.json`, `hi.json`, `pa.json`: `nav.sign` and a new `signTranslator` block
7. `frontend/package.json`: only the dependencies named in the slice cards (exact versions) and a `test` script
8. `.gitignore`: negation lines so the model files in `frontend/public/models/sign/` are not ignored

Backend folder stays untouched.

---

## Slice Log

### SLICE S0 — Checkpoint and branch (2026-12-04)
- **What changed**:
  - Verified clean working tree and `main` synced with `origin/main` (`c47ca07`, `0` ahead / `0` behind).
  - Recorded baseline `npm ci`, `npm run lint`, `npm run build`, and `pytest` status.
  - Created annotated tag `checkpoint-before-sign-translator` (`LinguaBridge before Sign Translator`).
  - Created and checked out branch `feature/sign-translator`.
  - Created `docs/sign-translator/PROGRESS.md` (uncommitted, awaiting manual check and user commit).
- **How to run**:
  - Backend: `cd backend; python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload`
  - Frontend: `cd frontend; npm run dev`
- **What I checked and saw**: *(Pending manual check screenshots on `/`, `/translate`, `/video`, `/history`, `/model-lab`, `/dashboard`, `/settings`)*
- **Open issues**: `backend/tests/test_translation.py` triggers NLLB-200 loading; 34 pre-existing frontend lint warnings; hard-coded `.env` path in `backend/app/config.py`.
- **Learned**: *(Waiting for Vivek's one honest line)*

### SLICE S1 — Sidebar entry, route and empty page shell (2026-12-04)
- **What changed**:
  - Added `frontend/src/pages/SignTranslatorPage.tsx` (`mx-auto max-w-6xl`, `PageHeader`, `ErrorBoundary`, `motion.div`, `panel rounded-3xl`, `EmptyState` with `Hand` icon).
  - Additive-only edits to allowed files: `Sidebar.tsx`, `MobileNav.tsx` (`grid-cols-7`), `CommandPalette.tsx`, `App.tsx` (lazy `/sign` route inside `<Layout />`), `constants.ts` (`ROUTES.SIGN`), and `en.json` / `hi.json` / `pa.json` (`nav.sign` + `signTranslator`).
- **How to run**:
  - `cd frontend; npm run lint` (`0 errors`, `34` pre-existing warnings on `59` files)
  - `cd frontend; npm run build` (`2610 modules transformed`, built in `2.17s`, lazy chunk `SignTranslatorPage-DkKSt8ti.js` = `0.81 kB`)
  - `cd frontend; npm run dev` -> open `http://localhost:5173/sign`
- **What I checked and saw**: *(Vivek requested `finalize S1`; browser manual check observations not pasted yet)*
- **Open issues**: Hindi and Punjabi `nav.sign` / `signTranslator` copy awaits Vivek's review.
- **Learned**: *(Waiting for Vivek's one honest line)*

### SLICE S2 — Camera panel with every permission state (2026-12-04)
- **What changed**:
  - Added `frontend/src/features/sign/useCamera.ts` (`1280x720` @ `30 fps` ideal constraints, `7` camera/permission states, multi-camera switching, `OverconstrainedError` fallback, track-ended recovery, stale request guard, automatic track cleanup on unmount, route change, `visibilitychange`, and `pagehide`).
  - Added `frontend/src/components/sign/CameraPanel.tsx` (status chip, conditional camera `<select>`, `Start camera`/`Stop camera` pills, CSS-mirrored `<video>` with unmirrored frames, and `EmptyState` views for every state).
  - Updated `frontend/src/pages/SignTranslatorPage.tsx` to render the two-panel `panel md:grid-cols-2` layout (`CameraPanel` left + marigold `reply` placeholder right).
- **How to run**:
  - `cd frontend; npm run lint` (`0 errors`, `34` pre-existing warnings across `61` files)
  - `cd frontend; npm run build` (`2612` modules transformed, built in `1.75s`, lazy chunk `SignTranslatorPage-DmIqnfJI.js` = `11.64 kB`)
  - `cd frontend; npm run dev` -> open `http://localhost:5173/sign` and test Start/Stop, block/allow permission, tab switch, and route change.
- **What I checked and saw**: *(Vivek requested `finalize S2`; browser manual check observations not pasted yet)*
- **Open issues**: None new (pre-existing notes remain).
- **Learned**: *(Waiting for Vivek's one honest line)*

### SLICE S3 — On-device hand landmark tracking with overlay (2026-12-07)
- **What changed**:
  - Added exact dependency `@mediapipe/tasks-vision` (`1.3.0`) to `frontend/package.json` (plus `frontend/package-lock.json`).
  - Self-hosted MediaPipe WASM files (`vision_wasm_internal.js/wasm`, `vision_wasm_module_internal.js/wasm`) and `hand_landmarker.task` (`7,819,105` bytes) inside `frontend/public/mediapipe/`.
  - Added `frontend/.eslintignore` to exclude third-party Emscripten WASM JS files in `public/mediapipe/` from `oxlint`.
  - Added `frontend/src/features/sign/handTracker.ts` (lazy singleton `HandLandmarker` with GPU -> CPU fallback, `requestVideoFrameCallback` + `requestAnimationFrame` loop, monotonic timestamps, `close()` disposal on stop, in-memory `Blob`/`Uint8Array` asset cache for offline restarts, and CSS-token canvas overlay respecting `object-fit` and mirroring).
  - Updated `frontend/src/components/sign/CameraPanel.tsx` with lazy loading pill, `No hands` / `1 hand` / `2 hands` + FPS chip, `ResizeObserver`-synced overlay canvas, and non-wrapping footer count.
- **How to run**:
  - `cd frontend; npm run lint` (`0 errors`, `34` pre-existing warnings across `62` files)
  - `cd frontend; npm run build` (`2614` modules transformed, built in `2.40s`, lazy chunk `SignTranslatorPage-EJY9XYOh.js` = `171.69 kB`, main `index-Co4YNDlD.js` unchanged at `848.88 kB`)
  - `cd frontend; npm run dev` -> open `http://localhost:5173/sign`
- **What I checked and saw**:
  - Screenshots provided by Vivek confirmed WebGL `HandLandmarker` graph initialization and clean shutdown (`Graph successfully started running.` / `Graph finished closing successfully.`), and caught an offline restart failure in DevTools Offline mode (`vision_wasm_internal.js` blocked on re-fetch after dispose) plus minor footer wrapping; both were fixed (`Blob` + `Uint8Array` memory cache and `whitespace-nowrap`). *(FPS number and post-fix offline/lighting notes pending)*
- **Open issues**: Post-fix DevTools Offline restart and FPS/low-light notes await confirmation.
- **Learned**: *(Waiting for Vivek's one honest line)*

### SLICE S4 — Feature pipeline, test runner and classifier interface (2026-12-07)
- **What changed**:
  - Added exact devDependency `vitest` (`5.1.2`) and `"test": "vitest run"` script to `frontend/package.json` (plus `frontend/package-lock.json`).
  - Created single feature spec `docs/sign-translator/FEATURES.md` (wrist origin, 3D palm-size scaling, 63 values/hand, slot 0 = Left / slot 1 = Right, zeros + flags = `126 + 2 = 128`, left-handed mirror + slot swap, `[T, 128]` FIFO window with stride).
  - Added pure TS `frontend/src/features/sign/features.ts`, `classifier.ts` (`SignClassifier` interface + `DEV` + `?mock=1` dynamic loader), dev-only `devMockClassifier.ts`, `features.test.ts`, and `frontend/src/features/sign/__fixtures__/.gitkeep`.
  - Updated `frontend/src/pages/SignTranslatorPage.tsx` with the `import.meta.env.DEV && ?mock=1` diagnostics strip (`Vector length: 126 (+2)`, `Window fill`).
- **How to run**:
  - `cd frontend; npm run test` (`1` file, `8/8` tests passed)
  - `cd frontend; npm run lint` (`0 errors`, `34` pre-existing warnings across `66` files)
  - `cd frontend; npm run build` (`2616` modules transformed, built in `1.55s`; `DevMockClassifier` search in `dist/` = `0` matches)
  - `cd frontend; npm run dev` -> open `http://localhost:5173/sign?mock=1`
- **What I checked and saw**: *(Vivek requested `finalize S4`; browser `?mock=1` observations not pasted yet)*
- **Open issues**: None new (`__fixtures__` awaits M2 golden JSON fixtures from Python).
- **Learned**: *(Waiting for Vivek's one honest line)*

### SLICE S5 — Transcript builder with smoothing and commit rules (2026-12-07)
- **What changed**:
  - Added `frontend/src/store/useSignStore.ts` (Zustand store for sign language, editable transcript, undo stack, live candidate, sensitivity threshold, and mirror flag; existing stores untouched).
  - Added `frontend/src/features/sign/transcriptBuilder.ts` (5-frame majority vote + moving average confidence, 500ms stability hold, repeat guard, 800ms pause/hands-down boundary, low-confidence & `NONE` suppression).
  - Added `frontend/src/features/sign/useSignRecognizer.ts` connecting `HandFrame` -> `FeatureWindowBuffer` -> classifier -> `TranscriptBuilder` -> `useSignStore`.
  - Added `frontend/src/components/sign/TranscriptPanel.tsx` matching Translator's marigold `reply` right pane with primary live-candidate chip + confidence bar, editable `aria-live="polite"` transcript, compact round `Undo last`/`Clear`/`Copy` icon buttons, and collapsed Sensitivity slider.
  - Updated `frontend/src/features/sign/devMockClassifier.ts` (maps extended-finger count `0`–`4` so a steady hand holds one label) and `frontend/src/pages/SignTranslatorPage.tsx`.
  - Added `frontend/src/features/sign/transcriptBuilder.test.ts` (7 scripted stream + store tests).
- **How to run**:
  - `cd frontend; npm run test` (`2` files, `15/15` tests passed)
  - `cd frontend; npm run lint` (`0 errors`, `34` pre-existing warnings across `71` files)
  - `cd frontend; npm run build` (`2620` modules transformed, built in `2.22s`; `DevMockClassifier` in `dist/` = `0` matches)
  - `cd frontend; npm run dev` -> open `http://localhost:5173/sign?mock=1`
- **What I checked and saw**:
  - Screenshots from Vivek confirmed `1 hand • 18–19 fps` live tracking, primary confidence bar (`88%`), `DEV MOCK` `126 (+2)` / `30 / 30`, manual typing (`"how are you"`), and `Sensitivity 95%` correctly suppressing `88%` predictions; refined `DevMockClassifier` for steady poses, restored marigold `reply` background, and styled Undo/Clear/Copy as compact Translator-style icon buttons.
- **Open issues**: None new (S6 will wire `/api/translate` and `speakText`).
- **Learned**: *(Waiting for Vivek's one honest line)*

### SLICE S6 — Output: translate to text or speak (2026-12-08)
- **What changed**:
  - Added `frontend/src/features/sign/autoSpeakGate.ts` (`AutoSpeakGate` state machine preventing duplicate speech and overlapping TTS) and `frontend/src/features/sign/autoSpeakGate.test.ts` (`5` tests).
  - Added `frontend/src/components/sign/SignOutputPanel.tsx` rendered below Camera + Transcript inside marigold `panel reply`:
    - `Segmented` control (`Text` | `Voice`) and existing `LanguagePicker` (no auto-detect, default `'en'`).
    - **Text mode**: debounced (`450ms` via `useDebounce`) `translateText(..., 'en', targetLang)`, Copy button (`copyToClipboard`), loading state, and friendly error state when backend is unreachable while keeping the English transcript usable.
    - **Voice mode**: speaks via existing `speakText`, `stopSpeaking`, and `isSpeaking` with `Play`/`Stop` controls, `Auto-speak` `Switch` (`AutoSpeakGate` triggered on pause or `900ms` settle), `voiceSessionIdRef` async cancellation + immediate `speakingState` update for responsive Play/Stop, and automatic speech stop on mode switch, language change, or unmount (zero new TTS code).
  - Updated `frontend/src/store/useSignStore.ts` (`pauseSeq` + `recordPause`), `frontend/src/features/sign/useSignRecognizer.ts` (`recordPause()` on `pauseTriggered`), `frontend/src/components/sign/TranscriptPanel.tsx` (`bg-card` panel hierarchy), and `frontend/src/pages/SignTranslatorPage.tsx` (top Camera + Transcript grid above `SignOutputPanel`).
- **How to run**:
  - `cd frontend; npm run test` (`3` files, `20/20` tests passed: `autoSpeakGate.test.ts` `5`, `features.test.ts` `8`, `transcriptBuilder.test.ts` `7`)
  - `cd frontend; npm run lint` (`0` errors, `34` pre-existing warnings across `74` files)
  - `cd frontend; npm run build` (`2622` modules transformed, built in `2.15s`, exit code `0`)
  - `cd frontend; npm run dev` -> open `http://localhost:5173/sign?mock=1`
- **What I checked and saw**:
  - User confirmed Text/Voice flow and flagged intermittent Play/Stop response delay; resolved via immediate optimistic `speakingState` activation and `voiceSessionIdRef` async cancellation, followed by Vivek's `finalize S6`.
- **Open issues**: None new.
- **Learned**: *(Waiting for Vivek's one honest line)*

### SLICE M1 — Dataset audit notebook (Colab) (2026-12-08)
- **What changed**:
  - Added `ml/sign/__init__.py`, `ml/sign/audit.py`, `ml/sign/notebooks/01_dataset_audit.ipynb`, and `ml/sign/test_audit.py` (commit `e20927c` on `feature/sign-translator`).
  - Configured Colab notebook to clone `feature/sign-translator`, mount Drive `MyDrive/LinguaBridgeSign`, unpack `datasets/asl` and `datasets/isl` (BSL excluded), run MediaPipe `HandLandmarker` using exact web app settings (`frontend/public/mediapipe/hand_landmarker.task`, `num_hands=2`, `min_det=0.5`, `min_pres=0.5`), and save `work/<lang>/audit_report.{json,md}`.
- **How to run**:
  - `python -m pytest ml/sign/test_audit.py -v` (`2/2` passed offline)
  - Colab: run `ml/sign/notebooks/01_dataset_audit.ipynb` (`MyDrive/LinguaBridgeSign/datasets/{asl,isl}`)
- **What I checked and saw**:
  - **ASL** (`datasets/asl`, `archive (1).zip` + `archive (2).zip`): `92,058` images (`0` corrupt), `66` folders (`asl_alphabet_train` `200x200` `A–Z, del, nothing, space` + `asl_alphabet_test` + lowercase `asl_dataset` `400x400` `0–9, a–z` stored twice), `2,543` extra exact SHA-256 duplicates (`28` cross-class), MediaPipe `>=1` hand `66.5%` overall (`J`: `75.0%`, `Z`: `87.5%` on 40 samples; worst classes from `nothing` + tight `asl_dataset` crops).
  - **ISL** (`datasets/isl`, `archive.zip`, root `Indian`): `42,745` images (`0` corrupt), `35` classes (`1–9, A–Z`, `1,200`–`1,447`/class), `1` exact duplicate, signer IDs unknown, MediaPipe `>=1` hand **`97.0%`** (`1 hand: 56.5%`, `2 hands: 40.5%`).
  - **Visual & clustering findings**: Thumbnails (including `J`/`Z`) show a clearly visible, centred hand with varied backgrounds/hands across images; transitive Union-Find at Hamming `<= 4` chained `87,260` (ASL) and `14,372` (ISL) images into mega-clusters.
- **Agreed Decisions for SLICE M2**:
  1. **Class scope**: **ISL** keeps `35` classes (`1–9, A–Z`). **ASL** keeps `A–Z` (`26` classes) from `asl_alphabet_train` only (drop `asl_alphabet_test`, `nothing`, `del`, `space`, and all digits `0–9`).
  2. **External ASL test set**: Deduplicated `asl_dataset` letters `a–z` (mapped to `A–Z`) reserved strictly as an external test set, never used for training or tuning.
  3. **Splitting**: Exact SHA-256 dedupe first; verify whether consecutive file numbers form near-identical burst sequences (if yes, group by consecutive number blocks per class; otherwise use fixed-radius non-chaining leader clustering). Stratified group split `70/15/15` with fixed seed and `assert` zero group overlap across splits.
  4. **Detection**: Same MediaPipe settings as web app; if 0 hands found, retry once with 25% border padding and log rescue count; drop remaining 0-hand samples; report per-class retention and flag any class `< 70%`.
  5. **Classes / Augmentation / Attribution**: Omit `NONE` class for the static model (revisit after S7 live webcam test); apply horizontal flip + hand-slot swap augmentation; cite both ASL sources and the ISL source with licenses in the model card.
  6. **Target metric**: `>= 90%` top-1 on held-out capture-group validation splits (with live multi-signer webcam verification in S7 since true dataset signer IDs are unknown).
- **Open issues**: None blocking M2; watch ASL `0–9` visual ambiguity if digits are added later.
- **Learned**: Visual inspection showed clearly centred hands with varied backgrounds/hands across samples, while auditing first caught mixed ASL zips, duplicate nested folders, and transitive near-duplicate chaining before training.

### SLICE M2 — Keypoint extraction, shared features, leak-free splits, golden fixtures (2026-12-09)
- **What changed**:
  - Added `ml/sign/features.py` implementing `docs/sign-translator/FEATURES.md` (`normalize_hand`, `extract_frame_features`, `flip_frame_features`, `build_feature_window`, `mediapipe_result_to_frame`, `build_golden_fixtures`).
  - Added `ml/sign/extract.py`: resumable MediaPipe `HandLandmarker` extraction (web app `hand_landmarker.task` + `0.5` thresholds) with M1 class filters, exact SHA-256 deduplication, `25%` border-padding retry on 0-hand images, chunk caching on Drive (`1000` samples/chunk), and `.npz` export (`X [N, T, 128]`, `y`, `source_file`, `signer_id`, `video_id`, `frame_index`, `sha256`, `dhash64`).
  - Added `ml/sign/split.py`: consecutive-number frame-similarity checker + `consecutive_number_block` / non-chaining leader cluster splitting (`70/15/15`, seed `42`), `10`-frame boundary buffer exclusion at every block boundary (`block_size // 2` when small), hard `assert_no_leak` + `boundary_buffer_verified` assertions, and `format_and_save_retention_table` (`retention_table.{md,csv}`).
  - Added `ml/sign/notebooks/02_extract_features.ipynb`, `ml/sign/notebooks/02b_recompute_splits_and_retention.ipynb`, `ml/sign/test_features_and_split.py`, `frontend/src/features/sign/golden.test.ts`, and real-capture `frontend/src/features/sign/__fixtures__/golden.json` (`20` samples).
- **How to run**:
  - `python -m pytest ml/sign/ -v` (`6/6` passed offline in `2.06s`)
  - `cd frontend; npm run test` (`4` files, `22/22` passed including `golden.test.ts` `<= 1e-6` parity on `20` samples)
  - Colab: `02_extract_features.ipynb` then `02b_recompute_splits_and_retention.ipynb` (`MyDrive/LinguaBridgeSign/work/{isl,asl,asl_external}/`)
- **What I checked and saw**:
  - **ISL (`[42346, 1, 128]`, `35` classes `1–9, A–Z`)**:
    - Dedupe: `42,745 -> 42,744` (`1` duplicate dropped).
    - Retention: `41,671` (`97.49%`) initial + `675` rescued (`25%` padding) = **`42,346` (`99.07%`)**, `398` dropped (`0` classes `< 70%`; lowest `Q` = `73.9%`; full table saved to `work/isl/retention_table.{md,csv}`).
    - Buffered split (`consecutive_number_block`, `block_size=44..60`, `boundary_buffer=10`): `dropped_boundary_buffer=5,955`, `kept_after_buffer=36,391` -> **`train=23,641 / val=6,370 / test=6,380`** (`leak_check=PASSED`, `boundary_buffer_verified=True`).
  - **ASL (`[64510, 1, 128]`, `26` classes `A–Z` from `asl_alphabet_train`)**:
    - Dedupe: `78,000 -> 78,000`.
    - Retention: `60,402` (`77.44%`) initial + `4,108` rescued (`25%` padding) = **`64,510` (`82.71%`)**, `13,490` dropped (flagged `< 70%`: `M` = `62.4%` / `1,873` kept, `N` = `48.3%` / `1,448` kept; full table saved to `work/asl/retention_table.{md,csv}`).
    - Buffered split (`consecutive_number_block`, `block_size=60..60`, `boundary_buffer=10`): `dropped_boundary_buffer=8,528`, `kept_after_buffer=55,982` -> **`train=38,367 / val=8,864 / test=8,751`** (`leak_check=PASSED`, `boundary_buffer_verified=True`).
  - **ASL_EXTERNAL (`[1733, 1, 128]`, `26` classes `A–Z` from `asl_dataset`, external test only)**:
    - Dedupe: `1,815 -> 1,815`; retention jumped from `1,033` (`56.91%`) + `700` rescued = **`1,733` (`95.48%`)**, `82` dropped (`0` classes `< 70%`; lowest `Q` = `70.0%`; saved to `work/asl_external/retention_table.{md,csv}`).
  - **Golden parity**: `npm run test` passed `22/22` (`golden.test.ts` verified Python-vs-TypeScript parity within `<= 1e-6` across `8` edge cases + `8` ISL + `4` ASL captures).
- **Open issues / Honest Caveat**:
  - Training/validation/internal-test images come from few capture sessions (consecutive burst frames with median Hamming distance `1.0` and unknown signer IDs), so **offline validation/test scores will be optimistic**. True cross-signer generalization must be judged on `asl_external` (`1,733` samples across `hand1..hand5`) and live webcam verification in S7.
- **Learned**: 25% border padding rescued `4,108` ASL, `675` ISL, and `700` external-crop samples (`56.91% -> 95.48%`), while consecutive-block splitting with a `10`-frame boundary buffer stopped burst frame leakage (`boundary_buffer_verified=True`).

### SLICE M3 — Train the model (Colab T4 GPU — ASL) (2026-12-09)
- **What changed**:
  - Added `ml/sign/model.py` (`StaticSignMLP` with LayerNorm/GELU/Dropout at `136,346` params < `2M`, plus `SequenceSignBiGRU` for sequence mode).
  - Added `ml/sign/train.py`: training-only augmentations (horizontal flip + Left<->Right hand-slot swap `p=0.5`, ±15° rotation, `0.9–1.1` scale, `0.015` Gaussian noise), class-balanced weights, label smoothing `0.05`, `AdamW` + `CosineAnnealingLR`, early stopping on `val macro-F1` (`patience=12`), per-epoch resumable checkpoints, and strict `train`/`val` isolation (`test` & `asl_external` untouched).
  - Added `ml/sign/notebooks/03_train.ipynb` and `ml/sign/test_train.py`. *(ISL intentionally not trained yet — awaiting M4 first.)*
- **How to run**:
  - `python -m pytest ml/sign/ -v` (`9/9` passed offline in `15.80s`)
  - Colab T4 GPU: run `ml/sign/notebooks/03_train.ipynb` (`MyDrive/LinguaBridgeSign/work/asl/train/`)
- **What I checked and saw (T4 GPU run — ASL `26` classes `A–Z`)**:
  - **Best epoch**: `32 / 44` (early-stopped cleanly; `train=38,367`, `val=8,864`)
  - **Best Val Macro-F1**: **`97.92%`** | **Best Val Acc**: **`98.04%`**
  - **Train @ Best Epoch (clean eval / aug epoch)**: Acc `99.12%` / `98.26%`, Macro-F1 `99.02%` / `98.13%`
  - **Train vs Val Gap (clean eval)**: ~`1%` (`+1.08%` Acc, `+1.10%` Macro-F1)
  - **Weakest Val Letters (recall)**: `N` (`90.7%`), `U` (`90.7%`), `J` (`94.1%`), `M` (`94.8%`), `F` (`95.1%`)
- **Open issues / Honest Caveat**:
  - `val` shares capture sessions with `train` (`asl_alphabet_train`), so `98.04%` val accuracy / `97.92%` macro-F1 confirms healthy optimization without overfitting, **not** unseen-person generalization. Held-out internal `test` (`8,751`) and external `asl_external` (`1,733` samples across `hand1..hand5`) evaluations in **M4** are the real indicators before training ISL.
- **Learned**: Class-weighted label-smoothed CrossEntropy + flip/slot-swap & geometric augmentations kept train-vs-val gap at ~`1%` across all `26` ASL letters, leaving closed-fist (`N`, `M`) and crossed-finger (`U`) shapes as the lowest-recall letters at `> 90%`.

### SLICE M4 — Evaluate and calibrate (ASL) (2026-12-10)
- **What changed**:
  - Added `ml/sign/evaluate.py`, `ml/sign/notebooks/04_evaluate.ipynb`, and `ml/sign/test_evaluate.py` (commit `f04c2b2` on `feature/sign-translator`).
  - Fitted temperature scaling and confidence threshold strictly on `val`; evaluated internal `test` once and `asl_external` strictly separately; accounted for MediaPipe 0-hand drops in end-to-end accuracy; tested landmark robustness and image brightness; benchmarked CPU latency.
- **How to run**:
  - `python -m pytest ml/sign/ -v` (`10/10` passed offline in `11.23s`)
  - Colab: run `ml/sign/notebooks/04_evaluate.ipynb` -> saves `work/asl/eval/{eval_report.json, eval_report.md, calibration_reliability.png, confusion_matrix_*.png, worst_classes_*.png}`
- **What I checked and saw (ASL evaluation — zero test/external tuning)**:
  - **Calibration (`val` only)**: `T = 0.7691` (`Val NLL 0.09838 -> 0.07982`, `Val ECE 0.02875 -> 0.00424`), threshold **`tau = 0.72`** (`98.22%` val coverage / `99.00%` accepted precision); CPU latency `0.2228 ms` p50 (`0.3033 ms` p95).
  - **Internal `TEST` (`8,751` kept / `10,603` pre-drop)**:
    - Classifier-only: **`97.82%` Top-1** (`GO`), `99.39%` Top-3, `97.67%` Macro-F1; at `tau=0.72`, `97.79%` coverage / `99.01%` accepted precision (`ECE 0.00502`).
    - End-to-End (counting `1,852` 0-hand MediaPipe drops as errors): **`80.73%` Top-1** (`NO-GO`), `80.92%` Macro-Recall.
    - Landmark robustness: clean `97.82%`, mirror swap `97.26%`, `+12°` `97.41%`, `-12°` `96.41%`, noise `0.02` `97.78%`.
    - Brightness (`n=200` end-to-end): normal `93.0%` (`95.5%` MP det), darker `0.55x` `85.5%` (`88.0%` MP det), brighter `1.45x` `88.5%` (`92.0%` MP det).
  - **External Test (`asl_external`, `1,733` kept / `1,815` pre-drop)**:
    - Classifier-only: **`71.32%` Top-1** (`NO-GO`), `81.53%` Top-3, `66.45%` Macro-F1.
    - End-to-End (counting `82` 0-hand drops out of `1,815`): **`68.10%` Top-1** (`NO-GO`), `67.91%` Macro-Recall.
    - Calibration warning on unseen signers: at `tau=0.72`, coverage `85.98%` / accepted precision `77.18%`, **`ECE = 0.18855`** (over-confident on new signers).
    - **Failing letters on external**: `D` (`0.0%`), `N` (`0.0%`), `T` (`0.0%`), `Z` (`0.0%`), `M` (`3.2%`), `C` (`41.0%`), `U` (`58.6%`), `X` (`60.3%`). Root cause: training data (`asl_alphabet_train`) is effectively **one signer** (memorizes single-signer hand tilts/thumb tuck), and **`Z` is a motion letter** inconsistently captured in static frames.
- **Decision (Option A)**:
  - Accept ASL with documented limits (no numbers altered, zero test/external tuning) and proceed to **M5** export for ASL (`Do not train ISL yet`).
- **Learned**: Calibration on single-signer `val` (`ECE 0.00424`) does not carry to unseen signers (`external ECE 0.18855`), and `17.47%` MediaPipe 0-hand drops pull `97.82%` classifier accuracy down to `80.73%` end-to-end.

### SLICE M5 — Export ONNX and manifest (ASL) (2026-12-10)
- **What changed**:
  - Added `ml/sign/export.py`, `ml/sign/notebooks/05_export.ipynb`, `ml/sign/test_export.py`, `ml/sign/model_card.md`, and Rule 0 `.gitignore` negation lines (`!frontend/public/models/sign/`, `!frontend/public/models/sign/*.onnx`, `!frontend/public/models/sign/**/*.onnx`) in commit `ffd684d`.
  - Exported `asl.onnx` (`opset 17`, fixed `T=1`, dynamic `batch`, input `x`, output `logits`), `labels.json`, `asl_manifest_entry.json`, and `manifest.json` from Colab bundle into `frontend/public/models/sign/`.
- **How to run**:
  - `python -m pytest ml/sign/ -v` (`11/11` passed offline in `12.33s`)
  - `cd frontend; npm run test` (`4` files, `22/22` passed)
  - Colab: `ml/sign/notebooks/05_export.ipynb` -> `MyDrive/LinguaBridgeSign/work/asl/export/asl_web_bundle.zip`
- **What I checked and saw**:
  - **ONNX File Size**: `asl.onnx` = `550,108` bytes (**`0.525 MB`** < `10 MB`).
  - **PyTorch vs ONNXRuntime Parity (`200` `val` samples)**: `argmax_mismatches = 0` (`100.0%`), `max_abs_diff = 1.91e-06` (`< 1e-4`), `batch=1` diff `4.77e-07`.
  - **Manifest & Model Card**: populated `temperature = 0.7691`, `confidence_threshold = 0.72` (fitted on `val`), M4 internal/external metrics, `known_weak_classes` (`D, N, T, Z, M, C, U, X, F, V`), explicit over-confidence warning (`external_test ECE = 0.18855`), limitations, and both ASL dataset citations & licences (`grassknoted/asl-alphabet` `GPL-2.0`, `prathumarikeri/american-sign-language-09az` `CC BY 4.0`).
  - **Gitignore check**: `git check-ignore -v frontend/public/models/sign/asl.onnx` verified negation un-ignores `asl.onnx`.
  - **Frontend assets verified**: extracted into `frontend/public/models/sign/` (`asl.onnx`, `labels.json`, `manifest.json`, `asl_manifest_entry.json`), smoke-tested `InferenceSession` (`logits (1, 26)`), and `npm run test` passed `22/22`.
- **Open issues**: ISL intentionally paused until S7 live ASL webcam verification runs cleanly.
- **Learned**: Fixed-`T` (`1`) FP32 `StaticSignMLP` exported at `0.525 MB` with `1.91e-06` PyTorch parity, eliminating any need to risk quantization drift in the browser bundle.

