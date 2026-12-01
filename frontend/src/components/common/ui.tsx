import { useId, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import { LANGUAGES } from '@/lib/languages';
import { useEngineStatus, type EngineState } from '@/hooks/useEngineStatus';
import { cn } from '@/lib/utils';

/* ─── Brand mark ─────────────────────────────────────────────────────────── */
// An L drawn as a speech bubble, with the reply nested in its corner.
export const BRAND_PATHS = {
  voice: 'M4 8A6 6 0 0 1 10 2H17V30H44V36A8 8 0 0 1 36 44H20L9 49V44A5 5 0 0 1 4 39Z',
  reply: 'M21 2H34A10 10 0 0 1 44 12V26H21Z',
};

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 50" className={cn('size-9 shrink-0', className)} aria-hidden>
      <path d={BRAND_PATHS.voice} fill="var(--primary-bright)" />
      <path d={BRAND_PATHS.reply} fill="var(--marigold)" />
    </svg>
  );
}

/* ─── Page header ────────────────────────────────────────────────────────── */
export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        <h1 className="text-4xl font-extrabold leading-none tracking-tight text-foreground sm:text-5xl">{title}</h1>
        {description && (
          <p className="mt-2.5 max-w-[60ch] text-base leading-snug text-muted-foreground sm:text-lg">
            {description}
          </p>
        )}
      </div>
      {children && <div className="min-w-0 max-w-full shrink-0">{children}</div>}
    </div>
  );
}

/* ─── Segmented control ──────────────────────────────────────────────────── */
export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  icon?: LucideIcon;
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  size = 'md',
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: SegmentOption<T>[];
  label: string;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const id = useId();
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'inline-flex max-w-full gap-0.5 overflow-x-auto rounded-full bg-foreground/8 p-1 [scrollbar-width:none]',
        className
      )}
    >
      {options.map(({ value: v, label: text, icon: Icon }) => {
        const active = v === value;
        return (
          <button
            key={v}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(v)}
            className={cn(
              'relative flex flex-1 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold transition-colors active:scale-[0.98]',
              size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-3 py-2 text-[13px] sm:px-4 sm:text-sm',
              active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {active && (
              <motion.span
                layoutId={id}
                transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                className="absolute inset-0 rounded-full border border-border bg-card shadow-soft"
              />
            )}
            {Icon && <Icon className={cn('relative hidden size-4 sm:block', active && 'text-primary')} />}
            <span className="relative">{text}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ─── Switch ─────────────────────────────────────────────────────────────── */
export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors',
        checked ? 'bg-primary' : 'bg-input'
      )}
    >
      <span
        className={cn(
          'absolute left-0.5 top-0.5 size-5 rounded-full bg-card shadow-soft transition-transform duration-200',
          checked && 'translate-x-5'
        )}
      />
    </button>
  );
}

/* ─── Language glyph: the script itself instead of a flag ────────────────── */
// Flags stand for countries, not languages, and Windows renders them as bare
// letters ("IN"), so each language is marked with the start of its own name.
function glyphFor(code: string): string {
  const native = LANGUAGES.find((l) => l.code === code)?.nativeName;
  if (!native) return code.slice(0, 2).toUpperCase();
  const segments =
    typeof Intl !== 'undefined' && 'Segmenter' in Intl
      ? Array.from(new Intl.Segmenter(code, { granularity: 'grapheme' }).segment(native), (s) => s.segment)
      : Array.from(native);
  // Latin, Cyrillic and Greek read better as two letters.
  return /^[\u0000-ӿ]/.test(native) ? segments.slice(0, 2).join('') : segments[0];
}

export function LangGlyph({ code, className }: { code: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-6 shrink-0 place-items-center overflow-hidden rounded-md bg-muted text-[11px] font-bold leading-none text-foreground',
        className
      )}
    >
      {glyphFor(code)}
    </span>
  );
}

export function languageName(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.name ?? code.toUpperCase();
}

/* ─── Engine status (reads the real /health endpoint) ────────────────────── */
const STATUS_COPY: Record<EngineState, { label: string; dot: string }> = {
  checking: { label: 'Checking engine', dot: 'bg-muted-foreground' },
  online: { label: 'Engine ready', dot: 'bg-mint' },
  loading: { label: 'Models loading', dot: 'bg-sun' },
  offline: { label: 'Engine not running', dot: 'bg-destructive' },
};

export function EngineStatus({ compact = false, className }: { compact?: boolean; className?: string }) {
  const { state } = useEngineStatus();
  const { label, dot } = STATUS_COPY[state];
  return (
    <span
      role="status"
      title={label}
      className={cn(
        'inline-flex items-center gap-2 text-xs font-medium text-muted-foreground',
        className
      )}
    >
      <span className={cn('size-2 shrink-0 rounded-full', dot)} />
      {compact ? <span className="sr-only">{label}</span> : label}
    </span>
  );
}
