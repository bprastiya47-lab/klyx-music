import type { IntroMode } from '../utils/appPreferences';

export type ResolvedIntroMode = 'full' | 'short' | 'reduced' | 'off';

export type IntroTimelinePhase = 'x-land' | 'refourx-reveal' | 'hold' | 'done';

export const INTRO_VERSION_STORAGE_KEY = 'refourx_intro_last_version_v13_ribbon';
export const LEGACY_INTRO_VERSION_STORAGE_KEY = 'takt_intro_last_version_v1';
export const INTRO_SKIP_UNLOCK_MS = 250;
export const INTRO_FAILSAFE_BUFFER_MS = 250;

/**
 * Default App Mode duration (1350ms) — crisp vertical Folded-Ribbon X unfold +
 * electric lime bevel sweep & ReFourX wordmark reveal without delaying playback.
 */
export const APP_MODE_INTRO_DURATION_MS = 1350;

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
 * ReFourX v13 Vertical Cinematic Sculptural Folded-Ribbon X Splash Timeline:
 * - short (App Mode): 1350ms (0–38% wings unfold & knot locks -> 35–72% lime bevel gleam & ReFourX reveal -> 72–100% settle & crossfade)
 * - full (Cinematic): 2400ms (0–38% wings unfold & knot locks -> 35–72% lime bevel gleam & ReFourX reveal -> 72–100% settle & crossfade)
 * - reduced:           500ms (crisp static vertical lockup + gentle crossfade)
 * - off:                 0ms
 */
export const INTRO_DURATION_MS: Record<ResolvedIntroMode, number> = {
  full: 2400,
  short: APP_MODE_INTRO_DURATION_MS,
  reduced: 500,
  off: 0,
};

/**
 * Returns true when the user has already experienced the intro on the current app version,
 * allowing automatic disable after the first visit (while still allowing manual replay from Settings).
 */
export function shouldAutoSkipAfterFirstVisit(
  lastSeenVersion: string | null,
  currentVersion: string
): boolean {
  return Boolean(lastSeenVersion && lastSeenVersion === currentVersion);
}

/**
 * Resolves which intro mode plays at startup:
 * - 'off' preference -> 'off' (skip immediately unless manually replayed)
 * - prefers-reduced-motion -> 'reduced' (500ms static fade)
 * - firstVisitOnly: true on repeat launch of same version -> 'off' (auto-disabled after first visit)
 * - 'short' preference -> 'short' (1350ms App Mode)
 * - First launch or version upgrade with 'full' -> 'full' (2400ms Cinematic Mode)
 * - Subsequent launches on same version (legacy mode without firstVisitOnly) -> 'short' (1350ms)
 */
export function resolveStartupIntroMode(opts: {
  preference: IntroMode;
  lastSeenVersion: string | null;
  currentVersion: string;
  reducedMotion: boolean;
  isManualReplay?: boolean;
  firstVisitOnly?: boolean;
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
  if (opts.firstVisitOnly && shouldAutoSkipAfterFirstVisit(opts.lastSeenVersion, opts.currentVersion)) {
    return 'off';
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
 * Deterministic 3-phase vertical cinematic timeline (0-38% / 38-72% / 72-100%):
 * - Phase 1 (0%–38%):   'x-land'         (left & right titanium wings unfold + scale 0.86->1.0, central knot locks)
 * - Phase 2 (38%–72%):  'refourx-reveal' (electric-lime inner bevels gleam + ReFourX rises with tightening tracking)
 * - Phase 3 (72%–100%): 'hold'           (brief calm settle + smooth crossfade into the app)
 */
export function computeIntroPhase(elapsedMs: number, mode: ResolvedIntroMode): IntroTimelinePhase {
  if (mode === 'off') return 'done';
  const duration = INTRO_DURATION_MS[mode];
  if (elapsedMs >= duration) return 'done';
  if (mode === 'reduced') return 'hold';
  const progress = duration > 0 ? elapsedMs / duration : 1;
  if (progress < 0.38) return 'x-land';
  if (progress < 0.72) return 'refourx-reveal';
  return 'hold';
}

export function loadLastIntroVersion(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const current = localStorage.getItem(INTRO_VERSION_STORAGE_KEY);
    if (current) return current;
    return localStorage.getItem(LEGACY_INTRO_VERSION_STORAGE_KEY);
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

export function resetIntroSeenVersion(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(INTRO_VERSION_STORAGE_KEY);
    localStorage.removeItem(LEGACY_INTRO_VERSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
