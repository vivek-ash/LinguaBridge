import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { BrandMark, EngineStatus } from '@/components/common/ui';

export default function Header() {
  const handleOpenCommand = () => {
    const event = new KeyboardEvent('keydown', { key: 'k', metaKey: true, ctrlKey: true });
    document.dispatchEvent(event);
  };

  return (
    <header className="z-20 flex h-16 shrink-0 items-center gap-3 px-4 sm:px-8">
      <Link to="/" aria-label="LinguaBridge home" className="rounded-lg md:hidden">
        <BrandMark className="size-8" />
      </Link>

      <button
        onClick={handleOpenCommand}
        className="group flex h-10 min-w-0 max-w-sm flex-1 cursor-pointer items-center gap-2.5 rounded-full border border-border bg-card px-4 text-sm text-muted-foreground transition-colors hover:border-foreground/30"
      >
        <Search className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-left">Search pages and actions</span>
        <kbd className="hidden items-center gap-0.5 rounded-md bg-muted px-1.5 py-0.5 font-sans text-[11px] font-semibold sm:inline-flex">
          Ctrl K
        </kbd>
      </button>

      <div className="ml-auto flex shrink-0 items-center gap-4">
        <EngineStatus className="hidden sm:inline-flex md:hidden" />
        <ThemeToggle className="border border-border bg-card text-foreground hover:border-foreground/30" />
      </div>
    </header>
  );
}
