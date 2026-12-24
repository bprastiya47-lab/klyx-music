import { useSyncExternalStore } from 'react';

export interface PlaybackClockSnapshot {
  currentTime: number;
  duration: number;
  trackId: string | null;
  updatedAt: number;
}

type Listener = () => void;

let snapshot: PlaybackClockSnapshot = {
  currentTime: 0,
  duration: 0,
  trackId: null,
  updatedAt: 0,
};

const listeners = new Set<Listener>();

function emit(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore individual subscriber errors
    }
  });
}

/**
 * External high-frequency playback clock store.
 * Updating `currentTime` every ~200-250ms only re-renders seekbars, timestamps, and
 * synced lyrics subscribers—never `App.tsx`, `HomeView`, `MobileBottomNav`, or track lists.
 */
export function publishPlaybackClock(
  currentTime: number,
  duration?: number,
  trackId?: string | null
): void {
  const nextTime = Number.isFinite(currentTime) && currentTime >= 0 ? currentTime : 0;
  const nextDur =
    typeof duration === 'number' && Number.isFinite(duration) && duration >= 0
      ? duration
      : snapshot.duration;
  const nextTrackId = trackId !== undefined ? trackId : snapshot.trackId;

  if (
    Math.abs(nextTime - snapshot.currentTime) < 0.04 &&
    Math.abs(nextDur - snapshot.duration) < 0.04 &&
    nextTrackId === snapshot.trackId
  ) {
    return;
  }

  snapshot = {
    currentTime: nextTime,
    duration: nextDur,
    trackId: nextTrackId,
    updatedAt: Date.now(),
  };
  emit();
}

export function resetPlaybackClock(trackId: string | null = null, duration = 0): void {
  snapshot = {
    currentTime: 0,
    duration: Number.isFinite(duration) && duration >= 0 ? duration : 0,
    trackId,
    updatedAt: Date.now(),
  };
  emit();
}

export function getPlaybackClockSnapshot(): PlaybackClockSnapshot {
  return snapshot;
}

export function subscribePlaybackClock(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePlaybackClock(): PlaybackClockSnapshot {
  return useSyncExternalStore(
    subscribePlaybackClock,
    getPlaybackClockSnapshot,
    getPlaybackClockSnapshot
  );
}
