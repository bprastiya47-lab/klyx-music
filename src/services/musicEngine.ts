import { BUILTIN_STUDIO_TRACKS, synthesizeStudioTrackBlob } from '../audio/builtinCatalog';
import { getOfflineMeta } from '../db/offlineStore';
import { apiUrl, mediaProxyUrl } from '../lib/api';
import {
  downloadOfflineTrackNative,
  isNativeAndroidPlayerAvailable,
} from '../player/engine/nativeAndroid';
import {
  type HomeShelf,
  type LyricsData,
  type SearchFilterMode,
  type Track,
} from '../types/music';
import {
  REGION_OPTIONS,
  resolveEffectiveQuality,
  type AudioQuality,
  type RegionCode,
} from '../utils/appPreferences';
import { getTrackFallbackColor, parseLrc } from '../utils/colorAndLyrics';
import {
  dataTracker,
  getCachedApiResponse,
  setCachedApiResponse,
} from '../utils/dataTracker';
import { audiusProvider } from './sources/providers/audius';
import {
  findAlternateVersions,
  prefetchResolve,
  resolveBestStream,
  searchAllSources,
} from './sources/registry';
import type { ResolvedStream } from './sources/types';

export interface LazyShelfSpec {
  id: string;
  title: string;
  subtitle: string;
  query: string;
  mode: SearchFilterMode;
}

export const LAZY_GLOBAL_SHELF_SPECS: readonly LazyShelfSpec[] = [
  {
    id: 'kpop-global',
    title: 'K-Pop & Korean Hits',
    subtitle: 'Idol pop, K-R&B, dan OST Korea populer',
    query: 'kpop hits korean pop music',
    mode: 'all',
  },
  {
    id: 'jpop-anime',
    title: 'J-Pop & City Pop',
    subtitle: 'Pop Jepang, anime OST, dan city pop klasik',
    query: 'jpop city pop anime hits music',
    mode: 'all',
  },
  {
    id: 'latin-reggaeton',
    title: 'Latin & Reggaeton',
    subtitle: 'Ritme Latin, reggaeton, dan pop Spanyol global',
    query: 'latin pop reggaeton hits musica',
    mode: 'all',
  },
  {
    id: 'afrobeats-amapiano',
    title: 'Afrobeats & Amapiano',
    subtitle: 'Groove Afrika modern paling dicari di dunia',
    query: 'afrobeats amapiano top songs',
    mode: 'all',
  },
  {
    id: 'bollywood-hindi',
    title: 'Bollywood & Indi-Pop',
    subtitle: 'Musik film India, Hindi, dan Punjabi terpopuler',
    query: 'bollywood hindi punjabi top songs',
    mode: 'all',
  },
  {
    id: 'arabic-khaleeji',
    title: 'Arab & Khaleeji',
    subtitle: 'Pop Timur Tengah, Arab modern, dan oud akustik',
    query: 'arabic pop music hits',
    mode: 'all',
  },
  {
    id: 'rock-metal',
    title: 'Rock, Alt & Metal',
    subtitle: 'Gitar distorsi, alternative rock, dan anthems klasik',
    query: 'rock alternative metal classic hits',
    mode: 'all',
  },
  {
    id: 'hiphop-rnb',
    title: 'Hip-Hop & R&B',
    subtitle: 'Rap global, R&B kontemporer, dan soul',
    query: 'hip hop rnb soul top songs',
    mode: 'all',
  },
  {
    id: 'jazz-classical',
    title: 'Jazz & Klasik',
    subtitle: 'Komposisi piano, saksofon jazz, dan orkestra hangat',
    query: 'smooth jazz piano classical relaxing music',
    mode: 'instrumental',
  },
];

export function buildStudioBuiltInShelf(): HomeShelf {
  return {
    id: 'studio-builtin',
    title: 'TAKT Studio (Bawaan)',
    subtitle: 'Katalog instrumental sintetis bawaan — selalu siap 0 KB tanpa internet',
    tracks: BUILTIN_STUDIO_TRACKS,
    isStudioShelf: true,
  };
}

export interface HomeShelvesResult {
  shelves: HomeShelf[];
  fromCache: boolean;
  updatedAt: number;
  onlineFailed: boolean;
}

function getRegionMeta(regionCode: RegionCode) {
  return REGION_OPTIONS.find((r) => r.code === regionCode) || REGION_OPTIONS[0];
}

/**
 * Stale-while-revalidate Home Shelves loader.
 * - NEVER silently masks online catalog failure with BUILTIN_STUDIO_TRACKS.
 * - Always keeps TAKT Studio in its own explicitly labeled shelf.
 * - Supports regional shelves (ID, US, JP, KR, etc.) + progressive updates.
 */
export async function fetchHomeShelves(
  forceRefresh = false,
  regionCode: RegionCode = 'ID',
  onBackgroundRefresh?: (fresh: HomeShelvesResult) => void
): Promise<HomeShelvesResult> {
  const cacheKey = `takt_global_shelves_v5:${regionCode}`;
  const studioShelf = buildStudioBuiltInShelf();

  const cached = getCachedApiResponse<{ shelves: HomeShelf[]; updatedAt: number }>(cacheKey);

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    if (cached && cached.data.shelves.length > 0) {
      return {
        shelves: [...cached.data.shelves, studioShelf],
        fromCache: true,
        updatedAt: cached.data.updatedAt,
        onlineFailed: false,
      };
    }
    return {
      shelves: [studioShelf],
      fromCache: false,
      updatedAt: Date.now(),
      onlineFailed: true,
    };
  }

  const fetchFresh = async (): Promise<HomeShelvesResult> => {
    const reg = getRegionMeta(regionCode);

    const primarySpecs: Array<{
      id: string;
      title: string;
      subtitle: string;
      query: string;
      mode: SearchFilterMode;
    }> = [
      {
        id: `trending-${regionCode.toLowerCase()}`,
        title: regionCode === 'GLOBAL' ? 'Trending Global' : `Trending di ${reg.label}`,
        subtitle: `Lagu paling banyak diputar dan dicari saat ini (${reg.label})`,
        query: reg.trendingQuery,
        mode: 'all',
      },
      {
        id: 'pop-world',
        title: 'Pop Dunia & Viral',
        subtitle: 'Hits pop internasional, rilisan baru, dan lagu viral global',
        query: 'global pop hits music 2025',
        mode: 'all',
      },
      {
        id: `local-${regionCode.toLowerCase()}`,
        title: reg.localShelfTitle,
        subtitle: reg.localShelfSubtitle,
        query: reg.localShelfQuery,
        mode: 'all',
      },
      {
        id: 'cover-acoustic-live',
        title: 'Cover Akustik & Live Session',
        subtitle: 'Cover populer, vokal akustik intim, dan rekaman panggung live',
        query: 'acoustic cover live session music',
        mode: 'cover',
      },
      {
        id: 'remix-electronic',
        title: 'Remix Viral & Electronic',
        subtitle: 'Remix, slowed reverb, house, dan edit klub lintas negara',
        query: 'remix slowed reverb electronic house music',
        mode: 'remix',
      },
      {
        id: 'lofi-chill-focus',
        title: 'Lo-Fi, Chill & Deep Focus',
        subtitle: 'Atmosfer tenang, beats fokus kerja, dan instrumental malam',
        query: 'lofi chill beats ambient focus instrumental',
        mode: 'instrumental',
      },
    ];

    const results = await Promise.all(
      primarySpecs.map(async (spec) => {
        const outcome = await searchAllSources(spec.query, {
          mode: spec.mode,
          limit: 12,
          regionCode: regionCode === 'GLOBAL' ? undefined : regionCode,
          language: reg.lang,
          expandUnofficial: false,
        });
        return { spec, outcome };
      })
    );

    const onlineShelves: HomeShelf[] = [];
    for (const { spec, outcome } of results) {
      if (outcome.tracks.length > 0) {
        onlineShelves.push({
          id: spec.id,
          title: spec.title,
          subtitle: spec.subtitle,
          tracks: outcome.tracks,
          query: spec.query,
          mode: spec.mode,
          regionCode,
        });
      }
    }

    const updatedAt = Date.now();
    if (onlineShelves.length > 0) {
      setCachedApiResponse(cacheKey, { shelves: onlineShelves, updatedAt });
      return {
        shelves: [...onlineShelves, studioShelf],
        fromCache: false,
        updatedAt,
        onlineFailed: false,
      };
    }

    // Honest failure: DO NOT disguise Studio tracks as Global Charts!
    return {
      shelves: [studioShelf],
      fromCache: false,
      updatedAt,
      onlineFailed: true,
    };
  };

  // Stale-while-revalidate: show cached shelves immediately and refresh silently in background
  if (!forceRefresh && cached && cached.data.shelves.length > 0) {
    if (onBackgroundRefresh && cached.ageMs > 3 * 60 * 1000) {
      void fetchFresh().then((fresh) => {
        if (!fresh.onlineFailed) {
          onBackgroundRefresh(fresh);
        }
      });
    }
    return {
      shelves: [...cached.data.shelves, studioShelf],
      fromCache: true,
      updatedAt: cached.data.updatedAt,
      onlineFailed: false,
    };
  }

  return fetchFresh();
}

/**
 * Loads a single lazy regional/genre shelf when it scrolls near the viewport.
 */
export async function fetchLazyHomeShelf(
  spec: LazyShelfSpec,
  regionCode: RegionCode = 'ID'
): Promise<HomeShelf | null> {
  const cacheKey = `takt_lazy_shelf_v1:${spec.id}`;
  const cached = getCachedApiResponse<HomeShelf>(cacheKey);
  if (cached && cached.data.tracks.length > 0) {
    return { ...cached.data, lazyLoaded: true };
  }

  const outcome = await searchAllSources(spec.query, {
    mode: spec.mode,
    limit: 12,
    regionCode: regionCode === 'GLOBAL' ? undefined : regionCode,
    expandUnofficial: false,
  });

  if (outcome.tracks.length === 0) return null;

  const shelf: HomeShelf = {
    id: spec.id,
    title: spec.title,
    subtitle: spec.subtitle,
    tracks: outcome.tracks,
    query: spec.query,
    mode: spec.mode,
    lazyLoaded: true,
  };
  setCachedApiResponse(cacheKey, shelf);
  return shelf;
}

export interface SearchCatalogOptions {
  signal?: AbortSignal;
  regionCode?: RegionCode;
  language?: string;
  pageToken?: string;
  limit?: number;
  expandUnofficial?: boolean;
  bypassCache?: boolean;
  onPartialResults?: (tracks: Track[], providerId: string) => void;
}

export interface SearchCatalogResult {
  tracks: Track[];
  fromCache: boolean;
  nextPageToken?: string;
  allFailed: boolean;
  providersSucceeded: string[];
}

/**
 * Multi-Source Progressive Global Search (official + unofficial: covers, remixes, live, lyrics, indie).
 */
export async function searchFullCatalog(
  rawQuery: string,
  mode: SearchFilterMode,
  signalOrOpts?: AbortSignal | SearchCatalogOptions
): Promise<SearchCatalogResult> {
  const opts: SearchCatalogOptions =
    signalOrOpts && 'aborted' in signalOrOpts
      ? { signal: signalOrOpts }
      : (signalOrOpts as SearchCatalogOptions) || {};

  const clean = rawQuery.trim();
  if (!clean) {
    return { tracks: [], fromCache: false, allFailed: false, providersSucceeded: [] };
  }

  const cacheKey = `full_search_v5:${mode}:${opts.regionCode || 'ID'}:${opts.pageToken || 'p1'}:${clean.toLowerCase()}`;
  if (!opts.bypassCache && !opts.pageToken) {
    const cached = getCachedApiResponse<{ tracks: Track[]; nextPageToken?: string }>(cacheKey);
    if (cached && cached.data.tracks.length > 0) {
      return {
        tracks: cached.data.tracks,
        nextPageToken: cached.data.nextPageToken,
        fromCache: true,
        allFailed: false,
        providersSucceeded: ['cache'],
      };
    }
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const local = BUILTIN_STUDIO_TRACKS.filter(
      (t) =>
        t.title.toLowerCase().includes(clean.toLowerCase()) ||
        t.artist.toLowerCase().includes(clean.toLowerCase())
    );
    return { tracks: local, fromCache: false, allFailed: false, providersSucceeded: ['studio-offline'] };
  }

  const reg = getRegionMeta(opts.regionCode || 'ID');
  const outcome = await searchAllSources(
    clean,
    {
      mode,
      limit: opts.limit || 24,
      pageToken: opts.pageToken,
      regionCode: opts.regionCode && opts.regionCode !== 'GLOBAL' ? opts.regionCode : undefined,
      language: opts.language || reg.lang,
      expandUnofficial: opts.expandUnofficial !== false,
      signal: opts.signal,
    },
    opts.onPartialResults
  );

  if (outcome.tracks.length > 0 && !opts.pageToken) {
    setCachedApiResponse(cacheKey, {
      tracks: outcome.tracks,
      nextPageToken: outcome.nextPageToken,
    });
  }

  return {
    tracks: outcome.tracks,
    nextPageToken: outcome.nextPageToken,
    fromCache: false,
    allFailed: outcome.allFailed,
    providersSucceeded: outcome.providersSucceeded,
  };
}

/**
 * TAKT LISTEN Layer 1: Sends a 5-7s recorded audio sample to /api/recognize/audio
 */
export async function recognizeAudioSample(
  audioBlob: Blob
): Promise<{
  matched: boolean;
  quotaLimited?: boolean;
  notConfigured?: boolean;
  errorMessage?: string;
  title?: string;
  artist?: string;
  album?: string;
  confidenceLabel?: string;
  tracks: Track[];
}> {
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca rekaman audio.'));
    reader.readAsDataURL(audioBlob);
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  let res: Response;
  try {
    res = await fetch(apiUrl('/api/recognize/audio'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: base64,
        mimeType: audioBlob.type || 'audio/webm',
      }),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  dataTracker.addApiBytes(new Blob([text]).size);
  let data: {
    matched?: boolean;
    quotaLimited?: boolean;
    notConfigured?: boolean;
    error?: string;
    title?: string;
    artist?: string;
    album?: string;
    confidenceLabel?: string;
    tracks?: Track[];
  } = {};
  try {
    data = JSON.parse(text);
  } catch {
    // Fallback
  }

  if (res.status === 503 || data.notConfigured) {
    return {
      matched: false,
      notConfigured: true,
      errorMessage:
        data.error || 'Deteksi sidik jari akustik belum dikonfigurasi pada server.',
      tracks: [],
    };
  }

  if (!res.ok) {
    return { matched: false, quotaLimited: true, errorMessage: data.error, tracks: [] };
  }

  return {
    matched: Boolean(data.matched),
    quotaLimited: Boolean(data.quotaLimited),
    title: data.title,
    artist: data.artist,
    album: data.album,
    confidenceLabel: data.confidenceLabel,
    tracks: (data.tracks || []).map((t) => ({
      ...t,
      dominantColor: t.dominantColor || getTrackFallbackColor(t.id),
    })),
  };
}

/**
 * TAKT LISTEN Layer 2: Matches captured lyrics / hummed phrase via LRCLIB + TAKT Full Catalog
 */
export async function recognizeByLyrics(query: string): Promise<{
  matched: boolean;
  title?: string;
  artist?: string;
  album?: string;
  method?: 'lrclib' | 'catalog';
  confidenceLabel?: string;
  matchedSnippet?: string;
  tracks: Track[];
}> {
  const clean = query.trim();
  if (clean.length < 3) return { matched: false, tracks: [] };

  // 1. Try TAKT server endpoint first (with 6s timeout)
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(apiUrl(`/api/recognize/lyrics?q=${encodeURIComponent(clean)}`), {
      signal: ctrl.signal,
    }).finally(() => clearTimeout(t));

    if (res.ok) {
      const text = await res.text();
      dataTracker.addApiBytes(new Blob([text]).size);
      const data = JSON.parse(text) as {
        matched?: boolean;
        title?: string;
        artist?: string;
        album?: string;
        method?: 'lrclib' | 'catalog';
        confidenceLabel?: string;
        matchedSnippet?: string;
        tracks?: Track[];
      };

      if (data.matched && data.title) {
        let tracks: Track[] = (data.tracks || []).map((tr) => ({
          ...tr,
          dominantColor: tr.dominantColor || getTrackFallbackColor(tr.id),
        }));

        if (tracks.length === 0) {
          const clientMatch = await searchAllSources(`${data.title} ${data.artist || ''}`.trim(), {
            limit: 6,
            expandUnofficial: false,
          }).catch(() => ({ tracks: [] as Track[] }));
          tracks = clientMatch.tracks;
        }

        return {
          matched: true,
          title: data.title,
          artist: data.artist,
          album: data.album,
          method: data.method,
          confidenceLabel: data.confidenceLabel,
          matchedSnippet: data.matchedSnippet,
          tracks,
        };
      }
    }
  } catch {
    // Fall through to direct LRCLIB + multi-source fallback
  }

  // 2. Direct browser/WebView fallback to LRCLIB public API (CORS-enabled)
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6500);
    const lrcRes = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(clean)}`, {
      signal: ctrl.signal,
    }).finally(() => clearTimeout(t));

    if (lrcRes.ok) {
      const list = (await lrcRes.json()) as Array<{
        trackName?: string;
        artistName?: string;
        albumName?: string;
        plainLyrics?: string;
      }>;
      const best = Array.isArray(list) ? list.find((item) => item?.trackName) : undefined;
      if (best?.trackName) {
        const artist = best.artistName || 'Unknown Artist';
        const matchedTracks = await searchAllSources(`${best.trackName} ${artist}`.trim(), {
          limit: 6,
          expandUnofficial: false,
        }).catch(() => ({ tracks: [] as Track[] }));

        return {
          matched: true,
          title: best.trackName,
          artist,
          album: best.albumName,
          method: 'lrclib',
          confidenceLabel: 'Pencocokan Lirik · LRCLIB Langsung',
          matchedSnippet: clean,
          tracks: matchedTracks.tracks,
        };
      }
    }
  } catch {
    // Fall through to direct catalog search
  }

  // 3. Direct multi-source catalog search fallback for lyric/title phrase
  const catalogRes = await searchAllSources(`${clean} lyrics`, {
    limit: 6,
    expandUnofficial: false,
  }).catch(() => ({ tracks: [] as Track[] }));

  if (catalogRes.tracks.length > 0) {
    const top = catalogRes.tracks[0];
    return {
      matched: true,
      title: top.title,
      artist: top.artist,
      method: 'catalog',
      confidenceLabel: 'Pencocokan Katalog TAKT',
      matchedSnippet: clean,
      tracks: catalogRes.tracks,
    };
  }

  return { matched: false, tracks: [] };
}

export type FullStreamResolution = ResolvedStream;

/**
 * Resolves FULL-LENGTH audio fast using Promise.any race across browser-direct + server providers.
 */
export async function resolveFullPlayback(
  track: Track,
  quality: AudioQuality = 'normal',
  signal?: AbortSignal,
  timeoutBudget?: { providerMs?: number; raceMs?: number }
): Promise<FullStreamResolution> {
  const effQuality = resolveEffectiveQuality(quality);
  return resolveBestStream(track, effQuality, signal, timeoutBudget);
}

/**
 * Finds related songs for Auto-Radio when queue reaches end, avoiding recently played tracks.
 */
export async function fetchAutoRadioTracks(
  seedTrack: Track,
  excludeTrackIds: string[],
  regionCode: RegionCode = 'ID'
): Promise<Track[]> {
  const excluded = new Set(excludeTrackIds);
  excluded.add(seedTrack.id);

  const cleanArtist = seedTrack.artist
    .replace(/\s*(official|music|channel|vevo|topic)$/i, '')
    .trim();

  // Diverse randomized radio discovery queries so queue never repeats search results
  const discoverySeeds =
    regionCode === 'ID'
      ? [
          'lagu indonesia hits populer',
          'indie pop indonesia santai',
          'top charts music mix',
          'chill acoustic hits',
          'pop hits viral terbaru',
        ]
      : [
          'top pop hits mix',
          'indie chill vibes playlist',
          'global viral hits music',
          'acoustic pop favorites',
          'feel good music mix',
        ];

  const primaryQuery =
    cleanArtist && cleanArtist !== 'TAKT Studio' && cleanArtist !== 'YouTube Audio'
      ? `${cleanArtist} radio mix`
      : `${seedTrack.genre || 'pop'} hits mix`;
  const randomSeed = discoverySeeds[Math.floor(Math.random() * discoverySeeds.length)];

  const [resPrimary, resVariety] = await Promise.all([
    searchAllSources(primaryQuery, {
      limit: 10,
      regionCode: regionCode === 'GLOBAL' ? undefined : regionCode,
      expandUnofficial: false,
    }).catch(() => ({ tracks: [] as Track[] })),
    searchAllSources(randomSeed, {
      limit: 10,
      regionCode: regionCode === 'GLOBAL' ? undefined : regionCode,
      expandUnofficial: false,
    }).catch(() => ({ tracks: [] as Track[] })),
  ]);

  const seenIds = new Set<string>(excluded);
  const pool: Track[] = [];
  for (const t of [...resPrimary.tracks, ...resVariety.tracks]) {
    if (!seenIds.has(t.id) && !t.isPreviewOnly) {
      seenIds.add(t.id);
      pool.push(t);
    }
  }

  // Fisher-Yates shuffle for genuinely random queue order
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  return pool.slice(0, 10);
}

/**
 * Imports a public YouTube or Spotify playlist link via /api/import-playlist.
 */
export async function importPublicPlaylist(url: string): Promise<{
  name: string;
  description: string;
  tracks: Track[];
}> {
  const res = await fetch(apiUrl('/api/import-playlist'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });

  const data = (await res.json()) as {
    name?: string;
    description?: string;
    tracks?: Track[];
    error?: string;
  };

  if (!res.ok || !Array.isArray(data.tracks) || data.tracks.length === 0) {
    throw new Error(data.error || 'Gagal mengimpor tautan playlist.');
  }

  return {
    name: data.name || 'Playlist Impor',
    description: data.description || 'Diimpor dari tautan publik',
    tracks: data.tracks.map((t) => ({
      ...t,
      dominantColor: t.dominantColor || getTrackFallbackColor(t.id),
    })),
  };
}

/**
 * Fetches synchronized lyrics from IndexedDB (offline-first!), 30-min cache, or LRCLIB API.
 */
export async function fetchTrackLyrics(track: Track): Promise<LyricsData> {
  const offlineMeta = await getOfflineMeta(track.id);
  if (offlineMeta && (offlineMeta.syncedLyricsRaw || offlineMeta.plainLyrics)) {
    return {
      synced: parseLrc(offlineMeta.syncedLyricsRaw),
      plain: offlineMeta.plainLyrics || null,
      syncedRaw: offlineMeta.syncedLyricsRaw || null,
      fromOffline: true,
    };
  }

  if (track.source === 'studio') {
    return { synced: [], plain: null, instrumental: true };
  }

  const cacheKey = `lyrics_v3:${track.id}`;
  const cached = getCachedApiResponse<{
    syncedLyrics?: string | null;
    plainLyrics?: string | null;
    instrumental?: boolean;
  }>(cacheKey);
  if (cached) {
    return {
      synced: parseLrc(cached.data.syncedLyrics),
      plain: cached.data.plainLyrics || null,
      syncedRaw: cached.data.syncedLyrics || null,
      instrumental: cached.data.instrumental,
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: [], plain: null };
  }

  try {
    const params = new URLSearchParams({
      title: track.title,
      artist: track.artist,
      duration: String(Math.round(track.duration || 0)),
    });
    const res = await fetch(apiUrl(`/api/lyrics?${params.toString()}`));
    if (!res.ok) return { synced: [], plain: null };
    const text = await res.text();
    dataTracker.addApiBytes(new Blob([text]).size);
    const data = JSON.parse(text) as {
      syncedLyrics?: string | null;
      plainLyrics?: string | null;
      instrumental?: boolean;
    };
    setCachedApiResponse(cacheKey, data);
    return {
      synced: parseLrc(data.syncedLyrics),
      plain: data.plainLyrics || null,
      syncedRaw: data.syncedLyrics || null,
      instrumental: data.instrumental,
    };
  } catch {
    return { synced: [], plain: null };
  }
}

/**
 * Downloads full-length audio + compressed thumbnail + LRCLIB lyrics into IndexedDB.
 */
export async function downloadTrackBundle(
  track: Track,
  skipArtwork: boolean,
  onProgress: (percent: number) => void,
  quality: AudioQuality = 'normal',
  signal?: AbortSignal
): Promise<{
  audioBlob: Blob;
  nativeByteSize?: number;
  artworkBlob: Blob | null;
  syncedLyricsRaw: string | null;
  plainLyrics: string | null;
}> {
  if (track.source === 'studio') {
    onProgress(40);
    await new Promise((r) => setTimeout(r, 60));
    const audioBlob = synthesizeStudioTrackBlob(track.id);
    onProgress(100);
    return { audioBlob, artworkBlob: null, syncedLyricsRaw: null, plainLyrics: null };
  }

  const effQuality = resolveEffectiveQuality(quality);

  // Android Native path: download directly via OkHttp + NewPipeExtractor to filesDir/offline/ (zero CORS / Failed to fetch)
  if (
    isNativeAndroidPlayerAvailable() &&
    (Boolean(track.videoId) || (Boolean(track.streamUrl) && /^https?:\/\//i.test(track.streamUrl || '')))
  ) {
    onProgress(10);
    const nativeRes = await downloadOfflineTrackNative(
      {
        id: track.id,
        videoId: track.videoId || undefined,
        streamUrl: track.streamUrl && /^https?:\/\//i.test(track.streamUrl) ? track.streamUrl : undefined,
        quality: effQuality,
      },
      onProgress
    );
    dataTracker.addOfflineDownloadBytes(nativeRes.sizeBytes);
    const lyricsData = await fetchTrackLyrics(track).catch(() => ({
      synced: [],
      plain: null,
      syncedRaw: null,
    }));
    onProgress(100);
    return {
      audioBlob: new Blob([], { type: nativeRes.mimeType || 'audio/mp4' }),
      nativeByteSize: nativeRes.sizeBytes,
      artworkBlob: null,
      syncedLyricsRaw: lyricsData.syncedRaw || null,
      plainLyrics: lyricsData.plain || null,
    };
  }

  onProgress(8);
  let resolved = await resolveBestStream(track, effQuality, signal);

  if (resolved.engine !== 'html-audio' || (!resolved.playableUrl && !resolved.directBrowserUrl)) {
    const audiusFallback = await audiusProvider.resolve!(track, effQuality, signal).catch(() => null);
    if (audiusFallback) {
      resolved = audiusFallback;
    } else {
      throw new Error(
        'Sumber unduhan langsung untuk lagu ini sedang sibuk. Coba lagu lain atau ulangi sebentar lagi.'
      );
    }
  }

  onProgress(18);
  const fetchCandidate =
    resolved.playableUrl && resolved.playableUrl.startsWith('/api/')
      ? apiUrl(resolved.playableUrl)
      : resolved.playableUrl || resolved.directBrowserUrl!;

  let response: Response;
  try {
    response = await fetch(fetchCandidate, { signal });
    if (!response.ok && resolved.directBrowserUrl && fetchCandidate !== resolved.directBrowserUrl) {
      response = await fetch(mediaProxyUrl(resolved.directBrowserUrl), { signal });
    }
  } catch (err) {
    if (signal?.aborted) throw err;
    if (resolved.directBrowserUrl) {
      response = await fetch(mediaProxyUrl(resolved.directBrowserUrl), { signal });
    } else {
      throw err;
    }
  }

  if (!response.ok) {
    throw new Error(`Gagal mengunduh audio (HTTP ${response.status}).`);
  }

  const contentLengthHeader = response.headers.get('content-length');
  const totalBytes = contentLengthHeader ? parseInt(contentLengthHeader, 10) : 0;

  let audioBlob: Blob;
  if (response.body) {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;

    while (true) {
      if (signal?.aborted) {
        try {
          await reader.cancel();
        } catch {
          // Ignore
        }
        throw new DOMException('Unduhan dibatalkan.', 'AbortError');
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        received += value.byteLength;
        if (totalBytes > 0) {
          onProgress(Math.min(88, Math.round((received / totalBytes) * 70) + 18));
        } else {
          const est = Math.max(800_000, (resolved.resolvedDuration || 210) * 16_000);
          onProgress(Math.min(88, Math.round((received / est) * 68) + 18));
        }
      }
    }

    const mimeType = response.headers.get('content-type') || 'audio/mpeg';
    audioBlob = new Blob(chunks as BlobPart[], { type: mimeType });
  } else {
    audioBlob = await response.blob();
    onProgress(88);
  }

  dataTracker.addOfflineDownloadBytes(audioBlob.size);

  const artPromise: Promise<Blob | null> =
    !skipArtwork && track.artworkUrl
      ? fetch(mediaProxyUrl(track.artworkUrl), { signal })
          .then(async (r) => {
            if (!r.ok) return null;
            const b = await r.blob();
            if (b.size < 250_000) {
              dataTracker.addOfflineDownloadBytes(b.size);
              return b;
            }
            return null;
          })
          .catch(() => null)
      : Promise.resolve(null);

  const lyricsPromise = fetchTrackLyrics(track).catch(() => ({
    synced: [],
    plain: null,
    syncedRaw: null,
  }));

  const [artworkBlob, lyricsData] = await Promise.all([artPromise, lyricsPromise]);
  onProgress(100);

  return {
    audioBlob,
    artworkBlob,
    syncedLyricsRaw: lyricsData.syncedRaw || null,
    plainLyrics: lyricsData.plain || null,
  };
}

export { findAlternateVersions, prefetchResolve };
