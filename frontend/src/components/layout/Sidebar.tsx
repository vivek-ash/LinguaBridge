import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import {
  Languages, Video, Hand, History, FlaskConical,
  LayoutDashboard, Settings, PanelLeftClose, PanelLeftOpen,
} from 'lucide-react';
import { useSettingsStore } from '@/store/useSettingsStore';
import { BrandMark, EngineStatus } from '@/components/common/ui';
import { Tip } from '@/components/common/Tip';
import { cn } from '@/lib/utils';

const navItems = [
  { path: '/translate', icon: Languages, labelKey: 'nav.translate' },
  { path: '/video', icon: Video, labelKey: 'nav.video' },
  { path: '/sign', icon: Hand, labelKey: 'nav.sign' },
  { path: '/history', icon: History, labelKey: 'nav.history' },
  { path: '/model-lab', icon: FlaskConical, labelKey: 'nav.modelLab' },
  { path: '/dashboard', icon: LayoutDashboard, labelKey: 'nav.dashboard' },
  { path: '/settings', icon: Settings, labelKey: 'nav.settings' },
];

export default function Sidebar() {
  const { t } = useTranslation();
  const collapsed = useSettingsStore((s) => s.sidebarCollapsed);
  const setCollapsed = useSettingsStore((s) => s.setSidebarCollapsed);
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <aside
      className={cn(
        // .dark: the rail is dark in both themes, so it always uses the night tokens.
        'dark z-30 flex h-full shrink-0 flex-col bg-rail text-foreground',
        collapsed ? 'w-[72px]' : 'w-60'
      )}
    >
      <NavLink
        to="/"
        aria-label="LinguaBridge home"
        className={cn('flex h-16 items-center gap-2.5', collapsed ? 'justify-center' : 'px-5')}
      >
        <BrandMark />
        {!collapsed && (
          <span className="text-xl font-extrabold tracking-tight text-foreground">LinguaBridge</span>
        )}
      </NavLink>

      <nav aria-label="Main" className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
        {navItems.map(({ path, icon: Icon, labelKey }) => (
          <Tip key={path} label={t(labelKey)} side="right" disabled={!collapsed}>
            <div>
              <NavLink
                to={path}
                className={({ isActive }) =>
                  cn(
                    'group relative flex h-11 items-center gap-3 rounded-full text-base font-semibold transition-colors',
                    collapsed ? 'justify-center' : 'px-4',
                    isActive ? 'text-marigold-foreground' : 'text-foreground/80 hover:bg-white/10 hover:text-foreground'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span
                        layoutId="sidebar-active"
                        transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                        className="absolute inset-0 rounded-full bg-marigold"
                      />
                    )}
                    <Icon
                      className="relative size-5 shrink-0 transition-transform duration-200 group-hover:scale-110 group-active:scale-95"
                      strokeWidth={2}
                    />
                    {collapsed ? (
                      <span className="sr-only">{t(labelKey)}</span>
                    ) : (
                      <span className="relative truncate">{t(labelKey)}</span>
                    )}
                  </>
                )}
              </NavLink>
            </div>
          </Tip>
        ))}
      </nav>

      <div className={cn('flex items-center p-3', collapsed ? 'flex-col gap-3' : 'justify-between pl-5')}>
        <EngineStatus compact={collapsed} />
        <Tip label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} side="right">
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="grid size-9 cursor-pointer place-items-center rounded-full text-foreground/80 transition-colors hover:bg-white/10 hover:text-foreground"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <ToggleIcon className="size-4.5" />
          </button>
        </Tip>
      </div>
    </aside>
  );
}
