import express from 'express';
import type { Express, Request, Response } from 'express';
import { registerApiRoutes } from '../server/core.js';

let cachedApp: Express | null = null;

/**
 * Lightweight lazy-initialized Express singleton for Vercel serverless cold-start (<250ms).
 * Avoids eager Vite, filesystem, or desktop-only module imports at module load time.
 */
function getServerlessApp(): Express {
  if (!cachedApp) {
    const app = express();
    app.disable('x-powered-by');
    registerApiRoutes(app);
    cachedApp = app;
  }
  return cachedApp;
}

export default function handler(req: Request, res: Response): void {
  const app = getServerlessApp();
  app(req, res);
}
