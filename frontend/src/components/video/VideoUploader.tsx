import { useRef, useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Upload, X, Film, Clock, HardDrive, Play, AlertTriangle, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

interface VideoUploaderProps {
  onFileSelected: (file: File) => void;
  videoUrl: string | null;
  videoName: string;
  videoSize: number;
  videoDuration: number;
  onRemove: () => void;
  maxDuration?: number;
  maxDurationLabel?: string;
  compact?: boolean;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export default function VideoUploader({
  onFileSelected,
  videoUrl,
  videoName,
  videoSize,
  videoDuration,
  onRemove,
  maxDuration,
  maxDurationLabel,
  compact = false,
}: VideoUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoPreviewRef = useRef<HTMLVideoElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [thumbnail, setThumbnail] = useState<string | null>(null);

  const handleFile = useCallback((file: File) => {
    const allowed = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-matroska', 'video/avi'];
    if (!allowed.some(t => file.type.startsWith('video/') || file.name.match(/\.(mp4|mov|webm|mkv|avi)$/i))) {
      toast.error('Unsupported format. Please upload MP4, MOV, WebM, MKV, or AVI.');
      return;
    }

    // Check duration if max set
    if (maxDuration) {
      const tempVideo = document.createElement('video');
      tempVideo.preload = 'metadata';
      tempVideo.onloadedmetadata = () => {
        URL.revokeObjectURL(tempVideo.src);
        if (tempVideo.duration > maxDuration) {
          toast.error(`Video is ${formatDuration(tempVideo.duration)} long. Maximum allowed: ${formatDuration(maxDuration)}.`, {
            duration: 5000,
            icon: <AlertTriangle className="w-5 h-5 text-amber-400" />,
          });
          return;
        }
        onFileSelected(file);
      };
      tempVideo.src = URL.createObjectURL(file);
    } else {
      onFileSelected(file);
    }
  }, [maxDuration, onFileSelected]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  // Generate thumbnail when video loads
  const handleVideoLoad = useCallback(() => {
    const video = videoPreviewRef.current;
    if (!video) return;
    video.currentTime = 1;
    video.onseeked = () => {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0);
        setThumbnail(canvas.toDataURL('image/jpeg'));
      }
    };
  }, []);

  if (videoUrl) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        className="animate-rise overflow-hidden rounded-3xl bg-card shadow-soft border border-border/70"
      >
        {/* Video Preview – only shown before processing starts */}
        {!compact && (
          <div className="relative bg-foreground">
            <video
              ref={videoPreviewRef}
              src={videoUrl}
              className="mx-auto max-h-[420px] w-full"
              onLoadedMetadata={handleVideoLoad}
              controls
              muted
            />
          </div>
        )}

        {/* File Info Bar */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3.5 text-sm bg-card">
          <div className="flex items-center gap-2 text-foreground font-semibold min-w-0">
            <Film className="size-4 text-primary shrink-0" />
            <span className="truncate max-w-[240px]">{videoName}</span>
          </div>
          {videoSize > 0 && (
            <div className="flex items-center gap-1.5 text-muted-foreground text-xs">
              <HardDrive className="size-3.5" />
              <span>{formatFileSize(videoSize)}</span>
            </div>
          )}
          {videoDuration > 0 && (
            <div className="flex items-center gap-1.5 text-muted-foreground text-xs">
              <Clock className="size-3.5 text-primary" />
              <span>{formatDuration(videoDuration)}</span>
            </div>
          )}
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex cursor-pointer items-center gap-1.5 rounded-full bg-muted px-4 py-2 font-semibold text-xs transition hover:bg-accent hover:text-accent-foreground"
            >
              <RefreshCw className="size-3.5" />
              Replace Video
            </button>
            <button
              onClick={onRemove}
              className="grid size-8 place-items-center rounded-full hover:bg-rose-soft hover:text-rose text-muted-foreground transition cursor-pointer"
              title="Remove"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="video/*"
          className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
        />
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <div
        onClick={() => fileInputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={cn(
          'animate-rise group grid cursor-pointer place-items-center rounded-3xl border-2 border-dashed bg-card px-6 py-16 text-center shadow-soft transition',
          isDragging
            ? 'border-primary bg-accent/40 shadow-glow'
            : 'border-primary/30 hover:border-primary hover:bg-accent/20'
        )}
      >
        <div className="grid size-20 place-items-center rounded-3xl bg-gradient-primary text-primary-foreground shadow-glow transition-transform group-hover:-translate-y-1.5 group-hover:rotate-3">
          <Upload className="size-9" />
        </div>

        <p className="mt-5 text-2xl font-bold text-foreground font-sans">
          Upload a video
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          Drag & drop your video here, or click to browse files
        </p>

        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {['MP4', 'WebM', 'MOV', 'MKV', 'AVI'].map((f, i) => (
            <span
              key={f}
              className={cn(
                'rounded-full px-3 py-1 text-xs font-bold',
                [
                  'bg-rose-soft text-rose',
                  'bg-sun-soft text-primary',
                  'bg-mint-soft text-mint',
                  'bg-sky-soft text-sky',
                  'bg-violet-soft text-violet',
                ][i]
              )}
            >
              {f}
            </span>
          ))}
        </div>

        {maxDuration && maxDurationLabel && (
          <div className="mt-4 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-sun-soft text-primary border border-primary/20">
            <Clock className="w-3.5 h-3.5" />
            <span className="text-xs font-semibold">{maxDurationLabel}</span>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="video/*"
          className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
        />
      </div>
    </motion.div>
  );
}
