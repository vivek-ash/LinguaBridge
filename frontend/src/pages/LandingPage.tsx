import { useEffect, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, FileText, FlaskConical, Languages, Mic, Video } from 'lucide-react';
import { BrandMark } from '@/components/common/ui';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { ClosingBridge } from '@/components/motion/ClosingBridge';
import { FeatureStage } from '@/components/motion/FeatureStage';
import { HeroStage } from '@/components/motion/HeroStage';
import { LanguageWall } from '@/components/motion/LanguageWall';
import { Magnetic } from '@/components/motion/Magnetic';
import { PrivacyStatement } from '@/components/motion/PrivacyStatement';
import { SplitHeading } from '@/components/motion/SplitHeading';
import { useMotionAllowed } from '@/hooks/useMotionAllowed';
import { ScrollTrigger } from '@/lib/gsap';
import { LANGUAGES } from '@/lib/languages';
import { useTranslationStore } from '@/store/useTranslationStore';
import { cn } from '@/lib/utils';
import studioLight from '@/assets/studio-light.webp';
import studioDark from '@/assets/studio-dark.webp';

const primaryButton =
  'group inline-flex h-12 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-primary px-6 text-base font-semibold text-primary-foreground transition-[filter,transform] hover:brightness-110 active:scale-[0.98]';

/* ─── Feature tile ───────────────────────────────────────────────────────── */
function Tile({
  to, icon: Icon, title, body, span, className, children,
}: {
  to: string; icon: typeof Mic; title: string; body: string; span: string; className?: string; children?: ReactNode;
}) {
  return (
    <div data-cell className={span}>
      <div className="h-full">
      <Link
        to={to}
        className={cn('group flex h-full flex-col overflow-hidden rounded-3xl p-6 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-1 active:scale-[0.99] sm:p-7', className)}
      >
        <div className="flex items-start justify-between">
          <Icon className="size-7 origin-bottom-left transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-rotate-6 group-hover:scale-110" strokeWidth={1.75} />
          <ArrowRight className="size-5 transition-transform group-hover:translate-x-1" />
        </div>
        <h3 className="mt-5 text-3xl font-bold leading-none tracking-tight">{title}</h3>
        <p className="mt-2.5 max-w-[44ch] text-lg leading-snug">{body}</p>
        {children}
      </Link>
      </div>
    </div>
  );
}

export default function LandingPage() {
  const navigate = useNavigate();
  const setTargetLang = useTranslationStore((s) => s.setTargetLang);

  const motionAllowed = useMotionAllowed();
  const languagesTitle = `${LANGUAGES.length} languages, each in its own script`;

  // Text sets the height of every section, so measure again once fonts are in.
  useEffect(() => {
    let live = true;
    document.fonts.ready.then(() => live && ScrollTrigger.refresh());
    return () => {
      live = false;
    };
  }, []);

  const openLanguage = (code: string) => {
    setTargetLang(code);
    navigate('/translate');
  };

  const shotAlt = 'The translation studio, with an English sentence translated into Punjabi';
  const shot = 'w-full rounded-xl border border-border sm:rounded-r-none sm:border-r-0';
  const navLink = 'rounded-full px-4 py-2 transition-colors hover:bg-muted hover:text-foreground';

  return (
    <div className="min-h-[100dvh] overflow-x-clip bg-background text-foreground">
      {/* Navigation */}
      <header className="sticky top-0 z-20 border-b border-border bg-background">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-8">
          <Link to="/" className="flex items-center gap-2.5 rounded-lg">
            <BrandMark />
            <span className="text-2xl font-extrabold tracking-tight">LinguaBridge</span>
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-1 text-base font-semibold text-muted-foreground md:flex">
            <Link to="/translate" className={navLink}>Studio</Link>
            <Link to="/video" className={navLink}>Video</Link>
            <a href="#features" className={navLink}>Features</a>
          </nav>
          <div className="flex items-center gap-2">
            <ThemeToggle className="hover:bg-muted" />
            <Link
              to="/translate"
              className="hidden h-10 items-center whitespace-nowrap rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition-[filter,transform] hover:brightness-110 active:scale-[0.98] sm:inline-flex"
            >
              Launch Studio
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <HeroStage title={languagesTitle}>
          <p data-in className="mt-6 max-w-[46ch] text-lg leading-relaxed text-muted-foreground">
            Translate text, speech, documents and video. Built around Punjabi, Hindi and the languages of India.
          </p>
          <div data-in className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Magnetic>
              <Link to="/translate" className={primaryButton}>
                Launch Studio
                <ArrowRight className="size-4.5 transition-transform group-hover:translate-x-1" />
              </Link>
            </Magnetic>
            <Link
              to="/video"
              className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-full border border-input px-6 text-base font-semibold transition-colors hover:border-foreground/40 hover:bg-muted active:scale-[0.98]"
            >
              Caption a video
            </Link>
          </div>
        </HeroStage>

        {/* Languages: the hero's reply bubble opens into this section */}
        <section className="bg-marigold text-marigold-foreground">
          <div className={cn('mx-auto max-w-7xl px-4 py-20 sm:px-8 lg:py-28', motionAllowed && 'stage:pt-px')}>
            <div className={cn(motionAllowed && 'stage:hidden')}>
              <SplitHeading className="text-4xl font-extrabold leading-none tracking-tight sm:text-6xl">{languagesTitle}</SplitHeading>
            </div>
            <p className="mt-4 text-lg">Pick one to start translating into it.</p>
            <LanguageWall onPick={openLanguage} />
          </div>
        </section>

        {/* Features */}
        <section id="features" className="mx-auto max-w-7xl px-4 py-20 sm:px-8 lg:py-28">
          <SplitHeading className="max-w-[18ch] text-4xl font-extrabold leading-none tracking-tight sm:text-6xl">One studio for everything you need understood</SplitHeading>
          <FeatureStage className="mt-12 grid gap-4 md:grid-cols-6">
            <Tile
              to="/translate"
              icon={Languages}
              title="Text"
              body="Choose a formal or casual tone, and get the right form of address in Punjabi and Hindi."
              span="md:col-span-6 lg:col-span-4 lg:row-span-2"
              className="border border-border bg-card text-foreground [&_svg]:text-primary"
            >
              <span data-shot className="mt-8 block flex-1 sm:-mr-7">
                <span className="block">
                  <img src={studioLight} alt={shotAlt} width={1400} height={900} loading="lazy" className={cn('block dark:hidden', shot)} />
                  <img src={studioDark} alt={shotAlt} width={1400} height={900} loading="lazy" className={cn('hidden dark:block', shot)} />
                </span>
              </span>
            </Tile>
            <Tile
              to="/translate"
              icon={Mic}
              title="Voice and conversation"
              body="Two people, two languages, one screen. Speak in turns and hear each reply translated."
              span="md:col-span-3 lg:col-span-2"
              className="bg-primary-surface text-primary-surface-foreground"
            >
              <span data-turns className="mt-auto block space-y-2 pt-8 text-base font-semibold text-foreground">
                <span className="block w-fit rounded-2xl rounded-bl-sm bg-card px-4 py-2.5" lang="pa">ਤੁਸੀਂ ਕਿੱਥੋਂ ਹੋ?</span>
                <span className="ml-auto block w-fit rounded-2xl rounded-br-sm bg-card px-4 py-2.5">Where are you from?</span>
              </span>
            </Tile>
            <Tile
              to="/video"
              icon={Video}
              title="Video captions"
              body="Show the original and the translation together, then export SRT or VTT."
              span="md:col-span-3 lg:col-span-2"
              className="bg-frame text-frame-foreground"
            >
              <span data-captions className="mt-auto block pt-8 text-center font-semibold leading-relaxed">
                <span className="block text-lg" lang="hi">हम कल सुबह मिलेंगे।</span>
                <span className="block text-sm text-marigold">We will meet tomorrow morning.</span>
              </span>
            </Tile>
            <Tile
              to="/translate"
              icon={FileText}
              title="Documents"
              body="Translate PDF, DOCX and TXT files paragraph by paragraph, side by side with the original."
              span="md:col-span-3"
              className="bg-marigold-soft text-foreground [&_svg]:text-marigold-strong"
            />
            <Tile
              to="/model-lab"
              icon={FlaskConical}
              title="Model Lab"
              body="Try test sentences and see how the engine handles each script."
              span="md:col-span-3"
              className="bg-accent text-foreground [&_svg]:text-accent-foreground"
            />
          </FeatureStage>
        </section>

        <PrivacyStatement />

        {/* Closing */}
        <section className="overflow-clip bg-frame text-frame-foreground">
          <ClosingBridge>
            <SplitHeading className="text-5xl font-extrabold leading-none tracking-tight sm:text-7xl">Make yourself understood.</SplitHeading>
            <Magnetic>
              <Link to="/translate" className={primaryButton}>
                Launch Studio
                <ArrowRight className="size-4.5 transition-transform group-hover:translate-x-1" />
              </Link>
            </Magnetic>
          </ClosingBridge>
        </section>
      </main>

      <footer className="bg-frame text-frame-foreground">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 text-base sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <span className="flex items-center gap-2.5 font-bold">
          <BrandMark className="size-7" />
          LinguaBridge
        </span>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 font-medium">
          <Link to="/translate" className="underline-offset-4 hover:underline">Translation</Link>
          <Link to="/translate" className="underline-offset-4 hover:underline">Voice</Link>
          <Link to="/video" className="underline-offset-4 hover:underline">Video</Link>
        </nav>
        </div>
      </footer>
    </div>
  );
}
