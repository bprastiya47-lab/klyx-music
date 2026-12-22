import type { Request } from 'express';
import { QuotaGuard } from '../limits.js';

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
    'https://refourx.vercel.app',
    'https://klyx.app',
    'https://www.klyx.app',
    'https://klyx-music.vercel.app',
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

/**
 * Retries transient async operations using exponential backoff with full jitter.
 * Honors `AbortSignal` immediately so rapid user navigation never piles up stale retries.
 */
export async function withExponentialBackoffJitter<T>(
  operation: (attempt: number) => Promise<T>,
  options?: {
    maxAttempts?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
    signal?: AbortSignal;
    shouldRetry?: (error: unknown, attempt: number) => boolean;
    randomFn?: () => number;
  }
): Promise<T> {
  const maxAttempts = Math.max(1, options?.maxAttempts ?? 3);
  const baseDelayMs = Math.max(20, options?.baseDelayMs ?? 150);
  const maxDelayMs = Math.max(baseDelayMs, options?.maxDelayMs ?? 4000);
  const randomFn = options?.randomFn ?? Math.random;
  const shouldRetry =
    options?.shouldRetry ??
    ((err: unknown) => {
      if (options?.signal?.aborted) return false;
      const msg = err instanceof Error ? err.message : String(err);
      return !/400|401|403|404|413|415/.test(msg);
    });

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (options?.signal?.aborted) {
      throw new Error('Aborted');
    }
    try {
      return await operation(attempt);
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !shouldRetry(err, attempt)) {
        throw err;
      }
      const cap = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt - 1));
      const jitterDelay = Math.max(10, Math.round(randomFn() * cap));
      await new Promise<void>((resolve, reject) => {
        if (options?.signal?.aborted) {
          reject(new Error('Aborted'));
          return;
        }
        const onAbort = () => {
          clearTimeout(timer);
          reject(new Error('Aborted'));
        };
        const timer = setTimeout(() => {
          options?.signal?.removeEventListener('abort', onAbort);
          resolve();
        }, jitterDelay);
        options?.signal?.addEventListener('abort', onAbort, { once: true });
      });
    }
  }
  throw lastError;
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
        'User-Agent': 'Mozilla/5.0 (compatible; ReFourX-Audio-Lounge/13.0)',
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

// ============================================================================
// STRICT SSRF GUARD (IPv4 private/loopback/link-local, IPv6 ::1/fe80/fc00/::ffff,
// obfuscated IP literals, and redirect hop re-validation)
// ============================================================================

function parseIpv4Octets(host: string): [number, number, number, number] | null {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    if (part.length > 1 && part.startsWith('0')) return null; // Reject octal
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    nums.push(n);
  }
  return [nums[0], nums[1], nums[2], nums[3]];
}

function isBlockedIpv4Octets([a, b]: [number, number, number, number]): boolean {
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 127) return true; // 127.0.0.0/8 (Loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (Link-local & Cloud Metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a >= 224) return true; // Multicast & Reserved
  return false;
}

/**
 * Returns true if the given hostname or IP literal targets loopback, link-local,
 * cloud metadata (169.254.169.254), RFC1918 private networks, IPv6 ::1/fe80/fc00,
 * or IPv4-mapped IPv6 private addresses.
 */
export function isBlockedSsrfHost(rawHostname: string): boolean {
  const host = String(rawHostname || '')
    .trim()
    .toLowerCase()
    .replace(/^\[/, '')
    .replace(/\]$/, '')
    .replace(/\.+$/, '');

  if (!host) return true;

  // Local / internal hostnames
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === 'metadata'
  ) {
    return true;
  }

  // Obfuscated integer / hex / octal IPv4 forms (e.g. 2130706433, 0x7f000001, 0177.0.0.1)
  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) {
    return true;
  }
  if (/^(\d+|0x[0-9a-f]+)(\.(\d+|0x[0-9a-f]+)){1,3}$/i.test(host)) {
    const octets = parseIpv4Octets(host);
    if (!octets) return true; // Octal/hex/short IPv4 -> always block
    return isBlockedIpv4Octets(octets);
  }

  // IPv6 checks
  if (host.includes(':')) {
    const cleanV6 = host.split('%')[0]; // Strip zone ID (e.g. fe80::1%eth0)
    if (
      cleanV6 === '::' ||
      cleanV6 === '::1' ||
      /^0{0,4}(:0{0,4}){6}:0{0,3}[01]$/.test(cleanV6)
    ) {
      return true;
    }

    // IPv4-mapped IPv6 dotted form (e.g. ::ffff:127.0.0.1 or ::ffff:169.254.169.254)
    const dottedMapped = cleanV6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (dottedMapped) {
      const octets = parseIpv4Octets(dottedMapped[1]);
      return !octets || isBlockedIpv4Octets(octets);
    }

    // IPv4-mapped IPv6 hex form (URL parser normalizes ::ffff:127.0.0.1 -> ::ffff:7f00:1)
    const hexMapped = cleanV6.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
    if (hexMapped) {
      const hi = parseInt(hexMapped[1], 16);
      const lo = parseInt(hexMapped[2], 16);
      const octets: [number, number, number, number] = [
        (hi >> 8) & 0xff,
        hi & 0xff,
        (lo >> 8) & 0xff,
        lo & 0xff,
      ];
      return isBlockedIpv4Octets(octets);
    }

    // IPv6 Link-Local (fe80::/10 -> fe80..febf), ULA (fc00::/7 -> fc..fd), Multicast (ff00::/8)
    const firstHextet = cleanV6.split(':')[0] || '';
    if (/^(fe[89ab]|fc|fd|ff)/i.test(firstHextet)) {
      return true;
    }
    // Deprecated site-local fec0::/10
    if (/^fe[cdef]/i.test(firstHextet)) {
      return true;
    }
  }

  return false;
}

/**
 * Validates that a URL is strictly http(s) without embedded credentials and does not
 * resolve syntactically to a blocked private/loopback/link-local/metadata host.
 */
export function validateSafeUpstreamUrl(
  rawUrl: string,
  options?: { allowHttp?: boolean }
): URL | null {
  try {
    const parsed = new URL(rawUrl);
    const allowedProtocol = options?.allowHttp
      ? parsed.protocol === 'https:' || parsed.protocol === 'http:'
      : parsed.protocol === 'https:';
    if (!allowedProtocol) return null;
    if (parsed.username || parsed.password) return null;
    if (isBlockedSsrfHost(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Fetches text/XML/JSON with manual redirect inspection so EVERY redirect hop
 * is re-validated against the strict SSRF guard.
 */
export async function fetchTextWithSafeRedirects(
  rawUrl: string,
  options?: {
    timeoutMs?: number;
    maxBytes?: number;
    maxRedirects?: number;
    allowHttp?: boolean;
    headers?: Record<string, string>;
  }
): Promise<{ text: string; finalUrl: string; contentType: string }> {
  const timeoutMs = options?.timeoutMs ?? 5000;
  const maxBytes = options?.maxBytes ?? 1_500_000;
  const maxRedirects = options?.maxRedirects ?? 3;
  const initial = validateSafeUpstreamUrl(rawUrl, { allowHttp: options?.allowHttp });
  if (!initial) {
    throw new Error('SSRF_BLOCKED_URL');
  }

  let current = initial;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    for (let hop = 0; hop <= maxRedirects; hop++) {
      const res = await fetch(current.toString(), {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; ReFourX-Audio-Lounge/13.0)',
          ...options?.headers,
        },
        redirect: 'manual',
        signal: controller.signal,
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) throw new Error('EMPTY_REDIRECT');
        const resolved = new URL(loc, current).toString();
        const safeNext = validateSafeUpstreamUrl(resolved, { allowHttp: options?.allowHttp });
        if (!safeNext) {
          throw new Error('SSRF_BLOCKED_REDIRECT');
        }
        current = safeNext;
        continue;
      }

      if (!res.ok) {
        throw new Error(`HTTP_${res.status}`);
      }
      const cl = Number(res.headers.get('content-length') || 0);
      if (cl > maxBytes) {
        throw new Error('RESPONSE_TOO_LARGE');
      }
      const text = await res.text();
      if (Buffer.byteLength(text, 'utf8') > maxBytes) {
        throw new Error('RESPONSE_TOO_LARGE');
      }
      return {
        text,
        finalUrl: current.toString(),
        contentType: res.headers.get('content-type') || '',
      };
    }
    throw new Error('TOO_MANY_REDIRECTS');
  } finally {
    clearTimeout(timer);
  }
}

// ============================================================================
// REQUEST COALESCING (SINGLEFLIGHT) & PARALLEL HEDGING
// ============================================================================

export class SingleflightCoalescer {
  private readonly inFlight = new Map<string, Promise<unknown>>();

  run<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const existing = this.inFlight.get(key) as Promise<T> | undefined;
    if (existing) {
      return existing;
    }
    const promise = Promise.resolve()
      .then(fn)
      .finally(() => {
        if (this.inFlight.get(key) === promise) {
          this.inFlight.delete(key);
        }
      });
    this.inFlight.set(key, promise);
    return promise;
  }

  get size(): number {
    return this.inFlight.size;
  }
}

export const serverSingleflight = new SingleflightCoalescer();

/**
 * Parallel hedging requests with strict per-upstream timeout and optional stagger delay.
 * Launches backup upstreams if earlier tasks are slow, returning the first successful value.
 */
export async function hedgeParallel<T>(
  tasks: ReadonlyArray<(signal: AbortSignal) => Promise<T>>,
  options?: {
    perTaskTimeoutMs?: number;
    staggerMs?: number;
    overallTimeoutMs?: number;
  }
): Promise<T> {
  if (tasks.length === 0) {
    throw new Error('NO_HEDGE_TASKS');
  }

  const perTaskTimeoutMs = Math.max(50, options?.perTaskTimeoutMs ?? 3000);
  const staggerMs = Math.max(0, options?.staggerMs ?? 0);
  const overallTimeoutMs = Math.max(perTaskTimeoutMs, options?.overallTimeoutMs ?? perTaskTimeoutMs + 1500);

  const controllers: AbortController[] = [];
  let settled = false;

  const cancelAll = () => {
    for (const c of controllers) {
      try {
        c.abort();
      } catch {
        // Ignore abort errors
      }
    }
  };

  const runTask = (task: (signal: AbortSignal) => Promise<T>, delayMs: number): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const ctrl = new AbortController();
      controllers.push(ctrl);

      let taskTimer: ReturnType<typeof setTimeout> | null = null;
      const startTimer = setTimeout(() => {
        if (settled) {
          reject(new Error('HEDGE_SETTLED'));
          return;
        }
        taskTimer = setTimeout(() => {
          ctrl.abort();
          reject(new Error('HEDGE_TASK_TIMEOUT'));
        }, perTaskTimeoutMs);

        Promise.resolve()
          .then(() => task(ctrl.signal))
          .then(
            (val) => {
              if (taskTimer) clearTimeout(taskTimer);
              resolve(val);
            },
            (err) => {
              if (taskTimer) clearTimeout(taskTimer);
              reject(err);
            }
          );
      }, delayMs);

      ctrl.signal.addEventListener(
        'abort',
        () => {
          clearTimeout(startTimer);
          if (taskTimer) clearTimeout(taskTimer);
          reject(new Error('HEDGE_ABORTED'));
        },
        { once: true }
      );
    });

  let overallTimer: ReturnType<typeof setTimeout> | null = null;
  try {
    const race = Promise.any(tasks.map((t, idx) => runTask(t, idx * staggerMs)));
    const timeoutGuard = new Promise<never>((_resolve, reject) => {
      overallTimer = setTimeout(() => {
        cancelAll();
        reject(new Error('HEDGE_OVERALL_TIMEOUT'));
      }, overallTimeoutMs);
    });
    const winner = await Promise.race([race, timeoutGuard]);
    settled = true;
    cancelAll();
    return winner;
  } finally {
    settled = true;
    if (overallTimer) clearTimeout(overallTimer);
    cancelAll();
  }
}

// ============================================================================
// WEAK ETAG + STALE-WHILE-REVALIDATE JSON RESPONDER
// ============================================================================

export function computeWeakEtag(payload: string): string {
  // Fast deterministic FNV-1a + length weak ETag (zero crypto overhead on hot path)
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 16777619);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 2246822519);
  }
  return `W/"${payload.length.toString(16)}-${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}"`;
}

export function sendJsonWithEtag(
  req: Request,
  res: {
    setHeader: (name: string, value: string) => void;
    status: (code: number) => { end: () => void; send: (body: string) => void };
  },
  payload: unknown,
  cacheControl = 'public, max-age=60, stale-while-revalidate=300'
): void {
  const serialized = JSON.stringify(payload);
  const etag = computeWeakEtag(serialized);
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', cacheControl);

  const ifNoneMatch = String(req.headers['if-none-match'] || '').trim();
  if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === '*')) {
    res.status(304).end();
    return;
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.status(200).send(serialized);
}
