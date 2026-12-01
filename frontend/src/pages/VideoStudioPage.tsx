import { motion, AnimatePresence } from 'framer-motion';
import { Captions, Hand } from 'lucide-react';
import { useVideoStore } from '@/store/useVideoStore';
import VideoCaptioning from '@/components/video/VideoCaptioning';
import { PageHeader, Segmented } from '@/components/common/ui';
import type { VideoMode } from '@/types';

const UPCOMING = [
  { title: 'A human-like 3D avatar', body: 'Realistic body and arm movement with articulated fingers.' },
  { title: 'ISL, ASL and BSL', body: 'Full grammar for each language, including facial cues.' },
  { title: 'Synced to your video', body: 'The avatar signs beside the video as it plays.' },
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
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Video Studio"
        description="Upload a video to get accurate captions and translated subtitles."
      >
        <Segmented
          label="Video mode"
          value={store.mode}
          onChange={handleModeChange}
          options={[
            { value: 'captioning', label: 'Captions', icon: Captions },
            { value: 'sign-language', label: 'Sign language', icon: Hand },
          ]}
        />
      </PageHeader>

      <AnimatePresence mode="wait">
        {store.mode === 'captioning' ? (
          <motion.div
            key="captioning"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <VideoCaptioning />
          </motion.div>
        ) : (
          <motion.section
            key="sign-language"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden panel md:grid md:min-h-[clamp(360px,calc(100dvh-17rem),600px)] md:grid-cols-[1.2fr_1fr]"
          >
            <div className="flex flex-col items-start justify-center p-6 sm:p-12">
              <Hand className="size-12 text-primary" strokeWidth={1.75} />
              <h2 className="mt-6 text-4xl font-extrabold leading-none tracking-tight text-foreground sm:text-5xl">
                Sign language is on the way
              </h2>
              <p className="mt-4 max-w-[48ch] text-lg leading-snug text-muted-foreground">
                We are building speech-to-sign translation with a realistic Indian 3D avatar. Until it is ready,
                captions are the best way to make a video accessible.
              </p>
              <button
                onClick={() => handleModeChange('captioning')}
                className="mt-8 cursor-pointer rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-[filter,transform] hover:brightness-110 active:scale-[0.98]"
              >
                Caption a video
              </button>
            </div>
            <ul className="flex flex-col justify-center gap-7 bg-frame p-6 text-frame-foreground sm:p-10">
              {UPCOMING.map(({ title, body }) => (
                <li key={title}>
                  <h3 className="text-xl font-bold">{title}</h3>
                  <p className="mt-0.5 text-base leading-snug">{body}</p>
                </li>
              ))}
            </ul>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
