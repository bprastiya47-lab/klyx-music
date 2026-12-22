import type { Express, Request, Response } from 'express';
import { getTrustedClientIp, validateBearerJwt } from '../limits.js';
import {
  createR2PresignedReadUrl,
  createR2PresignedUploadUrl,
  isR2Configured,
  R2_SCOPE_POLICIES,
  sanitizeR2ObjectKey,
  type R2AssetScope,
} from '../services/r2Storage.js';
import type { ServerRouteContext } from './shared.js';

/**
 * Optional Cloudflare R2 presigned upload/read routes.
 * 100% additive: never replaces Supabase Auth/Realtime or local Guest Mode.
 * When R2 env vars are blank, endpoints return a clean fallback status with zero secret exposure.
 */
export function registerStorageRoutes(app: Express, ctx: ServerRouteContext): void {
  app.get('/api/storage/status', (_req: Request, res: Response) => {
    const configured = isR2Configured();
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      ok: true,
      configured,
      provider: configured ? 'cloudflare-r2' : 'local-supabase-fallback',
      scopes: {
        'story-clip': { maxBytes: R2_SCOPE_POLICIES['story-clip'].maxBytes },
        avatar: { maxBytes: R2_SCOPE_POLICIES.avatar.maxBytes },
        'backup-klyx': { maxBytes: R2_SCOPE_POLICIES['backup-klyx'].maxBytes },
      },
    });
  });

  app.post('/api/storage/presign-upload', async (req: Request, res: Response) => {
    const ip = getTrustedClientIp(req);
    const rl = await ctx.checkImportLimit(ip);
    if (!rl.allowed) {
      res.status(429).json({
        error: 'Terlalu banyak permintaan unggah. Coba lagi sebentar lagi.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    const auth = validateBearerJwt(req.headers.authorization);
    if (!auth.valid || !auth.userId) {
      const status = auth.reason === 'JWT_SECRET_NOT_CONFIGURED' ? 503 : 401;
      res.status(status).json({
        error:
          status === 503
            ? 'Verifikasi autentikasi server belum dikonfigurasi (SUPABASE_JWT_SECRET).'
            : 'Autentikasi diperlukan untuk membuat tautan unggah R2.',
        code: auth.reason || 'UNAUTHORIZED',
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = createR2PresignedUploadUrl({
      scope: String(body.scope || '') as R2AssetScope,
      userId: auth.userId,
      fileName: String(body.fileName || ''),
      contentType: String(body.contentType || ''),
      sizeBytes: Number(body.sizeBytes),
      expiresInSec: typeof body.expiresInSec === 'number' ? body.expiresInSec : undefined,
    });

    if (!result.ok) {
      const status = result.code === 'R2_NOT_CONFIGURED' ? 503 : 400;
      res.status(status).json({
        error: result.error,
        code: result.code,
        fallback: result.code === 'R2_NOT_CONFIGURED' ? 'local-supabase-fallback' : undefined,
      });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ ok: true, ...result.data });
  });

  app.post('/api/storage/presign-read', async (req: Request, res: Response) => {
    const ip = getTrustedClientIp(req);
    const rl = await ctx.checkGeneralLimit(ip);
    if (!rl.allowed) {
      res.status(429).json({
        error: 'Terlalu banyak permintaan. Coba lagi sebentar lagi.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    const auth = validateBearerJwt(req.headers.authorization);
    if (!auth.valid || !auth.userId) {
      const status = auth.reason === 'JWT_SECRET_NOT_CONFIGURED' ? 503 : 401;
      res.status(status).json({
        error:
          status === 503
            ? 'Verifikasi autentikasi server belum dikonfigurasi (SUPABASE_JWT_SECRET).'
            : 'Autentikasi diperlukan untuk membaca objek R2.',
        code: auth.reason || 'UNAUTHORIZED',
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const safeKey = sanitizeR2ObjectKey(String(body.objectKey || ''));
    if (!safeKey) {
      res.status(400).json({
        error: 'Object key tidak valid atau mengandung pola tidak aman.',
        code: 'INVALID_KEY',
      });
      return;
    }

    // Strict owner isolation for encrypted backups
    if (safeKey.startsWith('backups/') && !safeKey.startsWith(`backups/${auth.userId}/`)) {
      res.status(403).json({
        error: 'Akses ditolak: cadangan terenkripsi hanya dapat diakses pemiliknya.',
        code: 'FORBIDDEN_OBJECT_KEY',
      });
      return;
    }

    const result = createR2PresignedReadUrl({
      objectKey: safeKey,
      preferPublicUrl: Boolean(body.preferPublicUrl),
      expiresInSec: typeof body.expiresInSec === 'number' ? body.expiresInSec : undefined,
    });

    if (!result.ok) {
      const status = result.code === 'R2_NOT_CONFIGURED' ? 503 : 400;
      res.status(status).json({
        error: result.error,
        code: result.code,
      });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ ok: true, ...result.data });
  });
}
