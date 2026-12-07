import type { LiveSignCandidate } from '@/store/useSignStore';

export const DEFAULT_SMOOTHING_WINDOW = 5;
export const DEFAULT_HOLD_MS = 500;
export const DEFAULT_PAUSE_MS = 800;

export interface TranscriptStepInput {
  label: string;
  confidence: number;
  hasHands: boolean;
  timestampMs: number;
  confidenceThreshold: number;
}

export interface TranscriptStepOutput {
  liveCandidate: LiveSignCandidate | null;
  committedLabel: string | null;
  pauseTriggered: boolean;
}

export interface TranscriptBuilderConfig {
  smoothingWindow?: number;
  minVotes?: number;
  holdMs?: number;
  pauseMs?: number;
}

interface PredictionSample {
  label: string;
  confidence: number;
}

function isNoneLabel(label: string): boolean {
  const normalized = label.trim().toUpperCase();
  return normalized === '' || normalized === 'NONE';
}

/**
 * Pure stateful smoothing & commit engine converting noisy frame predictions
 * into stable sign commits and word-boundary pause events.
 */
export class TranscriptBuilder {
  readonly smoothingWindow: number;
  readonly minVotes: number;
  readonly holdMs: number;
  readonly pauseMs: number;

  private recent: PredictionSample[] = [];
  private holdLabel: string | null = null;
  private holdStartMs: number | null = null;
  private lastCommittedLabel: string | null = null;
  private idleSinceMs: number | null = null;
  private pauseEmittedForIdle = false;

  constructor(config: TranscriptBuilderConfig = {}) {
    this.smoothingWindow = config.smoothingWindow ?? DEFAULT_SMOOTHING_WINDOW;
    this.minVotes = config.minVotes ?? Math.ceil(this.smoothingWindow / 2);
    this.holdMs = config.holdMs ?? DEFAULT_HOLD_MS;
    this.pauseMs = config.pauseMs ?? DEFAULT_PAUSE_MS;
  }

  reset(): void {
    this.recent = [];
    this.holdLabel = null;
    this.holdStartMs = null;
    this.lastCommittedLabel = null;
    this.idleSinceMs = null;
    this.pauseEmittedForIdle = false;
  }

  step(input: TranscriptStepInput): TranscriptStepOutput {
    const { label, confidence, hasHands, timestampMs, confidenceThreshold } = input;

    // Case 1: No hands detected in frame
    if (!hasHands) {
      this.recent = [];
      this.holdLabel = null;
      this.holdStartMs = null;

      if (this.idleSinceMs === null) {
        this.idleSinceMs = timestampMs;
        this.pauseEmittedForIdle = false;
      }

      const idleElapsed = timestampMs - this.idleSinceMs;
      let pauseTriggered = false;
      if (idleElapsed >= this.pauseMs) {
        this.lastCommittedLabel = null;
        if (!this.pauseEmittedForIdle) {
          this.pauseEmittedForIdle = true;
          pauseTriggered = true;
        }
      }

      return {
        liveCandidate: null,
        committedLabel: null,
        pauseTriggered,
      };
    }

    // Hands are present: push into smoothing window
    this.recent.push({ label, confidence });
    if (this.recent.length > this.smoothingWindow) {
      this.recent.shift();
    }

    // Compute majority vote across recent predictions
    const stats = new Map<string, { count: number; confSum: number }>();
    for (const item of this.recent) {
      const cur = stats.get(item.label) ?? { count: 0, confSum: 0 };
      cur.count += 1;
      cur.confSum += item.confidence;
      stats.set(item.label, cur);
    }

    let winnerLabel = '';
    let winnerCount = 0;
    let winnerConfSum = 0;
    for (const [key, entry] of stats.entries()) {
      if (entry.count > winnerCount) {
        winnerLabel = key;
        winnerCount = entry.count;
        winnerConfSum = entry.confSum;
      }
    }

    const avgConfidence = winnerCount > 0 ? winnerConfSum / winnerCount : 0;

    // Check if majority reached
    if (winnerCount < this.minVotes) {
      return {
        liveCandidate: null,
        committedLabel: null,
        pauseTriggered: false,
      };
    }

    // Case 2: NONE class is always ignored; sustained NONE acts like hands-down pause
    if (isNoneLabel(winnerLabel)) {
      this.holdLabel = null;
      this.holdStartMs = null;

      if (this.idleSinceMs === null) {
        this.idleSinceMs = timestampMs;
        this.pauseEmittedForIdle = false;
      }

      const idleElapsed = timestampMs - this.idleSinceMs;
      let pauseTriggered = false;
      if (idleElapsed >= this.pauseMs) {
        this.lastCommittedLabel = null;
        if (!this.pauseEmittedForIdle) {
          this.pauseEmittedForIdle = true;
          pauseTriggered = true;
        }
      }

      return {
        liveCandidate: null,
        committedLabel: null,
        pauseTriggered,
      };
    }

    // Active non-NONE sign detected -> reset idle/pause clock
    this.idleSinceMs = null;
    this.pauseEmittedForIdle = false;

    // Case 3: Low confidence is ignored
    if (avgConfidence < confidenceThreshold) {
      this.holdLabel = null;
      this.holdStartMs = null;
      return {
        liveCandidate: null,
        committedLabel: null,
        pauseTriggered: false,
      };
    }

    // Case 4: Hold duration check
    if (this.holdLabel !== winnerLabel) {
      this.holdLabel = winnerLabel;
      this.holdStartMs = timestampMs;
    }

    const elapsed = this.holdStartMs !== null ? Math.max(0, timestampMs - this.holdStartMs) : 0;
    const holdProgress = this.holdMs > 0 ? Math.min(1, elapsed / this.holdMs) : 1;

    let committedLabel: string | null = null;
    if (elapsed >= this.holdMs && this.lastCommittedLabel !== winnerLabel) {
      committedLabel = winnerLabel;
      this.lastCommittedLabel = winnerLabel;
    }

    return {
      liveCandidate: {
        label: winnerLabel,
        confidence: avgConfidence,
        holdProgress,
        isCommitted: this.lastCommittedLabel === winnerLabel,
      },
      committedLabel,
      pauseTriggered: false,
    };
  }
}
