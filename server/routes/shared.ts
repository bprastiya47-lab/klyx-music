import type { Request } from 'express';
import { QuotaGuard } from '../limits';

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
}

export interface CacheItem {
  expiresAt: number;
  staleUntil: number;
  data: unknown;
}

const serverCache = new Map<string, CacheItem>();

export const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const SEARCH_STALE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours stale-if-error
export const NEGATIVE_CACHE_TTL_MS = 60 * 1000; // 60 seconds
export const DEFAULT_CACHE_TTL_MS = 15 * 60 * 1000;

export const serverQuotaGuard = new QuotaGuard();

export const PIPED_INSTANCES = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.tokhmi.xyz',
  'https://api.piped.projectsegfau.lt',
  'https://pipedapi.leptons.xyz',
  'https://pipedapi.adminforge.de',
];

export const INVIDIOUS_INSTANCES = [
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

export interface ServerRouteContext {
  checkGeneralLimit: (ip: string) => Promise<RateLimitResult>;
  checkUniqueSearchLimit: (ip: string) => Promise<RateLimitResult>;
  checkSuggestLimit: (ip: string) => Promise<RateLimitResult>;
  checkHealthFreshLimit: (ip: string) => Promise<RateLimitResult>;
  checkRecognizeLimit: (ip: string) => Promise<RateLimitResult>;
  checkRecognizeDailyLimit: (ip: string) => Promise<RateLimitResult>;
  checkImportLimit: (ip: string) => Promise<RateLimitResult>;
  checkProxyLimit: (ip: string) => Promise<RateLimitResult>;
}

export function getCache<T>(key: string, allowStale = false): T | null {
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

export function setCache(
  key: string,
  data: unknown,
  ttlMs = DEFAULT_CACHE_TTL_MS,
  staleMs = SEARCH_STALE_TTL_MS
): void {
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

export async function fetchCappedText(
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

export function resolveAllowedCorsOrigin(req: Request): string | null {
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

export function extractJsonBetweenMarkers(
  html: string,
  startMarker: string,
  endMarker: string
): string | null {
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

export async function fetchHtmlWithSafeRedirects(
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

export async function fetchJsonWithTimeout<T>(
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
