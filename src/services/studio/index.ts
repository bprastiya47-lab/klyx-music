/**
 * Modular Studio Services Barrel (`src/services/studio/`)
 * Preserves 100% compatibility with legacy `studioVideoEngine.ts` & `studioRenderer.ts`
 * while exposing v13 Sprint 4B modular pipelines cleanly.
 */
export * from './aestheticUserVideoEngine';
export * from './aestheticFrameRenderer';
export * from './webCodecsPipeline';
export * from './studioDraftStore';
export * from './multiSongPosterEngine';
export * from '../studioVideoEngine';
export * from '../studioRenderer';
