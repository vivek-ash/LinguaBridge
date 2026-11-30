import { motion } from 'framer-motion';
import { Loader2, CheckCircle2, AlertCircle, Circle } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Stage {
  id: string;
  label: string;
  icon?: React.ReactNode;
}

interface ProcessingPipelineProps {
  stages: Stage[];
  currentStage: string;
  progress: number;
  error?: string | null;
}

export default function ProcessingPipeline({
  stages,
  currentStage,
  progress,
  error,
}: ProcessingPipelineProps) {
  const currentIdx = stages.findIndex(s => s.id === currentStage);
  const isComplete = currentStage === 'complete';
  const isError = currentStage === 'error' || !!error;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="animate-rise rounded-3xl bg-card p-6 shadow-soft border border-border/70"
    >
      {/* Progress bar */}
      <div className="h-2 rounded-full bg-muted overflow-hidden mb-6">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${progress}%` }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
          className={cn(
            'h-full rounded-full transition-all duration-500',
            isError
              ? 'bg-rose'
              : isComplete
                ? 'bg-mint'
                : 'bg-gradient-primary shadow-glow'
          )}
        />
      </div>

      {/* Stages */}
      <div className="space-y-3">
        {stages.map((stage, idx) => {
          const isActive = stage.id === currentStage;
          const isDone = idx < currentIdx || isComplete;

          return (
            <motion.div
              key={stage.id}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: idx * 0.05 }}
              className={cn(
                'flex items-center gap-3 px-4 py-3 rounded-2xl transition-all',
                isActive
                  ? 'bg-accent font-semibold text-accent-foreground shadow-2xs'
                  : isDone
                    ? 'text-mint font-medium'
                    : 'text-muted-foreground'
              )}
            >
              <div className="flex-shrink-0">
                {isDone ? (
                  <CheckCircle2 className="size-5 text-mint" />
                ) : isActive ? (
                  isError ? (
                    <AlertCircle className="size-5 text-rose" />
                  ) : (
                    <Loader2 className="size-5 animate-spin text-primary" />
                  )
                ) : (
                  <Circle className="size-5 opacity-40" />
                )}
              </div>
              <span className="text-sm">
                {stage.label}
              </span>
              {isActive && !isError && (
                <span className="ml-auto text-xs text-primary font-bold bg-sun-soft px-2.5 py-0.5 rounded-full border border-primary/20">
                  {Math.round(progress)}%
                </span>
              )}
            </motion.div>
          );
        })}
      </div>

      {error && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="mt-4 px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/20"
        >
          <p className="text-sm text-red-300">{error}</p>
        </motion.div>
      )}
    </motion.div>
  );
}
