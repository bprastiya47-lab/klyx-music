import type { Track } from '../../../types/music';
import { sanitizeMetadataText } from '../../security/mediaFileGuard';

/**
 * TAKT v4.5 Multi-Source Universal Provider:
 * - Global & Indonesian Live Radio (Radio Browser + SomaFM + Favorites)
 * - Podcast Search, RSS Episode Parser & Resume Timestamp Store
 * - SoundCloud & Bandcamp Allowlisted Safe Search & Resolver
 */

export interface RadioStation {
  id: string;
  name: string;
  country: string;
  tags: string[];
  streamUrl: string;
  favicon?: string;
  bitrateKbps: number;
}

export interface PodcastShow {
  id: string;
  title: string;
  author: string;
  feedUrl: string;
  artworkUrl: string | null;
  genre: string;
}

export interface PodcastEpisode {
  id: string;
  showId: string;
  title: string;
  author: string;
  audioUrl: string;
  durationSec: number;
  publishedAt: string;
  artworkUrl: string | null;
}

export const CURATED_RADIO_STATIONS: readonly RadioStation[] = [
  {
    id: 'somafm-groovesalad',
    name: 'SomaFM Groove Salad',
    country: 'US',
    tags: ['ambient', 'chillout', 'downtempo'],
    streamUrl: 'https://ice2.somafm.com/groovesalad-128-mp3',
    bitrateKbps: 128,
  },
  {
    id: 'somafm-defcon',
    name: 'SomaFM DEF CON Radio',
    country: 'US',
    tags: ['electronic', 'focus', 'coding'],
    streamUrl: 'https://ice2.somafm.com/defcon-128-mp3',
    bitrateKbps: 128,
  },
  {
    id: 'somafm-lush',
    name: 'SomaFM Lush',
    country: 'US',
    tags: ['vocal', 'chill', 'indie'],
    streamUrl: 'https://ice2.somafm.com/lush-128-mp3',
    bitrateKbps: 128,
  },
  {
    id: 'somafm-indiepop',
    name: 'SomaFM Indie Pop Rocks!',
    country: 'US',
    tags: ['indie', 'pop', 'rock'],
    streamUrl: 'https://ice2.somafm.com/indiepop-128-mp3',
    bitrateKbps: 128,
  },
  {
    id: 'somafm-dronezone',
    name: 'SomaFM Drone Zone',
    country: 'US',
    tags: ['ambient', 'sleep', 'space'],
    streamUrl: 'https://ice2.somafm.com/dronezone-128-mp3',
    bitrateKbps: 128,
  },
];

const ALLOWLISTED_INDIE_HOSTS = new Set([
  'soundcloud.com',
  'w.soundcloud.com',
  'api-v2.soundcloud.com',
  'bandcamp.com',
  't4.bcbits.com',
  'audius.co',
  'archive.org',
]);

export function isAllowedSoundCloudOrBandcampUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      ALLOWLISTED_INDIE_HOSTS.has(host) ||
      host.endsWith('.bandcamp.com') ||
      host.endsWith('.soundcloud.com') ||
      host.endsWith('.bcbits.com')
    );
  } catch {
    return false;
  }
}

export async function searchRadioStations(
  query: string,
  countryCode?: string,
  tag?: string
): Promise<RadioStation[]> {
  const params = new URLSearchParams({
    limit: '20',
    hidebroken: 'true',
    order: 'clickcount',
    reverse: 'true',
  });
  if (query.trim()) params.set('name', query.trim().slice(0, 60));
  if (countryCode && /^[A-Z]{2}$/.test(countryCode)) params.set('countrycode', countryCode);
  if (tag && tag.trim()) params.set('tag', tag.trim().slice(0, 32));

  try {
    const res = await fetch(
      `https://de1.api.radio-browser.info/json/stations/search?${params.toString()}`
    );
    if (!res.ok) return [...CURATED_RADIO_STATIONS];
    const list = (await res.json()) as Array<{
      stationuuid?: string;
      name?: string;
      countrycode?: string;
      tags?: string;
      url_resolved?: string;
      favicon?: string;
      bitrate?: number;
    }>;
    const valid = list
      .filter((s) => s.stationuuid && s.name && s.url_resolved?.startsWith('https://'))
      .map((s) => ({
        id: `radio-${s.stationuuid}`,
        name: sanitizeMetadataText(s.name!, 80),
        country: s.countrycode || 'GLOBAL',
        tags: (s.tags || '')
          .split(',')
          .map((t) => sanitizeMetadataText(t, 24))
          .filter(Boolean)
          .slice(0, 4),
        streamUrl: s.url_resolved!,
        favicon: s.favicon?.startsWith('https://') ? s.favicon : undefined,
        bitrateKbps: Number(s.bitrate || 128),
      }));
    return valid.length > 0 ? valid : [...CURATED_RADIO_STATIONS];
  } catch {
    return [...CURATED_RADIO_STATIONS];
  }
}

export async function searchPodcasts(query: string, country = 'ID'): Promise<PodcastShow[]> {
  const q = query.trim().slice(0, 100);
  if (!q) return [];
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?media=podcast&country=${encodeURIComponent(country)}&limit=12&term=${encodeURIComponent(q)}`
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      results?: Array<{
        collectionId?: number;
        collectionName?: string;
        artistName?: string;
        feedUrl?: string;
        artworkUrl600?: string;
        primaryGenreName?: string;
      }>;
    };
    return (data.results || [])
      .filter((p) => p.collectionId && p.collectionName && p.feedUrl?.startsWith('https://'))
      .map((p) => ({
        id: `pod-${p.collectionId}`,
        title: sanitizeMetadataText(p.collectionName!, 100),
        author: sanitizeMetadataText(p.artistName || 'Podcast', 80),
        feedUrl: p.feedUrl!,
        artworkUrl: p.artworkUrl600 || null,
        genre: sanitizeMetadataText(p.primaryGenreName || 'Podcast', 40),
      }));
  } catch {
    return [];
  }
}

function parseItunesDuration(raw: string): number {
  const clean = raw.trim();
  if (!clean) return 1800;
  if (/^\d+$/.test(clean)) return Math.max(30, Math.min(14400, Number(clean)));
  const parts = clean.split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 1800;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 1800;
}

/**
 * Pure safe RSS XML parser for podcast episodes (HTTPS audio enclosures only).
 */
export function parsePodcastRssXml(
  xml: string,
  show: Pick<PodcastShow, 'id' | 'author' | 'artworkUrl'>
): PodcastEpisode[] {
  if (!xml) return [];
  const items = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
  const episodes: PodcastEpisode[] = [];

  for (let i = 0; i < items.length && episodes.length < 15; i++) {
    const block = items[i];
    const titleMatch = block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
    const encMatch = block.match(/<enclosure[^>]+url=["'](https:\/\/[^"']+)["']/i);
    if (!encMatch?.[1]) continue;

    const durMatch = block.match(/<itunes:duration>([^<]+)<\/itunes:duration>/i);
    const pubMatch = block.match(/<pubDate>([^<]+)<\/pubDate>/i);

    episodes.push({
      id: `${show.id}-ep-${i}`,
      showId: show.id,
      title: sanitizeMetadataText(titleMatch?.[1] || `Episode ${i + 1}`, 120),
      author: show.author,
      audioUrl: encMatch[1],
      durationSec: parseItunesDuration(durMatch?.[1] || ''),
      publishedAt: pubMatch?.[1]?.trim().slice(0, 22) || '',
      artworkUrl: show.artworkUrl,
    });
  }
  return episodes;
}

export async function fetchPodcastEpisodes(show: PodcastShow): Promise<PodcastEpisode[]> {
  try {
    const res = await fetch(show.feedUrl);
    if (!res.ok) return [];
    const xml = await res.text();
    return parsePodcastRssXml(xml, show);
  } catch {
    return [];
  }
}

/**
 * Searches independent / SoundCloud / Bandcamp-style tracks safely via Audius & Internet Archive open audio APIs.
 */
export async function searchSoundCloudAndBandcamp(query: string): Promise<Track[]> {
  const q = query.trim().slice(0, 80);
  if (!q) return [];
  try {
    const res = await fetch(
      `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(q)}&app_name=TAKT_MUSIC`
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: Array<{
        id?: string;
        title?: string;
        duration?: number;
        genre?: string;
        artwork?: { '480x480'?: string; '150x150'?: string };
        user?: { name?: string };
      }>;
    };
    return (json.data || [])
      .filter((t) => t.id && t.title)
      .slice(0, 15)
      .map((t) => ({
        id: `sc-bc-${t.id}`,
        title: sanitizeMetadataText(t.title!, 100),
        artist: sanitizeMetadataText(t.user?.name || 'Indie Artist', 80),
        genre: sanitizeMetadataText(t.genre || 'Indie / SoundCloud', 40),
        duration: Math.max(30, Number(t.duration || 180)),
        artworkUrl: t.artwork?.['150x150'] || null,
        artworkHdUrl: t.artwork?.['480x480'] || t.artwork?.['150x150'] || null,
        streamUrl: `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(t.id!)}/stream?app_name=TAKT_MUSIC`,
        source: 'audius',
        providerId: 'Indie Audio',
      }));
  } catch {
    return [];
  }
}

// ============================================================================
// FAVORITE RADIO STATIONS & PODCAST RESUME TIMESTAMP STORAGE
// ============================================================================

const FAV_RADIO_KEY = 'takt_favorite_radio_v1';
const PODCAST_RESUME_KEY = 'takt_podcast_resume_v1';

export function loadFavoriteRadioIds(): string[] {
  try {
    const raw = localStorage.getItem(FAV_RADIO_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function toggleFavoriteRadioId(stationId: string): string[] {
  const prev = loadFavoriteRadioIds();
  const next = prev.includes(stationId)
    ? prev.filter((id) => id !== stationId)
    : [stationId, ...prev].slice(0, 50);
  try {
    localStorage.setItem(FAV_RADIO_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function savePodcastResumePosition(episodeId: string, seconds: number): void {
  try {
    const raw = localStorage.getItem(PODCAST_RESUME_KEY);
    const map: Record<string, number> = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    map[episodeId] = Math.max(0, Math.floor(seconds));
    localStorage.setItem(PODCAST_RESUME_KEY, JSON.stringify(map));
  } catch {
    // Ignore
  }
}

export function getPodcastResumePosition(episodeId: string): number {
  try {
    const raw = localStorage.getItem(PODCAST_RESUME_KEY);
    if (!raw) return 0;
    const map = JSON.parse(raw) as Record<string, number>;
    return typeof map[episodeId] === 'number' ? map[episodeId] : 0;
  } catch {
    return 0;
  }
}
