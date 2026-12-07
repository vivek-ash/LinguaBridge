import type { HandFrame, LandmarkPoint, TrackedHand } from './handTracker';

export const NUM_LANDMARKS = 21;
export const COORDS_PER_LANDMARK = 3;
export const HAND_FEATURE_COUNT = NUM_LANDMARKS * COORDS_PER_LANDMARK; // 63
export const NUM_HAND_SLOTS = 2; // 0 = Left, 1 = Right
export const LANDMARK_VECTOR_LENGTH = NUM_HAND_SLOTS * HAND_FEATURE_COUNT; // 126
export const PRESENCE_FLAG_COUNT = 2; // [leftPresent, rightPresent]
export const FRAME_FEATURE_LENGTH = LANDMARK_VECTOR_LENGTH + PRESENCE_FLAG_COUNT; // 128

export const WRIST_INDEX = 0;
export const PALM_REF_INDEX = 9;
export const PALM_FALLBACK_INDEX = 5;
export const PALM_EPSILON = 1e-6;

export const DEFAULT_WINDOW_SIZE = 30;
export const DEFAULT_WINDOW_STRIDE = 4;

export interface ExtractFrameOptions {
  mirror?: boolean;
}

export interface WindowPushResult {
  fill: number;
  windowSize: number;
  isReady: boolean;
  shouldEmit: boolean;
  window: Float32Array | null;
}

function norm3d(dx: number, dy: number, dz: number): number {
  return Math.hypot(dx, dy, dz);
}

/**
 * Normalizes 21 landmarks relative to wrist (index 0) and scales by 3D palm size
 * (`||p[9] - p[0]||`, falling back to `||p[5] - p[0]||`, then `1`).
 */
export function normalizeHand(
  landmarks: readonly LandmarkPoint[],
  mirror = false
): Float32Array {
  const out = new Float32Array(HAND_FEATURE_COUNT);
  if (landmarks.length !== NUM_LANDMARKS) {
    return out;
  }

  const w = landmarks[WRIST_INDEX];
  const wx = mirror ? 1 - w.x : w.x;
  const wy = w.y;
  const wz = w.z;

  const ref = landmarks[PALM_REF_INDEX];
  const refX = (mirror ? 1 - ref.x : ref.x) - wx;
  const refY = ref.y - wy;
  const refZ = ref.z - wz;
  let palmSize = norm3d(refX, refY, refZ);

  if (palmSize < PALM_EPSILON) {
    const fb = landmarks[PALM_FALLBACK_INDEX];
    const fbX = (mirror ? 1 - fb.x : fb.x) - wx;
    const fbY = fb.y - wy;
    const fbZ = fb.z - wz;
    const fallbackSize = norm3d(fbX, fbY, fbZ);
    palmSize = fallbackSize >= PALM_EPSILON ? fallbackSize : 1;
  }

  const invScale = 1 / palmSize;
  for (let i = 0; i < NUM_LANDMARKS; i += 1) {
    const lm = landmarks[i];
    const lx = mirror ? 1 - lm.x : lm.x;
    const dx = (lx - wx) * invScale;
    const dy = (lm.y - wy) * invScale;
    const dz = (lm.z - wz) * invScale;
    const base = i * COORDS_PER_LANDMARK;
    out[base] = dx;
    out[base + 1] = dy;
    out[base + 2] = dz;
  }

  return out;
}

function effectiveHandedness(
  handedness: TrackedHand['handedness'],
  mirror: boolean
): TrackedHand['handedness'] {
  if (!mirror) return handedness;
  if (handedness === 'Left') return 'Right';
  if (handedness === 'Right') return 'Left';
  return 'Unknown';
}

/**
 * Converts one HandFrame into a 128-length Float32Array:
 * `[0..62]` Left hand, `[63..125]` Right hand, `[126]` leftPresent, `[127]` rightPresent.
 */
export function extractFrameFeatures(
  frame: HandFrame,
  options: ExtractFrameOptions = {}
): Float32Array {
  const mirror = options.mirror ?? false;
  const out = new Float32Array(FRAME_FEATURE_LENGTH);

  let leftHand: TrackedHand | null = null;
  let rightHand: TrackedHand | null = null;
  const unknownHands: TrackedHand[] = [];

  for (const hand of frame.hands) {
    if (!hand || hand.landmarks.length !== NUM_LANDMARKS) continue;
    const side = effectiveHandedness(hand.handedness, mirror);
    if (side === 'Left') {
      if (!leftHand || hand.score > leftHand.score) {
        leftHand = hand;
      }
    } else if (side === 'Right') {
      if (!rightHand || hand.score > rightHand.score) {
        rightHand = hand;
      }
    } else {
      unknownHands.push(hand);
    }
  }

  if (unknownHands.length > 0) {
    unknownHands.sort((a, b) => b.score - a.score);
    for (const hand of unknownHands) {
      if (!leftHand) {
        leftHand = hand;
      } else if (!rightHand) {
        rightHand = hand;
      } else {
        break;
      }
    }
  }

  if (leftHand) {
    out.set(normalizeHand(leftHand.landmarks, mirror), 0);
    out[LANDMARK_VECTOR_LENGTH] = 1;
  }

  if (rightHand) {
    out.set(normalizeHand(rightHand.landmarks, mirror), HAND_FEATURE_COUNT);
    out[LANDMARK_VECTOR_LENGTH + 1] = 1;
  }

  return out;
}

/**
 * Packs a sequence of `T` frame vectors (each of length `128`) into a contiguous
 * row-major `Float32Array(T * 128)` ordered oldest -> newest.
 */
export function buildFeatureWindow(
  frames: readonly Float32Array[],
  windowSize = DEFAULT_WINDOW_SIZE
): Float32Array {
  if (frames.length !== windowSize) {
    throw new Error(`Expected ${windowSize} frames to build window, got ${frames.length}`);
  }
  const windowTensor = new Float32Array(windowSize * FRAME_FEATURE_LENGTH);
  for (let i = 0; i < windowSize; i += 1) {
    const frame = frames[i];
    if (frame.length !== FRAME_FEATURE_LENGTH) {
      throw new Error(
        `Frame ${i} has length ${frame.length}, expected ${FRAME_FEATURE_LENGTH}`
      );
    }
    windowTensor.set(frame, i * FRAME_FEATURE_LENGTH);
  }
  return windowTensor;
}

/** Sliding FIFO buffer collecting `T` feature frames and emitting every `stride` frames. */
export class FeatureWindowBuffer {
  readonly windowSize: number;
  readonly stride: number;
  private frames: Float32Array[] = [];
  private totalPushed = 0;

  constructor(
    windowSize = DEFAULT_WINDOW_SIZE,
    stride = DEFAULT_WINDOW_STRIDE
  ) {
    if (windowSize < 1) throw new Error('windowSize must be >= 1');
    if (stride < 1) throw new Error('stride must be >= 1');
    this.windowSize = windowSize;
    this.stride = stride;
  }

  get fill(): number {
    return this.frames.length;
  }

  get isReady(): boolean {
    return this.frames.length >= this.windowSize;
  }

  reset(): void {
    this.frames = [];
    this.totalPushed = 0;
  }

  push(frameVector: Float32Array): WindowPushResult {
    if (frameVector.length !== FRAME_FEATURE_LENGTH) {
      throw new Error(
        `Expected frame vector of length ${FRAME_FEATURE_LENGTH}, got ${frameVector.length}`
      );
    }

    this.frames.push(new Float32Array(frameVector));
    if (this.frames.length > this.windowSize) {
      this.frames.shift();
    }
    this.totalPushed += 1;

    const isReady = this.frames.length === this.windowSize;
    const shouldEmit =
      isReady && (this.totalPushed - this.windowSize) % this.stride === 0;

    return {
      fill: this.frames.length,
      windowSize: this.windowSize,
      isReady,
      shouldEmit,
      window: shouldEmit ? buildFeatureWindow(this.frames, this.windowSize) : null,
    };
  }

  snapshot(): Float32Array | null {
    if (!this.isReady) return null;
    return buildFeatureWindow(this.frames, this.windowSize);
  }
}
