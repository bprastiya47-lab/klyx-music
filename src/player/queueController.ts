import type { Track } from '../types/music';
import { canonicalTitleKey, normalizeTrackMetadata } from '../utils/musicPsychology';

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
    const k = normalizeTrackMetadata(tr.title, tr.artist).canonicalKey || canonicalTitleKey(tr.title);
    if (k.length >= 4) seenTitles.add(k);
  }
  for (const title of recentHistoryTitles) {
    const k = normalizeTrackMetadata(title, '').canonicalKey || canonicalTitleKey(title);
    if (k.length >= 4) seenTitles.add(k);
  }

  const uniqueAdditions: Track[] = [];
  for (const tr of additions) {
    if (!tr || seenIds.has(tr.id)) continue;
    const key = normalizeTrackMetadata(tr.title, tr.artist).canonicalKey || canonicalTitleKey(tr.title);
    if (key.length >= 4 && seenTitles.has(key)) continue;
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
    kept.map((t) => normalizeTrackMetadata(t.title, t.artist).canonicalKey).filter(Boolean)
  );
  const filteredUpcoming: Track[] = [];
  for (const tr of upcoming) {
    const key = normalizeTrackMetadata(tr.title, tr.artist).canonicalKey || canonicalTitleKey(tr.title);
    if (keptIds.has(tr.id)) continue;
    if (key.length >= 4 && keptTitles.has(key)) continue;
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
    const ck = normalizeTrackMetadata(currentTrack.title, currentTrack.artist).canonicalKey;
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
    const key = normalizeTrackMetadata(tr.title, tr.artist).canonicalKey || canonicalTitleKey(tr.title);
    if (seenIds.has(tr.id) || (key.length >= 4 && seenKeys.has(key))) {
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
    const k = normalizeTrackMetadata(t, '').canonicalKey || canonicalTitleKey(t);
    if (k.length >= 4) seenKeys.add(k);
  }
  const result: Track[] = [];
  for (const tr of candidates) {
    if (seenIds.has(tr.id)) continue;
    const key = normalizeTrackMetadata(tr.title, tr.artist).canonicalKey || canonicalTitleKey(tr.title);
    if (key.length >= 4 && seenKeys.has(key)) continue;
    seenIds.add(tr.id);
    if (key.length >= 4) seenKeys.add(key);
    result.push(tr);
  }
  return result;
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
