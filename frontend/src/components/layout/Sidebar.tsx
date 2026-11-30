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
      animate={{ width: collapsed ? 72 : 264 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="h-screen flex flex-col border-r border-border/70 bg-card/70 backdrop-blur-xl relative z-30 select-none shadow-xs"
    >
      {/* Brand Header */}
      <NavLink
        to="/"
        className="flex items-center gap-3 px-4 h-16 border-b border-border/70 hover:bg-muted/50 transition-colors group"
      >
        <div className="size-10 rounded-2xl bg-sun-soft flex items-center justify-center shadow-xs flex-shrink-0">
          <svg viewBox="0 0 40 40" className="size-8 shrink-0 group-hover:scale-105 transition-transform" aria-hidden>
            <rect x="2" y="6" width="24" height="20" rx="8" fill="var(--color-primary)" />
            <rect x="14" y="14" width="24" height="20" rx="8" fill="var(--color-mint)" opacity="0.9" />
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
              <span className="font-extrabold text-base tracking-tight text-foreground">
                LinguaBridge
              </span>
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-accent text-accent-foreground border border-border font-mono">
                v2.5
              </span>
            </div>
            <span className="text-[11px] text-muted-foreground font-medium">
              Neural Translation Studio
            </span>
          </motion.div>
        )}
      </NavLink>

      {/* Navigation Links */}
      <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
        <div className="px-3 pb-2">
          {!collapsed ? (
            <span className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase font-mono">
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
                'group flex items-center gap-3 rounded-2xl px-4 py-3 text-[15px] font-medium transition-all hover:translate-x-1 hover:bg-muted',
                isActive
                  ? '!bg-accent !text-accent-foreground font-semibold shadow-soft'
                  : 'text-foreground/80 hover:text-foreground'
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  className="w-5 h-5 flex-shrink-0 transition-transform group-hover:scale-110"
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
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full bg-card text-muted-foreground border border-border">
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

      {/* Bottom Promo Card with Globe Emoji & Soft Warm Tone */}
      <div className="p-3 border-t border-border/70">
        {!collapsed ? (
          <div className="p-4 rounded-3xl bg-sun-soft border border-border/60 shadow-soft space-y-2">
            <div className="mb-1 text-3xl animate-float">🌍</div>
            <p className="text-xs font-bold leading-snug text-foreground">
              A more connected world speaks together.
            </p>
            <div className="h-1 w-8 rounded-full bg-primary" />
            <div className="flex items-center gap-2 pt-1 text-[11px] font-semibold text-muted-foreground">
              <span className="size-2 rounded-full bg-mint" />
              Offline engine ready
            </div>
          </div>
        ) : (
          <div className="flex justify-center" title="Local Engine Ready">
            <span className="size-2.5 rounded-full bg-mint animate-pulse" />
          </div>
        )}
      </div>

      {/* Collapse Toggle Button */}
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="absolute -right-3 top-18 w-6 h-6 rounded-full bg-card border border-border flex items-center justify-center text-muted-foreground hover:text-primary hover:border-primary shadow-soft z-40 transition-colors cursor-pointer"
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
