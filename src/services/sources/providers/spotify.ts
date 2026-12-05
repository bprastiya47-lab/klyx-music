import { apiUrl } from '../../../lib/api';
import type { Track } from '../../../types/music';
import { getTrackFallbackColor } from '../../../utils/colorAndLyrics';
import { dataTracker } from '../../../utils/dataTracker';
import { resolveSpotifyAccessToken, SPOTIFY_API_BASE } from '../../importers/spotifyApi';
import { fetchWithTimeout } from '../timeout';
import type { SearchOpts, SearchResult, SourceProvider } from '../types';

interface SpotifyTrackImage {
  url?: string;
  width?: number;
  height?: number;
}

interface SpotifyApiTrackItem {
  id?: string;
  name?: string;
  uri?: string;
  duration_ms?: number;
  preview_url?: string | null;
  explicit?: boolean;
  external_ids?: { isrc?: string };
  artists?: Array<{ name?: string }>;
  album?: {
    name?: string;
    images?: SpotifyTrackImage[];
  };
}

interface SpotifyApiSearchResponse {
  tracks?: {
    items?: SpotifyApiTrackItem[];
  };
}

export interface SpotifyCatalogStatus {
  serverConfigured: boolean;
  userConnected: boolean;
  active: boolean;
}

function pickSpotifyImages(images?: SpotifyTrackImage[]): {
  artworkUrl: string | null;
  artworkHdUrl: string | null;
} {
  if (!Array.isArray(images) || images.length === 0) {
    return { artworkUrl: null, artworkHdUrl: null };
  }
  const valid = images
    .filter((img) => typeof img?.url === 'string' && img.url.startsWith('https://'))
    .sort((a, b) => (b.width || 0) - (a.width || 0));

  if (valid.length === 0) return { artworkUrl: null, artworkHdUrl: null };

  const hd = valid[0].url || null;
  const medium =
    valid.find((img) => (img.width || 0) >= 240 && (img.width || 0) <= 400)?.url ||
    valid[Math.min(1, valid.length - 1)]?.url ||
    hd;

  return {
    artworkUrl: medium,
    artworkHdUrl: hd,
  };
}

export function mapSpotifyItemToTrack(item: SpotifyApiTrackItem): Track | null {
  const id = item?.id?.trim();
  const title = item?.name?.trim();
  if (!id || !title) return null;

  const artists = (item.artists || [])
    .map((a) => a?.name?.trim())
    .filter((n): n is string => Boolean(n));
  const artist = artists.join(', ') || 'Unknown Artist';
  const duration = Math.max(15, Math.round((item.duration_ms || 0) / 1000) || 180);
  const { artworkUrl, artworkHdUrl } = pickSpotifyImages(item.album?.images);
  const trackId = `sp-${id}`;

  return {
    id: trackId,
    title,
    artist,
    album: item.album?.name?.trim() || undefined,
    genre: 'Spotify',
    duration,
    artworkUrl,
    artworkHdUrl,
    streamUrl: null,
    source: 'spotify',
    badge: 'resmi',
    isPreviewOnly: false,
    providerId: 'spotify',
    dominantColor: getTrackFallbackColor(trackId),
    importMeta: {
      status: 'ready',
      originLabel: 'Spotify Catalog',
      isrc: item.external_ids?.isrc,
      externalUri: item.uri,
      matchedBy: 'direct',
    },
  };
}

let cachedServerConfigured: { value: boolean; checkedAt: number } | null = null;
const STATUS_CACHE_MS = 3 * 60 * 1000;

/**
 * Queries whether Spotify Catalog is active either via server Client Credentials
 * (`/api/catalog/spotify/status`) or the user's connected Spotify PKCE token.
 */
export async function fetchSpotifyCatalogStatus(force = false): Promise<SpotifyCatalogStatus> {
  const userToken = await resolveSpotifyAccessToken().catch(() => null);
  const userConnected = Boolean(userToken);

  if (!force && cachedServerConfigured && Date.now() - cachedServerConfigured.checkedAt < STATUS_CACHE_MS) {
    return {
      serverConfigured: cachedServerConfigured.value,
      userConnected,
      active: cachedServerConfigured.value || userConnected,
    };
  }

  let serverConfigured = false;
  try {
    const res = await fetchWithTimeout(apiUrl('/api/catalog/spotify/status'), {}, 3000);
    if (res.ok) {
      const data = (await res.json()) as { configured?: boolean };
      serverConfigured = Boolean(data.configured);
    }
  } catch {
    serverConfigured = false;
  }

  cachedServerConfigured = { value: serverConfigured, checkedAt: Date.now() };
  return {
    serverConfigured,
    userConnected,
    active: serverConfigured || userConnected,
  };
}

export function resetSpotifyCatalogStatusCacheForTest(): void {
  cachedServerConfigured = null;
}

/**
 * Spotify Web API Catalog Provider:
 * - Supplies official Spotify songs, clean titles, artists, albums, ISRCs, and 640x640 square cover art (`i.scdn.co`).
 * - Priority 1: User's connected Spotify PKCE token in `tokenVault` (browser-direct `api.spotify.com/v1/search`).
 * - Priority 2: Server-side Client Credentials endpoint (`/api/catalog/spotify`) when `SPOTIFY_CLIENT_ID` & `SPOTIFY_CLIENT_SECRET` are configured.
 * - Full-length playback is seamlessly resolved on play via KLYX's multi-source audio engine while preserving Spotify metadata & cover art.
 */
export const spotifyCatalogProvider: SourceProvider = {
  id: 'spotify',
  label: 'Katalog Spotify',
  priority: 105,
  isBrowserDirect: true,

  async search(query: string, opts: SearchOpts): Promise<SearchResult> {
    const clean = query.trim();
    if (!clean) return { tracks: [], providerId: this.id };

    const limit = Math.min(20, Math.max(4, opts.limit || 15));
    const market =
      opts.regionCode && /^[A-Z]{2}$/.test(opts.regionCode) ? opts.regionCode : undefined;

    // 1. Try user's connected Spotify PKCE token directly from browser
    const userToken = await resolveSpotifyAccessToken().catch(() => null);
    if (userToken) {
      try {
        const spParams = new URLSearchParams({
          q: clean,
          type: 'track',
          limit: String(limit),
        });
        if (market) spParams.set('market', market);

        const res = await fetchWithTimeout(
          `${SPOTIFY_API_BASE}/search?${spParams.toString()}`,
          {
            signal: opts.signal,
            headers: {
              Accept: 'application/json',
              Authorization: `Bearer ${userToken}`,
            },
          },
          4200
        );

        if (res.ok) {
          const text = await res.text();
          dataTracker.addApiBytes(new Blob([text]).size);
          const parsed = JSON.parse(text) as SpotifyApiSearchResponse;
          const items = parsed.tracks?.items || [];
          const tracks = items
            .map(mapSpotifyItemToTrack)
            .filter((t): t is Track => Boolean(t));
          if (tracks.length > 0) {
            return { tracks, providerId: this.id };
          }
        }
      } catch {
        // Fall through to server Client Credentials catalog
      }
    }

    // 2. Server-side Spotify Client Credentials catalog (`/api/catalog/spotify`)
    try {
      const params = new URLSearchParams({
        q: clean,
        limit: String(limit),
      });
      if (market) params.set('market', market);

      const res = await fetchWithTimeout(
        apiUrl(`/api/catalog/spotify?${params.toString()}`),
        { signal: opts.signal },
        4500
      );
      if (!res.ok) return { tracks: [], providerId: this.id };

      const text = await res.text();
      dataTracker.addApiBytes(new Blob([text]).size);
      const parsed = JSON.parse(text) as {
        configured?: boolean;
        tracks?: Track[];
      };

      if (typeof parsed.configured === 'boolean') {
        cachedServerConfigured = { value: parsed.configured, checkedAt: Date.now() };
      }

      const tracks = (parsed.tracks || []).map((t) => ({
        ...t,
        source: 'spotify' as const,
        providerId: 'spotify',
        badge: t.badge || ('resmi' as const),
        isPreviewOnly: false,
        dominantColor: t.dominantColor || getTrackFallbackColor(t.id),
      }));

      return { tracks, providerId: this.id };
    } catch {
      return { tracks: [], providerId: this.id };
    }
  },
};
