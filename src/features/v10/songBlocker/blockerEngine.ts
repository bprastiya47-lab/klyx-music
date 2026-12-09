import { useEffect, useState } from 'react';
import type { Track } from '../../../types/music';
import { readSafeStorage, writeSafeStorage } from '../../../utils/safeStorage';

export type BlockMode = 'track_and_duplicates' | 'exact_only' | 'artist';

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
  matchedDuplicateCount: number;
  matchedDuplicateIds: string[];
}

export interface BlockMatchResult {
  matched: boolean;
  entry?: BlockedEntry;
  reason?: 'id' | 'isrc' | 'artist' | 'duplicate';
  similarity?: number;
}

export const SONG_BLOCKER_STORAGE_KEY = 'refourx_v10_song_blocker_v1';
export const DUPLICATE_SIMILARITY_THRESHOLD = 0.88;
export const DUPLICATE_MAX_DURATION_DELTA_SEC = 4;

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
  const cleaned = stripDiacritics(rawArtist || '')
    .replace(FEAT_SUFFIX_RE, ' ')
    .replace(/\s*-\s*topic\b/gi, ' ')
    .replace(ARTIST_NOISE_RE, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned;
}

/**
 * Strips `(Official Video)`, `(Lyrics)`, `[Audio]`, `(Remastered)`, `(Live)`, `feat.`,
 * and redundant artist prefixes/suffixes so duplicate uploads resolve to the same clean title.
 */
export function normalizeTitleForBlocker(rawTitle: string, rawArtist = ''): string {
  let text = stripDiacritics(rawTitle || '');

  // Strip known bracketed noise tags (may appear multiple times, e.g. "(Official Video) [HD]")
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

  // Remove redundant "Artist - Title" or "Title - Artist" when matching rawArtist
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
  if (Math.abs(m - n) / Math.max(m, n) > 0.45) {
    // Fast-path lower bound check
  }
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

/**
 * Evaluates a candidate track against a single BlockedEntry:
 * (a) Exact track.id or ISRC match
 * (b) Blocked artist match (mode === 'artist')
 * (c) Auto-Duplicate Detection (mode === 'track_and_duplicates'):
 *     normalized `artist + cleanTitle` similarity >= 0.88 AND duration delta <= 4 seconds.
 */
export function matchTrackAgainstBlockedEntry(track: Track, entry: BlockedEntry): BlockMatchResult {
  if (!track || !entry) return { matched: false };

  // (a) Exact track ID match
  if (entry.trackId && track.id === entry.trackId && entry.mode !== 'artist') {
    return { matched: true, entry, reason: 'id', similarity: 1 };
  }

  // (a2) Exact ISRC match
  const trackIsrc = readTrackIsrc(track);
  if (entry.isrc && trackIsrc && entry.isrc === trackIsrc && entry.mode !== 'artist') {
    return { matched: true, entry, reason: 'isrc', similarity: 1 };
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

  // Exact-only mode stops after ID / ISRC checks
  if (entry.mode === 'exact_only') {
    return { matched: false };
  }

  // (c) Auto-Duplicate Detection (mode === 'track_and_duplicates')
  if (!entry.normalizedTitle || !normTitle) return { matched: false };

  // Duration tolerance guard: <= 4 seconds when both durations are known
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

  // Require strong title alignment so two unrelated songs by the same artist never collide
  const isDuplicate =
    (compositeSim >= DUPLICATE_SIMILARITY_THRESHOLD && titleSim >= 0.8) ||
    (titleSim >= DUPLICATE_SIMILARITY_THRESHOLD &&
      (artistSim >= 0.72 || !entry.normalizedArtist || !normArtist));

  if (isDuplicate) {
    return {
      matched: true,
      entry,
      reason: 'duplicate',
      similarity: Math.max(compositeSim, titleSim),
    };
  }

  return { matched: false };
}

// ---------------------------------------------------------------------------
// Reactive Persistent Store (Memory Cache + Safe LocalStorage + Listeners)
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

function sanitizeEntries(raw: unknown): BlockedEntry[] {
  if (!Array.isArray(raw)) return [];
  const clean: BlockedEntry[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<BlockedEntry>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
    const mode: BlockMode =
      obj.mode === 'exact_only' || obj.mode === 'artist' ? obj.mode : 'track_and_duplicates';
    const title = typeof obj.title === 'string' ? obj.title : '';
    const artist = typeof obj.artist === 'string' ? obj.artist : '';
    if (!id || seen.has(id) || (!title && !artist)) continue;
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
          : Date.now(),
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

export function getBlockedEntries(): BlockedEntry[] {
  return [...loadEntries()];
}

export function subscribeSongBlocker(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Checks whether a track is blocked (exact ID/ISRC, blocked artist, or >=88% auto-duplicate within 4s).
 * Optionally increments matchedDuplicateCount when a distinct duplicate upload is caught.
 */
export function evaluateTrackBlocked(
  track: Track | null | undefined,
  options: { recordDuplicateHit?: boolean; entriesOverride?: readonly BlockedEntry[] } = {}
): BlockMatchResult {
  if (!track) return { matched: false };
  const entries = options.entriesOverride ?? loadEntries();
  if (entries.length === 0) return { matched: false };

  for (const entry of entries) {
    const res = matchTrackAgainstBlockedEntry(track, entry);
    if (res.matched) {
      if (
        res.reason === 'duplicate' &&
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
  options: { recordDuplicateHit?: boolean; entriesOverride?: readonly BlockedEntry[] } = {}
): boolean {
  return evaluateTrackBlocked(track, options).matched;
}

export function filterBlockedTracks(
  tracks: readonly Track[],
  options: { recordDuplicateHit?: boolean; entriesOverride?: readonly BlockedEntry[] } = {}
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
  catalogSnapshot: readonly Track[] = []
): BlockedEntry {
  const existing = loadEntries();
  const normalizedTitle = normalizeTitleForBlocker(track.title, track.artist);
  const normalizedArtist = normalizeArtistForBlocker(track.artist);
  const isrc = readTrackIsrc(track) || undefined;
  const durationSec = readTrackDurationSec(track);

  const entryId =
    mode === 'artist'
      ? `artist:${normalizedArtist || track.artist.toLowerCase()}`
      : mode === 'exact_only'
        ? `exact:${track.id}`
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
    blockedAt: Date.now(),
    matchedDuplicateCount: 0,
    matchedDuplicateIds,
  };

  if (mode === 'track_and_duplicates' && catalogSnapshot.length > 0) {
    for (const candidate of catalogSnapshot) {
      if (!candidate || candidate.id === track.id) continue;
      const m = matchTrackAgainstBlockedEntry(candidate, draftEntry);
      if (m.matched && m.reason === 'duplicate' && !matchedDuplicateIds.includes(candidate.id)) {
        matchedDuplicateIds.push(candidate.id);
      }
    }
    draftEntry.matchedDuplicateCount = matchedDuplicateIds.length;
  }

  const filtered = existing.filter((e) => e.id !== entryId);
  saveEntries([draftEntry, ...filtered]);
  return draftEntry;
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

/**
 * Resets in-memory cache (helpful in unit tests between isolated test cases).
 */
export function resetBlockerCacheForTests(): void {
  cachedEntries = null;
}

export function useBlockedTracks(): {
  entries: BlockedEntry[];
  totalDuplicateHits: number;
  blockTrack: typeof blockTrack;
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
    unblockEntry,
    clearAllBlockedEntries,
  };
}
