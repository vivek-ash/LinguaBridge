import { useTranslation } from 'react-i18next';
import { Moon, Sun, Command, ShieldCheck, Cpu } from 'lucide-react';
import { useSettingsStore } from '@/store/useSettingsStore';

export default function Header() {
  const { t } = useTranslation();
  const { theme, toggleTheme } = useSettingsStore();

  const handleOpenCommand = () => {
    const event = new KeyboardEvent('keydown', { key: 'k', metaKey: true, ctrlKey: true });
    document.dispatchEvent(event);
  };

  return (
    <header className="h-16 border-b border-stone-200/70 dark:border-stone-800/70 flex items-center justify-between px-4 md:px-8 bg-white/70 dark:bg-stone-900/70 backdrop-blur-xl z-20 select-none transition-colors duration-200">
      {/* Quick Search Bar / Command Palette Trigger */}
      <button
        onClick={handleOpenCommand}
        className="flex items-center gap-3 px-4 py-2 rounded-full bg-stone-100/80 hover:bg-stone-200/80 dark:bg-stone-800/60 dark:hover:bg-stone-800 border border-stone-200/80 dark:border-stone-700/60 text-xs text-stone-600 dark:text-stone-300 transition-all cursor-pointer shadow-soft group"
      >
        <div className="flex items-center gap-1.5 font-mono text-[11px] text-stone-500 dark:text-stone-400 group-hover:text-stone-700 dark:group-hover:text-stone-200">
          <kbd className="px-1.5 py-0.5 rounded-full bg-white dark:bg-stone-700 border border-stone-200 dark:border-stone-600 font-bold text-stone-700 dark:text-stone-200 shadow-xs flex items-center gap-0.5">
            <Command className="w-3 h-3" /> K
          </kbd>
        </div>
        <span className="hidden sm:inline font-normal text-stone-500 dark:text-stone-400 group-hover:text-stone-700 dark:group-hover:text-stone-200">
          Search languages, tools, models, history…
        </span>
        <span className="sm:hidden font-normal text-stone-500 dark:text-stone-400">Search…</span>
      </button>

      {/* Right Controls */}
      <div className="flex items-center gap-2.5">
        {/* Inspirational Pill */}
        <span className="hidden items-center gap-2 rounded-full bg-stone-100/70 dark:bg-stone-800/70 px-3.5 py-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300 shadow-xs xl:flex">
          <Sun className="size-3.5 text-amber-500" /> Different languages. A brighter tomorrow.
        </span>

        {/* Offline-First / Privacy Badge */}
        <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-700 dark:text-emerald-300">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span className="font-medium text-[11px]">100% Offline AI</span>
        </div>

        {/* System Active Badge */}
        <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <Cpu className="w-3 h-3 text-amber-600 dark:text-amber-400" />
          <span className="font-mono font-medium text-[11px]">NLLB-200 + Whisper</span>
        </div>

        {/* Theme Toggle */}
        <button
          onClick={toggleTheme}
          className="size-10 rounded-full flex items-center justify-center bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 transition-all shadow-soft cursor-pointer"
          aria-label="Toggle theme"
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          {theme === 'dark' ? (
            <Sun className="w-4.5 h-4.5 text-amber-400 hover:rotate-45 transition-transform duration-300" />
          ) : (
            <Moon className="w-4.5 h-4.5 text-amber-600 hover:-rotate-12 transition-transform duration-300" />
          )}
        </button>

        {/* User Avatar Circle */}
        <div className="grid size-9 place-items-center rounded-full bg-gradient-primary font-bold text-white shadow-glow text-sm">
          V
        </div>
      </div>
    </header>
  );
}
