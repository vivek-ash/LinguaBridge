import { create } from 'zustand';
import type { SignLanguageCode } from '@/features/sign/classifier';

export interface LiveSignCandidate {
  label: string;
  confidence: number;
  holdProgress: number;
  isCommitted: boolean;
}

export const DEFAULT_CONFIDENCE_THRESHOLD = 0.65;

export function isSingleLetterSign(label: string): boolean {
  return /^[A-Za-z]$/.test(label.trim());
}

export function formatSignToken(label: string): string {
  const trimmed = label.trim();
  if (!trimmed) return '';
  if (isSingleLetterSign(trimmed)) {
    return trimmed.toUpperCase();
  }
  return trimmed.replace(/_/g, ' ').toLowerCase();
}

interface SignState {
  language: SignLanguageCode;
  transcript: string;
  undoStack: string[];
  lastTokenWasWord: boolean;
  liveCandidate: LiveSignCandidate | null;
  confidenceThreshold: number;
  mirror: boolean;
  pauseSeq: number;
  setLanguage: (lang: SignLanguageCode) => void;
  setTranscript: (text: string) => void;
  commitToken: (rawLabel: string) => void;
  addPauseSpace: () => void;
  recordPause: () => void;
  undoLast: () => void;
  clearTranscript: () => void;
  setLiveCandidate: (candidate: LiveSignCandidate | null) => void;
  setConfidenceThreshold: (threshold: number) => void;
  setMirror: (mirror: boolean) => void;
}

export const useSignStore = create<SignState>((set, get) => ({
  language: 'asl',
  transcript: '',
  undoStack: [],
  lastTokenWasWord: false,
  liveCandidate: null,
  confidenceThreshold: DEFAULT_CONFIDENCE_THRESHOLD,
  mirror: false,
  pauseSeq: 0,

  setLanguage: (language) => set({ language, liveCandidate: null }),

  setTranscript: (text) =>
    set({
      transcript: text,
      undoStack: [],
      lastTokenWasWord: text.endsWith(' '),
    }),

  commitToken: (rawLabel) => {
    const token = formatSignToken(rawLabel);
    if (!token || token === 'none') return;

    const { transcript, undoStack, lastTokenWasWord } = get();
    const isLetter = isSingleLetterSign(token);

    let nextTranscript: string;
    if (isLetter) {
      if (transcript.length === 0 || transcript.endsWith(' ')) {
        nextTranscript = transcript + token;
      } else if (lastTokenWasWord) {
        nextTranscript = `${transcript} ${token}`;
      } else {
        nextTranscript = transcript + token;
      }
    } else {
      const prefix = transcript.length === 0 || transcript.endsWith(' ') ? '' : ' ';
      nextTranscript = `${transcript}${prefix}${token} `;
    }

    set({
      transcript: nextTranscript,
      undoStack: [...undoStack.slice(-49), transcript],
      lastTokenWasWord: !isLetter,
    });
  },

  addPauseSpace: () => {
    const { transcript, pauseSeq } = get();
    if (transcript.length === 0) return;
    if (transcript.endsWith(' ')) {
      set({ pauseSeq: pauseSeq + 1 });
      return;
    }
    set({
      transcript: `${transcript} `,
      lastTokenWasWord: false,
      pauseSeq: pauseSeq + 1,
    });
  },

  recordPause: () => {
    const { transcript, pauseSeq } = get();
    if (!transcript.trim()) return;
    if (!transcript.endsWith(' ')) {
      set({
        transcript: `${transcript} `,
        lastTokenWasWord: false,
        pauseSeq: pauseSeq + 1,
      });
      return;
    }
    set({ pauseSeq: pauseSeq + 1 });
  },

  undoLast: () => {
    const { undoStack, transcript } = get();
    if (undoStack.length > 0) {
      const prev = undoStack[undoStack.length - 1];
      set({
        transcript: prev,
        undoStack: undoStack.slice(0, -1),
        lastTokenWasWord: prev.endsWith(' '),
      });
      return;
    }

    if (!transcript) return;
    const trimmed = transcript.replace(/\S+\s*$/, '');
    set({
      transcript: trimmed,
      lastTokenWasWord: trimmed.endsWith(' '),
    });
  },

  clearTranscript: () =>
    set({
      transcript: '',
      undoStack: [],
      lastTokenWasWord: false,
    }),

  setLiveCandidate: (liveCandidate) => set({ liveCandidate }),

  setConfidenceThreshold: (confidenceThreshold) =>
    set({
      confidenceThreshold: Math.min(0.95, Math.max(0.3, confidenceThreshold)),
    }),

  setMirror: (mirror) => set({ mirror }),
}));
