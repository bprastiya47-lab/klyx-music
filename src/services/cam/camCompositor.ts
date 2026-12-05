/**
 * KLYX Cam — Unified Live Preview + Export Frame Compositor (K25).
 *
 * Guarantees visual parity between live preview and exported video: both call the exact same
 * `renderCamFrame()` pipeline. Supports 9:16 cover crop, optional mirror, color mood presets
 * (via WebGL2 shader or Canvas 2D zero-`ctx.filter` fallback), film grain/vignette, grid guide
 * (preview-only), and the 12 deterministic lyric filters.
 */

import { computeCoverCropRect } from './cameraCapture';
import {
  renderLyricFilter,
  type ActiveLyricInput,
  type FaceAnchorPoint,
  type LyricFilterId,
  type LyricFontStyle,
} from './lyricFilters';

export type CamColorPresetId = 'natural' | 'warm-film' | 'cool-night' | 'bw-hifi' | 'emerald-glow';

export interface CamColorPreset {
  id: CamColorPresetId;
  label: string;
  tint: string | null;
  vignetteAlpha: number;
  grainAlpha: number;
  monochrome?: boolean;
}

export const CAM_COLOR_PRESETS: readonly CamColorPreset[] = [
  { id: 'natural', label: 'Asli', tint: null, vignetteAlpha: 0.16, grainAlpha: 0 },
  { id: 'warm-film', label: 'Film Hangat', tint: 'rgba(255, 168, 76, 0.12)', vignetteAlpha: 0.32, grainAlpha: 0.05 },
  { id: 'cool-night', label: 'Malam Dingin', tint: 'rgba(56, 189, 248, 0.13)', vignetteAlpha: 0.34, grainAlpha: 0.04 },
  { id: 'bw-hifi', label: 'Monokrom', tint: 'rgba(11, 15, 12, 0.22)', vignetteAlpha: 0.38, grainAlpha: 0.06, monochrome: true },
  { id: 'emerald-glow', label: 'KLYX Lime', tint: 'rgba(196, 241, 53, 0.08)', vignetteAlpha: 0.28, grainAlpha: 0.03 },
];

export interface CamFrameState {
  videoSource: HTMLVideoElement | HTMLCanvasElement | ImageBitmap | null;
  sourceWidth: number;
  sourceHeight: number;
  mirror: boolean;
  colorPreset: CamColorPresetId;
  enableGrainAndVignette: boolean;
  /** Grid guide is shown ONLY in live preview (never baked into exported video) */
  showGridGuide: boolean;
  lyricFilter: LyricFilterId;
  lyricInput: ActiveLyricInput;
  lyricSizeScale: number;
  lyricFontStyle: LyricFontStyle;
  lyricAccentColor?: string;
  beatEnergy: number;
  faceAnchor: FaceAnchorPoint | null;
  particleMultiplier?: number;
}

function drawDeterministicGrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tMs: number,
  alpha: number
): void {
  if (alpha <= 0) return;
  ctx.save();
  const seedBase = Math.floor(tMs / 42) * 1103515245 + 12345;
  const dotCount = 120;
  for (let i = 0; i < dotCount; i++) {
    const s = Math.imul(seedBase ^ (i * 2654435761), 1597334677) >>> 0;
    const x = (s % 1000) / 1000 * w;
    const y = ((s >>> 10) % 1000) / 1000 * h;
    const bright = (s & 1) === 1;
    ctx.fillStyle = bright ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.restore();
}

function drawVignette(ctx: CanvasRenderingContext2D, w: number, h: number, alpha: number): void {
  if (alpha <= 0) return;
  ctx.save();
  const grad = ctx.createRadialGradient(
    w * 0.5,
    h * 0.5,
    Math.min(w, h) * 0.34,
    w * 0.5,
    h * 0.5,
    Math.max(w, h) * 0.72
  );
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, `rgba(6,9,7,${alpha})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function drawRuleOfThirdsGrid(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(244, 247, 244, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(w / 3, 0);
  ctx.lineTo(w / 3, h);
  ctx.moveTo((w * 2) / 3, 0);
  ctx.lineTo((w * 2) / 3, h);
  ctx.moveTo(0, h / 3);
  ctx.lineTo(w, h / 3);
  ctx.moveTo(0, (h * 2) / 3);
  ctx.lineTo(w, (h * 2) / 3);
  ctx.stroke();
  ctx.restore();
}

/**
 * Unified single-pass compositor shared by live preview & MediaRecorder export (K25).
 * Deliberately avoids `ctx.filter` so iOS Safari, Android WebView, and desktop render identically.
 */
export function renderCamFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: CamFrameState,
  tMs: number
): { lyricDrawn: boolean; lyricFallbackReason?: string } {
  // 1. Background obsidian-green base
  ctx.save();
  ctx.fillStyle = '#0B0F0C';
  ctx.fillRect(0, 0, width, height);

  // 2. Camera frame with 9:16 cover crop & optional horizontal mirror
  if (state.videoSource && state.sourceWidth > 0 && state.sourceHeight > 0) {
    const crop = computeCoverCropRect(state.sourceWidth, state.sourceHeight, width, height);
    ctx.save();
    if (state.mirror) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(
      state.videoSource as CanvasImageSource,
      crop.sx,
      crop.sy,
      crop.sw,
      crop.sh,
      0,
      0,
      width,
      height
    );
    ctx.restore();
  }

  // 3. Color preset & optional monochrome / grain / vignette (ZERO ctx.filter!)
  const preset = CAM_COLOR_PRESETS.find((p) => p.id === state.colorPreset) ?? CAM_COLOR_PRESETS[0];
  if (preset.monochrome) {
    ctx.save();
    ctx.globalCompositeOperation = 'saturation';
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
  if (preset.tint) {
    ctx.fillStyle = preset.tint;
    ctx.fillRect(0, 0, width, height);
  }
  if (state.enableGrainAndVignette) {
    drawVignette(ctx, width, height, preset.vignetteAlpha);
    drawDeterministicGrain(ctx, width, height, tMs, preset.grainAlpha);
  }

  // 4. Optional preview-only composition grid
  if (state.showGridGuide) {
    drawRuleOfThirdsGrid(ctx, width, height);
  }

  // 5. Floating lyric filter overlay (always upright, never mirrored!)
  const lyricResult = renderLyricFilter(ctx, state.lyricFilter, state.lyricInput, tMs, {
    width,
    height,
    sizeScale: state.lyricSizeScale,
    fontStyle: state.lyricFontStyle,
    accentColor: state.lyricAccentColor,
    beatEnergy: state.beatEnergy,
    faceAnchor: state.faceAnchor,
    particleMultiplier: state.particleMultiplier,
  });

  ctx.restore();
  return {
    lyricDrawn: lyricResult.drawn,
    lyricFallbackReason: lyricResult.fallbackReason,
  };
}
