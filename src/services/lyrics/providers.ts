/**
 * TAKT v5.1 — Multi-Provider Lyrics Ladder & Resolver (R33, R35, R36)
 *
 * Ladder order:
 *   1. LRCLIB (server `/api/lyrics/v2` + direct `lrclib.net` `/api/get` & `/api/search` with scoring)
 *   2. YouTube Captions (manual first, then auto-generated labeled "Caption YouTube (otomatis)")
 *   3. Lyrics.ovh (free documented plain-lyrics fallback, always labeled "Tidak tersinkron")
 *   4. Experimental providers (default OFF behind `enableExperimentalLyricProviders`, marked TODO-VERIFY)
 */

import { apiUrl, isStandaloneNativeApk } from '../../lib/api';
import { fetchNativeAndroidLyrics } from '../../features/v10/voiceBot/nativeVoiceBridge';
import { isValidVideoId } from '../../lib/proxySecurity';
import { parseLrc } from '../../utils/colorAndLyrics';
import { getRankedInvidiousInstances, getRankedPipedInstances } from '../sources/instanceHealth';
import {
  detectAndParseCaptionPayload,
  MAX_CAPTION_BYTES,
  selectBestCaptionTrack,
  type CaptionTrackInfo,
} from './captions';
import {
  cleanTitleVariants,
  isLikelyInstrumentalTrack,
  pickBestLrclibCandidate,
  type LrclibCandidateLike,
} from './match';
import { parseAutoLyricsFile } from './lrcCodec';
import {
  formatLyricOriginLabel,
  type LyricLine,
  type LyricsProvider,
  type LyricsProviderAttempt,
  type LyricsProviderPayload,
  type LyricsQuery,
  type LyricsResult,
} from './types';
import { readSafeStorage, removeSafeStorage, writeSafeStorage } from '../../utils/safeStorage';

const LRCLIB_CLIENT_HEADER = 'ReFourX-Music/11.0.0 (https://refourx.vercel.app)';
const EXPERIMENTAL_FLAG_KEY = 'refourx_enable_experimental_lyric_providers';
const LEGACY_EXPERIMENTAL_FLAG_KEY = 'takt_enable_experimental_lyric_providers';

export function isExperimentalLyricProvidersEnabled(): boolean {
  const current = readSafeStorage(EXPERIMENTAL_FLAG_KEY);
  if (current !== null) return current === '1';
  return readSafeStorage(LEGACY_EXPERIMENTAL_FLAG_KEY) === '1';
}

export function setExperimentalLyricProvidersEnabled(enabled: boolean): void {
  if (enabled) {
    writeSafeStorage(EXPERIMENTAL_FLAG_KEY, '1');
  } else {
    removeSafeStorage(EXPERIMENTAL_FLAG_KEY);
    removeSafeStorage(LEGACY_EXPERIMENTAL_FLAG_KEY);
  }
}

async function fetchTextWithBudget(
  url: string,
  timeoutMs: number,
  maxBytes: number,
  headers?: Record<string, string>,
  outerSignal?: AbortSignal
): Promise<string | null> {
  const ctrl = new AbortController();
  const onOuterAbort = () => ctrl.abort();
  if (outerSignal) {
    if (outerSignal.aborted) return null;
    outerSignal.addEventListener('abort', onOuterAbort, { once: true });
  }
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers });
    if (!res.ok) return null;
    const text = await res.text();
    if (text.length > maxBytes) return null;
    return text;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    if (outerSignal) outerSignal.removeEventListener('abort', onOuterAbort);
  }
}

async function fetchJsonWithBudget<T>(
  url: string,
  timeoutMs: number,
  headers?: Record<string, string>,
  outerSignal?: AbortSignal
): Promise<T | null> {
  const raw = await fetchTextWithBudget(url, timeoutMs, 256 * 1024, headers, outerSignal);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function buildPayloadFromLrclibCandidate(
  cand: LrclibCandidateLike,
  score: number,
  providerId = 'lrclib'
): LyricsProviderPayload | null {
  const syncedRaw = cand.syncedLyrics?.trim() || null;
  const plainText = cand.plainLyrics?.trim() || null;
  if (!syncedRaw && !plainText && !cand.instrumental) return null;

  if (syncedRaw) {
    const rich = parseAutoLyricsFile(syncedRaw);
    if (rich.lines.length > 0) {
      const origin =
        rich.format === 'ttml'
          ? 'ttml-synced'
          : rich.hasWordTiming
            ? 'elrc-synced'
            : 'lrclib-synced';
      return {
        lines: rich.lines,
        plainText: plainText || rich.lines.map((l) => l.text).join('\n'),
        syncedRaw,
        sourceFormat: rich.format || 'lrc',
        origin,
        originLabel: formatLyricOriginLabel(origin),
        confidence: score >= 75 ? 'high' : 'medium',
        isSynced: true,
        isApproximate: false,
        instrumental: Boolean(cand.instrumental),
        providerId,
        score,
      };
    }

    const parsed = parseLrc(syncedRaw);
    if (parsed.length > 0) {
      return {
        lines: parsed.map((l) => ({ time: l.time, text: l.text })),
        plainText,
        syncedRaw,
        sourceFormat: 'lrc',
        origin: 'lrclib-synced',
        originLabel: formatLyricOriginLabel('lrclib-synced'),
        confidence: score >= 75 ? 'high' : 'medium',
        isSynced: true,
        isApproximate: false,
        instrumental: Boolean(cand.instrumental),
        providerId,
        score,
      };
    }
  }

  if (plainText) {
    return {
      lines: [],
      plainText,
      syncedRaw: null,
      sourceFormat: 'plain',
      origin: 'lrclib-plain',
      originLabel: formatLyricOriginLabel('lrclib-plain'),
      confidence: 'medium',
      isSynced: false,
      isApproximate: false,
      instrumental: Boolean(cand.instrumental),
      providerId,
      score,
    };
  }

  if (cand.instrumental) {
    return {
      lines: [],
      plainText: null,
      syncedRaw: null,
      sourceFormat: 'plain',
      origin: 'lrclib-plain',
      originLabel: 'Trek Instrumental',
      confidence: 'high',
      isSynced: false,
      isApproximate: false,
      instrumental: true,
      providerId,
      score,
    };
  }

  return null;
}

/**
 * Provider 1: LRCLIB (scored /api/get + /api/search via TAKT server `/api/lyrics/v2` and direct fallback)
 * Verified free & open-source lyrics API with CORS enabled (https://lrclib.net).
 */
export const lrclibProvider: LyricsProvider = {
  id: 'lrclib',
  label: 'LRCLIB',
  timeoutMs: 6500,

  async fetch(query: LyricsQuery, signal?: AbortSignal): Promise<LyricsProviderPayload | null> {
    const variants = cleanTitleVariants(query.title, query.artist);
    if (variants.length === 0) return null;

    // Standalone Android APK: prioritize native on-device OkHttp LRCLIB + direct lrclib.net first!
    if (isStandaloneNativeApk()) {
      const primary = variants[0];
      const nativeHit = await fetchNativeAndroidLyrics({
        title: primary?.title || query.title,
        artist: primary?.artist || query.artist,
        album: query.album,
        durationSec: query.durationSec,
      });
      if (nativeHit && (nativeHit.syncedLyrics || nativeHit.plainLyrics)) {
        const nativePayload = buildPayloadFromLrclibCandidate(
          {
            syncedLyrics: nativeHit.syncedLyrics,
            plainLyrics: nativeHit.plainLyrics,
            instrumental: nativeHit.instrumental,
            trackName: nativeHit.trackName,
            artistName: nativeHit.artistName,
            duration: nativeHit.duration,
          },
          84,
          'lrclib-native'
        );
        if (nativePayload?.isSynced) return nativePayload;
        const directBetter = await tryDirectLrclib(query, variants, signal);
        if (directBetter?.isSynced) return directBetter;
        if (nativePayload) return nativePayload;
      }

      const directHit = await tryDirectLrclib(query, variants, signal);
      if (directHit) return directHit;
    }

    // Try ReFourX server `/api/lyrics/v2` (primary on web/desktop, last-resort fallback on standalone APK)
    const serverParams = new URLSearchParams({
      title: query.title,
      artist: query.artist,
    });
    if (query.album) serverParams.set('album', query.album);
    if (query.durationSec && query.durationSec > 0) {
      serverParams.set('durationSec', String(Math.round(query.durationSec)));
    }
    if (query.videoId && isValidVideoId(query.videoId)) {
      serverParams.set('videoId', query.videoId);
    }

    const serverHit = await fetchJsonWithBudget<{
      syncedLyrics?: string | null;
      plainLyrics?: string | null;
      instrumental?: boolean;
      trackName?: string;
      artistName?: string;
      albumName?: string;
      duration?: number;
      score?: number;
    }>(apiUrl(`/api/lyrics/v2?${serverParams.toString()}`), 3200, undefined, signal);

    if (serverHit && (serverHit.syncedLyrics || serverHit.plainLyrics)) {
      const payload = buildPayloadFromLrclibCandidate(
        serverHit,
        typeof serverHit.score === 'number' ? serverHit.score : 80,
        'lrclib'
      );
      if (payload?.isSynced) return payload;
      if (payload) {
        const directSynced = await tryDirectLrclib(query, variants, signal);
        return directSynced?.isSynced ? directSynced : payload;
      }
    }

    return tryDirectLrclib(query, variants, signal);
  },
};

async function tryDirectLrclib(
  query: LyricsQuery,
  variants: ReturnType<typeof cleanTitleVariants>,
  signal?: AbortSignal
): Promise<LyricsProviderPayload | null> {
  const headers = { 'Lrclib-Client': LRCLIB_CLIENT_HEADER };
  const primary = variants[0];

  // Step A: Exact `/api/get` with title + artist + album + duration
  if (primary && primary.artist) {
    const p = new URLSearchParams({
      track_name: primary.title,
      artist_name: primary.artist,
    });
    if (query.album) p.set('album_name', query.album);
    if (query.durationSec && query.durationSec >= 15 && query.durationSec <= 7200) {
      p.set('duration', String(Math.round(query.durationSec)));
    }
    const exact = await fetchJsonWithBudget<LrclibCandidateLike>(
      `https://lrclib.net/api/get?${p.toString()}`,
      2600,
      headers,
      signal
    );
    if (exact) {
      const best = pickBestLrclibCandidate(
        { title: primary.title, artist: primary.artist, album: query.album, durationSec: query.durationSec },
        [exact],
        38
      );
      if (best) {
        const built = buildPayloadFromLrclibCandidate(best.candidate, best.score);
        if (built?.isSynced) return built;
      }
    }
  }

  // Step B: Scored `/api/search` across deterministic variants (max 4)
  const gathered: LrclibCandidateLike[] = [];
  for (const v of variants.slice(0, 4)) {
    if (signal?.aborted) break;
    const q = v.artist ? `${v.title} ${v.artist}` : v.title;
    const list = await fetchJsonWithBudget<LrclibCandidateLike[]>(
      `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`,
      2600,
      headers,
      signal
    );
    if (Array.isArray(list) && list.length > 0) {
      gathered.push(...list);
      const interim = pickBestLrclibCandidate(
        { title: query.title, artist: query.artist, album: query.album, durationSec: query.durationSec },
        gathered
      );
      if (interim?.candidate.syncedLyrics && interim.score >= 70) {
        return buildPayloadFromLrclibCandidate(interim.candidate, interim.score);
      }
    }
  }

  if (gathered.length === 0) return null;
  const best = pickBestLrclibCandidate(
    { title: query.title, artist: query.artist, album: query.album, durationSec: query.durationSec },
    gathered
  );
  if (!best) return null;
  return buildPayloadFromLrclibCandidate(best.candidate, best.score);
}

/**
 * Provider 2: YouTube Captions (manual first, auto-generated fallback clearly labeled)
 * Uses existing TAKT server `/api/lyrics/captions/:videoId`, Piped `/streams`, or Invidious `/captions`.
 */
export const youtubeCaptionProvider: LyricsProvider = {
  id: 'youtube-captions',
  label: 'Caption YouTube',
  timeoutMs: 5500,

  async fetch(query: LyricsQuery, signal?: AbortSignal): Promise<LyricsProviderPayload | null> {
    const videoId = query.videoId?.trim();
    if (!videoId || !isValidVideoId(videoId)) return null;

    // 1) Try ReFourX server caption endpoint first on web/desktop (skipped on standalone APK to stay on-device first)
    if (!isStandaloneNativeApk()) {
      const serverParams = new URLSearchParams();
      if (query.preferredLang) serverParams.set('lang', query.preferredLang.slice(0, 2));
      const serverData = await fetchJsonWithBudget<{
        lines?: LyricLine[];
        isAuto?: boolean;
        language?: string;
      }>(
        apiUrl(
          `/api/lyrics/captions/${encodeURIComponent(videoId)}${serverParams.toString() ? `?${serverParams.toString()}` : ''}`
        ),
        3500,
        undefined,
        signal
      );

      if (serverData && Array.isArray(serverData.lines) && serverData.lines.length >= 2) {
        const isAuto = Boolean(serverData.isAuto);
        const origin = isAuto ? 'youtube-caption-auto' : 'youtube-caption-manual';
        return {
          lines: serverData.lines,
          plainText: serverData.lines.map((l) => l.text).join('\n'),
          syncedRaw: null,
          origin,
          originLabel: formatLyricOriginLabel(origin),
          confidence: isAuto ? 'low' : 'medium',
          isSynced: true,
          isApproximate: isAuto,
          language: serverData.language,
          providerId: 'youtube-captions',
        };
      }
    }

    // 2) Client-side fallback via Piped `/streams/:videoId`
    for (const base of getRankedPipedInstances().slice(0, 2)) {
      if (signal?.aborted) break;
      const streamData = await fetchJsonWithBudget<{
        subtitles?: Array<{
          url?: string;
          code?: string;
          name?: string;
          autoGenerated?: boolean;
          mimeType?: string;
        }>;
      }>(`${base}/streams/${encodeURIComponent(videoId)}`, 2400, undefined, signal);

      const tracks: CaptionTrackInfo[] = (streamData?.subtitles || [])
        .filter((s): s is Required<Pick<typeof s, 'url'>> & typeof s => Boolean(s.url))
        .map((s) => ({
          url: s.url,
          languageCode: s.code || 'en',
          name: s.name,
          autoGenerated: Boolean(s.autoGenerated),
          format: s.mimeType?.includes('json') ? 'json3' : 'vtt',
        }));

      const chosen = selectBestCaptionTrack(tracks, query.preferredLang);
      if (!chosen) continue;

      const captionRaw = await fetchTextWithBudget(chosen.url, 2400, MAX_CAPTION_BYTES, undefined, signal);
      if (!captionRaw) continue;
      const lines = detectAndParseCaptionPayload(captionRaw, chosen.autoGenerated, chosen.format);
      if (lines.length >= 2) {
        const origin = chosen.autoGenerated ? 'youtube-caption-auto' : 'youtube-caption-manual';
        return {
          lines,
          plainText: lines.map((l) => l.text).join('\n'),
          syncedRaw: null,
          origin,
          originLabel: formatLyricOriginLabel(origin),
          confidence: chosen.autoGenerated ? 'low' : 'medium',
          isSynced: true,
          isApproximate: chosen.autoGenerated,
          language: chosen.languageCode,
          providerId: 'youtube-captions',
        };
      }
    }

    // 3) Client-side fallback via Invidious `/api/v1/captions/:videoId`
    for (const base of getRankedInvidiousInstances().slice(0, 2)) {
      if (signal?.aborted) break;
      const capData = await fetchJsonWithBudget<{
        captions?: Array<{
          label?: string;
          language_code?: string;
          url?: string;
        }>;
      }>(`${base}/api/v1/captions/${encodeURIComponent(videoId)}`, 2400, undefined, signal);

      const tracks: CaptionTrackInfo[] = (capData?.captions || [])
        .filter((c): c is Required<Pick<typeof c, 'url'>> & typeof c => Boolean(c.url))
        .map((c) => ({
          url: c.url.startsWith('http') ? c.url : `${base}${c.url}`,
          languageCode: c.language_code || 'en',
          name: c.label,
          autoGenerated: /auto-generated|otomatis/i.test(c.label || ''),
          format: 'vtt',
        }));

      const chosen = selectBestCaptionTrack(tracks, query.preferredLang);
      if (!chosen) continue;
      const captionRaw = await fetchTextWithBudget(chosen.url, 2400, MAX_CAPTION_BYTES, undefined, signal);
      if (!captionRaw) continue;
      const lines = detectAndParseCaptionPayload(captionRaw, chosen.autoGenerated, 'vtt');
      if (lines.length >= 2) {
        const origin = chosen.autoGenerated ? 'youtube-caption-auto' : 'youtube-caption-manual';
        return {
          lines,
          plainText: lines.map((l) => l.text).join('\n'),
          syncedRaw: null,
          origin,
          originLabel: formatLyricOriginLabel(origin),
          confidence: chosen.autoGenerated ? 'low' : 'medium',
          isSynced: true,
          isApproximate: chosen.autoGenerated,
          language: chosen.languageCode,
          providerId: 'youtube-captions',
        };
      }
    }

    return null;
  },
};

/**
 * Provider 3: Lyrics.ovh (verified free documented plain-lyrics API: GET /v1/{artist}/{title}).
 * Always returns unsynced text labeled "Tidak tersinkron".
 */
export const lyricsOvhProvider: LyricsProvider = {
  id: 'lyrics-ovh',
  label: 'Lyrics.ovh (Teks Polos)',
  timeoutMs: 3500,

  async fetch(query: LyricsQuery, signal?: AbortSignal): Promise<LyricsProviderPayload | null> {
    const variants = cleanTitleVariants(query.title, query.artist).filter((v) => v.artist.length >= 2);
    if (variants.length === 0) return null;
    const primary = variants[0];

    const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(primary.artist)}/${encodeURIComponent(primary.title)}`;
    const data = await fetchJsonWithBudget<{ lyrics?: string }>(url, 3200, undefined, signal);
    const plain = data?.lyrics?.replace(/\r\n/g, '\n').trim() || '';
    if (plain.length < 20) return null;

    return {
      lines: [],
      plainText: plain,
      syncedRaw: null,
      origin: 'lyrics-ovh',
      originLabel: formatLyricOriginLabel('lyrics-ovh'),
      confidence: 'medium',
      isSynced: false,
      isApproximate: false,
      providerId: 'lyrics-ovh',
    };
  },
};

/**
 * Provider 4: Experimental provider placeholder (default OFF behind `enableExperimentalLyricProviders`).
 * TODO-VERIFY: Undocumented/unofficial third-party endpoints are disabled by default per Rule 3.
 */
export const experimentalLyricsProvider: LyricsProvider = {
  id: 'experimental-lyrics',
  label: 'Penyedia Eksperimental (TODO-VERIFY)',
  timeoutMs: 2500,

  async fetch(query: LyricsQuery): Promise<LyricsProviderPayload | null> {
    const enabled = query.enableExperimental ?? isExperimentalLyricProvidersEnabled();
    if (!enabled) return null;
    // TODO-VERIFY: No unofficial scraping provider is activated until legal/ToS verification passes.
    return null;
  },
};

export const DEFAULT_LYRICS_PROVIDERS: readonly LyricsProvider[] = [
  lrclibProvider,
  youtubeCaptionProvider,
  lyricsOvhProvider,
  experimentalLyricsProvider,
];

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<{ timedOut: boolean; value?: T }> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve({ timedOut: true }), timeoutMs);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve({ timedOut: false, value });
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

/**
 * R35: Runs the lyrics provider ladder in priority order with per-provider timeout budgets.
 * - Stops immediately on the first synced result above threshold.
 * - Preserves the best plain-text fallback (e.g. LRCLIB plain or Lyrics.ovh) while continuing
 *   to check synced providers (e.g. YouTube Captions).
 * - Always returns a per-provider attempt report suitable for Diagnostik Lagu.
 */
async function runSingleProvider(
  provider: LyricsProvider,
  query: LyricsQuery,
  outerSignal?: AbortSignal
): Promise<{ attempt: LyricsProviderAttempt; payload: LyricsProviderPayload | null }> {
  if (outerSignal?.aborted) {
    return {
      attempt: {
        providerId: provider.id,
        label: provider.label,
        status: 'skipped',
        reason: 'Dibatalkan',
        latencyMs: 0,
      },
      payload: null,
    };
  }

  if (
    provider.id === 'experimental-lyrics' &&
    !(query.enableExperimental ?? isExperimentalLyricProvidersEnabled())
  ) {
    return {
      attempt: {
        providerId: provider.id,
        label: provider.label,
        status: 'skipped',
        reason: 'Nonaktif (enableExperimentalLyricProviders=false)',
        latencyMs: 0,
      },
      payload: null,
    };
  }

  const started = Date.now();
  const providerCtrl = new AbortController();
  const onOuterAbort = () => providerCtrl.abort();
  outerSignal?.addEventListener('abort', onOuterAbort, { once: true });

  try {
    const outcome = await withTimeout(provider.fetch(query, providerCtrl.signal), provider.timeoutMs);
    const latencyMs = Date.now() - started;

    if (outcome.timedOut) {
      providerCtrl.abort();
      return {
        attempt: {
          providerId: provider.id,
          label: provider.label,
          status: 'timeout',
          reason: `Melebihi anggaran ${provider.timeoutMs} ms`,
          latencyMs,
        },
        payload: null,
      };
    }

    const payload = outcome.value ?? null;
    if (!payload) {
      return {
        attempt: {
          providerId: provider.id,
          label: provider.label,
          status: 'miss',
          reason: 'Tidak ditemukan kecocokan di atas ambang',
          latencyMs,
        },
        payload: null,
      };
    }

    return {
      attempt: {
        providerId: provider.id,
        label: provider.label,
        status: 'hit',
        reason: payload.originLabel,
        latencyMs,
        score: payload.score,
      },
      payload,
    };
  } catch (err) {
    return {
      attempt: {
        providerId: provider.id,
        label: provider.label,
        status: 'error',
        reason: err instanceof Error ? err.message.slice(0, 100) : 'Galat penyedia',
        latencyMs: Date.now() - started,
      },
      payload: null,
    };
  } finally {
    outerSignal?.removeEventListener('abort', onOuterAbort);
  }
}

export async function resolveLyrics(
  query: LyricsQuery,
  opts?: {
    providers?: readonly LyricsProvider[];
    signal?: AbortSignal;
  }
): Promise<{ result: LyricsResult | null; attempts: LyricsProviderAttempt[] }> {
  const providers = opts?.providers ?? DEFAULT_LYRICS_PROVIDERS;
  const attempts: LyricsProviderAttempt[] = [];
  let bestPlainFallback: LyricsProviderPayload | null = null;

  // Fast-skip instrumental tracks on the default provider ladder to prevent wasted calls
  if (!opts?.providers && !query.skipInstrumentalCheck && isLikelyInstrumentalTrack(query)) {
    attempts.push({
      providerId: 'instrumental-detector',
      label: 'Detektor Instrumental',
      status: 'skipped',
      reason: 'Trek terdeteksi instrumental — pencarian lirik dilewati otomatis',
      latencyMs: 0,
    });
    return {
      result: {
        lines: [],
        plainText: null,
        syncedRaw: null,
        sourceFormat: 'plain',
        origin: 'lrclib-plain',
        originLabel: 'Trek Instrumental',
        confidence: 'high',
        isSynced: false,
        isApproximate: false,
        instrumental: true,
        providerId: 'instrumental-detector',
        attempts,
      },
      attempts,
    };
  }

  // When using the default provider ladder, run LRCLIB first, then race remaining fallbacks in parallel
  if (!opts?.providers && providers.length > 1) {
    const [primary, ...fallbacks] = providers;
    const firstRun = await runSingleProvider(primary, query, opts?.signal);
    attempts.push(firstRun.attempt);
    if (firstRun.payload?.isSynced && firstRun.payload.lines.length > 0) {
      return { result: { ...firstRun.payload, attempts }, attempts };
    }
    if (firstRun.payload?.instrumental) {
      return { result: { ...firstRun.payload, attempts }, attempts };
    }
    if (firstRun.payload?.plainText) {
      bestPlainFallback = firstRun.payload;
    }

    if (!opts?.signal?.aborted && fallbacks.length > 0) {
      const parallelRuns = await Promise.all(
        fallbacks.map((p) => runSingleProvider(p, query, opts?.signal))
      );
      for (const run of parallelRuns) {
        attempts.push(run.attempt);
      }
      const syncedHit = parallelRuns.find((r) => r.payload?.isSynced && r.payload.lines.length > 0);
      if (syncedHit?.payload) {
        return { result: { ...syncedHit.payload, attempts }, attempts };
      }
      if (!bestPlainFallback) {
        const plainHit = parallelRuns.find((r) => r.payload?.plainText);
        if (plainHit?.payload) bestPlainFallback = plainHit.payload;
      }
    }

    if (bestPlainFallback) {
      return { result: { ...bestPlainFallback, attempts }, attempts };
    }
    return { result: null, attempts };
  }

  // Custom provider list (preserves exact sequential ladder order for unit tests)
  for (const provider of providers) {
    if (opts?.signal?.aborted) {
      attempts.push({
        providerId: provider.id,
        label: provider.label,
        status: 'skipped',
        reason: 'Dibatalkan',
        latencyMs: 0,
      });
      break;
    }
    const run = await runSingleProvider(provider, query, opts?.signal);
    attempts.push(run.attempt);
    if (run.payload?.isSynced && run.payload.lines.length > 0) {
      return { result: { ...run.payload, attempts }, attempts };
    }
    if (!bestPlainFallback && run.payload?.plainText) {
      bestPlainFallback = run.payload;
    }
  }

  if (bestPlainFallback) {
    return {
      result: { ...bestPlainFallback, attempts },
      attempts,
    };
  }

  return { result: null, attempts };
}
