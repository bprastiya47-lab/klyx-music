import type { Track } from '../types/music';
import { sanitizeMetadataText } from './security/mediaFileGuard';

/**
 * TAKT v5.0 Signature — Time Capsule Engine.
 * Locks a song + personal note until a chosen future unlock date with countdown & celebration reveal.
 */

export interface MusicTimeCapsule {
  id: string;
  recipient: string; // 'Diri Sendiri' or '@username'
  track: {
    id: string;
    videoId?: string;
    title: string;
    artist: string;
    duration: number;
    artworkUrl: string | null;
  };
  note: string;
  createdAtMs: number;
  unlockAtMs: number;
  openedAtMs?: number;
}

const CAPSULE_STORAGE_KEY = 'takt_time_capsules_v1';
let memoryCapsules: MusicTimeCapsule[] = [];

export function loadTimeCapsules(): MusicTimeCapsule[] {
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
      return [...memoryCapsules];
    }
    const raw = localStorage.getItem(CAPSULE_STORAGE_KEY);
    if (!raw) return [...memoryCapsules];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as MusicTimeCapsule[]) : [];
  } catch {
    return [...memoryCapsules];
  }
}

function saveTimeCapsules(list: MusicTimeCapsule[]): void {
  memoryCapsules = list;
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(CAPSULE_STORAGE_KEY, JSON.stringify(list));
    }
  } catch {
    // Ignore quota errors
  }
}

export function createTimeCapsule(params: {
  track: Track;
  note: string;
  recipient?: string;
  unlockAtMs: number;
}): MusicTimeCapsule {
  const created: MusicTimeCapsule = {
    id: `cap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    recipient: sanitizeMetadataText(params.recipient || 'Diri Sendiri', 40) || 'Diri Sendiri',
    track: {
      id: params.track.id,
      videoId: params.track.videoId,
      title: sanitizeMetadataText(params.track.title, 120),
      artist: sanitizeMetadataText(params.track.artist, 100),
      duration: params.track.duration || 180,
      artworkUrl: params.track.artworkUrl,
    },
    note: sanitizeMetadataText(params.note, 400),
    createdAtMs: Date.now(),
    unlockAtMs: Math.max(Date.now(), params.unlockAtMs),
  };
  const next = [created, ...loadTimeCapsules()].slice(0, 100);
  saveTimeCapsules(next);
  return created;
}

export function isTimeCapsuleUnlocked(capsule: MusicTimeCapsule, nowMs = Date.now()): boolean {
  return nowMs >= capsule.unlockAtMs;
}

export function formatCapsuleCountdown(unlockAtMs: number, nowMs = Date.now()): string {
  const diff = unlockAtMs - nowMs;
  if (diff <= 0) return 'Siap Dibuka!';
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  if (days > 0) return `${days} hari ${hours} jam lagi`;
  const mins = Math.max(1, Math.floor((diff % 3_600_000) / 60_000));
  return `${hours} jam ${mins} menit lagi`;
}

export function markTimeCapsuleOpened(id: string): MusicTimeCapsule[] {
  const next = loadTimeCapsules().map((c) =>
    c.id === id ? { ...c, openedAtMs: Date.now() } : c
  );
  saveTimeCapsules(next);
  return next;
}

export function deleteTimeCapsule(id: string): MusicTimeCapsule[] {
  const next = loadTimeCapsules().filter((c) => c.id !== id);
  saveTimeCapsules(next);
  return next;
}
