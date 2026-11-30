import { NavLink } from 'react-router-dom';
import { Languages, Video, History, Cpu, LayoutDashboard, Settings } from 'lucide-react';
import { cn } from '@/lib/utils';

const items = [
  { path: '/translate', icon: Languages, label: 'Translate' },
  { path: '/video', icon: Video, label: 'Studio' },
  { path: '/history', icon: History, label: 'History' },
  { path: '/model-lab', icon: Cpu, label: 'Model Lab' },
  { path: '/settings', icon: Settings, label: 'Settings' },
];

export default function MobileNav() {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 bg-white/90 dark:bg-stone-900/90 backdrop-blur-2xl border-t border-stone-200/80 dark:border-stone-800/80 px-3 py-2 safe-area-bottom shadow-lg transition-colors duration-200">
      <div className="flex justify-around items-center">
        {items.map(({ path, icon: Icon, label }) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-semibold transition-all',
                isActive
                  ? 'text-primary bg-amber-100/80 dark:bg-amber-950/50 shadow-soft'
                  : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              )
            }
          >
            <Icon className="w-5 h-5" strokeWidth={1.8} />
            <span>{label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
