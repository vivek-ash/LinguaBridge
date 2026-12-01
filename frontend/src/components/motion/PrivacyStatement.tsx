import { useRef } from 'react';
import { gsap, SplitText, useGSAP } from '@/lib/gsap';
import { useMotionAllowed } from '@/hooks/useMotionAllowed';
import { cn } from '@/lib/utils';

/**
 * Words that had drifted across the screen come home and stay there.
 * Position comes from CSS sticky and GSAP only scrubs, so there is no pin
 * spacer for React to trip over when the route changes.
 */
export function PrivacyStatement() {
  const ref = useRef<HTMLElement>(null);
  const allowed = useMotionAllowed();

  useGSAP(
    () => {
      if (!allowed) return;
      const heading = SplitText.create(ref.current!.querySelector('h2'), { type: 'words' });
      gsap.set(heading.words, {
        opacity: 0.1,
        x: (i: number) => Math.cos(i * 2.4) * window.innerWidth * 0.34,
        y: (i: number) => Math.sin(i * 2.4) * window.innerHeight * 0.36,
        rotate: (i: number) => (i % 2 ? 22 : -22),
        scale: 0.7,
      });
      gsap
        .timeline({
          defaults: { ease: 'none' },
          scrollTrigger: { trigger: ref.current, start: 'top 35%', end: 'bottom bottom', scrub: 0.4 },
        })
        .to(heading.words, {
          opacity: 1,
          x: 0,
          y: 0,
          rotate: 0,
          scale: 1,
          ease: 'power2.inOut',
          stagger: 0.25,
          duration: 1.6,
        })
        .from('p', { opacity: 0, y: 20, duration: 1.4, ease: 'power2.out' }, '>-0.3')
        // A short beat at full strength before the section lets go.
        .to({}, { duration: 0.8 });
      return () => {
        heading.revert();
      };
    },
    { scope: ref, dependencies: [allowed], revertOnUpdate: true }
  );

  return (
    <section ref={ref} className={cn('bg-primary-surface text-primary-surface-foreground', allowed && 'h-[200dvh]')}>
      <div
        className={cn(
          'mx-auto flex max-w-7xl flex-col justify-center px-4 text-center sm:px-8',
          allowed ? 'sticky top-16 h-[calc(100dvh-4rem)]' : 'py-20 lg:py-32'
        )}
      >
        <h2 className="mx-auto max-w-[16ch] text-4xl font-bold leading-[1.08] tracking-tighter sm:text-6xl lg:text-7xl">
          Your words stay on your machine
        </h2>
        <p className="mx-auto mt-6 max-w-[56ch] text-lg leading-relaxed">
          Text, documents and video captions are processed by open models running locally: NLLB-200 to translate,
          Whisper to transcribe. There is no account and no API key.
        </p>
      </div>
    </section>
  );
}
