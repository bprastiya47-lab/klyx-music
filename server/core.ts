import express from 'express';
import type { Express, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { Readable } from 'node:stream';
import { z } from 'zod';
import {
  classifyMediaUrl,
  isSafeAudioUrl,
  isSafeImageUrl,
  isSafeMediaUrl,
  isSafePlaylistImportUrl,
  isValidRangeHeader,
  isValidVideoId,
  normalizeStreamQuality,
  selectAudioStreamByQuality,
  type StreamQuality,
} from '../src/lib/proxySecurity';
import {
  applyMediaProxySecurityHeaders,
  createByteLimitTransform,
  evaluateMediaContentType,
  MAX_AUDIO_BYTES,
  MAX_IMAGE_BYTES,
} from './mediaPolicy';
import {
  buildSignedProxyPath,
  isProxySigningConfigured,
  verifyProxyToken,
} from './proxyToken';
import {
  createRateLimitStore,
  getTrustedClientIp,
  isValidAudioMagicBytes,
  QuotaGuard,
} from './limits';
import {
  cleanTitleVariants,
  pickBestLrclibCandidate,
  type LrclibCandidateLike,
} from '../src/services/lyrics/match';
import {
  detectAndParseCaptionPayload,
  MAX_CAPTION_BYTES,
  selectBestCaptionTrack,
  type CaptionTrackInfo,
} from '../src/services/lyrics/captions';

interface CacheItem {
  expiresAt: number;
  staleUntil: number;
  data: unknown;
}

const serverCache = new Map<string, CacheItem>();
const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const SEARCH_STALE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours stale-if-error
const NEGATIVE_CACHE_TTL_MS = 60 * 1000; // 60 seconds
const DEFAULT_CACHE_TTL_MS = 15 * 60 * 1000;

export const serverQuotaGuard = new QuotaGuard();

const SearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(120),
  mode: z.enum(['all', 'official', 'unofficial']).default('all'),
  provider: z.enum(['all', 'youtube-api', 'yt-page', 'jamendo', 'audius']).default('all'),
  regionCode: z.string().regex(/^[A-Z]{2}$/).optional().or(z.literal('')),
  lang: z.string().regex(/^[a-z]{2}$/).optional().or(z.literal('')),
  pageToken: z.string().max(80).optional().or(z.literal('')),
  limit: z.coerce.number().int().min(4).max(30).default(16),
});

const SpotifyCatalogQuerySchema = z.object({
  q: z.string().trim().min(1).max(120),
  limit: z.coerce.number().int().min(1).max(25).default(15),
  market: z.string().regex(/^[A-Z]{2}$/).optional().or(z.literal('')),
});

let spotifyAppTokenCache: { token: string; expiresAt: number } | null = null;

function isServerSpotifyCatalogConfigured(): boolean {
  return Boolean(process.env.SPOTIFY_CLIENT_ID?.trim() && process.env.SPOTIFY_CLIENT_SECRET?.trim());
}

async function getServerSpotifyAppToken(): Promise<string | null> {
  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim();
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;

  if (spotifyAppTokenCache && Date.now() < spotifyAppTokenCache.expiresAt - 60_000) {
    return spotifyAppTokenCache.token;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64');
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: 'grant_type=client_credentials',
      redirect: 'manual',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token || typeof data.access_token !== 'string') return null;
    const ttlSec = Math.max(120, Math.min(3600, Number(data.expires_in) || 3600));
    spotifyAppTokenCache = {
      token: data.access_token,
      expiresAt: Date.now() + ttlSec * 1000,
    };
    return data.access_token;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const ImportPlaylistBodySchema = z.object({
  url: z.string().trim().min(8).max(512),
});

const AcoustIdBodySchema = z.object({
  fingerprint: z.string().trim().min(16).max(32_768),
  duration: z.coerce.number().int().min(1).max(7200),
});

const LyricsQuerySchema = z.object({
  title: z.string().trim().min(1).max(160),
  artist: z.string().trim().max(120).optional().default(''),
  album: z.string().trim().max(120).optional().default(''),
  duration: z.coerce.number().min(0).max(7200).optional(),
  durationSec: z.coerce.number().min(0).max(7200).optional(),
  videoId: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{11}$/)
    .optional()
    .or(z.literal('')),
});

const CaptionsQuerySchema = z.object({
  lang: z
    .string()
    .trim()
    .regex(/^[a-zA-Z]{2}(?:-[a-zA-Z]{2})?$/)
    .optional()
    .or(z.literal('')),
});

const LRCLIB_USER_AGENT = 'TAKT-Music/6.2.0 (https://takt-music.vercel.app)';
const MAX_LYRICS_UPSTREAM_BYTES = 256 * 1024;

function isAllowedCaptionHost(rawUrl: string, trustedBaseOrigin: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.origin === trustedBaseOrigin) return parsed;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'www.youtube.com' ||
      host === 'youtube.com' ||
      host === 'video.google.com' ||
      host.endsWith('.googlevideo.com')
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchCappedText(
  url: string,
  timeoutMs: number,
  maxBytes: number,
  headers?: Record<string, string>
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers,
      redirect: 'manual',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const contentLength = Number(res.headers.get('content-length') || 0);
    if (contentLength > maxBytes) throw new Error('Response too large');
    const text = await res.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) throw new Error('Response too large');
    return text;
  } finally {
    clearTimeout(timer);
  }
}

function resolveAllowedCorsOrigin(req: Request): string | null {
  const origin = req.headers.origin;
  if (!origin || typeof origin !== 'string') return null;

  const exactAllowed = new Set<string>([
    'https://localhost',
    'capacitor://localhost',
    'ionic://localhost',
    'https://takt-music.vercel.app',
  ]);

  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl && /^[a-z0-9.-]+$/i.test(vercelUrl)) {
    exactAllowed.add(`https://${vercelUrl}`);
  }

  const extra = process.env.ALLOWED_ORIGINS?.trim();
  if (extra) {
    for (const item of extra.split(',')) {
      const cleaned = item.trim().replace(/\/+$/, '');
      if (cleaned) exactAllowed.add(cleaned);
    }
  }

  if (exactAllowed.has(origin)) {
    return origin;
  }

  if (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin)) {
    return origin;
  }

  return null;
}

function getCache<T>(key: string, allowStale = false): T | null {
  const hit = serverCache.get(key);
  if (!hit) return null;
  const now = Date.now();
  if (now <= hit.expiresAt) {
    return hit.data as T;
  }
  if (allowStale && now <= hit.staleUntil) {
    return hit.data as T;
  }
  if (now > hit.staleUntil) {
    serverCache.delete(key);
  }
  return null;
}

function setCache(key: string, data: unknown, ttlMs = DEFAULT_CACHE_TTL_MS, staleMs = SEARCH_STALE_TTL_MS) {
  if (serverCache.size > 800) {
    const firstKey = serverCache.keys().next().value;
    if (firstKey) serverCache.delete(firstKey);
  }
  const now = Date.now();
  serverCache.set(key, {
    expiresAt: now + ttlMs,
    staleUntil: now + Math.max(ttlMs, staleMs),
    data,
  });
}

function extractJsonBetweenMarkers(html: string, startMarker: string, endMarker: string): string | null {
  const startIdx = html.indexOf(startMarker);
  if (startIdx < 0) return null;
  const jsonStart = html.indexOf('{', startIdx + startMarker.length);
  if (jsonStart < 0) return null;
  const endIdx = html.indexOf(endMarker, jsonStart);
  if (endIdx < 0 || endIdx <= jsonStart) return null;
  return html.slice(jsonStart, endIdx);
}

const PLAYLIST_ALLOWED_ORIGINS: Readonly<Record<'youtube' | 'spotify', string>> = {
  youtube: 'https://www.youtube.com',
  spotify: 'https://open.spotify.com',
};

async function fetchHtmlWithSafeRedirects(
  provider: 'youtube' | 'spotify',
  initialRelativePath: string,
  timeoutMs = 5000,
  maxBytes = 2 * 1024 * 1024,
  maxRedirects = 3
): Promise<string> {
  const pinnedOrigin = PLAYLIST_ALLOWED_ORIGINS[provider];
  if (!pinnedOrigin || !initialRelativePath.startsWith('/') || initialRelativePath.startsWith('//')) {
    throw new Error('Disallowed path');
  }

  let currentPath = initialRelativePath;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    for (let hop = 0; hop <= maxRedirects; hop++) {
      // Always construct target from the hardcoded constant origin + validated relative path
      const parsedCheck = new URL(currentPath, pinnedOrigin);
      if (parsedCheck.origin !== pinnedOrigin) {
        throw new Error('Disallowed host');
      }
      const safePath = `${parsedCheck.pathname}${parsedCheck.search}`;
      const res = await fetch(`${pinnedOrigin}${safePath}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0',
        },
        redirect: 'manual',
        signal: controller.signal,
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) throw new Error('Empty redirect');
        const nextUrl = new URL(loc, pinnedOrigin);
        if (nextUrl.origin !== pinnedOrigin) {
          throw new Error('Disallowed redirect host');
        }
        currentPath = `${nextUrl.pathname}${nextUrl.search}`;
        continue;
      }

      if (!res.ok) return '';
      const cl = Number(res.headers.get('content-length') || 0);
      if (cl > maxBytes) {
        throw new Error('Response too large');
      }
      const text = await res.text();
      if (Buffer.byteLength(text, 'utf8') > maxBytes) {
        throw new Error('Response too large');
      }
      return text;
    }
    throw new Error('Too many redirects');
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = 3500,
  headers?: Record<string, string>
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; TAKT-Audio-Lounge/4.0)',
        ...headers,
      },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchMediaWithSafeRedirects(
  initialUrl: URL,
  headers: Record<string, string>,
  signal: AbortSignal,
  maxRedirects = 3
): Promise<globalThis.Response> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const res = await fetch(currentUrl.toString(), {
      headers,
      redirect: 'manual',
      signal,
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return res;
      const nextRaw = new URL(loc, currentUrl).toString();
      const safeNext = isSafeMediaUrl(nextRaw);
      if (!safeNext) {
        throw new Error('Redirect target not allowed.');
      }
      currentUrl = safeNext;
      continue;
    }

    return res;
  }

  throw new Error('Too many media proxy redirects.');
}

const PIPED_INSTANCES = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.tokhmi.xyz',
  'https://api.piped.projectsegfau.lt',
  'https://pipedapi.leptons.xyz',
  'https://pipedapi.adminforge.de',
];

const INVIDIOUS_INSTANCES = [
  'https://inv.nadeko.net',
  'https://invidious.nerdvpn.de',
  'https://yewtu.be',
  'https://yt.chocolatemoo53.com',
  'https://invidious.jing.rocks',
];

export interface NormalizedServerTrack {
  id: string;
  videoId?: string;
  title: string;
  artist: string;
  album?: string;
  genre: string;
  duration: number;
  artworkUrl: string | null;
  artworkHdUrl: string | null;
  streamUrl: string | null;
  source: 'youtube' | 'audius' | 'jamendo' | 'archive' | 'deezer' | 'itunes';
  isPreviewOnly?: boolean;
  providerId?: string;
  channelName?: string;
}

function parseDurationText(text: string | undefined): number {
  if (!text) return 0;
  const parts = text
    .trim()
    .split(':')
    .map((p) => parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function parseIso8601Duration(iso: string | undefined): number {
  if (!iso) return 0;
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!m) return 0;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const s = Number(m[3] || 0);
  return h * 3600 + min * 60 + s;
}

/**
 * 1. Official YouTube Data API v3 (active only when process.env.YOUTUBE_API_KEY is configured)
 */
async function searchViaYouTubeApi(
  query: string,
  limit: number,
  regionCode?: string,
  lang?: string,
  pageToken?: string
): Promise<{ tracks: NormalizedServerTrack[]; nextPageToken?: string; quotaLimited?: boolean }> {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (!apiKey) return { tracks: [] };
  if (!serverQuotaGuard.consume('youtube', 100)) {
    return { tracks: [], quotaLimited: true };
  }

  try {
    const params = new URLSearchParams({
      part: 'snippet',
      type: 'video',
      videoCategoryId: '10',
      maxResults: String(Math.min(25, Math.max(5, limit))),
      q: query,
      key: apiKey,
    });
    if (regionCode && /^[A-Z]{2}$/.test(regionCode)) params.set('regionCode', regionCode);
    if (lang && /^[a-z]{2}$/.test(lang)) params.set('relevanceLanguage', lang);
    if (pageToken) params.set('pageToken', pageToken);

    const searchData = await fetchJsonWithTimeout<{
      nextPageToken?: string;
      items?: Array<{
        id?: { videoId?: string };
        snippet?: {
          title?: string;
          channelTitle?: string;
          thumbnails?: { medium?: { url?: string }; high?: { url?: string } };
        };
      }>;
    }>(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`, 3500);

    const items = (searchData.items || []).filter((it) => it.id?.videoId && it.snippet?.title);
    if (items.length === 0) return { tracks: [], nextPageToken: searchData.nextPageToken };

    // Fetch exact durations via videos endpoint
    const ids = items.map((it) => it.id!.videoId!).join(',');
    const durationMap = new Map<string, number>();
    try {
      const details = await fetchJsonWithTimeout<{
        items?: Array<{ id?: string; contentDetails?: { duration?: string } }>;
      }>(
        `https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${encodeURIComponent(
          ids
        )}&key=${encodeURIComponent(apiKey)}`,
        3000
      );
      for (const d of details.items || []) {
        if (d.id) durationMap.set(d.id, parseIso8601Duration(d.contentDetails?.duration));
      }
    } catch {
      // Fallback to default duration if contentDetails fails
    }

    const tracks: NormalizedServerTrack[] = [];
    for (const it of items) {
      const videoId = it.id!.videoId!;
      const dur = durationMap.get(videoId) || 210;
      if (dur > 0 && (dur < 45 || dur > 5400)) continue;
      const rawChannel = it.snippet?.channelTitle || 'YouTube Audio';
      tracks.push({
        id: `yt-${videoId}`,
        videoId,
        title: (it.snippet?.title || 'Untitled').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim(),
        artist: rawChannel.replace(/\s*-\s*Topic$/i, '').trim(),
        channelName: rawChannel,
        genre: 'YouTube Music',
        duration: dur || 210,
        artworkUrl: it.snippet?.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
        artworkHdUrl: it.snippet?.thumbnails?.high?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        streamUrl: null,
        source: 'youtube',
        providerId: 'youtube-api',
      });
    }

    return { tracks, nextPageToken: searchData.nextPageToken };
  } catch {
    return { tracks: [] };
  }
}

/**
 * 2. Parallel Piped Search (races top 3 instances simultaneously instead of serial wait)
 */
async function searchViaPiped(
  query: string,
  filter: 'music_songs' | 'videos' | 'all',
  limit: number
): Promise<NormalizedServerTrack[]> {
  const candidates = PIPED_INSTANCES.slice(0, 4);
  try {
    return await Promise.any(
      candidates.map(async (base) => {
        const data = await fetchJsonWithTimeout<{
          items?: Array<{
            url?: string;
            title?: string;
            uploaderName?: string;
            duration?: number;
          }>;
        }>(`${base}/search?q=${encodeURIComponent(query)}&filter=${filter}`, 2800);

        const items = (data.items || [])
          .filter((it) => it.url && it.title && (it.duration ?? 0) >= 15 && (it.duration ?? 0) <= 7200)
          .slice(0, limit);

        if (items.length === 0) throw new Error('empty');

        return items.map((it) => {
          const videoId = (it.url || '').replace(/^\/watch\?v=/, '').split('&')[0];
          const rawChannel = it.uploaderName || 'YouTube Audio';
          return {
            id: `yt-${videoId}`,
            videoId,
            title: (it.title || 'Untitled').trim(),
            artist: rawChannel.replace(/\s*-\s*Topic$/i, '').trim(),
            channelName: rawChannel,
            genre: filter === 'music_songs' ? 'Full Audio' : 'YouTube Audio',
            duration: it.duration || 210,
            artworkUrl: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
            artworkHdUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            streamUrl: null,
            source: 'youtube' as const,
            providerId: 'piped-server',
          };
        });
      })
    );
  } catch {
    return [];
  }
}

/**
 * 3. Parallel Invidious Search
 */
async function searchViaInvidious(query: string, limit: number): Promise<NormalizedServerTrack[]> {
  const candidates = INVIDIOUS_INSTANCES.slice(0, 4);
  try {
    return await Promise.any(
      candidates.map(async (base) => {
        const list = await fetchJsonWithTimeout<
          Array<{
            videoId?: string;
            title?: string;
            author?: string;
            lengthSeconds?: number;
          }>
        >(`${base}/api/v1/search?q=${encodeURIComponent(query)}&type=video`, 2800);

        const valid = (Array.isArray(list) ? list : [])
          .filter((v) => v.videoId && v.title && (v.lengthSeconds ?? 0) >= 15 && (v.lengthSeconds ?? 0) <= 7200)
          .slice(0, limit);

        if (valid.length === 0) throw new Error('empty');

        return valid.map((v) => {
          const rawChannel = v.author || 'YouTube Audio';
          return {
            id: `yt-${v.videoId}`,
            videoId: v.videoId,
            title: (v.title || 'Untitled').trim(),
            artist: rawChannel.replace(/\s*-\s*Topic$/i, '').trim(),
            channelName: rawChannel,
            genre: 'Full Audio',
            duration: v.lengthSeconds || 210,
            artworkUrl: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
            artworkHdUrl: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
            streamUrl: null,
            source: 'youtube' as const,
            providerId: 'invidious-server',
          };
        });
      })
    );
  } catch {
    return [];
  }
}

/**
 * 4. Direct YouTube HTML search parser fallback (supports non-Latin queries & region hl/gl)
 */
async function searchViaYouTubePage(
  query: string,
  limit: number,
  regionCode?: string,
  lang?: string
): Promise<NormalizedServerTrack[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4200);
  try {
    const hl = lang && /^[a-z]{2}$/.test(lang) ? lang : 'en';
    const gl = regionCode && /^[A-Z]{2}$/.test(regionCode) ? `&gl=${regionCode}` : '';
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=${hl}${gl}`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': `${hl},en;q=0.8`,
        },
        signal: controller.signal,
      }
    );
    if (!res.ok) return [];
    const html = await res.text();
    const rawJson = extractJsonBetweenMarkers(html, 'var ytInitialData', ';</script>');
    if (!rawJson) return [];

    const data = JSON.parse(rawJson) as {
      contents?: {
        twoColumnSearchResultsRenderer?: {
          primaryContents?: {
            sectionListRenderer?: {
              contents?: Array<{
                itemSectionRenderer?: {
                  contents?: Array<{
                    videoRenderer?: {
                      videoId?: string;
                      title?: { runs?: Array<{ text?: string }> };
                      ownerText?: { runs?: Array<{ text?: string }> };
                      lengthText?: { simpleText?: string };
                    };
                  }>;
                };
              }>;
            };
          };
        };
      };
    };

    const sections =
      data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
        ?.contents || [];

    const tracks: NormalizedServerTrack[] = [];
    const seen = new Set<string>();

    for (const sec of sections) {
      const items = sec.itemSectionRenderer?.contents || [];
      for (const item of items) {
        const vr = item.videoRenderer;
        if (!vr?.videoId || seen.has(vr.videoId)) continue;
        const duration = parseDurationText(vr.lengthText?.simpleText);
        if (duration < 15 || duration > 7200) continue;

        const title = (vr.title?.runs || []).map((r) => r.text || '').join('').trim();
        const rawChannel = (vr.ownerText?.runs || []).map((r) => r.text || '').join('').trim();
        const artist = rawChannel.replace(/\s*-\s*Topic$/i, '').trim();
        if (!title) continue;

        seen.add(vr.videoId);
        tracks.push({
          id: `yt-${vr.videoId}`,
          videoId: vr.videoId,
          title,
          artist: artist || 'YouTube Audio',
          channelName: rawChannel,
          genre: 'Full Audio',
          duration,
          artworkUrl: `https://i.ytimg.com/vi/${vr.videoId}/mqdefault.jpg`,
          artworkHdUrl: `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`,
          streamUrl: null,
          source: 'youtube',
          providerId: 'yt-page',
        });

        if (tracks.length >= limit) break;
      }
      if (tracks.length >= limit) break;
    }

    return tracks;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 5. Audius Open Discovery API full-length MP3 search
 */
async function searchViaAudius(query: string, limit: number): Promise<NormalizedServerTrack[]> {
  try {
    const res = await fetchJsonWithTimeout<{
      data?: Array<{
        id?: string;
        title?: string;
        genre?: string;
        duration?: number;
        user?: { name?: string; handle?: string };
        artwork?: { '150x150'?: string; '480x480'?: string } | null;
      }>;
    }>(
      `https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(
        query
      )}&limit=${limit}&app_name=TAKT_AUDIO_LOUNGE`,
      3200
    );

    return (res.data || [])
      .filter((t) => t.id && t.title && (t.duration ?? 0) >= 15)
      .map((t) => ({
        id: `audius-${t.id}`,
        title: (t.title || 'Untitled').trim(),
        artist: (t.user?.name || t.user?.handle || 'Audius Artist').trim(),
        genre: t.genre || 'Audius Indie',
        duration: t.duration || 180,
        artworkUrl: t.artwork?.['150x150'] || t.artwork?.['480x480'] || null,
        artworkHdUrl: t.artwork?.['480x480'] || t.artwork?.['150x150'] || null,
        streamUrl: `https://api.audius.co/v1/tracks/${encodeURIComponent(
          t.id!
        )}/stream?app_name=TAKT_AUDIO_LOUNGE`,
        source: 'audius' as const,
        providerId: 'audius',
      }));
  } catch {
    return [];
  }
}

/**
 * 6. Jamendo Full Creative Commons MP3 (active when JAMENDO_CLIENT_ID env var is configured)
 */
async function searchViaJamendo(query: string, limit: number): Promise<NormalizedServerTrack[]> {
  const clientId = process.env.JAMENDO_CLIENT_ID?.trim();
  if (!clientId) return [];
  if (!serverQuotaGuard.consume('jamendo', 1)) return [];

  try {
    const params = new URLSearchParams({
      client_id: clientId,
      format: 'json',
      limit: String(Math.min(20, limit)),
      search: query,
      audioformat: 'mp32',
    });
    const res = await fetchJsonWithTimeout<{
      results?: Array<{
        id?: string;
        name?: string;
        artist_name?: string;
        album_name?: string;
        duration?: number;
        image?: string;
        audio?: string;
      }>;
    }>(`https://api.jamendo.com/v3.0/tracks/?${params.toString()}`, 3200);

    return (res.results || [])
      .filter((t) => t.id && t.name && t.audio && (t.duration ?? 0) >= 15)
      .map((t) => ({
        id: `jamendo-${t.id}`,
        title: (t.name || 'Untitled').trim(),
        artist: (t.artist_name || 'Jamendo Artist').trim(),
        album: t.album_name || undefined,
        genre: 'Jamendo CC',
        duration: t.duration || 180,
        artworkUrl: t.image || null,
        artworkHdUrl: t.image || null,
        streamUrl: t.audio || null,
        source: 'jamendo' as const,
        providerId: 'jamendo',
      }));
  } catch {
    return [];
  }
}

/**
 * 7. iTunes & Deezer Metadata + 30s Preview (clearly flagged isPreviewOnly: true)
 */
async function searchMetadataCatalog(query: string, limit: number): Promise<NormalizedServerTrack[]> {
  const [itunesRes, deezerRes] = await Promise.allSettled([
    fetchJsonWithTimeout<{
      results?: Array<{
        trackId?: number;
        trackName?: string;
        artistName?: string;
        collectionName?: string;
        primaryGenreName?: string;
        trackTimeMillis?: number;
        artworkUrl100?: string;
        previewUrl?: string;
      }>;
    }>(
      `https://itunes.apple.com/search?term=${encodeURIComponent(
        query
      )}&media=music&entity=song&limit=${Math.min(12, limit)}`,
      3000
    ),
    fetchJsonWithTimeout<{
      data?: Array<{
        id?: number;
        title?: string;
        duration?: number;
        preview?: string;
        artist?: { name?: string };
        album?: { title?: string; cover_medium?: string; cover_big?: string };
      }>;
    }>(`https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=${Math.min(12, limit)}`, 3000),
  ]);

  const out: NormalizedServerTrack[] = [];

  if (deezerRes.status === 'fulfilled') {
    for (const item of deezerRes.value.data || []) {
      if (!item.id || !item.title || !item.artist?.name) continue;
      out.push({
        id: `deezer-${item.id}`,
        title: item.title.trim(),
        artist: item.artist.name.trim(),
        album: item.album?.title,
        genre: 'Katalog Global',
        duration: item.duration || 180,
        artworkUrl: item.album?.cover_medium || null,
        artworkHdUrl: item.album?.cover_big || item.album?.cover_medium || null,
        streamUrl: item.preview || null,
        source: 'deezer',
        isPreviewOnly: true,
        providerId: 'deezer',
      });
    }
  }

  if (itunesRes.status === 'fulfilled') {
    for (const item of itunesRes.value.results || []) {
      if (!item.trackId || !item.trackName || !item.artistName) continue;
      const art = item.artworkUrl100 || null;
      out.push({
        id: `itunes-${item.trackId}`,
        title: item.trackName.trim(),
        artist: item.artistName.trim(),
        album: item.collectionName,
        genre: item.primaryGenreName || 'Katalog Global',
        duration: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 180,
        artworkUrl: art,
        artworkHdUrl: art ? art.replace('100x100bb', '400x400bb') : null,
        streamUrl: item.previewUrl || null,
        source: 'itunes',
        isPreviewOnly: true,
        providerId: 'itunes',
      });
    }
  }

  return out.slice(0, limit);
}

/**
 * Parallel direct audio stream resolver using Promise.any across Piped + Invidious nodes (3s timeout each)
 */
async function resolveDirectAudioForVideo(
  videoId: string,
  quality: StreamQuality = 'normal'
): Promise<{
  streamUrl: string;
  duration?: number;
  providerLabel: string;
} | null> {
  const pipedAttempts = PIPED_INSTANCES.slice(0, 4).map(async (base) => {
    const data = await fetchJsonWithTimeout<{
      duration?: number;
      audioStreams?: Array<{ url?: string; mimeType?: string; bitrate?: number }>;
    }>(`${base}/streams/${encodeURIComponent(videoId)}`, 2800);

    const chosen = selectAudioStreamByQuality(data.audioStreams || [], quality);
    if (!chosen?.url) throw new Error('no stream');
    return {
      streamUrl: chosen.url,
      duration: data.duration,
      providerLabel: 'Piped Full Audio',
    };
  });

  const invidiousAttempts = INVIDIOUS_INSTANCES.slice(0, 3).map(async (base) => {
    const data = await fetchJsonWithTimeout<{
      lengthSeconds?: number;
      adaptiveFormats?: Array<{ url?: string; type?: string; bitrate?: string }>;
    }>(`${base}/api/v1/videos/${encodeURIComponent(videoId)}`, 2800);

    const audio = (data.adaptiveFormats || [])
      .filter((f) => f.url && f.type?.startsWith('audio/'))
      .map((f) => ({
        url: f.url,
        mimeType: f.type,
        bitrate: Number(f.bitrate || 0),
      }));
    const chosen = selectAudioStreamByQuality(audio, quality);
    if (!chosen?.url) throw new Error('no stream');
    return {
      streamUrl: chosen.url,
      duration: data.lengthSeconds,
      providerLabel: 'Invidious Full Audio',
    };
  });

  try {
    return await Promise.any([...pipedAttempts, ...invidiousAttempts]);
  } catch {
    return null;
  }
}

function dedupeServerTracks(list: NormalizedServerTrack[]): NormalizedServerTrack[] {
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const out: NormalizedServerTrack[] = [];

  for (const t of list) {
    if (seenIds.has(t.id)) continue;
    if (t.videoId && seenIds.has(`vid:${t.videoId}`)) continue;
    const key = `${t.title} ${t.artist}`
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '')
      .slice(0, 36);
    if (key && seenKeys.has(key)) continue;

    seenIds.add(t.id);
    if (t.videoId) seenIds.add(`vid:${t.videoId}`);
    if (key) seenKeys.add(key);
    out.push(t);
  }
  return out;
}

async function searchCatalogCombined(
  q: string,
  mode: string,
  limit: number,
  options?: { provider?: string; regionCode?: string; lang?: string; pageToken?: string }
): Promise<{
  tracks: NormalizedServerTrack[];
  source: string;
  nextPageToken?: string;
  providersUsed: string[];
}> {
  const provider = options?.provider || 'all';
  const regionCode = options?.regionCode;
  const lang = options?.lang;
  const pageToken = options?.pageToken;

  if (provider === 'youtube-api') {
    const ytApi = await searchViaYouTubeApi(q, limit, regionCode, lang, pageToken);
    return {
      tracks: ytApi.tracks,
      source: 'youtube-api',
      nextPageToken: ytApi.nextPageToken,
      providersUsed: ytApi.tracks.length > 0 ? ['youtube-api'] : [],
    };
  }
  if (provider === 'yt-page') {
    const ytPage = await searchViaYouTubePage(q, limit, regionCode, lang);
    return {
      tracks: ytPage,
      source: 'yt-page',
      providersUsed: ytPage.length > 0 ? ['yt-page'] : [],
    };
  }
  if (provider === 'jamendo') {
    const jam = await searchViaJamendo(q, limit);
    return {
      tracks: jam,
      source: 'jamendo',
      providersUsed: jam.length > 0 ? ['jamendo'] : [],
    };
  }
  if (provider === 'audius') {
    const aud = await searchViaAudius(q, limit);
    return {
      tracks: aud,
      source: 'audius',
      providersUsed: aud.length > 0 ? ['audius'] : [],
    };
  }

  // Parallel server fan-out: never wait serially across 5+ failing providers!
  const pipedFilter: 'music_songs' | 'videos' | 'all' =
    mode === 'official' ? 'music_songs' : 'all';

  const [ytApiRes, pipedRes, invidiousRes, ytPageRes, audiusRes, jamendoRes] =
    await Promise.allSettled([
      searchViaYouTubeApi(q, limit, regionCode, lang, pageToken),
      searchViaPiped(q, pipedFilter, limit),
      searchViaInvidious(q, limit),
      searchViaYouTubePage(q, limit, regionCode, lang),
      searchViaAudius(q, Math.min(8, limit)),
      searchViaJamendo(q, Math.min(6, limit)),
    ]);

  const providersUsed: string[] = [];
  const merged: NormalizedServerTrack[] = [];
  let nextPageToken: string | undefined;

  if (ytApiRes.status === 'fulfilled' && ytApiRes.value.tracks.length > 0) {
    merged.push(...ytApiRes.value.tracks);
    nextPageToken = ytApiRes.value.nextPageToken;
    providersUsed.push('youtube-api');
  }
  if (ytPageRes.status === 'fulfilled' && ytPageRes.value.length > 0) {
    merged.push(...ytPageRes.value);
    providersUsed.push('yt-page');
  }
  if (pipedRes.status === 'fulfilled' && pipedRes.value.length > 0) {
    merged.push(...pipedRes.value);
    providersUsed.push('piped');
  }
  if (invidiousRes.status === 'fulfilled' && invidiousRes.value.length > 0) {
    merged.push(...invidiousRes.value);
    providersUsed.push('invidious');
  }
  if (audiusRes.status === 'fulfilled' && audiusRes.value.length > 0) {
    merged.push(...audiusRes.value);
    providersUsed.push('audius');
  }
  if (jamendoRes.status === 'fulfilled' && jamendoRes.value.length > 0) {
    merged.push(...jamendoRes.value);
    providersUsed.push('jamendo');
  }

  const deduped = dedupeServerTracks(merged).slice(0, limit);
  return {
    tracks: deduped,
    source: providersUsed[0] || 'none',
    nextPageToken,
    providersUsed,
  };
}

/**
 * Registers all TAKT API routes on the given Express app (shared by server.ts & api/index.ts).
 */
export function registerApiRoutes(app: Express): void {
  const rlStore = createRateLimitStore();
  const checkGeneralLimit = (ip: string) => rlStore.consume(`gen:${ip}`, 160, 60_000);
  const checkUniqueSearchLimit = (ip: string) => rlStore.consume(`search_uniq:${ip}`, 30, 60_000);
  const checkSuggestLimit = (ip: string) => rlStore.consume(`sug:${ip}`, 120, 60_000);
  const checkHealthFreshLimit = (ip: string) => rlStore.consume(`health_fresh:${ip}`, 6, 60_000);
  const checkRecognizeLimit = (ip: string) => rlStore.consume(`rec:${ip}`, 15, 60_000);
  const checkRecognizeDailyLimit = (ip: string) => rlStore.consume(`rec_day:${ip}`, 30, 86_400_000);
  const checkImportLimit = (ip: string) => rlStore.consume(`imp:${ip}`, 15, 60_000);
  const checkProxyLimit = (ip: string) => rlStore.consume(`prx:${ip}`, 300, 60_000);

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    next();
  });

  // 1. Multi-Source Global Search (parallel fan-out, pagination, regional support)
  app.get('/api/catalog/search', async (req: Request, res: Response) => {
    const clientIp = getTrustedClientIp(req);
    const rl = await checkGeneralLimit(clientIp);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ tracks: [], error: 'Terlalu banyak permintaan. Coba lagi sebentar.' });
      return;
    }

    const parsedQuery = SearchQuerySchema.safeParse({
      q: typeof req.query.q === 'string' ? req.query.q : '',
      mode: typeof req.query.mode === 'string' ? req.query.mode : 'all',
      provider: typeof req.query.provider === 'string' ? req.query.provider : 'all',
      regionCode: typeof req.query.regionCode === 'string' ? req.query.regionCode.toUpperCase() : '',
      lang: typeof req.query.lang === 'string' ? req.query.lang.toLowerCase() : '',
      pageToken: typeof req.query.pageToken === 'string' ? req.query.pageToken.trim() : '',
      limit: req.query.limit ?? 16,
    });

    if (!parsedQuery.success) {
      res.status(400).json({ tracks: [], error: 'Parameter pencarian tidak valid (maks. 120 karakter).' });
      return;
    }

    const { q, mode, provider, regionCode, lang, pageToken, limit } = parsedQuery.data;
    const normalizedQ = q.toLowerCase().replace(/\s+/g, ' ');
    const cacheKey = `fullsearch_v6:${provider}:${mode}:${regionCode || ''}:${lang || ''}:${pageToken || ''}:${limit}:${normalizedQ}`;
    const cached = getCache<unknown>(cacheKey);
    if (cached) {
      res.setHeader('X-TAKT-Cache', 'HIT');
      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
      res.json(cached);
      return;
    }

    const uniqRl = await checkUniqueSearchLimit(clientIp);
    if (!uniqRl.allowed) {
      res.setHeader('Retry-After', String(uniqRl.retryAfterSec));
      res.status(429).json({
        tracks: [],
        error: 'Batas kueri pencarian unik tercapai (30/menit). Gunakan sumber langsung perangkat.',
      });
      return;
    }

    const ytQuotaOpen = serverQuotaGuard.isCircuitOpen('youtube');
    const payload = await searchCatalogCombined(q, mode, limit, {
      provider,
      regionCode: regionCode || undefined,
      lang: lang || undefined,
      pageToken: pageToken || undefined,
    });

    if (payload.tracks.length > 0) {
      const responseBody = ytQuotaOpen
        ? { ...payload, quotaNotice: 'Kuota harian YouTube API server hampir habis; memakai sumber langsung & cadangan.' }
        : payload;
      setCache(cacheKey, responseBody, SEARCH_CACHE_TTL_MS, SEARCH_STALE_TTL_MS);
      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
      res.setHeader('X-TAKT-Cache', 'MISS');
      res.json(responseBody);
      return;
    }

    const stale = getCache<unknown>(cacheKey, true);
    if (stale) {
      res.setHeader('X-TAKT-Cache', 'STALE');
      res.json(stale);
      return;
    }

    setCache(cacheKey, payload, NEGATIVE_CACHE_TTL_MS, NEGATIVE_CACHE_TTL_MS);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-TAKT-Cache', 'MISS');
    res.json(
      ytQuotaOpen
        ? { ...payload, quotaLimited: true, quotaNotice: 'Kuota harian server habis, memakai sumber langsung.' }
        : payload
    );
  });

  // 1b. iTunes & Deezer Metadata + 30s Preview Fallback (honestly marked isPreviewOnly: true)
  app.get('/api/catalog/metadata', async (req: Request, res: Response) => {
    const rl = await checkGeneralLimit(getTrustedClientIp(req));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ tracks: [], error: 'Terlalu banyak permintaan.' });
      return;
    }

    const q = String(req.query.q || '').trim().slice(0, 120);
    const limit = Math.min(16, Math.max(4, Number(req.query.limit) || 10));
    if (!q) {
      res.status(400).json({ tracks: [] });
      return;
    }

    const cacheKey = `meta_v1:${limit}:${q.toLowerCase()}`;
    const cached = getCache<{ tracks: NormalizedServerTrack[] }>(cacheKey);
    if (cached) {
      res.setHeader('Cache-Control', 'public, max-age=120, stale-while-revalidate=600');
      res.json(cached);
      return;
    }

    const tracks = dedupeServerTracks(await searchMetadataCatalog(q, limit));
    const payload = { tracks };
    if (tracks.length > 0) {
      setCache(cacheKey, payload, SEARCH_CACHE_TTL_MS);
      res.setHeader('Cache-Control', 'public, max-age=120, stale-while-revalidate=600');
    } else {
      setCache(cacheKey, payload, NEGATIVE_CACHE_TTL_MS, NEGATIVE_CACHE_TTL_MS);
    }
    res.json(payload);
  });

  // 1b-ii. Spotify Web API Catalog Status (never exposes secrets)
  app.get('/api/catalog/spotify/status', async (req: Request, res: Response) => {
    const rl = await checkGeneralLimit(getTrustedClientIp(req));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ configured: false });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.json({ configured: isServerSpotifyCatalogConfigured() });
  });

  // 1b-iii. Spotify Web API Official Catalog Search (server Client Credentials)
  app.get('/api/catalog/spotify', async (req: Request, res: Response) => {
    const clientIp = getTrustedClientIp(req);
    const rl = await checkGeneralLimit(clientIp);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ configured: isServerSpotifyCatalogConfigured(), tracks: [], source: 'spotify' });
      return;
    }

    const parsed = SpotifyCatalogQuerySchema.safeParse({
      q: typeof req.query.q === 'string' ? req.query.q : '',
      limit: req.query.limit ?? 15,
      market: typeof req.query.market === 'string' ? req.query.market.toUpperCase() : '',
    });

    if (!parsed.success) {
      res.status(400).json({
        configured: isServerSpotifyCatalogConfigured(),
        tracks: [],
        error: 'Parameter pencarian Spotify tidak valid.',
      });
      return;
    }

    if (!isServerSpotifyCatalogConfigured()) {
      res.setHeader('Cache-Control', 'public, max-age=120');
      res.json({ configured: false, tracks: [], source: 'spotify' });
      return;
    }

    const { q, limit, market } = parsed.data;
    const cacheKey = `spotify_cat_v1:${market || 'GLOBAL'}:${limit}:${q.toLowerCase().replace(/\s+/g, ' ')}`;
    const cached = getCache<{ configured: boolean; tracks: unknown[]; source: string }>(cacheKey);
    if (cached) {
      res.setHeader('Cache-Control', 'public, max-age=120, stale-while-revalidate=600');
      res.setHeader('X-TAKT-Cache', 'HIT');
      res.json(cached);
      return;
    }

    const uniqRl = await checkUniqueSearchLimit(clientIp);
    if (!uniqRl.allowed) {
      res.setHeader('Retry-After', String(uniqRl.retryAfterSec));
      res.status(429).json({ configured: true, tracks: [], source: 'spotify' });
      return;
    }

    const token = await getServerSpotifyAppToken();
    if (!token) {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ configured: true, tracks: [], source: 'spotify' });
      return;
    }

    try {
      const spParams = new URLSearchParams({
        q,
        type: 'track',
        limit: String(limit),
      });
      if (market) spParams.set('market', market);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4200);
      let spRes: globalThis.Response;
      try {
        spRes = await fetch(`https://api.spotify.com/v1/search?${spParams.toString()}`, {
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
          redirect: 'manual',
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }

      if (spRes.status === 401) {
        spotifyAppTokenCache = null;
      }
      if (!spRes.ok) {
        res.setHeader('Cache-Control', 'no-store');
        res.json({ configured: true, tracks: [], source: 'spotify' });
        return;
      }

      const raw = (await spRes.json()) as {
        tracks?: {
          items?: Array<{
            id?: string;
            name?: string;
            uri?: string;
            duration_ms?: number;
            external_ids?: { isrc?: string };
            artists?: Array<{ name?: string }>;
            album?: {
              name?: string;
              images?: Array<{ url?: string; width?: number; height?: number }>;
            };
          }>;
        };
      };

      const items = Array.isArray(raw.tracks?.items) ? raw.tracks!.items : [];
      const tracks = items
        .map((item) => {
          const spId = item?.id?.trim();
          const title = item?.name?.trim();
          if (!spId || !title) return null;
          const artist =
            (item.artists || [])
              .map((a) => a?.name?.trim())
              .filter(Boolean)
              .join(', ') || 'Unknown Artist';
          const imgs = (item.album?.images || [])
            .filter((im) => typeof im?.url === 'string' && im.url.startsWith('https://'))
            .sort((a, b) => (b.width || 0) - (a.width || 0));
          const artworkHdUrl = imgs[0]?.url || null;
          const artworkUrl =
            imgs.find((im) => (im.width || 0) >= 240 && (im.width || 0) <= 400)?.url ||
            imgs[Math.min(1, imgs.length - 1)]?.url ||
            artworkHdUrl;
          return {
            id: `sp-${spId}`,
            title,
            artist,
            album: item.album?.name?.trim() || undefined,
            genre: 'Spotify',
            duration: Math.max(15, Math.round((item.duration_ms || 0) / 1000) || 180),
            artworkUrl,
            artworkHdUrl,
            streamUrl: null,
            source: 'spotify',
            badge: 'resmi',
            isPreviewOnly: false,
            providerId: 'spotify',
            importMeta: {
              status: 'ready',
              originLabel: 'Spotify Catalog',
              isrc: item.external_ids?.isrc,
              externalUri: item.uri,
              matchedBy: 'direct',
            },
          };
        })
        .filter(Boolean);

      const payload = { configured: true, tracks, source: 'spotify' };
      if (tracks.length > 0) {
        setCache(cacheKey, payload, SEARCH_CACHE_TTL_MS, SEARCH_STALE_TTL_MS);
        res.setHeader('Cache-Control', 'public, max-age=120, stale-while-revalidate=600');
      } else {
        setCache(cacheKey, payload, NEGATIVE_CACHE_TTL_MS, NEGATIVE_CACHE_TTL_MS);
        res.setHeader('Cache-Control', 'no-store');
      }
      res.setHeader('X-TAKT-Cache', 'MISS');
      res.json(payload);
    } catch {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ configured: true, tracks: [], source: 'spotify' });
    }
  });

  // 1c. YouTube Autocomplete Suggestions Proxy
  app.get('/api/suggest', async (req: Request, res: Response) => {
    const rl = await checkSuggestLimit(getTrustedClientIp(req));
    if (!rl.allowed) {
      res.status(429).json({ suggestions: [] });
      return;
    }

    const q = String(req.query.q || '').trim().slice(0, 100);
    if (q.length < 2) {
      res.json({ suggestions: [] });
      return;
    }

    const cacheKey = `suggest_v1:${q.toLowerCase()}`;
    const cached = getCache<{ suggestions: string[] }>(cacheKey);
    if (cached) {
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json(cached);
      return;
    }

    try {
      const data = await fetchJsonWithTimeout<unknown[]>(
        `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(q)}`,
        2500
      );
      const rawList = Array.isArray(data) && Array.isArray(data[1]) ? data[1] : [];
      const suggestions = rawList
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .slice(0, 8);
      const payload = { suggestions };
      if (suggestions.length > 0) {
        setCache(cacheKey, payload, 15 * 60 * 1000);
      }
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json(payload);
    } catch {
      res.json({ suggestions: [] });
    }
  });

  // 1d. Source Diagnostics Endpoint (/api/health/sources)
  // NEVER invokes quota-bearing APIs (YouTube Data API, Jamendo, AudD, AcoustID).
  // fresh=1 only refreshes free HEAD probes and is strictly rate-limited to 6/min/client.
  app.get('/api/health/sources', async (req: Request, res: Response) => {
    const clientIp = getTrustedClientIp(req);
    const fresh = req.query.fresh === '1';

    if (fresh) {
      const freshRl = await checkHealthFreshLimit(clientIp);
      if (!freshRl.allowed) {
        res.setHeader('Retry-After', String(freshRl.retryAfterSec));
        res.status(429).json({ sources: [], error: 'Terlalu banyak pemeriksaan segar (maks 6/menit).' });
        return;
      }
    } else {
      const rl = await checkGeneralLimit(clientIp);
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        res.status(429).json({ sources: [], error: 'Terlalu banyak permintaan.' });
        return;
      }
    }

    const cacheKey = 'health_sources_v2';
    if (!fresh) {
      const cached = getCache<unknown>(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
    }

    async function headProbe(url: string, timeoutMs = 2000): Promise<'ok' | 'degraded' | 'down'> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const resp = await fetch(url, { method: 'HEAD', redirect: 'manual', signal: controller.signal });
        return resp.status < 500 ? 'ok' : 'degraded';
      } catch {
        return 'down';
      } finally {
        clearTimeout(timer);
      }
    }

    async function probe(
      id: string,
      label: string,
      fn: () => Promise<'ok' | 'degraded' | 'unconfigured' | 'down'>,
      detail?: string
    ) {
      const start = Date.now();
      try {
        const status = await fn();
        return { id, label, status, latencyMs: Date.now() - start, detail };
      } catch {
        return { id, label, status: 'down' as const, latencyMs: Date.now() - start, detail };
      }
    }

    const ytConfigured = Boolean(process.env.YOUTUBE_API_KEY?.trim());
    const ytQuota = serverQuotaGuard.getStatus('youtube');
    const jamConfigured = Boolean(process.env.JAMENDO_CLIENT_ID?.trim());
    const auddConfigured = Boolean(process.env.AUDD_API_TOKEN?.trim());
    const acoustIdConfigured = Boolean(process.env.ACOUSTID_API_KEY?.trim());

    const results = await Promise.all([
      probe(
        'youtube-api',
        'YouTube Data API v3',
        async () => (!ytConfigured ? 'unconfigured' : ytQuota.circuitOpen ? 'degraded' : 'ok'),
        !ytConfigured
          ? 'Opsional — isi YOUTUBE_API_KEY di env server'
          : ytQuota.circuitOpen
            ? `Kuota harian mencapai batas aman (${ytQuota.used}/${ytQuota.budget} unit)`
            : `Terkonfigurasi (${ytQuota.used}/${ytQuota.budget} unit terpakai)`
      ),
      probe(
        'piped-server',
        'Piped (Server)',
        async () => headProbe(PIPED_INSTANCES[0]),
        'Probe HEAD gratis ke node publik Piped'
      ),
      probe(
        'invidious-server',
        'Invidious (Server)',
        async () => headProbe(INVIDIOUS_INSTANCES[0]),
        'Probe HEAD gratis ke node publik Invidious'
      ),
      probe(
        'audius',
        'Audius Open Catalog',
        async () => headProbe('https://api.audius.co/v1/tracks/trending?limit=1&app_name=TAKT'),
        'MP3 penuh independen & remix'
      ),
      probe(
        'jamendo',
        'Jamendo CC Audio',
        async () => (jamConfigured ? 'ok' : 'unconfigured'),
        jamConfigured
          ? 'Terkonfigurasi (tanpa panggilan kuota saat diagnostik)'
          : 'Opsional — isi JAMENDO_CLIENT_ID di env server'
      ),
      probe(
        'lrclib',
        'LRCLIB Lirik Sinkron',
        async () => headProbe('https://lrclib.net/api/search?q=music'),
        'Pencocokan lirik tersinkron'
      ),
      probe(
        'acoustid',
        'AcoustID Sidik Jari Gratis',
        async () => (acoustIdConfigured ? 'ok' : 'unconfigured'),
        acoustIdConfigured
          ? 'Kunci AcoustID terkonfigurasi'
          : 'Opsional — isi ACOUSTID_API_KEY di env server'
      ),
      probe(
        'audd',
        'AudD Sidik Jari Audio',
        async () => (auddConfigured ? 'ok' : 'unconfigured'),
        auddConfigured
          ? 'Token AudD terkonfigurasi'
          : 'Opsional — tidak aktif (AUDD_API_TOKEN kosong)'
      ),
    ]);

    const payload = { checkedAt: Date.now(), sources: results };
    setCache(cacheKey, payload, 60_000, 300_000);
    res.setHeader('Cache-Control', 'no-store');
    res.json(payload);
  });

  // 2. TAKT LISTEN Layer 3 (Optional): Acoustic Fingerprint via AudD (daily limit + magic bytes)
  app.post(
    '/api/recognize/audio',
    express.json({ limit: '4mb' }),
    async (req: Request, res: Response) => {
      const clientIp = getTrustedClientIp(req);
      const rl = await checkRecognizeLimit(clientIp);
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        res.status(429).json({ matched: false, error: 'Batas deteksi audio sementara tercapai.' });
        return;
      }
      const dailyRl = await checkRecognizeDailyLimit(clientIp);
      if (!dailyRl.allowed) {
        res.setHeader('Retry-After', String(dailyRl.retryAfterSec));
        res.status(429).json({ matched: false, error: 'Batas harian deteksi audio untuk perangkat ini tercapai.' });
        return;
      }

      const auddToken = process.env.AUDD_API_TOKEN?.trim();
      if (!auddToken) {
        res.status(503).json({
          matched: false,
          notConfigured: true,
          error: 'Deteksi AudD tidak aktif pada server ini. Gunakan sidik jari AcoustID atau lirik.',
        });
        return;
      }
      if (!serverQuotaGuard.consume('audd', 1)) {
        res.status(503).json({
          matched: false,
          quotaLimited: true,
          error: 'Kuota harian server habis, memakai sumber langsung.',
        });
        return;
      }

      const body = req.body as { audioBase64?: unknown; mimeType?: unknown; durationSec?: unknown };
      if (typeof body?.audioBase64 !== 'string' || body.audioBase64.length < 256) {
        res.status(400).json({ matched: false, error: 'Sampel audio terlalu pendek atau tidak valid.' });
        return;
      }

      const durationSec = Number(body?.durationSec || 0);
      if (durationSec > 20) {
        res.status(400).json({ matched: false, error: 'Durasi sampel audio melebihi batas (maks. 20 detik).' });
        return;
      }

      const cleanedB64 = body.audioBase64.replace(/^data:audio\/[a-z0-9.+-]+;base64,/i, '').trim();
      if (cleanedB64.length > 3_600_000 || !/^[A-Za-z0-9+/=]+$/.test(cleanedB64)) {
        res.status(400).json({ matched: false, error: 'Format sampel audio tidak valid.' });
        return;
      }

      const audioBuffer = Buffer.from(cleanedB64, 'base64');
      if (!isValidAudioMagicBytes(audioBuffer)) {
        res.status(400).json({ matched: false, error: 'Header berkas audio tidak dikenali.' });
        return;
      }

      const allowedMime =
        typeof body.mimeType === 'string' && /^audio\/(webm|mp4|mpeg|ogg|wav)/i.test(body.mimeType)
          ? body.mimeType.split(';')[0]
          : 'audio/webm';

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);

      try {
        const ext = allowedMime.includes('mp4')
          ? 'm4a'
          : allowedMime.includes('ogg')
            ? 'ogg'
            : allowedMime.includes('wav')
              ? 'wav'
              : 'webm';

        const form = new FormData();
        form.append('api_token', auddToken);
        form.append('file', new Blob([audioBuffer], { type: allowedMime }), `sample.${ext}`);

        const auddRes = await fetch('https://api.audd.io/', {
          method: 'POST',
          body: form,
          signal: controller.signal,
        });

        if (!auddRes.ok) {
          res.json({ matched: false, quotaLimited: true });
          return;
        }

        const data = (await auddRes.json()) as {
          status?: string;
          error?: { error_code?: number; error_message?: string };
          result?: { title?: string; artist?: string; album?: string } | null;
        };

        if (data.status === 'error') {
          const code = data.error?.error_code;
          const isQuota = code === 900 || code === 901;
          res.json({
            matched: false,
            quotaLimited: isQuota,
            reason: isQuota ? 'Kuota AudD sedang padat — beralih ke pencocokan lirik.' : 'Deteksi AudD tidak dapat diproses.',
          });
          return;
        }

        if (data.result?.title) {
          const title = String(data.result.title).trim();
          const artist = String(data.result.artist || '').trim();
          const catalog = await searchCatalogCombined(`${title} ${artist}`.trim(), 'all', 8);
          res.json({
            matched: true,
            title,
            artist: artist || 'Unknown Artist',
            album: data.result.album ? String(data.result.album).trim() : undefined,
            method: 'audd',
            confidenceLabel: 'Sidik Jari Akustik (AudD)',
            tracks: catalog.tracks,
          });
          return;
        }

        res.json({ matched: false, quotaLimited: false });
      } catch {
        res.json({ matched: false, quotaLimited: true });
      } finally {
        clearTimeout(timer);
      }
    }
  );

  // 2a. TAKT LISTEN Layer 1 (Free): On-device Chromaprint fingerprint -> AcoustID lookup
  app.post(
    '/api/recognize/acoustid',
    express.json({ limit: '64kb' }),
    async (req: Request, res: Response) => {
      const clientIp = getTrustedClientIp(req);
      const rl = await checkRecognizeLimit(clientIp);
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        res.status(429).json({ matched: false, error: 'Terlalu banyak permintaan AcoustID.' });
        return;
      }

      const apiKey = process.env.ACOUSTID_API_KEY?.trim();
      if (!apiKey) {
        res.status(503).json({
          matched: false,
          notConfigured: true,
          error: 'Kunci AcoustID belum dikonfigurasi pada server.',
        });
        return;
      }
      if (!serverQuotaGuard.consume('acoustid', 1)) {
        res.status(503).json({
          matched: false,
          quotaLimited: true,
          error: 'Kuota harian AcoustID server habis.',
        });
        return;
      }

      const parsed = AcoustIdBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ matched: false, error: 'Sidik jari atau durasi tidak valid.' });
        return;
      }

      try {
        const params = new URLSearchParams({
          client: apiKey,
          meta: 'recordings',
          duration: String(parsed.data.duration),
          fingerprint: parsed.data.fingerprint,
        });
        const data = await fetchJsonWithTimeout<{
          status?: string;
          results?: Array<{
            score?: number;
            recordings?: Array<{
              title?: string;
              artists?: Array<{ name?: string }>;
            }>;
          }>;
        }>(`https://api.acoustid.org/v2/lookup?${params.toString()}`, 5000);

        const bestRecording = data.results
          ?.sort((a, b) => (b.score || 0) - (a.score || 0))
          .flatMap((r) => r.recordings || [])
          .find((rec) => rec.title);

        if (!bestRecording?.title) {
          res.json({ matched: false, tracks: [] });
          return;
        }

        const title = bestRecording.title.trim();
        const artist = (bestRecording.artists || []).map((a) => a.name).filter(Boolean).join(', ') || 'Unknown Artist';
        const catalog = await searchCatalogCombined(`${title} ${artist}`.trim(), 'all', 8);
        res.json({
          matched: true,
          title,
          artist,
          method: 'acoustid',
          confidenceLabel: 'Sidik Jari Akustik (AcoustID)',
          tracks: catalog.tracks,
        });
      } catch {
        res.status(502).json({ matched: false, error: 'Gagal menghubungi AcoustID.' });
      }
    }
  );

  // 2b. TAKT LISTEN Layer 2: Lyric / Hum Phrase Matcher via LRCLIB + TAKT Full Catalog
  app.get('/api/recognize/lyrics', async (req: Request, res: Response) => {
    const rl = await checkRecognizeLimit(getTrustedClientIp(req));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ matched: false, error: 'Terlalu banyak permintaan.' });
      return;
    }

    const q = String(req.query.q || '').trim().slice(0, 220);
    if (q.length < 3) {
      res.status(400).json({ matched: false, error: 'Potongan lirik terlalu singkat.' });
      return;
    }

    const cacheKey = `rec_lrc_v2:${q.toLowerCase()}`;
    const cached = getCache<unknown>(cacheKey);
    if (cached) {
      res.setHeader('Cache-Control', 'public, max-age=120');
      res.json(cached);
      return;
    }

    try {
      const lrcList = await fetchJsonWithTimeout<
        Array<{
          trackName?: string;
          artistName?: string;
          albumName?: string;
          plainLyrics?: string | null;
        }>
      >(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, 4500);

      const valid = (lrcList || []).filter((item) => item.trackName && item.artistName);
      if (valid.length > 0) {
        const words = q
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s]/gu, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 2);

        const scored = valid
          .map((item) => {
            const corpus = `${item.trackName} ${item.artistName} ${item.plainLyrics || ''}`.toLowerCase();
            let score = 0;
            if (corpus.includes(q.toLowerCase())) score += 10;
            for (const w of words) {
              if (corpus.includes(w)) score += 1;
            }
            return { item, score };
          })
          .sort((a, b) => b.score - a.score);

        const best = scored[0].item;
        const title = String(best.trackName).trim();
        const artist = String(best.artistName).trim();

        let matchedSnippet: string | undefined;
        if (best.plainLyrics) {
          const lines = best.plainLyrics.split('\n').map((l) => l.trim()).filter(Boolean);
          const hitLine = lines.find((line) =>
            words.some((w) => w.length >= 3 && line.toLowerCase().includes(w))
          );
          if (hitLine) matchedSnippet = hitLine.slice(0, 110);
        }

        const catalog = await searchCatalogCombined(`${title} ${artist}`, 'all', 8);
        const payload = {
          matched: true,
          title,
          artist,
          album: best.albumName ? String(best.albumName).trim() : undefined,
          method: 'lrclib',
          confidenceLabel: 'Pencocokan Lirik (LRCLIB)',
          matchedSnippet,
          tracks: catalog.tracks,
        };
        setCache(cacheKey, payload);
        res.setHeader('Cache-Control', 'public, max-age=120');
        res.json(payload);
        return;
      }
    } catch {
      // Fall through to catalog search
    }

    const direct = await searchCatalogCombined(q, 'all', 8);
    if (direct.tracks.length > 0) {
      const top = direct.tracks[0];
      const payload = {
        matched: true,
        title: top.title,
        artist: top.artist,
        method: 'catalog',
        confidenceLabel: 'Katalog Penuh TAKT',
        tracks: direct.tracks,
      };
      setCache(cacheKey, payload);
      res.json(payload);
      return;
    }

    res.json({ matched: false, tracks: [] });
  });

  // 3. Fast Parallel Full-Length Direct Stream Resolver (Promise.any Piped + Invidious -> Audius/Jamendo -> YouTube IFrame)
  app.get('/api/resolve-full-stream', async (req: Request, res: Response) => {
    const rl = await checkGeneralLimit(getTrustedClientIp(req));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ error: 'Terlalu banyak permintaan stream.' });
      return;
    }

    const rawVideoId = String(req.query.videoId || '').trim();
    const videoId = rawVideoId && isValidVideoId(rawVideoId) ? rawVideoId : '';
    const title = String(req.query.title || '').trim().slice(0, 180);
    const artist = String(req.query.artist || '').trim().slice(0, 120);
    const quality = normalizeStreamQuality(req.query.quality);

    if (rawVideoId && !videoId) {
      res.status(400).json({ error: 'ID video tidak valid.' });
      return;
    }

    const attachSignedProxy = (
      payload: { mode: string; streamUrl: string; duration?: number; providerLabel: string },
      vid: string
    ) => {
      const signedProxyUrl = buildSignedProxyPath(payload.streamUrl, {
        videoId: vid,
        kind: 'audio',
        ttlSec: 3600,
      });
      return signedProxyUrl
        ? { ...payload, signedProxyUrl, playableUrl: signedProxyUrl }
        : payload;
    };

    const cacheKey = `fullstream_v3:${quality}:${videoId || `${title}:${artist}`.toLowerCase()}`;
    const cached = getCache<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    if (videoId) {
      const direct = await resolveDirectAudioForVideo(videoId, quality);
      if (direct) {
        const result = attachSignedProxy(
          {
            mode: 'direct-audio',
            streamUrl: direct.streamUrl,
            duration: direct.duration,
            providerLabel: direct.providerLabel,
          },
          videoId
        );
        // Short 15m TTL for googlevideo URLs
        setCache(cacheKey, result, 15 * 60 * 1000, 15 * 60 * 1000);
        res.json(result);
        return;
      }
    }

    if (title) {
      const [audiusMatches, jamendoMatches] = await Promise.all([
        searchViaAudius(`${title} ${artist}`.trim(), 5),
        searchViaJamendo(`${title} ${artist}`.trim(), 4),
      ]);
      const norm = title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      const exactAudius = audiusMatches.find((t) => {
        const cand = t.title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
        return cand && norm && (cand.includes(norm.slice(0, 10)) || norm.includes(cand.slice(0, 10)));
      });
      if (exactAudius?.streamUrl) {
        const result = attachSignedProxy(
          {
            mode: 'direct-audio',
            streamUrl: exactAudius.streamUrl,
            duration: exactAudius.duration,
            providerLabel: 'Audius Full MP3',
          },
          exactAudius.id
        );
        setCache(cacheKey, result, 20 * 60 * 1000, 20 * 60 * 1000);
        res.json(result);
        return;
      }

      const exactJamendo = jamendoMatches.find((t) => {
        const cand = t.title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
        return cand && norm && (cand.includes(norm.slice(0, 10)) || norm.includes(cand.slice(0, 10)));
      });
      if (exactJamendo?.streamUrl) {
        const result = attachSignedProxy(
          {
            mode: 'direct-audio',
            streamUrl: exactJamendo.streamUrl,
            duration: exactJamendo.duration,
            providerLabel: 'Jamendo Full MP3',
          },
          exactJamendo.id
        );
        setCache(cacheKey, result, 20 * 60 * 1000, 20 * 60 * 1000);
        res.json(result);
        return;
      }
    }

    if (videoId) {
      res.json({
        mode: 'youtube-iframe',
        videoId,
        providerLabel: 'YouTube Full Audio',
      });
      return;
    }

    res.status(404).json({ error: 'Stream audio penuh tidak ditemukan.' });
  });

  // 4. LRCLIB Synchronized Lyrics Endpoints (v1 compatible + v2 scored matcher + captions)
  const resolveServerLrclib = async (input: {
    title: string;
    artist: string;
    album?: string;
    durationSec?: number;
  }) => {
    const variants = cleanTitleVariants(input.title, input.artist);
    if (variants.length === 0) {
      return {
        syncedLyrics: null,
        plainLyrics: null,
        instrumental: false,
        score: 0,
        matchedVariant: null as string | null,
      };
    }

    const dur = Math.round(input.durationSec || 0);
    const cacheKey = `takt:lyrics:${variants[0].title.toLowerCase()}::${variants[0].artist.toLowerCase()}::${dur > 0 ? Math.round(dur / 5) * 5 : 0}`;
    const cached = getCache<{
      syncedLyrics: string | null;
      plainLyrics: string | null;
      instrumental: boolean;
      trackName?: string;
      artistName?: string;
      albumName?: string;
      duration?: number;
      score?: number;
      matchedVariant?: string | null;
    }>(cacheKey);
    if (cached) return cached;

    const lrclibHeaders = {
      'User-Agent': LRCLIB_USER_AGENT,
      Accept: 'application/json',
    };

    const primary = variants[0];
    const gathered: LrclibCandidateLike[] = [];

    // Step 1: Precise `/api/get` with title + artist + album + duration
    if (primary.artist) {
      try {
        const params = new URLSearchParams({
          track_name: primary.title,
          artist_name: primary.artist,
        });
        if (input.album) params.set('album_name', input.album);
        if (dur >= 15 && dur <= 7200) params.set('duration', String(dur));
        const rawText = await fetchCappedText(
          `https://lrclib.net/api/get?${params.toString()}`,
          3800,
          MAX_LYRICS_UPSTREAM_BYTES,
          lrclibHeaders
        );
        const exact = JSON.parse(rawText) as LrclibCandidateLike;
        if (exact && (exact.syncedLyrics || exact.plainLyrics || exact.instrumental)) {
          gathered.push(exact);
          const bestExact = pickBestLrclibCandidate(
            { title: input.title, artist: input.artist, album: input.album, durationSec: dur },
            gathered,
            38
          );
          if (bestExact?.candidate.syncedLyrics) {
            const payload = {
              syncedLyrics: bestExact.candidate.syncedLyrics || null,
              plainLyrics: bestExact.candidate.plainLyrics || null,
              instrumental: Boolean(bestExact.candidate.instrumental),
              trackName: bestExact.candidate.trackName,
              artistName: bestExact.candidate.artistName,
              albumName: bestExact.candidate.albumName,
              duration: bestExact.candidate.duration,
              score: bestExact.score,
              matchedVariant: 'exact-get',
            };
            // Ephemeral in-memory cache only (15 min TTL; no persistent lyric storage per copyright rule)
            setCache(cacheKey, payload, 15 * 60 * 1000, 15 * 60 * 1000);
            return payload;
          }
        }
      } catch {
        // Proceed to scored `/api/search` across deterministic query variants
      }
    }

    // Step 2: Scored `/api/search` across clean variants (max 4)
    let matchedVariant: string | null = null;
    for (const v of variants.slice(0, 4)) {
      try {
        const q = v.artist ? `${v.title} ${v.artist}` : v.title;
        const rawText = await fetchCappedText(
          `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`,
          3800,
          MAX_LYRICS_UPSTREAM_BYTES,
          lrclibHeaders
        );
        const list = JSON.parse(rawText) as LrclibCandidateLike[];
        if (Array.isArray(list) && list.length > 0) {
          gathered.push(...list.slice(0, 20));
          const interim = pickBestLrclibCandidate(
            { title: input.title, artist: input.artist, album: input.album, durationSec: dur },
            gathered
          );
          if (interim?.candidate.syncedLyrics && interim.score >= 70) {
            matchedVariant = v.tag;
            break;
          }
        }
      } catch {
        // Continue to next variant
      }
    }

    const best = pickBestLrclibCandidate(
      { title: input.title, artist: input.artist, album: input.album, durationSec: dur },
      gathered
    );
    const payload = best
      ? {
          syncedLyrics: best.candidate.syncedLyrics || null,
          plainLyrics: best.candidate.plainLyrics || null,
          instrumental: Boolean(best.candidate.instrumental),
          trackName: best.candidate.trackName,
          artistName: best.candidate.artistName,
          albumName: best.candidate.albumName,
          duration: best.candidate.duration,
          score: best.score,
          matchedVariant: matchedVariant || 'scored-search',
        }
      : {
          syncedLyrics: null,
          plainLyrics: null,
          instrumental: false,
          score: 0,
          matchedVariant: null,
        };

    setCache(cacheKey, payload, 15 * 60 * 1000, 15 * 60 * 1000);
    return payload;
  };

  app.get('/api/lyrics', async (req: Request, res: Response) => {
    const rl = await checkGeneralLimit(getTrustedClientIp(req));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ syncedLyrics: null, plainLyrics: null, instrumental: false });
      return;
    }

    const parsed = LyricsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Judul lagu diperlukan.' });
      return;
    }

    const dur = parsed.data.durationSec ?? parsed.data.duration ?? 0;
    try {
      const payload = await resolveServerLrclib({
        title: parsed.data.title,
        artist: parsed.data.artist,
        album: parsed.data.album,
        durationSec: dur,
      });
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json(payload);
    } catch {
      res.json({ syncedLyrics: null, plainLyrics: null, instrumental: false });
    }
  });

  app.get('/api/lyrics/v2', async (req: Request, res: Response) => {
    const rl = await checkGeneralLimit(getTrustedClientIp(req));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ error: 'Terlalu banyak permintaan lirik.' });
      return;
    }

    const parsed = LyricsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Parameter pencarian lirik tidak valid.' });
      return;
    }

    const dur = parsed.data.durationSec ?? parsed.data.duration ?? 0;
    try {
      const payload = await resolveServerLrclib({
        title: parsed.data.title,
        artist: parsed.data.artist,
        album: parsed.data.album,
        durationSec: dur,
      });
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({
        ...payload,
        source: payload.syncedLyrics
          ? 'lrclib-synced'
          : payload.plainLyrics
            ? 'lrclib-plain'
            : null,
      });
    } catch {
      res.status(502).json({ error: 'Gagal mengambil lirik sementara waktu.' });
    }
  });

  // 4b. YouTube Captions Endpoint (R36 — manual preferred over auto, strictly sanitized)
  app.get('/api/lyrics/captions/:videoId', async (req: Request, res: Response) => {
    const rl = await checkGeneralLimit(getTrustedClientIp(req));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ error: 'Terlalu banyak permintaan caption.' });
      return;
    }

    const videoId = String(req.params.videoId || '').trim();
    if (!isValidVideoId(videoId)) {
      res.status(400).json({ error: 'ID video tidak valid.' });
      return;
    }

    const queryParsed = CaptionsQuerySchema.safeParse(req.query);
    if (!queryParsed.success) {
      res.status(400).json({ error: 'Parameter bahasa tidak valid.' });
      return;
    }

    const lang = queryParsed.data.lang || '';
    const cacheKey = `takt:lyrics:cap:${videoId}:${lang.toLowerCase()}`;
    const cached = getCache<unknown>(cacheKey);
    if (cached) {
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json(cached);
      return;
    }

    // Try Piped streams metadata first
    for (const base of PIPED_INSTANCES.slice(0, 3)) {
      try {
        const streamRaw = await fetchCappedText(
          `${base}/streams/${encodeURIComponent(videoId)}`,
          3500,
          MAX_LYRICS_UPSTREAM_BYTES
        );
        const data = JSON.parse(streamRaw) as {
          subtitles?: Array<{
            url?: string;
            code?: string;
            name?: string;
            autoGenerated?: boolean;
            mimeType?: string;
          }>;
        };
        const tracks: CaptionTrackInfo[] = (data.subtitles || [])
          .filter((s): s is Required<Pick<typeof s, 'url'>> & typeof s => Boolean(s.url))
          .map((s) => ({
            url: s.url,
            languageCode: s.code || 'en',
            name: s.name,
            autoGenerated: Boolean(s.autoGenerated),
            format: s.mimeType?.includes('json') ? 'json3' : 'vtt',
          }));
        const chosen = selectBestCaptionTrack(tracks, lang || undefined);
        if (!chosen) continue;

        const safeUrl = isAllowedCaptionHost(chosen.url, new URL(base).origin);
        if (!safeUrl) continue;

        const rawCaption = await fetchCappedText(safeUrl.toString(), 3500, MAX_CAPTION_BYTES);
        const lines = detectAndParseCaptionPayload(rawCaption, chosen.autoGenerated, chosen.format);
        if (lines.length >= 2) {
          const payload = {
            lines,
            isAuto: chosen.autoGenerated,
            language: chosen.languageCode,
            source: chosen.autoGenerated ? 'youtube-caption-auto' : 'youtube-caption-manual',
          };
          setCache(cacheKey, payload, 15 * 60 * 1000, 15 * 60 * 1000);
          res.setHeader('Cache-Control', 'public, max-age=300');
          res.json(payload);
          return;
        }
      } catch {
        // Try next instance
      }
    }

    // Fallback to Invidious captions API
    for (const base of INVIDIOUS_INSTANCES.slice(0, 2)) {
      try {
        const listRaw = await fetchCappedText(
          `${base}/api/v1/captions/${encodeURIComponent(videoId)}`,
          3500,
          MAX_LYRICS_UPSTREAM_BYTES
        );
        const data = JSON.parse(listRaw) as {
          captions?: Array<{ label?: string; language_code?: string; url?: string }>;
        };
        const tracks: CaptionTrackInfo[] = (data.captions || [])
          .filter((c): c is Required<Pick<typeof c, 'url'>> & typeof c => Boolean(c.url))
          .map((c) => ({
            url: c.url.startsWith('http') ? c.url : `${base}${c.url}`,
            languageCode: c.language_code || 'en',
            name: c.label,
            autoGenerated: /auto-generated|otomatis/i.test(c.label || ''),
            format: 'vtt',
          }));
        const chosen = selectBestCaptionTrack(tracks, lang || undefined);
        if (!chosen) continue;

        const safeUrl = isAllowedCaptionHost(chosen.url, new URL(base).origin);
        if (!safeUrl) continue;

        const rawCaption = await fetchCappedText(safeUrl.toString(), 3500, MAX_CAPTION_BYTES);
        const lines = detectAndParseCaptionPayload(rawCaption, chosen.autoGenerated, 'vtt');
        if (lines.length >= 2) {
          const payload = {
            lines,
            isAuto: chosen.autoGenerated,
            language: chosen.languageCode,
            source: chosen.autoGenerated ? 'youtube-caption-auto' : 'youtube-caption-manual',
          };
          setCache(cacheKey, payload, 15 * 60 * 1000, 15 * 60 * 1000);
          res.setHeader('Cache-Control', 'public, max-age=300');
          res.json(payload);
          return;
        }
      } catch {
        // Try next instance
      }
    }

    res.status(404).json({ error: 'Caption tidak ditemukan untuk video ini.', lines: [] });
  });

  // 5. Public YouTube / Spotify Playlist Link Importer (manual redirect + host & size guard)
  app.post(
    '/api/import-playlist',
    express.json({ limit: '64kb' }),
    async (req: Request, res: Response) => {
      const rl = await checkImportLimit(getTrustedClientIp(req));
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        res.status(429).json({ error: 'Terlalu banyak permintaan impor playlist.' });
        return;
      }

      const parsedBody = ImportPlaylistBodySchema.safeParse(req.body);
      const rawUrl = parsedBody.success ? parsedBody.data.url : '';
      const parsed = isSafePlaylistImportUrl(rawUrl);
      if (!parsed) {
        res.status(400).json({
          error: 'Tautan tidak didukung. Gunakan tautan publik YouTube (playlist/video) atau Spotify.',
        });
        return;
      }

      try {
        if (parsed.kind === 'youtube' && parsed.playlistId) {
          // Try Piped playlist API first, then YouTube playlist page
          for (const base of PIPED_INSTANCES.slice(0, 3)) {
            try {
              const pl = await fetchJsonWithTimeout<{
                name?: string;
                relatedStreams?: Array<{
                  url?: string;
                  title?: string;
                  uploaderName?: string;
                  duration?: number;
                }>;
              }>(`${base}/playlists/${encodeURIComponent(parsed.playlistId)}`, 3500);

              const tracks: NormalizedServerTrack[] = (pl.relatedStreams || [])
                .filter((it) => it.url && it.title)
                .slice(0, 40)
                .map((it) => {
                  const vid = (it.url || '').replace(/^\/watch\?v=/, '').split('&')[0];
                  return {
                    id: `yt-${vid}`,
                    videoId: vid,
                    title: (it.title || 'Untitled').trim(),
                    artist: (it.uploaderName || 'YouTube Audio').replace(/\s*-\s*Topic$/i, '').trim(),
                    genre: 'Impor YouTube',
                    duration: it.duration && it.duration > 0 ? it.duration : 210,
                    artworkUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
                    artworkHdUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
                    streamUrl: null,
                    source: 'youtube' as const,
                    providerId: 'piped-playlist',
                  };
                });

              if (tracks.length > 0) {
                res.json({
                  name: (pl.name || 'Playlist YouTube').slice(0, 80),
                  description: `Diimpor dari YouTube (${tracks.length} trek)`,
                  tracks,
                });
                return;
              }
            } catch {
              // Rotate
            }
          }

          // Fallback: fetch YouTube playlist HTML with safe manual redirects & size limit
          {
            const html = await fetchHtmlWithSafeRedirects(
              'youtube',
              `/playlist?list=${encodeURIComponent(parsed.playlistId)}&hl=en`,
              5000,
              2 * 1024 * 1024
            );
            const rawYtJson = extractJsonBetweenMarkers(html, 'var ytInitialData', ';</script>');
            if (rawYtJson) {
              const titleStart = html.indexOf('<title>');
              const titleEnd = titleStart >= 0 ? html.indexOf('</title>', titleStart + 7) : -1;
              const rawTitle = titleStart >= 0 && titleEnd > titleStart ? html.slice(titleStart + 7, titleEnd) : '';
              const plName = (rawTitle || 'Playlist YouTube').replace(/\s*-\s*YouTube$/i, '').trim();
              const seen = new Set<string>();
              const tracks: NormalizedServerTrack[] = [];
              let cursor = 0;
              while (tracks.length < 40) {
                const idx = rawYtJson.indexOf('"playlistVideoRenderer":{"videoId":"', cursor);
                if (idx < 0) break;
                const vidStart = idx + '"playlistVideoRenderer":{"videoId":"'.length;
                const vid = rawYtJson.slice(vidStart, vidStart + 11);
                cursor = vidStart + 11;
                if (!/^[A-Za-z0-9_-]{11}$/.test(vid) || seen.has(vid)) continue;
                const titleKey = '"title":{"runs":[{"text":"';
                const tIdx = rawYtJson.indexOf(titleKey, cursor);
                if (tIdx < 0 || tIdx - cursor > 1200) continue;
                const tStart = tIdx + titleKey.length;
                const tEnd = rawYtJson.indexOf('"', tStart);
                if (tEnd <= tStart) continue;
                const trackTitle = rawYtJson.slice(tStart, tEnd).replace(/\\u0026/g, '&').trim();
                seen.add(vid);
                tracks.push({
                  id: `yt-${vid}`,
                  videoId: vid,
                  title: trackTitle || 'YouTube Audio',
                  artist: 'YouTube Audio',
                  genre: 'Impor YouTube',
                  duration: 210,
                  artworkUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
                  artworkHdUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
                  streamUrl: null,
                  source: 'youtube',
                  providerId: 'yt-playlist',
                });
              }
              if (tracks.length > 0) {
                res.json({
                  name: plName.slice(0, 80),
                  description: `Diimpor dari YouTube (${tracks.length} trek)`,
                  tracks,
                  totalAvailable: tracks.length,
                  fetchedCount: tracks.length,
                  truncated: tracks.length >= 40,
                  sourceNote:
                    tracks.length >= 40
                      ? `${tracks.length} lagu pertama terambil dari halaman publik YouTube. Untuk daftar penuh, gunakan impor Berkas (CSV/M3U) atau Tempel Teks.`
                      : `${tracks.length} dari ${tracks.length} lagu terambil dari tautan publik YouTube.`,
                });
                return;
              }
            }
          }
        }

        if (parsed.kind === 'youtube' && parsed.videoId) {
          const oembed = await fetchJsonWithTimeout<{ title?: string; author_name?: string }>(
            `https://www.youtube.com/oembed?url=${encodeURIComponent(
              `https://www.youtube.com/watch?v=${parsed.videoId}`
            )}&format=json`,
            3500
          );
          const track: NormalizedServerTrack = {
            id: `yt-${parsed.videoId}`,
            videoId: parsed.videoId,
            title: (oembed.title || 'Lagu YouTube').trim(),
            artist: (oembed.author_name || 'YouTube Audio').replace(/\s*-\s*Topic$/i, '').trim(),
            genre: 'Impor YouTube',
            duration: 210,
            artworkUrl: `https://i.ytimg.com/vi/${parsed.videoId}/mqdefault.jpg`,
            artworkHdUrl: `https://i.ytimg.com/vi/${parsed.videoId}/hqdefault.jpg`,
            streamUrl: null,
            source: 'youtube',
            providerId: 'yt-oembed',
          };
          res.json({
            name: track.title.slice(0, 80),
            description: 'Diimpor dari tautan YouTube',
            tracks: [track],
            totalAvailable: 1,
            fetchedCount: 1,
            truncated: false,
            sourceNote: '1 dari 1 lagu terambil dari tautan YouTube.',
          });
          return;
        }

        if (parsed.kind === 'spotify' && parsed.spotifyType && parsed.spotifyId) {
          let rawEntries: Array<{
            title: string;
            artist: string;
            durationSec?: number;
            externalUri?: string;
          }> = [];
          let plName = 'Playlist Spotify';
          let totalAvailable = 0;

          {
            const html = await fetchHtmlWithSafeRedirects(
              'spotify',
              `/embed/${encodeURIComponent(parsed.spotifyType)}/${encodeURIComponent(parsed.spotifyId)}`,
              5000,
              2 * 1024 * 1024
            );
            const nextDataJson = extractJsonBetweenMarkers(html, 'id="__NEXT_DATA__"', '</script>');
            if (nextDataJson) {
              const json = JSON.parse(nextDataJson) as {
                props?: {
                  pageProps?: {
                    state?: {
                      data?: {
                        entity?: {
                          name?: string;
                          title?: string;
                          totalCount?: number;
                          tracks?: { total?: number };
                          artists?: Array<{ name?: string }>;
                          trackList?: Array<{
                            title?: string;
                            subtitle?: string;
                            duration?: number;
                            uri?: string;
                          }>;
                        };
                      };
                    };
                  };
                };
              };
              const entity = json?.props?.pageProps?.state?.data?.entity;
              plName = entity?.name || entity?.title || plName;
              if (Array.isArray(entity?.trackList) && entity.trackList.length > 0) {
                const validRows = entity.trackList.filter((t) => Boolean(t.title));
                const reportedTotal =
                  typeof entity.totalCount === 'number' && entity.totalCount >= validRows.length
                    ? entity.totalCount
                    : typeof entity.tracks?.total === 'number' && entity.tracks.total >= validRows.length
                      ? entity.tracks.total
                      : validRows.length;
                totalAvailable = reportedTotal;
                // I6: Never silently slice at 15! Return all embed items up to safe 500-item bound.
                rawEntries = validRows.slice(0, 500).map((t) => ({
                  title: String(t.title).trim().slice(0, 200),
                  artist: String(t.subtitle || '').trim().slice(0, 200) || 'Unknown Artist',
                  durationSec:
                    typeof t.duration === 'number' && t.duration > 0
                      ? Math.round(t.duration > 3600 ? t.duration / 1000 : t.duration)
                      : undefined,
                  externalUri: typeof t.uri === 'string' ? t.uri.slice(0, 120) : undefined,
                }));
              } else if (entity?.title || entity?.name) {
                totalAvailable = 1;
                rawEntries = [
                  {
                    title: String(entity.title || entity.name).trim().slice(0, 200),
                    artist:
                      (entity.artists || [])
                        .map((a) => a.name)
                        .filter(Boolean)
                        .join(', ')
                        .slice(0, 200) || 'Unknown Artist',
                  },
                ];
              }
            }
          }

          if (rawEntries.length === 0) {
            // Fallback to Spotify oEmbed title (single-item metadata only)
            const oe = await fetchJsonWithTimeout<{ title?: string }>(
              `https://open.spotify.com/oembed?url=${encodeURIComponent(parsed.url.toString())}`,
              3000
            );
            if (oe.title) {
              plName = oe.title;
              totalAvailable = 1;
              rawEntries = [{ title: oe.title.slice(0, 200), artist: 'Unknown Artist' }];
            }
          }

          if (rawEntries.length > 0) {
            const fetchedCount = rawEntries.length;
            const reportedTotal = Math.max(totalAvailable, fetchedCount);
            const embedCapped =
              parsed.spotifyType === 'playlist' &&
              (reportedTotal > fetchedCount || fetchedCount >= 100);
            const sourceNote =
              reportedTotal > fetchedCount
                ? `${fetchedCount} dari ${reportedTotal} lagu terambil dari pratinjau tautan publik Spotify. Untuk impor lengkap tanpa batas, gunakan Berkas (CSV/JSON).`
                : embedCapped
                  ? `${fetchedCount} lagu terambil (halaman embed publik Spotify dapat membatasi hingga ~100 lagu). Untuk impor lengkap, gunakan Berkas (CSV/JSON).`
                  : `${fetchedCount} dari ${reportedTotal} lagu terambil dari tautan publik Spotify.`;

            res.json({
              name: plName.slice(0, 80),
              description: `Diimpor dari Spotify (tautan publik · ${fetchedCount} lagu)`,
              tracks: [],
              rawEntries,
              totalAvailable: reportedTotal,
              fetchedCount,
              truncated: embedCapped,
              sourceNote,
            });
            return;
          }
        }

        res.status(404).json({
          error:
            'Playlist tidak ditemukan, bersifat privat, atau halaman publik tidak menyediakan daftar lagu. Gunakan impor Berkas (CSV/JSON) atau Tempel Teks.',
        });
      } catch {
        res.status(502).json({
          error:
            'Gagal membaca tautan playlist publik saat ini. Coba lagi nanti atau gunakan impor Berkas (CSV/JSON).',
        });
      }
    }
  );

  // 6. Media & Thumbnail Proxy (hardened: signed token for audio, content-type allowlist, CSP sandbox, byte limit)
  const handleMediaProxy = async (req: Request, res: Response) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.status(405).json({ error: 'Metode tidak diizinkan.' });
      return;
    }

    const rl = await checkProxyLimit(getTrustedClientIp(req));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ error: 'Terlalu banyak permintaan media.' });
      return;
    }

    const rawUrl = String(req.query.url || '').trim();
    const classified = classifyMediaUrl(rawUrl);
    if (!classified) {
      res.status(400).json({ error: 'URL media tidak valid.' });
      return;
    }

    const requestedKind = req.query.kind === 'image' ? 'image' : req.query.kind === 'audio' ? 'audio' : classified.kind;
    const safeUrl = requestedKind === 'image' ? isSafeImageUrl(rawUrl) : isSafeAudioUrl(rawUrl);
    if (!safeUrl) {
      res.status(400).json({ error: 'Host media tidak diizinkan untuk jenis permintaan ini.' });
      return;
    }

    // Audio/stream proxying ALWAYS requires a valid HMAC-SHA256 signed token
    if (requestedKind === 'audio') {
      if (!isProxySigningConfigured()) {
        res.status(503).json({ error: 'Proxy audio belum dikonfigurasi pada server produksi.' });
        return;
      }
      const token = typeof req.query.t === 'string' ? req.query.t.trim() : '';
      const exp = Number(req.query.exp || 0);
      const vid = typeof req.query.vid === 'string' ? req.query.vid.trim() : '';
      if (!token) {
        res.status(401).json({ error: 'Token proxy audio diperlukan.' });
        return;
      }
      const verified = verifyProxyToken(token, {
        videoId: vid,
        host: safeUrl.hostname.toLowerCase(),
        exp,
        kind: 'audio',
      });
      if (!verified.valid) {
        res.status(403).json({ error: 'Token proxy audio tidak valid atau kedaluwarsa.' });
        return;
      }
    }

    const maxBytes = requestedKind === 'image' ? MAX_IMAGE_BYTES : MAX_AUDIO_BYTES;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), requestedKind === 'image' ? 12_000 : 25_000);
    req.on('close', () => {
      clearTimeout(timeout);
      controller.abort();
    });

    try {
      const forwardHeaders: Record<string, string> = {
        'User-Agent': 'Mozilla/5.0 (compatible; TAKT-Audio-Lounge/4.0)',
      };
      if (typeof req.headers.range === 'string') {
        if (!isValidRangeHeader(req.headers.range)) {
          res.status(400).json({ error: 'Header Range tidak valid.' });
          return;
        }
        forwardHeaders.Range = req.headers.range;
      }

      const upstream = await fetchMediaWithSafeRedirects(safeUrl, forwardHeaders, controller.signal);
      clearTimeout(timeout);

      if (!upstream.ok && upstream.status !== 206) {
        const reason =
          upstream.status === 403
            ? 'PROXY_403'
            : upstream.status === 410
              ? 'STREAM_EXPIRED'
              : upstream.status === 404
                ? 'REMOVED'
                : `UPSTREAM_${upstream.status}`;
        res.setHeader('X-Takt-Reason', reason);
        res.status(upstream.status === 403 || upstream.status === 410 ? 502 : upstream.status).json({
          error: 'Aliran media tidak tersedia dari sumber.',
          reason,
        });
        return;
      }

      // Enforce strict Content-Type allowlist (blocks HTML, SVG, JS, XML)
      const ctDecision = evaluateMediaContentType(
        upstream.headers.get('content-type'),
        requestedKind,
        safeUrl.pathname
      );
      if (!ctDecision.allowed || !ctDecision.effectiveContentType || !ctDecision.kind) {
        res.setHeader('X-Takt-Reason', 'UNSUPPORTED_MEDIA_TYPE');
        res.status(415).json({ error: 'Jenis konten media dari sumber ditolak.' });
        return;
      }

      // Pre-check Content-Length against maxBytes
      const contentLength = Number(upstream.headers.get('content-length') || 0);
      if (Number.isFinite(contentLength) && contentLength > maxBytes) {
        res.setHeader('X-Takt-Reason', 'MEDIA_TOO_LARGE');
        res.status(413).json({ error: 'Ukuran media melebihi batas yang diizinkan.' });
        return;
      }

      res.status(upstream.status === 206 ? 206 : 200);
      applyMediaProxySecurityHeaders(res, ctDecision.kind, ctDecision.effectiveContentType);

      const safeCopyHeaders = ['content-length', 'content-range', 'accept-ranges', 'cache-control'];
      for (const h of safeCopyHeaders) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }

      const allowedOrigin = resolveAllowedCorsOrigin(req);
      if (allowedOrigin) {
        res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
        res.setHeader('Vary', 'Origin');
      }

      if (req.method === 'HEAD' || !upstream.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
      const limiter = createByteLimitTransform(maxBytes, () => {
        controller.abort();
        nodeStream.destroy();
      });

      const handleStreamError = () => {
        if (!res.headersSent) res.status(502).end();
        else res.end();
      };
      nodeStream.on('error', handleStreamError);
      limiter.on('error', handleStreamError);
      nodeStream.pipe(limiter).pipe(res);
    } catch {
      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(502).json({ error: 'Gagal meneruskan aliran media.' });
      }
    }
  };

  const mediaProxyRateLimit = rateLimit({
    windowMs: 60_000,
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => getTrustedClientIp(req),
    message: { error: 'Terlalu banyak permintaan media.' },
  });

  app.get('/api/media-proxy', mediaProxyRateLimit, handleMediaProxy);
  app.head('/api/media-proxy', mediaProxyRateLimit, handleMediaProxy);
}
