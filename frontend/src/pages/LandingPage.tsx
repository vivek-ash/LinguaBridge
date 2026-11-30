import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  ArrowLeftRight,
  CheckCircle2,
  Volume2,
  Copy,
  Check,
  Video,
  Mic,
  FileText,
  ShieldCheck,
  FlaskConical,
  MessageSquare,
  ChevronDown,
  Type,
  Sun,
  Moon
} from 'lucide-react';
import { useSettingsStore } from '@/store/useSettingsStore';
import { cn } from '@/lib/utils';

// Original Branded Logo used across the entire app
function AppLogo({ size = 'default' }: { size?: 'default' | 'small' | 'large' }) {
  const containerClass =
    size === 'large'
      ? 'size-12 rounded-3xl'
      : size === 'small'
      ? 'size-8 rounded-xl'
      : 'size-10 rounded-2xl';

  const svgClass =
    size === 'large' ? 'size-9' : size === 'small' ? 'size-6' : 'size-8';

  return (
    <div
      className={cn(
        containerClass,
        'bg-sun-soft flex items-center justify-center shadow-xs flex-shrink-0'
      )}
    >
      <svg
        viewBox="0 0 40 40"
        className={cn(svgClass, 'shrink-0 transition-transform group-hover:scale-105')}
        aria-hidden
      >
        <rect x="2" y="6" width="24" height="20" rx="8" fill="var(--color-primary)" />
        <rect
          x="14"
          y="14"
          width="24"
          height="20"
          rx="8"
          fill="var(--color-mint)"
          opacity="0.9"
        />
        <path
          d="M20 22h12M20 27h8"
          stroke="white"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

// Multilingual greeting cycles for speech bubbles
const greetingGroups = [
  // Top-Left (Mint)
  [
    { text: 'Hello', lang: 'English' },
    { text: 'Hola', lang: 'Spanish' },
    { text: 'Ciao', lang: 'Italian' },
    { text: 'Hallo', lang: 'German' },
  ],
  // Bottom-Left (Sun)
  [
    { text: 'नमस्ते', lang: 'Hindi' },
    { text: 'வணக்கம்', lang: 'Tamil' },
    { text: 'নমস্কার', lang: 'Bengali' },
    { text: 'నమస్కారం', lang: 'Telugu' },
  ],
  // Top-Right (Sky)
  [
    { text: 'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ', lang: 'Punjabi' },
    { text: 'こんにちは', lang: 'Japanese' },
    { text: '안녕하세요', lang: 'Korean' },
    { text: '你好', lang: 'Chinese' },
  ],
  // Bottom-Right (Rose)
  [
    { text: 'Bonjour', lang: 'French' },
    { text: 'مرحبا', lang: 'Arabic' },
    { text: 'Olá', lang: 'Portuguese' },
    { text: 'Привет', lang: 'Russian' },
  ],
];

// Decorative Speech Bubble Component
function SpeechBubble({
  text,
  lang,
  color,
  tail = 'bottom-right',
  className,
}: {
  text: string;
  lang?: string;
  color: 'mint' | 'sun' | 'sky' | 'rose';
  tail?: 'bottom-right' | 'top-right' | 'bottom-left' | 'top-left';
  className?: string;
}) {
  const colorStyles = {
    mint: 'bg-[#d1fae5] dark:bg-emerald-950/80 text-[#065f46] dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/60 shadow-emerald-500/10',
    sun: 'bg-[#fef3c7] dark:bg-amber-950/80 text-[#92400e] dark:text-amber-300 border-amber-200/80 dark:border-amber-800/60 shadow-amber-500/10',
    sky: 'bg-[#e0f2fe] dark:bg-sky-950/80 text-[#0369a1] dark:text-sky-300 border-sky-200/80 dark:border-sky-800/60 shadow-sky-500/10',
    rose: 'bg-[#ffe4e6] dark:bg-rose-950/80 text-[#be123c] dark:text-rose-300 border-rose-200/80 dark:border-rose-800/60 shadow-rose-500/10',
  };

  return (
    <div
      className={cn(
        'relative inline-flex flex-col items-center justify-center rounded-2xl px-5 py-2.5 font-bold text-sm sm:text-base shadow-sm border select-none transition-transform hover:scale-105 min-w-[90px] text-center',
        colorStyles[color],
        className
      )}
    >
      <span className="font-extrabold tracking-wide">{text}</span>
      {lang && (
        <span className="text-[10px] font-semibold opacity-70 mt-0.5 uppercase tracking-wider">
          {lang}
        </span>
      )}

      {/* SVG Speech Bubble Tails */}
      {tail === 'bottom-right' && (
        <svg
          className="absolute -bottom-2 right-4 w-3.5 h-3 overflow-visible pointer-events-none"
          viewBox="0 0 14 12"
          fill="currentColor"
        >
          <path d="M0 0 L14 12 C10 8 7 3 4 0 Z" />
        </svg>
      )}
      {tail === 'bottom-left' && (
        <svg
          className="absolute -bottom-2 left-4 w-3.5 h-3 overflow-visible pointer-events-none"
          viewBox="0 0 14 12"
          fill="currentColor"
        >
          <path d="M14 0 L0 12 C4 8 7 3 10 0 Z" />
        </svg>
      )}
      {tail === 'top-right' && (
        <svg
          className="absolute -top-2 right-4 w-3.5 h-3 overflow-visible pointer-events-none"
          viewBox="0 0 14 12"
          fill="currentColor"
        >
          <path d="M0 12 L14 0 C10 4 7 9 4 12 Z" />
        </svg>
      )}
      {tail === 'top-left' && (
        <svg
          className="absolute -top-2 left-4 w-3.5 h-3 overflow-visible pointer-events-none"
          viewBox="0 0 14 12"
          fill="currentColor"
        >
          <path d="M14 12 L0 0 C4 4 7 9 10 12 Z" />
        </svg>
      )}
    </div>
  );
}

export default function LandingPage() {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useSettingsStore();

  // Multi-language cycling animation index
  const [cycleIndex, setCycleIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setCycleIndex((prev) => (prev + 1) % 4);
    }, 3200);
    return () => clearInterval(timer);
  }, []);

  // Interactive Translation Preview State
  const [activeTab, setActiveTab] = useState<'text' | 'voice' | 'documents'>('text');
  const [inputText, setInputText] = useState('Hello, how are you?');
  const [copiedHindi, setCopiedHindi] = useState(false);
  const [copiedPunjabi, setCopiedPunjabi] = useState(false);
  const [swapRotate, setSwapRotate] = useState(0);

  // Dynamic preview text based on input
  const getHindiTranslation = (text: string) => {
    const trimmed = text.trim().toLowerCase();
    if (
      trimmed === 'hello, how are you?' ||
      trimmed === 'hello' ||
      trimmed.includes('how are you')
    ) {
      return 'नमस्ते, आप कैसे हैं?';
    }
    if (trimmed.includes('thank')) return 'धन्यवाद, आपका बहुत बहुत आभार!';
    if (trimmed.includes('good morning')) return 'सुप्रभात, आपका दिन शुभ हो!';
    if (trimmed.includes('welcome')) return 'स्वागत है, आपका स्वागत करते हैं!';
    if (!text.trim()) return '';
    return 'नमस्ते, आप कैसे हैं?';
  };

  const getPunjabiTranslation = (text: string) => {
    const trimmed = text.trim().toLowerCase();
    if (
      trimmed === 'hello, how are you?' ||
      trimmed === 'hello' ||
      trimmed.includes('how are you')
    ) {
      return 'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ';
    }
    if (trimmed.includes('thank')) return 'ਧੰਨਵਾਦ ਜੀ!';
    if (trimmed.includes('good morning')) return 'ਸ਼ੁਭ ਸਵੇਰ ਜੀ!';
    if (trimmed.includes('welcome')) return 'ਜੀ ਆਇਆਂ ਨੂੰ!';
    if (!text.trim()) return '';
    return 'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ';
  };

  const handleCopy = (text: string, lang: 'hi' | 'pa') => {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(text);
      if (lang === 'hi') {
        setCopiedHindi(true);
        setTimeout(() => setCopiedHindi(false), 2000);
      } else {
        setCopiedPunjabi(true);
        setTimeout(() => setCopiedPunjabi(false), 2000);
      }
    }
  };

  const handleSpeak = (text: string, langCode: string) => {
    if ('speechSynthesis' in window && text) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = langCode;
      utterance.rate = 0.95;
      window.speechSynthesis.speak(utterance);
    }
  };

  const handleSwap = () => {
    setSwapRotate((prev) => prev + 180);
  };

  return (
    <div className="min-h-screen bg-background text-foreground overflow-x-hidden selection:bg-primary selection:text-white transition-colors duration-200">
      {/* Subtle Floating Ambient Blobs */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="animate-float absolute -top-32 -left-32 h-[28rem] w-[28rem] rounded-full bg-sun-soft/60 blur-3xl" />
        <div className="animate-float absolute top-1/4 -right-32 h-[26rem] w-[26rem] rounded-full bg-sky-soft/60 blur-3xl [animation-delay:2s]" />
        <div className="animate-float absolute bottom-1/4 left-1/3 h-80 w-80 rounded-full bg-mint-soft/60 blur-3xl [animation-delay:4s]" />
        <div className="animate-float absolute -bottom-32 right-1/4 h-96 w-96 rounded-full bg-rose-soft/60 blur-3xl [animation-delay:6s]" />
      </div>

      {/* 1. TOP NAVBAR */}
      <header className="relative z-20 max-w-6xl mx-auto px-6 py-4 flex items-center justify-between border-b border-border/70">
        {/* Left: Original App Logo + Enterprise Badge */}
        <div className="flex items-center gap-3">
          <div
            className="cursor-pointer flex items-center gap-2.5 group"
            onClick={() => navigate('/')}
          >
            <AppLogo />
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-xl tracking-tight text-foreground">
                LinguaBridge
              </span>
              <span className="hidden sm:inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-full bg-accent text-accent-foreground border border-border font-mono">
                Enterprise v2.5
              </span>
            </div>
          </div>
        </div>

        {/* Center: Nav links */}
        <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-muted-foreground">
          <button
            onClick={() => navigate('/translate')}
            className="hover:text-foreground transition-colors cursor-pointer"
          >
            Studio
          </button>
          <button
            onClick={() => navigate('/video')}
            className="hover:text-foreground transition-colors cursor-pointer"
          >
            Video
          </button>
          <a
            href="#features"
            className="hover:text-foreground transition-colors cursor-pointer"
          >
            Features
          </a>
        </nav>

        {/* Right: Dark Mode Toggle + Launch Studio CTA */}
        <div className="flex items-center gap-3">
          {/* Dark Mode Toggle Button */}
          <button
            onClick={toggleTheme}
            className="grid size-9 sm:size-10 place-items-center rounded-full bg-card border border-border text-foreground transition-all shadow-soft hover:scale-105 cursor-pointer"
            aria-label="Toggle theme"
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {theme === 'dark' ? (
              <Sun className="size-4 sm:size-4.5 text-sun hover:rotate-45 transition-transform duration-300" />
            ) : (
              <Moon className="size-4 sm:size-4.5 text-primary hover:-rotate-12 transition-transform duration-300" />
            )}
          </button>

          <button
            onClick={() => navigate('/translate')}
            className="px-5 py-2.5 rounded-full bg-gradient-primary hover:shadow-glow text-primary-foreground text-xs sm:text-sm font-bold shadow-soft transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
          >
            <span>Launch Studio</span>
            <span className="text-base leading-none">→</span>
          </button>
        </div>
      </header>

      {/* 2. HERO SECTION */}
      <section className="relative z-10 pt-12 md:pt-16 pb-16 px-4 max-w-6xl mx-auto text-center">
        {/* Top Tag: Built for local AI */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-card border border-border text-xs font-semibold text-foreground shadow-2xs mb-6"
        >
          <span className="size-2 rounded-full bg-emerald-500 inline-block animate-pulse" />
          <span>Built for local AI</span>
        </motion.div>

        {/* Hero Title & Floating Animated Bubbles Area */}
        <div className="relative max-w-5xl mx-auto">
          {/* Desktop/Tablet Floating Speech Bubbles (Positioned Safely to Avoid ANY Headline Collision) */}

          {/* Top-Left Bubble (Mint) */}
          <div className="hidden lg:block absolute -left-4 xl:-left-16 -top-6 xl:-top-8 animate-float [animation-duration:5s] z-0 pointer-events-none">
            <div className="relative">
              {/* Confetti dashes */}
              <svg
                className="absolute -left-6 -top-4 w-6 h-6 text-teal-400"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
              >
                <path d="M4 12 C8 8 12 10 16 6" />
              </svg>
              <AnimatePresence mode="wait">
                <motion.div
                  key={cycleIndex}
                  initial={{ opacity: 0, scale: 0.9, y: 4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9, y: -4 }}
                  transition={{ duration: 0.3 }}
                >
                  <SpeechBubble
                    text={greetingGroups[0][cycleIndex].text}
                    lang={greetingGroups[0][cycleIndex].lang}
                    color="mint"
                    tail="bottom-right"
                  />
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* Bottom-Left Bubble (Sun) */}
          <div className="hidden lg:block absolute -left-8 xl:-left-20 top-32 xl:top-28 animate-float [animation-duration:6s] [animation-delay:1s] z-0 pointer-events-none">
            <div className="relative">
              <svg
                className="absolute -left-5 top-8 w-5 h-5 text-amber-400"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
              >
                <path d="M4 16 L10 20 M14 18 L18 14" />
              </svg>
              <AnimatePresence mode="wait">
                <motion.div
                  key={cycleIndex}
                  initial={{ opacity: 0, scale: 0.9, y: 4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9, y: -4 }}
                  transition={{ duration: 0.3 }}
                >
                  <SpeechBubble
                    text={greetingGroups[1][cycleIndex].text}
                    lang={greetingGroups[1][cycleIndex].lang}
                    color="sun"
                    tail="top-right"
                  />
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* Top-Right Bubble (Sky) */}
          <div className="hidden lg:block absolute -right-4 xl:-right-16 -top-4 xl:-top-6 animate-float [animation-duration:5.5s] [animation-delay:0.5s] z-0 pointer-events-none">
            <div className="relative">
              <svg
                className="absolute -right-6 -top-3 w-6 h-6 text-sky-400"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
              >
                <path d="M6 6 L12 12 M18 8 L14 16" />
              </svg>
              <AnimatePresence mode="wait">
                <motion.div
                  key={cycleIndex}
                  initial={{ opacity: 0, scale: 0.9, y: 4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9, y: -4 }}
                  transition={{ duration: 0.3 }}
                >
                  <SpeechBubble
                    text={greetingGroups[2][cycleIndex].text}
                    lang={greetingGroups[2][cycleIndex].lang}
                    color="sky"
                    tail="bottom-left"
                  />
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* Bottom-Right Bubble (Rose) */}
          <div className="hidden lg:block absolute -right-8 xl:-right-20 top-32 xl:top-28 animate-float [animation-duration:6.5s] [animation-delay:1.5s] z-0 pointer-events-none">
            <div className="relative">
              <svg
                className="absolute -right-6 top-8 w-5 h-5 text-rose-400"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
              >
                <path d="M6 14 C10 18 16 16 18 20" />
              </svg>
              <AnimatePresence mode="wait">
                <motion.div
                  key={cycleIndex}
                  initial={{ opacity: 0, scale: 0.9, y: 4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9, y: -4 }}
                  transition={{ duration: 0.3 }}
                >
                  <SpeechBubble
                    text={greetingGroups[3][cycleIndex].text}
                    lang={greetingGroups[3][cycleIndex].lang}
                    color="rose"
                    tail="top-left"
                  />
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* Mobile Speech Bubbles Row */}
          <div className="flex lg:hidden flex-wrap items-center justify-center gap-2 mb-6">
            <AnimatePresence mode="wait">
              <motion.div
                key={cycleIndex}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.25 }}
                className="flex flex-wrap items-center justify-center gap-2"
              >
                <SpeechBubble
                  text={greetingGroups[0][cycleIndex].text}
                  color="mint"
                  tail="bottom-right"
                  className="text-xs px-3 py-1.5"
                />
                <SpeechBubble
                  text={greetingGroups[1][cycleIndex].text}
                  color="sun"
                  tail="top-right"
                  className="text-xs px-3 py-1.5"
                />
                <SpeechBubble
                  text={greetingGroups[2][cycleIndex].text}
                  color="sky"
                  tail="bottom-left"
                  className="text-xs px-3 py-1.5"
                />
                <SpeechBubble
                  text={greetingGroups[3][cycleIndex].text}
                  color="rose"
                  tail="top-left"
                  className="text-xs px-3 py-1.5"
                />
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Hero Headline (Clean with Dedicated Horizontal Padding so it NEVER gets covered) */}
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="relative z-10 px-4 sm:px-12 md:px-16 lg:px-24 max-w-4xl mx-auto"
          >
            <h1 className="text-4xl sm:text-5xl md:text-6xl lg:text-[4rem] font-extrabold tracking-tight text-foreground leading-[1.12]">
              <div className="drop-shadow-2xs">LinguaBridge</div>
              <div className="mt-2">
                Every language.{' '}
                <span className="bg-gradient-to-r from-primary via-[#ff6b6b] to-rose bg-clip-text text-transparent">
                  Every voice.
                </span>
              </div>
            </h1>
          </motion.div>

          {/* Subtitle */}
          <motion.p
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15, duration: 0.5 }}
            className="mt-6 text-base sm:text-lg text-muted-foreground max-w-2xl mx-auto leading-relaxed font-normal relative z-10 px-4"
          >
            Translate words, caption videos and connect across cultures.
            <br className="hidden sm:inline" /> Punjabi, Hindi, English — and beyond.
          </motion.p>

          {/* Hero CTAs */}
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25, duration: 0.5 }}
            className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 relative z-10"
          >
            <button
              onClick={() => navigate('/translate')}
              className="w-full sm:w-auto px-7 py-3 rounded-full bg-gradient-primary hover:shadow-glow text-primary-foreground font-bold text-sm sm:text-base shadow-soft transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95"
            >
              <span>Open Translation Studio</span>
              <span className="text-lg leading-none">→</span>
            </button>

            <button
              onClick={() => navigate('/video')}
              className="w-full sm:w-auto px-6 py-3 rounded-full bg-card border border-border hover:bg-accent text-foreground font-bold text-sm sm:text-base shadow-soft transition-all flex items-center justify-center gap-2.5 cursor-pointer hover:-translate-y-0.5"
            >
              <Video className="w-4 h-4 text-primary" />
              <span>Video Captioning</span>
            </button>
          </motion.div>
        </div>

        {/* 3. HERO TRANSLATOR PREVIEW CARD */}
        <motion.div
          initial={{ opacity: 0, y: 25 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35, duration: 0.55 }}
          className="mt-14 w-full max-w-4xl mx-auto rounded-[28px] border border-sky-200/60 dark:border-sky-950 bg-sky-50/50 dark:bg-card/60 p-3 sm:p-5 shadow-xl text-left"
        >
          {/* Top Bar inside Card */}
          <div className="flex items-center justify-between pb-3 px-2 border-b border-sky-100 dark:border-border/60 mb-3">
            {/* Tabs */}
            <div className="flex items-center gap-4 sm:gap-6">
              <button
                onClick={() => setActiveTab('text')}
                className={cn(
                  'flex items-center gap-1.5 text-xs sm:text-sm font-bold pb-1 transition-all cursor-pointer',
                  activeTab === 'text'
                    ? 'text-teal-600 dark:text-teal-400 border-b-2 border-teal-500'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Type className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>Text</span>
              </button>

              <button
                onClick={() => {
                  setActiveTab('voice');
                  navigate('/translate');
                }}
                className={cn(
                  'flex items-center gap-1.5 text-xs sm:text-sm font-semibold pb-1 transition-all cursor-pointer',
                  activeTab === 'voice'
                    ? 'text-teal-600 dark:text-teal-400 border-b-2 border-teal-500'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Mic className="w-3.5 h-3.5" />
                <span>Voice</span>
              </button>

              <button
                onClick={() => {
                  setActiveTab('documents');
                  navigate('/translate');
                }}
                className={cn(
                  'flex items-center gap-1.5 text-xs sm:text-sm font-semibold pb-1 transition-all cursor-pointer',
                  activeTab === 'documents'
                    ? 'text-teal-600 dark:text-teal-400 border-b-2 border-teal-500'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Documents</span>
              </button>
            </div>

            {/* Ready Badge */}
            <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-full border border-emerald-200/60 dark:border-emerald-800/40">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Translation ready</span>
            </div>
          </div>

          {/* Translation Columns Card */}
          <div className="bg-card rounded-2xl border border-border p-4 sm:p-5 shadow-xs grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_1fr] items-stretch gap-4">
            {/* Column 1: Source (English) */}
            <div className="flex flex-col justify-between rounded-xl border border-border/70 p-3 sm:p-4 bg-muted/40">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs font-semibold text-muted-foreground">From</span>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-border bg-card text-xs font-bold text-foreground shadow-2xs">
                    <span>English</span>
                    <ChevronDown className="w-3 h-3 text-muted-foreground" />
                  </div>
                </div>

                <textarea
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="Type anything to translate..."
                  rows={3}
                  className="w-full text-base sm:text-lg font-medium text-foreground bg-transparent resize-none outline-none leading-relaxed"
                />
              </div>

              <div className="text-[11px] font-medium text-muted-foreground mt-2">
                {inputText.length}/5000
              </div>
            </div>

            {/* Middle: Floating Swap Button */}
            <div className="flex items-center justify-center my-1 md:my-0">
              <button
                onClick={handleSwap}
                title="Swap languages"
                style={{ transform: `rotate(${swapRotate}deg)` }}
                className="size-9 rounded-full bg-card border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-transform duration-300 shadow-2xs cursor-pointer"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>
            </div>

            {/* Column 2: Hindi Target */}
            <div className="flex flex-col justify-between rounded-xl border border-border/70 p-3 sm:p-4 bg-muted/40">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs font-semibold text-muted-foreground">To</span>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-border bg-card text-xs font-bold text-foreground shadow-2xs">
                    <span>Hindi</span>
                    <ChevronDown className="w-3 h-3 text-muted-foreground" />
                  </div>
                </div>

                <div className="text-base sm:text-lg font-medium text-foreground min-h-[72px] leading-relaxed">
                  {getHindiTranslation(inputText)}
                </div>
              </div>

              {/* Bottom Icon Actions */}
              <div className="flex items-center gap-3 text-muted-foreground pt-2 border-t border-border/60">
                <button
                  onClick={() => handleSpeak(getHindiTranslation(inputText), 'hi-IN')}
                  title="Listen (Hindi)"
                  className="hover:text-primary transition-colors cursor-pointer p-1 rounded-md hover:bg-card"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleCopy(getHindiTranslation(inputText), 'hi')}
                  title="Copy translation"
                  className="hover:text-primary transition-colors cursor-pointer p-1 rounded-md hover:bg-card"
                >
                  {copiedHindi ? (
                    <Check className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Column 3: Punjabi Target */}
            <div className="flex flex-col justify-between rounded-xl border border-border/70 p-3 sm:p-4 bg-muted/40">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs font-semibold text-muted-foreground">To</span>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-border bg-card text-xs font-bold text-foreground shadow-2xs">
                    <span>Punjabi</span>
                    <ChevronDown className="w-3 h-3 text-muted-foreground" />
                  </div>
                </div>

                <div className="text-base sm:text-lg font-medium text-foreground min-h-[72px] leading-relaxed">
                  {getPunjabiTranslation(inputText)}
                </div>
              </div>

              {/* Bottom Icon Actions */}
              <div className="flex items-center gap-3 text-muted-foreground pt-2 border-t border-border/60">
                <button
                  onClick={() => handleSpeak(getPunjabiTranslation(inputText), 'pa-IN')}
                  title="Listen (Punjabi)"
                  className="hover:text-primary transition-colors cursor-pointer p-1 rounded-md hover:bg-card"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleCopy(getPunjabiTranslation(inputText), 'pa')}
                  title="Copy translation"
                  className="hover:text-primary transition-colors cursor-pointer p-1 rounded-md hover:bg-card"
                >
                  {copiedPunjabi ? (
                    <Check className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </motion.div>

        {/* 4. METRICS / STATS ROW */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="mt-16 grid grid-cols-2 sm:grid-cols-4 gap-6 sm:gap-0 sm:divide-x sm:divide-border/80 text-center max-w-4xl mx-auto"
        >
          {/* Metric 1 */}
          <div className="px-4">
            <div className="text-3xl sm:text-4xl font-extrabold text-[#f43f5e] tracking-tight">
              64+
            </div>
            <div className="text-xs sm:text-sm font-semibold text-muted-foreground mt-1">
              Languages
            </div>
          </div>

          {/* Metric 2 */}
          <div className="px-4">
            <div className="text-3xl sm:text-4xl font-extrabold text-[#0d9488] tracking-tight">
              &lt;90ms
            </div>
            <div className="text-xs sm:text-sm font-semibold text-muted-foreground mt-1">
              Target latency
            </div>
          </div>

          {/* Metric 3 */}
          <div className="px-4">
            <div className="text-3xl sm:text-4xl font-extrabold text-[#0284c7] tracking-tight">
              100%
            </div>
            <div className="text-xs sm:text-sm font-semibold text-muted-foreground mt-1">
              Offline-first
            </div>
          </div>

          {/* Metric 4 */}
          <div className="px-4">
            <div className="text-3xl sm:text-4xl font-extrabold text-[#d97706] tracking-tight">
              Two-Pass
            </div>
            <div className="text-xs sm:text-sm font-semibold text-muted-foreground mt-1">
              Video alignment
            </div>
          </div>
        </motion.div>
      </section>

      {/* 5. FEATURES SECTION: "One studio. More possibilities." */}
      <section id="features" className="relative z-10 py-16 px-6 max-w-6xl mx-auto">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <h2 className="text-3xl sm:text-4xl font-extrabold text-foreground tracking-tight">
            One studio. More possibilities.
          </h2>
          <p className="text-sm sm:text-base text-muted-foreground mt-2 font-normal">
            From everyday conversations to accessible video.
          </p>
        </div>

        {/* 6 Pastel Feature Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {/* Card 1: Text & Punjabi Studio */}
          <div
            onClick={() => navigate('/translate')}
            className="group rounded-2xl bg-[#fff1f2] dark:bg-rose-950/20 border border-rose-200/70 dark:border-rose-900/40 p-6 flex flex-col justify-between min-h-[170px] shadow-2xs hover:shadow-soft hover:-translate-y-1 transition-all duration-200 cursor-pointer"
          >
            <div>
              <div className="size-11 rounded-xl bg-card/80 dark:bg-rose-900/40 flex items-center justify-center text-rose mb-4 shadow-2xs">
                <MessageSquare className="w-5 h-5 text-[#f43f5e]" />
              </div>
              <h3 className="text-base font-bold text-foreground group-hover:text-primary transition-colors">
                Text &amp; Punjabi Studio
              </h3>
              <p className="text-xs sm:text-sm text-muted-foreground mt-1.5 leading-relaxed">
                Translate across languages, scripts and tones.
              </p>
            </div>
            <div className="flex justify-end pt-3">
              <span className="text-[#f43f5e] font-bold text-base transition-transform group-hover:translate-x-1">
                →
              </span>
            </div>
          </div>

          {/* Card 2: Video Captioning */}
          <div
            onClick={() => navigate('/video')}
            className="group rounded-2xl bg-[#ecfdf5] dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/40 p-6 flex flex-col justify-between min-h-[170px] shadow-2xs hover:shadow-soft hover:-translate-y-1 transition-all duration-200 cursor-pointer"
          >
            <div>
              <div className="size-11 rounded-xl bg-card/80 dark:bg-emerald-900/40 flex items-center justify-center text-teal-600 mb-4 shadow-2xs">
                <Video className="w-5 h-5 text-[#0d9488]" />
              </div>
              <h3 className="text-base font-bold text-foreground group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors">
                Video Captioning
              </h3>
              <p className="text-xs sm:text-sm text-muted-foreground mt-1.5 leading-relaxed">
                Clear captions. Better accessibility.
              </p>
            </div>
            <div className="flex justify-end pt-3">
              <span className="text-[#0d9488] font-bold text-base transition-transform group-hover:translate-x-1">
                →
              </span>
            </div>
          </div>

          {/* Card 3: Voice Translation */}
          <div
            onClick={() => navigate('/translate')}
            className="group rounded-2xl bg-[#fffbeb] dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-900/40 p-6 flex flex-col justify-between min-h-[170px] shadow-2xs hover:shadow-soft hover:-translate-y-1 transition-all duration-200 cursor-pointer"
          >
            <div>
              <div className="size-11 rounded-xl bg-card/80 dark:bg-amber-900/40 flex items-center justify-center text-amber-600 mb-4 shadow-2xs">
                <Mic className="w-5 h-5 text-[#d97706]" />
              </div>
              <h3 className="text-base font-bold text-foreground group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors">
                Voice Translation
              </h3>
              <p className="text-xs sm:text-sm text-muted-foreground mt-1.5 leading-relaxed">
                Speak naturally. Connect instantly.
              </p>
            </div>
            <div className="flex justify-end pt-3">
              <span className="text-[#d97706] font-bold text-base transition-transform group-hover:translate-x-1">
                →
              </span>
            </div>
          </div>

          {/* Card 4: Offline & Private */}
          <div className="group rounded-2xl bg-[#f0f9ff] dark:bg-sky-950/20 border border-sky-200/70 dark:border-sky-900/40 p-6 flex flex-col justify-between min-h-[170px] shadow-2xs hover:shadow-soft hover:-translate-y-1 transition-all duration-200">
            <div>
              <div className="size-11 rounded-xl bg-card/80 dark:bg-sky-900/40 flex items-center justify-center text-sky-600 mb-4 shadow-2xs">
                <ShieldCheck className="w-5 h-5 text-[#0284c7]" />
              </div>
              <h3 className="text-base font-bold text-foreground group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">
                Offline &amp; Private
              </h3>
              <p className="text-xs sm:text-sm text-muted-foreground mt-1.5 leading-relaxed">
                Your words stay on your device.
              </p>
            </div>
            <div className="flex justify-end pt-3">
              <span className="text-[#0284c7] font-bold text-base transition-transform group-hover:translate-x-1">
                →
              </span>
            </div>
          </div>

          {/* Card 5: Document Studio */}
          <div
            onClick={() => navigate('/translate')}
            className="group rounded-2xl bg-[#fff1f2] dark:bg-rose-950/20 border border-rose-200/70 dark:border-rose-900/40 p-6 flex flex-col justify-between min-h-[170px] shadow-2xs hover:shadow-soft hover:-translate-y-1 transition-all duration-200 cursor-pointer"
          >
            <div>
              <div className="size-11 rounded-xl bg-card/80 dark:bg-rose-900/40 flex items-center justify-center text-rose mb-4 shadow-2xs">
                <FileText className="w-5 h-5 text-[#f43f5e]" />
              </div>
              <h3 className="text-base font-bold text-foreground group-hover:text-primary transition-colors">
                Document Studio
              </h3>
              <p className="text-xs sm:text-sm text-muted-foreground mt-1.5 leading-relaxed">
                Translate PDF, DOCX and TXT files.
              </p>
            </div>
            <div className="flex justify-end pt-3">
              <span className="text-[#f43f5e] font-bold text-base transition-transform group-hover:translate-x-1">
                →
              </span>
            </div>
          </div>

          {/* Card 6: Model Lab */}
          <div
            onClick={() => navigate('/models')}
            className="group rounded-2xl bg-[#f0f9ff] dark:bg-blue-950/20 border border-blue-200/70 dark:border-blue-900/40 p-6 flex flex-col justify-between min-h-[170px] shadow-2xs hover:shadow-soft hover:-translate-y-1 transition-all duration-200 cursor-pointer"
          >
            <div>
              <div className="size-11 rounded-xl bg-card/80 dark:bg-blue-900/40 flex items-center justify-center text-blue-600 mb-4 shadow-2xs">
                <FlaskConical className="w-5 h-5 text-[#2563eb]" />
              </div>
              <h3 className="text-base font-bold text-foreground group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                Model Lab
              </h3>
              <p className="text-xs sm:text-sm text-muted-foreground mt-1.5 leading-relaxed">
                Compare, evaluate and fine-tune.
              </p>
            </div>
            <div className="flex justify-end pt-3">
              <span className="text-[#2563eb] font-bold text-base transition-transform group-hover:translate-x-1">
                →
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 6. BOTTOM CTA BANNER: "Make yourself understood." */}
      <section className="relative z-10 py-8 px-6 max-w-6xl mx-auto">
        <div className="rounded-3xl bg-[#d1fae5]/70 dark:bg-emerald-950/40 border border-teal-200/70 dark:border-teal-800/50 p-8 sm:p-12 relative overflow-hidden flex flex-col md:flex-row items-center justify-between gap-6 shadow-sm">
          {/* Left Text */}
          <div className="text-center md:text-left z-10">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
              Make yourself understood.
            </h2>
            <p className="text-sm sm:text-base text-muted-foreground mt-1.5 font-normal">
              Different languages. A more connected world.
            </p>
          </div>

          {/* Center CTA Button */}
          <div className="z-10">
            <button
              onClick={() => navigate('/translate')}
              className="px-7 py-3 rounded-full bg-gradient-primary hover:shadow-glow text-primary-foreground font-bold text-sm shadow-soft transition-all flex items-center gap-2 cursor-pointer active:scale-95"
            >
              <span>Launch Studio</span>
              <span className="text-base leading-none">→</span>
            </button>
          </div>

          {/* Right Original Branded Artwork & Festive Confetti */}
          <div className="relative flex items-center justify-center shrink-0">
            {/* Confetti dashes */}
            <svg
              className="absolute -left-6 -top-3 w-5 h-5 text-amber-400"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
            >
              <path d="M4 14 L10 10" />
            </svg>
            <svg
              className="absolute -right-4 -top-2 w-5 h-5 text-teal-400"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
            >
              <path d="M4 6 C8 6 12 10 16 10" />
            </svg>
            <svg
              className="absolute -left-4 -bottom-2 w-5 h-5 text-[#f43f5e]"
              viewBox="0 0 20 20"
              fill="none"
              stroke="#f43f5e"
              strokeWidth="2.5"
              strokeLinecap="round"
            >
              <path d="M4 16 L10 12" />
            </svg>

            {/* Branded Graphic */}
            <AppLogo size="large" />
          </div>
        </div>
      </section>

      {/* 7. FOOTER */}
      <footer className="relative z-10 border-t border-border/70 py-8 px-6 max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-medium text-muted-foreground">
        {/* Brand */}
        <div className="flex items-center gap-2.5">
          <AppLogo size="small" />
          <span className="font-bold text-sm text-foreground">
            LinguaBridge
          </span>
        </div>

        {/* Links */}
        <div className="flex items-center gap-4 text-muted-foreground font-medium">
          <button
            onClick={() => navigate('/translate')}
            className="hover:text-foreground transition-colors cursor-pointer"
          >
            Translation
          </button>
          <span>•</span>
          <button
            onClick={() => navigate('/translate')}
            className="hover:text-foreground transition-colors cursor-pointer"
          >
            Voice
          </button>
          <span>•</span>
          <button
            onClick={() => navigate('/video')}
            className="hover:text-foreground transition-colors cursor-pointer"
          >
            Video
          </button>
        </div>
      </footer>
    </div>
  );
}
