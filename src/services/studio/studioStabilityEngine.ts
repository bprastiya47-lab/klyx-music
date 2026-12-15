/**
 * ReFourX Studio Stability & Zero-Lag Performance Core.
 *
 * Eliminates Android WebView / mobile OOM force-closes & preview/export lag by:
 * 1. Downscaling raw 12–48MP camera uploads into WebView-safe GPU textures (max 1600px mobile / 2200px desktop)
 *    with immediate ObjectURL revocation (zero Base64 heap duplication!).
 * 2. Smart adaptive FPS & preview resolution budgeting (pauses when tab is hidden, caps Android WebView at 30fps,
 *    idles static poster mode at 15fps, auto-engages low-power mode on slow frames).
 * 3. Throttled React progress reporting during video export (max 4 updates/sec instead of 60 reconciliations/sec).
 * 4. Exception-safe frame rendering guard so a transient draw error never kills the rAF loop.
 */

export type StudioPerformanceMode = 'auto' | 'smooth-30' | 'eco-ram' | 'pro-60';

export interface StudioPreviewBudget {
  targetFps: number;
  minFrameIntervalMs: number;
  maxPreviewLongEdge: number;
  maxDpr: number;
  useLowPowerPreview: boolean;
  shouldPauseLoop: boolean;
}

export interface StudioPerformanceSnapshot {
  fps: number;
  lowPowerActive: boolean;
  droppedFrames: number;
  mode: StudioPerformanceMode;
}

export const STUDIO_MAX_PHOTO_EDGE_MOBILE = 1600;
export const STUDIO_MAX_PHOTO_EDGE_DESKTOP = 2200;
export const STUDIO_MAX_VIDEO_FILE_BYTES = 180 * 1024 * 1024; // 180 MB guard
export const STUDIO_MAX_EXPORT_BUFFER_BYTES_MOBILE = 160 * 1024 * 1024; // 160 MB OOM guard

export function isLikelyMobileStudioDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

/**
 * Computes safe preview FPS, DPR, and resolution budget to prevent GPU VRAM exhaustion
 * and thermal throttling on Android WebView & mid-range devices.
 */
export function computeStudioPreviewBudget(params: {
  mode: StudioPerformanceMode;
  isNativeMobile: boolean;
  isHidden: boolean;
  isStaticPoster: boolean;
  autoLowPowerTriggered: boolean;
  deviceMemoryGb?: number;
}): StudioPreviewBudget {
  if (params.isHidden) {
    return {
      targetFps: 0,
      minFrameIntervalMs: 1000,
      maxPreviewLongEdge: 720,
      maxDpr: 1,
      useLowPowerPreview: true,
      shouldPauseLoop: true,
    };
  }

  const navMem =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
      : undefined;
  const memGb = params.deviceMemoryGb ?? navMem ?? (params.isNativeMobile ? 4 : 8);

  if (params.mode === 'eco-ram' || memGb <= 2) {
    return {
      targetFps: params.isStaticPoster ? 12 : 24,
      minFrameIntervalMs: params.isStaticPoster ? 83 : 42,
      maxPreviewLongEdge: 720,
      maxDpr: 1,
      useLowPowerPreview: true,
      shouldPauseLoop: false,
    };
  }

  if (params.mode === 'pro-60' && !params.isNativeMobile && !params.autoLowPowerTriggered) {
    return {
      targetFps: 60,
      minFrameIntervalMs: 16,
      maxPreviewLongEdge: 1280,
      maxDpr: 2,
      useLowPowerPreview: false,
      shouldPauseLoop: false,
    };
  }

  if (params.mode === 'smooth-30' || params.isNativeMobile || params.autoLowPowerTriggered) {
    const fps = params.isStaticPoster ? 18 : 30;
    return {
      targetFps: fps,
      minFrameIntervalMs: Math.round(1000 / fps),
      maxPreviewLongEdge: params.autoLowPowerTriggered ? 720 : 960,
      maxDpr: params.isNativeMobile ? 1.25 : 1.5,
      useLowPowerPreview: params.isNativeMobile || params.autoLowPowerTriggered,
      shouldPauseLoop: false,
    };
  }

  // 'auto' on Desktop with healthy RAM
  const fps = params.isStaticPoster ? 24 : 45;
  return {
    targetFps: fps,
    minFrameIntervalMs: Math.round(1000 / fps),
    maxPreviewLongEdge: 1280,
    maxDpr: 1.75,
    useLowPowerPreview: false,
    shouldPauseLoop: false,
  };
}

/**
 * Downscales huge phone camera photos (12–48MP) into a memory-safe HTMLImageElement
 * without FileReader Base64 duplication, preventing Android WebView OOM crashes.
 */
export async function downscaleImageForStudio(
  file: File,
  options?: { maxEdge?: number; isNativeMobile?: boolean }
): Promise<{ image: HTMLImageElement; width: number; height: number; downscaled: boolean }> {
  const maxEdge =
    options?.maxEdge ??
    (options?.isNativeMobile || isLikelyMobileStudioDevice()
      ? STUDIO_MAX_PHOTO_EDGE_MOBILE
      : STUDIO_MAX_PHOTO_EDGE_DESKTOP);

  const objectUrl = URL.createObjectURL(file);
  try {
    const rawImg = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Gagal memuat gambar latar.'));
      img.src = objectUrl;
    });

    const srcW = rawImg.naturalWidth || rawImg.width || 0;
    const srcH = rawImg.naturalHeight || rawImg.height || 0;
    if (srcW <= 0 || srcH <= 0) {
      throw new Error('Dimensi gambar tidak valid.');
    }

    const longest = Math.max(srcW, srcH);
    if (longest <= maxEdge || typeof document === 'undefined') {
      return { image: rawImg, width: srcW, height: srcH, downscaled: false };
    }

    const scale = maxEdge / longest;
    const targetW = Math.max(2, Math.round(srcW * scale));
    const targetH = Math.max(2, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { image: rawImg, width: srcW, height: srcH, downscaled: false };
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(rawImg, 0, 0, targetW, targetH);

    const resizedBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.9)
    );
    // Release temporary offscreen GPU surface immediately
    canvas.width = 0;
    canvas.height = 0;

    if (!resizedBlob) {
      return { image: rawImg, width: srcW, height: srcH, downscaled: false };
    }

    const resizedUrl = URL.createObjectURL(resizedBlob);
    try {
      const safeImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Gagal memproses gambar teroptimasi.'));
        img.src = resizedUrl;
      });
      return { image: safeImg, width: targetW, height: targetH, downscaled: true };
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(resizedUrl), 1500);
    }
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Throttles React state updates (e.g. export progress & countdown seconds) to at most
 * once every `minIntervalMs` (default 220ms) so MediaRecorder never stalls on 60fps reconciliations.
 */
export function createThrottledProgressReporter(
  onReport: (pct: number, remainingSec: number) => void,
  minIntervalMs = 220
): {
  report: (pct: number, remainingSec: number, force?: boolean) => void;
  reset: () => void;
} {
  let lastReportMs = -Infinity;
  let lastPct = -1;
  let lastSec = -1;

  return {
    report(pct: number, remainingSec: number, force = false) {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const clampedPct = Math.max(0, Math.min(100, Math.round(pct)));
      const clampedSec = Math.max(0, Math.ceil(remainingSec));
      if (
        !force &&
        now - lastReportMs < minIntervalMs &&
        clampedPct < 100 &&
        clampedPct === lastPct &&
        clampedSec === lastSec
      ) {
        return;
      }
      if (!force && now - lastReportMs < minIntervalMs && clampedPct < 100) {
        return;
      }
      lastReportMs = now;
      lastPct = clampedPct;
      lastSec = clampedSec;
      onReport(clampedPct, clampedSec);
    },
    reset() {
      lastReportMs = -Infinity;
      lastPct = -1;
      lastSec = -1;
    },
  };
}

/**
 * Exception-safe render wrapper that prevents transient canvas/image errors from killing
 * the Studio rAF loop or crashing the React UI.
 */
export function safeStudioRenderFrame(
  renderFn: () => void,
  onRecoverableError?: (err: unknown) => void
): boolean {
  try {
    renderFn();
    return true;
  } catch (err) {
    if (onRecoverableError) {
      try {
        onRecoverableError(err);
      } catch {
        // Ignore secondary logging errors
      }
    }
    return false;
  }
}

/**
 * Validates mobile-safe export FPS & resolution caps so Android WebView MediaRecorder
 * does not OOM-crash when recording 15–60s Reels.
 */
export function resolveSafeStudioExportPlan(params: {
  width: number;
  height: number;
  requestedFps: number;
  performanceMode: StudioPerformanceMode;
  isNativeMobile: boolean;
}): { width: number; height: number; fps: number; maxBytes: number; label: string } {
  const { width, height, requestedFps, performanceMode, isNativeMobile } = params;
  const maxFps =
    performanceMode === 'eco-ram'
      ? 24
      : isNativeMobile || performanceMode === 'smooth-30'
        ? 30
        : Math.min(60, Math.max(24, requestedFps));

  const maxLongEdge =
    performanceMode === 'eco-ram'
      ? 1280
      : isNativeMobile
        ? 1280
        : Math.max(width, height);

  const scale = Math.min(1, maxLongEdge / Math.max(1, Math.max(width, height)));
  const rawW = Math.round(width * scale);
  const rawH = Math.round(height * scale);
  const safeW = rawW % 2 === 0 ? rawW : rawW + 1;
  const safeH = rawH % 2 === 0 ? rawH : rawH + 1;

  return {
    width: Math.max(360, safeW),
    height: Math.max(360, safeH),
    fps: maxFps,
    maxBytes: isNativeMobile ? STUDIO_MAX_EXPORT_BUFFER_BYTES_MOBILE : 320 * 1024 * 1024,
    label: `${Math.min(safeW, safeH)}p${maxFps}${isNativeMobile ? ' · Stabil Android' : ''}`,
  };
}
