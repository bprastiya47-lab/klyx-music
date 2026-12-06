import type { Express } from 'express';
import { createRateLimitStore } from './limits';
import { registerCatalogRoutes } from './routes/catalogRoutes';
import { registerLyricsRoutes } from './routes/lyricsRoutes';
import { serverQuotaGuard, type NormalizedServerTrack, type ServerRouteContext } from './routes/shared';
import { registerStreamRoutes } from './routes/streamRoutes';

export { serverQuotaGuard, type NormalizedServerTrack };

/**
 * Registers all KLYX API routes on the given Express app (shared by server.ts, server/desktop.ts & api/index.ts).
 */
export function registerApiRoutes(app: Express): void {
  const rlStore = createRateLimitStore();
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
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    next();
  });

  registerCatalogRoutes(app, ctx);
  registerStreamRoutes(app, ctx);
  registerLyricsRoutes(app, ctx);
}
