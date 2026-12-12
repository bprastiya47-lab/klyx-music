import {
  analyzeRegionLuma,
  applyAestheticPostGradeOverlay,
  buildCanvasGradeFilter,
  computeSmartCropRect,
  computeSmartLegibilityScrim,
  drawAestheticLyricOverlay,
  drawSocialSafeZoneOverlay,
  getAestheticAspectDimensions,
  type AestheticUserVideoConfig,
} from './aestheticUserVideoEngine';

export interface RenderAestheticUserVideoFrameParams {
  canvas: HTMLCanvasElement;
  config: AestheticUserVideoConfig;
  mediaSource: HTMLVideoElement | HTMLImageElement | null;
  fallbackCover?: HTMLImageElement | null;
  activeLyricText: string;
  nextLyricText?: string;
  lineProgress: number;
  trackTitle: string;
  artist: string;
  elapsedMs: number;
  forExport?: boolean;
}

/**
 * Renders a complete "Aesthetic Video + Lirik" frame:
 * 1) Smart-cropped user video/photo (or fallback editorial gradient + cover)
 * 2) Non-destructive natural film color grading + grain + vignette
 * 3) Smart Legibility Mask (luma-sampled adaptive soft scrim behind text)
 * 4) Editorial lyric typography + optional mini track card & subtle watermark
 * 5) Optional Social Safe Zone guide overlay (preview only, never exported)
 */
export function renderAestheticUserVideoFrame(params: RenderAestheticUserVideoFrameParams): void {
  const {
    canvas,
    config,
    mediaSource,
    fallbackCover,
    activeLyricText,
    nextLyricText,
    lineProgress,
    trackTitle,
    artist,
    elapsedMs,
    forExport = false,
  } = params;

  const targetDims = getAestheticAspectDimensions(config.aspect);
  const scale = forExport ? 1 : 0.66;
  const width = Math.max(360, Math.round(targetDims.width * scale));
  const height = Math.max(360, Math.round(targetDims.height * scale));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // 1. Draw Smart-Cropped User Video / Photo (or atmospheric fallback)
  const src = mediaSource || fallbackCover || null;
  const srcW =
    src instanceof HTMLVideoElement
      ? src.videoWidth
      : src instanceof HTMLImageElement
        ? src.naturalWidth
        : 0;
  const srcH =
    src instanceof HTMLVideoElement
      ? src.videoHeight
      : src instanceof HTMLImageElement
        ? src.naturalHeight
        : 0;

  if (src && srcW > 0 && srcH > 0) {
    const crop = computeSmartCropRect(srcW, srcH, width, height);
    ctx.filter = buildCanvasGradeFilter(config.grade);
    ctx.drawImage(src, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height);
    ctx.filter = 'none';
  } else {
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, '#131817');
    bgGrad.addColorStop(0.55, '#1B211E');
    bgGrad.addColorStop(1, '#0B0D0C');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);
  }

  // 2. Post-grade split tone, matte lift, optical vignette & film grain
  applyAestheticPostGradeOverlay(ctx, width, height, config.grade, Math.floor(elapsedMs / 80));

  // 3. Smart Legibility Mask — sample region behind lyric anchor for adaptive scrim
  let averageLuma = 0.42;
  try {
    const sampleW = Math.max(16, Math.round(width * 0.4));
    const sampleH = Math.max(16, Math.round(height * 0.14));
    const sampleX = Math.max(
      0,
      Math.min(width - sampleW, Math.round(width * config.overlay.posX - sampleW / 2))
    );
    const sampleY = Math.max(
      0,
      Math.min(height - sampleH, Math.round(height * config.overlay.posY - sampleH / 2))
    );
    const imgData = ctx.getImageData(sampleX, sampleY, sampleW, sampleH);
    averageLuma = analyzeRegionLuma(imgData.data, sampleW, sampleH, {
      x: 0,
      y: 0,
      width: sampleW,
      height: sampleH,
    });
  } catch {
    averageLuma = 0.45;
  }
  const scrim = computeSmartLegibilityScrim(averageLuma);

  // 4. Editorial Lyric Typography + Mini Track Card + Subtle Watermark
  drawAestheticLyricOverlay(ctx, width, height, {
    activeText: activeLyricText || trackTitle,
    nextText: nextLyricText,
    lineProgress,
    trackTitle,
    artist,
    overlay: config.overlay,
    scrim,
  });

  // 5. Non-exported Social Safe Zone guide overlay
  if (!forExport && config.overlay.safeZonePlatform !== 'none') {
    drawSocialSafeZoneOverlay(ctx, width, height, config.overlay.safeZonePlatform);
  }

  ctx.restore();
}
