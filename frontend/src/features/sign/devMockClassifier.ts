import { FRAME_FEATURE_LENGTH, LANDMARK_VECTOR_LENGTH } from './features';
import type { SignClassifier, SignLanguageCode, SignPrediction } from './classifier';

const SAMPLE_SIGNS: Record<SignLanguageCode, readonly string[]> = {
  asl: ['HELLO', 'THANK_YOU', 'PLEASE', 'HELP', 'YES'],
  isl: ['NAMASTE', 'THANK_YOU', 'PLEASE', 'WATER', 'HELP'],
  bsl: ['HELLO', 'THANK_YOU', 'PLEASE', 'SORRY', 'GOOD'],
};

/**
 * Development-only mock classifier (requires `?mock=1` and `import.meta.env.DEV`).
 * Never imported or bundled in production builds.
 */
export class DevMockClassifier implements SignClassifier {
  private lang: SignLanguageCode = 'asl';
  private step = 0;

  async load(lang: SignLanguageCode): Promise<void> {
    this.lang = lang;
    this.step = 0;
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

    const vocab = SAMPLE_SIGNS[this.lang];
    const idx = this.step % vocab.length;
    const secondIdx = (idx + 1) % vocab.length;
    this.step += 1;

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
