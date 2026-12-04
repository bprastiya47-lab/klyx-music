import type { Track } from '../types/music';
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
    .replace(/\s*Official$/i, '')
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

  // Add top mood smart playlist if available
  const topMood = [...moodBuckets.entries()].sort((a, b) => b[1].size - a[1].size)[0];
  if (topMood && topMood[1].size >= 2) {
    playlists.push({
      id: `smart-mood-${topMood[0].toLowerCase().replace(/\s+/g, '-')}`,
      name: `Suasana: ${topMood[0]}`,
      subtitle: 'Dikurasi otomatis oleh TAKT Psychology Engine',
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

export interface ArtistAlbumSummary {
  id: string;
  title: string;
  year: string;
  artworkUrl: string | null;
  trackCount: number;
}

export interface ArtistUniverseData {
  name: string;
  bio: string;
  genre: string;
  bannerUrl: string | null;
  popularTracks: Track[];
  albums: ArtistAlbumSummary[];
  similarArtists: string[];
}

/**
 * Fetches Artist Universe (HD banner, bio, popular tracks, albums/singles, similar artists)
 * using public iTunes Search API (HTTPS) + local catalog fallback.
 */
export async function fetchArtistUniverse(
  artistName: string,
  localCatalog: Track[] = []
): Promise<ArtistUniverseData> {
  const cleanName = cleanTrackTitleAndArtist('', artistName).cleanArtist;
  const localMatches = localCatalog
    .filter((t) => t.artist.toLowerCase().includes(cleanName.toLowerCase()))
    .map(enrichTrackMetadata);

  const fallback: ArtistUniverseData = {
    name: cleanName,
    bio: `Eksplorasi karya populer, album, dan single pilihan dari ${cleanName} di TAKT.`,
    genre: localMatches[0]?.genre || 'Musik',
    bannerUrl: localMatches[0]?.artworkHdUrl || localMatches[0]?.artworkUrl || null,
    popularTracks: localMatches.slice(0, 10),
    albums: [],
    similarArtists: [],
  };

  try {
    const [songsRes, albumsRes] = await Promise.all([
      fetch(`https://itunes.apple.com/search?entity=song&limit=15&term=${encodeURIComponent(cleanName)}`),
      fetch(`https://itunes.apple.com/search?entity=album&limit=10&term=${encodeURIComponent(cleanName)}`),
    ]);

    let popularTracks: Track[] = [...localMatches];
    let genre = fallback.genre;
    let bannerUrl = fallback.bannerUrl;
    const similarSet = new Set<string>();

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
          if (!popularTracks.some((t) => t.title.toLowerCase() === cleanTitle.toLowerCase())) {
            popularTracks.push({
              id: `artist-song-${item.trackId || Math.random().toString(36).slice(2)}`,
              title: cleanTitle,
              artist: cleanArtist,
              album: item.collectionName,
              genre: item.primaryGenreName || genre,
              duration: Math.max(30, Math.round((item.trackTimeMillis || 210_000) / 1000)),
              artworkUrl: item.artworkUrl100 || null,
              artworkHdUrl: artHd,
              streamUrl: item.previewUrl || null,
              source: 'itunes',
            });
          }
        } else if (similarSet.size < 6) {
          similarSet.add(item.artistName);
        }
      }
    }

    const albums: ArtistAlbumSummary[] = [];
    if (albumsRes.ok) {
      const data = (await albumsRes.json()) as {
        results?: Array<{
          collectionId?: number;
          collectionName?: string;
          releaseDate?: string;
          artworkUrl100?: string;
          trackCount?: number;
        }>;
      };
      for (const al of data.results || []) {
        if (!al.collectionId || !al.collectionName) continue;
        albums.push({
          id: `alb-${al.collectionId}`,
          title: al.collectionName,
          year: (al.releaseDate || '').slice(0, 4) || '—',
          artworkUrl: al.artworkUrl100
            ? al.artworkUrl100.replace('100x100bb', '400x400bb')
            : null,
          trackCount: Number(al.trackCount || 1),
        });
      }
    }

    return {
      name: cleanName,
      bio: `${cleanName} — ${genre}. Dengarkan lagu populer, koleksi album, dan eksplorasi artis serupa langsung di TAKT.`,
      genre,
      bannerUrl,
      popularTracks: popularTracks.slice(0, 12),
      albums: albums.slice(0, 8),
      similarArtists: [...similarSet],
    };
  } catch {
    return fallback;
  }
}
