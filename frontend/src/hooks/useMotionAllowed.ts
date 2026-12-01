import { useSyncExternalStore } from 'react';
import { useSettingsStore } from '@/store/useSettingsStore';

const QUERY = '(prefers-reduced-motion: reduce)';

const subscribe = (notify: () => void) => {
  const mql = window.matchMedia(QUERY);
  mql.addEventListener('change', notify);
  return () => mql.removeEventListener('change', notify);
};

/** False when either the OS or Settings > Appearance asks for reduced motion. */
export function useMotionAllowed(): boolean {
  const osReduced = useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
  const appReduced = useSettingsStore((s) => s.reducedMotion);
  return !osReduced && !appReduced;
}
