import type { IntroMode } from '../utils/appPreferences';

export type ResolvedIntroMode = 'full' | 'short' | 'reduced' | 'off';

export type IntroTimelinePhase = 'line' | 'bars' | 'pulse' | 'wordmark' | 'settle' | 'done';

export const INTRO_VERSION_STORAGE_KEY = 'takt_intro_last_version_v1';
export const INTRO_SKIP_UNLOCK_MS = 400;

export const INTRO_DURATION_MS: Record<ResolvedIntroMode, number> = {
  full: 3000,
  short: 1200,
  reduced: 600,
  off: 0,
};

/**
 * Resolves which intro mode plays at startup (K11, K12):
 * - 'off' preference -> 'off' (skip immediately)
 * - prefers-reduced-motion -> 'reduced' (600ms static fade)
 * - 'short' preference -> 'short' (1200ms)
 * - First launch or version upgrade -> 'full' (3000ms)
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
 * Deterministic timeline phase for the 3-mode KLYX intro (K11).
 * Full mode (3.00s):
 *   0.00–0.35s: 'line'     (single horizontal accent line)
 *   0.35–1.10s: 'bars'     (7 bars rise staggered 40ms into K silhouette)
 *   1.10–1.60s: 'pulse'    (single beat pulse + glow ring + warm backdrop)
 *   1.60–2.40s: 'wordmark' (KLYX reveal + crossing waveform X draw)
 *   2.40–3.00s: 'settle'   (tagline fade + scale settle)
 */
export function computeIntroPhase(elapsedMs: number, mode: ResolvedIntroMode): IntroTimelinePhase {
  if (mode === 'off') return 'done';
  const duration = INTRO_DURATION_MS[mode];
  if (elapsedMs >= duration) return 'done';
  if (mode === 'reduced') return 'wordmark';
  if (mode === 'short') {
    if (elapsedMs < 380) return 'pulse';
    if (elapsedMs < 920) return 'wordmark';
    return 'settle';
  }
  if (elapsedMs < 350) return 'line';
  if (elapsedMs < 1100) return 'bars';
  if (elapsedMs < 1600) return 'pulse';
  if (elapsedMs < 2400) return 'wordmark';
  return 'settle';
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
