import { Capacitor, registerPlugin } from '@capacitor/core';
import { mediaProxyUrl } from '../../lib/api';
import { getOfflineBlob } from '../../db/offlineStore';
import type { Track } from '../../types/music';

/**
 * KLYX Real Audio & Media File Share Exporter (ZERO URL/Link Sharing):
 * - Exports 15–30s audio clips (with smooth cosine fade-in / fade-out) or full tracks
 *   into real audio files (`.m4a` / `.mp3` / `.wav`) embedded with ID3v2.3 / RIFF INFO metadata
 *   (title, artist, album, and optional album artwork cover).
 * - Shares real media files (`image/png`, `video/mp4`, `video/webm`, `audio/mp4`, `audio/mpeg`, `audio/wav`)
 *   via Capacitor native `Share` file URI or Web Share API (`navigator.share({ files: [file] })`),
 *   falling back to direct local file download. NEVER sends raw URLs or text links.
 */

export type AudioExportFormat = 'm4a' | 'mp3' | 'wav';
export type AudioExportMode = 'clip' | 'full';

export interface AudioShareMetadata {
  title: string;
  artist: string;
  album?: string;
  artworkBytes?: Uint8Array | null;
  artworkMime?: 'image/jpeg' | 'image/png';
}

export interface AudioClipExportOptions {
  track: Track;
  audioUrl?: string | null;
  mode: AudioExportMode;
  /** Clip start in seconds (used when mode === 'clip'). */
  startSec?: number;
  /** Clip duration 15–30s (clamped when mode === 'clip'). */
  clipDurationSec?: number;
  /** Fade-in & fade-out duration in seconds (default 1.2s for clips). */
  fadeSec?: number;
  preferredFormat?: AudioExportFormat;
  signal?: AbortSignal;
}

export interface ExportedAudioFileResult {
  file: File;
  blob: Blob;
  mimeType: string;
  format: AudioExportFormat;
  durationSec: number;
  sizeBytes: number;
  hasId3Metadata: boolean;
}

interface CapacitorSharePlugin {
  share(options: {
    title?: string;
    dialogTitle?: string;
    files?: string[];
  }): Promise<{ activityType?: string }>;
}

interface CapacitorFilesystemPlugin {
  writeFile(options: {
    path: string;
    data: string;
    directory?: string;
  }): Promise<{ uri: string }>;
}

interface CapacitorTaktPlayerFilePlugin {
  saveAudioFile?(opts: {
    id: string;
    base64: string;
    subdir: 'offline' | 'studio';
    ext: string;
  }): Promise<{ uri: string; sizeBytes: number }>;
}

const NativeSharePlugin = registerPlugin<CapacitorSharePlugin>('Share');
const NativeFilesystemPlugin = registerPlugin<CapacitorFilesystemPlugin>('Filesystem');
const NativeTaktFilePlugin = registerPlugin<CapacitorTaktPlayerFilePlugin>('TaktPlayer');

function encodeSyncsafe32(value: number): Uint8Array {
  return new Uint8Array([
    (value >>> 21) & 0x7f,
    (value >>> 14) & 0x7f,
    (value >>> 7) & 0x7f,
    value & 0x7f,
  ]);
}

function encodeUint32BE(value: number): Uint8Array {
  return new Uint8Array([
    (value >>> 24) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 8) & 0xff,
    value & 0xff,
  ]);
}

function makeId3TextFrame(frameId: string, text: string): Uint8Array {
  const clean = (text || '').trim();
  const payloadBytes = new TextEncoder().encode(clean);
  // Frame encoding byte 0x03 = UTF-8 (supported broadly across ID3v2.3/v2.4 players)
  const bodySize = 1 + payloadBytes.length;
  const out = new Uint8Array(10 + bodySize);
  for (let i = 0; i < 4; i++) out[i] = frameId.charCodeAt(i);
  out.set(encodeUint32BE(bodySize), 4);
  out[8] = 0;
  out[9] = 0;
  out[10] = 0x03;
  out.set(payloadBytes, 11);
  return out;
}

function makeId3ApicFrame(
  artworkBytes: Uint8Array,
  mime: 'image/jpeg' | 'image/png' = 'image/jpeg'
): Uint8Array {
  const mimeBytes = new TextEncoder().encode(mime);
  // [encoding=0x00][mime\0][pictureType=0x03 Front Cover][desc=\0][imageBytes]
  const bodySize = 1 + mimeBytes.length + 1 + 1 + 1 + artworkBytes.length;
  const out = new Uint8Array(10 + bodySize);
  const id = 'APIC';
  for (let i = 0; i < 4; i++) out[i] = id.charCodeAt(i);
  out.set(encodeUint32BE(bodySize), 4);
  let pos = 10;
  out[pos++] = 0x00;
  out.set(mimeBytes, pos);
  pos += mimeBytes.length;
  out[pos++] = 0x00; // NUL terminator for mime
  out[pos++] = 0x03; // Front cover
  out[pos++] = 0x00; // Empty description NUL
  out.set(artworkBytes, pos);
  return out;
}

/**
 * Builds a standards-compliant binary ID3v2 tag (`ID3` header + `TIT2`, `TPE1`, `TALB`, optional `APIC`).
 */
export function buildId3v2Tag(meta: AudioShareMetadata): Uint8Array {
  const frames: Uint8Array[] = [
    makeId3TextFrame('TIT2', meta.title || 'KLYX Audio'),
    makeId3TextFrame('TPE1', meta.artist || 'KLYX Artist'),
    makeId3TextFrame('TALB', meta.album || 'KLYX Music'),
  ];
  if (meta.artworkBytes && meta.artworkBytes.byteLength > 0) {
    frames.push(makeId3ApicFrame(meta.artworkBytes, meta.artworkMime || 'image/jpeg'));
  }

  const totalFramesSize = frames.reduce((acc, f) => acc + f.byteLength, 0);
  const tag = new Uint8Array(10 + totalFramesSize);
  // "ID3" v2.3.0 flags=0
  tag[0] = 0x49; // 'I'
  tag[1] = 0x44; // 'D'
  tag[2] = 0x33; // '3'
  tag[3] = 0x03; // major version 3
  tag[4] = 0x00; // revision 0
  tag[5] = 0x00; // flags
  tag.set(encodeSyncsafe32(totalFramesSize), 6);

  let offset = 10;
  for (const frame of frames) {
    tag.set(frame, offset);
    offset += frame.byteLength;
  }
  return tag;
}

/**
 * Applies smooth raised-cosine fade-in and fade-out in-place onto interleaved or mono PCM samples.
 */
export function applyCosineFadeInOut(
  samples: Float32Array,
  sampleRate: number,
  fadeSec = 1.2
): Float32Array {
  const len = samples.length;
  if (len === 0 || fadeSec <= 0) return samples;
  const fadeSamples = Math.min(Math.floor(len / 2), Math.floor(fadeSec * Math.max(8000, sampleRate)));
  if (fadeSamples <= 1) return samples;

  for (let i = 0; i < fadeSamples; i++) {
    const t = i / (fadeSamples - 1);
    const gain = 0.5 - 0.5 * Math.cos(Math.PI * t);
    samples[i] *= gain;
    samples[len - 1 - i] *= gain;
  }
  return samples;
}

function makeRiffInfoSubchunk(id: string, value: string): Uint8Array {
  const raw = new TextEncoder().encode(`${(value || '').trim()}\0`);
  const paddedLen = raw.byteLength % 2 === 0 ? raw.byteLength : raw.byteLength + 1;
  const chunk = new Uint8Array(8 + paddedLen);
  for (let i = 0; i < 4; i++) chunk[i] = id.charCodeAt(i);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(4, raw.byteLength, true);
  chunk.set(raw, 8);
  return chunk;
}

/**
 * Encodes stereo/mono Float32 PCM channels into a 16-bit PCM WAV binary buffer with embedded
 * RIFF `LIST/INFO` metadata (`INAM` title, `IART` artist, `IPRD` album).
 */
export function encodePcmToWavWithMetadata(
  channels: readonly Float32Array[],
  sampleRate: number,
  meta: AudioShareMetadata
): Uint8Array {
  const numChannels = Math.max(1, Math.min(2, channels.length));
  const length = channels[0]?.length || 0;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;

  // Build RIFF LIST/INFO metadata chunk
  const infoSubchunks = [
    makeRiffInfoSubchunk('INAM', meta.title || 'KLYX Audio'),
    makeRiffInfoSubchunk('IART', meta.artist || 'KLYX Artist'),
    makeRiffInfoSubchunk('IPRD', meta.album || 'KLYX Music'),
  ];
  const infoBodyLen = 4 + infoSubchunks.reduce((s, c) => s + c.byteLength, 0);
  const infoChunk = new Uint8Array(8 + infoBodyLen);
  infoChunk.set(new TextEncoder().encode('LIST'), 0);
  new DataView(infoChunk.buffer).setUint32(4, infoBodyLen, true);
  infoChunk.set(new TextEncoder().encode('INFO'), 8);
  let infoPos = 12;
  for (const sub of infoSubchunks) {
    infoChunk.set(sub, infoPos);
    infoPos += sub.byteLength;
  }

  const totalSize = 44 + dataSize + infoChunk.byteLength;
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);
  const writeStr = (pos: number, s: string) => {
    for (let i = 0; i < s.length; i++) out[pos + i] = s.charCodeAt(i);
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, totalSize - 8, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i] || 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  out.set(infoChunk, 44 + dataSize);
  return out;
}

/**
 * Prepends an ID3v2.3 metadata block (title, artist, album, optional artwork) to raw MP3 audio bytes.
 */
export function wrapAudioBytesWithId3(
  rawAudioBytes: Uint8Array,
  meta: AudioShareMetadata
): Uint8Array {
  // Strip existing ID3v2 header if present to avoid duplicate headers
  let payload = rawAudioBytes;
  if (
    rawAudioBytes.byteLength > 10 &&
    rawAudioBytes[0] === 0x49 &&
    rawAudioBytes[1] === 0x44 &&
    rawAudioBytes[2] === 0x33
  ) {
    const existingSize =
      ((rawAudioBytes[6] & 0x7f) << 21) |
      ((rawAudioBytes[7] & 0x7f) << 14) |
      ((rawAudioBytes[8] & 0x7f) << 7) |
      (rawAudioBytes[9] & 0x7f);
    if (10 + existingSize < rawAudioBytes.byteLength) {
      payload = rawAudioBytes.subarray(10 + existingSize);
    }
  }

  const tag = buildId3v2Tag(meta);
  const combined = new Uint8Array(tag.byteLength + payload.byteLength);
  combined.set(tag, 0);
  combined.set(payload, tag.byteLength);
  return combined;
}

export function buildSafeAudioFileName(
  title: string,
  artist: string,
  mode: AudioExportMode,
  ext: AudioExportFormat
): string {
  const slug = `${title}-${artist}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'klyx-audio';
  return mode === 'clip' ? `klyx-clip-${slug}.${ext}` : `klyx-${slug}.${ext}`;
}

async function fetchArtworkBytes(url?: string | null, signal?: AbortSignal): Promise<{
  bytes: Uint8Array;
  mime: 'image/jpeg' | 'image/png';
} | null> {
  if (!url) return null;
  const targets =
    url.startsWith('data:') || url.startsWith('blob:')
      ? [url]
      : [mediaProxyUrl(url), url];
  for (const target of targets) {
    try {
      const res = await fetch(target, { signal });
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      if (buf.byteLength < 64 || buf.byteLength > 2 * 1024 * 1024) continue;
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      return {
        bytes: new Uint8Array(buf),
        mime: ct.includes('png') ? 'image/png' : 'image/jpeg',
      };
    } catch {
      // Non-fatal; export continues without embedded cover art
    }
  }
  return null;
}

async function fetchSourceAudioBytes(
  track: Track,
  audioUrl?: string | null,
  signal?: AbortSignal
): Promise<{ bytes: Uint8Array; mime: string } | null> {
  // 1. Check local Offline Deck IndexedDB first (instant & offline-safe)
  const offline = await getOfflineBlob(track.id).catch(() => null);
  if (offline?.audioBlob && offline.audioBlob.size > 1024) {
    const buf = await offline.audioBlob.arrayBuffer();
    return { bytes: new Uint8Array(buf), mime: offline.audioBlob.type || 'audio/mp4' };
  }

  // 2. Fetch active audio URL via CORS-safe proxy or direct stream
  const url = audioUrl || track.streamUrl;
  if (!url) return null;
  const candidates =
    url.startsWith('blob:') || url.startsWith('data:') || url.startsWith('/api/')
      ? [url]
      : [mediaProxyUrl(url), url];

  for (const cand of candidates) {
    try {
      const res = await fetch(cand, { signal });
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      if (buf.byteLength > 1024) {
        return {
          bytes: new Uint8Array(buf),
          mime: (res.headers.get('content-type') || 'audio/mp4').split(';')[0].trim(),
        };
      }
    } catch {
      if (signal?.aborted) return null;
    }
  }
  return null;
}

/**
 * Exports a 15–30s audio clip (with fade-in/out) or full track into a real playable audio File
 * embedded with ID3v2 / RIFF metadata — ready for KLYX DM or native WhatsApp/Telegram sharing.
 */
export async function exportAudioTrackFile(
  options: AudioClipExportOptions
): Promise<ExportedAudioFileResult | null> {
  const { track, mode, signal } = options;
  const clipDur = Math.max(15, Math.min(30, Math.round(options.clipDurationSec ?? 20)));
  const startSec = Math.max(0, options.startSec ?? 0);
  const fadeSec = mode === 'clip' ? Math.max(0.4, Math.min(3, options.fadeSec ?? 1.2)) : 0;

  const [source, art] = await Promise.all([
    fetchSourceAudioBytes(track, options.audioUrl, signal),
    fetchArtworkBytes(track.artworkHdUrl || track.artworkUrl, signal),
  ]);
  if (!source) return null;

  const meta: AudioShareMetadata = {
    title: track.title,
    artist: track.artist,
    album: track.album || 'KLYX Music',
    artworkBytes: art?.bytes ?? null,
    artworkMime: art?.mime,
  };

  // Full track fast-path: preserve original audio/mp4 (.m4a) or ID3-wrapped audio/mpeg (.mp3)
  if (mode === 'full') {
    const isMp3 = source.mime.includes('mpeg') || source.mime.includes('mp3');
    if (isMp3) {
      const tagged = wrapAudioBytesWithId3(source.bytes, meta);
      const blob = new Blob([tagged.buffer as ArrayBuffer], { type: 'audio/mpeg' });
      const fileName = buildSafeAudioFileName(track.title, track.artist, 'full', 'mp3');
      return {
        file: new File([blob], fileName, { type: 'audio/mpeg' }),
        blob,
        mimeType: 'audio/mpeg',
        format: 'mp3',
        durationSec: track.duration || 180,
        sizeBytes: blob.size,
        hasId3Metadata: true,
      };
    }
    const format: AudioExportFormat = source.mime.includes('wav') ? 'wav' : 'm4a';
    const mimeType = format === 'wav' ? 'audio/wav' : 'audio/mp4';
    const blob = new Blob([source.bytes.buffer as ArrayBuffer], { type: mimeType });
    const fileName = buildSafeAudioFileName(track.title, track.artist, 'full', format);
    return {
      file: new File([blob], fileName, { type: mimeType }),
      blob,
      mimeType,
      format,
      durationSec: track.duration || 180,
      sizeBytes: blob.size,
      hasId3Metadata: format === 'wav',
    };
  }

  // Clip mode (15–30s with cosine fade-in/out): decode PCM -> slice -> fade -> WAV with RIFF metadata
  const AudioCtxCtor =
    typeof window !== 'undefined'
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;

  if (AudioCtxCtor) {
    const ctx = new AudioCtxCtor();
    try {
      const decoded = await ctx.decodeAudioData(source.bytes.slice(0).buffer);
      const sr = decoded.sampleRate || 44100;
      const startSample = Math.max(0, Math.min(decoded.length - sr, Math.floor(startSec * sr)));
      const sliceLen = Math.max(
        sr,
        Math.min(decoded.length - startSample, Math.floor(clipDur * sr))
      );
      const numCh = Math.min(2, decoded.numberOfChannels);
      const channels: Float32Array[] = [];
      for (let ch = 0; ch < numCh; ch++) {
        const sliced = decoded.getChannelData(ch).slice(startSample, startSample + sliceLen);
        applyCosineFadeInOut(sliced, sr, fadeSec);
        channels.push(sliced);
      }

      const wavBytes = encodePcmToWavWithMetadata(channels, sr, meta);
      const blob = new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' });
      const fileName = buildSafeAudioFileName(track.title, track.artist, 'clip', 'wav');
      return {
        file: new File([blob], fileName, { type: 'audio/wav' }),
        blob,
        mimeType: 'audio/wav',
        format: 'wav',
        durationSec: Number((sliceLen / sr).toFixed(1)),
        sizeBytes: blob.size,
        hasId3Metadata: true,
      };
    } catch {
      // Fallback to original audio container if browser cannot decode codec
    } finally {
      void ctx.close().catch(() => {});
    }
  }

  const fallbackMime = source.mime.includes('mpeg') ? 'audio/mpeg' : 'audio/mp4';
  const fallbackExt: AudioExportFormat = fallbackMime === 'audio/mpeg' ? 'mp3' : 'm4a';
  const finalBytes =
    fallbackExt === 'mp3' ? wrapAudioBytesWithId3(source.bytes, meta) : source.bytes;
  const blob = new Blob([finalBytes.buffer as ArrayBuffer], { type: fallbackMime });
  const fileName = buildSafeAudioFileName(track.title, track.artist, mode, fallbackExt);
  return {
    file: new File([blob], fileName, { type: fallbackMime }),
    blob,
    mimeType: fallbackMime,
    format: fallbackExt,
    durationSec: clipDur,
    sizeBytes: blob.size,
    hasId3Metadata: fallbackExt === 'mp3',
  };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Gagal mengonversi media ke base64.'));
    reader.readAsDataURL(blob);
  });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Gagal membaca file media.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Converts a local cache/file URI into a valid Android 11+ `content://<pkg>.fileprovider/...` URI
 * when needed, preventing `FileUriExposedException` when sharing to WhatsApp/Instagram.
 */
export function normalizeAndroidFileProviderUri(
  rawUri: string,
  packageAuthority = 'com.klyx.music.fileprovider'
): string {
  const trimmed = (rawUri || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('content://')) return trimmed;
  if (trimmed.startsWith('file://')) {
    const cacheMatch = trimmed.match(/\/cache\/(.+)$/i);
    if (cacheMatch?.[1]) {
      return `content://${packageAuthority}/my_cache_images/${cacheMatch[1]}`;
    }
    const filesMatch = trimmed.match(/\/files\/(.+)$/i);
    if (filesMatch?.[1]) {
      return `content://${packageAuthority}/my_files/${filesMatch[1]}`;
    }
  }
  return trimmed;
}

/**
 * Shares a real media file (`image/png`, `video/mp4`, `video/webm`, `audio/mp4`, `audio/mpeg`, `audio/wav`)
 * via Capacitor native Share using Android 11+ `FileProvider` content URI or Web Share API
 * (`navigator.share({ files: [file] })`), falling back to direct file download.
 *
 * INVARIANT: NEVER sends raw URLs or text links!
 */
export async function shareMediaFileOnly(
  file: File,
  title: string
): Promise<{ ok: boolean; method: 'capacitor-native' | 'web-share-files' | 'download'; message: string }> {
  // 1. Capacitor Native Android/iOS FileProvider URI Share (never passes `url`)
  if (Capacitor.isNativePlatform()) {
    try {
      const base64 = await blobToBase64(file);
      const ext = file.name.split('.').pop() || 'bin';
      let fileUri: string | null = null;

      if (Capacitor.isPluginAvailable('Filesystem')) {
        const written = await NativeFilesystemPlugin.writeFile({
          path: `klyx_share_${Date.now()}.${ext}`,
          data: base64,
          directory: 'CACHE',
        });
        fileUri = written.uri;
      } else if (Capacitor.isPluginAvailable('TaktPlayer') && NativeTaktFilePlugin.saveAudioFile) {
        const saved = await NativeTaktFilePlugin.saveAudioFile({
          id: `share_${Date.now()}`,
          base64,
          subdir: 'studio',
          ext,
        });
        fileUri = saved?.uri ?? null;
      }

      if (fileUri && Capacitor.isPluginAvailable('Share')) {
        const shareableUri =
          Capacitor.getPlatform() === 'android'
            ? normalizeAndroidFileProviderUri(fileUri)
            : fileUri;
        await NativeSharePlugin.share({
          title,
          dialogTitle: title,
          files: [shareableUri],
        });
        return {
          ok: true,
          method: 'capacitor-native',
          message: 'File media asli berhasil dikirim via FileProvider!',
        };
      }
    } catch {
      // Fall through to Web Share files API
    }
  }

  // 2. Web Share API Level 2 (STRICT files-only payload — zero `url` or link text!)
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const nav = navigator as Navigator & {
      canShare?: (data?: ShareData) => boolean;
    };
    const payload: ShareData = {
      files: [file],
      title,
    };
    if (!nav.canShare || nav.canShare(payload)) {
      try {
        await nav.share(payload);
        return {
          ok: true,
          method: 'web-share-files',
          message: 'File media asli berhasil dibagikan!',
        };
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return {
            ok: false,
            method: 'web-share-files',
            message: 'Berbagi dibatalkan.',
          };
        }
      }
    }
  }

  // 3. Direct local file download fallback (still real media file, never a URL!)
  if (typeof document !== 'undefined') {
    const objectUrl = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
    return {
      ok: true,
      method: 'download',
      message: `File ${file.name} diunduh — siap kirim langsung ke WhatsApp / IG / Telegram!`,
    };
  }

  return {
    ok: false,
    method: 'download',
    message: 'Perangkat tidak mendukung ekspor file media.',
  };
}
