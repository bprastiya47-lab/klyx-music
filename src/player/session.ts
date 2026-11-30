import type { Track } from '../types/music';
import type { RepeatMode } from './engine/types';

export const PLAYBACK_SESSION_STORAGE_KEY = 'takt_playback_session_v3';

export interface PersistedPlaybackSession {
  version: 3;
  queue: Track[];
  currentIndex: number;
  positionSec: number;
  repeatMode: RepeatMode;
  shuffle: boolean;
  savedAt: number;
}

export interface RestoredPlaybackSession extends PersistedPlaybackSession {
  /** Always false on restore so the app never auto-plays unexpectedly on startup. */
  shouldAutoPlay: false;
}

export function serializePlaybackSession(
  input: Omit<PersistedPlaybackSession, 'version' | 'savedAt'>
): string {
  const safeQueue = Array.isArray(input.queue) ? input.queue.slice(0, 200) : [];
  const safeIndex =
    safeQueue.length === 0
      ? -1
      : Math.max(0, Math.min(Math.floor(input.currentIndex), safeQueue.length - 1));
  const safePos =
    typeof input.positionSec === 'number' && Number.isFinite(input.positionSec) && input.positionSec > 0
      ? Math.round(input.positionSec * 10) / 10
      : 0;
  const payload: PersistedPlaybackSession = {
    version: 3,
    queue: safeQueue,
    currentIndex: safeIndex,
    positionSec: safePos,
    repeatMode: input.repeatMode === 'one' || input.repeatMode === 'all' ? input.repeatMode : 'off',
    shuffle: Boolean(input.shuffle),
    savedAt: Date.now(),
  };
  return JSON.stringify(payload);
}

export function deserializePlaybackSession(raw: string | null): RestoredPlaybackSession | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedPlaybackSession>;
    if (!parsed || parsed.version !== 3 || !Array.isArray(parsed.queue) || parsed.queue.length === 0) {
      return null;
    }
    const validQueue = parsed.queue.filter(
      (t): t is Track => Boolean(t && typeof t.id === 'string' && typeof t.title === 'string')
    );
    if (validQueue.length === 0) return null;

    const idx =
      typeof parsed.currentIndex === 'number' && Number.isInteger(parsed.currentIndex)
        ? Math.max(0, Math.min(parsed.currentIndex, validQueue.length - 1))
        : 0;
    const pos =
      typeof parsed.positionSec === 'number' && Number.isFinite(parsed.positionSec) && parsed.positionSec >= 0
        ? parsed.positionSec
        : 0;

    return {
      version: 3,
      queue: validQueue,
      currentIndex: idx,
      positionSec: pos,
      repeatMode: parsed.repeatMode === 'one' || parsed.repeatMode === 'all' ? parsed.repeatMode : 'off',
      shuffle: Boolean(parsed.shuffle),
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
      shouldAutoPlay: false,
    };
  } catch {
    // Corrupted localStorage entry: treat as no saved session
    return null;
  }
}

export function savePlaybackSession(
  input: Omit<PersistedPlaybackSession, 'version' | 'savedAt'>
): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (!input.queue || input.queue.length === 0) {
      localStorage.removeItem(PLAYBACK_SESSION_STORAGE_KEY);
      return;
    }
    localStorage.setItem(PLAYBACK_SESSION_STORAGE_KEY, serializePlaybackSession(input));
  } catch {
    // QuotaExceededError or private mode storage restriction is non-fatal
  }
}

export function loadPlaybackSession(): RestoredPlaybackSession | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return deserializePlaybackSession(localStorage.getItem(PLAYBACK_SESSION_STORAGE_KEY));
  } catch {
    // Storage access blocked is non-fatal
    return null;
  }
}
