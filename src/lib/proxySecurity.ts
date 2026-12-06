/**
 * Shared SSRF protection, input validation, and quality-aware stream selection
 * used by both server.ts (Express/dev/prod) and api/index.ts (Vercel serverless).
 */

export type StreamQuality = 'low' | 'normal' | 'high';

export const ALLOWED_IMAGE_HOST_PATTERNS: readonly RegExp[] = [
  /(^|\.)scdn\.co$/i,
  /(^|\.)ytimg\.com$/i,
  /(^|\.)ggpht\.com$/i,
  /(^|\.)mzstatic\.com$/i,
  /(^|\.)dzcdn\.net$/i,
  /(^|\.)audiuscontent\.com$/i,
  /(^|\.)audius\.co$/i,
  /(^|\.)jamendo\.com$/i,
  /(^|\.)jamen\.do$/i,
  /^archive\.org$/i,
  /^[a-z0-9-]+\.archive\.org$/i,
  /^[a-z0-9-]+\.(theblueprint\.xyz|monophonic\.digital|figment\.io|staked\.cloud|cultur3stake\.com|blockdaemon\.com|creatornode\d*\.audius\.co)$/i,
];

export const VERIFIED_PIPED_INVIDIOUS_HOSTS: readonly string[] = [
  'api.piped.private.coffee',
  'pipedproxy.kavin.rocks',
  'pipedapi.kavin.rocks',
  'pipedapi.tokhmi.xyz',
  'api.piped.projectsegfau.lt',
  'pipedapi.leptons.xyz',
  'pipedapi.adminforge.de',
  'inv.nadeko.net',
  'invidious.nerdvpn.de',
  'yewtu.be',
  'yt.chocolatemoo53.com',
  'invidious.jing.rocks',
];

export const ALLOWED_AUDIO_HOST_PATTERNS: readonly RegExp[] = [
  /(^|\.)googlevideo\.com$/i,
  /(^|\.)audius\.co$/i,
  /(^|\.)audiuscontent\.com$/i,
  /(^|\.)jamendo\.com$/i,
  /(^|\.)jamen\.do$/i,
  /(^|\.)dzcdn\.net$/i,
  /(^|\.)mzstatic\.com$/i,
  /^audio-ssl\.itunes\.apple\.com$/i,
  /^archive\.org$/i,
  /^[a-z0-9-]+\.archive\.org$/i,
  /^[a-z0-9-]+\.(theblueprint\.xyz|monophonic\.digital|figment\.io|staked\.cloud|cultur3stake\.com|blockdaemon\.com|creatornode\d*\.audius\.co)$/i,
];

export const ALLOWED_PROXY_HOST_PATTERNS: readonly RegExp[] = [
  ...ALLOWED_AUDIO_HOST_PATTERNS,
  ...ALLOWED_IMAGE_HOST_PATTERNS,
];

function isVerifiedInstanceHost(host: string): boolean {
  return VERIFIED_PIPED_INVIDIOUS_HOSTS.includes(host);
}

function parseSafeHttpsUrl(rawUrl: string): URL | null {
  if (!rawUrl || rawUrl.length > 2048) return null;
  if (/[\r\n\0]/.test(rawUrl)) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.port && parsed.port !== '443') return null;

    const host = parsed.hostname.toLowerCase();
    // Reject trailing dots, punycode/IDN lookalikes, IPv6 brackets, or private/loopback hosts
    if (
      !host ||
      host.endsWith('.') ||
      host.includes('..') ||
      host.startsWith('[') ||
      host.includes('xn--') ||
      isPrivateOrLoopbackHost(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function isSafeImageUrl(rawUrl: string): URL | null {
  const parsed = parseSafeHttpsUrl(rawUrl);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  return ALLOWED_IMAGE_HOST_PATTERNS.some((re) => re.test(host)) ? parsed : null;
}

export function isSafeAudioUrl(rawUrl: string): URL | null {
  const parsed = parseSafeHttpsUrl(rawUrl);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  if (isVerifiedInstanceHost(host) || ALLOWED_AUDIO_HOST_PATTERNS.some((re) => re.test(host))) {
    return parsed;
  }
  return null;
}

export function classifyMediaUrl(rawUrl: string): { url: URL; kind: 'image' | 'audio' } | null {
  const parsed = parseSafeHttpsUrl(rawUrl);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  const pathLower = parsed.pathname.toLowerCase();

  // Dedicated image-only CDNs
  if (/(^|\.)(scdn\.co|ytimg\.com|ggpht\.com)$/i.test(host)) {
    return { url: parsed, kind: 'image' };
  }

  // Dedicated audio-only stream hosts
  if (/(^|\.)googlevideo\.com$/i.test(host) || isVerifiedInstanceHost(host)) {
    return { url: parsed, kind: 'audio' };
  }

  // Dual-use hosts (Audius, Jamendo, Deezer, iTunes, Archive): classify by path extension
  const isImageExt = /\.(jpg|jpeg|png|webp|avif|gif)$/i.test(pathLower) || pathLower.includes('/image');
  if (isImageExt && ALLOWED_IMAGE_HOST_PATTERNS.some((re) => re.test(host))) {
    return { url: parsed, kind: 'image' };
  }

  if (ALLOWED_AUDIO_HOST_PATTERNS.some((re) => re.test(host))) {
    return { url: parsed, kind: 'audio' };
  }

  if (ALLOWED_IMAGE_HOST_PATTERNS.some((re) => re.test(host))) {
    return { url: parsed, kind: 'image' };
  }

  return null;
}

function isPrivateOrLoopbackHost(host: string): boolean {
  const clean = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    clean === 'localhost' ||
    clean === '0.0.0.0' ||
    clean === '::1' ||
    clean === '::' ||
    clean.endsWith('.local') ||
    clean.endsWith('.internal')
  ) {
    return true;
  }

  // IPv4 private / link-local / loopback / CGNAT
  if (
    /^127\./.test(clean) ||
    /^10\./.test(clean) ||
    /^192\.168\./.test(clean) ||
    /^169\.254\./.test(clean) ||
    /^0\./.test(clean) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(clean) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(clean)
  ) {
    return true;
  }

  // IPv6 private / link-local / IPv4-mapped
  if (
    clean.startsWith('fc') ||
    clean.startsWith('fd') ||
    clean.startsWith('fe80') ||
    clean.startsWith('::ffff:')
  ) {
    return true;
  }

  // Raw numeric IPv4 / hex / octal representations (e.g. http://2130706433)
  if (/^\d+$/.test(clean) || /^0x[0-9a-f]+$/i.test(clean)) {
    return true;
  }

  return false;
}

export function isSafeMediaUrl(rawUrl: string): URL | null {
  const classified = classifyMediaUrl(rawUrl);
  return classified ? classified.url : null;
}

export interface SafePlaylistLink {
  kind: 'youtube' | 'spotify';
  url: URL;
  playlistId?: string;
  videoId?: string;
  spotifyType?: 'playlist' | 'track' | 'album';
  spotifyId?: string;
}

export function isSafePlaylistImportUrl(rawUrl: string): SafePlaylistLink | null {
  if (!rawUrl || rawUrl.length > 512) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.port && parsed.port !== '443') return null;

    const host = parsed.hostname.toLowerCase();
    if (isPrivateOrLoopbackHost(host)) return null;

    if (
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtu.be'
    ) {
      const list = parsed.searchParams.get('list') || '';
      const v =
        parsed.searchParams.get('v') ||
        (host === 'youtu.be' ? parsed.pathname.replace(/^\//, '').split('/')[0] : '');
      const playlistId = /^[A-Za-z0-9_-]{10,64}$/.test(list) ? list : undefined;
      const videoId = isValidVideoId(v) ? v : undefined;
      if (!playlistId && !videoId) return null;
      return { kind: 'youtube', url: parsed, playlistId, videoId };
    }

    if (host === 'open.spotify.com') {
      const m = parsed.pathname.match(
        /^\/(?:intl-[a-z]{2}(?:-[a-z]{2})?\/|embed\/)?(playlist|track|album)\/([A-Za-z0-9]{10,40})/i
      );
      if (!m) return null;
      return {
        kind: 'spotify',
        url: parsed,
        spotifyType: m[1].toLowerCase() as 'playlist' | 'track' | 'album',
        spotifyId: m[2],
      };
    }

    return null;
  } catch {
    return null;
  }
}

export function isValidVideoId(videoId: string): boolean {
  return /^[A-Za-z0-9_-]{6,20}$/.test(videoId);
}

export function isValidRangeHeader(rangeHeader: string): boolean {
  return /^bytes=\d*-\d*(,\s*\d*-\d*)*$/.test(rangeHeader.trim());
}

export function normalizeStreamQuality(raw: unknown): StreamQuality {
  if (raw === 'low' || raw === 'high') return raw;
  return 'normal';
}

export interface AudioStreamCandidate {
  url?: string;
  mimeType?: string;
  bitrate?: number;
}

/**
 * Picks the most appropriate audio stream bitrate based on user quality preference:
 * - low: lowest available >= 40kbps (saves mobile data)
 * - normal: balanced ~96-140kbps (default)
 * - high: highest available bitrate
 */
export function selectAudioStreamByQuality<T extends AudioStreamCandidate>(
  streams: T[],
  quality: StreamQuality = 'normal'
): T | null {
  const valid = streams.filter((s) => Boolean(s.url));
  if (valid.length === 0) return null;

  const mp4 = valid
    .filter((s) => s.mimeType?.toLowerCase().includes('audio/mp4'))
    .sort((a, b) => (a.bitrate || 0) - (b.bitrate || 0));

  const pool = mp4.length > 0 ? mp4 : [...valid].sort((a, b) => (a.bitrate || 0) - (b.bitrate || 0));

  if (quality === 'low') {
    return pool.find((s) => (s.bitrate || 0) >= 40_000) || pool[0];
  }

  if (quality === 'high') {
    return pool[pool.length - 1];
  }

  // Normal: balanced sweet spot around 96k-144k
  return (
    pool.find((s) => (s.bitrate || 0) >= 96_000 && (s.bitrate || 0) <= 160_000) ||
    pool.find((s) => (s.bitrate || 0) >= 64_000) ||
    pool[0]
  );
}

/**
 * Simple in-memory fixed-window rate limiter factory for API routes.
 */
export function createRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return function checkRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    const existing = hits.get(key);

    if (hits.size > 2000) {
      for (const [k, v] of hits.entries()) {
        if (now > v.resetAt) hits.delete(k);
      }
    }

    if (!existing || now > existing.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, retryAfterSec: 0 };
    }

    if (existing.count >= maxRequests) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }

    existing.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  };
}
