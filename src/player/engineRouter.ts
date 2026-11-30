import type { EngineKind } from './engine/types';

export type TrackSourceKind = 'online' | 'offline' | 'studio' | 'cache';

export interface EngineRouteInput {
  isAndroidNativeAvailable: boolean;
  sourceKind: TrackSourceKind;
  forceWebFallback?: boolean;
}

export interface DualEngineState {
  nativePlaying: boolean;
  webPlaying: boolean;
}

/**
 * Single-engine-per-platform router (Invariant I2):
 * - On Android with TaktPlayer plugin available, ALL sources (online, offline, studio, cache)
 *   route to ExoPlayer (`native-android`). Web/YouTube IFrame is only used as explicit last resort.
 * - On Web/Desktop/iOS, always routes to `web`.
 */
export function resolveTargetEngine(input: EngineRouteInput): EngineKind {
  if (input.isAndroidNativeAvailable && !input.forceWebFallback) {
    return 'native-android';
  }
  return 'web';
}

/**
 * Returns true if IndexedDB Smart Cache should be used for playback.
 * Disabled on Android native because Media3 SimpleCache handles disk caching natively.
 */
export function shouldUseWebSmartCache(isAndroidNativeAvailable: boolean): boolean {
  return !isAndroidNativeAvailable;
}

/**
 * Guard invariant: native and web audio engines must NEVER report playing simultaneously.
 */
export function isDualEngineOverlap(state: DualEngineState): boolean {
  return Boolean(state.nativePlaying && state.webPlaying);
}
