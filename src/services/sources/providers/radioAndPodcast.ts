/**
 * Multi-Source Global & Indonesian Radio + Podcast Provider (Milestone 2.1).
 * Uses public Radio Browser API & iTunes Podcast Search API (HTTPS only).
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
];

export async function searchRadioStations(query: string, countryCode?: string): Promise<RadioStation[]> {
  const params = new URLSearchParams({
    limit: '15',
    hidebroken: 'true',
    order: 'clickcount',
    reverse: 'true',
  });
  if (query.trim()) params.set('name', query.trim().slice(0, 60));
  if (countryCode && /^[A-Z]{2}$/.test(countryCode)) params.set('countrycode', countryCode);

  try {
    const res = await fetch(`https://de1.api.radio-browser.info/json/stations/search?${params.toString()}`);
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
        name: s.name!.trim(),
        country: s.countrycode || 'GLOBAL',
        tags: (s.tags || '').split(',').map((t) => t.trim()).filter(Boolean).slice(0, 4),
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
        title: p.collectionName!.trim(),
        author: (p.artistName || 'Podcast').trim(),
        feedUrl: p.feedUrl!,
        artworkUrl: p.artworkUrl600 || null,
        genre: p.primaryGenreName || 'Podcast',
      }));
  } catch {
    return [];
  }
}
