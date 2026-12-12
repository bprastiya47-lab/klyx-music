import { BRAND } from '../../brand/brand';
import type { ListenEvent } from '../wrappedStore';
import { readSafeStorage, removeSafeStorage, writeSafeStorage } from '../../utils/safeStorage';

/**
 * Milestone 5: Zero-Trust TAKT DM Sanitizer + Optional E2EE (S17),
 * Music Notes 24h Expiry, Streak Api (🔥) Calculator, TAKT Quiz & Music Calendar.
 */

export type StreakTier = 'flame' | 'blue-flame' | 'plasma-flame' | 'gold-crown';

export interface MutualStreak {
  pairId: string;
  currentCount: number;
  longestCount: number;
  lastInteractionDay: string; // YYYY-MM-DD (UTC)
  freezeRemaining: number; // 1 per week
  tier: StreakTier;
  atRisk: boolean;
}

export interface MusicNote {
  id: string;
  authorHandle: string;
  text: string;
  trackId?: string;
  trackTitle?: string;
  createdAtMs: number;
  expiresAtMs: number;
}

const NOTE_TTL_MS = 24 * 60 * 60 * 1000;
const ALLOWED_DM_LINK_HOSTS = new Set([
  'refourx.vercel.app',
  'klyxmusic.vercel.app',
  'takt-music.vercel.app',
  'open.spotify.com',
  'www.youtube.com',
  'youtu.be',
]);

const UNICODE_BIDI_AND_INVISIBLE_RE =
  /[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\u061C\uFEFF]/g;
const UNICODE_CONTROL_RE = /[\u0000-\u001F\u007F-\u009F]/g;

/**
 * S17: Sanitizes DM & Music Note text (plain text ONLY; strips HTML, Unicode BiDi/control/zero-width chars,
 * and blocks phishing/untrusted links).
 */
export function sanitizeDmText(raw: string, maxLen = 600): { ok: boolean; text: string; reason?: string } {
  if (typeof raw !== 'string') return { ok: false, text: '', reason: 'Pesan tidak valid.' };
  const strippedInvisible = raw.replace(UNICODE_BIDI_AND_INVISIBLE_RE, '');
  if (strippedInvisible.includes('<') || strippedInvisible.includes('>')) {
    return { ok: false, text: '', reason: `HTML tidak diizinkan dalam ${BRAND.name} DM (S17).` };
  }
  if (/javascript:|data:|vbscript:/i.test(strippedInvisible)) {
    return { ok: false, text: '', reason: 'Skema tautan berbahaya ditolak (S17).' };
  }

  // Inspect any http(s) URLs embedded in text against phishing allowlist
  const urls = strippedInvisible.match(/https?:\/\/[^\s]+/gi) || [];
  for (const u of urls) {
    try {
      const parsed = new URL(u);
      if (parsed.protocol !== 'https:' || !ALLOWED_DM_LINK_HOSTS.has(parsed.hostname.toLowerCase())) {
        return {
          ok: false,
          text: '',
          reason: `Tautan eksternal "${parsed.hostname}" diblokir oleh anti-phishing ${BRAND.name} DM (S17).`,
        };
      }
    } catch {
      return { ok: false, text: '', reason: 'Format tautan tidak valid.' };
    }
  }

  const clean = strippedInvisible
    .replace(UNICODE_CONTROL_RE, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, maxLen);
  if (!clean) return { ok: false, text: '', reason: 'Pesan kosong.' };
  return { ok: true, text: clean };
}

/**
 * Optional Web Crypto AES-GCM E2EE for DM payloads using a shared 256-bit key.
 */
export async function encryptDmPayload(plaintext: string, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const enc = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    new TextEncoder().encode(plaintext)
  );
  const combined = new Uint8Array(iv.length + enc.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(enc), iv.length);
  let bin = '';
  for (let i = 0; i < combined.length; i++) bin += String.fromCharCode(combined[i]);
  return btoa(bin);
}

export async function decryptDmPayload(b64: string, key: CryptoKey): Promise<string> {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const iv = bytes.slice(0, 12);
  const ciphertext = bytes.slice(12);
  const dec = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    ciphertext.buffer as ArrayBuffer
  );
  return new TextDecoder().decode(dec);
}

export function isMusicNoteActive(note: MusicNote, nowMs = Date.now()): boolean {
  return note.expiresAtMs > nowMs && nowMs - note.createdAtMs <= NOTE_TTL_MS;
}

export function computeStreakTier(count: number): StreakTier {
  if (count >= 100) return 'gold-crown';
  if (count >= 30) return 'plasma-flame';
  if (count >= 7) return 'blue-flame';
  return 'flame';
}

export function getStreakTierBadge(tier: StreakTier): string {
  switch (tier) {
    case 'gold-crown':
      return '👑 Api Emas';
    case 'plasma-flame':
      return '🟣 Api Plasma';
    case 'blue-flame':
      return '🔵 Api Biru';
    case 'flame':
    default:
      return '🔥 Api';
  }
}

/**
 * Updates Mutual Streak Api (🔥) on daily DM / song share / Lingkar interaction.
 * Supports 1x weekly Streak Freeze when exactly 1 calendar day is missed.
 */
export function updateMutualStreak(prev: MutualStreak, interactionDayUtc: string): MutualStreak {
  if (prev.lastInteractionDay === interactionDayUtc) {
    return { ...prev, atRisk: false };
  }
  const prevMs = Date.parse(`${prev.lastInteractionDay}T00:00:00Z`);
  const curMs = Date.parse(`${interactionDayUtc}T00:00:00Z`);
  const diffDays = Math.round((curMs - prevMs) / 86_400_000);

  let nextCount = prev.currentCount;
  let freezeRemaining = prev.freezeRemaining;

  if (diffDays === 1) {
    nextCount += 1;
  } else if (diffDays === 2 && freezeRemaining > 0) {
    // Automatically spend 1 Streak Freeze to preserve the streak!
    freezeRemaining -= 1;
    nextCount += 1;
  } else if (diffDays > 1) {
    nextCount = 1;
  }

  const longestCount = Math.max(prev.longestCount, nextCount);
  return {
    ...prev,
    currentCount: nextCount,
    longestCount,
    lastInteractionDay: interactionDayUtc,
    freezeRemaining,
    tier: computeStreakTier(nextCount),
    atRisk: false,
  };
}

export interface QuizQuestion {
  correctTrackId: string;
  correctTitle: string;
  artist: string;
  options: Array<{ trackId: string; label: string }>;
}

export function generateQuizRound(
  pool: Array<{ id: string; title: string; artist: string }>,
  rng: () => number = Math.random
): QuizQuestion | null {
  if (pool.length < 4) return null;
  const shuffled = [...pool].sort(() => rng() - 0.5);
  const picked = shuffled.slice(0, 4);
  const target = picked[0];
  const options = picked
    .map((t) => ({ trackId: t.id, label: `${t.title} — ${t.artist}` }))
    .sort(() => rng() - 0.5);

  return {
    correctTrackId: target.id,
    correctTitle: target.title,
    artist: target.artist,
    options,
  };
}

export interface MusicCalendarDay {
  date: string; // YYYY-MM-DD
  topTrackTitle: string;
  topArtist: string;
  mood: string;
  plays: number;
}

export function buildMusicCalendar(events: ListenEvent[]): MusicCalendarDay[] {
  const byDay = new Map<string, Map<string, { title: string; artist: string; mood: string; count: number }>>();
  for (const ev of events) {
    const day = new Date(ev.timestamp).toISOString().slice(0, 10);
    const dayMap = byDay.get(day) || new Map();
    const hit = dayMap.get(ev.trackId) || { title: ev.title, artist: ev.artist, mood: ev.mood || 'Tenang', count: 0 };
    hit.count += 1;
    dayMap.set(ev.trackId, hit);
    byDay.set(day, dayMap);
  }

  return [...byDay.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, map]) => {
      const top = [...map.values()].sort((a, b) => b.count - a.count)[0];
      return {
        date,
        topTrackTitle: top.title,
        topArtist: top.artist,
        mood: top.mood,
        plays: top.count,
      };
    });
}

// =============================================================================
// CUSTOM CHAT WALLPAPER & DISCORD-STYLE RICH PRESENCE HELPERS
// =============================================================================

export interface ChatWallpaperConfig {
  imageDataUrl: string | null;
  blurPx: number; // 0..24
  brightnessPct: number; // 20..100
}

const CHAT_WALLPAPER_KEY = 'takt_dm_chat_wallpaper_v1';

export const DEFAULT_CHAT_WALLPAPER: ChatWallpaperConfig = {
  imageDataUrl: null,
  blurPx: 4,
  brightnessPct: 55,
};

export function sanitizeChatWallpaper(raw: Partial<ChatWallpaperConfig> | null | undefined): ChatWallpaperConfig {
  const url =
    typeof raw?.imageDataUrl === 'string' &&
    (raw.imageDataUrl.startsWith('data:image/jpeg;base64,') ||
      raw.imageDataUrl.startsWith('data:image/png;base64,') ||
      raw.imageDataUrl.startsWith('data:image/webp;base64,')) &&
    raw.imageDataUrl.length <= 1_800_000
      ? raw.imageDataUrl
      : null;
  const blurPx = Math.max(0, Math.min(24, Math.round(Number(raw?.blurPx ?? DEFAULT_CHAT_WALLPAPER.blurPx))));
  const brightnessPct = Math.max(
    20,
    Math.min(100, Math.round(Number(raw?.brightnessPct ?? DEFAULT_CHAT_WALLPAPER.brightnessPct)))
  );
  return { imageDataUrl: url, blurPx, brightnessPct };
}

export function loadChatWallpaper(): ChatWallpaperConfig {
  try {
    const raw = readSafeStorage(CHAT_WALLPAPER_KEY);
    if (!raw) return { ...DEFAULT_CHAT_WALLPAPER };
    return sanitizeChatWallpaper(JSON.parse(raw) as Partial<ChatWallpaperConfig>);
  } catch {
    return { ...DEFAULT_CHAT_WALLPAPER };
  }
}

export function saveChatWallpaper(config: ChatWallpaperConfig): ChatWallpaperConfig {
  const clean = sanitizeChatWallpaper(config);
  if (!clean.imageDataUrl) {
    removeSafeStorage(CHAT_WALLPAPER_KEY);
  } else {
    writeSafeStorage(CHAT_WALLPAPER_KEY, JSON.stringify(clean));
  }
  return clean;
}

/**
 * Formats Discord-style Rich Presence listening label:
 * `"Sedang mendengarkan [Judul Lagu] • 01:24"`
 */
export function formatRichPresenceLabel(
  trackTitle: string | null | undefined,
  positionSec = 0,
  isPlaying = true
): string | null {
  if (isIncognitoListeningEnabled()) return null;
  const title = (trackTitle || '').trim();
  if (!title) return null;
  const safeSec = Math.max(0, Math.floor(Number.isFinite(positionSec) ? positionSec : 0));
  const mm = String(Math.floor(safeSec / 60)).padStart(2, '0');
  const ss = String(safeSec % 60).padStart(2, '0');
  const prefix = isPlaying ? 'Sedang mendengarkan' : 'Dijeda';
  return `${prefix} ${title.slice(0, 36)} • ${mm}:${ss}`;
}

// =============================================================================
// SPRINT 5C: CURSOR PAGINATION, UTC STREAK 6H GRACE, BLOCK/MUTE & INCOGNITO
// =============================================================================

export const STREAK_GRACE_PERIOD_HOURS = 6;
export const STREAK_GRACE_PERIOD_MS = STREAK_GRACE_PERIOD_HOURS * 60 * 60 * 1000;

export interface MutualStreakGraceResult extends MutualStreak {
  graceApplied: boolean;
}

/**
 * Updates Mutual Streak Api (🔥) using UTC calendar days with a 6-hour grace period.
 * Example: if last interaction was 2026-06-01 (UTC), an interaction up to 2026-06-03T05:59:59Z
 * (within 6h after 2026-06-02T23:59:59Z) still continues the streak without spending a freeze.
 */
export function updateMutualStreakWithGrace(
  prev: MutualStreak,
  interactionTimestamp: string | number,
  graceHours = STREAK_GRACE_PERIOD_HOURS
): MutualStreakGraceResult {
  const nowMs =
    typeof interactionTimestamp === 'number'
      ? interactionTimestamp
      : Date.parse(interactionTimestamp);
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const interactionDayUtc = new Date(safeNowMs).toISOString().slice(0, 10);

  if (prev.lastInteractionDay === interactionDayUtc) {
    return { ...prev, atRisk: false, graceApplied: false };
  }

  const prevDayStartMs = Date.parse(`${prev.lastInteractionDay}T00:00:00Z`);
  const curDayStartMs = Date.parse(`${interactionDayUtc}T00:00:00Z`);
  const diffDays = Math.round((curDayStartMs - prevDayStartMs) / 86_400_000);

  const safeGraceMs = Math.max(0, Math.min(12, graceHours)) * 3_600_000;
  // Deadline of day+1 is prevDayStartMs + 2 * 86_400_000 (end of next UTC day)
  const graceDeadlineMs = prevDayStartMs + 2 * 86_400_000 + safeGraceMs;
  const withinGrace = diffDays === 2 && safeNowMs <= graceDeadlineMs;

  if (withinGrace) {
    const nextCount = prev.currentCount + 1;
    return {
      ...prev,
      currentCount: nextCount,
      longestCount: Math.max(prev.longestCount, nextCount),
      lastInteractionDay: interactionDayUtc,
      freezeRemaining: prev.freezeRemaining,
      tier: computeStreakTier(nextCount),
      atRisk: false,
      graceApplied: true,
    };
  }

  return {
    ...updateMutualStreak(prev, interactionDayUtc),
    graceApplied: false,
  };
}

export interface CursorPaginationResult<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

/**
 * Deterministic cursor-based pagination for DM messages (ordered chronologically asc).
 * Pass `cursor` (ISO created_at of oldest currently displayed message) to load older pages.
 */
export function paginateDmMessagesCursor<T extends { id: string; created_at: string }>(
  messages: T[],
  options: { cursor?: string | null; limit?: number } = {}
): CursorPaginationResult<T> {
  const limit = Math.max(1, Math.min(100, Math.floor(options.limit ?? 30)));
  const sortedAsc = [...messages].sort((a, b) => {
    const cmp = a.created_at.localeCompare(b.created_at);
    return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
  });

  const eligible = options.cursor
    ? sortedAsc.filter((m) => m.created_at < options.cursor!)
    : sortedAsc;

  const hasMore = eligible.length > limit;
  const page = hasMore ? eligible.slice(eligible.length - limit) : eligible;
  const nextCursor = hasMore && page.length > 0 ? page[0].created_at : null;
  return { items: page, nextCursor, hasMore };
}

// --- User Block List & Muted DM Threads (Local Safety Persistence) ---

const BLOCKED_USERS_KEY = 'refourx_blocked_users_v1';
const MUTED_THREADS_KEY = 'refourx_muted_dm_threads_v1';
const INCOGNITO_LISTENING_KEY = 'refourx_incognito_listening_v1';

export function loadBlockedUsers(): string[] {
  try {
    const raw = readSafeStorage(BLOCKED_USERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function isUserBlocked(userId: string): boolean {
  if (!userId) return false;
  return loadBlockedUsers().includes(userId);
}

export function blockSocialUser(userId: string): string[] {
  const clean = userId.trim();
  if (!clean) return loadBlockedUsers();
  const next = Array.from(new Set([...loadBlockedUsers(), clean]));
  writeSafeStorage(BLOCKED_USERS_KEY, JSON.stringify(next));
  return next;
}

export function unblockSocialUser(userId: string): string[] {
  const next = loadBlockedUsers().filter((id) => id !== userId);
  if (next.length === 0) {
    removeSafeStorage(BLOCKED_USERS_KEY);
  } else {
    writeSafeStorage(BLOCKED_USERS_KEY, JSON.stringify(next));
  }
  return next;
}

export interface MutedThreadEntry {
  threadId: string;
  mutedUntilMs: number | null; // null = muted indefinitely
}

export function loadMutedDmThreads(nowMs = Date.now()): MutedThreadEntry[] {
  try {
    const raw = readSafeStorage(MUTED_THREADS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is MutedThreadEntry =>
        Boolean(item) &&
        typeof item.threadId === 'string' &&
        (item.mutedUntilMs === null || (typeof item.mutedUntilMs === 'number' && item.mutedUntilMs > nowMs))
    );
  } catch {
    return [];
  }
}

export function isDmThreadMuted(threadId: string, nowMs = Date.now()): boolean {
  if (!threadId) return false;
  return loadMutedDmThreads(nowMs).some((e) => e.threadId === threadId);
}

export function muteDmThread(threadId: string, durationMs: number | null = null): MutedThreadEntry[] {
  const clean = threadId.trim();
  if (!clean) return loadMutedDmThreads();
  const existing = loadMutedDmThreads().filter((e) => e.threadId !== clean);
  const mutedUntilMs = durationMs && durationMs > 0 ? Date.now() + durationMs : null;
  const next = [...existing, { threadId: clean, mutedUntilMs }];
  writeSafeStorage(MUTED_THREADS_KEY, JSON.stringify(next));
  return next;
}

export function unmuteDmThread(threadId: string): MutedThreadEntry[] {
  const next = loadMutedDmThreads().filter((e) => e.threadId !== threadId);
  if (next.length === 0) {
    removeSafeStorage(MUTED_THREADS_KEY);
  } else {
    writeSafeStorage(MUTED_THREADS_KEY, JSON.stringify(next));
  }
  return next;
}

// --- Incognito Listening (Sesi Privat) ---

export function isIncognitoListeningEnabled(): boolean {
  return readSafeStorage(INCOGNITO_LISTENING_KEY) === '1';
}

export function setIncognitoListeningEnabled(enabled: boolean): boolean {
  if (enabled) {
    writeSafeStorage(INCOGNITO_LISTENING_KEY, '1');
  } else {
    removeSafeStorage(INCOGNITO_LISTENING_KEY);
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent('refourx-incognito-changed', { detail: { enabled } }));
    } catch {
      // Ignore non-browser event errors
    }
  }
  return enabled;
}

export function shouldRecordListeningActivity(): boolean {
  return !isIncognitoListeningEnabled();
}

