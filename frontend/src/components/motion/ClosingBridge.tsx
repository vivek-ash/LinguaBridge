import { useRef, type ReactNode } from 'react';
import { gsap, useGSAP } from '@/lib/gsap';
import { BRAND_PATHS } from '@/components/common/ui';
import { useMotionAllowed } from '@/hooks/useMotionAllowed';

/** The logo builds itself: the voice arrives, then the reply opens inside it. */
export function ClosingBridge({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const allowed = useMotionAllowed();

  useGSAP(
    () => {
      if (!allowed) return;
      const scrollTrigger = { trigger: ref.current, start: 'top 95%', end: 'bottom bottom', scrub: 0.6 };
      gsap
        .timeline({ defaults: { ease: 'power2.out', duration: 1 }, scrollTrigger })
        .from('[data-voice]', { x: -120, rotate: -14, opacity: 0, transformOrigin: '0% 100%' }, 0)
        .from('[data-reply]', { scale: 0, transformOrigin: '0% 100%', ease: 'back.out(1.7)' }, 0.55);
    },
    { scope: ref, dependencies: [allowed], revertOnUpdate: true }
  );

  return (
    <div ref={ref} className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-20 sm:px-8 md:grid-cols-[1.4fr_1fr] lg:py-28">
      <div className="flex flex-col items-start gap-8">{children}</div>
      <svg viewBox="0 0 48 50" className="mx-auto w-44 overflow-visible sm:w-56 md:w-72" aria-hidden>
        <path data-voice d={BRAND_PATHS.voice} fill="var(--primary-bright)" />
        <path data-reply d={BRAND_PATHS.reply} fill="var(--marigold)" />
      </svg>
    </div>
  );
}
