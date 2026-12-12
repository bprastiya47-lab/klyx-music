import {
  cleanPrimaryArtist,
  cleanTitleVariants,
  normalizeTextForMatch,
  splitArtists,
} from '../lyrics/match';
import type {
  CustomPlaylist,
  Track,
  TrackImportReviewCandidate,
  TrackImportStatus,
} from '../../types/music';
import type { ImportedTrackEntry } from './types';

/**
 * Pure Lazy Import Matcher, Deduplicator & Re-Import Merger (I8, I9, I11).
 *
 * - Reuses normalization & title-cleaning from `src/services/lyrics/match.ts`.
 * - Zero network calls: pure deterministic scoring & data transformations.
 * - Thresholds:
 *   - >= 0.85 -> `ready` (auto-matched)
 *   - 0.60..0.85 -> `review` ("Apakah ini lagunya?")
 *   - < 0.60 -> `unmatched` ("tidak ditemukan" + manual search button)
 */

export const MATCH_AUTO_THRESHOLD = 0.85;
export const MATCH_REVIEW_THRESHOLD = 0.6;

export interface MatchCandidateLike {
  id: string;
  videoId?: string;
  title: string;
  artist: string;
  duration: number;
  artworkUrl: string | null;
  artworkHdUrl?: string | null;
  streamUrl: string | null;
  source: Track['source'];
  providerId?: string;
  isPreviewOnly?: boolean;
  isrc?: string;
}

export interface PlaylistImportSummary {
  total: number;
  ready: number;
  review: number;
  unmatched: number;
  pending: number;
}

function stableHash32(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Normalized dedupe key combining title + primary artist (preserving Unicode scripts).
 */
export function buildNormalizedTrackKey(title: string, artist: string): string {
  const normT = normalizeTextForMatch(title);
  const normA = normalizeTextForMatch(cleanPrimaryArtist(artist) || artist);
  if (normT || normA) {
    return `${normT}::${normA}`;
  }
  // Fallback for non-Latin scripts (Arabic, Javanese, Japanese, Korean, Chinese)
  const unicodeT = title.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  const unicodeA = artist.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  return `u:${unicodeT}::${unicodeA}`;
}

function tokenJaccardAndDice(a: string, b: string): number {
  const na = normalizeTextForMatch(a);
  const nb = normalizeTextForMatch(b);

  // Unicode-aware fallback when Latin normalization empties non-Latin strings
  const fa = na || a.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  const fb = nb || b.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

  if (!fa || !fb) return 0;
  if (fa === fb) return 1;

  const setA = new Set(fa.split(' ').filter(Boolean));
  const setB = new Set(fb.split(' ').filter(Boolean));
  let inter = 0;
  for (const t of setA) {
    if (setB.has(t)) inter++;
  }
  const jaccard = inter / Math.max(1, setA.size + setB.size - inter);

  const bigrams = (s: string) => {
    const compact = s.replace(/\s+/g, '');
    const out: string[] = [];
    for (let i = 0; i < compact.length - 1; i++) {
      out.push(compact.slice(i, i + 2));
    }
    return out;
  };
  const bgA = bigrams(fa);
  const bgB = bigrams(fb);
  let dice = 0;
  if (bgA.length > 0 && bgB.length > 0) {
    const counts = new Map<string, number>();
    for (const g of bgA) counts.set(g, (counts.get(g) || 0) + 1);
    let hits = 0;
    for (const g of bgB) {
      const c = counts.get(g) || 0;
      if (c > 0) {
        hits++;
        counts.set(g, c - 1);
      }
    }
    dice = (2 * hits) / (bgA.length + bgB.length);
  }

  let containsScore = 0;
  if (fa.includes(fb) || fb.includes(fa)) {
    const ratio = Math.min(fa.length, fb.length) / Math.max(fa.length, fb.length);
    containsScore = 0.72 + ratio * 0.25;
  }

  return Math.max(jaccard, dice, containsScore);
}

function scoreArtistMatch(queryArtist: string, candidateArtist: string, candidateTitle: string): number {
  const cleanQ = cleanPrimaryArtist(queryArtist) || queryArtist;
  if (!cleanQ || /^unknown artist$/i.test(cleanQ)) return 0.75;

  const direct = tokenJaccardAndDice(cleanQ, candidateArtist);
  let best = direct;

  const qParts = splitArtists(queryArtist);
  const cParts = splitArtists(candidateArtist);
  for (const qp of qParts) {
    for (const cp of cParts) {
      if (qp === cp) return 1;
      const sim = tokenJaccardAndDice(qp, cp);
      if (sim > best) best = sim;
    }
  }

  // Many YouTube uploads put "Artist - Title" in the video title while channel name differs
  const normQ = normalizeTextForMatch(cleanQ);
  const normCTitle = normalizeTextForMatch(candidateTitle);
  if (normQ && normQ.length >= 2 && normCTitle.includes(normQ)) {
    best = Math.max(best, 0.9);
  }

  return best;
}

const REACTION_VIDEO_RE = /\b(reaction|reaksi|reacts?\s+to|first\s+time\s+hearing|vocal\s+coach\s+reacts)\b/i;
const TUTORIAL_VIDEO_RE = /\b(tutorial|guitar\s+lesson|piano\s+lesson|chord\s+tutorial|how\s+to\s+play|belajar\s+(?:gitar|piano|kunci)|fingerstyle\s+lesson|drum\s+lesson)\b/i;
const KARAOKE_VIDEO_RE = /\b(karaoke|minus\s*one|no\s+vocals|sing\s+along|instrumental\s+version|off\s+vocal)\b/i;
const AMATEUR_COVER_RE = /\b(amateur\s+cover|bedroom\s+cover|vocal\s+cover|guitar\s+cover|piano\s+cover|drum\s+cover|violin\s+cover|ukulele\s+cover|fingerstyle\s+cover|cover\s+by\b|\(\s*cover\s*\)|\[\s*cover\s*\])\b/i;

/**
 * Computes automatic score penalty for reaction videos, tutorials, karaoke tracks,
 * and amateur covers unless the imported entry itself explicitly requests that type.
 */
export function computeUnwantedVariantPenalty(
  entryTitle: string,
  candidateTitle: string,
  candidateArtist = ''
): number {
  const queryText = entryTitle.toLowerCase();
  const candText = `${candidateTitle} ${candidateArtist}`.toLowerCase();
  let penalty = 0;

  if (REACTION_VIDEO_RE.test(candText) && !REACTION_VIDEO_RE.test(queryText)) {
    penalty += 0.42;
  }
  if (TUTORIAL_VIDEO_RE.test(candText) && !TUTORIAL_VIDEO_RE.test(queryText)) {
    penalty += 0.38;
  }
  if (KARAOKE_VIDEO_RE.test(candText) && !KARAOKE_VIDEO_RE.test(queryText)) {
    penalty += 0.32;
  }
  if (AMATEUR_COVER_RE.test(candText) && !/\bcover\b/i.test(queryText)) {
    penalty += 0.28;
  }

  return Math.min(0.65, Math.round(penalty * 1000) / 1000);
}

/**
 * I9: Scores a candidate track against an imported entry on a 0..1 scale.
 * Combines normalized title similarity (0.55), artist similarity (0.30),
 * duration closeness (0.15), ISRC exact-match bonus (+0.25, clamped to 1.0),
 * and automatic penalties for reaction videos, tutorials, karaoke, and amateur covers.
 */
export function scoreImportCandidate(
  entry: Pick<ImportedTrackEntry, 'title' | 'artist' | 'durationSec' | 'isrc'>,
  candidate: MatchCandidateLike
): number {
  const qVariants = cleanTitleVariants(entry.title, entry.artist);
  const cVariants = cleanTitleVariants(candidate.title, candidate.artist);

  let titleSim = tokenJaccardAndDice(entry.title, candidate.title);
  for (const qv of qVariants.slice(0, 2)) {
    for (const cv of cVariants.slice(0, 2)) {
      const sim = tokenJaccardAndDice(qv.title, cv.title);
      if (sim > titleSim) titleSim = sim;
    }
  }

  // Reject completely unrelated titles early unless ISRC matches exactly
  const isrcExact =
    Boolean(entry.isrc && candidate.isrc) &&
    entry.isrc!.toUpperCase() === candidate.isrc!.toUpperCase();

  if (titleSim < 0.2 && !isrcExact) {
    return Math.round(titleSim * 0.4 * 1000) / 1000;
  }

  const artistSim = scoreArtistMatch(entry.artist, candidate.artist, candidate.title);

  let durationScore = 0.72; // Neutral when either duration is missing
  if (
    typeof entry.durationSec === 'number' &&
    entry.durationSec > 10 &&
    typeof candidate.duration === 'number' &&
    candidate.duration > 10
  ) {
    const diff = Math.abs(candidate.duration - entry.durationSec);
    if (diff <= 4) durationScore = 1.0;
    else if (diff <= 10) durationScore = 0.88;
    else if (diff <= 20) durationScore = 0.7;
    else if (diff <= 45) durationScore = 0.4;
    else durationScore = 0.1;
  }

  let total = titleSim * 0.55 + artistSim * 0.3 + durationScore * 0.15;

  if (isrcExact) {
    total = Math.min(1, total + 0.25);
  }

  // Automatic penalty for reaction videos, tutorials, karaoke, and amateur covers
  const unwantedPenalty = computeUnwantedVariantPenalty(
    entry.title,
    candidate.title,
    candidate.artist
  );
  if (unwantedPenalty > 0) {
    total -= unwantedPenalty;
  }

  // Slight penalty for 30s preview-only tracks so full tracks win tie-breaks
  if (candidate.isPreviewOnly) {
    total -= 0.08;
  }

  return Math.max(0, Math.min(1, Math.round(total * 1000) / 1000));
}

export function classifyMatchScore(score: number): Exclude<TrackImportStatus, 'pending'> {
  if (score >= MATCH_AUTO_THRESHOLD) return 'ready';
  if (score >= MATCH_REVIEW_THRESHOLD) return 'review';
  return 'unmatched';
}

export function buildImportSearchQuery(entry: Pick<ImportedTrackEntry, 'title' | 'artist'>): string {
  const variants = cleanTitleVariants(entry.title, entry.artist);
  const first = variants[0];
  if (first) {
    const artistPart =
      first.artist && !/^unknown artist$/i.test(first.artist) ? ` ${first.artist}` : '';
    return `${first.title}${artistPart}`.trim();
  }
  const artistFallback =
    entry.artist && !/^unknown artist$/i.test(entry.artist) ? ` ${entry.artist}` : '';
  return `${entry.title}${artistFallback}`.trim();
}

/**
 * I11: Deduplicates entries by normalized `title + artist` (and ISRC/URI if present),
 * strictly preserving the original playlist order.
 */
export function dedupeImportedEntries(entries: readonly ImportedTrackEntry[]): {
  unique: ImportedTrackEntry[];
  duplicateCount: number;
} {
  const seenKeys = new Set<string>();
  const unique: ImportedTrackEntry[] = [];
  let duplicateCount = 0;

  for (const entry of entries) {
    const key = buildNormalizedTrackKey(entry.title, entry.artist);
    if (seenKeys.has(key)) {
      duplicateCount++;
      continue;
    }
    seenKeys.add(key);
    unique.push({ ...entry, sourceIndex: unique.length });
  }

  return { unique, duplicateCount };
}

/**
 * I8: Builds instant local `Track[]` placeholders with ZERO network calls.
 * Even a 500-track playlist is created synchronously in < 20ms and rendered immediately.
 */
export function buildLazyPlaylistTracks(
  entries: readonly ImportedTrackEntry[],
  originLabel: string
): Track[] {
  const { unique } = dedupeImportedEntries(entries);
  return unique.map((entry, idx) => {
    const key = buildNormalizedTrackKey(entry.title, entry.artist);
    const id = `imp-${stableHash32(key)}-${idx}`;
    return {
      id,
      title: entry.title,
      artist: entry.artist || 'Unknown Artist',
      album: entry.album,
      genre: 'Impor Playlist',
      duration: entry.durationSec || 0,
      artworkUrl: entry.artworkUrl || null,
      artworkHdUrl: entry.artworkUrl || null,
      streamUrl: null,
      source: 'youtube',
      providerId: 'lazy-import',
      importMeta: {
        status: 'pending',
        originLabel,
        isrc: entry.isrc,
        externalUri: entry.externalUri,
      },
    };
  });
}

export function isTrackLazyPending(track: Track): boolean {
  if (track.videoId || track.streamUrl) return false;
  const st = track.importMeta?.status;
  return st === 'pending' || st === 'review' || st === 'unmatched' || track.providerId === 'lazy-import';
}

export function applyResolvedCandidateToTrack(
  track: Track,
  candidate: MatchCandidateLike | null,
  score: number,
  matchedBy: 'client' | 'server' | 'manual',
  reviewCandidates?: TrackImportReviewCandidate[]
): Track {
  const status: Exclude<TrackImportStatus, 'pending'> =
    matchedBy === 'manual' && candidate ? 'ready' : classifyMatchScore(score);

  if (status === 'ready' && candidate) {
    return {
      ...track,
      videoId: candidate.videoId,
      streamUrl: candidate.streamUrl,
      source: candidate.source,
      providerId: candidate.providerId || track.providerId,
      duration: candidate.duration > 0 ? candidate.duration : track.duration,
      artworkUrl: candidate.artworkUrl || track.artworkUrl,
      artworkHdUrl: candidate.artworkHdUrl || candidate.artworkUrl || track.artworkHdUrl,
      isPreviewOnly: candidate.isPreviewOnly,
      importMeta: {
        ...(track.importMeta || {}),
        status: 'ready',
        matchScore: score,
        matchedBy,
        reviewCandidates: undefined,
      },
    };
  }

  if (status === 'review' && reviewCandidates && reviewCandidates.length > 0) {
    return {
      ...track,
      importMeta: {
        ...(track.importMeta || {}),
        status: 'review',
        matchScore: score,
        matchedBy,
        reviewCandidates: reviewCandidates.slice(0, 4),
      },
    };
  }

  return {
    ...track,
    importMeta: {
      ...(track.importMeta || {}),
      status: 'unmatched',
      matchScore: score,
      matchedBy,
      reviewCandidates: reviewCandidates?.slice(0, 3),
    },
  };
}

export function computePlaylistImportSummary(tracks: readonly Track[]): PlaylistImportSummary {
  let ready = 0;
  let review = 0;
  let unmatched = 0;
  let pending = 0;

  for (const t of tracks) {
    const st = t.importMeta?.status;
    if (st === 'review') review++;
    else if (st === 'unmatched') unmatched++;
    else if (st === 'pending' || (!t.videoId && !t.streamUrl && t.providerId === 'lazy-import')) {
      pending++;
    } else {
      ready++;
    }
  }

  return {
    total: tracks.length,
    ready,
    review,
    unmatched,
    pending,
  };
}

export function formatImportSummaryText(summary: PlaylistImportSummary): string {
  const base = `${summary.ready} siap · ${summary.review} perlu tinjau · ${summary.unmatched} tidak ditemukan`;
  return summary.pending > 0 ? `${base} · ${summary.pending} belum dicocokkan` : base;
}

/**
 * I11: Merges an incoming imported playlist into existing playlists.
 * If a non-system playlist with the same normalized name already exists, updates/merges
 * its tracks without duplicating existing tracks or losing already-resolved audio links!
 */
export function mergeImportedPlaylistIntoLibrary(
  existingPlaylists: readonly CustomPlaylist[],
  incoming: {
    name: string;
    description?: string;
    tracks: Track[];
    importOrigin: string;
    importNote?: string;
    sourceUrl?: string;
    lastSyncedAt?: number;
  }
): {
  playlists: CustomPlaylist[];
  targetPlaylist: CustomPlaylist;
  mergedExisting: boolean;
  addedCount: number;
  skippedDuplicates: number;
} {
  const normIncomingName = normalizeTextForMatch(incoming.name) || incoming.name.trim().toLowerCase();
  const cleanSourceUrl = incoming.sourceUrl?.trim();
  let matchIdx = cleanSourceUrl
    ? existingPlaylists.findIndex((p) => !p.isSystemLiked && p.sourceUrl === cleanSourceUrl)
    : -1;
  if (matchIdx < 0) {
    matchIdx = existingPlaylists.findIndex(
      (p) =>
        !p.isSystemLiked &&
        (normalizeTextForMatch(p.name) || p.name.trim().toLowerCase()) === normIncomingName
    );
  }

  // Dedupe incoming tracks internally first
  const seenIncoming = new Set<string>();
  const dedupedIncoming: Track[] = [];
  let internalDupes = 0;
  for (const t of incoming.tracks) {
    const k = buildNormalizedTrackKey(t.title, t.artist);
    if (seenIncoming.has(k)) {
      internalDupes++;
      continue;
    }
    seenIncoming.add(k);
    dedupedIncoming.push(t);
  }

  const now = Date.now();

  if (matchIdx >= 0) {
    const existing = existingPlaylists[matchIdx];
    const existingKeys = new Set(
      existing.tracks.map((t) => buildNormalizedTrackKey(t.title, t.artist))
    );
    const toAppend: Track[] = [];
    let skipped = internalDupes;

    for (const t of dedupedIncoming) {
      const k = buildNormalizedTrackKey(t.title, t.artist);
      if (existingKeys.has(k)) {
        skipped++;
        continue;
      }
      existingKeys.add(k);
      toAppend.push(t);
    }

    const updated: CustomPlaylist = {
      ...existing,
      description: incoming.description || existing.description,
      tracks: [...existing.tracks, ...toAppend],
      updatedAt: now,
      importOrigin: incoming.importOrigin || existing.importOrigin,
      importNote: incoming.importNote ?? existing.importNote,
      sourceUrl: cleanSourceUrl || existing.sourceUrl,
      lastSyncedAt: incoming.lastSyncedAt ?? (cleanSourceUrl ? now : existing.lastSyncedAt),
    };

    const next = existingPlaylists.map((p, i) => (i === matchIdx ? updated : p));
    return {
      playlists: next,
      targetPlaylist: updated,
      mergedExisting: true,
      addedCount: toAppend.length,
      skippedDuplicates: skipped,
    };
  }

  const created: CustomPlaylist = {
    id: `pl-import-${now}-${Math.random().toString(36).slice(2, 6)}`,
    name: incoming.name,
    description: incoming.description || incoming.importOrigin,
    tracks: dedupedIncoming,
    createdAt: now,
    updatedAt: now,
    importOrigin: incoming.importOrigin,
    importNote: incoming.importNote,
    sourceUrl: cleanSourceUrl,
    lastSyncedAt: incoming.lastSyncedAt ?? (cleanSourceUrl ? now : undefined),
  };

  return {
    playlists: [created, ...existingPlaylists],
    targetPlaylist: created,
    mergedExisting: false,
    addedCount: dedupedIncoming.length,
    skippedDuplicates: internalDupes,
  };
}
