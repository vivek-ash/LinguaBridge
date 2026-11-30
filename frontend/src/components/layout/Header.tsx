import { useTranslation } from 'react-i18next';
import { Moon, Sun, Command, ShieldCheck, Cpu, Bell, Search } from 'lucide-react';
import { useSettingsStore } from '@/store/useSettingsStore';

export default function Header() {
  const { t } = useTranslation();
  const { theme, toggleTheme } = useSettingsStore();

  const handleOpenCommand = () => {
    const event = new KeyboardEvent('keydown', { key: 'k', metaKey: true, ctrlKey: true });
    document.dispatchEvent(event);
  };

  return (
    <header className="h-18 border-b border-border/70 flex items-center justify-between px-5 sm:px-8 bg-card/70 backdrop-blur-xl z-20 select-none transition-colors duration-200 gap-3">
      {/* Quick Search Bar / Command Palette Trigger */}
      <button
        onClick={handleOpenCommand}
        className="flex min-w-0 max-w-md flex-1 items-center gap-2.5 rounded-full border border-border bg-card/80 px-4 py-2.5 shadow-soft backdrop-blur text-xs text-muted-foreground transition-all cursor-pointer hover:border-primary/50 group"
      >
        <Search className="size-4 shrink-0 text-muted-foreground group-hover:text-primary transition-colors" />
        <span className="min-w-0 flex-1 truncate text-left font-normal text-muted-foreground">
          Search languages, tools, history…
        </span>
        <kbd className="hidden sm:inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-muted border border-border font-bold text-[10px] text-muted-foreground shadow-xs">
          <Command className="size-3" /> K
        </kbd>
      </button>

      {/* Right Controls */}
      <div className="ml-auto flex shrink-0 items-center gap-2.5">
        {/* Inspirational Pill from Design */}
        <span className="hidden items-center gap-2 rounded-full bg-card px-4 py-2 text-sm shadow-soft md:flex text-muted-foreground">
          <Sun className="size-4 text-sun shrink-0" /> Different languages. A brighter tomorrow.
        </span>

        {/* Offline-First / Privacy Badge */}
        <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-full bg-mint-soft border border-mint/30 text-xs font-semibold text-mint">
          <ShieldCheck className="size-3.5" />
          <span className="text-[11px]">100% Offline AI</span>
        </div>

        {/* System Active Badge */}
        <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-sun-soft border border-sun/30 text-xs font-semibold text-primary">
          <span className="size-2 rounded-full bg-mint animate-pulse" />
          <Cpu className="size-3.5 text-primary" />
          <span className="font-mono text-[11px]">NLLB-200 + Whisper</span>
        </div>

        {/* Theme Toggle */}
        <button
          onClick={toggleTheme}
          className="grid size-10 place-items-center rounded-full bg-card border border-border text-foreground transition shadow-soft hover:scale-105 cursor-pointer"
          aria-label="Toggle theme"
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          {theme === 'dark' ? (
            <Sun className="size-4.5 text-sun hover:rotate-45 transition-transform duration-300" />
          ) : (
            <Moon className="size-4.5 text-primary hover:-rotate-12 transition-transform duration-300" />
          )}
        </button>

        {/* User Avatar Circle */}
        <div className="grid size-10 place-items-center rounded-full bg-gradient-primary font-bold text-primary-foreground shadow-glow text-sm">
          V
        </div>
      </div>
    </header>
  );
}
