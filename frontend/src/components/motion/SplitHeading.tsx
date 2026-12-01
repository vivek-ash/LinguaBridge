import { useRef } from 'react';
import { gsap, SplitText, useGSAP } from '@/lib/gsap';
import { useMotionAllowed } from '@/hooks/useMotionAllowed';

/** Section headings rise line by line out of a mask, tied to the scroll. */
export function SplitHeading({ children, className }: { children: string; className?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const allowed = useMotionAllowed();

  useGSAP(
    () => {
      if (!allowed) return;
      const split = SplitText.create(ref.current, {
        type: 'lines',
        mask: 'lines',
        linesClass: 'split-line',
        autoSplit: true,
        onSplit: (self) => {
          gsap.set(self.lines, { yPercent: 115, rotate: 3, transformOrigin: '0% 100%' });
          return gsap.to(self.lines, {
            yPercent: 0,
            rotate: 0,
            stagger: 0.15,
            ease: 'power3.out',
            scrollTrigger: { trigger: ref.current, start: 'top 92%', end: 'top 60%', scrub: 0.5 },
          });
        },
      });
      return () => {
        split.revert();
      };
    },
    { scope: ref, dependencies: [allowed, children], revertOnUpdate: true }
  );

  return <h2 ref={ref} className={className}>{children}</h2>;
}
