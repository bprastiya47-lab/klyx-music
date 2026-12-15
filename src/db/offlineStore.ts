import type { OfflineTrackMeta, Track } from '../types/music';
import { deleteOfflineFileNative } from '../player/engine/nativeAndroid';
import {
  getEffectiveTrackLyrics,
  saveOfflineBundledLyrics,
} from '../services/lyrics/lyricsStore';

const DB_NAME = 'takt_offline_deck_v2';
const DB_VERSION = 2;
const STORE_META = 'tracks_meta';
const STORE_BLOBS = 'tracks_blobs';
const STORE_STUDIO_DRAFTS = 'studio_drafts';

export interface StudioDraftRecord {
  id: string;
  trackId: string;
  trackTitle: string;
  artist: string;
  reelsTemplate: string;
  aspect: string;
  videoAspect: string;
  cardFormat: string;
  layoutPreset: string;
  filmLut: string;
  bgBlur: number;
  vignette: number;
  filmGrain: number;
  beatEffect: string;
  beatIntensity: number;
  clipLength: 15 | 30 | 60;
  clipStartSec: number;
  lyricsText: string;
  motionLyricStyle?: string;
  beatAutoCut?: boolean;
  updatedAt: number;
}

export interface OfflineBlobRecord {
  id: string;
  audioBlob: Blob;
  artworkBlob: Blob | null;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openOfflineDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia di perangkat ini.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_STUDIO_DRAFTS)) {
        db.createObjectStore(STORE_STUDIO_DRAFTS, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Gagal membuka IndexedDB.'));
    };
  });

  return dbPromise;
}

export async function saveTrackOffline(
  track: Track,
  audioBlob: Blob,
  artworkBlob: Blob | null,
  lyrics?: { syncedRaw?: string | null; plain?: string | null },
  overrideAudioBytes?: number,
  cacheMode?: 'full-audio' | 'metadata-only'
): Promise<OfflineTrackMeta> {
  const db = await openOfflineDB();
  const audioBytes =
    typeof overrideAudioBytes === 'number' && overrideAudioBytes > 0
      ? overrideAudioBytes
      : audioBlob.size;
  const totalBytes = audioBytes + (artworkBlob ? artworkBlob.size : 0);

  let resolvedSyncedRaw = lyrics?.syncedRaw || null;
  let resolvedPlain = lyrics?.plain || null;

  if (!resolvedSyncedRaw && !resolvedPlain) {
    try {
      const existingLyrics = await getEffectiveTrackLyrics(track.id, track.duration);
      if (existingLyrics?.snapshot) {
        resolvedSyncedRaw = existingLyrics.snapshot.syncedRaw || null;
        resolvedPlain = existingLyrics.snapshot.plainText || null;
      }
    } catch {
      // Ignore lyrics store lookup errors during offline save
    }
  }

  const meta: OfflineTrackMeta = {
    id: track.id,
    videoId: track.videoId,
    title: track.title,
    artist: track.artist,
    album: track.album,
    genre: track.genre,
    duration: track.duration,
    source: track.source,
    artworkUrl: track.artworkUrl,
    artworkHdUrl: track.artworkHdUrl,
    streamUrl: track.streamUrl,
    dominantColor: track.dominantColor,
    syncedLyricsRaw: resolvedSyncedRaw,
    plainLyrics: resolvedPlain,
    byteSize: totalBytes,
    hasArtworkBlob: Boolean(artworkBlob),
    cacheMode: cacheMode ?? (audioBytes > 0 || track.source === 'studio' ? 'full-audio' : 'metadata-only'),
    savedAt: Date.now(),
    lastPlayedAt: Date.now(),
    pinned: false,
  };

  if (resolvedSyncedRaw || resolvedPlain) {
    void saveOfflineBundledLyrics(track.id, track.duration, resolvedSyncedRaw, resolvedPlain).catch(
      () => {}
    );
  }

  const blobRecord: OfflineBlobRecord = {
    id: track.id,
    audioBlob,
    artworkBlob,
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_META).put(meta);
    tx.objectStore(STORE_BLOBS).put(blobRecord);

    tx.oncomplete = () => resolve(meta);
    tx.onerror = () => reject(tx.error || new Error('Gagal menyimpan lagu ke memori lokal.'));
    tx.onabort = () => reject(tx.error || new Error('Penyimpanan dibatalkan (kuota penuh).'));
  });
}

export async function getOfflineMeta(id: string): Promise<OfflineTrackMeta | null> {
  try {
    const db = await openOfflineDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get(id);
      req.onsuccess = () => resolve((req.result as OfflineTrackMeta) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function getAllOfflineTracks(): Promise<OfflineTrackMeta[]> {
  try {
    const db = await openOfflineDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).getAll();
      req.onsuccess = () => {
        const items = (req.result as OfflineTrackMeta[]) || [];
        items.sort((a, b) => b.savedAt - a.savedAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function getOfflineBlob(id: string): Promise<OfflineBlobRecord | null> {
  try {
    const db = await openOfflineDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readonly');
      const req = tx.objectStore(STORE_BLOBS).get(id);
      req.onsuccess = () => resolve((req.result as OfflineBlobRecord) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteOfflineTrack(id: string): Promise<void> {
  void deleteOfflineFileNative(id);
  const db = await openOfflineDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_META).delete(id);
    tx.objectStore(STORE_BLOBS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllOfflineTracks(): Promise<void> {
  const db = await openOfflineDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_META).clear();
    tx.objectStore(STORE_BLOBS).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function offlineMetaToTrack(meta: OfflineTrackMeta): Track {
  return {
    id: meta.id,
    videoId: meta.videoId,
    title: meta.title,
    artist: meta.artist,
    album: meta.album,
    genre: meta.genre,
    duration: meta.duration,
    artworkUrl: meta.artworkUrl,
    artworkHdUrl: meta.artworkHdUrl,
    streamUrl: meta.streamUrl,
    source: meta.source,
    dominantColor: meta.dominantColor,
    offlineSizeBytes: meta.byteSize,
    savedAt: meta.savedAt,
  };
}

export async function getOfflineBundledLyrics(
  trackId: string,
  durationSec?: number
): Promise<{ syncedRaw: string | null; plain: string | null } | null> {
  const meta = await getOfflineMeta(trackId);
  if (meta && (meta.syncedLyricsRaw || meta.plainLyrics)) {
    return {
      syncedRaw: meta.syncedLyricsRaw || null,
      plain: meta.plainLyrics || null,
    };
  }
  const stored = await getEffectiveTrackLyrics(trackId, durationSec);
  if (stored?.snapshot && (stored.snapshot.syncedRaw || stored.snapshot.plainText)) {
    return {
      syncedRaw: stored.snapshot.syncedRaw || null,
      plain: stored.snapshot.plainText || null,
    };
  }
  return null;
}

export async function updateOfflineTrackMetadata(
  id: string,
  patch: {
    title?: string;
    artist?: string;
    album?: string;
    genre?: string;
    plainLyrics?: string;
    artworkUrl?: string | null;
  }
): Promise<boolean> {
  try {
    const db = await openOfflineDB();
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction([STORE_META], 'readwrite');
      const store = tx.objectStore(STORE_META);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as OfflineTrackMeta | undefined;
        if (!existing) {
          resolve(false);
          return;
        }
        const updated: OfflineTrackMeta = {
          ...existing,
          title: patch.title !== undefined ? patch.title : existing.title,
          artist: patch.artist !== undefined ? patch.artist : existing.artist,
          album: patch.album !== undefined ? patch.album : existing.album,
          genre: patch.genre !== undefined ? patch.genre : existing.genre,
          plainLyrics: patch.plainLyrics !== undefined ? patch.plainLyrics : existing.plainLyrics,
          artworkUrl: patch.artworkUrl !== undefined ? patch.artworkUrl : existing.artworkUrl,
        };
        store.put(updated);
      };
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

export const updateOfflineTrackMeta = updateOfflineTrackMetadata;

export async function touchOfflineTrackPlayed(id: string, playedAt = Date.now()): Promise<boolean> {
  try {
    const db = await openOfflineDB();
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction([STORE_META], 'readwrite');
      const store = tx.objectStore(STORE_META);
      const req = store.get(id);
      req.onsuccess = () => {
        const existing = req.result as OfflineTrackMeta | undefined;
        if (!existing) {
          resolve(false);
          return;
        }
        store.put({ ...existing, lastPlayedAt: playedAt });
      };
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

export async function toggleOfflineTrackPinned(id: string, pinned?: boolean): Promise<boolean> {
  try {
    const db = await openOfflineDB();
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction([STORE_META], 'readwrite');
      const store = tx.objectStore(STORE_META);
      const req = store.get(id);
      let nextPinned = false;
      req.onsuccess = () => {
        const existing = req.result as OfflineTrackMeta | undefined;
        if (!existing) {
          resolve(false);
          return;
        }
        nextPinned = typeof pinned === 'boolean' ? pinned : !existing.pinned;
        store.put({ ...existing, pinned: nextPinned });
      };
      tx.oncomplete = () => resolve(nextPinned);
      tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

// =============================================================================
// AUTO-SAVE KLYX STUDIO DRAFTS (IndexedDB `studio_drafts` + memory fallback)
// =============================================================================

const studioDraftMemoryFallback = new Map<string, StudioDraftRecord>();

export function buildStudioDraftId(trackId: string): string {
  return `draft:${trackId || 'default'}`;
}

export async function saveStudioDraft(draft: StudioDraftRecord): Promise<boolean> {
  const normalized: StudioDraftRecord = {
    ...draft,
    id: draft.id || buildStudioDraftId(draft.trackId),
    updatedAt: Date.now(),
  };
  studioDraftMemoryFallback.set(normalized.id, normalized);
  try {
    const db = await openOfflineDB();
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction([STORE_STUDIO_DRAFTS], 'readwrite');
      tx.objectStore(STORE_STUDIO_DRAFTS).put(normalized);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch {
    return true;
  }
}

export async function loadStudioDraft(trackId: string): Promise<StudioDraftRecord | null> {
  const id = buildStudioDraftId(trackId);
  try {
    const db = await openOfflineDB();
    const record = await new Promise<StudioDraftRecord | null>((resolve) => {
      const tx = db.transaction([STORE_STUDIO_DRAFTS], 'readonly');
      const req = tx.objectStore(STORE_STUDIO_DRAFTS).get(id);
      req.onsuccess = () => resolve((req.result as StudioDraftRecord) || null);
      req.onerror = () => resolve(null);
    });
    if (record) {
      studioDraftMemoryFallback.set(id, record);
      return record;
    }
  } catch {
    // Fallback to in-memory copy
  }
  return studioDraftMemoryFallback.get(id) || null;
}

export async function listStudioDrafts(): Promise<StudioDraftRecord[]> {
  try {
    const db = await openOfflineDB();
    const list = await new Promise<StudioDraftRecord[]>((resolve) => {
      const tx = db.transaction([STORE_STUDIO_DRAFTS], 'readonly');
      const req = tx.objectStore(STORE_STUDIO_DRAFTS).getAll();
      req.onsuccess = () => resolve(((req.result as StudioDraftRecord[]) || []).sort((a, b) => b.updatedAt - a.updatedAt));
      req.onerror = () => resolve([]);
    });
    return list;
  } catch {
    return Array.from(studioDraftMemoryFallback.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }
}

export async function deleteStudioDraft(trackId: string): Promise<void> {
  const id = buildStudioDraftId(trackId);
  studioDraftMemoryFallback.delete(id);
  try {
    const db = await openOfflineDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction([STORE_STUDIO_DRAFTS], 'readwrite');
      tx.objectStore(STORE_STUDIO_DRAFTS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore IDB errors
  }
}
