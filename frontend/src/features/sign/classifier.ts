export type SignLanguageCode = 'asl' | 'isl' | 'bsl';

export interface SignPredictionItem {
  label: string;
  confidence: number;
}

export interface SignPrediction {
  label: string;
  confidence: number;
  top3: SignPredictionItem[];
}

export interface SignClassifier {
  load(lang: SignLanguageCode): Promise<void>;
  predict(window: Float32Array, windowSize?: number): Promise<SignPrediction>;
  dispose?: () => void;
}

export function isMockModeEnabled(): boolean {
  if (!import.meta.env.DEV) return false;
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('mock') === '1';
}

/**
 * Loads the dev-only mock classifier strictly when `import.meta.env.DEV` is true
 * and `?mock=1` is present in the URL. Vite dead-code-eliminates this branch in production.
 */
export async function createSignClassifier(): Promise<SignClassifier | null> {
  if (!import.meta.env.DEV) return null;
  if (!isMockModeEnabled()) return null;
  const mod = await import('./devMockClassifier');
  return new mod.DevMockClassifier();
}
