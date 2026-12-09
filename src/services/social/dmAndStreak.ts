import { BRAND } from '../../brand/brand';
import type { ListenEvent } from '../wrappedStore';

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

/**
 * S17: Sanitizes DM & Music Note text (plain text ONLY; strips HTML, blocks phishing/untrusted links).
 */
export function sanitizeDmText(raw: string, maxLen = 600): { ok: boolean; text: string; reason?: string } {
  if (typeof raw !== 'string') return { ok: false, text: '', reason: 'Pesan tidak valid.' };
  if (raw.includes('<') || raw.includes('>')) {
    return { ok: false, text: '', reason: `HTML tidak diizinkan dalam ${BRAND.name} DM (S17).` };
  }
  if (/javascript:|data:|vbscript:/i.test(raw)) {
    return { ok: false, text: '', reason: 'Skema tautan berbahaya ditolak (S17).' };
  }

  // Inspect any http(s) URLs embedded in text against phishing allowlist
  const urls = raw.match(/https?:\/\/[^\s]+/gi) || [];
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

  const clean = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLen);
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
    if (typeof localStorage === 'undefined') return { ...DEFAULT_CHAT_WALLPAPER };
    const raw = localStorage.getItem(CHAT_WALLPAPER_KEY);
    if (!raw) return { ...DEFAULT_CHAT_WALLPAPER };
    return sanitizeChatWallpaper(JSON.parse(raw) as Partial<ChatWallpaperConfig>);
  } catch {
    return { ...DEFAULT_CHAT_WALLPAPER };
  }
}

export function saveChatWallpaper(config: ChatWallpaperConfig): ChatWallpaperConfig {
  const clean = sanitizeChatWallpaper(config);
  try {
    if (typeof localStorage !== 'undefined') {
      if (!clean.imageDataUrl) {
        localStorage.removeItem(CHAT_WALLPAPER_KEY);
      } else {
        localStorage.setItem(CHAT_WALLPAPER_KEY, JSON.stringify(clean));
      }
    }
  } catch {
    // Ignore storage quota errors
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
  const title = (trackTitle || '').trim();
  if (!title) return null;
  const safeSec = Math.max(0, Math.floor(Number.isFinite(positionSec) ? positionSec : 0));
  const mm = String(Math.floor(safeSec / 60)).padStart(2, '0');
  const ss = String(safeSec % 60).padStart(2, '0');
  const prefix = isPlaying ? 'Sedang mendengarkan' : 'Dijeda';
  return `${prefix} ${title.slice(0, 36)} • ${mm}:${ss}`;
}
