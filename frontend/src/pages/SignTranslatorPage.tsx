import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { Hand } from 'lucide-react';
import { PageHeader } from '@/components/common/ui';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';

export default function SignTranslatorPage() {
  const { t } = useTranslation();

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
          className="panel rounded-3xl p-4 sm:p-6"
        >
          <EmptyState
            icon={Hand}
            title={t('signTranslator.placeholderTitle', 'Sign Translator workspace ready')}
            description={t(
              'signTranslator.placeholderDesc',
              'Live camera tracking and sign-to-text or speech translation will appear here.'
            )}
          />
        </motion.div>
      </ErrorBoundary>
    </div>
  );
}
