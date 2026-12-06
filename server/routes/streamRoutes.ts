import type { Express, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { Readable } from 'node:stream';
import {
  classifyMediaUrl,
  isSafeAudioUrl,
  isSafeImageUrl,
  isSafeMediaUrl,
  isValidRangeHeader,
  isValidVideoId,
  normalizeStreamQuality,
  selectAudioStreamByQuality,
  type StreamQuality,
} from '../../src/lib/proxySecurity';
import {
  applyMediaProxySecurityHeaders,
  createByteLimitTransform,
  evaluateMediaContentType,
  MAX_AUDIO_BYTES,
  MAX_IMAGE_BYTES,
} from '../mediaPolicy';
import {
  buildSignedProxyPath,
  DEFAULT_PROXY_TOKEN_TTL_SEC,
  deriveSessionBinding,
  isProxySigningConfigured,
  verifyProxyToken,
} from '../proxyToken';
import { getTrustedClientIp } from '../limits';
import {
  fetchJsonWithTimeout,
  getCache,
  INVIDIOUS_INSTANCES,
  PIPED_INSTANCES,
  resolveAllowedCorsOrigin,
  setCache,
  type ServerRouteContext,
} from './shared';
import { searchViaAudius, searchViaJamendo } from './catalogRoutes';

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
        throw new Error('Redirect target not allowed.');
      }
      currentUrl = safeNext;
      continue;
    }

    return res;
  }

  throw new Error('Too many media proxy redirects.');
}

async function resolveDirectAudioForVideo(
  videoId: string,
  quality: StreamQuality = 'normal'
): Promise<{
  streamUrl: string;
  duration?: number;
  providerLabel: string;
} | null> {
  const pipedAttempts = PIPED_INSTANCES.slice(0, 4).map(async (base) => {
    const data = await fetchJsonWithTimeout<{
      duration?: number;
      audioStreams?: Array<{ url?: string; mimeType?: string; bitrate?: number }>;
    }>(`${base}/streams/${encodeURIComponent(videoId)}`, 2800);

    const chosen = selectAudioStreamByQuality(data.audioStreams || [], quality);
    if (!chosen?.url) throw new Error('no stream');
    return {
      streamUrl: chosen.url,
      duration: data.duration,
      providerLabel: 'Piped Full Audio',
    };
  });

  const invidiousAttempts = INVIDIOUS_INSTANCES.slice(0, 3).map(async (base) => {
    const data = await fetchJsonWithTimeout<{
      lengthSeconds?: number;
      adaptiveFormats?: Array<{ url?: string; type?: string; bitrate?: string }>;
    }>(`${base}/api/v1/videos/${encodeURIComponent(videoId)}`, 2800);

    const audio = (data.adaptiveFormats || [])
      .filter((f) => f.url && f.type?.startsWith('audio/'))
      .map((f) => ({
        url: f.url,
        mimeType: f.type,
        bitrate: Number(f.bitrate || 0),
      }));
    const chosen = selectAudioStreamByQuality(audio, quality);
    if (!chosen?.url) throw new Error('no stream');
    return {
      streamUrl: chosen.url,
      duration: data.lengthSeconds,
      providerLabel: 'Invidious Full Audio',
    };
  });

  try {
    return await Promise.any([...pipedAttempts, ...invidiousAttempts]);
  } catch {
    return null;
  }
}

export function registerStreamRoutes(app: Express, ctx: ServerRouteContext): void {
  // Fast Parallel Full-Length Direct Stream Resolver (Piped + Invidious -> Audius/Jamendo -> YouTube IFrame)
  app.get('/api/resolve-full-stream', async (req: Request, res: Response) => {
    const clientIp = getTrustedClientIp(req);
    const rl = await ctx.checkGeneralLimit(clientIp);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ error: 'Terlalu banyak permintaan stream.' });
      return;
    }

    const sessionSid = deriveSessionBinding(
      clientIp,
      typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined
    );

    const rawVideoId = String(req.query.videoId || '').trim();
    const videoId = rawVideoId && isValidVideoId(rawVideoId) ? rawVideoId : '';
    const title = String(req.query.title || '').trim().slice(0, 180);
    const artist = String(req.query.artist || '').trim().slice(0, 120);
    const quality = normalizeStreamQuality(req.query.quality);

    if (rawVideoId && !videoId) {
      res.status(400).json({ error: 'ID video tidak valid.' });
      return;
    }

    const attachSignedProxy = (
      payload: { mode: string; streamUrl: string; duration?: number; providerLabel: string },
      vid: string
    ) => {
      const signedProxyUrl = buildSignedProxyPath(payload.streamUrl, {
        videoId: vid,
        kind: 'audio',
        ttlSec: DEFAULT_PROXY_TOKEN_TTL_SEC,
        sid: sessionSid,
      });
      return signedProxyUrl
        ? { ...payload, signedProxyUrl, playableUrl: signedProxyUrl }
        : payload;
    };

    const cacheKey = `fullstream_v3:${quality}:${videoId || `${title}:${artist}`.toLowerCase()}`;
    const cached = getCache<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    if (videoId) {
      const direct = await resolveDirectAudioForVideo(videoId, quality);
      if (direct) {
        const result = attachSignedProxy(
          {
            mode: 'direct-audio',
            streamUrl: direct.streamUrl,
            duration: direct.duration,
            providerLabel: direct.providerLabel,
          },
          videoId
        );
        setCache(cacheKey, result, 15 * 60 * 1000, 15 * 60 * 1000);
        res.json(result);
        return;
      }
    }

    if (title) {
      const [audiusMatches, jamendoMatches] = await Promise.all([
        searchViaAudius(`${title} ${artist}`.trim(), 5),
        searchViaJamendo(`${title} ${artist}`.trim(), 4),
      ]);
      const norm = title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      const exactAudius = audiusMatches.find((t) => {
        const cand = t.title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
        return cand && norm && (cand.includes(norm.slice(0, 10)) || norm.includes(cand.slice(0, 10)));
      });
      if (exactAudius?.streamUrl) {
        const result = attachSignedProxy(
          {
            mode: 'direct-audio',
            streamUrl: exactAudius.streamUrl,
            duration: exactAudius.duration,
            providerLabel: 'Audius Full MP3',
          },
          exactAudius.id
        );
        setCache(cacheKey, result, 20 * 60 * 1000, 20 * 60 * 1000);
        res.json(result);
        return;
      }

      const exactJamendo = jamendoMatches.find((t) => {
        const cand = t.title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
        return cand && norm && (cand.includes(norm.slice(0, 10)) || norm.includes(cand.slice(0, 10)));
      });
      if (exactJamendo?.streamUrl) {
        const result = attachSignedProxy(
          {
            mode: 'direct-audio',
            streamUrl: exactJamendo.streamUrl,
            duration: exactJamendo.duration,
            providerLabel: 'Jamendo Full MP3',
          },
          exactJamendo.id
        );
        setCache(cacheKey, result, 20 * 60 * 1000, 20 * 60 * 1000);
        res.json(result);
        return;
      }
    }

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

  // Media & Thumbnail Proxy (hardened: signed token for audio, content-type allowlist, CSP sandbox, byte limit)
  const handleMediaProxy = async (req: Request, res: Response) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.status(405).json({ error: 'Metode tidak diizinkan.' });
      return;
    }

    const rl = await ctx.checkProxyLimit(getTrustedClientIp(req));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ error: 'Terlalu banyak permintaan media.' });
      return;
    }

    const rawUrl = String(req.query.url || '').trim();
    const classified = classifyMediaUrl(rawUrl);
    if (!classified) {
      res.status(400).json({ error: 'URL media tidak valid.' });
      return;
    }

    const requestedKind =
      req.query.kind === 'image' ? 'image' : req.query.kind === 'audio' ? 'audio' : classified.kind;
    const safeUrl = requestedKind === 'image' ? isSafeImageUrl(rawUrl) : isSafeAudioUrl(rawUrl);
    if (!safeUrl) {
      res.status(400).json({ error: 'Host media tidak diizinkan untuk jenis permintaan ini.' });
      return;
    }

    // Audio/stream proxying ALWAYS requires a valid HMAC-SHA256 signed token
    if (requestedKind === 'audio') {
      if (!isProxySigningConfigured()) {
        res.status(503).json({ error: 'Proxy audio belum dikonfigurasi pada server produksi.' });
        return;
      }
      const token = typeof req.query.t === 'string' ? req.query.t.trim() : '';
      const exp = Number(req.query.exp || 0);
      const vid = typeof req.query.vid === 'string' ? req.query.vid.trim() : '';
      const sid = typeof req.query.sid === 'string' ? req.query.sid.trim() : undefined;
      if (!token) {
        res.status(401).json({ error: 'Token proxy audio diperlukan.' });
        return;
      }
      const expectedSid = sid
        ? deriveSessionBinding(
            getTrustedClientIp(req),
            typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined
          )
        : undefined;
      const verified = verifyProxyToken(
        token,
        {
          videoId: vid,
          host: safeUrl.hostname.toLowerCase(),
          exp,
          kind: 'audio',
          ...(sid ? { sid } : {}),
        },
        undefined,
        expectedSid
      );
      if (!verified.valid) {
        res.status(403).json({ error: 'Token proxy audio tidak valid atau kedaluwarsa.' });
        return;
      }
    }

    const maxBytes = requestedKind === 'image' ? MAX_IMAGE_BYTES : MAX_AUDIO_BYTES;
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      requestedKind === 'image' ? 12_000 : 25_000
    );
    req.on('close', () => {
      clearTimeout(timeout);
      controller.abort();
    });

    try {
      const forwardHeaders: Record<string, string> = {
        'User-Agent': 'Mozilla/5.0 (compatible; TAKT-Audio-Lounge/4.0)',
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
        const reason =
          upstream.status === 403
            ? 'PROXY_403'
            : upstream.status === 410
              ? 'STREAM_EXPIRED'
              : upstream.status === 404
                ? 'REMOVED'
                : `UPSTREAM_${upstream.status}`;
        res.setHeader('X-Takt-Reason', reason);
        res.status(upstream.status === 403 || upstream.status === 410 ? 502 : upstream.status).json({
          error: 'Aliran media tidak tersedia dari sumber.',
          reason,
        });
        return;
      }

      // Enforce strict Content-Type allowlist (blocks HTML, SVG, JS, XML)
      const ctDecision = evaluateMediaContentType(
        upstream.headers.get('content-type'),
        requestedKind,
        safeUrl.pathname
      );
      if (!ctDecision.allowed || !ctDecision.effectiveContentType || !ctDecision.kind) {
        res.setHeader('X-Takt-Reason', 'UNSUPPORTED_MEDIA_TYPE');
        res.status(415).json({ error: 'Jenis konten media dari sumber ditolak.' });
        return;
      }

      // Pre-check Content-Length against maxBytes
      const contentLength = Number(upstream.headers.get('content-length') || 0);
      if (Number.isFinite(contentLength) && contentLength > maxBytes) {
        res.setHeader('X-Takt-Reason', 'MEDIA_TOO_LARGE');
        res.status(413).json({ error: 'Ukuran media melebihi batas yang diizinkan.' });
        return;
      }

      res.status(upstream.status === 206 ? 206 : 200);
      applyMediaProxySecurityHeaders(res, ctDecision.kind, ctDecision.effectiveContentType);

      const safeCopyHeaders = ['content-length', 'content-range', 'accept-ranges', 'cache-control'];
      for (const h of safeCopyHeaders) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }

      const allowedOrigin = resolveAllowedCorsOrigin(req);
      if (allowedOrigin) {
        res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
        res.setHeader('Vary', 'Origin');
      }

      if (req.method === 'HEAD' || !upstream.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
      const limiter = createByteLimitTransform(maxBytes, () => {
        controller.abort();
        nodeStream.destroy();
      });

      const handleStreamError = () => {
        if (!res.headersSent) res.status(502).end();
        else res.end();
      };
      nodeStream.on('error', handleStreamError);
      limiter.on('error', handleStreamError);
      nodeStream.pipe(limiter).pipe(res);
    } catch {
      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(502).json({ error: 'Gagal meneruskan aliran media.' });
      }
    }
  };

  const mediaProxyRateLimit = rateLimit({
    windowMs: 60_000,
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => getTrustedClientIp(req),
    message: { error: 'Terlalu banyak permintaan media.' },
  });

  app.get('/api/media-proxy', mediaProxyRateLimit, handleMediaProxy);
  app.head('/api/media-proxy', mediaProxyRateLimit, handleMediaProxy);
}
