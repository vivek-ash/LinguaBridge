import { motion, AnimatePresence } from 'framer-motion';
import { Film, Hand, Sparkles, Clock, CheckCircle2, ArrowRight } from 'lucide-react';
import { useVideoStore } from '@/store/useVideoStore';
import VideoCaptioning from '@/components/video/VideoCaptioning';
import { cn } from '@/lib/utils';
import type { VideoMode } from '@/types';

const MODES: {
  id: VideoMode;
  label: string;
  icon: React.ReactNode;
  desc: string;
  badge?: string;
}[] = [
  {
    id: 'captioning',
    label: 'AI Video Captioning',
    icon: <Film className="w-4 h-4 text-teal-600 dark:text-teal-400" />,
    desc: 'Two-Pass High Accuracy AI Captioning & Translation',
  },
  {
    id: 'sign-language',
    label: 'Sign Language Translation',
    icon: <Hand className="w-4 h-4 text-amber-500" />,
    desc: '3D Human Avatar sign translation',
    badge: 'Available Soon in Future',
  },
];

export default function VideoStudioPage() {
  const store = useVideoStore();

  const handleModeChange = (mode: VideoMode) => {
    if (mode !== store.mode) {
      store.reset();
      store.setMode(mode);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-6xl mx-auto space-y-6"
    >
      {/* Header */}
      <div className="animate-rise space-y-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
            Video Studio
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground mt-1">
            Accurate captions, translated subtitles and video accessibility tools.
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="grid gap-4 md:grid-cols-2">
          {MODES.map((m) => {
            const isActive = store.mode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => handleModeChange(m.id)}
                className={cn(
                  'flex items-center gap-4 p-5 rounded-3xl text-left transition-all border cursor-pointer shadow-soft',
                  isActive
                    ? 'bg-card border-primary/50 ring-2 ring-primary text-foreground'
                    : 'bg-card/70 border-border/70 text-muted-foreground hover:bg-card hover:text-foreground opacity-90'
                )}
              >
                <div
                  className={cn(
                    'grid size-12 shrink-0 place-items-center rounded-2xl transition-colors',
                    isActive
                      ? 'bg-gradient-primary text-primary-foreground shadow-glow'
                      : 'bg-sun-soft text-primary'
                  )}
                >
                  {m.icon}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-base text-foreground">{m.label}</span>
                    {m.badge && (
                      <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-sun-soft text-primary border border-primary/20 uppercase tracking-wider">
                        {m.badge}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground font-normal mt-0.5">{m.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Area */}
      <AnimatePresence mode="wait">
        {store.mode === 'captioning' ? (
          <motion.div
            key="captioning"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.2 }}
          >
            <VideoCaptioning />
          </motion.div>
        ) : (
          <motion.div
            key="sign-language"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.2 }}
            className="rounded-3xl bg-card border border-border/70 p-10 text-center max-w-3xl mx-auto shadow-soft relative overflow-hidden my-6"
          >
            <div className="relative z-10 flex flex-col items-center">
              {/* Icon Badge */}
              <div className="size-20 rounded-3xl bg-sun-soft text-primary flex items-center justify-center mb-6 shadow-glow relative">
                <Hand className="size-10" />
                <motion.div
                  animate={{ scale: [1, 1.25, 1], opacity: [0.5, 1, 0.5] }}
                  transition={{ repeat: Infinity, duration: 3, ease: 'easeInOut' }}
                  className="absolute -top-1 -right-1"
                >
                  <Sparkles className="size-5 text-primary" />
                </motion.div>
              </div>

              {/* Status Pill */}
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-sun-soft text-primary border border-primary/20 text-xs font-semibold tracking-wide uppercase mb-4">
                <Clock className="size-3.5" />
                <span>To Be Available Soon</span>
              </div>

              {/* Title & Description */}
              <h2 className="text-2xl sm:text-3xl font-extrabold text-foreground mb-3">
                AI Video-to-Sign-Language Translation
              </h2>
              <p className="text-muted-foreground text-sm max-w-xl mx-auto leading-relaxed mb-8">
                Our next-generation sign language neural translation engine with an Indian 3D realistic avatar is currently in active development. It will provide continuous speech-to-sign interpretation for Indian Sign Language (ISL), American Sign Language (ASL), and British Sign Language (BSL).
              </p>

              {/* Upcoming Feature Highlights */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full mb-8 text-left">
                <div className="p-4 rounded-2xl bg-card border border-border/70 shadow-2xs">
                  <CheckCircle2 className="size-4 text-mint mb-2" />
                  <h4 className="text-xs font-semibold text-foreground mb-1">Human-Like 3D Avatar</h4>
                  <p className="text-[11px] text-muted-foreground">Realistic body, arm movements, and articulated fingers.</p>
                </div>
                <div className="p-4 rounded-2xl bg-card border border-border/70 shadow-2xs">
                  <CheckCircle2 className="size-4 text-mint mb-2" />
                  <h4 className="text-xs font-semibold text-foreground mb-1">ISL, ASL & BSL</h4>
                  <p className="text-[11px] text-muted-foreground">Full linguistic grammar and non-manual facial cues.</p>
                </div>
                <div className="p-4 rounded-2xl bg-card border border-border/70 shadow-2xs">
                  <CheckCircle2 className="size-4 text-mint mb-2" />
                  <h4 className="text-xs font-semibold text-foreground mb-1">Video Synchronization</h4>
                  <p className="text-[11px] text-muted-foreground">Real-time side-by-side video and avatar playback.</p>
                </div>
              </div>

              {/* Primary Action Button */}
              <button
                onClick={() => handleModeChange('captioning')}
                className="px-6 py-3.5 rounded-full bg-gradient-primary hover:shadow-glow text-primary-foreground font-semibold text-sm flex items-center gap-2 transition-all shadow-soft cursor-pointer active:scale-95"
              >
                <span>Use AI Video Captioning Now</span>
                <ArrowRight className="size-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
