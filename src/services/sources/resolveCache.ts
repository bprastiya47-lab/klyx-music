import type { ResolvedStream } from './types';
import { readSafeStorage, writeSafeStorage } from '../../utils/safeStorage';

const RESOLVE_TTL_MS = 20 * 60 * 1000; // 20 minutes
const MEMORY_MAX_ENTRIES = 160;
const IDB_NAME = 'takt_resolve_cache_v1';
const IDB_STORE = 'streams';

const AUDIO_CACHE_NAME = 'takt-audio-cache-v1';
const AUDIO_CACHE_INDEX_KEY = 'takt_audio_cache_lru_v1';
const AUDIO_CACHE_MAX_BYTES = 150 * 1024 * 1024; // 150 MB

interface StoredResolveEntry {
  key: string;
  stream: ResolvedStream;
  expiresAt: number;
}

const memCache = new Map<string, StoredResolveEntry>();
const inFlightResolves = new Map<string, Promise<unknown>>();

export function buildResolveCacheKey(trackId: string, quality: string): string {
  return `${trackId}::${quality}`;
}

/**
 * Coalesces concurrent resolve requests for the same track/quality key so duplicate
 * clicks or simultaneous prefetch + play share a single upstream network resolution.
 */
export function coalesceResolve<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inFlightResolves.get(key) as Promise<T> | undefined;
  if (existing) {
    return existing;
  }
  const promise = Promise.resolve()
    .then(fn)
    .finally(() => {
      if (inFlightResolves.get(key) === promise) {
        inFlightResolves.delete(key);
      }
    });
  inFlightResolves.set(key, promise);
  return promise;
}

function openResolveDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Synchronous in-memory LRU lookup (< 1ms) so re-clicking recently resolved or prefetched
 * tracks starts playing immediately without waiting for IndexedDB or network resolution.
 */
export function getFastMemoryResolvedStream(
  trackId: string,
  quality: string
): ResolvedStream | null {
  const key = buildResolveCacheKey(trackId, quality);
  const now = Date.now();
  const hit = memCache.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= now) {
    memCache.delete(key);
    return null;
  }
  // Touch LRU order (move to newest)
  memCache.delete(key);
  memCache.set(key, hit);
  return hit.stream;
}

export async function getCachedResolvedStream(
  trackId: string,
  quality: string
): Promise<ResolvedStream | null> {
  const fastHit = getFastMemoryResolvedStream(trackId, quality);
  if (fastHit) return fastHit;

  const key = buildResolveCacheKey(trackId, quality);
  const now = Date.now();
  const db = await openResolveDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => {
        const entry = req.result as StoredResolveEntry | undefined;
        if (entry && entry.expiresAt > now) {
          memCache.set(key, entry);
          resolve(entry.stream);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function setCachedResolvedStream(
  trackId: string,
  quality: string,
  stream: ResolvedStream
): Promise<void> {
  // Don't persist bare youtube-iframe fallbacks over real audio streams
  const key = buildResolveCacheKey(trackId, quality);
  const entry: StoredResolveEntry = {
    key,
    stream: { ...stream, resolvedAt: Date.now() },
    expiresAt: Date.now() + RESOLVE_TTL_MS,
  };

  if (memCache.size >= MEMORY_MAX_ENTRIES) {
    const first = memCache.keys().next().value;
    if (first) memCache.delete(first);
  }
  memCache.set(key, entry);

  const db = await openResolveDb();
  if (!db) return;

  try {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(entry);
  } catch {
    // Ignore IDB quota errors
  }
}

export async function invalidateCachedResolvedStream(trackId: string): Promise<void> {
  for (const key of Array.from(memCache.keys())) {
    if (key.startsWith(`${trackId}::`)) {
      memCache.delete(key);
    }
  }
  const db = await openResolveDb();
  if (!db) return;
  try {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    ['low', 'normal', 'high'].forEach((q) => {
      store.delete(buildResolveCacheKey(trackId, q));
    });
  } catch {
    // Ignore
  }
}

// --- Negative Resolve Cache (<= 60s TTL, strictly per-trackId, NEVER blocks sibling candidates) ---

export const NEGATIVE_RESOLVE_TTL_MS = 60_000;

interface NegativeResolveEntry {
  reason: string;
  expiresAt: number;
}

const negativeResolveCache = new Map<string, NegativeResolveEntry>();

export function markTrackResolveFailed(
  trackId: string,
  reason: string,
  ttlMs = NEGATIVE_RESOLVE_TTL_MS
): void {
  if (!trackId) return;
  const boundedTtl = Math.max(1000, Math.min(NEGATIVE_RESOLVE_TTL_MS, ttlMs));
  negativeResolveCache.set(trackId, {
    reason: reason || 'UNKNOWN',
    expiresAt: Date.now() + boundedTtl,
  });
}

export function getNegativeResolveFailure(
  trackId: string,
  nowMs = Date.now()
): NegativeResolveEntry | null {
  if (!trackId) return null;
  const hit = negativeResolveCache.get(trackId);
  if (!hit) return null;
  if (hit.expiresAt <= nowMs) {
    negativeResolveCache.delete(trackId);
    return null;
  }
  return hit;
}

export function clearNegativeResolveCache(trackId?: string): void {
  if (trackId) {
    negativeResolveCache.delete(trackId);
  } else {
    negativeResolveCache.clear();
  }
}

// --- Smart Audio Cache Storage (LRU 150MB, caches audio after 30s playback) ---

interface AudioCacheLruEntry {
  cacheKey: string;
  size: number;
  lastUsedAt: number;
}

function loadAudioLru(): AudioCacheLruEntry[] {
  try {
    const raw = readSafeStorage(AUDIO_CACHE_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveAudioLru(entries: AudioCacheLruEntry[]): void {
  writeSafeStorage(AUDIO_CACHE_INDEX_KEY, JSON.stringify(entries));
}

function audioCacheRequestUrl(trackId: string): string {
  return `https://takt.local/audio-cache/${encodeURIComponent(trackId)}`;
}

export async function getCachedAudioBlobUrl(trackId: string): Promise<string | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(AUDIO_CACHE_NAME);
    const reqUrl = audioCacheRequestUrl(trackId);
    const res = await cache.match(reqUrl);
    if (!res) return null;
    const blob = await res.blob();
    if (blob.size < 4096) return null;

    // Touch LRU timestamp
    const lru = loadAudioLru();
    const idx = lru.findIndex((e) => e.cacheKey === reqUrl);
    if (idx >= 0) {
      lru[idx].lastUsedAt = Date.now();
      saveAudioLru(lru);
    }
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export async function cachePlayedAudioInBackground(
  trackId: string,
  fetchUrl: string,
  extraDataSaver: boolean
): Promise<void> {
  if (extraDataSaver || typeof caches === 'undefined') return;
  if (!fetchUrl || fetchUrl.startsWith('blob:')) return;

  try {
    const cache = await caches.open(AUDIO_CACHE_NAME);
    const reqUrl = audioCacheRequestUrl(trackId);
    const existing = await cache.match(reqUrl);
    if (existing) return;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18_000);
    try {
      const res = await fetch(fetchUrl, { signal: controller.signal });
      if (!res.ok) return;
      const blob = await res.blob();
      // Skip absurdly large files (> 24MB) or tiny invalid responses (< 16KB)
      if (blob.size < 16_384 || blob.size > 24 * 1024 * 1024) return;

      await cache.put(
        reqUrl,
        new Response(blob, {
          headers: { 'Content-Type': blob.type || 'audio/mpeg' },
        })
      );

      let lru = loadAudioLru().filter((e) => e.cacheKey !== reqUrl);
      lru.push({ cacheKey: reqUrl, size: blob.size, lastUsedAt: Date.now() });

      // Enforce 150 MB LRU cap
      lru.sort((a, b) => a.lastUsedAt - b.lastUsedAt);
      let total = lru.reduce((acc, item) => acc + item.size, 0);
      while (total > AUDIO_CACHE_MAX_BYTES && lru.length > 1) {
        const oldest = lru.shift()!;
        total -= oldest.size;
        await cache.delete(oldest.cacheKey).catch(() => {});
      }
      saveAudioLru(lru);
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Non-fatal background cache failure
  }
}
