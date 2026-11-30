import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import {
  Languages, Video, History, FlaskConical,
  LayoutDashboard, Settings, ChevronLeft, ChevronRight,
  Globe, Cpu, ShieldCheck
} from 'lucide-react';
import { useSettingsStore } from '@/store/useSettingsStore';
import { cn } from '@/lib/utils';

const navItems = [
  { path: '/translate', icon: Languages, labelKey: 'nav.translate', badge: null },
  { path: '/video', icon: Video, labelKey: 'nav.video', badge: 'HD' },
  { path: '/history', icon: History, labelKey: 'nav.history', badge: null },
  { path: '/model-lab', icon: FlaskConical, labelKey: 'nav.modelLab', badge: null },
  { path: '/dashboard', icon: LayoutDashboard, labelKey: 'nav.dashboard', badge: null },
  { path: '/settings', icon: Settings, labelKey: 'nav.settings', badge: null },
];

export default function Sidebar() {
  const { t } = useTranslation();
  const collapsed = useSettingsStore((s) => s.sidebarCollapsed);
  const setCollapsed = useSettingsStore((s) => s.setSidebarCollapsed);

  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 72 : 256 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="h-screen flex flex-col border-r border-stone-200/80 dark:border-stone-800/80 bg-white/80 dark:bg-stone-900/80 backdrop-blur-xl relative z-30 select-none shadow-xs"
    >
      {/* Brand Header */}
      <NavLink
        to="/"
        className="flex items-center gap-3 px-4 h-16 border-b border-stone-200/70 dark:border-stone-800/70 hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors group"
      >
        <div className="size-10 rounded-2xl bg-amber-50 dark:bg-stone-800 flex items-center justify-center shadow-xs flex-shrink-0">
          <svg viewBox="0 0 40 40" className="size-8 shrink-0 group-hover:scale-105 transition-transform" aria-hidden>
            <rect x="2" y="6" width="24" height="20" rx="8" fill="oklch(0.68 0.19 38)" />
            <rect x="14" y="14" width="24" height="20" rx="8" fill="oklch(0.68 0.16 160)" opacity="0.9" />
            <path d="M20 22h12M20 27h8" stroke="white" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
        </div>

        {!collapsed && (
          <motion.div
            initial={{ opacity: 0, x: -4 }}
            animate={{ opacity: 1, x: 0 }}
            className="flex flex-col min-w-0"
          >
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-base tracking-tight text-stone-900 dark:text-stone-100">
                LinguaBridge
              </span>
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 font-mono">
                v2.5
              </span>
            </div>
            <span className="text-[11px] text-stone-500 dark:text-stone-400 font-medium">
              Neural Translation Studio
            </span>
          </motion.div>
        )}
      </NavLink>

      {/* Navigation Links */}
      <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
        <div className="px-3 pb-2">
          {!collapsed ? (
            <span className="text-[10px] font-bold tracking-wider text-stone-400 dark:text-stone-500 uppercase font-mono">
              Workspace
            </span>
          ) : (
            <div className="h-1" />
          )}
        </div>

        {navItems.map(({ path, icon: Icon, labelKey, badge }) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) =>
              cn(
                'group relative flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-medium transition-all duration-150',
                isActive
                  ? 'bg-amber-100/70 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-200/80 dark:border-amber-800/60 shadow-xs font-semibold'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100/80 dark:hover:bg-stone-800/60'
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  className={cn(
                    'w-5 h-5 flex-shrink-0 transition-transform group-hover:scale-110',
                    isActive ? 'text-primary' : 'text-stone-500 group-hover:text-stone-700 dark:group-hover:text-stone-300'
                  )}
                  strokeWidth={isActive ? 2.2 : 1.8}
                />

                {!collapsed && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="flex items-center justify-between flex-1 min-w-0"
                  >
                    <span className="truncate">{t(labelKey)}</span>
                    {badge && (
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 border border-stone-200 dark:border-stone-700">
                        {badge}
                      </span>
                    )}
                  </motion.div>
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Bottom Engine Status Card with Globe Emoji & Soft Warm Tone */}
      <div className="p-3 border-t border-stone-200/70 dark:border-stone-800/70">
        {!collapsed ? (
          <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-800/40 shadow-xs space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-2xl animate-float">🌍</span>
              <div className="min-w-0">
                <p className="text-xs font-bold leading-tight text-stone-900 dark:text-stone-100">
                  Speaks Together
                </p>
                <p className="text-[10px] text-stone-500 dark:text-stone-400 truncate">
                  NLLB-200 & Whisper Local
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-amber-200/40 dark:border-amber-800/30 text-[10px] font-semibold text-stone-600 dark:text-stone-400">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
                Offline Engine
              </span>
              <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">READY</span>
            </div>
          </div>
        ) : (
          <div className="flex justify-center" title="Local Engine Ready">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
          </div>
        )}
      </div>

      {/* Collapse Toggle Button */}
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="absolute -right-3 top-18 w-6 h-6 rounded-full bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 flex items-center justify-center text-stone-600 dark:text-stone-300 hover:text-primary hover:border-primary shadow-sm z-40 transition-colors cursor-pointer"
        aria-label="Toggle sidebar"
      >
        {collapsed ? (
          <ChevronRight className="w-3.5 h-3.5" />
        ) : (
          <ChevronLeft className="w-3.5 h-3.5" />
        )}
      </button>
    </motion.aside>
  );
}
