import { useRef, useState, type ReactNode } from 'react';
import { gsap, SplitText, STAGE, useGSAP } from '@/lib/gsap';
import { useMotionAllowed } from '@/hooks/useMotionAllowed';
import { Phrasebook } from '@/components/landing/Phrasebook';
import { HeroHeadline } from './HeroHeadline';
import { cn } from '@/lib/utils';

const LANGS = 4;

/** Layout position inside root, ignoring any transform currently applied. */
function boxWithin(el: HTMLElement, root: HTMLElement) {
  let left = 0;
  let top = 0;
  for (let n: HTMLElement | null = el; n && n !== root; n = n.offsetParent as HTMLElement | null) {
    left += n.offsetLeft;
    top += n.offsetTop;
  }
  return { left, top, width: el.offsetWidth, height: el.offsetHeight };
}

/**
 * The page's one long shot: the copy clears, the two bubbles take the stage,
 * scrolling moves the translation from language to language, then the reply
 * bubble opens up and becomes the language section below.
 * Small screens and reduced motion get the plain hero.
 */
export function HeroStage({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const allowed = useMotionAllowed();
  const [step, setStep] = useState<number | null>(null);

  useGSAP(
    () => {
      if (!allowed) return;
      const q = gsap.utils.selector(ref);

      // Staggered targets get an explicit start: from() loses it when ScrollTrigger refreshes.
      // Arrival. These targets are children of the ones scrubbed below.
      gsap.set(q('[data-in]'), { opacity: 0, y: 24 });
      gsap
        .timeline({ defaults: { ease: 'expo.out', duration: 1 } })
        .to(q('[data-in]'), { opacity: 1, y: 0, stagger: 0.1 }, 0.45)
        .from(q('[data-coral]'), { opacity: 0, xPercent: -14, rotate: -4, transformOrigin: '0% 100%' }, 0.1)
        .from(q('[data-reply]'), { opacity: 0, xPercent: 14, rotate: 4, transformOrigin: '100% 0%' }, 0.25)
        .from(q('[data-chips]'), { opacity: 0, y: 12 }, 0.7);

      gsap.matchMedia().add(STAGE, () => {
        const root = q('[data-stage]')[0] as HTMLElement;
        const book = q('[data-book]')[0] as HTMLElement;
        const reply = q('[data-reply]')[0] as HTMLElement;
        const flood = q('[data-flood]')[0] as HTMLElement;
        const heading = SplitText.create(q('[data-flood] h2'), { type: 'words,chars' });
        gsap.set(heading.chars, { yPercent: 90, rotate: 8, opacity: 0, transformOrigin: '0% 100%' });
        const SCALE = 1.16;

        const shift = () => {
          const b = boxWithin(book, root);
          return {
            x: root.offsetWidth / 2 - (b.left + b.width / 2),
            y: root.offsetHeight / 2 - (b.top + b.height / 2),
          };
        };
        // Where the reply bubble ends up once the phrasebook is centred.
        const replyClip = () => {
          const b = boxWithin(book, root);
          const m = boxWithin(reply, root);
          const edge = reply.clientLeft;
          const cx = root.offsetWidth / 2;
          const cy = root.offsetHeight / 2;
          const left = cx + (m.left + edge - (b.left + b.width / 2)) * SCALE;
          const top = cy + (m.top + edge - (b.top + b.height / 2)) * SCALE;
          const right = root.offsetWidth - (left + (m.width - edge * 2) * SCALE);
          const bottom = root.offsetHeight - (top + (m.height - edge * 2) * SCALE);
          return `inset(${top}px ${right}px ${bottom}px ${left}px round 28px)`;
        };

        const tl = gsap.timeline({
          defaults: { ease: 'none' },
          scrollTrigger: {
            trigger: ref.current,
            start: 'top top+=64',
            end: 'bottom bottom',
            scrub: 0.5,
            invalidateOnRefresh: true,
          },
        });

        tl.to(q('[data-copy]'), { x: -160, autoAlpha: 0, duration: 0.8, ease: 'power2.in' }, 0)
          .to(q('[data-chips-out]'), { autoAlpha: 0, duration: 0.4 }, 0)
          .to(book, { x: () => shift().x, y: () => shift().y, scale: SCALE, duration: 1.1, ease: 'power2.inOut' }, 0.15);

        // One beat per language. React only hears about it when the beat changes.
        const steps = { i: 0 };
        let shown = -1;
        tl.to(
          steps,
          {
            i: LANGS - 0.001,
            duration: 2.2,
            onUpdate: () => {
              const next = Math.floor(steps.i);
              if (next !== shown) setStep((shown = next));
            },
          },
          1.2
        );

        tl.to(q('[data-reply] > *'), { opacity: 0, duration: 0.25 }, 3.5)
          .to(q('[data-coral]'), { y: -140, autoAlpha: 0, duration: 0.6, ease: 'power2.in' }, 3.5)
          .set(flood, { autoAlpha: 1 }, 3.75)
          .fromTo(
            flood,
            { clipPath: replyClip },
            { clipPath: 'inset(0px 0px 0px 0px round 0px)', duration: 1.1, ease: 'power2.inOut', immediateRender: false },
            3.75
          )
          .to(
            heading.chars,
            { yPercent: 0, rotate: 0, opacity: 1, stagger: 0.02, duration: 0.5, ease: 'power3.out' },
            4.4
          )
          .fromTo(q('[data-glyphs]'), { xPercent: 4 }, { xPercent: -14, duration: 1.9, ease: 'none', immediateRender: false }, 4)
          // Hold the full frame before the languages scroll in.
          .to({}, { duration: 0.35 });

        return () => {
          heading.revert();
        };
      });
    },
    { scope: ref, dependencies: [allowed], revertOnUpdate: true }
  );

  return (
    <section ref={ref} className={cn(allowed && 'stage:h-[360dvh]')}>
      <div data-stage className={cn('relative', allowed && 'stage:sticky stage:top-16 stage:h-[calc(100dvh-4rem)] stage:overflow-clip')}>
        <div
          className={cn(
            'mx-auto grid max-w-7xl items-center gap-12 px-4 pb-20 pt-12 sm:px-8 lg:min-h-[min(calc(100dvh-4rem),680px)] lg:grid-cols-[1fr_1.05fr] lg:gap-16 lg:py-16',
            allowed && 'stage:h-full stage:py-0'
          )}
        >
          <div data-copy>
            <HeroHeadline />
            {children}
          </div>
          <div data-book>
            <Phrasebook step={step} />
          </div>
        </div>

        {allowed && (
          <div data-flood className="invisible absolute overflow-clip inset-0 hidden items-end bg-marigold text-marigold-foreground opacity-0 stage:flex">
            {/* One letter from each script, filling the frame the heading talks about */}
            <p data-glyphs aria-hidden className="absolute -top-[2vw] left-0 whitespace-nowrap text-[21vw] font-bold leading-none tracking-tight opacity-15">
              ਸ अ த A ગ ভ ന あ Ж ع
            </p>
            <div className="relative mx-auto w-full max-w-7xl px-8 pb-14">
              <h2 className="max-w-[14ch] text-7xl font-extrabold leading-[1.04] tracking-tighter xl:text-8xl">{title}</h2>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
