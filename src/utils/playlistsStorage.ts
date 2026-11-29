import type { CustomPlaylist, Track } from '../types/music';

const PLAYLISTS_KEY = 'takt_custom_playlists_v1';
const RECENT_KEY = 'takt_recently_played_v1';
const MAX_RECENT = 14;

export function loadPlaylists(): CustomPlaylist[] {
  try {
    const raw = localStorage.getItem(PLAYLISTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CustomPlaylist[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Fall back to default
  }
  return [
    {
      id: 'pl-favorit-takt',
      name: 'Favorit Saya',
      description: 'Koleksi lagu pilihan yang siap diputar dan disimpan offline.',
      tracks: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
  ];
}

export function savePlaylists(playlists: CustomPlaylist[]): void {
  try {
    localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(playlists));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadRecentlyPlayed(): Track[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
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
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}
