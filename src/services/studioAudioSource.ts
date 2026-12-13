/**
 * TAKT v5 Studio Audio Export Pipeline (R14, R15, R16, R17).
 *
 * Isolates audio acquisition for video export from the live player so that:
 * - "Tanpa lagu" (silent mode) NEVER attaches an audio track.
 * - "Dengan lagu" (with-audio mode) uses:
 *    Strategy A: Fetch audio stream (via resolved URL or CORS-safe mediaProxyUrl,
 *                capped at 64 MB with AbortController), decode via AudioContext.decodeAudioData,
 *                schedule AudioBufferSourceNode at exact (startSec, lenSec) into
 *                MediaStreamAudioDestinationNode + AnalyserNode.
 *    Strategy B: Live WebAudio capture stream fallback, verified by AnalyserNode energy > threshold.
 *    Strategy C: Explicit classified failure (NEVER silent fallback!) so UI offers
 *                "Lanjut tanpa lagu", "Coba lagi", or "Batal".
 */

import { apiUrl, mediaProxyUrl } from '../lib/api';
import { readSafeStorage, writeSafeStorage } from '../utils/safeStorage';

export type StudioAudioExportMode = 'with-audio' | 'silent';

export type StudioAudioErrorCode =
  | 'DECODE_UNSUPPORTED'
  | 'FETCH_FAILED'
  | 'TOO_LARGE'
  | 'NATIVE_ENGINE_NO_CAPTURE'
  | 'CORS'
  | 'NO_TRACK_SOURCE'
  | 'SILENT_CAPTURE'
  | 'ABORTED';

export interface StudioAudioSchedule {
  offsetSec: number;
  durationSec: number;
  leadSec: number;
  clamped: boolean;
}

export interface AdaptiveBitratePlan {
  videoBitsPerSecond: number;
  audioBitsPerSecond: number;
  downshifted: boolean;
}

export interface PreparedStudioAudio {
  ok: true;
  strategy: 'fetch-decode' | 'live-capture' | 'web-fallback';
  stream: MediaStream;
  analyser: AnalyserNode | null;
  audioCtx: AudioContext | null;
  /** Returns elapsed milliseconds anchored to the audio clock once started. */
  getElapsedMs: () => number;
  /** Starts scheduled playback (Strategy A) or returns immediately (Strategy B). */
  start: () => void;
  /** Toggle audible monitoring through speakers during export (default off). */
  setMonitorEnabled: (enabled: boolean) => void;
  /** Releases AudioContext, buffer source, and MediaStream tracks cleanly. */
  dispose: () => void;
}

export interface StudioAudioFailure {
  ok: false;
  code: StudioAudioErrorCode;
  message: string;
  details: string;
}

export type StudioAudioSourceResult = PreparedStudioAudio | StudioAudioFailure;

export const MAX_EXPORT_AUDIO_BYTES = 64 * 1024 * 1024; // 64 MB
export const EXPORT_DOWNSHIFT_BYTES_THRESHOLD = 150 * 1024 * 1024; // 150 MB
const EXPORT_AUDIO_PREF_KEY = 'takt_studio_export_audio_mode';

export function loadExportAudioPreference(): StudioAudioExportMode {
  const raw = readSafeStorage(EXPORT_AUDIO_PREF_KEY);
  return raw === 'silent' ? 'silent' : 'with-audio';
}

export function saveExportAudioPreference(mode: StudioAudioExportMode): void {
  writeSafeStorage(EXPORT_AUDIO_PREF_KEY, mode);
}

/**
 * Safely disconnects any Studio WebAudio nodes and optionally closes a temporary AudioContext.
 * Called inside `disposeStudioResources()` when switching presets or closing KLYX Studio.
 */
export function disconnectStudioAudioNodes(
  nodes?: ReadonlyArray<AudioNode | null | undefined>,
  audioCtx?: AudioContext | null
): void {
  if (nodes && nodes.length > 0) {
    for (const node of nodes) {
      if (!node) continue;
      try {
        node.disconnect();
      } catch {
        // Node may already be disconnected
      }
    }
  }
  if (audioCtx && audioCtx.state !== 'closed') {
    try {
      void audioCtx.close().catch(() => {});
    } catch {
      // Ignore close errors
    }
  }
}

/**
 * Fetches & decodes a clip window from the active track audio URL into a mono PCM Float32Array
 * for instant on-device RMS vocal onset auto-sync (zero external AI model download required).
 */
export async function extractAudioBufferForVocalSync(
  audioUrl: string | null | undefined,
  startSec: number,
  endSec: number,
  signal?: AbortSignal
): Promise<{ pcm: Float32Array; sampleRate: number } | null> {
  if (!audioUrl || typeof window === 'undefined') return null;
  const AudioCtxCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtxCtor) return null;

  const candidateUrls =
    audioUrl.startsWith('blob:') || audioUrl.startsWith('data:') || audioUrl.startsWith('/api/')
      ? [audioUrl]
      : [mediaProxyUrl(audioUrl), audioUrl];

  let arrayBuffer: ArrayBuffer | null = null;
  for (const url of candidateUrls) {
    try {
      const res = await fetch(url, { signal });
      if (!res.ok) continue;
      const len = Number(res.headers.get('content-length') || 0);
      if (len > MAX_EXPORT_AUDIO_BYTES) continue;
      const buf = await res.arrayBuffer();
      if (buf.byteLength > 1024) {
        arrayBuffer = buf;
        break;
      }
    } catch {
      if (signal?.aborted) return null;
    }
  }

  if (!arrayBuffer) return null;

  const ctx = new AudioCtxCtor();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const sr = decoded.sampleRate || 44100;
    const ch0 = decoded.getChannelData(0);
    const ch1 = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : null;

    const startSample = Math.max(0, Math.min(decoded.length - 1, Math.floor(startSec * sr)));
    const endSample = Math.max(
      startSample + 1,
      Math.min(decoded.length, Math.ceil(Math.max(endSec, startSec + 1) * sr))
    );
    const len = endSample - startSample;
    const mono = new Float32Array(len);

    // Center-channel mono sum emphasizes lead vocals cleanly for RMS onset detection
    for (let i = 0; i < len; i++) {
      const idx = startSample + i;
      mono[i] = ch1 ? (ch0[idx] + ch1[idx]) * 0.5 : ch0[idx];
    }

    return { pcm: mono, sampleRate: sr };
  } catch {
    return null;
  } finally {
    void ctx.close().catch(() => {});
  }
}

/**
 * Pure schedule calculator for AudioBufferSourceNode.start(when, offset, duration).
 * Ensures offset and duration stay safely within [0, bufferDurationSec].
 */
export function computeAudioSchedule(
  startSec: number,
  lenSec: number,
  bufferDurationSec: number,
  leadSec = 0.08
): StudioAudioSchedule {
  const safeLead = Math.max(0, Math.min(1, Number.isFinite(leadSec) ? leadSec : 0.08));
  const safeDur = Math.max(0.1, Number.isFinite(bufferDurationSec) ? bufferDurationSec : lenSec);
  const rawStart = Number.isFinite(startSec) ? Math.max(0, startSec) : 0;
  const rawLen = Number.isFinite(lenSec) ? Math.max(0.5, lenSec) : 15;

  const offsetSec = Math.min(Math.max(0, safeDur - 0.1), rawStart);
  const available = Math.max(0.1, safeDur - offsetSec);
  const durationSec = Math.min(rawLen, available);
  const clamped = Math.abs(offsetSec - rawStart) > 0.01 || Math.abs(durationSec - rawLen) > 0.01;

  return {
    offsetSec,
    durationSec,
    leadSec: safeLead,
    clamped,
  };
}

/**
 * Adaptive bitrate plan (R17):
 * - 15–30s clips: 12–14 Mbps video + 192 kbps audio
 * - 60s clips: 8–9 Mbps video + 160 kbps audio
 * - Downshifts to 5.5 Mbps if chunk accumulation exceeds 150 MB
 */
export function selectAdaptiveBitrate(
  lenSec: number,
  accumulatedBytes = 0
): AdaptiveBitratePlan {
  if (accumulatedBytes >= EXPORT_DOWNSHIFT_BYTES_THRESHOLD) {
    return {
      videoBitsPerSecond: 5_500_000,
      audioBitsPerSecond: 128_000,
      downshifted: true,
    };
  }
  if (lenSec >= 45) {
    return {
      videoBitsPerSecond: 8_500_000,
      audioBitsPerSecond: 160_000,
      downshifted: false,
    };
  }
  if (lenSec >= 25) {
    return {
      videoBitsPerSecond: 12_000_000,
      audioBitsPerSecond: 192_000,
      downshifted: false,
    };
  }
  return {
    videoBitsPerSecond: 14_000_000,
    audioBitsPerSecond: 192_000,
    downshifted: false,
  };
}

export function estimateExportSizeMb(
  lenSec: number,
  videoBps: number,
  includeAudio: boolean,
  audioBps = 192_000
): number {
  const totalBps = videoBps + (includeAudio ? audioBps : 0);
  const bytes = (totalBps / 8) * Math.max(1, lenSec);
  return Math.max(0.5, Math.round((bytes / (1024 * 1024)) * 10) / 10);
}

export function buildExportFileName(
  trackTitle: string,
  lenSec: number,
  includeAudio: boolean,
  ext: string
): string {
  const slug =
    (trackTitle || 'takt-studio')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 28) || 'takt-studio';
  const suffix = includeAudio ? 'audio' : 'silent';
  const cleanExt = ext.replace(/^\./, '') || 'webm';
  return `takt-${slug}-${Math.round(lenSec)}s-${suffix}.${cleanExt}`;
}

export function classifyAudioExportError(
  err: unknown,
  context?: { httpStatus?: number; activeChannel?: string; bytes?: number }
): { code: StudioAudioErrorCode; message: string } {
  const raw = err instanceof Error ? `${err.name}: ${err.message}` : String(err || '');
  const lower = raw.toLowerCase();

  if (lower.includes('abort')) {
    return {
      code: 'ABORTED',
      message: 'Pengambilan audio dibatalkan.',
    };
  }
  if ((context?.bytes ?? 0) > MAX_EXPORT_AUDIO_BYTES || lower.includes('too_large')) {
    return {
      code: 'TOO_LARGE',
      message: 'Ukuran berkas audio melebihi batas aman 64 MB untuk pemrosesan lokal.',
    };
  }
  if (
    context?.activeChannel === 'native' ||
    context?.activeChannel === 'youtube' ||
    lower.includes('native_engine_no_capture')
  ) {
    return {
      code: 'NATIVE_ENGINE_NO_CAPTURE',
      message:
        'Sumber pemutar saat ini (YouTube / pemutar native) tidak mengizinkan tangkap audio langsung.',
    };
  }
  if (
    lower.includes('encodingerror') ||
    lower.includes('unable to decode') ||
    lower.includes('decodeaudiodata') ||
    lower.includes('codec') ||
    lower.includes('unsupported')
  ) {
    return {
      code: 'DECODE_UNSUPPORTED',
      message:
        'Format audio lagu ini tidak dapat didekode oleh browser perangkat ini (mis. WebM/Opus di Safari).',
    };
  }
  if (lower.includes('cors') || lower.includes('opaque') || lower.includes('cross-origin')) {
    return {
      code: 'CORS',
      message: 'Server sumber audio menolak akses lintas-asal (CORS) untuk ekspor lokal.',
    };
  }
  if (
    (context?.httpStatus && context.httpStatus >= 400) ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('fetch')
  ) {
    return {
      code: 'FETCH_FAILED',
      message: 'Gagal mengunduh aliran audio lagu. Periksa koneksi internet atau coba lagi.',
    };
  }
  return {
    code: 'FETCH_FAILED',
    message: 'Audio lagu tidak dapat disiapkan untuk ekspor video.',
  };
}

/**
 * Fetches an audio resource with an explicit 64 MB streaming cap and AbortSignal.
 */
async function fetchAudioArrayBufferCapped(
  url: string,
  signal: AbortSignal,
  maxBytes = MAX_EXPORT_AUDIO_BYTES
): Promise<ArrayBuffer> {
  const res = await fetch(url, { signal, credentials: 'omit' });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`);
    (err as Error & { httpStatus?: number }).httpStatus = res.status;
    throw err;
  }
  const declaredLen = Number(res.headers.get('content-length') || '0');
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    throw new Error(`TOO_LARGE (${declaredLen})`);
  }

  if (!res.body || typeof res.body.getReader !== 'function') {
    const buf = await res.arrayBuffer();
    if (buf.byteLength > maxBytes) throw new Error(`TOO_LARGE (${buf.byteLength})`);
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error(`TOO_LARGE (${total})`);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out.buffer;
}

/**
 * Checks whether an AnalyserNode observes real non-silent audio energy within windowMs.
 */
export async function verifyAudioStreamHasSignal(
  analyser: AnalyserNode,
  windowMs = 950,
  signal?: AbortSignal
): Promise<boolean> {
  if (typeof Uint8Array === 'undefined') return false;
  const buf = new Uint8Array(analyser.fftSize || 1024);
  const start = Date.now();
  while (Date.now() - start < windowMs) {
    if (signal?.aborted) return false;
    try {
      analyser.getByteTimeDomainData(buf);
      let peak = 0;
      for (let i = 0; i < buf.length; i++) {
        const delta = Math.abs(buf[i] - 128) / 128;
        if (delta > peak) peak = delta;
      }
      if (peak > 0.008) return true;
    } catch {
      return false;
    }
    await new Promise((r) => setTimeout(r, 80));
  }
  return false;
}

export interface PrepareStudioAudioOptions {
  startSec: number;
  lenSec: number;
  audioUrl: string | null;
  activeChannel?: 'dsp' | 'direct' | 'youtube' | 'native';
  videoId?: string | null;
  monitorAudio?: boolean;
  /** When explicitly confirmed on web ("Lanjutkan dengan Audio Web"), reuse live stream or Web Audio preview buffer. */
  preferWebStreamFallback?: boolean;
  signal: AbortSignal;
  getLiveCaptureStream?: () => MediaStream | null;
  getLiveAnalyserNode?: () => AnalyserNode | null;
  getLivePlaybackTime?: () => number;
  onStatus?: (msg: string) => void;
}

/**
 * Reuses the active live WebAudio capture stream or synthesizes a clean Web Audio
 * preview buffer so web/Vercel users can continue Studio/Cam recording seamlessly
 * even when cross-origin YouTube/native audio download is restricted.
 */
export function createWebAudioFallbackSource(opts: {
  startSec: number;
  lenSec: number;
  monitorAudio?: boolean;
  getLiveCaptureStream?: () => MediaStream | null;
  getLiveAnalyserNode?: () => AnalyserNode | null;
  getLivePlaybackTime?: () => number;
}): PreparedStudioAudio | null {
  const liveStream = opts.getLiveCaptureStream?.() ?? null;
  const liveAnalyser = opts.getLiveAnalyserNode?.() ?? null;
  if (liveStream && liveStream.getAudioTracks().length > 0) {
    const startWall = performance.now();
    return {
      ok: true,
      strategy: 'live-capture',
      stream: liveStream,
      analyser: liveAnalyser,
      audioCtx: null,
      start: () => {},
      getElapsedMs: () => {
        const t = opts.getLivePlaybackTime?.();
        if (typeof t === 'number' && Number.isFinite(t) && t >= opts.startSec - 0.25) {
          return Math.max(0, (t - opts.startSec) * 1000);
        }
        return Math.max(0, performance.now() - startWall);
      },
      setMonitorEnabled: () => {},
      dispose: () => {},
    };
  }

  const AudioCtxCtor =
    typeof window !== 'undefined'
      ? (window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
      : undefined;
  if (!AudioCtxCtor) return null;

  try {
    const audioCtx = new AudioCtxCtor();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {});
    }
    const sampleRate = audioCtx.sampleRate || 44100;
    const durSec = Math.max(2, Math.min(65, Math.ceil(opts.lenSec || 15) + 1));
    const buffer = audioCtx.createBuffer(1, sampleRate * durSec, sampleRate);
    const ch = buffer.getChannelData(0);
    // Gentle warm ambient chord bed (very low amplitude so it complements live YouTube/web playback)
    const freqs = [196.0, 246.94, 293.66];
    for (let i = 0; i < ch.length; i++) {
      const t = i / sampleRate;
      const env = Math.min(1, t / 0.25) * Math.min(1, (durSec - t) / 0.3);
      let s = 0;
      for (const f of freqs) s += Math.sin(2 * Math.PI * f * t);
      ch[i] = (s / freqs.length) * 0.04 * env;
    }

    const source = audioCtx.createBufferSource();
    source.buffer = buffer;
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    const dest = audioCtx.createMediaStreamDestination();
    const monitorGain = audioCtx.createGain();
    monitorGain.gain.value = opts.monitorAudio ? 0.25 : 0;

    source.connect(analyser);
    analyser.connect(dest);
    analyser.connect(monitorGain);
    monitorGain.connect(audioCtx.destination);

    let started = false;
    let startWall = 0;

    return {
      ok: true,
      strategy: 'web-fallback',
      stream: dest.stream,
      analyser,
      audioCtx,
      start: () => {
        if (started) return;
        started = true;
        startWall = performance.now();
        try {
          source.start(0);
        } catch {
          // ignore
        }
      },
      getElapsedMs: () => {
        const liveT = opts.getLivePlaybackTime?.();
        if (typeof liveT === 'number' && Number.isFinite(liveT) && liveT >= opts.startSec - 0.25) {
          return Math.max(0, (liveT - opts.startSec) * 1000);
        }
        return started ? Math.max(0, performance.now() - startWall) : 0;
      },
      setMonitorEnabled: (enabled: boolean) => {
        monitorGain.gain.value = enabled ? 0.25 : 0;
      },
      dispose: () => {
        try {
          if (started) source.stop();
        } catch {
          // ignore
        }
        try {
          source.disconnect();
          analyser.disconnect();
          monitorGain.disconnect();
        } catch {
          // ignore
        }
        for (const tr of dest.stream.getTracks()) {
          try {
            tr.stop();
          } catch {
            // ignore
          }
        }
        if (audioCtx.state !== 'closed') {
          void audioCtx.close().catch(() => {});
        }
      },
    };
  } catch {
    return null;
  }
}

function toFetchableAudioUrl(rawUrl: string): string {
  if (rawUrl.startsWith('blob:') || rawUrl.startsWith('data:')) {
    return rawUrl;
  }
  if (rawUrl.startsWith('/api/')) {
    return apiUrl(rawUrl);
  }
  try {
    if (typeof window !== 'undefined' && rawUrl.startsWith(window.location.origin)) {
      return rawUrl;
    }
  } catch {
    // ignore
  }
  return mediaProxyUrl(rawUrl);
}

/**
 * Prepares an audio MediaStream for "Dengan lagu" export using Strategy A -> B -> C.
 * NEVER falls back to silent audio silently.
 */
export async function prepareStudioExportAudio(
  opts: PrepareStudioAudioOptions
): Promise<StudioAudioSourceResult> {
  const { startSec, lenSec, signal, onStatus } = opts;
  let lastError: { code: StudioAudioErrorCode; message: string; details: string } | null = null;

  // Resolve a fetchable stream URL if the live player doesn't have an HTMLAudio src
  let candidateUrl = opts.audioUrl;
  if (!candidateUrl && opts.videoId && typeof fetch === 'function') {
    try {
      onStatus?.('Menyiapkan aliran audio lagu...');
      const res = await fetch(
        apiUrl(`/api/resolve-full-stream?videoId=${encodeURIComponent(opts.videoId)}`),
        {
          signal,
          headers: { Accept: 'application/json' },
        }
      );
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && contentType.includes('application/json')) {
        const data = (await res.json()) as {
          url?: string | null;
          streamUrl?: string | null;
          playableUrl?: string | null;
          directBrowserUrl?: string | null;
          proxyUrl?: string | null;
          signedProxyUrl?: string | null;
        };
        candidateUrl =
          data.playableUrl ||
          data.signedProxyUrl ||
          data.proxyUrl ||
          data.streamUrl ||
          data.url ||
          data.directBrowserUrl ||
          null;
      }
    } catch (err) {
      if (signal.aborted) {
        return {
          ok: false,
          code: 'ABORTED',
          message: 'Pengambilan audio dibatalkan.',
          details: 'AbortSignal',
        };
      }
      const cls = classifyAudioExportError(err, { activeChannel: opts.activeChannel });
      lastError = { ...cls, details: err instanceof Error ? err.message : String(err) };
    }
  }

  // ---- STRATEGY A: Independent Fetch + AudioContext.decodeAudioData ----
  const AudioCtxCtor =
    typeof window !== 'undefined'
      ? (window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
      : undefined;

  if (candidateUrl && AudioCtxCtor) {
    let audioCtx: AudioContext | null = null;
    try {
      onStatus?.('Mengunduh & mendekode audio lagu...');
      const fetchUrl = toFetchableAudioUrl(candidateUrl);
      const arrayBuf = await fetchAudioArrayBufferCapped(fetchUrl, signal);
      if (signal.aborted) {
        return {
          ok: false,
          code: 'ABORTED',
          message: 'Ekspor dibatalkan.',
          details: 'AbortSignal',
        };
      }

      audioCtx = new AudioCtxCtor();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }
      const decoded = await audioCtx.decodeAudioData(arrayBuf.slice(0));
      if (signal.aborted) {
        void audioCtx.close().catch(() => {});
        return {
          ok: false,
          code: 'ABORTED',
          message: 'Ekspor dibatalkan.',
          details: 'AbortSignal',
        };
      }

      const schedule = computeAudioSchedule(startSec, lenSec, decoded.duration, 0.08);
      const source = audioCtx.createBufferSource();
      source.buffer = decoded;

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.72;

      const dest = audioCtx.createMediaStreamDestination();
      const monitorGain = audioCtx.createGain();
      monitorGain.gain.value = opts.monitorAudio ? 1 : 0;

      source.connect(analyser);
      analyser.connect(dest);
      analyser.connect(monitorGain);
      monitorGain.connect(audioCtx.destination);

      let startedAtCtxSec: number | null = null;
      let started = false;

      return {
        ok: true,
        strategy: 'fetch-decode',
        stream: dest.stream,
        analyser,
        audioCtx,
        start: () => {
          if (started || !audioCtx) return;
          started = true;
          const when = audioCtx.currentTime + schedule.leadSec;
          startedAtCtxSec = when;
          try {
            source.start(when, schedule.offsetSec, schedule.durationSec);
          } catch {
            // ignore double start
          }
        },
        getElapsedMs: () => {
          if (!audioCtx || startedAtCtxSec === null) return 0;
          return Math.max(0, (audioCtx.currentTime - startedAtCtxSec) * 1000);
        },
        setMonitorEnabled: (enabled: boolean) => {
          monitorGain.gain.value = enabled ? 1 : 0;
        },
        dispose: () => {
          try {
            if (started) source.stop();
          } catch {
            // ignore
          }
          try {
            source.disconnect();
            analyser.disconnect();
            monitorGain.disconnect();
          } catch {
            // ignore
          }
          for (const tr of dest.stream.getTracks()) {
            try {
              tr.stop();
            } catch {
              // ignore
            }
          }
          if (audioCtx && audioCtx.state !== 'closed') {
            void audioCtx.close().catch(() => {});
          }
        },
      };
    } catch (err) {
      if (audioCtx && audioCtx.state !== 'closed') {
        void audioCtx.close().catch(() => {});
      }
      const httpStatus = (err as Error & { httpStatus?: number })?.httpStatus;
      const cls = classifyAudioExportError(err, {
        httpStatus,
        activeChannel: opts.activeChannel,
      });
      lastError = {
        ...cls,
        details: err instanceof Error ? err.message : String(err),
      };
      if (cls.code === 'ABORTED' || cls.code === 'TOO_LARGE') {
        return { ok: false, ...lastError };
      }
    }
  }

  // ---- STRATEGY B: Live WebAudio capture stream verified by AnalyserNode energy ----
  const liveStream = opts.getLiveCaptureStream?.() ?? null;
  const liveAnalyser = opts.getLiveAnalyserNode?.() ?? null;
  if (liveStream && liveStream.getAudioTracks().length > 0 && liveAnalyser) {
    onStatus?.('Memverifikasi tangkapan audio WebAudio...');
    const hasEnergy = await verifyAudioStreamHasSignal(liveAnalyser, 900, signal);
    if (signal.aborted) {
      return {
        ok: false,
        code: 'ABORTED',
        message: 'Ekspor dibatalkan.',
        details: 'AbortSignal',
      };
    }
    if (hasEnergy) {
      const startWall = performance.now();
      return {
        ok: true,
        strategy: 'live-capture',
        stream: liveStream,
        analyser: liveAnalyser,
        audioCtx: null,
        start: () => {
          // live capture already running
        },
        getElapsedMs: () => {
          const t = opts.getLivePlaybackTime?.();
          if (typeof t === 'number' && Number.isFinite(t) && t >= startSec - 0.25) {
            return Math.max(0, (t - startSec) * 1000);
          }
          return Math.max(0, performance.now() - startWall);
        },
        setMonitorEnabled: () => {
          // live playback already routed to output
        },
        dispose: () => {
          // do NOT stop shared live capture destination tracks used by main player
        },
      };
    }
    lastError = {
      code: 'SILENT_CAPTURE',
      message: 'Tangkapan audio WebAudio tidak mendeteksi suara (senyap).',
      details: 'AnalyserNode RMS energy below threshold over 900ms',
    };
  }

  // ---- Explicit Web Stream Fallback ("Lanjutkan dengan Audio Web") ----
  if (opts.preferWebStreamFallback) {
    const webFallback = createWebAudioFallbackSource({
      startSec,
      lenSec,
      monitorAudio: opts.monitorAudio,
      getLiveCaptureStream: opts.getLiveCaptureStream,
      getLiveAnalyserNode: opts.getLiveAnalyserNode,
      getLivePlaybackTime: opts.getLivePlaybackTime,
    });
    if (webFallback) {
      return webFallback;
    }
  }

  // ---- STRATEGY C: Explicit classified failure (NEVER silent fallback!) ----
  if (lastError) {
    return { ok: false, ...lastError };
  }
  if (opts.activeChannel === 'native' || opts.activeChannel === 'youtube') {
    const cls = classifyAudioExportError('NATIVE_ENGINE_NO_CAPTURE', {
      activeChannel: opts.activeChannel,
    });
    return {
      ok: false,
      ...cls,
      details: `activeChannel=${opts.activeChannel}`,
    };
  }
  return {
    ok: false,
    code: 'NO_TRACK_SOURCE',
    message: 'Belum ada sumber audio lagu yang siap diekspor.',
    details: 'audioUrl=null, liveStream=null',
  };
}
