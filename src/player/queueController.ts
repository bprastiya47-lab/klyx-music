import type { Track } from '../types/music';
import { computeStrictTitleOverlap } from '../services/lyricsEngine';
import { canonicalTitleKey, normalizeTrackMetadata } from '../utils/musicPsychology';
import {
  findNextUnblockedIndex,
  isTrackBlocked,
} from '../features/v10/songBlocker/blockerEngine';
import { deduplicateVoiceSearchResults } from '../features/v10/voiceBot/searchDeduplicate';
import { isTrackAllowedInKidsMode, loadKidsModeConfig } from '../services/kidsMode';

export const AUTO_QUEUE_MIN_DURATION_SEC = 90;
export const AUTO_QUEUE_MAX_DURATION_SEC = 360;

function isTrackDisallowedBySafetyOrBlocker(track: Track): boolean {
  if (isTrackBlocked(track)) return true;
  const kidsCfg = loadKidsModeConfig();
  if (kidsCfg.enabled && !isTrackAllowedInKidsMode(track, kidsCfg).allowed) {
    return true;
  }
  return false;
}

const CHANNEL_OR_LABEL_RE =
  /\b(music|musik|official|channel|records|entertainment|production|studio|tv|vevo|topic|live|cover|remix|rmx|dj)\b/i;

/**
 * Normalizes a track's core song title by stripping artist prefixes, trailing channel/label
 * suffixes (e.g. "- WSA MUSIC"), DJ/Remix/Cover/Live/Official tags, and bracketed noise
 * so "Kartonyono Medot Janji - WSA MUSIC" and "Nella Kharisma - Kartonyono Medot Janji"
 * collapse to the exact same key ("kartonyono medot janji").
 */
export function extractCoreSongTitleKey(rawTitle: string, rawArtist = ''): string {
  let cleaned = (rawTitle || '')
    .replace(/\s*[\(\[\{【（][^)\]}】）]*[\)\]\}】）]/g, ' ')
    .replace(/\s*[\|•·]\s*.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  const artistKey = canonicalTitleKey(rawArtist || '');
  const parts = cleaned
    .split(/\s+[-–—]\s+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length >= 2) {
    const first = parts[0];
    const last = parts[parts.length - 1];
    const firstKey = canonicalTitleKey(first);
    const lastKey = canonicalTitleKey(last);

    const firstIsArtistOrChannel =
      (artistKey.length >= 2 &&
        (firstKey === artistKey || firstKey.includes(artistKey) || artistKey.includes(firstKey))) ||
      CHANNEL_OR_LABEL_RE.test(first);
    const lastIsArtistOrChannel =
      (artistKey.length >= 2 &&
        (lastKey === artistKey || lastKey.includes(artistKey) || artistKey.includes(lastKey))) ||
      CHANNEL_OR_LABEL_RE.test(last);

    if (lastIsArtistOrChannel && !firstIsArtistOrChannel) {
      cleaned = parts.slice(0, -1).join(' ');
    } else if (firstIsArtistOrChannel && !lastIsArtistOrChannel) {
      cleaned = parts.slice(1).join(' ');
    } else {
      const norm = normalizeTrackMetadata(cleaned, rawArtist);
      cleaned = norm.cleanTitle || cleaned;
    }
  }

  return canonicalTitleKey(
    cleaned.replace(
      /\b(mengkane|jedag\s*jedug|funkot|fvnky|style\s*enaff|bass\s*beton|full\s*bass|bass\s*glerr|horeg|koplo|dangdut|campursari|rmx|feat\.?|ft\.?)\b/gi,
      ' '
    )
  );
}

export function hasCoreSongMatch(
  candidateKey: string,
  existingKeys: Iterable<string>
): boolean {
  if (!candidateKey || candidateKey.length < 4) return false;
  for (const existing of existingKeys) {
    if (!existing || existing.length < 4) continue;
    if (existing === candidateKey) return true;
    if (computeStrictTitleOverlap(existing, candidateKey) >= 0.75) {
      return true;
    }
  }
  return false;
}

/**
 * Enforces the 90s–360s (1:30–6:00) duration cap for auto-queued tracks so 7-minute
 * extended medleys/classics or tiny clips never stall the queue.
 */
export function isAutoQueueDurationValid(track: Track): boolean {
  if (!track || track.source === 'radio') return true;
  if (typeof track.duration !== 'number' || !Number.isFinite(track.duration) || track.duration <= 0) {
    return true;
  }
  return (
    track.duration >= AUTO_QUEUE_MIN_DURATION_SEC &&
    track.duration <= AUTO_QUEUE_MAX_DURATION_SEC
  );
}

export interface QueueState {
  items: Track[];
  currentIndex: number;
}

export interface QueueParityReport {
  inSync: boolean;
  missingInNative: string[];
  extraInNative: string[];
  orderMismatch: boolean;
  currentMismatch: boolean;
}

export function addTrackToEnd(state: QueueState, track: Track): QueueState {
  if (state.items.some((t) => t.id === track.id)) {
    return state;
  }
  return {
    items: [...state.items, track],
    currentIndex: state.currentIndex,
  };
}

export function insertTrackAfterCurrent(state: QueueState, track: Track): QueueState {
  const currentId =
    state.currentIndex >= 0 && state.currentIndex < state.items.length
      ? state.items[state.currentIndex].id
      : null;

  if (currentId === track.id) {
    return state;
  }

  const filtered = state.items.filter((t) => t.id !== track.id);
  const newCurrentIdx = currentId ? filtered.findIndex((t) => t.id === currentId) : -1;
  const insertAt =
    newCurrentIdx >= 0 ? Math.min(filtered.length, newCurrentIdx + 1) : filtered.length;

  const nextItems = [...filtered.slice(0, insertAt), track, ...filtered.slice(insertAt)];
  return {
    items: nextItems,
    currentIndex: newCurrentIdx >= 0 ? newCurrentIdx : state.currentIndex,
  };
}

export function removeTrackByIndex(state: QueueState, index: number): {
  next: QueueState;
  removed: Track | null;
  removedCurrent: boolean;
} {
  if (index < 0 || index >= state.items.length) {
    return { next: state, removed: null, removedCurrent: false };
  }
  const removed = state.items[index];
  const nextItems = state.items.filter((_, i) => i !== index);
  const removedCurrent = index === state.currentIndex;

  let nextIdx = state.currentIndex;
  if (nextItems.length === 0) {
    nextIdx = -1;
  } else if (index < state.currentIndex) {
    nextIdx = Math.max(0, state.currentIndex - 1);
  } else if (removedCurrent) {
    nextIdx = Math.min(index, nextItems.length - 1);
  }

  return {
    next: { items: nextItems, currentIndex: nextIdx },
    removed,
    removedCurrent,
  };
}

export function moveTrack(state: QueueState, fromIndex: number, toIndex: number): QueueState {
  const len = state.items.length;
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= len ||
    toIndex >= len ||
    fromIndex === toIndex
  ) {
    return state;
  }
  const nextItems = [...state.items];
  const [moved] = nextItems.splice(fromIndex, 1);
  nextItems.splice(toIndex, 0, moved);

  let nextIdx = state.currentIndex;
  if (state.currentIndex === fromIndex) {
    nextIdx = toIndex;
  } else if (fromIndex < state.currentIndex && toIndex >= state.currentIndex) {
    nextIdx = state.currentIndex - 1;
  } else if (fromIndex > state.currentIndex && toIndex <= state.currentIndex) {
    nextIdx = state.currentIndex + 1;
  }

  return { items: nextItems, currentIndex: nextIdx };
}

export function clearQueueKeepCurrent(state: QueueState): QueueState {
  if (state.currentIndex >= 0 && state.currentIndex < state.items.length) {
    return {
      items: [state.items[state.currentIndex]],
      currentIndex: 0,
    };
  }
  return { items: [], currentIndex: -1 };
}

/**
 * Builds a 100% pure Playlist / Offline Deck / Album queue preserving exact track order
 * with zero Auto-Radio injection.
 */
export function buildPlaylistQueueState(playlistTracks: Track[], startTrackId: string): QueueState {
  const cleanList = [...playlistTracks];
  if (cleanList.length === 0) return { items: [], currentIndex: -1 };
  const idx = cleanList.findIndex((t) => t.id === startTrackId);
  return {
    items: cleanList,
    currentIndex: idx >= 0 ? idx : 0,
  };
}

export const INFINITE_QUEUE_MIN_REMAINING = 2;
export const INFINITE_QUEUE_BATCH_SIZE = 10;

/**
 * Strict guard: Auto-Radio may ONLY auto-populate when playing a single track from Home/Search,
 * NEVER while inside a Playlist, Offline Deck, or Album.
 */
export function shouldAutoPopulateSmartQueue(params: {
  isPlaylistContext: boolean;
  queueLength: number;
  autoRadioEnabled: boolean;
}): boolean {
  if (params.isPlaylistContext) return false;
  if (!params.autoRadioEnabled) return false;
  return params.queueLength <= 1;
}

/**
 * Infinite auto-queue trigger: returns true whenever remaining upcoming tracks <= minRemaining (default 2)
 * outside a Playlist/Offline Deck context, so 8-10 more personalized tracks are appended continuously.
 */
export function shouldAppendInfiniteSmartQueue(params: {
  isPlaylistContext: boolean;
  queueLength: number;
  currentIndex: number;
  autoRadioEnabled: boolean;
  minRemaining?: number;
}): boolean {
  if (params.isPlaylistContext) return false;
  if (!params.autoRadioEnabled) return false;
  if (params.queueLength <= 0) return false;
  const safeIndex = Math.max(0, Math.min(params.currentIndex, params.queueLength - 1));
  const remaining = Math.max(0, params.queueLength - 1 - safeIndex);
  const threshold = params.minRemaining ?? INFINITE_QUEUE_MIN_REMAINING;
  return remaining <= threshold;
}

/**
 * Appends a batch of unique Smart Queue tracks to the end of the queue without disturbing
 * the currently playing track or any upcoming queued items.
 */
export function appendSmartQueueTracks(
  state: QueueState,
  additions: Track[],
  recentHistoryIds: Iterable<string> = [],
  recentHistoryTitles: Iterable<string> = []
): QueueState {
  if (additions.length === 0) return state;

  const seenIds = new Set<string>(state.items.map((t) => t.id));
  for (const id of recentHistoryIds) seenIds.add(id);

  const seenTitles = new Set<string>();
  for (const tr of state.items) {
    const k = extractCoreSongTitleKey(tr.title, tr.artist);
    if (k.length >= 4) seenTitles.add(k);
  }
  for (const title of recentHistoryTitles) {
    const k = extractCoreSongTitleKey(title, '');
    if (k.length >= 4) seenTitles.add(k);
  }

  const uniqueAdditions: Track[] = [];
  for (const tr of additions) {
    if (!tr || seenIds.has(tr.id)) continue;
    if (isTrackDisallowedBySafetyOrBlocker(tr)) continue;
    if (!isAutoQueueDurationValid(tr)) continue;
    const key = extractCoreSongTitleKey(tr.title, tr.artist);
    if (hasCoreSongMatch(key, seenTitles)) continue;
    seenIds.add(tr.id);
    if (key.length >= 4) seenTitles.add(key);
    uniqueAdditions.push(tr);
  }

  if (uniqueAdditions.length === 0) return state;

  return {
    items: [...state.items, ...uniqueAdditions],
    currentIndex: state.currentIndex,
  };
}

/**
 * Replaces all upcoming tracks (after currentIndex) with a fresh Smart Queue list,
 * preserving the currently playing track and any already-played history before it.
 */
export function replaceUpcomingQueue(state: QueueState, upcoming: Track[]): QueueState {
  if (state.currentIndex < 0 || state.currentIndex >= state.items.length) {
    return { items: upcoming, currentIndex: upcoming.length > 0 ? 0 : -1 };
  }
  const kept = state.items.slice(0, state.currentIndex + 1);
  const keptIds = new Set(kept.map((t) => t.id));
  const keptTitles = new Set(
    kept.map((t) => extractCoreSongTitleKey(t.title, t.artist)).filter((k) => k.length >= 4)
  );
  const filteredUpcoming: Track[] = [];
  for (const tr of upcoming) {
    const key = extractCoreSongTitleKey(tr.title, tr.artist);
    if (keptIds.has(tr.id)) continue;
    if (isTrackDisallowedBySafetyOrBlocker(tr)) continue;
    if (hasCoreSongMatch(key, keptTitles)) continue;
    keptIds.add(tr.id);
    if (key.length >= 4) keptTitles.add(key);
    filteredUpcoming.push(tr);
  }
  return {
    items: [...kept, ...filteredUpcoming],
    currentIndex: state.currentIndex,
  };
}

/**
 * Removes duplicate track IDs and duplicate canonical song titles (covers/remixes of the same title)
 * while always preserving the currently playing track.
 */
export function deduplicateQueue(state: QueueState): { next: QueueState; removedCount: number } {
  const currentTrack =
    state.currentIndex >= 0 && state.currentIndex < state.items.length
      ? state.items[state.currentIndex]
      : null;

  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  if (currentTrack) {
    seenIds.add(currentTrack.id);
    const ck = extractCoreSongTitleKey(currentTrack.title, currentTrack.artist);
    if (ck.length >= 4) seenKeys.add(ck);
  }

  const nextItems: Track[] = [];
  let nextCurrentIndex = -1;

  state.items.forEach((tr, idx) => {
    if (idx === state.currentIndex) {
      nextCurrentIndex = nextItems.length;
      nextItems.push(tr);
      return;
    }
    const key = extractCoreSongTitleKey(tr.title, tr.artist);
    if (seenIds.has(tr.id) || hasCoreSongMatch(key, seenKeys)) {
      return;
    }
    seenIds.add(tr.id);
    if (key.length >= 4) seenKeys.add(key);
    nextItems.push(tr);
  });

  return {
    next: { items: nextItems, currentIndex: nextCurrentIndex },
    removedCount: state.items.length - nextItems.length,
  };
}

/**
 * Builds a clean, anti-duplicate queue from voice/mood/curhat search results:
 * filters out blocked tracks, compilations (>10m), unsolicited DJ/remix/covers,
 * and lyric re-upload duplicates while prioritizing the official artist version at #1.
 */
export function buildVoiceDeduplicatedQueue(
  tracks: Track[],
  options: { query?: string; maxResults?: number; maxDurationSec?: number } = {}
): Track[] {
  const cleaned = deduplicateVoiceSearchResults(
    tracks.map((t) => ({
      ...t,
      channel: t.channelName || t.artist,
      durationSec: t.duration,
    })),
    {
      query: options.query || '',
      maxResults: options.maxResults ?? 6,
      maxDurationSec: options.maxDurationSec ?? 600,
      isBlocked: (tr) => isTrackDisallowedBySafetyOrBlocker(tr as Track),
    }
  );
  return cleaned as Track[];
}

export function resolveTrackByMediaId(
  items: Track[],
  mediaId: string | null | undefined
): { index: number; track: Track | null } {
  if (!mediaId) return { index: -1, track: null };
  const idx = items.findIndex((t) => t.id === mediaId);
  if (idx < 0) return { index: -1, track: null };
  return { index: idx, track: items[idx] };
}

export const QUEUE_PRERESOLVE_WINDOW_SEC = 15;

/**
 * Returns true when playback enters the final 15 seconds of the active track so the
 * next queued track can be pre-resolved for instant gapless transition.
 */
export function shouldPreResolveNextTrack(params: {
  currentTimeSec: number;
  durationSec: number;
  isPlaying: boolean;
  nextTrackId: string | null | undefined;
  alreadyPreResolvedId?: string | null;
}): boolean {
  if (!params.isPlaying || !params.nextTrackId) return false;
  if (params.alreadyPreResolvedId && params.alreadyPreResolvedId === params.nextTrackId) {
    return false;
  }
  if (!Number.isFinite(params.durationSec) || params.durationSec <= 20) return false;
  if (!Number.isFinite(params.currentTimeSec) || params.currentTimeSec < 0) return false;
  const remainingSec = params.durationSec - params.currentTimeSec;
  return remainingSec > 0 && remainingSec <= QUEUE_PRERESOLVE_WINDOW_SEC;
}

/**
 * Deduplicates candidate auto-queued tracks against persisted listen history IDs & titles.
 */
export function filterQueueAgainstListenHistory(
  candidates: Track[],
  playedHistoryIds: Iterable<string>,
  playedTitles: Iterable<string> = []
): Track[] {
  const seenIds = new Set<string>(playedHistoryIds);
  const seenKeys = new Set<string>();
  for (const t of playedTitles) {
    const k = extractCoreSongTitleKey(t, '');
    if (k.length >= 4) seenKeys.add(k);
  }
  const result: Track[] = [];
  for (const tr of candidates) {
    if (seenIds.has(tr.id)) continue;
    if (isTrackDisallowedBySafetyOrBlocker(tr)) continue;
    const key = extractCoreSongTitleKey(tr.title, tr.artist);
    if (hasCoreSongMatch(key, seenKeys)) continue;
    seenIds.add(tr.id);
    if (key.length >= 4) seenKeys.add(key);
    result.push(tr);
  }
  return result;
}

/**
 * Removes all blocked tracks (and their auto-detected duplicates) from a queue state,
 * returning whether the currently active track was blocked and the safe next index.
 */
export function purgeBlockedTracksFromQueue(state: QueueState): {
  next: QueueState;
  removedCount: number;
  currentWasBlocked: boolean;
} {
  const currentTrack =
    state.currentIndex >= 0 && state.currentIndex < state.items.length
      ? state.items[state.currentIndex]
      : null;
  const currentWasBlocked = Boolean(currentTrack && isTrackBlocked(currentTrack, { recordDuplicateHit: false }));

  const nextItems: Track[] = [];
  let nextCurrentIndex = -1;

  state.items.forEach((tr, idx) => {
    if (isTrackBlocked(tr)) return;
    if (idx === state.currentIndex) {
      nextCurrentIndex = nextItems.length;
    }
    nextItems.push(tr);
  });

  if (nextCurrentIndex < 0 && nextItems.length > 0) {
    nextCurrentIndex = Math.min(Math.max(0, state.currentIndex), nextItems.length - 1);
  }

  return {
    next: { items: nextItems, currentIndex: nextCurrentIndex },
    removedCount: state.items.length - nextItems.length,
    currentWasBlocked,
  };
}

/**
 * Finds the next playable (non-blocked) track index when stepping forward or backward in queue.
 */
export function resolveNextPlayableQueueIndex(
  items: readonly Track[],
  currentIndex: number,
  options: { direction?: 1 | -1; repeatAll?: boolean } = {}
): number {
  if (items.length === 0) return -1;
  const dir = options.direction ?? 1;
  const start = currentIndex + dir;
  const direct = findNextUnblockedIndex(items, start, dir);
  if (direct >= 0) return direct;
  if (options.repeatAll) {
    return findNextUnblockedIndex(items, dir === 1 ? 0 : items.length - 1, dir);
  }
  return -1;
}

export function checkQueueParity(
  jsIds: string[],
  nativeIds: string[],
  jsCurrentId: string | null,
  nativeCurrentId: string | null
): QueueParityReport {
  const nativeSet = new Set(nativeIds);
  const jsSet = new Set(jsIds);

  const missingInNative = jsIds.filter((id) => !nativeSet.has(id));
  const extraInNative = nativeIds.filter((id) => !jsSet.has(id));
  const orderMismatch =
    jsIds.length === nativeIds.length &&
    jsIds.some((id, idx) => nativeIds[idx] !== id);
  const currentMismatch =
    Boolean(jsCurrentId || nativeCurrentId) && jsCurrentId !== nativeCurrentId;

  const inSync =
    missingInNative.length === 0 &&
    extraInNative.length === 0 &&
    !orderMismatch &&
    !currentMismatch;

  return {
    inSync,
    missingInNative,
    extraInNative,
    orderMismatch,
    currentMismatch,
  };
}
