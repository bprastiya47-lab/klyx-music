/**
 * TAKT Local Wrapped Store (Schema v1 — 100% on-device, zero telemetry).
 * A play counts ONLY when playedMs >= 30_000 OR playedMs >= durationMs * 0.5.
 */
import { readSafeStorage, removeSafeStorage, writeSafeStorage } from '../utils/safeStorage';
import { shouldRecordListeningActivity } from './social/dmAndStreak';
import { detectStrictVibeProfile } from '../utils/musicPsychology';

export const WRAPPED_SCHEMA_VERSION = 1;

const TECHNICAL_PROVIDER_GENRE_RE =
  /^(youtube(\s*audio|\s*music)?|piped|invidious|audius|jamendo|archive|internet\s*archive|unknown|other|none|stream|audio|music|musik|local|lokal|klyx\s*studio|takt\s*studio|cloud\s*locker|radio)$/i;

/**
 * Prevents raw technical stream provider names ("YouTube Audio", "Piped", "Invidious",
 * "Audius", "Unknown") from ever leaking into Wrapped genre charts.
 * Infers real musical genres/vibes from track title & artist metadata.
 */
export function inferMusicalGenreLabel(
  rawGenre: string | null | undefined,
  title = '',
  artist = ''
): string {
  const cleaned = (rawGenre || '').trim();
  if (cleaned && !TECHNICAL_PROVIDER_GENRE_RE.test(cleaned)) {
    // Also reject compound provider strings like "YouTube Audio · Pop"
    if (!/\b(youtube\s*audio|piped|invidious|audius|unknown)\b/i.test(cleaned)) {
      return cleaned;
    }
  }

  const vibe = detectStrictVibeProfile({
    id: 'genre-infer',
    title,
    artist,
    genre: '',
    duration: 210,
    artworkUrl: null,
    streamUrl: null,
    source: 'youtube',
  });

  switch (vibe) {
    case 'dj-jawa':
    case 'dj-remix':
      return 'DJ Remix / Breakbeat';
    case 'dangdut':
      return 'Pop Jawa / Koplo';
    case 'dangdut-klasik':
      return 'Dangdut Klasik';
    case 'indo-pop':
    case 'indo-sad':
      return 'Indo Pop';
    case 'musik-timur':
      return 'Musik Timur';
    case 'en-hiphop':
      return 'Hip-Hop & R&B';
    case 'en-rock':
      return 'Indie & Rock';
    case 'lofi':
    case 'jazz-classical':
      return 'R&B / Chill';
    case 'kpop':
      return 'K-Pop';
    case 'jpop':
      return 'J-Pop';
    case 'mandopop':
      return 'Mandopop';
    case 'afrobeats':
      return 'Afrobeats';
    case 'latin':
      return 'Latin Pop';
    case 'bollywood':
      return 'Bollywood';
    case 'arabic':
      return 'Arabic Pop';
    case 'phonk':
      return 'Phonk / Electronic';
    case 'en-holiday':
      return 'Holiday & Seasonal';
    case 'foreign-other':
      return 'World Music';
    case 'en-pop':
    case 'en-sad':
    default:
      return 'Global Pop';
  }
}

export interface ListenEvent {
  id: string;
  trackId: string;
  title: string;
  artist: string;
  genre: string;
  mood: string;
  playedMs: number;
  durationMs: number;
  timestamp: number;
}

export type WrappedRange = 'month' | 'year' | 'all';

export interface WrappedSummary {
  schemaVersion: number;
  range: WrappedRange;
  totalMinutes: number;
  totalPlays: number;
  topTracks: Array<{ trackId: string; title: string; artist: string; plays: number; minutes: number }>;
  topArtists: Array<{ artist: string; plays: number; minutes: number }>;
  topGenres: Array<{ genre: string; plays: number }>;
  moodMap: Record<string, number>;
  hourlyHistogram: number[]; // 24 buckets (0..23)
  peakHour: number;
  dailyStreak: number;
  saviorTrack: { trackId: string; title: string; artist: string; lateNightPlays: number } | null;
}

const STORAGE_KEY = 'takt_wrapped_events_v1';
export const WRAPPED_UPDATED_EVENT = 'rfx-wrapped-updated';

function emitWrappedUpdated(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(WRAPPED_UPDATED_EVENT));
  }
}

export function isQualifyingPlay(playedMs: number, durationMs: number): boolean {
  if (!Number.isFinite(playedMs) || playedMs <= 0) return false;
  if (playedMs >= 30_000) return true;
  if (Number.isFinite(durationMs) && durationMs > 0 && playedMs >= durationMs * 0.5) {
    return true;
  }
  return false;
}

export function loadWrappedEvents(): ListenEvent[] {
  try {
    const raw = readSafeStorage(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { schemaVersion?: number; events?: ListenEvent[] };
    return Array.isArray(parsed.events) ? parsed.events : [];
  } catch {
    return [];
  }
}

export function recordWrappedEvent(event: Omit<ListenEvent, 'id'>): boolean {
  if (!shouldRecordListeningActivity()) {
    return false;
  }
  if (!isQualifyingPlay(event.playedMs, event.durationMs)) {
    return false;
  }
  const list = loadWrappedEvents();
  list.push({
    ...event,
    id: `ev-${event.timestamp}-${Math.random().toString(36).slice(2, 8)}`,
  });
  // Retain up to 5,000 recent qualifying plays locally
  const trimmed = list.slice(-5000);
  writeSafeStorage(
    STORAGE_KEY,
    JSON.stringify({ schemaVersion: WRAPPED_SCHEMA_VERSION, events: trimmed })
  );
  emitWrappedUpdated();
  return true;
}

export function clearWrappedEvents(): void {
  removeSafeStorage(STORAGE_KEY);
  emitWrappedUpdated();
}

export function computeWrappedSummary(
  events: ListenEvent[],
  range: WrappedRange = 'all',
  nowMs = Date.now()
): WrappedSummary {
  const cutoff =
    range === 'month'
      ? nowMs - 30 * 86_400_000
      : range === 'year'
        ? nowMs - 365 * 86_400_000
        : 0;

  const filtered = events.filter(
    (e) => e.timestamp >= cutoff && isQualifyingPlay(e.playedMs, e.durationMs)
  );

  let totalMs = 0;
  const trackMap = new Map<string, { trackId: string; title: string; artist: string; plays: number; ms: number }>();
  const artistMap = new Map<string, { artist: string; plays: number; ms: number }>();
  const genreMap = new Map<string, number>();
  const moodMap: Record<string, number> = {};
  const hourlyHistogram = new Array<number>(24).fill(0);
  const lateNightMap = new Map<string, { trackId: string; title: string; artist: string; count: number }>();
  const activeDays = new Set<string>();

  for (const ev of filtered) {
    totalMs += ev.playedMs;
    const d = new Date(ev.timestamp);
    const hour = d.getHours();
    hourlyHistogram[hour] += 1;
    activeDays.add(d.toISOString().slice(0, 10));

    const tHit = trackMap.get(ev.trackId) || {
      trackId: ev.trackId,
      title: ev.title,
      artist: ev.artist,
      plays: 0,
      ms: 0,
    };
    tHit.plays += 1;
    tHit.ms += ev.playedMs;
    trackMap.set(ev.trackId, tHit);

    const aHit = artistMap.get(ev.artist) || { artist: ev.artist, plays: 0, ms: 0 };
    aHit.plays += 1;
    aHit.ms += ev.playedMs;
    artistMap.set(ev.artist, aHit);

    const realGenre = inferMusicalGenreLabel(ev.genre, ev.title, ev.artist);
    genreMap.set(realGenre, (genreMap.get(realGenre) || 0) + 1);
    if (ev.mood) moodMap[ev.mood] = (moodMap[ev.mood] || 0) + 1;

    // Late night: 22:00..04:59 -> "lagu penyelamat"
    if (hour >= 22 || hour <= 4) {
      const ln = lateNightMap.get(ev.trackId) || {
        trackId: ev.trackId,
        title: ev.title,
        artist: ev.artist,
        count: 0,
      };
      ln.count += 1;
      lateNightMap.set(ev.trackId, ln);
    }
  }

  // Compute longest consecutive daily streak
  const sortedDays = [...activeDays].sort();
  let bestStreak = 0;
  let curStreak = 0;
  let prevDayMs = 0;
  for (const dayStr of sortedDays) {
    const dayMs = Date.parse(`${dayStr}T00:00:00Z`);
    if (prevDayMs && dayMs - prevDayMs === 86_400_000) {
      curStreak += 1;
    } else {
      curStreak = 1;
    }
    if (curStreak > bestStreak) bestStreak = curStreak;
    prevDayMs = dayMs;
  }

  let peakHour = 0;
  for (let h = 1; h < 24; h++) {
    if (hourlyHistogram[h] > hourlyHistogram[peakHour]) peakHour = h;
  }

  const topLate = [...lateNightMap.values()].sort((a, b) => b.count - a.count)[0];

  return {
    schemaVersion: WRAPPED_SCHEMA_VERSION,
    range,
    totalMinutes: Math.round(totalMs / 60_000),
    totalPlays: filtered.length,
    topTracks: [...trackMap.values()]
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 5)
      .map((t) => ({ trackId: t.trackId, title: t.title, artist: t.artist, plays: t.plays, minutes: Math.round(t.ms / 60_000) })),
    topArtists: [...artistMap.values()]
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 5)
      .map((a) => ({ artist: a.artist, plays: a.plays, minutes: Math.round(a.ms / 60_000) })),
    topGenres: [...genreMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([genre, plays]) => ({ genre, plays })),
    moodMap,
    hourlyHistogram,
    peakHour,
    dailyStreak: bestStreak,
    saviorTrack: topLate
      ? { trackId: topLate.trackId, title: topLate.title, artist: topLate.artist, lateNightPlays: topLate.count }
      : null,
  };
}
