import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { PageHeader } from '@/components/common/ui';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { CameraPanel } from '@/components/sign/CameraPanel';
import { TranscriptPanel } from '@/components/sign/TranscriptPanel';
import { useCamera } from '@/features/sign/useCamera';
import { useSignRecognizer } from '@/features/sign/useSignRecognizer';
import { LANDMARK_VECTOR_LENGTH, PRESENCE_FLAG_COUNT } from '@/features/sign/features';

export default function SignTranslatorPage() {
  const { t } = useTranslation();
  const camera = useCamera();
  const isLive = camera.status === 'live';
  const recognizer = useSignRecognizer(isLive);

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
            {/* Left panel: Camera + Hand Tracking */}
            <CameraPanel camera={camera} onHandFrame={recognizer.onHandFrame} />

            {/* Right panel: Live candidate & editable English transcript */}
            <TranscriptPanel isCameraLive={isLive} />
          </div>

          {import.meta.env.DEV && recognizer.mockEnabled && (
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
                  Window fill: {recognizer.devStats.windowFill} / {recognizer.devStats.windowSize}
                </span>
              </div>
              {recognizer.devStats.lastPrediction && (
                <span className="tabular-nums">
                  Mock prediction: {recognizer.devStats.lastPrediction.label} (
                  {Math.round(recognizer.devStats.lastPrediction.confidence * 100)}%)
                </span>
              )}
            </div>
          )}
        </motion.div>
      </ErrorBoundary>
    </div>
  );
}
