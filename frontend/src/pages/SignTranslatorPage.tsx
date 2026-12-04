import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { Hand } from 'lucide-react';
import { PageHeader } from '@/components/common/ui';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { CameraPanel } from '@/components/sign/CameraPanel';
import { useCamera } from '@/features/sign/useCamera';

export default function SignTranslatorPage() {
  const { t } = useTranslation();
  const camera = useCamera();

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
          className="relative grid overflow-hidden panel md:grid-cols-2"
        >
          {/* Left panel: Camera */}
          <CameraPanel camera={camera} />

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
        </motion.div>
      </ErrorBoundary>
    </div>
  );
}
