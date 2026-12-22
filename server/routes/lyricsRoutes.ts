import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import { isValidVideoId } from '../../src/lib/proxySecurity.js';
import {
  cleanTitleVariants,
  isLikelyInstrumentalTrack,
  pickBestLrclibCandidate,
  type LrclibCandidateLike,
} from '../../src/services/lyrics/match.js';
import {
  detectAndParseCaptionPayload,
  MAX_CAPTION_BYTES,
  selectBestCaptionTrack,
  type CaptionTrackInfo,
} from '../../src/services/lyrics/captions.js';
import { getTrustedClientIp } from '../limits.js';
import {
  fetchCappedText,
  getCache,
  INVIDIOUS_INSTANCES,
  PIPED_INSTANCES,
  setCache,
  type ServerRouteContext,
} from './shared.js';

const LyricsQuerySchema = z.object({
  title: z.string().trim().min(1).max(160),
  artist: z.string().trim().max(120).optional().default(''),
  album: z.string().trim().max(120).optional().default(''),
  duration: z.coerce.number().min(0).max(7200).optional(),
  durationSec: z.coerce.number().min(0).max(7200).optional(),
  videoId: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{11}$/)
    .optional()
    .or(z.literal('')),
});

const CaptionsQuerySchema = z.object({
  lang: z
    .string()
    .trim()
    .regex(/^[a-zA-Z]{2}(?:-[a-zA-Z]{2})?$/)
    .optional()
    .or(z.literal('')),
});

const LRCLIB_USER_AGENT = 'ReFourX-Music/11.0.0 (https://refourx.vercel.app)';
const MAX_LYRICS_UPSTREAM_BYTES = 256 * 1024;

function isAllowedCaptionHost(rawUrl: string, trustedBaseOrigin: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.origin === trustedBaseOrigin) return parsed;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'www.youtube.com' ||
      host === 'youtube.com' ||
      host === 'video.google.com' ||
      host.endsWith('.googlevideo.com')
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

async function resolveServerLrclib(input: {
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
}) {
  if (isLikelyInstrumentalTrack({ title: input.title, artist: input.artist, album: input.album })) {
    return {
      syncedLyrics: null,
      plainLyrics: null,
      instrumental: true,
      score: 100,
      matchedVariant: 'instrumental-skip' as string | null,
    };
  }

  const variants = cleanTitleVariants(input.title, input.artist);
  if (variants.length === 0) {
    return {
      syncedLyrics: null,
      plainLyrics: null,
      instrumental: false,
      score: 0,
      matchedVariant: null as string | null,
    };
  }

  const dur = Math.round(input.durationSec || 0);
  const cacheKey = `takt:lyrics:${variants[0].title.toLowerCase()}::${variants[0].artist.toLowerCase()}::${dur > 0 ? Math.round(dur / 5) * 5 : 0}`;
  const cached = getCache<{
    syncedLyrics: string | null;
    plainLyrics: string | null;
    instrumental: boolean;
    trackName?: string;
    artistName?: string;
    albumName?: string;
    duration?: number;
    score?: number;
    matchedVariant?: string | null;
  }>(cacheKey);
  if (cached) return cached;

  const lrclibHeaders = {
    'User-Agent': LRCLIB_USER_AGENT,
    Accept: 'application/json',
  };

  const primary = variants[0];
  const gathered: LrclibCandidateLike[] = [];

  // Step 1: Precise `/api/get` with title + artist + album + duration
  if (primary.artist) {
    try {
      const params = new URLSearchParams({
        track_name: primary.title,
        artist_name: primary.artist,
      });
      if (input.album) params.set('album_name', input.album);
      if (dur >= 15 && dur <= 7200) params.set('duration', String(dur));
      const rawText = await fetchCappedText(
        `https://lrclib.net/api/get?${params.toString()}`,
        3800,
        MAX_LYRICS_UPSTREAM_BYTES,
        lrclibHeaders
      );
      const exact = JSON.parse(rawText) as LrclibCandidateLike;
      if (exact && (exact.syncedLyrics || exact.plainLyrics || exact.instrumental)) {
        gathered.push(exact);
        const bestExact = pickBestLrclibCandidate(
          { title: input.title, artist: input.artist, album: input.album, durationSec: dur },
          gathered,
          38
        );
        if (bestExact?.candidate.syncedLyrics) {
          const payload = {
            syncedLyrics: bestExact.candidate.syncedLyrics || null,
            plainLyrics: bestExact.candidate.plainLyrics || null,
            instrumental: Boolean(bestExact.candidate.instrumental),
            trackName: bestExact.candidate.trackName,
            artistName: bestExact.candidate.artistName,
            albumName: bestExact.candidate.albumName,
            duration: bestExact.candidate.duration,
            score: bestExact.score,
            matchedVariant: 'exact-get',
          };
          // Ephemeral in-memory cache only (15 min TTL; no persistent lyric storage per copyright rule)
          setCache(cacheKey, payload, 15 * 60 * 1000, 15 * 60 * 1000);
          return payload;
        }
      }
    } catch {
      // Proceed to scored `/api/search` across deterministic query variants
    }
  }

  // Step 2: Scored `/api/search` across clean variants (max 4)
  let matchedVariant: string | null = null;
  for (const v of variants.slice(0, 4)) {
    try {
      const q = v.artist ? `${v.title} ${v.artist}` : v.title;
      const rawText = await fetchCappedText(
        `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`,
        3800,
        MAX_LYRICS_UPSTREAM_BYTES,
        lrclibHeaders
      );
      const list = JSON.parse(rawText) as LrclibCandidateLike[];
      if (Array.isArray(list) && list.length > 0) {
        gathered.push(...list.slice(0, 20));
        const interim = pickBestLrclibCandidate(
          { title: input.title, artist: input.artist, album: input.album, durationSec: dur },
          gathered
        );
        if (interim?.candidate.syncedLyrics && interim.score >= 70) {
          matchedVariant = v.tag;
          break;
        }
      }
    } catch {
      // Continue to next variant
    }
  }

  const best = pickBestLrclibCandidate(
    { title: input.title, artist: input.artist, album: input.album, durationSec: dur },
    gathered
  );
  let payload = best
    ? {
        syncedLyrics: best.candidate.syncedLyrics || null,
        plainLyrics: best.candidate.plainLyrics || null,
        instrumental: Boolean(best.candidate.instrumental),
        trackName: best.candidate.trackName,
        artistName: best.candidate.artistName,
        albumName: best.candidate.albumName,
        duration: best.candidate.duration,
        score: best.score,
        matchedVariant: matchedVariant || 'scored-search',
      }
    : {
        syncedLyrics: null as string | null,
        plainLyrics: null as string | null,
        instrumental: false,
        score: 0,
        matchedVariant: null as string | null,
      };

  // Secondary fallback: Lyrics.ovh plain lyrics when LRCLIB returns empty
  if (!payload.syncedLyrics && !payload.plainLyrics && !payload.instrumental && primary.artist) {
    try {
      const ovhRaw = await fetchCappedText(
        `https://api.lyrics.ovh/v1/${encodeURIComponent(primary.artist)}/${encodeURIComponent(primary.title)}`,
        2600,
        MAX_LYRICS_UPSTREAM_BYTES,
        { Accept: 'application/json' }
      );
      const ovh = JSON.parse(ovhRaw) as { lyrics?: string };
      const plain = ovh?.lyrics?.replace(/\r\n/g, '\n').trim() || '';
      if (plain.length >= 20) {
        payload = {
          syncedLyrics: null,
          plainLyrics: plain,
          instrumental: false,
          score: 58,
          matchedVariant: 'lyrics-ovh-fallback',
        };
      }
    } catch {
      // Ignore fallback error
    }
  }

  setCache(cacheKey, payload, 15 * 60 * 1000, 15 * 60 * 1000);
  return payload;
}

export function registerLyricsRoutes(app: Express, ctx: ServerRouteContext): void {
  // LRCLIB Synchronized Lyrics Endpoints (v1 compatible + v2 scored matcher + captions)
  app.get('/api/lyrics', async (req: Request, res: Response) => {
    const rl = await ctx.checkGeneralLimit(getTrustedClientIp(req));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ syncedLyrics: null, plainLyrics: null, instrumental: false });
      return;
    }

    const parsed = LyricsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Judul lagu diperlukan.' });
      return;
    }

    const dur = parsed.data.durationSec ?? parsed.data.duration ?? 0;
    try {
      const payload = await resolveServerLrclib({
        title: parsed.data.title,
        artist: parsed.data.artist,
        album: parsed.data.album,
        durationSec: dur,
      });
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json(payload);
    } catch {
      res.json({ syncedLyrics: null, plainLyrics: null, instrumental: false });
    }
  });

  app.get('/api/lyrics/v2', async (req: Request, res: Response) => {
    const rl = await ctx.checkGeneralLimit(getTrustedClientIp(req));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ error: 'Terlalu banyak permintaan lirik.' });
      return;
    }

    const parsed = LyricsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Parameter pencarian lirik tidak valid.' });
      return;
    }

    const dur = parsed.data.durationSec ?? parsed.data.duration ?? 0;
    try {
      const payload = await resolveServerLrclib({
        title: parsed.data.title,
        artist: parsed.data.artist,
        album: parsed.data.album,
        durationSec: dur,
      });
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({
        ...payload,
        source: payload.syncedLyrics
          ? 'lrclib-synced'
          : payload.plainLyrics
            ? 'lrclib-plain'
            : null,
      });
    } catch {
      res.status(502).json({ error: 'Gagal mengambil lirik sementara waktu.' });
    }
  });

  // YouTube Captions Endpoint (R36 — manual preferred over auto, strictly sanitized)
  app.get('/api/lyrics/captions/:videoId', async (req: Request, res: Response) => {
    const rl = await ctx.checkGeneralLimit(getTrustedClientIp(req));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ error: 'Terlalu banyak permintaan caption.' });
      return;
    }

    const videoId = String(req.params.videoId || '').trim();
    if (!isValidVideoId(videoId)) {
      res.status(400).json({ error: 'ID video tidak valid.' });
      return;
    }

    const queryParsed = CaptionsQuerySchema.safeParse(req.query);
    if (!queryParsed.success) {
      res.status(400).json({ error: 'Parameter bahasa tidak valid.' });
      return;
    }

    const lang = queryParsed.data.lang || '';
    const cacheKey = `takt:lyrics:cap:${videoId}:${lang.toLowerCase()}`;
    const cached = getCache<unknown>(cacheKey);
    if (cached) {
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json(cached);
      return;
    }

    // Try Piped streams metadata first
    for (const base of PIPED_INSTANCES.slice(0, 3)) {
      try {
        const streamRaw = await fetchCappedText(
          `${base}/streams/${encodeURIComponent(videoId)}`,
          3500,
          MAX_LYRICS_UPSTREAM_BYTES
        );
        const data = JSON.parse(streamRaw) as {
          subtitles?: Array<{
            url?: string;
            code?: string;
            name?: string;
            autoGenerated?: boolean;
            mimeType?: string;
          }>;
        };
        const tracks: CaptionTrackInfo[] = (data.subtitles || [])
          .filter((s): s is Required<Pick<typeof s, 'url'>> & typeof s => Boolean(s.url))
          .map((s) => ({
            url: s.url,
            languageCode: s.code || 'en',
            name: s.name,
            autoGenerated: Boolean(s.autoGenerated),
            format: s.mimeType?.includes('json') ? 'json3' : 'vtt',
          }));
        const chosen = selectBestCaptionTrack(tracks, lang || undefined);
        if (!chosen) continue;

        const safeUrl = isAllowedCaptionHost(chosen.url, new URL(base).origin);
        if (!safeUrl) continue;

        const rawCaption = await fetchCappedText(safeUrl.toString(), 3500, MAX_CAPTION_BYTES);
        const lines = detectAndParseCaptionPayload(rawCaption, chosen.autoGenerated, chosen.format);
        if (lines.length >= 2) {
          const payload = {
            lines,
            isAuto: chosen.autoGenerated,
            language: chosen.languageCode,
            source: chosen.autoGenerated ? 'youtube-caption-auto' : 'youtube-caption-manual',
          };
          setCache(cacheKey, payload, 15 * 60 * 1000, 15 * 60 * 1000);
          res.setHeader('Cache-Control', 'public, max-age=300');
          res.json(payload);
          return;
        }
      } catch {
        // Try next instance
      }
    }

    // Fallback to Invidious captions API
    for (const base of INVIDIOUS_INSTANCES.slice(0, 2)) {
      try {
        const listRaw = await fetchCappedText(
          `${base}/api/v1/captions/${encodeURIComponent(videoId)}`,
          3500,
          MAX_LYRICS_UPSTREAM_BYTES
        );
        const data = JSON.parse(listRaw) as {
          captions?: Array<{ label?: string; language_code?: string; url?: string }>;
        };
        const tracks: CaptionTrackInfo[] = (data.captions || [])
          .filter((c): c is Required<Pick<typeof c, 'url'>> & typeof c => Boolean(c.url))
          .map((c) => ({
            url: c.url.startsWith('http') ? c.url : `${base}${c.url}`,
            languageCode: c.language_code || 'en',
            name: c.label,
            autoGenerated: /auto-generated|otomatis/i.test(c.label || ''),
            format: 'vtt',
          }));
        const chosen = selectBestCaptionTrack(tracks, lang || undefined);
        if (!chosen) continue;

        const safeUrl = isAllowedCaptionHost(chosen.url, new URL(base).origin);
        if (!safeUrl) continue;

        const rawCaption = await fetchCappedText(safeUrl.toString(), 3500, MAX_CAPTION_BYTES);
        const lines = detectAndParseCaptionPayload(rawCaption, chosen.autoGenerated, 'vtt');
        if (lines.length >= 2) {
          const payload = {
            lines,
            isAuto: chosen.autoGenerated,
            language: chosen.languageCode,
            source: chosen.autoGenerated ? 'youtube-caption-auto' : 'youtube-caption-manual',
          };
          setCache(cacheKey, payload, 15 * 60 * 1000, 15 * 60 * 1000);
          res.setHeader('Cache-Control', 'public, max-age=300');
          res.json(payload);
          return;
        }
      } catch {
        // Try next instance
      }
    }

    res.status(404).json({ error: 'Caption tidak ditemukan untuk video ini.', lines: [] });
  });
}
