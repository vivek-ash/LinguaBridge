import { useRef, type ReactNode } from 'react';
import { gsap, SplitText, STAGE, useGSAP } from '@/lib/gsap';
import { useMotionAllowed } from '@/hooks/useMotionAllowed';

/**
 * Feature tiles swing up into the grid as they enter, and each one acts out
 * what it does once it has landed. Tiles opt in through data attributes.
 * The grid cell is the trigger; only its child moves, so measurements stay true.
 */
export function FeatureStage({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const allowed = useMotionAllowed();

  useGSAP(
    () => {
      if (!allowed) return;
      const mm = gsap.matchMedia();

      mm.add({ wide: STAGE, small: `not all and ${STAGE}` }, (ctx) => {
        const wide = ctx.conditions?.wide;
        gsap.utils.toArray<HTMLElement>('[data-cell]').forEach((cell) => {
          gsap.from(cell.firstElementChild, {
            y: wide ? 140 : 48,
            rotateX: wide ? -24 : 0,
            scale: wide ? 0.9 : 0.97,
            opacity: wide ? 0.2 : 0,
            transformPerspective: 1100,
            transformOrigin: '50% 0%',
            ease: 'power2.out',
            scrollTrigger: { trigger: cell, start: 'top bottom', end: 'top 58%', scrub: 0.5 },
          });
        });
      });

      // The screenshot slides home along the tile it belongs to.
      gsap.utils.toArray<HTMLElement>('[data-shot]').forEach((shot) => {
        gsap.from(shot.firstElementChild, {
          xPercent: 12,
          yPercent: 10,
          scale: 1.08,
          ease: 'none',
          scrollTrigger: { trigger: shot, start: 'top bottom', end: 'center 55%', scrub: 0.5 },
        });
      });

      // Two people taking turns: the reply arrives after the question.
      gsap.utils.toArray<HTMLElement>('[data-turns]').forEach((group) => {
        gsap.set(group.children, {
          scale: 0.4,
          opacity: 0,
          y: 20,
          transformOrigin: (i: number) => (i % 2 ? '100% 100%' : '0% 100%'),
        });
        gsap.to(group.children, {
          scale: 1,
          opacity: 1,
          y: 0,
          duration: 0.6,
          ease: 'back.out(1.8)',
          stagger: 0.55,
          scrollTrigger: { trigger: group, start: 'top 78%', toggleActions: 'play none none reverse' },
        });
      });

      // Captions light up word by word, the way they follow speech.
      const splits = gsap.utils.toArray<HTMLElement>('[data-captions]').map((group) => {
        const split = SplitText.create(group.children, { type: 'words', aria: 'none' });
        gsap.set(split.words, { opacity: 0.15, y: 6 });
        gsap.to(split.words, {
          opacity: 1,
          y: 0,
          duration: 0.3,
          stagger: 0.16,
          scrollTrigger: { trigger: group, start: 'top 78%', toggleActions: 'play none none reverse' },
        });
        return split;
      });

      return () => splits.forEach((s) => s.revert());
    },
    { scope: ref, dependencies: [allowed], revertOnUpdate: true }
  );

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
