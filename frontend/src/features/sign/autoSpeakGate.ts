export interface AutoSpeakCheckInput {
  enabled: boolean;
  transcript: string;
  targetLang: string;
  isCurrentlySpeaking: boolean;
}

export type AutoSpeakDecision =
  | { shouldSpeak: true; textToSpeak: string; normalizedFullText: string }
  | {
      shouldSpeak: false;
      reason: 'disabled' | 'empty' | 'already-speaking' | 'in-flight' | 'already-spoken';
    };

function normalizeTranscript(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

/**
 * Pure gating state machine for auto-speak output.
 * Guarantees newly committed text is spoken at most once and never overlaps active speech.
 */
export class AutoSpeakGate {
  private lastSpokenText = '';
  private lastSpokenLang = '';
  private inFlight = false;

  /** Marks current transcript as baseline (e.g. when toggling Auto-speak on) so stale text isn't spoken. */
  syncBaseline(transcript: string, targetLang: string): void {
    this.lastSpokenText = normalizeTranscript(transcript);
    this.lastSpokenLang = targetLang;
    this.inFlight = false;
  }

  reset(): void {
    this.lastSpokenText = '';
    this.lastSpokenLang = '';
    this.inFlight = false;
  }

  setInFlight(value: boolean): void {
    this.inFlight = value;
  }

  evaluate(input: AutoSpeakCheckInput): AutoSpeakDecision {
    if (!input.enabled) {
      return { shouldSpeak: false, reason: 'disabled' };
    }

    const normalized = normalizeTranscript(input.transcript);
    if (!normalized) {
      this.lastSpokenText = '';
      return { shouldSpeak: false, reason: 'empty' };
    }

    if (this.inFlight) {
      return { shouldSpeak: false, reason: 'in-flight' };
    }

    if (input.isCurrentlySpeaking) {
      return { shouldSpeak: false, reason: 'already-speaking' };
    }

    if (normalized === this.lastSpokenText && input.targetLang === this.lastSpokenLang) {
      return { shouldSpeak: false, reason: 'already-spoken' };
    }

    // Extract newly appended suffix when continuing the same language session
    let textToSpeak = normalized;
    if (
      this.lastSpokenText &&
      input.targetLang === this.lastSpokenLang &&
      normalized.startsWith(this.lastSpokenText)
    ) {
      const suffix = normalized.slice(this.lastSpokenText.length).trim();
      if (!suffix) {
        return { shouldSpeak: false, reason: 'already-spoken' };
      }
      textToSpeak = suffix;
    }

    return {
      shouldSpeak: true,
      textToSpeak,
      normalizedFullText: normalized,
    };
  }

  markSpoken(normalizedFullText: string, targetLang: string): void {
    this.lastSpokenText = normalizeTranscript(normalizedFullText);
    this.lastSpokenLang = targetLang;
    this.inFlight = false;
  }
}
