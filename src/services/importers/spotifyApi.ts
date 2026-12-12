import { getOAuthToken } from '../auth/tokenVault';
import { sanitizeImportField, sanitizeIsrc } from './parsers';
import { MAX_IMPORT_LINES, type ImportedTrackEntry, type ParsedPlaylistBundle } from './types';

/**
 * Spotify Web API 2026 Compliant Client (I7, I20).
 *
 * Verified against Spotify Web API Feb/Jul 2026 changes:
 * - Uses `GET /v1/me/playlists` (paginated via `next`) — NEVER deprecated `/users/{id}/playlists`.
 * - Uses `GET /v1/playlists/{id}/items` (paginated via `next`) — NEVER removed `/tracks`.
 * - Minimum scope: `playlist-read-private playlist-read-collaborative`.
 * - Reads token strictly from `tokenVault` (`getOAuthToken('spotify')`), never `localStorage`.
 * - Honors Development Mode limits honestly: app owner must have active Spotify Premium,
 *   and max 5 allowlisted test users (HTTP 403 -> `NOT_REGISTERED_USER` / `OWNER_NOT_PREMIUM`).
 * - Handles HTTP 429 (`QUOTA_EXCEEDED`) and parses `Retry-After`.
 * - Handles non-owned playlists where Spotify omits `items` -> clear reason.
 */

export const SPOTIFY_API_BASE = 'https://api.spotify.com/v1';
export const SPOTIFY_REQUIRED_SCOPES = 'playlist-read-private playlist-read-collaborative';

export type SpotifyApiErrorCode =
  | 'NO_TOKEN'
  | 'TOKEN_EXPIRED'
  | 'NOT_REGISTERED_USER'
  | 'OWNER_NOT_PREMIUM'
  | 'QUOTA_EXCEEDED'
  | 'ITEMS_UNAVAILABLE'
  | 'NETWORK'
  | 'API_ERROR';

export interface SpotifyApiError {
  code: SpotifyApiErrorCode;
  status?: number;
  retryAfterSec?: number;
  message: string;
}

export interface SpotifyPlaylistSummary {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  ownerName: string;
  collaborative: boolean;
  ownedOrCollaborative: boolean;
  totalItems: number;
  imageUrl?: string;
  unavailableReason?: string;
}

export interface SpotifyListPlaylistsResult {
  ok: boolean;
  userId?: string;
  playlists: SpotifyPlaylistSummary[];
  error?: SpotifyApiError;
}

export interface SpotifyPlaylistItemsResult {
  ok: boolean;
  bundle?: ParsedPlaylistBundle;
  totalReported: number;
  fetchedCount: number;
  skippedEpisodes: number;
  skippedLocal: number;
  error?: SpotifyApiError;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const MAX_PLAYLIST_PAGES = 40;
const MAX_ITEM_PAGES = 100; // Up to 10,000 tracks (100 items/page) — full >500-track playlist pagination
const DEFAULT_MAX_RETRY_AFTER_MS = 10_000;
const DEFAULT_MAX_429_RETRIES = 2;

function isAllowedSpotifyApiUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname === 'api.spotify.com';
  } catch {
    return false;
  }
}

/**
 * Parses an HTTP `Retry-After` header (delta-seconds or RFC-7231 HTTP-date) into milliseconds.
 */
export function parseRetryAfterMs(
  retryAfterHeader?: string | null,
  nowMs = Date.now()
): number | null {
  if (!retryAfterHeader) return null;
  const trimmed = retryAfterHeader.trim();
  if (!trimmed) return null;

  if (/^\d+$/.test(trimmed)) {
    const sec = Number.parseInt(trimmed, 10);
    return Number.isFinite(sec) && sec > 0 ? sec * 1000 : null;
  }

  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    const delta = parsedDate - nowMs;
    return delta > 0 ? delta : 1000;
  }
  return null;
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('ABORTED'));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('ABORTED'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Executes a Spotify API fetch while honoring HTTP `429 Retry-After` headers up to a bounded wait.
 */
export async function fetchSpotifyWithRetryAfter(
  doFetch: FetchLike,
  url: string,
  init: RequestInit,
  options?: {
    maxRetries?: number;
    maxRetryAfterMs?: number;
    sleepFn?: (ms: number, signal?: AbortSignal) => Promise<void>;
  }
): Promise<Response> {
  const maxRetries = Math.max(0, options?.maxRetries ?? DEFAULT_MAX_429_RETRIES);
  const maxRetryAfterMs = Math.max(500, options?.maxRetryAfterMs ?? DEFAULT_MAX_RETRY_AFTER_MS);
  const sleepFn = options?.sleepFn ?? defaultSleep;

  let attempt = 0;
  while (true) {
    const res = await doFetch(url, init);
    if (res.status !== 429 || attempt >= maxRetries) {
      return res;
    }
    const retryMs = parseRetryAfterMs(res.headers.get('Retry-After'));
    if (retryMs === null || retryMs > maxRetryAfterMs) {
      return res;
    }
    attempt += 1;
    await sleepFn(retryMs, init.signal ?? undefined);
  }
}

export function classifySpotifyHttpError(
  status: number,
  bodyText: string,
  retryAfterHeader?: string | null
): SpotifyApiError {
  let messageFromBody = '';
  let reasonFromBody = '';
  try {
    const parsed = JSON.parse(bodyText) as {
      error?: { message?: string; reason?: string } | string;
    };
    if (typeof parsed.error === 'string') {
      messageFromBody = parsed.error;
    } else if (parsed.error && typeof parsed.error === 'object') {
      messageFromBody = parsed.error.message || '';
      reasonFromBody = parsed.error.reason || '';
    }
  } catch {
    messageFromBody = bodyText.slice(0, 200);
  }

  const lower = `${messageFromBody} ${reasonFromBody}`.toLowerCase();

  if (status === 401) {
    return {
      code: 'TOKEN_EXPIRED',
      status,
      message:
        'Token Spotify sudah kedaluwarsa atau dicabut. Tekan "Hubungkan Spotify" untuk menyegarkan izin tanpa keluar dari akunmu.',
    };
  }

  if (status === 429) {
    const retryMs = parseRetryAfterMs(retryAfterHeader);
    const retryAfterSec = retryMs !== null ? Math.max(1, Math.ceil(retryMs / 1000)) : undefined;
    return {
      code: 'QUOTA_EXCEEDED',
      status,
      retryAfterSec,
      message: retryAfterSec
        ? `Kuota Spotify API sementara penuh (QUOTA_EXCEEDED). Coba lagi dalam ${retryAfterSec} detik, atau gunakan impor Berkas (CSV/JSON).`
        : 'Kuota Spotify API sementara penuh (QUOTA_EXCEEDED). Coba lagi nanti atau gunakan impor Berkas (CSV/JSON).',
    };
  }

  if (status === 403) {
    if (/premium/i.test(lower)) {
      return {
        code: 'OWNER_NOT_PREMIUM',
        status,
        message:
          'Pemilik aplikasi Spotify harus memiliki langganan Spotify Premium aktif sesuai kebijakan Spotify API 2026. Gunakan impor Berkas (CSV/JSON) sebagai gantinya.',
      };
    }
    return {
      code: 'NOT_REGISTERED_USER',
      status,
      message:
        'Akun Spotify ini belum terdaftar dalam daftar uji aplikasi (kebijakan Spotify 2026 membatasi Development Mode maksimal 5 pengguna). Gunakan impor Berkas (CSV/JSON) atau Tempel Teks.',
    };
  }

  return {
    code: 'API_ERROR',
    status,
    message: 'Spotify API menolak permintaan saat ini. Coba lagi nanti atau gunakan impor Berkas (CSV/JSON).',
  };
}

export async function resolveSpotifyAccessToken(overrideToken?: string): Promise<string | null> {
  if (overrideToken && overrideToken.trim()) return overrideToken.trim();
  const tok = await getOAuthToken('spotify');
  if (!tok?.accessToken) return null;
  return tok.accessToken;
}

/**
 * Lists the signed-in user's Spotify playlists using `GET /v1/me/playlists` (paginated).
 * Marks non-owned / non-collaborative playlists honestly per Feb 2026 Spotify policy.
 */
export async function listUserOwnedSpotifyPlaylists(options?: {
  accessToken?: string;
  fetchFn?: FetchLike;
  sleepFn?: (ms: number, signal?: AbortSignal) => Promise<void>;
  max429Retries?: number;
}): Promise<SpotifyListPlaylistsResult> {
  const token = await resolveSpotifyAccessToken(options?.accessToken);
  if (!token) {
    return {
      ok: false,
      playlists: [],
      error: {
        code: 'NO_TOKEN',
        message: 'Token Spotify belum tersedia. Hubungkan akun Spotify terlebih dahulu.',
      },
    };
  }

  const doFetch: FetchLike = options?.fetchFn ?? ((url, init) => fetch(url, init));
  const headers = { Authorization: `Bearer ${token}` };
  const retryOpts = { sleepFn: options?.sleepFn, maxRetries: options?.max429Retries };

  // 1. Fetch /me to reliably determine playlist ownership
  let currentUserId = '';
  try {
    const meRes = await fetchSpotifyWithRetryAfter(
      doFetch,
      `${SPOTIFY_API_BASE}/me`,
      { headers },
      retryOpts
    );
    if (!meRes.ok) {
      const body = await meRes.text().catch(() => '');
      return {
        ok: false,
        playlists: [],
        error: classifySpotifyHttpError(meRes.status, body, meRes.headers.get('Retry-After')),
      };
    }
    const meJson = (await meRes.json()) as { id?: string };
    currentUserId = sanitizeImportField(meJson.id, 120);
  } catch {
    return {
      ok: false,
      playlists: [],
      error: {
        code: 'NETWORK',
        message: 'Gagal terhubung ke Spotify API. Periksa koneksi internetmu.',
      },
    };
  }

  // 2. Paginate GET /v1/me/playlists?limit=50
  const playlists: SpotifyPlaylistSummary[] = [];
  let nextUrl: string | null = `${SPOTIFY_API_BASE}/me/playlists?limit=50`;
  let pages = 0;

  while (nextUrl && pages < MAX_PLAYLIST_PAGES) {
    if (!isAllowedSpotifyApiUrl(nextUrl)) break;
    pages++;

    let res: Response;
    try {
      res = await fetchSpotifyWithRetryAfter(doFetch, nextUrl, { headers }, retryOpts);
    } catch {
      return {
        ok: false,
        userId: currentUserId || undefined,
        playlists,
        error: {
          code: 'NETWORK',
          message: 'Koneksi terputus saat memuat daftar playlist Spotify.',
        },
      };
    }

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return {
        ok: false,
        userId: currentUserId || undefined,
        playlists,
        error: classifySpotifyHttpError(res.status, body, res.headers.get('Retry-After')),
      };
    }

    const data = (await res.json()) as {
      items?: Array<{
        id?: string;
        name?: string;
        description?: string | null;
        collaborative?: boolean;
        owner?: { id?: string; display_name?: string };
        items?: { total?: number } | null;
        tracks?: { total?: number } | null;
        images?: Array<{ url?: string }>;
      }>;
      next?: string | null;
    };

    for (const raw of data.items || []) {
      if (!raw?.id || !raw?.name) continue;
      const ownerId = sanitizeImportField(raw.owner?.id, 120);
      const ownerName = sanitizeImportField(raw.owner?.display_name || ownerId, 120);
      const collaborative = Boolean(raw.collaborative);
      const ownedOrCollaborative =
        collaborative || (Boolean(currentUserId) && ownerId === currentUserId);
      const hasItemsField = raw.items !== undefined && raw.items !== null;
      const totalItems =
        typeof raw.items?.total === 'number'
          ? raw.items.total
          : typeof raw.tracks?.total === 'number'
            ? raw.tracks.total
            : 0;

      const unavailableReason = !ownedOrCollaborative
        ? 'Isi tidak tersedia (bukan milikmu atau bukan playlist kolaborasi)'
        : !hasItemsField && raw.tracks === undefined
          ? 'Isi tidak tersedia dari Spotify API'
          : undefined;

      playlists.push({
        id: sanitizeImportField(raw.id, 120),
        name: sanitizeImportField(raw.name, 90) || 'Playlist Spotify',
        description: sanitizeImportField(raw.description || '', 200),
        ownerId,
        ownerName,
        collaborative,
        ownedOrCollaborative,
        totalItems,
        imageUrl: raw.images?.[0]?.url,
        unavailableReason,
      });
    }

    nextUrl = typeof data.next === 'string' && data.next.length > 0 ? data.next : null;
  }

  return {
    ok: true,
    userId: currentUserId || undefined,
    playlists,
  };
}

/**
 * Fetches tracks from a single owned/collaborative Spotify playlist via the
 * Feb 2026 endpoint `GET /v1/playlists/{playlist_id}/items` (paginated via `next`).
 * NEVER calls removed `/tracks`.
 */
export async function fetchSpotifyPlaylistItems(
  playlistId: string,
  playlistName: string,
  options?: {
    accessToken?: string;
    fetchFn?: FetchLike;
    signal?: AbortSignal;
    onProgress?: (fetched: number, totalReported: number) => void;
    sleepFn?: (ms: number, signal?: AbortSignal) => Promise<void>;
    max429Retries?: number;
  }
): Promise<SpotifyPlaylistItemsResult> {
  const cleanId = sanitizeImportField(playlistId, 120).replace(/[^A-Za-z0-9_-]/g, '');
  if (!cleanId) {
    return {
      ok: false,
      totalReported: 0,
      fetchedCount: 0,
      skippedEpisodes: 0,
      skippedLocal: 0,
      error: {
        code: 'API_ERROR',
        message: 'ID playlist Spotify tidak valid.',
      },
    };
  }

  const token = await resolveSpotifyAccessToken(options?.accessToken);
  if (!token) {
    return {
      ok: false,
      totalReported: 0,
      fetchedCount: 0,
      skippedEpisodes: 0,
      skippedLocal: 0,
      error: {
        code: 'NO_TOKEN',
        message: 'Token Spotify belum tersedia. Hubungkan akun Spotify terlebih dahulu.',
      },
    };
  }

  const doFetch: FetchLike = options?.fetchFn ?? ((url, init) => fetch(url, init));
  const headers = { Authorization: `Bearer ${token}` };

  const entries: ImportedTrackEntry[] = [];
  const warnings: string[] = [];
  let totalReported = 0;
  let skippedEpisodes = 0;
  let skippedLocal = 0;
  let truncatedByLimit = false;
  let pages = 0;

  // Strictly use 2026 `/items` endpoint (NOT `/tracks`) with full offset pagination (>500 tracks supported)
  let nextUrl: string | null = `${SPOTIFY_API_BASE}/playlists/${encodeURIComponent(cleanId)}/items?limit=100&offset=0`;
  let rawSeenOffset = 0;

  while (nextUrl && pages < MAX_ITEM_PAGES) {
    if (options?.signal?.aborted) {
      return {
        ok: false,
        totalReported,
        fetchedCount: entries.length,
        skippedEpisodes,
        skippedLocal,
        error: {
          code: 'NETWORK',
          message: 'Sinkronisasi playlist Spotify dibatalkan.',
        },
      };
    }
    if (!isAllowedSpotifyApiUrl(nextUrl)) break;
    pages++;

    let res: Response;
    try {
      res = await fetchSpotifyWithRetryAfter(
        doFetch,
        nextUrl,
        { headers, signal: options?.signal },
        { sleepFn: options?.sleepFn, maxRetries: options?.max429Retries }
      );
    } catch {
      return {
        ok: false,
        totalReported,
        fetchedCount: entries.length,
        skippedEpisodes,
        skippedLocal,
        error: {
          code: 'NETWORK',
          message: 'Koneksi terputus saat mengambil isi playlist Spotify.',
        },
      };
    }

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return {
        ok: false,
        totalReported,
        fetchedCount: entries.length,
        skippedEpisodes,
        skippedLocal,
        error: classifySpotifyHttpError(res.status, body, res.headers.get('Retry-After')),
      };
    }

    const data = (await res.json()) as {
      total?: number;
      next?: string | null;
      items?: Array<{
        is_local?: boolean;
        item?: Record<string, unknown> | null;
        track?: Record<string, unknown> | null;
      }> | null;
    };

    if (!Array.isArray(data.items)) {
      return {
        ok: false,
        totalReported: 0,
        fetchedCount: 0,
        skippedEpisodes: 0,
        skippedLocal: 0,
        error: {
          code: 'ITEMS_UNAVAILABLE',
          message:
            'Isi playlist tidak tersedia (bukan milikmu atau bukan playlist kolaborasi sesuai kebijakan Spotify API 2026).',
        },
      };
    }

    if (typeof data.total === 'number' && data.total > totalReported) {
      totalReported = data.total;
    }

    for (const row of data.items) {
      if (entries.length >= MAX_IMPORT_LINES) {
        truncatedByLimit = true;
        warnings.push(`Batas aman ${MAX_IMPORT_LINES} lagu per playlist tercapai.`);
        break;
      }
      if (row?.is_local) {
        skippedLocal++;
        continue;
      }
      // 2026 schema uses `row.item`; tolerate `row.track` during transition
      const media = (row?.item ?? row?.track) as Record<string, unknown> | null | undefined;
      if (!media || typeof media !== 'object') {
        continue;
      }
      if (media.type === 'episode') {
        skippedEpisodes++;
        continue;
      }

      const title = sanitizeImportField(media.name);
      if (!title) continue;

      const artists = Array.isArray(media.artists)
        ? media.artists
            .map((a) =>
              a && typeof a === 'object'
                ? sanitizeImportField((a as Record<string, unknown>).name, 120)
                : ''
            )
            .filter(Boolean)
            .join(', ')
        : '';

      const albumObj =
        media.album && typeof media.album === 'object'
          ? (media.album as Record<string, unknown>)
          : null;
      const album = albumObj ? sanitizeImportField(albumObj.name) || undefined : undefined;
      const albumImages = Array.isArray(albumObj?.images)
        ? (albumObj.images as Array<{ url?: string }>)
        : [];
      const artworkUrl =
        albumImages[0]?.url && /^https:\/\//i.test(albumImages[0].url)
          ? albumImages[0].url
          : undefined;
      const durationMs = typeof media.duration_ms === 'number' ? media.duration_ms : undefined;
      const durationSec =
        typeof durationMs === 'number' && durationMs > 0 ? Math.round(durationMs / 1000) : undefined;
      const extIds =
        media.external_ids && typeof media.external_ids === 'object'
          ? (media.external_ids as Record<string, unknown>)
          : null;
      const isrc = sanitizeIsrc(extIds?.isrc);
      const externalUri = sanitizeImportField(media.uri, 160) || undefined;

      entries.push({
        title,
        artist: artists || 'Unknown Artist',
        album,
        durationSec,
        isrc,
        externalUri,
        artworkUrl,
        sourceIndex: entries.length,
      });
    }

    rawSeenOffset += data.items.length;
    options?.onProgress?.(entries.length, Math.max(totalReported, entries.length));

    if (truncatedByLimit) break;
    if (typeof data.next === 'string' && data.next.length > 0) {
      nextUrl = data.next;
    } else if (totalReported > rawSeenOffset && data.items.length > 0 && entries.length < MAX_IMPORT_LINES) {
      // Fallback explicit offset pagination if Spotify omits `next` while `total > fetched`
      nextUrl = `${SPOTIFY_API_BASE}/playlists/${encodeURIComponent(cleanId)}/items?limit=100&offset=${rawSeenOffset}`;
    } else {
      nextUrl = null;
    }
  }

  if (skippedEpisodes > 0) {
    warnings.push(`${skippedEpisodes} episode podcast dilewati.`);
  }
  if (skippedLocal > 0) {
    warnings.push(`${skippedLocal} berkas lokal Spotify dilewati.`);
  }

  return {
    ok: true,
    totalReported: Math.max(totalReported, entries.length),
    fetchedCount: entries.length,
    skippedEpisodes,
    skippedLocal,
    bundle: {
      name: sanitizeImportField(playlistName, 90) || 'Playlist Spotify',
      sourceKind: 'spotify_api',
      originLabel: 'Diimpor dari Spotify (Mode Pribadi)',
      entries,
      warnings,
      skippedCount: skippedEpisodes + skippedLocal,
      totalRowsSeen: Math.max(totalReported, entries.length),
      truncatedByLimit,
    },
  };
}

export interface SpotifyResyncDiffResult {
  ok: boolean;
  addedEntries: ImportedTrackEntry[];
  removedTrackIds: string[];
  unchangedCount: number;
  totalReported: number;
  fetchedCount: number;
  syncedAt: number;
  bundle?: ParsedPlaylistBundle;
  error?: SpotifyApiError;
}

function buildSyncTrackFingerprint(item: {
  title: string;
  artist: string;
  durationSec?: number;
  isrc?: string;
  externalUri?: string;
}): string {
  const isrc = sanitizeIsrc(item.isrc);
  if (isrc) return `isrc:${isrc}`;
  if (item.externalUri && item.externalUri.trim()) {
    return `uri:${item.externalUri.trim().toLowerCase()}`;
  }
  const cleanTitle = sanitizeImportField(item.title, 160)
    .toLowerCase()
    .replace(/\s*\([^)]*(remaster|live|feat|ft\.|version|edit)[^)]*\)/gi, '')
    .replace(/[^a-z0-9\u00c0-\u024f\u3040-\u30ff\uac00-\ud7af\u4e00-\u9fff\u0600-\u06ff]+/gi, ' ')
    .trim();
  const cleanArtist = sanitizeImportField(item.artist, 120)
    .toLowerCase()
    .split(/,|&|feat\.|ft\./i)[0]
    .replace(/[^a-z0-9\u00c0-\u024f\u3040-\u30ff\uac00-\ud7af\u4e00-\u9fff\u0600-\u06ff]+/gi, ' ')
    .trim();
  const durBucket =
    typeof item.durationSec === 'number' && item.durationSec > 0
      ? Math.round(item.durationSec / 4)
      : 0;
  return `meta:${cleanTitle}::${cleanArtist}::${durBucket}`;
}

/**
 * Re-syncs an existing imported Spotify playlist against the live Spotify API (`Sinkronkan Ulang`),
 * matching by ISRC + URI + normalized title/artist/duration so existing matched tracks stay intact
 * while new additions & removals are detected accurately.
 */
export async function resyncSpotifyPlaylist(
  playlistId: string,
  playlistName: string,
  existingTracks: ReadonlyArray<{
    id: string;
    title: string;
    artist: string;
    duration?: number;
    importMeta?: { isrc?: string; externalUri?: string };
  }>,
  options?: {
    accessToken?: string;
    fetchFn?: FetchLike;
    signal?: AbortSignal;
    onProgress?: (fetched: number, totalReported: number) => void;
    sleepFn?: (ms: number, signal?: AbortSignal) => Promise<void>;
    max429Retries?: number;
  }
): Promise<SpotifyResyncDiffResult> {
  const fetched = await fetchSpotifyPlaylistItems(playlistId, playlistName, options);
  if (!fetched.ok || !fetched.bundle) {
    return {
      ok: false,
      addedEntries: [],
      removedTrackIds: [],
      unchangedCount: existingTracks.length,
      totalReported: fetched.totalReported,
      fetchedCount: fetched.fetchedCount,
      syncedAt: Date.now(),
      error: fetched.error,
    };
  }

  const existingByKey = new Map<string, string>();
  for (const t of existingTracks) {
    const key = buildSyncTrackFingerprint({
      title: t.title,
      artist: t.artist,
      durationSec: t.duration,
      isrc: t.importMeta?.isrc,
      externalUri: t.importMeta?.externalUri,
    });
    existingByKey.set(key, t.id);
  }

  const incomingKeys = new Set<string>();
  const addedEntries: ImportedTrackEntry[] = [];
  let unchangedCount = 0;

  for (const entry of fetched.bundle.entries) {
    const key = buildSyncTrackFingerprint({
      title: entry.title,
      artist: entry.artist,
      durationSec: entry.durationSec,
      isrc: entry.isrc,
      externalUri: entry.externalUri,
    });
    incomingKeys.add(key);
    if (existingByKey.has(key)) {
      unchangedCount++;
    } else {
      addedEntries.push(entry);
    }
  }

  const removedTrackIds: string[] = [];
  for (const [key, id] of existingByKey.entries()) {
    if (!incomingKeys.has(key)) {
      removedTrackIds.push(id);
    }
  }

  return {
    ok: true,
    addedEntries,
    removedTrackIds,
    unchangedCount,
    totalReported: fetched.totalReported,
    fetchedCount: fetched.fetchedCount,
    syncedAt: Date.now(),
    bundle: fetched.bundle,
  };
}
