/**
 * Elastic Liquid Wave SVG Bezier geometry & threshold math for LiquidOnboarding.
 *
 * Uses the classic 4-segment symmetric cubic Bezier bell curve (Cuberto / Candillon
 * Liquid Swipe topology) so the incoming slide smoothly bulges from the viewport edge,
 * tracks pointer Y coordinates in real time, and sweeps cleanly across 0..100% width.
 */

export type LiquidWaveSide = 'right' | 'left';

export interface LiquidWaveParams {
  /** Viewport width in CSS pixels */
  width: number;
  /** Viewport height in CSS pixels */
  height: number;
  /** Normalized drag/open progress in [0, 1] */
  progress: number;
  /** Vertical focal point of the wave crest in CSS pixels */
  centerY: number;
  /** Edge from which the liquid wave emanates ('right' = next slide, 'left' = prev slide) */
  side: LiquidWaveSide;
}

export interface LiquidWaveSnapshot {
  /** SVG path `d` attribute for `<clipPath clipPathUnits="userSpaceOnUse">` */
  path: string;
  /** Current X coordinate of the floating circular edge handle */
  handleX: number;
  /** Current Y coordinate of the floating circular edge handle */
  handleY: number;
  /** Suggested opacity [0..1] for the floating handle as the wave opens */
  handleOpacity: number;
}

export const LIQUID_SWIPE_THRESHOLD = 0.35;
export const LIQUID_SWIPE_VELOCITY_THRESHOLD = 0.45; // px/ms

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Computes whether a completed drag gesture should snap forward (open next/prev slide)
 * or rebound elastically back to the resting edge.
 */
export function shouldCommitLiquidSwipe(progress: number, velocityPxPerMs: number): boolean {
  return progress >= LIQUID_SWIPE_THRESHOLD || velocityPxPerMs >= LIQUID_SWIPE_VELOCITY_THRESHOLD;
}

/**
 * Generates an SVG closed polygon/Bezier path representing the revealed region of the
 * incoming slide at any progress `p` in `[0, 1]` and vertical pointer coordinate `centerY`.
 */
export function computeLiquidWaveSnapshot(params: LiquidWaveParams): LiquidWaveSnapshot {
  const width = Math.max(320, params.width);
  const height = Math.max(320, params.height);
  const p = clamp(params.progress, 0, 1);
  const isDesktop = width >= 1024;

  // Keep wave crest inside safe vertical bounds so the curve never clips awkwardly at top/bottom
  const safeMarginY = Math.min(124, height * 0.16);
  const cy = clamp(params.centerY, safeMarginY, height - safeMarginY);

  // Subtle idle edge lip peeking from the right (0 when swiping backwards from left at rest)
  const minSideWidth = params.side === 'right' ? (isDesktop ? 26 : 18) : 0;
  const maxSideWidth = width + 48;

  // Smooth nonlinear side advancement: holds edge briefly while bulge grows, then floods full width
  const sideProgress = Math.pow(p, 1.28);
  const sideWidth = minSideWidth + (maxSideWidth - minSideWidth) * sideProgress;

  // Elastic horizontal bulge radius: refined organic resting wave -> fluid stretch mid-drag -> flat at p=1
  const idleHorRadius = params.side === 'right' ? (isDesktop ? 50 : 46) : 0;
  const peakExtraHor = Math.min(width * 0.42, isDesktop ? 310 : 180);
  const stretchBell = Math.sin(p * Math.PI);
  const horRadius = idleHorRadius * (1 - p) + peakExtraHor * Math.pow(stretchBell, 0.88);

  // Vertical radius expands gracefully with drag progress so wave wraps smoothly top-to-bottom
  const idleVerRadius = params.side === 'right' ? (isDesktop ? 104 : 88) : 68;
  const maxVerRadius = height * 0.84;
  const verRadius = idleVerRadius + (maxVerRadius - idleVerRadius) * Math.pow(p, 0.76);

  const rx = Math.max(0, horRadius);
  const ry = Math.max(24, verRadius);

  // Refined 4-segment liquid curve control points (silky S-bell proportions, no harsh corners)
  const curveTopY = cy - ry * 1.22;
  const curveBottomY = cy + ry * 1.22;

  let path: string;
  let handleX: number;

  if (params.side === 'right') {
    const edgeX = width - sideWidth;
    const crestX = edgeX - rx;

    const p0x = edgeX;
    const p0y = curveTopY;

    const c1x = edgeX;
    const c1y = cy - ry * 0.76;
    const c2x = edgeX - rx * 0.48;
    const c2y = cy - ry * 0.56;
    const p1x = edgeX - rx * 0.76;
    const p1y = cy - ry * 0.34;

    const c3x = edgeX - rx * 1.01;
    const c3y = cy - ry * 0.16;
    const c4x = crestX;
    const c4y = cy - ry * 0.08;
    const p2x = crestX;
    const p2y = cy;

    const c5x = crestX;
    const c5y = cy + ry * 0.08;
    const c6x = edgeX - rx * 1.01;
    const c6y = cy + ry * 0.16;
    const p3x = edgeX - rx * 0.76;
    const p3y = cy + ry * 0.34;

    const c7x = edgeX - rx * 0.48;
    const c7y = cy + ry * 0.56;
    const c8x = edgeX;
    const c8y = cy + ry * 0.76;
    const p4x = edgeX;
    const p4y = curveBottomY;

    path = [
      `M ${width + 4} -4`,
      `L ${p0x.toFixed(2)} -4`,
      `L ${p0x.toFixed(2)} ${p0y.toFixed(2)}`,
      `C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p1x.toFixed(2)} ${p1y.toFixed(2)}`,
      `C ${c3x.toFixed(2)} ${c3y.toFixed(2)}, ${c4x.toFixed(2)} ${c4y.toFixed(2)}, ${p2x.toFixed(2)} ${p2y.toFixed(2)}`,
      `C ${c5x.toFixed(2)} ${c5y.toFixed(2)}, ${c6x.toFixed(2)} ${c6y.toFixed(2)}, ${p3x.toFixed(2)} ${p3y.toFixed(2)}`,
      `C ${c7x.toFixed(2)} ${c7y.toFixed(2)}, ${c8x.toFixed(2)} ${c8y.toFixed(2)}, ${p4x.toFixed(2)} ${p4y.toFixed(2)}`,
      `L ${p4x.toFixed(2)} ${height + 4}`,
      `L ${width + 4} ${height + 4}`,
      'Z',
    ].join(' ');

    // Keep 48px touch handle at least 16px inside the right screen edge (center <= width - 40) to avoid Android/iOS Edge Back conflict
    const rightSafeInset = isDesktop ? 36 : 40;
    handleX = clamp(crestX + (isDesktop ? 28 : 24), 28, width - rightSafeInset);
  } else {
    const edgeX = sideWidth;
    const crestX = edgeX + rx;

    const p0x = edgeX;
    const p0y = curveTopY;

    const c1x = edgeX;
    const c1y = cy - ry * 0.76;
    const c2x = edgeX + rx * 0.48;
    const c2y = cy - ry * 0.56;
    const p1x = edgeX + rx * 0.76;
    const p1y = cy - ry * 0.34;

    const c3x = edgeX + rx * 1.01;
    const c3y = cy - ry * 0.16;
    const c4x = crestX;
    const c4y = cy - ry * 0.08;
    const p2x = crestX;
    const p2y = cy;

    const c5x = crestX;
    const c5y = cy + ry * 0.08;
    const c6x = edgeX + rx * 1.01;
    const c6y = cy + ry * 0.16;
    const p3x = edgeX + rx * 0.76;
    const p3y = cy + ry * 0.34;

    const c7x = edgeX + rx * 0.48;
    const c7y = cy + ry * 0.56;
    const c8x = edgeX;
    const c8y = cy + ry * 0.76;
    const p4x = edgeX;
    const p4y = curveBottomY;

    path = [
      `M -4 -4`,
      `L ${p0x.toFixed(2)} -4`,
      `L ${p0x.toFixed(2)} ${p0y.toFixed(2)}`,
      `C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p1x.toFixed(2)} ${p1y.toFixed(2)}`,
      `C ${c3x.toFixed(2)} ${c3y.toFixed(2)}, ${c4x.toFixed(2)} ${c4y.toFixed(2)}, ${p2x.toFixed(2)} ${p2y.toFixed(2)}`,
      `C ${c5x.toFixed(2)} ${c5y.toFixed(2)}, ${c6x.toFixed(2)} ${c6y.toFixed(2)}, ${p3x.toFixed(2)} ${p3y.toFixed(2)}`,
      `C ${c7x.toFixed(2)} ${c7y.toFixed(2)}, ${c8x.toFixed(2)} ${c8y.toFixed(2)}, ${p4x.toFixed(2)} ${p4y.toFixed(2)}`,
      `L ${p4x.toFixed(2)} ${height + 4}`,
      `L -4 ${height + 4}`,
      'Z',
    ].join(' ');

    const leftSafeInset = isDesktop ? 36 : 40;
    handleX = clamp(crestX - (isDesktop ? 28 : 24), leftSafeInset, width - 28);
  }

  const handleOpacity = clamp(1 - p * 2.6, 0, 1);

  return {
    path,
    handleX,
    handleY: cy,
    handleOpacity,
  };
}
