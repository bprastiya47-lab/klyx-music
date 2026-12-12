/// <reference lib="webworker" />
/**
 * TAKT v5.1 — On-Device Whisper Web Worker (R37)
 *
 * Runs `@huggingface/transformers` ASR pipeline completely off the main thread.
 * Supports cancellation, progress reporting, WebGPU with automatic WASM fallback,
 * and zero network traffic outside Hugging Face model weight downloads.
 */

import {
  groupWordsIntoLines,
  isChunkSilentVad,
  mapToWhisperLanguage,
  sliceAudioIntoChunks,
  WHISPER_MODELS,
  type WhisperModelId,
} from '../services/lyrics/whisperPreprocess';
import { checkAndRequestPersistentStorage } from '../services/storagePersistence';
import type { LyricLine, LyricWord } from '../services/lyrics/types';

export type WhisperQuantization = 'q4' | 'q8';

const WHISPER_META_CACHE_NAME = 'klyx-whisper-weights-v1';

export interface TranscribeWorkerRequest {
  type: 'transcribe' | 'cancel';
  jobId: string;
  pcm16k?: Float32Array;
  modelId?: WhisperModelId;
  quantization?: WhisperQuantization;
  language?: string;
  clipStartOffsetSec?: number;
}

export interface TranscribeWorkerResponse {
  type: 'progress' | 'warning' | 'partial' | 'result' | 'error' | 'cancelled';
  jobId: string;
  stage?: string;
  percent?: number;
  warningCode?: 'NO_WEBGPU_USING_WASM';
  lines?: LyricLine[];
  words?: LyricWord[];
  errorCode?: string;
  message?: string;
}

type AsrCallable = (
  audio: Float32Array,
  options: Record<string, unknown>
) => Promise<{
  text?: string;
  chunks?: Array<{ text?: string; timestamp?: [number | null, number | null] }>;
}>;

let cachedModelKey: string | null = null;
let cachedPipeline: AsrCallable | null = null;
let activeJobId: string | null = null;
let cancelledJobs = new Set<string>();

async function ensureWhisperWeightPersistence(modelId: WhisperModelId, dtype: WhisperQuantization): Promise<boolean> {
  try {
    const health = await checkAndRequestPersistentStorage();
    if (typeof caches !== 'undefined') {
      const cache = await caches.open(WHISPER_META_CACHE_NAME);
      const markerUrl = `https://klyx.local/whisper-cache/${modelId}/${dtype}`;
      const existing = await cache.match(markerUrl);
      if (existing) return true;
      await cache.put(
        markerUrl,
        new Response(
          JSON.stringify({ modelId, dtype, persisted: health.persisted, cachedAt: Date.now() }),
          { headers: { 'Content-Type': 'application/json' } }
        )
      );
    }
    return health.persisted;
  } catch {
    return false;
  }
}

function resolveWhisperQuantization(
  webgpuAvailable: boolean,
  requested?: WhisperQuantization
): WhisperQuantization {
  if (requested === 'q4' || requested === 'q8') return requested;
  const nav = self.navigator as Navigator & { deviceMemory?: number };
  const memGb = typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : 4;
  return webgpuAvailable || memGb >= 6 ? 'q8' : 'q4';
}

async function hasWebGpuSupport(): Promise<boolean> {
  try {
    const nav = self.navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } };
    if (!nav?.gpu) return false;
    const adapter = await nav.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

async function loadPipeline(
  modelId: WhisperModelId,
  jobId: string,
  requestedQuant?: WhisperQuantization
): Promise<AsrCallable> {
  const webgpuAvailable = await hasWebGpuSupport();
  const dtype = resolveWhisperQuantization(webgpuAvailable, requestedQuant);
  const modelKey = `${modelId}:${dtype}`;

  if (cachedPipeline && cachedModelKey === modelKey) {
    return cachedPipeline;
  }

  // Request persistent storage so quantized Whisper weights (q4/q8) survive across sessions
  await ensureWhisperWeightPersistence(modelId, dtype);

  const spec = WHISPER_MODELS[modelId] || WHISPER_MODELS.base;
  const { env, pipeline } = await import('@huggingface/transformers');
  env.allowLocalModels = false;
  env.useBrowserCache = true;

  const device = webgpuAvailable ? 'webgpu' : 'wasm';
  if (!webgpuAvailable) {
    self.postMessage({
      type: 'warning',
      jobId,
      warningCode: 'NO_WEBGPU_USING_WASM',
      message: `WebGPU tidak tersedia; menggunakan akselerasi WASM (${dtype.toUpperCase()}).`,
    } satisfies TranscribeWorkerResponse);
  }

  const pipe = await pipeline('automatic-speech-recognition', spec.repoId, {
    device,
    dtype,
    progress_callback: (info: { status?: string; progress?: number; file?: string }) => {
      if (cancelledJobs.has(jobId)) return;
      const pct = typeof info.progress === 'number' ? Math.round(info.progress) : undefined;
      self.postMessage({
        type: 'progress',
        jobId,
        stage: info.status === 'ready' ? 'Model siap (tersimpan di cache)' : `Mengunduh model ${dtype.toUpperCase()} (${info.file || spec.id})`,
        percent: pct,
      } satisfies TranscribeWorkerResponse);
    },
  });

  cachedModelKey = modelKey;
  cachedPipeline = pipe as unknown as AsrCallable;
  return cachedPipeline;
}

self.onmessage = async (ev: MessageEvent<TranscribeWorkerRequest>) => {
  const msg = ev.data;
  if (!msg) return;

  if (msg.type === 'cancel') {
    cancelledJobs.add(msg.jobId);
    if (activeJobId === msg.jobId) {
      self.postMessage({ type: 'cancelled', jobId: msg.jobId } satisfies TranscribeWorkerResponse);
    }
    return;
  }

  if (msg.type !== 'transcribe' || !msg.pcm16k) return;
  const jobId = msg.jobId;
  activeJobId = jobId;
  cancelledJobs.delete(jobId);

  const modelId: WhisperModelId = msg.modelId || 'base';
  const spec = WHISPER_MODELS[modelId] || WHISPER_MODELS.base;
  const whisperLang = mapToWhisperLanguage(msg.language);
  const clipStartOffsetSec = msg.clipStartOffsetSec ?? 0;

  try {
    self.postMessage({
      type: 'progress',
      jobId,
      stage: 'Memuat model Whisper...',
      percent: 5,
    } satisfies TranscribeWorkerResponse);

    const asr = await loadPipeline(modelId, jobId, msg.quantization);
    if (cancelledJobs.has(jobId)) {
      self.postMessage({ type: 'cancelled', jobId } satisfies TranscribeWorkerResponse);
      return;
    }

    self.postMessage({
      type: 'progress',
      jobId,
      stage: 'Mentranskripsi vokal klip...',
      percent: 55,
    } satisfies TranscribeWorkerResponse);

    const options: Record<string, unknown> = {
      chunk_length_s: 30,
      stride_length_s: 4,
      return_timestamps: spec.supportsWordTimestamps ? 'word' : true,
      task: 'transcribe',
    };
    if (whisperLang) {
      options.language = whisperLang;
    }

    const audioChunks = sliceAudioIntoChunks(msg.pcm16k, 30, 2, 16000);
    const words: LyricWord[] = [];
    const fallbackLines: LyricLine[] = [];

    for (let cIdx = 0; cIdx < audioChunks.length; cIdx++) {
      if (cancelledJobs.has(jobId)) {
        self.postMessage({ type: 'cancelled', jobId } satisfies TranscribeWorkerResponse);
        return;
      }

      const chunk = audioChunks[cIdx];
      const pct = Math.min(95, 55 + Math.round(((cIdx + 0.5) / Math.max(1, audioChunks.length)) * 38));
      self.postMessage({
        type: 'progress',
        jobId,
        stage:
          audioChunks.length > 1
            ? `Mentranskripsi segmen ${cIdx + 1}/${audioChunks.length}...`
            : 'Mentranskripsi vokal klip...',
        percent: pct,
      } satisfies TranscribeWorkerResponse);

      // VAD silence filter: skip silent intros / instrumental interludes to prevent hallucinations
      if (isChunkSilentVad(chunk.pcm, 16000)) {
        continue;
      }

      const output = await asr(chunk.pcm, options);
      if (cancelledJobs.has(jobId)) {
        self.postMessage({ type: 'cancelled', jobId } satisfies TranscribeWorkerResponse);
        return;
      }

      if (Array.isArray(output?.chunks) && output.chunks.length > 0) {
        for (const ch of output.chunks) {
          const text = (ch.text || '').trim();
          const start = (typeof ch.timestamp?.[0] === 'number' ? ch.timestamp[0] : 0) + chunk.offsetSec;
          const end =
            (typeof ch.timestamp?.[1] === 'number' ? ch.timestamp[1] : Math.max(0, start - chunk.offsetSec) + 0.5) +
            chunk.offsetSec;
          if (!text) continue;
          if (spec.supportsWordTimestamps) {
            words.push({
              word: text,
              startSec: Math.max(0, start),
              endSec: Math.max(start, end),
            });
          } else {
            fallbackLines.push({
              time: Number((Math.max(0, start) + clipStartOffsetSec).toFixed(3)),
              endTime: Number((Math.max(start, end) + clipStartOffsetSec).toFixed(3)),
              text,
            });
          }
        }
      } else if (output?.text && output.text.trim()) {
        fallbackLines.push({
          time: Number((chunk.offsetSec + clipStartOffsetSec).toFixed(3)),
          text: output.text.trim(),
        });
      }

      // Stream early lines progressively after each chunk so user sees lyrics immediately
      if (audioChunks.length > 1 && cIdx < audioChunks.length - 1) {
        const partialLines =
          words.length > 0
            ? groupWordsIntoLines(words, { clipStartOffsetSec })
            : [...fallbackLines];
        if (partialLines.length > 0) {
          self.postMessage({
            type: 'partial',
            jobId,
            lines: partialLines,
          } satisfies TranscribeWorkerResponse);
        }
      }
    }

    const lines =
      words.length > 0
        ? groupWordsIntoLines(words, { clipStartOffsetSec })
        : fallbackLines;

    const shiftedWords: LyricWord[] = words.map((w) => ({
      ...w,
      startSec: Number((w.startSec + clipStartOffsetSec).toFixed(3)),
      endSec: Number((w.endSec + clipStartOffsetSec).toFixed(3)),
    }));

    self.postMessage({
      type: 'result',
      jobId,
      lines,
      words: shiftedWords,
    } satisfies TranscribeWorkerResponse);
  } catch (err) {
    if (cancelledJobs.has(jobId)) {
      self.postMessage({ type: 'cancelled', jobId } satisfies TranscribeWorkerResponse);
      return;
    }
    const rawMsg = err instanceof Error ? err.message : String(err || 'Gagal transkripsi');
    self.postMessage({
      type: 'error',
      jobId,
      errorCode: /memory|oom|alloc/i.test(rawMsg) ? 'OUT_OF_MEMORY' : 'TRANSCRIPTION_FAILED',
      message: rawMsg,
    } satisfies TranscribeWorkerResponse);
  } finally {
    if (activeJobId === jobId) activeJobId = null;
  }
};
