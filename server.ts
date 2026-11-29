import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import {
  createRateLimiter,
  isSafeMediaUrl,
  isValidRangeHeader,
  isValidVideoId,
  normalizeStreamQuality,
  selectAudioStreamByQuality,
  type StreamQuality,
} from './src/lib/proxySecurity';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface CacheItem {
  expiresAt: number;
  data: unknown;
}
const serverCache = new Map<string, CacheItem>();
const SERVER_CACHE_TTL = 30 * 60 * 1000; // 30 minutes

const checkGeneralLimit = createRateLimiter(120, 60_000);
const checkRecognizeLimit = createRateLimiter(20, 60_000);
const checkProxyLimit = createRateLimiter(240, 60_000);

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function getCache<T>(key: string): T | null {
  const hit = serverCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    serverCache.delete(key);
    return null;
  }
  return hit.data as T;
}

function setCache(key: string, data: unknown) {
  if (serverCache.size > 400) {
    const firstKey = serverCache.keys().next().value;
    if (firstKey) serverCache.delete(firstKey);
  }
  serverCache.set(key, { expiresAt: Date.now() + SERVER_CACHE_TTL, data });
}

async function fetchMediaWithSafeRedirects(
  initialUrl: URL,
  headers: Record<string, string>,
  signal: AbortSignal,
  maxRedirects = 3
): Promise<globalThis.Response> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const res = await fetch(currentUrl.toString(), {
      headers,
      redirect: 'manual',
      signal,
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return res;
      const nextRaw = new URL(loc, currentUrl).toString();
      const safeNext = isSafeMediaUrl(nextRaw);
      if (!safeNext) {
        throw new Error('Redirect target blocked by SSRF allowlist.');
      }
      currentUrl = safeNext;
      continue;
    }

    return res;
  }

  throw new Error('Too many media proxy redirects.');
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4200): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; TAKT-Audio-Lounge/3.0)',
      },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

// Rotating public Piped & Invidious instances
const PIPED_INSTANCES = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.tokhmi.xyz',
  'https://api.piped.projectsegfau.lt',
  'https://pipedapi.leptons.xyz',
];

const INVIDIOUS_INSTANCES = [
  'https://inv.nadeko.net',
  'https://yt.chocolatemoo53.com',
  'https://yewtu.be',
];

interface NormalizedFullTrack {
  id: string;
  videoId?: string;
  title: string;
  artist: string;
  genre: string;
  duration: number;
  artworkUrl: string | null;
  artworkHdUrl: string | null;
  streamUrl: string | null;
  source: 'youtube' | 'audius';
}

function parseDurationText(text: string | undefined): number {
  if (!text) return 0;
  const parts = text
    .trim()
    .split(':')
    .map((p) => parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

/**
 * 1. Search via rotating Piped instances (supports full songs, remixes, covers, live, acoustic)
 */
async function searchViaPiped(
  query: string,
  filter: 'music_songs' | 'videos',
  limit: number
): Promise<NormalizedFullTrack[]> {
  for (const base of PIPED_INSTANCES) {
    try {
      const data = await fetchJsonWithTimeout<{
        items?: Array<{
          url?: string;
          title?: string;
          uploaderName?: string;
          duration?: number;
          thumbnail?: string;
        }>;
      }>(`${base}/search?q=${encodeURIComponent(query)}&filter=${filter}`, 3200);

      const items = (data.items || [])
        .filter((it) => it.url && it.title && (it.duration ?? 0) >= 60 && (it.duration ?? 0) <= 5400)
        .slice(0, limit);

      if (items.length > 0) {
        return items.map((it) => {
          const videoId = (it.url || '').replace(/^\/watch\?v=/, '').split('&')[0];
          const cleanArtist = (it.uploaderName || 'YouTube Audio')
            .replace(/\s*-\s*Topic$/i, '')
            .trim();
          return {
            id: `yt-${videoId}`,
            videoId,
            title: (it.title || 'Untitled').trim(),
            artist: cleanArtist,
            genre: filter === 'music_songs' ? 'Full Audio' : 'Remix / Live',
            duration: it.duration || 210,
            // Always pick lightweight compressed mqdefault (320x180 ~10KB) & hqdefault (~24KB)
            artworkUrl: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
            artworkHdUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            streamUrl: null,
            source: 'youtube',
          };
        });
      }
    } catch {
      // Rotate to next Piped instance
    }
  }
  return [];
}

/**
 * 2. Search via rotating Invidious instances
 */
async function searchViaInvidious(query: string, limit: number): Promise<NormalizedFullTrack[]> {
  for (const base of INVIDIOUS_INSTANCES) {
    try {
      const list = await fetchJsonWithTimeout<
        Array<{
          videoId?: string;
          title?: string;
          author?: string;
          lengthSeconds?: number;
        }>
      >(`${base}/api/v1/search?q=${encodeURIComponent(query)}&type=video`, 3000);

      const valid = list
        .filter((v) => v.videoId && v.title && (v.lengthSeconds ?? 0) >= 60 && (v.lengthSeconds ?? 0) <= 5400)
        .slice(0, limit);

      if (valid.length > 0) {
        return valid.map((v) => ({
          id: `yt-${v.videoId}`,
          videoId: v.videoId,
          title: (v.title || 'Untitled').trim(),
          artist: (v.author || 'YouTube Audio').replace(/\s*-\s*Topic$/i, '').trim(),
          genre: 'Full Audio',
          duration: v.lengthSeconds || 210,
          artworkUrl: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
          artworkHdUrl: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
          streamUrl: null,
          source: 'youtube',
        }));
      }
    } catch {
      // Rotate next Invidious
    }
  }
  return [];
}

/**
 * 3. Ultra-reliable direct YouTube search parser fallback (returns full-length 3-60+ min tracks)
 */
async function searchViaYouTubePage(query: string, limit: number): Promise<NormalizedFullTrack[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=en`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        signal: controller.signal,
      }
    );
    if (!res.ok) return [];
    const html = await res.text();
    const match = html.match(/var ytInitialData\s*=\s*(\{.+?\});<\/script>/s);
    if (!match) return [];

    const data = JSON.parse(match[1]) as {
      contents?: {
        twoColumnSearchResultsRenderer?: {
          primaryContents?: {
            sectionListRenderer?: {
              contents?: Array<{
                itemSectionRenderer?: {
                  contents?: Array<{
                    videoRenderer?: {
                      videoId?: string;
                      title?: { runs?: Array<{ text?: string }> };
                      ownerText?: { runs?: Array<{ text?: string }> };
                      lengthText?: { simpleText?: string };
                    };
                  }>;
                };
              }>;
            };
          };
        };
      };
    };

    const sections =
      data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
        ?.contents || [];

    const tracks: NormalizedFullTrack[] = [];
    const seen = new Set<string>();

    for (const sec of sections) {
      const items = sec.itemSectionRenderer?.contents || [];
      for (const item of items) {
        const vr = item.videoRenderer;
        if (!vr?.videoId || seen.has(vr.videoId)) continue;
        const duration = parseDurationText(vr.lengthText?.simpleText);
        // Full-length tracks only (60s to 90 min — excludes YouTube Shorts & livestreams)
        if (duration < 60 || duration > 5400) continue;

        const title = (vr.title?.runs || []).map((r) => r.text || '').join('').trim();
        const artist = (vr.ownerText?.runs || [])
          .map((r) => r.text || '')
          .join('')
          .replace(/\s*-\s*Topic$/i, '')
          .trim();
        if (!title) continue;

        seen.add(vr.videoId);
        tracks.push({
          id: `yt-${vr.videoId}`,
          videoId: vr.videoId,
          title,
          artist: artist || 'YouTube Audio',
          genre: 'Full Audio',
          duration,
          artworkUrl: `https://i.ytimg.com/vi/${vr.videoId}/mqdefault.jpg`,
          artworkHdUrl: `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`,
          streamUrl: null,
          source: 'youtube',
        });

        if (tracks.length >= limit) break;
      }
      if (tracks.length >= limit) break;
    }

    return tracks;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 4. Audius Open Discovery API full-length MP3 search
 */
async function searchViaAudius(query: string, limit: number): Promise<NormalizedFullTrack[]> {
  try {
    const res = await fetchJsonWithTimeout<{
      data?: Array<{
        id?: string;
        title?: string;
        genre?: string;
        duration?: number;
        user?: { name?: string; handle?: string };
        artwork?: { '150x150'?: string; '480x480'?: string } | null;
      }>;
    }>(
      `https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(
        query
      )}&limit=${limit}&app_name=TAKT_AUDIO_LOUNGE`,
      4000
    );

    return (res.data || [])
      .filter((t) => t.id && t.title && (t.duration ?? 0) >= 60)
      .map((t) => ({
        id: `audius-${t.id}`,
        title: (t.title || 'Untitled').trim(),
        artist: (t.user?.name || t.user?.handle || 'Audius Artist').trim(),
        genre: t.genre || 'Audius Full',
        duration: t.duration || 180,
        artworkUrl: t.artwork?.['150x150'] || t.artwork?.['480x480'] || null,
        artworkHdUrl: t.artwork?.['480x480'] || t.artwork?.['150x150'] || null,
        streamUrl: `https://api.audius.co/v1/tracks/${encodeURIComponent(
          t.id!
        )}/stream?app_name=TAKT_AUDIO_LOUNGE`,
        source: 'audius',
      }));
  } catch {
    return [];
  }
}

/**
 * Resolves a direct audio stream URL for a YouTube videoId using rotating Piped & Invidious nodes.
 */
async function resolveDirectAudioForVideo(
  videoId: string,
  quality: StreamQuality = 'normal'
): Promise<{
  streamUrl: string;
  duration?: number;
  providerLabel: string;
} | null> {
  // Try Piped instances
  for (const base of PIPED_INSTANCES) {
    try {
      const data = await fetchJsonWithTimeout<{
        duration?: number;
        audioStreams?: Array<{ url?: string; mimeType?: string; bitrate?: number }>;
      }>(`${base}/streams/${encodeURIComponent(videoId)}`, 3000);

      const chosen = selectAudioStreamByQuality(data.audioStreams || [], quality);
      if (chosen?.url) {
        return {
          streamUrl: chosen.url,
          duration: data.duration,
          providerLabel: 'Piped Full Audio',
        };
      }
    } catch {
      // Rotate next Piped
    }
  }

  // Try Invidious instances
  for (const base of INVIDIOUS_INSTANCES) {
    try {
      const data = await fetchJsonWithTimeout<{
        lengthSeconds?: number;
        adaptiveFormats?: Array<{ url?: string; type?: string; bitrate?: string }>;
      }>(`${base}/api/v1/videos/${encodeURIComponent(videoId)}`, 3000);

      const audio = (data.adaptiveFormats || [])
        .filter((f) => f.url && f.type?.startsWith('audio/'))
        .map((f) => ({
          url: f.url,
          mimeType: f.type,
          bitrate: Number(f.bitrate || 0),
        }));
      const chosen = selectAudioStreamByQuality(audio, quality);
      if (chosen?.url) {
        return {
          streamUrl: chosen.url,
          duration: data.lengthSeconds,
          providerLabel: 'Invidious Full Audio',
        };
      }
    } catch {
      // Rotate next Invidious
    }
  }

  return null;
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  async function searchCatalogCombined(
    q: string,
    mode: string,
    limit: number
  ): Promise<{ tracks: NormalizedFullTrack[]; source: string }> {
    const pipedFilter: 'music_songs' | 'videos' =
      mode === 'remix' || mode === 'acoustic' ? 'videos' : 'music_songs';

    let ytTracks = await searchViaPiped(q, pipedFilter, limit);
    let sourceLabel = 'piped';

    if (ytTracks.length === 0) {
      ytTracks = await searchViaInvidious(q, limit);
      sourceLabel = 'invidious';
    }
    if (ytTracks.length === 0) {
      ytTracks = await searchViaYouTubePage(q, limit);
      sourceLabel = 'youtube';
    }

    const audiusLimit = ytTracks.length < 4 ? limit : Math.min(4, Math.ceil(limit / 3));
    const audiusTracks = await searchViaAudius(q, audiusLimit);

    const seen = new Set<string>();
    const combined: NormalizedFullTrack[] = [];
    for (const t of [...ytTracks, ...audiusTracks]) {
      const sig = t.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 28);
      if (seen.has(t.id) || (sig && seen.has(sig))) continue;
      seen.add(t.id);
      if (sig) seen.add(sig);
      combined.push(t);
    }

    return {
      tracks: combined.slice(0, limit),
      source: ytTracks.length > 0 ? sourceLabel : 'audius',
    };
  }

  // 1. Full-Length Multi-Source Global Search (Piped -> Invidious -> YouTube Page + Audius backup)
  app.get('/api/catalog/search', async (req: Request, res: Response) => {
    const rl = checkGeneralLimit(getClientIp(req));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ tracks: [], error: 'Terlalu banyak permintaan. Coba lagi sebentar.' });
      return;
    }

    const q = String(req.query.q || '').trim().slice(0, 160);
    const mode = String(req.query.mode || 'all'); // all | trending | official | remix | acoustic | instrumental
    const limit = Math.min(20, Math.max(4, Number(req.query.limit) || 14));

    if (!q) {
      res.status(400).json({ tracks: [], error: 'Kata kunci wajib diisi.' });
      return;
    }

    const cacheKey = `fullsearch_v4:${mode}:${limit}:${q.toLowerCase()}`;
    const cached = getCache<{ tracks: NormalizedFullTrack[]; source: string }>(cacheKey);
    if (cached) {
      res.setHeader('X-TAKT-Cache', 'HIT');
      res.json(cached);
      return;
    }

    const payload = await searchCatalogCombined(q, mode, limit);

    if (payload.tracks.length > 0) {
      setCache(cacheKey, payload);
    }
    res.setHeader('X-TAKT-Cache', 'MISS');
    res.json(payload);
  });

  // 1b. TAKT LISTEN Layer 1: Acoustic Fingerprint via AudD Public Trial API (graceful fallback on quota limit)
  app.post(
    '/api/recognize/audio',
    express.json({ limit: '4mb' }),
    async (req: Request, res: Response) => {
      const rl = checkRecognizeLimit(getClientIp(req));
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        res.status(429).json({ matched: false, error: 'Batas deteksi audio sementara tercapai.' });
        return;
      }

      const body = req.body as { audioBase64?: unknown; mimeType?: unknown };
      if (typeof body?.audioBase64 !== 'string' || body.audioBase64.length < 256) {
        res.status(400).json({ matched: false, error: 'Sampel audio terlalu pendek atau tidak valid.' });
        return;
      }

      // Enforce strict base64 format & max decoded size (~2.6 MB)
      const cleanedB64 = body.audioBase64.replace(/^data:audio\/[a-z0-9.+-]+;base64,/i, '').trim();
      if (cleanedB64.length > 3_600_000 || !/^[A-Za-z0-9+/=]+$/.test(cleanedB64)) {
        res.status(400).json({ matched: false, error: 'Format sampel audio tidak valid.' });
        return;
      }

      const allowedMime =
        typeof body.mimeType === 'string' && /^audio\/(webm|mp4|mpeg|ogg|wav)/i.test(body.mimeType)
          ? body.mimeType.split(';')[0]
          : 'audio/webm';

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);

      try {
        const audioBuffer = Buffer.from(cleanedB64, 'base64');
        const ext = allowedMime.includes('mp4')
          ? 'm4a'
          : allowedMime.includes('ogg')
            ? 'ogg'
            : allowedMime.includes('wav')
              ? 'wav'
              : 'webm';

        const form = new FormData();
        // Public trial mode uses 'test' unless a server-side AUDD_API_TOKEN env var is configured
        form.append('api_token', process.env.AUDD_API_TOKEN || 'test');
        form.append('file', new Blob([audioBuffer], { type: allowedMime }), `sample.${ext}`);

        const auddRes = await fetch('https://api.audd.io/', {
          method: 'POST',
          body: form,
          signal: controller.signal,
        });

        if (!auddRes.ok) {
          res.json({ matched: false, quotaLimited: true });
          return;
        }

        const data = (await auddRes.json()) as {
          status?: string;
          error?: { error_code?: number; error_message?: string };
          result?: {
            title?: string;
            artist?: string;
            album?: string;
          } | null;
        };

        if (data.status === 'error') {
          const code = data.error?.error_code;
          const isQuota = code === 900 || code === 901 || /limit|token|daily/i.test(data.error?.error_message || '');
          res.json({
            matched: false,
            quotaLimited: isQuota,
            reason: isQuota ? 'Kuota publik AudD sedang padat — beralih ke pencocokan lirik.' : undefined,
          });
          return;
        }

        if (data.result?.title) {
          const title = String(data.result.title).trim();
          const artist = String(data.result.artist || '').trim();
          const catalog = await searchCatalogCombined(`${title} ${artist}`.trim(), 'official', 6);
          res.json({
            matched: true,
            title,
            artist: artist || 'Unknown Artist',
            album: data.result.album ? String(data.result.album).trim() : undefined,
            method: 'audd',
            confidenceLabel: 'Sidik Jari Akustik (AudD)',
            tracks: catalog.tracks,
          });
          return;
        }

        res.json({ matched: false, quotaLimited: false });
      } catch {
        res.json({ matched: false, quotaLimited: true });
      } finally {
        clearTimeout(timer);
      }
    }
  );

  // 1c. TAKT LISTEN Layer 2: Speech-to-Lyric & Hum Phrase Matcher via LRCLIB + TAKT Full Catalog
  app.get('/api/recognize/lyrics', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim().slice(0, 220);
    if (q.length < 3) {
      res.status(400).json({ matched: false, error: 'Potongan lirik terlalu singkat.' });
      return;
    }

    const cacheKey = `rec_lrc_v1:${q.toLowerCase()}`;
    const cached = getCache<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const lrcList = await fetchJsonWithTimeout<
        Array<{
          trackName?: string;
          artistName?: string;
          albumName?: string;
          plainLyrics?: string | null;
          syncedLyrics?: string | null;
        }>
      >(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, 5000);

      const valid = (lrcList || []).filter((item) => item.trackName && item.artistName);
      if (valid.length > 0) {
        const words = q
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 2);

        const scored = valid
          .map((item) => {
            const corpus = `${item.trackName} ${item.artistName} ${item.plainLyrics || ''}`.toLowerCase();
            let score = 0;
            if (corpus.includes(q.toLowerCase())) score += 10;
            for (const w of words) {
              if (corpus.includes(w)) score += 1;
            }
            return { item, score };
          })
          .sort((a, b) => b.score - a.score);

        const best = scored[0].item;
        const title = String(best.trackName).trim();
        const artist = String(best.artistName).trim();

        // Extract a short matching snippet from plainLyrics if available
        let matchedSnippet: string | undefined;
        if (best.plainLyrics) {
          const lines = best.plainLyrics.split('\n').map((l) => l.trim()).filter(Boolean);
          const hitLine = lines.find((line) =>
            words.some((w) => w.length >= 3 && line.toLowerCase().includes(w))
          );
          if (hitLine) matchedSnippet = hitLine.slice(0, 110);
        }

        const catalog = await searchCatalogCombined(`${title} ${artist}`, 'official', 6);
        const payload = {
          matched: true,
          title,
          artist,
          album: best.albumName ? String(best.albumName).trim() : undefined,
          method: 'lrclib',
          confidenceLabel: 'Pencocokan Lirik (LRCLIB)',
          matchedSnippet,
          tracks: catalog.tracks,
        };
        setCache(cacheKey, payload);
        res.json(payload);
        return;
      }
    } catch {
      // Fall through to direct catalog search
    }

    // Fallback: Direct full-catalog match on heard words/title
    const direct = await searchCatalogCombined(q, 'all', 6);
    if (direct.tracks.length > 0) {
      const top = direct.tracks[0];
      const payload = {
        matched: true,
        title: top.title,
        artist: top.artist,
        method: 'catalog',
        confidenceLabel: 'Katalog Penuh TAKT',
        tracks: direct.tracks,
      };
      setCache(cacheKey, payload);
      res.json(payload);
      return;
    }

    res.json({ matched: false, tracks: [] });
  });

  // 2. Full-Length Direct Stream Resolver (Piped -> Invidious -> Audius match, ZERO 30s previews!)
  app.get('/api/resolve-full-stream', async (req: Request, res: Response) => {
    const rl = checkGeneralLimit(getClientIp(req));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ error: 'Terlalu banyak permintaan stream.' });
      return;
    }

    const rawVideoId = String(req.query.videoId || '').trim();
    const videoId = rawVideoId && isValidVideoId(rawVideoId) ? rawVideoId : '';
    const title = String(req.query.title || '').trim().slice(0, 180);
    const artist = String(req.query.artist || '').trim().slice(0, 120);
    const quality = normalizeStreamQuality(req.query.quality);

    if (rawVideoId && !videoId) {
      res.status(400).json({ error: 'ID video tidak valid.' });
      return;
    }

    const cacheKey = `fullstream:${quality}:${videoId || `${title}:${artist}`.toLowerCase()}`;
    const cached = getCache<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    if (videoId) {
      const direct = await resolveDirectAudioForVideo(videoId, quality);
      if (direct) {
        const result = {
          mode: 'direct-audio',
          streamUrl: direct.streamUrl,
          duration: direct.duration,
          providerLabel: direct.providerLabel,
        };
        setCache(cacheKey, result);
        res.json(result);
        return;
      }
    }

    // Check Audius for an exact full-length MP3 match (especially useful for Offline Save!)
    if (title) {
      const audiusMatches = await searchViaAudius(`${title} ${artist}`.trim(), 5);
      const norm = title.toLowerCase().replace(/[^a-z0-9]/g, '');
      const exact = audiusMatches.find((t) => {
        const cand = t.title.toLowerCase().replace(/[^a-z0-9]/g, '');
        return cand && norm && (cand.includes(norm.slice(0, 12)) || norm.includes(cand.slice(0, 12)));
      });
      if (exact?.streamUrl) {
        const result = {
          mode: 'direct-audio',
          streamUrl: exact.streamUrl,
          duration: exact.duration,
          providerLabel: 'Audius Full MP3',
        };
        setCache(cacheKey, result);
        res.json(result);
        return;
      }
    }

    // Fallback: Tell client to engage the Full-Length YouTube Audio Player for this videoId (3-60+ min!)
    if (videoId) {
      res.json({
        mode: 'youtube-iframe',
        videoId,
        providerLabel: 'YouTube Full Audio',
      });
      return;
    }

    res.status(404).json({ error: 'Stream audio penuh tidak ditemukan.' });
  });

  // 3. LRCLIB Synchronized Lyrics Endpoint
  app.get('/api/lyrics', async (req: Request, res: Response) => {
    const title = String(req.query.title || '').trim();
    const artist = String(req.query.artist || '').trim();
    const duration = Number(req.query.duration) || 0;

    if (!title) {
      res.status(400).json({ error: 'Judul lagu diperlukan.' });
      return;
    }

    // Strip YouTube noise like "(Official Music Video)", "[Remix]", "ft. X", "| Live"
    const cleanTitle = title
      .replace(/\s*[\(\[](official|video|audio|lyric|lirik|mv|hd|4k|live|remix|dj|slowed|reverb|cover|feat|ft)[^\)\]]*[\)\]]/gi, '')
      .replace(/\s*[\|•-]\s*(official|dc musik|live|remix|cover|musik).*$/i, '')
      .trim();
    const cleanArtist = artist
      .replace(/\s*(official|music|channel|vevo|topic)$/i, '')
      .split(/[,&]|feat\.|ft\.|x\s/i)[0]
      .trim();

    const cacheKey = `lyrics:${cleanTitle.toLowerCase()}::${cleanArtist.toLowerCase()}`;
    const cached = getCache<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const params = new URLSearchParams({ track_name: cleanTitle, artist_name: cleanArtist });
      if (duration >= 60 && duration <= 900) {
        params.set('duration', String(Math.round(duration)));
      }
      const exact = await fetchJsonWithTimeout<{
        syncedLyrics?: string | null;
        plainLyrics?: string | null;
        instrumental?: boolean;
      }>(`https://lrclib.net/api/get?${params.toString()}`, 4000);

      const payload = {
        syncedLyrics: exact.syncedLyrics || null,
        plainLyrics: exact.plainLyrics || null,
        instrumental: Boolean(exact.instrumental),
      };
      setCache(cacheKey, payload);
      res.json(payload);
      return;
    } catch {
      try {
        const list = await fetchJsonWithTimeout<
          Array<{
            syncedLyrics?: string | null;
            plainLyrics?: string | null;
            instrumental?: boolean;
          }>
        >(`https://lrclib.net/api/search?q=${encodeURIComponent(cleanTitle)}`, 4000);

        const best = list.find((item) => item.syncedLyrics) || list[0];
        const payload = best
          ? {
              syncedLyrics: best.syncedLyrics || null,
              plainLyrics: best.plainLyrics || null,
              instrumental: Boolean(best.instrumental),
            }
          : { syncedLyrics: null, plainLyrics: null, instrumental: false };
        setCache(cacheKey, payload);
        res.json(payload);
        return;
      } catch {
        res.json({ syncedLyrics: null, plainLyrics: null, instrumental: false });
      }
    }
  });

  // 4. SSRF-Safe Media & Thumbnail Proxy (validates every redirect hop, Range header, and timeout)
  app.get('/api/media-proxy', async (req: Request, res: Response) => {
    const rl = checkProxyLimit(getClientIp(req));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ error: 'Terlalu banyak permintaan media.' });
      return;
    }

    const rawUrl = String(req.query.url || '').trim();
    const safeUrl = isSafeMediaUrl(rawUrl);
    if (!safeUrl) {
      res.status(400).json({ error: 'URL media tidak valid.' });
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);
    req.on('close', () => {
      clearTimeout(timeout);
      controller.abort();
    });

    try {
      const forwardHeaders: Record<string, string> = {
        'User-Agent': 'Mozilla/5.0 (compatible; TAKT-Audio-Lounge/3.0)',
      };
      if (typeof req.headers.range === 'string') {
        if (!isValidRangeHeader(req.headers.range)) {
          res.status(400).json({ error: 'Header Range tidak valid.' });
          return;
        }
        forwardHeaders.Range = req.headers.range;
      }

      const upstream = await fetchMediaWithSafeRedirects(safeUrl, forwardHeaders, controller.signal);
      clearTimeout(timeout);

      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).end();
        return;
      }

      res.status(upstream.status);
      const copyHeaders = [
        'content-type',
        'content-length',
        'content-range',
        'accept-ranges',
        'cache-control',
      ];
      for (const h of copyHeaders) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }
      res.setHeader('Access-Control-Allow-Origin', '*');

      if (!upstream.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
        else res.end();
      });
      nodeStream.pipe(res);
    } catch {
      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(502).json({ error: 'Gagal meneruskan aliran media.' });
      }
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build belum tersedia.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TAKT Spatial Acoustic Lounge server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start TAKT server:', err);
  process.exit(1);
});
