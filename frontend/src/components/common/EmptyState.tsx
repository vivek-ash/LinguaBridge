import { motion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: { label: string; onClick: () => void };
}

export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      className="animate-rise flex flex-col items-center justify-center py-16 px-4 text-center rounded-3xl bg-card shadow-soft border border-border/70 my-4"
    >
      <div className="grid size-20 place-items-center rounded-3xl bg-sun-soft text-primary animate-float mb-4 shadow-glow">
        <Icon className="size-9" />
      </div>
      <h3 className="text-xl font-bold text-foreground mb-1">{title}</h3>
      <p className="text-sm text-muted-foreground max-w-sm mb-5 leading-relaxed">{description}</p>
      {action && (
        <button
          onClick={action.onClick}
          className="px-6 py-2.5 rounded-full bg-gradient-primary hover:shadow-glow text-primary-foreground text-sm font-bold shadow-soft transition-all cursor-pointer active:scale-95"
        >
          {action.label}
        </button>
      )}
    </motion.div>
  );
}

export function LoadingState({ text = 'Loading...' }: { text?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16">
      <div className="size-10 rounded-full border-2 border-primary/30 border-t-primary animate-spin mb-4" />
      <p className="text-sm text-muted-foreground font-semibold">{text}</p>
    </div>
  );
}

export function SkeletonCard() {
  return (
    <div className="rounded-3xl bg-card p-5 space-y-3 shadow-soft border border-border/70">
      <div className="skeleton h-4 w-3/4 rounded-lg bg-muted animate-pulse" />
      <div className="skeleton h-3 w-full rounded-lg bg-muted animate-pulse" />
      <div className="skeleton h-3 w-2/3 rounded-lg bg-muted animate-pulse" />
    </div>
  );
}
