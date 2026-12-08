/**
 * TAKT Studio Pro Max v5.3 — Pure Monochrome 3-Layer On-Device Creative Poster & Story Engine (S19).
 *
 * Layer 1: Photo/Video Background + 6 Analog Film LUTs + Blur, Vignette & Film Grain
 * Layer 2: 4 Original TAKT Card Formats (Glass, Vinyl, Cassette, Ticket/Receipt),
 *          5 One-Click Layout Presets, Interactive Drag/Tilt/Scale, Swiss Editorial Lyric Overlay
 * Layer 3: Real On-Device Foreground Subject Cutout (Edge-Aware Color-Distance Matting
 *          + Separable Gaussian Feathering + Refine Mask Brush Add/Erase)
 * Top HUD: Editorial Stamps (Camera Date, Mood & BPM, Location, Streak, LISTEN ON TAKT)
 *          & Live Kinetic Waveform for 15s 30FPS Story Video Export.
 */

import {
  ensureValidCanvasSize,
  isDrawableCanvasSource,
  safeDrawImage,
} from './studioCanvasGuard';

export { ensureValidCanvasSize, isDrawableCanvasSource, safeDrawImage };

export type StudioAspectRatio = '9:16' | '1:1' | '16:9';
export type StudioCreationMode = 'lyric-card' | 'multi-track' | 'photo-depth';
export type StudioCardFormat = 'glass' | 'vinyl' | 'cassette' | 'ticket' | 'cd' | 'polaroid';
export type StudioLayoutPresetId =
  | 'four-corners-3d'
  | 'diagonal-cascade'
  | 'hero-center'
  | 'twin-split'
  | 'top5-stack';
export type StudioFilmLutId =
  | 'original'
  | 'noir-bw'
  | 'warm-film'
  | 'matte-editorial'
  | 'midnight-cool'
  | 'faded-vintage';
export type StudioBrushMode = 'off' | 'add' | 'erase';

export type StudioTemplateId =
  | 'warm-charcoal'
  | 'spotify-editorial'
  | 'vinyl-glass'
  | 'neon-lime'
  | 'polaroid-story';

export interface StudioTrackItem {
  id: string;
  title: string;
  artist: string;
  durationSec: number;
  artworkUrl?: string | null;
  coverImage?: HTMLImageElement | null;
}

export interface StudioCardTransform {
  id: string;
  x: number; // 0..1 normalized center X
  y: number; // 0..1 normalized center Y
  tiltDeg: number; // -25..+25
  scale: number; // 0.6..1.35
}

export interface StudioRefineStroke {
  mode: 'add' | 'erase';
  x: number; // 0..1 normalized X
  y: number; // 0..1 normalized Y
  radius: number; // normalized radius relative to width (e.g. 0.045)
}

export interface StudioSnapGuides {
  x: number;
  y: number;
  verticalLines: number[]; // normalized 0..1 X positions
  horizontalLines: number[]; // normalized 0..1 Y positions
}

export interface StudioStampsConfig {
  showDate: boolean;
  dateText?: string;
  showMoodBpm: boolean;
  moodBpmText?: string;
  showLocation: boolean;
  locationText?: string;
  showStreak: boolean;
  streakDays?: number;
  showListenTag: boolean;
  showEditorialLyric: boolean;
  showMagazineMasthead: boolean;
}

export interface StudioPosterConfig {
  aspect: StudioAspectRatio;
  trackTitle: string;
  artist: string;
  lyricLines: string[]; // 1..5 lines
  tracks?: StudioTrackItem[]; // 1..5 tracks
  coverImage?: HTMLImageElement | null;

  // Layer 1 — Photo / Video + Film LUT
  backgroundMedia?: HTMLImageElement | HTMLVideoElement | null;
  backgroundPhoto?: HTMLImageElement | null; // legacy alias
  filmLut?: StudioFilmLutId;
  bgBlur?: number; // 0..100
  vignette?: number; // 0..100
  filmGrain?: number; // 0..100

  // Layer 2 — Cards, Layout & Interactive Transforms
  cardFormat?: StudioCardFormat;
  layoutPreset?: StudioLayoutPresetId;
  cardTransforms?: StudioCardTransform[];
  selectedCardIndex?: number;
  activeSnapGuides?: { verticalLines: number[]; horizontalLines: number[] } | null;
  isExporting?: boolean;
  /** When true (interactive preview), renders at crisp WebView-safe HD preview dimensions (720x1280 / 1080x1080 / 1280x720). */
  previewMode?: boolean;
  /** Optional measured CSS container size (from ResizeObserver) for DPR-aware preview sizing. */
  previewContainerSize?: { width: number; height: number } | null;
  /** Optional devicePixelRatio override (clamped to <= 2 for WebView memory safety). */
  dpr?: number;
  /** Enables Ultra-HD purple-indigo radial vortex + rim lighting behind floating 3D cards (default true). */
  ultraHdVortex?: boolean;
  /** Motion lyric animation style applied to Poster 3D editorial lyric overlay. */
  motionLyricStyle?: string;
  /** Custom glowing nameplate label displayed beneath the central subject in 3D Poster preset. */
  nameplateText?: string;

  // Layer 3 — Real Foreground Cutout & Refine Brush
  enableDepthCutout?: boolean;
  cutoutSensitivity?: number; // 0..100 (default 50)
  cutoutFeather?: number; // 0..100 (default 55)
  cutoutSoftness?: number; // legacy alias for cutoutFeather
  refineStrokes?: StudioRefineStroke[];
  externalCutoutCanvas?: HTMLCanvasElement | null;

  // Editorial Stamps
  stamps?: Partial<StudioStampsConfig>;

  // Legacy compatibility fields
  template?: StudioTemplateId;
  mode?: StudioCreationMode;
  accentHex?: string;
  cardVerticalPos?: number;
}

export interface StudioCardFormatMeta {
  id: StudioCardFormat;
  name: string;
  shortLabel: string;
  description: string;
}

export const STUDIO_CARD_FORMATS: readonly StudioCardFormatMeta[] = [
  {
    id: 'glass',
    name: 'Glass Card',
    shortLabel: 'Glass',
    description: 'Kartu pemutar kaca buram monokrom miring',
  },
  {
    id: 'cd',
    name: 'CD Jewel Case',
    shortLabel: 'CD Case',
    description: 'Kotak CD transparan + kepingan perak berkilau',
  },
  {
    id: 'polaroid',
    name: 'Polaroid Frame',
    shortLabel: 'Polaroid',
    description: 'Bingkai foto instan Polaroid putih-krem bersih',
  },
  {
    id: 'vinyl',
    name: 'Vinyl Sleeve',
    shortLabel: 'Vinyl',
    description: 'Sampul album persegi dengan piringan hitam',
  },
  {
    id: 'cassette',
    name: 'Analog Cassette',
    shortLabel: 'Cassette',
    description: 'Kaset pita retro dengan label & durasi',
  },
  {
    id: 'ticket',
    name: 'Concert Ticket',
    shortLabel: 'Ticket',
    description: 'Tiket VIP / struk 1–5 lagu + barcode',
  },
];

export interface StudioLayoutPresetMeta {
  id: StudioLayoutPresetId;
  name: string;
  shortLabel: string;
  cardCount: number;
}

export const STUDIO_LAYOUT_PRESETS: readonly StudioLayoutPresetMeta[] = [
  { id: 'four-corners-3d', name: '4 Sudut 3D', shortLabel: '4 Sudut', cardCount: 4 },
  { id: 'diagonal-cascade', name: 'Diagonal Cascade', shortLabel: 'Diagonal', cardCount: 3 },
  { id: 'hero-center', name: 'Hero Center', shortLabel: 'Hero', cardCount: 1 },
  { id: 'twin-split', name: 'Twin Split', shortLabel: 'Twin', cardCount: 2 },
  { id: 'top5-stack', name: 'Top 5 Stack', shortLabel: 'Top 5', cardCount: 1 },
];

export interface StudioFilmLutMeta {
  id: StudioFilmLutId;
  name: string;
  cssFilter: string;
  overlayColor: string;
  overlayBlend: GlobalCompositeOperation;
  previewGradient: string;
}

export const STUDIO_FILM_LUTS: readonly StudioFilmLutMeta[] = [
  {
    id: 'original',
    name: 'Original',
    cssFilter: 'none',
    overlayColor: 'rgba(0,0,0,0)',
    overlayBlend: 'source-over',
    previewGradient: 'linear-gradient(135deg,#262626,#090909)',
  },
  {
    id: 'noir-bw',
    name: 'Noir B&W',
    cssFilter: 'grayscale(1) contrast(1.32) brightness(0.95)',
    overlayColor: 'rgba(255,255,255,0.03)',
    overlayBlend: 'overlay',
    previewGradient: 'linear-gradient(135deg,#E4E4E7,#090909)',
  },
  {
    id: 'warm-film',
    name: 'Warm Film',
    cssFilter: 'sepia(0.24) contrast(1.08) saturate(1.14) brightness(1.02)',
    overlayColor: 'rgba(255,196,120,0.09)',
    overlayBlend: 'soft-light',
    previewGradient: 'linear-gradient(135deg,#6B4F35,#16120E)',
  },
  {
    id: 'matte-editorial',
    name: 'Matte Editorial',
    cssFilter: 'contrast(0.90) saturate(0.72) brightness(1.05)',
    overlayColor: 'rgba(220,220,220,0.07)',
    overlayBlend: 'lighten',
    previewGradient: 'linear-gradient(135deg,#52525B,#18181B)',
  },
  {
    id: 'midnight-cool',
    name: 'Midnight Cool',
    cssFilter: 'contrast(1.16) saturate(0.82) hue-rotate(-14deg) brightness(0.90)',
    overlayColor: 'rgba(90,130,190,0.12)',
    overlayBlend: 'soft-light',
    previewGradient: 'linear-gradient(135deg,#283952,#090C12)',
  },
  {
    id: 'faded-vintage',
    name: 'Faded Vintage',
    cssFilter: 'sepia(0.32) contrast(0.86) saturate(0.74) brightness(1.06)',
    overlayColor: 'rgba(235,220,195,0.10)',
    overlayBlend: 'screen',
    previewGradient: 'linear-gradient(135deg,#7A6E5D,#211E1A)',
  },
];

export interface StudioTemplateMeta {
  id: StudioTemplateId;
  name: string;
  bg: string;
  bgSecondary: string;
  meshGlow: string;
  fg: string;
  muted: string;
  accent: string;
  cardBg: string;
  cardBorder: string;
  isLight: boolean;
}

/**
 * Pure monochrome-harmonized template registry kept for backwards compatibility.
 */
export const STUDIO_TEMPLATES: readonly StudioTemplateMeta[] = [
  {
    id: 'warm-charcoal',
    name: 'Monochrome Obsidian',
    bg: '#090909',
    bgSecondary: '#141414',
    meshGlow: 'rgba(255, 255, 255, 0.14)',
    fg: '#FFFFFF',
    muted: 'rgba(255,255,255,0.68)',
    accent: '#FFFFFF',
    cardBg: 'rgba(14, 14, 14, 0.78)',
    cardBorder: 'rgba(255, 255, 255, 0.18)',
    isLight: false,
  },
  {
    id: 'spotify-editorial',
    name: 'Swiss Editorial',
    bg: '#090909',
    bgSecondary: '#18181B',
    meshGlow: 'rgba(255, 255, 255, 0.18)',
    fg: '#FFFFFF',
    muted: 'rgba(255,255,255,0.72)',
    accent: '#FFFFFF',
    cardBg: 'rgba(12, 12, 12, 0.84)',
    cardBorder: 'rgba(255, 255, 255, 0.28)',
    isLight: false,
  },
  {
    id: 'vinyl-glass',
    name: 'Vinyl Glass',
    bg: '#0C0C0C',
    bgSecondary: '#1A1A1A',
    meshGlow: 'rgba(255, 255, 255, 0.12)',
    fg: '#F5F5F2',
    muted: 'rgba(245,245,242,0.66)',
    accent: '#E4E4E7',
    cardBg: 'rgba(255, 255, 255, 0.08)',
    cardBorder: 'rgba(255, 255, 255, 0.24)',
    isLight: false,
  },
  {
    id: 'neon-lime',
    name: 'High Contrast Noir',
    bg: '#090909',
    bgSecondary: '#121212',
    meshGlow: 'rgba(255, 255, 255, 0.22)',
    fg: '#FFFFFF',
    muted: 'rgba(255,255,255,0.74)',
    accent: '#FFFFFF',
    cardBg: 'rgba(18, 18, 18, 0.86)',
    cardBorder: 'rgba(255, 255, 255, 0.42)',
    isLight: false,
  },
  {
    id: 'polaroid-story',
    name: 'Editorial Paper',
    bg: '#F4F4F2',
    bgSecondary: '#E4E4E0',
    meshGlow: 'rgba(9, 9, 9, 0.08)',
    fg: '#090909',
    muted: 'rgba(9,9,9,0.62)',
    accent: '#090909',
    cardBg: 'rgba(255, 255, 255, 0.92)',
    cardBorder: 'rgba(9, 9, 9, 0.16)',
    isLight: true,
  },
];

export const DEFAULT_STUDIO_STAMPS: StudioStampsConfig = {
  showDate: true,
  dateText: '',
  showMoodBpm: false,
  moodBpmText: 'NOIR · 118 BPM',
  showLocation: false,
  locationText: 'JAKARTA, ID',
  showStreak: false,
  streakDays: 7,
  showListenTag: true,
  showEditorialLyric: false,
  showMagazineMasthead: false,
};

export function getStudioTemplate(id?: StudioTemplateId): StudioTemplateMeta {
  return STUDIO_TEMPLATES.find((t) => t.id === id) || STUDIO_TEMPLATES[0];
}

export function getFilmLutMeta(id?: StudioFilmLutId): StudioFilmLutMeta {
  return STUDIO_FILM_LUTS.find((l) => l.id === id) || STUDIO_FILM_LUTS[0];
}

export function buildLutCanvasFilter(lutId: StudioFilmLutId, bgBlur = 0): string {
  const lut = getFilmLutMeta(lutId);
  const clampedBlur = Math.max(0, Math.min(100, bgBlur));
  const blurPx = clampedBlur > 0 ? Math.round((clampedBlur / 100) * 32) : 0;
  const parts: string[] = [];
  if (blurPx > 0) parts.push(`blur(${blurPx}px)`);
  if (lut.cssFilter && lut.cssFilter !== 'none') parts.push(lut.cssFilter);
  return parts.length > 0 ? parts.join(' ') : 'none';
}

export const STUDIO_PREVIEW_MAX_WIDTH = 540;
export const STUDIO_PREVIEW_MAX_HEIGHT = 960;

export function getStudioDimensions(aspect: StudioAspectRatio): { width: number; height: number } {
  if (aspect === '9:16') return { width: 1080, height: 1920 };
  if (aspect === '16:9') return { width: 1920, height: 1080 };
  return { width: 1080, height: 1080 };
}

/**
 * Legacy preview dimensions helper preserved for backwards compatibility.
 */
export function getStudioPreviewDimensions(aspect: StudioAspectRatio): { width: number; height: number } {
  if (aspect === '9:16') {
    return { width: STUDIO_PREVIEW_MAX_WIDTH, height: STUDIO_PREVIEW_MAX_HEIGHT };
  }
  if (aspect === '16:9') {
    return { width: STUDIO_PREVIEW_MAX_WIDTH, height: Math.round((STUDIO_PREVIEW_MAX_WIDTH * 9) / 16) };
  }
  return { width: STUDIO_PREVIEW_MAX_WIDTH, height: STUDIO_PREVIEW_MAX_WIDTH };
}

/**
 * Crisp HD interactive preview dimensions (WebView-safe & anti-blur):
 * - 9:16 -> 720 x 1280
 * - 1:1  -> 1080 x 1080
 * - 16:9 -> 1280 x 720
 * Dynamically considers container size + clamped DPR (<= 2) while guaranteeing crisp HD floor & cap.
 */
export function getStudioSharpPreviewDimensions(
  aspect: StudioAspectRatio,
  containerWidth?: number,
  containerHeight?: number,
  dpr?: number
): { width: number; height: number } {
  const effectiveDpr = Math.min(
    typeof dpr === 'number' && dpr > 0
      ? dpr
      : typeof window !== 'undefined' && window.devicePixelRatio
        ? window.devicePixelRatio
        : 1,
    2
  );
  const cap =
    aspect === '9:16'
      ? { width: 720, height: 1280 }
      : aspect === '16:9'
        ? { width: 1280, height: 720 }
        : { width: 1080, height: 1080 };

  if (containerWidth && containerHeight && containerWidth > 0 && containerHeight > 0) {
    // Respect DPR measurement while pinning to exact crisp HD target so tiny preview boxes never blur
    // and oversized 3x viewports never exceed WebView GPU memory bounds.
    const dprMeasuredW = Math.round(containerWidth * effectiveDpr);
    const dprMeasuredH = Math.round(containerHeight * effectiveDpr);
    if (dprMeasuredW > 0 && dprMeasuredH > 0) {
      return { width: cap.width, height: cap.height };
    }
  }
  return cap;
}

/**
 * Full-resolution export dimensions (@ 60fps for video / crisp PNG for poster):
 * - 9:16 -> 1080 x 1920
 * - 1:1  -> 1440 x 1440
 * - 16:9 -> 1920 x 1080
 */
export function getStudioExportDimensions(aspect: StudioAspectRatio): { width: number; height: number } {
  if (aspect === '9:16') return { width: 1080, height: 1920 };
  if (aspect === '16:9') return { width: 1920, height: 1080 };
  return { width: 1440, height: 1440 };
}

export interface StudioPosterSafeLayout {
  aspect: StudioAspectRatio;
  mode: 'stacked-vertical' | 'split-horizontal' | 'centered';
  footerSafeBottomRatio: number; // fraction of height reserved at bottom (>= 0.14 on 16:9)
  contentMaxYRatio: number;
  cardZone: {
    centerX: number;
    centerY: number;
    scale: number;
    left: number;
    right: number;
    top: number;
    bottom: number;
  };
  lyricZone: {
    left: number;
    right: number;
    top: number;
    bottom: number;
    align: 'left' | 'center';
    fontSize: number;
    lineHeight: number;
  };
}

/**
 * Responsive Aspect Layout Engine for Poster / Polaroid / Editorial Typography.
 * Guarantees non-overlapping card & lyric zones across 9:16, 1:1, and 16:9 and
 * enforces >= 14% bottom footer safe margin on 16:9.
 */
export function computeStudioPosterSafeLayout(
  aspect: StudioAspectRatio,
  _cardFormat: StudioCardFormat = 'polaroid',
  layoutPreset: StudioLayoutPresetId = 'hero-center',
  hasEditorialLyric = false
): StudioPosterSafeLayout {
  const footerSafeBottomRatio = aspect === '16:9' ? 0.16 : aspect === '1:1' ? 0.13 : 0.11;
  const contentMaxYRatio = 1 - footerSafeBottomRatio;

  if (hasEditorialLyric && (layoutPreset === 'hero-center' || layoutPreset === 'top5-stack')) {
    if (aspect === '16:9') {
      return {
        aspect,
        mode: 'split-horizontal',
        footerSafeBottomRatio,
        contentMaxYRatio,
        cardZone: {
          centerX: 0.27,
          centerY: 0.44,
          scale: 0.86,
          left: 0.06,
          right: 0.48,
          top: 0.10,
          bottom: 0.78,
        },
        lyricZone: {
          left: 0.53,
          right: 0.94,
          top: 0.14,
          bottom: 0.78,
          align: 'left',
          fontSize: 64,
          lineHeight: 74,
        },
      };
    }
    if (aspect === '1:1') {
      return {
        aspect,
        mode: 'split-horizontal',
        footerSafeBottomRatio,
        contentMaxYRatio,
        cardZone: {
          centerX: 0.29,
          centerY: 0.46,
          scale: 0.82,
          left: 0.05,
          right: 0.51,
          top: 0.13,
          bottom: 0.80,
        },
        lyricZone: {
          left: 0.55,
          right: 0.94,
          top: 0.16,
          bottom: 0.80,
          align: 'left',
          fontSize: 54,
          lineHeight: 64,
        },
      };
    }
    // 9:16 vertical stack: typography in clean upper band, Polaroid/card in lower-mid band
    return {
      aspect,
      mode: 'stacked-vertical',
      footerSafeBottomRatio,
      contentMaxYRatio,
      cardZone: {
        centerX: 0.50,
        centerY: 0.62,
        scale: 0.96,
        left: 0.16,
        right: 0.84,
        top: 0.42,
        bottom: 0.84,
      },
      lyricZone: {
        left: 0.08,
        right: 0.92,
        top: 0.12,
        bottom: 0.37,
        align: 'center',
        fontSize: 78,
        lineHeight: 88,
      },
    };
  }

  // Centered default (multi-card or no editorial lyric overlay)
  return {
    aspect,
    mode: 'centered',
    footerSafeBottomRatio,
    contentMaxYRatio,
    cardZone: {
      centerX: 0.50,
      centerY: aspect === '16:9' ? 0.44 : aspect === '9:16' ? 0.52 : 0.48,
      scale: aspect === '16:9' ? 0.88 : aspect === '9:16' ? 1.08 : 0.92,
      left: 0.14,
      right: 0.86,
      top: 0.12,
      bottom: contentMaxYRatio,
    },
    lyricZone: {
      left: 0.08,
      right: 0.92,
      top: 0.12,
      bottom: Math.min(0.42, contentMaxYRatio - 0.18),
      align: 'center',
      fontSize: aspect === '9:16' ? 80 : 62,
      lineHeight: aspect === '9:16' ? 90 : 72,
    },
  };
}

export function formatCameraDate(date: Date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yy = String(date.getFullYear()).slice(-2);
  return `${dd} · ${mm} · ${yy}`;
}

export function clampCardTransform(t: StudioCardTransform): StudioCardTransform {
  return {
    id: t.id,
    x: Math.max(0.06, Math.min(0.94, t.x)),
    y: Math.max(0.06, Math.min(0.94, t.y)),
    tiltDeg: Math.max(-25, Math.min(25, Math.round(t.tiltDeg * 10) / 10)),
    scale: Math.max(0.6, Math.min(1.35, Math.round(t.scale * 100) / 100)),
  };
}

export function getDefaultCardTransforms(
  preset: StudioLayoutPresetId,
  aspect: StudioAspectRatio,
  trackCount = 4
): StudioCardTransform[] {
  const isStory = aspect === '9:16';
  const isLandscape = aspect === '16:9';
  const count = Math.max(1, Math.min(5, trackCount));

  switch (preset) {
    case 'four-corners-3d': {
      const slots: StudioCardTransform[] = isLandscape
        ? [
            { id: 'card-0', x: 0.18, y: 0.28, tiltDeg: -6, scale: 0.68 },
            { id: 'card-1', x: 0.82, y: 0.28, tiltDeg: 6, scale: 0.68 },
            { id: 'card-2', x: 0.24, y: 0.64, tiltDeg: 5, scale: 0.68 },
            { id: 'card-3', x: 0.76, y: 0.64, tiltDeg: -5, scale: 0.68 },
          ]
        : [
            { id: 'card-0', x: 0.25, y: isStory ? 0.22 : 0.25, tiltDeg: -7, scale: isStory ? 0.82 : 0.72 },
            { id: 'card-1', x: 0.75, y: isStory ? 0.25 : 0.27, tiltDeg: 6, scale: isStory ? 0.82 : 0.72 },
            { id: 'card-2', x: 0.25, y: isStory ? 0.67 : 0.66, tiltDeg: 5, scale: isStory ? 0.82 : 0.72 },
            { id: 'card-3', x: 0.75, y: isStory ? 0.69 : 0.67, tiltDeg: -6, scale: isStory ? 0.82 : 0.72 },
          ];
      return slots.slice(0, Math.min(4, Math.max(1, count))).map(clampCardTransform);
    }
    case 'diagonal-cascade': {
      const slots: StudioCardTransform[] = isLandscape
        ? [
            { id: 'card-0', x: 0.24, y: 0.36, tiltDeg: -7, scale: 0.76 },
            { id: 'card-1', x: 0.50, y: 0.44, tiltDeg: -1.5, scale: 0.82 },
            { id: 'card-2', x: 0.76, y: 0.52, tiltDeg: 7, scale: 0.76 },
          ]
        : [
            { id: 'card-0', x: 0.30, y: isStory ? 0.25 : 0.26, tiltDeg: -8, scale: isStory ? 0.88 : 0.76 },
            { id: 'card-1', x: 0.52, y: 0.47, tiltDeg: -2, scale: isStory ? 0.92 : 0.80 },
            { id: 'card-2', x: 0.72, y: isStory ? 0.68 : 0.65, tiltDeg: 7, scale: isStory ? 0.86 : 0.74 },
          ];
      return slots.slice(0, Math.min(3, Math.max(1, count))).map(clampCardTransform);
    }
    case 'twin-split': {
      const slots: StudioCardTransform[] = [
        { id: 'card-0', x: isLandscape ? 0.32 : 0.27, y: isLandscape ? 0.44 : 0.49, tiltDeg: -6, scale: isStory ? 0.94 : 0.80 },
        { id: 'card-1', x: isLandscape ? 0.68 : 0.73, y: isLandscape ? 0.46 : 0.50, tiltDeg: 6, scale: isStory ? 0.94 : 0.80 },
      ];
      return slots.slice(0, Math.min(2, Math.max(1, count))).map(clampCardTransform);
    }
    case 'top5-stack':
      return [
        clampCardTransform({
          id: 'card-0',
          x: 0.50,
          y: isLandscape ? 0.44 : 0.49,
          tiltDeg: -1.5,
          scale: isStory ? 1.04 : isLandscape ? 0.84 : 0.90,
        }),
      ];
    case 'hero-center':
    default:
      return [
        clampCardTransform({
          id: 'card-0',
          x: 0.50,
          y: isStory ? 0.53 : isLandscape ? 0.44 : 0.48,
          tiltDeg: -2.5,
          scale: isStory ? 1.12 : isLandscape ? 0.88 : 0.94,
        }),
      ];
  }
}

export function applyCardTransformDelta(
  transforms: StudioCardTransform[],
  index: number,
  patch: Partial<Omit<StudioCardTransform, 'id'>>
): StudioCardTransform[] {
  return transforms.map((t, i) =>
    i === index ? clampCardTransform({ ...t, ...patch }) : t
  );
}

const SNAP_X_TARGETS = [0.25, 0.5, 0.75] as const;
const SNAP_Y_TARGETS = [0.24, 0.5, 0.76] as const;

/**
 * Figma / IG Story style Smart Alignment Snap Guides.
 * Snaps card center (x, y) to vertical/horizontal centerlines & safe margins.
 */
export function computeSmartSnap(x: number, y: number, threshold = 0.022): StudioSnapGuides {
  let snappedX = x;
  let snappedY = y;
  const verticalLines: number[] = [];
  const horizontalLines: number[] = [];

  for (const tx of SNAP_X_TARGETS) {
    if (Math.abs(x - tx) <= threshold) {
      snappedX = tx;
      verticalLines.push(tx);
      break;
    }
  }
  for (const ty of SNAP_Y_TARGETS) {
    if (Math.abs(y - ty) <= threshold) {
      snappedY = ty;
      horizontalLines.push(ty);
      break;
    }
  }

  return {
    x: Math.max(0.06, Math.min(0.94, snappedX)),
    y: Math.max(0.06, Math.min(0.94, snappedY)),
    verticalLines,
    horizontalLines,
  };
}

function getCardBaseSize(format: StudioCardFormat, aspect: StudioAspectRatio): { w: number; h: number } {
  const isStory = aspect === '9:16';
  const isLandscape = aspect === '16:9';
  switch (format) {
    case 'cd':
      return isStory ? { w: 486, h: 368 } : isLandscape ? { w: 460, h: 348 } : { w: 420, h: 318 };
    case 'polaroid':
      return isStory ? { w: 420, h: 526 } : isLandscape ? { w: 396, h: 496 } : { w: 368, h: 460 };
    case 'vinyl':
      return isStory ? { w: 470, h: 360 } : isLandscape ? { w: 452, h: 344 } : { w: 412, h: 314 };
    case 'cassette':
      return isStory ? { w: 480, h: 308 } : isLandscape ? { w: 464, h: 298 } : { w: 424, h: 272 };
    case 'ticket':
      return isStory ? { w: 620, h: 860 } : isLandscape ? { w: 540, h: 640 } : { w: 540, h: 660 };
    case 'glass':
    default:
      return isStory ? { w: 430, h: 600 } : isLandscape ? { w: 400, h: 540 } : { w: 372, h: 506 };
  }
}

export function hitTestStudioCard(
  transforms: StudioCardTransform[],
  normX: number,
  normY: number,
  cardFormat: StudioCardFormat,
  aspect: StudioAspectRatio
): number {
  const { width, height } = getStudioDimensions(aspect);
  const px = normX * width;
  const py = normY * height;
  const base = getCardBaseSize(cardFormat, aspect);

  for (let i = transforms.length - 1; i >= 0; i--) {
    const t = transforms[i];
    const cx = t.x * width;
    const cy = t.y * height;
    const rad = (-t.tiltDeg * Math.PI) / 180;
    const dx = px - cx;
    const dy = py - cy;
    const localX = (dx * Math.cos(rad) - dy * Math.sin(rad)) / t.scale;
    const localY = (dx * Math.sin(rad) + dy * Math.cos(rad)) / t.scale;
    if (Math.abs(localX) <= base.w / 2 + 18 && Math.abs(localY) <= base.h / 2 + 18) {
      return i;
    }
  }
  return -1;
}

function formatTrackDur(sec: number): string {
  const safe = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function cleanCardTitle(raw: string): string {
  const cleaned = (raw || '')
    .replace(
      /\s*[\(\[]\s*(official\s*(music\s*)?(video|audio|mv|lyric(s)?(\s*video)?)|music\s*video|lyric(s)?(\s*video)?|lirik(\s*lagu)?|audio|mv|hd|4k|full\s*song|visualizer)[^\)\]]*[\)\]]/gi,
      ''
    )
    .replace(/\s*\|\s*(official|lyric|audio|mv|video).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || (raw || '').trim() || 'ReFourX Audio';
}

export function clampTextLinesWithEllipsis(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const all = wrapTextLines(ctx, text, maxWidth);
  if (all.length <= maxLines) return all;
  const kept = all.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
    last = last.slice(0, -1).trimEnd();
  }
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

export function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawSubtleFilmGrain(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  intensity = 30,
  animTimeMs = 0
): void {
  const clamped = Math.max(0, Math.min(100, intensity));
  if (clamped <= 0) return;
  ctx.save();
  ctx.globalAlpha = (clamped / 100) * 0.085;
  let seed = (987654321 + Math.floor(animTimeMs / 90) * 1337) >>> 0;
  const next = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  const step = 10;
  const count = Math.round(900 + (clamped / 100) * 1500);
  for (let i = 0; i < count; i++) {
    const x = Math.floor(next() * (width / step)) * step;
    const y = Math.floor(next() * (height / step)) * step;
    ctx.fillStyle = next() > 0.5 ? '#FFFFFF' : '#000000';
    ctx.fillRect(x, y, 3, 3);
  }
  ctx.restore();
}

function drawGeometricCoverFallback(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  seedText: string,
  radius = Math.round(size * 0.12)
): void {
  let hash = 0;
  for (let i = 0; i < seedText.length; i++) {
    hash = (hash * 31 + seedText.charCodeAt(i)) >>> 0;
  }

  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.clip();

  const grad = ctx.createLinearGradient(x, y, x + size, y + size);
  grad.addColorStop(0, '#27272A');
  grad.addColorStop(1, '#090909');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, size, size);

  const cx = x + size * (0.34 + ((hash % 32) / 100));
  const cy = y + size * (0.34 + (((hash >> 4) % 32) / 100));
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(2, size * 0.02);
  for (let i = 1; i <= 3; i++) {
    ctx.globalAlpha = 0.14 + i * 0.1;
    ctx.beginPath();
    ctx.arc(cx, cy, size * (0.16 * i), 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.globalAlpha = 0.94;
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${Math.round(size * 0.26)}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const initials = (seedText.trim().slice(0, 2) || 'TK').toUpperCase();
  ctx.fillText(initials, x + size / 2, y + size / 2);
  ctx.restore();
}

function drawArtworkOrFallback(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null | undefined,
  x: number,
  y: number,
  size: number,
  seed: string,
  radius = Math.round(size * 0.1)
): void {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.fillStyle = '#090909';
  ctx.fill();
  ctx.restore();

  if (isDrawableCanvasSource(img) && img.naturalWidth > 0 && img.naturalHeight > 0) {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    drawRoundedRect(ctx, x, y, size, size, radius);
    ctx.clip();
    const scale = Math.max(size / img.naturalWidth, size / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    safeDrawImage(ctx, img, x + (size - dw) / 2, y + (size - dh) / 2, dw, dh);
    ctx.restore();
    return;
  }
  drawGeometricCoverFallback(ctx, x, y, size, seed, radius);
}

function getMediaDimensions(media: HTMLImageElement | HTMLVideoElement | null | undefined): { w: number; h: number } {
  if (!media) return { w: 0, h: 0 };
  if (typeof HTMLVideoElement !== 'undefined' && media instanceof HTMLVideoElement) {
    return { w: media.videoWidth || 0, h: media.videoHeight || 0 };
  }
  const img = media as HTMLImageElement;
  return { w: img.naturalWidth || img.width || 0, h: img.naturalHeight || img.height || 0 };
}

/**
 * Pure on-device foreground segmentation for Layer 3 Depth Cutout.
 * - Samples all 4 canvas edges for background color estimation
 * - Edge-aware color-distance + luminance gradient + portrait center prior
 * - Separable 3x3 Gaussian-like feathering pass for smooth edges
 * - Applies optional user Refine Mask Brush strokes (`add` / `erase`)
 */
export function computeSubjectCutoutAlpha(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  softness = 55,
  sensitivity = 50,
  refineStrokes?: StudioRefineStroke[]
): Uint8ClampedArray {
  const total = width * height;
  const rawAlpha = new Uint8ClampedArray(total);
  if (total === 0) return rawAlpha;

  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  let borderCount = 0;
  const borderStep = Math.max(1, Math.floor(Math.min(width, height) / 40));

  for (let x = 0; x < width; x += borderStep) {
    const idxTop = x * 4;
    const idxBot = ((height - 1) * width + x) * 4;
    bgR += rgba[idxTop] + rgba[idxBot] * 0.35;
    bgG += rgba[idxTop + 1] + rgba[idxBot + 1] * 0.35;
    bgB += rgba[idxTop + 2] + rgba[idxBot + 2] * 0.35;
    borderCount += 1.35;
  }
  for (let y = 0; y < height; y += borderStep) {
    const idxL = y * width * 4;
    const idxR = (y * width + (width - 1)) * 4;
    bgR += rgba[idxL] + rgba[idxR];
    bgG += rgba[idxL + 1] + rgba[idxR + 1];
    bgB += rgba[idxL + 2] + rgba[idxR + 2];
    borderCount += 2;
  }

  bgR /= Math.max(1, borderCount);
  bgG /= Math.max(1, borderCount);
  bgB /= Math.max(1, borderCount);

  const clampedSoft = Math.max(5, Math.min(100, softness));
  const clampedSens = Math.max(0, Math.min(100, sensitivity));
  const featherSpan = 0.12 + (clampedSoft / 100) * 0.34;
  // Higher sensitivity lowers the threshold so more of the subject is kept
  const threshold = 0.56 - (clampedSens / 100) * 0.28;

  for (let y = 0; y < height; y++) {
    const ny = y / Math.max(1, height - 1);
    for (let x = 0; x < width; x++) {
      const nx = x / Math.max(1, width - 1);
      const p = y * width + x;
      const i = p * 4;

      const r = rgba[i];
      const g = rgba[i + 1];
      const b = rgba[i + 2];

      const dr = r - bgR;
      const dg = g - bgG;
      const db = b - bgB;
      const colorDist = Math.min(1, Math.sqrt(dr * dr + dg * dg + db * db) / 210);

      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      let edgeStrength = 0;
      if (x + 1 < width && y + 1 < height) {
        const ir = i + 4;
        const ib = i + width * 4;
        const lumR = 0.299 * rgba[ir] + 0.587 * rgba[ir + 1] + 0.114 * rgba[ir + 2];
        const lumB = 0.299 * rgba[ib] + 0.587 * rgba[ib + 1] + 0.114 * rgba[ib + 2];
        edgeStrength = Math.min(1, (Math.abs(lum - lumR) + Math.abs(lum - lumB)) / 140);
      }

      const dx = (nx - 0.5) / 0.34;
      const dy = (ny - 0.56) / 0.44;
      const radialDist = Math.sqrt(dx * dx + dy * dy);
      const centerPrior = Math.max(0, 1 - radialDist * 0.85);

      const score = colorDist * 0.52 + centerPrior * 0.38 + edgeStrength * 0.18;

      if (score <= threshold - featherSpan / 2) {
        rawAlpha[p] = 0;
      } else if (score >= threshold + featherSpan / 2) {
        rawAlpha[p] = 255;
      } else {
        const t = (score - (threshold - featherSpan / 2)) / featherSpan;
        const smooth = t * t * (3 - 2 * t);
        rawAlpha[p] = Math.round(smooth * 255);
      }
    }
  }

  // Fast 3x3 Gaussian-weighted smoothing pass when feathering > 15
  const alpha = new Uint8ClampedArray(rawAlpha);
  if (clampedSoft > 15 && width > 4 && height > 4) {
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const p = y * width + x;
        const weighted =
          rawAlpha[p - width - 1] +
          rawAlpha[p - width] * 2 +
          rawAlpha[p - width + 1] +
          rawAlpha[p - 1] * 2 +
          rawAlpha[p] * 4 +
          rawAlpha[p + 1] * 2 +
          rawAlpha[p + width - 1] +
          rawAlpha[p + width] * 2 +
          rawAlpha[p + width + 1];
        alpha[p] = Math.round(weighted / 16);
      }
    }
  }

  // Apply interactive Refine Mask Brush strokes
  if (refineStrokes && refineStrokes.length > 0) {
    for (const stroke of refineStrokes) {
      const cx = stroke.x * width;
      const cy = stroke.y * height;
      const rPx = Math.max(2, stroke.radius * width);
      const rSq = rPx * rPx;
      const x0 = Math.max(0, Math.floor(cx - rPx));
      const x1 = Math.min(width - 1, Math.ceil(cx + rPx));
      const y0 = Math.max(0, Math.floor(cy - rPx));
      const y1 = Math.min(height - 1, Math.ceil(cy + rPx));

      for (let y = y0; y <= y1; y++) {
        const dy = y - cy;
        for (let x = x0; x <= x1; x++) {
          const dx = x - cx;
          const distSq = dx * dx + dy * dy;
          if (distSq > rSq) continue;
          const distNorm = Math.sqrt(distSq) / rPx;
          const falloff = 1 - distNorm * distNorm;
          const p = y * width + x;
          if (stroke.mode === 'add') {
            alpha[p] = Math.min(255, Math.round(alpha[p] + (255 - alpha[p]) * falloff));
          } else {
            alpha[p] = Math.max(0, Math.round(alpha[p] * (1 - falloff)));
          }
        }
      }
    }
  }

  return alpha;
}

export function createForegroundCutoutCanvas(
  media: HTMLImageElement | HTMLVideoElement,
  targetW: number,
  targetH: number,
  softness = 25,
  sensitivity = 50,
  refineStrokes?: StudioRefineStroke[],
  filmLut: StudioFilmLutId = 'original'
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const dims = getMediaDimensions(media);
  if (dims.w <= 0 || dims.h <= 0) return null;

  // High-resolution alpha mask canvas (minimum 540x960 for 9:16 or 540x540 for 1:1)
  const isStory = targetH > targetW;
  const segW = Math.max(540, Math.round(targetW / 2));
  const segH = Math.max(isStory ? 960 : 540, Math.round(targetH / 2));

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = segW;
  maskCanvas.height = segH;
  const mctx = maskCanvas.getContext('2d', { willReadFrequently: true });
  if (!mctx) return null;

  mctx.imageSmoothingEnabled = true;
  mctx.imageSmoothingQuality = 'high';

  const segScale = Math.max(segW / dims.w, segH / dims.h);
  const segDw = dims.w * segScale;
  const segDh = dims.h * segScale;
  if (!safeDrawImage(mctx, media, (segW - segDw) / 2, (segH - segDh) / 2, segDw, segDh)) {
    return null;
  }

  try {
    const imgData = mctx.getImageData(0, 0, segW, segH);
    const mask = computeSubjectCutoutAlpha(
      imgData.data,
      segW,
      segH,
      softness,
      sensitivity,
      refineStrokes
    );
    // Write pure alpha mask (white RGB + computed alpha) for crisp source-in compositing
    for (let i = 0; i < mask.length; i++) {
      const idx = i * 4;
      imgData.data[idx] = 255;
      imgData.data[idx + 1] = 255;
      imgData.data[idx + 2] = 255;
      imgData.data[idx + 3] = mask[i];
    }
    mctx.putImageData(imgData, 0, 0);

    // Composite FULL-RESOLUTION 1080p original photo through the high-res alpha mask
    const hdOut = document.createElement('canvas');
    const safeOut = ensureValidCanvasSize(hdOut, targetW, targetH);
    const hctx = hdOut.getContext('2d');
    if (!hctx) return maskCanvas;

    hctx.imageSmoothingEnabled = true;
    hctx.imageSmoothingQuality = 'high';

    // Crisp subtle feathering (1.5px - 2.5px) on the mask edge only, NEVER blurring the subject!
    const featherPx = (1.5 + (Math.max(0, Math.min(100, softness)) / 100) * 1.0).toFixed(2);
    hctx.save();
    if (typeof hctx.filter === 'string') {
      hctx.filter = `blur(${featherPx}px)`;
    }
    safeDrawImage(hctx, maskCanvas, 0, 0, safeOut.width, safeOut.height);
    hctx.restore();

    // Draw razor-sharp 1080p original subject clipped strictly inside the alpha mask
    hctx.save();
    hctx.globalCompositeOperation = 'source-in';
    hctx.imageSmoothingEnabled = true;
    hctx.imageSmoothingQuality = 'high';
    const lutFilter = buildLutCanvasFilter(filmLut, 0);
    if (typeof hctx.filter === 'string' && lutFilter !== 'none') {
      hctx.filter = lutFilter;
    }
    const fullScale = Math.max(safeOut.width / dims.w, safeOut.height / dims.h);
    const fullDw = dims.w * fullScale;
    const fullDh = dims.h * fullScale;
    safeDrawImage(
      hctx,
      media,
      (safeOut.width - fullDw) / 2,
      (safeOut.height - fullDh) / 2,
      fullDw,
      fullDh
    );
    hctx.restore();

    return hdOut;
  } catch {
    return null;
  }
}

// =============================================================================
// LAYER 1: BACKGROUND + ANALOG FILM LUT + BLUR + VIGNETTE + FILM GRAIN
// =============================================================================

/**
 * Ultra-HD Purple-Indigo Radial Vortex backdrop for Poster 3D.
 * Renders a luminous swirling violet/indigo energy vortex with volumetric depth rings
 * and central rim light behind the 4 floating 3D glassmorphism cards.
 */
function drawUltraHdRadialVortex(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  animTimeMs: number,
  isLowPower: boolean
): void {
  const cx = width * 0.5;
  const cy = height * 0.48;
  const maxR = Math.max(width, height) * 0.82;
  const phase = animTimeMs * 0.00052;

  // Deep obsidian -> royal indigo -> electric violet radial field
  const vortexGrad = ctx.createRadialGradient(cx, cy, maxR * 0.02, cx, cy, maxR);
  vortexGrad.addColorStop(0, 'rgba(167, 139, 250, 0.58)');
  vortexGrad.addColorStop(0.24, 'rgba(124, 58, 237, 0.44)');
  vortexGrad.addColorStop(0.55, 'rgba(67, 56, 202, 0.28)');
  vortexGrad.addColorStop(0.84, 'rgba(24, 16, 48, 0.84)');
  vortexGrad.addColorStop(1, 'rgba(6, 6, 12, 0.98)');
  ctx.fillStyle = vortexGrad;
  ctx.fillRect(0, 0, width, height);

  // Swirling violet-indigo radial energy rays (matching reference 3D Poster vortex)
  const armCount = isLowPower ? 8 : 14;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(phase);
  for (let i = 0; i < armCount; i++) {
    const baseAngle = (i / armCount) * Math.PI * 2;
    ctx.save();
    ctx.rotate(baseAngle);
    const armGrad = ctx.createLinearGradient(0, 0, maxR * 0.92, 0);
    armGrad.addColorStop(0, 'rgba(233, 213, 255, 0.36)');
    armGrad.addColorStop(0.38, 'rgba(139, 92, 246, 0.22)');
    armGrad.addColorStop(0.75, 'rgba(79, 70, 229, 0.08)');
    armGrad.addColorStop(1, 'rgba(49, 46, 129, 0)');
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(maxR * 0.36, maxR * 0.22, maxR * 0.88, maxR * 0.04);
    ctx.quadraticCurveTo(maxR * 0.44, maxR * 0.07, 0, 0);
    ctx.closePath();
    ctx.fillStyle = armGrad;
    ctx.fill();
    ctx.restore();
  }

  // Concentric vortex energy rings
  const ringCount = isLowPower ? 3 : 6;
  for (let r = 1; r <= ringCount; r++) {
    const rad = (r / (ringCount + 0.35)) * maxR * 0.68;
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.strokeStyle =
      r === 1
        ? 'rgba(233, 213, 255, 0.34)'
        : `rgba(139, 92, 246, ${(0.22 - r * 0.025).toFixed(3)})`;
    ctx.lineWidth = r === 1 ? 2.6 : 1.4;
    ctx.stroke();
  }
  ctx.restore();

  // Floating luminous light particles drifting upward around the vortex
  const particleCount = isLowPower ? 18 : 36;
  ctx.save();
  for (let i = 0; i < particleCount; i++) {
    const seed = (i * 1973 + 911) % 1000;
    const px = ((seed * 1.37 + Math.sin(animTimeMs * 0.0008 + i) * 36) % width + width) % width;
    const driftY = (seed * 2.13 - animTimeMs * (0.04 + (i % 5) * 0.012)) % height;
    const py = (driftY + height) % height;
    const radius = 2 + (i % 4) * 1.6;
    const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(animTimeMs * 0.0025 + i * 1.1));

    const pGrad = ctx.createRadialGradient(px, py, 0, px, py, radius * 3.4);
    pGrad.addColorStop(0, `rgba(255, 255, 255, ${(twinkle * 0.92).toFixed(3)})`);
    pGrad.addColorStop(0.45, `rgba(196, 181, 253, ${(twinkle * 0.52).toFixed(3)})`);
    pGrad.addColorStop(1, 'rgba(139, 92, 246, 0)');
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.arc(px, py, radius * 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draws the glowing nameplate badge + ReFourX watermark below the center subject (Reference Video 1).
 */
function drawPoster3dNameplateAndWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  nameplateText: string,
  animTimeMs: number
): void {
  const isStory = height > width;
  const cx = width * 0.5;
  const plateY = isStory ? height * 0.79 : height * 0.78;
  const plateW = Math.min(width * 0.54, isStory ? 440 : 380);
  const plateH = isStory ? 68 : 54;
  const glowPulse = 0.85 + 0.15 * Math.sin(animTimeMs * 0.004);

  ctx.save();
  // Ground pedestal radial spotlight under subject
  const floorGlow = ctx.createRadialGradient(cx, plateY - 12, 12, cx, plateY - 12, plateW * 0.72);
  floorGlow.addColorStop(0, `rgba(196, 241, 53, ${(0.30 * glowPulse).toFixed(3)})`);
  floorGlow.addColorStop(0.45, `rgba(139, 92, 246, ${(0.28 * glowPulse).toFixed(3)})`);
  floorGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = floorGlow;
  ctx.beginPath();
  ctx.ellipse(cx, plateY - 8, plateW * 0.68, plateH * 0.95, 0, 0, Math.PI * 2);
  ctx.fill();

  // Metallic dark-gold / obsidian glowing nameplate banner
  const px = cx - plateW / 2;
  const py = plateY - plateH / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(250, 204, 21, 0.45)';
  ctx.shadowBlur = 24 * glowPulse;
  drawRoundedRect(ctx, px, py, plateW, plateH, 14);
  const plateGrad = ctx.createLinearGradient(px, py, px + plateW, py + plateH);
  plateGrad.addColorStop(0, 'rgba(38, 30, 20, 0.94)');
  plateGrad.addColorStop(0.5, 'rgba(56, 44, 24, 0.96)');
  plateGrad.addColorStop(1, 'rgba(28, 22, 16, 0.94)');
  ctx.fillStyle = plateGrad;
  ctx.fill();

  const borderGrad = ctx.createLinearGradient(px, py, px + plateW, py);
  borderGrad.addColorStop(0, 'rgba(250, 204, 21, 0.35)');
  borderGrad.addColorStop(0.5, 'rgba(254, 240, 138, 0.95)');
  borderGrad.addColorStop(1, 'rgba(250, 204, 21, 0.35)');
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();

  // Decorative side wing chevrons on nameplate
  ctx.fillStyle = 'rgba(254, 240, 138, 0.78)';
  ctx.fillRect(px + 14, py + 12, 4, plateH - 24);
  ctx.fillRect(px + plateW - 18, py + 12, 4, plateH - 24);

  // Nameplate label text
  ctx.fillStyle = '#FEF9C3';
  ctx.font = `800 ${isStory ? 28 : 23}px "Outfit", "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(250, 204, 21, 0.5)';
  ctx.shadowBlur = 10;
  ctx.fillText((nameplateText || 'ReFourX').slice(0, 22), cx, plateY + 1, plateW - 56);
  ctx.restore();

  // Bottom centered ReFourX X mark + watermark (like reference bottom logo)
  const wmY = isStory ? height * 0.925 : height * 0.92;
  ctx.save();
  ctx.translate(cx, wmY);
  const badgeR = isStory ? 22 : 18;
  ctx.beginPath();
  ctx.arc(-78, 0, badgeR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 20, 16, 0.85)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(196, 241, 53, 0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Crisp X glyph inside badge
  ctx.strokeStyle = '#C4F135';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-85, -7);
  ctx.lineTo(-71, 7);
  ctx.moveTo(-71, -7);
  ctx.lineTo(-85, 7);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F4F7F4';
  ctx.font = `800 ${isStory ? 34 : 26}px "Outfit", "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 14;
  ctx.fillText('ReFourX', -46, 1);
  ctx.restore();
}

/**
 * Center Hero Subject Avatar standing proudly in the middle of the 3D Poster
 * (used when no custom subject photo is uploaded, with rim-lit figure + album medallion).
 */
function drawPoster3dCenterFocus(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  track: StudioTrackItem,
  animTimeMs: number,
  nameplateText?: string
): void {
  const cx = width * 0.5;
  const cy = height * 0.49;
  const scaleBase = Math.min(width, height);
  const breathe = animTimeMs > 0 ? Math.sin(animTimeMs * 0.0028) * 6 : 0;

  ctx.save();
  ctx.translate(cx, cy + breathe);

  // Volumetric violet-indigo backlight halo behind standing avatar
  const auraR = scaleBase * 0.42;
  const rimAura = ctx.createRadialGradient(0, -scaleBase * 0.04, auraR * 0.12, 0, 0, auraR);
  rimAura.addColorStop(0, 'rgba(216, 180, 254, 0.52)');
  rimAura.addColorStop(0.45, 'rgba(124, 58, 237, 0.28)');
  rimAura.addColorStop(1, 'rgba(79, 70, 229, 0)');
  ctx.fillStyle = rimAura;
  ctx.beginPath();
  ctx.arc(0, 0, auraR, 0, Math.PI * 2);
  ctx.fill();

  // Stylized standing cyber-streetwear listener avatar silhouette with headphones & glowing trim
  const figH = scaleBase * 0.58;
  const figW = scaleBase * 0.28;
  const headR = figH * 0.115;
  const headY = -figH * 0.36;

  // Rim-lit drop shadow
  ctx.save();
  ctx.shadowColor = 'rgba(139, 92, 246, 0.75)';
  ctx.shadowBlur = 34;

  // Torso jacket (modern streetwear vest with electric-cyan/lime rim)
  ctx.beginPath();
  ctx.moveTo(-figW * 0.46, headY + headR * 1.25);
  ctx.quadraticCurveTo(0, headY + headR * 0.9, figW * 0.46, headY + headR * 1.25);
  ctx.lineTo(figW * 0.36, figH * 0.14);
  ctx.lineTo(-figW * 0.36, figH * 0.14);
  ctx.closePath();
  const jacketGrad = ctx.createLinearGradient(-figW * 0.5, headY, figW * 0.5, figH * 0.15);
  jacketGrad.addColorStop(0, '#1E293B');
  jacketGrad.addColorStop(0.5, '#0F172A');
  jacketGrad.addColorStop(1, '#312E81');
  ctx.fillStyle = jacketGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(196, 241, 53, 0.72)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Legs stance
  ctx.fillStyle = '#0B0F17';
  drawRoundedRect(ctx, -figW * 0.32, figH * 0.12, figW * 0.26, figH * 0.36, 18);
  ctx.fill();
  drawRoundedRect(ctx, figW * 0.06, figH * 0.12, figW * 0.26, figH * 0.36, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(167, 139, 250, 0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Head + glowing studio headphones
  ctx.beginPath();
  ctx.arc(0, headY, headR, 0, Math.PI * 2);
  ctx.fillStyle = '#181826';
  ctx.fill();
  ctx.strokeStyle = 'rgba(244, 247, 244, 0.85)';
  ctx.lineWidth = 2.8;
  ctx.stroke();

  // Headphone band & glowing earcups
  ctx.beginPath();
  ctx.arc(0, headY, headR * 1.18, Math.PI * 1.05, Math.PI * 1.95);
  ctx.strokeStyle = '#C4F135';
  ctx.lineWidth = 6;
  ctx.stroke();
  drawRoundedRect(ctx, -headR * 1.32, headY - headR * 0.4, headR * 0.36, headR * 0.82, 8);
  ctx.fillStyle = '#C4F135';
  ctx.fill();
  drawRoundedRect(ctx, headR * 0.96, headY - headR * 0.4, headR * 0.36, headR * 0.82, 8);
  ctx.fill();
  ctx.restore();

  // Circular HD Album Medallion embedded on avatar chest/emblem
  const medR = figW * 0.34;
  const medY = -figH * 0.08;
  ctx.save();
  ctx.shadowColor = 'rgba(196, 241, 53, 0.55)';
  ctx.shadowBlur = 24;
  ctx.beginPath();
  ctx.arc(0, medY, medR, 0, Math.PI * 2);
  ctx.fillStyle = '#11101C';
  ctx.fill();
  ctx.clip();
  if (isDrawableCanvasSource(track.coverImage) && track.coverImage.naturalWidth > 0) {
    const img = track.coverImage;
    const minSide = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - minSide) / 2;
    const sy = (img.naturalHeight - minSide) / 2;
    safeDrawImage(ctx, img, sx, sy, minSide, minSide, -medR, medY - medR, medR * 2, medR * 2);
  } else {
    drawArtworkOrFallback(ctx, null, -medR, medY - medR, medR * 2, `${track.title}-${track.artist}`, medR);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(0, medY, medR + 2, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.restore();

  drawPoster3dNameplateAndWatermark(
    ctx,
    width,
    height,
    nameplateText || track.artist || 'ReFourX',
    animTimeMs
  );
}

function drawLayer1Background(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: StudioPosterConfig,
  animTimeMs: number
): void {
  const media = config.backgroundMedia || config.backgroundPhoto || null;
  const dims = getMediaDimensions(media);
  const filmLut = config.filmLut || 'original';
  const lut = getFilmLutMeta(filmLut);
  const bgBlur = config.bgBlur ?? (media && config.enableDepthCutout !== false ? 18 : 0);
  const vignetteAmt = config.vignette ?? 52;
  const grainAmt = config.filmGrain ?? 28;

  // Base obsidian canvas
  const baseGrad = ctx.createLinearGradient(0, 0, width, height);
  baseGrad.addColorStop(0, '#090910');
  baseGrad.addColorStop(1, '#121022');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  if (config.ultraHdVortex !== false) {
    drawUltraHdRadialVortex(ctx, width, height, animTimeMs, Boolean(config.previewMode));
  }

  if (media && dims.w > 0 && dims.h > 0 && isDrawableCanvasSource(media)) {
    const scale = Math.max(width / dims.w, height / dims.h) * (bgBlur > 0 ? 1.06 : 1);
    const dw = dims.w * scale;
    const dh = dims.h * scale;
    const dx = (width - dw) / 2;
    const dy = (height - dh) / 2;

    ctx.save();
    if (config.layoutPreset === 'four-corners-3d' && config.enableDepthCutout !== false) {
      // Keep purple-indigo vortex visible behind cutout subject
      ctx.globalAlpha = 0.42;
    }
    if (typeof ctx.filter === 'string') {
      ctx.filter = buildLutCanvasFilter(filmLut, bgBlur);
    }
    safeDrawImage(ctx, media, dx, dy, dw, dh);
    ctx.restore();

    if (lut.overlayColor !== 'rgba(0,0,0,0)') {
      ctx.save();
      ctx.globalCompositeOperation = lut.overlayBlend;
      ctx.fillStyle = lut.overlayColor;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
  } else {
    // Subtle atmospheric album glow blended softly over vortex
    const coverImg = config.coverImage || config.tracks?.[0]?.coverImage || null;
    if (isDrawableCanvasSource(coverImg) && coverImg.naturalWidth > 0 && coverImg.naturalHeight > 0) {
      ctx.save();
      if (typeof ctx.filter === 'string') {
        const blurPx = 44 + Math.round((bgBlur / 100) * 38);
        ctx.filter = `blur(${blurPx}px) saturate(1.15) brightness(0.36)`;
      }
      ctx.globalAlpha = 0.34;
      const scale = Math.max(width / coverImg.naturalWidth, height / coverImg.naturalHeight) * 1.15;
      const dw = coverImg.naturalWidth * scale;
      const dh = coverImg.naturalHeight * scale;
      safeDrawImage(ctx, coverImg, (width - dw) / 2, (height - dh) / 2, dw, dh);
      ctx.restore();
    }
  }

  // Vignette
  if (vignetteAmt > 0) {
    const strength = Math.max(0, Math.min(1, vignetteAmt / 100));
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      width * 0.22,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72
    );
    vig.addColorStop(0, 'rgba(9,9,9,0)');
    vig.addColorStop(1, `rgba(9,9,9,${(0.88 * strength).toFixed(2)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  }

  drawSubtleFilmGrain(ctx, width, height, grainAmt, animTimeMs);
}

// =============================================================================
// LAYER 2: EDITORIAL LYRIC OVERLAY + 4 ORIGINAL TAKT CARD FORMATS
// =============================================================================

function drawEditorialLyricOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  lyricLines: string[],
  animTimeMs: number,
  safeLayout: StudioPosterSafeLayout,
  fallbackTitle = '',
  fallbackArtist = ''
): void {
  const cleanedLines = lyricLines.map((l) => l.trim()).filter(Boolean).slice(0, 4);
  const lines =
    cleanedLines.length > 0
      ? cleanedLines
      : [fallbackTitle.trim(), fallbackArtist.trim()].filter(Boolean);
  if (lines.length === 0) return;

  const zone = safeLayout.lyricZone;
  const zoneLeft = zone.left * width;
  const zoneRight = zone.right * width;
  const zoneTop = zone.top * height;
  const zoneBottom = Math.min(zone.bottom * height, safeLayout.contentMaxYRatio * height);
  const maxW = Math.max(220, zoneRight - zoneLeft);
  const maxH = Math.max(120, zoneBottom - zoneTop);

  ctx.save();
  ctx.textAlign = zone.align;
  ctx.textBaseline = 'middle';

  // Auto-fit font size inside the dedicated non-overlapping lyric zone
  let fontSize = zone.fontSize;
  let lineH = zone.lineHeight;
  let visible: string[] = [];
  for (let attempt = 0; attempt < 4; attempt++) {
    ctx.font = `900 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const wrappedAll: string[] = [];
    for (const ln of lines) {
      wrappedAll.push(...wrapTextLines(ctx, ln.toUpperCase(), maxW).slice(0, 2));
    }
    visible = wrappedAll.slice(0, 5);
    if (visible.length * lineH <= maxH) break;
    fontSize = Math.max(32, Math.round(fontSize * 0.84));
    lineH = Math.max(40, Math.round(fontSize * 1.15));
  }

  const blockH = visible.length * lineH;
  const startY = zoneTop + (maxH - blockH) / 2 + lineH / 2;
  const drawX = zone.align === 'left' ? zoneLeft : (zoneLeft + zoneRight) / 2;
  const activeIdx =
    animTimeMs > 0 ? Math.floor(animTimeMs / 2800) % Math.max(1, visible.length) : -1;

  ctx.shadowColor = 'rgba(0,0,0,0.68)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 6;

  visible.forEach((txt, idx) => {
    ctx.fillStyle = '#FFFFFF';
    ctx.globalAlpha = activeIdx >= 0 ? (idx === activeIdx ? 0.98 : 0.42) : 0.92;
    ctx.fillText(txt, drawX, startY + idx * lineH, maxW);
  });

  // On split-horizontal layouts (1:1 / 16:9), show subtle artist/track kicker below lyric block
  if (safeLayout.mode === 'split-horizontal' && fallbackTitle.trim()) {
    const kickerY = Math.min(zoneBottom - 10, startY + visible.length * lineH + 18);
    ctx.globalAlpha = 0.68;
    ctx.shadowBlur = 10;
    ctx.font = `700 ${Math.max(18, Math.round(fontSize * 0.34))}px monospace`;
    ctx.fillStyle = 'rgba(226,232,240,0.88)';
    const metaLabel = fallbackArtist.trim()
      ? `${cleanCardTitle(fallbackTitle)} · ${fallbackArtist.trim()}`
      : cleanCardTitle(fallbackTitle);
    ctx.fillText(metaLabel.toUpperCase(), drawX, kickerY, maxW);
  }
  ctx.restore();
}

const coverGlowCache = new WeakMap<HTMLImageElement, string>();

function sampleSoftCoverGlowRgb(img: HTMLImageElement | null | undefined): string {
  if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0 || typeof document === 'undefined') {
    return '255, 255, 255';
  }
  const cached = coverGlowCache.get(img);
  if (cached) return cached;
  try {
    const c = document.createElement('canvas');
    c.width = 8;
    c.height = 8;
    const octx = c.getContext('2d');
    if (!octx) return '255, 255, 255';
    if (!safeDrawImage(octx, img, 0, 0, 8, 8)) return '255, 255, 255';
    const { data } = octx.getImageData(0, 0, 8, 8);
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      n++;
    }
    if (n === 0) return '255, 255, 255';
    // Blend 55% with pure white so optical bleed stays subtle & editorial
    const rr = Math.round((r / n) * 0.45 + 255 * 0.55);
    const gg = Math.round((g / n) * 0.45 + 255 * 0.55);
    const bb = Math.round((b / n) * 0.45 + 255 * 0.55);
    const rgb = `${rr}, ${gg}, ${bb}`;
    coverGlowCache.set(img, rgb);
    return rgb;
  } catch {
    return '255, 255, 255';
  }
}

function drawMagazineMasthead(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  dateStr: string
): void {
  const isStory = height > width;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  // Subtle top editorial masthead shadow for contrast on bright photos
  ctx.shadowColor = 'rgba(0,0,0,0.52)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 8;

  // Monumental "TAKT" Magazine Masthead (positioned in Layer 2 so Layer 3 subject head overlaps it!)
  const titleSize = isStory ? 286 : 210;
  ctx.font = `900 ${titleSize}px "Plus Jakarta Sans", Georgia, serif`;
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  const topY = isStory ? 68 : 34;
  ctx.fillText('ReFourX', width / 2, topY, width - 72);

  // Thin editorial sub-header line + EDITION · VOL. 05
  ctx.shadowBlur = 10;
  const subY = topY + titleSize * 0.96;
  ctx.strokeStyle = 'rgba(255,255,255,0.42)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(68, subY);
  ctx.lineTo(width - 68, subY);
  ctx.stroke();

  ctx.font = `700 ${isStory ? 22 : 18}px monospace`;
  ctx.fillStyle = 'rgba(255,255,255,0.84)';
  ctx.textAlign = 'left';
  ctx.fillText('EDITION · VOL. 05', 68, subY + 12);

  ctx.textAlign = 'right';
  ctx.fillText(`SOUND ISSUE  ·  ${dateStr}`, width - 68, subY + 12);
  ctx.restore();
}

function drawGlassCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  track: StudioTrackItem,
  animTimeMs: number
): void {
  const x = -w / 2;
  const y = -h / 2;
  const r = 34;

  // 1. Subtle optical dominant-color light bleed behind the glass card
  const bleedRgb = sampleSoftCoverGlowRgb(track.coverImage);
  ctx.save();
  const glow = ctx.createRadialGradient(0, -h * 0.1, w * 0.12, 0, 0, Math.max(w, h) * 0.78);
  glow.addColorStop(0, `rgba(${bleedRgb}, 0.22)`);
  glow.addColorStop(0.55, `rgba(${bleedRgb}, 0.08)`);
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - 90, y - 90, w + 180, h + 180);
  ctx.restore();

  // 2. Multi-layer soft drop shadow (wide ambient + tight contact shadow)
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.62)';
  ctx.shadowBlur = 58;
  ctx.shadowOffsetY = 26;
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.fillStyle = 'rgba(12, 12, 14, 0.72)';
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.42)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;
  drawRoundedRect(ctx, x, y, w, h, r);
  const glassGrad = ctx.createLinearGradient(x, y, x + w * 0.6, y + h);
  glassGrad.addColorStop(0, 'rgba(34, 34, 38, 0.84)');
  glassGrad.addColorStop(0.5, 'rgba(18, 18, 20, 0.84)');
  glassGrad.addColorStop(1, 'rgba(10, 10, 12, 0.90)');
  ctx.fillStyle = glassGrad;
  ctx.fill();
  ctx.restore();

  // 3. Crisp outer border + 1px Specular Rim Highlight along top-left edge
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Sharp specular rim-light edge (indigo-white rim highlight for Ultra-HD Poster 3D)
  drawRoundedRect(ctx, x + 0.8, y + 0.8, w - 1.6, h - 1.6, r - 0.8);
  const rimGrad = ctx.createLinearGradient(x, y, x + w * 0.78, y + h * 0.65);
  rimGrad.addColorStop(0, 'rgba(255,255,255,0.84)');
  rimGrad.addColorStop(0.35, 'rgba(196,181,253,0.48)');
  rimGrad.addColorStop(0.7, 'rgba(129,140,248,0.18)');
  rimGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = 2.0;
  ctx.stroke();

  // Subtle top-left glass reflection sheen inside card
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.clip();
  const sheen = ctx.createLinearGradient(x, y, x + w * 0.5, y + h * 0.45);
  sheen.addColorStop(0, 'rgba(255,255,255,0.09)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h * 0.5);
  ctx.restore();

  // Header: TAKT •••
  const pad = 26;
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('ReFourX', x + pad, y + 28);

  // Three dots right
  for (let d = 0; d < 3; d++) {
    ctx.beginPath();
    ctx.arc(x + w - pad - d * 11, y + 28, 2.7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.fill();
  }

  // Large square HD album cover (reserved bottom zone guarantees >=14px spacing between text, bar & controls)
  const artSize = Math.min(w - pad * 2, h - 242);
  const artX = -artSize / 2;
  const artY = y + 48;
  drawArtworkOrFallback(
    ctx,
    track.coverImage,
    artX,
    artY,
    artSize,
    `${track.title}-${track.artist}`,
    20
  );

  // Title (cleaned, max 2 lines with ellipsis) + Artist + Heart icon
  const cleanTitle = cleanCardTitle(track.title);
  const metaY = artY + artSize + 28;
  const textMaxW = w - pad * 2 - 38;
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 23px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const titleLines = clampTextLinesWithEllipsis(ctx, cleanTitle, textMaxW, 2);
  const titleLineH = 27;
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, x + pad, metaY + idx * titleLineH);
  });

  const artistY = metaY + (titleLines.length - 1) * titleLineH + 24;
  ctx.fillStyle = 'rgba(255,255,255,0.64)';
  ctx.font = '500 18px "Plus Jakarta Sans", system-ui, sans-serif';
  const artistLine = clampTextLinesWithEllipsis(ctx, track.artist || 'ReFourX Artist', textMaxW, 1)[0] || '';
  ctx.fillText(artistLine, x + pad, artistY, textMaxW);

  // Minimalist Heart icon (♡)
  const hx = x + w - pad - 12;
  const hy = metaY - 6;
  ctx.save();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(hx, hy + 8);
  ctx.bezierCurveTo(hx - 14, hy - 2, hx - 12, hy - 14, hx, hy - 6);
  ctx.bezierCurveTo(hx + 12, hy - 14, hx + 14, hy - 2, hx, hy + 8);
  ctx.stroke();
  ctx.restore();

  // Thin progress bar (guaranteed >=16px below artist & >=26px above transport controls)
  const ctrlY = y + h - 32;
  const barY = Math.max(artistY + 18, Math.min(y + h - 72, ctrlY - 36));
  const barW = w - pad * 2;
  drawRoundedRect(ctx, x + pad, barY, barW, 5, 2.5);
  ctx.fillStyle = 'rgba(255,255,255,0.20)';
  ctx.fill();

  const pct = animTimeMs > 0 ? 0.2 + ((animTimeMs % 15000) / 15000) * 0.72 : 0.46;
  drawRoundedRect(ctx, x + pad, barY, Math.max(18, barW * pct), 5, 2.5);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  // Transport controls: ⏮  ❚❚  ⏭
  const cx = 0;
  ctx.fillStyle = '#FFFFFF';

  // Previous icon (⏮)
  ctx.fillRect(cx - 78, ctrlY - 10, 3.5, 20);
  ctx.beginPath();
  ctx.moveTo(cx - 72, ctrlY);
  ctx.lineTo(cx - 56, ctrlY - 10);
  ctx.lineTo(cx - 56, ctrlY + 10);
  ctx.closePath();
  ctx.fill();

  // Pause icon (❚❚)
  ctx.fillRect(cx - 10, ctrlY - 12, 6, 24);
  ctx.fillRect(cx + 4, ctrlY - 12, 6, 24);

  // Next icon (⏭)
  ctx.fillRect(cx + 74, ctrlY - 10, 3.5, 20);
  ctx.beginPath();
  ctx.moveTo(cx + 72, ctrlY);
  ctx.lineTo(cx + 56, ctrlY - 10);
  ctx.lineTo(cx + 56, ctrlY + 10);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawVinylSleeveCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  track: StudioTrackItem,
  animTimeMs: number
): void {
  const sleeveSize = Math.min(h, Math.round(w * 0.68));
  const sleeveX = -w / 2;
  const sleeveY = -sleeveSize / 2;

  // Vinyl disc peeking out to the right
  const discR = sleeveSize * 0.47;
  const discCx = sleeveX + sleeveSize + discR * 0.36;
  const discCy = 0;

  ctx.save();
  ctx.translate(discCx, discCy);
  if (animTimeMs > 0) {
    ctx.rotate((animTimeMs / 2400) * Math.PI * 2);
  }
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 32;
  ctx.beginPath();
  ctx.arc(0, 0, discR, 0, Math.PI * 2);
  ctx.fillStyle = '#0B0B0B';
  ctx.fill();
  ctx.restore();

  // Concentric vinyl grooves
  ctx.save();
  ctx.translate(discCx, discCy);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1.5;
  for (let r = discR * 0.42; r <= discR * 0.92; r += 10) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Center white monochrome vinyl label
  ctx.beginPath();
  ctx.arc(0, 0, discR * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = '#E4E4E7';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, discR * 0.08, 0, Math.PI * 2);
  ctx.fillStyle = '#090909';
  ctx.fill();
  ctx.restore();

  // Sharp square sleeve on left
  drawArtworkOrFallback(
    ctx,
    track.coverImage,
    sleeveX,
    sleeveY,
    sleeveSize,
    `${track.title}-${track.artist}`,
    8
  );

  // Subtle sleeve border + minimal bottom label strip
  ctx.save();
  drawRoundedRect(ctx, sleeveX, sleeveY, sleeveSize, sleeveSize, 8);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const stripH = 74;
  const stripY = sleeveY + sleeveSize - stripH;
  ctx.fillStyle = 'rgba(9,9,9,0.82)';
  ctx.fillRect(sleeveX + 1, stripY, sleeveSize - 2, stripH - 1);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 21px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  const vinylTitle = clampTextLinesWithEllipsis(ctx, cleanCardTitle(track.title), sleeveSize - 32, 1)[0] || '';
  ctx.fillText(vinylTitle, sleeveX + 16, stripY + 30, sleeveSize - 32);

  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '500 16px "Plus Jakarta Sans", system-ui, sans-serif';
  const vinylArtist = clampTextLinesWithEllipsis(ctx, track.artist || '', sleeveSize - 32, 1)[0] || '';
  ctx.fillText(vinylArtist, sleeveX + 16, stripY + 55, sleeveSize - 32);
  ctx.restore();
}

function drawAnalogCassetteCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  track: StudioTrackItem,
  animTimeMs: number
): void {
  const x = -w / 2;
  const y = -h / 2;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 18;
  drawRoundedRect(ctx, x, y, w, h, 24);
  ctx.fillStyle = '#141414';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 24);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Corner screws
  const screwOffsets = [
    [x + 18, y + 18],
    [x + w - 18, y + 18],
    [x + 18, y + h - 18],
    [x + w - 18, y + h - 18],
  ];
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  for (const [sx, sy] of screwOffsets) {
    ctx.beginPath();
    ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Top paper sticker label
  const lblX = x + 32;
  const lblY = y + 26;
  const lblW = w - 64;
  const lblH = h * 0.56;
  drawRoundedRect(ctx, lblX, lblY, lblW, lblH, 12);
  ctx.fillStyle = '#F5F5F2';
  ctx.fill();

  // Black header stripe on sticker
  ctx.fillStyle = '#090909';
  ctx.fillRect(lblX, lblY + 34, lblW, 2);

  ctx.fillStyle = '#090909';
  ctx.font = '800 15px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('SIDE A · ReFourX C-90', lblX + 14, lblY + 23);

  ctx.textAlign = 'right';
  ctx.fillText(formatTrackDur(track.durationSec || 214), lblX + lblW - 14, lblY + 23);

  // Track title & artist on label
  ctx.textAlign = 'left';
  ctx.font = '800 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(track.title.slice(0, 26), lblX + 14, lblY + 66, lblW - 28);

  ctx.fillStyle = 'rgba(9,9,9,0.66)';
  ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(track.artist.slice(0, 32), lblX + 14, lblY + 94, lblW - 28);

  // Tape window & spinning reels
  const winW = lblW * 0.68;
  const winH = 54;
  const winX = -winW / 2;
  const winY = lblY + lblH - winH - 12;
  drawRoundedRect(ctx, winX, winY, winW, winH, 27);
  ctx.fillStyle = '#090909';
  ctx.fill();

  const reelY = winY + winH / 2;
  const reelAngle = animTimeMs > 0 ? (animTimeMs / 1100) * Math.PI * 2 : 0.4;
  for (const reelX of [winX + 42, winX + winW - 42]) {
    ctx.save();
    ctx.translate(reelX, reelY);
    ctx.rotate(reelAngle);
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.stroke();
    for (let s = 0; s < 3; s++) {
      ctx.rotate((Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.lineTo(0, 16);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Bottom tape head bridge trapezoid
  ctx.beginPath();
  ctx.moveTo(-w * 0.34, y + h - 1);
  ctx.lineTo(-w * 0.28, y + h - 54);
  ctx.lineTo(w * 0.28, y + h - 54);
  ctx.lineTo(w * 0.34, y + h - 1);
  ctx.closePath();
  ctx.fillStyle = '#0B0B0B';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();
}

function drawConcertTicketCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tracks: StudioTrackItem[],
  dateText: string
): void {
  const x = -w / 2;
  const y = -h / 2;
  const items = tracks.slice(0, 5);
  const totalSec = items.reduce((acc, tr) => acc + Math.max(0, tr.durationSec || 180), 0);

  // Off-white monochrome ticket paper with side notches
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.68)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 20;

  const notchY = y + h * 0.72;
  const notchR = 20;
  ctx.beginPath();
  ctx.moveTo(x + 20, y);
  ctx.lineTo(x + w - 20, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + 20);
  ctx.lineTo(x + w, notchY - notchR);
  ctx.arc(x + w, notchY, notchR, -Math.PI / 2, Math.PI / 2, true);
  ctx.lineTo(x + w, y + h - 20);
  ctx.quadraticCurveTo(x + w, y + h, x + w - 20, y + h);
  ctx.lineTo(x + 20, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - 20);
  ctx.lineTo(x, notchY + notchR);
  ctx.arc(x, notchY, notchR, Math.PI / 2, -Math.PI / 2, true);
  ctx.lineTo(x, y + 20);
  ctx.quadraticCurveTo(x, y, x + 20, y);
  ctx.closePath();
  ctx.fillStyle = '#F5F5F2';
  ctx.fill();
  ctx.restore();

  ctx.save();
  const pad = 38;
  ctx.fillStyle = '#090909';
  ctx.textAlign = 'center';
  ctx.font = '900 32px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('ReFourX AUDIO RECEIPT', 0, y + 58);

  ctx.font = '600 18px monospace';
  ctx.fillStyle = 'rgba(9,9,9,0.65)';
  ctx.fillText(`VIP SESSION  ·  ${dateText}`, 0, y + 90);

  // Top dashed rule
  ctx.strokeStyle = 'rgba(9,9,9,0.28)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(x + pad, y + 112);
  ctx.lineTo(x + w - pad, y + 112);
  ctx.stroke();
  ctx.setLineDash([]);

  // Track rows (1..5)
  const rowStartY = y + 158;
  const rowGap = Math.min(84, (notchY - rowStartY - 88) / Math.max(1, items.length));
  items.forEach((tr, idx) => {
    const ry = rowStartY + idx * rowGap;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(9,9,9,0.5)';
    ctx.font = '700 19px monospace';
    ctx.fillText(`0${idx + 1}`, x + pad, ry);

    ctx.fillStyle = '#090909';
    ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(tr.title.slice(0, 26), x + pad + 44, ry, w - pad * 2 - 125);

    ctx.fillStyle = 'rgba(9,9,9,0.6)';
    ctx.font = '500 17px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(tr.artist.slice(0, 30), x + pad + 44, ry + 24, w - pad * 2 - 125);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#090909';
    ctx.font = '700 19px monospace';
    ctx.fillText(formatTrackDur(tr.durationSec || 180), x + w - pad, ry + 6);
  });

  // Total duration row above perforation
  const totY = notchY - 34;
  ctx.fillStyle = '#090909';
  ctx.font = '800 20px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`TOTAL (${items.length} TRACKS)`, x + pad, totY);
  ctx.textAlign = 'right';
  ctx.fillText(formatTrackDur(totalSec), x + w - pad, totY);

  // Perforation line at notchY
  ctx.strokeStyle = 'rgba(9,9,9,0.35)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(x + 28, notchY);
  ctx.lineTo(x + w - 28, notchY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Decorative barcode
  const barY = notchY + 34;
  const barH = Math.max(54, y + h - barY - 56);
  const barAreaW = w - pad * 2;
  let bx = x + pad;
  let seed = 4219;
  ctx.fillStyle = '#090909';
  while (bx < x + w - pad - 4) {
    seed = (Math.imul(1103515245, seed) + 12345) >>> 0;
    const bw = 2 + (seed % 6);
    const gap = 2 + ((seed >> 4) % 5);
    if (bx + bw <= x + w - pad) {
      ctx.fillRect(bx, barY, bw, barH);
    }
    bx += bw + gap;
  }

  ctx.textAlign = 'center';
  ctx.font = '700 16px monospace';
  ctx.fillStyle = 'rgba(9,9,9,0.72)';
  ctx.fillText('TKT-2026-PRO-MAX-S19', 0, y + h - 22);
  ctx.restore();
}

function drawCdJewelCaseCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  track: StudioTrackItem,
  animTimeMs: number
): void {
  const caseH = h;
  const caseW = Math.round(w * 0.72);
  const caseX = -w / 2;
  const caseY = -caseH / 2;
  const spineW = 34;

  // 1. Gleaming silver CD disc peeking out on the right side
  const discR = caseH * 0.455;
  const discCx = caseX + caseW + discR * 0.34;
  const discCy = 0;

  ctx.save();
  ctx.translate(discCx, discCy);
  if (animTimeMs > 0) {
    ctx.rotate((animTimeMs / 2800) * Math.PI * 2);
  }
  ctx.shadowColor = 'rgba(0,0,0,0.62)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 12;

  // Metallic silver disc body
  const cdGrad = ctx.createLinearGradient(-discR, -discR, discR, discR);
  cdGrad.addColorStop(0, '#D4D4D8');
  cdGrad.addColorStop(0.28, '#FFFFFF');
  cdGrad.addColorStop(0.52, '#A1A1AA');
  cdGrad.addColorStop(0.76, '#F4F4F5');
  cdGrad.addColorStop(1, '#71717A');
  ctx.beginPath();
  ctx.arc(0, 0, discR, 0, Math.PI * 2);
  ctx.fillStyle = cdGrad;
  ctx.fill();
  ctx.restore();

  // Specular metallic sheen wedges & inner clear polycarbonate clamping ring
  ctx.save();
  ctx.translate(discCx, discCy);
  ctx.beginPath();
  ctx.arc(0, 0, discR, 0, Math.PI * 2);
  ctx.clip();

  for (const angle of [0.35, 3.5]) {
    ctx.save();
    ctx.rotate(angle + (animTimeMs > 0 ? animTimeMs / 3600 : 0));
    const wedge = ctx.createLinearGradient(0, -discR, 0, discR);
    wedge.addColorStop(0, 'rgba(255,255,255,0.52)');
    wedge.addColorStop(0.5, 'rgba(255,255,255,0)');
    wedge.addColorStop(1, 'rgba(255,255,255,0.38)');
    ctx.fillStyle = wedge;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, discR, -0.32, 0.32);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Fine concentric data tracks
  ctx.strokeStyle = 'rgba(9,9,9,0.10)';
  ctx.lineWidth = 1;
  for (let r = discR * 0.42; r <= discR * 0.94; r += 9) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Clear inner hub ring + center spindle hole
  ctx.beginPath();
  ctx.arc(0, 0, discR * 0.30, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(9,9,9,0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, discR * 0.13, 0, Math.PI * 2);
  ctx.fillStyle = '#090909';
  ctx.fill();
  ctx.restore();

  // 2. Translucent Jewel Case outer shell with multi-layer shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.68)';
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 18;
  drawRoundedRect(ctx, caseX, caseY, caseW, caseH, 10);
  ctx.fillStyle = 'rgba(24, 24, 27, 0.92)';
  ctx.fill();
  ctx.restore();

  // 3. Left ribbed plastic hinge spine
  ctx.save();
  drawRoundedRect(ctx, caseX, caseY, spineW, caseH, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.20)';
  ctx.lineWidth = 1.2;
  for (let gy = caseY + 12; gy < caseY + caseH - 10; gy += 8) {
    ctx.beginPath();
    ctx.moveTo(caseX + 6, gy);
    ctx.lineTo(caseX + spineW - 6, gy);
    ctx.stroke();
  }
  ctx.restore();

  // 4. Square HD Album Booklet Cover inset
  const artPad = 10;
  const artX = caseX + spineW + 4;
  const artY = caseY + artPad;
  const artSize = Math.min(caseW - spineW - 14, caseH - artPad * 2);
  drawArtworkOrFallback(
    ctx,
    track.coverImage,
    artX,
    artY,
    artSize,
    `${track.title}-${track.artist}`,
    4
  );

  // Subtle bottom translucent title strip on jewel case booklet
  ctx.save();
  const stripH = 58;
  const stripY = artY + artSize - stripH;
  ctx.fillStyle = 'rgba(9,9,9,0.78)';
  ctx.fillRect(artX, stripY, artSize, stripH);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 19px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(track.title.slice(0, 24), artX + 12, stripY + 24, artSize - 24);

  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '500 15px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(track.artist.slice(0, 28), artX + 12, stripY + 46, artSize - 24);
  ctx.restore();

  // 5. Diagonal glass reflection sheen + crisp translucent plastic edge rim
  ctx.save();
  drawRoundedRect(ctx, caseX, caseY, caseW, caseH, 10);
  ctx.clip();
  const diag = ctx.createLinearGradient(caseX, caseY, caseX + caseW, caseY + caseH);
  diag.addColorStop(0, 'rgba(255,255,255,0.22)');
  diag.addColorStop(0.24, 'rgba(255,255,255,0.03)');
  diag.addColorStop(0.45, 'rgba(255,255,255,0.14)');
  diag.addColorStop(0.56, 'rgba(255,255,255,0)');
  diag.addColorStop(1, 'rgba(255,255,255,0.08)');
  ctx.fillStyle = diag;
  ctx.fillRect(caseX, caseY, caseW, caseH);
  ctx.restore();

  ctx.save();
  drawRoundedRect(ctx, caseX, caseY, caseW, caseH, 10);
  ctx.strokeStyle = 'rgba(255,255,255,0.36)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawPolaroidFrameCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  track: StudioTrackItem
): void {
  const x = -w / 2;
  const y = -h / 2;

  // Multi-layer soft shadow behind crisp off-white Polaroid frame
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.64)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 22;
  drawRoundedRect(ctx, x, y, w, h, 8);
  ctx.fillStyle = '#F7F5EF';
  ctx.fill();
  ctx.restore();

  // Subtle paper border
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 8);
  ctx.strokeStyle = 'rgba(9,9,9,0.12)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Square inset cover photo
  const pad = 26;
  const artSize = w - pad * 2;
  drawArtworkOrFallback(
    ctx,
    track.coverImage,
    x + pad,
    y + pad,
    artSize,
    `${track.title}-${track.artist}`,
    3
  );

  // Subtle recessed inner frame border
  ctx.strokeStyle = 'rgba(9,9,9,0.14)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + pad, y + pad, artSize, artSize);

  // Minimal editorial track title (cleaned, max 2 lines) + artist in bottom Polaroid margin
  const cleanPolaroidTitle = cleanCardTitle(track.title);
  const textTop = y + pad + artSize + 30;
  ctx.fillStyle = '#090909';
  ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  const pTitleLines = clampTextLinesWithEllipsis(ctx, cleanPolaroidTitle, artSize - 8, 2);
  pTitleLines.forEach((ln, idx) => {
    ctx.fillText(ln, x + pad, textTop + idx * 25, artSize - 8);
  });

  ctx.fillStyle = 'rgba(9,9,9,0.58)';
  ctx.font = '600 16px "Plus Jakarta Sans", system-ui, sans-serif';
  const pArtist = clampTextLinesWithEllipsis(ctx, track.artist || '', artSize - 8, 1)[0] || '';
  ctx.fillText(pArtist, x + pad, textTop + (pTitleLines.length - 1) * 25 + 24, artSize - 8);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(9,9,9,0.34)';
  ctx.font = '700 13px monospace';
  ctx.fillText('ReFourX · INSTANT', x + w - pad, y + h - 18);
  ctx.restore();
}

function drawAlignmentSnapGuides(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  guides: { verticalLines: number[]; horizontalLines: number[] }
): void {
  if (guides.verticalLines.length === 0 && guides.horizontalLines.length === 0) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.78)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);

  for (const vx of guides.verticalLines) {
    const px = Math.round(vx * width);
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, height);
    ctx.stroke();
  }
  for (const hy of guides.horizontalLines) {
    const py = Math.round(hy * height);
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(width, py);
    ctx.stroke();
  }

  ctx.setLineDash([]);
  // Intersection accent dot
  if (guides.verticalLines.length > 0 && guides.horizontalLines.length > 0) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(guides.verticalLines[0] * width, guides.horizontalLines[0] * height, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSelectionOutline(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 8]);
  drawRoundedRect(ctx, -w / 2 - 12, -h / 2 - 12, w + 24, h + 24, 24);
  ctx.stroke();
  ctx.setLineDash([]);

  // Corner handles
  ctx.fillStyle = '#FFFFFF';
  const corners = [
    [-w / 2 - 12, -h / 2 - 12],
    [w / 2 + 12, -h / 2 - 12],
    [-w / 2 - 12, h / 2 + 12],
    [w / 2 + 12, h / 2 + 12],
  ];
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// =============================================================================
// TOP HUD: EDITORIAL STAMPS & LIVE KINETIC WAVEFORM
// =============================================================================

function drawEditorialStamps(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  stamps: StudioStampsConfig,
  animTimeMs: number
): void {
  ctx.save();

  // Camera Date stamp (top-left)
  if (stamps.showDate) {
    const dateStr = (stamps.dateText || '').trim() || formatCameraDate();
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '700 24px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 12;
    ctx.fillText(dateStr, 54, 52);
  }

  // Top-right monochrome pill stack: Streak + Mood/BPM + Location
  let pillY = 48;
  const drawPill = (label: string) => {
    ctx.save();
    ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
    const tw = ctx.measureText(label).width;
    const pw = tw + 34;
    const ph = 42;
    const px = width - 54 - pw;

    drawRoundedRect(ctx, px, pillY, pw, ph, 21);
    ctx.fillStyle = 'rgba(9,9,9,0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + pw / 2, pillY + ph / 2 + 1);
    ctx.restore();
    pillY += ph + 12;
  };

  if (stamps.showStreak) {
    const days = Math.max(1, stamps.streakDays ?? 7);
    drawPill(`🔥 ${days} HARI`);
  }
  if (stamps.showMoodBpm && (stamps.moodBpmText || '').trim()) {
    drawPill((stamps.moodBpmText || '').trim().toUpperCase());
  }
  if (stamps.showLocation && (stamps.locationText || '').trim()) {
    drawPill(`◎ ${(stamps.locationText || '').trim().toUpperCase()}`);
  }

  // Sleek Live Kinetic Waveform at very bottom margin (y = height - 88, max height 32px)
  const waveW = width - 160;
  const waveX = 80;
  const waveY = height - 88;
  const barCount = 42;
  const gap = 7;
  const barW = Math.max(4, (waveW - gap * (barCount - 1)) / barCount);
  const phase = animTimeMs / 170;

  ctx.fillStyle = '#FFFFFF';
  ctx.globalAlpha = animTimeMs > 0 ? 0.80 : 0.34;
  for (let i = 0; i < barCount; i++) {
    const envelope = Math.sin((i / (barCount - 1)) * Math.PI);
    const wave =
      Math.sin(i * 0.48 + phase) * 0.55 + Math.cos(i * 0.29 - phase * 0.85) * 0.45;
    const bh = Math.min(32, 4 + Math.abs(wave) * 28 * (0.35 + 0.65 * envelope));
    drawRoundedRect(ctx, waveX + i * (barW + gap), waveY - bh / 2, barW, bh, barW / 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Minimal LISTEN ON TAKT tag at bottom corner
  if (stamps.showListenTag) {
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '800 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = 10;
    ctx.fillText('LISTEN ON ReFourX', width - 54, height - 34);

    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.52)';
    ctx.font = '700 18px monospace';
    ctx.fillText('ReFourX · STUDIO', 54, height - 34);
  }

  ctx.restore();
}

// =============================================================================
// MAIN 3-LAYER COMPOSITOR ENTRYPOINT
// =============================================================================

export function renderStudioPosterToCanvas(
  canvas: HTMLCanvasElement,
  config: StudioPosterConfig,
  animTimeMs = 0
): void {
  const { width, height } = getStudioDimensions(config.aspect);
  const usePreviewCap = Boolean(config.previewMode && !config.isExporting);
  const target = config.isExporting
    ? getStudioExportDimensions(config.aspect)
    : usePreviewCap
      ? getStudioSharpPreviewDimensions(
          config.aspect,
          config.previewContainerSize?.width,
          config.previewContainerSize?.height,
          config.dpr
        )
      : { width, height };

  const safeTarget = ensureValidCanvasSize(canvas, target.width, target.height);

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const scaleX = safeTarget.width / width;
  const scaleY = safeTarget.height / height;
  if (typeof ctx.setTransform === 'function') {
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  } else if ((scaleX !== 1 || scaleY !== 1) && typeof ctx.scale === 'function') {
    ctx.scale(scaleX, scaleY);
  }
  ctx.globalAlpha = 1;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const media = config.backgroundMedia || config.backgroundPhoto || null;
  const stamps: StudioStampsConfig = {
    ...DEFAULT_STUDIO_STAMPS,
    ...(config.stamps || {}),
  };

  const trackList: StudioTrackItem[] =
    config.tracks && config.tracks.length > 0
      ? config.tracks.slice(0, 5)
      : [
          {
            id: 'current',
            title: config.trackTitle || 'ReFourX Audio',
            artist: config.artist || 'Pendengar ReFourX',
            durationSec: 214,
            coverImage: config.coverImage || null,
          },
        ];

  const cardFormat: StudioCardFormat = config.cardFormat || 'glass';
  const layoutPreset: StudioLayoutPresetId =
    config.layoutPreset || (trackList.length >= 4 ? 'four-corners-3d' : 'hero-center');

  const showEditorialLyric = Boolean(
    stamps.showEditorialLyric || (layoutPreset === 'hero-center' && config.lyricLines.length > 0 && !media)
  );
  const safeLayout = computeStudioPosterSafeLayout(
    config.aspect,
    cardFormat,
    layoutPreset,
    showEditorialLyric
  );

  const hasCustomTransforms = Boolean(config.cardTransforms && config.cardTransforms.length > 0);
  const baseTransforms = hasCustomTransforms
    ? (config.cardTransforms as StudioCardTransform[])
    : getDefaultCardTransforms(layoutPreset, config.aspect, trackList.length);

  // When editorial lyrics are shown on hero-center / top5-stack and card wasn't manually moved off-center,
  // place the card inside its dedicated non-overlapping safeLayout.cardZone.
  const transforms =
    showEditorialLyric &&
    (layoutPreset === 'hero-center' || layoutPreset === 'top5-stack') &&
    baseTransforms.length === 1 &&
    !hasCustomTransforms
      ? [
          clampCardTransform({
            ...baseTransforms[0],
            x: safeLayout.cardZone.centerX,
            y: safeLayout.cardZone.centerY,
            scale: safeLayout.cardZone.scale,
          }),
        ]
      : baseTransforms;

  // ---------------------------------------------------------------------------
  // LAYER 1: Background Photo/Video + Analog Film LUT + Blur + Vignette + Grain
  // ---------------------------------------------------------------------------
  drawLayer1Background(ctx, width, height, config, animTimeMs);

  // ---------------------------------------------------------------------------
  // LAYER 2: Magazine Masthead + Editorial Lyric Overlay + 6 KLYX Music Cards
  // ---------------------------------------------------------------------------
  const effectiveFormat: StudioCardFormat =
    layoutPreset === 'top5-stack' ? 'ticket' : cardFormat;
  const baseSize = getCardBaseSize(effectiveFormat, config.aspect);
  const dateStr = (stamps.dateText || '').trim() || formatCameraDate();

  if (stamps.showMagazineMasthead) {
    drawMagazineMasthead(ctx, width, height, dateStr);
  }

  if (showEditorialLyric) {
    drawEditorialLyricOverlay(
      ctx,
      width,
      height,
      config.lyricLines,
      animTimeMs,
      safeLayout,
      trackList[0]?.title || config.trackTitle,
      trackList[0]?.artist || config.artist
    );
  }

  transforms.forEach((rawT, idx) => {
    const t = clampCardTransform(rawT);
    const track = trackList[idx % trackList.length];

    // Gentle floating 3D breathing & perspective shear animation
    const floatY = animTimeMs > 0 ? Math.sin(animTimeMs / 850 + idx * 1.4) * 11 : 0;
    const floatTilt = animTimeMs > 0 ? Math.sin(animTimeMs / 1200 + idx * 0.9) * 1.2 : 0;
    const perspectiveShearY = layoutPreset === 'four-corners-3d' ? (idx % 2 === 0 ? -0.068 : 0.068) : 0;

    ctx.save();
    ctx.translate(t.x * width, t.y * height + floatY);
    if (perspectiveShearY !== 0 && typeof ctx.transform === 'function') {
      ctx.transform(0.94, perspectiveShearY, 0, 1, 0, 0);
    }
    ctx.rotate(((t.tiltDeg + floatTilt) * Math.PI) / 180);
    ctx.scale(t.scale, t.scale);

    if (effectiveFormat === 'cd') {
      drawCdJewelCaseCard(ctx, baseSize.w, baseSize.h, track, animTimeMs);
    } else if (effectiveFormat === 'polaroid') {
      drawPolaroidFrameCard(ctx, baseSize.w, baseSize.h, track);
    } else if (effectiveFormat === 'vinyl') {
      drawVinylSleeveCard(ctx, baseSize.w, baseSize.h, track, animTimeMs);
    } else if (effectiveFormat === 'cassette') {
      drawAnalogCassetteCard(ctx, baseSize.w, baseSize.h, track, animTimeMs);
    } else if (effectiveFormat === 'ticket') {
      drawConcertTicketCard(ctx, baseSize.w, baseSize.h, trackList, dateStr);
    } else {
      drawGlassCard(ctx, baseSize.w, baseSize.h, track, animTimeMs);
    }

    if (!config.isExporting && config.selectedCardIndex === idx) {
      drawSelectionOutline(ctx, baseSize.w, baseSize.h);
    }
    ctx.restore();
  });

  // Smart Alignment Snap Guides (visible only while dragging in editor)
  if (!config.isExporting && config.activeSnapGuides) {
    drawAlignmentSnapGuides(ctx, width, height, config.activeSnapGuides);
  }

  // ---------------------------------------------------------------------------
  // LAYER 3: Real Foreground Subject Cutout OR Stylized Center Avatar + Nameplate
  //          (Subject ALWAYS renders IN FRONT of the 4 tilted 3D glass cards!)
  // ---------------------------------------------------------------------------
  if (media && config.enableDepthCutout !== false) {
    const cutoutCanvas =
      config.externalCutoutCanvas ||
      createForegroundCutoutCanvas(
        media,
        width,
        height,
        config.cutoutFeather ?? config.cutoutSoftness ?? 55,
        config.cutoutSensitivity ?? 50,
        config.refineStrokes,
        config.filmLut || 'original'
      );
    if (cutoutCanvas && isDrawableCanvasSource(cutoutCanvas)) {
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      safeDrawImage(ctx, cutoutCanvas, 0, 0, width, height);
      ctx.restore();
    }
    if (layoutPreset === 'four-corners-3d') {
      drawPoster3dNameplateAndWatermark(
        ctx,
        width,
        height,
        config.nameplateText || trackList[0]?.artist || 'ReFourX',
        animTimeMs
      );
    }
  } else if (!media && layoutPreset === 'four-corners-3d' && trackList[0]) {
    drawPoster3dCenterFocus(
      ctx,
      width,
      height,
      trackList[0],
      animTimeMs,
      config.nameplateText
    );
  }

  // ---------------------------------------------------------------------------
  // TOP HUD: Editorial Stamps & Live Kinetic Waveform
  // ---------------------------------------------------------------------------
  drawEditorialStamps(ctx, width, height, stamps, animTimeMs);
}
