/**
 * TAKT v5.1 — Pure Audio Preprocessing, Whisper Post-Processing & Model Registry (R37)
 *
 * Verified packages & models:
 * - Library: `@huggingface/transformers` (Apache 2.0)
 * - Weights: OpenAI Whisper ONNX conversions by `onnx-community` (MIT License)
 *   - `onnx-community/whisper-tiny_timestamped` (~41 MB quantized)
 *   - `onnx-community/whisper-base_timestamped` (~77 MB quantized)
 *   - `onnx-community/whisper-small` (~249 MB quantized)
 */

import type { LyricLine, LyricWord } from './types';

export type WhisperModelId = 'tiny' | 'base' | 'small';

export interface WhisperModelSpec {
  id: WhisperModelId;
  repoId: string;
  label: string;
  sizeMb: number;
  license: string;
  supportsWordTimestamps: boolean;
  recommendedMinRamGb: number;
  note: string;
}

export const WHISPER_MODELS: Readonly<Record<WhisperModelId, WhisperModelSpec>> = {
  tiny: {
    id: 'tiny',
    repoId: 'onnx-community/whisper-tiny_timestamped',
    label: 'Whisper Tiny (~41 MB)',
    sizeMb: 41,
    license: 'MIT (OpenAI / onnx-community)',
    supportsWordTimestamps: true,
    recommendedMinRamGb: 2,
    note: 'Tercepat untuk ponsel RAM rendah; akurasi dasar.',
  },
  base: {
    id: 'base',
    repoId: 'onnx-community/whisper-base_timestamped',
    label: 'Whisper Base (~77 MB)',
    sizeMb: 77,
    license: 'MIT (OpenAI / onnx-community)',
    supportsWordTimestamps: true,
    recommendedMinRamGb: 4,
    note: 'Seimbang antara ukuran unduhan dan ketepatan kata.',
  },
  small: {
    id: 'small',
    repoId: 'onnx-community/whisper-small',
    label: 'Whisper Small (~249 MB)',
    sizeMb: 249,
    license: 'MIT (OpenAI / onnx-community)',
    supportsWordTimestamps: false,
    recommendedMinRamGb: 8,
    note: 'Lebih akurat untuk vokal bernyanyi; disarankan WebGPU & Wi-Fi.',
  },
};

export type TranscriptionErrorCode =
  | 'MODEL_DOWNLOAD_DECLINED'
  | 'NO_WEBGPU_USING_WASM'
  | 'OUT_OF_MEMORY'
  | 'AUDIO_UNAVAILABLE'
  | 'WORKER_ABORTED'
  | 'TRANSCRIPTION_FAILED';

export interface ClassifiedTranscriptionError {
  code: TranscriptionErrorCode;
  message: string;
  recoverable: boolean;
}

export function recommendWhisperModel(opts?: {
  deviceMemoryGb?: number;
  hasWebGpu?: boolean;
}): WhisperModelId {
  const ram = opts?.deviceMemoryGb ?? 4;
  const webgpu = Boolean(opts?.hasWebGpu);
  if (webgpu && ram >= 8) return 'small';
  if (ram >= 4) return 'base';
  return 'tiny';
}

/**
 * Maps user-facing BCP-47 language codes to Whisper tokenizer codes.
 * Note: OpenAI Whisper tokenizer uses legacy `jw` for Javanese, while Indonesian is `id`.
 */
export function mapToWhisperLanguage(lang?: string): string | undefined {
  const norm = (lang || '').trim().toLowerCase().slice(0, 2);
  if (!norm || norm === 'au') return undefined; // auto-detect
  if (norm === 'jv') return 'jw';
  if (norm === 'id' || norm === 'jw' || norm === 'en' || norm === 'ms' || norm === 'ja' || norm === 'ko' || norm === 'es' || norm === 'ar') {
    return norm;
  }
  return undefined;
}

/**
 * Resamples mono Float32 PCM from `sourceRate` to `targetRate` (16 kHz for Whisper)
 * using linear interpolation. Deterministic output length: Math.round(input.length * targetRate / sourceRate).
 */
export function resampleMonoLinear(
  input: Float32Array,
  sourceRate: number,
  targetRate = 16000
): Float32Array {
  if (input.length === 0 || sourceRate <= 0 || targetRate <= 0) {
    return new Float32Array(0);
  }
  if (sourceRate === targetRate) {
    return new Float32Array(input);
  }
  const ratio = sourceRate / targetRate;
  const outLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLength);
  const lastIdx = input.length - 1;

  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[Math.min(idx, lastIdx)];
    const s1 = input[Math.min(idx + 1, lastIdx)];
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

/**
 * Extracts ONLY the `[startSec, endSec]` clip window, optionally applies simple mid/side
 * vocal emphasis (center-channel extraction), peak-normalizes audio, and resamples to 16 kHz mono.
 */
export function extractClipMono16k(opts: {
  left: Float32Array;
  right?: Float32Array;
  sampleRate: number;
  startSec: number;
  endSec: number;
  centerChannelIsolation?: boolean;
}): Float32Array {
  const { left, right, sampleRate, centerChannelIsolation = false } = opts;
  if (left.length === 0 || sampleRate <= 0) return new Float32Array(0);

  const safeStart = Math.max(0, opts.startSec);
  const safeEnd = Math.max(safeStart, opts.endSec);
  const startSample = Math.min(left.length, Math.floor(safeStart * sampleRate));
  const endSample = Math.min(left.length, Math.ceil(safeEnd * sampleRate));
  const sliceLen = Math.max(0, endSample - startSample);
  if (sliceLen === 0) return new Float32Array(0);

  const mono = new Float32Array(sliceLen);
  const hasStereo = Boolean(right && right.length >= endSample);

  let peak = 0;
  for (let i = 0; i < sliceLen; i++) {
    const l = left[startSample + i];
    let sample = l;
    if (hasStereo && right) {
      const r = right[startSample + i];
      if (centerChannelIsolation) {
        // Center-channel vocal emphasis: keep correlated mid energy and attenuate hard-panned instruments
        const mid = 0.5 * (l + r);
        const side = 0.5 * (l - r);
        const sideAtten = Math.min(0.65, Math.abs(side) * 0.8);
        sample = mid * (1 - sideAtten * 0.25);
      } else {
        sample = 0.5 * (l + r);
      }
    }
    mono[i] = sample;
    const abs = Math.abs(sample);
    if (abs > peak) peak = abs;
  }

  // Normalize volume safely (skip pure silence < 0.001)
  if (peak > 0.001 && peak < 0.98) {
    const gain = Math.min(8, 0.92 / peak);
    for (let i = 0; i < sliceLen; i++) {
      mono[i] = Math.max(-1, Math.min(1, mono[i] * gain));
    }
  }

  return resampleMonoLinear(mono, sampleRate, 16000);
}

/**
 * Slices 16 kHz mono PCM into <= 30 s chunks with small overlap for Whisper inference.
 */
export function sliceAudioIntoChunks(
  pcm16k: Float32Array,
  chunkSec = 30,
  overlapSec = 2,
  sampleRate = 16000
): Array<{ offsetSec: number; pcm: Float32Array }> {
  if (pcm16k.length === 0) return [];
  const chunkSamples = Math.max(sampleRate, Math.round(chunkSec * sampleRate));
  const overlapSamples = Math.max(0, Math.min(chunkSamples - sampleRate, Math.round(overlapSec * sampleRate)));
  const step = Math.max(sampleRate, chunkSamples - overlapSamples);

  if (pcm16k.length <= chunkSamples) {
    return [{ offsetSec: 0, pcm: pcm16k }];
  }

  const chunks: Array<{ offsetSec: number; pcm: Float32Array }> = [];
  for (let offset = 0; offset < pcm16k.length; offset += step) {
    const end = Math.min(pcm16k.length, offset + chunkSamples);
    chunks.push({
      offsetSec: Number((offset / sampleRate).toFixed(3)),
      pcm: pcm16k.subarray(offset, end),
    });
    if (end >= pcm16k.length) break;
  }
  return chunks;
}

export interface VadSegment {
  startSec: number;
  endSec: number;
  avgRms: number;
}

/**
 * Lightweight energy-based Voice Activity Detection (VAD) on 16 kHz mono PCM.
 * Identifies active vocal/speech regions so silent intros and instrumental interludes
 * are skipped before Whisper inference, dramatically reducing hallucinations.
 */
export function detectVoiceActivitySegments(
  pcm16k: Float32Array,
  sampleRate = 16000,
  opts?: {
    frameMs?: number;
    rmsThreshold?: number;
    minSpeechSec?: number;
    mergeGapSec?: number;
  }
): VadSegment[] {
  if (pcm16k.length === 0 || sampleRate <= 0) return [];
  const frameSamples = Math.max(160, Math.round((sampleRate * (opts?.frameMs ?? 50)) / 1000));
  const frameCount = Math.floor(pcm16k.length / frameSamples);
  if (frameCount === 0) return [];

  const frameRms = new Float32Array(frameCount);
  let maxRms = 0;
  for (let f = 0; f < frameCount; f++) {
    let sumSq = 0;
    const base = f * frameSamples;
    for (let i = 0; i < frameSamples; i++) {
      const s = pcm16k[base + i];
      sumSq += s * s;
    }
    const r = Math.sqrt(sumSq / frameSamples);
    frameRms[f] = r;
    if (r > maxRms) maxRms = r;
  }

  const threshold = opts?.rmsThreshold ?? Math.max(0.012, maxRms * 0.12);
  if (maxRms < threshold) return [];

  const frameSec = frameSamples / sampleRate;
  const minSpeechSec = opts?.minSpeechSec ?? 0.25;
  const mergeGapSec = opts?.mergeGapSec ?? 0.6;
  const raw: VadSegment[] = [];

  let activeStart = -1;
  let rmsAcc = 0;
  let rmsCnt = 0;

  for (let f = 0; f < frameCount; f++) {
    if (frameRms[f] >= threshold) {
      if (activeStart < 0) {
        activeStart = f;
        rmsAcc = 0;
        rmsCnt = 0;
      }
      rmsAcc += frameRms[f];
      rmsCnt++;
    } else if (activeStart >= 0) {
      const startSec = Number((activeStart * frameSec).toFixed(3));
      const endSec = Number((f * frameSec).toFixed(3));
      if (endSec - startSec >= minSpeechSec) {
        raw.push({ startSec, endSec, avgRms: Number((rmsAcc / Math.max(1, rmsCnt)).toFixed(4)) });
      }
      activeStart = -1;
    }
  }
  if (activeStart >= 0) {
    const startSec = Number((activeStart * frameSec).toFixed(3));
    const endSec = Number((frameCount * frameSec).toFixed(3));
    if (endSec - startSec >= minSpeechSec) {
      raw.push({ startSec, endSec, avgRms: Number((rmsAcc / Math.max(1, rmsCnt)).toFixed(4)) });
    }
  }

  const merged: VadSegment[] = [];
  for (const seg of raw) {
    const prev = merged[merged.length - 1];
    if (prev && seg.startSec - prev.endSec <= mergeGapSec) {
      prev.endSec = seg.endSec;
      prev.avgRms = Number(((prev.avgRms + seg.avgRms) * 0.5).toFixed(4));
    } else {
      merged.push({ ...seg });
    }
  }
  return merged;
}

export function isChunkSilentVad(pcm16k: Float32Array, sampleRate = 16000): boolean {
  return detectVoiceActivitySegments(pcm16k, sampleRate).length === 0;
}

const HALLUCINATION_PATTERNS: readonly RegExp[] = [
  /terima kasih (telah|sudah) menonton/i,
  /jangan lupa (like|subscribe|komen)/i,
  /thank(s| you) for watching/i,
  /please subscribe/i,
  /subtitles?\s+by\s+/i,
  /amara\.org/i,
  /mbc\s+뉴스/i,
  /^\s*(\.+|,+|-+|♪+|♫+|\*+|\?+)\s*$/,
  /^\s*\[?(music|musik|applause|laughter|silence|blank_audio)\]?\s*$/i,
];

function hasExcessiveWordRepetition(text: string): boolean {
  const words = text.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(Boolean);
  if (words.length < 4) return false;
  // Detect single word repeated 4+ times consecutively (e.g., "ya ya ya ya")
  let streak = 1;
  for (let i = 1; i < words.length; i++) {
    if (words[i] === words[i - 1]) {
      streak++;
      if (streak >= 4) return true;
    } else {
      streak = 1;
    }
  }
  // Detect low unique-word ratio on longer hallucinated loops
  const unique = new Set(words);
  if (words.length >= 8 && unique.size / words.length < 0.28) return true;
  return false;
}

/**
 * Filters common Whisper hallucinations (outro phrases, blank tokens, consecutive duplicate loops).
 */
export function filterWhisperHallucinations(lines: readonly LyricLine[]): LyricLine[] {
  const cleaned: LyricLine[] = [];
  let repeatCount = 0;

  for (const line of lines) {
    const text = (line.text || '').replace(/\s+/g, ' ').trim();
    if (!text || text.length < 2) continue;
    if (HALLUCINATION_PATTERNS.some((re) => re.test(text))) continue;
    if (hasExcessiveWordRepetition(text)) continue;

    const prev = cleaned[cleaned.length - 1];
    if (prev && prev.text.toLowerCase() === text.toLowerCase()) {
      repeatCount++;
      if (repeatCount >= 1) continue; // drop consecutive identical Whisper loop
    } else {
      repeatCount = 0;
    }

    cleaned.push({ ...line, text });
  }

  return cleaned;
}

/**
 * Groups word-level timestamps into lyric lines using pause gaps (> 0.6s) or max line length.
 */
export function groupWordsIntoLines(
  words: readonly LyricWord[],
  opts?: {
    maxPauseSec?: number;
    maxCharsPerLine?: number;
    maxWordsPerLine?: number;
    clipStartOffsetSec?: number;
  }
): LyricLine[] {
  const maxPauseSec = opts?.maxPauseSec ?? 0.6;
  const maxChars = opts?.maxCharsPerLine ?? 44;
  const maxWords = opts?.maxWordsPerLine ?? 9;
  const offset = opts?.clipStartOffsetSec ?? 0;

  const valid = words
    .map((w) => ({
      word: (w.word || '').trim(),
      startSec: Math.max(0, w.startSec + offset),
      endSec: Math.max(w.startSec + offset, w.endSec + offset),
      confidence: w.confidence,
    }))
    .filter((w) => w.word.length > 0);

  if (valid.length === 0) return [];

  const lines: LyricLine[] = [];
  let bucket: LyricWord[] = [];

  const flush = () => {
    if (bucket.length === 0) return;
    const text = bucket.map((b) => b.word).join(' ').replace(/\s+([,.;!?])/g, '$1').trim();
    const confValues = bucket
      .map((b) => b.confidence)
      .filter((c): c is number => typeof c === 'number' && Number.isFinite(c));
    const avgConf =
      confValues.length > 0
        ? confValues.reduce((a, b) => a + b, 0) / confValues.length
        : undefined;

    lines.push({
      time: Number(bucket[0].startSec.toFixed(3)),
      endTime: Number(bucket[bucket.length - 1].endSec.toFixed(3)),
      text,
      words: bucket,
      lowConfidence: avgConf !== undefined ? avgConf < 0.55 : false,
    });
    bucket = [];
  };

  for (const w of valid) {
    if (bucket.length === 0) {
      bucket.push(w);
      continue;
    }
    const prev = bucket[bucket.length - 1];
    const pause = w.startSec - prev.endSec;
    const nextTextLen = bucket.map((b) => b.word).join(' ').length + 1 + w.word.length;
    const endsSentence = /[.!?]$/.test(prev.word);

    if (pause > maxPauseSec || nextTextLen > maxChars || bucket.length >= maxWords || endsSentence) {
      flush();
    }
    bucket.push(w);
  }
  flush();

  return filterWhisperHallucinations(lines);
}

export function classifyTranscriptionError(err: unknown): ClassifiedTranscriptionError {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();

  if (lower.includes('model_download_declined') || lower.includes('declined')) {
    return {
      code: 'MODEL_DOWNLOAD_DECLINED',
      message: 'Unduhan model transkripsi dibatalkan oleh pengguna.',
      recoverable: true,
    };
  }
  if (lower.includes('out of memory') || lower.includes('oom') || lower.includes('allocation failed') || lower.includes('rangeerror')) {
    return {
      code: 'OUT_OF_MEMORY',
      message: 'Memori perangkat tidak cukup untuk ukuran model ini. Coba pilih model Whisper Tiny (~41 MB).',
      recoverable: true,
    };
  }
  if (lower.includes('audio_unavailable') || lower.includes('cors') || lower.includes('decode')) {
    return {
      code: 'AUDIO_UNAVAILABLE',
      message: 'Audio klip tidak bisa diakses untuk transkripsi. Unduh lagu ke Offline Deck dulu atau gunakan Ketuk-sinkron.',
      recoverable: true,
    };
  }
  if (lower.includes('abort') || lower.includes('cancel')) {
    return {
      code: 'WORKER_ABORTED',
      message: 'Transkripsi dibatalkan.',
      recoverable: true,
    };
  }
  if (lower.includes('no_webgpu')) {
    return {
      code: 'NO_WEBGPU_USING_WASM',
      message: 'WebGPU tidak tersedia; beralih otomatis ke mode CPU (WASM).',
      recoverable: true,
    };
  }
  return {
    code: 'TRANSCRIPTION_FAILED',
    message: 'Transkripsi otomatis gagal dijalankan. Gunakan Tempel lirik atau Ketuk-sinkron sebagai gantinya.',
    recoverable: true,
  };
}
