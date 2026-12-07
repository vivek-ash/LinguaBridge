import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

export interface LandmarkPoint {
  x: number;
  y: number;
  z: number;
}

export interface TrackedHand {
  handedness: 'Left' | 'Right' | 'Unknown';
  score: number;
  landmarks: LandmarkPoint[];
}

export interface HandFrame {
  t: number;
  hands: TrackedHand[];
}

export type HandTrackerState = 'idle' | 'loading' | 'ready' | 'error';

export interface HandTrackingCallbacks {
  onFrame: (frame: HandFrame) => void;
  onFps?: (fps: number) => void;
  onStateChange?: (state: HandTrackerState, error?: string) => void;
}

const MEDIAPIPE_WASM_DIR = '/mediapipe';
const HAND_LANDMARKER_MODEL = '/mediapipe/hand_landmarker.task';

interface CachedMediaPipeAssets {
  wasmLoaderPath: string;
  wasmBinaryPath: string;
  modelBytes: Uint8Array;
}

let cachedAssets: CachedMediaPipeAssets | null = null;
let assetsLoadPromise: Promise<CachedMediaPipeAssets> | null = null;
let activeLandmarker: HandLandmarker | null = null;
let loadPromise: Promise<HandLandmarker | null> | null = null;
let instanceEpoch = 0;

async function getOfflineMediaPipeAssets(): Promise<CachedMediaPipeAssets> {
  if (cachedAssets) return cachedAssets;
  if (assetsLoadPromise) return assetsLoadPromise;

  assetsLoadPromise = (async () => {
    const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_DIR);
    const [loaderRes, wasmRes, modelRes] = await Promise.all([
      fetch(fileset.wasmLoaderPath),
      fetch(fileset.wasmBinaryPath),
      fetch(HAND_LANDMARKER_MODEL),
    ]);

    if (!loaderRes.ok || !wasmRes.ok || !modelRes.ok) {
      throw new Error('Could not load offline hand tracker model.');
    }

    const [loaderBuf, wasmBuf, modelBuf] = await Promise.all([
      loaderRes.arrayBuffer(),
      wasmRes.arrayBuffer(),
      modelRes.arrayBuffer(),
    ]);

    const assets: CachedMediaPipeAssets = {
      wasmLoaderPath: URL.createObjectURL(new Blob([loaderBuf], { type: 'text/javascript' })),
      wasmBinaryPath: URL.createObjectURL(new Blob([wasmBuf], { type: 'application/wasm' })),
      modelBytes: new Uint8Array(modelBuf),
    };
    cachedAssets = assets;
    return assets;
  })().catch((err) => {
    assetsLoadPromise = null;
    throw err;
  });

  return assetsLoadPromise;
}

async function createLandmarker(): Promise<HandLandmarker> {
  const assets = await getOfflineMediaPipeAssets();
  const wasmFileset = {
    wasmLoaderPath: assets.wasmLoaderPath,
    wasmBinaryPath: assets.wasmBinaryPath,
  };
  try {
    return await HandLandmarker.createFromOptions(wasmFileset, {
      baseOptions: {
        modelAssetBuffer: new Uint8Array(assets.modelBytes),
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numHands: 2,
    });
  } catch {
    return await HandLandmarker.createFromOptions(wasmFileset, {
      baseOptions: {
        modelAssetBuffer: new Uint8Array(assets.modelBytes),
        delegate: 'CPU',
      },
      runningMode: 'VIDEO',
      numHands: 2,
    });
  }
}

/** Lazily loads at most one HandLandmarker instance; returns null if disposed while loading. */
export async function acquireHandLandmarker(): Promise<HandLandmarker | null> {
  if (activeLandmarker) return activeLandmarker;
  if (loadPromise) return loadPromise;

  const epoch = instanceEpoch;
  loadPromise = createLandmarker()
    .then((landmarker) => {
      if (epoch !== instanceEpoch) {
        landmarker.close();
        return null;
      }
      activeLandmarker = landmarker;
      return landmarker;
    })
    .catch((err) => {
      if (epoch === instanceEpoch) {
        loadPromise = null;
      }
      throw err;
    });

  return loadPromise;
}

/** Disposes the single active HandLandmarker instance and frees WebGL/WASM memory. */
export function disposeHandLandmarker(): void {
  instanceEpoch += 1;
  loadPromise = null;
  if (activeLandmarker) {
    try {
      activeLandmarker.close();
    } catch {
      // Ignore double-close errors during teardown
    }
    activeLandmarker = null;
  }
}

/** Clears the overlay canvas safely. */
export function clearHandOverlay(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}

/** Syncs canvas backing buffer size with its CSS box and devicePixelRatio. */
export function syncCanvasSize(canvas: HTMLCanvasElement, container: HTMLElement): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.round(container.clientWidth * dpr));
  const height = Math.max(1, Math.round(container.clientHeight * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}

/**
 * Draws hand bones (`--primary`) and joints (`--foreground`) aligned to the rendered `<video>`,
 * respecting `object-fit` (`cover`/`contain`) and CSS mirroring on `<video>` and `<canvas>`.
 */
export function drawHandOverlay(
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  hands: TrackedHand[]
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const boxW = canvas.clientWidth;
  const boxH = canvas.clientHeight;
  if (boxW <= 0 || boxH <= 0) return;

  const targetW = Math.max(1, Math.round(boxW * dpr));
  const targetH = Math.max(1, Math.round(boxH * dpr));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, boxW, boxH);

  if (hands.length === 0) return;

  const videoW = video.videoWidth;
  const videoH = video.videoHeight;
  if (videoW <= 0 || videoH <= 0) return;

  const videoStyle = getComputedStyle(video);
  const fit = videoStyle.objectFit || 'cover';
  const scale =
    fit === 'contain'
      ? Math.min(boxW / videoW, boxH / videoH)
      : Math.max(boxW / videoW, boxH / videoH);

  const drawW = videoW * scale;
  const drawH = videoH * scale;
  const offsetX = (boxW - drawW) / 2;
  const offsetY = (boxH - drawH) / 2;

  const canvasStyles = getComputedStyle(canvas);
  const boneColor = canvasStyles.getPropertyValue('--primary').trim() || canvasStyles.color;
  const jointColor = canvasStyles.getPropertyValue('--foreground').trim() || canvasStyles.color;

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const hand of hands) {
    const pts = hand.landmarks;
    if (pts.length === 0) continue;

    // Draw bones in primary token colour
    ctx.strokeStyle = boneColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (const { start, end } of HandLandmarker.HAND_CONNECTIONS) {
      const a = pts[start];
      const b = pts[end];
      if (!a || !b) continue;
      ctx.moveTo(offsetX + a.x * drawW, offsetY + a.y * drawH);
      ctx.lineTo(offsetX + b.x * drawW, offsetY + b.y * drawH);
    }
    ctx.stroke();

    // Draw joints in foreground token colour with a subtle primary outline for legibility
    ctx.fillStyle = jointColor;
    ctx.strokeStyle = boneColor;
    ctx.lineWidth = 1.5;
    for (const lm of pts) {
      const cx = offsetX + lm.x * drawW;
      const cy = offsetY + lm.y * drawH;
      ctx.beginPath();
      ctx.arc(cx, cy, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
}

/**
 * Starts a per-frame HandLandmarker tracking loop on `video`.
 * Lazily initializes the single model instance and disposes it when `stop()` is called.
 */
export function startHandTracking(
  video: HTMLVideoElement,
  callbacks: HandTrackingCallbacks
): () => void {
  let stopped = false;
  let rvfcId: number | null = null;
  let rafId: number | null = null;
  let lastTimestampMs = 0;
  let lastVideoTime = -1;
  let fpsCount = 0;
  let fpsWindowStart = performance.now();

  const hasRVFC = typeof video.requestVideoFrameCallback === 'function';

  const cancelScheduled = () => {
    if (rvfcId !== null && typeof video.cancelVideoFrameCallback === 'function') {
      video.cancelVideoFrameCallback(rvfcId);
      rvfcId = null;
    }
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  };

  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancelScheduled();
    disposeHandLandmarker();
    callbacks.onFps?.(0);
    callbacks.onStateChange?.('idle');
  };

  const runLoop = (landmarker: HandLandmarker) => {
    const scheduleNext = () => {
      if (stopped) return;
      if (hasRVFC) {
        rvfcId = video.requestVideoFrameCallback(onTick);
      } else {
        rafId = requestAnimationFrame(onTick);
      }
    };

    const onTick = (now: number) => {
      rvfcId = null;
      rafId = null;
      if (stopped) return;

      if (
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0 &&
        !video.paused &&
        !video.ended
      ) {
        const currentVideoTime = video.currentTime;
        if (hasRVFC || currentVideoTime !== lastVideoTime) {
          lastVideoTime = currentVideoTime;
          const timestampMs = Math.max(Math.floor(now), lastTimestampMs + 1);
          lastTimestampMs = timestampMs;

          try {
            const result = landmarker.detectForVideo(video, timestampMs);
            const hands: TrackedHand[] = (result.landmarks ?? []).map((pts, idx) => {
              const cat = result.handedness?.[idx]?.[0];
              const name = cat?.categoryName;
              const handedness = name === 'Left' || name === 'Right' ? name : 'Unknown';
              return {
                handedness,
                score: cat?.score ?? 0,
                landmarks: pts.map((p) => ({ x: p.x, y: p.y, z: p.z })),
              };
            });

            callbacks.onFrame({ t: timestampMs, hands });

            fpsCount += 1;
            const elapsed = now - fpsWindowStart;
            if (elapsed >= 500) {
              const fps = Math.round((fpsCount * 1000) / elapsed);
              callbacks.onFps?.(fps);
              fpsCount = 0;
              fpsWindowStart = now;
            }
          } catch {
            // Skip isolated frame errors without crashing live tracking
          }
        }
      }

      scheduleNext();
    };

    scheduleNext();
  };

  void Promise.resolve().then(async () => {
    if (stopped) return;
    callbacks.onStateChange?.('loading');
    try {
      const landmarker = await acquireHandLandmarker();
      if (stopped || !landmarker) return;
      callbacks.onStateChange?.('ready');
      runLoop(landmarker);
    } catch (err) {
      if (stopped) return;
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Could not load offline hand tracker model.';
      callbacks.onStateChange?.('error', msg);
    }
  });

  return stop;
}
