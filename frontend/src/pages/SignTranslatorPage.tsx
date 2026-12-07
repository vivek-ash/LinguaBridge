import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { Hand } from 'lucide-react';
import { PageHeader } from '@/components/common/ui';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { CameraPanel } from '@/components/sign/CameraPanel';
import { useCamera } from '@/features/sign/useCamera';
import type { HandFrame } from '@/features/sign/handTracker';
import {
  DEFAULT_WINDOW_SIZE,
  DEFAULT_WINDOW_STRIDE,
  FeatureWindowBuffer,
  LANDMARK_VECTOR_LENGTH,
  PRESENCE_FLAG_COUNT,
  extractFrameFeatures,
} from '@/features/sign/features';
import {
  createSignClassifier,
  isMockModeEnabled,
  type SignClassifier,
  type SignPrediction,
} from '@/features/sign/classifier';

export default function SignTranslatorPage() {
  const { t } = useTranslation();
  const camera = useCamera();
  const mockEnabled = import.meta.env.DEV ? isMockModeEnabled() : false;

  const bufferRef = useRef<FeatureWindowBuffer | null>(null);
  const classifierRef = useRef<SignClassifier | null>(null);
  const [windowFill, setWindowFill] = useState(0);
  const [mockPrediction, setMockPrediction] = useState<SignPrediction | null>(null);

  useEffect(() => {
    if (!import.meta.env.DEV || !mockEnabled) return;

    let cancelled = false;
    bufferRef.current = new FeatureWindowBuffer(DEFAULT_WINDOW_SIZE, DEFAULT_WINDOW_STRIDE);

    void createSignClassifier().then(async (clf) => {
      if (!clf || cancelled) {
        clf?.dispose?.();
        return;
      }
      await clf.load('asl');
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
      bufferRef.current?.reset();
      bufferRef.current = null;
    };
  }, [mockEnabled]);

  useEffect(() => {
    if (!import.meta.env.DEV || !mockEnabled) return;
    if (camera.status !== 'live') {
      bufferRef.current?.reset();
    }
  }, [camera.status, mockEnabled]);

  const handleHandFrame = useCallback(
    (frame: HandFrame) => {
      if (!import.meta.env.DEV || !mockEnabled) return;
      if (!bufferRef.current) {
        bufferRef.current = new FeatureWindowBuffer(DEFAULT_WINDOW_SIZE, DEFAULT_WINDOW_STRIDE);
      }

      const vec = extractFrameFeatures(frame);
      const res = bufferRef.current.push(vec);
      setWindowFill(res.fill);

      if (res.shouldEmit && res.window && classifierRef.current) {
        void classifierRef.current.predict(res.window, res.windowSize).then((pred) => {
          setMockPrediction(pred);
        });
      }
    },
    [mockEnabled]
  );

  const displayedFill = camera.status === 'live' ? windowFill : 0;
  const displayedPrediction = camera.status === 'live' ? mockPrediction : null;

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <PageHeader
          title={t('signTranslator.title', 'Sign Translator')}
          description={t('signTranslator.description', 'Sign to the camera. Get text or voice.')}
        />
      </div>

      <ErrorBoundary>
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-4"
        >
          <div className="relative grid overflow-hidden panel md:grid-cols-2">
            {/* Left panel: Camera */}
            <CameraPanel
              camera={camera}
              onHandFrame={mockEnabled ? handleHandFrame : undefined}
            />

            {/* Right panel: Translation output placeholder (Marigold role) */}
            <div className="flex min-h-[340px] flex-col reply md:min-h-[clamp(360px,calc(100dvh-23rem),640px)]">
              <div className="flex min-h-16 items-center justify-between gap-3 px-4 sm:px-5">
                <span className="inline-flex items-center gap-2 rounded-full bg-card/40 px-3.5 py-1.5 text-xs font-semibold">
                  <Hand className="size-3.5" />
                  Translation output
                </span>
              </div>

              <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
                <p className="text-lg font-bold">Ready for sign recognition</p>
                <p className="mt-1.5 max-w-[38ch] text-sm leading-relaxed opacity-80">
                  {t(
                    'signTranslator.placeholderDesc',
                    'Recognised English words and translated text or voice will appear here in upcoming slices.'
                  )}
                </p>
              </div>
            </div>
          </div>

          {import.meta.env.DEV && mockEnabled && (
            <div
              role="status"
              aria-label="Feature pipeline diagnostics"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-accent px-4 py-2.5 text-xs font-semibold text-accent-foreground"
            >
              <div className="flex flex-wrap items-center gap-3">
                <span className="rounded-full bg-primary px-2.5 py-0.5 text-primary-foreground">
                  DEV MOCK
                </span>
                <span className="tabular-nums">
                  Vector length: {LANDMARK_VECTOR_LENGTH} (+{PRESENCE_FLAG_COUNT})
                </span>
                <span className="tabular-nums">
                  Window fill: {displayedFill} / {DEFAULT_WINDOW_SIZE}
                </span>
              </div>
              {displayedPrediction && (
                <span className="tabular-nums">
                  Mock prediction: {displayedPrediction.label} (
                  {Math.round(displayedPrediction.confidence * 100)}%)
                </span>
              )}
            </div>
          )}
        </motion.div>
      </ErrorBoundary>
    </div>
  );
}
