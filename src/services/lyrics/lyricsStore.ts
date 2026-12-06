/**
 * TAKT v5.1 — Local Per-Track IndexedDB Lyrics Store (R40)
 *
 * - Copyright-safe: lyrics are cached ONLY locally on the user's device, never persisted on server/repo.
 * - Key: trackId + rounded duration bucket (2-second granularity)
 * - Precedence: user-edited lyrics ALWAYS win over all automatic sources.
 * - Supports `resetTrackLyricsToSource` to restore the automatic source cleanly.
 */

import { parseLrc } from '../../utils/colorAndLyrics';
import type { LyricConfidence, LyricLine, LyricOrigin } from './types';

export interface StoredLyricsSnapshot {
  lines: LyricLine[];
  plainText: string | null;
  syncedRaw: string | null;
  origin: LyricOrigin;
  originLabel: string;
  confidence: LyricConfidence;
  isSynced: boolean;
  isApproximate: boolean;
  savedAt: number;
}

export interface TrackLyricsRecord {
  key: string;
  trackId: string;
  durationBucket: number;
  userEdited: StoredLyricsSnapshot | null;
  autoSource: StoredLyricsSnapshot | null;
  updatedAt: number;
}

const DB_NAME = 'takt-lyrics-cache';
const DB_VERSION = 1;
const STORE_NAME = 'track_lyrics';

// In-memory fallback if IndexedDB is blocked (e.g., private browsing edge cases)
const memoryFallback = new Map<string, TrackLyricsRecord>();

export function buildLyricsCacheKey(trackId: string, durationSec?: number): {
  key: string;
  durationBucket: number;
} {
  const safeId = (trackId || 'unknown').trim();
  const dur = typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec > 0
    ? Math.round(durationSec / 2) * 2
    : 0;
  return { key: `${safeId}::d${dur}`, durationBucket: dur };
}

function openLyricsDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          store.createIndex('by_trackId', 'trackId', { unique: false });
          store.createIndex('by_updatedAt', 'updatedAt', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readRecord(key: string): Promise<TrackLyricsRecord | null> {
  const db = await openLyricsDb();
  if (!db) return memoryFallback.get(key) ?? null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as TrackLyricsRecord | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(memoryFallback.get(key) ?? null);
      };
    } catch {
      db.close();
      resolve(memoryFallback.get(key) ?? null);
    }
  });
}

async function writeRecord(record: TrackLyricsRecord): Promise<void> {
  memoryFallback.set(record.key, record);
  const db = await openLyricsDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function getTrackLyricsRecord(
  trackId: string,
  durationSec?: number
): Promise<TrackLyricsRecord | null> {
  const { key } = buildLyricsCacheKey(trackId, durationSec);
  return readRecord(key);
}

/**
 * Returns the active lyrics snapshot for a track.
 * User-edited lyrics ALWAYS take precedence over automatic sources.
 */
export async function getEffectiveTrackLyrics(
  trackId: string,
  durationSec?: number
): Promise<{ snapshot: StoredLyricsSnapshot; isUserEdited: boolean; hasAutoSource: boolean } | null> {
  const rec = await getTrackLyricsRecord(trackId, durationSec);
  if (!rec) return null;
  if (rec.userEdited) {
    return {
      snapshot: rec.userEdited,
      isUserEdited: true,
      hasAutoSource: Boolean(rec.autoSource),
    };
  }
  if (rec.autoSource) {
    return {
      snapshot: rec.autoSource,
      isUserEdited: false,
      hasAutoSource: true,
    };
  }
  return null;
}

/**
 * Saves an automatic lyrics source result WITHOUT overriding existing user edits.
 */
export async function saveAutoTrackLyrics(
  trackId: string,
  durationSec: number | undefined,
  snapshot: Omit<StoredLyricsSnapshot, 'savedAt'>
): Promise<TrackLyricsRecord> {
  const { key, durationBucket } = buildLyricsCacheKey(trackId, durationSec);
  const existing = await readRecord(key);
  const now = Date.now();
  const next: TrackLyricsRecord = {
    key,
    trackId,
    durationBucket,
    userEdited: existing?.userEdited ?? null,
    autoSource: { ...snapshot, savedAt: now },
    updatedAt: now,
  };
  await writeRecord(next);
  return next;
}

/**
 * Saves user-edited / manually synced / transcribed-and-confirmed lyrics.
 * Automatically takes precedence over any cached automatic source.
 */
export async function saveUserTrackLyrics(
  trackId: string,
  durationSec: number | undefined,
  snapshot: Omit<StoredLyricsSnapshot, 'savedAt'>
): Promise<TrackLyricsRecord> {
  const { key, durationBucket } = buildLyricsCacheKey(trackId, durationSec);
  const existing = await readRecord(key);
  const now = Date.now();
  const next: TrackLyricsRecord = {
    key,
    trackId,
    durationBucket,
    userEdited: { ...snapshot, savedAt: now },
    autoSource: existing?.autoSource ?? null,
    updatedAt: now,
  };
  await writeRecord(next);
  return next;
}

/**
 * R40: Clears user edits and reverts to the cached automatic source (if any).
 */
export async function resetTrackLyricsToSource(
  trackId: string,
  durationSec?: number
): Promise<StoredLyricsSnapshot | null> {
  const { key, durationBucket } = buildLyricsCacheKey(trackId, durationSec);
  const existing = await readRecord(key);
  if (!existing) return null;
  const next: TrackLyricsRecord = {
    key,
    trackId,
    durationBucket,
    userEdited: null,
    autoSource: existing.autoSource,
    updatedAt: Date.now(),
  };
  await writeRecord(next);
  return next.autoSource;
}

/**
 * Bundles synced (.lrc) or plain lyrics into the local IndexedDB lyrics store
 * when a track is saved to Offline Deck so lyrics work 100% offline.
 */
export async function saveOfflineBundledLyrics(
  trackId: string,
  durationSec: number | undefined,
  syncedRaw?: string | null,
  plainText?: string | null
): Promise<TrackLyricsRecord | null> {
  const cleanSynced = typeof syncedRaw === 'string' && syncedRaw.trim() ? syncedRaw.trim() : null;
  const cleanPlain = typeof plainText === 'string' && plainText.trim() ? plainText.trim() : null;
  if (!cleanSynced && !cleanPlain) return null;

  const parsedLines: LyricLine[] = cleanSynced
    ? parseLrc(cleanSynced).map((l) => ({ time: l.time, text: l.text }))
    : (cleanPlain || '')
        .split(/\r?\n/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((text, idx) => ({ time: idx * 3, text }));

  return saveAutoTrackLyrics(trackId, durationSec, {
    lines: parsedLines,
    plainText: cleanPlain || parsedLines.map((l) => l.text).join('\n'),
    syncedRaw: cleanSynced,
    origin: cleanSynced ? 'lrclib-synced' : 'lrclib-plain',
    originLabel: cleanSynced ? 'Lirik Sinkron Offline (.lrc)' : 'Lirik Offline',
    confidence: cleanSynced ? 'high' : 'medium',
    isSynced: Boolean(cleanSynced && parsedLines.length > 0),
    isApproximate: !cleanSynced,
  });
}

export async function clearAllCachedLyrics(): Promise<void> {
  memoryFallback.clear();
  const db = await openLyricsDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
