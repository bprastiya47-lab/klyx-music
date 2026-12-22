import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerApiRoutes } from './server/core.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  registerApiRoutes(app);

  if (!IS_PROD) {
    // Dev-mode self-destructing Service Worker: if the user's browser still has a stale
    // `dev-sw.js` or `sw.js` from older VitePWA builds, returning a real JS self-unregistering
    // script forces Chrome/Edge to replace and remove it immediately on reload.
    app.get(['/dev-sw.js', '/sw.js', '/registerSW.js'], (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      res.send(
        [
          "self.addEventListener('install', () => { self.skipWaiting(); });",
          "self.addEventListener('activate', (event) => {",
          '  event.waitUntil((async () => {',
          '    try {',
          '      const keys = await caches.keys();',
          '      await Promise.all(keys.map((k) => caches.delete(k)));',
          '    } catch {}',
          '    try { await self.registration.unregister(); } catch {}',
          '    try {',
          '      const clients = await self.clients.matchAll({ type: "window" });',
          '      clients.forEach((c) => { try { c.navigate(c.url); } catch {} });',
          '    } catch {}',
          '  })());',
          '});',
        ].join('\n')
      );
    });

    app.use((req: Request, res: Response, next) => {
      if (req.method === 'GET' && (req.path === '/' || req.path.endsWith('.html'))) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      }
      next();
    });

    // Lazy-import Vite only in development so production boot stays lightweight
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Lazy-import production static rate limiter only when serving dist/
    const [{ rateLimit, ipKeyGenerator }, { getTrustedClientIp }] = await Promise.all([
      import('express-rate-limit'),
      import('./server/limits.js'),
    ]);
    const distPath = path.resolve(__dirname, 'dist');
    const indexFile = path.join(distPath, 'index.html');
    const hasIndex = fs.existsSync(indexFile);
    const spaRateLimit = rateLimit({
      windowMs: 60_000,
      limit: 300,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: (req) => ipKeyGenerator(getTrustedClientIp(req)),
    });
    app.use(express.static(distPath, { maxAge: '7d', index: false }));
    app.get('/{*splat}', spaRateLimit, (_req: Request, res: Response) => {
      if (hasIndex || fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build belum tersedia.');
      }
    });
  }

  const HOST = process.env.HOST || '127.0.0.1';
  app.listen(PORT, HOST, () => {
    console.log(`ReFourX server running on http://${HOST}:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start ReFourX server:', err);
  process.exit(1);
});
