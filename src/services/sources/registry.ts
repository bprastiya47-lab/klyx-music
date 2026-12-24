import { BRAND } from '../../brand/brand';
import { apiUrl, isStandaloneNativeApk, mediaProxyUrl } from '../../lib/api';
import type { StreamQuality } from '../../lib/proxySecurity';
import type { SearchFilterMode, Track } from '../../types/music';
import {
  getRankedInvidiousInstances,
  getRankedPipedInstances,
  isGeoBlockError,
  triggerInstanceDiscovery,
} from './instanceHealth';
import {
  buildFallbackQueryVariations,
  buildUnofficialQueryVariants,
  dedupeAndMergeTracks,
  filterTracksByMode,
} from './normalize';
import { archiveProvider } from './providers/archive';
import { audiusProvider } from './providers/audius';
import { invidiousProvider } from './providers/invidious';
import { nativeAndroidCatalogProvider } from './providers/nativeAndroidCatalog';
import { pipedProvider } from './providers/piped';
import { metadataEnrichmentProvider, serverCatalogProvider } from './providers/serverCatalog';
import { spotifyCatalogProvider } from './providers/spotify';
import {
  buildResolveCacheKey,
  coalesceResolve,
  getCachedResolvedStream,
  getNegativeResolveFailure,
  markTrackResolveFailed,
  setCachedResolvedStream,
} from './resolveCache';
import { buildCleanFullStreamQuery, isTrackPreviewOnly } from '../../player/previewStreamGuard';
import { fetchJsonWithTimeout, isInIframePreview, withTimeout } from './timeout';
import type {
  ResolvedStream,
  SearchOpts,
  SourceDiagnosticItem,
  SourceHealthStatus,
  SourceProvider,
} from './types';

export type SearchResultCategory =
  | 'all'
  | 'song'
  | 'artist'
  | 'album'
  | 'playlist'
  | 'podcast'
  | 'radio';

/**
 * Filters deduplicated multi-source search results by content category
 * (Lagu, Artis, Album, Playlist, Podcast, Radio) cleanly on the client.
 */
export function filterTracksByResultCategory(
  tracks: readonly Track[],
  category: SearchResultCategory,
  query = ''
): Track[] {
  if (!category || category === 'all') return [...tracks];
  const normQ = query.trim().toLowerCase();

  switch (category) {
    case 'song':
      return tracks.filter((t) => {
        const hay = `${t.title} ${t.genre || ''}`.toLowerCase();
        return (
          !/\b(full album|podcast|episode\s*\d+|radio|live\s*stream|mixtape\s*playlist)\b/i.test(hay) &&
          (t.duration === 0 || t.duration <= 900)
        );
      });
    case 'artist':
      return tracks.filter((t) => {
        if (!normQ) return Boolean(t.artist && t.artist !== 'Unknown Artist');
        return t.artist.toLowerCase().includes(normQ);
      });
    case 'album':
      return tracks.filter(
        (t) =>
          Boolean(t.album && t.album.trim().length > 0) ||
          /\b(full album|album|ep)\b/i.test(t.title)
      );
    case 'playlist':
      return tracks.filter(
        (t) =>
          /\b(playlist|mix|compilation|best of|top hits|nonstop|medley)\b/i.test(
            `${t.title} ${t.genre || ''}`
          ) || t.duration >= 1200
      );
    case 'podcast':
      return tracks.filter((t) => {
        const hay = `${t.title} ${t.genre || ''} ${t.providerId || ''}`;
        if (/\b(podcast|episode|eps\.?|talk\s*show|obrolan|interview|wawancara)\b/i.test(hay)) {
          return true;
        }
        return (
          t.duration >= 1500 &&
          !/\b(compilation|nonstop|best of|medley|full album|mix|playlist|top hits)\b/i.test(hay)
        );
      });
    case 'radio':
      return tracks.filter((t) =>
        /\b(radio|fm\b|am\b|live\s*stream|siaran|somafm|rri)\b/i.test(
          `${t.title} ${t.artist} ${t.genre || ''} ${t.providerId || ''}`
        )
      );
    default:
      return [...tracks];
  }
}

export { isGeoBlockError as isGeoBlockedError };

export const PRIMARY_SEARCH_PROVIDERS: readonly SourceProvider[] = [
  spotifyCatalogProvider,
  serverCatalogProvider,
  invidiousProvider,
  pipedProvider,
  audiusProvider,
];

export const REGIONAL_REMIX_SEARCH_PROVIDERS: readonly SourceProvider[] = [
  serverCatalogProvider,
  invidiousProvider,
  pipedProvider,
  audiusProvider,
  spotifyCatalogProvider,
];

export const STANDALONE_APK_SEARCH_PROVIDERS: readonly SourceProvider[] = [
  nativeAndroidCatalogProvider,
  invidiousProvider,
  pipedProvider,
  audiusProvider,
  serverCatalogProvider,
];

const REGIONAL_OR_REMIX_QUERY_RE =
  /\b(dj\b|koplo|dangdut|remix|jedag\s*jedug|slowed|reverb|sped\s*up|nightcore|campursari|sunda|jawa|bajidor|musik\s*timur|cover|akustik|acoustic|kar\s*na\s*su\s*sayang|bale\s*pulang|pica\s*pica|runtah|stasiun\s*balapan|happy\s*asmara|denny\s*caknan|gilga\s*sahid|guyon\s*waton|niken\s*salindry|masdddho|didi\s*kempot|ndarboy|doel\s*sumbang|darso|yayan\s*jatnika|toton\s*caribo|justy\s*aldrin|fresly\s*nikijuluw|juan\s*reza)\b/i;

/**
 * Routes `dj-remix-tiktok`, `dangdut-koplo-dj`, `musik-timur`, `jawa-sunda`, and `cover-unofficial`
 * queries to prioritize high-coverage regional/remix providers before strict studio catalogs.
 * In Standalone Android APK mode, puts on-device NewPipeExtractor first and cloud server last.
 */
export function selectOrderedSearchProviders(
  rawQuery: string,
  opts: Pick<SearchOpts, 'mode'> & { standaloneApk?: boolean } = {}
): readonly SourceProvider[] {
  if (opts.standaloneApk ?? isStandaloneNativeApk()) {
    return STANDALONE_APK_SEARCH_PROVIDERS;
  }
  if (
    opts.mode === 'remix' ||
    opts.mode === 'cover' ||
    opts.mode === 'acoustic' ||
    REGIONAL_OR_REMIX_QUERY_RE.test(rawQuery || '')
  ) {
    return REGIONAL_REMIX_SEARCH_PROVIDERS;
  }
  return PRIMARY_SEARCH_PROVIDERS;
}

export interface MultiSourceSearchOutcome {
  tracks: Track[];
  nextPageToken?: string;
  providersSucceeded: string[];
  allFailed: boolean;
}

/**
 * Parallel multi-source progressive search:
 * Fires browser-direct (Invidious, Piped, Audius, Archive) AND server catalog simultaneously.
 * Emits progressive deduplicated results via `onPartialResults` as each provider responds.
 * Optionally expands unofficial variants (cover, remix, live, lyrics) at low priority.
 */
export async function searchAllSources(
  rawQuery: string,
  opts: SearchOpts & { category?: SearchResultCategory } = {},
  onPartialResults?: (tracks: Track[], providerId: string) => void
): Promise<MultiSourceSearchOutcome> {
  const clean = rawQuery.trim();
  if (!clean) {
    return { tracks: [], providersSucceeded: [], allFailed: false };
  }

  triggerInstanceDiscovery();

  const mode: SearchFilterMode = opts.mode || 'all';
  const category: SearchResultCategory = opts.category || 'all';
  const limit = opts.limit || 24;
  const collectedByProvider: Track[][] = [];
  const providersSucceeded: string[] = [];
  let nextPageToken: string | undefined;

  const applyFilters = (lists: Track[][]): Track[] => {
    const deduped = dedupeAndMergeTracks(lists);
    const byMode = filterTracksByMode(deduped, mode);
    return filterTracksByResultCategory(byMode, category, clean);
  };

  const emitProgress = (providerId: string) => {
    if (!onPartialResults || opts.signal?.aborted) return;
    const merged = applyFilters(collectedByProvider);
    if (merged.length > 0) {
      onPartialResults(merged.slice(0, limit), providerId);
    }
  };

  // Build primary query tasks (ordered by query type: regional/remix vs studio catalog)
  const orderedProviders = selectOrderedSearchProviders(clean, opts);
  const primaryTasks: Promise<void>[] = orderedProviders.map(async (provider) => {
    try {
      const res = await withTimeout(
        provider.search(clean, { ...opts, limit: Math.min(20, limit) }),
        5200,
        provider.id
      );
      if (opts.signal?.aborted) return;
      if (res.nextPageToken && !nextPageToken) {
        nextPageToken = res.nextPageToken;
      }
      if (res.tracks.length > 0) {
        collectedByProvider.push(res.tracks);
        providersSucceeded.push(res.providerId || provider.id);
        emitProgress(res.providerId || provider.id);
      }
    } catch {
      // Individual provider failure is non-fatal
    }
  });

  // Low-priority metadata enrichment (Deezer/iTunes for crisp cover art & last-resort 30s preview).
  // Skipped on Standalone Android APK so search remains decoupled from the cloud web server.
  if (!isStandaloneNativeApk()) {
    primaryTasks.push(
      (async () => {
        try {
          const res = await withTimeout(
            metadataEnrichmentProvider.search(clean, { ...opts, limit: 8 }),
            4200,
            'metadata-catalog'
          );
          if (opts.signal?.aborted) return;
          if (res.tracks.length > 0) {
            collectedByProvider.push(res.tracks);
            providersSucceeded.push('metadata');
            emitProgress('metadata');
          }
        } catch {
          // Non-fatal
        }
      })()
    );
  }

  // Unofficial query expansion (covers, remixes, live, lyrics) when enabled
  if (opts.expandUnofficial !== false && !opts.pageToken) {
    const variants = buildUnofficialQueryVariants(clean, mode);
    for (const variantQuery of variants.slice(0, 2)) {
      primaryTasks.push(
        (async () => {
          try {
            const [invRes, pipedRes] = await Promise.allSettled([
              withTimeout(invidiousProvider.search(variantQuery, { ...opts, limit: 6 }), 3500, 'inv-var'),
              withTimeout(pipedProvider.search(variantQuery, { ...opts, limit: 6 }), 3500, 'piped-var'),
            ]);
            if (opts.signal?.aborted) return;
            let added = false;
            if (invRes.status === 'fulfilled' && invRes.value.tracks.length > 0) {
              collectedByProvider.push(invRes.value.tracks);
              added = true;
            }
            if (pipedRes.status === 'fulfilled' && pipedRes.value.tracks.length > 0) {
              collectedByProvider.push(pipedRes.value.tracks);
              added = true;
            }
            if (added) emitProgress('unofficial-expansion');
          } catch {
            // Non-fatal
          }
        })()
      );
    }
  }

  await Promise.allSettled(primaryTasks);

  let mergedTracks = applyFilters(collectedByProvider);

  // Use Internet Archive strictly as a fallback when primary music providers return fewer than 4 tracks
  if (!opts.excludeArchive && !opts.signal?.aborted && mergedTracks.length < 4) {
    try {
      const arcRes = await withTimeout(
        archiveProvider.search(clean, { ...opts, limit: Math.min(6, limit) }),
        3500,
        'archive-fallback'
      );
      if (!opts.signal?.aborted && arcRes.tracks.length > 0) {
        collectedByProvider.push(arcRes.tracks);
        providersSucceeded.push(arcRes.providerId || archiveProvider.id);
        mergedTracks = applyFilters(collectedByProvider);
      }
    } catch {
      // Non-fatal
    }
  }

  const finalTracks = mergedTracks.slice(0, limit);
  return {
    tracks: finalTracks,
    nextPageToken,
    providersSucceeded: Array.from(new Set(providersSucceeded)),
    allFailed: providersSucceeded.length === 0 && finalTracks.length === 0,
  };
}

/**
 * Races all direct audio resolvers in parallel with `Promise.any` (3s each, 6s total race)
 * wrapped in singleflight coalescing so duplicate concurrent resolve calls share 1 network race.
 */
export async function resolveBestStream(
  track: Track,
  quality: StreamQuality = 'normal',
  signal?: AbortSignal,
  timeoutBudget?: { providerMs?: number; raceMs?: number }
): Promise<ResolvedStream> {
  const key = buildResolveCacheKey(track.id, quality);
  return coalesceResolve(key, () => resolveBestStreamInternal(track, quality, signal, timeoutBudget));
}

async function resolveBestStreamInternal(
  track: Track,
  quality: StreamQuality = 'normal',
  signal?: AbortSignal,
  timeoutBudget?: { providerMs?: number; raceMs?: number }
): Promise<ResolvedStream> {
  // 0. Check 20-minute resolve cache first (instant 0ms!)
  const cached = await getCachedResolvedStream(track.id, quality);
  if (cached) {
    return cached;
  }

  // 1. Direct MP3 sources (Audius, Jamendo, or preview-only Deezer/iTunes)
  if ((track.source === 'audius' || track.source === 'jamendo') && track.streamUrl) {
    const resolved: ResolvedStream = {
      engine: 'html-audio',
      playableUrl: mediaProxyUrl(track.streamUrl),
      directBrowserUrl: track.streamUrl,
      providerId: track.source,
      providerLabel: track.source === 'jamendo' ? 'Jamendo Full MP3' : 'Audius Full MP3',
      resolvedDuration: track.duration,
    };
    void setCachedResolvedStream(track.id, quality, resolved);
    return resolved;
  }

  if (track.source === 'archive') {
    const arc = await withTimeout(
      archiveProvider.resolve!(track, quality, signal),
      3800,
      'archive-resolve'
    ).catch(() => null);
    if (arc) {
      void setCachedResolvedStream(track.id, quality, arc);
      return arc;
    }
  }

  // 1b. Spotify catalog track without pre-attached playable videoId/streamUrl:
  // Match full-length audio across KLYX playback providers while preserving Spotify metadata & cover art!
  if (track.source === 'spotify' && !track.videoId && !track.streamUrl) {
    const cleanQuery = `${track.title} ${track.artist} official audio`.trim();
    const audioProviders: SourceProvider[] = [
      serverCatalogProvider,
      invidiousProvider,
      pipedProvider,
      audiusProvider,
    ];
    const settled = await Promise.allSettled(
      audioProviders.map((prov) =>
        withTimeout(
          prov.search(cleanQuery, { limit: 6, mode: 'official', expandUnofficial: false, excludeArchive: true, signal }),
          3800,
          `sp-audio-${prov.id}`
        )
      )
    );
    const candidates: Track[] = [];
    for (const s of settled) {
      if (s.status === 'fulfilled' && s.value.tracks.length > 0) {
        candidates.push(...s.value.tracks);
      }
    }
    const mergedPlayable = dedupeAndMergeTracks([candidates]).filter(
      (t) =>
        t.source !== 'spotify' &&
        t.source !== 'archive' &&
        !t.isPreviewOnly &&
        (Boolean(t.videoId) || Boolean(t.streamUrl))
    );
    if (mergedPlayable.length > 0) {
      // Prefer Official Audio / Lyric Video / Topic channels over cinematic Music Videos
      // with long dialogue intros, combined with closest duration match to official track length.
      const targetDur = track.duration || 180;
      const scoreAudioPref = (t: Track): number => {
        const hay = `${t.title} ${t.artist} ${t.channelName || ''}`;
        let bonus = 0;
        if (/\b(official\s+audio|audio\s+only|lyric\s+video|official\s+lyric|-\s*topic)\b/i.test(hay)) {
          bonus += 35;
        }
        if (/\b(official\s+(?:music\s+)?video|music\s+video|m\/v|mv)\b/i.test(hay)) {
          bonus -= 25;
        }
        const durPenalty = Math.abs((t.duration || targetDur) - targetDur);
        return bonus - durPenalty;
      };
      mergedPlayable.sort((a, b) => scoreAudioPref(b) - scoreAudioPref(a));
      const bestMatch = mergedPlayable[0];
      const resolved = await resolveBestStream(bestMatch, quality, signal, timeoutBudget);
      void setCachedResolvedStream(track.id, quality, resolved);
      return resolved;
    }
  }

  // If track is a metadata preview (Deezer/iTunes from Artist Profile or Album view),
  // ALWAYS resolve full-length audio first using a clean "<trackTitle> <realArtistName>" query!
  if (isTrackPreviewOnly(track)) {
    const cleanBaseQuery = buildCleanFullStreamQuery(track.title, track.artist, track.album);
    const searchQuery = `${cleanBaseQuery} official audio`.trim();
    const fullProviders: SourceProvider[] = [
      serverCatalogProvider,
      invidiousProvider,
      pipedProvider,
      audiusProvider,
    ];
    const searchBudgetMs = Math.min(3400, Math.max(2400, timeoutBudget?.providerMs ?? 3000));

    // Staggered parallel race across full-length providers (skipping slow metadata/archive)
    const settled = await Promise.allSettled(
      fullProviders.map(async (prov, idx) => {
        if (idx > 1) {
          await new Promise((r) => setTimeout(r, idx * 140));
        }
        if (signal?.aborted) return { tracks: [] as Track[], providerId: prov.id };
        return withTimeout(
          prov.search(searchQuery, {
            limit: 6,
            expandUnofficial: false,
            excludeArchive: true,
            signal,
          }),
          searchBudgetMs,
          `upgrade-${prov.id}`
        );
      })
    );

    const candidateLists: Track[][] = [];
    for (const s of settled) {
      if (s.status === 'fulfilled' && s.value.tracks.length > 0) {
        candidateLists.push(s.value.tracks);
      }
    }

    const playableUpgrades = dedupeAndMergeTracks(candidateLists).filter(
      (t) =>
        !isTrackPreviewOnly(t) &&
        t.source !== 'archive' &&
        (Boolean(t.videoId) || Boolean(t.streamUrl))
    );

    const targetDur = track.duration > 45 ? track.duration : 200;
    playableUpgrades.sort((a, b) => {
      const score = (item: Track): number => {
        const hay = `${item.title} ${item.artist} ${item.channelName || ''}`;
        let pts = 0;
        if (/\b(official\s+audio|audio\s+only|lyric\s+video|official\s+lyric|-\s*topic)\b/i.test(hay)) {
          pts += 40;
        }
        if (/\b(official\s+(?:music\s+)?video|music\s+video|m\/v|mv)\b/i.test(hay)) {
          pts -= 20;
        }
        if (/\b(shorts?|teaser|trailer|preview|snippet|30\s*sec)\b/i.test(hay)) {
          pts -= 80;
        }
        if (item.duration > 0 && item.duration < 45) {
          pts -= 90;
        }
        const durDiff = Math.abs((item.duration || targetDur) - targetDur);
        return pts - Math.min(60, durDiff * 0.4);
      };
      return score(b) - score(a);
    });

    const fullMatch = playableUpgrades[0];
    if (fullMatch) {
      const resolvedFull = await resolveBestStream(fullMatch, quality, signal, timeoutBudget);
      // Cache resolved full-length stream under the original Deezer/iTunes track.id for <150ms replay!
      if (!resolvedFull.isPreviewOnly) {
        void setCachedResolvedStream(track.id, quality, resolvedFull);
      }
      return resolvedFull;
    }

    // Absolute last-resort fallback: 30s preview ONLY when all full-length sources fail
    if (track.streamUrl) {
      return {
        engine: 'html-audio',
        playableUrl: mediaProxyUrl(track.streamUrl),
        directBrowserUrl: track.streamUrl,
        providerId: track.source,
        providerLabel: track.source === 'deezer' ? 'Preview 30s (Deezer)' : 'Preview 30s (iTunes)',
        resolvedDuration: 30,
        isPreviewOnly: true,
      };
    }
  }

  // 2. Race direct audio resolvers in parallel using Promise.any (scaled from user timeout budget)
  triggerInstanceDiscovery();
  const inPreview = isInIframePreview();
  const providerTimeoutMs = Math.max(2500, timeoutBudget?.providerMs ?? 3200);
  const raceTimeoutMs = Math.max(4500, timeoutBudget?.raceMs ?? 6000);

  const racePromises: Promise<ResolvedStream>[] = [];

  if (track.videoId) {
    // Browser-direct Piped (residential IP -> fastest & bypasses server datacenter blocks!)
    racePromises.push(
      withTimeout(pipedProvider.resolve!(track, quality, signal), providerTimeoutMs, 'piped-browser').then((res) => {
        if (!res) throw new Error('piped-browser-empty');
        return res;
      })
    );

    // Browser-direct Invidious
    racePromises.push(
      withTimeout(invidiousProvider.resolve!(track, quality, signal), providerTimeoutMs, 'invidious-browser').then((res) => {
        if (!res) throw new Error('invidious-browser-empty');
        return res;
      })
    );

    // Server resolver (strictly last-resort headstart delay in standalone APK or preview iframe)
    const standaloneApk = isStandaloneNativeApk();
    racePromises.push(
      (async () => {
        if (standaloneApk) {
          await new Promise((r) => setTimeout(r, 1400));
        } else if (inPreview) {
          await new Promise((r) => setTimeout(r, 250));
        }
        const res = await withTimeout(
          serverCatalogProvider.resolve!(track, quality, signal),
          Math.round(providerTimeoutMs * 1.1),
          'server-resolve'
        );
        if (!res) throw new Error('server-resolve-empty');
        return res;
      })()
    );
  }

  try {
    const winner = await withTimeout(Promise.any(racePromises), raceTimeoutMs, 'stream-race');
    void setCachedResolvedStream(track.id, quality, winner);
    return winner;
  } catch {
    // Direct video audio resolvers failed — try cross-source Audius exact title match
    try {
      const audiusFallback = await withTimeout(
        audiusProvider.resolve!(track, quality, signal),
        Math.min(5000, providerTimeoutMs),
        'audius-fallback'
      );
      if (audiusFallback) {
        void setCachedResolvedStream(track.id, quality, audiusFallback);
        return audiusFallback;
      }
    } catch {
      // Continue to guaranteed YouTube IFrame
    }
  }

  // 3. Guaranteed Full-Length Playback via policy-compliant YouTube IFrame ("Mode Video")
  if (track.videoId) {
    return {
      engine: 'youtube-iframe',
      videoId: track.videoId,
      providerId: 'youtube-iframe',
      providerLabel: 'YouTube Mode Video',
      resolvedDuration: track.duration,
    };
  }

  throw new Error('Sumber audio penuh tidak ditemukan untuk trek ini.');
}

// --- Speculative Prefetch Queue (max 2 concurrent, abortable) ---

const activePrefetches = new Map<string, AbortController>();
const prefetchQueue: Array<{ track: Track; quality: StreamQuality }> = [];
const MAX_CONCURRENT_PREFETCH = 2;

function pumpPrefetchQueue(): void {
  while (activePrefetches.size < MAX_CONCURRENT_PREFETCH && prefetchQueue.length > 0) {
    const next = prefetchQueue.shift();
    if (!next) break;
    if (activePrefetches.has(next.track.id)) continue;

    const controller = new AbortController();
    activePrefetches.set(next.track.id, controller);

    void resolveBestStream(next.track, next.quality, controller.signal, {
      providerMs: 2800,
      raceMs: 4500,
    })
      .catch(() => {
        // Silent prefetch failure
      })
      .finally(() => {
        activePrefetches.delete(next.track.id);
        pumpPrefetchQueue();
      });
  }
}

export function prefetchResolve(
  track: Track,
  quality: StreamQuality = 'normal',
  extraDataSaver = false
): void {
  if (!track || track.source === 'studio') return;
  if (extraDataSaver) return;
  if (activePrefetches.has(track.id)) return;
  if (prefetchQueue.some((item) => item.track.id === track.id)) return;

  if (activePrefetches.size >= MAX_CONCURRENT_PREFETCH) {
    if (prefetchQueue.length < 4) {
      prefetchQueue.push({ track, quality });
    }
    return;
  }

  const controller = new AbortController();
  activePrefetches.set(track.id, controller);

  void resolveBestStream(track, quality, controller.signal, {
    providerMs: 2800,
    raceMs: 4500,
  })
    .catch(() => {
      // Silent prefetch failure
    })
    .finally(() => {
      activePrefetches.delete(track.id);
      pumpPrefetchQueue();
    });
}

/**
 * Prefetches the top N visible tracks (e.g. top 3 on Artist Profile or Playlist)
 * using a strict max-2 concurrency queue so clicks feel instant without flooding bandwidth.
 */
export function prefetchTopTracks(
  tracks: readonly Track[],
  quality: StreamQuality = 'normal',
  extraDataSaver = false,
  maxCount = 3
): void {
  if (extraDataSaver || !Array.isArray(tracks) || tracks.length === 0) return;
  for (const tr of tracks.slice(0, Math.max(1, Math.min(3, maxCount)))) {
    prefetchResolve(tr, quality, extraDataSaver);
  }
}

export function cancelPrefetch(trackId: string): void {
  const ctrl = activePrefetches.get(trackId);
  if (ctrl) {
    ctrl.abort();
    activePrefetches.delete(trackId);
  }
  const idx = prefetchQueue.findIndex((item) => item.track.id === trackId);
  if (idx >= 0) {
    prefetchQueue.splice(idx, 1);
  }
}

/**
 * Fetches autocomplete suggestions from /api/suggest with 2.5s timeout.
 */
export async function fetchSearchSuggestions(
  query: string,
  signal?: AbortSignal
): Promise<string[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];
  try {
    const data = await fetchJsonWithTimeout<{ suggestions?: string[] }>(
      apiUrl(`/api/suggest?q=${encodeURIComponent(clean)}`),
      2500,
      signal
    );
    return Array.isArray(data.suggestions) ? data.suggestions : [];
  } catch {
    return [];
  }
}

/**
 * Finds alternate versions of the same song ("Putar versi lain" button or automatic fallback).
 * Strictly skips all previously failed IDs/videoIds and expands with deterministic DJ/remix variations.
 */
export async function findAlternateVersions(
  track: Track,
  excludeVideoIds: string[] = [],
  signal?: AbortSignal
): Promise<Track[]> {
  const excluded = new Set([track.id, ...excludeVideoIds]);
  if (track.videoId) excluded.add(track.videoId);

  const cleanTitle = track.title
    .replace(/\s*[\(\[][^\)\]]*[\)\]]/g, '')
    .trim();
  const baseQuery = `${cleanTitle} ${track.artist}`.trim();
  const outcome = await searchAllSources(baseQuery, {
    limit: 12,
    expandUnofficial: true,
    signal,
  });

  const collected: Track[][] = [outcome.tracks];
  const initialFiltered = outcome.tracks.filter(
    (t) => !excluded.has(t.id) && (!t.videoId || !excluded.has(t.videoId)) && !t.isPreviewOnly
  );

  // If primary query yields fewer than 4 fresh candidates, expand via deterministic fallback variations
  if (initialFiltered.length < 4 && !signal?.aborted) {
    const variations = buildFallbackQueryVariations(cleanTitle || track.title).slice(0, 3);
    const extraOutcomes = await Promise.allSettled(
      variations.map((q) =>
        searchAllSources(q, {
          limit: 8,
          expandUnofficial: false,
          signal,
        })
      )
    );
    for (const res of extraOutcomes) {
      if (res.status === 'fulfilled' && res.value.tracks.length > 0) {
        collected.push(res.value.tracks);
      }
    }
  }

  return dedupeAndMergeTracks(collected).filter(
    (t) =>
      !excluded.has(t.id) &&
      (!t.videoId || !excluded.has(t.videoId)) &&
      !t.isPreviewOnly
  );
}

// =============================================================================
// MULTI-CANDIDATE FALLBACK & SANITIZED TRACK DIAGNOSTICS (TAKT v5 — R21, R22)
// =============================================================================

export const MAX_MULTI_CANDIDATE_ATTEMPTS = 8;

export interface TrackDiagnosticStep {
  candidateIndex: number;
  candidateId: string;
  title: string;
  provider: string;
  status: 'ok' | 'fail' | 'skipped-negative-cache' | 'skipped-excluded';
  reason: string;
  durationMs: number;
}

export interface TrackDiagnosticReport {
  query: string;
  primaryTrackId: string;
  createdAt: string;
  totalMs: number;
  succeeded: boolean;
  winningCandidateId: string | null;
  winningProvider: string | null;
  steps: TrackDiagnosticStep[];
}

function sanitizeDiagnosticText(input: string): string {
  return String(input || '')
    .replace(/(token|sig|signature|apikey|api_key|key|auth|access_token|refresh_token)=[^&\s]+/gi, '$1=[REDACTED]')
    .replace(/https?:\/\/[^\s]+/gi, '[URL_REDACTED]')
    .slice(0, 180);
}

export function formatSanitizedTrackDiagnostic(report: TrackDiagnosticReport): string {
  const lines = [
    `ReFourX Diagnostik Lagu`,
    `Waktu   : ${report.createdAt}`,
    `Kueri   : ${sanitizeDiagnosticText(report.query)}`,
    `Status  : ${report.succeeded ? `BERHASIL (${report.winningProvider || 'unknown'})` : 'GAGAL'} · ${report.totalMs} ms`,
    `Langkah :`,
  ];
  for (const s of report.steps) {
    lines.push(
      `  #${s.candidateIndex + 1} [${s.status.toUpperCase()}] ${sanitizeDiagnosticText(s.title)} (${s.provider}) — ${sanitizeDiagnosticText(s.reason)} (${s.durationMs} ms)`
    );
  }
  return lines.join('\n');
}

export interface MultiCandidateFallbackResult {
  track: Track | null;
  stream: ResolvedStream | null;
  diagnostic: TrackDiagnosticReport;
}

/**
 * Resolves a track across up to 8 candidates before giving up (R21).
 * - Respects per-ladder timeout budget (4–6s).
 * - Honors 60s negative cache per individual trackId without ever blocking sibling candidates.
 * - Produces a sanitized TrackDiagnosticReport suitable for UI display and copy-to-clipboard (R22).
 */
export async function resolveWithMultiCandidateFallback(
  candidates: Track[],
  opts: {
    query?: string;
    quality?: StreamQuality;
    excludeIds?: Iterable<string>;
    signal?: AbortSignal;
    perCandidateTimeoutMs?: number;
    maxCandidates?: number;
    resolver?: (track: Track, quality: StreamQuality, signal?: AbortSignal) => Promise<ResolvedStream>;
  } = {}
): Promise<MultiCandidateFallbackResult> {
  const startedAll = Date.now();
  const quality = opts.quality ?? 'normal';
  const maxTry = Math.max(1, Math.min(MAX_MULTI_CANDIDATE_ATTEMPTS, opts.maxCandidates ?? MAX_MULTI_CANDIDATE_ATTEMPTS));
  const perTimeoutMs = Math.max(4000, Math.min(6000, opts.perCandidateTimeoutMs ?? 5000));
  const excluded = new Set<string>(opts.excludeIds ?? []);
  const resolveFn = opts.resolver ?? ((tr, q, sig) => resolveBestStream(tr, q, sig, { providerMs: Math.min(3500, perTimeoutMs), raceMs: perTimeoutMs }));

  const steps: TrackDiagnosticStep[] = [];
  const primary = candidates[0];

  // Put non-negatively-cached candidates first so sibling candidates are never blocked by one failed ID
  const ordered = [...candidates].sort((a, b) => {
    const aNeg = getNegativeResolveFailure(a.id) ? 1 : 0;
    const bNeg = getNegativeResolveFailure(b.id) ? 1 : 0;
    return aNeg - bNeg;
  });

  let tried = 0;
  for (let i = 0; i < ordered.length && tried < maxTry; i++) {
    if (opts.signal?.aborted) break;
    const cand = ordered[i];
    if (excluded.has(cand.id) || (cand.videoId && excluded.has(cand.videoId))) {
      steps.push({
        candidateIndex: i,
        candidateId: cand.id,
        title: cand.title,
        provider: cand.providerId || cand.source,
        status: 'skipped-excluded',
        reason: 'Sudah dicoba di sesi ini',
        durationMs: 0,
      });
      continue;
    }

    const neg = getNegativeResolveFailure(cand.id);
    const hasUncachedRemaining = ordered
      .slice(i + 1)
      .some((x) => !excluded.has(x.id) && !getNegativeResolveFailure(x.id));
    if (neg && hasUncachedRemaining) {
      steps.push({
        candidateIndex: i,
        candidateId: cand.id,
        title: cand.title,
        provider: cand.providerId || cand.source,
        status: 'skipped-negative-cache',
        reason: `Cache gagal <=60d (${neg.reason})`,
        durationMs: 0,
      });
      continue;
    }

    tried += 1;
    const stepStart = Date.now();
    try {
      const stream = await withTimeout(
        resolveFn(cand, quality, opts.signal),
        perTimeoutMs,
        `cand-${cand.id}`
      );
      steps.push({
        candidateIndex: i,
        candidateId: cand.id,
        title: cand.title,
        provider: stream.providerId || cand.providerId || cand.source,
        status: 'ok',
        reason: stream.providerLabel || 'Resolved',
        durationMs: Date.now() - stepStart,
      });
      return {
        track: cand,
        stream,
        diagnostic: {
          query: opts.query || primary?.title || '',
          primaryTrackId: primary?.id || cand.id,
          createdAt: new Date().toISOString(),
          totalMs: Date.now() - startedAll,
          succeeded: true,
          winningCandidateId: cand.id,
          winningProvider: stream.providerId || cand.providerId || cand.source,
          steps,
        },
      };
    } catch (err) {
      const reason = sanitizeDiagnosticText(err instanceof Error ? err.message : String(err || 'UNKNOWN'));
      markTrackResolveFailed(cand.id, reason);
      excluded.add(cand.id);
      if (cand.videoId) excluded.add(cand.videoId);
      steps.push({
        candidateIndex: i,
        candidateId: cand.id,
        title: cand.title,
        provider: cand.providerId || cand.source,
        status: 'fail',
        reason,
        durationMs: Date.now() - stepStart,
      });
    }
  }

  return {
    track: null,
    stream: null,
    diagnostic: {
      query: opts.query || primary?.title || '',
      primaryTrackId: primary?.id || 'none',
      createdAt: new Date().toISOString(),
      totalMs: Date.now() - startedAll,
      succeeded: false,
      winningCandidateId: null,
      winningProvider: null,
      steps,
    },
  };
}

/**
 * Live diagnostics combining server `/api/health/sources` + direct browser probes.
 */
export async function fetchSourceDiagnostics(fresh = true): Promise<{
  checkedAt: number;
  items: SourceDiagnosticItem[];
}> {
  triggerInstanceDiscovery();

  async function probeBrowser(
    id: string,
    label: string,
    fn: () => Promise<boolean>,
    detail: string
  ): Promise<SourceDiagnosticItem> {
    const started = Date.now();
    try {
      const ok = await fn();
      return {
        id,
        label,
        scope: 'browser',
        status: ok ? 'ok' : 'down',
        latencyMs: Date.now() - started,
        detail,
      };
    } catch {
      return {
        id,
        label,
        scope: 'browser',
        status: 'down',
        latencyMs: Date.now() - started,
        detail,
      };
    }
  }

  const serverPromise = fetchJsonWithTimeout<{
    checkedAt?: number;
    sources?: Array<{
      id: string;
      label: string;
      status: SourceHealthStatus;
      latencyMs: number;
      detail?: string;
    }>;
  }>(apiUrl(`/api/health/sources${fresh ? '?fresh=1' : ''}`), 6500)
    .then((d) =>
      (d.sources || []).map<SourceDiagnosticItem>((s) => ({
        ...s,
        scope: 'server',
      }))
    )
    .catch((): SourceDiagnosticItem[] => [
      {
        id: 'server-api',
        label: `API Server ${BRAND.name}`,
        scope: 'server',
        status: 'down',
        latencyMs: 0,
        detail: 'Tidak dapat menghubungi server /api/health/sources',
      },
    ]);

  const pipedNode = getRankedPipedInstances()[0];
  const invNode = getRankedInvidiousInstances()[0];

  const [serverItems, browserPiped, browserInv, browserAudius, browserArchive] = await Promise.all([
    serverPromise,
    probeBrowser(
      'piped-browser',
      'Piped Langsung (Browser)',
      async () => {
        const res = await pipedProvider.search('music', { limit: 2 });
        return res.tracks.length > 0;
      },
      pipedNode ? `Node teratas: ${new URL(pipedNode).hostname}` : 'Node publik browser'
    ),
    probeBrowser(
      'invidious-browser',
      'Invidious Langsung (Browser)',
      async () => {
        const res = await invidiousProvider.search('music', { limit: 2 });
        return res.tracks.length > 0;
      },
      invNode ? `Node teratas: ${new URL(invNode).hostname}` : 'Node publik browser'
    ),
    probeBrowser(
      'audius-browser',
      'Audius Langsung (Browser)',
      async () => {
        const res = await audiusProvider.search('electronic', { limit: 2 });
        return res.tracks.length > 0;
      },
      'Jalur MP3 penuh independen'
    ),
    probeBrowser(
      'archive-browser',
      'Internet Archive (Browser)',
      async () => {
        const res = await archiveProvider.search('jazz', { limit: 2 });
        return res.tracks.length > 0;
      },
      'Rekaman publik & live domain terbuka'
    ),
  ]);

  return {
    checkedAt: Date.now(),
    items: [browserPiped, browserInv, browserAudius, browserArchive, ...serverItems],
  };
}
