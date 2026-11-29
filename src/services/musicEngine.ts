import { BUILTIN_STUDIO_TRACKS, synthesizeStudioTrackBlob } from '../audio/builtinCatalog';
import { getOfflineMeta } from '../db/offlineStore';
import { apiUrl, mediaProxyUrl } from '../lib/api';
import { selectAudioStreamByQuality, type StreamQuality } from '../lib/proxySecurity';
import {
  SEARCH_FILTER_OPTIONS,
  type HomeShelf,
  type LyricsData,
  type SearchFilterMode,
  type Track,
} from '../types/music';
import { getTrackFallbackColor, parseLrc } from '../utils/colorAndLyrics';
import {
  dataTracker,
  getCachedApiResponse,
  setCachedApiResponse,
} from '../utils/dataTracker';

// Client-side rotating Piped instances (runs on user's residential IP for extra stream resilience!)
const CLIENT_PIPED_NODES = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.tokhmi.xyz',
  'https://api.piped.projectsegfau.lt',
];

async function queryFullCatalogApi(
  query: string,
  mode: SearchFilterMode = 'all',
  limit = 12,
  signal?: AbortSignal
): Promise<Track[]> {
  try {
    const res = await fetch(
      apiUrl(
        `/api/catalog/search?q=${encodeURIComponent(query)}&mode=${encodeURIComponent(
          mode
        )}&limit=${limit}`
      ),
      { signal }
    );
    if (!res.ok) return [];
    const text = await res.text();
    dataTracker.addApiBytes(new Blob([text]).size);
    const parsed = JSON.parse(text) as { tracks?: Track[] };
    return (parsed.tracks || []).map((t) => ({
      ...t,
      dominantColor: t.dominantColor || getTrackFallbackColor(t.id),
    }));
  } catch (err) {
    if (signal?.aborted) throw err;
    return [];
  }
}

async function queryAudiusDirect(query: string, limit = 8, signal?: AbortSignal): Promise<Track[]> {
  try {
    const res = await fetch(
      `https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(
        query
      )}&limit=${limit}&app_name=TAKT_AUDIO_LOUNGE`,
      { signal }
    );
    if (!res.ok) return [];
    const text = await res.text();
    dataTracker.addApiBytes(new Blob([text]).size);
    const parsed = JSON.parse(text) as {
      data?: Array<{
        id?: string;
        title?: string;
        genre?: string;
        duration?: number;
        user?: { name?: string; handle?: string };
        artwork?: { '150x150'?: string; '480x480'?: string } | null;
      }>;
    };
    return (parsed.data || [])
      .filter((t) => t.id && t.title && (t.duration ?? 0) >= 60)
      .map((t) => {
        const id = `audius-${t.id}`;
        return {
          id,
          title: (t.title || 'Untitled').trim(),
          artist: (t.user?.name || t.user?.handle || 'Audius Artist').trim(),
          genre: t.genre || 'Audius Full',
          duration: t.duration || 180,
          artworkUrl: t.artwork?.['150x150'] || t.artwork?.['480x480'] || null,
          artworkHdUrl: t.artwork?.['480x480'] || t.artwork?.['150x150'] || null,
          streamUrl: `https://api.audius.co/v1/tracks/${encodeURIComponent(
            t.id!
          )}/stream?app_name=TAKT_AUDIO_LOUNGE`,
          source: 'audius' as const,
          dominantColor: getTrackFallbackColor(id),
        };
      });
  } catch (err) {
    if (signal?.aborted) throw err;
    return [];
  }
}

function dedupeTracks(list: Track[]): Track[] {
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const t of list) {
    const sig = t.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 26);
    if (seen.has(t.id) || (sig && seen.has(sig))) continue;
    seen.add(t.id);
    if (sig) seen.add(sig);
    out.push(t);
  }
  return out;
}

/**
 * Loads curated 100% Globally Neutral Full-Length Home Shelves (3-60+ min tracks):
 * 1. Global Charts
 * 2. Electronic & Club
 * 3. Indie, Acoustic & Live
 * 4. Slowed, Ambient & Deep Focus
 */
export async function fetchHomeShelves(forceRefresh = false): Promise<{
  shelves: HomeShelf[];
  fromCache: boolean;
}> {
  const cacheKey = 'takt_global_shelves_v4';
  if (!forceRefresh) {
    const cached = getCachedApiResponse<HomeShelf[]>(cacheKey);
    if (cached && cached.data.length >= 3) {
      return { shelves: cached.data, fromCache: true };
    }
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      shelves: [
        {
          id: 'studio-offline',
          title: 'TAKT Studio Instrumental (0 KB)',
          subtitle: 'Katalog instrumental bawaan siap diputar tanpa internet',
          tracks: BUILTIN_STUDIO_TRACKS,
        },
      ],
      fromCache: false,
    };
  }

  const [globalCharts, electronicClub, indieAcoustic, ambientFocus, audiusElectronicBackup] =
    await Promise.all([
      queryFullCatalogApi('global top hits official audio 2025', 'trending', 12),
      queryFullCatalogApi('deep house synthwave electronic remix club mix', 'remix', 12),
      queryFullCatalogApi('indie alternative acoustic unplugged live session', 'acoustic', 12),
      queryFullCatalogApi('slowed reverb ambient deep focus lofi beats', 'instrumental', 12),
      queryAudiusDirect('electronic house ambient', 4),
    ]);

  const mergedElectronic = dedupeTracks([...electronicClub, ...audiusElectronicBackup]).slice(0, 12);

  const shelves: HomeShelf[] = [
    {
      id: 'global-charts',
      title: 'Global Charts',
      subtitle: 'Tangga lagu paling banyak diputar di seluruh dunia',
      tracks: globalCharts.length > 0 ? globalCharts : BUILTIN_STUDIO_TRACKS.slice(0, 6),
    },
    {
      id: 'electronic-club',
      title: 'Electronic & Club',
      subtitle: 'House, synthwave, remix, dan ritme energik lintas negara',
      tracks: mergedElectronic.length > 0 ? mergedElectronic : BUILTIN_STUDIO_TRACKS.slice(2, 8),
    },
    {
      id: 'indie-acoustic',
      title: 'Indie, Acoustic & Unplugged',
      subtitle: 'Eksplorasi independen, vokal murni, dan rekaman sesi live',
      tracks: indieAcoustic.length > 0 ? indieAcoustic : BUILTIN_STUDIO_TRACKS.slice(3, 9),
    },
    {
      id: 'ambient-focus',
      title: 'Slowed, Ambient & Deep Focus',
      subtitle: 'Atmosfer malam santai, reverb luas, dan ketukan presisi',
      tracks:
        ambientFocus.length > 0
          ? dedupeTracks([...ambientFocus, ...BUILTIN_STUDIO_TRACKS.slice(0, 3)]).slice(0, 12)
          : BUILTIN_STUDIO_TRACKS,
    },
  ];

  if (globalCharts.length > 0 || mergedElectronic.length > 0 || indieAcoustic.length > 0) {
    setCachedApiResponse(cacheKey, shelves);
  }

  return { shelves, fromCache: false };
}

/**
 * Full-Length Multi-Source Global Search with 6 neutral category modes:
 * Semua | Trending Global | Rilis Resmi | Remix & Edit | Akustik & Live | Instrumental & Lo-Fi
 */
export async function searchFullCatalog(
  rawQuery: string,
  mode: SearchFilterMode,
  signal?: AbortSignal
): Promise<{ tracks: Track[]; fromCache: boolean }> {
  const clean = rawQuery.trim();
  if (!clean) return { tracks: [], fromCache: false };

  const filterCfg = SEARCH_FILTER_OPTIONS.find((f) => f.id === mode) || SEARCH_FILTER_OPTIONS[0];
  const effectiveQuery =
    filterCfg.querySuffix && !clean.toLowerCase().includes(filterCfg.querySuffix.split(' ')[0])
      ? `${clean} ${filterCfg.querySuffix}`
      : clean;

  const cacheKey = `full_search_v4:${mode}:${clean.toLowerCase()}`;
  const cached = getCachedApiResponse<Track[]>(cacheKey);
  if (cached && cached.data.length > 0) {
    return { tracks: cached.data, fromCache: true };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const local = BUILTIN_STUDIO_TRACKS.filter(
      (t) =>
        t.title.toLowerCase().includes(clean.toLowerCase()) ||
        t.artist.toLowerCase().includes(clean.toLowerCase())
    );
    return { tracks: local, fromCache: false };
  }

  let tracks = await queryFullCatalogApi(effectiveQuery, mode, 16, signal);
  if (tracks.length < 4) {
    const backup = await queryAudiusDirect(clean, 10, signal);
    tracks = dedupeTracks([...tracks, ...backup]).slice(0, 16);
  }

  if (tracks.length > 0) {
    setCachedApiResponse(cacheKey, tracks);
  }

  return { tracks, fromCache: false };
}

/**
 * TAKT LISTEN Layer 1: Sends a 5-7s recorded audio sample to /api/recognize/audio (AudD Public Trial)
 */
export async function recognizeAudioSample(
  audioBlob: Blob
): Promise<{
  matched: boolean;
  quotaLimited?: boolean;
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

  const res = await fetch(apiUrl('/api/recognize/audio'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      audioBase64: base64,
      mimeType: audioBlob.type || 'audio/webm',
    }),
  });

  if (!res.ok) {
    return { matched: false, quotaLimited: true, tracks: [] };
  }

  const text = await res.text();
  dataTracker.addApiBytes(new Blob([text]).size);
  const data = JSON.parse(text) as {
    matched?: boolean;
    quotaLimited?: boolean;
    title?: string;
    artist?: string;
    album?: string;
    confidenceLabel?: string;
    tracks?: Track[];
  };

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

  const res = await fetch(apiUrl(`/api/recognize/lyrics?q=${encodeURIComponent(clean)}`));
  if (!res.ok) return { matched: false, tracks: [] };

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

  return {
    matched: Boolean(data.matched),
    title: data.title,
    artist: data.artist,
    album: data.album,
    method: data.method,
    confidenceLabel: data.confidenceLabel,
    matchedSnippet: data.matchedSnippet,
    tracks: (data.tracks || []).map((t) => ({
      ...t,
      dominantColor: t.dominantColor || getTrackFallbackColor(t.id),
    })),
  };
}

export interface FullStreamResolution {
  engine: 'html-audio' | 'youtube-iframe';
  playableUrl?: string;
  videoId?: string;
  providerLabel: string;
  resolvedDuration?: number;
}

/**
 * Client-side probe to rotating Piped public instances (uses visitor's residential IP).
 */
async function tryClientPipedStream(
  videoId: string,
  quality: StreamQuality = 'normal'
): Promise<string | null> {
  for (const base of CLIENT_PIPED_NODES.slice(0, 2)) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2400);
    try {
      const res = await fetch(`${base}/streams/${encodeURIComponent(videoId)}`, {
        signal: controller.signal,
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        audioStreams?: Array<{ url?: string; mimeType?: string; bitrate?: number }>;
      };
      const chosen = selectAudioStreamByQuality(data.audioStreams || [], quality);
      if (chosen?.url) return chosen.url;
    } catch {
      // Rotate next
    } finally {
      window.clearTimeout(timer);
    }
  }
  return null;
}

/**
 * Resolves FULL-LENGTH audio (3-60+ min) on demand (ZERO 30-second previews!).
 */
export async function resolveFullPlayback(
  track: Track,
  quality: StreamQuality = 'normal'
): Promise<FullStreamResolution> {
  // 1. Audius tracks always stream full-length MP3 cleanly via media proxy
  if (track.source === 'audius' && track.streamUrl) {
    return {
      engine: 'html-audio',
      playableUrl: mediaProxyUrl(track.streamUrl),
      providerLabel: 'Audius Full MP3',
      resolvedDuration: track.duration,
    };
  }

  // 2. YouTube / Piped / Invidious tracks: try server resolver first (Piped -> Invidious -> Audius full MP3)
  try {
    const params = new URLSearchParams({
      title: track.title,
      artist: track.artist,
      quality,
    });
    if (track.videoId) params.set('videoId', track.videoId);

    const res = await fetch(apiUrl(`/api/resolve-full-stream?${params.toString()}`));
    if (res.ok) {
      const data = (await res.json()) as {
        mode?: 'direct-audio' | 'youtube-iframe';
        streamUrl?: string;
        videoId?: string;
        duration?: number;
        providerLabel?: string;
      };

      if (data.mode === 'direct-audio' && data.streamUrl) {
        return {
          engine: 'html-audio',
          playableUrl: mediaProxyUrl(data.streamUrl),
          providerLabel: data.providerLabel || 'Piped Full Audio',
          resolvedDuration: data.duration || track.duration,
        };
      }
    }
  } catch {
    // Continue to client-side Piped & YouTube full engine
  }

  // 3. Try browser-side Piped instance directly (works cleanly on residential networks)
  if (track.videoId) {
    const clientUrl = await tryClientPipedStream(track.videoId, quality);
    if (clientUrl) {
      return {
        engine: 'html-audio',
        playableUrl: clientUrl,
        providerLabel: 'Piped Direct Full',
        resolvedDuration: track.duration,
      };
    }

    // 4. Guaranteed Full-Length Playback via hidden YouTube Audio Engine (3-60+ min, zero 30s limit!)
    return {
      engine: 'youtube-iframe',
      videoId: track.videoId,
      providerLabel: 'YouTube Full Audio',
      resolvedDuration: track.duration,
    };
  }

  throw new Error('Sumber audio penuh tidak tersedia untuk trek ini.');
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
  quality: StreamQuality = 'normal',
  signal?: AbortSignal
): Promise<{
  audioBlob: Blob;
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

  onProgress(8);
  let resolved = await resolveFullPlayback(track, quality);

  // If Piped/Invidious stream proxy is currently throttled for a YouTube video,
  // try matching an open Audius full-length MP3 so offline save can still capture real full audio!
  if (resolved.engine !== 'html-audio' || !resolved.playableUrl) {
    const audiusFallback = await queryAudiusDirect(`${track.title} ${track.artist}`, 4, signal);
    const best = audiusFallback[0];
    if (best?.streamUrl) {
      resolved = {
        engine: 'html-audio',
        playableUrl: mediaProxyUrl(best.streamUrl),
        providerLabel: 'Audius Full MP3',
        resolvedDuration: best.duration,
      };
    } else {
      throw new Error(
        'Node Piped publik sedang sibuk untuk unduhan biner lagu ini. Coba trek Audius atau ulangi beberapa saat lagi.'
      );
    }
  }

  onProgress(18);
  const response = await fetch(apiUrl(resolved.playableUrl!), { signal });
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
