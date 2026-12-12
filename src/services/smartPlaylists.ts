/**
 * ReFourX v13 — Smart Dynamic Playlists Engine (Symfonium-inspired rule evaluator).
 *
 * Evaluates declarative rule-based playlists live against the user's library,
 * playback history, offline vault, and liked tracks. Ships with 4 curated presets
 * plus persistent custom rule definitions stored via `safeStorage`.
 */

import type { Track } from '../types/music';
import { readSafeStorage, writeSafeStorage } from '../utils/safeStorage';

export type SmartPlaylistSortBy =
  | 'most-played'
  | 'least-recently-played'
  | 'recently-played'
  | 'newest-release'
  | 'duration-asc'
  | 'duration-desc';

export interface SmartPlaylistRules {
  /** Minimum release year (inclusive, e.g. 2018) */
  releaseYearMin?: number;
  /** Maximum release year (inclusive, e.g. 2026) */
  releaseYearMax?: number;
  /** Include only tracks that have NOT been played in the last N days (e.g. 30) */
  unplayedDaysMin?: number;
  /** Include only tracks played within the last N days (e.g. 7) */
  playedWithinDays?: number;
  /** Minimum play count within the history window */
  minPlayCount?: number;
  /** Genre or mood keywords (OR-matched against genre/title/album) */
  includeGenresOrMoods?: string[];
  /** Exclude tracks by any of these artist substrings (case-insensitive) */
  excludeArtists?: string[];
  /** Minimum duration in seconds */
  minDurationSec?: number;
  /** Maximum duration in seconds */
  maxDurationSec?: number;
  /** Include only tracks available offline */
  offlineOnly?: boolean;
  /** Include only liked tracks */
  likedOnly?: boolean;
  /** Prefer instrumental / no-vocal focus tracks */
  instrumentalOnly?: boolean;
  /** Sort ordering */
  sortBy?: SmartPlaylistSortBy;
  /** Maximum number of tracks returned (default 50) */
  limit?: number;
}

export interface SmartPlaylistDefinition {
  id: string;
  name: string;
  description: string;
  accentColor: string;
  isPreset: boolean;
  rules: SmartPlaylistRules;
  createdAt: number;
}

export interface TrackPlayHistoryMetric {
  trackId: string;
  playCount: number;
  lastPlayedAt: number;
  recentPlayCount7d?: number;
}

export interface SmartPlaylistEvaluationContext {
  libraryTracks: readonly Track[];
  playHistory?: Readonly<Record<string, TrackPlayHistoryMetric>>;
  offlineIds?: ReadonlySet<string>;
  likedIds?: ReadonlySet<string>;
  nowMs?: number;
}

const CUSTOM_SMART_PLAYLISTS_KEY = 'refourx_smart_playlists_custom_v1';
const DAY_MS = 24 * 60 * 60 * 1000;

const INSTRUMENTAL_POSITIVE_RE =
  /\b(instrumental|lo-?fi|lofi|piano|ambient|focus|study|classical|orchestra|synthwave|beats?|no\s*vocals?|tanpa\s*vokal|acoustic\s*guitar|soundtrack|score|chillhop)\b/i;

const VOCAL_HEAVY_RE =
  /\b(karaoke\s*vocals|acapella|a\s*cappella|spoken\s*word|podcast|interview|rap\s*battle|lyrical)\b/i;

export const BUILTIN_SMART_PLAYLIST_PRESETS: readonly SmartPlaylistDefinition[] = [
  {
    id: 'smart-unplayed-30d',
    name: 'Belum Diputar Lama',
    description: 'Lagu di pustakamu yang belum disentuh lebih dari 30 hari — siap ditemukan ulang.',
    accentColor: '#38BDF8',
    isPreset: true,
    createdAt: 0,
    rules: {
      unplayedDaysMin: 30,
      sortBy: 'least-recently-played',
      limit: 40,
    },
  },
  {
    id: 'smart-weekly-favorites',
    name: 'Favorit Minggu Ini',
    description: 'Trek yang paling sering kamu putar ulang selama 7 hari terakhir.',
    accentColor: '#C4F135',
    isPreset: true,
    createdAt: 0,
    rules: {
      playedWithinDays: 7,
      minPlayCount: 2,
      sortBy: 'most-played',
      limit: 30,
    },
  },
  {
    id: 'smart-focus-no-vocal',
    name: 'Lagu Fokus Tanpa Vokal',
    description: 'Instrumental, lo-fi, piano, dan ambient bersih untuk kerja & belajar tanpa distraksi.',
    accentColor: '#A78BFA',
    isPreset: true,
    createdAt: 0,
    rules: {
      instrumentalOnly: true,
      includeGenresOrMoods: ['instrumental', 'lofi', 'lo-fi', 'piano', 'ambient', 'focus', 'study', 'classical'],
      minDurationSec: 60,
      sortBy: 'recently-played',
      limit: 40,
    },
  },
  {
    id: 'smart-offline-ready',
    name: 'Koleksi Offline Siap Jalan',
    description: 'Seluruh trek yang sudah tersimpan di Offline Deck dan siap diputar tanpa sinyal.',
    accentColor: '#34D399',
    isPreset: true,
    createdAt: 0,
    rules: {
      offlineOnly: true,
      sortBy: 'recently-played',
      limit: 100,
    },
  },
];

/**
 * Extracts a 4-digit release year (1950..2035) from explicit `track.releaseYear`,
 * `track.album`, or `track.title` if present.
 */
export function extractTrackReleaseYear(track: Track): number | null {
  if (typeof track.releaseYear === 'number' && track.releaseYear >= 1950 && track.releaseYear <= 2035) {
    return Math.round(track.releaseYear);
  }
  const source = `${track.album || ''} ${track.title || ''}`;
  const match = source.match(/\b(19[5-9]\d|20[0-3]\d)\b/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : null;
}

function isTrackInstrumentalLike(track: Track): boolean {
  const hay = `${track.title} ${track.genre || ''} ${track.album || ''}`;
  if (VOCAL_HEAVY_RE.test(hay)) return false;
  if (track.source === 'studio') return true;
  return INSTRUMENTAL_POSITIVE_RE.test(hay);
}

/**
 * Evaluates a Smart Dynamic Playlist's rules against the provided library & history context.
 */
export function evaluateSmartPlaylist(
  definition: SmartPlaylistDefinition | SmartPlaylistRules,
  context: SmartPlaylistEvaluationContext
): Track[] {
  const rules: SmartPlaylistRules =
    'rules' in definition ? definition.rules : definition;
  const nowMs = context.nowMs ?? Date.now();
  const history = context.playHistory ?? {};
  const offlineIds = context.offlineIds ?? new Set<string>();
  const likedIds = context.likedIds ?? new Set<string>();

  const normalizedExcludedArtists = (rules.excludeArtists || [])
    .map((a) => a.trim().toLowerCase())
    .filter(Boolean);
  const normalizedGenres = (rules.includeGenresOrMoods || [])
    .map((g) => g.trim().toLowerCase())
    .filter(Boolean);

  const seenIds = new Set<string>();
  const matched: Track[] = [];

  for (const track of context.libraryTracks) {
    if (!track?.id || seenIds.has(track.id)) continue;
    seenIds.add(track.id);

    if (rules.offlineOnly && !offlineIds.has(track.id)) continue;
    if (rules.likedOnly && !likedIds.has(track.id)) continue;

    if (normalizedExcludedArtists.length > 0) {
      const artistHay = `${track.artist || ''} ${track.channelName || ''}`.toLowerCase();
      if (normalizedExcludedArtists.some((ex) => artistHay.includes(ex))) {
        continue;
      }
    }

    if (typeof rules.minDurationSec === 'number' && rules.minDurationSec > 0) {
      if (track.duration > 0 && track.duration < rules.minDurationSec) continue;
    }
    if (typeof rules.maxDurationSec === 'number' && rules.maxDurationSec > 0) {
      if (track.duration > 0 && track.duration > rules.maxDurationSec) continue;
    }

    if (
      typeof rules.releaseYearMin === 'number' ||
      typeof rules.releaseYearMax === 'number'
    ) {
      const year = extractTrackReleaseYear(track);
      if (year === null) continue;
      if (typeof rules.releaseYearMin === 'number' && year < rules.releaseYearMin) continue;
      if (typeof rules.releaseYearMax === 'number' && year > rules.releaseYearMax) continue;
    }

    const hist = history[track.id];

    if (typeof rules.unplayedDaysMin === 'number' && rules.unplayedDaysMin > 0) {
      const cutoffMs = nowMs - rules.unplayedDaysMin * DAY_MS;
      // Match tracks never played OR last played before cutoff
      if (hist && hist.lastPlayedAt > cutoffMs) {
        continue;
      }
    }

    if (typeof rules.playedWithinDays === 'number' && rules.playedWithinDays > 0) {
      const cutoffMs = nowMs - rules.playedWithinDays * DAY_MS;
      if (!hist || hist.lastPlayedAt < cutoffMs) {
        continue;
      }
    }

    if (typeof rules.minPlayCount === 'number' && rules.minPlayCount > 0) {
      const count =
        rules.playedWithinDays && rules.playedWithinDays <= 7 && typeof hist?.recentPlayCount7d === 'number'
          ? hist.recentPlayCount7d
          : hist?.playCount ?? 0;
      if (count < rules.minPlayCount) continue;
    }

    if (rules.instrumentalOnly && !isTrackInstrumentalLike(track)) {
      continue;
    }

    if (normalizedGenres.length > 0 && !rules.instrumentalOnly) {
      const hay = `${track.genre || ''} ${track.title || ''} ${track.album || ''}`.toLowerCase();
      if (!normalizedGenres.some((kw) => hay.includes(kw))) {
        continue;
      }
    } else if (normalizedGenres.length > 0 && rules.instrumentalOnly) {
      // When instrumentalOnly is combined with genre/mood keywords, accept either instrumental marker OR keyword match
      const hay = `${track.genre || ''} ${track.title || ''} ${track.album || ''}`.toLowerCase();
      if (!isTrackInstrumentalLike(track) && !normalizedGenres.some((kw) => hay.includes(kw))) {
        continue;
      }
    }

    matched.push(track);
  }

  const sortBy = rules.sortBy ?? 'recently-played';
  matched.sort((a, b) => {
    const ha = history[a.id];
    const hb = history[b.id];
    switch (sortBy) {
      case 'most-played': {
        const ca = ha?.recentPlayCount7d ?? ha?.playCount ?? 0;
        const cb = hb?.recentPlayCount7d ?? hb?.playCount ?? 0;
        if (cb !== ca) return cb - ca;
        return (hb?.lastPlayedAt ?? 0) - (ha?.lastPlayedAt ?? 0);
      }
      case 'least-recently-played':
        return (ha?.lastPlayedAt ?? 0) - (hb?.lastPlayedAt ?? 0);
      case 'recently-played':
        return (hb?.lastPlayedAt ?? b.savedAt ?? 0) - (ha?.lastPlayedAt ?? a.savedAt ?? 0);
      case 'newest-release':
        return (extractTrackReleaseYear(b) ?? 0) - (extractTrackReleaseYear(a) ?? 0);
      case 'duration-asc':
        return (a.duration || 0) - (b.duration || 0);
      case 'duration-desc':
        return (b.duration || 0) - (a.duration || 0);
    }
  });

  const limit = Math.max(1, Math.min(200, Math.round(rules.limit ?? 50)));
  return matched.slice(0, limit);
}

/**
 * Builds play history metrics map from wrapped listening events + recentlyPlayed fallback.
 */
export function buildPlayHistoryMetricMap(
  wrappedEvents: ReadonlyArray<{ trackId: string; playedAt?: number; timestamp?: number }>,
  recentlyPlayed: readonly Track[] = [],
  nowMs = Date.now()
): Record<string, TrackPlayHistoryMetric> {
  const map: Record<string, TrackPlayHistoryMetric> = {};
  const sevenDaysAgo = nowMs - 7 * DAY_MS;

  for (const ev of wrappedEvents) {
    if (!ev?.trackId) continue;
    const playedAt = typeof ev.playedAt === 'number' ? ev.playedAt : (ev.timestamp ?? 0);
    const prev = map[ev.trackId];
    const isRecent7d = playedAt >= sevenDaysAgo;
    if (prev) {
      prev.playCount += 1;
      prev.lastPlayedAt = Math.max(prev.lastPlayedAt, playedAt);
      if (isRecent7d) prev.recentPlayCount7d = (prev.recentPlayCount7d ?? 0) + 1;
    } else {
      map[ev.trackId] = {
        trackId: ev.trackId,
        playCount: 1,
        lastPlayedAt: playedAt,
        recentPlayCount7d: isRecent7d ? 1 : 0,
      };
    }
  }

  for (let i = 0; i < recentlyPlayed.length; i++) {
    const tr = recentlyPlayed[i];
    if (!tr?.id || map[tr.id]) continue;
    map[tr.id] = {
      trackId: tr.id,
      playCount: 1,
      lastPlayedAt: nowMs - i * 60_000,
      recentPlayCount7d: 1,
    };
  }

  return map;
}

export function loadCustomSmartPlaylists(): SmartPlaylistDefinition[] {
  const raw = readSafeStorage(CUSTOM_SMART_PLAYLISTS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as SmartPlaylistDefinition[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string' && item.rules)
      .slice(0, 30);
  } catch {
    return [];
  }
}

export function saveCustomSmartPlaylist(
  input: Omit<SmartPlaylistDefinition, 'id' | 'isPreset' | 'createdAt'> & { id?: string }
): SmartPlaylistDefinition {
  const existing = loadCustomSmartPlaylists();
  const cleanName = input.name.trim().slice(0, 64) || 'Smart Playlist Kustom';
  const entry: SmartPlaylistDefinition = {
    id: input.id || `smart-custom-${Date.now().toString(36)}`,
    name: cleanName,
    description: (input.description || '').trim().slice(0, 160) || 'Aturan dinamis kustom',
    accentColor: input.accentColor || '#C4F135',
    isPreset: false,
    rules: input.rules,
    createdAt: Date.now(),
  };

  const next = [entry, ...existing.filter((p) => p.id !== entry.id)].slice(0, 30);
  writeSafeStorage(CUSTOM_SMART_PLAYLISTS_KEY, JSON.stringify(next));
  return entry;
}

export function deleteCustomSmartPlaylist(id: string): SmartPlaylistDefinition[] {
  const next = loadCustomSmartPlaylists().filter((p) => p.id !== id);
  writeSafeStorage(CUSTOM_SMART_PLAYLISTS_KEY, JSON.stringify(next));
  return next;
}

export function getAllSmartPlaylists(): SmartPlaylistDefinition[] {
  return [...BUILTIN_SMART_PLAYLIST_PRESETS, ...loadCustomSmartPlaylists()];
}

export function summarizeSmartPlaylistRules(rules: SmartPlaylistRules): string {
  const parts: string[] = [];
  if (rules.unplayedDaysMin) parts.push(`Belum diputar >${rules.unplayedDaysMin} hari`);
  if (rules.playedWithinDays) parts.push(`${rules.playedWithinDays} hari terakhir`);
  if (rules.minPlayCount && rules.minPlayCount > 1) parts.push(`Min. ${rules.minPlayCount}x putar`);
  if (rules.releaseYearMin || rules.releaseYearMax) {
    parts.push(`Tahun ${rules.releaseYearMin ?? '…'}–${rules.releaseYearMax ?? '…'}`);
  }
  if (rules.instrumentalOnly) parts.push('Tanpa vokal / Instrumental');
  if (rules.includeGenresOrMoods && rules.includeGenresOrMoods.length > 0 && !rules.instrumentalOnly) {
    parts.push(rules.includeGenresOrMoods.slice(0, 2).join(', '));
  }
  if (rules.excludeArtists && rules.excludeArtists.length > 0) {
    parts.push(`Kecuali ${rules.excludeArtists.slice(0, 2).join(', ')}`);
  }
  if (rules.minDurationSec || rules.maxDurationSec) {
    const minM = rules.minDurationSec ? `${Math.round(rules.minDurationSec / 60)}m` : '0m';
    const maxM = rules.maxDurationSec ? `${Math.round(rules.maxDurationSec / 60)}m` : '∞';
    parts.push(`Durasi ${minM}–${maxM}`);
  }
  if (rules.offlineOnly) parts.push('Offline saja');
  return parts.length > 0 ? parts.join(' · ') : 'Semua trek pustaka';
}
