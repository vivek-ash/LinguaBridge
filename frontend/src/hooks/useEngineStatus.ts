import { create } from 'zustand';
import { useEffect } from 'react';
import { getHealth } from '@/lib/api';

export type EngineState = 'checking' | 'online' | 'loading' | 'offline';

export interface EngineModels {
  nllb: boolean;
  whisper: boolean;
  fasttext: boolean;
}

interface EngineStore {
  state: EngineState;
  models: EngineModels | null;
}

const useStore = create<EngineStore>(() => ({ state: 'checking', models: null }));

const POLL_MS = 30_000;
let subscribers = 0;
let timer: ReturnType<typeof setInterval> | undefined;

async function check() {
  try {
    const data = await getHealth();
    // A static host answers unknown paths with index.html, so validate the shape.
    if (!data || typeof data !== 'object' || data.status !== 'healthy' || !data.models) throw new Error('not LinguaBridge');
    useStore.setState({ state: data.models.nllb ? 'online' : 'loading', models: data.models });
  } catch {
    useStore.setState({ state: 'offline', models: null });
  }
}

/** Shared poll of the backend health endpoint, active while something shows it. */
export function useEngineStatus() {
  useEffect(() => {
    if (subscribers++ === 0) {
      check();
      timer = setInterval(check, POLL_MS);
    }
    return () => {
      if (--subscribers === 0) clearInterval(timer);
    };
  }, []);
  return useStore();
}
