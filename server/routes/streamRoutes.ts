import type { Express, Request, Response } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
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
} from '../../src/lib/proxySecurity.js';
import {
  applyHttpRangeHeaders,
  applyMediaProxySecurityHeaders,
  evaluateMediaContentType,
  MAX_AUDIO_BYTES,
  MAX_IMAGE_BYTES,
  parseHttpByteRange,
  streamWithBackpressure,
} from '../mediaPolicy.js';
import {
  buildSignedProxyPath,
  DEFAULT_PROXY_TOKEN_TTL_SEC,
  deriveSessionBinding,
  isProxySigningConfigured,
  verifyProxyToken,
} from '../proxyToken.js';
import { getTrustedClientIp } from '../limits.js';
import {
  getCache,
  hedgeParallel,
  INVIDIOUS_INSTANCES,
  PIPED_INSTANCES,
  resolveAllowedCorsOrigin,
  serverSingleflight,
  setCache,
  validateSafeUpstreamUrl,
  type ServerRouteContext,
} from './shared.js';
import { searchViaAudius, searchViaJamendo } from './catalogRoutes.js';

async function fetchMediaWithSafeRedirects(
  initialUrl: URL,
  headers: Record<string, string>,
  signal: AbortSignal,
  maxRedirects = 3
): Promise<globalThis.Response> {
  if (!validateSafeUpstreamUrl(initialUrl.toString())) {
    throw new Error('SSRF_BLOCKED_MEDIA_URL');
  }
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
      const ssrfSafe = validateSafeUpstreamUrl(nextRaw);
      const safeNext = ssrfSafe ? isSafeMediaUrl(nextRaw) : null;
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
  const sfKey = `direct_audio:${videoId}:${quality}`;
  return serverSingleflight.run(sfKey, async () => {
    const pipedTasks = PIPED_INSTANCES.slice(0, 4).map((base) => async (signal: AbortSignal) => {
      const res = await fetch(`${base}/streams/${encodeURIComponent(videoId)}`, {
        headers: { Accept: 'application/json' },
        signal,
      });
      if (!res.ok) throw new Error(`HTTP_${res.status}`);
      const data = (await res.json()) as {
        duration?: number;
        audioStreams?: Array<{ url?: string; mimeType?: string; bitrate?: number }>;
      };

      const chosen = selectAudioStreamByQuality(data.audioStreams || [], quality);
      if (!chosen?.url || !validateSafeUpstreamUrl(chosen.url)) throw new Error('no stream');
      return {
        streamUrl: chosen.url,
        duration: data.duration,
        providerLabel: 'Piped Full Audio',
      };
    });

    const invidiousTasks = INVIDIOUS_INSTANCES.slice(0, 3).map(
      (base) => async (signal: AbortSignal) => {
        const res = await fetch(`${base}/api/v1/videos/${encodeURIComponent(videoId)}`, {
          headers: { Accept: 'application/json' },
          signal,
        });
        if (!res.ok) throw new Error(`HTTP_${res.status}`);
        const data = (await res.json()) as {
          lengthSeconds?: number;
          adaptiveFormats?: Array<{ url?: string; type?: string; bitrate?: string }>;
        };

        const audio = (data.adaptiveFormats || [])
          .filter((f) => f.url && f.type?.startsWith('audio/'))
          .map((f) => ({
            url: f.url,
            mimeType: f.type,
            bitrate: Number(f.bitrate || 0),
          }));
        const chosen = selectAudioStreamByQuality(audio, quality);
        if (!chosen?.url || !validateSafeUpstreamUrl(chosen.url)) throw new Error('no stream');
        return {
          streamUrl: chosen.url,
          duration: data.lengthSeconds,
          providerLabel: 'Invidious Full Audio',
        };
      }
    );

    try {
      return await hedgeParallel([...pipedTasks, ...invidiousTasks], {
        perTaskTimeoutMs: 2800,
        staggerMs: 100,
        overallTimeoutMs: 4200,
      });
    } catch {
      return null;
    }
  });
}

export function registerStreamRoutes(app: Express, ctx: ServerRouteContext): void {
  // Fast Parallel Full-Length Direct Stream Resolver (Singleflight + Hedging -> Audius/Jamendo -> YouTube IFrame)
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

    type UnsignedFullStreamCacheEntry = {
      mode: string;
      streamUrl: string;
      duration?: number;
      providerLabel: string;
      vid: string;
    };

    // Cache ONLY unsigned resolved stream metadata — NEVER cache caller-specific signedProxyUrl (`sid`)
    const cacheKey = `fullstream_v4_unsigned:${quality}:${videoId || `${title}:${artist}`.toLowerCase()}`;
    const cachedUnsigned = getCache<UnsignedFullStreamCacheEntry>(cacheKey);
    if (cachedUnsigned) {
      res.json(
        attachSignedProxy(
          {
            mode: cachedUnsigned.mode,
            streamUrl: cachedUnsigned.streamUrl,
            duration: cachedUnsigned.duration,
            providerLabel: cachedUnsigned.providerLabel,
          },
          cachedUnsigned.vid
        )
      );
      return;
    }

    if (videoId) {
      const direct = await resolveDirectAudioForVideo(videoId, quality);
      if (direct) {
        const unsignedEntry: UnsignedFullStreamCacheEntry = {
          mode: 'direct-audio',
          streamUrl: direct.streamUrl,
          duration: direct.duration,
          providerLabel: direct.providerLabel,
          vid: videoId,
        };
        setCache(cacheKey, unsignedEntry, 15 * 60 * 1000, 15 * 60 * 1000);
        res.json(attachSignedProxy(unsignedEntry, videoId));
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
        const unsignedEntry: UnsignedFullStreamCacheEntry = {
          mode: 'direct-audio',
          streamUrl: exactAudius.streamUrl,
          duration: exactAudius.duration,
          providerLabel: 'Audius Full MP3',
          vid: exactAudius.id,
        };
        setCache(cacheKey, unsignedEntry, 20 * 60 * 1000, 20 * 60 * 1000);
        res.json(attachSignedProxy(unsignedEntry, exactAudius.id));
        return;
      }

      const exactJamendo = jamendoMatches.find((t) => {
        const cand = t.title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
        return cand && norm && (cand.includes(norm.slice(0, 10)) || norm.includes(cand.slice(0, 10)));
      });
      if (exactJamendo?.streamUrl) {
        const unsignedEntry: UnsignedFullStreamCacheEntry = {
          mode: 'direct-audio',
          streamUrl: exactJamendo.streamUrl,
          duration: exactJamendo.duration,
          providerLabel: 'Jamendo Full MP3',
          vid: exactJamendo.id,
        };
        setCache(cacheKey, unsignedEntry, 20 * 60 * 1000, 20 * 60 * 1000);
        res.json(attachSignedProxy(unsignedEntry, exactJamendo.id));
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

  // Media & Thumbnail Proxy (signed token + key rotation, HTTP 206 Range, SSRF guard, backpressure pipeline)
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
    if (!validateSafeUpstreamUrl(rawUrl)) {
      res.status(400).json({ error: 'URL media tidak valid atau diblokir.' });
      return;
    }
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

    // Audio/stream proxying ALWAYS requires a valid HMAC-SHA256 signed token (supports key rotation)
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
        'User-Agent': 'Mozilla/5.0 (compatible; ReFourX-Audio-Lounge/13.0)',
      };
      if (typeof req.headers.range === 'string') {
        const parsedRange = parseHttpByteRange(req.headers.range);
        if (!isValidRangeHeader(req.headers.range) || !parsedRange.valid) {
          res.status(400).json({ error: 'Header Range tidak valid.' });
          return;
        }
        forwardHeaders.Range = parsedRange.normalizedHeader || req.headers.range;
      }

      const upstream = await fetchMediaWithSafeRedirects(safeUrl, forwardHeaders, controller.signal);
      clearTimeout(timeout);

      if (upstream.status === 416) {
        const cr = upstream.headers.get('content-range');
        if (cr) res.setHeader('content-range', cr);
        res.status(416).json({ error: 'Rentang byte audio tidak tersedia.' });
        return;
      }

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

      applyMediaProxySecurityHeaders(res, ctDecision.kind, ctDecision.effectiveContentType);
      applyHttpRangeHeaders(res, upstream.status, {
        contentLength: upstream.headers.get('content-length'),
        contentRange: upstream.headers.get('content-range'),
        acceptRanges: upstream.headers.get('accept-ranges') || (ctDecision.kind === 'audio' ? 'bytes' : null),
        cacheControl: upstream.headers.get('cache-control'),
      });

      const allowedOrigin = resolveAllowedCorsOrigin(req);
      if (allowedOrigin) {
        res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
        res.setHeader('Vary', 'Origin');
      }

      if (req.method === 'HEAD' || !upstream.body) {
        res.end();
        return;
      }

      await streamWithBackpressure(
        upstream.body as Parameters<typeof streamWithBackpressure>[0],
        res,
        maxBytes,
        {
          signal: controller.signal,
          onLimitExceeded: () => controller.abort(),
        }
      );
    } catch {
      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(502).json({ error: 'Gagal meneruskan aliran media.' });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  };

  const mediaProxyRateLimit = rateLimit({
    windowMs: 60_000,
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => ipKeyGenerator(getTrustedClientIp(req)),
    message: { error: 'Terlalu banyak permintaan media.' },
  });

  app.get('/api/media-proxy', mediaProxyRateLimit, handleMediaProxy);
  app.head('/api/media-proxy', mediaProxyRateLimit, handleMediaProxy);
}
