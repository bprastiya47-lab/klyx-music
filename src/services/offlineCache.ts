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
import type { OfflineTrackMeta, Track } from '../types/music';
import { readSafeStorage, writeSafeStorage } from '../utils/safeStorage';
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

// =============================================================================
// PREDICTIVE SMART OFFLINE CACHE (AUTO-CACHE TOP 10 MOST PLAYED ON WI-FI)
// =============================================================================

export interface PlayFrequencyRecord {
  track: Track;
  playCount: number;
  lastPlayedAtMs?: number;
}

export interface PredictiveCacheResult {
  started: boolean;
  skippedReason?: 'not-wifi' | 'save-data' | 'empty-history' | 'aborted';
  evaluatedCount: number;
  cachedTrackIds: string[];
  alreadyCachedIds: string[];
  failedTrackIds: string[];
}

interface NetworkInfoLike {
  type?: string;
  effectiveType?: string;
  saveData?: boolean;
}

/**
 * Checks whether the current network is Wi-Fi / Ethernet (unmetered) and Data Saver is OFF.
 */
export function isWifiOrUnmeteredConnection(
  navOverride?: { onLine?: boolean; connection?: NetworkInfoLike }
): boolean {
  const nav =
    navOverride ??
    (typeof navigator !== 'undefined'
      ? (navigator as unknown as { onLine?: boolean; connection?: NetworkInfoLike })
      : undefined);
  if (!nav) return false;
  if (nav.onLine === false) return false;
  const conn = nav.connection;
  if (!conn) return true; // Desktop/Safari without Network Information API assumes unmetered when online
  if (conn.saveData) return false;
  if (conn.type) {
    return conn.type === 'wifi' || conn.type === 'ethernet';
  }
  // When only `effectiveType` is exposed (e.g. Chrome desktop), allow 4g when saveData is false
  return conn.effectiveType === '4g' || !conn.effectiveType;
}

/**
 * Ranks user play history and returns the top N (default 10) most frequently played tracks.
 */
export function selectTopFrequentTracks(
  history: ReadonlyArray<PlayFrequencyRecord>,
  maxCount = 10
): Track[] {
  const safeLimit = Math.max(1, Math.min(25, Math.floor(maxCount)));
  const merged = new Map<string, { track: Track; score: number; lastPlayedAtMs: number }>();

  for (const item of history) {
    if (!item?.track?.id) continue;
    const prev = merged.get(item.track.id);
    const count = Math.max(1, Number(item.playCount) || 1);
    const recency = Number(item.lastPlayedAtMs) || 0;
    if (prev) {
      prev.score += count;
      prev.lastPlayedAtMs = Math.max(prev.lastPlayedAtMs, recency);
    } else {
      merged.set(item.track.id, { track: item.track, score: count, lastPlayedAtMs: recency });
    }
  }

  return Array.from(merged.values())
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.lastPlayedAtMs - a.lastPlayedAtMs;
    })
    .slice(0, safeLimit)
    .map((entry) => entry.track);
}

/**
 * Background Predictive Smart Offline Cache runner:
 * Automatically caches up to Top 10 most-played tracks sequentially when connected to Wi-Fi,
 * skipping tracks already present in Offline Deck and aborting cleanly if network drops.
 */
export async function runPredictiveWifiOfflineCache(options: {
  playHistory: ReadonlyArray<PlayFrequencyRecord>;
  maxTracks?: number;
  quality?: AudioQuality;
  signal?: AbortSignal;
  isAlreadyCached: (trackId: string) => Promise<boolean>;
  persistTrack: (track: Track, result: OfflineAudioDownloadResult) => Promise<void>;
  downloader?: typeof downloadAudioWithMirrorRotation;
  networkOverride?: { onLine?: boolean; connection?: NetworkInfoLike };
  onTrackProgress?: (track: Track, percent: number) => void;
}): Promise<PredictiveCacheResult> {
  if (options.signal?.aborted) {
    return {
      started: false,
      skippedReason: 'aborted',
      evaluatedCount: 0,
      cachedTrackIds: [],
      alreadyCachedIds: [],
      failedTrackIds: [],
    };
  }

  const nav = options.networkOverride;
  if (nav?.connection?.saveData) {
    return {
      started: false,
      skippedReason: 'save-data',
      evaluatedCount: 0,
      cachedTrackIds: [],
      alreadyCachedIds: [],
      failedTrackIds: [],
    };
  }

  if (!isWifiOrUnmeteredConnection(nav)) {
    return {
      started: false,
      skippedReason: 'not-wifi',
      evaluatedCount: 0,
      cachedTrackIds: [],
      alreadyCachedIds: [],
      failedTrackIds: [],
    };
  }

  const candidates = selectTopFrequentTracks(options.playHistory, options.maxTracks ?? 10);
  if (candidates.length === 0) {
    return {
      started: false,
      skippedReason: 'empty-history',
      evaluatedCount: 0,
      cachedTrackIds: [],
      alreadyCachedIds: [],
      failedTrackIds: [],
    };
  }

  const cachedTrackIds: string[] = [];
  const alreadyCachedIds: string[] = [];
  const failedTrackIds: string[] = [];
  const dl = options.downloader ?? downloadAudioWithMirrorRotation;
  const quality: AudioQuality = options.quality ?? 'normal';

  for (const track of candidates) {
    if (options.signal?.aborted) break;
    if (!isWifiOrUnmeteredConnection(nav)) break;

    const exists = await options.isAlreadyCached(track.id).catch(() => false);
    if (exists) {
      alreadyCachedIds.push(track.id);
      continue;
    }

    try {
      const result = await dl(
        track,
        quality,
        (pct) => options.onTrackProgress?.(track, pct),
        options.signal
      );
      await options.persistTrack(track, result);
      cachedTrackIds.push(track.id);
    } catch {
      failedTrackIds.push(track.id);
    }
  }

  return {
    started: true,
    evaluatedCount: candidates.length,
    cachedTrackIds,
    alreadyCachedIds,
    failedTrackIds,
  };
}

// =============================================================================
// SPRINT 5B — SMART OFFLINE MANAGER (DYNAMIC CACHE LIMIT, 60-DAY LRU,
// AUTO ONLINE/OFFLINE SWITCH, WI-FI ONLY, PARALLEL QUEUE & INTEGRITY CHECK)
// =============================================================================

export type DynamicCacheLimitPreset = '1gb' | '2gb' | '5gb' | 'unlimited';

export const DYNAMIC_CACHE_LIMIT_BYTES: Record<DynamicCacheLimitPreset, number> = {
  '1gb': 1024 * 1024 * 1024,
  '2gb': 2 * 1024 * 1024 * 1024,
  '5gb': 5 * 1024 * 1024 * 1024,
  unlimited: 0, // 0 = Tak Terbatas
};

export const DYNAMIC_CACHE_LIMIT_MB: Record<DynamicCacheLimitPreset, number> = {
  '1gb': 1024,
  '2gb': 2048,
  '5gb': 5120,
  unlimited: 0,
};

export interface SmartOfflineSettings {
  cacheLimitPreset: DynamicCacheLimitPreset;
  autoOfflineSwitch: boolean;
  wifiOnlyDownloads: boolean;
  lruMaxAgeDays: number;
}

const SMART_OFFLINE_SETTINGS_KEY = 'refourx_smart_offline_settings_v1';

export const DEFAULT_SMART_OFFLINE_SETTINGS: SmartOfflineSettings = {
  cacheLimitPreset: '2gb',
  autoOfflineSwitch: true,
  wifiOnlyDownloads: false,
  lruMaxAgeDays: 60,
};

export function loadSmartOfflineSettings(): SmartOfflineSettings {
  const raw = readSafeStorage(SMART_OFFLINE_SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_SMART_OFFLINE_SETTINGS };
  try {
    const parsed = JSON.parse(raw) as Partial<SmartOfflineSettings>;
    const preset: DynamicCacheLimitPreset =
      parsed.cacheLimitPreset === '1gb' ||
      parsed.cacheLimitPreset === '2gb' ||
      parsed.cacheLimitPreset === '5gb' ||
      parsed.cacheLimitPreset === 'unlimited'
        ? parsed.cacheLimitPreset
        : DEFAULT_SMART_OFFLINE_SETTINGS.cacheLimitPreset;
    return {
      cacheLimitPreset: preset,
      autoOfflineSwitch:
        typeof parsed.autoOfflineSwitch === 'boolean'
          ? parsed.autoOfflineSwitch
          : DEFAULT_SMART_OFFLINE_SETTINGS.autoOfflineSwitch,
      wifiOnlyDownloads:
        typeof parsed.wifiOnlyDownloads === 'boolean'
          ? parsed.wifiOnlyDownloads
          : DEFAULT_SMART_OFFLINE_SETTINGS.wifiOnlyDownloads,
      lruMaxAgeDays:
        typeof parsed.lruMaxAgeDays === 'number' && parsed.lruMaxAgeDays >= 7
          ? Math.min(365, Math.round(parsed.lruMaxAgeDays))
          : DEFAULT_SMART_OFFLINE_SETTINGS.lruMaxAgeDays,
    };
  } catch {
    return { ...DEFAULT_SMART_OFFLINE_SETTINGS };
  }
}

export function saveSmartOfflineSettings(
  patch: Partial<SmartOfflineSettings>
): SmartOfflineSettings {
  const next: SmartOfflineSettings = {
    ...loadSmartOfflineSettings(),
    ...patch,
  };
  writeSafeStorage(SMART_OFFLINE_SETTINGS_KEY, JSON.stringify(next));
  return next;
}

/**
 * Evaluates whether playback should automatically prefer Offline Deck tracks
 * (offline, or Auto Online/Offline Switch enabled on cellular / weak signal / Data Saver).
 */
export function shouldPreferOfflinePlayback(
  settings: Pick<SmartOfflineSettings, 'autoOfflineSwitch'>,
  navOverride?: { onLine?: boolean; connection?: NetworkInfoLike }
): boolean {
  const nav =
    navOverride ??
    (typeof navigator !== 'undefined'
      ? (navigator as unknown as { onLine?: boolean; connection?: NetworkInfoLike })
      : undefined);
  if (!nav) return false;
  if (nav.onLine === false) return true;
  if (!settings.autoOfflineSwitch) return false;

  const conn = nav.connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  if (conn.type === 'cellular') return true;
  if (conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g' || conn.effectiveType === '3g') {
    return true;
  }
  return false;
}

/**
 * Checks whether an offline download is allowed under the "Hanya Unduh via Wi-Fi" setting.
 */
export function canStartOfflineDownload(
  settings: Pick<SmartOfflineSettings, 'wifiOnlyDownloads'>,
  navOverride?: { onLine?: boolean; connection?: NetworkInfoLike }
): { allowed: boolean; reason?: string } {
  const nav =
    navOverride ??
    (typeof navigator !== 'undefined'
      ? (navigator as unknown as { onLine?: boolean; connection?: NetworkInfoLike })
      : undefined);
  if (nav && nav.onLine === false) {
    return { allowed: false, reason: 'Perangkat sedang offline.' };
  }
  if (settings.wifiOnlyDownloads && !isWifiOrUnmeteredConnection(navOverride)) {
    return {
      allowed: false,
      reason: 'Mode "Hanya Unduh via Wi-Fi" aktif — sambungkan ke Wi-Fi untuk mengunduh.',
    };
  }
  return { allowed: true };
}

export interface LruPrunePlan {
  evictedIds: string[];
  freedBytes: number;
  remainingBytes: number;
  keptCount: number;
}

/**
 * Computes & optionally executes LRU cache pruning:
 * 1. Always protects pinned (`meta.pinned === true`) tracks.
 * 2. Evicts unpinned tracks not played for > `maxAgeDays` (default 60 days).
 * 3. If `maxBytes > 0` (not Unlimited) and total usage still exceeds `maxBytes`,
 *    evicts least-recently-played unpinned tracks until within budget.
 */
export async function pruneOfflineCacheLru(options: {
  tracks: readonly OfflineTrackMeta[];
  maxBytes: number;
  maxAgeDays?: number;
  nowMs?: number;
  deleteTrack?: (id: string) => Promise<void>;
}): Promise<LruPrunePlan> {
  const nowMs = options.nowMs ?? Date.now();
  const maxAgeDays = Math.max(1, options.maxAgeDays ?? 60);
  const ageCutoffMs = nowMs - maxAgeDays * 24 * 60 * 60 * 1000;

  const evictedIds: string[] = [];
  const evictedSet = new Set<string>();
  let freedBytes = 0;

  const lastAccessOf = (m: OfflineTrackMeta) => m.lastPlayedAt ?? m.savedAt ?? 0;

  // Pass 1: Evict unpinned tracks untouched for > maxAgeDays
  for (const meta of options.tracks) {
    if (meta.pinned) continue;
    if (lastAccessOf(meta) < ageCutoffMs) {
      evictedIds.push(meta.id);
      evictedSet.add(meta.id);
      freedBytes += Math.max(0, meta.byteSize || 0);
    }
  }

  let remainingBytes = options.tracks
    .filter((m) => !evictedSet.has(m.id))
    .reduce((acc, m) => acc + Math.max(0, m.byteSize || 0), 0);

  // Pass 2: Enforce Dynamic Cache Limit (when maxBytes > 0) by LRU order on unpinned items
  if (options.maxBytes > 0 && remainingBytes > options.maxBytes) {
    const candidates = options.tracks
      .filter((m) => !m.pinned && !evictedSet.has(m.id))
      .sort((a, b) => lastAccessOf(a) - lastAccessOf(b));

    for (const cand of candidates) {
      if (remainingBytes <= options.maxBytes) break;
      evictedIds.push(cand.id);
      evictedSet.add(cand.id);
      const sz = Math.max(0, cand.byteSize || 0);
      freedBytes += sz;
      remainingBytes = Math.max(0, remainingBytes - sz);
    }
  }

  if (options.deleteTrack) {
    for (const id of evictedIds) {
      await options.deleteTrack(id).catch(() => {});
    }
  }

  return {
    evictedIds,
    freedBytes,
    remainingBytes,
    keptCount: options.tracks.length - evictedIds.length,
  };
}

/**
 * Estimates total download size in bytes & MB for a playlist based on track durations & audio quality.
 */
export function estimatePlaylistDownloadBytes(
  tracks: readonly Track[],
  quality: AudioQuality = 'auto',
  alreadyOfflineIds?: ReadonlySet<string>
): { pendingCount: number; totalBytes: number; estimatedMb: number } {
  const eff = resolveEffectiveQuality(quality);
  // Approximate bitrate in bytes/sec (Low ~64kbps, Normal ~128kbps, High ~256kbps)
  const bytesPerSec = eff === 'low' ? 8_000 : eff === 'high' ? 32_000 : 16_000;
  const pending = alreadyOfflineIds
    ? tracks.filter((t) => t?.id && !alreadyOfflineIds.has(t.id))
    : tracks.filter((t) => Boolean(t?.id));

  let totalBytes = 0;
  for (const tr of pending) {
    const sec = tr.duration > 0 ? tr.duration : 210;
    totalBytes += Math.round(sec * bytesPerSec) + 45_000; // +~45KB artwork/lyrics overhead
  }
  return {
    pendingCount: pending.length,
    totalBytes,
    estimatedMb: Number((totalBytes / (1024 * 1024)).toFixed(1)),
  };
}

/**
 * Verifies offline audio blob integrity (rejects empty/0-byte corrupt audio or HTML error bodies).
 */
export async function verifyOfflineTrackIntegrity(
  meta: OfflineTrackMeta,
  audioBlob: Blob | null | undefined
): Promise<{ ok: boolean; reason?: string }> {
  if (meta.cacheMode === 'metadata-only' || meta.source === 'studio') {
    return { ok: true };
  }
  if (!audioBlob || audioBlob.size < 1024) {
    return { ok: false, reason: 'Berkas audio kosong atau terpotong (<1 KB).' };
  }
  try {
    const headSlice = audioBlob.slice(0, 64);
    const headBuf =
      typeof headSlice.arrayBuffer === 'function'
        ? await headSlice.arrayBuffer()
        : await new Response(headSlice).arrayBuffer();
    const headText = new TextDecoder('utf-8', { fatal: false }).decode(headBuf).trim().toLowerCase();
    if (
      headText.startsWith('<!doctype html') ||
      headText.startsWith('<html') ||
      headText.startsWith('<?xml')
    ) {
      return { ok: false, reason: 'Berkas korup (berisi halaman HTML/XML, bukan audio).' };
    }
  } catch {
    // Ignore header inspection failure on restricted environments
  }
  return { ok: true };
}

export interface DownloadQueueItemSnapshot {
  trackId: string;
  title: string;
  status: 'queued' | 'downloading' | 'paused' | 'completed' | 'cancelled' | 'error';
  progress: number;
}

export interface OfflineDownloadQueueSnapshot {
  paused: boolean;
  activeCount: number;
  queuedCount: number;
  completedCount: number;
  maxConcurrent: number;
  items: DownloadQueueItemSnapshot[];
}

/**
 * Bounded parallel download queue (max 2 concurrent tracks) with pause, resume, and cancel controls.
 */
export class OfflineDownloadQueue {
  public static readonly MAX_CONCURRENT = 2;

  private readonly maxConcurrent: number;
  private readonly worker: (
    track: Track,
    signal: AbortSignal,
    onProgress: (pct: number) => void
  ) => Promise<boolean>;
  private readonly onChange?: (snap: OfflineDownloadQueueSnapshot) => void;

  private paused = false;
  private activeControllers = new Map<string, AbortController>();
  private queue: Array<{ track: Track; resolve: (ok: boolean) => void }> = [];
  private items = new Map<string, DownloadQueueItemSnapshot>();
  private completedCount = 0;

  constructor(options: {
    worker: (
      track: Track,
      signal: AbortSignal,
      onProgress: (pct: number) => void
    ) => Promise<boolean>;
    maxConcurrent?: number;
    onChange?: (snap: OfflineDownloadQueueSnapshot) => void;
  }) {
    this.worker = options.worker;
    this.maxConcurrent = Math.max(
      1,
      Math.min(OfflineDownloadQueue.MAX_CONCURRENT, options.maxConcurrent ?? OfflineDownloadQueue.MAX_CONCURRENT)
    );
    this.onChange = options.onChange;
  }

  enqueue(track: Track): Promise<boolean> {
    if (this.activeControllers.has(track.id) || this.queue.some((q) => q.track.id === track.id)) {
      return Promise.resolve(true);
    }
    this.items.set(track.id, {
      trackId: track.id,
      title: track.title,
      status: this.paused ? 'paused' : 'queued',
      progress: 0,
    });
    this.emit();

    return new Promise<boolean>((resolve) => {
      this.queue.push({ track, resolve });
      this.pump();
    });
  }

  pause(): void {
    this.paused = true;
    for (const q of this.queue) {
      const snap = this.items.get(q.track.id);
      if (snap && snap.status === 'queued') {
        snap.status = 'paused';
      }
    }
    this.emit();
  }

  resume(): void {
    this.paused = false;
    for (const q of this.queue) {
      const snap = this.items.get(q.track.id);
      if (snap && snap.status === 'paused') {
        snap.status = 'queued';
      }
    }
    this.emit();
    this.pump();
  }

  isPaused(): boolean {
    return this.paused;
  }

  cancel(trackId: string): void {
    const activeCtrl = this.activeControllers.get(trackId);
    if (activeCtrl) {
      activeCtrl.abort();
      this.activeControllers.delete(trackId);
    }
    const qIdx = this.queue.findIndex((q) => q.track.id === trackId);
    if (qIdx !== -1) {
      const [removed] = this.queue.splice(qIdx, 1);
      removed.resolve(false);
    }
    const snap = this.items.get(trackId);
    if (snap) {
      snap.status = 'cancelled';
    }
    this.emit();
    this.pump();
  }

  cancelAll(): void {
    for (const [, ctrl] of this.activeControllers) {
      ctrl.abort();
    }
    this.activeControllers.clear();
    while (this.queue.length > 0) {
      const removed = this.queue.shift()!;
      const snap = this.items.get(removed.track.id);
      if (snap) snap.status = 'cancelled';
      removed.resolve(false);
    }
    this.emit();
  }

  getSnapshot(): OfflineDownloadQueueSnapshot {
    return {
      paused: this.paused,
      activeCount: this.activeControllers.size,
      queuedCount: this.queue.length,
      completedCount: this.completedCount,
      maxConcurrent: this.maxConcurrent,
      items: Array.from(this.items.values()),
    };
  }

  private emit(): void {
    this.onChange?.(this.getSnapshot());
  }

  private pump(): void {
    if (this.paused) return;
    while (this.activeControllers.size < this.maxConcurrent && this.queue.length > 0) {
      const next = this.queue.shift()!;
      const ctrl = new AbortController();
      this.activeControllers.set(next.track.id, ctrl);
      this.items.set(next.track.id, {
        trackId: next.track.id,
        title: next.track.title,
        status: 'downloading',
        progress: 5,
      });
      this.emit();

      void this.worker(next.track, ctrl.signal, (pct) => {
        const cur = this.items.get(next.track.id);
        if (cur && cur.status === 'downloading') {
          cur.progress = Math.max(0, Math.min(100, Math.round(pct)));
          this.emit();
        }
      })
        .then((ok) => {
          this.activeControllers.delete(next.track.id);
          const cur = this.items.get(next.track.id);
          if (cur && cur.status !== 'cancelled') {
            cur.status = ok ? 'completed' : 'error';
            cur.progress = ok ? 100 : cur.progress;
          }
          if (ok) this.completedCount += 1;
          this.emit();
          next.resolve(ok);
          this.pump();
        })
        .catch(() => {
          this.activeControllers.delete(next.track.id);
          const cur = this.items.get(next.track.id);
          if (cur && cur.status !== 'cancelled') {
            cur.status = ctrl.signal.aborted ? 'cancelled' : 'error';
          }
          this.emit();
          next.resolve(false);
          this.pump();
        });
    }
  }
}

