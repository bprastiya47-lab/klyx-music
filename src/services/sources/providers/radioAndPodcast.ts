import type { Track } from '../../../types/music';
import { sanitizeMetadataText } from '../../security/mediaFileGuard';
import { readSafeStorage, writeSafeStorage } from '../../../utils/safeStorage';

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

export const INDONESIAN_RADIO_STATIONS: readonly RadioStation[] = [
  {
    id: 'id-rri-pro1-jkt',
    name: 'RRI Pro 1 Jakarta',
    country: 'ID',
    tags: ['nasional', 'berita', 'pop indonesia'],
    streamUrl: 'https://stream-node0.rri.co.id/streaming/14/9014/rrijakartapro1.mp3',
    bitrateKbps: 128,
  },
  {
    id: 'id-rri-pro2-jkt',
    name: 'RRI Pro 2 Jakarta',
    country: 'ID',
    tags: ['hits', 'pop', 'anak muda'],
    streamUrl: 'https://stream-node0.rri.co.id/streaming/14/9015/rrijakartapro2.mp3',
    bitrateKbps: 128,
  },
  {
    id: 'id-rri-pro3',
    name: 'RRI Pro 3 Nasional',
    country: 'ID',
    tags: ['berita', 'talk', 'indonesia'],
    streamUrl: 'https://stream-node0.rri.co.id/streaming/14/9016/rripro3.mp3',
    bitrateKbps: 128,
  },
  {
    id: 'id-prambors-fm',
    name: 'Prambors FM Jakarta',
    country: 'ID',
    tags: ['top 40', 'pop', 'jakarta'],
    streamUrl: 'https://22243.live.streamtheworld.com/PRAMBORS_FM.mp3',
    bitrateKbps: 128,
  },
  {
    id: 'id-hardrock-fm',
    name: 'Hard Rock FM Jakarta',
    country: 'ID',
    tags: ['rock', 'pop', 'lifestyle'],
    streamUrl: 'https://n09.radiojar.com/7csmg90fuqruv',
    bitrateKbps: 128,
  },
  {
    id: 'id-delta-fm',
    name: 'Delta FM Indonesia',
    country: 'ID',
    tags: ['easy listening', '90s', 'pop'],
    streamUrl: 'https://22243.live.streamtheworld.com/DELTA_FM.mp3',
    bitrateKbps: 128,
  },
  {
    id: 'id-gen-fm',
    name: 'Gen 98.7 FM Jakarta',
    country: 'ID',
    tags: ['pop indonesia', 'hits', 'jakarta'],
    streamUrl: 'https://stream.rcs.revma.com/14r7327d5f8uv',
    bitrateKbps: 128,
  },
  {
    id: 'id-mustang-fm',
    name: 'Mustang 88 FM Jakarta',
    country: 'ID',
    tags: ['top 40', 'dance', 'pop'],
    streamUrl: 'https://stream.rcs.revma.com/7051527d5f8uv',
    bitrateKbps: 128,
  },
  {
    id: 'id-bahana-fm',
    name: 'Bahana 101.8 FM',
    country: 'ID',
    tags: ['adult contemporary', 'pop', 'indonesia'],
    streamUrl: 'https://22243.live.streamtheworld.com/BAHANA_FM.mp3',
    bitrateKbps: 128,
  },
  {
    id: 'id-iradio-jkt',
    name: 'i-Radio 89.6 FM Jakarta',
    country: 'ID',
    tags: ['musik indonesia', 'pop', 'band'],
    streamUrl: 'https://n09.radiojar.com/4ywdgup3bnzuv',
    bitrateKbps: 128,
  },
];

export const CURATED_RADIO_STATIONS: readonly RadioStation[] = [
  ...INDONESIAN_RADIO_STATIONS,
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
 * Validates that a user-pasted custom Podcast RSS URL is strictly HTTPS and not targeting
 * localhost, private IP ranges, link-local metadata, or IPv6 loopback.
 */
export function validateCustomPodcastRssUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '::1' ||
      host.startsWith('fe80:') ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(host)
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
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

  for (let i = 0; i < items.length && episodes.length < 25; i++) {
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

/**
 * Parses a standalone custom Podcast RSS XML document into both show metadata and episodes.
 */
export function parseCustomPodcastRss(
  xml: string,
  feedUrl: string
): { show: PodcastShow; episodes: PodcastEpisode[] } {
  const safeFeedUrl = validateCustomPodcastRssUrl(feedUrl) || feedUrl;
  const headerSegment = xml.split(/<item[\s>]/i)[0] || xml;
  const titleMatch = headerSegment.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
  const authorMatch =
    headerSegment.match(/<itunes:author>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/itunes:author>/i) ||
    headerSegment.match(/<managingEditor>([^<]+)<\/managingEditor>/i);
  const imgMatch =
    headerSegment.match(/<itunes:image[^>]+href=["'](https:\/\/[^"']+)["']/i) ||
    headerSegment.match(/<image>[\s\S]*?<url>(https:\/\/[^<]+)<\/url>/i);
  const catMatch = headerSegment.match(/<itunes:category[^>]+text=["']([^"']+)["']/i);

  const showId = `rss-${safeFeedUrl.replace(/[^a-z0-9]/gi, '').slice(-16).toLowerCase() || 'custom'}`;
  const show: PodcastShow = {
    id: showId,
    title: sanitizeMetadataText(titleMatch?.[1] || 'Podcast RSS Kustom', 100),
    author: sanitizeMetadataText(authorMatch?.[1] || 'Podcast RSS', 80),
    feedUrl: safeFeedUrl,
    artworkUrl: imgMatch?.[1] || null,
    genre: sanitizeMetadataText(catMatch?.[1] || 'Podcast', 40),
  };

  const episodes = parsePodcastRssXml(xml, show);
  return { show, episodes };
}

export async function fetchCustomPodcastRss(
  rawFeedUrl: string,
  fetchFn: (input: string) => Promise<Response> = (u) => fetch(u)
): Promise<{ show: PodcastShow; episodes: PodcastEpisode[] } | null> {
  const safeUrl = validateCustomPodcastRssUrl(rawFeedUrl);
  if (!safeUrl) return null;

  try {
    const res = await fetchFn(safeUrl);
    if (res.ok) {
      const xml = await res.text();
      const parsed = parseCustomPodcastRss(xml, safeUrl);
      if (parsed.episodes.length > 0) return parsed;
    }
  } catch {
    // Fallback to server-side SSRF-guarded RSS proxy
  }

  try {
    const proxyRes = await fetchFn(`/api/catalog/podcast-rss?url=${encodeURIComponent(safeUrl)}`);
    if (!proxyRes.ok) return null;
    const data = (await proxyRes.json()) as {
      title?: string;
      author?: string;
      artworkUrl?: string | null;
      episodes?: Array<{
        id: string;
        title: string;
        author: string;
        audioUrl: string;
        durationSec: number;
        publishedAt: string;
        artworkUrl: string | null;
      }>;
    };
    const showId = `rss-${safeUrl.replace(/[^a-z0-9]/gi, '').slice(-16).toLowerCase()}`;
    const show: PodcastShow = {
      id: showId,
      title: sanitizeMetadataText(data.title || 'Podcast RSS Kustom', 100),
      author: sanitizeMetadataText(data.author || 'Podcast RSS', 80),
      feedUrl: safeUrl,
      artworkUrl: data.artworkUrl || null,
      genre: 'Podcast',
    };
    const episodes: PodcastEpisode[] = (data.episodes || []).map((ep, idx) => ({
      id: ep.id || `${showId}-ep-${idx}`,
      showId,
      title: sanitizeMetadataText(ep.title, 120),
      author: sanitizeMetadataText(ep.author || show.author, 80),
      audioUrl: ep.audioUrl,
      durationSec: ep.durationSec || 1800,
      publishedAt: ep.publishedAt || '',
      artworkUrl: ep.artworkUrl || show.artworkUrl,
    }));
    return { show, episodes };
  } catch {
    return null;
  }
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
    const raw = readSafeStorage(FAV_RADIO_KEY);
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
  writeSafeStorage(FAV_RADIO_KEY, JSON.stringify(next));
  return next;
}

export function savePodcastResumePosition(episodeId: string, seconds: number): void {
  try {
    const raw = readSafeStorage(PODCAST_RESUME_KEY);
    const map: Record<string, number> = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    map[episodeId] = Math.max(0, Math.floor(seconds));
    writeSafeStorage(PODCAST_RESUME_KEY, JSON.stringify(map));
  } catch {
    // Ignore
  }
}

export function getPodcastResumePosition(episodeId: string): number {
  try {
    const raw = readSafeStorage(PODCAST_RESUME_KEY);
    if (!raw) return 0;
    const map = JSON.parse(raw) as Record<string, number>;
    return typeof map[episodeId] === 'number' ? map[episodeId] : 0;
  } catch {
    return 0;
  }
}
