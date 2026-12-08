import { Capacitor, registerPlugin } from '@capacitor/core';
import type { CustomPlaylist, Track } from '../../../types/music';
import { safeJsonParse } from '../../../services/secureBackup';
import { readSafeStorage, removeSafeStorage, writeSafeStorage } from './safeStorage';

/**
 * KLYX v9 Core — User Ergonomics Engine (Features 7, 8, 9, 10):
 * - Feature 7: Crash Auto-Recovery (atomic playback position & queue checkpoint + automatic restore)
 * - Feature 8: Enhanced Command Palette (`Ctrl+K`) fuzzy multi-token scoring + recent actions + prefix filters
 * - Feature 9: 5-Second Undo Toast controller + 7-Day Playlist Trash Bin
 * - Feature 10: Cross-Platform Haptic Feedback Engine (Android/iOS Capacitor Haptics + Web Vibration API)
 */

// ============================================================================
// FEATURE 7: CRASH AUTO-RECOVERY (TRACK POSITION & QUEUE)
// ============================================================================

const CRASH_RECOVERY_STORAGE_KEY = 'takt_crash_recovery_v9';
const CRASH_RECOVERY_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface CrashRecoverySnapshot {
  currentTrack: Track;
  queue: Track[];
  queueIndex: number;
  positionSec: number;
  wasPlaying: boolean;
  cleanExit: boolean;
  savedAt: number;
}

export function saveCrashRecoverySnapshot(input: {
  currentTrack: Track | null;
  queue: Track[];
  queueIndex: number;
  positionSec: number;
  wasPlaying: boolean;
  cleanExit?: boolean;
}): void {
  if (!input.currentTrack) return;
  try {
    const boundedQueue = input.queue.slice(0, 80);
    const snapshot: CrashRecoverySnapshot = {
      currentTrack: input.currentTrack,
      queue: boundedQueue.length > 0 ? boundedQueue : [input.currentTrack],
      queueIndex: Math.max(0, Math.min(boundedQueue.length - 1, input.queueIndex)),
      positionSec: Math.max(0, Math.floor(input.positionSec || 0)),
      wasPlaying: Boolean(input.wasPlaying),
      cleanExit: Boolean(input.cleanExit),
      savedAt: Date.now(),
    };
    writeSafeStorage(CRASH_RECOVERY_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Non-fatal storage quota error
  }
}

export function markCleanSessionExit(): void {
  try {
    const raw = readSafeStorage(CRASH_RECOVERY_STORAGE_KEY);
    if (!raw) return;
    const parsed = safeJsonParse<CrashRecoverySnapshot>(raw);
    if (parsed && parsed.currentTrack) {
      writeSafeStorage(
        CRASH_RECOVERY_STORAGE_KEY,
        JSON.stringify({ ...parsed, cleanExit: true, savedAt: Date.now() })
      );
    }
  } catch {
    // Ignore
  }
}

export function loadCrashRecoverySnapshot(nowMs = Date.now()): CrashRecoverySnapshot | null {
  try {
    const raw = readSafeStorage(CRASH_RECOVERY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = safeJsonParse<CrashRecoverySnapshot>(raw);
    if (!parsed || !parsed.currentTrack || typeof parsed.currentTrack.id !== 'string') {
      return null;
    }
    if (nowMs - (parsed.savedAt || 0) > CRASH_RECOVERY_MAX_AGE_MS) {
      removeSafeStorage(CRASH_RECOVERY_STORAGE_KEY);
      return null;
    }
    return {
      ...parsed,
      queue: Array.isArray(parsed.queue) && parsed.queue.length > 0 ? parsed.queue : [parsed.currentTrack],
      queueIndex: Math.max(0, parsed.queueIndex || 0),
      positionSec: Math.max(0, parsed.positionSec || 0),
    };
  } catch {
    return null;
  }
}

export function clearCrashRecoverySnapshot(): void {
  try {
    removeSafeStorage(CRASH_RECOVERY_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

// ============================================================================
// FEATURE 8: COMMAND PALETTE (Ctrl+K) FUZZY SCORER & RECENT COMMAND MEMORY
// ============================================================================

const RECENT_COMMANDS_STORAGE_KEY = 'takt_recent_commands_v9';

export type CommandPrefixFilter = 'all' | 'commands' | 'tracks' | 'settings';

export function parseCommandPaletteQuery(rawQuery: string): {
  mode: CommandPrefixFilter;
  cleanQuery: string;
} {
  const trimmed = rawQuery.trim();
  if (trimmed.startsWith('>')) {
    return { mode: 'commands', cleanQuery: trimmed.slice(1).trim() };
  }
  if (trimmed.startsWith('@') || trimmed.startsWith('♪')) {
    return { mode: 'tracks', cleanQuery: trimmed.slice(1).trim() };
  }
  if (trimmed.startsWith('#')) {
    return { mode: 'settings', cleanQuery: trimmed.slice(1).trim() };
  }
  return { mode: 'all', cleanQuery: trimmed };
}

export function scoreFuzzyCommandMatch(
  query: string,
  targetFields: readonly string[],
  isRecent = false
): number {
  const q = query.trim().toLowerCase();
  if (!q) return isRecent ? 100 : 50;

  const haystack = targetFields.join(' ').toLowerCase();
  const primary = (targetFields[0] || '').toLowerCase();

  let score = 0;
  if (primary === q) score += 200;
  else if (primary.startsWith(q)) score += 140;
  else if (primary.includes(q)) score += 95;

  const tokens = q.split(/\s+/).filter(Boolean);
  let matchedTokens = 0;
  for (const tok of tokens) {
    if (haystack.includes(tok)) {
      matchedTokens += 1;
      score += primary.includes(tok) ? 35 : 20;
    }
  }
  if (matchedTokens < tokens.length) {
    // Subsequence character match fallback
    let qi = 0;
    for (let i = 0; i < primary.length && qi < q.length; i++) {
      if (primary[i] === q[qi]) qi++;
    }
    if (qi === q.length) {
      score += 40;
    } else {
      return 0;
    }
  }
  if (isRecent) score += 25;
  return score;
}

export function recordRecentCommandId(actionId: string): string[] {
  const existing = loadRecentCommandIds();
  const next = [actionId, ...existing.filter((id) => id !== actionId)].slice(0, 6);
  try {
    writeSafeStorage(RECENT_COMMANDS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function loadRecentCommandIds(): string[] {
  try {
    const raw = readSafeStorage(RECENT_COMMANDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = safeJsonParse<string[]>(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

// ============================================================================
// FEATURE 9: 7-DAY PLAYLIST TRASH BIN + 5-SECOND UNDO TOAST HELPER
// ============================================================================

const PLAYLIST_TRASH_STORAGE_KEY = 'takt_playlist_trash_v9';
export const PLAYLIST_TRASH_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const UNDO_TOAST_DURATION_MS = 5000; // 5 seconds

export interface TrashedPlaylistEntry {
  playlist: CustomPlaylist;
  deletedAt: number;
  expiresAt: number;
}

export function loadTrashedPlaylists(nowMs = Date.now()): TrashedPlaylistEntry[] {
  try {
    const raw = readSafeStorage(PLAYLIST_TRASH_STORAGE_KEY);
    if (!raw) return [];
    const parsed = safeJsonParse<TrashedPlaylistEntry[]>(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(
      (entry) =>
        entry &&
        entry.playlist &&
        typeof entry.playlist.id === 'string' &&
        typeof entry.expiresAt === 'number' &&
        entry.expiresAt > nowMs
    );
    if (valid.length !== parsed.length) {
      writeSafeStorage(PLAYLIST_TRASH_STORAGE_KEY, JSON.stringify(valid));
    }
    return valid;
  } catch {
    return [];
  }
}

export function movePlaylistToTrash(
  playlist: CustomPlaylist,
  nowMs = Date.now()
): TrashedPlaylistEntry[] {
  const existing = loadTrashedPlaylists(nowMs).filter((e) => e.playlist.id !== playlist.id);
  const entry: TrashedPlaylistEntry = {
    playlist,
    deletedAt: nowMs,
    expiresAt: nowMs + PLAYLIST_TRASH_TTL_MS,
  };
  const next = [entry, ...existing].slice(0, 40);
  try {
    writeSafeStorage(PLAYLIST_TRASH_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Non-fatal
  }
  return next;
}

export function restorePlaylistFromTrash(
  playlistId: string,
  nowMs = Date.now()
): { restored: CustomPlaylist | null; remaining: TrashedPlaylistEntry[] } {
  const existing = loadTrashedPlaylists(nowMs);
  const target = existing.find((e) => e.playlist.id === playlistId) || null;
  const remaining = existing.filter((e) => e.playlist.id !== playlistId);
  try {
    writeSafeStorage(PLAYLIST_TRASH_STORAGE_KEY, JSON.stringify(remaining));
  } catch {
    // Non-fatal
  }
  return { restored: target ? target.playlist : null, remaining };
}

export function permanentlyDeleteTrashedPlaylist(
  playlistId: string,
  nowMs = Date.now()
): TrashedPlaylistEntry[] {
  const remaining = loadTrashedPlaylists(nowMs).filter((e) => e.playlist.id !== playlistId);
  try {
    writeSafeStorage(PLAYLIST_TRASH_STORAGE_KEY, JSON.stringify(remaining));
  } catch {
    // Non-fatal
  }
  return remaining;
}

export function formatTrashRemainingDays(expiresAt: number, nowMs = Date.now()): string {
  const diffMs = Math.max(0, expiresAt - nowMs);
  const days = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  return `${Math.max(1, days)} hari tersisa`;
}

// ============================================================================
// FEATURE 10: CROSS-PLATFORM HAPTIC FEEDBACK ENGINE (ANDROID / iOS / WEB)
// ============================================================================

export type HapticPatternId =
  | 'tap'
  | 'light'
  | 'medium'
  | 'heavy'
  | 'success'
  | 'warning'
  | 'beat';

interface NativeHapticsPluginLike {
  impact?: (options: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<void>;
  notification?: (options: { type: 'SUCCESS' | 'WARNING' | 'ERROR' }) => Promise<void>;
  selectionChanged?: () => Promise<void>;
}

const NativeHaptics = registerPlugin<NativeHapticsPluginLike>('Haptics');

const WEB_VIBRATION_PATTERNS: Record<HapticPatternId, number | number[]> = {
  tap: 6,
  light: 10,
  medium: 18,
  heavy: 28,
  success: [10, 26, 14],
  warning: [22, 36, 22],
  beat: 12,
};

export async function triggerHapticPattern(
  pattern: HapticPatternId = 'tap',
  options?: { enabled?: boolean }
): Promise<boolean> {
  if (options?.enabled === false) return false;
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return false;
  }

  // 1. Native Android / iOS Capacitor Haptics bridge
  if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Haptics')) {
    try {
      if (pattern === 'success') {
        await NativeHaptics.notification?.({ type: 'SUCCESS' });
        return true;
      }
      if (pattern === 'warning') {
        await NativeHaptics.notification?.({ type: 'WARNING' });
        return true;
      }
      if (pattern === 'tap') {
        if (NativeHaptics.selectionChanged) {
          await NativeHaptics.selectionChanged();
        } else {
          await NativeHaptics.impact?.({ style: 'LIGHT' });
        }
        return true;
      }
      const style = pattern === 'heavy' ? 'HEAVY' : pattern === 'medium' ? 'MEDIUM' : 'LIGHT';
      await NativeHaptics.impact?.({ style });
      return true;
    } catch {
      // Fall through to Web Vibration API
    }
  }

  // 2. Web / Android Chrome Vibration API
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      return navigator.vibrate(WEB_VIBRATION_PATTERNS[pattern] ?? 8);
    } catch {
      return false;
    }
  }

  return false;
}
