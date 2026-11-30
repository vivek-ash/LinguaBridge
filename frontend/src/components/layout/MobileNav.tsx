import { NavLink } from 'react-router-dom';
import { Languages, Video, History, Cpu, LayoutDashboard, Settings } from 'lucide-react';
import { cn } from '@/lib/utils';

const items = [
  { path: '/translate', icon: Languages, label: 'Translate' },
  { path: '/video', icon: Video, label: 'Studio' },
  { path: '/history', icon: History, label: 'History' },
  { path: '/model-lab', icon: Cpu, label: 'Model Lab' },
  { path: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { path: '/settings', icon: Settings, label: 'Settings' },
];

export default function MobileNav() {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 bg-card/90 backdrop-blur-xl border-t border-border px-4 py-2.5 safe-area-bottom shadow-lg lg:hidden">
      <div className="flex gap-2 overflow-x-auto py-1">
        {items.map(({ path, label }) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) =>
              cn(
                'shrink-0 rounded-full bg-card px-4 py-2 text-xs font-semibold shadow-soft transition-all',
                isActive
                  ? '!bg-accent !text-accent-foreground shadow-glow'
                  : 'text-foreground/80 hover:text-foreground'
              )
            }
          >
            {label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
