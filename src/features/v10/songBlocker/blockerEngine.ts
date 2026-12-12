import { useEffect, useState } from 'react';
import type { Track } from '../../../types/music';
import { readSafeStorage, writeSafeStorage } from '../../../utils/safeStorage';

export type BlockMode =
  | 'track_and_duplicates'
  | 'exact_only'
  | 'artist'
  | 'snooze_30d'
  | 'channel'
  | 'keyword'
  | 'duration_range';

export interface BlockedEntry {
  id: string;
  mode: BlockMode;
  trackId?: string;
  isrc?: string;
  title: string;
  artist: string;
  normalizedTitle: string;
  normalizedArtist: string;
  durationSec?: number;
  blockedAt: number;
  expiresAt?: number;
  keywordPattern?: string;
  channelPattern?: string;
  minDurationSec?: number;
  maxDurationSec?: number;
  matchedDuplicateCount: number;
  matchedDuplicateIds: string[];
}

export interface BlockMatchResult {
  matched: boolean;
  entry?: BlockedEntry;
  reason?:
    | 'id'
    | 'isrc'
    | 'artist'
    | 'duplicate'
    | 'snooze'
    | 'channel'
    | 'keyword'
    | 'duration_range';
  similarity?: number;
}

export const SONG_BLOCKER_STORAGE_KEY = 'refourx_v10_song_blocker_v1';
export const DUPLICATE_SIMILARITY_THRESHOLD = 0.88;
export const DUPLICATE_MAX_DURATION_DELTA_SEC = 4;
export const BLOCK_SNOOZE_30D_MS = 30 * 24 * 60 * 60 * 1000;

export const DEFAULT_KEYWORD_BLOCK_PRESETS: readonly string[] = [
  'sped up',
  'nightcore',
  'karaoke',
  '8d audio',
  'slowed reverb',
  'remix dj',
];

const NOISE_BRACKET_RE =
  /\s*[\(\[\{【（]\s*(?:official(?:\s+music|\s+lyric|\s+audio|\s+hd|\s+video)?|lyrics?|lyric\s+video|audio|hd|hq|4k|remaster(?:ed)?(?:\s+\d{4})?|\d{4}\s+remaster(?:ed)?|live(?:\s+[^)\]}】）]*)?|visualizer|music\s+video|mv|m\/v|full\s+audio|radio\s+edit|album\s+version|clean|explicit|topic|vevo|feat\.?[^)\]}】）]*|ft\.?[^)\]}】）]*|featuring[^)\]}】）]*|prod\.?[^)\]}】）]*)\s*[\)\]\}】）]/gi;

const TRAILING_NOISE_RE =
  /\s*[-–—|•·]\s*(?:official(?:\s+music|\s+lyric|\s+audio|\s+video)?|lyrics?|lyric\s+video|audio|remaster(?:ed)?(?:\s+\d{4})?|live|topic|vevo|hd|hq)\b.*$/gi;

const INLINE_NOISE_WORDS_RE =
  /\b(?:official\s+music\s+video|official\s+lyric\s+video|official\s+video|official\s+audio|lyric\s+video|lyrics|remastered|remaster|music\s+video|visualizer)\b/gi;

const FEAT_SUFFIX_RE = /\b(?:feat\.?|ft\.?|featuring)\s+[^(\[\-–—|]+/gi;

const ARTIST_NOISE_RE = /\b(?:topic|vevo|official|music\s+channel|records|entertainment)\b/gi;

function stripDiacritics(input: string): string {
  return (input || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function normalizeArtistForBlocker(rawArtist: string): string {
  return stripDiacritics(rawArtist || '')
    .replace(FEAT_SUFFIX_RE, ' ')
    .replace(/\s*-\s*topic\b/gi, ' ')
    .replace(ARTIST_NOISE_RE, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeChannelForBlocker(rawChannel: string): string {
  return stripDiacritics(rawChannel || '')
    .replace(/\s*-\s*topic\b/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Strips `(Official Video)`, `(Lyrics)`, `[Audio]`, `(Remastered)`, `(Live)`, `feat.`,
 * and redundant artist prefixes/suffixes so duplicate uploads resolve to the same clean title.
 */
export function normalizeTitleForBlocker(rawTitle: string, rawArtist = ''): string {
  let text = stripDiacritics(rawTitle || '');

  let prev = '';
  while (prev !== text) {
    prev = text;
    text = text.replace(NOISE_BRACKET_RE, ' ');
  }

  text = text
    .replace(TRAILING_NOISE_RE, ' ')
    .replace(FEAT_SUFFIX_RE, ' ')
    .replace(INLINE_NOISE_WORDS_RE, ' ')
    .replace(/\s*[\(\[\{【（]\s*[\)\]\}】）]/g, ' ');

  const normArtist = normalizeArtistForBlocker(rawArtist);
  const segments = text
    .split(/\s+[-–—]\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (segments.length >= 2 && normArtist.length >= 2) {
    const firstNorm = normalizeArtistForBlocker(segments[0]);
    const lastNorm = normalizeArtistForBlocker(segments[segments.length - 1]);
    if (firstNorm === normArtist || firstNorm.includes(normArtist)) {
      text = segments.slice(1).join(' ');
    } else if (lastNorm === normArtist || lastNorm.includes(normArtist)) {
      text = segments.slice(0, -1).join(' ');
    }
  }

  return text
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeLevenshteinSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const m = a.length;
  const n = b.length;
  const prev = new Uint16Array(n + 1);
  const curr = new Uint16Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const del = prev[j] + 1;
      const ins = curr[j - 1] + 1;
      const sub = prev[j - 1] + cost;
      curr[j] = del < ins ? (del < sub ? del : sub) : ins < sub ? ins : sub;
    }
    prev.set(curr);
  }
  const dist = prev[n];
  return Math.max(0, 1 - dist / Math.max(m, n));
}

export function computeDiceBigramSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
  const bigramsA = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    bigramsA.set(bg, (bigramsA.get(bg) || 0) + 1);
  }
  let intersection = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const count = bigramsA.get(bg) || 0;
    if (count > 0) {
      intersection++;
      bigramsA.set(bg, count - 1);
    }
  }
  return (2 * intersection) / (a.length - 1 + (b.length - 1));
}

export function computeFingerprintSimilarity(a: string, b: string): number {
  const cleanA = (a || '').trim();
  const cleanB = (b || '').trim();
  if (!cleanA || !cleanB) return 0;
  if (cleanA === cleanB) return 1;
  return Math.max(
    computeLevenshteinSimilarity(cleanA, cleanB),
    computeDiceBigramSimilarity(cleanA, cleanB)
  );
}

export function isBlockedEntryExpired(entry: BlockedEntry, nowMs: number = Date.now()): boolean {
  return (
    typeof entry.expiresAt === 'number' &&
    Number.isFinite(entry.expiresAt) &&
    entry.expiresAt > 0 &&
    nowMs >= entry.expiresAt
  );
}

export function getSnoozeRemainingDays(entry: BlockedEntry, nowMs: number = Date.now()): number {
  if (!entry.expiresAt || nowMs >= entry.expiresAt) return 0;
  return Math.max(1, Math.ceil((entry.expiresAt - nowMs) / (24 * 60 * 60 * 1000)));
}

function readTrackIsrc(track: Track | null | undefined): string {
  if (!track) return '';
  const raw = (track as Track & { isrc?: string }).isrc;
  return typeof raw === 'string' ? raw.trim().toUpperCase() : '';
}

function readTrackDurationSec(track: Track | null | undefined): number | undefined {
  if (!track || typeof track.duration !== 'number' || !Number.isFinite(track.duration) || track.duration <= 0) {
    return undefined;
  }
  return Math.round(track.duration);
}

function matchesKeywordPattern(track: Track, rawKeyword: string): boolean {
  const keyword = stripDiacritics(rawKeyword || '').trim();
  if (!keyword) return false;
  const haystack = stripDiacritics(
    `${track.title || ''} ${track.artist || ''} ${track.channelName || ''}`
  );

  // Friendly synonyms for popular music variant keywords
  if (keyword === 'sped up' || keyword === 'speed up') {
    return /\b(?:sped[\s-]*up|speed[\s-]*up)\b/i.test(haystack);
  }
  if (keyword === 'nightcore') {
    return /\bnight[\s-]*core\b/i.test(haystack);
  }
  if (keyword === 'karaoke') {
    return /\b(?:karaoke|minus\s+one|no\s+vocal)\b/i.test(haystack);
  }
  if (keyword === 'slowed reverb' || keyword === 'slowed + reverb') {
    return /\b(?:slowed(?:\s*(?:\+|&|and)?\s*reverb)?)\b/i.test(haystack);
  }

  const escaped = keyword
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\s+/g, '[\\s\\-+&]+');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(haystack);
}

/**
 * Evaluates a candidate track against a single BlockedEntry:
 * - Auto-expires snooze_30d entries once nowMs >= expiresAt
 * - Supports track ID/ISRC, artist, channel, keyword pattern, extreme duration range,
 *   30-day snooze, and >=88% auto-duplicate detection within 4s.
 */
export function matchTrackAgainstBlockedEntry(
  track: Track,
  entry: BlockedEntry,
  nowMs: number = Date.now()
): BlockMatchResult {
  if (!track || !entry) return { matched: false };
  if (isBlockedEntryExpired(entry, nowMs)) return { matched: false };

  // (0) Keyword title/channel pattern block (e.g. sped up, nightcore, karaoke)
  if (entry.mode === 'keyword') {
    const kw = entry.keywordPattern || entry.title;
    if (kw && matchesKeywordPattern(track, kw)) {
      return { matched: true, entry, reason: 'keyword', similarity: 1 };
    }
    return { matched: false };
  }

  // (0b) Extreme duration range rule (minDurationSec / maxDurationSec)
  if (entry.mode === 'duration_range') {
    const dur = readTrackDurationSec(track);
    if (dur === undefined) return { matched: false };
    const tooShort = typeof entry.minDurationSec === 'number' && entry.minDurationSec > 0 && dur < entry.minDurationSec;
    const tooLong = typeof entry.maxDurationSec === 'number' && entry.maxDurationSec > 0 && dur > entry.maxDurationSec;
    if (tooShort || tooLong) {
      return { matched: true, entry, reason: 'duration_range', similarity: 1 };
    }
    return { matched: false };
  }

  // (0c) Channel block rule
  if (entry.mode === 'channel') {
    const targetChannel = normalizeChannelForBlocker(entry.channelPattern || entry.artist || entry.title);
    if (!targetChannel) return { matched: false };
    const trackChan = normalizeChannelForBlocker(track.channelName || track.artist || '');
    const trackArt = normalizeChannelForBlocker(track.artist || '');
    if (
      (trackChan && (trackChan === targetChannel || trackChan.includes(targetChannel) || targetChannel.includes(trackChan))) ||
      (trackArt && trackArt === targetChannel)
    ) {
      return { matched: true, entry, reason: 'channel', similarity: 1 };
    }
    return { matched: false };
  }

  const isSnooze = entry.mode === 'snooze_30d';

  // (a) Exact track ID match
  if (entry.trackId && track.id === entry.trackId && entry.mode !== 'artist') {
    return { matched: true, entry, reason: isSnooze ? 'snooze' : 'id', similarity: 1 };
  }

  // (a2) Exact ISRC match
  const trackIsrc = readTrackIsrc(track);
  if (entry.isrc && trackIsrc && entry.isrc === trackIsrc && entry.mode !== 'artist') {
    return { matched: true, entry, reason: isSnooze ? 'snooze' : 'isrc', similarity: 1 };
  }

  const normArtist = normalizeArtistForBlocker(track.artist);
  const normTitle = normalizeTitleForBlocker(track.title, track.artist);

  // (b) Blocked artist match
  if (entry.mode === 'artist') {
    if (!entry.normalizedArtist || !normArtist) return { matched: false };
    if (
      normArtist === entry.normalizedArtist ||
      normArtist.includes(entry.normalizedArtist) ||
      entry.normalizedArtist.includes(normArtist) ||
      computeFingerprintSimilarity(normArtist, entry.normalizedArtist) >= 0.9
    ) {
      return { matched: true, entry, reason: 'artist', similarity: 1 };
    }
    return { matched: false };
  }

  if (entry.mode === 'exact_only') {
    return { matched: false };
  }

  // (c) Auto-Duplicate Detection (mode === 'track_and_duplicates' or 'snooze_30d')
  if (!entry.normalizedTitle || !normTitle) return { matched: false };

  const trackDur = readTrackDurationSec(track);
  const entryDur =
    typeof entry.durationSec === 'number' && Number.isFinite(entry.durationSec) && entry.durationSec > 0
      ? entry.durationSec
      : undefined;
  if (trackDur !== undefined && entryDur !== undefined) {
    if (Math.abs(trackDur - entryDur) > DUPLICATE_MAX_DURATION_DELTA_SEC) {
      return { matched: false };
    }
  }

  const titleSim = computeFingerprintSimilarity(normTitle, entry.normalizedTitle);
  const artistSim =
    normArtist && entry.normalizedArtist
      ? normArtist === entry.normalizedArtist ||
        normArtist.includes(entry.normalizedArtist) ||
        entry.normalizedArtist.includes(normArtist)
        ? 1
        : computeFingerprintSimilarity(normArtist, entry.normalizedArtist)
      : 0;

  const entryComposite = `${entry.normalizedArtist} ${entry.normalizedTitle}`.trim();
  const trackComposite = `${normArtist} ${normTitle}`.trim();
  const compositeSim = computeFingerprintSimilarity(trackComposite, entryComposite);

  const isDuplicate =
    (compositeSim >= DUPLICATE_SIMILARITY_THRESHOLD && titleSim >= 0.8) ||
    (titleSim >= DUPLICATE_SIMILARITY_THRESHOLD &&
      (artistSim >= 0.72 || !entry.normalizedArtist || !normArtist));

  if (isDuplicate) {
    return {
      matched: true,
      entry,
      reason: isSnooze ? 'snooze' : 'duplicate',
      similarity: Math.max(compositeSim, titleSim),
    };
  }

  return { matched: false };
}

// ---------------------------------------------------------------------------
// Reactive Persistent Store (Memory Cache + Safe Storage + Listeners)
// ---------------------------------------------------------------------------

let cachedEntries: BlockedEntry[] | null = null;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Never allow listener errors to break blocker state
    }
  });
}

function isValidBlockMode(mode: unknown): mode is BlockMode {
  return (
    mode === 'track_and_duplicates' ||
    mode === 'exact_only' ||
    mode === 'artist' ||
    mode === 'snooze_30d' ||
    mode === 'channel' ||
    mode === 'keyword' ||
    mode === 'duration_range'
  );
}

function sanitizeEntries(raw: unknown): BlockedEntry[] {
  if (!Array.isArray(raw)) return [];
  const clean: BlockedEntry[] = [];
  const seen = new Set<string>();
  const now = Date.now();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<BlockedEntry>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
    const mode: BlockMode = isValidBlockMode(obj.mode) ? obj.mode : 'track_and_duplicates';
    const title = typeof obj.title === 'string' ? obj.title : '';
    const artist = typeof obj.artist === 'string' ? obj.artist : '';
    const keywordPattern = typeof obj.keywordPattern === 'string' ? obj.keywordPattern.trim() : undefined;
    const channelPattern = typeof obj.channelPattern === 'string' ? obj.channelPattern.trim() : undefined;
    const expiresAt =
      typeof obj.expiresAt === 'number' && Number.isFinite(obj.expiresAt) && obj.expiresAt > 0
        ? obj.expiresAt
        : undefined;
    if (!id || seen.has(id)) continue;
    if (!title && !artist && !keywordPattern && !channelPattern && mode !== 'duration_range') continue;
    if (expiresAt && now >= expiresAt) continue;

    seen.add(id);
    const dupIds = Array.isArray(obj.matchedDuplicateIds)
      ? obj.matchedDuplicateIds.filter((x): x is string => typeof x === 'string')
      : [];
    clean.push({
      id,
      mode,
      trackId: typeof obj.trackId === 'string' ? obj.trackId : undefined,
      isrc: typeof obj.isrc === 'string' && obj.isrc ? obj.isrc.toUpperCase() : undefined,
      title,
      artist,
      normalizedTitle:
        typeof obj.normalizedTitle === 'string' && obj.normalizedTitle
          ? obj.normalizedTitle
          : normalizeTitleForBlocker(title, artist),
      normalizedArtist:
        typeof obj.normalizedArtist === 'string' && obj.normalizedArtist
          ? obj.normalizedArtist
          : normalizeArtistForBlocker(artist),
      durationSec:
        typeof obj.durationSec === 'number' && Number.isFinite(obj.durationSec) && obj.durationSec > 0
          ? Math.round(obj.durationSec)
          : undefined,
      blockedAt:
        typeof obj.blockedAt === 'number' && Number.isFinite(obj.blockedAt)
          ? obj.blockedAt
          : now,
      expiresAt,
      keywordPattern,
      channelPattern,
      minDurationSec:
        typeof obj.minDurationSec === 'number' && Number.isFinite(obj.minDurationSec) && obj.minDurationSec > 0
          ? Math.round(obj.minDurationSec)
          : undefined,
      maxDurationSec:
        typeof obj.maxDurationSec === 'number' && Number.isFinite(obj.maxDurationSec) && obj.maxDurationSec > 0
          ? Math.round(obj.maxDurationSec)
          : undefined,
      matchedDuplicateCount: Math.max(
        dupIds.length,
        typeof obj.matchedDuplicateCount === 'number' && Number.isFinite(obj.matchedDuplicateCount)
          ? Math.max(0, Math.floor(obj.matchedDuplicateCount))
          : 0
      ),
      matchedDuplicateIds: dupIds.slice(0, 100),
    });
  }
  return clean.sort((a, b) => b.blockedAt - a.blockedAt);
}

function loadEntries(): BlockedEntry[] {
  if (cachedEntries !== null) return cachedEntries;
  try {
    const raw = readSafeStorage(SONG_BLOCKER_STORAGE_KEY);
    if (!raw) {
      cachedEntries = [];
      return cachedEntries;
    }
    cachedEntries = sanitizeEntries(JSON.parse(raw));
    return cachedEntries;
  } catch {
    cachedEntries = [];
    return cachedEntries;
  }
}

function saveEntries(entries: BlockedEntry[]): void {
  cachedEntries = entries;
  try {
    writeSafeStorage(SONG_BLOCKER_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Best effort persistence
  }
  notifyListeners();
}

export function pruneExpiredSnoozes(nowMs: number = Date.now()): number {
  const existing = loadEntries();
  const active = existing.filter((e) => !isBlockedEntryExpired(e, nowMs));
  const removed = existing.length - active.length;
  if (removed > 0) {
    saveEntries(active);
  }
  return removed;
}

export function getBlockedEntries(nowMs: number = Date.now()): BlockedEntry[] {
  return loadEntries().filter((e) => !isBlockedEntryExpired(e, nowMs));
}

export function subscribeSongBlocker(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function evaluateTrackBlocked(
  track: Track | null | undefined,
  options: {
    recordDuplicateHit?: boolean;
    entriesOverride?: readonly BlockedEntry[];
    nowMs?: number;
  } = {}
): BlockMatchResult {
  if (!track) return { matched: false };
  const nowMs = options.nowMs ?? Date.now();
  const entries = options.entriesOverride ?? loadEntries();
  if (entries.length === 0) return { matched: false };

  for (const entry of entries) {
    const res = matchTrackAgainstBlockedEntry(track, entry, nowMs);
    if (res.matched) {
      if (
        (res.reason === 'duplicate' || res.reason === 'snooze') &&
        options.recordDuplicateHit !== false &&
        !options.entriesOverride &&
        track.id &&
        track.id !== entry.trackId &&
        !entry.matchedDuplicateIds.includes(track.id)
      ) {
        const updated = loadEntries().map((item) =>
          item.id === entry.id
            ? {
                ...item,
                matchedDuplicateIds: [...item.matchedDuplicateIds, track.id].slice(0, 100),
                matchedDuplicateCount: Math.max(
                  item.matchedDuplicateCount + 1,
                  item.matchedDuplicateIds.length + 1
                ),
              }
            : item
        );
        saveEntries(updated);
      }
      return res;
    }
  }
  return { matched: false };
}

export function isTrackBlocked(
  track: Track | null | undefined,
  options: {
    recordDuplicateHit?: boolean;
    entriesOverride?: readonly BlockedEntry[];
    nowMs?: number;
  } = {}
): boolean {
  return evaluateTrackBlocked(track, options).matched;
}

export function filterBlockedTracks(
  tracks: readonly Track[],
  options: {
    recordDuplicateHit?: boolean;
    entriesOverride?: readonly BlockedEntry[];
    nowMs?: number;
  } = {}
): Track[] {
  if (!tracks || tracks.length === 0) return [];
  const entries = options.entriesOverride ?? loadEntries();
  if (entries.length === 0) return [...tracks];
  return tracks.filter((t) => !isTrackBlocked(t, options));
}

export function findNextUnblockedIndex(
  tracks: readonly Track[],
  startIndex: number,
  direction: 1 | -1 = 1
): number {
  if (!tracks || tracks.length === 0) return -1;
  let idx = startIndex;
  const maxSteps = tracks.length;
  for (let step = 0; step < maxSteps; step++) {
    if (idx < 0 || idx >= tracks.length) return -1;
    if (!isTrackBlocked(tracks[idx], { recordDuplicateHit: false })) {
      return idx;
    }
    idx += direction;
  }
  return -1;
}

export function blockTrack(
  track: Track,
  mode: BlockMode = 'track_and_duplicates',
  catalogSnapshot: readonly Track[] = [],
  nowMs: number = Date.now()
): BlockedEntry {
  const existing = loadEntries();
  const normalizedTitle = normalizeTitleForBlocker(track.title, track.artist);
  const normalizedArtist = normalizeArtistForBlocker(track.artist);
  const isrc = readTrackIsrc(track) || undefined;
  const durationSec = readTrackDurationSec(track);

  const channelLabel = (track.channelName || track.artist || '').trim();
  const entryId =
    mode === 'artist'
      ? `artist:${normalizedArtist || track.artist.toLowerCase()}`
      : mode === 'channel'
        ? `channel:${normalizeChannelForBlocker(channelLabel)}`
        : mode === 'exact_only'
          ? `exact:${track.id}`
          : mode === 'snooze_30d'
            ? `snooze:${normalizedArtist}:${normalizedTitle || track.id}`
            : `dup:${normalizedArtist}:${normalizedTitle || track.id}`;

  const matchedDuplicateIds: string[] = [];
  const draftEntry: BlockedEntry = {
    id: entryId,
    mode,
    trackId: track.id,
    isrc,
    title: track.title,
    artist: track.artist,
    normalizedTitle,
    normalizedArtist,
    durationSec,
    blockedAt: nowMs,
    expiresAt: mode === 'snooze_30d' ? nowMs + BLOCK_SNOOZE_30D_MS : undefined,
    channelPattern: mode === 'channel' ? channelLabel : undefined,
    matchedDuplicateCount: 0,
    matchedDuplicateIds,
  };

  if ((mode === 'track_and_duplicates' || mode === 'snooze_30d') && catalogSnapshot.length > 0) {
    for (const candidate of catalogSnapshot) {
      if (!candidate || candidate.id === track.id) continue;
      const m = matchTrackAgainstBlockedEntry(candidate, draftEntry, nowMs);
      if (
        m.matched &&
        (m.reason === 'duplicate' || m.reason === 'snooze') &&
        !matchedDuplicateIds.includes(candidate.id)
      ) {
        matchedDuplicateIds.push(candidate.id);
      }
    }
    draftEntry.matchedDuplicateCount = matchedDuplicateIds.length;
  }

  const filtered = existing.filter((e) => e.id !== entryId);
  saveEntries([draftEntry, ...filtered]);
  return draftEntry;
}

export function snoozeTrack30Days(
  track: Track,
  catalogSnapshot: readonly Track[] = [],
  nowMs: number = Date.now()
): BlockedEntry {
  return blockTrack(track, 'snooze_30d', catalogSnapshot, nowMs);
}

export function blockByKeyword(rawKeyword: string, nowMs: number = Date.now()): BlockedEntry | null {
  const clean = (rawKeyword || '').replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  const norm = stripDiacritics(clean);
  const entryId = `kw:${norm}`;
  const entry: BlockedEntry = {
    id: entryId,
    mode: 'keyword',
    title: clean,
    artist: 'Pola Judul / Kata Kunci',
    normalizedTitle: norm,
    normalizedArtist: '',
    keywordPattern: clean,
    blockedAt: nowMs,
    matchedDuplicateCount: 0,
    matchedDuplicateIds: [],
  };
  const existing = loadEntries().filter((e) => e.id !== entryId);
  saveEntries([entry, ...existing]);
  return entry;
}

export function blockByChannel(rawChannel: string, nowMs: number = Date.now()): BlockedEntry | null {
  const clean = (rawChannel || '').replace(/\s+/g, ' ').trim();
  const norm = normalizeChannelForBlocker(clean);
  if (!norm) return null;
  const entryId = `channel:${norm}`;
  const entry: BlockedEntry = {
    id: entryId,
    mode: 'channel',
    title: clean,
    artist: clean,
    normalizedTitle: norm,
    normalizedArtist: norm,
    channelPattern: clean,
    blockedAt: nowMs,
    matchedDuplicateCount: 0,
    matchedDuplicateIds: [],
  };
  const existing = loadEntries().filter((e) => e.id !== entryId);
  saveEntries([entry, ...existing]);
  return entry;
}

export function blockByDurationRange(
  minDurationSec?: number,
  maxDurationSec?: number,
  label?: string,
  nowMs: number = Date.now()
): BlockedEntry | null {
  const minSec =
    typeof minDurationSec === 'number' && Number.isFinite(minDurationSec) && minDurationSec > 0
      ? Math.round(minDurationSec)
      : undefined;
  const maxSec =
    typeof maxDurationSec === 'number' && Number.isFinite(maxDurationSec) && maxDurationSec > 0
      ? Math.round(maxDurationSec)
      : undefined;
  if (!minSec && !maxSec) return null;

  const entryId = `dur:${minSec ?? 0}-${maxSec ?? 0}`;
  const autoLabel =
    label ||
    (minSec && maxSec
      ? `Durasi ekstrem (< ${minSec}d atau > ${Math.round(maxSec / 60)} mnt)`
      : minSec
        ? `Durasi terlalu pendek (< ${minSec} detik)`
        : `Durasi terlalu panjang (> ${Math.round((maxSec || 600) / 60)} menit)`);

  const entry: BlockedEntry = {
    id: entryId,
    mode: 'duration_range',
    title: autoLabel,
    artist: 'Filter Durasi Ekstrem',
    normalizedTitle: entryId,
    normalizedArtist: '',
    minDurationSec: minSec,
    maxDurationSec: maxSec,
    blockedAt: nowMs,
    matchedDuplicateCount: 0,
    matchedDuplicateIds: [],
  };
  const existing = loadEntries().filter((e) => e.id !== entryId);
  saveEntries([entry, ...existing]);
  return entry;
}

export function unblockEntry(entryId: string): boolean {
  const existing = loadEntries();
  const next = existing.filter((e) => e.id !== entryId);
  if (next.length === existing.length) return false;
  saveEntries(next);
  return true;
}

export function clearAllBlockedEntries(): void {
  saveEntries([]);
}

export function exportBlockedEntriesForSync(): BlockedEntry[] {
  return getBlockedEntries();
}

export function importBlockedEntriesFromSync(incoming: readonly BlockedEntry[]): BlockedEntry[] {
  const local = loadEntries();
  const merged = new Map<string, BlockedEntry>();
  for (const e of local) merged.set(e.id, e);
  for (const raw of sanitizeEntries(incoming)) {
    const prev = merged.get(raw.id);
    if (!prev || raw.blockedAt >= prev.blockedAt) {
      merged.set(raw.id, {
        ...raw,
        matchedDuplicateCount: Math.max(prev?.matchedDuplicateCount || 0, raw.matchedDuplicateCount),
        matchedDuplicateIds: Array.from(
          new Set([...(prev?.matchedDuplicateIds || []), ...raw.matchedDuplicateIds])
        ).slice(0, 100),
      });
    }
  }
  const next = Array.from(merged.values()).sort((a, b) => b.blockedAt - a.blockedAt);
  saveEntries(next);
  return next;
}

export function resetBlockerCacheForTests(): void {
  cachedEntries = null;
}

export function useBlockedTracks(): {
  entries: BlockedEntry[];
  totalDuplicateHits: number;
  blockTrack: typeof blockTrack;
  snoozeTrack30Days: typeof snoozeTrack30Days;
  blockByKeyword: typeof blockByKeyword;
  blockByChannel: typeof blockByChannel;
  blockByDurationRange: typeof blockByDurationRange;
  unblockEntry: typeof unblockEntry;
  clearAllBlockedEntries: typeof clearAllBlockedEntries;
} {
  const [entries, setEntries] = useState<BlockedEntry[]>(() => getBlockedEntries());

  useEffect(() => {
    setEntries(getBlockedEntries());
    return subscribeSongBlocker(() => {
      setEntries(getBlockedEntries());
    });
  }, []);

  const totalDuplicateHits = entries.reduce((sum, e) => sum + (e.matchedDuplicateCount || 0), 0);
  return {
    entries,
    totalDuplicateHits,
    blockTrack,
    snoozeTrack30Days,
    blockByKeyword,
    blockByChannel,
    blockByDurationRange,
    unblockEntry,
    clearAllBlockedEntries,
  };
}
