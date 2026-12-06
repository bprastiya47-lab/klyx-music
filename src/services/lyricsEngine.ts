/**
 * KLYX Lyric Query Cleaning, Strict Confidence Matching, Binary-Search Sync Engine
 * & Per-Track Manual Sync Offset Storage.
 */

import type { LyricsCandidate, LyricsData } from '../types/music';
import {
  cleanLyricQueryTitle,
  cleanTitleVariants,
  computeStrictTitleOverlap,
  MIN_LYRICS_MATCH_SCORE,
  normalizeTextForMatch,
  pickBestLrclibCandidate,
  scoreCandidate,
  STRICT_TITLE_SIMILARITY_MIN,
  stripRemixWords,
  type CleanedLyricsVariant,
  type LrclibCandidateLike,
  type MatchQueryInput,
} from './lyrics/match';

export {
  cleanLyricQueryTitle,
  cleanTitleVariants,
  computeStrictTitleOverlap,
  MIN_LYRICS_MATCH_SCORE,
  normalizeTextForMatch,
  pickBestLrclibCandidate,
  scoreCandidate,
  STRICT_TITLE_SIMILARITY_MIN,
  stripRemixWords,
};
export type { CleanedLyricsVariant, LrclibCandidateLike, MatchQueryInput };

const REMIX_TRACK_RE =
  /\b(dj|remix|rmx|slowed|reverb|bass\s*beton|full\s*bass|bass\s*glerr|style\s*enaff|jedag\s*jedug|jj|koplo|bootleg|mashup|sped\s*up|speed\s*up|nightcore|funkot|breakbeat)\b/i;

export function isLikelyRemixTrack(title?: string | null, artist?: string | null): boolean {
  const hay = `${title || ''} ${artist || ''}`;
  return REMIX_TRACK_RE.test(hay);
}

const MUSIC_VIDEO_TITLE_RE =
  /\b(official\s+(?:music\s+)?video|music\s+video|m\/v|mv)\b/i;

/**
 * Shared effective lyric timeline formula across Fullscreen Now Playing, Mini Player,
 * KLYX Studio, and KLYX Cam:
 *   effectiveLyricTimeMs = (currentTimeSec * 1000) - offsetMs
 * Positive `offsetMs` delays lyrics (e.g. +13.5s for a Music Video cinematic intro);
 * negative `offsetMs` shifts lyrics earlier.
 */
export function computeEffectiveLyricTimeSec(currentTimeSec: number, offsetMs = 0): number {
  if (!Number.isFinite(currentTimeSec)) return 0;
  return (currentTimeSec * 1000 - offsetMs) / 1000;
}

/**
 * Inverse Tap-to-Seek formula: clicking a lyric line at `lineTimeSec` seeks playback to
 * `(lineTimeMs + offsetMs) / 1000` so playback lands on the exact sung moment.
 */
export function computeSeekTimeForLyricSec(lineTimeSec: number, offsetMs = 0): number {
  if (!Number.isFinite(lineTimeSec)) return 0;
  return Math.max(0, (lineTimeSec * 1000 + offsetMs) / 1000);
}

/**
 * Smart Intro-Offset Estimation when a YouTube Official Music Video has a cinematic intro
 * longer than the LRCLIB Official Audio duration (delta 6s..45s).
 * Returns `Math.min(18000, Math.round((trackDurationSec - lrcDurationSec) * 0.45 * 1000))` ms.
 */
export function estimateSmartMvIntroOffsetMs(params: {
  trackTitle?: string | null;
  trackDurationSec?: number | null;
  lrcDurationSec?: number | null;
}): number {
  const trackDur = params.trackDurationSec ?? 0;
  const lrcDur = params.lrcDurationSec ?? 0;
  const title = params.trackTitle || '';
  if (!Number.isFinite(trackDur) || !Number.isFinite(lrcDur) || trackDur <= 0 || lrcDur <= 0) {
    return 0;
  }
  const deltaSec = trackDur - lrcDur;
  if (deltaSec < 6 || deltaSec > 45) return 0;
  if (!MUSIC_VIDEO_TITLE_RE.test(title)) return 0;
  return Math.min(18000, Math.round(deltaSec * 0.45 * 1000));
}

/**
 * O(log N) binary search over sorted LRC timestamps (seconds) using shared
 * `effectiveLyricTimeMs = (currentTimeSec * 1000) - offsetMs`.
 */
export function findActiveLyricIndex(
  lines: ReadonlyArray<{ startSec?: number; time?: number }>,
  currentTimeSec: number,
  offsetMs = 0
): number {
  const n = lines.length;
  if (n === 0 || !Number.isFinite(currentTimeSec)) return -1;

  const effectiveTime = computeEffectiveLyricTimeSec(currentTimeSec, offsetMs) + 0.08;
  const getTime = (i: number): number => {
    const item = lines[i];
    return typeof item.startSec === 'number' ? item.startSec : (item.time ?? 0);
  };

  if (effectiveTime < getTime(0)) return -1;

  let lo = 0;
  let hi = n - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (getTime(mid) <= effectiveTime) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

const LYRIC_OFFSET_STORAGE_KEY = 'takt_lyric_offset_ms_v1';
const MAX_OFFSET_MS = 30_000;
const MIN_OFFSET_MS = -30_000;
const MAX_STORED_OFFSETS = 300;

function readOffsetMap(): Record<string, number> {
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
      return {};
    }
    const raw = localStorage.getItem(LYRIC_OFFSET_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, number>;
  } catch {
    return {};
  }
}

export function hasSavedTrackLyricOffset(trackId: string | null | undefined): boolean {
  if (!trackId) return false;
  const map = readOffsetMap();
  return typeof map[trackId] === 'number' && Number.isFinite(map[trackId]);
}

export function loadTrackLyricOffsetMs(trackId: string | null | undefined): number {
  if (!trackId) return 0;
  const map = readOffsetMap();
  const val = map[trackId];
  if (typeof val !== 'number' || !Number.isFinite(val)) return 0;
  return Math.max(MIN_OFFSET_MS, Math.min(MAX_OFFSET_MS, Math.round(val)));
}

export function saveTrackLyricOffsetMs(
  trackId: string | null | undefined,
  offsetMs: number
): number {
  const clamped = Math.max(
    MIN_OFFSET_MS,
    Math.min(MAX_OFFSET_MS, Math.round(Number.isFinite(offsetMs) ? offsetMs : 0))
  );
  if (!trackId) return clamped;

  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.setItem !== 'function') {
      return clamped;
    }
    const map = readOffsetMap();
    // Explicitly persist even 0ms so user's manual Reset overrides auto MV intro estimation
    map[trackId] = clamped;
    const keys = Object.keys(map);
    if (keys.length > MAX_STORED_OFFSETS) {
      for (const oldKey of keys.slice(0, keys.length - MAX_STORED_OFFSETS)) {
        delete map[oldKey];
      }
    }
    localStorage.setItem(LYRIC_OFFSET_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
  return clamped;
}

export function formatOffsetLabel(offsetMs: number): string {
  const sec = offsetMs / 1000;
  if (Math.abs(sec) < 0.001) return '0.0s';
  return `${sec > 0 ? '+' : ''}${sec.toFixed(1)}s`;
}

/**
 * Manual LRCLIB search helper for remix/instrumental tracks where strict automatic
 * matching rejected unrelated results.
 */
export async function searchManualLrclibLyrics(
  manualQuery: string,
  parseLrcFn: (raw: string | null | undefined) => LyricsData['synced']
): Promise<LyricsData> {
  const cleaned = manualQuery.trim();
  if (cleaned.length < 2) return { synced: [], plain: null, candidates: [] };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(cleaned)}`, {
      signal: ctrl.signal,
    });
    if (!res.ok) return { synced: [], plain: null, candidates: [] };
    const list = (await res.json()) as LrclibCandidateLike[];
    if (!Array.isArray(list) || list.length === 0) {
      return { synced: [], plain: null, candidates: [] };
    }

    const candidates: LyricsCandidate[] = list
      .filter((item) => Boolean(item.syncedLyrics || item.plainLyrics))
      .slice(0, 8)
      .map((item, idx) => ({
        id: typeof item.id === 'number' ? item.id : 90000 + idx,
        trackName: item.trackName || cleaned,
        artistName: item.artistName || 'Artis',
        albumName: item.albumName,
        duration: item.duration,
        syncedLyrics: item.syncedLyrics || null,
        plainLyrics: item.plainLyrics || null,
        instrumental: Boolean(item.instrumental),
        sourceLayer: 2 as const,
      }));

    if (candidates.length === 0) return { synced: [], plain: null, candidates: [] };

    // Prefer synced candidates first
    candidates.sort((a, b) => (b.syncedLyrics ? 1 : 0) - (a.syncedLyrics ? 1 : 0));
    const best = candidates[0];
    return {
      synced: parseLrcFn(best.syncedLyrics),
      plain: best.plainLyrics || null,
      syncedRaw: best.syncedLyrics || null,
      lrcDurationSec: typeof best.duration === 'number' && best.duration > 0 ? best.duration : null,
      instrumental: best.instrumental,
      candidates,
      activeCandidateIndex: 0,
    };
  } catch {
    return { synced: [], plain: null, candidates: [] };
  } finally {
    clearTimeout(timer);
  }
}
