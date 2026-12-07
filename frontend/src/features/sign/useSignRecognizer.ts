import { useCallback, useEffect, useRef, useState } from 'react';
import type { HandFrame } from '@/features/sign/handTracker';
import {
  DEFAULT_WINDOW_SIZE,
  DEFAULT_WINDOW_STRIDE,
  FeatureWindowBuffer,
  extractFrameFeatures,
} from '@/features/sign/features';
import {
  createSignClassifier,
  isMockModeEnabled,
  type SignClassifier,
  type SignPrediction,
} from '@/features/sign/classifier';
import { TranscriptBuilder } from '@/features/sign/transcriptBuilder';
import { useSignStore } from '@/store/useSignStore';

export interface DevRecognizerStats {
  windowFill: number;
  windowSize: number;
  lastPrediction: SignPrediction | null;
}

export interface UseSignRecognizerReturn {
  onHandFrame: (frame: HandFrame) => void;
  mockEnabled: boolean;
  devStats: DevRecognizerStats;
}

export function useSignRecognizer(isLive: boolean): UseSignRecognizerReturn {
  const language = useSignStore((s) => s.language);
  const mirror = useSignStore((s) => s.mirror);
  const confidenceThreshold = useSignStore((s) => s.confidenceThreshold);
  const commitToken = useSignStore((s) => s.commitToken);
  const addPauseSpace = useSignStore((s) => s.addPauseSpace);
  const setLiveCandidate = useSignStore((s) => s.setLiveCandidate);

  const mockEnabled = import.meta.env.DEV ? isMockModeEnabled() : false;

  const bufferRef = useRef(new FeatureWindowBuffer(DEFAULT_WINDOW_SIZE, DEFAULT_WINDOW_STRIDE));
  const builderRef = useRef(new TranscriptBuilder());
  const classifierRef = useRef<SignClassifier | null>(null);
  const predictEpochRef = useRef(0);
  const thresholdRef = useRef(confidenceThreshold);
  const mirrorRef = useRef(mirror);

  const [windowFill, setWindowFill] = useState(0);
  const [lastPrediction, setLastPrediction] = useState<SignPrediction | null>(null);

  useEffect(() => {
    thresholdRef.current = confidenceThreshold;
  }, [confidenceThreshold]);

  useEffect(() => {
    mirrorRef.current = mirror;
  }, [mirror]);

  // Load / reload classifier for selected sign language
  useEffect(() => {
    let cancelled = false;
    predictEpochRef.current += 1;

    void createSignClassifier().then(async (clf) => {
      if (!clf || cancelled) {
        clf?.dispose?.();
        return;
      }
      await clf.load(language);
      if (cancelled) {
        clf.dispose?.();
        return;
      }
      classifierRef.current = clf;
    });

    return () => {
      cancelled = true;
      classifierRef.current?.dispose?.();
      classifierRef.current = null;
    };
  }, [language]);

  // Reset recognizer smoothing & window when camera stops (transcript is preserved)
  useEffect(() => {
    if (!isLive) {
      predictEpochRef.current += 1;
      bufferRef.current.reset();
      builderRef.current.reset();
      setLiveCandidate(null);
    }
  }, [isLive, setLiveCandidate]);

  const applyStepOutput = useCallback(
    (label: string, confidence: number, hasHands: boolean, timestampMs: number) => {
      const stepRes = builderRef.current.step({
        label,
        confidence,
        hasHands,
        timestampMs,
        confidenceThreshold: thresholdRef.current,
      });

      setLiveCandidate(stepRes.liveCandidate);
      if (stepRes.committedLabel) {
        commitToken(stepRes.committedLabel);
      }
      if (stepRes.pauseTriggered) {
        addPauseSpace();
      }
    },
    [addPauseSpace, commitToken, setLiveCandidate]
  );

  const onHandFrame = useCallback(
    (frame: HandFrame) => {
      const vec = extractFrameFeatures(frame, { mirror: mirrorRef.current });
      const res = bufferRef.current.push(vec);
      if (mockEnabled) {
        setWindowFill(res.fill);
      }

      const hasHands = frame.hands.length > 0;
      if (!hasHands) {
        applyStepOutput('NONE', 1, false, frame.t);
        return;
      }

      if (!res.shouldEmit || !res.window || !classifierRef.current) {
        return;
      }

      const clf = classifierRef.current;
      const epoch = predictEpochRef.current;
      void clf.predict(res.window, res.windowSize).then((pred) => {
        if (predictEpochRef.current !== epoch) return;
        if (mockEnabled) {
          setLastPrediction(pred);
        }
        applyStepOutput(pred.label, pred.confidence, true, frame.t);
      });
    },
    [applyStepOutput, mockEnabled]
  );

  return {
    onHandFrame,
    mockEnabled,
    devStats: {
      windowFill: isLive ? windowFill : 0,
      windowSize: DEFAULT_WINDOW_SIZE,
      lastPrediction: isLive ? lastPrediction : null,
    },
  };
}
