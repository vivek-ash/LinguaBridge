import { useRef, type ReactNode } from 'react';
import { gsap, useGSAP } from '@/lib/gsap';
import { useMotionAllowed } from '@/hooks/useMotionAllowed';
import { cn } from '@/lib/utils';

/** Primary calls to action lean a few pixels toward the cursor. */
export function Magnetic({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const allowed = useMotionAllowed();

  useGSAP(
    () => {
      const zone = ref.current;
      if (!allowed || !zone) return;
      const opts = { duration: 0.6, ease: 'elastic.out(1, 0.5)' };
      const x = gsap.quickTo(zone.firstElementChild, 'x', opts);
      const y = gsap.quickTo(zone.firstElementChild, 'y', opts);

      const move = (e: PointerEvent) => {
        if (e.pointerType !== 'mouse') return;
        const r = zone.getBoundingClientRect();
        x((e.clientX - (r.left + r.width / 2)) * 0.18);
        y((e.clientY - (r.top + r.height / 2)) * 0.3);
      };
      const reset = () => {
        x(0);
        y(0);
      };
      zone.addEventListener('pointermove', move);
      zone.addEventListener('pointerleave', reset);
      return () => {
        zone.removeEventListener('pointermove', move);
        zone.removeEventListener('pointerleave', reset);
      };
    },
    { scope: ref, dependencies: [allowed], revertOnUpdate: true }
  );

  return (
    <div ref={ref} className={cn('flex', className)}>
      <div className="flex w-full *:flex-1">{children}</div>
    </div>
  );
}
