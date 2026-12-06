import type { IntroMode } from '../utils/appPreferences';

export type ResolvedIntroMode = 'full' | 'short' | 'reduced' | 'off';

export type IntroTimelinePhase = 'x-land' | 'klyx-reveal' | 'hold' | 'done';

export const INTRO_VERSION_STORAGE_KEY = 'takt_intro_last_version_v1';
export const INTRO_SKIP_UNLOCK_MS = 400;

export const INTRO_DURATION_MS: Record<ResolvedIntroMode, number> = {
  full: 2100,
  short: 1200,
  reduced: 600,
  off: 0,
};

/**
 * Resolves which intro mode plays at startup (K11, K12):
 * - 'off' preference -> 'off' (skip immediately)
 * - prefers-reduced-motion -> 'reduced' (600ms static fade)
 * - 'short' preference -> 'short' (1200ms)
 * - First launch or version upgrade -> 'full' (2100ms)
 * - Subsequent launches on same version -> 'short' (1200ms)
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
 * Deterministic 3-phase timeline for the KLYX (X -> KLYX) 60fps intro:
 * Full mode (2.10s):
 *   0.00–0.55s: 'x-land'      (two-tone X snaps scale(1.22) -> scale(1) at center)
 *   0.55–1.15s: 'klyx-reveal' (X glides right, 4 #B8F21D bars stagger in, KLY slides in)
 *   1.15–2.10s: 'hold'        (clean lockup hold + crossfade out)
 */
export function computeIntroPhase(elapsedMs: number, mode: ResolvedIntroMode): IntroTimelinePhase {
  if (mode === 'off') return 'done';
  const duration = INTRO_DURATION_MS[mode];
  if (elapsedMs >= duration) return 'done';
  if (mode === 'reduced') return 'hold';
  if (mode === 'short') {
    if (elapsedMs < 300) return 'x-land';
    if (elapsedMs < 720) return 'klyx-reveal';
    return 'hold';
  }
  if (elapsedMs < 550) return 'x-land';
  if (elapsedMs < 1150) return 'klyx-reveal';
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
