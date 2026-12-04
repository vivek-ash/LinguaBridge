import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Command } from 'cmdk';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Languages, Video, Hand, History, FlaskConical, LayoutDashboard,
  Settings, Moon, Sun, Trash2, ArrowRightLeft, Search
} from 'lucide-react';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useTranslationStore } from '@/store/useTranslationStore';

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const toggleTheme = useSettingsStore((s) => s.toggleTheme);
  const clear = useTranslationStore((s) => s.clear);
  const swap = useTranslationStore((s) => s.swapLanguages);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, []);

  const runAction = useCallback((action: () => void) => {
    action();
    setOpen(false);
  }, []);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-start justify-center pt-[18vh] px-4"
        >
          <div className="fixed inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -10 }}
            transition={{ duration: 0.15 }}
            className="relative w-full max-w-lg"
          >
            <Command className="rounded-3xl border border-border/70 bg-popover shadow-float overflow-hidden">
              <div className="flex items-center gap-2.5 px-4 border-b border-border">
                <Search className="w-4 h-4 text-primary shrink-0" />
                <Command.Input
                  placeholder="Jump to a page or run an action"
                  className="flex-1 h-13 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
                />
              </div>
              <Command.List className="max-h-72 overflow-y-auto p-2">
                <Command.Empty className="py-8 text-center text-sm text-muted-foreground">
                  No matching commands found.
                </Command.Empty>
                <Command.Group heading="Navigation" className="text-xs text-muted-foreground px-2 py-1.5 font-semibold">
                  {[
                    { label: 'Translation Studio', icon: Languages, path: '/translate' },
                    { label: 'Video Studio', icon: Video, path: '/video' },
                    { label: 'Sign Translator', icon: Hand, path: '/sign' },
                    { label: 'History', icon: History, path: '/history' },
                    { label: 'Model Lab', icon: FlaskConical, path: '/model-lab' },
                    { label: 'Dashboard', icon: LayoutDashboard, path: '/dashboard' },
                    { label: 'Settings', icon: Settings, path: '/settings' },
                  ].map(({ label, icon: Icon, path }) => (
                    <Command.Item
                      key={path}
                      onSelect={() => runAction(() => navigate(path))}
                      className="flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm text-foreground cursor-pointer data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground font-medium transition-colors"
                    >
                      <Icon className="w-4 h-4 text-muted-foreground" />
                      {label}
                    </Command.Item>
                  ))}
                </Command.Group>
                <Command.Group heading="Quick Actions" className="text-xs text-muted-foreground px-2 py-1.5 font-semibold">
                  <Command.Item
                    onSelect={() => runAction(toggleTheme)}
                    className="flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm text-foreground cursor-pointer data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground font-medium transition-colors"
                  >
                    <Sun className="w-4 h-4 text-muted-foreground" />
                    Switch light / dark mode
                  </Command.Item>
                  <Command.Item
                    onSelect={() => runAction(swap)}
                    className="flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm text-foreground cursor-pointer data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground font-medium transition-colors"
                  >
                    <ArrowRightLeft className="w-4 h-4 text-muted-foreground" />
                    Swap languages
                  </Command.Item>
                  <Command.Item
                    onSelect={() => runAction(clear)}
                    className="flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm text-foreground cursor-pointer data-[selected=true]:bg-rose-soft data-[selected=true]:text-rose font-medium transition-colors"
                  >
                    <Trash2 className="w-4 h-4 text-rose" />
                    Clear input
                  </Command.Item>
                </Command.Group>
              </Command.List>
            </Command>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
