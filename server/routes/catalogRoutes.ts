import type { Express } from 'express';
import type { ServerRouteContext } from './shared';
import { registerArtistRoutes } from './catalog/artistHandler';
import { registerRadioPodcastAndImportRoutes } from './catalog/radioPodcastHandler';
import {
  dedupeServerTracks,
  registerCatalogSearchRoutes,
  searchCatalogCombined,
  searchViaAudius,
  searchViaJamendo,
} from './catalog/searchHandler';

export {
  dedupeServerTracks,
  searchCatalogCombined,
  searchViaAudius,
  searchViaJamendo,
};

/**
 * Registers all catalog, artist profile, radio/podcast RSS, recognition, and playlist import routes
 * by delegating cleanly to modular handlers under `server/routes/catalog/`.
 */
export function registerCatalogRoutes(app: Express, ctx: ServerRouteContext): void {
  registerCatalogSearchRoutes(app, ctx);
  registerArtistRoutes(app, ctx);
  registerRadioPodcastAndImportRoutes(app, ctx);
}
