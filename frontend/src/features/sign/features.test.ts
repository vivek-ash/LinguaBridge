import { describe, it, expect } from 'vitest';
import {
  DEFAULT_WINDOW_SIZE,
  FRAME_FEATURE_LENGTH,
  HAND_FEATURE_COUNT,
  LANDMARK_VECTOR_LENGTH,
  NUM_LANDMARKS,
  FeatureWindowBuffer,
  buildFeatureWindow,
  extractFrameFeatures,
  normalizeHand,
} from './features';
import type { HandFrame, LandmarkPoint } from './handTracker';

function makeSyntheticLandmarks(): LandmarkPoint[] {
  const pts: LandmarkPoint[] = [];
  for (let i = 0; i < NUM_LANDMARKS; i += 1) {
    pts.push({
      x: 0.3 + i * 0.012,
      y: 0.65 - (i % 5) * 0.04 - Math.floor(i / 5) * 0.02,
      z: -0.02 + i * 0.003,
    });
  }
  // Give wrist (0) and middle MCP (9) a clear, realistic separation
  pts[0] = { x: 0.4, y: 0.7, z: 0.0 };
  pts[9] = { x: 0.43, y: 0.5, z: -0.02 };
  return pts;
}

function translateLandmarks(
  pts: readonly LandmarkPoint[],
  tx: number,
  ty: number,
  tz: number
): LandmarkPoint[] {
  return pts.map((p) => ({ x: p.x + tx, y: p.y + ty, z: p.z + tz }));
}

function scaleLandmarks(pts: readonly LandmarkPoint[], k: number): LandmarkPoint[] {
  return pts.map((p) => ({ x: p.x * k, y: p.y * k, z: p.z * k }));
}

describe('normalizeHand & translation/scale invariance', () => {
  it('places wrist at origin and produces 63 values', () => {
    const base = makeSyntheticLandmarks();
    const vec = normalizeHand(base);
    expect(vec).toHaveLength(HAND_FEATURE_COUNT);
    expect(vec[0]).toBe(0);
    expect(vec[1]).toBe(0);
    expect(vec[2]).toBe(0);
    // Distance from wrist (0) to middle MCP (9) equals 1.0 after scaling
    const dist9 = Math.hypot(vec[9 * 3], vec[9 * 3 + 1], vec[9 * 3 + 2]);
    expect(dist9).toBeCloseTo(1, 5);
  });

  it('does not change when the hand moves or is uniformly scaled', () => {
    const base = makeSyntheticLandmarks();
    const baseVec = normalizeHand(base);

    const moved = translateLandmarks(base, 0.27, -0.41, 0.15);
    const movedVec = normalizeHand(moved);

    const scaledDown = scaleLandmarks(base, 0.35);
    const scaledUp = translateLandmarks(scaleLandmarks(base, 2.75), -0.5, 0.8, 0.1);
    const scaledDownVec = normalizeHand(scaledDown);
    const scaledUpVec = normalizeHand(scaledUp);

    for (let i = 0; i < HAND_FEATURE_COUNT; i += 1) {
      expect(movedVec[i]).toBeCloseTo(baseVec[i], 5);
      expect(scaledDownVec[i]).toBeCloseTo(baseVec[i], 5);
      expect(scaledUpVec[i]).toBeCloseTo(baseVec[i], 5);
    }
  });
});

describe('extractFrameFeatures missing-hand handling & layout', () => {
  it('outputs 126 + 2 = 128 values with zeros and flags 0 when no hands exist', () => {
    const emptyFrame: HandFrame = { t: 100, hands: [] };
    const vec = extractFrameFeatures(emptyFrame);
    expect(vec).toHaveLength(FRAME_FEATURE_LENGTH);
    expect(LANDMARK_VECTOR_LENGTH).toBe(126);
    for (let i = 0; i < FRAME_FEATURE_LENGTH; i += 1) {
      expect(vec[i]).toBe(0);
    }
  });

  it('puts Right hand in slot 1 with Left zeros and flag 0, and Left hand in slot 0', () => {
    const landmarks = makeSyntheticLandmarks();
    const rightOnly: HandFrame = {
      t: 200,
      hands: [{ handedness: 'Right', score: 0.95, landmarks }],
    };

    const vecR = extractFrameFeatures(rightOnly);
    expect(vecR[126]).toBe(0);
    expect(vecR[127]).toBe(1);
    for (let i = 0; i < HAND_FEATURE_COUNT; i += 1) {
      expect(vecR[i]).toBe(0);
    }
    expect(vecR[HAND_FEATURE_COUNT + 9 * 3 + 1]).not.toBe(0);

    const leftOnly: HandFrame = {
      t: 210,
      hands: [{ handedness: 'Left', score: 0.92, landmarks }],
    };
    const vecL = extractFrameFeatures(leftOnly);
    expect(vecL[126]).toBe(1);
    expect(vecL[127]).toBe(0);
    for (let i = HAND_FEATURE_COUNT; i < LANDMARK_VECTOR_LENGTH; i += 1) {
      expect(vecL[i]).toBe(0);
    }
  });

  it('treats hands with fewer than 21 landmarks as missing', () => {
    const partial: HandFrame = {
      t: 250,
      hands: [
        {
          handedness: 'Left',
          score: 0.9,
          landmarks: makeSyntheticLandmarks().slice(0, 10),
        },
      ],
    };
    const vec = extractFrameFeatures(partial);
    expect(vec[126]).toBe(0);
    expect(vec[127]).toBe(0);
  });
});

describe('mirror behavior for left-handed signers', () => {
  it('mirrors X coordinates and swaps Left <-> Right slots', () => {
    const raw = makeSyntheticLandmarks();
    const mirroredRaw = raw.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z }));

    const leftSignerFrame: HandFrame = {
      t: 300,
      hands: [{ handedness: 'Left', score: 0.98, landmarks: mirroredRaw }],
    };
    const rightSignerFrame: HandFrame = {
      t: 300,
      hands: [{ handedness: 'Right', score: 0.98, landmarks: raw }],
    };

    const mirroredVec = extractFrameFeatures(leftSignerFrame, { mirror: true });
    const referenceRightVec = extractFrameFeatures(rightSignerFrame, { mirror: false });

    expect(mirroredVec[126]).toBe(0);
    expect(mirroredVec[127]).toBe(1);
    for (let i = 0; i < FRAME_FEATURE_LENGTH; i += 1) {
      expect(mirroredVec[i]).toBeCloseTo(referenceRightVec[i], 5);
    }
  });
});

describe('FeatureWindowBuffer length, chronological order and stride', () => {
  function tagFrame(tag: number): Float32Array {
    const v = new Float32Array(FRAME_FEATURE_LENGTH);
    v[3] = tag; // landmark 1 x carries the unique sequence tag
    v[126] = 1;
    return v;
  }

  function frameTag(tensor: Float32Array, row: number): number {
    return tensor[row * FRAME_FEATURE_LENGTH + 3];
  }

  it('fills up to T frames, emits on stride, and preserves oldest->newest order', () => {
    const buf = new FeatureWindowBuffer(4, 2);

    expect(buf.push(tagFrame(1)).shouldEmit).toBe(false);
    expect(buf.push(tagFrame(2)).shouldEmit).toBe(false);
    const third = buf.push(tagFrame(3));
    expect(third.fill).toBe(3);
    expect(third.isReady).toBe(false);
    expect(third.shouldEmit).toBe(false);

    // Frame 4 completes initial window [1, 2, 3, 4]
    const fourth = buf.push(tagFrame(4));
    expect(fourth.fill).toBe(4);
    expect(fourth.isReady).toBe(true);
    expect(fourth.shouldEmit).toBe(true);
    expect(fourth.window).toHaveLength(4 * FRAME_FEATURE_LENGTH);
    expect([
      frameTag(fourth.window!, 0),
      frameTag(fourth.window!, 1),
      frameTag(fourth.window!, 2),
      frameTag(fourth.window!, 3),
    ]).toEqual([1, 2, 3, 4]);

    // Frame 5 -> skipped by stride 2
    const fifth = buf.push(tagFrame(5));
    expect(fifth.fill).toBe(4);
    expect(fifth.shouldEmit).toBe(false);

    // Frame 6 -> emits window [3, 4, 5, 6]
    const sixth = buf.push(tagFrame(6));
    expect(sixth.shouldEmit).toBe(true);
    expect([
      frameTag(sixth.window!, 0),
      frameTag(sixth.window!, 1),
      frameTag(sixth.window!, 2),
      frameTag(sixth.window!, 3),
    ]).toEqual([3, 4, 5, 6]);
  });

  it('builds a default 30-frame window of length 30 * 128', () => {
    const frames = Array.from({ length: DEFAULT_WINDOW_SIZE }, (_, idx) => tagFrame(idx + 10));
    const tensor = buildFeatureWindow(frames);
    expect(tensor).toHaveLength(DEFAULT_WINDOW_SIZE * FRAME_FEATURE_LENGTH);
    expect(frameTag(tensor, 0)).toBe(10);
    expect(frameTag(tensor, DEFAULT_WINDOW_SIZE - 1)).toBe(10 + DEFAULT_WINDOW_SIZE - 1);
  });
});
