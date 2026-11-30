import { Download, Copy, FileText, Subtitles, Languages } from 'lucide-react';
import { toast } from 'sonner';
import { exportVideoFile } from '@/lib/api';
import type { VideoSegment } from '@/types';

interface ExportPanelProps {
  jobId: string;
  segments: VideoSegment[];
  mode: 'captioning' | 'sign-language';
}

export default function ExportPanel({ jobId, segments, mode }: ExportPanelProps) {
  const downloadFile = async (format: string, filename: string) => {
    try {
      const blob = await exportVideoFile(jobId, format);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`Downloaded ${filename}`);
    } catch {
      toast.error('Download failed');
    }
  };

  const copyTranscript = () => {
    const text = segments.map(s => {
      const translated = s.translated_text || '';
      return `${s.text}${translated ? `\n→ ${translated}` : ''}`;
    }).join('\n\n');
    navigator.clipboard.writeText(text);
    toast.success('Transcript copied');
  };

  const buttons = [
    { label: 'SRT subtitles', icon: <Subtitles className="w-4 h-4" />, format: 'srt', file: `subtitles_${jobId.slice(0, 8)}.srt`, tone: 'bg-rose-soft text-rose' },
    { label: 'VTT for web', icon: <Subtitles className="w-4 h-4" />, format: 'vtt', file: `subtitles_${jobId.slice(0, 8)}.vtt`, tone: 'bg-sky-soft text-sky' },
    { label: 'Original text', icon: <FileText className="w-4 h-4" />, format: 'transcript', file: `transcript_${jobId.slice(0, 8)}.txt`, tone: 'bg-sun-soft text-primary' },
    ...(mode === 'captioning' ? [
      { label: 'Translated text', icon: <Languages className="w-4 h-4" />, format: 'translated_transcript', file: `translated_${jobId.slice(0, 8)}.txt`, tone: 'bg-mint-soft text-mint' },
    ] : [
      { label: 'Gloss signs', icon: <FileText className="w-4 h-4" />, format: 'gloss', file: `gloss_${jobId.slice(0, 8)}.txt`, tone: 'bg-sun-soft text-primary' },
    ]),
  ];

  return (
    <div className="rounded-3xl bg-card p-5 space-y-4 shadow-soft border border-border/70 h-fit">
      <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
        <Download className="w-5 h-5 text-primary" />
        Export subtitles
      </h3>
      <div className="grid gap-2.5">
        {buttons.map(btn => (
          <button
            key={btn.format}
            onClick={() => downloadFile(btn.format, btn.file)}
            className={`flex items-center justify-between rounded-2xl px-4 py-3 font-semibold text-xs sm:text-sm transition hover:-translate-y-0.5 cursor-pointer ${btn.tone}`}
          >
            <span className="flex items-center gap-2">
              {btn.icon}
              {btn.label}
            </span>
            <Download className="w-4 h-4 opacity-70" />
          </button>
        ))}
        <button
          onClick={copyTranscript}
          className="flex items-center justify-between rounded-2xl bg-muted px-4 py-3 font-semibold text-xs sm:text-sm text-foreground transition hover:-translate-y-0.5 cursor-pointer hover:bg-accent"
        >
          <span className="flex items-center gap-2">
            <Copy className="w-4 h-4 text-primary" />
            Copy all
          </span>
          <Copy className="w-4 h-4 opacity-70" />
        </button>
      </div>
    </div>
  );
}
