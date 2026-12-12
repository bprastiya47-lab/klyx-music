/**
 * TAKT v5.1 — Client Controller for On-Device Whisper Transcription (R37)
 *
 * Manages:
 * - Explicit user download consent & chosen model size
 * - Decoding ONLY the selected Studio clip window via `studioAudioSource`
 * - Running `transcribe.worker.ts` with progress callbacks & cancellation
 * - Deleting cached Hugging Face / transformers models from Cache Storage (Settings)
 */

import { mediaProxyUrl } from '../../lib/api';
import { readSafeStorage, removeSafeStorage, writeSafeStorage } from '../../utils/safeStorage';
import {
  classifyTranscriptionError,
  extractClipMono16k,
  recommendWhisperModel,
  WHISPER_MODELS,
  type ClassifiedTranscriptionError,
  type WhisperModelId,
} from './whisperPreprocess';
import type { LyricLine, LyricWord } from './types';
import type { TranscribeWorkerResponse } from '../../workers/transcribe.worker';

const MODEL_PREF_KEY = 'takt_whisper_model_pref';
const CONSENT_KEY = 'takt_whisper_consent_models';
export const WHISPER_WORKER_IDLE_TIMEOUT_MS = 120_000;

let sharedWhisperWorker: Worker | null = null;
let sharedWorkerIdleTimer: ReturnType<typeof setTimeout> | null = null;

export function terminateWhisperWorkerNow(): void {
  if (sharedWorkerIdleTimer) {
    clearTimeout(sharedWorkerIdleTimer);
    sharedWorkerIdleTimer = null;
  }
  if (sharedWhisperWorker) {
    sharedWhisperWorker.terminate();
    sharedWhisperWorker = null;
  }
}

function scheduleIdleWorkerTermination(): void {
  if (sharedWorkerIdleTimer) clearTimeout(sharedWorkerIdleTimer);
  sharedWorkerIdleTimer = setTimeout(() => {
    terminateWhisperWorkerNow();
  }, WHISPER_WORKER_IDLE_TIMEOUT_MS);
}

export async function detectWhisperBackend(): Promise<'webgpu' | 'wasm'> {
  try {
    const nav = typeof navigator !== 'undefined'
      ? (navigator as Navigator & { gpu?: { requestAdapter?: () => Promise<unknown> } })
      : null;
    if (!nav?.gpu?.requestAdapter) return 'wasm';
    const adapter = await nav.gpu.requestAdapter();
    return adapter ? 'webgpu' : 'wasm';
  } catch {
    return 'wasm';
  }
}

export function isOnCellularConnection(): {
  isCellular: boolean;
  effectiveType: string;
  saveData: boolean;
} {
  try {
    const nav = typeof navigator !== 'undefined'
      ? (navigator as Navigator & {
          connection?: { type?: string; effectiveType?: string; saveData?: boolean };
        })
      : null;
    const conn = nav?.connection;
    const type = (conn?.type || '').toLowerCase();
    const effectiveType = (conn?.effectiveType || '').toLowerCase();
    const saveData = Boolean(conn?.saveData);
    const isCellular =
      type === 'cellular' ||
      saveData ||
      effectiveType === '2g' ||
      effectiveType === 'slow-2g' ||
      effectiveType === '3g';
    return { isCellular, effectiveType: effectiveType || type || 'unknown', saveData };
  } catch {
    return { isCellular: false, effectiveType: 'unknown', saveData: false };
  }
}

export function getDeviceRecommendedWhisperModel(): WhisperModelId {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number; gpu?: unknown }) : null;
  return recommendWhisperModel({
    deviceMemoryGb: typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : 4,
    hasWebGpu: Boolean(nav?.gpu),
  });
}

export function loadSavedWhisperModel(): WhisperModelId {
  const raw = readSafeStorage(MODEL_PREF_KEY);
  if (raw === 'tiny' || raw === 'base' || raw === 'small') return raw;
  return getDeviceRecommendedWhisperModel();
}

export function saveWhisperModelPreference(modelId: WhisperModelId): void {
  writeSafeStorage(MODEL_PREF_KEY, modelId);
}

export function hasWhisperDownloadConsent(modelId: WhisperModelId): boolean {
  try {
    const raw = readSafeStorage(CONSENT_KEY);
    if (!raw) return false;
    const list = JSON.parse(raw) as string[];
    return Array.isArray(list) && list.includes(modelId);
  } catch {
    return false;
  }
}

export function grantWhisperDownloadConsent(modelId: WhisperModelId): void {
  try {
    const raw = readSafeStorage(CONSENT_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    if (!list.includes(modelId)) {
      list.push(modelId);
      writeSafeStorage(CONSENT_KEY, JSON.stringify(list));
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Deletes cached Whisper / Transformers.js ONNX model files from Cache Storage
 * and clears stored download consents so the user can reclaim disk space from Settings.
 */
export async function clearWhisperModelCache(): Promise<{ deletedCaches: number }> {
  let deletedCaches = 0;
  try {
    if (typeof caches !== 'undefined') {
      const names = await caches.keys();
      for (const name of names) {
        if (/transformers|huggingface|whisper|onnx/i.test(name)) {
          const ok = await caches.delete(name);
          if (ok) deletedCaches++;
        }
      }
    }
  } catch {
    // Cache Storage unavailable
  }
  removeSafeStorage(CONSENT_KEY);
  return { deletedCaches };
}

async function fetchAndDecodeClipToMono16k(opts: {
  audioUrl: string;
  startSec: number;
  endSec: number;
  centerChannelIsolation?: boolean;
  signal?: AbortSignal;
}): Promise<Float32Array> {
  const candidates = opts.audioUrl.startsWith('blob:') || opts.audioUrl.startsWith('data:')
    ? [opts.audioUrl]
    : [mediaProxyUrl(opts.audioUrl), opts.audioUrl];

  let arrayBuf: ArrayBuffer | null = null;
  for (const url of candidates) {
    try {
      const res = await fetch(url, { signal: opts.signal });
      if (!res.ok) continue;
      const len = Number(res.headers.get('content-length') || 0);
      if (len > 64 * 1024 * 1024) throw new Error('AUDIO_UNAVAILABLE: Berkas audio terlalu besar (> 64 MB).');
      const buf = await res.arrayBuffer();
      if (buf.byteLength > 0 && buf.byteLength <= 64 * 1024 * 1024) {
        arrayBuf = buf;
        break;
      }
    } catch (err) {
      if (opts.signal?.aborted) throw err;
    }
  }

  if (!arrayBuf) {
    throw new Error('AUDIO_UNAVAILABLE: Gagal mengunduh audio klip (CORS atau sumber tidak tersedia).');
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('AUDIO_UNAVAILABLE: WebAudio tidak didukung di browser ini.');
  }

  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
    const left = decoded.getChannelData(0);
    const right = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : undefined;
    return extractClipMono16k({
      left,
      right,
      sampleRate: decoded.sampleRate,
      startSec: opts.startSec,
      endSec: opts.endSec,
      centerChannelIsolation: opts.centerChannelIsolation,
    });
  } finally {
    await ctx.close().catch(() => {});
  }
}

export interface RunClipTranscriptionOptions {
  audioUrl: string | null;
  startSec: number;
  endSec: number;
  modelId: WhisperModelId;
  language?: string;
  centerChannelIsolation?: boolean;
  consentGranted: boolean;
  signal?: AbortSignal;
  onProgress?: (stage: string, percent?: number) => void;
  onPartialLines?: (lines: LyricLine[]) => void;
  onWarning?: (code: 'NO_WEBGPU_USING_WASM', message: string) => void;
}

export interface RunClipTranscriptionResult {
  lines: LyricLine[];
  words: LyricWord[];
  modelSpec: (typeof WHISPER_MODELS)[WhisperModelId];
}

export async function runClipTranscription(
  opts: RunClipTranscriptionOptions
): Promise<RunClipTranscriptionResult> {
  if (!opts.consentGranted) {
    const err = classifyTranscriptionError(new Error('MODEL_DOWNLOAD_DECLINED'));
    throw Object.assign(new Error(err.message), { classified: err });
  }
  if (!opts.audioUrl) {
    const err = classifyTranscriptionError(new Error('AUDIO_UNAVAILABLE'));
    throw Object.assign(new Error(err.message), { classified: err });
  }

  opts.onProgress?.('Menyiapkan audio klip (16 kHz mono)...', 2);
  let pcm16k: Float32Array;
  try {
    pcm16k = await fetchAndDecodeClipToMono16k({
      audioUrl: opts.audioUrl,
      startSec: opts.startSec,
      endSec: opts.endSec,
      centerChannelIsolation: opts.centerChannelIsolation,
      signal: opts.signal,
    });
  } catch (rawErr) {
    const classified = classifyTranscriptionError(rawErr);
    throw Object.assign(new Error(classified.message), { classified });
  }

  if (pcm16k.length < 1600) {
    const classified = classifyTranscriptionError(new Error('AUDIO_UNAVAILABLE: Klip audio kosong'));
    throw Object.assign(new Error(classified.message), { classified });
  }

  const jobId = `tr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  if (sharedWorkerIdleTimer) {
    clearTimeout(sharedWorkerIdleTimer);
    sharedWorkerIdleTimer = null;
  }
  const worker =
    sharedWhisperWorker ||
    new Worker(new URL('../../workers/transcribe.worker.ts', import.meta.url), {
      type: 'module',
    });
  sharedWhisperWorker = worker;

  return new Promise<RunClipTranscriptionResult>((resolve, reject) => {
    const releaseIdle = () => {
      if (opts.signal) opts.signal.removeEventListener('abort', onAbort);
      worker.onmessage = null;
      worker.onerror = null;
      scheduleIdleWorkerTermination();
    };

    const forceTerminate = () => {
      if (opts.signal) opts.signal.removeEventListener('abort', onAbort);
      terminateWhisperWorkerNow();
    };

    const onAbort = () => {
      worker.postMessage({ type: 'cancel', jobId });
      forceTerminate();
      const classified = classifyTranscriptionError(new Error('WORKER_ABORTED'));
      reject(Object.assign(new Error(classified.message), { classified }));
    };

    if (opts.signal) {
      if (opts.signal.aborted) {
        onAbort();
        return;
      }
      opts.signal.addEventListener('abort', onAbort, { once: true });
    }

    worker.onmessage = (ev: MessageEvent<TranscribeWorkerResponse>) => {
      const msg = ev.data;
      if (!msg || msg.jobId !== jobId) return;
      if (msg.type === 'progress') {
        opts.onProgress?.(msg.stage || 'Memproses...', msg.percent);
      } else if (msg.type === 'partial' && Array.isArray(msg.lines)) {
        opts.onPartialLines?.(msg.lines);
      } else if (msg.type === 'warning' && msg.warningCode) {
        opts.onWarning?.(msg.warningCode, msg.message || '');
      } else if (msg.type === 'result') {
        releaseIdle();
        resolve({
          lines: msg.lines || [],
          words: msg.words || [],
          modelSpec: WHISPER_MODELS[opts.modelId],
        });
      } else if (msg.type === 'cancelled') {
        forceTerminate();
        const classified = classifyTranscriptionError(new Error('WORKER_ABORTED'));
        reject(Object.assign(new Error(classified.message), { classified }));
      } else if (msg.type === 'error') {
        forceTerminate();
        const classified: ClassifiedTranscriptionError = classifyTranscriptionError(
          new Error(msg.errorCode ? `${msg.errorCode}: ${msg.message}` : msg.message)
        );
        reject(Object.assign(new Error(classified.message), { classified }));
      }
    };

    worker.onerror = (ev) => {
      forceTerminate();
      const classified = classifyTranscriptionError(new Error(ev.message || 'Worker error'));
      reject(Object.assign(new Error(classified.message), { classified }));
    };

    worker.postMessage(
      {
        type: 'transcribe',
        jobId,
        pcm16k,
        modelId: opts.modelId,
        language: opts.language,
        clipStartOffsetSec: opts.startSec,
      },
      [pcm16k.buffer]
    );
  });
}
