import type { IntroMode } from '../utils/appPreferences';

export type ResolvedIntroMode = 'full' | 'short' | 'reduced' | 'off';

export type IntroTimelinePhase = 'x-land' | 'refourx-reveal' | 'hold' | 'done';

export const INTRO_VERSION_STORAGE_KEY = 'takt_intro_last_version_v1';
export const INTRO_SKIP_UNLOCK_MS = 250;
export const INTRO_FAILSAFE_BUFFER_MS = 250;

/**
 * Computes resilient elapsed milliseconds using wall-clock time alongside performance.now()
 * so throttled/minimized tabs and Android WebViews never freeze or get stuck on the splash intro.
 */
export function computeIntroElapsedMs(
  startWallMs: number,
  nowWallMs: number,
  startPerfMs?: number,
  nowPerfMs?: number
): number {
  const wallDelta = Number.isFinite(nowWallMs - startWallMs) ? Math.max(0, nowWallMs - startWallMs) : 0;
  const perfDelta =
    typeof startPerfMs === 'number' &&
    typeof nowPerfMs === 'number' &&
    Number.isFinite(nowPerfMs - startPerfMs)
      ? Math.max(0, nowPerfMs - startPerfMs)
      : 0;
  return Math.max(wallDelta, perfDelta);
}

/**
 * ReFourX Kinetic Splash Timeline (~1.4s total for full reveal):
 * - full:    1400ms (0–380ms X center land -> 380–1040ms X slides right & ReFour unfolds -> 1040–1400ms hold + crossfade)
 * - short:   1050ms (0–260ms X land -> 260–760ms unfold -> 760–1050ms hold + crossfade)
 * - reduced: 550ms  (static crisp lockup + fade)
 * - off:     0ms
 */
export const INTRO_DURATION_MS: Record<ResolvedIntroMode, number> = {
  full: 1400,
  short: 1050,
  reduced: 550,
  off: 0,
};

/**
 * Resolves which intro mode plays at startup:
 * - 'off' preference -> 'off' (skip immediately)
 * - prefers-reduced-motion -> 'reduced' (550ms static fade)
 * - 'short' preference -> 'short' (1050ms)
 * - First launch or version upgrade -> 'full' (1400ms)
 * - Subsequent launches on same version -> 'short' (1050ms)
 */
export function resolveStartupIntroMode(opts: {
  preference: IntroMode;
  lastSeenVersion: string | null;
  currentVersion: string;
  reducedMotion: boolean;
  isManualReplay?: boolean;
}): ResolvedIntroMode {
  if (opts.preference === 'off' && !opts.isManualReplay) {
    return 'off';
  }
  if (opts.reducedMotion) {
    return 'reduced';
  }
  if (opts.isManualReplay) {
    return opts.preference === 'short' ? 'short' : 'full';
  }
  if (opts.preference === 'short') {
    return 'short';
  }
  if (!opts.lastSeenVersion || opts.lastSeenVersion !== opts.currentVersion) {
    return 'full';
  }
  return 'short';
}

export function canSkipIntro(elapsedMs: number): boolean {
  return Number.isFinite(elapsedMs) && elapsedMs >= INTRO_SKIP_UNLOCK_MS;
}

/**
 * Deterministic 3-phase timeline for the ReFourX (X -> ReFourX) 60fps masked horizontal reveal:
 * Full mode (1.40s):
 *   0.00–0.38s: 'x-land'         (minimal geometric X lands cleanly at center)
 *   0.38–1.04s: 'refourx-reveal' (X glides right while "ReFour" unfolds outward from behind X)
 *   1.04–1.40s: 'hold'           (crisp lockup hold + smooth crossfade into app)
 */
export function computeIntroPhase(elapsedMs: number, mode: ResolvedIntroMode): IntroTimelinePhase {
  if (mode === 'off') return 'done';
  const duration = INTRO_DURATION_MS[mode];
  if (elapsedMs >= duration) return 'done';
  if (mode === 'reduced') return 'hold';
  if (mode === 'short') {
    if (elapsedMs < 260) return 'x-land';
    if (elapsedMs < 760) return 'refourx-reveal';
    return 'hold';
  }
  if (elapsedMs < 380) return 'x-land';
  if (elapsedMs < 1040) return 'refourx-reveal';
  return 'hold';
}

export function loadLastIntroVersion(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(INTRO_VERSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function markIntroVersionSeen(version: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(INTRO_VERSION_STORAGE_KEY, version);
  } catch {
    // Ignore storage quota errors
  }
}
