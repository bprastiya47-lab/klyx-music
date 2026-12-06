/**
 * KLYX Multi-Mirror Web Offline Cache & Stream Rotation Engine.
 *
 * - Rotates across healthy audio extraction mirrors (server/resolved stream, Piped,
 *   Invidious, alternate official audio search, and Audius) with 8s per-request timeout
 *   and automatic failover on 429/502/503/403/CORS failures.
 * - Prefers `audio/mp4` / `audio/webm` (`itag 140` / `251`) direct audio streams with
 *   `ReadableStream` chunk assembly into `IndexedDB` + `CacheStorage` (`klyx-offline-audio-v1`).
 * - Gracefully degrades to `"Siap Putar Cepat (Cached Metadata & Lirik)"` (`cacheMode: 'metadata-only'`)
 *   when upstream mirrors are temporarily rate-limited or CORS-blocked on web.
 */

import { apiUrl, mediaProxyUrl } from '../lib/api';
import { resolveEffectiveQuality, type AudioQuality } from '../utils/appPreferences';
import type { Track } from '../types/music';
import { cleanLyricQueryTitle } from './lyricsEngine';
import {
  getRankedInvidiousInstances,
  getRankedPipedInstances,
  recordInstanceFailure,
  recordInstanceSuccess,
} from './sources/instanceHealth';
import { audiusProvider } from './sources/providers/audius';
import { resolveBestStream, searchAllSources } from './sources/registry';

export const OFFLINE_AUDIO_CACHE_NAME = 'klyx-offline-audio-v1';
export const MIRROR_TIMEOUT_MS = 8_000;

export interface OfflineAudioDownloadResult {
  audioBlob: Blob;
  cacheMode: 'full-audio' | 'metadata-only';
  resolvedDurationSec?: number;
  mirrorUsed?: string;
}

interface MirrorCandidate {
  label: string;
  url: string;
  useProxyFallback?: boolean;
  instanceBase?: string;
}

function isRetryableStatus(status: number): boolean {
  return status === 403 || status === 408 || status === 429 || status >= 500;
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  outerSignal?: AbortSignal
): Promise<Response> {
  const ctrl = new AbortController();
  const onOuterAbort = () => ctrl.abort();
  if (outerSignal) {
    if (outerSignal.aborted) {
      throw new DOMException('Unduhan dibatalkan.', 'AbortError');
    }
    outerSignal.addEventListener('abort', onOuterAbort, { once: true });
  }
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
    if (outerSignal) outerSignal.removeEventListener('abort', onOuterAbort);
  }
}

/**
 * Picks the best direct audio stream (`audio/mp4` itag 140 or `audio/webm` itag 251)
 * from a Piped `/streams/:videoId` response.
 */
export function pickBestPipedAudioStream(
  audioStreams: Array<{
    url?: string;
    mimeType?: string;
    codec?: string;
    bitrate?: number;
    itag?: number;
  }>
): string | null {
  const valid = audioStreams.filter((s) => Boolean(s?.url && /^https?:\/\//i.test(s.url)));
  if (valid.length === 0) return null;

  const score = (s: (typeof valid)[number]): number => {
    let pts = 0;
    const mime = (s.mimeType || '').toLowerCase();
    if (s.itag === 140) pts += 120;
    else if (s.itag === 251) pts += 110;
    if (mime.includes('audio/mp4') || mime.includes('m4a')) pts += 45;
    else if (mime.includes('audio/webm') || mime.includes('opus')) pts += 38;
    const kbps = Math.min(256, Math.round((s.bitrate || 128_000) / 1000));
    pts += Math.round(kbps / 10);
    return pts;
  };

  valid.sort((a, b) => score(b) - score(a));
  return valid[0].url || null;
}

/**
 * Picks the best direct audio stream (`itag 140` audio/mp4 or `itag 251` audio/webm)
 * from an Invidious `/api/v1/videos/:videoId` response.
 */
export function pickBestInvidiousAudioStream(
  adaptiveFormats: Array<{
    url?: string;
    type?: string;
    itag?: string | number;
    bitrate?: string | number;
  }>
): string | null {
  const valid = adaptiveFormats.filter(
    (f) =>
      Boolean(f?.url && /^https?:\/\//i.test(f.url)) &&
      (f.type || '').toLowerCase().startsWith('audio/')
  );
  if (valid.length === 0) return null;

  const score = (f: (typeof valid)[number]): number => {
    let pts = 0;
    const itagNum = Number(f.itag || 0);
    const mime = (f.type || '').toLowerCase();
    if (itagNum === 140) pts += 120;
    else if (itagNum === 251) pts += 110;
    if (mime.includes('audio/mp4')) pts += 45;
    else if (mime.includes('audio/webm')) pts += 38;
    const br = Number(f.bitrate || 128_000);
    pts += Math.min(25, Math.round(br / 10_000));
    return pts;
  };

  valid.sort((a, b) => score(b) - score(a));
  return valid[0].url || null;
}

async function resolvePipedMirrorUrl(
  base: string,
  videoId: string,
  signal?: AbortSignal
): Promise<string | null> {
  const started = Date.now();
  try {
    const res = await fetchWithTimeout(
      `${base}/streams/${encodeURIComponent(videoId)}`,
      Math.min(5500, MIRROR_TIMEOUT_MS),
      signal
    );
    if (!res.ok) {
      recordInstanceFailure(base);
      return null;
    }
    const data = (await res.json()) as {
      audioStreams?: Array<{
        url?: string;
        mimeType?: string;
        codec?: string;
        bitrate?: number;
        itag?: number;
      }>;
    };
    const picked = pickBestPipedAudioStream(data.audioStreams || []);
    if (picked) {
      recordInstanceSuccess(base, Date.now() - started);
      return picked;
    }
    recordInstanceFailure(base);
    return null;
  } catch (err) {
    if (signal?.aborted) throw err;
    recordInstanceFailure(base);
    return null;
  }
}

async function resolveInvidiousMirrorUrl(
  base: string,
  videoId: string,
  signal?: AbortSignal
): Promise<string | null> {
  const started = Date.now();
  try {
    const res = await fetchWithTimeout(
      `${base}/api/v1/videos/${encodeURIComponent(videoId)}?fields=adaptiveFormats`,
      Math.min(5500, MIRROR_TIMEOUT_MS),
      signal
    );
    if (!res.ok) {
      recordInstanceFailure(base);
      return null;
    }
    const data = (await res.json()) as {
      adaptiveFormats?: Array<{
        url?: string;
        type?: string;
        itag?: string | number;
        bitrate?: string | number;
      }>;
    };
    const picked = pickBestInvidiousAudioStream(data.adaptiveFormats || []);
    if (picked) {
      recordInstanceSuccess(base, Date.now() - started);
      return picked;
    }
    recordInstanceFailure(base);
    return null;
  } catch (err) {
    if (signal?.aborted) throw err;
    recordInstanceFailure(base);
    return null;
  }
}

async function streamResponseToBlob(
  response: Response,
  estimatedDurationSec: number,
  onProgress: (percent: number) => void,
  signal?: AbortSignal
): Promise<Blob | null> {
  const contentType = response.headers.get('content-type') || 'audio/mp4';
  // Guard against HTML error pages returned with 200 OK by misbehaving proxies
  if (contentType.toLowerCase().includes('text/html')) {
    return null;
  }
  const contentLengthHeader = response.headers.get('content-length');
  const totalBytes = contentLengthHeader ? parseInt(contentLengthHeader, 10) : 0;

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    try {
      while (true) {
        if (signal?.aborted) {
          try {
            await reader.cancel();
          } catch {
            // Ignore cancel error
          }
          throw new DOMException('Unduhan dibatalkan.', 'AbortError');
        }
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.byteLength;
          if (totalBytes > 0) {
            onProgress(Math.min(88, Math.round((received / totalBytes) * 70) + 18));
          } else {
            const est = Math.max(800_000, (estimatedDurationSec || 210) * 16_000);
            onProgress(Math.min(88, Math.round((received / est) * 68) + 18));
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
    if (received < 1024) return null;
    return new Blob(chunks as BlobPart[], { type: contentType });
  }

  const blob = await response.blob();
  if (blob.size < 1024) return null;
  onProgress(86);
  return blob;
}

async function tryFetchAudioCandidate(
  candidate: MirrorCandidate,
  estimatedDurationSec: number,
  onProgress: (percent: number) => void,
  signal?: AbortSignal
): Promise<Blob | null> {
  const urlsToTry: string[] = [candidate.url];
  if (
    candidate.useProxyFallback &&
    /^https?:\/\//i.test(candidate.url) &&
    !candidate.url.includes('/api/media-proxy')
  ) {
    urlsToTry.push(mediaProxyUrl(candidate.url));
  }

  for (const url of urlsToTry) {
    if (signal?.aborted) {
      throw new DOMException('Unduhan dibatalkan.', 'AbortError');
    }
    try {
      const res = await fetchWithTimeout(url, MIRROR_TIMEOUT_MS, signal);
      if (!res.ok) {
        if (candidate.instanceBase && isRetryableStatus(res.status)) {
          recordInstanceFailure(candidate.instanceBase);
        }
        continue;
      }
      const blob = await streamResponseToBlob(res, estimatedDurationSec, onProgress, signal);
      if (blob && blob.size >= 1024) {
        return blob;
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      if (candidate.instanceBase) {
        recordInstanceFailure(candidate.instanceBase);
      }
    }
  }
  return null;
}

/**
 * Persists a downloaded audio Blob into CacheStorage (`klyx-offline-audio-v1`)
 * alongside IndexedDB for instant repeat playback on web/PWA.
 */
export async function cacheAudioBlobInCacheStorage(trackId: string, blob: Blob): Promise<void> {
  if (typeof caches === 'undefined' || !blob || blob.size === 0) return;
  try {
    const cache = await caches.open(OFFLINE_AUDIO_CACHE_NAME);
    const key = `/__klyx_offline_audio__/${encodeURIComponent(trackId)}`;
    await cache.put(
      key,
      new Response(blob, {
        headers: {
          'Content-Type': blob.type || 'audio/mp4',
          'Content-Length': String(blob.size),
        },
      })
    );
  } catch {
    // CacheStorage quota/unavailability is non-fatal since IndexedDB also holds the blob
  }
}

/**
 * Multi-mirror web offline audio downloader with automatic failover, alternate
 * Official Audio mirror resolution, and graceful metadata+lyrics fallback.
 */
export async function downloadAudioWithMirrorRotation(
  track: Track,
  quality: AudioQuality,
  onProgress: (percent: number) => void,
  signal?: AbortSignal
): Promise<OfflineAudioDownloadResult> {
  const effQuality = resolveEffectiveQuality(quality);
  const candidates: MirrorCandidate[] = [];
  let resolvedDurationSec = track.duration || 210;

  onProgress(10);
  // 1. Primary stream resolver
  const primary = await resolveBestStream(track, effQuality, signal).catch(() => null);
  if (primary?.resolvedDuration && primary.resolvedDuration > 0) {
    resolvedDurationSec = primary.resolvedDuration;
  }
  if (primary?.engine === 'html-audio') {
    if (primary.playableUrl) {
      const url = primary.playableUrl.startsWith('/api/')
        ? apiUrl(primary.playableUrl)
        : primary.playableUrl;
      candidates.push({
        label: 'primary-resolved',
        url,
        useProxyFallback: Boolean(primary.directBrowserUrl),
      });
    }
    if (primary.directBrowserUrl && primary.directBrowserUrl !== primary.playableUrl) {
      candidates.push({
        label: 'primary-direct',
        url: primary.directBrowserUrl,
        useProxyFallback: true,
      });
    }
  }

  // Try primary candidates first before hitting external mirrors
  for (const cand of candidates) {
    const blob = await tryFetchAudioCandidate(cand, resolvedDurationSec, onProgress, signal);
    if (blob) {
      await cacheAudioBlobInCacheStorage(track.id, blob);
      return { audioBlob: blob, cacheMode: 'full-audio', resolvedDurationSec, mirrorUsed: cand.label };
    }
  }

  // 2. Rotate healthy Piped & Invidious mirrors for track.videoId (with 8s timeout each)
  if (track.videoId) {
    onProgress(16);
    const pipedBases = getRankedPipedInstances().slice(0, 3);
    for (const base of pipedBases) {
      const url = await resolvePipedMirrorUrl(base, track.videoId, signal);
      if (!url) continue;
      const blob = await tryFetchAudioCandidate(
        { label: `piped:${base}`, url, useProxyFallback: true, instanceBase: base },
        resolvedDurationSec,
        onProgress,
        signal
      );
      if (blob) {
        await cacheAudioBlobInCacheStorage(track.id, blob);
        return { audioBlob: blob, cacheMode: 'full-audio', resolvedDurationSec, mirrorUsed: `piped:${base}` };
      }
    }

    const invidiousBases = getRankedInvidiousInstances().slice(0, 3);
    for (const base of invidiousBases) {
      const url = await resolveInvidiousMirrorUrl(base, track.videoId, signal);
      if (!url) continue;
      const blob = await tryFetchAudioCandidate(
        { label: `invidious:${base}`, url, useProxyFallback: true, instanceBase: base },
        resolvedDurationSec,
        onProgress,
        signal
      );
      if (blob) {
        await cacheAudioBlobInCacheStorage(track.id, blob);
        return {
          audioBlob: blob,
          cacheMode: 'full-audio',
          resolvedDurationSec,
          mirrorUsed: `invidious:${base}`,
        };
      }
    }
  }

  // 3. Alternate Official Audio / Lyric mirror search for the same "Artist - Track"
  onProgress(24);
  const cleanTitle = cleanLyricQueryTitle(track.title, track.artist) || track.title;
  const altQuery = `${track.artist || ''} ${cleanTitle} official audio`.trim();
  const altSearch = await searchAllSources(altQuery, {
    limit: 5,
    mode: 'official',
    expandUnofficial: false,
    excludeArchive: true,
    signal,
  }).catch(() => ({ tracks: [] as Track[] }));

  const altTracks = altSearch.tracks.filter(
    (t) =>
      t &&
      t.id !== track.id &&
      t.videoId !== track.videoId &&
      !t.isPreviewOnly &&
      (Boolean(t.videoId) || Boolean(t.streamUrl))
  );

  for (const alt of altTracks.slice(0, 2)) {
    const altResolved = await resolveBestStream(alt, effQuality, signal).catch(() => null);
    if (altResolved?.engine === 'html-audio' && (altResolved.playableUrl || altResolved.directBrowserUrl)) {
      const altUrl =
        altResolved.playableUrl && altResolved.playableUrl.startsWith('/api/')
          ? apiUrl(altResolved.playableUrl)
          : altResolved.playableUrl || altResolved.directBrowserUrl!;
      const blob = await tryFetchAudioCandidate(
        { label: `alt-mirror:${alt.id}`, url: altUrl, useProxyFallback: true },
        altResolved.resolvedDuration || resolvedDurationSec,
        onProgress,
        signal
      );
      if (blob) {
        await cacheAudioBlobInCacheStorage(track.id, blob);
        return {
          audioBlob: blob,
          cacheMode: 'full-audio',
          resolvedDurationSec: altResolved.resolvedDuration || resolvedDurationSec,
          mirrorUsed: `alt-mirror:${alt.id}`,
        };
      }
    }
  }

  // 4. Audius direct audio fallback
  const audiusFallback = await audiusProvider.resolve?.(track, effQuality, signal).catch(() => null);
  if (audiusFallback && (audiusFallback.playableUrl || audiusFallback.directBrowserUrl)) {
    const audiusUrl = audiusFallback.playableUrl || audiusFallback.directBrowserUrl!;
    const blob = await tryFetchAudioCandidate(
      { label: 'audius-fallback', url: audiusUrl, useProxyFallback: true },
      resolvedDurationSec,
      onProgress,
      signal
    );
    if (blob) {
      await cacheAudioBlobInCacheStorage(track.id, blob);
      return {
        audioBlob: blob,
        cacheMode: 'full-audio',
        resolvedDurationSec,
        mirrorUsed: 'audius-fallback',
      };
    }
  }

  // 5. Graceful Web Offline Deck Fallback:
  // Never fail with an annoying error toast when upstream mirrors are CORS-blocked/rate-limited.
  // Caller saves full metadata, high-res cover art, and synced LRC lyrics into Offline Deck
  // marked as "Siap Putar Cepat (Cached Metadata & Lirik)" with a 1-click retry button.
  onProgress(82);
  return {
    audioBlob: new Blob([], { type: 'audio/mp4' }),
    cacheMode: 'metadata-only',
    resolvedDurationSec,
    mirrorUsed: 'metadata-lyrics-fallback',
  };
}
