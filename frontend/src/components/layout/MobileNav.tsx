import { NavLink } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Languages, Video, Hand, History, FlaskConical, LayoutDashboard, Settings } from 'lucide-react';
import { cn } from '@/lib/utils';

const items = [
  { path: '/translate', icon: Languages, label: 'Translate' },
  { path: '/video', icon: Video, label: 'Studio' },
  { path: '/sign', icon: Hand, label: 'Sign' },
  { path: '/history', icon: History, label: 'History' },
  { path: '/model-lab', icon: FlaskConical, label: 'Model Lab' },
  { path: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { path: '/settings', icon: Settings, label: 'Settings' },
];

export default function MobileNav() {
  return (
    <nav
      aria-label="Main"
      className="dark fixed inset-x-0 bottom-0 z-50 bg-rail px-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5"
    >
      <div className="grid grid-cols-7">
        {items.map(({ path, icon: Icon, label }) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) =>
              cn(
                'relative flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition-colors',
                isActive ? 'text-marigold-foreground' : 'text-foreground/80'
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <motion.span
                    layoutId="mobile-active"
                    transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                    className="absolute inset-x-1 inset-y-0 rounded-lg bg-marigold"
                  />
                )}
                <Icon className="relative size-5" />
                <span className="relative max-w-full truncate">{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
