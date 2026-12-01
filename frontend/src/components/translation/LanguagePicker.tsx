import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, ChevronDown, ScanSearch, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LANGUAGES } from '@/lib/languages';
import { LangGlyph } from '@/components/common/ui';

const INDIAN_CODES = new Set(['hi', 'pa', 'ta', 'te', 'bn', 'mr', 'gu', 'kn', 'ml', 'ur', 'or', 'ne']);
const POPULAR_CODES = new Set(['en', 'hi', 'pa', 'es', 'fr', 'de', 'zh', 'ja', 'ar', 'ru', 'pt']);

interface Props {
  value: string;
  onChange: (code: string) => void;
  showAutoDetect?: boolean;
  detectedLang?: string | null;
  confidence?: number | null;
  align?: 'left' | 'right';
}

export default function LanguagePicker({
  value,
  onChange,
  showAutoDetect,
  detectedLang,
  confidence,
  align = 'left',
}: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState<'all' | 'indian' | 'popular'>('all');
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(null);

  const updatePosition = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const dropdownWidth = 340;
    const dropdownHeight = 400;

    let left = align === 'right' ? rect.right - dropdownWidth : rect.left;

    // Viewport edge collision prevention
    if (left + dropdownWidth > window.innerWidth - 12) {
      left = window.innerWidth - dropdownWidth - 12;
    }
    if (left < 12) left = 12;

    const fitsBelow = rect.bottom + dropdownHeight + 8 < window.innerHeight;
    const top = fitsBelow ? rect.bottom + 6 : Math.max(12, rect.top - dropdownHeight - 6);

    setCoords({ top, left, width: dropdownWidth });
  }, [align]);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleScrollOrResize = () => updatePosition();
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(target) &&
        buttonRef.current &&
        !buttonRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };

    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    document.addEventListener('mousedown', handleClickOutside);

    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open, updatePosition]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = LANGUAGES;

    if (filterCategory === 'indian') {
      list = list.filter((l) => INDIAN_CODES.has(l.code));
    } else if (filterCategory === 'popular') {
      list = list.filter((l) => POPULAR_CODES.has(l.code));
    }

    if (!q) return list;
    return list.filter(
      (l) => l.name.toLowerCase().includes(q) || l.nativeName.toLowerCase().includes(q) || l.code.includes(q)
    );
  }, [search, filterCategory]);

  const selected = value === 'auto'
    ? null
    : LANGUAGES.find((l) => l.code === value);

  const detectedObj = detectedLang ? LANGUAGES.find((l) => l.code === detectedLang) : null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          updatePosition();
          setOpen((prev) => !prev);
        }}
        className={cn(
          'group flex items-center justify-between gap-2.5 h-11 max-w-full px-4 rounded-full text-sm font-semibold transition-all cursor-pointer select-none border',
          'bg-card border-input text-foreground hover:border-foreground/40',
          open && 'ring-2 ring-primary/40 border-primary bg-card shadow-xs'
        )}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <div className="flex items-center gap-2 truncate">
          {value === 'auto' ? (
            <div className="flex items-center gap-1.5 text-primary">
              <ScanSearch className="w-4 h-4 text-primary" />
              {detectedObj ? (
                <span className="font-semibold text-foreground flex items-center gap-1.5">
                  <LangGlyph code={detectedObj.code} />
                  <span>{detectedObj.name}</span>
                </span>
              ) : (
                <span className="font-medium text-foreground">Auto Detect</span>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <LangGlyph code={value} />
              <span className="font-semibold text-foreground">{selected?.name || value}</span>
              {selected?.nativeName && selected.nativeName !== selected.name && (
                <span className="text-xs text-muted-foreground hidden sm:inline font-normal">
                  ({selected.nativeName})
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          {confidence !== null && confidence !== undefined && value === 'auto' && detectedLang && (
            <span className="px-1.5 py-0.5 rounded-md bg-mint-soft text-mint text-[10px] tabular-nums font-bold border border-mint/30">
              {Math.round(confidence * 100)}%
            </span>
          )}
          <ChevronDown className={cn('w-4 h-4 text-muted-foreground transition-transform duration-200', open && 'rotate-180 text-primary')} />
        </div>
      </button>

      {/* PORTAL POPUP */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {open && coords && (
            <motion.div
              ref={dropdownRef}
              initial={{ opacity: 0, y: -4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.98 }}
              transition={{ duration: 0.15 }}
              style={{
                position: 'fixed',
                top: `${coords.top}px`,
                left: `${coords.left}px`,
                width: `${coords.width}px`,
                zIndex: 9999999,
              }}
              className="rounded-3xl border border-border/70 bg-card shadow-float overflow-hidden flex flex-col"
            >
              {/* Search Header */}
              <div className="p-3 border-b border-border bg-card space-y-2.5">
                <div className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-muted focus-within:ring-2 focus-within:ring-primary/30 transition-all">
                  <Search className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search languages..."
                    className="flex-1 bg-transparent text-sm outline-none text-foreground placeholder:text-muted-foreground"
                    autoFocus
                  />
                  {search && (
                    <button
                      onClick={() => setSearch('')}
                      className="text-xs text-muted-foreground hover:text-foreground px-1.5 py-0.5 rounded cursor-pointer"
                    >
                      ×
                    </button>
                  )}
                </div>

                {/* Filter Category Pills */}
                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setFilterCategory('all')}
                    className={cn(
                      'px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer',
                      filterCategory === 'all'
                        ? 'bg-gradient-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:bg-muted'
                    )}
                  >
                    All ({LANGUAGES.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterCategory('indian')}
                    className={cn(
                      'px-3 py-1 rounded-full text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer',
                      filterCategory === 'indian'
                        ? 'bg-gradient-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:bg-muted'
                    )}
                  >
                    Indian
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterCategory('popular')}
                    className={cn(
                      'px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer',
                      filterCategory === 'popular'
                        ? 'bg-gradient-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:bg-muted'
                    )}
                  >
                    Popular
                  </button>
                </div>
              </div>

              {/* Language List */}
              <div className="overflow-y-auto max-h-[310px] p-1.5 space-y-0.5">
                {showAutoDetect && (
                  <button
                    type="button"
                    onClick={() => {
                      onChange('auto');
                      setOpen(false);
                      setSearch('');
                    }}
                    className={cn(
                      'w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm transition-all text-left cursor-pointer mb-1',
                      value === 'auto'
                        ? 'bg-accent text-primary font-semibold border border-primary/30'
                        : 'text-foreground hover:bg-muted'
                    )}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-6 h-6 rounded-lg bg-accent flex items-center justify-center">
                        <ScanSearch className="w-3.5 h-3.5 text-primary" />
                      </div>
                      <div>
                        <div className="font-medium text-foreground">Auto Detect</div>
                        <div className="text-[11px] text-muted-foreground">Identified from what you type</div>
                      </div>
                    </div>
                    {value === 'auto' && <Check className="w-4 h-4 text-primary" />}
                  </button>
                )}

                {filtered.map((lang) => {
                  const isSelected = value === lang.code;
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => {
                        onChange(lang.code);
                        setOpen(false);
                        setSearch('');
                      }}
                      className={cn(
                        'w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm transition-all text-left cursor-pointer group',
                        isSelected
                          ? 'bg-accent text-primary font-medium border border-primary/30 shadow-xs'
                          : 'text-foreground hover:bg-muted hover:text-foreground'
                      )}
                    >
                      <div className="flex items-center gap-2.5 truncate">
                        <LangGlyph code={lang.code} className="size-7" />
                        <div className="truncate">
                          <span className="font-medium text-foreground group-hover:text-foreground mr-2">
                            {lang.name}
                          </span>
                          <span className="text-muted-foreground text-xs font-normal">
                            {lang.nativeName}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0">
                        {lang.rtl && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-sun-soft text-sun tabular-nums font-medium border border-sun/30">
                            RTL
                          </span>
                        )}
                        {isSelected && <Check className="w-4 h-4 text-primary" />}
                      </div>
                    </button>
                  );
                })}

                {filtered.length === 0 && (
                  <div className="px-4 py-8 text-center">
                    <p className="text-sm text-foreground font-medium">No languages matched</p>
                    <p className="text-xs text-muted-foreground mt-1">Try another search keyword</p>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}
