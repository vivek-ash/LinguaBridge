import { AnimatePresence, motion } from 'framer-motion';
import { Moon, Sun } from 'lucide-react';
import { useSettingsStore } from '@/store/useSettingsStore';
import { toggleThemeFrom } from '@/lib/themeTransition';
import { Tip } from '@/components/common/Tip';
import { cn } from '@/lib/utils';

export function ThemeToggle({ className }: { className?: string }) {
  const theme = useSettingsStore((s) => s.theme);
  const Icon = theme === 'dark' ? Sun : Moon;
  const label = `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`;

  return (
    <Tip label={label}>
      <button
        onClick={(e) => toggleThemeFrom(e.currentTarget)}
        aria-label={label}
        className={cn('grid size-10 cursor-pointer place-items-center rounded-full transition-colors active:scale-[0.96]', className)}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={theme}
            initial={{ opacity: 0, rotate: -60, scale: 0.6 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={{ opacity: 0, rotate: 60, scale: 0.6 }}
            transition={{ duration: 0.16 }}
          >
            <Icon className="size-4.5" />
          </motion.span>
        </AnimatePresence>
      </button>
    </Tip>
  );
}
