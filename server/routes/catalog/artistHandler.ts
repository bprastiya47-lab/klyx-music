import type { Express, Request, Response } from 'express';
import { isSafeImageUrl } from '../../../src/lib/proxySecurity.js';
import { getTrustedClientIp } from '../../limits.js';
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
} from '../shared.js';
import { searchArtistCatalogTracks } from './searchHandler.js';

export type ArtistAlbumRecordType = 'album' | 'ep' | 'single';

export interface ArtistAlbumItem {
  id: string;
  title: string;
  releaseDate: string;
  year: number | null;
  artworkUrl: string | null;
  trackCount?: number;
  recordType: ArtistAlbumRecordType;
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
  genre: string;
  imageUrl: string | null;
  fans?: number;
  verified: boolean;
  topTracks: NormalizedServerTrack[];
  albums: ArtistAlbumItem[];
  similarArtists: SimilarArtistItem[];
}

export interface AlbumTrackItem extends NormalizedServerTrack {
  trackNumber: number;
}

export interface AlbumDetailResponse {
  id: string;
  title: string;
  artist: string;
  releaseDate: string;
  year: number | null;
  recordType: ArtistAlbumRecordType;
  artworkUrl: string | null;
  totalTracks: number;
  totalDurationSec: number;
  tracks: AlbumTrackItem[];
}

interface DeezerArtistObj {
  id?: number;
  name?: string;
  picture_xl?: string;
  picture_big?: string;
  picture_medium?: string;
  nb_fan?: number;
  nb_album?: number;
}

interface DeezerAlbumObj {
  id?: number;
  title?: string;
  release_date?: string;
  cover_xl?: string;
  cover_big?: string;
  cover_medium?: string;
  record_type?: string;
  nb_tracks?: number;
  duration?: number;
  artist?: { id?: number; name?: string };
  genres?: { data?: Array<{ name?: string }> };
  tracks?: {
    data?: Array<{
      id?: number;
      title?: string;
      duration?: number;
      track_position?: number;
      disk_number?: number;
      preview?: string;
      artist?: { name?: string };
    }>;
  };
}

function sanitizeArtistIdParam(raw: string): string {
  return String(raw || '')
    .trim()
    .slice(0, 100);
}

function sanitizeAlbumIdParam(raw: string): string {
  return String(raw || '')
    .trim()
    .slice(0, 80);
}

function parseReleaseYear(dateStr: string | undefined): number | null {
  if (!dateStr) return null;
  const m = String(dateStr).match(/\b(19\d{2}|20\d{2})\b/);
  return m ? Number(m[1]) : null;
}

function normalizeLookupName(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function wrapSafeMediaProxyImage(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/api/media-proxy')) return trimmed;
  if (!isSafeImageUrl(trimmed)) return null;
  return `/api/media-proxy?kind=image&url=${encodeURIComponent(trimmed)}`;
}

const MAX_ARTIST_TOP_TRACKS = 20;
const MIN_TARGET_TOP_TRACKS = 12;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function cleanTrackTitleForDedupe(rawTitle: string): string {
  let cleaned = String(rawTitle || '').trim();
  // Strip parenthesized / bracketed release/video/feature noise
  cleaned = cleaned.replace(
    /\s*[\(\[](?:official[^)\]]*|music\s*video[^)\]]*|lyric[^)\]]*|lirik[^)\]]*|audio[^)\]]*|mv|m\/v|hd|4k|hq|visualizer[^)\]]*|remaster(?:ed)?[^)\]]*|radio\s*edit[^)\]]*|single\s*version[^)\]]*|album\s*version[^)\]]*|deluxe[^)\]]*|explicit|clean|bonus\s*track|feat\.?[^)\]]*|ft\.?[^)\]]*|featuring[^)\]]*|with\s+[^)\]]*)[\)\]]/gi,
    ' '
  );
  // Strip trailing hyphenated qualifiers or inline feat./ft. credits
  cleaned = cleaned.replace(
    /\s*[-–|]\s*(?:official.*|remaster(?:ed)?.*|radio\s*edit.*|single\s*version.*|audio.*|lyric.*|lirik.*|mv\b.*)$/i,
    ' '
  );
  cleaned = cleaned.replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.*$/i, ' ');
  return normalizeLookupName(cleaned);
}

function normalizeAlbumDedupeKey(rawTitle: string): string {
  const stripped = String(rawTitle || '')
    .replace(/\s*[-–]\s*(?:single|ep)\b/gi, '')
    .replace(/\s*\((?:single|ep|deluxe(?:\s+edition)?|remastered(?:\s+\d{4})?)\)\s*$/i, '')
    .trim();
  return normalizeLookupName(stripped || rawTitle);
}

function stripArtistPrefixFromVideoTitle(rawTitle: string, artistName: string): string {
  let out = String(rawTitle || '').trim();
  const dashIdx = out.indexOf(' - ');
  if (dashIdx > 0 && dashIdx < 50) {
    const left = out.slice(0, dashIdx).trim();
    const right = out.slice(dashIdx + 3).trim();
    if (right.length >= 2 && isArtistNameMatch(left, artistName)) {
      out = right;
    }
  }
  out = out
    .replace(
      /\s*[\(\[](?:official[^)\]]*|music\s*video[^)\]]*|lyric[^)\]]*|lirik[^)\]]*|audio[^)\]]*|mv|m\/v|hd|4k|hq|visualizer[^)\]]*)[\)\]]/gi,
      ''
    )
    .replace(/\s*\|\s*(?:official|lyric|lirik|audio|mv).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return out || rawTitle.trim();
}

export function isArtistNameMatch(candidateArtist: string | undefined, targetArtist: string): boolean {
  const candNorm = normalizeLookupName(candidateArtist || '');
  const targetNorm = normalizeLookupName(targetArtist);
  if (!candNorm || !targetNorm) return false;
  if (candNorm === targetNorm) return true;

  // Check primary artist segment before collaborators (e.g. "Afgan & Raisa", "Sal Priadi feat. Nadin Amizah")
  const primaryParts = String(candidateArtist || '')
    .split(/\s+(?:feat\.?|ft\.?|featuring|with|x)\s+|\s*[,;&/]\s*/i)
    .map((p) => normalizeLookupName(p))
    .filter(Boolean);
  if (primaryParts.some((p) => p === targetNorm)) return true;

  // Whole-word match prevents "Afgan" from matching "Afghanistan"
  const wordRegex = new RegExp(`(?:^|\\s)${escapeRegExp(targetNorm)}(?:$|\\s)`);
  if (targetNorm.length >= 3 && wordRegex.test(candNorm)) return true;

  return false;
}

function normalizeRecordType(
  rawType: string | undefined,
  title: string,
  trackCount?: number
): ArtistAlbumRecordType {
  const lower = String(rawType || '').trim().toLowerCase();
  if (lower === 'single') return 'single';
  if (lower === 'ep') return 'ep';
  if (/\b-\s*single\b/i.test(title)) return 'single';
  if (/\b-\s*ep\b/i.test(title) || /\bep\b$/i.test(title.trim())) return 'ep';
  if (typeof trackCount === 'number' && trackCount > 0) {
    if (trackCount <= 2) return 'single';
    if (trackCount <= 6) return 'ep';
    return 'album';
  }
  return 'album';
}

function pickBestDeezerArtistMatch(
  candidates: DeezerArtistObj[],
  queryName: string
): DeezerArtistObj | null {
  const valid = candidates.filter((c) => c.id && c.name);
  if (valid.length === 0) return null;
  const target = normalizeLookupName(queryName);

  const scored = valid.map((cand) => {
    const norm = normalizeLookupName(cand.name || '');
    const fans = typeof cand.nb_fan === 'number' && Number.isFinite(cand.nb_fan) ? cand.nb_fan : 0;
    let tier = 0;
    if (norm === target) {
      tier = 3;
    } else if (norm.startsWith(`${target} `) || target.startsWith(`${norm} `)) {
      tier = 2;
    } else if (isArtistNameMatch(cand.name, queryName)) {
      tier = 1;
    }
    return { cand, tier, fans };
  });

  scored.sort((a, b) => b.tier - a.tier || b.fans - a.fans);
  return scored[0]?.cand ?? valid[0];
}

async function fetchDeezerArtistProfile(deezerId: string): Promise<ArtistProfileResponse | null> {
  const [artistRes, topRes, albumsRes, relatedRes] = await Promise.allSettled([
    fetchJsonWithTimeout<DeezerArtistObj>(
      `https://api.deezer.com/artist/${encodeURIComponent(deezerId)}`,
      3400
    ),
    fetchJsonWithTimeout<{
      data?: Array<{
        id?: number;
        title?: string;
        duration?: number;
        preview?: string;
        artist?: { name?: string };
        album?: {
          title?: string;
          cover_xl?: string;
          cover_big?: string;
          cover_medium?: string;
        };
      }>;
    }>(`https://api.deezer.com/artist/${encodeURIComponent(deezerId)}/top?limit=25`, 3400),
    fetchJsonWithTimeout<{
      data?: DeezerAlbumObj[];
    }>(`https://api.deezer.com/artist/${encodeURIComponent(deezerId)}/albums?limit=40`, 3400),
    fetchJsonWithTimeout<{
      data?: DeezerArtistObj[];
    }>(`https://api.deezer.com/artist/${encodeURIComponent(deezerId)}/related?limit=12`, 3400),
  ]);

  if (artistRes.status !== 'fulfilled' || !artistRes.value?.name) {
    return null;
  }

  const artist = artistRes.value;
  const name = artist.name!.trim();
  const rawArtistImage = artist.picture_xl || artist.picture_big || artist.picture_medium || null;
  const imageUrl = wrapSafeMediaProxyImage(rawArtistImage);

  const topTracks: NormalizedServerTrack[] =
    topRes.status === 'fulfilled'
      ? (topRes.value.data || [])
          .filter((t) => t.id && t.title)
          .slice(0, 25)
          .map((t) => {
            const thumb = wrapSafeMediaProxyImage(
              t.album?.cover_medium || t.album?.cover_big || rawArtistImage
            );
            const hd = wrapSafeMediaProxyImage(
              t.album?.cover_xl || t.album?.cover_big || t.album?.cover_medium || rawArtistImage
            );
            const rawTrackArtist = (t.artist?.name || name).trim();
            const albumTitle = t.album?.title?.trim() || undefined;
            const cleanArtist =
              !rawTrackArtist ||
              (albumTitle && rawTrackArtist.toLowerCase() === albumTitle.toLowerCase())
                ? name
                : rawTrackArtist;
            return {
              id: `deezer-${t.id}`,
              title: t.title!.trim(),
              artist: cleanArtist,
              album: albumTitle,
              genre: 'Populer',
              duration: t.duration || 180,
              artworkUrl: thumb,
              artworkHdUrl: hd,
              streamUrl: t.preview || null,
              source: 'deezer' as const,
              isPreviewOnly: true,
              providerId: 'deezer',
            };
          })
      : [];

  const dedupedAlbums = new Map<string, ArtistAlbumItem>();
  if (albumsRes.status === 'fulfilled') {
    for (const a of albumsRes.value.data || []) {
      if (!a.id || !a.title) continue;
      const cleanTitle = a.title.trim();
      const trackCount = typeof a.nb_tracks === 'number' && a.nb_tracks > 0 ? a.nb_tracks : undefined;
      const recordType = normalizeRecordType(a.record_type, cleanTitle, trackCount);
      const dedupeKey = `${normalizeLookupName(cleanTitle)}::${recordType}`;
      const candidate: ArtistAlbumItem = {
        id: `deezer-alb-${a.id}`,
        title: cleanTitle,
        releaseDate: a.release_date || '',
        year: parseReleaseYear(a.release_date),
        artworkUrl: wrapSafeMediaProxyImage(a.cover_xl || a.cover_big || a.cover_medium),
        trackCount,
        recordType,
      };
      const existing = dedupedAlbums.get(dedupeKey);
      if (
        !existing ||
        (candidate.trackCount || 0) > (existing.trackCount || 0) ||
        candidate.releaseDate > existing.releaseDate
      ) {
        dedupedAlbums.set(dedupeKey, candidate);
      }
    }
  }

  const albums: ArtistAlbumItem[] = Array.from(dedupedAlbums.values()).sort((a, b) => {
    if (a.releaseDate && b.releaseDate) {
      return b.releaseDate.localeCompare(a.releaseDate);
    }
    return (b.year || 0) - (a.year || 0);
  });

  const similarArtists: SimilarArtistItem[] =
    relatedRes.status === 'fulfilled'
      ? (relatedRes.value.data || [])
          .filter((r) => r.id && r.name)
          .slice(0, 12)
          .map((r) => ({
            id: `deezer-${r.id}`,
            name: r.name!.trim(),
            imageUrl: wrapSafeMediaProxyImage(r.picture_big || r.picture_medium || r.picture_xl),
            fans: r.nb_fan,
          }))
      : [];

  const releaseCount = albums.length || artist.nb_album || 0;
  const bio =
    typeof artist.nb_fan === 'number' && artist.nb_fan > 0
      ? `${name} — ${releaseCount} rilisan katalog · ${artist.nb_fan.toLocaleString('id-ID')} penggemar.`
      : `${name} — profil artis lengkap dengan lagu populer dan diskografi kronologis.`;

  return {
    id: `deezer-${artist.id ?? deezerId}`,
    name,
    bio,
    genre: 'Artis Katalog',
    imageUrl,
    fans: artist.nb_fan,
    verified: true,
    topTracks,
    albums,
    similarArtists,
  };
}

async function fetchItunesArtistFallback(queryName: string): Promise<ArtistProfileResponse | null> {
  try {
    const [songsRes, albumsRes] = await Promise.allSettled([
      fetchJsonWithTimeout<{
        results?: Array<{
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
        `https://itunes.apple.com/search?term=${encodeURIComponent(queryName)}&media=music&entity=song&limit=35`,
        3600
      ),
      fetchJsonWithTimeout<{
        results?: Array<{
          collectionId?: number;
          artistName?: string;
          collectionName?: string;
          collectionType?: string;
          releaseDate?: string;
          artworkUrl100?: string;
          trackCount?: number;
          primaryGenreName?: string;
        }>;
      }>(
        `https://itunes.apple.com/search?term=${encodeURIComponent(queryName)}&media=music&entity=album&limit=35`,
        3600
      ),
    ]);

    const songRows = songsRes.status === 'fulfilled' ? songsRes.value.results || [] : [];
    const albumRows = albumsRes.status === 'fulfilled' ? albumsRes.value.results || [] : [];
    if (songRows.length === 0 && albumRows.length === 0) return null;

    const matchingSongs = songRows.filter((r) => isArtistNameMatch(r.artistName, queryName));
    const matchingAlbums = albumRows.filter((a) => isArtistNameMatch(a.artistName, queryName));
    if (matchingSongs.length === 0 && matchingAlbums.length === 0) return null;

    const artistName =
      matchingSongs[0]?.artistName?.trim() || matchingAlbums[0]?.artistName?.trim() || queryName;
    const genre =
      matchingSongs[0]?.primaryGenreName || matchingAlbums[0]?.primaryGenreName || 'Musik';

    const seenTrackTitles = new Set<string>();
    const topTracks: NormalizedServerTrack[] = [];
    for (const r of matchingSongs) {
      if (!r.trackId || !r.trackName) continue;
      const titleKey = cleanTrackTitleForDedupe(r.trackName);
      if (!titleKey || seenTrackTitles.has(titleKey)) continue;
      seenTrackTitles.add(titleKey);
      const rawHd = r.artworkUrl100 ? r.artworkUrl100.replace('100x100bb', '600x600bb') : null;
      const rawTrackArtist = (r.artistName || artistName).trim();
      const albumTitle = r.collectionName?.trim() || undefined;
      const cleanArtist =
        !rawTrackArtist ||
        (albumTitle && rawTrackArtist.toLowerCase() === albumTitle.toLowerCase())
          ? artistName
          : rawTrackArtist;
      topTracks.push({
        id: `itunes-${r.trackId}`,
        title: r.trackName.trim(),
        artist: cleanArtist,
        album: albumTitle,
        genre: r.primaryGenreName || genre,
        duration: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : 180,
        artworkUrl: wrapSafeMediaProxyImage(r.artworkUrl100),
        artworkHdUrl: wrapSafeMediaProxyImage(rawHd),
        streamUrl: r.previewUrl || null,
        source: 'itunes' as const,
        isPreviewOnly: true,
        providerId: 'itunes',
      });
      if (topTracks.length >= MAX_ARTIST_TOP_TRACKS) break;
    }

    const albumMap = new Map<string, ArtistAlbumItem>();
    for (const al of matchingAlbums) {
      if (!al.collectionId || !al.collectionName) continue;
      const cleanTitle = al.collectionName.trim();
      const isoDate = (al.releaseDate || '').slice(0, 10);
      const trackCount = typeof al.trackCount === 'number' && al.trackCount > 0 ? al.trackCount : undefined;
      // iTunes labels singles/EPs with collectionType="Album", so classify by title & trackCount
      const recordType = normalizeRecordType(undefined, cleanTitle, trackCount);
      const rawArt = al.artworkUrl100 ? al.artworkUrl100.replace('100x100bb', '600x600bb') : null;
      const dedupeKey = normalizeAlbumDedupeKey(cleanTitle);
      const candidate: ArtistAlbumItem = {
        id: `itunes-alb-${al.collectionId}`,
        title: cleanTitle,
        releaseDate: isoDate,
        year: parseReleaseYear(isoDate),
        artworkUrl: wrapSafeMediaProxyImage(rawArt),
        trackCount,
        recordType,
      };
      const existing = albumMap.get(dedupeKey);
      if (
        !existing ||
        (candidate.trackCount || 0) > (existing.trackCount || 0) ||
        candidate.releaseDate > existing.releaseDate
      ) {
        albumMap.set(dedupeKey, candidate);
      }
    }

    if (albumMap.size === 0) {
      for (const r of matchingSongs) {
        if (!r.collectionId || !r.collectionName) continue;
        const cleanTitle = r.collectionName.trim();
        const key = normalizeAlbumDedupeKey(cleanTitle);
        if (albumMap.has(key)) continue;
        const isoDate = (r.releaseDate || '').slice(0, 10);
        const rawArt = r.artworkUrl100 ? r.artworkUrl100.replace('100x100bb', '600x600bb') : null;
        albumMap.set(key, {
          id: `itunes-alb-${r.collectionId}`,
          title: cleanTitle,
          releaseDate: isoDate,
          year: parseReleaseYear(isoDate),
          artworkUrl: wrapSafeMediaProxyImage(rawArt),
          recordType: normalizeRecordType(undefined, cleanTitle),
        });
      }
    }

    const albums = Array.from(albumMap.values()).sort((a, b) => {
      if (a.releaseDate && b.releaseDate) return b.releaseDate.localeCompare(a.releaseDate);
      return (b.year || 0) - (a.year || 0);
    });

    // Extract related artists from broader song search results if different artist
    const similarMap = new Map<string, SimilarArtistItem>();
    for (const r of songRows) {
      const otherName = r.artistName?.trim();
      if (!otherName) continue;
      const norm = normalizeLookupName(otherName);
      if (!norm || isArtistNameMatch(otherName, artistName) || similarMap.has(norm)) continue;
      const rawArt = r.artworkUrl100 ? r.artworkUrl100.replace('100x100bb', '400x400bb') : null;
      similarMap.set(norm, {
        id: `itunes-art-${encodeURIComponent(norm)}`,
        name: otherName,
        imageUrl: wrapSafeMediaProxyImage(rawArt),
      });
      if (similarMap.size >= 8) break;
    }

    return {
      id: `artist-${encodeURIComponent(artistName.toLowerCase())}`,
      name: artistName,
      bio: `${artistName} — ${genre} · ${topTracks.length} lagu populer dan ${albums.length} rilisan katalog.`,
      genre,
      imageUrl: topTracks[0]?.artworkHdUrl || albums[0]?.artworkUrl || topTracks[0]?.artworkUrl || null,
      verified: albums.length > 0,
      topTracks,
      albums,
      similarArtists: Array.from(similarMap.values()),
    };
  } catch {
    return null;
  }
}

function mergeTopTracksMultiSource(
  lists: NormalizedServerTrack[][],
  maxCount = MAX_ARTIST_TOP_TRACKS
): NormalizedServerTrack[] {
  const seen = new Set<string>();
  const merged: NormalizedServerTrack[] = [];
  for (const list of lists) {
    for (const tr of list) {
      if (!tr?.title) continue;
      const key = cleanTrackTitleForDedupe(tr.title);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      merged.push(tr);
      if (merged.length >= maxCount) return merged;
    }
  }
  return merged;
}

function mergeAlbumsMultiSource(
  deezerAlbums: ArtistAlbumItem[],
  itunesAlbums: ArtistAlbumItem[]
): ArtistAlbumItem[] {
  const deduped = new Map<string, ArtistAlbumItem>();
  for (const alb of [...deezerAlbums, ...itunesAlbums]) {
    if (!alb?.title) continue;
    const key = normalizeAlbumDedupeKey(alb.title);
    if (!key) continue;
    const existing = deduped.get(key);
    if (!existing) {
      deduped.set(key, alb);
      continue;
    }
    const existingScore =
      (existing.trackCount || 0) * 10 +
      (existing.artworkUrl ? 5 : 0) +
      (existing.releaseDate ? 3 : 0) +
      (existing.id.startsWith('deezer-alb-') ? 2 : 0);
    const candScore =
      (alb.trackCount || 0) * 10 +
      (alb.artworkUrl ? 5 : 0) +
      (alb.releaseDate ? 3 : 0) +
      (alb.id.startsWith('deezer-alb-') ? 2 : 0);
    if (candScore > existingScore) {
      deduped.set(key, {
        ...alb,
        artworkUrl: alb.artworkUrl || existing.artworkUrl,
        releaseDate: alb.releaseDate || existing.releaseDate,
        year: alb.year ?? existing.year,
      });
    } else if (!existing.artworkUrl && alb.artworkUrl) {
      deduped.set(key, { ...existing, artworkUrl: alb.artworkUrl });
    }
  }

  return Array.from(deduped.values()).sort((a, b) => {
    const yDiff = (b.year || 0) - (a.year || 0);
    if (yDiff !== 0) return yDiff;
    if (a.releaseDate && b.releaseDate) {
      return b.releaseDate.localeCompare(a.releaseDate);
    }
    return a.title.localeCompare(b.title);
  });
}

async function supplementArtistTracksFromCatalog(
  artistName: string,
  existingTracks: NormalizedServerTrack[]
): Promise<NormalizedServerTrack[]> {
  if (existingTracks.length >= MIN_TARGET_TOP_TRACKS) return existingTracks;
  try {
    const rawVideos = await searchArtistCatalogTracks(`${artistName} official audio`, 22);
    const filtered: NormalizedServerTrack[] = [];
    const targetNorm = normalizeLookupName(artistName);
    const wordRegex = new RegExp(`(?:^|\\s)${escapeRegExp(targetNorm)}(?:$|\\s)`);

    for (const v of rawVideos) {
      if (!v.title || (v.duration && (v.duration < 60 || v.duration > 540))) continue;
      const titleNorm = normalizeLookupName(v.title);
      const artistMatches =
        isArtistNameMatch(v.artist, artistName) ||
        isArtistNameMatch(v.channelName, artistName) ||
        (targetNorm.length >= 3 && wordRegex.test(titleNorm));
      if (!artistMatches) continue;

      const cleanTitle = stripArtistPrefixFromVideoTitle(v.title, artistName);
      if (!cleanTitle || /full\s*album|playlist|kumpulan|mixtape|nonstop/i.test(cleanTitle)) {
        continue;
      }

      filtered.push({
        ...v,
        title: cleanTitle,
        artist: isArtistNameMatch(v.artist, artistName) ? v.artist : artistName,
        artworkUrl: wrapSafeMediaProxyImage(v.artworkUrl),
        artworkHdUrl: wrapSafeMediaProxyImage(v.artworkHdUrl || v.artworkUrl),
      });
    }

    return mergeTopTracksMultiSource([existingTracks, filtered], MAX_ARTIST_TOP_TRACKS);
  } catch {
    return existingTracks;
  }
}

function mergeArtistProfiles(
  deezerProfile: ArtistProfileResponse | null,
  itunesProfile: ArtistProfileResponse | null
): ArtistProfileResponse | null {
  if (!deezerProfile && !itunesProfile) return null;
  if (!deezerProfile) return itunesProfile;
  if (!itunesProfile) {
    return {
      ...deezerProfile,
      topTracks: mergeTopTracksMultiSource([deezerProfile.topTracks], MAX_ARTIST_TOP_TRACKS),
    };
  }

  const name = deezerProfile.name || itunesProfile.name;
  const topTracks = mergeTopTracksMultiSource(
    [deezerProfile.topTracks, itunesProfile.topTracks],
    MAX_ARTIST_TOP_TRACKS
  );
  const albums = mergeAlbumsMultiSource(deezerProfile.albums, itunesProfile.albums);
  const similarArtists =
    deezerProfile.similarArtists.length > 0
      ? deezerProfile.similarArtists
      : itunesProfile.similarArtists;
  const genre =
    itunesProfile.genre && itunesProfile.genre !== 'Musik'
      ? itunesProfile.genre
      : deezerProfile.genre;
  const fans = deezerProfile.fans;
  const releaseCount = albums.length;
  const bio =
    typeof fans === 'number' && fans > 0
      ? `${name} — ${releaseCount} rilisan katalog · ${fans.toLocaleString('id-ID')} penggemar.`
      : `${name} — ${genre} · ${topTracks.length} lagu populer dan ${releaseCount} rilisan katalog.`;

  return {
    id: deezerProfile.id,
    name,
    bio,
    genre,
    imageUrl: deezerProfile.imageUrl || itunesProfile.imageUrl,
    fans,
    verified: deezerProfile.verified || itunesProfile.verified,
    topTracks,
    albums,
    similarArtists,
  };
}

export async function resolveArtistProfile(rawId: string): Promise<ArtistProfileResponse | null> {
  const clean = sanitizeArtistIdParam(rawId);
  if (!clean) return null;

  // 1. Direct numeric Deezer ID (e.g. "27" or "deezer-27") — enrich in parallel with iTunes by resolved name
  const deezerIdMatch = clean.match(/^(?:deezer-)?(\d{1,12})$/i);
  if (deezerIdMatch) {
    const deezerProfile = await fetchDeezerArtistProfile(deezerIdMatch[1]);
    if (deezerProfile) {
      const itunesRes = await Promise.allSettled([fetchItunesArtistFallback(deezerProfile.name)]);
      const itunesProfile = itunesRes[0].status === 'fulfilled' ? itunesRes[0].value : null;
      const merged = mergeArtistProfiles(deezerProfile, itunesProfile)!;
      merged.topTracks = await supplementArtistTracksFromCatalog(merged.name, merged.topTracks);
      return merged;
    }
  }

  // 2. Multi-source parallel resolution: Deezer (limit=6 exact match -> top 25 / albums 40 / related 12) + iTunes (35 songs / 35 albums)
  let decoded = clean;
  try {
    decoded = decodeURIComponent(clean);
  } catch {
    decoded = clean;
  }
  const queryName = decoded.replace(/[-_+]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!queryName) return null;

  const deezerPipeline = (async (): Promise<ArtistProfileResponse | null> => {
    try {
      const search = await fetchJsonWithTimeout<{ data?: DeezerArtistObj[] }>(
        `https://api.deezer.com/search/artist?q=${encodeURIComponent(queryName)}&limit=6`,
        3200
      );
      const best = pickBestDeezerArtistMatch(search.data || [], queryName);
      if (!best?.id) return null;
      return await fetchDeezerArtistProfile(String(best.id));
    } catch {
      return null;
    }
  })();

  const [deezerSettled, itunesSettled] = await Promise.allSettled([
    deezerPipeline,
    fetchItunesArtistFallback(queryName),
  ]);

  const deezerProfile = deezerSettled.status === 'fulfilled' ? deezerSettled.value : null;
  const itunesProfile = itunesSettled.status === 'fulfilled' ? itunesSettled.value : null;

  const merged = mergeArtistProfiles(deezerProfile, itunesProfile);
  if (!merged) return null;

  merged.topTracks = await supplementArtistTracksFromCatalog(merged.name, merged.topTracks);
  return merged;
}

async function fetchDeezerAlbumDetail(deezerAlbumId: string): Promise<AlbumDetailResponse | null> {
  const [albumRes, tracksRes] = await Promise.allSettled([
    fetchJsonWithTimeout<DeezerAlbumObj>(
      `https://api.deezer.com/album/${encodeURIComponent(deezerAlbumId)}`,
      3400
    ),
    fetchJsonWithTimeout<{
      data?: Array<{
        id?: number;
        title?: string;
        duration?: number;
        track_position?: number;
        preview?: string;
        artist?: { name?: string };
      }>;
    }>(`https://api.deezer.com/album/${encodeURIComponent(deezerAlbumId)}/tracks?limit=100`, 3400),
  ]);

  if (albumRes.status !== 'fulfilled' || !albumRes.value?.title) {
    return null;
  }

  const album = albumRes.value;
  const title = album.title!.trim();
  const artist = (album.artist?.name || 'Artis').trim();
  const genre = album.genres?.data?.[0]?.name || 'Album';
  const rawCover = album.cover_xl || album.cover_big || album.cover_medium || null;
  const artworkUrl = wrapSafeMediaProxyImage(rawCover);
  const thumbUrl = wrapSafeMediaProxyImage(album.cover_medium || album.cover_big || rawCover);

  const rawTracks =
    tracksRes.status === 'fulfilled' && (tracksRes.value.data?.length || 0) > 0
      ? tracksRes.value.data || []
      : album.tracks?.data || [];

  const tracks: AlbumTrackItem[] = rawTracks
    .filter((t) => t.id && t.title)
    .map((t, index) => {
      const rawTrackArtist = (t.artist?.name || artist).trim();
      const cleanArtist =
        !rawTrackArtist || rawTrackArtist.toLowerCase() === title.toLowerCase()
          ? artist
          : rawTrackArtist;
      return {
        id: `deezer-${t.id}`,
        trackNumber: typeof t.track_position === 'number' && t.track_position > 0 ? t.track_position : index + 1,
        title: t.title!.trim(),
        artist: cleanArtist,
        album: title,
        genre,
        duration: typeof t.duration === 'number' && t.duration > 0 ? t.duration : 180,
        artworkUrl: thumbUrl || artworkUrl,
        artworkHdUrl: artworkUrl || thumbUrl,
        streamUrl: t.preview || null,
        source: 'deezer' as const,
        isPreviewOnly: true,
        providerId: 'deezer',
      };
    })
    .sort((a, b) => a.trackNumber - b.trackNumber);

  const totalTracks = tracks.length || album.nb_tracks || 0;
  const totalDurationSec =
    tracks.reduce((sum, tr) => sum + (tr.duration || 0), 0) || album.duration || 0;
  const releaseDate = album.release_date || '';

  return {
    id: `deezer-alb-${album.id ?? deezerAlbumId}`,
    title,
    artist,
    releaseDate,
    year: parseReleaseYear(releaseDate),
    recordType: normalizeRecordType(album.record_type, title, album.nb_tracks || totalTracks),
    artworkUrl,
    totalTracks,
    totalDurationSec,
    tracks,
  };
}

async function fetchItunesAlbumDetail(itunesAlbumId: string): Promise<AlbumDetailResponse | null> {
  try {
    const data = await fetchJsonWithTimeout<{
      results?: Array<{
        wrapperType?: string;
        kind?: string;
        collectionId?: number;
        collectionName?: string;
        collectionType?: string;
        artistName?: string;
        releaseDate?: string;
        artworkUrl100?: string;
        trackCount?: number;
        primaryGenreName?: string;
        trackId?: number;
        trackName?: string;
        trackNumber?: number;
        trackTimeMillis?: number;
        previewUrl?: string;
      }>;
    }>(
      `https://itunes.apple.com/lookup?id=${encodeURIComponent(itunesAlbumId)}&entity=song`,
      3600
    );

    const rows = data.results || [];
    if (rows.length === 0) return null;

    const collectionRow =
      rows.find((r) => r.wrapperType === 'collection') || rows[0];
    const songRows = rows.filter(
      (r) => (r.wrapperType === 'track' || r.kind === 'song') && r.trackId && r.trackName
    );

    const title = (collectionRow.collectionName || 'Album').trim();
    const artist = (collectionRow.artistName || songRows[0]?.artistName || 'Artis').trim();
    const genre = collectionRow.primaryGenreName || songRows[0]?.primaryGenreName || 'Musik';
    const releaseDate = (collectionRow.releaseDate || songRows[0]?.releaseDate || '').slice(0, 10);
    const rawArtHd = collectionRow.artworkUrl100
      ? collectionRow.artworkUrl100.replace('100x100bb', '600x600bb')
      : null;
    const artworkUrl = wrapSafeMediaProxyImage(rawArtHd || collectionRow.artworkUrl100);

    const tracks: AlbumTrackItem[] = songRows
      .map((s, idx) => {
        const sHd = s.artworkUrl100
          ? s.artworkUrl100.replace('100x100bb', '600x600bb')
          : rawArtHd;
        const rawTrackArtist = (s.artistName || artist).trim();
        const cleanArtist =
          !rawTrackArtist || rawTrackArtist.toLowerCase() === title.toLowerCase()
            ? artist
            : rawTrackArtist;
        return {
          id: `itunes-${s.trackId}`,
          trackNumber: typeof s.trackNumber === 'number' && s.trackNumber > 0 ? s.trackNumber : idx + 1,
          title: s.trackName!.trim(),
          artist: cleanArtist,
          album: title,
          genre: s.primaryGenreName || genre,
          duration: s.trackTimeMillis ? Math.max(30, Math.round(s.trackTimeMillis / 1000)) : 180,
          artworkUrl: wrapSafeMediaProxyImage(s.artworkUrl100) || artworkUrl,
          artworkHdUrl: wrapSafeMediaProxyImage(sHd) || artworkUrl,
          streamUrl: s.previewUrl || null,
          source: 'itunes' as const,
          isPreviewOnly: true,
          providerId: 'itunes',
        };
      })
      .sort((a, b) => a.trackNumber - b.trackNumber);

    const totalTracks = tracks.length || collectionRow.trackCount || 0;
    const totalDurationSec = tracks.reduce((sum, tr) => sum + (tr.duration || 0), 0);

    return {
      id: `itunes-alb-${collectionRow.collectionId ?? itunesAlbumId}`,
      title,
      artist,
      releaseDate,
      year: parseReleaseYear(releaseDate),
      recordType: normalizeRecordType(collectionRow.collectionType, title, totalTracks),
      artworkUrl,
      totalTracks,
      totalDurationSec,
      tracks,
    };
  } catch {
    return null;
  }
}

async function resolveAlbumDetail(rawId: string): Promise<AlbumDetailResponse | null> {
  const clean = sanitizeAlbumIdParam(rawId);
  if (!clean) return null;

  const deezerMatch = clean.match(/^(?:deezer-alb-)?(\d{1,14})$/i);
  if (deezerMatch) {
    return fetchDeezerAlbumDetail(deezerMatch[1]);
  }

  const itunesMatch = clean.match(/^(?:itunes-alb-|alb-)(\d{1,14})$/i);
  if (itunesMatch) {
    return fetchItunesAlbumDetail(itunesMatch[1]);
  }

  return null;
}

export function registerArtistRoutes(app: Express, ctx: ServerRouteContext): void {
  // Artist Profile Endpoint: top tracks, categorized albums/singles/EPs, bio, similar artists with photos
  app.get('/api/artist/:id', async (req: Request, res: Response) => {
    const clientIp = getTrustedClientIp(req);
    const rl = await ctx.checkGeneralLimit(clientIp);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ error: 'Terlalu banyak permintaan profil artis.' });
      return;
    }

    const rawId = sanitizeArtistIdParam(String(req.params.id || ''));
    if (!rawId || !/^[\p{L}\p{N}\s._&'%+-]{1,100}$/u.test(rawId)) {
      res.status(400).json({ error: 'ID atau nama artis tidak valid.' });
      return;
    }

    const cacheKey = `artist_profile_v3:${rawId.toLowerCase()}`;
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

  // Album Detail & Ordered Tracklist Endpoint (supports deezer-alb-<id> & itunes-alb-<id>)
  app.get('/api/album/:id', async (req: Request, res: Response) => {
    const clientIp = getTrustedClientIp(req);
    const rl = await ctx.checkGeneralLimit(clientIp);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ error: 'Terlalu banyak permintaan detail album.' });
      return;
    }

    const rawId = sanitizeAlbumIdParam(String(req.params.id || ''));
    if (!rawId || !/^(?:deezer-alb-|itunes-alb-|alb-)?\d{1,14}$/i.test(rawId)) {
      res.status(400).json({ error: 'ID album tidak valid.' });
      return;
    }

    const cacheKey = `album_detail_v1:${rawId.toLowerCase()}`;
    const cached = getCache<AlbumDetailResponse>(cacheKey);
    if (cached) {
      res.setHeader('X-TAKT-Cache', 'HIT');
      sendJsonWithEtag(req, res, cached, 'public, max-age=300, stale-while-revalidate=900');
      return;
    }

    const album = await serverSingleflight.run(cacheKey, () => resolveAlbumDetail(rawId));
    if (!album) {
      res.status(404).json({ error: 'Detail album tidak ditemukan.' });
      return;
    }

    setCache(cacheKey, album, SEARCH_CACHE_TTL_MS, SEARCH_STALE_TTL_MS);
    res.setHeader('X-TAKT-Cache', 'MISS');
    sendJsonWithEtag(req, res, album, 'public, max-age=300, stale-while-revalidate=900');
  });
}
