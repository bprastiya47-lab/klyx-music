import { BRAND } from '../../brand/brand';
import type { LyricLine } from '../lyrics/types';

export type AestheticVideoAspect = '9:16' | '4:5' | '1:1' | '16:9';

export type AestheticColorGradeId =
  | 'twilight-35mm'
  | 'warm-nostalgia'
  | 'matte-monochrome'
  | 'soft-dreamy';

export type AestheticLyricStyleId =
  | 'editorial-serif-italic'
  | 'swiss-lowercase'
  | 'cinematic-subtitle'
  | 'typewriter-fade'
  | 'karaoke-word-highlight';

export type SocialSafeZonePlatform = 'none' | 'tiktok' | 'reels' | 'shorts';

export interface AestheticColorGradePreset {
  id: AestheticColorGradeId;
  name: string;
  subtitle: string;
  defaultPlaybackRate: number;
  defaultGrain: number;
  defaultVignette: number;
  defaultExposure: number;
  /** CSS filter parameters scaled by intensity (0..1) */
  contrast: number;
  saturate: number;
  sepia: number;
  hueRotateDeg: number;
  brightness: number;
  /** Subtle tint RGBA for highlights & shadows */
  shadowTint: string;
  highlightTint: string;
  halationAlpha: number;
  matteBlackLift: number;
}

export const AESTHETIC_COLOR_GRADES: ReadonlyArray<AestheticColorGradePreset> = [
  {
    id: 'twilight-35mm',
    name: '35mm Twilight / Rainy City',
    subtitle: 'Teal shadow halus, sorotan hangat, grain tipis & halation lembut',
    defaultPlaybackRate: 1,
    defaultGrain: 0.28,
    defaultVignette: 0.34,
    defaultExposure: -0.04,
    contrast: 1.09,
    saturate: 0.92,
    sepia: 0.08,
    hueRotateDeg: -6,
    brightness: 0.97,
    shadowTint: 'rgba(14, 48, 56, 0.24)',
    highlightTint: 'rgba(255, 205, 148, 0.14)',
    halationAlpha: 0.16,
    matteBlackLift: 0.05,
  },
  {
    id: 'warm-nostalgia',
    name: 'Warm Nostalgia (Kodak Portra)',
    subtitle: 'Warna kulit natural, kontras lembut, nuansa sore keemasan',
    defaultPlaybackRate: 1,
    defaultGrain: 0.22,
    defaultVignette: 0.24,
    defaultExposure: 0.04,
    contrast: 0.96,
    saturate: 1.05,
    sepia: 0.18,
    hueRotateDeg: -4,
    brightness: 1.04,
    shadowTint: 'rgba(48, 34, 24, 0.14)',
    highlightTint: 'rgba(255, 224, 174, 0.18)',
    halationAlpha: 0.11,
    matteBlackLift: 0.06,
  },
  {
    id: 'matte-monochrome',
    name: 'Matte Monochrome Editorial',
    subtitle: 'Hitam-putih kontras film dengan faded black bergaya majalah',
    defaultPlaybackRate: 1,
    defaultGrain: 0.36,
    defaultVignette: 0.42,
    defaultExposure: 0,
    contrast: 1.18,
    saturate: 0,
    sepia: 0.04,
    hueRotateDeg: 0,
    brightness: 1.01,
    shadowTint: 'rgba(24, 24, 26, 0.2)',
    highlightTint: 'rgba(245, 244, 240, 0.08)',
    halationAlpha: 0.06,
    matteBlackLift: 0.12,
  },
  {
    id: 'soft-dreamy',
    name: 'Soft Dreamy / Lo-Fi Slow',
    subtitle: 'Gerak lambat 0.8x halus, bloom lembut & vignette natural',
    defaultPlaybackRate: 0.8,
    defaultGrain: 0.2,
    defaultVignette: 0.32,
    defaultExposure: 0.05,
    contrast: 0.92,
    saturate: 0.88,
    sepia: 0.12,
    hueRotateDeg: 4,
    brightness: 1.05,
    shadowTint: 'rgba(34, 28, 46, 0.16)',
    highlightTint: 'rgba(255, 232, 212, 0.18)',
    halationAlpha: 0.22,
    matteBlackLift: 0.08,
  },
];

export interface AestheticLyricStyleMeta {
  id: AestheticLyricStyleId;
  label: string;
  description: string;
}

export const AESTHETIC_LYRIC_STYLES: ReadonlyArray<AestheticLyricStyleMeta> = [
  {
    id: 'editorial-serif-italic',
    label: 'Editorial Serif Italic',
    description: 'Tipografi serif miring bergaya film indie & majalah cetak',
  },
  {
    id: 'swiss-lowercase',
    label: 'Minimal Swiss Lowercase',
    description: 'Huruf kecil bersih dengan spasi huruf modern presisi',
  },
  {
    id: 'cinematic-subtitle',
    label: 'Cinematic Subtitle Bar',
    description: 'Subtitel film layar lebar dengan garis aksen tipis',
  },
  {
    id: 'typewriter-fade',
    label: 'Typewriter Fade',
    description: 'Monospace puitis muncul perlahan kata demi kata',
  },
  {
    id: 'karaoke-word-highlight',
    label: 'Word-by-Word Highlight',
    description: 'Sorotan per kata sinkron mengikuti ritme vokal',
  },
];

export interface AestheticUserMediaClip {
  id: string;
  kind: 'video' | 'image';
  name: string;
  objectUrl: string;
  durationSec: number;
  width: number;
  height: number;
}

export interface AestheticGradeControls {
  gradeId: AestheticColorGradeId;
  /** 0..1 grade strength */
  intensity: number;
  /** 0..1 film grain opacity */
  filmGrain: number;
  /** -1..1 exposure compensation */
  exposure: number;
  /** 0..1 edge vignette strength */
  vignette: number;
  /** Auto-mute original user video audio so track audio stays crystal clean */
  muteOriginalAudio: boolean;
  /** Video playback rate (0.75..1.0) */
  playbackRate: number;
}

export interface AestheticLyricOverlayConfig {
  styleId: AestheticLyricStyleId;
  /** Normalized anchor X (0.12..0.88) */
  posX: number;
  /** Normalized anchor Y (0.15..0.85) */
  posY: number;
  snapToCenter: boolean;
  showMiniTrackCard: boolean;
  showReFourXWatermark: boolean;
  safeZonePlatform: SocialSafeZonePlatform;
  fadeInSec: number;
  fadeOutSec: number;
}

export interface AestheticUserVideoConfig {
  aspect: AestheticVideoAspect;
  clips: AestheticUserMediaClip[];
  grade: AestheticGradeControls;
  overlay: AestheticLyricOverlayConfig;
}

export function createDefaultAestheticUserVideoConfig(): AestheticUserVideoConfig {
  const first = AESTHETIC_COLOR_GRADES[0];
  return {
    aspect: '9:16',
    clips: [],
    grade: {
      gradeId: first.id,
      intensity: 0.85,
      filmGrain: first.defaultGrain,
      exposure: first.defaultExposure,
      vignette: first.defaultVignette,
      muteOriginalAudio: true,
      playbackRate: first.defaultPlaybackRate,
    },
    overlay: {
      styleId: 'editorial-serif-italic',
      posX: 0.5,
      posY: 0.72,
      snapToCenter: true,
      showMiniTrackCard: true,
      showReFourXWatermark: true,
      safeZonePlatform: 'none',
      fadeInSec: 1.0,
      fadeOutSec: 1.2,
    },
  };
}

export function getAestheticAspectDimensions(aspect: AestheticVideoAspect): {
  width: number;
  height: number;
} {
  switch (aspect) {
    case '4:5':
      return { width: 1080, height: 1350 };
    case '1:1':
      return { width: 1080, height: 1080 };
    case '16:9':
      return { width: 1920, height: 1080 };
    case '9:16':
    default:
      return { width: 1080, height: 1920 };
  }
}

export function getAestheticColorGradePreset(
  gradeId: AestheticColorGradeId
): AestheticColorGradePreset {
  return AESTHETIC_COLOR_GRADES.find((g) => g.id === gradeId) ?? AESTHETIC_COLOR_GRADES[0];
}

export interface SmartCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * Computes a center/focal-aware cover crop rectangle so user videos/photos
 * fill 9:16, 4:5, 1:1, or 16:9 cleanly without distortion or black bars.
 */
export function computeSmartCropRect(
  srcWidth: number,
  srcHeight: number,
  targetWidth: number,
  targetHeight: number,
  focalX = 0.5,
  focalY = 0.45
): SmartCropRect {
  const swSafe = Math.max(1, srcWidth);
  const shSafe = Math.max(1, srcHeight);
  const targetRatio = Math.max(0.1, targetWidth / Math.max(1, targetHeight));
  const srcRatio = swSafe / shSafe;

  if (srcRatio > targetRatio) {
    const cropW = shSafe * targetRatio;
    const maxOffset = Math.max(0, swSafe - cropW);
    const sx = Math.max(0, Math.min(maxOffset, swSafe * focalX - cropW / 2));
    return { sx, sy: 0, sw: cropW, sh: shSafe };
  }

  const cropH = swSafe / targetRatio;
  const maxOffset = Math.max(0, shSafe - cropH);
  const sy = Math.max(0, Math.min(maxOffset, shSafe * focalY - cropH / 2));
  return { sx: 0, sy, sw: swSafe, sh: cropH };
}

/**
 * Builds a non-destructive Canvas 2D filter string scaled by intensity & exposure.
 */
export function buildCanvasGradeFilter(controls: AestheticGradeControls): string {
  const preset = getAestheticColorGradePreset(controls.gradeId);
  const t = Math.max(0, Math.min(1, controls.intensity));
  const exp = Math.max(-1, Math.min(1, controls.exposure));

  const lerp = (a: number, b: number) => a + (b - a) * t;
  const contrast = lerp(1, preset.contrast);
  const saturate = lerp(1, preset.saturate);
  const sepia = lerp(0, preset.sepia);
  const hue = lerp(0, preset.hueRotateDeg);
  const brightness = Math.max(0.55, Math.min(1.55, lerp(1, preset.brightness) + exp * 0.28));

  return [
    `brightness(${brightness.toFixed(3)})`,
    `contrast(${contrast.toFixed(3)})`,
    `saturate(${saturate.toFixed(3)})`,
    sepia > 0.005 ? `sepia(${sepia.toFixed(3)})` : '',
    Math.abs(hue) > 0.2 ? `hue-rotate(${hue.toFixed(1)}deg)` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export interface SmartLegibilityScrimResult {
  averageLuma: number;
  /** Adaptive radial/vertical scrim opacity (0.14..0.68) */
  scrimOpacity: number;
  /** Recommended text fill color for guaranteed >= 4.5:1 legibility */
  textColor: '#FFFFFF' | '#F7F5EE';
  textShadowAlpha: number;
  needsStrongScrim: boolean;
}

/**
 * Samples average perceptual luma (0..1) inside a rectangular region of an RGBA pixel buffer.
 */
export function analyzeRegionLuma(
  rgba: Uint8ClampedArray,
  frameWidth: number,
  frameHeight: number,
  region: { x: number; y: number; width: number; height: number }
): number {
  if (!rgba.length || frameWidth <= 0 || frameHeight <= 0) return 0.5;
  const x0 = Math.max(0, Math.min(frameWidth - 1, Math.floor(region.x)));
  const y0 = Math.max(0, Math.min(frameHeight - 1, Math.floor(region.y)));
  const x1 = Math.max(x0 + 1, Math.min(frameWidth, Math.ceil(region.x + region.width)));
  const y1 = Math.max(y0 + 1, Math.min(frameHeight, Math.ceil(region.y + region.height)));

  const stepX = Math.max(1, Math.floor((x1 - x0) / 24));
  const stepY = Math.max(1, Math.floor((y1 - y0) / 12));

  let lumaSum = 0;
  let count = 0;
  for (let y = y0; y < y1; y += stepY) {
    for (let x = x0; x < x1; x += stepX) {
      const idx = (y * frameWidth + x) * 4;
      if (idx + 2 >= rgba.length) continue;
      const r = rgba[idx] / 255;
      const g = rgba[idx + 1] / 255;
      const b = rgba[idx + 2] / 255;
      lumaSum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      count += 1;
    }
  }
  return count > 0 ? lumaSum / count : 0.5;
}

/**
 * Smart Legibility Mask calculator: bright video regions receive a deeper, soft atmospheric
 * gradient scrim so borderless lyrics stay razor sharp without rigid boxes.
 */
export function computeSmartLegibilityScrim(averageLuma: number): SmartLegibilityScrimResult {
  const luma = Math.max(0, Math.min(1, Number.isFinite(averageLuma) ? averageLuma : 0.5));
  const needsStrongScrim = luma >= 0.55;
  // Bright footage -> stronger soft scrim (up to 0.66); dark footage -> whisper-light scrim (0.14)
  const scrimOpacity = Number((0.14 + Math.pow(luma, 1.35) * 0.54).toFixed(3));
  const textShadowAlpha = Number((0.28 + luma * 0.48).toFixed(3));

  return {
    averageLuma: Number(luma.toFixed(3)),
    scrimOpacity,
    textColor: luma > 0.7 ? '#FFFFFF' : '#F7F5EE',
    textShadowAlpha,
    needsStrongScrim,
  };
}

/**
 * Snaps dragged lyric coordinates smoothly to horizontal/vertical center when within threshold.
 */
export function snapPositionToCenter(
  posX: number,
  posY: number,
  threshold = 0.035
): { posX: number; posY: number; snappedX: boolean; snappedY: boolean } {
  const clampedX = Math.max(0.12, Math.min(0.88, posX));
  const clampedY = Math.max(0.15, Math.min(0.86, posY));
  const snappedX = Math.abs(clampedX - 0.5) <= threshold;
  const snappedY = Math.abs(clampedY - 0.5) <= threshold;
  return {
    posX: snappedX ? 0.5 : Number(clampedX.toFixed(3)),
    posY: snappedY ? 0.5 : Number(clampedY.toFixed(3)),
    snappedX,
    snappedY,
  };
}

/**
 * Snaps a desired clip start timestamp to the nearest synced lyric line onset.
 */
export function snapClipStartToNearestLyricLine(
  targetSec: number,
  lines: ReadonlyArray<Pick<LyricLine, 'time' | 'text'>>,
  maxSnapWindowSec = 4.5
): number {
  if (!lines.length) return Math.max(0, targetSec);
  let bestTime = targetSec;
  let bestDelta = Infinity;
  for (const line of lines) {
    if (!Number.isFinite(line.time)) continue;
    const delta = Math.abs(line.time - targetSec);
    if (delta < bestDelta && delta <= maxSnapWindowSec) {
      bestDelta = delta;
      bestTime = line.time;
    }
  }
  return Math.max(0, Number(bestTime.toFixed(2)));
}

/**
 * Computes smooth equal-power audio fade-in / fade-out gain multiplier (0..1) for 0.5–2.0s fades.
 */
export function computeAudioFadeCurve(
  elapsedSec: number,
  clipDurationSec: number,
  fadeInSec = 0.8,
  fadeOutSec = 1.0
): number {
  const dur = Math.max(0.5, clipDurationSec);
  const t = Math.max(0, Math.min(dur, elapsedSec));
  const fin = Math.max(0, Math.min(2, fadeInSec));
  const fout = Math.max(0, Math.min(2, fadeOutSec));

  let gain = 1;
  if (fin > 0 && t < fin) {
    gain = Math.min(gain, Math.sin((t / fin) * (Math.PI / 2)));
  }
  const remaining = dur - t;
  if (fout > 0 && remaining < fout) {
    gain = Math.min(gain, Math.sin((Math.max(0, remaining) / fout) * (Math.PI / 2)));
  }
  return Number(Math.max(0, Math.min(1, gain)).toFixed(4));
}

/**
 * Renders subtle non-destructive post-grade overlays (teal/warm split tone, halation, matte black lift,
 * natural vignette, and lightweight procedural film grain).
 */
export function applyAestheticPostGradeOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  controls: AestheticGradeControls,
  frameSeed = 0
): void {
  const preset = getAestheticColorGradePreset(controls.gradeId);
  const intensity = Math.max(0, Math.min(1, controls.intensity));
  if (intensity <= 0.01 && controls.vignette <= 0.01 && controls.filmGrain <= 0.01) return;

  ctx.save();

  // Split-tone atmospheric wash
  if (intensity > 0.02) {
    const toneGrad = ctx.createLinearGradient(0, 0, 0, height);
    toneGrad.addColorStop(0, preset.highlightTint);
    toneGrad.addColorStop(1, preset.shadowTint);
    ctx.globalAlpha = intensity;
    ctx.fillStyle = toneGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle matte black lift (filmic faded shadows)
    if (preset.matteBlackLift > 0) {
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = preset.matteBlackLift * intensity;
      ctx.fillStyle = '#18191B';
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'source-over';
    }

    // Soft halation / dream bloom near upper highlight zone
    if (preset.halationAlpha > 0) {
      const bloom = ctx.createRadialGradient(
        width * 0.5,
        height * 0.24,
        12,
        width * 0.5,
        height * 0.24,
        Math.max(width, height) * 0.52
      );
      bloom.addColorStop(0, preset.highlightTint);
      bloom.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = preset.halationAlpha * intensity;
      ctx.fillStyle = bloom;
      ctx.fillRect(0, 0, width, height);
    }
  }

  // Natural optical vignette
  const vig = Math.max(0, Math.min(1, controls.vignette));
  if (vig > 0.02) {
    const radial = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.26,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72
    );
    radial.addColorStop(0, 'rgba(0,0,0,0)');
    radial.addColorStop(1, `rgba(4,5,6,${(vig * 0.72).toFixed(3)})`);
    ctx.globalAlpha = 1;
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, width, height);
  }

  // Lightweight procedural tactile film grain (deterministic dots, fast on CPU/Canvas)
  const grain = Math.max(0, Math.min(1, controls.filmGrain));
  if (grain > 0.03) {
    const dotCount = Math.min(900, Math.round(grain * 650));
    let seed = (Math.floor(frameSeed * 97) + 1337) >>> 0;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    ctx.globalAlpha = grain * 0.14;
    for (let i = 0; i < dotCount; i++) {
      const gx = nextRand() * width;
      const gy = nextRand() * height;
      ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#000000';
      ctx.fillRect(gx, gy, 2, 2);
    }
  }

  ctx.restore();
}

/**
 * Draws soft Smart Legibility Mask scrim behind the lyric text zone + renders
 * one of the 5 editorial typography styles + optional mini track card & subtle ReFourX watermark.
 */
export function drawAestheticLyricOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  params: {
    activeText: string;
    nextText?: string;
    lineProgress: number; // 0..1 within active lyric line
    trackTitle: string;
    artist: string;
    overlay: AestheticLyricOverlayConfig;
    scrim: SmartLegibilityScrimResult;
  }
): void {
  const { activeText, nextText, lineProgress, trackTitle, artist, overlay, scrim } = params;
  const anchorX = width * Math.max(0.12, Math.min(0.88, overlay.posX));
  const anchorY = height * Math.max(0.15, Math.min(0.86, overlay.posY));

  ctx.save();

  // 1. Smart Legibility Mask (soft feather gradient — NEVER a rigid box)
  const scrimH = Math.round(height * 0.28);
  const scrimGrad = ctx.createRadialGradient(
    anchorX,
    anchorY,
    24,
    anchorX,
    anchorY,
    Math.max(width * 0.52, scrimH)
  );
  scrimGrad.addColorStop(0, `rgba(6, 8, 7, ${scrim.scrimOpacity})`);
  scrimGrad.addColorStop(0.65, `rgba(6, 8, 7, ${(scrim.scrimOpacity * 0.45).toFixed(3)})`);
  scrimGrad.addColorStop(1, 'rgba(6, 8, 7, 0)');
  ctx.fillStyle = scrimGrad;
  ctx.fillRect(0, Math.max(0, anchorY - scrimH), width, scrimH * 2);

  // 2. Editorial Typography Style Selection
  const cleanLine = activeText.trim();
  if (cleanLine) {
    const baseSize = Math.round(Math.min(width, height) * 0.044);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = `rgba(0, 0, 0, ${scrim.textShadowAlpha})`;
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 3;

    const maxTextW = width * 0.82;

    if (overlay.styleId === 'editorial-serif-italic') {
      ctx.font = `italic 600 ${Math.round(baseSize * 1.12)}px Georgia, "Times New Roman", serif`;
      ctx.fillStyle = scrim.textColor;
      ctx.fillText(cleanLine, anchorX, anchorY, maxTextW);
    } else if (overlay.styleId === 'swiss-lowercase') {
      ctx.font = `600 ${Math.round(baseSize * 0.96)}px "Plus Jakarta Sans", Inter, system-ui, sans-serif`;
      ctx.fillStyle = scrim.textColor;
      ctx.fillText(cleanLine.toLowerCase(), anchorX, anchorY, maxTextW);
    } else if (overlay.styleId === 'cinematic-subtitle') {
      ctx.font = `500 ${Math.round(baseSize * 0.86)}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillStyle = '#FFFDF5';
      ctx.fillText(cleanLine, anchorX, anchorY, maxTextW);
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255, 253, 245, 0.35)';
      ctx.fillRect(anchorX - 36, anchorY + baseSize * 0.82, 72, 2);
    } else if (overlay.styleId === 'typewriter-fade') {
      const visibleChars = Math.max(1, Math.ceil(cleanLine.length * Math.min(1, lineProgress * 1.35 + 0.15)));
      const slice = cleanLine.slice(0, visibleChars);
      ctx.font = `500 ${Math.round(baseSize * 0.82)}px "JetBrains Mono", ui-monospace, monospace`;
      ctx.fillStyle = scrim.textColor;
      ctx.fillText(slice, anchorX, anchorY, maxTextW);
    } else {
      // karaoke-word-highlight
      const words = cleanLine.split(/\s+/).filter(Boolean);
      const activeWordIdx = Math.min(words.length - 1, Math.floor(lineProgress * words.length));
      ctx.font = `700 ${Math.round(baseSize * 1.04)}px "Plus Jakarta Sans", system-ui, sans-serif`;
      const fullLineW = Math.min(maxTextW, ctx.measureText(cleanLine).width);
      let cursorX = anchorX - fullLineW / 2;
      ctx.textAlign = 'left';
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        const wordW = ctx.measureText(`${w} `).width;
        ctx.fillStyle =
          i === activeWordIdx
            ? '#C4F135'
            : i < activeWordIdx
              ? '#FFFFFF'
              : 'rgba(255,255,255,0.52)';
        ctx.fillText(w, cursorX, anchorY);
        cursorX += wordW;
        if (cursorX > anchorX + maxTextW / 2) break;
      }
      ctx.textAlign = 'center';
    }

    if (nextText && nextText.trim()) {
      ctx.shadowBlur = 10;
      ctx.font = `400 ${Math.round(baseSize * 0.56)}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.48)';
      ctx.fillText(nextText.trim(), anchorX, anchorY + baseSize * 1.35, maxTextW * 0.9);
    }
  }

  // 3. Optional Mini Track Title Card (top-left, translucent minimal editorial lockup)
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  if (overlay.showMiniTrackCard && trackTitle) {
    const padX = Math.round(width * 0.055);
    const padY = Math.round(height * 0.065);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.font = `700 ${Math.round(width * 0.028)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(trackTitle, padX, padY, width * 0.55);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
    ctx.font = `500 ${Math.round(width * 0.022)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(artist || 'ReFourX', padX, padY + Math.round(width * 0.036), width * 0.55);
  }

  // 4. Optional Subtle ReFourX Watermark
  if (overlay.showReFourXWatermark) {
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.font = `600 ${Math.round(width * 0.021)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(BRAND.name, width - Math.round(width * 0.055), height - Math.round(height * 0.04));
  }

  ctx.restore();
}

/**
 * Draws non-exported guide overlay showing TikTok / IG Reels / YouTube Shorts UI obstruction safe zones.
 */
export function drawSocialSafeZoneOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  platform: SocialSafeZonePlatform
): void {
  if (platform === 'none') return;
  ctx.save();
  const topRatio = platform === 'tiktok' ? 0.11 : platform === 'reels' ? 0.12 : 0.1;
  const bottomRatio = platform === 'tiktok' ? 0.22 : platform === 'reels' ? 0.2 : 0.21;
  const rightRatio = 0.14;

  ctx.fillStyle = 'rgba(244, 63, 94, 0.14)';
  ctx.fillRect(0, 0, width, height * topRatio);
  ctx.fillRect(0, height * (1 - bottomRatio), width, height * bottomRatio);
  ctx.fillRect(width * (1 - rightRatio), height * topRatio, width * rightRatio, height * (1 - topRatio - bottomRatio));

  ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.strokeRect(
    width * 0.04,
    height * topRatio,
    width * (1 - rightRatio - 0.04),
    height * (1 - topRatio - bottomRatio)
  );
  ctx.restore();
}
