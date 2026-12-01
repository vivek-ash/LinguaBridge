import { useRef } from 'react';
import { gsap, SplitText, useGSAP } from '@/lib/gsap';
import { useMotionAllowed } from '@/hooks/useMotionAllowed';

/** The two promises are spoken one after the other, letter by letter. */
export function HeroHeadline() {
  const ref = useRef<HTMLHeadingElement>(null);
  const allowed = useMotionAllowed();

  useGSAP(
    () => {
      if (!allowed) return;
      const split = SplitText.create(ref.current!.querySelectorAll('[data-line]'), { type: 'words,chars', aria: 'none' });
      gsap.set(split.chars, { yPercent: 115, rotate: 6, transformOrigin: '0% 100%' });
      gsap.to(split.chars, {
        yPercent: 0,
        rotate: 0,
        duration: 0.85,
        ease: 'expo.out',
        stagger: 0.022,
        onComplete: () => {
          split.revert();
        },
      });
    },
    { scope: ref, dependencies: [allowed], revertOnUpdate: true }
  );

  // Each mask is padded, then pulled back, so descenders are not clipped.
  const mask = '-mb-[0.16em] block overflow-clip pb-[0.16em]';
  return (
    <h1
      ref={ref}
      aria-label="Every language. Every voice."
      className="text-5xl font-extrabold leading-none tracking-tight sm:text-7xl lg:text-6xl xl:text-7xl"
    >
      <span aria-hidden className={mask}>
        <span data-line className="block">Every language.</span>
      </span>
      <span aria-hidden className={mask}>
        <span data-line className="block text-primary">Every voice.</span>
      </span>
    </h1>
  );
}
