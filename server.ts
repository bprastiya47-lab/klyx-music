import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerApiRoutes } from './server/core';
import { createRateLimitStore, getTrustedClientIp } from './server/limits';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function createServer() {
  const app = express();
  registerApiRoutes(app);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const spaLimitStore = createRateLimitStore();
    app.use(express.static(distPath));
    app.get('/{*splat}', async (req: Request, res: Response) => {
      const rl = await spaLimitStore.consume(`spa:${getTrustedClientIp(req)}`, 300, 60_000);
      if (!rl.allowed) {
        res.status(429).send('Terlalu banyak permintaan.');
        return;
      }
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build belum tersedia.');
      }
    });
  }

  const HOST = process.env.HOST || '127.0.0.1';
  app.listen(PORT, HOST, () => {
    console.log(`TAKT Spatial Acoustic Lounge server running on http://${HOST}:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start TAKT server:', err);
  process.exit(1);
});
