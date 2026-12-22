import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { registerApiRoutes } from './core.js';
import { getTrustedClientIp } from './limits.js';
import { resolveWithYtdlp } from './ytdlpResolver.js';

export interface DesktopServerOptions {
  host?: string;
  port?: number;
  staticDir: string;
  dataDir?: string;
  enableYtdlp?: boolean;
}

export interface DesktopServerHandle {
  url: string;
  port: number;
  host: string;
  desktopToken: string;
  close: () => Promise<void>;
}

function timingSafeTokenMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const STRICT_LOOPBACK_HOST = '127.0.0.1';

async function listenWithDynamicFallback(
  server: http.Server,
  preferredPort: number
): Promise<number> {
  const tryListen = (p: number) =>
    new Promise<number>((resolve, reject) => {
      const onErr = (err: NodeJS.ErrnoException) => {
        server.removeListener('listening', onListen);
        reject(err);
      };
      const onListen = () => {
        server.removeListener('error', onErr);
        const addr = server.address() as AddressInfo;
        resolve(addr.port);
      };
      server.once('error', onErr);
      server.once('listening', onListen);
      server.listen(p, STRICT_LOOPBACK_HOST);
    });

  try {
    return await tryListen(preferredPort);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (preferredPort > 0 && (code === 'EADDRINUSE' || code === 'EACCES')) {
      return tryListen(0);
    }
    throw err;
  }
}

export async function startDesktopServer(
  options: Partial<DesktopServerOptions> = {}
): Promise<DesktopServerHandle> {
  // Always enforce strict loopback binding regardless of caller options (prevents LAN exposure)
  const host = STRICT_LOOPBACK_HOST;
  const safeOptions = options ?? {};
  const requestedPort =
    typeof safeOptions.port === 'number' && Number.isInteger(safeOptions.port) && safeOptions.port >= 0
      ? safeOptions.port
      : 0;
  const defaultStaticDir = path.resolve(__dirname, '..', 'dist');
  const staticDir = path.resolve(
    typeof safeOptions.staticDir === 'string' && safeOptions.staticDir.trim()
      ? safeOptions.staticDir
      : defaultStaticDir
  );
  const enableYtdlp =
    typeof safeOptions.enableYtdlp === 'boolean' ? safeOptions.enableYtdlp : process.platform === 'win32';
  const desktopToken = crypto.randomBytes(32).toString('base64url');

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);

  let boundPort = requestedPort;

  // 1. Strict Host header validation (mitigates DNS rebinding against local desktop server)
  app.use((req: Request, res: Response, next: NextFunction) => {
    const rawHost = String(req.headers.host || '').trim().toLowerCase();
    const expected1 = `127.0.0.1:${boundPort}`;
    const expected2 = `localhost:${boundPort}`;
    if (boundPort > 0 && rawHost !== expected1 && rawHost !== expected2) {
      res.status(403).json({ error: 'Header Host tidak diizinkan.' });
      return;
    }
    next();
  });

  // 2. Hardened desktop security headers (NO script-src 'unsafe-inline', explicit connect-src)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self' https://www.youtube.com https://s.ytimg.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "img-src 'self' data: blob: https:",
        "media-src 'self' blob: data: https:",
        "connect-src 'self' http://127.0.0.1:* https://*.googlevideo.com https://*.supabase.co wss://*.supabase.co https://oauth2.googleapis.com https://www.googleapis.com https://accounts.google.com https://accounts.spotify.com https://api.spotify.com https://api.audius.co https://api.piped.private.coffee https://pipedapi.kavin.rocks https://pipedapi.adminforge.de https://inv.nadeko.net https://invidious.nerdvpn.de https://api.invidious.io https://yewtu.be https://itunes.apple.com https://api.jamendo.com https://ws.audioscrobbler.com https://api.listenbrainz.org https://refourx.vercel.app https://lrclib.net https://api.lyrics.ovh https://archive.org https://de1.api.radio-browser.info https://*.radio-browser.info https://api.github.com https://huggingface.co https://cdn-lfs.hf.co https://cdn-lfs-us-1.hf.co",
        "worker-src 'self' blob:",
        "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "object-src 'none'",
      ].join('; ')
    );
    next();
  });

  // 3. Per-launch desktop token gate for sensitive local API routes
  const requireDesktopToken = (req: Request, res: Response, next: NextFunction) => {
    const provided = String(req.headers['x-takt-desktop-token'] || '').trim();
    if (!timingSafeTokenMatch(provided, desktopToken)) {
      res.status(401).json({ error: 'Token sesi desktop tidak valid.' });
      return;
    }
    next();
  };

  app.use('/api/desktop', requireDesktopToken);
  app.use('/api/media-proxy', requireDesktopToken);
  app.use('/api/recognize', requireDesktopToken);
  app.use('/api/storage', requireDesktopToken);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, runtime: 'desktop', host, ytdlpEnabled: enableYtdlp });
  });

  app.get('/api/desktop/resolve-ytdlp', async (req: Request, res: Response) => {
    if (!enableYtdlp) {
      res.status(403).json({ error: 'Modul yt-dlp dinonaktifkan pada pengaturan desktop.' });
      return;
    }
    const videoId = String(req.query.videoId || '').trim();
    const quality = String(req.query.quality || 'normal').trim();
    try {
      const resolved = await resolveWithYtdlp(videoId, quality);
      res.json({
        streamUrl: resolved.url,
        signedProxyUrl: resolved.signedProxyUrl,
        provider: resolved.source,
        quality: resolved.quality,
      });
    } catch {
      res.status(502).json({ error: 'Gagal menyelesaikan aliran via yt-dlp lokal.' });
    }
  });

  registerApiRoutes(app);

  const spaRateLimit = rateLimit({
    windowMs: 60_000,
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => ipKeyGenerator(getTrustedClientIp(req)),
  });
  app.use(express.static(staticDir));
  app.get('/{*splat}', spaRateLimit, (_req: Request, res: Response) => {
    const indexFile = path.join(staticDir, 'index.html');
    if (fs.existsSync(indexFile)) {
      res.sendFile(indexFile);
    } else {
      res.status(404).send('Berkas aplikasi tidak ditemukan.');
    }
  });

  const server = http.createServer(app);
  boundPort = await listenWithDynamicFallback(server, requestedPort);
  const url = `http://${host}:${boundPort}`;

  return {
    url,
    port: boundPort,
    host,
    desktopToken,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}
