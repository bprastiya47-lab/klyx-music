import { apiUrl, mediaProxyUrl } from '../lib/api';
import type { LyricsCandidate, LyricsData, SyncedLyricLine, Track } from '../types/music';
import {
  cleanTitleVariants,
  computeStrictTitleOverlap,
  STRICT_TITLE_SIMILARITY_MIN,
} from '../services/lyricsEngine';
import { normalizeTrackMetadata } from './musicPsychology';

export function getIndonesianGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 4 && hour < 11) return 'Selamat Pagi';
  if (hour >= 11 && hour < 15) return 'Selamat Siang';
  if (hour >= 15 && hour < 18) return 'Selamat Sore';
  return 'Selamat Malam';
}

export function parseLrc(raw: string | null | undefined): SyncedLyricLine[] {
  if (!raw) return [];
  const lines = raw.split(/\r?\n/);
  const result: SyncedLyricLine[] = [];
  const timeRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const line of lines) {
    const matches = [...line.matchAll(timeRegex)];
    if (matches.length === 0) continue;
    const text = line.replace(timeRegex, '').trim();
    if (!text) continue;

    for (const m of matches) {
      const mins = parseInt(m[1], 10);
      const secs = parseInt(m[2], 10);
      const fracStr = m[3] || '0';
      const frac = parseInt(fracStr.padEnd(3, '0').slice(0, 3), 10) / 1000;
      result.push({ time: mins * 60 + secs + frac, text });
    }
  }

  result.sort((a, b) => a.time - b.time);
  return result;
}

// Pure Monochrome Obsidian & Silver ambient tones (zero green/neon)
const MONOCHROME_AURA_PALETTE = [
  '255, 255, 255',
  '228, 228, 231',
  '212, 212, 216',
  '180, 180, 188',
  '244, 244, 245',
  '161, 161, 170',
];

export function getTrackFallbackColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return MONOCHROME_AURA_PALETTE[h % MONOCHROME_AURA_PALETTE.length];
}

const extractedColorCache = new Map<string, string>();

/**
 * Extracts a calm monochrome-harmonized luminance RGB from cover art
 * for ambient aura while maintaining pure dark-and-white discipline.
 */
export async function extractDominantColor(
  imageUrl: string | null | undefined,
  fallbackSeed: string
): Promise<string> {
  const fallback = getTrackFallbackColor(fallbackSeed);
  if (!imageUrl) return fallback;

  const cached = extractedColorCache.get(imageUrl);
  if (cached) return cached;

  try {
    const sampleUrl = imageUrl.startsWith('blob:')
      ? imageUrl
      : imageUrl.startsWith('/')
        ? apiUrl(imageUrl)
        : mediaProxyUrl(imageUrl);

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Load failed'));
      el.src = sampleUrl;
    });

    const canvas = document.createElement('canvas');
    const size = 24;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return fallback;

    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);

    let lumSum = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 180) continue;
      lumSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      count++;
    }
    const avgLum = count > 0 ? Math.max(150, Math.min(248, Math.round(lumSum / count + 60))) : 228;
    const rgb = `${avgLum}, ${avgLum}, ${avgLum}`;
    extractedColorCache.set(imageUrl, rgb);
    return rgb;
  } catch {
    return fallback;
  }
}

// =============================================================================
// 3-LAYER SMART LRCLIB LYRICS ENGINE (v5.4)
// =============================================================================

export interface NormalizedLyricsQuery {
  cleanTitle: string;
  cleanArtist: string;
  rawTitle: string;
  rawArtist: string;
}

/**
 * Normalizes noisy YouTube titles & channel names into clean track + artist queries
 * before calling LRCLIB (e.g. "LYODRA - Pesan Terakhir - Mario G. Klau Official"
 * -> { cleanArtist: "LYODRA", cleanTitle: "Pesan Terakhir" }).
 */
export function normalizeLyricsQuery(rawTitle: string, rawArtist: string): NormalizedLyricsQuery {
  const isNoisyDjOrPipe =
    /^\s*dj\b/i.test(rawTitle) ||
    /\|\s*by\b|\b(rmx|style\s*enaff|bass\s*beton|full\s*bass|slowed|reverb|jedag\s*jedug)\b/i.test(
      `${rawTitle} ${rawArtist}`
    );

  if (isNoisyDjOrPipe) {
    const variants = cleanTitleVariants(rawTitle, rawArtist);
    if (variants.length > 0) {
      return {
        cleanTitle: variants[0].title,
        cleanArtist: variants[0].artist,
        rawTitle,
        rawArtist,
      };
    }
  }

  const norm = normalizeTrackMetadata(rawTitle, rawArtist);
  return {
    cleanTitle: norm.cleanTitle,
    cleanArtist: norm.cleanArtist,
    rawTitle,
    rawArtist,
  };
}

interface RawLrclibItem {
  id?: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
  instrumental?: boolean;
}

export function scoreLrclibCandidate(
  item: LyricsCandidate,
  cleanTitle: string,
  cleanArtist: string,
  durationSec = 0
): number {
  // Strict Title Similarity Gate (>= 0.6 Jaccard/word overlap):
  // Immediately reject unrelated tracks (e.g. "Sa Su Kasih Hati" for "I Will Be Fine").
  const strictOverlap = computeStrictTitleOverlap(cleanTitle, item.trackName || '');
  if (strictOverlap < STRICT_TITLE_SIMILARITY_MIN) {
    return -100;
  }

  let score = Math.round(strictOverlap * 40);
  const tNeedle = cleanTitle.toLowerCase().trim();
  const aNeedle = cleanArtist.toLowerCase().trim();
  const tHay = (item.trackName || '').toLowerCase();
  const aHay = (item.artistName || '').toLowerCase();

  if (item.syncedLyrics && item.syncedLyrics.trim().length > 20) score += 60;
  else if (item.plainLyrics && item.plainLyrics.trim().length > 20) score += 26;
  else if (item.instrumental) score += 8;
  else score -= 40;

  if (tNeedle && tHay === tNeedle) score += 35;
  else if (tNeedle && (tHay.includes(tNeedle) || tNeedle.includes(tHay))) score += 22;

  if (aNeedle && aHay === aNeedle) score += 30;
  else if (aNeedle && (aHay.includes(aNeedle) || aNeedle.includes(aHay))) score += 18;

  if (durationSec > 30 && typeof item.duration === 'number' && item.duration > 30) {
    const diff = Math.abs(item.duration - durationSec);
    if (diff <= 5) score += 28;
    else if (diff <= 15) score += 18;
    else if (diff <= 30) score += 6;
    else score -= 18;
  }

  return score;
}

async function fetchJsonSafe<T>(url: string, timeoutMs = 4500): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function toCandidate(raw: RawLrclibItem, sourceLayer: 1 | 2 | 3, fallbackIdx: number): LyricsCandidate | null {
  if (!raw || (!raw.syncedLyrics && !raw.plainLyrics && !raw.instrumental)) return null;
  return {
    id: typeof raw.id === 'number' ? raw.id : sourceLayer * 10000 + fallbackIdx,
    trackName: raw.trackName || 'Lirik',
    artistName: raw.artistName || 'Artis',
    albumName: raw.albumName,
    duration: raw.duration,
    syncedLyrics: raw.syncedLyrics || null,
    plainLyrics: raw.plainLyrics || null,
    instrumental: Boolean(raw.instrumental),
    sourceLayer,
  };
}

function mergeDedupCandidates(
  existing: LyricsCandidate[],
  incoming: LyricsCandidate[],
  cleanTitle: string,
  cleanArtist: string,
  durationSec: number
): LyricsCandidate[] {
  const map = new Map<string, LyricsCandidate>();
  for (const c of [...existing, ...incoming]) {
    // Enforce strict title overlap gate (>= 0.6) so unrelated lyrics are never kept
    if (computeStrictTitleOverlap(cleanTitle, c.trackName || '') < STRICT_TITLE_SIMILARITY_MIN) {
      continue;
    }
    const key = `${c.id}:${c.trackName.toLowerCase()}:${c.artistName.toLowerCase()}`;
    if (!map.has(key)) map.set(key, c);
  }
  return Array.from(map.values())
    .filter((c) => scoreLrclibCandidate(c, cleanTitle, cleanArtist, durationSec) >= 20)
    .sort(
      (a, b) =>
        scoreLrclibCandidate(b, cleanTitle, cleanArtist, durationSec) -
        scoreLrclibCandidate(a, cleanTitle, cleanArtist, durationSec)
    )
    .slice(0, 6);
}

/**
 * 3-Layer Smart LRCLIB Cascade:
 * - Layer 1: Precise track_name + artist_name (+ duration ±15s) via /api/lyrics & lrclib /api/get
 * - Layer 2: Broad /api/search?q=<cleanTitle> <cleanArtist> (preferring syncedLyrics + closest duration)
 * - Layer 3: YouTube Channel Rescue /api/search?q=<cleanTitle> only
 */
export async function fetchLyricsCascade(track: Track): Promise<LyricsData> {
  const { cleanTitle, cleanArtist } = normalizeLyricsQuery(track.title, track.artist);
  const durationSec = Math.round(track.duration || 0);
  if (!cleanTitle) return { synced: [], plain: null, candidates: [] };

  let candidates: LyricsCandidate[] = [];

  // LAYER 1: Precise match via TAKT server /api/lyrics (if available) + direct LRCLIB /api/get
  const l1Params = new URLSearchParams({
    title: cleanTitle,
    artist: cleanArtist,
    duration: String(durationSec),
  });
  const serverExact = await fetchJsonSafe<RawLrclibItem>(apiUrl(`/api/lyrics?${l1Params.toString()}`), 4000);
  if (serverExact && (serverExact.syncedLyrics || serverExact.plainLyrics)) {
    const cand = toCandidate(
      {
        ...serverExact,
        trackName: serverExact.trackName || cleanTitle,
        artistName: serverExact.artistName || cleanArtist,
        duration: serverExact.duration || durationSec,
      },
      1,
      1
    );
    if (cand) candidates = mergeDedupCandidates(candidates, [cand], cleanTitle, cleanArtist, durationSec);
  }

  if (candidates.length === 0 && cleanArtist) {
    const getParams = new URLSearchParams({
      track_name: cleanTitle,
      artist_name: cleanArtist,
    });
    if (durationSec >= 45 && durationSec <= 900) {
      getParams.set('duration', String(durationSec));
    }
    const directExact = await fetchJsonSafe<RawLrclibItem>(
      `https://lrclib.net/api/get?${getParams.toString()}`,
      4200
    );
    if (directExact) {
      const cand = toCandidate(directExact, 1, 2);
      if (cand) candidates = mergeDedupCandidates(candidates, [cand], cleanTitle, cleanArtist, durationSec);
    }
  }

  // LAYER 2: Broad search `<cleanTitle> <cleanArtist>` (always runs if no synced lyrics yet, or to gather alternate versions)
  const hasSyncedAlready = candidates.some((c) => Boolean(c.syncedLyrics));
  if (!hasSyncedAlready || candidates.length < 2) {
    const q2 = `${cleanTitle} ${cleanArtist}`.trim();
    const list2 = await fetchJsonSafe<RawLrclibItem[]>(
      `https://lrclib.net/api/search?q=${encodeURIComponent(q2)}`,
      4500
    );
    if (Array.isArray(list2) && list2.length > 0) {
      const mapped = list2
        .map((item, idx) => toCandidate(item, 2, idx))
        .filter((x): x is LyricsCandidate => Boolean(x));
      candidates = mergeDedupCandidates(candidates, mapped, cleanTitle, cleanArtist, durationSec);
    }
  }

  // LAYER 3: YouTube Channel Rescue — search `<cleanTitle>` alone when channel != singer
  const hasAnyLyrics = candidates.some((c) => Boolean(c.syncedLyrics || c.plainLyrics));
  if (!hasAnyLyrics && cleanTitle.length >= 2) {
    const list3 = await fetchJsonSafe<RawLrclibItem[]>(
      `https://lrclib.net/api/search?q=${encodeURIComponent(cleanTitle)}`,
      4800
    );
    if (Array.isArray(list3) && list3.length > 0) {
      const mapped = list3
        .map((item, idx) => toCandidate(item, 3, idx))
        .filter((x): x is LyricsCandidate => Boolean(x));
      candidates = mergeDedupCandidates(candidates, mapped, cleanTitle, '', durationSec);
    }
  }

  if (candidates.length === 0) {
    return { synced: [], plain: null, candidates: [] };
  }

  const best = candidates[0];
  return {
    synced: parseLrc(best.syncedLyrics),
    plain: best.plainLyrics || null,
    syncedRaw: best.syncedLyrics || null,
    lrcDurationSec: typeof best.duration === 'number' && best.duration > 0 ? best.duration : null,
    instrumental: best.instrumental,
    candidates,
    activeCandidateIndex: 0,
  };
}
