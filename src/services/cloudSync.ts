import { getOAuthToken } from './auth/tokenVault';
import { sanitizeMetadataText, scanAudioFileMagicBytes } from './security/mediaFileGuard';
import { cleanTrackTitleAndArtist } from './metadataEnricher';

/**
 * TAKT v4.5 Cloud Engine:
 * - Cross-Device Google Drive `appDataFolder` Auto-Sync (Android <-> Windows <-> Web)
 * - TAKT Cloud Locker (5TB Personal Audio Storage in user's own Google Drive `TAKT_Locker`)
 * - Real YouTube Music & Spotify OAuth Playlist Sync
 * - Deterministic Last-Write-Wins + Playlist Union Merge
 */

export interface SyncPlaylist {
  id: string;
  name: string;
  updatedAt: number;
  trackIds: string[];
  origin?: 'local' | 'google' | 'spotify' | 'youtube_music';
}

export interface CloudSyncSnapshot {
  schemaVersion: number;
  updatedAt: number;
  playlists: SyncPlaylist[];
  likedTrackIds: string[];
  eq10Gains?: number[];
  surfaceTheme?: string;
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
  return {
    schemaVersion: Math.max(local.schemaVersion, remote.schemaVersion, 1),
    updatedAt: Math.max(local.updatedAt, remote.updatedAt),
    playlists: [...playlistMap.values()],
    likedTrackIds: [...new Set([...local.likedTrackIds, ...remote.likedTrackIds])],
    eq10Gains: newest.eq10Gains || local.eq10Gains,
    surfaceTheme: newest.surfaceTheme || local.surfaceTheme,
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

export async function fetchSpotifyUserPlaylists(): Promise<SyncPlaylist[]> {
  const tok = await getOAuthToken('spotify');
  if (!tok?.accessToken) return [];
  try {
    const res = await fetch('https://api.spotify.com/v1/me/playlists?limit=25', {
      headers: { Authorization: `Bearer ${tok.accessToken}` },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      items?: Array<{ id?: string; name?: string }>;
    };
    return (data.items || [])
      .filter((i) => i.id && i.name)
      .map((i) => ({
        id: `sp-${i.id}`,
        name: sanitizeMetadataText(i.name!, 80),
        updatedAt: Date.now(),
        trackIds: [],
        origin: 'spotify',
      }));
  } catch {
    return [];
  }
}
