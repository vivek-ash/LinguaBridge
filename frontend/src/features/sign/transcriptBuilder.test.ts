import { beforeEach, describe, it, expect } from 'vitest';
import { TranscriptBuilder } from './transcriptBuilder';
import { useSignStore } from '@/store/useSignStore';

describe('TranscriptBuilder smoothing and commit rules', () => {
  beforeEach(() => {
    useSignStore.getState().clearTranscript();
  });

  it('commits a stable sign exactly once after hold time elapses', () => {
    const builder = new TranscriptBuilder({
      smoothingWindow: 5,
      minVotes: 3,
      holdMs: 500,
      pauseMs: 800,
    });

    const committed: string[] = [];
    // Step every 100ms with stable HELLO @ 0.90
    for (let t = 0; t <= 1500; t += 100) {
      const res = builder.step({
        label: 'HELLO',
        confidence: 0.9,
        hasHands: true,
        timestampMs: t,
        confidenceThreshold: 0.65,
      });
      if (res.committedLabel) committed.push(res.committedLabel);
    }

    expect(committed).toEqual(['HELLO']);
  });

  it('does not commit when predictions flicker between signs', () => {
    const builder = new TranscriptBuilder({
      smoothingWindow: 3,
      minVotes: 2,
      holdMs: 500,
      pauseMs: 800,
    });

    const sequence = ['HELLO', 'PLEASE', 'HELLO', 'PLEASE', 'HELP', 'PLEASE', 'HELP', 'HELLO'];
    const committed: string[] = [];

    sequence.forEach((label, idx) => {
      const res = builder.step({
        label,
        confidence: 0.92,
        hasHands: true,
        timestampMs: idx * 200,
        confidenceThreshold: 0.65,
      });
      if (res.committedLabel) committed.push(res.committedLabel);
    });

    expect(committed).toEqual([]);
  });

  it('requires a pause or hands-down before committing the same sign twice', () => {
    const builder = new TranscriptBuilder({
      smoothingWindow: 3,
      minVotes: 2,
      holdMs: 400,
      pauseMs: 800,
    });

    const store = useSignStore.getState();

    // First stable HELLO -> commits once
    for (let t = 0; t <= 600; t += 100) {
      const res = builder.step({
        label: 'HELLO',
        confidence: 0.9,
        hasHands: true,
        timestampMs: t,
        confidenceThreshold: 0.65,
      });
      if (res.committedLabel) store.commitToken(res.committedLabel);
    }
    expect(useSignStore.getState().transcript).toBe('hello ');

    // Brief 300ms gap (< 800ms pause) then HELLO again -> still blocked by repeat guard
    builder.step({
      label: 'NONE',
      confidence: 0.95,
      hasHands: false,
      timestampMs: 700,
      confidenceThreshold: 0.65,
    });
    builder.step({
      label: 'NONE',
      confidence: 0.95,
      hasHands: false,
      timestampMs: 900,
      confidenceThreshold: 0.65,
    });
    for (let t = 1000; t <= 1600; t += 100) {
      const res = builder.step({
        label: 'HELLO',
        confidence: 0.9,
        hasHands: true,
        timestampMs: t,
        confidenceThreshold: 0.65,
      });
      if (res.committedLabel) store.commitToken(res.committedLabel);
    }
    expect(useSignStore.getState().transcript).toBe('hello ');

    // Full >= 800ms hands-down pause -> clears repeat guard -> HELLO commits a second time
    builder.step({
      label: 'NONE',
      confidence: 0.95,
      hasHands: false,
      timestampMs: 1700,
      confidenceThreshold: 0.65,
    });
    builder.step({
      label: 'NONE',
      confidence: 0.95,
      hasHands: false,
      timestampMs: 2600,
      confidenceThreshold: 0.65,
    });
    for (let t = 2700; t <= 3400; t += 100) {
      const res = builder.step({
        label: 'HELLO',
        confidence: 0.9,
        hasHands: true,
        timestampMs: t,
        confidenceThreshold: 0.65,
      });
      if (res.committedLabel) store.commitToken(res.committedLabel);
    }
    expect(useSignStore.getState().transcript).toBe('hello hello ');
  });

  it('joins fingerspelled letters into a word and adds a space on pause', () => {
    const builder = new TranscriptBuilder({
      smoothingWindow: 3,
      minVotes: 2,
      holdMs: 300,
      pauseMs: 800,
    });

    const store = useSignStore.getState();

    // Letter H
    for (let t = 0; t <= 500; t += 100) {
      const res = builder.step({
        label: 'H',
        confidence: 0.9,
        hasHands: true,
        timestampMs: t,
        confidenceThreshold: 0.65,
      });
      if (res.committedLabel) store.commitToken(res.committedLabel);
    }
    // Letter I (no pause -> joins directly)
    for (let t = 600; t <= 1100; t += 100) {
      const res = builder.step({
        label: 'I',
        confidence: 0.9,
        hasHands: true,
        timestampMs: t,
        confidenceThreshold: 0.65,
      });
      if (res.committedLabel) store.commitToken(res.committedLabel);
    }
    expect(useSignStore.getState().transcript).toBe('HI');

    // Hands down >= 800ms -> adds trailing space word boundary
    builder.step({
      label: 'NONE',
      confidence: 1,
      hasHands: false,
      timestampMs: 1200,
      confidenceThreshold: 0.65,
    });
    const pauseRes = builder.step({
      label: 'NONE',
      confidence: 1,
      hasHands: false,
      timestampMs: 2050,
      confidenceThreshold: 0.65,
    });
    expect(pauseRes.pauseTriggered).toBe(true);
    if (pauseRes.pauseTriggered) store.addPauseSpace();

    expect(useSignStore.getState().transcript).toBe('HI ');
  });

  it('ignores low-confidence predictions', () => {
    const builder = new TranscriptBuilder({
      smoothingWindow: 3,
      minVotes: 2,
      holdMs: 300,
      pauseMs: 800,
    });

    for (let t = 0; t <= 1000; t += 100) {
      const res = builder.step({
        label: 'PLEASE',
        confidence: 0.45,
        hasHands: true,
        timestampMs: t,
        confidenceThreshold: 0.65,
      });
      expect(res.liveCandidate).toBeNull();
      expect(res.committedLabel).toBeNull();
    }
  });

  it('ignores NONE predictions and never emits NONE as candidate or token', () => {
    const builder = new TranscriptBuilder({
      smoothingWindow: 3,
      minVotes: 2,
      holdMs: 300,
      pauseMs: 800,
    });

    for (let t = 0; t <= 1500; t += 100) {
      const res = builder.step({
        label: 'NONE',
        confidence: 0.99,
        hasHands: true,
        timestampMs: t,
        confidenceThreshold: 0.65,
      });
      expect(res.liveCandidate).toBeNull();
      expect(res.committedLabel).toBeNull();
    }
  });
});

describe('useSignStore undo and clear', () => {
  it('undoes the last committed token and clears transcript cleanly', () => {
    const store = useSignStore.getState();
    store.clearTranscript();
    store.commitToken('HELLO');
    store.commitToken('THANK_YOU');
    expect(useSignStore.getState().transcript).toBe('hello thank you ');

    store.undoLast();
    expect(useSignStore.getState().transcript).toBe('hello ');

    store.clearTranscript();
    expect(useSignStore.getState().transcript).toBe('');
  });
});
