import { getOAuthToken } from './auth/tokenVault';
import { sanitizeMetadataText, scanAudioFileMagicBytes } from './security/mediaFileGuard';
import { cleanTrackTitleAndArtist } from './metadataEnricher';
import type { VocabFlashcard } from './lyrics/bilingualEngine';
import type { BlockedEntry } from '../features/v10/songBlocker/blockerEngine';

/**
 * KLYX Cloud Sync Engine v8:
 * - Cross-Device Google Drive `appDataFolder` Auto-Sync (Android <-> Windows <-> Web)
 * - Syncs Playlists, Liked Tracks, EQ, Language Learning Vocab Flashcards, KLYX Studio Drafts,
 *   Celebration Theme Preferences, Song Memory Pins, & Per-Device Bluetooth EQ Profiles.
 * - Deterministic Last-Write-Wins + Union Merge (backward compatible with v1 snapshots).
 */

export const CLOUD_SYNC_SCHEMA_VERSION = 8;

export interface SyncPlaylist {
  id: string;
  name: string;
  updatedAt: number;
  trackIds: string[];
  origin?: 'local' | 'google' | 'spotify' | 'youtube_music';
}

export interface SyncStudioDraft {
  id: string;
  title: string;
  artist?: string;
  presetId: string;
  updatedAt: number;
  lyricSnippet?: string;
}

export interface SyncFestivalThemePrefs {
  autoFestivalTheme: boolean;
  festivalThemePreview: string;
  birthDate?: string;
}

export interface CloudSyncSnapshot {
  schemaVersion: number;
  updatedAt: number;
  playlists: SyncPlaylist[];
  likedTrackIds: string[];
  eq10Gains?: number[];
  surfaceTheme?: string;
  /** Cloud Sync v8: Language Learning Vocabulary Flashcards (`bilingualEngine.ts`) */
  vocabDeck?: VocabFlashcard[];
  /** Cloud Sync v8: Saved KLYX Studio drafts */
  studioDrafts?: SyncStudioDraft[];
  /** Cloud Sync v8: Full-App Celebration Theme settings */
  festivalThemePrefs?: SyncFestivalThemePrefs;
  /** Cloud Sync v8: Personal Song Memory Pins */
  songMemoryPins?: Record<string, { note: string; updatedAt: number }>;
  /** Cloud Sync v8: Per-device Bluetooth EQ/Booster profiles */
  bluetoothEqProfiles?: Record<string, { gains10: number[]; boostPercent: number; updatedAt: number }>;
  /** Cloud Sync v10: Blocked tracks & artists with auto-duplicate metadata */
  blockedTracks?: BlockedEntry[];
}

function mergeBlockedTracks(
  local: readonly BlockedEntry[] = [],
  remote: readonly BlockedEntry[] = []
): BlockedEntry[] {
  const map = new Map<string, BlockedEntry>();
  for (const item of [...local, ...remote]) {
    if (!item?.id) continue;
    const prev = map.get(item.id);
    if (!prev || item.blockedAt >= prev.blockedAt) {
      map.set(item.id, {
        ...item,
        matchedDuplicateCount: Math.max(prev?.matchedDuplicateCount || 0, item.matchedDuplicateCount || 0),
        matchedDuplicateIds: Array.from(
          new Set([...(prev?.matchedDuplicateIds || []), ...(item.matchedDuplicateIds || [])])
        ).slice(0, 100),
      });
    }
  }
  return [...map.values()].sort((a, b) => b.blockedAt - a.blockedAt);
}

function mergeVocabDecks(
  local: readonly VocabFlashcard[] = [],
  remote: readonly VocabFlashcard[] = []
): VocabFlashcard[] {
  const map = new Map<string, VocabFlashcard>();
  for (const card of [...local, ...remote]) {
    if (!card?.word) continue;
    const key = card.word.trim().toLowerCase();
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { ...card });
    } else {
      const newer = (card.savedAt || 0) >= (existing.savedAt || 0) ? card : existing;
      map.set(key, {
        ...newer,
        reviewCount: Math.max(existing.reviewCount || 0, card.reviewCount || 0),
      });
    }
  }
  return [...map.values()].sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0)).slice(0, 200);
}

function mergeStudioDrafts(
  local: readonly SyncStudioDraft[] = [],
  remote: readonly SyncStudioDraft[] = []
): SyncStudioDraft[] {
  const map = new Map<string, SyncStudioDraft>();
  for (const d of [...local, ...remote]) {
    if (!d?.id) continue;
    const existing = map.get(d.id);
    if (!existing || d.updatedAt >= existing.updatedAt) {
      map.set(d.id, { ...d });
    }
  }
  return [...map.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 50);
}

function mergeTimestampedRecord<T extends { updatedAt: number }>(
  local?: Record<string, T>,
  remote?: Record<string, T>
): Record<string, T> | undefined {
  if (!local && !remote) return undefined;
  const out: Record<string, T> = { ...(local || {}) };
  for (const [k, v] of Object.entries(remote || {})) {
    const existing = out[k];
    if (!existing || v.updatedAt >= existing.updatedAt) {
      out[k] = { ...v };
    }
  }
  return out;
}

export function mergeCloudSnapshots(
  local: CloudSyncSnapshot,
  remote: CloudSyncSnapshot
): CloudSyncSnapshot {
  const playlistMap = new Map<string, SyncPlaylist>();

  for (const pl of [...local.playlists, ...remote.playlists]) {
    const existing = playlistMap.get(pl.id);
    if (!existing) {
      playlistMap.set(pl.id, { ...pl, trackIds: [...new Set(pl.trackIds)] });
    } else {
      const winner = pl.updatedAt >= existing.updatedAt ? pl : existing;
      const mergedTracks = [...new Set([...existing.trackIds, ...pl.trackIds])];
      playlistMap.set(pl.id, {
        ...winner,
        trackIds: mergedTracks,
      });
    }
  }

  const newest = remote.updatedAt > local.updatedAt ? remote : local;
  const mergedVocab =
    local.vocabDeck || remote.vocabDeck
      ? mergeVocabDecks(local.vocabDeck, remote.vocabDeck)
      : undefined;
  const mergedDrafts =
    local.studioDrafts || remote.studioDrafts
      ? mergeStudioDrafts(local.studioDrafts, remote.studioDrafts)
      : undefined;

  return {
    schemaVersion: Math.max(local.schemaVersion, remote.schemaVersion, CLOUD_SYNC_SCHEMA_VERSION),
    updatedAt: Math.max(local.updatedAt, remote.updatedAt),
    playlists: [...playlistMap.values()],
    likedTrackIds: [...new Set([...local.likedTrackIds, ...remote.likedTrackIds])],
    eq10Gains: newest.eq10Gains || local.eq10Gains,
    surfaceTheme: newest.surfaceTheme || local.surfaceTheme,
    ...(mergedVocab ? { vocabDeck: mergedVocab } : {}),
    ...(mergedDrafts ? { studioDrafts: mergedDrafts } : {}),
    ...(newest.festivalThemePrefs || local.festivalThemePrefs
      ? { festivalThemePrefs: newest.festivalThemePrefs || local.festivalThemePrefs }
      : {}),
    ...(local.songMemoryPins || remote.songMemoryPins
      ? { songMemoryPins: mergeTimestampedRecord(local.songMemoryPins, remote.songMemoryPins) }
      : {}),
    ...(local.bluetoothEqProfiles || remote.bluetoothEqProfiles
      ? {
          bluetoothEqProfiles: mergeTimestampedRecord(
            local.bluetoothEqProfiles,
            remote.bluetoothEqProfiles
          ),
        }
      : {}),
    ...(local.blockedTracks || remote.blockedTracks
      ? { blockedTracks: mergeBlockedTracks(local.blockedTracks, remote.blockedTracks) }
      : {}),
  };
}

export interface UnifiedLibraryTrack {
  id: string;
  title: string;
  artist: string;
  source: string;
  videoId?: string;
}

export function dedupeUnifiedLibrary<T extends UnifiedLibraryTrack>(tracks: T[]): T[] {
  const seenVid = new Set<string>();
  const seenKey = new Set<string>();
  const out: T[] = [];

  for (const t of tracks) {
    if (t.videoId && seenVid.has(t.videoId)) continue;
    const key = `${t.title} ${t.artist}`
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '')
      .slice(0, 48);
    if (key && seenKey.has(key)) continue;

    if (t.videoId) seenVid.add(t.videoId);
    if (key) seenKey.add(key);
    out.push(t);
  }
  return out;
}

// ============================================================================
// GOOGLE DRIVE appDataFolder AUTO-SYNC (S15: Token strictly from tokenVault)
// ============================================================================

const SYNC_FILENAME = 'takt-sync-v1.json';

export async function syncWithGoogleDriveAppData(
  localSnapshot: CloudSyncSnapshot
): Promise<{ ok: boolean; merged?: CloudSyncSnapshot; message: string }> {
  const tok = await getOAuthToken('google');
  if (!tok?.accessToken) {
    return { ok: false, message: 'Masuk dengan Google terlebih dahulu untuk mengaktifkan Auto-Sync.' };
  }

  const headers = { Authorization: `Bearer ${tok.accessToken}` };
  try {
    // 1. Find existing sync file in appDataFolder
    const listRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name='${SYNC_FILENAME}'&fields=files(id,name,modifiedTime)`,
      { headers }
    );
    if (!listRes.ok) {
      return { ok: false, message: 'Gagal mengakses Google Drive appDataFolder.' };
    }
    const listData = (await listRes.json()) as { files?: Array<{ id: string }> };
    const existingId = listData.files?.[0]?.id;

    let merged = localSnapshot;
    if (existingId) {
      const dlRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(existingId)}?alt=media`,
        { headers }
      );
      if (dlRes.ok) {
        const remote = (await dlRes.json()) as CloudSyncSnapshot;
        if (remote && Array.isArray(remote.playlists)) {
          merged = mergeCloudSnapshots(localSnapshot, remote);
        }
      }
      // Update existing file
      await fetch(
        `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingId)}?uploadType=media`,
        {
          method: 'PATCH',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify(merged),
        }
      );
    } else {
      // Create new file in appDataFolder using multipart upload
      const boundary = 'takt_sync_boundary';
      const meta = JSON.stringify({ name: SYNC_FILENAME, parents: ['appDataFolder'] });
      const body =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
        `--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(merged)}\r\n` +
        `--${boundary}--`;
      await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      });
    }

    return { ok: true, merged, message: 'Sinkronisasi Google Drive berhasil.' };
  } catch {
    return { ok: false, message: 'Koneksi ke Google Drive terganggu.' };
  }
}

// ============================================================================
// TAKT CLOUD LOCKER (5TB PERSONAL AUDIO STORAGE IN GOOGLE DRIVE `TAKT_Locker`)
// ============================================================================

export interface CloudLockerFile {
  id: string;
  name: string;
  title: string;
  artist: string;
  sizeBytes: number;
  mimeType: string;
}

async function ensureDriveLockerFolder(accessToken: string): Promise<string | null> {
  const headers = { Authorization: `Bearer ${accessToken}` };
  const q = encodeURIComponent(
    "name='TAKT_Locker' and mimeType='application/vnd.google-apps.folder' and trashed=false"
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`,
    { headers }
  );
  if (res.ok) {
    const data = (await res.json()) as { files?: Array<{ id: string }> };
    if (data.files?.[0]?.id) return data.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'TAKT_Locker',
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) return null;
  const created = (await createRes.json()) as { id?: string };
  return created.id || null;
}

export async function listDriveLockerFiles(): Promise<{
  ok: boolean;
  files: CloudLockerFile[];
  message?: string;
}> {
  const tok = await getOAuthToken('google');
  if (!tok?.accessToken) {
    return { ok: false, files: [], message: 'Masuk dengan Google untuk membuka TAKT Cloud Locker.' };
  }
  try {
    const folderId = await ensureDriveLockerFolder(tok.accessToken);
    if (!folderId) return { ok: false, files: [], message: 'Folder TAKT_Locker belum dapat diakses.' };

    const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,size,mimeType)&pageSize=50`,
      { headers: { Authorization: `Bearer ${tok.accessToken}` } }
    );
    if (!res.ok) return { ok: false, files: [], message: 'Gagal memuat daftar lagu Cloud Locker.' };

    const data = (await res.json()) as {
      files?: Array<{ id: string; name: string; size?: string; mimeType?: string }>;
    };
    const files: CloudLockerFile[] = (data.files || []).map((f) => {
      const cleanRaw = sanitizeMetadataText(f.name.replace(/\.[^.]+$/, ''), 120);
      const { cleanTitle, cleanArtist } = cleanTrackTitleAndArtist(cleanRaw, 'TAKT Locker');
      return {
        id: f.id,
        name: f.name,
        title: cleanTitle,
        artist: cleanArtist,
        sizeBytes: Number(f.size || 0),
        mimeType: f.mimeType || 'audio/mpeg',
      };
    });
    return { ok: true, files };
  } catch {
    return { ok: false, files: [], message: 'Gagal terhubung ke Google Drive.' };
  }
}

export async function uploadAudioToDriveLocker(
  file: File
): Promise<{ ok: boolean; uploaded?: CloudLockerFile; message: string }> {
  // S16: Strict magic bytes verification BEFORE uploading anything
  const head = new Uint8Array(await file.slice(0, 512).arrayBuffer());
  const scan = scanAudioFileMagicBytes(head);
  if (!scan.safe) {
    return { ok: false, message: scan.reason || 'Berkas ditolak oleh pemeriksaan keamanan.' };
  }

  const tok = await getOAuthToken('google');
  if (!tok?.accessToken) {
    return { ok: false, message: 'Masuk dengan Google terlebih dahulu untuk mengunggah ke Cloud Locker.' };
  }

  try {
    const folderId = await ensureDriveLockerFolder(tok.accessToken);
    if (!folderId) return { ok: false, message: 'Gagal menyiapkan folder TAKT_Locker di Google Drive.' };

    const safeName = sanitizeMetadataText(file.name, 120) || `audio.${scan.format || 'mp3'}`;
    const form = new FormData();
    form.append(
      'metadata',
      new Blob([JSON.stringify({ name: safeName, parents: [folderId] })], {
        type: 'application/json',
      })
    );
    form.append('file', file);

    const res = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,mimeType',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok.accessToken}` },
        body: form,
      }
    );
    if (!res.ok) return { ok: false, message: 'Gagal mengunggah audio ke Google Drive.' };
    const created = (await res.json()) as { id: string; name: string; size?: string; mimeType?: string };
    const { cleanTitle, cleanArtist } = cleanTrackTitleAndArtist(
      safeName.replace(/\.[^.]+$/, ''),
      'TAKT Locker'
    );
    return {
      ok: true,
      uploaded: {
        id: created.id,
        name: created.name,
        title: cleanTitle,
        artist: cleanArtist,
        sizeBytes: Number(created.size || file.size),
        mimeType: created.mimeType || file.type || 'audio/mpeg',
      },
      message: `"${cleanTitle}" berhasil diunggah ke TAKT Cloud Locker.`,
    };
  } catch {
    return { ok: false, message: 'Koneksi terputus saat mengunggah ke Google Drive.' };
  }
}

export async function fetchDriveLockerStreamUrl(fileId: string): Promise<string | null> {
  const tok = await getOAuthToken('google');
  if (!tok?.accessToken) return null;
  try {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      { headers: { Authorization: `Bearer ${tok.accessToken}` } }
    );
    if (!res.ok) return null;
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

// ============================================================================
// REAL YOUTUBE MUSIC & SPOTIFY OAUTH PLAYLIST PULL
// ============================================================================

export async function fetchYouTubeMusicPlaylists(): Promise<SyncPlaylist[]> {
  const tok = await getOAuthToken('google');
  if (!tok?.accessToken) return [];
  try {
    const res = await fetch(
      'https://www.googleapis.com/youtube/v3/playlists?part=snippet&mine=true&maxResults=25',
      { headers: { Authorization: `Bearer ${tok.accessToken}` } }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      items?: Array<{ id?: string; snippet?: { title?: string } }>;
    };
    return (data.items || [])
      .filter((i) => i.id && i.snippet?.title)
      .map((i) => ({
        id: `ytm-${i.id}`,
        name: sanitizeMetadataText(i.snippet!.title!, 80),
        updatedAt: Date.now(),
        trackIds: [],
        origin: 'youtube_music',
      }));
  } catch {
    return [];
  }
}

export async function fetchSpotifyUserPlaylists(): Promise<
  Array<SyncPlaylist & { contentImported: boolean; unavailableReason?: string }>
> {
  const { listUserOwnedSpotifyPlaylists } = await import('./importers/spotifyApi');
  const res = await listUserOwnedSpotifyPlaylists();
  if (!res.ok) return [];
  return res.playlists
    .filter((pl) => pl.ownedOrCollaborative)
    .map((pl) => ({
      id: `sp-${pl.id}`,
      name: sanitizeMetadataText(pl.name, 80),
      updatedAt: Date.now(),
      trackIds: [],
      origin: 'spotify' as const,
      contentImported: false,
      unavailableReason: pl.unavailableReason,
    }));
}

// ============================================================================
// KLYX v9 UNIFIED SNAPSHOT BUILDER & APPLIER (Vocab, Drafts, Themes, Pins)
// ============================================================================

export async function buildLocalCloudSyncSnapshotV9(input: {
  playlists: SyncPlaylist[];
  likedTrackIds: string[];
  eq10Gains?: number[];
  surfaceTheme?: string;
  festivalThemePrefs?: SyncFestivalThemePrefs;
  bluetoothEqProfiles?: Record<string, { gains10: number[]; boostPercent: number; updatedAt: number }>;
}): Promise<CloudSyncSnapshot> {
  const [
    { loadVocabDeck },
    { listStudioDrafts },
    { exportSongMemoryPinsForCloudSync },
    { exportBlockedEntriesForSync },
  ] = await Promise.all([
    import('./lyrics/bilingualEngine'),
    import('../db/offlineStore'),
    import('../features/v9/discovery/smartDiscoveryEngine'),
    import('../features/v10/songBlocker/blockerEngine'),
  ]);

  const vocabDeck = loadVocabDeck();
  const rawDrafts = await listStudioDrafts().catch(() => []);
  const studioDrafts: SyncStudioDraft[] = rawDrafts.slice(0, 50).map((d) => ({
    id: d.id,
    title: d.trackTitle,
    artist: d.artist,
    presetId: d.reelsTemplate || d.layoutPreset,
    updatedAt: d.updatedAt,
    lyricSnippet: d.lyricsText ? d.lyricsText.slice(0, 120) : undefined,
  }));
  const songMemoryPins = exportSongMemoryPinsForCloudSync();
  const blockedTracks = exportBlockedEntriesForSync();

  return {
    schemaVersion: CLOUD_SYNC_SCHEMA_VERSION,
    updatedAt: Date.now(),
    playlists: input.playlists,
    likedTrackIds: [...new Set(input.likedTrackIds)],
    eq10Gains: input.eq10Gains,
    surfaceTheme: input.surfaceTheme,
    vocabDeck,
    studioDrafts,
    festivalThemePrefs: input.festivalThemePrefs,
    songMemoryPins,
    bluetoothEqProfiles: input.bluetoothEqProfiles,
    blockedTracks,
  };
}

export async function applyCloudSyncSnapshotV9(
  merged: CloudSyncSnapshot
): Promise<{ syncedPins: number; syncedVocab: number; syncedDrafts: number; syncedBlocked: number }> {
  let syncedPins = 0;
  let syncedBlocked = 0;
  if (merged.songMemoryPins) {
    const { applyCloudSyncedSongMemoryPins } = await import(
      '../features/v9/discovery/smartDiscoveryEngine'
    );
    applyCloudSyncedSongMemoryPins(merged.songMemoryPins);
    syncedPins = Object.keys(merged.songMemoryPins).length;
  }
  if (Array.isArray(merged.blockedTracks)) {
    const { importBlockedEntriesFromSync } = await import(
      '../features/v10/songBlocker/blockerEngine'
    );
    const synced = importBlockedEntriesFromSync(merged.blockedTracks);
    syncedBlocked = synced.length;
  }
  return {
    syncedPins,
    syncedVocab: merged.vocabDeck?.length ?? 0,
    syncedDrafts: merged.studioDrafts?.length ?? 0,
    syncedBlocked,
  };
}

