import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { registerApiRoutes } from './core';
import { resolveWithYtdlp } from './ytdlpResolver';

export interface DesktopServerOptions {
  host?: string;
  port?: number;
  staticDir: string;
  dataDir?: string;
}

export interface DesktopServerHandle {
  url: string;
  port: number;
  host: string;
  close: () => Promise<void>;
}

export async function startDesktopServer(
  options: DesktopServerOptions
): Promise<DesktopServerHandle> {
  const host = options.host || '127.0.0.1';
  const port = typeof options.port === 'number' ? options.port : 0;
  const staticDir = path.resolve(options.staticDir);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);

  // Security headers including CSP tailored for TAKT desktop webview
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self' https: data: blob:",
        "script-src 'self' 'unsafe-inline' https://www.youtube.com https://s.ytimg.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "img-src 'self' https: data: blob:",
        "media-src 'self' https: data: blob:",
        "connect-src 'self' https: http://127.0.0.1:*",
        "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com",
        "font-src 'self' https://fonts.gstatic.com data:",
      ].join('; ')
    );
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, runtime: 'desktop', host });
  });

  app.get('/api/desktop/resolve-ytdlp', async (req: Request, res: Response) => {
    const videoId = String(req.query.videoId || '').trim();
    const quality = String(req.query.quality || 'normal').trim();
    try {
      const resolved = await resolveWithYtdlp(videoId, quality);
      res.json({ streamUrl: resolved.url, provider: resolved.source, quality: resolved.quality });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(502).json({ error: 'Gagal menyelesaikan aliran via yt-dlp lokal.', reason: msg });
    }
  });

  registerApiRoutes(app);

  app.use(express.static(staticDir));
  app.get('/{*splat}', (_req: Request, res: Response) => {
    const indexFile = path.join(staticDir, 'index.html');
    if (fs.existsSync(indexFile)) {
      res.sendFile(indexFile);
    } else {
      res.status(404).send('Berkas aplikasi tidak ditemukan.');
    }
  });

  const server = http.createServer(app);

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const addr = server.address() as AddressInfo;
  const boundPort = addr.port;
  const url = `http://${host}:${boundPort}`;

  return {
    url,
    port: boundPort,
    host,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}
