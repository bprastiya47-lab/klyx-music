import type { Express, Request, Response } from 'express';
import { getTrustedClientIp } from '../../limits';
import {
  fetchJsonWithTimeout,
  getCache,
  SEARCH_CACHE_TTL_MS,
  SEARCH_STALE_TTL_MS,
  sendJsonWithEtag,
  serverSingleflight,
  setCache,
  type NormalizedServerTrack,
  type ServerRouteContext,
} from '../shared';

export interface ArtistAlbumItem {
  id: string;
  title: string;
  releaseDate: string;
  year: number | null;
  artworkUrl: string | null;
  trackCount?: number;
  recordType?: string;
}

export interface SimilarArtistItem {
  id: string;
  name: string;
  imageUrl: string | null;
  fans?: number;
}

export interface ArtistProfileResponse {
  id: string;
  name: string;
  bio: string;
  imageUrl: string | null;
  fans?: number;
  topTracks: NormalizedServerTrack[];
  albums: ArtistAlbumItem[];
  similarArtists: SimilarArtistItem[];
}

interface DeezerArtistObj {
  id?: number;
  name?: string;
  picture_big?: string;
  picture_medium?: string;
  nb_fan?: number;
  nb_album?: number;
}

function sanitizeArtistIdParam(raw: string): string {
  return String(raw || '')
    .trim()
    .slice(0, 100);
}

function parseReleaseYear(dateStr: string | undefined): number | null {
  if (!dateStr) return null;
  const m = String(dateStr).match(/\b(19\d{2}|20\d{2})\b/);
  return m ? Number(m[1]) : null;
}

async function fetchDeezerArtistProfile(deezerId: string): Promise<ArtistProfileResponse | null> {
  const [artistRes, topRes, albumsRes, relatedRes] = await Promise.allSettled([
    fetchJsonWithTimeout<DeezerArtistObj>(`https://api.deezer.com/artist/${encodeURIComponent(deezerId)}`, 3200),
    fetchJsonWithTimeout<{
      data?: Array<{
        id?: number;
        title?: string;
        duration?: number;
        preview?: string;
        artist?: { name?: string };
        album?: { title?: string; cover_medium?: string; cover_big?: string };
      }>;
    }>(`https://api.deezer.com/artist/${encodeURIComponent(deezerId)}/top?limit=15`, 3200),
    fetchJsonWithTimeout<{
      data?: Array<{
        id?: number;
        title?: string;
        release_date?: string;
        cover_medium?: string;
        cover_big?: string;
        record_type?: string;
      }>;
    }>(`https://api.deezer.com/artist/${encodeURIComponent(deezerId)}/albums?limit=25`, 3200),
    fetchJsonWithTimeout<{
      data?: DeezerArtistObj[];
    }>(`https://api.deezer.com/artist/${encodeURIComponent(deezerId)}/related?limit=10`, 3200),
  ]);

  if (artistRes.status !== 'fulfilled' || !artistRes.value?.name) {
    return null;
  }

  const artist = artistRes.value;
  const name = artist.name!.trim();
  const imageUrl = artist.picture_big || artist.picture_medium || null;

  const topTracks: NormalizedServerTrack[] =
    topRes.status === 'fulfilled'
      ? (topRes.value.data || [])
          .filter((t) => t.id && t.title)
          .map((t) => ({
            id: `deezer-${t.id}`,
            title: t.title!.trim(),
            artist: (t.artist?.name || name).trim(),
            album: t.album?.title,
            genre: 'Top Artist',
            duration: t.duration || 180,
            artworkUrl: t.album?.cover_medium || imageUrl,
            artworkHdUrl: t.album?.cover_big || t.album?.cover_medium || imageUrl,
            streamUrl: t.preview || null,
            source: 'deezer' as const,
            isPreviewOnly: true,
            providerId: 'deezer',
          }))
      : [];

  const albums: ArtistAlbumItem[] =
    albumsRes.status === 'fulfilled'
      ? (albumsRes.value.data || [])
          .filter((a) => a.id && a.title)
          .map((a) => ({
            id: `deezer-alb-${a.id}`,
            title: a.title!.trim(),
            releaseDate: a.release_date || '',
            year: parseReleaseYear(a.release_date),
            artworkUrl: a.cover_big || a.cover_medium || null,
            recordType: a.record_type || 'album',
          }))
          .sort((a, b) => {
            if (a.releaseDate && b.releaseDate) {
              return b.releaseDate.localeCompare(a.releaseDate);
            }
            return (b.year || 0) - (a.year || 0);
          })
      : [];

  const similarArtists: SimilarArtistItem[] =
    relatedRes.status === 'fulfilled'
      ? (relatedRes.value.data || [])
          .filter((r) => r.id && r.name)
          .map((r) => ({
            id: `deezer-${r.id}`,
            name: r.name!.trim(),
            imageUrl: r.picture_medium || r.picture_big || null,
            fans: r.nb_fan,
          }))
      : [];

  const bio =
    typeof artist.nb_fan === 'number' && artist.nb_fan > 0
      ? `${name} — ${albums.length || artist.nb_album || 0} rilisan katalog · ${artist.nb_fan.toLocaleString('id-ID')} penggemar.`
      : `${name} — profil artis lengkap dengan lagu populer dan diskografi kronologis.`;

  return {
    id: `deezer-${artist.id ?? deezerId}`,
    name,
    bio,
    imageUrl,
    fans: artist.nb_fan,
    topTracks,
    albums,
    similarArtists,
  };
}

async function resolveArtistProfile(rawId: string): Promise<ArtistProfileResponse | null> {
  const clean = sanitizeArtistIdParam(rawId);
  if (!clean) return null;

  // 1. Direct numeric Deezer ID (e.g. "27" or "deezer-27")
  const deezerIdMatch = clean.match(/^(?:deezer-)?(\d{1,12})$/i);
  if (deezerIdMatch) {
    const profile = await fetchDeezerArtistProfile(deezerIdMatch[1]);
    if (profile) return profile;
  }

  // 2. Search artist by name/slug via Deezer first, fallback to iTunes
  const queryName = decodeURIComponent(clean).replace(/[-_+]+/g, ' ').trim();
  if (!queryName) return null;

  try {
    const search = await fetchJsonWithTimeout<{ data?: DeezerArtistObj[] }>(
      `https://api.deezer.com/search/artist?q=${encodeURIComponent(queryName)}&limit=1`,
      3000
    );
    const first = search.data?.[0];
    if (first?.id) {
      const profile = await fetchDeezerArtistProfile(String(first.id));
      if (profile) return profile;
    }
  } catch {
    // Fallback to iTunes
  }

  try {
    const itunes = await fetchJsonWithTimeout<{
      results?: Array<{
        wrapperType?: string;
        trackId?: number;
        collectionId?: number;
        artistName?: string;
        trackName?: string;
        collectionName?: string;
        releaseDate?: string;
        artworkUrl100?: string;
        trackTimeMillis?: number;
        previewUrl?: string;
        primaryGenreName?: string;
      }>;
    }>(
      `https://itunes.apple.com/search?term=${encodeURIComponent(queryName)}&media=music&entity=song&limit=15`,
      3200
    );
    const rows = itunes.results || [];
    if (rows.length === 0) return null;

    const artistName = rows[0].artistName?.trim() || queryName;
    const topTracks: NormalizedServerTrack[] = rows
      .filter((r) => r.trackId && r.trackName)
      .map((r) => ({
        id: `itunes-${r.trackId}`,
        title: r.trackName!.trim(),
        artist: (r.artistName || artistName).trim(),
        album: r.collectionName,
        genre: r.primaryGenreName || 'Musik',
        duration: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : 180,
        artworkUrl: r.artworkUrl100 || null,
        artworkHdUrl: r.artworkUrl100 ? r.artworkUrl100.replace('100x100bb', '400x400bb') : null,
        streamUrl: r.previewUrl || null,
        source: 'itunes' as const,
        isPreviewOnly: true,
        providerId: 'itunes',
      }));

    const albumMap = new Map<string, ArtistAlbumItem>();
    for (const r of rows) {
      if (!r.collectionId || !r.collectionName) continue;
      const key = String(r.collectionId);
      if (albumMap.has(key)) continue;
      const isoDate = (r.releaseDate || '').slice(0, 10);
      albumMap.set(key, {
        id: `itunes-alb-${r.collectionId}`,
        title: r.collectionName.trim(),
        releaseDate: isoDate,
        year: parseReleaseYear(isoDate),
        artworkUrl: r.artworkUrl100 ? r.artworkUrl100.replace('100x100bb', '400x400bb') : null,
        recordType: 'album',
      });
    }

    const albums = Array.from(albumMap.values()).sort((a, b) =>
      b.releaseDate.localeCompare(a.releaseDate)
    );

    return {
      id: `artist-${encodeURIComponent(artistName.toLowerCase())}`,
      name: artistName,
      bio: `${artistName} — ${topTracks.length} trek populer dan ${albums.length} album dalam katalog.`,
      imageUrl: topTracks[0]?.artworkHdUrl || topTracks[0]?.artworkUrl || null,
      topTracks,
      albums,
      similarArtists: [],
    };
  } catch {
    return null;
  }
}

export function registerArtistRoutes(app: Express, ctx: ServerRouteContext): void {
  // Artist Profile Endpoint: top tracks, chronological albums, short bio, similar artists
  app.get('/api/artist/:id', async (req: Request, res: Response) => {
    const clientIp = getTrustedClientIp(req);
    const rl = await ctx.checkGeneralLimit(clientIp);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ error: 'Terlalu banyak permintaan profil artis.' });
      return;
    }

    const rawId = sanitizeArtistIdParam(String(req.params.id || ''));
    if (!rawId || !/^[\p{L}\p{N}\s._%-]{1,100}$/u.test(rawId)) {
      res.status(400).json({ error: 'ID atau nama artis tidak valid.' });
      return;
    }

    const cacheKey = `artist_profile_v1:${rawId.toLowerCase()}`;
    const cached = getCache<ArtistProfileResponse>(cacheKey);
    if (cached) {
      res.setHeader('X-TAKT-Cache', 'HIT');
      sendJsonWithEtag(req, res, cached, 'public, max-age=180, stale-while-revalidate=600');
      return;
    }

    const profile = await serverSingleflight.run(cacheKey, () => resolveArtistProfile(rawId));
    if (!profile) {
      res.status(404).json({ error: 'Profil artis tidak ditemukan.' });
      return;
    }

    setCache(cacheKey, profile, SEARCH_CACHE_TTL_MS, SEARCH_STALE_TTL_MS);
    res.setHeader('X-TAKT-Cache', 'MISS');
    sendJsonWithEtag(req, res, profile, 'public, max-age=180, stale-while-revalidate=600');
  });
}
