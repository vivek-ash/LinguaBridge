import type { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: { label: string; onClick: () => void };
}

export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="animate-rise flex flex-col items-center justify-center rounded-3xl border border-dashed border-input px-6 py-16 text-center">
      <Icon className="mb-4 size-8 text-muted-foreground" strokeWidth={1.75} />
      <h3 className="text-lg font-bold text-foreground">{title}</h3>
      <p className="mt-1.5 max-w-[46ch] text-sm leading-relaxed text-muted-foreground">{description}</p>
      {action && (
        <button
          onClick={action.onClick}
          className="mt-5 cursor-pointer rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-[filter,transform] hover:brightness-110 active:scale-[0.98]"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}

export function LoadingState({ text = 'Loading...' }: { text?: string }) {
  return (
    <div role="status" aria-label={text} className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-3xl bg-muted" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-3xl bg-muted" />
    </div>
  );
}

/** Placeholder rows shaped like history entries. */
export function SkeletonCard() {
  return (
    <div className="space-y-3 panel p-5">
      <div className="h-4 w-1/4 animate-pulse rounded-full bg-muted" />
      <div className="h-5 w-full animate-pulse rounded-full bg-muted" />
      <div className="h-5 w-2/3 animate-pulse rounded-full bg-muted" />
    </div>
  );
}
