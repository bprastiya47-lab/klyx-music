/**
 * ReFourX Studio Canvas Safety & Offscreen Buffer Guard (v10.5)
 *
 * Prevents `IndexSizeError: Failed to execute 'drawImage' on 'CanvasRenderingContext2D':
 * The image argument is a canvas element with a width or height of 0` and guarantees
 * every main & offscreen Studio canvas initializes with valid non-zero HD dimensions.
 */

export const STUDIO_DEFAULT_CANVAS_WIDTH = 720;
export const STUDIO_DEFAULT_CANVAS_HEIGHT = 1280;

export type DrawableCanvasSource =
  | HTMLCanvasElement
  | HTMLImageElement
  | HTMLVideoElement
  | ImageBitmap
  | null
  | undefined;

export interface SourceDimensions {
  width: number;
  height: number;
  ready: boolean;
}

/**
 * Inspects any CanvasImageSource and returns its real pixel dimensions + readiness.
 * Returns `ready: false` whenever width <= 0 or height <= 0 (or unloaded image/video).
 */
export function getSafeSourceDimensions(source: DrawableCanvasSource): SourceDimensions {
  if (!source) return { width: 0, height: 0, ready: false };

  // HTMLVideoElement check
  if (
    (typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement) ||
    ('videoWidth' in source && 'videoHeight' in source)
  ) {
    const vid = source as HTMLVideoElement;
    const w = Number(vid.videoWidth || 0);
    const h = Number(vid.videoHeight || 0);
    const hasFrame = typeof vid.readyState === 'number' ? vid.readyState >= 2 : true;
    return { width: w, height: h, ready: hasFrame && w > 0 && h > 0 };
  }

  // HTMLImageElement check
  if (
    (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) ||
    ('naturalWidth' in source && 'naturalHeight' in source)
  ) {
    const img = source as HTMLImageElement;
    const nw = Number(img.naturalWidth || 0);
    const nh = Number(img.naturalHeight || 0);
    const isComplete = typeof img.complete === 'boolean' ? img.complete : true;
    return { width: nw, height: nh, ready: isComplete && nw > 0 && nh > 0 };
  }

  // HTMLCanvasElement / OffscreenCanvas / ImageBitmap
  const canvasLike = source as HTMLCanvasElement | ImageBitmap;
  const w = Number(canvasLike.width || 0);
  const h = Number(canvasLike.height || 0);
  return { width: w, height: h, ready: Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 };
}

export function isDrawableCanvasSource(source: DrawableCanvasSource): source is NonNullable<DrawableCanvasSource> {
  return getSafeSourceDimensions(source).ready;
}

/**
 * Ensures a canvas element always has valid positive integer dimensions (default 720x1280).
 * Only mutates `width`/`height` when dimensions actually differ so existing pixels are preserved.
 */
export function ensureValidCanvasSize(
  canvas: HTMLCanvasElement | null | undefined,
  desiredWidth = STUDIO_DEFAULT_CANVAS_WIDTH,
  desiredHeight = STUDIO_DEFAULT_CANVAS_HEIGHT
): { width: number; height: number } {
  const safeW =
    Number.isFinite(desiredWidth) && desiredWidth >= 1
      ? Math.round(desiredWidth)
      : STUDIO_DEFAULT_CANVAS_WIDTH;
  const safeH =
    Number.isFinite(desiredHeight) && desiredHeight >= 1
      ? Math.round(desiredHeight)
      : STUDIO_DEFAULT_CANVAS_HEIGHT;

  if (canvas) {
    if (!Number.isFinite(canvas.width) || canvas.width <= 0 || canvas.width !== safeW) {
      canvas.width = safeW;
    }
    if (!Number.isFinite(canvas.height) || canvas.height <= 0 || canvas.height !== safeH) {
      canvas.height = safeH;
    }
  }
  return { width: safeW, height: safeH };
}

/**
 * Crash-proof wrapper around `CanvasRenderingContext2D.drawImage`.
 * Validates:
 * 1) Target context and source are non-null
 * 2) Source has `width > 0 && height > 0` (and `naturalWidth > 0 && naturalHeight > 0` for images,
 *    `videoWidth > 0 && videoHeight > 0 && readyState >= 2` for videos)
 * 3) Optional source/destination crop widths & heights are strictly positive & finite
 */
export function safeDrawImage(
  ctx: CanvasRenderingContext2D | null | undefined,
  source: DrawableCanvasSource,
  dx: number,
  dy: number
): boolean;
export function safeDrawImage(
  ctx: CanvasRenderingContext2D | null | undefined,
  source: DrawableCanvasSource,
  dx: number,
  dy: number,
  dw: number,
  dh: number
): boolean;
export function safeDrawImage(
  ctx: CanvasRenderingContext2D | null | undefined,
  source: DrawableCanvasSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number
): boolean;
export function safeDrawImage(
  ctx: CanvasRenderingContext2D | null | undefined,
  source: DrawableCanvasSource,
  a1: number,
  a2: number,
  a3?: number,
  a4?: number,
  a5?: number,
  a6?: number,
  a7?: number,
  a8?: number
): boolean {
  if (!ctx || typeof ctx.drawImage !== 'function') return false;
  // Also guard destination canvas itself having valid non-zero dimensions
  if (ctx.canvas && (ctx.canvas.width <= 0 || ctx.canvas.height <= 0)) {
    return false;
  }

  const dims = getSafeSourceDimensions(source);
  if (!dims.ready || !source) return false;

  try {
    if (a3 === undefined || a4 === undefined) {
      if (!Number.isFinite(a1) || !Number.isFinite(a2)) return false;
      ctx.drawImage(source, a1, a2);
      return true;
    }
    if (a5 === undefined || a6 === undefined || a7 === undefined || a8 === undefined) {
      if (
        !Number.isFinite(a1) ||
        !Number.isFinite(a2) ||
        !Number.isFinite(a3) ||
        !Number.isFinite(a4) ||
        a3 <= 0 ||
        a4 <= 0
      ) {
        return false;
      }
      ctx.drawImage(source, a1, a2, a3, a4);
      return true;
    }
    // 9-argument crop drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh)
    if (
      !Number.isFinite(a1) ||
      !Number.isFinite(a2) ||
      !Number.isFinite(a3) ||
      !Number.isFinite(a4) ||
      !Number.isFinite(a5) ||
      !Number.isFinite(a6) ||
      !Number.isFinite(a7) ||
      !Number.isFinite(a8) ||
      a3 <= 0 ||
      a4 <= 0 ||
      a7 <= 0 ||
      a8 <= 0
    ) {
      return false;
    }
    // Clamp source crop inside real source bounds to avoid Safari/WebView IndexSizeError
    const clampedSx = Math.max(0, Math.min(dims.width - 1, a1));
    const clampedSy = Math.max(0, Math.min(dims.height - 1, a2));
    const clampedSw = Math.min(a3, dims.width - clampedSx);
    const clampedSh = Math.min(a4, dims.height - clampedSy);
    if (clampedSw <= 0 || clampedSh <= 0) return false;

    ctx.drawImage(source, clampedSx, clampedSy, clampedSw, clampedSh, a5, a6, a7, a8);
    return true;
  } catch {
    return false;
  }
}
