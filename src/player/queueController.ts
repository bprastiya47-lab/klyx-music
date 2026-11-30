import type { Track } from '../types/music';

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

export function resolveTrackByMediaId(
  items: Track[],
  mediaId: string | null | undefined
): { index: number; track: Track | null } {
  if (!mediaId) return { index: -1, track: null };
  const idx = items.findIndex((t) => t.id === mediaId);
  if (idx < 0) return { index: -1, track: null };
  return { index: idx, track: items[idx] };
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
