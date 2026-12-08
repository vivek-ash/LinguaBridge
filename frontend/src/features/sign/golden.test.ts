import { describe, it, expect } from 'vitest';
import golden from './__fixtures__/golden.json';
import { extractFrameFeatures, FRAME_FEATURE_LENGTH } from './features';
import type { HandFrame } from './handTracker';

interface GoldenSample {
  name: string;
  mirror?: boolean;
  frame: HandFrame;
  expectedFeatures: number[];
}

interface GoldenFixtureFile {
  spec: string;
  featureLength: number;
  sampleCount: number;
  samples: GoldenSample[];
}

describe('TypeScript vs Python feature parity (golden.json)', () => {
  const fixture = golden as GoldenFixtureFile;

  it('contains at least 20 samples matching 128-dim spec', () => {
    expect(fixture.featureLength).toBe(FRAME_FEATURE_LENGTH);
    expect(fixture.samples.length).toBeGreaterThanOrEqual(20);
  });

  it('produces TypeScript feature vectors equal to Python within 1e-6 on every sample', () => {
    for (const sample of fixture.samples) {
      expect(sample.expectedFeatures).toHaveLength(FRAME_FEATURE_LENGTH);

      const actual = extractFrameFeatures(sample.frame, {
        mirror: sample.mirror ?? false,
      });

      expect(actual).toHaveLength(FRAME_FEATURE_LENGTH);
      for (let i = 0; i < FRAME_FEATURE_LENGTH; i += 1) {
        const diff = Math.abs(actual[i] - sample.expectedFeatures[i]);
        if (diff > 1e-6) {
          throw new Error(
            `Parity mismatch in sample "${sample.name}" at index ${i}: ` +
              `ts=${actual[i]} py=${sample.expectedFeatures[i]} diff=${diff}`
          );
        }
      }
    }
  });
});
