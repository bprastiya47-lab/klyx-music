import { readSafeStorage, writeSafeStorage } from '../../../utils/safeStorage';
import type { VoiceCommandLanguage } from './intentParser';
import type { LeoMemoryState, LeoTrackHint } from './leoMemory';
import type { LeoLocalSlmRequest, LeoLocalSlmResponse } from '../../../workers/leoLocalSlm.worker';

export interface LeoLocalModelStatus {
  downloaded: boolean;
  loading: boolean;
  progress: number;
  stage: string;
  device: 'webgpu' | 'wasm' | null;
  error: string | null;
}

const LOCAL_MODEL_FLAG_KEY = 'refourx_v13_leo_slm_downloaded_v1';

let slmWorker: Worker | null = null;
let requestCounter = 0;
let localModelState: LeoLocalModelStatus = {
  downloaded: readSafeStorage(LOCAL_MODEL_FLAG_KEY) === '1',
  loading: false,
  progress: readSafeStorage(LOCAL_MODEL_FLAG_KEY) === '1' ? 100 : 0,
  stage: '',
  device: null,
  error: null,
};

const modelListeners = new Set<(state: LeoLocalModelStatus) => void>();

function emitLocalModelState(patch: Partial<LeoLocalModelStatus>): void {
  localModelState = { ...localModelState, ...patch };
  for (const listener of modelListeners) {
    try { listener(localModelState); } catch { /* ignore */ }
  }
}

export function getLeoLocalModelState(): LeoLocalModelStatus {
  return localModelState;
}

export function subscribeLeoLocalModelState(
  listener: (state: LeoLocalModelStatus) => void
): () => void {
  modelListeners.add(listener);
  listener(localModelState);
  return () => { modelListeners.delete(listener); };
}

function ensureSlmWorker(): Worker {
  if (!slmWorker) {
    slmWorker = new Worker(new URL('../../../workers/leoLocalSlm.worker.ts', import.meta.url), {
      type: 'module',
    });
  }
  return slmWorker;
}

function sendWorkerRequest(
  payload: LeoLocalSlmRequest,
  timeoutMs = 180_000
): Promise<LeoLocalSlmResponse> {
  return new Promise((resolve, reject) => {
    const worker = ensureSlmWorker();
    const timer = setTimeout(() => {
      worker.removeEventListener('message', onMessage);
      reject(new Error('LEO_WORKER_TIMEOUT'));
    }, timeoutMs);

    const onMessage = (ev: MessageEvent<LeoLocalSlmResponse>) => {
      const msg = ev.data;
      if (!msg || msg.requestId !== payload.requestId) return;
      if (msg.type === 'progress') {
        emitLocalModelState({ loading: true, progress: msg.percent, stage: msg.stage, error: null });
        return;
      }
      clearTimeout(timer);
      worker.removeEventListener('message', onMessage);
      if (msg.type === 'error') reject(new Error(msg.message));
      else resolve(msg);
    };

    worker.addEventListener('message', onMessage);
    worker.postMessage(payload);
  });
}

export async function downloadLeoLocalModel(): Promise<boolean> {
  if (typeof Worker === 'undefined') {
    emitLocalModelState({ error: 'Web Worker tidak tersedia di perangkat ini.' });
    return false;
  }
  const requestId = `leo-slm-load-${++requestCounter}`;
  emitLocalModelState({ loading: true, progress: 2, stage: 'Menyiapkan otak generatif lokal Leo...', error: null });
  try {
    const res = await sendWorkerRequest({ type: 'load', requestId }, 300_000);
    if (res.type === 'ready') {
      writeSafeStorage(LOCAL_MODEL_FLAG_KEY, '1');
      emitLocalModelState({
        downloaded: true,
        loading: false,
        progress: 100,
        stage: `Siap (${res.device.toUpperCase()})`,
        device: res.device,
        error: null,
      });
      return true;
    }
    return false;
  } catch (err) {
    emitLocalModelState({
      loading: false,
      error: err instanceof Error ? err.message : 'Gagal mengunduh model on-device Leo.',
    });
    return false;
  }
}

export async function unloadLeoLocalModel(): Promise<void> {
  if (!slmWorker) return;
  try {
    await sendWorkerRequest({ type: 'unload', requestId: `leo-slm-unload-${++requestCounter}` }, 5_000);
  } catch { /* ignore */ }
  slmWorker.terminate();
  slmWorker = null;
}

export async function clearLeoLocalModelCache(): Promise<void> {
  await unloadLeoLocalModel();
  writeSafeStorage(LOCAL_MODEL_FLAG_KEY, '0');
  if (typeof caches !== 'undefined') {
    try {
      const names = await caches.keys();
      await Promise.all(
        names.filter((n) => /transformers|huggingface|onnx/i.test(n)).map((n) => caches.delete(n))
      );
    } catch { /* ignore */ }
  }
  emitLocalModelState({
    downloaded: false,
    loading: false,
    progress: 0,
    stage: '',
    device: null,
    error: null,
  });
}

export async function runOnDeviceSlm(
  prompt: string,
  memory: LeoMemoryState,
  currentTrack: LeoTrackHint | null | undefined,
  lang: VoiceCommandLanguage
): Promise<string> {
  const res = await sendWorkerRequest(
    {
      type: 'generate',
      requestId: `leo-slm-gen-${++requestCounter}`,
      prompt,
      personaStyle: memory.personaStyle,
      nickname: memory.nickname,
      activeTrackTitle: currentTrack?.title ?? memory.activeEntities.lastTrackTitle ?? null,
      activeTrackArtist: currentTrack?.artist ?? memory.activeEntities.lastArtist ?? null,
      recentTurns: memory.recentTurns.slice(-4).map((t) => ({ role: t.role, text: t.text })),
      lang,
      timeoutMs: 12_000,
    },
    16_000
  );
  if (res.type === 'result' && res.text.trim()) return res.text.trim();
  throw new Error('LEO_SLM_EMPTY');
}
