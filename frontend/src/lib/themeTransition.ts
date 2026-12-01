import { flushSync } from 'react-dom';
import { useSettingsStore } from '@/store/useSettingsStore';

/** Switches theme with the new one growing out of the control that was pressed. */
export function toggleThemeFrom(el: HTMLElement) {
  const { toggleTheme, reducedMotion } = useSettingsStore.getState();
  const reduced = reducedMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced || !document.startViewTransition) {
    toggleTheme();
    return;
  }

  const { left, top, width, height } = el.getBoundingClientRect();
  const x = left + width / 2;
  const y = top + height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

  const transition = document.startViewTransition(() => {
    flushSync(toggleTheme);
    // App applies this in an effect; the snapshot needs it now.
    document.documentElement.classList.toggle('dark', useSettingsStore.getState().theme === 'dark');
  });
  transition.ready
    .then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 520, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', pseudoElement: '::view-transition-new(root)' }
      );
    })
    .catch(() => {
      // Transition skipped (tab hidden, or toggled again). The theme has still changed.
    });
}
