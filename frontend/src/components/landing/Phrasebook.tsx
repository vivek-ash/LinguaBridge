import { Fragment, useEffect, useState } from 'react';
import { AnimatePresence, motion, type Variants } from 'framer-motion';
import { Check, Copy, Volume2 } from 'lucide-react';
import { useMotionAllowed } from '@/hooks/useMotionAllowed';
import { cn } from '@/lib/utils';

const EASE = [0.16, 1, 0.3, 1] as const;

/* ─── Hero phrasebook: human-written translations, not a fake live engine ── */
const PHRASES = [
  {
    en: 'Hello, how are you?',
    out: [
      { code: 'pa-IN', lang: 'Punjabi', text: 'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ, ਤੁਸੀਂ ਕਿਵੇਂ ਹੋ?' },
      { code: 'hi-IN', lang: 'Hindi', text: 'नमस्ते, आप कैसे हैं?' },
      { code: 'ta-IN', lang: 'Tamil', text: 'வணக்கம், எப்படி இருக்கிறீர்கள்?' },
      { code: 'es-ES', lang: 'Spanish', text: 'Hola, ¿cómo estás?' },
    ],
  },
  {
    en: 'Where is the railway station?',
    out: [
      { code: 'pa-IN', lang: 'Punjabi', text: 'ਰੇਲਵੇ ਸਟੇਸ਼ਨ ਕਿੱਥੇ ਹੈ?' },
      { code: 'hi-IN', lang: 'Hindi', text: 'रेलवे स्टेशन कहाँ है?' },
      { code: 'ta-IN', lang: 'Tamil', text: 'ரயில் நிலையம் எங்கே உள்ளது?' },
      { code: 'es-ES', lang: 'Spanish', text: '¿Dónde está la estación de tren?' },
    ],
  },
  {
    en: 'Thank you for your help.',
    out: [
      { code: 'pa-IN', lang: 'Punjabi', text: 'ਤੁਹਾਡੀ ਮਦਦ ਲਈ ਧੰਨਵਾਦ।' },
      { code: 'hi-IN', lang: 'Hindi', text: 'आपकी मदद के लिए धन्यवाद।' },
      { code: 'ta-IN', lang: 'Tamil', text: 'உங்கள் உதவிக்கு நன்றி.' },
      { code: 'es-ES', lang: 'Spanish', text: 'Gracias por tu ayuda.' },
    ],
  },
];

const spokenWord: Variants = {
  hidden: { opacity: 0, y: 12 },
  shown: { opacity: 1, y: 0, transition: { duration: 0.35, ease: EASE } },
};

/** Two voices in the logo's two colours: what was said, and the reply in another script. */
export function Phrasebook({ step }: { step: number | null }) {
  const reduce = !useMotionAllowed();
  const [phrase, setPhrase] = useState(0);
  const [lang, setLang] = useState(0);
  const [held, setHeld] = useState(false);
  const [copied, setCopied] = useState(false);
  const target = PHRASES[phrase].out[lang];

  // Cycles languages until the visitor takes over.
  useEffect(() => {
    if (reduce || held) return;
    const id = setInterval(() => setLang((l) => (l + 1) % 4), 3200);
    return () => clearInterval(id);
  }, [reduce, held]);

  // On the hero stage, scrolling picks the language.
  const [lastStep, setLastStep] = useState(step);
  if (step !== lastStep) {
    setLastStep(step);
    if (step !== null) {
      setHeld(true);
      setLang(step);
    }
  }

  const speak = () => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(target.text);
    u.lang = target.code;
    u.rate = 0.95;
    window.speechSynthesis.speak(u);
  };

  const copy = async () => {
    await navigator.clipboard?.writeText(target.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const iconButton =
    'grid size-10 cursor-pointer place-items-center rounded-full transition-colors hover:bg-black/10 active:scale-[0.96]';

  return (
    <div onPointerEnter={() => setHeld(true)} onFocus={() => setHeld(true)}>
      <div
        data-coral
        className="mr-8 rounded-4xl bg-primary-surface px-6 pb-14 pt-6 text-primary-surface-foreground sm:mr-20 sm:px-8 sm:pt-7"
      >
        <p className="text-sm font-semibold">English</p>
        <p className="mt-1.5 min-h-[2lh] text-2xl font-bold leading-snug tracking-tight sm:text-3xl sm:leading-snug lg:min-h-0 xl:min-h-[1lh]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={phrase}
              className="block"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
            >
              {PHRASES[phrase].en}
            </motion.span>
          </AnimatePresence>
        </p>
      </div>

      <div
        data-reply
        className="relative -mt-8 ml-8 rounded-4xl border-4 border-background bg-marigold px-6 py-6 text-marigold-foreground sm:ml-20 sm:px-8 sm:py-7"
      >
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold">{target.lang}</p>
          <div className="-mr-2 flex">
            <button onClick={speak} className={iconButton} aria-label={`Listen in ${target.lang}`}>
              <Volume2 className="size-4.5" />
            </button>
            <button onClick={copy} className={iconButton} aria-label="Copy translation">
              {copied ? <Check className="size-4.5 animate-in zoom-in-50" /> : <Copy className="size-4.5" />}
            </button>
          </div>
        </div>
        <div className="mt-1 min-h-[2lh] text-2xl font-bold leading-normal sm:text-3xl sm:leading-normal">
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={target.text}
              lang={target.code}
              initial="hidden"
              animate="shown"
              exit={{ opacity: 0, y: -8, transition: { duration: 0.15 } }}
              transition={{ staggerChildren: 0.06 }}
            >
              {/* Split on spaces only: breaking Indic words into letters would break their conjuncts. */}
              {target.text.split(' ').map((w, i) => (
                <Fragment key={i}>
                  <motion.span variants={spokenWord} className="inline-block">{w}</motion.span>{' '}
                </Fragment>
              ))}
            </motion.p>
          </AnimatePresence>
        </div>
        <div className="mt-5 flex flex-wrap gap-1.5" role="group" aria-label="Language">
          {PHRASES[phrase].out.map((o, i) => (
            <button
              key={o.code}
              aria-pressed={i === lang}
              onClick={() => setLang(i)}
              className={cn(
                'relative cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
                i === lang ? 'text-marigold' : 'hover:bg-black/10'
              )}
            >
              {i === lang && (
                <motion.span
                  layoutId="phrasebook-lang"
                  transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-marigold-foreground"
                />
              )}
              <span className="relative">{o.lang}</span>
            </button>
          ))}
        </div>
      </div>

      <div data-chips-out>
      <div data-chips className="mt-5 flex flex-wrap gap-2 sm:ml-20" role="group" aria-label="Phrase">
        {PHRASES.map((p, i) => (
          <button
            key={p.en}
            aria-pressed={i === phrase}
            onClick={() => setPhrase(i)}
            className={cn(
              'cursor-pointer rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors',
              i === phrase
                ? 'border-foreground text-foreground'
                : 'border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground'
            )}
          >
            {['Greeting', 'Directions', 'Thanks'][i]}
          </button>
        ))}
      </div>
      </div>
    </div>
  );
}
