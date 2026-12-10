import playbackCorpus from '../../scripts/playback-corpus.json';
import { BUILTIN_STUDIO_TRACKS, synthesizeStudioTrackBlob } from '../audio/builtinCatalog';
import { BRAND } from '../brand/brand';
import { getOfflineMeta } from '../db/offlineStore';
import { apiUrl, mediaProxyUrl } from '../lib/api';
import {
  extractCoreSongTitleKey,
  hasCoreSongMatch,
  isAutoQueueDurationValid,
} from '../player/queueController';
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
import {
  fetchLyricsCascade,
  getTrackFallbackColor,
  parseLrc,
} from '../utils/colorAndLyrics';
import {
  analyzeTrackCategory,
  analyzeTrackPsychology,
  canonicalTitleKey,
  detectStrictVibeProfile,
  isLanguageFamilyCompatible,
  isSmartQueueCandidateCompatible,
  isStrictVibeCompatible,
  normalizeTrackMetadata,
  type SmartQueueMode,
  type StrictVibeProfile,
} from '../utils/musicPsychology';
import {
  dataTracker,
  getCachedApiResponse,
  setCachedApiResponse,
} from '../utils/dataTracker';
import {
  dedupeHomeTracks,
  isArchiveWaveformArtwork,
  isNonMusicBroadcastOrJunk,
} from '../utils/homeCuration';
import { normalizeTrackKey } from './sources/normalize';
import { downloadAudioWithMirrorRotation } from './offlineCache';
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
  seeds?: readonly string[];
  mode: SearchFilterMode;
}

export const LAZY_GLOBAL_SHELF_SPECS: readonly LazyShelfSpec[] = [
  {
    id: 'kpop-global',
    title: 'K-Pop & Korean Hits',
    subtitle: 'Idol pop, K-R&B, dan OST Korea populer',
    query: 'kpop hits korean pop music',
    seeds: [
      'BTS - Dynamite',
      'BLACKPINK - How You Like That',
      'NewJeans - Super Shy',
      'ROSÉ & Bruno Mars - APT.',
      'IU - Lilac',
      'aespa - Supernova',
      'IVE - LOVE DIVE',
      'LE SSERAFIM - ANTIFRAGILE',
      'SEVENTEEN - Super',
      'Jungkook - Seven',
    ],
    mode: 'all',
  },
  {
    id: 'jpop-anime',
    title: 'J-Pop & City Pop',
    subtitle: 'Pop Jepang, anime OST, dan city pop klasik',
    query: 'jpop city pop anime hits music',
    seeds: [
      'YOASOBI - Idol',
      'Kenshi Yonezu - Lemon',
      'Fujii Kaze - Shinunoga E-Wa',
      'Miki Matsubara - Stay With Me',
      'Mariya Takeuchi - Plastic Love',
      'Official HIGE DANdism - Pretender',
      'LiSA - Gurenge',
      'Ado - Usseewa',
      'Creepy Nuts - Bling-Bang-Bang-Born',
      'RADWIMPS - Sparkle',
    ],
    mode: 'all',
  },
  {
    id: 'latin-reggaeton',
    title: 'Latin & Reggaeton',
    subtitle: 'Ritme Latin, reggaeton, dan pop Spanyol global',
    query: 'latin pop reggaeton hits musica',
    seeds: [
      'Luis Fonsi - Despacito',
      'Bad Bunny - Tití Me Preguntó',
      'Karol G - TQG',
      'J Balvin - Mi Gente',
      'Daddy Yankee - Gasolina',
      'Shakira - Hips Don t Lie',
      'Rauw Alejandro - Todo De Ti',
      'Feid - Feliz Cumpleaños Ferxxo',
      'Maluma - Hawái',
      'Ozuna - Se Preparó',
    ],
    mode: 'all',
  },
  {
    id: 'afrobeats-amapiano',
    title: 'Afrobeats & Amapiano',
    subtitle: 'Groove Afrika modern paling dicari di dunia',
    query: 'afrobeats amapiano top songs',
    seeds: [
      'Burna Boy - Last Last',
      'Wizkid - Essence',
      'Rema - Calm Down',
      'Tems - Free Mind',
      'Asake - Lonely At The Top',
      'Tyla - Water',
      'Ayra Starr - Rush',
      'Davido - Unavailable',
      'CKay - Love Nwantiti',
      'Omah Lay - Soso',
    ],
    mode: 'all',
  },
  {
    id: 'bollywood-hindi',
    title: 'Bollywood & Indi-Pop',
    subtitle: 'Musik film India, Hindi, dan Punjabi terpopuler',
    query: 'bollywood hindi punjabi top songs',
    seeds: [
      'Arijit Singh - Kesariya',
      'Arijit Singh - Tum Hi Ho',
      'AP Dhillon - Excuses',
      'A.R. Rahman - Chaiyya Chaiyya',
      'Shreya Ghoshal - Teri Ore',
      'Atif Aslam - Tera Hone Laga Hoon',
      'Pritam - Kalank',
      'Diljit Dosanjh - Lover',
      'Jubin Nautiyal - Raataan Lambiyan',
      'Anuv Jain - Husn',
    ],
    mode: 'all',
  },
  {
    id: 'arabic-khaleeji',
    title: 'Arab & Khaleeji',
    subtitle: 'Pop Timur Tengah dan musik Arab modern populer',
    query: 'arabic pop music hits',
    seeds: [
      'Amr Diab - Tamally Maak',
      'Nancy Ajram - Ah W Noss',
      'Maher Zain - Rahmatun Lil Alameen',
      'Fairuz - Kifik Inta',
      'Hussain Al Jassmi - Boshret Kheir',
      'Tamer Hosny - Helw El Makan',
      'Elissa - Bastanak',
      'Saad Lamjarred - Lm3allem',
      'Sherine - Sabry Aalil',
      'Mohamed Hamaki - Ahla Haga Fiki',
    ],
    mode: 'all',
  },
  {
    id: 'rock-metal',
    title: 'Rock, Alt & Metal',
    subtitle: 'Gitar distorsi, alternative rock, dan anthems klasik',
    query: 'rock alternative metal classic hits',
    seeds: [
      'Queen - Bohemian Rhapsody',
      'Linkin Park - Numb',
      'Nirvana - Smells Like Teen Spirit',
      'Arctic Monkeys - Do I Wanna Know',
      'Coldplay - Yellow',
      'Green Day - Boulevard of Broken Dreams',
      'Radiohead - Creep',
      'Metallica - Nothing Else Matters',
      'Dewa 19 - Separuh Nafas',
      'Oasis - Wonderwall',
    ],
    mode: 'all',
  },
  {
    id: 'hiphop-rnb',
    title: 'Hip-Hop & R&B',
    subtitle: 'Rap global, R&B kontemporer, dan soul',
    query: 'hip hop rnb soul top songs',
    seeds: [
      'SZA - Kill Bill',
      'Frank Ocean - Pink + White',
      'Daniel Caesar - Best Part',
      'NIKI - lowkey',
      'Kendrick Lamar - HUMBLE.',
      'Travis Scott - SICKO MODE',
      'Drake - God s Plan',
      'Post Malone - Circles',
      'Rich Brian - Edamame',
      'Joji - Glimpse of Us',
    ],
    mode: 'all',
  },
  {
    id: 'jazz-classical',
    title: 'Jazz & Klasik',
    subtitle: 'Komposisi piano, saksofon jazz, dan orkestra hangat',
    query: 'smooth jazz piano classical relaxing music',
    seeds: [
      'Yiruma - River Flows In You',
      'Ludovico Einaudi - Nuvole Bianche',
      'Joe Hisaishi - Merry-Go-Round of Life',
      'Laufey - From The Start',
      'Norah Jones - Don t Know Why',
      'Frank Sinatra - Fly Me To The Moon',
      'Bill Evans - Waltz for Debby',
      'Miles Davis - Blue in Green',
      'Chet Baker - Almost Blue',
      'Ryuichi Sakamoto - Merry Christmas Mr Lawrence',
    ],
    mode: 'instrumental',
  },
];

export function buildStudioBuiltInShelf(): HomeShelf {
  return {
    id: 'studio-builtin',
    title: `${BRAND.features.studio} (Bawaan)`,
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
  const cacheKey = `takt_global_shelves_v8:${regionCode}`;
  const studioShelf = buildStudioBuiltInShelf();

  const cached = getCachedApiResponse<{ shelves: HomeShelf[]; updatedAt: number }>(cacheKey);

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    if (cached && cached.data.shelves.length > 0) {
      return {
        shelves: cached.data.shelves,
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
      seedQueries: readonly string[];
      mode: SearchFilterMode;
    }> = [
      {
        id: `trending-${regionCode.toLowerCase()}`,
        title: regionCode === 'GLOBAL' ? 'Trending Global' : `Trending di ${reg.label}`,
        subtitle: `Lagu paling banyak diputar saat ini (${reg.label})`,
        query: reg.trendingQuery,
        seedQueries: [
          'Tulus - Hati-Hati di Jalan',
          'Bernadya - Satu Bulan',
          'Mahalini - Sial',
          'Hindia - Evaluasi',
          'Juicy Luicy - Lantas',
          'Sal Priadi - Gala Bunga Matahari',
          'Nadin Amizah - Bertaut',
          'Sheila On 7 - Dan',
          'Noah - Separuh Aku',
          'Lyodra - Sang Dewi',
        ],
        mode: 'all',
      },
      {
        id: `local-${regionCode.toLowerCase()}`,
        title: reg.localShelfTitle,
        subtitle: reg.localShelfSubtitle,
        query: reg.localShelfQuery,
        seedQueries: [
          'Happy Asmara - Rungkad Koplo',
          'Denny Caknan - Bojo Loro',
          'Gilga Sahid - Nemeni',
          'Didi Kempot - Pamer Bojo',
          'Near - Kar Na Su Sayang',
          'Fauzana - Ciinan Bana',
          'Ndarboy Genk - Mendung Tanpo Udan',
          'Guyon Waton - Korban Janji',
          'Juan Reza - Pica Pica',
          'Denny Caknan - Kartonyono Medot Janji',
        ],
        mode: 'all',
      },
      {
        id: 'pop-world',
        title: 'Pop Dunia & Viral',
        subtitle: 'Hits pop internasional, rilisan baru, dan lagu viral global',
        query: 'global pop hits music',
        seedQueries: [
          'The Weeknd - Blinding Lights',
          'Bruno Mars - Die With A Smile',
          'Billie Eilish - Birds of a Feather',
          'Taylor Swift - Cruel Summer',
          'Dua Lipa - Levitating',
          'Sabrina Carpenter - Espresso',
          'Ed Sheeran - Shape of You',
          'Harry Styles - As It Was',
          'Adele - Easy On Me',
          'Coldplay - Viva La Vida',
        ],
        mode: 'all',
      },
      {
        id: 'kpop-korean-hits',
        title: 'K-Pop & Korean Hits',
        subtitle: 'Chart Korea Selatan, K-Pop populer, dan rilisan terbaru',
        query: 'kpop hits korea music',
        seedQueries: [
          'BTS - Dynamite',
          'BLACKPINK - How You Like That',
          'NewJeans - Super Shy',
          'ROSÉ & Bruno Mars - APT.',
          'IU - Lilac',
          'aespa - Supernova',
          'IVE - LOVE DIVE',
          'LE SSERAFIM - ANTIFRAGILE',
          'SEVENTEEN - Super',
          'Jungkook - Seven',
        ],
        mode: 'all',
      },
      {
        id: 'hiphop-rnb-global',
        title: 'Hip-Hop & R&B Global',
        subtitle: 'Hits rap internasional, R&B modern, dan kolaborasi populer',
        query: 'hip hop rnb hits',
        seedQueries: [
          'SZA - Kill Bill',
          'Frank Ocean - Pink + White',
          'Daniel Caesar - Best Part',
          'NIKI - lowkey',
          'Kendrick Lamar - HUMBLE.',
          'Travis Scott - SICKO MODE',
          'Drake - God s Plan',
          'Post Malone - Circles',
          'Joji - Glimpse of Us',
          'Rich Brian - Edamame',
        ],
        mode: 'all',
      },
      {
        id: 'afrobeats-amapiano',
        title: 'Afrobeats & Amapiano',
        subtitle: 'Ritme Afrika modern, Afrobeats, dan Amapiano populer',
        query: 'afrobeats amapiano hits',
        seedQueries: [
          'Burna Boy - Last Last',
          'Wizkid - Essence',
          'Rema - Calm Down',
          'Tems - Free Mind',
          'Asake - Lonely At The Top',
          'Tyla - Water',
          'Ayra Starr - Rush',
          'Davido - Unavailable',
          'CKay - Love Nwantiti',
          'Omah Lay - Soso',
        ],
        mode: 'all',
      },
      {
        id: 'bollywood-indipop',
        title: 'Bollywood & Indi-Pop',
        subtitle: 'Hits Hindi, Punjabi, dan musik film India populer',
        query: 'bollywood hindi hits',
        seedQueries: [
          'Arijit Singh - Kesariya',
          'Arijit Singh - Tum Hi Ho',
          'AP Dhillon - Excuses',
          'A.R. Rahman - Chaiyya Chaiyya',
          'Shreya Ghoshal - Teri Ore',
          'Atif Aslam - Tera Hone Laga Hoon',
          'Diljit Dosanjh - Lover',
          'Jubin Nautiyal - Raataan Lambiyan',
          'Anuv Jain - Husn',
          'Pritam - Kalank',
        ],
        mode: 'all',
      },
      {
        id: 'arab-khaleeji',
        title: 'Arab & Khaleeji',
        subtitle: 'Pop Arab modern, Khaleeji, dan melodi Timur Tengah',
        query: 'arabic pop music hits',
        seedQueries: [
          'Amr Diab - Tamally Maak',
          'Nancy Ajram - Ah W Noss',
          'Maher Zain - Rahmatun Lil Alameen',
          'Fairuz - Kifik Inta',
          'Hussain Al Jassmi - Boshret Kheir',
          'Tamer Hosny - Helw El Makan',
          'Elissa - Bastanak',
          'Saad Lamjarred - Lm3allem',
          'Sherine - Sabry Aalil',
          'Mohamed Hamaki - Ahla Haga Fiki',
        ],
        mode: 'all',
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
          excludeArchive: true,
        });
        let collected = dedupeHomeTracks(outcome.tracks);

        // If primary query returned fewer than 8 real tracks, concurrently hydrate from concrete Artist - Track seeds
        if (collected.length < 8 && spec.seedQueries.length > 0) {
          const batch1 = await Promise.allSettled(
            spec.seedQueries.slice(0, 6).map((sq) =>
              searchAllSources(sq, {
                mode: spec.mode,
                limit: 3,
                regionCode: regionCode === 'GLOBAL' ? undefined : regionCode,
                language: reg.lang,
                expandUnofficial: false,
                excludeArchive: true,
              })
            )
          );
          const extra: Track[] = [];
          for (const s of batch1) {
            if (s.status === 'fulfilled' && s.value.tracks.length > 0) {
              extra.push(...s.value.tracks);
            }
          }
          collected = dedupeHomeTracks([...collected, ...extra]);

          // Second backfill pass with remaining real corpus seeds if still under 8 tracks
          if (collected.length < 8 && spec.seedQueries.length > 6) {
            const batch2 = await Promise.allSettled(
              spec.seedQueries.slice(6, 10).map((sq) =>
                searchAllSources(sq, {
                  mode: spec.mode,
                  limit: 3,
                  regionCode: regionCode === 'GLOBAL' ? undefined : regionCode,
                  language: reg.lang,
                  expandUnofficial: false,
                  excludeArchive: true,
                })
              )
            );
            const extra2: Track[] = [];
            for (const s of batch2) {
              if (s.status === 'fulfilled' && s.value.tracks.length > 0) {
                extra2.push(...s.value.tracks);
              }
            }
            collected = dedupeHomeTracks([...collected, ...extra2]);
          }
        }

        return { spec, tracks: collected.slice(0, 12) };
      })
    );

    // Enforce cross-shelf deduplication via normalized (title + artist) keys
    const seenGlobalKeys = new Set<string>();
    const onlineShelves: HomeShelf[] = [];
    for (const { spec, tracks } of results) {
      const uniqueShelfTracks = tracks.filter((tr) => {
        const key = normalizeTrackKey(tr.title, tr.artist);
        if (!key) return true;
        if (seenGlobalKeys.has(key)) return false;
        seenGlobalKeys.add(key);
        return true;
      });
      const finalTracks = uniqueShelfTracks.length >= 4 ? uniqueShelfTracks : tracks;
      if (finalTracks.length > 0) {
        onlineShelves.push({
          id: spec.id,
          title: spec.title,
          subtitle: spec.subtitle,
          tracks: finalTracks.slice(0, 12),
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
        shelves: onlineShelves,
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
      shelves: cached.data.shelves,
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
  const cacheKey = `takt_lazy_shelf_v4:${spec.id}`;
  const cached = getCachedApiResponse<HomeShelf>(cacheKey);
  if (cached && cached.data.tracks.length >= 6) {
    return { ...cached.data, tracks: dedupeHomeTracks(cached.data.tracks), lazyLoaded: true };
  }

  const outcome = await searchAllSources(spec.query, {
    mode: spec.mode,
    limit: 12,
    regionCode: regionCode === 'GLOBAL' ? undefined : regionCode,
    expandUnofficial: false,
    excludeArchive: true,
  });

  let cleanTracks = dedupeHomeTracks(outcome.tracks);

  // Hydrate with concrete Artist - Track corpus seeds whenever initial search yields < 8 real tracks
  if (cleanTracks.length < 8 && spec.seeds && spec.seeds.length > 0) {
    const seedSettled = await Promise.allSettled(
      spec.seeds.slice(0, 8).map((sq) =>
        searchAllSources(sq, {
          mode: spec.mode,
          limit: 3,
          regionCode: regionCode === 'GLOBAL' ? undefined : regionCode,
          expandUnofficial: false,
          excludeArchive: true,
        })
      )
    );
    const extra: Track[] = [];
    for (const s of seedSettled) {
      if (s.status === 'fulfilled' && s.value.tracks.length > 0) {
        extra.push(...s.value.tracks);
      }
    }
    cleanTracks = dedupeHomeTracks([...cleanTracks, ...extra]).slice(0, 12);
  }

  if (cleanTracks.length === 0) return null;

  const shelf: HomeShelf = {
    id: spec.id,
    title: spec.title,
    subtitle: spec.subtitle,
    tracks: cleanTracks.slice(0, 12),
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
      confidenceLabel: `Pencocokan Katalog ${BRAND.name}`,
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

const COMPILATION_SPAM_REGEX =
  /(full\s*album|nonstop|non[\s-]*stop|1\s*jam|2\s*jam|3\s*jam|1\s*hour|2\s*hours|no\s*iklan|tanpa\s*iklan|\bplaylist\b|compilation|kompilasi|megamix|kumpulan\s*lagu|best\s*(?:of|songs?\s*of)\s*20\d\d|biggest\s*songs?\b|\btop\s*\d{1,3}\b|\bmsmojo\b|\bwatchmojo\b|\byouquiz\b|lagu\s*terbaru\s*20\d\d\s*full)/i;

const REGIONAL_CLUSTER_RULES: ReadonlyArray<[string, RegExp]> = [
  ['musik-timur', /\b(near|toton\s*caribo|justy\s*aldrin|fresly\s*nikijuluw|doddie\s*latuharhary|mitha\s*talahatu|juan\s*reza|musik\s*timur|ambon|papua)\b/i],
  ['pop-melayu-minang', /\b(fauzana|ipank|thomas\s*arya|rayola|st12|kangen\s*band|wali|armada|minang|melayu)\b/i],
  ['jawa-sunda', /\b(didi\s*kempot|waldjinah|soimah|doel\s*sumbang|darso|yayan\s*jatnika|ade\s*astrid|azmy\s*z|ndarboy|sunda|jawa|campursari)\b/i],
  ['rnb-soul', /\b(sza|frank\s*ocean|daniel\s*caesar|alicia\s*keys|usher|chris\s*brown|niki|rich\s*brian|r&b|rnb|soul)\b/i],
  ['anime-game-ost', /\b(naruto|attack\s*on\s*titan|demon\s*slayer|jujutsu\s*kaisen|genshin|valorant|league\s*of\s*legends|anime|ost)\b/i],
  ['lofi', /\b(lofi|lo-fi|nujabes|synthwave|study\s*beats|ambient)\b/i],
];

function detectNormalizedCluster(track: Track): string | null {
  const hay = `${track.title} ${track.artist} ${track.genre || ''}`;
  for (const [cluster, re] of REGIONAL_CLUSTER_RULES) {
    if (re.test(hay)) return cluster;
  }
  return null;
}

const UNOFFICIAL_VERSION_REGEX =
  /\b(cover|remix|sped\s*up|slowed|reverb|nightcore|karaoke|8d\s*audio|lirik\s*video|lyrics?\s*video)\b/i;

/**
 * Strict anti-spam filter: rejects listicles/compilations (`Top 10`, `Best Songs of 2025`, `MsMojo`,
 * `YouQuiz`, `Nonstop`, `1 Hour`), tracks outside 60–540s (except valid remix clips), and preview-only items.
 */
export function isCompilationOrSpamTrack(track: Track): boolean {
  if (track.isPreviewOnly) return true;
  if (track.source === 'archive' || isArchiveWaveformArtwork(track.artworkUrl)) return true;
  if (typeof track.duration === 'number' && track.duration > 0) {
    if (track.duration > 540) return true;
    const isRemixClip = track.badge === 'remix' || /\b(dj\b|remix|slowed|sped\s*up)\b/i.test(track.title);
    if (!isRemixClip && track.duration < 60) return true;
  }
  const hay = `${track.title} ${track.artist || ''} ${track.channelName || ''} ${track.album || ''}`;
  if (COMPILATION_SPAM_REGEX.test(hay)) return true;
  if (isNonMusicBroadcastOrJunk(track)) return true;
  return false;
}

/**
 * Strict anti-duplicate check: rejects covers, remixes, sped up, slowed, live, or lyrics
 * versions of the exact same song title.
 */
export function isSameSongDuplicate(seedTitle: string, candidateTitle: string): boolean {
  const a = normalizeTrackMetadata(seedTitle, '').canonicalKey || canonicalTitleKey(seedTitle);
  const b =
    normalizeTrackMetadata(candidateTitle, '').canonicalKey || canonicalTitleKey(candidateTitle);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a))) {
    return true;
  }
  return false;
}

export interface SmartQueuePersonalizationOptions {
  recentTracks?: Track[];
  likedTracks?: Track[];
  listenHistory?: Array<{ title: string; artist: string }>;
  targetCount?: number;
  batchOffset?: number;
  mode?: SmartQueueMode;
}

const CORPUS_ENTRIES: ReadonlyArray<{ category: string; query: string }> = Array.isArray(
  playbackCorpus
)
  ? (playbackCorpus as Array<{ category: string; query: string }>).filter(
      (item) =>
        item &&
        typeof item.category === 'string' &&
        typeof item.query === 'string' &&
        item.category !== 'long-mix-nonstop' &&
        item.category !== 'podcast-music' &&
        item.category !== 'messy-metadata' &&
        item.category !== 'kids'
    )
  : [];

const HOLIDAY_ENGLISH_SEEDS: readonly string[] = [
  'Wham! - Last Christmas',
  'Sia - Snowman',
  'Coldplay - Christmas Lights',
  'Bleachers - Rollercoaster',
  'Ariana Grande - Santa Tell Me',
  'Mariah Carey - All I Want for Christmas Is You',
  'Michael Buble - Its Beginning to Look a Lot Like Christmas',
  'Laufey - Winter Wonderland',
  'Taylor Swift - Christmas Tree Farm',
  'Sam Smith - Have Yourself a Merry Little Christmas',
  'Phoebe Bridgers - Savior Complex',
  'Justin Bieber - Mistletoe',
];

const VIBE_TO_CORPUS_CATEGORIES: Record<StrictVibeProfile, readonly string[]> = {
  'dj-jawa': ['dj-remix-tiktok'],
  'dj-remix': ['dj-remix-tiktok'],
  'indo-sad': ['indo-pop', 'indo-rock-2000s'],
  'indo-pop': ['indo-pop', 'indo-rock-2000s'],
  'musik-timur': ['musik-timur'],
  'en-holiday': ['global-pop'],
  'en-sad': ['global-pop', 'rnb-soul', 'global-rock'],
  'en-rock': ['global-rock', 'metal'],
  'en-hiphop': ['hiphop', 'rnb-soul', 'global-pop'],
  dangdut: ['dangdut-koplo-dj', 'jawa-sunda'],
  'dangdut-klasik': ['dangdut-klasik'],
  kpop: ['kpop'],
  jpop: ['jpop', 'anime-game-ost'],
  mandopop: ['mandopop-cantopop'],
  bollywood: ['indian'],
  arabic: ['arabic'],
  latin: ['latin'],
  afrobeats: ['afrobeats'],
  'jazz-classical': ['jazz', 'classical'],
  phonk: ['phonk-speedup', 'edm-electronic'],
  lofi: ['lofi'],
  'en-pop': ['global-pop', 'rnb-soul'],
  'foreign-other': ['non-latin-native'],
};

const CLUSTER_TO_CORPUS_CATEGORIES: Record<string, readonly string[]> = {
  'musik-timur': ['musik-timur'],
  'pop-melayu-minang': ['pop-melayu-minang'],
  'jawa-sunda': ['jawa-sunda', 'dangdut-koplo-dj'],
  'rnb-soul': ['rnb-soul', 'hiphop', 'global-pop'],
  'anime-game-ost': ['anime-game-ost', 'jpop'],
  lofi: ['lofi'],
};

export type SmartQueueSubGenreCluster =
  | 'dj-remix-breakbeat'
  | 'pop-jawa-koplo-modern'
  | 'indo-pop-indie-modern'
  | 'musik-timur-modern'
  | 'dangdut-klasik'
  | 'global-pop-rnb'
  | 'kpop-jpop'
  | 'afrobeats-amapiano'
  | 'other';

export function detectSmartQueueSubGenreCluster(track: Track): SmartQueueSubGenreCluster {
  const vibe = detectStrictVibeProfile(track);
  switch (vibe) {
    case 'dj-jawa':
    case 'dj-remix':
      return 'dj-remix-breakbeat';
    case 'dangdut':
      return 'pop-jawa-koplo-modern';
    case 'indo-pop':
    case 'indo-sad':
      return 'indo-pop-indie-modern';
    case 'musik-timur':
      return 'musik-timur-modern';
    case 'dangdut-klasik':
      return 'dangdut-klasik';
    case 'kpop':
    case 'jpop':
      return 'kpop-jpop';
    case 'afrobeats':
      return 'afrobeats-amapiano';
    case 'en-holiday':
    case 'en-pop':
    case 'en-sad':
    case 'en-hiphop':
      return 'global-pop-rnb';
    default:
      return 'other';
  }
}

/**
 * Picks concrete Artist - Track seed queries matched to the active track's strict language/vibe,
 * and ONLY blends user listenHistory/liked artists that match the active track's language & vibe
 * (never leaks Indian/Bollywood or unrelated foreign artists into an English/Indonesian queue).
 */
export function buildPersonalizedCorpusSeeds(
  seedTrack: Track,
  options?: SmartQueuePersonalizationOptions,
  count = 6
): string[] {
  const mode: SmartQueueMode = options?.mode || 'strict';
  const psych = analyzeTrackPsychology(seedTrack);
  const seedCat = analyzeTrackCategory(seedTrack);
  const cluster = detectNormalizedCluster(seedTrack);
  const queries: string[] = [];
  const seen = new Set<string>();
  const seedLower = `${seedTrack.title} ${seedTrack.artist}`.toLowerCase();
  const offset = Math.max(0, options?.batchOffset ?? 0);

  // In artist mode, prioritize concrete queries for the active artist first
  if (
    mode === 'artist' &&
    psych.cleanArtist &&
    psych.cleanArtist.length >= 2 &&
    !/^(takt studio|klyx studio|refourx studio|youtube audio)$/i.test(psych.cleanArtist)
  ) {
    for (const q of [
      `${psych.cleanArtist} official audio`,
      `${psych.cleanArtist} best songs official audio`,
      `${psych.cleanArtist} acoustic live official`,
    ]) {
      const key = q.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        queries.push(q);
      }
    }
  }

  // Dedicated English holiday/seasonal seed pool (e.g. "Merry Christmas Please Don't Go")
  if (seedCat.vibeProfile === 'en-holiday') {
    const startIdx = (offset * 3) % HOLIDAY_ENGLISH_SEEDS.length;
    for (let i = 0; i < HOLIDAY_ENGLISH_SEEDS.length && queries.length < count; i++) {
      const q = HOLIDAY_ENGLISH_SEEDS[(startIdx + i) % HOLIDAY_ENGLISH_SEEDS.length];
      const key = q.toLowerCase();
      if (seen.has(key) || seedLower.includes(key)) continue;
      seen.add(key);
      queries.push(q);
    }
    return queries;
  }

  // Strict sub-genre, language & era routing
  const vibeCats = VIBE_TO_CORPUS_CATEGORIES[psych.vibeProfile];
  const useStrictVibeCats =
    psych.vibeProfile === 'dj-jawa' ||
    psych.vibeProfile === 'dj-remix' ||
    psych.vibeProfile === 'dangdut-klasik' ||
    psych.vibeProfile === 'musik-timur' ||
    psych.vibeProfile === 'kpop' ||
    psych.vibeProfile === 'jpop' ||
    psych.vibeProfile === 'mandopop' ||
    psych.vibeProfile === 'bollywood' ||
    psych.vibeProfile === 'arabic' ||
    psych.vibeProfile === 'latin' ||
    psych.vibeProfile === 'afrobeats';
  const primaryCats = useStrictVibeCats
    ? vibeCats
    : cluster
      ? CLUSTER_TO_CORPUS_CATEGORIES[cluster] || vibeCats
      : vibeCats || ['global-pop'];

  const matchingPool = CORPUS_ENTRIES.filter((entry) => primaryCats.includes(entry.category));
  const orderedPool = matchingPool.length > 0 ? matchingPool : CORPUS_ENTRIES.filter((e) => e.category === 'global-pop');

  const step = 3;
  const startIdx = orderedPool.length > 0 ? (offset * step) % orderedPool.length : 0;

  for (let i = 0; i < orderedPool.length && queries.length < count; i++) {
    const item = orderedPool[(startIdx + i) % orderedPool.length];
    const q = item.query.trim();
    const key = q.toLowerCase();
    if (!q || seen.has(key) || seedLower.includes(key)) continue;
    seen.add(key);
    queries.push(q);
  }

  // Blend in at most 1 personalized artist query ONLY if it matches the seed's language & vibe
  const compatiblePersonalArtists: string[] = [];
  if (options?.likedTracks) {
    for (const tr of options.likedTracks.slice(0, 16)) {
      if (!isSmartQueueCandidateCompatible(seedTrack, tr, mode)) continue;
      const a = normalizeTrackMetadata(tr.title, tr.artist).cleanArtist || tr.artist;
      if (a && a.length >= 2 && !compatiblePersonalArtists.includes(a)) {
        compatiblePersonalArtists.push(a);
      }
    }
  }
  if (options?.listenHistory) {
    for (const item of options.listenHistory.slice(0, 16)) {
      const synthetic: Track = {
        id: `hist-${item.title}-${item.artist}`,
        title: item.title,
        artist: item.artist,
        genre: '',
        duration: 210,
        artworkUrl: null,
        streamUrl: null,
        source: 'youtube',
      };
      if (!isSmartQueueCandidateCompatible(seedTrack, synthetic, mode)) continue;
      const a = (item.artist || '').trim();
      if (a && a.length >= 2 && !compatiblePersonalArtists.includes(a)) {
        compatiblePersonalArtists.push(a);
      }
    }
  }

  if (compatiblePersonalArtists.length > 0) {
    const pickedArtist = compatiblePersonalArtists[offset % compatiblePersonalArtists.length];
    const personalQuery = `${pickedArtist} official audio`;
    if (!seen.has(personalQuery.toLowerCase())) {
      queries.push(personalQuery);
    }
  }

  return queries;
}

/**
 * Scores a candidate track against the seed track by Language Family, Genre/Vibe harmony,
 * BPM closeness (<=22), Circumplex Mood alignment, active SmartQueueMode, and safe user affinity.
 */
export function scoreSmartQueueCandidate(
  seed: Track,
  candidate: Track,
  personalization?: SmartQueuePersonalizationOptions
): number {
  const mode: SmartQueueMode = personalization?.mode || 'strict';
  const seedPsych = analyzeTrackPsychology(seed);
  const candPsych = analyzeTrackPsychology(candidate);
  const seedCat = analyzeTrackCategory(seed);
  const candCat = analyzeTrackCategory(candidate);

  let score = 0;

  // 1. Strict Language Family & cultural style alignment
  if (seedCat.languageFamily === candCat.languageFamily) {
    score += 52;
  } else if (isLanguageFamilyCompatible(seedCat.languageFamily, candCat.languageFamily)) {
    score += 12;
  } else {
    score -= 90;
  }

  const seedCluster = detectNormalizedCluster(seed);
  const candCluster = detectNormalizedCluster(candidate);
  if (seedCluster && candCluster && seedCluster === candCluster) {
    score += 24;
  }
  if (seedPsych.languageProfile === candPsych.languageProfile) {
    score += 36;
  } else if (
    (seedPsych.languageProfile === 'id' && candPsych.languageProfile === 'dangdut') ||
    (seedPsych.languageProfile === 'dangdut' && candPsych.languageProfile === 'id')
  ) {
    score -= 14;
  } else if (seedPsych.languageProfile !== 'global' && candPsych.languageProfile !== 'global') {
    score -= 38;
  }

  // Seasonal holiday alignment bonus
  if (seedCat.isSeasonalHoliday && candCat.isSeasonalHoliday) {
    score += 38;
  }

  // Mode-specific scoring adjustments
  const seedArtistLower = (seedPsych.cleanArtist || seed.artist || '').toLowerCase().trim();
  const candArtistLower = (candPsych.cleanArtist || candidate.artist || '').toLowerCase().trim();
  const isSameArtist =
    seedArtistLower.length >= 2 &&
    candArtistLower.length >= 2 &&
    (seedArtistLower === candArtistLower ||
      seedArtistLower.includes(candArtistLower) ||
      candArtistLower.includes(seedArtistLower));

  if (mode === 'artist' && isSameArtist) {
    score += 46;
  } else if (mode === 'chill') {
    if (candCat.moodTier === 'melancholic' || candCat.moodTier === 'chill') score += 26;
    else if (candCat.moodTier === 'intense' || candCat.moodTier === 'upbeat') score -= 20;
  } else if (mode === 'energetic') {
    if (candCat.moodTier === 'upbeat' || candCat.moodTier === 'intense') score += 26;
    else if (candCat.moodTier === 'melancholic' || candCat.moodTier === 'chill') score -= 14;
  }

  // 2. BPM closeness (target diff <= 22 BPM)
  const bpmDiff = Math.abs(seedPsych.estimatedBpm - candPsych.estimatedBpm);
  if (bpmDiff <= 22) {
    score += 32 - bpmDiff * 0.8;
  } else if (bpmDiff <= 34) {
    score += 6;
  } else {
    score -= 16;
  }

  // 3. Mood / Circumplex alignment (Valence x Arousal)
  const moodDist = Math.hypot(
    seedPsych.valence - candPsych.valence,
    seedPsych.arousal - candPsych.arousal
  );
  score += Math.max(-18, 28 - moodDist * 18);

  // 4. Genre token overlap
  const seedGenre = (seed.genre || '').toLowerCase();
  const candGenre = (candidate.genre || '').toLowerCase();
  if (seedGenre && candGenre && (seedGenre === candGenre || seedGenre.includes(candGenre) || candGenre.includes(seedGenre))) {
    score += 10;
  }

  // 5. Personalization boost from user's liked tracks & listenHistory artists
  if (personalization) {
    const candArtistLower = (candPsych.cleanArtist || candidate.artist || '').toLowerCase().trim();
    if (candArtistLower.length >= 2) {
      if (
        personalization.likedTracks?.some((t) =>
          (t.artist || '').toLowerCase().includes(candArtistLower)
        )
      ) {
        score += 14;
      }
      if (
        personalization.listenHistory?.some((h) =>
          (h.artist || '').toLowerCase().includes(candArtistLower)
        )
      ) {
        score += 10;
      }
    }
  }

  // 6. Penalize unofficial cover/remix/sped-up versions unless the seed itself is one
  const seedIsUnofficial = UNOFFICIAL_VERSION_REGEX.test(seed.title);
  const candIsUnofficial = UNOFFICIAL_VERSION_REGEX.test(candidate.title);
  if (!seedIsUnofficial && candIsUnofficial) {
    score -= 22;
  }

  return Math.round(score * 10) / 10;
}

/**
 * Filters, scores, deduplicates, and diversifies (max 2 tracks per artist) candidate tracks
 * into a cohesive Spotify-Radio-grade Smart Queue.
 */
export function rankSmartQueueCandidates(
  seedTrack: Track,
  candidates: Track[],
  excludeTrackIds: string[] = [],
  excludeTitles: string[] = [],
  maxResults = 10,
  mode: SmartQueueMode = 'strict'
): Track[] {
  const excludedIds = new Set(excludeTrackIds);
  excludedIds.add(seedTrack.id);

  const seedCoreKey = extractCoreSongTitleKey(seedTrack.title, seedTrack.artist);
  const blockedTitleKeys = new Set<string>();
  if (seedCoreKey.length >= 4) blockedTitleKeys.add(seedCoreKey);
  for (const t of excludeTitles) {
    const k = extractCoreSongTitleKey(t, '');
    if (k.length >= 4) blockedTitleKeys.add(k);
  }

  const seedCat = analyzeTrackCategory(seedTrack);
  const seedVibe = seedCat.vibeProfile;
  const seedArtistKey = (
    normalizeTrackMetadata(seedTrack.title, seedTrack.artist).cleanArtist ||
    seedTrack.artist ||
    ''
  )
    .toLowerCase()
    .trim();

  const scored: Array<{ track: Track; score: number; artistKey: string; titleKey: string }> = [];
  const seenIds = new Set<string>(excludedIds);

  for (const cand of candidates) {
    if (!cand || seenIds.has(cand.id)) continue;
    if (isCompilationOrSpamTrack(cand)) continue;
    // Strict duration cap (90s–360s / 1:30–6:00) for auto-queued tracks
    if (!isAutoQueueDurationValid(cand)) continue;
    if (isSameSongDuplicate(seedTrack.title, cand.title)) continue;

    // HARD LANGUAGE + VIBE + MODE LOCK: strictly reject non-relevant foreign languages & incompatible vibes!
    if (!isSmartQueueCandidateCompatible(seedTrack, cand, mode)) continue;

    const candVibe = detectStrictVibeProfile(cand);
    const candNorm = normalizeTrackMetadata(cand.title, cand.artist);
    const titleKey = extractCoreSongTitleKey(cand.title, cand.artist);
    if (hasCoreSongMatch(titleKey, blockedTitleKeys)) continue;

    seenIds.add(cand.id);
    const exactVibeBonus = candVibe === seedVibe ? 40 : isStrictVibeCompatible(seedVibe, candVibe) ? 14 : 0;
    scored.push({
      track: cand,
      score: scoreSmartQueueCandidate(seedTrack, cand, { mode }) + exactVibeBonus,
      artistKey: (candNorm.cleanArtist || cand.artist || 'unknown').toLowerCase().trim(),
      titleKey,
    });
  }

  scored.sort((a, b) => b.score - a.score);

  const result: Track[] = [];
  const artistCounts = new Map<string, number>();
  const acceptedTitleKeys = new Set<string>(blockedTitleKeys);

  for (const entry of scored) {
    if (result.length >= maxResults) break;

    // Prevent same-song covers/remixes back-to-back within the generated queue itself
    if (hasCoreSongMatch(entry.titleKey, acceptedTitleKeys)) continue;

    // Artist diversity cap: max 2 per artist (or up to 4 for seed artist in `artist` mode)
    const maxForArtist =
      mode === 'artist' && seedArtistKey.length >= 2 && entry.artistKey === seedArtistKey ? 4 : 2;
    const currentArtistCount = artistCounts.get(entry.artistKey) || 0;
    if (currentArtistCount >= maxForArtist) continue;

    artistCounts.set(entry.artistKey, currentArtistCount + 1);
    if (entry.titleKey.length >= 4) acceptedTitleKeys.add(entry.titleKey);
    result.push(entry.track);
  }

  return result;
}

function resolveRegionForVibe(vibe: StrictVibeProfile, fallbackRegion: RegionCode): RegionCode | undefined {
  switch (vibe) {
    case 'en-holiday':
    case 'en-pop':
    case 'en-sad':
    case 'en-rock':
    case 'en-hiphop':
    case 'jazz-classical':
    case 'lofi':
      return 'US';
    case 'indo-pop':
    case 'indo-sad':
    case 'dangdut':
    case 'dangdut-klasik':
    case 'dj-jawa':
    case 'dj-remix':
    case 'musik-timur':
      return 'ID';
    case 'kpop':
      return 'KR';
    case 'jpop':
      return 'JP';
    case 'bollywood':
      return 'IN';
    case 'arabic':
      return 'SA';
    case 'latin':
      return 'BR';
    case 'afrobeats':
      return 'NG';
    default:
      return fallbackRegion === 'GLOBAL' ? undefined : fallbackRegion;
  }
}

function buildSmartRadioQueries(
  cleanArtist: string,
  vibe: StrictVibeProfile,
  mode: SmartQueueMode = 'strict'
): [string, string] {
  const safeArtist =
    cleanArtist &&
    cleanArtist !== 'TAKT Studio' &&
    cleanArtist !== 'KLYX Studio' &&
    cleanArtist !== 'ReFourX Studio' &&
    cleanArtist !== 'YouTube Audio'
      ? cleanArtist
      : '';

  if (mode === 'artist' && safeArtist) {
    return [
      `${safeArtist} official audio`,
      `${safeArtist} similar artists official audio`,
    ];
  }

  switch (vibe) {
    case 'dj-jawa':
      return [
        safeArtist ? `${safeArtist} dj remix mengkane official audio` : 'dj remix jawa mengkane full bass viral tiktok',
        'dj slow jawa breakbeat funkot full bass terbaru',
      ];
    case 'dj-remix':
      return [
        safeArtist ? `${safeArtist} dj remix breakbeat official audio` : 'dj remix breakbeat jedag jedug full bass viral',
        'dj funkot fvnky club remix full bass terbaru',
      ];
    case 'indo-sad':
      return [
        safeArtist ? `${safeArtist} pop indonesia galau official audio` : 'lagu galau indonesia sedih ballad official audio',
        mode === 'energetic'
          ? 'tulus rizky febian sheila on 7 maliq pop indonesia official audio'
          : 'lagu pop indonesia galau bernadya mahalini lyodra nadin amizah juicy luicy official audio',
      ];
    case 'indo-pop':
      return [
        safeArtist ? `${safeArtist} pop indonesia official audio` : 'pop indonesia indie modern official audio',
        mode === 'chill'
          ? 'nadin amizah bernadya tulus sal priadi hindia akustik official audio'
          : 'tulus hindia nadin amizah rizky febian sal priadi sheila on 7 official audio',
      ];
    case 'musik-timur':
      return [
        safeArtist ? `${safeArtist} musik timur official audio` : 'musik timur modern hits official audio',
        'near fresly nikijuluw toton caribo justy aldrin ecko show official audio',
      ];
    case 'dangdut-klasik':
      return [
        safeArtist ? `${safeArtist} dangdut klasik official audio` : 'dangdut klasik 80an 90an official audio',
        'rhoma irama mansyur s evie tamala elvy sukaesih rita sugiarto official audio',
      ];
    case 'en-holiday':
      return [
        safeArtist
          ? `${safeArtist} christmas holiday indie pop official audio`
          : 'english christmas indie pop ballad official audio',
        mode === 'energetic'
          ? 'wham last christmas ariana grande santa tell me mariah carey kelly clarkson christmas official audio'
          : 'sia snowman coldplay christmas lights laufey winter wonderland michael buble christmas official audio',
      ];
    case 'en-sad':
      return [
        safeArtist ? `${safeArtist} indie sad ballad official audio` : 'english sad heartbreak ballad official audio',
        mode === 'energetic'
          ? 'the 1975 bleachers lorde taylor swift dua lipa official audio'
          : 'sad emotional songs billie eilish joji conan gray adele lewis capaldi keshi phoebe bridgers official audio',
      ];
    case 'en-rock':
      return [
        safeArtist ? `${safeArtist} alternative rock official audio` : 'alternative rock classic hits official audio',
        mode === 'chill'
          ? 'coldplay radiohead cigarettes after sex acoustic indie rock official audio'
          : 'arctic monkeys linkin park coldplay green day oasis official audio',
      ];
    case 'en-hiphop':
      return [
        safeArtist ? `${safeArtist} hip hop rnb official audio` : 'english hip hop rnb top hits official audio',
        mode === 'chill'
          ? 'frank ocean sza daniel caesar keshi chill rnb official audio'
          : 'kendrick lamar drake travis scott post malone sza official audio',
      ];
    case 'dangdut':
      return [
        safeArtist ? `${safeArtist} pop jawa koplo modern official audio` : 'pop jawa koplo modern official audio',
        'denny caknan ndarboy genk happy asmara guyon waton aftershine gilga sahid official audio',
      ];
    case 'kpop':
      return [
        safeArtist ? `${safeArtist} kpop official audio` : 'kpop top hits official audio',
        mode === 'chill'
          ? 'iu newjeans taeyeon korean ballad kpop official audio'
          : 'newjeans aespa bts blackpink ive le sserafim kpop official audio',
      ];
    case 'jpop':
      return [
        safeArtist ? `${safeArtist} jpop official audio` : 'jpop top hits official audio',
        mode === 'chill'
          ? 'fujii kaze aimyon city pop miki matsubara mariya takeuchi official audio'
          : 'yoasobi kenshi yonezu vaundy ado radwimps jpop official audio',
      ];
    case 'mandopop':
      return [
        safeArtist ? `${safeArtist} mandopop official audio` : 'jay chou jj lin eric chou mandopop official audio',
        'mandopop cantopop chinese pop hits official audio',
      ];
    case 'bollywood':
      return [
        safeArtist ? `${safeArtist} bollywood official audio` : 'bollywood hindi romantic top songs official audio',
        'arijit singh pritam shreya ghoshal bollywood hindi hits official audio',
      ];
    case 'arabic':
      return [
        safeArtist ? `${safeArtist} arabic pop official audio` : 'arabic pop khaleeji top songs official audio',
        'amr diab nancy ajram tamer hosny arabic pop official audio',
      ];
    case 'latin':
      return [
        safeArtist ? `${safeArtist} latin reggaeton official audio` : 'latin pop reggaeton top hits official audio',
        'bad bunny karol g rauw alejandro feid latin pop official audio',
      ];
    case 'afrobeats':
      return [
        safeArtist ? `${safeArtist} afrobeats amapiano official audio` : 'afrobeats amapiano top songs official audio',
        'burna boy wizkid rema tems tyla afrobeats official audio',
      ];
    case 'jazz-classical':
      return [
        safeArtist ? `${safeArtist} jazz piano official audio` : 'smooth jazz piano relaxing instrumental',
        'smooth jazz saxophone classical piano instrumental',
      ];
    case 'phonk':
      return [
        safeArtist ? `${safeArtist} phonk official audio` : 'drift phonk bass hits official audio',
        'brazilian funk phonk energetic mix official audio',
      ];
    case 'lofi':
      return [
        safeArtist ? `${safeArtist} lofi official audio` : 'lofi chill beats instrumental',
        'chillhop ambient study focus instrumental',
      ];
    case 'foreign-other':
      return [
        safeArtist ? `${safeArtist} official audio` : 'indie acoustic official audio',
        safeArtist ? `${safeArtist} top songs` : 'world acoustic songs official audio',
      ];
    case 'en-pop':
    default:
      return [
        safeArtist ? `${safeArtist} english pop official audio` : 'the weeknd dua lipa bruno mars taylor swift official audio',
        mode === 'chill'
          ? 'billie eilish laufey clairo gracie abrams lana del rey official audio'
          : 'sabrina carpenter harry styles dua lipa bruno mars ed sheeran official audio',
      ];
  }
}

/**
 * Infinite Personalized Smart Auto-Radio / Queue Engine:
 * - Fetches 8-10 unique real tracks per batch strictly locked to the active track's
 *   language family, genre/sub-genre, mood, seasonal context, and chosen SmartQueueMode.
 * - Automatically blocks non-relevant foreign languages (India/Bollywood, Arabic, K-Pop, J-Pop,
 *   Mandopop, Thai, Vietnamese, Cyrillic, etc.) unless the seed itself belongs to that language.
 */
export async function fetchAutoRadioTracks(
  seedTrack: Track,
  excludeTrackIds: string[],
  regionCode: RegionCode = 'ID',
  excludeTitles: string[] = [],
  options?: SmartQueuePersonalizationOptions
): Promise<Track[]> {
  const mode: SmartQueueMode = options?.mode || 'strict';
  const targetCount = Math.max(8, Math.min(12, options?.targetCount ?? 10));
  const psych = analyzeTrackPsychology(seedTrack);
  const [queryA, queryB] = buildSmartRadioQueries(psych.cleanArtist, psych.vibeProfile, mode);
  const corpusSeeds = buildPersonalizedCorpusSeeds(seedTrack, options, 6);
  const allowUnofficial = psych.vibeProfile === 'dj-jawa' || psych.vibeProfile === 'dj-remix';
  const regionParam = resolveRegionForVibe(psych.vibeProfile, regionCode);

  // Merge last-30 history exclusions into excludeIds & excludeTitles
  const mergedExcludeIds = Array.from(
    new Set([
      ...excludeTrackIds,
      ...(options?.recentTracks?.slice(0, 30).map((t) => t.id) ?? []),
    ])
  );
  const mergedExcludeTitles = Array.from(
    new Set([
      ...excludeTitles,
      ...(options?.recentTracks?.slice(0, 30).map((t) => t.title) ?? []),
    ])
  );

  const primaryQueries = [queryA, queryB, ...corpusSeeds.slice(0, 4)];
  const pass1Results = await Promise.allSettled(
    primaryQueries.map((q, idx) =>
      searchAllSources(q, {
        limit: idx < 2 ? 14 : 4,
        regionCode: regionParam,
        expandUnofficial: allowUnofficial,
        excludeArchive: true,
      })
    )
  );

  const pool: Track[] = [];
  for (const res of pass1Results) {
    if (res.status === 'fulfilled' && res.value.tracks.length > 0) {
      pool.push(...res.value.tracks);
    }
  }

  let ranked = rankSmartQueueCandidates(
    seedTrack,
    pool,
    mergedExcludeIds,
    mergedExcludeTitles,
    targetCount,
    mode
  );

  // If strict pass yielded fewer than 8 real tracks, hydrate with more concrete vibe-locked corpus seeds
  if (ranked.length < 8 && corpusSeeds.length > 4) {
    const pass2Queries = [
      ...corpusSeeds.slice(4),
      ...buildPersonalizedCorpusSeeds(
        seedTrack,
        { ...options, batchOffset: (options?.batchOffset ?? 0) + 2 },
        4
      ),
    ];
    const pass2Results = await Promise.allSettled(
      pass2Queries.map((q) =>
        searchAllSources(q, {
          limit: 4,
          regionCode: regionParam,
          expandUnofficial: allowUnofficial,
          excludeArchive: true,
        })
      )
    );
    for (const res of pass2Results) {
      if (res.status === 'fulfilled' && res.value.tracks.length > 0) {
        pool.push(...res.value.tracks);
      }
    }

    ranked = rankSmartQueueCandidates(
      seedTrack,
      pool,
      mergedExcludeIds,
      mergedExcludeTitles,
      targetCount,
      mode
    );
  }

  // Final safety backfill from the already-fetched pool — STILL strictly enforcing
  // hard foreign-language lock, mode compatibility, 90s–360s duration cap, and deduplication!
  if (ranked.length < 8 && pool.length > 0) {
    const usedIds = new Set<string>([seedTrack.id, ...mergedExcludeIds, ...ranked.map((t) => t.id)]);
    const usedTitles = new Set<string>(
      [
        extractCoreSongTitleKey(seedTrack.title, seedTrack.artist),
        ...mergedExcludeTitles.map((t) => extractCoreSongTitleKey(t, '')),
        ...ranked.map((t) => extractCoreSongTitleKey(t.title, t.artist)),
      ].filter((k) => k.length >= 4)
    );
    const extras = pool
      .filter((cand) => {
        if (!cand || usedIds.has(cand.id)) return false;
        if (isCompilationOrSpamTrack(cand)) return false;
        if (!isAutoQueueDurationValid(cand)) return false;
        if (!isSmartQueueCandidateCompatible(seedTrack, cand, mode)) return false;
        if (isSameSongDuplicate(seedTrack.title, cand.title)) return false;
        const key = extractCoreSongTitleKey(cand.title, cand.artist);
        if (hasCoreSongMatch(key, usedTitles)) return false;
        return true;
      })
      .map((cand) => ({
        track: cand,
        score: scoreSmartQueueCandidate(seedTrack, cand, options),
      }))
      .sort((a, b) => b.score - a.score);

    for (const entry of extras) {
      if (ranked.length >= targetCount) break;
      const key = extractCoreSongTitleKey(entry.track.title, entry.track.artist);
      if (usedIds.has(entry.track.id) || hasCoreSongMatch(key, usedTitles)) continue;
      usedIds.add(entry.track.id);
      if (key.length >= 4) usedTitles.add(key);
      ranked.push(entry.track);
    }
  }

  return ranked.slice(0, targetCount);
}

/**
 * Imports a public YouTube or Spotify playlist link via /api/import-playlist (I6, I8).
 * Reports honest `fetchedCount` vs `totalAvailable` and converts Spotify metadata into
 * instant lazy tracks (resolved on demand or via "Siapkan semua").
 */
export async function importPublicPlaylist(url: string): Promise<{
  name: string;
  description: string;
  tracks: Track[];
  totalAvailable: number;
  fetchedCount: number;
  truncated: boolean;
  sourceNote?: string;
  originLabel: string;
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
    rawEntries?: Array<{
      title: string;
      artist: string;
      durationSec?: number;
      externalUri?: string;
      artworkUrl?: string;
    }>;
    coverUrl?: string;
    totalAvailable?: number;
    fetchedCount?: number;
    truncated?: boolean;
    sourceNote?: string;
    error?: string;
  };

  const hasTracks = Array.isArray(data.tracks) && data.tracks.length > 0;
  const hasRawEntries = Array.isArray(data.rawEntries) && data.rawEntries.length > 0;

  if (!res.ok || (!hasTracks && !hasRawEntries)) {
    throw new Error(data.error || 'Gagal mengimpor tautan playlist.');
  }

  const isSpotifyLink = /spotify\.com/i.test(url);
  const originLabel = isSpotifyLink
    ? 'Diimpor dari Spotify (tautan publik)'
    : 'Diimpor dari YouTube (tautan publik)';

  let finalTracks: Track[] = [];
  if (hasTracks) {
    finalTracks = data.tracks!.map((t) => ({
      ...t,
      dominantColor: t.dominantColor || getTrackFallbackColor(t.id),
      importMeta: t.importMeta || {
        status: 'ready',
        originLabel,
        matchedBy: 'direct',
      },
    }));
  } else if (hasRawEntries) {
    const { buildLazyPlaylistTracks } = await import('./importers/matcher');
    finalTracks = buildLazyPlaylistTracks(
      data.rawEntries!.map((e, idx) => ({
        title: e.title,
        artist: e.artist || 'Unknown Artist',
        durationSec: e.durationSec,
        externalUri: e.externalUri,
        artworkUrl: e.artworkUrl || data.coverUrl,
        sourceIndex: idx,
      })),
      originLabel
    ).map((t) => ({
      ...t,
      dominantColor: t.dominantColor || getTrackFallbackColor(t.id),
    }));
  }

  const fetchedCount = data.fetchedCount ?? finalTracks.length;
  const totalAvailable = Math.max(data.totalAvailable ?? fetchedCount, fetchedCount);

  return {
    name: data.name || 'Playlist Impor',
    description: data.description || originLabel,
    tracks: finalTracks,
    totalAvailable,
    fetchedCount,
    truncated: Boolean(data.truncated || totalAvailable > fetchedCount),
    sourceNote: data.sourceNote,
    originLabel,
  };
}

/**
 * Fetches synchronized lyrics from IndexedDB (offline-first!), 30-min cache,
 * or 3-Layer Smart LRCLIB Cascade (exact -> title+artist search -> title-only channel rescue).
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

  const cacheKey = `lyrics_v5:${track.id}`;
  const cached = getCachedApiResponse<LyricsData>(cacheKey);
  if (cached && (cached.data.synced.length > 0 || cached.data.plain || cached.data.instrumental)) {
    return cached.data;
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: [], plain: null };
  }

  try {
    const result = await fetchLyricsCascade(track);
    if (result.synced.length > 0 || result.plain || result.instrumental) {
      setCachedApiResponse(cacheKey, result);
    }
    return result;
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
  cacheMode: 'full-audio' | 'metadata-only';
  artworkBlob: Blob | null;
  syncedLyricsRaw: string | null;
  plainLyrics: string | null;
}> {
  if (track.source === 'studio') {
    onProgress(40);
    await new Promise((r) => setTimeout(r, 60));
    const audioBlob = synthesizeStudioTrackBlob(track.id);
    onProgress(100);
    return {
      audioBlob,
      cacheMode: 'full-audio',
      artworkBlob: null,
      syncedLyricsRaw: null,
      plainLyrics: null,
    };
  }

  const effQuality = resolveEffectiveQuality(quality);

  // Android Native path: download directly via OkHttp + NewPipeExtractor to filesDir/offline/ (zero CORS / Failed to fetch)
  if (
    isNativeAndroidPlayerAvailable() &&
    (Boolean(track.videoId) || (Boolean(track.streamUrl) && /^https?:\/\//i.test(track.streamUrl || '')))
  ) {
    try {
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
        cacheMode: 'full-audio',
        artworkBlob: null,
        syncedLyricsRaw: lyricsData.syncedRaw || null,
        plainLyrics: lyricsData.plain || null,
      };
    } catch (nativeErr) {
      const msg = nativeErr instanceof Error ? nativeErr.message : String(nativeErr || '');
      if (!/not implemented on web|unavailable/i.test(msg)) {
        throw nativeErr;
      }
      // Graceful fallback to Web IndexedDB download path when running on web
    }
  }

  // Web/PWA multi-mirror rotation + graceful metadata & lyrics fallback (never fails on CORS/429)
  const audioResult = await downloadAudioWithMirrorRotation(track, effQuality, onProgress, signal);
  const audioBlob = audioResult.audioBlob;
  if (audioBlob.size > 0) {
    dataTracker.addOfflineDownloadBytes(audioBlob.size);
  }

  const artUrl = track.artworkHdUrl || track.artworkUrl;
  const artPromise: Promise<Blob | null> =
    !skipArtwork && artUrl
      ? fetch(mediaProxyUrl(artUrl), { signal })
          .then(async (r) => {
            if (!r.ok) return null;
            const b = await r.blob();
            if (b.size < 450_000) {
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
    cacheMode: audioResult.cacheMode,
    artworkBlob,
    syncedLyricsRaw: lyricsData.syncedRaw || null,
    plainLyrics: lyricsData.plain || null,
  };
}

export { findAlternateVersions, prefetchResolve };
