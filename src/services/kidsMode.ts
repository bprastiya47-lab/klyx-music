/**
 * TAKT Mode Anak (Kids Mode) & App Lock PIN Security (PBKDF2-SHA256 + random salt).
 * Honest limitation: client-side heuristic filtering cannot catch 100% of third-party uploads;
 * for strictest safety, enable "Hanya Playlist Disetujui Orang Tua".
 */
import { readSafeStorage } from '../utils/safeStorage';
import { isTrackBlocked } from '../features/v10/songBlocker/blockerEngine';
import type { Track } from '../types/music';

export interface KidsModeConfig {
  enabled: boolean;
  pinHash?: string;
  pinSalt?: string;
  dailyLimitMinutes: number;
  approvedPlaylistOnly: boolean;
  approvedPlaylistIds: string[];
  usedTodayMinutes: number;
  lastUsageDay: string;
}

const STORAGE_KEY = 'takt_kids_mode_v1';
const PIN_PBKDF2_ITERATIONS = 150_000;

const EXPLICIT_HEURISTIC_PATTERN =
  /\b(explicit|nsfw|18\+|dirty version|uncensored|parental advisory)\b/i;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hashKidsPin(
  pin: string,
  existingSaltHex?: string
): Promise<{ hash: string; salt: string }> {
  if (!/^\d{4,8}$/.test(pin)) {
    throw new Error('PIN harus terdiri dari 4 hingga 8 angka.');
  }
  const salt = existingSaltHex ? fromHex(existingSaltHex) : crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations: PIN_PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return { hash: toHex(new Uint8Array(bits)), salt: toHex(salt) };
}

export async function verifyKidsPin(
  pin: string,
  storedHash: string,
  storedSalt: string
): Promise<boolean> {
  if (!/^\d{4,8}$/.test(pin) || !storedHash || !storedSalt) return false;
  const computed = await hashKidsPin(pin, storedSalt);
  return constantTimeEqual(computed.hash, storedHash);
}

export function isTrackAllowedInKidsMode(
  track: { id?: string; title: string; artist: string; channelName?: string; duration?: number },
  config: KidsModeConfig,
  playlistId?: string
): { allowed: boolean; reason?: string } {
  if (!config.enabled) return { allowed: true };
  if (config.dailyLimitMinutes > 0 && config.usedTodayMinutes >= config.dailyLimitMinutes) {
    return { allowed: false, reason: 'Batas waktu dengar harian Mode Anak telah tercapai.' };
  }
  if (config.approvedPlaylistOnly) {
    if (!playlistId || !config.approvedPlaylistIds.includes(playlistId)) {
      return { allowed: false, reason: 'Mode Anak hanya mengizinkan playlist yang disetujui orang tua.' };
    }
  }
  // Enforce blockerEngine rules (keywords, channels, snooze 30d, blocked artists/tracks, extreme durations)
  const candidateTrack: Track = {
    id: track.id || `kids-check:${track.title}:${track.artist}`,
    title: track.title,
    artist: track.artist,
    channelName: track.channelName,
    duration: typeof track.duration === 'number' ? track.duration : 0,
    genre: '',
    artworkUrl: '',
    streamUrl: '',
    source: 'youtube',
  };
  if (isTrackBlocked(candidateTrack, { recordDuplicateHit: false })) {
    return { allowed: false, reason: 'Lagu disaring oleh aturan blokir aktif pada Mode Anak.' };
  }
  const combined = `${track.title} ${track.artist} ${track.channelName || ''}`;
  if (EXPLICIT_HEURISTIC_PATTERN.test(combined)) {
    return { allowed: false, reason: 'Lagu disaring oleh filter konten Mode Anak.' };
  }
  return { allowed: true };
}

export function loadKidsModeConfig(): KidsModeConfig {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const raw = readSafeStorage(STORAGE_KEY);
    if (!raw) {
      return {
        enabled: false,
        dailyLimitMinutes: 60,
        approvedPlaylistOnly: false,
        approvedPlaylistIds: [],
        usedTodayMinutes: 0,
        lastUsageDay: today,
      };
    }
    const parsed = JSON.parse(raw) as Partial<KidsModeConfig>;
    const sameDay = parsed.lastUsageDay === today;
    return {
      enabled: Boolean(parsed.enabled),
      pinHash: parsed.pinHash,
      pinSalt: parsed.pinSalt,
      dailyLimitMinutes: Math.max(0, Math.min(480, Number(parsed.dailyLimitMinutes) || 60)),
      approvedPlaylistOnly: Boolean(parsed.approvedPlaylistOnly),
      approvedPlaylistIds: Array.isArray(parsed.approvedPlaylistIds) ? parsed.approvedPlaylistIds : [],
      usedTodayMinutes: sameDay ? Math.max(0, Number(parsed.usedTodayMinutes) || 0) : 0,
      lastUsageDay: today,
    };
  } catch {
    return {
      enabled: false,
      dailyLimitMinutes: 60,
      approvedPlaylistOnly: false,
      approvedPlaylistIds: [],
      usedTodayMinutes: 0,
      lastUsageDay: today,
    };
  }
}
