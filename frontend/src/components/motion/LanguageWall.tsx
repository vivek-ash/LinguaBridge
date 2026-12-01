import { useRef } from 'react';
import { gsap, useGSAP } from '@/lib/gsap';
import { LANGUAGES } from '@/lib/languages';
import { useMotionAllowed } from '@/hooks/useMotionAllowed';

/** Scattered scripts gather into one ordered wall, in reading order. */
export function LanguageWall({ onPick }: { onPick: (code: string) => void }) {
  const ref = useRef<HTMLUListElement>(null);
  const allowed = useMotionAllowed();

  useGSAP(
    () => {
      if (!allowed) return;
      gsap.set('li', {
        opacity: 0,
        x: gsap.utils.random(-260, 260, 1, true),
        y: gsap.utils.random(60, 320, 1, true),
        rotate: gsap.utils.random(-50, 50, 1, true),
        scale: gsap.utils.random(0.5, 2.4, 0.1, true),
      });
      gsap.to('li', {
        opacity: 1,
        x: 0,
        y: 0,
        rotate: 0,
        scale: 1,
        ease: 'power3.out',
        duration: 1,
        stagger: 0.04,
        scrollTrigger: { trigger: ref.current, start: 'top 95%', end: 'bottom 78%', scrub: 0.6 },
      });
    },
    { scope: ref, dependencies: [allowed], revertOnUpdate: true }
  );

  return (
    <ul
      ref={ref}
      className="mt-10 flex flex-wrap gap-x-5 gap-y-1.5 text-lg font-semibold leading-relaxed sm:gap-x-7 sm:gap-y-2 sm:text-2xl"
    >
      {LANGUAGES.map((l) => (
        <li key={l.code}>
          <button
            onClick={() => onPick(l.code)}
            title={l.name}
            aria-label={`Translate into ${l.name}`}
            lang={l.code}
            className="cursor-pointer rounded-md underline-offset-8 transition-[color,transform] duration-200 hover:-translate-y-0.5 hover:underline"
          >
            {l.nativeName}
          </button>
        </li>
      ))}
    </ul>
  );
}
