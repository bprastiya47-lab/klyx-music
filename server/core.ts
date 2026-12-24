import express from 'express';
import type { Express, Request, Response, NextFunction } from 'express';
import zlib from 'node:zlib';
import {
  createRateLimitStore,
  getTrustedClientIp,
  IdempotencyKeyGuard,
  TokenBucketRateLimiter,
  validateBearerJwt,
} from './limits.js';
import { registerAuthRoutes } from './routes/authRoutes.js';
import { registerCatalogRoutes } from './routes/catalogRoutes.js';
import { registerLeoKnowledgeRoutes } from './routes/leoKnowledgeRoutes.js';
import { registerLyricsRoutes } from './routes/lyricsRoutes.js';
import { registerStorageRoutes } from './routes/storageRoutes.js';
import {
  resolveAllowedCorsOrigin,
  serverQuotaGuard,
  type NormalizedServerTrack,
  type ServerRouteContext,
} from './routes/shared.js';
import { registerStreamRoutes } from './routes/streamRoutes.js';

export { serverQuotaGuard, type NormalizedServerTrack };

export const MAX_JSON_PAYLOAD_BYTES = 100 * 1024; // 100 KB strict JSON payload guard
const MIN_COMPRESS_BYTES = 1024;

/**
 * Lightweight built-in Brotli/Gzip response compression middleware for JSON & text payloads.
 * Skips streaming media, already-encoded bodies, and tiny (<1KB) responses.
 */
function createResponseCompressionMiddleware() {
  return (req: Request, res: Response, next: NextFunction): void => {
    const acceptEncoding = String(req.headers['accept-encoding'] || '').toLowerCase();
    const useBrotli = /\bbr\b/.test(acceptEncoding);
    const useGzip = !useBrotli && /\bgzip\b/.test(acceptEncoding);
    if ((!useBrotli && !useGzip) || req.path.startsWith('/api/media-proxy')) {
      next();
      return;
    }

    const origSend = res.send.bind(res);
    res.send = ((body?: unknown): Response => {
      if (res.headersSent || res.getHeader('Content-Encoding')) {
        return origSend(body as Parameters<typeof origSend>[0]);
      }

      const contentType = String(res.getHeader('Content-Type') || '').toLowerCase();
      const isCompressible =
        !contentType ||
        contentType.includes('application/json') ||
        contentType.includes('text/') ||
        contentType.includes('application/javascript') ||
        contentType.includes('application/xml');
      if (!isCompressible) {
        return origSend(body as Parameters<typeof origSend>[0]);
      }

      let rawBuf: Buffer | null = null;
      if (typeof body === 'string') {
        rawBuf = Buffer.from(body, 'utf8');
      } else if (Buffer.isBuffer(body)) {
        rawBuf = body;
      } else if (body && typeof body === 'object') {
        rawBuf = Buffer.from(JSON.stringify(body), 'utf8');
        if (!contentType) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
        }
      }

      if (!rawBuf || rawBuf.byteLength < MIN_COMPRESS_BYTES) {
        return origSend(body as Parameters<typeof origSend>[0]);
      }

      try {
        const compressed = useBrotli
          ? zlib.brotliCompressSync(rawBuf, {
              params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
            })
          : zlib.gzipSync(rawBuf, { level: 6 });
        res.setHeader('Content-Encoding', useBrotli ? 'br' : 'gzip');
        const prevVary = String(res.getHeader('Vary') || '');
        if (!prevVary.toLowerCase().includes('accept-encoding')) {
          res.setHeader('Vary', prevVary ? `${prevVary}, Accept-Encoding` : 'Accept-Encoding');
        }
        res.setHeader('Content-Length', String(compressed.byteLength));
        return origSend(compressed);
      } catch {
        return origSend(body as Parameters<typeof origSend>[0]);
      }
    }) as Response['send'];

    next();
  };
}

/**
 * Registers all KLYX / ReFourX API routes on the given Express app (shared by server.ts, server/desktop.ts & api/index.ts).
 */
export function registerApiRoutes(app: Express): void {
  const rlStore = createRateLimitStore();
  const tokenBucket = new TokenBucketRateLimiter();
  const idempotencyGuard = new IdempotencyKeyGuard();
  const startedAtMs = Date.now();

  const ctx: ServerRouteContext = {
    checkGeneralLimit: (ip: string) => rlStore.consume(`gen:${ip}`, 160, 60_000),
    checkUniqueSearchLimit: (ip: string) => rlStore.consume(`search_uniq:${ip}`, 30, 60_000),
    checkSuggestLimit: (ip: string) => rlStore.consume(`sug:${ip}`, 120, 60_000),
    checkHealthFreshLimit: (ip: string) => rlStore.consume(`health_fresh:${ip}`, 6, 60_000),
    checkRecognizeLimit: (ip: string) => rlStore.consume(`rec:${ip}`, 15, 60_000),
    checkRecognizeDailyLimit: (ip: string) => rlStore.consume(`rec_day:${ip}`, 30, 86_400_000),
    checkImportLimit: (ip: string) => rlStore.consume(`imp:${ip}`, 15, 60_000),
    checkProxyLimit: (ip: string) => rlStore.consume(`prx:${ip}`, 300, 60_000),
  };

  app.disable('x-powered-by');
  app.use(createResponseCompressionMiddleware());
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(self), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');

    // Strict CORS policy locked to official KLYX / ReFourX origins
    const originHeader = req.headers.origin;
    if (originHeader) {
      const allowedOrigin = resolveAllowedCorsOrigin(req);
      res.setHeader('Vary', 'Origin');
      if (allowedOrigin) {
        res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type, Authorization, X-Idempotency-Key'
        );
        res.setHeader('Access-Control-Max-Age', '600');
      } else if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.status(403).json({ error: 'CORS origin not allowed', code: 'CORS_ORIGIN_DENIED' });
        return;
      }
      if (req.method === 'OPTIONS') {
        res.status(allowedOrigin ? 204 : 403).end();
        return;
      }
    }

    // Strict <= 100KB JSON Payload Guard -> HTTP 413 Payload Too Large
    // (Audio fingerprint upload route explicitly manages its own bounded limit)
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    const isJsonPayload = contentType.includes('application/json');
    if (isJsonPayload && req.path !== '/api/recognize/audio') {
      const contentLength = Number(req.headers['content-length'] || 0);
      if (Number.isFinite(contentLength) && contentLength >= MAX_JSON_PAYLOAD_BYTES) {
        res.status(413).json({
          error: 'Payload JSON melebihi batas maksimum 100KB.',
          code: 'PAYLOAD_TOO_LARGE',
          maxBytes: MAX_JSON_PAYLOAD_BYTES,
        });
        return;
      }
    }

    // Dual per-IP + per-user Token-Bucket Rate Limiter on /api/*
    if (req.path.startsWith('/api/') && req.path !== '/api/health') {
      const ip = getTrustedClientIp(req);
      let verifiedUserId: string | null = null;
      const authHeader = req.headers.authorization;
      if (typeof authHeader === 'string' && authHeader.trim()) {
        const jwtRes = validateBearerJwt(authHeader);
        if (!jwtRes.valid) {
          res.status(401).json({
            error: 'Token otorisasi tidak valid atau kedaluwarsa.',
            code: jwtRes.reason || 'INVALID_JWT',
          });
          return;
        }
        verifiedUserId = jwtRes.userId ?? null;
      }

      const bucketRes = tokenBucket.consumePerIpAndUser(
        ip,
        verifiedUserId,
        { capacity: 240, refillPerSec: 4 },
        { capacity: 300, refillPerSec: 5 }
      );
      res.setHeader('X-RateLimit-Remaining', String(bucketRes.remaining));
      if (!bucketRes.allowed) {
        res.setHeader('Retry-After', String(bucketRes.retryAfterSec));
        res.status(429).json({
          error: 'Terlalu banyak permintaan. Coba lagi sebentar lagi.',
          code: 'RATE_LIMITED',
          retryAfterSec: bucketRes.retryAfterSec,
        });
        return;
      }

      // Idempotency-Key replay guard on mutating requests when header is supplied
      const idemKey = req.headers['x-idempotency-key'];
      if (
        typeof idemKey === 'string' &&
        idemKey.trim() &&
        (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE')
      ) {
        const claim = idempotencyGuard.claim(`${req.method}:${req.path}:${verifiedUserId || ip}`, idemKey);
        if (!claim.accepted) {
          const status = claim.reason === 'DUPLICATE_IDEMPOTENCY_KEY' ? 409 : 400;
          res.status(status).json({
            error:
              claim.reason === 'DUPLICATE_IDEMPOTENCY_KEY'
                ? 'Permintaan duplikat terdeteksi (X-Idempotency-Key sudah diproses).'
                : 'Format X-Idempotency-Key tidak valid.',
            code: claim.reason,
          });
          return;
        }
        res.setHeader('X-Idempotency-Applied', '1');
      }
    }

    next();
  });

  // Express 5 global JSON parser capped at 100KB (exempting audio fingerprint route)
  const json100k = express.json({ limit: '100kb' });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/api/recognize/audio') {
      next();
      return;
    }
    json100k(req, res, (err) => {
      if (err) {
        const status = (err as { status?: number }).status === 413 ? 413 : 400;
        res.status(status).json({
          error: status === 413 ? 'Payload JSON melebihi batas maksimum 100KB.' : 'Format JSON tidak valid.',
          code: status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_JSON',
        });
        return;
      }
      next();
    });
  });

  // Lightweight observability health endpoint: NEVER exposes any secret environment variables
  app.get('/api/health', (_req: Request, res: Response) => {
    const startNs = process.hrtime.bigint();
    const mem = process.memoryUsage();
    const latencyMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      ok: true,
      status: 'healthy',
      service: 'klyx-api',
      uptimeSec: Math.round((Date.now() - startedAtMs) / 1000),
      latencyMs: Number(latencyMs.toFixed(3)),
      timestamp: new Date().toISOString(),
      checks: {
        memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
        heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
        youtubeQuota: serverQuotaGuard.getStatus('youtube'),
      },
    });
  });

  registerAuthRoutes(app, ctx);
  registerCatalogRoutes(app, ctx);
  registerStreamRoutes(app, ctx);
  registerLyricsRoutes(app, ctx);
  registerStorageRoutes(app, ctx);
  registerLeoKnowledgeRoutes(app, ctx);
}
