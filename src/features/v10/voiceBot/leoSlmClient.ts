import { readSafeStorage, writeSafeStorage } from '../../../utils/safeStorage';
import type { VoiceCommandLanguage } from './intentParser';
import type { LeoMemoryState, LeoTrackHint } from './leoMemory';
import {
  DEFAULT_LEO_SLM_MODEL_TIER,
  LEO_LOCAL_SLM_MODELS,
  type LeoLocalSlmModelSpec,
  type LeoLocalSlmModelTier,
  type LeoLocalSlmRequest,
  type LeoLocalSlmResponse,
} from '../../../workers/leoLocalSlm.worker';

export {
  DEFAULT_LEO_SLM_MODEL_TIER,
  LEO_LOCAL_SLM_MODELS,
  type LeoLocalSlmModelSpec,
  type LeoLocalSlmModelTier,
};

export interface LeoLocalModelStatus {
  downloaded: boolean;
  loading: boolean;
  progress: number;
  stage: string;
  device: 'webgpu' | 'wasm' | null;
  error: string | null;
  modelTier: LeoLocalSlmModelTier;
}

export interface LeoOnDeviceSlmRunOptions {
  modelTier?: LeoLocalSlmModelTier;
  activeLyricSnippet?: string | null;
  topArtists?: string[];
  userFacts?: string[];
  daypart?: string | null;
  knowledgeContext?: string | null;
  onToken?: (chunk: string, accumulated: string) => void;
  /** When true, preserves trailing [[ACTION: {...}]] tag so agent parser can validate it. */
  preserveActionTag?: boolean;
}

export interface LeoSlmDeviceRecommendation {
  recommendedTier: LeoLocalSlmModelTier;
  deviceMemoryGb: number | null;
  hasWebGpu: boolean;
  reason: string;
}

const LOCAL_MODEL_FLAG_KEY = 'refourx_v13_leo_slm_downloaded_v1';
const LOCAL_MODEL_TIER_KEY = 'refourx_v155_leo_slm_tier_v1';

export function loadLeoSlmModelTier(): LeoLocalSlmModelTier {
  const raw = readSafeStorage(LOCAL_MODEL_TIER_KEY);
  if (raw === 'qwen25-0.5b' || raw === 'qwen25-1.5b' || raw === 'smollm2-360m') {
    return raw;
  }
  return DEFAULT_LEO_SLM_MODEL_TIER;
}

export function saveLeoSlmModelTier(tier: LeoLocalSlmModelTier): LeoLocalSlmModelTier {
  writeSafeStorage(LOCAL_MODEL_TIER_KEY, tier);
  emitLocalModelState({ modelTier: tier });
  return tier;
}

export function detectWebGpuAvailable(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { gpu?: unknown };
  return Boolean(nav.gpu);
}

export function detectDeviceMemoryGb(): number | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & { deviceMemory?: number };
  return typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)
    ? nav.deviceMemory
    : null;
}

function isConstrainedIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPhone|iPod/i.test(ua)) return true;
  if (/iPad/i.test(ua)) return true;
  if (/Macintosh/i.test(ua) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1) {
    return true;
  }
  return false;
}

export function recommendLeoSlmModelTier(opts?: {
  deviceMemoryGb?: number | null;
  hasWebGpu?: boolean;
  isIos?: boolean;
}): LeoSlmDeviceRecommendation {
  const deviceMemoryGb =
    opts && 'deviceMemoryGb' in opts ? (opts.deviceMemoryGb ?? null) : detectDeviceMemoryGb();
  const hasWebGpu = opts?.hasWebGpu ?? detectWebGpuAvailable();
  const isIos = opts && 'isIos' in opts ? Boolean(opts.isIos) : isConstrainedIosDevice();

  if (deviceMemoryGb !== null && deviceMemoryGb < 4) {
    return {
      recommendedTier: 'smollm2-360m',
      deviceMemoryGb,
      hasWebGpu,
      reason: `RAM ${deviceMemoryGb} GB terdeteksi — SmolLM2 360M paling stabil & hemat memori (${hasWebGpu ? 'WebGPU' : 'WASM'}).`,
    };
  }
  if (deviceMemoryGb === null && isIos) {
    return {
      recommendedTier: 'smollm2-360m',
      deviceMemoryGb,
      hasWebGpu,
      reason: `Perangkat iOS/Safari terdeteksi — SmolLM2 360M direkomendasikan agar aman dari batas memori tab (${hasWebGpu ? 'WebGPU' : 'WASM'}).`,
    };
  }
  if ((deviceMemoryGb !== null && deviceMemoryGb >= 6 && hasWebGpu) || (deviceMemoryGb !== null && deviceMemoryGb >= 8)) {
    return {
      recommendedTier: 'qwen25-1.5b',
      deviceMemoryGb,
      hasWebGpu,
      reason: `Perangkat kuat (RAM ${deviceMemoryGb} GB · ${hasWebGpu ? 'WebGPU aktif' : 'WASM'}) — mampu menjalankan Qwen2.5 1.5B Super Cerdas.`,
    };
  }
  return {
    recommendedTier: 'qwen25-0.5b',
    deviceMemoryGb,
    hasWebGpu,
    reason: `Keseimbangan terbaik untuk Bahasa Indonesia & kecepatan (${hasWebGpu ? 'akselerasi WebGPU' : 'mode WASM'}).`,
  };
}

let slmWorker: Worker | null = null;
let requestCounter = 0;
let activeGenerateRequestId: string | null = null;
let activeGenerateAbort: (() => void) | null = null;
let localModelState: LeoLocalModelStatus = {
  downloaded: readSafeStorage(LOCAL_MODEL_FLAG_KEY) === '1',
  loading: false,
  progress: readSafeStorage(LOCAL_MODEL_FLAG_KEY) === '1' ? 100 : 0,
  stage: '',
  device: null,
  error: null,
  modelTier: loadLeoSlmModelTier(),
};

const modelListeners = new Set<(state: LeoLocalModelStatus) => void>();

function emitLocalModelState(patch: Partial<LeoLocalModelStatus>): void {
  localModelState = { ...localModelState, ...patch };
  for (const listener of modelListeners) {
    try {
      listener(localModelState);
    } catch {
      /* ignore */
    }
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
  return () => {
    modelListeners.delete(listener);
  };
}

function resetCrashedWorker(target?: Worker | null): void {
  if (target && slmWorker && target !== slmWorker) return;
  const current = slmWorker;
  slmWorker = null;
  if (current) {
    try {
      current.terminate();
    } catch {
      /* ignore */
    }
  }
}

function ensureSlmWorker(): Worker {
  if (typeof Worker === 'undefined') {
    throw new Error('LEO_WORKER_UNAVAILABLE');
  }
  if (!slmWorker) {
    try {
      slmWorker = new Worker(new URL('../../../workers/leoLocalSlm.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      slmWorker = null;
      throw new Error('LEO_WORKER_INIT_FAILED');
    }
  }
  return slmWorker;
}

/**
 * Cleans and formats on-device SLM output so replies stay sharp, zero-markdown,
 * free of leaked role prefixes or action tags, and matched to the active Leo persona style.
 * Conversational modes (`akrab` / `hangat`) allow up to 4 complete sentences; `ringkas` stays at 2.
 */
export function postProcessSlmReply(
  raw: string,
  personaStyle: 'akrab' | 'ringkas' | 'hangat' = 'akrab'
): string {
  let clean = (raw || '')
    .replace(/\[\[ACTION:\s*\{[\s\S]*?\}\s*\]\]/gi, ' ')
    .replace(/^(?:\s*(?:leo|assistant|ai|bot|system|user)\s*:\s*)+/i, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[`*_~#>]+/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) return '';

  const maxSentences = personaStyle === 'ringkas' ? 2 : 4;
  const maxChars = personaStyle === 'ringkas' ? 190 : 520;
  const sentences = clean.match(/[^.!?]+[.!?]?/g)?.map((s) => s.trim()).filter(Boolean) ?? [clean];
  clean = sentences.slice(0, maxSentences).join(' ').trim();

  if (clean.length > maxChars) {
    clean = `${clean.slice(0, maxChars - 1).replace(/\s+\S*$/, '').trim()}.`;
  }
  return clean;
}

/**
 * Instant barge-in / Stop Generating hook: immediately aborts any in-flight SLM request
 * so the user can interrupt Leo without waiting for model decoding to finish.
 */
export function cancelOnDeviceSlmGeneration(): boolean {
  const reqId = activeGenerateRequestId;
  const abortFn = activeGenerateAbort;
  activeGenerateRequestId = null;
  activeGenerateAbort = null;
  if (reqId && slmWorker) {
    try {
      slmWorker.postMessage({ type: 'abort', requestId: reqId } satisfies LeoLocalSlmRequest);
    } catch {
      // Ignore postMessage errors if worker already terminated
    }
  }
  if (abortFn) {
    abortFn();
    return true;
  }
  return false;
}

function sendWorkerRequest(
  payload: LeoLocalSlmRequest,
  timeoutMs = 180_000,
  onToken?: (chunk: string, accumulated: string) => void
): Promise<LeoLocalSlmResponse> {
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = ensureSlmWorker();
    } catch (err) {
      reject(err instanceof Error ? err : new Error('LEO_WORKER_UNAVAILABLE'));
      return;
    }
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onWorkerError);
      worker.removeEventListener('messageerror', onWorkerMessageError);
      if (activeGenerateRequestId === payload.requestId) {
        activeGenerateRequestId = null;
        activeGenerateAbort = null;
      }
    };

    const failWithWorkerCrash = (code: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      resetCrashedWorker(worker);
      emitLocalModelState({
        loading: false,
        error: 'Worker AI lokal mengalami gangguan di perangkat ini — otomatis beralih ke mode Pintar Lokal.',
      });
      reject(new Error(code));
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('LEO_WORKER_TIMEOUT'));
    }, timeoutMs);

    const onWorkerError = () => failWithWorkerCrash('LEO_WORKER_CRASHED');
    const onWorkerMessageError = () => failWithWorkerCrash('LEO_WORKER_MESSAGE_ERROR');

    const onMessage = (ev: MessageEvent<LeoLocalSlmResponse>) => {
      const msg = ev.data;
      if (!msg || msg.requestId !== payload.requestId) return;
      if (msg.type === 'progress') {
        emitLocalModelState({
          loading: true,
          progress: msg.percent,
          stage: msg.stage,
          error: null,
          ...(msg.modelTier ? { modelTier: msg.modelTier } : {}),
        });
        return;
      }
      if (msg.type === 'token') {
        if (!settled && onToken) {
          try {
            onToken(msg.chunk, msg.accumulated);
          } catch {
            // Ignore UI streaming callback errors
          }
        }
        return;
      }
      if (settled) return;
      settled = true;
      cleanup();
      if (msg.type === 'error') reject(new Error(msg.message));
      else if (msg.type === 'aborted') reject(new Error('LEO_SLM_ABORTED'));
      else resolve(msg);
    };

    if (payload.type === 'generate') {
      cancelOnDeviceSlmGeneration();
      activeGenerateRequestId = payload.requestId;
      activeGenerateAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('LEO_SLM_ABORTED'));
      };
    }

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onWorkerError);
    worker.addEventListener('messageerror', onWorkerMessageError);
    try {
      worker.postMessage(payload);
    } catch {
      failWithWorkerCrash('LEO_WORKER_POST_FAILED');
    }
  });
}

export async function downloadLeoLocalModel(tier?: LeoLocalSlmModelTier): Promise<boolean> {
  if (typeof Worker === 'undefined') {
    emitLocalModelState({ error: 'Web Worker tidak tersedia di perangkat ini.' });
    return false;
  }
  const targetTier = tier ?? loadLeoSlmModelTier();
  saveLeoSlmModelTier(targetTier);
  const spec = LEO_LOCAL_SLM_MODELS[targetTier];
  const requestId = `leo-slm-load-${++requestCounter}`;
  emitLocalModelState({
    loading: true,
    progress: 2,
    stage: `Menyiapkan ${spec.label} (${spec.sizeLabel})...`,
    error: null,
    modelTier: targetTier,
  });
  try {
    const res = await sendWorkerRequest({ type: 'load', requestId, modelTier: targetTier }, 360_000);
    if (res.type === 'ready') {
      writeSafeStorage(LOCAL_MODEL_FLAG_KEY, '1');
      emitLocalModelState({
        downloaded: true,
        loading: false,
        progress: 100,
        stage: `${spec.label} siap (${res.device.toUpperCase()})`,
        device: res.device,
        error: null,
        modelTier: res.modelTier,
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
  } catch {
    /* ignore */
  }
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
    } catch {
      /* ignore */
    }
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
  lang: VoiceCommandLanguage,
  options?: LeoOnDeviceSlmRunOptions
): Promise<string> {
  if (typeof Worker === 'undefined') {
    throw new Error('LEO_WORKER_UNAVAILABLE');
  }
  const modelTier = options?.modelTier ?? loadLeoSlmModelTier();
  const topArtists =
    options?.topArtists && options.topArtists.length > 0
      ? options.topArtists.slice(0, 3)
      : memory.favoriteArtists.slice(0, 3);
  const res = await sendWorkerRequest(
    {
      type: 'generate',
      requestId: `leo-slm-gen-${++requestCounter}`,
      modelTier,
      prompt,
      personaStyle: memory.personaStyle,
      nickname: memory.nickname,
      activeTrackTitle: currentTrack?.title ?? memory.activeEntities.lastTrackTitle ?? null,
      activeTrackArtist: currentTrack?.artist ?? memory.activeEntities.lastArtist ?? null,
      activeLyricSnippet: options?.activeLyricSnippet ?? null,
      topArtists,
      userFacts: options?.userFacts ?? [],
      daypart: options?.daypart ?? null,
      knowledgeContext: options?.knowledgeContext ?? null,
      recentTurns: memory.recentTurns.slice(-6).map((t) => ({ role: t.role, text: t.text })),
      lang,
      timeoutMs: modelTier === 'qwen25-1.5b' ? 22_000 : 16_000,
    },
    26_000,
    options?.onToken
  );
  if (res.type === 'result' && res.text.trim()) {
    if (options?.preserveActionTag) {
      return res.text.trim();
    }
    const cleaned = postProcessSlmReply(res.text, memory.personaStyle);
    if (cleaned) return cleaned;
  }
  throw new Error('LEO_SLM_EMPTY');
}
