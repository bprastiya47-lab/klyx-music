/**
 * Optional "Sumber Pribadi" (Self-Hosted Bridge) client connector for advanced users.
 * Supports Navidrome / Subsonic API, Jellyfin, WebDAV, and generic HTTPS APIs.
 * Strictly requires HTTPS, rejects loopback/private/LAN hosts, never embeds credentials
 * in URLs, and uses salted Subsonic token auth or bearer/API headers.
 */
import type { Track } from '../types/music';
import { readSafeStorage, writeSafeStorage } from '../utils/safeStorage';

export type SelfHostedProviderType = 'navidrome' | 'subsonic' | 'jellyfin' | 'webdav' | 'custom';

export interface PrivateSourceConfig {
  enabled: boolean;
  provider: SelfHostedProviderType;
  baseUrl: string;
  username?: string;
  /** API Key (Jellyfin), password/token (Subsonic/Navidrome/WebDAV), or Bearer token */
  token: string;
  /** Optional Jellyfin User ID for library browsing */
  userId?: string;
}

export interface PrivateSourceConnectionTestResult {
  ok: boolean;
  provider: SelfHostedProviderType;
  latencyMs: number;
  serverVersion?: string;
  message: string;
}

const STORAGE_KEY = 'takt_private_source_v1';
const SUBSONIC_API_VERSION = '1.16.1';
const SUBSONIC_CLIENT_NAME = 'ReFourX';

function isPrivateOrLoopbackHost(host: string): boolean {
  const clean = host.toLowerCase().replace(/^\[|\]$/g, '');
  return (
    !clean ||
    clean === 'localhost' ||
    clean === '0.0.0.0' ||
    clean === '::1' ||
    clean.endsWith('.local') ||
    clean.endsWith('.internal') ||
    /^127\./.test(clean) ||
    /^10\./.test(clean) ||
    /^192\.168\./.test(clean) ||
    /^169\.254\./.test(clean) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(clean) ||
    clean.startsWith('fc') ||
    clean.startsWith('fd') ||
    clean.startsWith('fe80') ||
    clean.startsWith('::ffff:')
  );
}

export function validatePrivateSourceUrl(
  rawUrl: string
): { valid: boolean; normalized?: string; reason?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { valid: false, reason: 'URL Sumber Pribadi wajib diisi.' };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return { valid: false, reason: 'Sumber Pribadi wajib menggunakan HTTPS.' };
    }
    if (parsed.username || parsed.password) {
      return { valid: false, reason: 'Jangan menyertakan kredensial pada URL.' };
    }
    if (isPrivateOrLoopbackHost(parsed.hostname)) {
      return {
        valid: false,
        reason:
          'Host lokal/privat tidak diizinkan; gunakan domain HTTPS publik (mis. Cloudflare Tunnel).',
      };
    }
    return { valid: true, normalized: parsed.origin + parsed.pathname.replace(/\/+$/, '') };
  } catch {
    return { valid: false, reason: 'Format URL tidak valid.' };
  }
}

export function loadPrivateSourceConfig(): PrivateSourceConfig {
  try {
    const raw = readSafeStorage(STORAGE_KEY);
    if (!raw) {
      return { enabled: false, provider: 'navidrome', baseUrl: '', username: '', token: '' };
    }
    const parsed = JSON.parse(raw) as Partial<PrivateSourceConfig>;
    const validProviders: SelfHostedProviderType[] = [
      'navidrome',
      'subsonic',
      'jellyfin',
      'webdav',
      'custom',
    ];
    const provider =
      parsed.provider && validProviders.includes(parsed.provider) ? parsed.provider : 'navidrome';
    return {
      enabled: Boolean(parsed.enabled),
      provider,
      baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl : '',
      username: typeof parsed.username === 'string' ? parsed.username : '',
      token: typeof parsed.token === 'string' ? parsed.token : '',
      userId: typeof parsed.userId === 'string' ? parsed.userId : undefined,
    };
  } catch {
    return { enabled: false, provider: 'navidrome', baseUrl: '', username: '', token: '' };
  }
}

export function savePrivateSourceConfig(config: PrivateSourceConfig): void {
  writeSafeStorage(
    STORAGE_KEY,
    JSON.stringify({
      enabled: Boolean(config.enabled),
      provider: config.provider || 'navidrome',
      baseUrl: (config.baseUrl || '').trim(),
      username: (config.username || '').trim(),
      token: config.token || '',
      ...(config.userId ? { userId: config.userId.trim() } : {}),
    })
  );
}

/**
 * Pure RFC 1321 MD5 implementation used strictly for the Subsonic/Navidrome
 * salted token protocol (`t = md5(password + salt)`), avoiding plaintext password transmission.
 */
function md5Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = (((bytes.length + 8) >> 6) + 1) << 6;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, bitLen >>> 0, true);
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  const rotl = (x: number, c: number) => ((x << c) | (x >>> (32 - c))) >>> 0;

  for (let offset = 0; offset < paddedLen; offset += 64) {
    const M = new Uint32Array(16);
    for (let j = 0; j < 16; j++) {
      M[j] = view.getUint32(offset + j * 4, true);
    }

    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i++) {
      let F = 0;
      let g = 0;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      F = (F + A + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + rotl(F, s[i])) >>> 0;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new DataView(new ArrayBuffer(16));
  out.setUint32(0, a0, true);
  out.setUint32(4, b0, true);
  out.setUint32(8, c0, true);
  out.setUint32(12, d0, true);
  return Array.from(new Uint8Array(out.buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateSalt(length = 12): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const arr = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < length; i++) arr[i] = (Date.now() + i * 37) % 256;
  }
  return Array.from(arr, (b) => alphabet[b % alphabet.length]).join('');
}

/**
 * Builds authenticated Subsonic/Navidrome REST query parameters using salted token auth
 * (`t = md5(password + salt)`), never placing raw passwords in query strings.
 */
export function buildSubsonicEndpointUrl(
  baseUrl: string,
  endpoint: string,
  config: Pick<PrivateSourceConfig, 'username' | 'token'>,
  extraParams?: Record<string, string>,
  saltOverride?: string
): string | null {
  const checked = validatePrivateSourceUrl(baseUrl);
  if (!checked.valid || !checked.normalized) return null;
  const cleanEndpoint = endpoint.replace(/^\/+/, '');
  const salt = saltOverride || generateSalt(12);
  const authToken = md5Hex(`${config.token || ''}${salt}`);
  const params = new URLSearchParams({
    u: (config.username || '').trim(),
    t: authToken,
    s: salt,
    v: SUBSONIC_API_VERSION,
    c: SUBSONIC_CLIENT_NAME,
    f: 'json',
    ...(extraParams || {}),
  });
  return `${checked.normalized}/rest/${cleanEndpoint}?${params.toString()}`;
}

/**
 * Builds Jellyfin Authorization headers safely without exposing API keys in URLs.
 */
export function buildJellyfinAuthHeaders(apiKey: string): Record<string, string> {
  const cleanKey = (apiKey || '').replace(/[\r\n"]/g, '').trim();
  return {
    Accept: 'application/json',
    'X-Emby-Token': cleanKey,
    Authorization: `MediaBrowser Client="ReFourX", Device="Web", DeviceId="refourx-bridge", Version="13.0", Token="${cleanKey}"`,
  };
}

/**
 * Builds WebDAV Authorization header (Bearer or Basic) without putting credentials in URLs.
 */
export function buildWebDavAuthHeaders(
  username: string | undefined,
  token: string
): Record<string, string> {
  const cleanToken = (token || '').replace(/[\r\n]/g, '');
  if (username && username.trim()) {
    const raw = `${username.trim()}:${cleanToken}`;
    const encoded =
      typeof btoa === 'function'
        ? btoa(unescape(encodeURIComponent(raw)))
        : Buffer.from(raw, 'utf8').toString('base64');
    return { Authorization: `Basic ${encoded}` };
  }
  if (cleanToken) {
    return { Authorization: `Bearer ${cleanToken}` };
  }
  return {};
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Tests connectivity and authentication against Navidrome/Subsonic, Jellyfin, WebDAV, or custom HTTPS bridge.
 */
export async function testPrivateSourceConnection(
  config: PrivateSourceConfig,
  fetchFn: FetchLike = (url, init) => fetch(url, init)
): Promise<PrivateSourceConnectionTestResult> {
  const started = Date.now();
  const checked = validatePrivateSourceUrl(config.baseUrl);
  if (!checked.valid || !checked.normalized) {
    return {
      ok: false,
      provider: config.provider,
      latencyMs: Date.now() - started,
      message: checked.reason || 'URL tidak valid.',
    };
  }

  const base = checked.normalized;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);

  try {
    if (config.provider === 'navidrome' || config.provider === 'subsonic') {
      const url = buildSubsonicEndpointUrl(base, 'ping.view', config);
      if (!url) {
        return {
          ok: false,
          provider: config.provider,
          latencyMs: Date.now() - started,
          message: 'Gagal menyusun URL Subsonic.',
        };
      }
      const res = await fetchFn(url, { method: 'GET', signal: ctrl.signal });
      if (!res.ok) {
        return {
          ok: false,
          provider: config.provider,
          latencyMs: Date.now() - started,
          message: `Server merespons HTTP ${res.status}. Periksa URL dan kredensial.`,
        };
      }
      const json = (await res.json()) as {
        'subsonic-response'?: {
          status?: string;
          version?: string;
          serverVersion?: string;
          type?: string;
          error?: { message?: string };
        };
      };
      const sr = json['subsonic-response'];
      if (sr?.status === 'ok') {
        const ver = sr.serverVersion || sr.version || 'Subsonic';
        return {
          ok: true,
          provider: config.provider,
          latencyMs: Date.now() - started,
          serverVersion: ver,
          message: `Terhubung ke ${sr.type || 'Navidrome/Subsonic'} (${ver}).`,
        };
      }
      return {
        ok: false,
        provider: config.provider,
        latencyMs: Date.now() - started,
        message: sr?.error?.message || 'Autentikasi Subsonic ditolak.',
      };
    }

    if (config.provider === 'jellyfin') {
      const res = await fetchFn(`${base}/System/Info`, {
        method: 'GET',
        headers: buildJellyfinAuthHeaders(config.token),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        return {
          ok: false,
          provider: 'jellyfin',
          latencyMs: Date.now() - started,
          message: `Jellyfin menolak permintaan (HTTP ${res.status}). Periksa API Key.`,
        };
      }
      const info = (await res.json()) as { ServerName?: string; Version?: string };
      return {
        ok: true,
        provider: 'jellyfin',
        latencyMs: Date.now() - started,
        serverVersion: info.Version,
        message: `Terhubung ke Jellyfin ${info.ServerName || ''} (${info.Version || 'OK'}).`.trim(),
      };
    }

    if (config.provider === 'webdav') {
      const res = await fetchFn(`${base}/`, {
        method: 'PROPFIND',
        headers: {
          ...buildWebDavAuthHeaders(config.username, config.token),
          Depth: '0',
        },
        signal: ctrl.signal,
      });
      if (res.status === 207 || res.ok) {
        return {
          ok: true,
          provider: 'webdav',
          latencyMs: Date.now() - started,
          serverVersion: 'WebDAV',
          message: 'Koneksi WebDAV HTTPS berhasil diverifikasi.',
        };
      }
      return {
        ok: false,
        provider: 'webdav',
        latencyMs: Date.now() - started,
        message: `WebDAV merespons HTTP ${res.status}. Periksa hak akses dan header CORS.`,
      };
    }

    const res = await fetchFn(`${base}/health`, {
      method: 'GET',
      headers: config.token ? { Authorization: `Bearer ${config.token}` } : undefined,
      signal: ctrl.signal,
    });
    return {
      ok: res.ok,
      provider: 'custom',
      latencyMs: Date.now() - started,
      message: res.ok
        ? 'Koneksi server pribadi HTTPS berhasil.'
        : `Server merespons HTTP ${res.status}.`,
    };
  } catch (err) {
    const aborted = err instanceof DOMException && err.name === 'AbortError';
    return {
      ok: false,
      provider: config.provider,
      latencyMs: Date.now() - started,
      message: aborted
        ? 'Waktu koneksi habis (>8 detik). Pastikan server aktif dan mengizinkan CORS.'
        : 'Gagal menjangkau server pribadi. Periksa alamat HTTPS dan koneksi jaringan.',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Searches tracks from a configured Navidrome/Subsonic or Jellyfin self-hosted library.
 */
export async function searchSelfHostedTracks(
  config: PrivateSourceConfig,
  query: string,
  limit = 20,
  fetchFn: FetchLike = (url, init) => fetch(url, init)
): Promise<Track[]> {
  if (!config.enabled || !query.trim()) return [];
  const checked = validatePrivateSourceUrl(config.baseUrl);
  if (!checked.valid || !checked.normalized) return [];
  const base = checked.normalized;

  if (config.provider === 'navidrome' || config.provider === 'subsonic') {
    const url = buildSubsonicEndpointUrl(base, 'search3.view', config, {
      query: query.trim(),
      songCount: String(Math.max(1, Math.min(50, limit))),
      albumCount: '0',
      artistCount: '0',
    });
    if (!url) return [];
    const res = await fetchFn(url);
    if (!res.ok) return [];
    const json = (await res.json()) as {
      'subsonic-response'?: {
        status?: string;
        searchResult3?: {
          song?: Array<{
            id: string;
            title?: string;
            artist?: string;
            album?: string;
            genre?: string;
            duration?: number;
            year?: number;
            coverArt?: string;
          }>;
        };
      };
    };
    const songs = json['subsonic-response']?.searchResult3?.song || [];
    return songs.map((s) => ({
      id: `subsonic:${s.id}`,
      title: s.title || 'Untitled',
      artist: s.artist || 'Unknown Artist',
      album: s.album,
      genre: s.genre || 'Self-Hosted',
      duration: Number(s.duration) || 0,
      releaseYear: typeof s.year === 'number' ? s.year : undefined,
      artworkUrl: s.coverArt
        ? buildSubsonicEndpointUrl(base, 'getCoverArt.view', config, { id: s.coverArt })
        : null,
      streamUrl: buildSubsonicEndpointUrl(base, 'stream.view', config, { id: s.id }),
      source: 'local' as const,
      providerId: config.provider,
    }));
  }

  if (config.provider === 'jellyfin') {
    const params = new URLSearchParams({
      searchTerm: query.trim(),
      IncludeItemTypes: 'Audio',
      Recursive: 'true',
      Limit: String(Math.max(1, Math.min(50, limit))),
    });
    const res = await fetchFn(`${base}/Items?${params.toString()}`, {
      headers: buildJellyfinAuthHeaders(config.token),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      Items?: Array<{
        Id: string;
        Name?: string;
        Artists?: string[];
        Album?: string;
        Genres?: string[];
        RunTimeTicks?: number;
        ProductionYear?: number;
      }>;
    };
    return (data.Items || []).map((item) => ({
      id: `jellyfin:${item.Id}`,
      title: item.Name || 'Untitled',
      artist: item.Artists?.join(', ') || 'Unknown Artist',
      album: item.Album,
      genre: item.Genres?.[0] || 'Self-Hosted',
      duration: item.RunTimeTicks ? Math.round(item.RunTimeTicks / 10_000_000) : 0,
      releaseYear: typeof item.ProductionYear === 'number' ? item.ProductionYear : undefined,
      artworkUrl: `${base}/Items/${encodeURIComponent(item.Id)}/Images/Primary`,
      streamUrl: `${base}/Audio/${encodeURIComponent(item.Id)}/universal?container=opus,mp3,aac,m4a,flac`,
      source: 'local' as const,
      providerId: 'jellyfin',
    }));
  }

  return [];
}
