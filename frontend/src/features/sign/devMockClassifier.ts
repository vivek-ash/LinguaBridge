import {
  FRAME_FEATURE_LENGTH,
  HAND_FEATURE_COUNT,
  LANDMARK_VECTOR_LENGTH,
} from './features';
import type { SignClassifier, SignLanguageCode, SignPrediction } from './classifier';

const SAMPLE_SIGNS: Record<SignLanguageCode, readonly string[]> = {
  asl: ['HELLO', 'THANK_YOU', 'PLEASE', 'HELP', 'YES'],
  isl: ['NAMASTE', 'THANK_YOU', 'PLEASE', 'WATER', 'HELP'],
  bsl: ['HELLO', 'THANK_YOU', 'PLEASE', 'SORRY', 'GOOD'],
};

const FINGER_JOINTS: ReadonlyArray<readonly [tip: number, pip: number]> = [
  [8, 6],   // Index
  [12, 10], // Middle
  [16, 14], // Ring
  [20, 18], // Pinky
];

function landmarkDist(window: Float32Array, handOffset: number, idx: number): number {
  const base = handOffset + idx * 3;
  return Math.hypot(
    window[base] ?? 0,
    window[base + 1] ?? 0,
    window[base + 2] ?? 0
  );
}

function countExtendedFingers(window: Float32Array, handOffset: number): number {
  let count = 0;
  for (const [tip, pip] of FINGER_JOINTS) {
    if (landmarkDist(window, handOffset, tip) > landmarkDist(window, handOffset, pip) * 1.1) {
      count += 1;
    }
  }
  return count;
}

/**
 * Development-only mock classifier (requires `?mock=1` and `import.meta.env.DEV`).
 * Maps finger extension count deterministically to sample labels so a steady hand
 * holds a single stable label (allowing repeat-guard verification) instead of cycling blindly.
 * Never imported or bundled in production builds.
 */
export class DevMockClassifier implements SignClassifier {
  private lang: SignLanguageCode = 'asl';

  async load(lang: SignLanguageCode): Promise<void> {
    this.lang = lang;
  }

  async predict(window: Float32Array, windowSize?: number): Promise<SignPrediction> {
    const frames = windowSize ?? Math.floor(window.length / FRAME_FEATURE_LENGTH);
    const lastOffset = Math.max(0, (frames - 1) * FRAME_FEATURE_LENGTH);
    const leftPresent = window[lastOffset + LANDMARK_VECTOR_LENGTH] ?? 0;
    const rightPresent = window[lastOffset + LANDMARK_VECTOR_LENGTH + 1] ?? 0;

    if (leftPresent === 0 && rightPresent === 0) {
      return {
        label: 'NONE',
        confidence: 0.96,
        top3: [
          { label: 'NONE', confidence: 0.96 },
          { label: 'HELLO', confidence: 0.03 },
          { label: 'PLEASE', confidence: 0.01 },
        ],
      };
    }

    const activeHandOffset = rightPresent === 1 ? lastOffset + HAND_FEATURE_COUNT : lastOffset;
    const extended = countExtendedFingers(window, activeHandOffset);
    // Map 1..4 extended fingers -> vocab[0..3], 0 (fist) -> vocab[4]
    const vocab = SAMPLE_SIGNS[this.lang];
    const idx = extended === 0 ? 4 : Math.min(3, extended - 1);
    const secondIdx = (idx + 1) % vocab.length;

    return {
      label: vocab[idx],
      confidence: 0.88,
      top3: [
        { label: vocab[idx], confidence: 0.88 },
        { label: vocab[secondIdx], confidence: 0.08 },
        { label: 'NONE', confidence: 0.04 },
      ],
    };
  }
}
