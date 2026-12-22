import express from 'express';
import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import { isSafePlaylistImportUrl } from '../../../src/lib/proxySecurity.js';
import { getTrustedClientIp, isValidAudioMagicBytes } from '../../limits.js';
import {
  extractJsonBetweenMarkers,
  fetchHtmlWithSafeRedirects,
  fetchJsonWithTimeout,
  fetchTextWithSafeRedirects,
  getCache,
  PIPED_INSTANCES,
  sendJsonWithEtag,
  serverQuotaGuard,
  setCache,
  validateSafeUpstreamUrl,
  type NormalizedServerTrack,
  type ServerRouteContext,
} from '../shared.js';
import { searchCatalogCombined } from './searchHandler.js';

const ImportPlaylistBodySchema = z.object({
  url: z.string().trim().min(8).max(512),
});

const AcoustIdBodySchema = z.object({
  fingerprint: z.string().trim().min(16).max(32_768),
  duration: z.coerce.number().int().min(1).max(7200),
});

export interface ServerRadioStation {
  id: string;
  name: string;
  country: string;
  tags: string[];
  streamUrl: string;
  bitrateKbps: number;
}

export const CURATED_SERVER_RADIO_STATIONS: readonly ServerRadioStation[] = [
  {
    id: 'id-rri-pro1-jkt',
    name: 'RRI Pro 1 Jakarta',
    country: 'ID',
    tags: ['berita', 'pop indonesia', 'nasional'],
    streamUrl: 'https://stream-node0.rri.co.id/streaming/14/9014/rrijakartapro1.mp3',
    bitrateKbps: 128,
  },
  {
    id: 'id-rri-pro2-jkt',
    name: 'RRI Pro 2 Jakarta',
    country: 'ID',
    tags: ['hits', 'anak muda', 'pop'],
    streamUrl: 'https://stream-node0.rri.co.id/streaming/14/9015/rrijakartapro2.mp3',
    bitrateKbps: 128,
  },
  {
    id: 'id-rri-pro3',
    name: 'RRI Pro 3 Nasional',
    country: 'ID',
    tags: ['berita', 'nasional', 'talk'],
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
    id: 'id-delta-fm',
    name: 'Delta FM Indonesia',
    country: 'ID',
    tags: ['easy listening', 'pop', '90s'],
    streamUrl: 'https://22243.live.streamtheworld.com/DELTA_FM.mp3',
    bitrateKbps: 128,
  },
  {
    id: 'id-hardrock-fm',
    name: 'Hard Rock FM Jakarta',
    country: 'ID',
    tags: ['rock', 'lifestyle', 'pop'],
    streamUrl: 'https://n09.radiojar.com/7csmg90fuqruv',
    bitrateKbps: 128,
  },
  {
    id: 'somafm-groovesalad',
    name: 'SomaFM Groove Salad',
    country: 'US',
    tags: ['ambient', 'chillout', 'downtempo'],
    streamUrl: 'https://ice2.somafm.com/groovesalad-128-mp3',
    bitrateKbps: 128,
  },
];

function stripXmlTags(input: string, maxLen: number): string {
  return String(input || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function parseServerPodcastRss(xml: string, feedUrl: string) {
  const channelTitleMatch = xml.match(/<channel>[\s\S]*?<title>([\s\S]*?)<\/title>/i);
  const channelAuthorMatch = xml.match(/<itunes:author>([\s\S]*?)<\/itunes:author>/i);
  const channelImgMatch = xml.match(/<itunes:image[^>]+href=["'](https:\/\/[^"']+)["']/i);
  const showTitle = stripXmlTags(channelTitleMatch?.[1] || 'Podcast RSS', 100);
  const showAuthor = stripXmlTags(channelAuthorMatch?.[1] || 'Podcast', 80);
  const artworkUrl = channelImgMatch?.[1] || null;

  const items = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
  const episodes: Array<{
    id: string;
    title: string;
    author: string;
    audioUrl: string;
    durationSec: number;
    publishedAt: string;
    artworkUrl: string | null;
  }> = [];

  for (let i = 0; i < items.length && episodes.length < 25; i++) {
    const block = items[i];
    const encMatch = block.match(/<enclosure[^>]+url=["'](https:\/\/[^"']+)["']/i);
    if (!encMatch?.[1] || !validateSafeUpstreamUrl(encMatch[1])) continue;
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const durMatch = block.match(/<itunes:duration>([^<]+)<\/itunes:duration>/i);
    const pubMatch = block.match(/<pubDate>([^<]+)<\/pubDate>/i);

    let durationSec = 1800;
    const rawDur = (durMatch?.[1] || '').trim();
    if (/^\d+$/.test(rawDur)) {
      durationSec = Math.max(30, Math.min(14_400, Number(rawDur)));
    } else if (/^\d+:\d{2}(:\d{2})?$/.test(rawDur)) {
      const parts = rawDur.split(':').map(Number);
      durationSec = parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
    }

    episodes.push({
      id: `rss-${i}-${Buffer.from(feedUrl).toString('base64url').slice(0, 10)}`,
      title: stripXmlTags(titleMatch?.[1] || `Episode ${i + 1}`, 120),
      author: showAuthor,
      audioUrl: encMatch[1],
      durationSec,
      publishedAt: (pubMatch?.[1] || '').trim().slice(0, 28),
      artworkUrl,
    });
  }

  return { title: showTitle, author: showAuthor, artworkUrl, feedUrl, episodes };
}

export function registerRadioPodcastAndImportRoutes(app: Express, ctx: ServerRouteContext): void {
  // 1. Curated + Live Radio Directory (/api/catalog/radio)
  app.get('/api/catalog/radio', async (req: Request, res: Response) => {
    const rl = await ctx.checkGeneralLimit(getTrustedClientIp(req));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ stations: [], error: 'Terlalu banyak permintaan radio.' });
      return;
    }

    const country = String(req.query.country || 'ID').trim().toUpperCase().slice(0, 2);
    const q = String(req.query.q || '').trim().toLowerCase().slice(0, 60);
    const filtered = CURATED_SERVER_RADIO_STATIONS.filter((st) => {
      if (country && country !== 'ALL' && st.country !== country) return false;
      if (!q) return true;
      return (
        st.name.toLowerCase().includes(q) ||
        st.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    sendJsonWithEtag(
      req,
      res,
      { stations: filtered.length > 0 ? filtered : CURATED_SERVER_RADIO_STATIONS },
      'public, max-age=180, stale-while-revalidate=600'
    );
  });

  // 2. Safe Custom Podcast RSS Parser Endpoint (/api/catalog/podcast-rss) with strict SSRF guard
  app.get('/api/catalog/podcast-rss', async (req: Request, res: Response) => {
    const rl = await ctx.checkGeneralLimit(getTrustedClientIp(req));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ error: 'Terlalu banyak permintaan RSS podcast.' });
      return;
    }

    const rawUrl = String(req.query.url || '').trim();
    const safeUrl = validateSafeUpstreamUrl(rawUrl);
    if (!safeUrl) {
      res.status(400).json({ error: 'URL RSS podcast tidak valid atau diblokir kebijakan keamanan.' });
      return;
    }

    const cacheKey = `pod_rss_v1:${safeUrl.toString()}`;
    const cached = getCache<unknown>(cacheKey);
    if (cached) {
      sendJsonWithEtag(req, res, cached, 'public, max-age=180, stale-while-revalidate=600');
      return;
    }

    try {
      const { text } = await fetchTextWithSafeRedirects(safeUrl.toString(), {
        timeoutMs: 4500,
        maxBytes: 1_500_000,
        maxRedirects: 3,
        headers: { Accept: 'application/rss+xml, application/xml, text/xml;q=0.9' },
      });
      const parsed = parseServerPodcastRss(text, safeUrl.toString());
      setCache(cacheKey, parsed, 10 * 60 * 1000);
      sendJsonWithEtag(req, res, parsed, 'public, max-age=180, stale-while-revalidate=600');
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code.startsWith('SSRF_BLOCKED')) {
        res.status(403).json({ error: 'Alamat tujuan RSS diblokir demi keamanan.' });
        return;
      }
      res.status(502).json({ error: 'Gagal memuat feed RSS podcast.' });
    }
  });

  // 3. Listen Layer 3 (Optional): Acoustic Fingerprint via AudD
  app.post(
    '/api/recognize/audio',
    express.json({ limit: '4mb' }),
    async (req: Request, res: Response) => {
      const clientIp = getTrustedClientIp(req);
      const rl = await ctx.checkRecognizeLimit(clientIp);
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        res.status(429).json({ matched: false, error: 'Batas deteksi audio sementara tercapai.' });
        return;
      }
      const dailyRl = await ctx.checkRecognizeDailyLimit(clientIp);
      if (!dailyRl.allowed) {
        res.setHeader('Retry-After', String(dailyRl.retryAfterSec));
        res.status(429).json({ matched: false, error: 'Batas harian deteksi audio untuk perangkat ini tercapai.' });
        return;
      }

      const auddToken = process.env.AUDD_API_TOKEN?.trim();
      if (!auddToken) {
        res.status(503).json({
          matched: false,
          notConfigured: true,
          error: 'Deteksi AudD tidak aktif pada server ini. Gunakan sidik jari AcoustID atau lirik.',
        });
        return;
      }
      if (!serverQuotaGuard.consume('audd', 1)) {
        res.status(503).json({
          matched: false,
          quotaLimited: true,
          error: 'Kuota harian server habis, memakai sumber langsung.',
        });
        return;
      }

      const body = req.body as { audioBase64?: unknown; mimeType?: unknown; durationSec?: unknown };
      if (typeof body?.audioBase64 !== 'string' || body.audioBase64.length < 256) {
        res.status(400).json({ matched: false, error: 'Sampel audio terlalu pendek atau tidak valid.' });
        return;
      }

      const durationSec = Number(body?.durationSec || 0);
      if (durationSec > 20) {
        res.status(400).json({ matched: false, error: 'Durasi sampel audio melebihi batas (maks. 20 detik).' });
        return;
      }

      const cleanedB64 = body.audioBase64.replace(/^data:audio\/[a-z0-9.+-]+;base64,/i, '').trim();
      if (cleanedB64.length > 3_600_000 || !/^[A-Za-z0-9+/=]+$/.test(cleanedB64)) {
        res.status(400).json({ matched: false, error: 'Format sampel audio tidak valid.' });
        return;
      }

      const audioBuffer = Buffer.from(cleanedB64, 'base64');
      if (!isValidAudioMagicBytes(audioBuffer)) {
        res.status(400).json({ matched: false, error: 'Header berkas audio tidak dikenali.' });
        return;
      }

      const allowedMime =
        typeof body.mimeType === 'string' && /^audio\/(webm|mp4|mpeg|ogg|wav)/i.test(body.mimeType)
          ? body.mimeType.split(';')[0]
          : 'audio/webm';

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);

      try {
        const ext = allowedMime.includes('mp4')
          ? 'm4a'
          : allowedMime.includes('ogg')
            ? 'ogg'
            : allowedMime.includes('wav')
              ? 'wav'
              : 'webm';

        const form = new FormData();
        form.append('api_token', auddToken);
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
          result?: { title?: string; artist?: string; album?: string } | null;
        };

        if (data.status === 'error') {
          const code = data.error?.error_code;
          const isQuota = code === 900 || code === 901;
          res.json({
            matched: false,
            quotaLimited: isQuota,
            reason: isQuota ? 'Kuota AudD sedang padat — beralih ke pencocokan lirik.' : 'Deteksi AudD tidak dapat diproses.',
          });
          return;
        }

        if (data.result?.title) {
          const title = String(data.result.title).trim();
          const artist = String(data.result.artist || '').trim();
          const catalog = await searchCatalogCombined(`${title} ${artist}`.trim(), 'all', 8);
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

  // 4. Listen Layer 1 (Free): On-device Chromaprint fingerprint -> AcoustID lookup
  app.post('/api/recognize/acoustid', async (req: Request, res: Response) => {
    const clientIp = getTrustedClientIp(req);
    const rl = await ctx.checkRecognizeLimit(clientIp);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ matched: false, error: 'Terlalu banyak permintaan AcoustID.' });
      return;
    }

    const apiKey = process.env.ACOUSTID_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        matched: false,
        notConfigured: true,
        error: 'Kunci AcoustID belum dikonfigurasi pada server.',
      });
      return;
    }
    if (!serverQuotaGuard.consume('acoustid', 1)) {
      res.status(503).json({
        matched: false,
        quotaLimited: true,
        error: 'Kuota harian AcoustID server habis.',
      });
      return;
    }

    const parsed = AcoustIdBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ matched: false, error: 'Sidik jari atau durasi tidak valid.' });
      return;
    }

    try {
      const params = new URLSearchParams({
        client: apiKey,
        meta: 'recordings',
        duration: String(parsed.data.duration),
        fingerprint: parsed.data.fingerprint,
      });
      const data = await fetchJsonWithTimeout<{
        status?: string;
        results?: Array<{
          score?: number;
          recordings?: Array<{ title?: string; artists?: Array<{ name?: string }> }>;
        }>;
      }>(`https://api.acoustid.org/v2/lookup?${params.toString()}`, 5000);

      const bestRecording = data.results
        ?.sort((a, b) => (b.score || 0) - (a.score || 0))
        .flatMap((r) => r.recordings || [])
        .find((rec) => rec.title);

      if (!bestRecording?.title) {
        res.json({ matched: false, tracks: [] });
        return;
      }

      const title = bestRecording.title.trim();
      const artist = (bestRecording.artists || []).map((a) => a.name).filter(Boolean).join(', ') || 'Unknown Artist';
      const catalog = await searchCatalogCombined(`${title} ${artist}`.trim(), 'all', 8);
      res.json({
        matched: true,
        title,
        artist,
        method: 'acoustid',
        confidenceLabel: 'Sidik Jari Akustik (AcoustID)',
        tracks: catalog.tracks,
      });
    } catch {
      res.status(502).json({ matched: false, error: 'Gagal menghubungi AcoustID.' });
    }
  });

  // 5. Listen Layer 2: Lyric / Hum Phrase Matcher via LRCLIB + Full Catalog
  app.get('/api/recognize/lyrics', async (req: Request, res: Response) => {
    const rl = await ctx.checkRecognizeLimit(getTrustedClientIp(req));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ matched: false, error: 'Terlalu banyak permintaan.' });
      return;
    }

    const q = String(req.query.q || '').trim().slice(0, 220);
    if (q.length < 3) {
      res.status(400).json({ matched: false, error: 'Potongan lirik terlalu singkat.' });
      return;
    }

    const cacheKey = `rec_lrc_v2:${q.toLowerCase()}`;
    const cached = getCache<unknown>(cacheKey);
    if (cached) {
      res.setHeader('Cache-Control', 'public, max-age=120');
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
        }>
      >(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, 4500);

      const valid = (lrcList || []).filter((item) => item.trackName && item.artistName);
      if (valid.length > 0) {
        const words = q
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s]/gu, ' ')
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

        let matchedSnippet: string | undefined;
        if (best.plainLyrics) {
          const lines = best.plainLyrics.split('\n').map((l) => l.trim()).filter(Boolean);
          const hitLine = lines.find((line) =>
            words.some((w) => w.length >= 3 && line.toLowerCase().includes(w))
          );
          if (hitLine) matchedSnippet = hitLine.slice(0, 110);
        }

        const catalog = await searchCatalogCombined(`${title} ${artist}`, 'all', 8);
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
        res.setHeader('Cache-Control', 'public, max-age=120');
        res.json(payload);
        return;
      }
    } catch {
      // Fall through to catalog search
    }

    const direct = await searchCatalogCombined(q, 'all', 8);
    if (direct.tracks.length > 0) {
      const top = direct.tracks[0];
      const payload = {
        matched: true,
        title: top.title,
        artist: top.artist,
        method: 'catalog',
        confidenceLabel: 'Katalog Penuh KLYX',
        tracks: direct.tracks,
      };
      setCache(cacheKey, payload);
      res.json(payload);
      return;
    }

    res.json({ matched: false, tracks: [] });
  });

  // 6. Public YouTube / Spotify Playlist Link Importer
  app.post('/api/import-playlist', async (req: Request, res: Response) => {
    const rl = await ctx.checkImportLimit(getTrustedClientIp(req));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ error: 'Terlalu banyak permintaan impor playlist.' });
      return;
    }

    const parsedBody = ImportPlaylistBodySchema.safeParse(req.body);
    const rawUrl = parsedBody.success ? parsedBody.data.url : '';
    const parsed = isSafePlaylistImportUrl(rawUrl);
    if (!parsed) {
      res.status(400).json({
        error: 'Tautan tidak didukung. Gunakan tautan publik YouTube (playlist/video) atau Spotify.',
      });
      return;
    }

    try {
      if (parsed.kind === 'youtube' && parsed.playlistId) {
        for (const base of PIPED_INSTANCES.slice(0, 3)) {
          try {
            const pl = await fetchJsonWithTimeout<{
              name?: string;
              relatedStreams?: Array<{
                url?: string;
                title?: string;
                uploaderName?: string;
                duration?: number;
              }>;
            }>(`${base}/playlists/${encodeURIComponent(parsed.playlistId)}`, 3500);

            const tracks: NormalizedServerTrack[] = (pl.relatedStreams || [])
              .filter((it) => it.url && it.title)
              .slice(0, 40)
              .map((it) => {
                const vid = (it.url || '').replace(/^\/watch\?v=/, '').split('&')[0];
                return {
                  id: `yt-${vid}`,
                  videoId: vid,
                  title: (it.title || 'Untitled').trim(),
                  artist: (it.uploaderName || 'YouTube Audio').replace(/\s*-\s*Topic$/i, '').trim(),
                  genre: 'Impor YouTube',
                  duration: it.duration && it.duration > 0 ? it.duration : 210,
                  artworkUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
                  artworkHdUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
                  streamUrl: null,
                  source: 'youtube' as const,
                  providerId: 'piped-playlist',
                };
              });

            if (tracks.length > 0) {
              res.json({
                name: (pl.name || 'Playlist YouTube').slice(0, 80),
                description: `Diimpor dari YouTube (${tracks.length} trek)`,
                tracks,
              });
              return;
            }
          } catch {
            // Rotate
          }
        }

        const html = await fetchHtmlWithSafeRedirects(
          'youtube',
          `/playlist?list=${encodeURIComponent(parsed.playlistId)}&hl=en`,
          5000,
          2 * 1024 * 1024
        );
        const rawYtJson = extractJsonBetweenMarkers(html, 'var ytInitialData', ';</script>');
        if (rawYtJson) {
          const titleStart = html.indexOf('<title>');
          const titleEnd = titleStart >= 0 ? html.indexOf('</title>', titleStart + 7) : -1;
          const rawTitle = titleStart >= 0 && titleEnd > titleStart ? html.slice(titleStart + 7, titleEnd) : '';
          const plName = (rawTitle || 'Playlist YouTube').replace(/\s*-\s*YouTube$/i, '').trim();
          const seen = new Set<string>();
          const tracks: NormalizedServerTrack[] = [];
          let cursor = 0;
          while (tracks.length < 40) {
            const idx = rawYtJson.indexOf('"playlistVideoRenderer":{"videoId":"', cursor);
            if (idx < 0) break;
            const vidStart = idx + '"playlistVideoRenderer":{"videoId":"'.length;
            const vid = rawYtJson.slice(vidStart, vidStart + 11);
            cursor = vidStart + 11;
            if (!/^[A-Za-z0-9_-]{11}$/.test(vid) || seen.has(vid)) continue;
            const titleKey = '"title":{"runs":[{"text":"';
            const tIdx = rawYtJson.indexOf(titleKey, cursor);
            if (tIdx < 0 || tIdx - cursor > 1200) continue;
            const tStart = tIdx + titleKey.length;
            const tEnd = rawYtJson.indexOf('"', tStart);
            if (tEnd <= tStart) continue;
            const trackTitle = rawYtJson.slice(tStart, tEnd).replace(/\\u0026/g, '&').trim();
            seen.add(vid);
            tracks.push({
              id: `yt-${vid}`,
              videoId: vid,
              title: trackTitle || 'YouTube Audio',
              artist: 'YouTube Audio',
              genre: 'Impor YouTube',
              duration: 210,
              artworkUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
              artworkHdUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
              streamUrl: null,
              source: 'youtube',
              providerId: 'yt-playlist',
            });
          }
          if (tracks.length > 0) {
            res.json({
              name: plName.slice(0, 80),
              description: `Diimpor dari YouTube (${tracks.length} trek)`,
              tracks,
              totalAvailable: tracks.length,
              fetchedCount: tracks.length,
              truncated: tracks.length >= 40,
              sourceNote:
                tracks.length >= 40
                  ? `${tracks.length} lagu pertama terambil dari halaman publik YouTube. Untuk daftar penuh, gunakan impor Berkas (CSV/M3U) atau Tempel Teks.`
                  : `${tracks.length} dari ${tracks.length} lagu terambil dari tautan publik YouTube.`,
            });
            return;
          }
        }
      }

      if (parsed.kind === 'youtube' && parsed.videoId) {
        const oembed = await fetchJsonWithTimeout<{ title?: string; author_name?: string }>(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(
            `https://www.youtube.com/watch?v=${parsed.videoId}`
          )}&format=json`,
          3500
        );
        const track: NormalizedServerTrack = {
          id: `yt-${parsed.videoId}`,
          videoId: parsed.videoId,
          title: (oembed.title || 'Lagu YouTube').trim(),
          artist: (oembed.author_name || 'YouTube Audio').replace(/\s*-\s*Topic$/i, '').trim(),
          genre: 'Impor YouTube',
          duration: 210,
          artworkUrl: `https://i.ytimg.com/vi/${parsed.videoId}/mqdefault.jpg`,
          artworkHdUrl: `https://i.ytimg.com/vi/${parsed.videoId}/hqdefault.jpg`,
          streamUrl: null,
          source: 'youtube',
          providerId: 'yt-oembed',
        };
        res.json({
          name: track.title.slice(0, 80),
          description: 'Diimpor dari tautan YouTube',
          tracks: [track],
          totalAvailable: 1,
          fetchedCount: 1,
          truncated: false,
          sourceNote: '1 dari 1 lagu terambil dari tautan YouTube.',
        });
        return;
      }

      if (parsed.kind === 'spotify' && parsed.spotifyType && parsed.spotifyId) {
        let rawEntries: Array<{
          title: string;
          artist: string;
          durationSec?: number;
          externalUri?: string;
          artworkUrl?: string;
        }> = [];
        let plName = parsed.spotifyType === 'album' ? 'Album Spotify' : 'Playlist Spotify';
        let coverUrl: string | undefined;
        let totalAvailable = 0;

        const html = await fetchHtmlWithSafeRedirects(
          'spotify',
          `/embed/${encodeURIComponent(parsed.spotifyType)}/${encodeURIComponent(parsed.spotifyId)}`,
          5000,
          2 * 1024 * 1024
        );
        const nextDataJson = extractJsonBetweenMarkers(html, 'id="__NEXT_DATA__"', '</script>');
        if (nextDataJson) {
          const json = JSON.parse(nextDataJson) as {
            props?: {
              pageProps?: {
                state?: {
                  data?: {
                    entity?: {
                      name?: string;
                      title?: string;
                      totalCount?: number;
                      tracks?: { total?: number };
                      coverArt?: { sources?: Array<{ url?: string }> };
                      visualIdentity?: { image?: Array<{ url?: string }> };
                      artists?: Array<{ name?: string }>;
                      trackList?: Array<{
                        title?: string;
                        subtitle?: string;
                        duration?: number;
                        uri?: string;
                        imageUrl?: string;
                      }>;
                    };
                  };
                };
              };
            };
          };
          const entity = json?.props?.pageProps?.state?.data?.entity;
          plName = entity?.name || entity?.title || plName;
          coverUrl =
            entity?.coverArt?.sources?.[0]?.url ||
            entity?.visualIdentity?.image?.[0]?.url ||
            undefined;
          if (Array.isArray(entity?.trackList) && entity.trackList.length > 0) {
            const validRows = entity.trackList.filter((t) => Boolean(t.title));
            const reportedTotal =
              typeof entity.totalCount === 'number' && entity.totalCount >= validRows.length
                ? entity.totalCount
                : typeof entity.tracks?.total === 'number' && entity.tracks.total >= validRows.length
                  ? entity.tracks.total
                  : validRows.length;
            totalAvailable = reportedTotal;
            const albumArtistFallback =
              (entity.artists || []).map((a) => a.name).filter(Boolean).join(', ').slice(0, 200) ||
              'Unknown Artist';
            rawEntries = validRows.slice(0, 500).map((t) => ({
              title: String(t.title).trim().slice(0, 200),
              artist: String(t.subtitle || '').trim().slice(0, 200) || albumArtistFallback,
              durationSec:
                typeof t.duration === 'number' && t.duration > 0
                  ? Math.round(t.duration > 3600 ? t.duration / 1000 : t.duration)
                  : undefined,
              externalUri: typeof t.uri === 'string' ? t.uri.slice(0, 120) : undefined,
              artworkUrl:
                typeof t.imageUrl === 'string' && t.imageUrl.startsWith('https://')
                  ? t.imageUrl
                  : coverUrl,
            }));
          } else if (entity?.title || entity?.name) {
            totalAvailable = 1;
            rawEntries = [
              {
                title: String(entity.title || entity.name).trim().slice(0, 200),
                artist:
                  (entity.artists || []).map((a) => a.name).filter(Boolean).join(', ').slice(0, 200) ||
                  'Unknown Artist',
                artworkUrl: coverUrl,
              },
            ];
          }
        }

        if (rawEntries.length === 0) {
          const oe = await fetchJsonWithTimeout<{ title?: string; thumbnail_url?: string }>(
            `https://open.spotify.com/oembed?url=${encodeURIComponent(parsed.url.toString())}`,
            3000
          );
          if (oe.title) {
            plName = oe.title;
            coverUrl = coverUrl || oe.thumbnail_url;
            totalAvailable = 1;
            rawEntries = [{ title: oe.title.slice(0, 200), artist: 'Unknown Artist', artworkUrl: coverUrl }];
          }
        }

        if (rawEntries.length > 0) {
          const fetchedCount = rawEntries.length;
          const reportedTotal = Math.max(totalAvailable, fetchedCount);
          const embedCapped =
            parsed.spotifyType === 'playlist' &&
            (reportedTotal > fetchedCount || fetchedCount >= 100);
          const sourceNote =
            reportedTotal > fetchedCount
              ? `${fetchedCount} dari ${reportedTotal} lagu terambil dari tautan publik Spotify. Untuk impor lengkap >100 lagu, gunakan Berkas (CSV/JSON).`
              : embedCapped
                ? `${fetchedCount} lagu terambil (halaman embed publik Spotify membatasi hingga ~100 lagu). Untuk daftar penuh, gunakan Berkas (CSV/JSON).`
                : `${fetchedCount} dari ${reportedTotal} lagu terambil dari tautan publik Spotify.`;

          res.json({
            name: plName.slice(0, 80),
            description: `Diimpor dari Spotify (tautan publik · ${fetchedCount} lagu)`,
            coverUrl,
            tracks: [],
            rawEntries,
            totalAvailable: reportedTotal,
            fetchedCount,
            truncated: embedCapped,
            sourceNote,
          });
          return;
        }
      }

      res.status(404).json({
        error:
          'Playlist tidak ditemukan, bersifat privat, atau halaman publik tidak menyediakan daftar lagu. Gunakan impor Berkas (CSV/JSON) atau Tempel Teks.',
      });
    } catch {
      res.status(502).json({
        error:
          'Gagal membaca tautan playlist publik saat ini. Coba lagi nanti atau gunakan impor Berkas (CSV/JSON).',
      });
    }
  });
}
