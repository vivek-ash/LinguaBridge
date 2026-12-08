import { useState } from 'react';
import { Undo2, Trash2, Copy, Check, SlidersHorizontal, ChevronDown, Hand } from 'lucide-react';
import { toast } from 'sonner';
import { Tip } from '@/components/common/Tip';
import { copyToClipboard, cn } from '@/lib/utils';
import { formatSignToken, useSignStore } from '@/store/useSignStore';

interface TranscriptPanelProps {
  isCameraLive: boolean;
}

export function TranscriptPanel({ isCameraLive }: TranscriptPanelProps) {
  const transcript = useSignStore((s) => s.transcript);
  const liveCandidate = useSignStore((s) => s.liveCandidate);
  const confidenceThreshold = useSignStore((s) => s.confidenceThreshold);
  const setTranscript = useSignStore((s) => s.setTranscript);
  const undoLast = useSignStore((s) => s.undoLast);
  const clearTranscript = useSignStore((s) => s.clearTranscript);
  const setConfidenceThreshold = useSignStore((s) => s.setConfidenceThreshold);

  const [copied, setCopied] = useState(false);
  const [sensitivityOpen, setSensitivityOpen] = useState(false);

  const hasText = transcript.length > 0;
  const trimmedText = transcript.trim();
  const wordCount = trimmedText ? trimmedText.split(/\s+/).length : 0;

  const handleCopy = async () => {
    if (!trimmedText) return;
    try {
      await copyToClipboard(trimmedText);
      setCopied(true);
      toast.success('Transcript copied to clipboard');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Could not copy transcript');
    }
  };

  const iconButton =
    'grid size-10 shrink-0 cursor-pointer place-items-center rounded-full opacity-80 transition-[background-color,opacity,transform] hover:bg-foreground/10 hover:opacity-100 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:opacity-35';

  const confidencePct = liveCandidate ? Math.round(liveCandidate.confidence * 100) : 0;

  return (
    <div className="flex min-h-[340px] flex-col panel md:min-h-[clamp(340px,calc(100dvh-28rem),520px)]">
      {/* Header bar: live candidate chip (primary) + compact Translator-style icon buttons */}
      <div className="flex min-h-16 flex-wrap items-center justify-between gap-2 px-4 sm:px-5">
        {/* Live candidate chip */}
        {liveCandidate ? (
          <div
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-2.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-semibold text-accent-foreground"
          >
            <Hand className="size-3.5 shrink-0 text-primary" />
            <span className="max-w-[14ch] truncate font-bold text-foreground">
              {formatSignToken(liveCandidate.label)}
            </span>
            <div className="flex items-center gap-1.5">
              <div
                className="h-1.5 w-14 overflow-hidden rounded-full bg-foreground/15"
                aria-hidden
              >
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-150"
                  style={{ width: `${Math.min(100, Math.max(0, confidencePct))}%` }}
                />
              </div>
              <span className="tabular-nums text-[11px] font-semibold text-primary">
                {confidencePct}%
              </span>
            </div>
          </div>
        ) : (
          <span className="inline-flex items-center gap-2 rounded-full bg-muted px-3.5 py-1.5 text-xs font-semibold text-muted-foreground">
            <Hand className="size-3.5 shrink-0 text-primary" />
            <span>{isCameraLive ? 'Waiting for sign' : 'English transcript'}</span>
          </span>
        )}

        {/* Undo / Clear / Copy icon buttons matching TranslatorPage */}
        <div className="flex items-center">
          <Tip label="Undo last">
            <button
              type="button"
              onClick={undoLast}
              disabled={!hasText}
              className={iconButton}
              aria-label="Undo last"
            >
              <Undo2 className="size-4.5" />
            </button>
          </Tip>

          <Tip label="Clear">
            <button
              type="button"
              onClick={clearTranscript}
              disabled={!hasText}
              className={iconButton}
              aria-label="Clear"
            >
              <Trash2 className="size-4.5" />
            </button>
          </Tip>

          <Tip label={copied ? 'Copied!' : 'Copy'}>
            <button
              type="button"
              onClick={() => void handleCopy()}
              disabled={!trimmedText}
              className={iconButton}
              aria-label="Copy"
            >
              {copied ? (
                <Check className="size-4.5 animate-in zoom-in-50" />
              ) : (
                <Copy className="size-4.5" />
              )}
            </button>
          </Tip>
        </div>
      </div>

      {/* Editable English transcript — large Translator input typography */}
      <textarea
        value={transcript}
        onChange={(e) => setTranscript(e.target.value)}
        placeholder="Signed words appear here, or type to edit..."
        aria-label="Recognised English transcript"
        aria-live="polite"
        className="w-full flex-1 resize-none bg-transparent px-5 py-3 text-2xl font-medium leading-snug text-foreground outline-none placeholder:text-muted-foreground sm:text-3xl sm:leading-snug"
      />

      {/* Collapsible sensitivity control + footer */}
      <div className="space-y-2 px-4 pb-4 pt-1 sm:px-5 sm:pb-5">
        <div>
          <button
            type="button"
            aria-expanded={sensitivityOpen}
            onClick={() => setSensitivityOpen((open) => !open)}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-muted px-3.5 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
          >
            <SlidersHorizontal className="size-3.5 text-primary" />
            <span>Sensitivity</span>
            <span className="tabular-nums font-bold text-foreground">
              {Math.round(confidenceThreshold * 100)}%
            </span>
            <ChevronDown
              className={cn(
                'size-3.5 transition-transform duration-200',
                sensitivityOpen && 'rotate-180'
              )}
            />
          </button>

          {sensitivityOpen && (
            <div className="mt-2 rounded-2xl bg-muted/60 p-3.5 text-foreground">
              <div className="flex items-baseline justify-between text-xs font-semibold">
                <label htmlFor="sign-sensitivity-slider" className="text-foreground">
                  Confidence threshold
                </label>
                <span className="tabular-nums text-muted-foreground">
                  {Math.round(confidenceThreshold * 100)}%
                </span>
              </div>
              <input
                id="sign-sensitivity-slider"
                type="range"
                min={0.35}
                max={0.95}
                step={0.05}
                value={confidenceThreshold}
                onChange={(e) => setConfidenceThreshold(parseFloat(e.target.value))}
                className="mt-2 w-full cursor-pointer accent-primary"
              />
              <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
                <span>More sensitive</span>
                <span>Stricter</span>
              </div>
            </div>
          )}
        </div>

        <div className="flex min-h-6 items-center justify-between gap-3 text-xs text-muted-foreground">
          <span className="tabular-nums">
            {wordCount} {wordCount === 1 ? 'word' : 'words'} • {transcript.length} chars
          </span>
          <span className="hidden sm:inline">Pause hands (~0.8s) to end word</span>
        </div>
      </div>
    </div>
  );
}
