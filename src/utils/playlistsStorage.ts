import type { CustomPlaylist, Track } from '../types/music';
import { readSafeStorage, removeSafeStorage, writeSafeStorage } from './safeStorage';

const PLAYLISTS_KEY = 'refourx_custom_playlists_v1';
const RECENT_KEY = 'refourx_recently_played_v1';
const SEARCH_HISTORY_KEY = 'refourx_search_history_v1';
const MAX_RECENT = 16;
const MAX_SEARCH_HISTORY = 10;

export const LIKED_PLAYLIST_ID = 'pl-disukai-takt';

export function ensureLikedPlaylist(playlists: CustomPlaylist[]): CustomPlaylist[] {
  const existingIdx = playlists.findIndex(
    (p) => p.id === LIKED_PLAYLIST_ID || p.isSystemLiked
  );
  if (existingIdx >= 0) {
    const existing = { ...playlists[existingIdx], id: LIKED_PLAYLIST_ID, isSystemLiked: true };
    if (existingIdx === 0) return [existing, ...playlists.slice(1)];
    return [existing, ...playlists.filter((_, i) => i !== existingIdx)];
  }
  const now = Date.now();
  const likedPlaylist: CustomPlaylist = {
    id: LIKED_PLAYLIST_ID,
    name: 'Disukai',
    description: 'Semua lagu yang kamu sukai dengan ikon hati di ReFourX.',
    tracks: [],
    createdAt: now,
    updatedAt: now,
    isSystemLiked: true,
  };
  return [likedPlaylist, ...playlists];
}

export function getLikedTrackIds(playlists: CustomPlaylist[]): Set<string> {
  const liked = playlists.find((p) => p.id === LIKED_PLAYLIST_ID || p.isSystemLiked);
  return new Set((liked?.tracks || []).map((t) => t.id));
}

export function toggleTrackLiked(
  playlists: CustomPlaylist[],
  track: Track
): { playlists: CustomPlaylist[]; liked: boolean } {
  const ensured = ensureLikedPlaylist(playlists);
  let nowLiked = false;
  const next = ensured.map((pl) => {
    if (pl.id !== LIKED_PLAYLIST_ID && !pl.isSystemLiked) return pl;
    const exists = pl.tracks.some((t) => t.id === track.id);
    if (exists) {
      nowLiked = false;
      return {
        ...pl,
        tracks: pl.tracks.filter((t) => t.id !== track.id),
        updatedAt: Date.now(),
      };
    }
    nowLiked = true;
    return {
      ...pl,
      tracks: [track, ...pl.tracks],
      updatedAt: Date.now(),
    };
  });
  return { playlists: next, liked: nowLiked };
}

export function loadPlaylists(): CustomPlaylist[] {
  try {
    const raw = readSafeStorage(PLAYLISTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CustomPlaylist[];
      if (Array.isArray(parsed)) return ensureLikedPlaylist(parsed);
    }
  } catch {
    // Fall back to default
  }
  return ensureLikedPlaylist([
    {
      id: 'pl-favorit-takt',
      name: 'Favorit Saya',
      description: 'Koleksi lagu pilihan yang siap diputar dan disimpan offline.',
      tracks: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
  ]);
}

export function savePlaylists(playlists: CustomPlaylist[]): void {
  writeSafeStorage(PLAYLISTS_KEY, JSON.stringify(playlists));
}

export function loadRecentlyPlayed(): Track[] {
  try {
    const raw = readSafeStorage(RECENT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Track[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore
  }
  return [];
}

export function pushRecentlyPlayed(track: Track): Track[] {
  const current = loadRecentlyPlayed().filter((t) => t.id !== track.id);
  const next = [track, ...current].slice(0, MAX_RECENT);
  writeSafeStorage(RECENT_KEY, JSON.stringify(next));
  return next;
}

/**
 * Removes partial typing prefix fragments (e.g. "dj", "dj pa", "dj party") when a more complete
 * query ("dj party with a jagaban") exists in recent search history.
 */
export function dedupePrefixSearchHistory(items: readonly string[]): string[] {
  const cleaned: string[] = [];
  for (const raw of items) {
    const q = (raw || '').trim();
    if (q.length < 2) continue;
    const lower = q.toLowerCase();
    // Skip if already present or strictly a shorter prefix of a more complete newer query
    const shadowedByLonger = cleaned.some(
      (existing) =>
        existing.toLowerCase() === lower ||
        (existing.toLowerCase().startsWith(lower) && existing.length > q.length)
    );
    if (shadowedByLonger) continue;
    // Remove any older entries that are strict prefixes of this fuller query
    for (let i = cleaned.length - 1; i >= 0; i--) {
      if (lower.startsWith(cleaned[i].toLowerCase()) && q.length > cleaned[i].length) {
        cleaned.splice(i, 1);
      }
    }
    cleaned.push(q);
  }
  return cleaned.slice(0, MAX_SEARCH_HISTORY);
}

export function loadSearchHistory(): string[] {
  try {
    const raw = readSafeStorage(SEARCH_HISTORY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        const valid = parsed.filter(
          (item): item is string => typeof item === 'string' && item.trim().length > 0
        );
        return dedupePrefixSearchHistory(valid);
      }
    }
  } catch {
    // Ignore
  }
  return [];
}

export function pushSearchHistory(query: string): string[] {
  const clean = query.trim().slice(0, 120);
  if (clean.length < 2) return loadSearchHistory();
  const current = loadSearchHistory().filter((q) => q.toLowerCase() !== clean.toLowerCase());
  const next = dedupePrefixSearchHistory([clean, ...current]);
  writeSafeStorage(SEARCH_HISTORY_KEY, JSON.stringify(next));
  return next;
}

export function removeSearchHistoryItem(query: string): string[] {
  const next = loadSearchHistory().filter((q) => q.toLowerCase() !== query.toLowerCase());
  writeSafeStorage(SEARCH_HISTORY_KEY, JSON.stringify(next));
  return next;
}

export function clearSearchHistory(): string[] {
  removeSafeStorage(SEARCH_HISTORY_KEY);
  removeSafeStorage('takt_search_history_v1');
  removeSafeStorage('klyx_search_history_v1');
  return [];
}

export function exportPlaylistsToJson(playlists: CustomPlaylist[]): string {
  return JSON.stringify(
    {
      app: 'ReFourX',
      version: 1,
      exportedAt: new Date().toISOString(),
      playlists,
    },
    null,
    2
  );
}

function sanitizeImportedTrack(raw: unknown): Track | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 120) : '';
  const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 200) : '';
  const artist = typeof obj.artist === 'string' ? obj.artist.trim().slice(0, 160) : 'Unknown Artist';
  if (!id || !title) return null;

  const source =
    obj.source === 'youtube' ||
    obj.source === 'audius' ||
    obj.source === 'jamendo' ||
    obj.source === 'archive' ||
    obj.source === 'deezer' ||
    obj.source === 'itunes' ||
    obj.source === 'studio' ||
    obj.source === 'local'
      ? obj.source
      : 'youtube';

  const duration =
    typeof obj.duration === 'number' && Number.isFinite(obj.duration) && obj.duration > 0
      ? Math.min(21600, Math.round(obj.duration))
      : 180;

  return {
    id,
    videoId: typeof obj.videoId === 'string' ? obj.videoId.slice(0, 24) : undefined,
    providerId: typeof obj.providerId === 'string' ? obj.providerId.slice(0, 120) : undefined,
    channelName: typeof obj.channelName === 'string' ? obj.channelName.slice(0, 120) : undefined,
    title,
    artist,
    album: typeof obj.album === 'string' ? obj.album.slice(0, 160) : undefined,
    genre: typeof obj.genre === 'string' ? obj.genre.slice(0, 80) : 'Full Audio',
    duration,
    artworkUrl: typeof obj.artworkUrl === 'string' && /^https:\/\//i.test(obj.artworkUrl) ? obj.artworkUrl : null,
    artworkHdUrl:
      typeof obj.artworkHdUrl === 'string' && /^https:\/\//i.test(obj.artworkHdUrl) ? obj.artworkHdUrl : null,
    streamUrl:
      typeof obj.streamUrl === 'string' && /^https:\/\//i.test(obj.streamUrl) ? obj.streamUrl : null,
    source,
    isPreviewOnly: Boolean(obj.isPreviewOnly),
    dominantColor: typeof obj.dominantColor === 'string' ? obj.dominantColor.slice(0, 32) : undefined,
  };
}

export function parseImportedPlaylistsJson(rawJson: string): CustomPlaylist[] {
  const parsed = JSON.parse(rawJson) as unknown;
  const candidateList = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { playlists?: unknown }).playlists)
      ? ((parsed as { playlists: unknown[] }).playlists)
      : null;

  if (!candidateList) {
    throw new Error('Format JSON playlist tidak dikenali.');
  }

  const now = Date.now();
  const validPlaylists: CustomPlaylist[] = [];

  for (const item of candidateList.slice(0, 50)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 80) : '';
    if (!name) continue;

    const rawTracks = Array.isArray(obj.tracks) ? obj.tracks : [];
    const seenTrackIds = new Set<string>();
    const tracks: Track[] = [];
    for (const rawTrack of rawTracks.slice(0, 300)) {
      const sanitized = sanitizeImportedTrack(rawTrack);
      if (sanitized && !seenTrackIds.has(sanitized.id)) {
        seenTrackIds.add(sanitized.id);
        tracks.push(sanitized);
      }
    }

    const rawMix = obj.mixTransition as Record<string, unknown> | undefined;
    const rawMixMode = rawMix?.mode;
    const mixTransition: CustomPlaylist['mixTransition'] =
      rawMix &&
      (rawMixMode === 'crossfade' || rawMixMode === 'fade' || rawMixMode === 'instant-cut')
        ? {
            mode: rawMixMode,
            durationSec:
              rawMixMode === 'instant-cut'
                ? 0
                : Math.max(
                    1,
                    Math.min(12, Math.round(typeof rawMix.durationSec === 'number' ? rawMix.durationSec : 4))
                  ),
            autoMixTempoMatch: rawMix.autoMixTempoMatch !== false,
          }
        : undefined;

    validPlaylists.push({
      id: `pl-imp-${now}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      description:
        typeof obj.description === 'string' ? obj.description.trim().slice(0, 200) : 'Diimpor dari JSON',
      tracks,
      createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : now,
      updatedAt: now,
      ...(mixTransition ? { mixTransition } : {}),
    });
  }

  if (validPlaylists.length === 0) {
    throw new Error('Tidak ada playlist valid ditemukan di berkas JSON.');
  }

  return validPlaylists;
}

export function updatePlaylistMixTransition(
  playlists: CustomPlaylist[],
  playlistId: string,
  mixTransition: CustomPlaylist['mixTransition']
): CustomPlaylist[] {
  const next = playlists.map((pl) =>
    pl.id === playlistId
      ? {
          ...pl,
          mixTransition,
          updatedAt: Date.now(),
        }
      : pl
  );
  savePlaylists(next);
  return next;
}

