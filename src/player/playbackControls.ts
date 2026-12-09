import type { ABLoopState } from './dspPro';

/**
 * Precision playback speed presets exposed in the Expanded Now Playing
 * quick-picker popover (synced smoothly with Web Audio / HTML5 / YouTube / Native ExoPlayer).
 */
export const PRECISION_SPEED_STEPS = [0.75, 0.85, 1.0, 1.15, 1.25, 1.5] as const;

export type PrecisionSpeedStep = (typeof PRECISION_SPEED_STEPS)[number];

/** Format playback speed cleanly with tabular-friendly decimals (e.g. "1.0x", "0.85x", "1.25x"). */
export function formatSpeedLabel(rate: number): string {
  const safe = Number.isFinite(rate) && rate > 0 ? rate : 1;
  const rounded = Math.round(safe * 100) / 100;
  if (Math.abs(rounded - Math.round(rounded * 10) / 10) < 0.001) {
    return `${rounded.toFixed(1)}x`;
  }
  return `${rounded.toFixed(2)}x`;
}

export interface NextAbLoopStepResult {
  action: 'set-a' | 'set-b' | 'clear';
  pointASec: number | null;
  pointBSec: number | null;
}

/**
 * 3-tap A-B Loop state machine:
 * - Tap 1 (idle): mark Point A at current position
 * - Tap 2 (Point A marked): mark Point B (normalizing order & guaranteeing >= 1s span)
 * - Tap 3 (A-B active): clear loop cleanly
 */
export function computeNextAbLoopStep(
  abLoop: ABLoopState,
  currentTimeSec: number,
  durationSec: number
): NextAbLoopStepResult {
  const maxDur = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
  const safeNow = Math.max(0, Number.isFinite(currentTimeSec) ? currentTimeSec : 0);
  const clampedNow = maxDur > 0 ? Math.min(safeNow, maxDur) : safeNow;

  // Tap 3: active loop -> release
  if (abLoop.enabled && abLoop.pointASec !== null && abLoop.pointBSec !== null) {
    return { action: 'clear', pointASec: null, pointBSec: null };
  }

  // Tap 1: idle -> mark Point A
  if (abLoop.pointASec === null) {
    return {
      action: 'set-a',
      pointASec: Math.round(clampedNow * 10) / 10,
      pointBSec: null,
    };
  }

  // Tap 2: Point A already set -> mark Point B
  let rawA = abLoop.pointASec;
  let rawB = clampedNow;

  // Ensure at least 1.0s loop span so rapid double-taps still create a valid musical segment
  if (Math.abs(rawB - rawA) < 1) {
    if (maxDur > 0 && rawA + 2 <= maxDur) {
      rawB = rawA + 2;
    } else if (maxDur === 0) {
      rawB = rawA + 2;
    } else if (rawA - 2 >= 0) {
      rawB = rawA - 2;
    } else {
      rawA = 0;
      rawB = Math.max(1, maxDur);
    }
  }

  const start = Math.round(Math.min(rawA, rawB) * 10) / 10;
  const end = Math.round(Math.max(rawA, rawB) * 10) / 10;
  return {
    action: 'set-b',
    pointASec: start,
    pointBSec: end,
  };
}

export interface AbLoopBarGeometry {
  aPct: number | null;
  bPct: number | null;
  spanWidthPct: number;
}

/** Compute normalized progress bar percentages (0..100) for A-B range highlight & pins. */
export function computeAbLoopBarPercentages(
  abLoop: ABLoopState,
  durationSec: number
): AbLoopBarGeometry {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return { aPct: null, bPct: null, spanWidthPct: 0 };
  }
  const clampPct = (sec: number) => Math.max(0, Math.min(100, (sec / durationSec) * 100));
  const aPct = abLoop.pointASec !== null ? clampPct(abLoop.pointASec) : null;
  const bPct = abLoop.pointBSec !== null ? clampPct(abLoop.pointBSec) : null;
  const spanWidthPct =
    aPct !== null && bPct !== null && bPct > aPct ? Math.max(0.8, bPct - aPct) : 0;
  return { aPct, bPct, spanWidthPct };
}

export type MiniSwipeOutcome = 'next' | 'prev' | 'expand' | 'dismiss' | 'none';

/** Evaluate final touch gesture outcome on the floating Mini-Player. */
export function computeMiniSwipeOutcome(
  dx: number,
  dy: number,
  horizontalThresholdPx = 52
): MiniSwipeOutcome {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);

  if (dy < -42 && absY > absX) return 'expand';
  if (dy > 44 && absY > absX) return 'dismiss';
  if (absX >= horizontalThresholdPx && absX > absY) {
    return dx < 0 ? 'next' : 'prev';
  }
  return 'none';
}

/** Apply smooth elastic resistance to live Mini-Player horizontal swipe translation. */
export function clampMiniSwipeOffset(dx: number, maxPx = 76): number {
  if (!Number.isFinite(dx) || dx === 0) return 0;
  const sign = dx < 0 ? -1 : 1;
  const abs = Math.abs(dx);
  if (abs <= maxPx * 0.6) return Math.round(dx * 10) / 10;
  const extra = abs - maxPx * 0.6;
  const damped = maxPx * 0.6 + Math.min(maxPx * 0.4, extra * 0.35);
  return Math.round(sign * damped * 10) / 10;
}
