/**
 * Milestone 4.2 & 4.3: Cross-Device Cloud Sync (Google Drive appDataFolder) + Unified Library Merge.
 * Uses deterministic Last-Write-Wins + Playlist Union Merge so Android <-> Windows <-> Web never lose tracks.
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
      // Keep newer metadata + union trackIds so no added track is ever lost
      const winner = pl.updatedAt >= existing.updatedAt ? pl : existing;
      const mergedTracks = [...new Set([...existing.trackIds, ...pl.trackIds])];
      playlistMap.set(pl.id, {
        ...winner,
        trackIds: mergedTracks,
      });
    }
  }

  return {
    schemaVersion: Math.max(local.schemaVersion, remote.schemaVersion, 1),
    updatedAt: Math.max(local.updatedAt, remote.updatedAt),
    playlists: [...playlistMap.values()],
    likedTrackIds: [...new Set([...local.likedTrackIds, ...remote.likedTrackIds])],
  };
}

export interface UnifiedLibraryTrack {
  id: string;
  title: string;
  artist: string;
  source: string;
  videoId?: string;
}

/**
 * Deduplicates tracks merged from Google + Spotify + YT Music + Local using normalized title+artist or videoId.
 */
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
