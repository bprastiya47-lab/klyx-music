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
  mapToWhisperLanguage,
  WHISPER_MODELS,
  type WhisperModelId,
} from '../services/lyrics/whisperPreprocess';
import type { LyricLine, LyricWord } from '../services/lyrics/types';

export interface TranscribeWorkerRequest {
  type: 'transcribe' | 'cancel';
  jobId: string;
  pcm16k?: Float32Array;
  modelId?: WhisperModelId;
  language?: string;
  clipStartOffsetSec?: number;
}

export interface TranscribeWorkerResponse {
  type: 'progress' | 'warning' | 'result' | 'error' | 'cancelled';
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

let cachedModelId: WhisperModelId | null = null;
let cachedPipeline: AsrCallable | null = null;
let activeJobId: string | null = null;
let cancelledJobs = new Set<string>();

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

async function loadPipeline(modelId: WhisperModelId, jobId: string): Promise<AsrCallable> {
  if (cachedPipeline && cachedModelId === modelId) {
    return cachedPipeline;
  }

  const spec = WHISPER_MODELS[modelId] || WHISPER_MODELS.base;
  const { env, pipeline } = await import('@huggingface/transformers');
  env.allowLocalModels = false;
  env.useBrowserCache = true;

  const webgpuAvailable = await hasWebGpuSupport();
  const device = webgpuAvailable ? 'webgpu' : 'wasm';
  if (!webgpuAvailable) {
    self.postMessage({
      type: 'warning',
      jobId,
      warningCode: 'NO_WEBGPU_USING_WASM',
      message: 'WebGPU tidak tersedia; menggunakan akselerasi WASM (CPU).',
    } satisfies TranscribeWorkerResponse);
  }

  const pipe = await pipeline('automatic-speech-recognition', spec.repoId, {
    device,
    dtype: 'q8',
    progress_callback: (info: { status?: string; progress?: number; file?: string }) => {
      if (cancelledJobs.has(jobId)) return;
      const pct = typeof info.progress === 'number' ? Math.round(info.progress) : undefined;
      self.postMessage({
        type: 'progress',
        jobId,
        stage: info.status === 'ready' ? 'Model siap' : `Mengunduh model (${info.file || spec.id})`,
        percent: pct,
      } satisfies TranscribeWorkerResponse);
    },
  });

  cachedModelId = modelId;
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

    const asr = await loadPipeline(modelId, jobId);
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

    const output = await asr(msg.pcm16k, options);
    if (cancelledJobs.has(jobId)) {
      self.postMessage({ type: 'cancelled', jobId } satisfies TranscribeWorkerResponse);
      return;
    }

    const words: LyricWord[] = [];
    const fallbackLines: LyricLine[] = [];

    if (Array.isArray(output?.chunks) && output.chunks.length > 0) {
      for (const ch of output.chunks) {
        const text = (ch.text || '').trim();
        const start = typeof ch.timestamp?.[0] === 'number' ? ch.timestamp[0] : 0;
        const end = typeof ch.timestamp?.[1] === 'number' ? ch.timestamp[1] : start + 0.5;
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
        time: clipStartOffsetSec,
        text: output.text.trim(),
      });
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
