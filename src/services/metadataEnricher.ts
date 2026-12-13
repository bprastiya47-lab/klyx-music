import { apiUrl, mediaProxyUrl } from '../lib/api';
import type { Track } from '../types/music';
import { readSafeStorage, writeSafeStorage } from '../utils/safeStorage';
import type { ListenEvent } from './wrappedStore';

export interface EnrichedMetadata {
  cleanTitle: string;
  cleanArtist: string;
  album?: string;
  releaseYear?: number;
  genre?: string;
  artworkHdUrl?: string;
}

export interface SmartPlaylist {
  id: string;
  name: string;
  subtitle: string;
  trackIds: string[];
}

export type ArtistAlbumRecordType = 'album' | 'ep' | 'single';

export interface ArtistAlbumSummary {
  id: string;
  title: string;
  year: string;
  releaseDate?: string;
  artworkUrl: string | null;
  trackCount: number;
  recordType: ArtistAlbumRecordType;
}

export interface SimilarArtistSummary {
  id: string;
  name: string;
  imageUrl: string | null;
  fans?: number;
}

export interface ArtistUniverseData {
  id?: string;
  name: string;
  bio: string;
  genre: string;
  bannerUrl: string | null;
  fans?: number;
  verified?: boolean;
  popularTracks: Track[];
  albums: ArtistAlbumSummary[];
  similarArtists: SimilarArtistSummary[];
}

export interface AlbumTrackEntry extends Track {
  trackNumber: number;
}

export interface AlbumDetailData {
  id: string;
  title: string;
  artist: string;
  releaseDate: string;
  year: number | null;
  recordType: ArtistAlbumRecordType;
  artworkUrl: string | null;
  totalTracks: number;
  totalDurationSec: number;
  tracks: AlbumTrackEntry[];
}

const FOLLOWED_ARTISTS_STORAGE_KEY = 'refourx_followed_artists_v1';

const NOISE_KEYWORDS = [
  'official music video',
  'official video',
  'official audio',
  'lyric video',
  'lyrics',
  'lirik',
  'mv',
  'm/v',
  'hd',
  '4k',
  'hq',
  'visualizer',
  'audio only',
  'full album',
];

function stripBracketedNoise(input: string): string {
  let out = '';
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === '(' || ch === '[') {
      const closeChar = ch === '(' ? ')' : ']';
      const end = input.indexOf(closeChar, i + 1);
      if (end > i) {
        const inner = input.slice(i + 1, end).trim().toLowerCase();
        const isNoise = NOISE_KEYWORDS.some((kw) => inner.startsWith(kw));
        if (isNoise) {
          i = end + 1;
          continue;
        }
      }
    }
    out += ch;
    i += 1;
  }
  return out;
}

/**
 * Cleans messy YouTube video titles & channel names into crisp catalog metadata.
 */
export function cleanTrackTitleAndArtist(rawTitle: string, rawArtist: string): {
  cleanTitle: string;
  cleanArtist: string;
} {
  let cleanArtist = (rawArtist || 'Unknown Artist')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/\s*VEVO$/i, '')
    .replace(/\s*Official(?:\s+Channel|\s+Music)?$/i, '')
    .trim();

  let cleanTitle = stripBracketedNoise(rawTitle || 'Untitled');
  const pipeIdx = cleanTitle.indexOf('|');
  if (pipeIdx > 0) {
    const tail = cleanTitle.slice(pipeIdx + 1).trim().toLowerCase();
    if (NOISE_KEYWORDS.some((kw) => tail.startsWith(kw)) || tail.startsWith('official')) {
      cleanTitle = cleanTitle.slice(0, pipeIdx);
    }
  }
  cleanTitle = cleanTitle.replace(/\s+/g, ' ').trim();

  // If title is "Artist - Song Name" and artist is generic, split cleanly
  const dashIdx = cleanTitle.indexOf(' - ');
  if (dashIdx > 1 && dashIdx < 45) {
    const left = cleanTitle.slice(0, dashIdx).trim();
    const right = cleanTitle.slice(dashIdx + 3).trim();
    if (right.length >= 2) {
      if (!cleanArtist || cleanArtist === 'YouTube Audio' || cleanArtist === 'Unknown Artist') {
        cleanArtist = left;
      }
      if (left.toLowerCase() === cleanArtist.toLowerCase()) {
        cleanTitle = right;
      }
    }
  }

  return {
    cleanTitle: cleanTitle || rawTitle.trim() || 'Untitled',
    cleanArtist: cleanArtist || 'Unknown Artist',
  };
}

/**
 * Extracts a clean primary artist name from channel labels or multi-artist credits
 * (e.g. "Sal Priadi - Topic", "Sal Priadi Official", "Sal Priadi feat. Nadin Amizah").
 */
export function extractPrimaryArtistName(rawArtist: string): string {
  const base = cleanTrackTitleAndArtist('', rawArtist).cleanArtist;
  const primary = base
    .split(/\s+(?:feat\.?|ft\.?|featuring|with|x)\s+|\s*[,;&/]\s*/i)[0]
    ?.replace(/\s*-\s*Topic$/i, '')
    .replace(/\s*Official(?:\s+Channel|\s+Music)?$/i, '')
    .replace(/\s*VEVO$/i, '')
    .trim();
  return primary || base || 'Artis';
}

function normalizeTrackTitleKey(title: string): string {
  const stripped = String(title || '')
    .replace(
      /\s*[\(\[](?:official[^)\]]*|music\s*video[^)\]]*|lyric[^)\]]*|lirik[^)\]]*|audio[^)\]]*|mv|m\/v|hd|4k|hq|visualizer[^)\]]*|remaster(?:ed)?[^)\]]*|radio\s*edit[^)\]]*|single\s*version[^)\]]*|feat\.?[^)\]]*|ft\.?[^)\]]*|featuring[^)\]]*|with\s+[^)\]]*)[\)\]]/gi,
      ' '
    )
    .replace(/\s*[-–|]\s*(?:official.*|remaster(?:ed)?.*|radio\s*edit.*|single\s*version.*)$/i, ' ')
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.*$/i, ' ');
  return stripped
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveClientImageUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/api/')) return apiUrl(trimmed);
  if (/^https?:\/\//i.test(trimmed)) return mediaProxyUrl(trimmed);
  return trimmed;
}

function inferClientRecordType(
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
  }
  return 'album';
}

/**
 * Local followed-artists persistence backed by safeStorage (no login required).
 */
export function getFollowedArtists(): string[] {
  const raw = readSafeStorage(FOLLOWED_ARTISTS_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(trimmed);
    }
    return out;
  } catch {
    return [];
  }
}

export function isArtistFollowed(artistName: string): boolean {
  const target = extractPrimaryArtistName(artistName).toLowerCase();
  if (!target) return false;
  return getFollowedArtists().some((name) => name.toLowerCase() === target);
}

export function toggleFollowArtist(artistName: string): boolean {
  const clean = extractPrimaryArtistName(artistName);
  if (!clean) return false;
  const target = clean.toLowerCase();
  const current = getFollowedArtists();
  const exists = current.some((name) => name.toLowerCase() === target);
  const next = exists
    ? current.filter((name) => name.toLowerCase() !== target)
    : [clean, ...current].slice(0, 200);
  writeSafeStorage(FOLLOWED_ARTISTS_STORAGE_KEY, JSON.stringify(next));
  return !exists;
}

/**
 * Generates local Smart Playlists automatically from Wrapped listening events + library.
 */
export function generateSmartPlaylists(events: ListenEvent[], library: Track[]): SmartPlaylist[] {
  const playCounts = new Map<string, number>();
  const lateNightCounts = new Map<string, number>();
  const lastPlayedAt = new Map<string, number>();
  const moodBuckets = new Map<string, Set<string>>();

  for (const ev of events) {
    playCounts.set(ev.trackId, (playCounts.get(ev.trackId) || 0) + 1);
    const prevLast = lastPlayedAt.get(ev.trackId) || 0;
    if (ev.timestamp > prevLast) lastPlayedAt.set(ev.trackId, ev.timestamp);
    const hr = new Date(ev.timestamp).getHours();
    if (hr >= 22 || hr <= 4) {
      lateNightCounts.set(ev.trackId, (lateNightCounts.get(ev.trackId) || 0) + 1);
    }
    if (ev.mood) {
      const set = moodBuckets.get(ev.mood) || new Set<string>();
      set.add(ev.trackId);
      moodBuckets.set(ev.mood, set);
    }
  }

  const mostPlayed = [...playCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 25)
    .map(([id]) => id);

  const lateNight = [...lateNightCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 25)
    .map(([id]) => id);

  const thirtyDaysAgo = Date.now() - 30 * 86_400_000;
  const forgottenGems = [...playCounts.entries()]
    .filter(([id, count]) => count >= 2 && (lastPlayedAt.get(id) || 0) < thirtyDaysAgo)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([id]) => id);

  const playlists: SmartPlaylist[] = [
    {
      id: 'smart-most-played',
      name: 'Paling Sering Diputar',
      subtitle: 'Lagu andalan berdasarkan riwayat dengar lokalmu',
      trackIds: mostPlayed,
    },
    {
      id: 'smart-late-night',
      name: 'Lagu Tengah Malam',
      subtitle: 'Teman setia pukul 22.00 – 04.59',
      trackIds: lateNight,
    },
    {
      id: 'smart-forgotten-gems',
      name: 'Permata Terlupakan',
      subtitle: 'Dulu sering diputar, belum terdengar lagi > 30 hari',
      trackIds: forgottenGems,
    },
  ];

  const topMood = [...moodBuckets.entries()].sort((a, b) => b[1].size - a[1].size)[0];
  if (topMood && topMood[1].size >= 2) {
    playlists.push({
      id: `smart-mood-${topMood[0].toLowerCase().replace(/\s+/g, '-')}`,
      name: `Suasana: ${topMood[0]}`,
      subtitle: 'Dikurasi otomatis oleh ReFourX Psychology Engine',
      trackIds: [...topMood[1]].slice(0, 25),
    });
  }

  if (library.length > 0) {
    playlists.push({
      id: 'smart-recent-library',
      name: 'Baru Ditambahkan',
      subtitle: 'Koleksi terbaru di perangkatmu',
      trackIds: library.slice(0, 20).map((t) => t.id),
    });
  }

  return playlists;
}

export function enrichTrackMetadata(track: Track): Track {
  const { cleanTitle, cleanArtist } = cleanTrackTitleAndArtist(track.title, track.artist);
  return {
    ...track,
    title: cleanTitle,
    artist: cleanArtist,
  };
}

interface BackendArtistApiPayload {
  id?: string;
  name?: string;
  bio?: string;
  genre?: string;
  imageUrl?: string | null;
  fans?: number;
  verified?: boolean;
  topTracks?: Array<{
    id: string;
    videoId?: string;
    title: string;
    artist: string;
    album?: string;
    genre?: string;
    duration?: number;
    artworkUrl?: string | null;
    artworkHdUrl?: string | null;
    streamUrl?: string | null;
    source?: Track['source'];
    isPreviewOnly?: boolean;
    providerId?: string;
  }>;
  albums?: Array<{
    id: string;
    title: string;
    releaseDate?: string;
    year?: number | null;
    artworkUrl?: string | null;
    trackCount?: number;
    recordType?: string;
  }>;
  similarArtists?: Array<{
    id?: string;
    name: string;
    imageUrl?: string | null;
    fans?: number;
  }>;
}

interface BackendAlbumApiPayload {
  id: string;
  title: string;
  artist: string;
  releaseDate?: string;
  year?: number | null;
  recordType?: string;
  artworkUrl?: string | null;
  totalTracks?: number;
  totalDurationSec?: number;
  tracks?: Array<{
    id: string;
    trackNumber?: number;
    videoId?: string;
    title: string;
    artist: string;
    album?: string;
    genre?: string;
    duration?: number;
    artworkUrl?: string | null;
    artworkHdUrl?: string | null;
    streamUrl?: string | null;
    source?: Track['source'];
    isPreviewOnly?: boolean;
    providerId?: string;
  }>;
}

function mergePopularTracks(primary: Track[], localMatches: Track[]): Track[] {
  const seen = new Set<string>();
  const merged: Track[] = [];
  for (const track of [...primary, ...localMatches]) {
    const key = normalizeTrackTitleKey(track.title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(track);
    if (merged.length >= 20) break;
  }
  return merged;
}

/**
 * Fetches Artist Universe (HD banner, bio, popular tracks, categorized albums/singles/EPs,
 * similar artists with avatars) from ReFourX backend `/api/artist/:id` first (multi-source Deezer + iTunes + catalog),
 * merging local catalog matches without duplicates, then falling back to public iTunes Search API if offline/failed.
 */
export async function fetchArtistUniverse(
  artistName: string,
  localCatalog: Track[] = [],
  signal?: AbortSignal
): Promise<ArtistUniverseData> {
  const cleanName = extractPrimaryArtistName(artistName);
  const cleanLower = cleanName.toLowerCase();
  const localMatches = localCatalog
    .filter((t) => {
      const a = extractPrimaryArtistName(t.artist).toLowerCase();
      return a === cleanLower || t.artist.toLowerCase().includes(cleanLower);
    })
    .map(enrichTrackMetadata);

  const fallback: ArtistUniverseData = {
    name: cleanName,
    bio: `Eksplorasi karya populer, album, dan single pilihan dari ${cleanName} di ReFourX.`,
    genre: localMatches[0]?.genre || 'Musik',
    bannerUrl: localMatches[0]?.artworkHdUrl || localMatches[0]?.artworkUrl || null,
    verified: localMatches.length > 0,
    popularTracks: mergePopularTracks(localMatches, []),
    albums: [],
    similarArtists: [],
  };

  // 1. Primary path: ReFourX backend `/api/artist/:id` (Deezer precision match + iTunes fallback)
  try {
    const res = await fetch(apiUrl(`/api/artist/${encodeURIComponent(cleanName)}`), {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (res.ok) {
      const payload = (await res.json()) as BackendArtistApiPayload;
      if (payload?.name) {
        const bannerUrl = resolveClientImageUrl(payload.imageUrl) || fallback.bannerUrl;
        const backendTracks: Track[] = (payload.topTracks || []).map((t) => {
          const { cleanTitle, cleanArtist } = cleanTrackTitleAndArtist(t.title, t.artist || payload.name!);
          const source = t.source || 'deezer';
          return {
            id: t.id,
            videoId: t.videoId,
            title: cleanTitle,
            artist: cleanArtist,
            album: t.album,
            genre: t.genre || payload.genre || 'Populer',
            duration: Math.max(30, Number(t.duration || 180)),
            artworkUrl: resolveClientImageUrl(t.artworkUrl) || bannerUrl,
            artworkHdUrl: resolveClientImageUrl(t.artworkHdUrl || t.artworkUrl) || bannerUrl,
            streamUrl: t.streamUrl || null,
            source,
            isPreviewOnly: t.isPreviewOnly ?? (source === 'deezer' || source === 'itunes'),
            providerId: t.providerId || source,
          };
        });

        const albums: ArtistAlbumSummary[] = (payload.albums || []).map((al) => {
          const trackCount = Math.max(1, Number(al.trackCount || 1));
          const yearStr =
            typeof al.year === 'number' && al.year > 1900
              ? String(al.year)
              : (al.releaseDate || '').slice(0, 4) || '—';
          return {
            id: al.id,
            title: al.title,
            year: yearStr,
            releaseDate: al.releaseDate,
            artworkUrl: resolveClientImageUrl(al.artworkUrl),
            trackCount,
            recordType: inferClientRecordType(al.recordType, al.title, al.trackCount),
          };
        });

        const similarArtists: SimilarArtistSummary[] = (payload.similarArtists || [])
          .filter((s) => Boolean(s?.name))
          .map((s, idx) => ({
            id: s.id || `sim-${idx}-${s.name.toLowerCase()}`,
            name: s.name.trim(),
            imageUrl: resolveClientImageUrl(s.imageUrl),
            fans: s.fans,
          }));

        return {
          id: payload.id,
          name: payload.name.trim(),
          bio:
            payload.bio ||
            `${payload.name.trim()} — dengarkan lagu populer, koleksi album, dan eksplorasi artis serupa di ReFourX.`,
          genre: payload.genre || fallback.genre,
          bannerUrl,
          fans: payload.fans,
          verified: payload.verified ?? true,
          popularTracks: mergePopularTracks(backendTracks, localMatches),
          albums,
          similarArtists,
        };
      }
    }
  } catch {
    if (signal?.aborted) return fallback;
    // Continue to public iTunes fallback
  }

  // 2. Fallback path: direct iTunes Search API when backend is unreachable
  try {
    const [songsRes, albumsRes] = await Promise.all([
      fetch(
        `https://itunes.apple.com/search?entity=song&limit=35&term=${encodeURIComponent(cleanName)}`,
        { signal }
      ),
      fetch(
        `https://itunes.apple.com/search?entity=album&limit=35&term=${encodeURIComponent(cleanName)}`,
        { signal }
      ),
    ]);

    const itunesTracks: Track[] = [];
    let genre = fallback.genre;
    let bannerUrl = fallback.bannerUrl;
    const similarMap = new Map<string, SimilarArtistSummary>();

    if (songsRes.ok) {
      const data = (await songsRes.json()) as {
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
      };
      for (const item of data.results || []) {
        if (!item.trackName || !item.artistName) continue;
        const artHd = item.artworkUrl100
          ? item.artworkUrl100.replace('100x100bb', '600x600bb')
          : null;
        if (!bannerUrl && artHd) bannerUrl = artHd;
        if (item.primaryGenreName && genre === 'Musik') genre = item.primaryGenreName;

        if (item.artistName.toLowerCase().includes(cleanName.toLowerCase())) {
          const { cleanTitle, cleanArtist } = cleanTrackTitleAndArtist(
            item.trackName,
            item.artistName
          );
          itunesTracks.push({
            id: `itunes-${item.trackId || Math.random().toString(36).slice(2)}`,
            title: cleanTitle,
            artist: cleanArtist,
            album: item.collectionName,
            genre: item.primaryGenreName || genre,
            duration: Math.max(30, Math.round((item.trackTimeMillis || 210_000) / 1000)),
            artworkUrl: item.artworkUrl100 || null,
            artworkHdUrl: artHd,
            streamUrl: item.previewUrl || null,
            source: 'itunes',
            isPreviewOnly: true,
            providerId: 'itunes',
          });
        } else if (similarMap.size < 8) {
          const simKey = item.artistName.trim().toLowerCase();
          if (!similarMap.has(simKey)) {
            similarMap.set(simKey, {
              id: `itunes-sim-${encodeURIComponent(simKey)}`,
              name: item.artistName.trim(),
              imageUrl: artHd || item.artworkUrl100 || null,
            });
          }
        }
      }
    }

    const albums: ArtistAlbumSummary[] = [];
    if (albumsRes.ok) {
      const data = (await albumsRes.json()) as {
        results?: Array<{
          collectionId?: number;
          collectionName?: string;
          collectionType?: string;
          artistName?: string;
          releaseDate?: string;
          artworkUrl100?: string;
          trackCount?: number;
        }>;
      };
      for (const al of data.results || []) {
        if (!al.collectionId || !al.collectionName) continue;
        const count = Number(al.trackCount || 1);
        albums.push({
          id: `itunes-alb-${al.collectionId}`,
          title: al.collectionName,
          year: (al.releaseDate || '').slice(0, 4) || '—',
          releaseDate: (al.releaseDate || '').slice(0, 10),
          artworkUrl: al.artworkUrl100
            ? al.artworkUrl100.replace('100x100bb', '600x600bb')
            : null,
          trackCount: count,
          recordType: inferClientRecordType(al.collectionType, al.collectionName, count),
        });
      }
    }

    return {
      name: cleanName,
      bio: `${cleanName} — ${genre}. Dengarkan lagu populer, koleksi album, dan eksplorasi artis serupa langsung di ReFourX.`,
      genre,
      bannerUrl,
      verified: albums.length > 0,
      popularTracks: mergePopularTracks(itunesTracks, localMatches),
      albums: albums.slice(0, 24),
      similarArtists: [...similarMap.values()],
    };
  } catch {
    return fallback;
  }
}

/**
 * Fetches full ordered tracklist for a specific album via `/api/album/:id`,
 * with direct iTunes lookup fallback for `itunes-alb-*` IDs when offline from backend.
 */
export async function fetchAlbumDetails(
  albumId: string,
  signal?: AbortSignal
): Promise<AlbumDetailData | null> {
  const cleanId = String(albumId || '').trim();
  if (!cleanId) return null;

  try {
    const res = await fetch(apiUrl(`/api/album/${encodeURIComponent(cleanId)}`), {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (res.ok) {
      const payload = (await res.json()) as BackendAlbumApiPayload;
      if (payload?.title) {
        const artworkUrl = resolveClientImageUrl(payload.artworkUrl);
        const tracks: AlbumTrackEntry[] = (payload.tracks || []).map((t, idx) => {
          const { cleanTitle, cleanArtist } = cleanTrackTitleAndArtist(
            t.title,
            t.artist || payload.artist
          );
          const source = t.source || 'deezer';
          return {
            id: t.id,
            trackNumber:
              typeof t.trackNumber === 'number' && t.trackNumber > 0 ? t.trackNumber : idx + 1,
            videoId: t.videoId,
            title: cleanTitle,
            artist: cleanArtist,
            album: t.album || payload.title,
            genre: t.genre || 'Album',
            duration: Math.max(30, Number(t.duration || 180)),
            artworkUrl: resolveClientImageUrl(t.artworkUrl) || artworkUrl,
            artworkHdUrl: resolveClientImageUrl(t.artworkHdUrl || t.artworkUrl) || artworkUrl,
            streamUrl: t.streamUrl || null,
            source,
            isPreviewOnly: t.isPreviewOnly ?? (source === 'deezer' || source === 'itunes'),
            providerId: t.providerId || source,
          };
        });
        const totalTracks = tracks.length || Number(payload.totalTracks || 0);
        const totalDurationSec =
          tracks.reduce((sum, tr) => sum + (tr.duration || 0), 0) ||
          Number(payload.totalDurationSec || 0);
        return {
          id: payload.id || cleanId,
          title: payload.title,
          artist: payload.artist,
          releaseDate: payload.releaseDate || '',
          year: payload.year ?? null,
          recordType: inferClientRecordType(payload.recordType, payload.title, totalTracks),
          artworkUrl,
          totalTracks,
          totalDurationSec,
          tracks,
        };
      }
    }
  } catch {
    if (signal?.aborted) return null;
  }

  // Fallback for iTunes album IDs directly in browser
  const itunesMatch = cleanId.match(/^(?:itunes-alb-|alb-)(\d+)$/i);
  if (!itunesMatch) return null;

  try {
    const res = await fetch(
      `https://itunes.apple.com/lookup?id=${encodeURIComponent(itunesMatch[1])}&entity=song`,
      { signal }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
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
    };
    const rows = data.results || [];
    if (rows.length === 0) return null;

    const col = rows.find((r) => r.wrapperType === 'collection') || rows[0];
    const songs = rows.filter(
      (r) => (r.wrapperType === 'track' || r.kind === 'song') && r.trackId && r.trackName
    );
    const title = (col.collectionName || 'Album').trim();
    const artist = (col.artistName || songs[0]?.artistName || 'Artis').trim();
    const releaseDate = (col.releaseDate || '').slice(0, 10);
    const yearMatch = releaseDate.match(/^\d{4}/);
    const artworkUrl = col.artworkUrl100
      ? col.artworkUrl100.replace('100x100bb', '600x600bb')
      : null;

    const tracks: AlbumTrackEntry[] = songs
      .map((s, idx) => {
        const { cleanTitle, cleanArtist } = cleanTrackTitleAndArtist(
          s.trackName || 'Untitled',
          s.artistName || artist
        );
        return {
          id: `itunes-${s.trackId}`,
          trackNumber: typeof s.trackNumber === 'number' && s.trackNumber > 0 ? s.trackNumber : idx + 1,
          title: cleanTitle,
          artist: cleanArtist,
          album: title,
          genre: s.primaryGenreName || col.primaryGenreName || 'Musik',
          duration: s.trackTimeMillis ? Math.max(30, Math.round(s.trackTimeMillis / 1000)) : 180,
          artworkUrl: s.artworkUrl100 || artworkUrl,
          artworkHdUrl: artworkUrl,
          streamUrl: s.previewUrl || null,
          source: 'itunes' as const,
          isPreviewOnly: true,
          providerId: 'itunes',
        };
      })
      .sort((a, b) => a.trackNumber - b.trackNumber);

    const totalTracks = tracks.length || Number(col.trackCount || 0);
    const totalDurationSec = tracks.reduce((sum, tr) => sum + (tr.duration || 0), 0);

    return {
      id: `itunes-alb-${col.collectionId || itunesMatch[1]}`,
      title,
      artist,
      releaseDate,
      year: yearMatch ? Number(yearMatch[0]) : null,
      recordType: inferClientRecordType(col.collectionType, title, totalTracks),
      artworkUrl,
      totalTracks,
      totalDurationSec,
      tracks,
    };
  } catch {
    return null;
  }
}
