import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerApiRoutes } from './server/core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  registerApiRoutes(app);

  if (!IS_PROD) {
    // Lazy-import Vite only in development so production boot stays lightweight
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Lazy-import production static rate limiter only when serving dist/
    const [{ rateLimit }, { getTrustedClientIp }] = await Promise.all([
      import('express-rate-limit'),
      import('./server/limits'),
    ]);
    const distPath = path.resolve(__dirname, 'dist');
    const indexFile = path.join(distPath, 'index.html');
    const hasIndex = fs.existsSync(indexFile);
    const spaRateLimit = rateLimit({
      windowMs: 60_000,
      limit: 300,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: (req) => getTrustedClientIp(req),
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
