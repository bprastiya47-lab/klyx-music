/**
 * ReFourX v13.2 — Followed Artists & Local Release Radar Feed
 *
 * Reads locally followed artists (`getFollowedArtists`), fetches latest releases
 * from `/api/artist/:id` (max 6 top artists) with a 6-hour local cache TTL so it
 * stays lightweight and quota-friendly, and provides shareable deep-link helpers.
 */

import { apiUrl } from '../lib/api';
import { readSafeStorage, writeSafeStorage } from '../utils/safeStorage';
import { getFollowedArtists } from './metadataEnricher';

export const FOLLOWED_FEED_CACHE_STORAGE_ID = 'refourx_v132_followed_radar_v1';
export const FOLLOWED_FEED_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
export const FOLLOWED_FEED_MAX_ARTISTS = 6;
export const CANONICAL_SHARE_ORIGIN = 'https://refourx.vercel.app';

export interface FollowedArtistCard {
  name: string;
  avatarUrl: string | null;
  latestReleaseTitle?: string;
  latestReleaseYear?: number;
}

export interface FollowedReleaseItem {
  id: string;
  title: string;
  artist: string;
  year: number | null;
  recordType: 'album' | 'single' | 'ep';
  coverUrl: string | null;
}

export interface FollowedArtistsFeedSnapshot {
  fetchedAt: number;
  artistSignature: string;
  artists: FollowedArtistCard[];
  releases: FollowedReleaseItem[];
}

export interface ParsedArtistDeepLink {
  artistName: string | null;
  albumId: string | null;
}

interface RawArtistApiPayload {
  name?: string;
  avatarUrl?: string | null;
  imageUrl?: string | null;
  albums?: Array<{
    id?: string;
    title?: string;
    year?: number | null;
    recordType?: string;
    coverUrl?: string | null;
    artworkUrl?: string | null;
  }>;
}

export function buildArtistShareUrl(
  artistName: string,
  albumId?: string | null,
  origin: string = CANONICAL_SHARE_ORIGIN
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const params = new URLSearchParams();
  const cleanArtist = artistName.trim();
  if (cleanArtist) params.set('artist', cleanArtist);
  const cleanAlbum = (albumId || '').trim();
  if (cleanAlbum) params.set('album', cleanAlbum);
  const qs = params.toString();
  return qs ? `${cleanOrigin}/?${qs}` : cleanOrigin;
}

export function parseArtistDeepLinkParams(search: string): ParsedArtistDeepLink {
  const raw = (search || '').trim();
  if (!raw) return { artistName: null, albumId: null };
  try {
    const params = new URLSearchParams(raw.startsWith('?') ? raw : `?${raw}`);
    const artistName = params.get('artist')?.trim() || null;
    const albumId = params.get('album')?.trim() || null;
    return { artistName, albumId };
  } catch {
    return { artistName: null, albumId: null };
  }
}

function makeSignature(names: readonly string[]): string {
  return names.map((n) => n.trim().toLowerCase()).join('|');
}

export function loadCachedFollowedArtistsFeed(
  nowMs: number = Date.now(),
  followedNames: readonly string[] = getFollowedArtists().slice(0, FOLLOWED_FEED_MAX_ARTISTS)
): FollowedArtistsFeedSnapshot | null {
  const raw = readSafeStorage(FOLLOWED_FEED_CACHE_STORAGE_ID);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as FollowedArtistsFeedSnapshot;
    if (!parsed || !Array.isArray(parsed.artists) || !Array.isArray(parsed.releases)) {
      return null;
    }
    const sig = makeSignature(followedNames);
    if (parsed.artistSignature !== sig) return null;
    if (nowMs - Number(parsed.fetchedAt || 0) > FOLLOWED_FEED_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveCachedFollowedArtistsFeed(snapshot: FollowedArtistsFeedSnapshot): void {
  try {
    writeSafeStorage(FOLLOWED_FEED_CACHE_STORAGE_ID, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeRecordType(raw?: string): 'album' | 'single' | 'ep' {
  const low = (raw || '').toLowerCase();
  if (low === 'single') return 'single';
  if (low === 'ep') return 'ep';
  return 'album';
}

export async function fetchFollowedArtistsFeed(options?: {
  isOnline?: boolean;
  extraDataSaver?: boolean;
  forceRefresh?: boolean;
  signal?: AbortSignal;
  fetcher?: typeof fetch;
}): Promise<FollowedArtistsFeedSnapshot> {
  const followed = getFollowedArtists().slice(0, FOLLOWED_FEED_MAX_ARTISTS);
  const sig = makeSignature(followed);

  if (followed.length === 0) {
    return { fetchedAt: Date.now(), artistSignature: '', artists: [], releases: [] };
  }

  const now = Date.now();
  if (!options?.forceRefresh) {
    const cached = loadCachedFollowedArtistsFeed(now, followed);
    if (cached) return cached;
  }

  const online =
    typeof options?.isOnline === 'boolean'
      ? options.isOnline
      : typeof navigator !== 'undefined'
        ? navigator.onLine
        : true;

  const fallbackCards: FollowedArtistCard[] = followed.map((name) => ({
    name,
    avatarUrl: null,
  }));

  if (!online) {
    return {
      fetchedAt: now,
      artistSignature: sig,
      artists: fallbackCards,
      releases: [],
    };
  }

  const fetchImpl = options?.fetcher ?? (typeof fetch !== 'undefined' ? fetch : null);
  if (!fetchImpl) {
    return { fetchedAt: now, artistSignature: sig, artists: fallbackCards, releases: [] };
  }

  // Respect Extra Data Saver by fetching up to 3 top artists instead of 6
  const fetchLimit = options?.extraDataSaver ? Math.min(3, followed.length) : followed.length;
  const targets = followed.slice(0, fetchLimit);

  const artists: FollowedArtistCard[] = [];
  const releases: FollowedReleaseItem[] = [];
  const seenReleaseIds = new Set<string>();

  await Promise.all(
    targets.map(async (name) => {
      try {
        const res = await fetchImpl(apiUrl(`/api/artist/${encodeURIComponent(name)}`), {
          signal: options?.signal,
        });
        if (!res.ok) {
          artists.push({ name, avatarUrl: null });
          return;
        }
        const json = (await res.json()) as RawArtistApiPayload;
        const avatarUrl = json.avatarUrl || json.imageUrl || null;
        const sortedAlbums = (Array.isArray(json.albums) ? json.albums : [])
          .filter((a) => a && a.title)
          .sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0));

        const latest = sortedAlbums[0];
        artists.push({
          name: json.name || name,
          avatarUrl,
          latestReleaseTitle: latest?.title,
          latestReleaseYear: latest?.year ?? undefined,
        });

        for (const alb of sortedAlbums.slice(0, 2)) {
          const rid = String(alb.id || `${name}-${alb.title}`).trim();
          if (!rid || seenReleaseIds.has(rid)) continue;
          seenReleaseIds.add(rid);
          releases.push({
            id: rid,
            title: String(alb.title || '').trim(),
            artist: json.name || name,
            year: typeof alb.year === 'number' ? alb.year : null,
            recordType: normalizeRecordType(alb.recordType),
            coverUrl: alb.coverUrl || alb.artworkUrl || avatarUrl,
          });
        }
      } catch {
        artists.push({ name, avatarUrl: null });
      }
    })
  );

  // Append remaining followed artists (when extraDataSaver capped network requests)
  for (const name of followed.slice(fetchLimit)) {
    artists.push({ name, avatarUrl: null });
  }

  // Preserve followed order for artist cards & newest-first order for releases
  const orderMap = new Map(followed.map((n, idx) => [n.toLowerCase(), idx]));
  artists.sort(
    (a, b) => (orderMap.get(a.name.toLowerCase()) ?? 99) - (orderMap.get(b.name.toLowerCase()) ?? 99)
  );
  releases.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));

  const snapshot: FollowedArtistsFeedSnapshot = {
    fetchedAt: now,
    artistSignature: sig,
    artists,
    releases: releases.slice(0, 8),
  };
  saveCachedFollowedArtistsFeed(snapshot);
  return snapshot;
}
