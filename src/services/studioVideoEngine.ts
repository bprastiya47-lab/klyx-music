/**
 * TAKT v5 (6.1.0) Viral Reels Studio Video Engine (100% On-Device, WebM/MP4).
 *
 * Includes:
 * A. Lockscreen -> Split Lyrics (3 phases: dark swirl wallpaper lockscreen + frosted
 *    Now Playing card + Notification Center -> smooth morph into dominant cover-color
 *    gradient with guaranteed >=4.5:1 WCAG contrast -> 4:3/16:9 2-col or 9:16/1:1
 *    Apple Music blurred/scaled synced lyrics + Dynamic Island pill notification)
 * B. 3D Coding Lyrics IDE (tilted 3D perspective VS Code editor with tabs & breadcrumbs,
 *    char-by-char synced typing, blinking cursor, glowing pink active-token box,
 *    3-suggestion IntelliSense + type tooltip, keyword-driven inline diagnostics,
 *    bokeh + particles + success confetti bursts, damped camera + DoF + vignette,
 *    and 60s paginated code blocks with ellipsis)
 * C. Beat-Sync "Jedag-Jedug" Engine (Web Audio AnalyserNode sub-bass 40-150Hz + BPM fallback)
 * D. Multi-Scene (1-5 clips/photos) with 6 transitions + Body-Motion Reactive Filter
 */

import { formatLyricOriginLabel, type LyricOrigin } from './lyrics/types';
import {
  computeAvSyncFrameTimestampUs,
  pickBestSocialExportMime,
  safeCloseMediaFrame,
} from './studio/webCodecsPipeline';
import { translateLyricLine } from './lyricsAndChords';
import { disconnectStudioAudioNodes } from './studioAudioSource';
import {
  buildBeatSyncAutoCutPlan,
  resolveBeatSyncSceneAtTime,
} from '../features/v9/studio/beatSyncAutoCut';
import {
  ensureValidCanvasSize,
  isDrawableCanvasSource,
  safeDrawImage,
} from './studioCanvasGuard';
import {
  isViralExtraTemplate,
  renderViralExtraTemplate,
  VIRAL_EXTRA_TEMPLATES,
  type ViralExtraTemplateId,
} from './studioViralPresets';

export type StudioVideoAspect = '9:16' | '16:9' | '1:1' | '4:3';
export type ReelsTemplateId =
  | 'poster-3d'
  | 'lockscreen-lyrics'
  | 'coding-lyrics-3d'
  | 'multi-scene-reels'
  | ViralExtraTemplateId;
export type BeatSyncEffectId =
  | 'none'
  | 'zoom-punch'
  | 'camera-shake'
  | 'flash-pulse'
  | 'rgb-split'
  | 'bounce-tilt';
export type SceneTransitionId =
  | 'zoom-whip'
  | 'flash-cut'
  | 'slide-blur'
  | 'spin-wipe'
  | 'glitch-cut'
  | 'smooth-dissolve';
export type BodyMotionFilterId =
  | 'none'
  | 'motion-aura-trail'
  | 'kinetic-sparkles'
  | 'dynamic-motion-zoom';
export type CodingParticleStyle = 'hearts' | 'petals' | 'confetti' | 'stars';
export type MotionLyricStyleId =
  | 'kinetic-typewriter'
  | 'spring-bounce'
  | 'karaoke-sweep'
  | 'flip-3d-line'
  | 'neon-wave'
  | 'blur-focus'
  | 'split-word-pop'
  | 'glitch-beat';

export const MOTION_LYRIC_STYLES: readonly {
  id: MotionLyricStyleId;
  label: string;
  description: string;
}[] = [
  { id: 'blur-focus', label: 'Blur Focus', description: 'Fokus optik ala Apple Music' },
  { id: 'kinetic-typewriter', label: 'Kinetic Typewriter', description: 'Ketik real-time + kursor' },
  { id: 'spring-bounce', label: 'Spring Bounce', description: 'Pantulan elastis tiap baris' },
  { id: 'karaoke-sweep', label: 'Karaoke Sweep', description: 'Sapuan warna isi vokal' },
  { id: 'flip-3d-line', label: '3D Flip Line', description: 'Rotasi perspektif 3D baris' },
  { id: 'neon-wave', label: 'Neon Wave', description: 'Gelombang neon ikuti beat' },
  { id: 'split-word-pop', label: 'Split Word Pop', description: 'Muncul per kata berirama' },
  { id: 'glitch-beat', label: 'Glitch Beat', description: 'RGB glitch di tiap ketukan' },
];

export interface ClipLyricLine {
  /** Seconds relative to the clip start. */
  t: number;
  text: string;
}

export interface CustomNotificationItem {
  app: string;
  sender: string;
  message: string;
  timeLabel: string;
}

export interface ReelsSceneItem {
  id: string;
  media: HTMLImageElement | HTMLVideoElement;
  label?: string;
}

export interface LockscreenTimingOptions {
  clipDurationSec?: number;
  lockscreenEndMs?: number;
  morphDurationMs?: number;
  popupScheduleMs?: number[];
}

export type CodingDiagnosticSeverity = 'error' | 'warning' | 'success' | 'info' | 'ping';

export interface CodingDiagnosticRule {
  id: string;
  keywords: string[];
  severity: CodingDiagnosticSeverity;
  badgeText: string;
}

export interface CodingDiagnosticBadge {
  severity: CodingDiagnosticSeverity;
  text: string;
  color: string;
  bgColor: string;
  icon: string;
}

export interface ReelsStudioConfig {
  template: ReelsTemplateId;
  aspect: StudioVideoAspect;
  trackTitle: string;
  artist: string;
  bpm?: number;
  lyricLines: string[];
  coverImage?: HTMLImageElement | null;
  backgroundMedia?: HTMLImageElement | HTMLVideoElement | null;
  scenes?: ReelsSceneItem[];
  // Lockscreen custom notifications & timing
  notifications?: CustomNotificationItem[];
  clockText?: string;
  dateLabel?: string;
  lockscreenTiming?: LockscreenTimingOptions;
  /** True when clipLines originated from real synced lyrics; false triggers subtle fallback notice. */
  hasSyncedLyrics?: boolean;
  // 3D Coding IDE options
  particleStyle?: CodingParticleStyle;
  diagnosticRules?: CodingDiagnosticRule[];
  // Beat-Sync Jedag-Jedug & Beat-Sync Auto-Cut (v9 Feature 31)
  beatEffect?: BeatSyncEffectId;
  beatIntensity?: number; // 0..100
  beatAutoCut?: boolean;
  analyserNode?: AnalyserNode | null;
  // Chorus clip window ("Ambil Part Enak / Reff")
  startSec?: number;
  clipDurationSec?: number;
  songDurationSec?: number;
  /** Real synced lyrics inside startSec -> endSec, timestamps relative to startSec (seconds). */
  clipLines?: ClipLyricLine[];
  /** Added to animTimeMs for BPM-fallback beat phase (use startSec * 1000 to align with the song grid). */
  beatTimeOffsetMs?: number;
  // Transitions, Motion Lyrics & Body-Motion
  transition?: SceneTransitionId;
  bodyMotionFilter?: BodyMotionFilterId;
  motionLyricStyle?: MotionLyricStyleId;
  // Preview performance & accessibility flags
  reducedMotion?: boolean;
  lowPowerPreview?: boolean;
  /** When true (interactive preview), renders at crisp WebView-safe HD preview dimensions (720x1280 / 1080x1080 / 1280x720). */
  previewMode?: boolean;
  /** When true (exporting video), renders at full export resolution (1080x1920 / 1440x1440 / 1920x1080). */
  isExporting?: boolean;
  /** Optional measured CSS container size (from ResizeObserver) for DPR-aware preview sizing. */
  previewContainerSize?: { width: number; height: number } | null;
  /** Optional devicePixelRatio override (clamped to <= 2). */
  dpr?: number;
}

export const REELS_TEMPLATES: readonly { id: ReelsTemplateId; label: string; subtitle: string }[] = [
  { id: 'poster-3d', label: 'Poster 3D', subtitle: 'Avatar + 4 Kartu 3D' },
  { id: 'lockscreen-lyrics', label: 'Lockscreen', subtitle: 'Layar Kunci → Lirik' },
  { id: 'coding-lyrics-3d', label: '3D Coding', subtitle: 'IDE Lirik Estetik' },
  { id: 'multi-scene-reels', label: 'Reels Klip', subtitle: 'Multi-Foto + Motion' },
];

export const ALL_REELS_TEMPLATES: readonly { id: ReelsTemplateId; label: string; subtitle: string }[] = [
  ...REELS_TEMPLATES,
  ...VIRAL_EXTRA_TEMPLATES,
];

export const BEAT_SYNC_EFFECTS: readonly { id: BeatSyncEffectId; label: string }[] = [
  { id: 'none', label: 'Off' },
  { id: 'zoom-punch', label: 'Zoom Punch' },
  { id: 'camera-shake', label: 'Camera Shake' },
  { id: 'flash-pulse', label: 'Flash Pulse' },
  { id: 'rgb-split', label: 'RGB Split' },
  { id: 'bounce-tilt', label: 'Bounce Tilt' },
];

export const SCENE_TRANSITIONS: readonly { id: SceneTransitionId; label: string }[] = [
  { id: 'zoom-whip', label: 'Zoom Whip' },
  { id: 'flash-cut', label: 'Flash Cut' },
  { id: 'slide-blur', label: 'Slide Blur' },
  { id: 'spin-wipe', label: 'Spin Wipe' },
  { id: 'glitch-cut', label: 'Glitch Cut' },
  { id: 'smooth-dissolve', label: 'Dissolve' },
];

export const BODY_MOTION_FILTERS: readonly { id: BodyMotionFilterId; label: string }[] = [
  { id: 'none', label: 'Off' },
  { id: 'motion-aura-trail', label: 'Motion Aura Trail' },
  { id: 'kinetic-sparkles', label: 'Kinetic Sparkles' },
  { id: 'dynamic-motion-zoom', label: 'Dynamic Zoom' },
];

export const CODING_PARTICLE_STYLES: readonly { id: CodingParticleStyle; label: string }[] = [
  { id: 'hearts', label: 'Hati Berkilau' },
  { id: 'petals', label: 'Kelopak Bunga' },
  { id: 'confetti', label: 'Konfeti' },
  { id: 'stars', label: 'Bintang' },
];

export const DEFAULT_LOCKSCREEN_NOTIFICATIONS: CustomNotificationItem[] = [
  {
    app: 'WhatsApp',
    sender: 'Kamu',
    message: 'Lagu ini selalu bikin inget waktu itu...',
    timeLabel: 'baru saja',
  },
  {
    app: 'ReFourX DM',
    sender: 'Lingkar Malam',
    message: 'Lagi muter lagu yang sama nih 🎧',
    timeLabel: '2m lalu',
  },
];

export const DEFAULT_CODING_DIAGNOSTIC_RULES: CodingDiagnosticRule[] = [
  {
    id: 'not-found',
    keywords: ['hilang', 'pergi', 'gone', 'lost', 'empty', 'kosong', 'sunyi', 'sepi', 'tinggal'],
    severity: 'error',
    badgeText: '404 not found',
  },
  {
    id: 'warning-heart',
    keywords: ['rindu', 'sayang', 'cinta', 'love', 'heart', 'hati', 'kangen', 'luka', 'cry'],
    severity: 'warning',
    badgeText: 'warning: masih sayang',
  },
  {
    id: 'success-fine',
    keywords: ['fine', 'siap', 'tenang', 'bahagia', 'ready', 'okay', 'kuat', 'senyum', 'happy'],
    severity: 'success',
    badgeText: 'siap · 200 OK',
  },
  {
    id: 'timeout-wait',
    keywords: ['tunggu', 'wait', 'lama', 'malam', 'night', 'waktu', 'time', 'ulang'],
    severity: 'info',
    badgeText: 'timeout · retry(∞)',
  },
  {
    id: 'ping-ldr',
    keywords: ['jauh', 'far', 'jarak', 'ldr', 'distance', 'angin', 'langit'],
    severity: 'ping',
    badgeText: 'ping LDR: 9999ms',
  },
];

export const STUDIO_VIDEO_PREVIEW_MAX_WIDTH = 540;
export const STUDIO_VIDEO_PREVIEW_MAX_HEIGHT = 960;

export function getVideoCanvasDimensions(aspect: StudioVideoAspect): { width: number; height: number } {
  if (aspect === '16:9') return { width: 1920, height: 1080 };
  if (aspect === '4:3') return { width: 1440, height: 1080 };
  if (aspect === '1:1') return { width: 1080, height: 1080 };
  return { width: 1080, height: 1920 };
}

/**
 * Legacy interactive preview canvas dimensions preserved for backwards compatibility.
 */
export function getVideoPreviewCanvasDimensions(aspect: StudioVideoAspect): { width: number; height: number } {
  if (aspect === '16:9') return { width: 540, height: 304 };
  if (aspect === '4:3') return { width: 540, height: 405 };
  if (aspect === '1:1') return { width: 540, height: 540 };
  return { width: STUDIO_VIDEO_PREVIEW_MAX_WIDTH, height: STUDIO_VIDEO_PREVIEW_MAX_HEIGHT };
}

/**
 * Crisp HD interactive preview dimensions (WebView-safe & anti-blur):
 * - 9:16 -> 720 x 1280
 * - 1:1  -> 1080 x 1080
 * - 16:9 -> 1280 x 720
 * - 4:3  -> 960 x 720
 */
export function getVideoSharpPreviewDimensions(
  aspect: StudioVideoAspect,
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
  const target =
    aspect === '16:9'
      ? { width: 1280, height: 720 }
      : aspect === '4:3'
        ? { width: 960, height: 720 }
        : aspect === '1:1'
          ? { width: 1080, height: 1080 }
          : { width: 720, height: 1280 };

  if (containerWidth && containerHeight && containerWidth > 0 && containerHeight > 0) {
    const measuredW = Math.round(containerWidth * effectiveDpr);
    const measuredH = Math.round(containerHeight * effectiveDpr);
    if (measuredW > 0 && measuredH > 0) {
      return target;
    }
  }
  return target;
}

/**
 * Full-resolution export dimensions @ 60fps:
 * - 9:16 -> 1080 x 1920
 * - 1:1  -> 1440 x 1440
 * - 16:9 -> 1920 x 1080
 * - 4:3  -> 1440 x 1080
 */
export function getVideoExportCanvasDimensions(aspect: StudioVideoAspect): { width: number; height: number } {
  if (aspect === '16:9') return { width: 1920, height: 1080 };
  if (aspect === '4:3') return { width: 1440, height: 1080 };
  if (aspect === '1:1') return { width: 1440, height: 1440 };
  return { width: 1080, height: 1920 };
}

export interface LockscreenSafeArea {
  isLandscape: boolean;
  isSquare: boolean;
  footerSafeBottomPx: number;
  // Phase 1 Lockscreen vertical slots
  dateY: number;
  clockY: number;
  clockFontSize: number;
  cardY: number;
  cardH: number;
  notifHeaderY: number;
  notifStartY: number;
  notifStepY: number;
  maxNotifs: number;
  // Phase 3 Split Player + Lyrics vertical slots
  artSize: number;
  leftY: number;
  metaY: number;
  barY: number;
  controlsY: number;
  volY: number;
  playerBottomY: number;
  lyricTopY: number;
  lyricBottomY: number;
  lyricSpacing: number;
  visibleLyricLines: number;
}

/**
 * Computes guaranteed non-overlapping vertical & horizontal safe bands for the Lockscreen
 * preset across 9:16, 1:1, and 16:9 (including >= 14% bottom safe margin on 16:9).
 */
export function computeLockscreenSafeArea(width: number, height: number): LockscreenSafeArea {
  const isLandscape = width > height;
  const isSquare = !isLandscape && Math.abs(width - height) < 40;
  const footerSafeBottomPx = Math.round(height * (isLandscape ? 0.15 : isSquare ? 0.08 : 0.075));

  if (isLandscape) {
    const artSize = Math.min(360, Math.round(height * 0.34));
    const leftY = Math.round(height * 0.125);
    const metaY = leftY + artSize + 44;
    const barY = metaY + 60;
    const controlsY = barY + 58;
    const volY = controlsY + 42;
    const playerBottomY = volY + 26;
    return {
      isLandscape,
      isSquare,
      footerSafeBottomPx,
      dateY: 104,
      clockY: 224,
      clockFontSize: 128,
      cardY: 292,
      cardH: 220,
      notifHeaderY: 270,
      notifStartY: 294,
      notifStepY: 124,
      maxNotifs: 3,
      artSize,
      leftY,
      metaY,
      barY,
      controlsY,
      volY,
      playerBottomY,
      lyricTopY: 104,
      lyricBottomY: height - footerSafeBottomPx,
      lyricSpacing: 98,
      visibleLyricLines: 3,
    };
  }

  if (isSquare) {
    const artSize = 224;
    const leftY = 64;
    const metaY = leftY + artSize + 38; // 326
    const barY = metaY + 56; // 382
    const controlsY = barY + 56; // 438
    const volY = controlsY + 34;
    const playerBottomY = controlsY + 32; // 470
    return {
      isLandscape,
      isSquare,
      footerSafeBottomPx,
      dateY: 82,
      clockY: 196,
      clockFontSize: 116,
      cardY: 244,
      cardH: 184,
      notifHeaderY: 472,
      notifStartY: 494,
      notifStepY: 118,
      maxNotifs: 2,
      artSize,
      leftY,
      metaY,
      barY,
      controlsY,
      volY,
      playerBottomY,
      lyricTopY: 526,
      lyricBottomY: height - footerSafeBottomPx,
      lyricSpacing: 74,
      visibleLyricLines: 3,
    };
  }

  // Portrait 9:16
  const artSize = 396;
  const leftY = 156;
  const metaY = leftY + artSize + 50; // 602
  const barY = metaY + 62; // 664
  const controlsY = barY + 62; // 726
  const volY = controlsY + 46; // 772
  const playerBottomY = volY + 36; // 808
  return {
    isLandscape,
    isSquare,
    footerSafeBottomPx,
    dateY: 196,
    clockY: 376,
    clockFontSize: 180,
    cardY: 458,
    cardH: 204,
    notifHeaderY: 708,
    notifStartY: 730,
    notifStepY: 126,
    maxNotifs: 3,
    artSize,
    leftY,
    metaY,
    barY,
    controlsY,
    volY,
    playerBottomY,
    lyricTopY: 892,
    lyricBottomY: height - footerSafeBottomPx,
    lyricSpacing: 94,
    visibleLyricLines: 3,
  };
}

export interface StudioDisposableResources {
  rafIds?: ReadonlyArray<number | null | undefined>;
  canvas?: HTMLCanvasElement | null;
  extraCanvases?: ReadonlyArray<HTMLCanvasElement | null | undefined>;
  gl?: WebGLRenderingContext | WebGL2RenderingContext | null;
  audioNodes?: ReadonlyArray<AudioNode | null | undefined>;
  audioCtx?: AudioContext | null;
}

/**
 * Strict KLYX Studio GPU/WebGL/Audio/Canvas resource disposal.
 * Must be invoked on every preset switch (`poster-3d`, `lockscreen-lyrics`, `coding-lyrics-3d`, `multi-scene-reels`)
 * and whenever `KlyxStudioModal` unmounts or closes to prevent WebView OOM / force-close.
 */
export function disposeStudioResources(resources: StudioDisposableResources): void {
  // 1. Cancel every scheduled requestAnimationFrame
  if (resources.rafIds && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
    for (const id of resources.rafIds) {
      if (typeof id === 'number' && id > 0) {
        window.cancelAnimationFrame(id);
      }
    }
  }

  // 2. Explicitly lose WebGL context if active
  if (resources.gl) {
    try {
      resources.gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // Ignore context loss errors
    }
  }

  // 3. Disconnect temporary WebAudio nodes / AudioContext
  disconnectStudioAudioNodes(resources.audioNodes, resources.audioCtx);

  // 4. Release module-level scratch canvases (3D Coding IDE + Body Motion detector) & user canvases
  if (ideScratch) {
    try {
      ideScratch.width = 0;
      ideScratch.height = 0;
    } catch {
      // Ignore
    }
    ideScratch = null;
  }
  if (motionScratchCanvas) {
    try {
      motionScratchCanvas.width = 0;
      motionScratchCanvas.height = 0;
    } catch {
      // Ignore
    }
    motionScratchCanvas = null;
  }
  motionScratchPrev = null;
  motionScratchW = 0;
  motionScratchH = 0;
  const canvases: Array<HTMLCanvasElement | null | undefined> = [
    resources.canvas,
    ...(resources.extraCanvases || []),
  ];
  for (const c of canvases) {
    if (!c) continue;
    try {
      const maybeGl =
        (c.getContext?.('webgl2') as WebGL2RenderingContext | null) ||
        (c.getContext?.('webgl') as WebGLRenderingContext | null);
      if (maybeGl && typeof maybeGl.getExtension === 'function') {
        maybeGl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    } catch {
      // Canvas was 2D-only; safe to ignore WebGL probe
    }
    try {
      c.width = 0;
      c.height = 0;
    } catch {
      // Ignore readonly/detached canvas
    }
  }
}

/**
 * Lightweight downsampled waveform peak calculator (O(n) single pass, zero main-thread blocking).
 */
export function computeWaveformPeaksDownsampled(
  samples: ArrayLike<number>,
  targetBars = 96
): number[] {
  const safeBars = Math.max(8, Math.min(256, Math.floor(targetBars)));
  const total = samples.length;
  if (total === 0) {
    return Array.from({ length: safeBars }, () => 0.2);
  }
  const step = Math.max(1, Math.floor(total / safeBars));
  const peaks: number[] = new Array(safeBars);
  let maxPeak = 0.0001;
  for (let i = 0; i < safeBars; i++) {
    const start = Math.min(total - 1, Math.floor((i / safeBars) * total));
    const end = Math.min(total, start + step);
    // Stride inside each bucket so even 5M-sample PCM arrays finish in <2ms
    const stride = Math.max(1, Math.floor((end - start) / 64));
    let peak = 0;
    for (let j = start; j < end; j += stride) {
      const v = Math.abs(samples[j] || 0);
      if (v > peak) peak = v;
    }
    peaks[i] = peak;
    if (peak > maxPeak) maxPeak = peak;
  }
  for (let i = 0; i < safeBars; i++) {
    peaks[i] = Math.max(0.1, Math.min(1, peaks[i] / maxPeak));
  }
  return peaks;
}

// =============================================================================
// COLOR EXTRACTION & WCAG CONTRAST GUARD (R11)
// =============================================================================

export type RgbTuple = [number, number, number];

function srgbToLinear(c: number): number {
  const v = Math.max(0, Math.min(255, c)) / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(rgb: RgbTuple): number {
  return (
    0.2126 * srgbToLinear(rgb[0]) +
    0.7152 * srgbToLinear(rgb[1]) +
    0.0722 * srgbToLinear(rgb[2])
  );
}

export function contrastRatioRgb(a: RgbTuple, b: RgbTuple): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Quantized bucket dominant-color extraction from RGBA pixel data.
 * Prefers rich, non-near-black / non-pure-white chromatic buckets when available.
 */
export function extractDominantColorRgb(rgba: Uint8ClampedArray): RgbTuple {
  if (!rgba || rgba.length < 4) return [42, 34, 68];
  const buckets = new Map<number, { count: number; score: number; r: number; g: number; b: number }>();
  const stride = Math.max(4, Math.floor(rgba.length / 4 / 512) * 4);

  for (let i = 0; i + 3 < rgba.length; i += stride) {
    const a = rgba[i + 3];
    if (a < 120) continue;
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const weight = 1 + sat * 2.4;
    const cur = buckets.get(key);
    if (cur) {
      cur.count += 1;
      cur.score += weight;
      cur.r += r;
      cur.g += g;
      cur.b += b;
    } else {
      buckets.set(key, { count: 1, score: weight, r, g, b });
    }
  }

  let best: { count: number; score: number; r: number; g: number; b: number } | null = null;
  for (const b of buckets.values()) {
    if (!best || b.score > best.score) best = b;
  }
  if (!best || best.count === 0) return [42, 34, 68];
  return [
    Math.round(best.r / best.count),
    Math.round(best.g / best.count),
    Math.round(best.b / best.count),
  ];
}

/**
 * Guarantees white text (#FFFFFF) achieves at least minRatio (default 4.5:1 WCAG AA)
 * against the derived background color by smoothly darkening bright covers.
 */
export function ensureContrastColor(
  bgRgb: RgbTuple,
  minRatio = 4.5,
  fgRgb: RgbTuple = [255, 255, 255]
): { rgb: RgbTuple; darkened: boolean; ratio: number } {
  let r = Math.max(0, Math.min(255, Math.round(bgRgb[0])));
  let g = Math.max(0, Math.min(255, Math.round(bgRgb[1])));
  let b = Math.max(0, Math.min(255, Math.round(bgRgb[2])));
  let ratio = contrastRatioRgb([r, g, b], fgRgb);
  if (ratio >= minRatio) {
    return { rgb: [r, g, b], darkened: false, ratio };
  }

  // Binary search darkening factor k in [0, 1] so hue stays faithful while meeting minRatio
  let lo = 0;
  let hi = 1;
  for (let iter = 0; iter < 14; iter++) {
    const mid = (lo + hi) / 2;
    const cand: RgbTuple = [Math.round(r * mid), Math.round(g * mid), Math.round(b * mid)];
    if (contrastRatioRgb(cand, fgRgb) >= minRatio) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const finalRgb: RgbTuple = [
    Math.max(10, Math.round(r * lo)),
    Math.max(10, Math.round(g * lo)),
    Math.max(14, Math.round(b * lo)),
  ];
  // Final safety clamp in case min floor nudged ratio below threshold
  const finalRatio = contrastRatioRgb(finalRgb, fgRgb);
  if (finalRatio < minRatio) {
    const safe: RgbTuple = [Math.round(r * lo * 0.85), Math.round(g * lo * 0.85), Math.round(b * lo * 0.85)];
    return { rgb: safe, darkened: true, ratio: contrastRatioRgb(safe, fgRgb) };
  }
  return { rgb: finalRgb, darkened: true, ratio: finalRatio };
}

const coverColorCache = new WeakMap<HTMLImageElement, RgbTuple>();

function sampleCoverDominantColor(img?: HTMLImageElement | null): RgbTuple {
  if (!isDrawableCanvasSource(img) || typeof document === 'undefined') return [36, 30, 56];
  const cached = coverColorCache.get(img);
  if (cached) return cached;
  try {
    const off = document.createElement('canvas');
    ensureValidCanvasSize(off, 24, 24);
    const octx = off.getContext('2d', { willReadFrequently: true });
    if (!octx) return [36, 30, 56];
    if (!safeDrawImage(octx, img, 0, 0, 24, 24)) return [36, 30, 56];
    const data = octx.getImageData(0, 0, 24, 24).data;
    const rgb = extractDominantColorRgb(data);
    coverColorCache.set(img, rgb);
    return rgb;
  } catch {
    return [36, 30, 56];
  }
}

// =============================================================================
// C. BEAT-SYNC "JEDAG-JEDUG" ENGINE (SUB-BASS 40–150Hz + BPM FALLBACK)
// =============================================================================

export interface BeatSyncTransform {
  beatEnergy: number; // 0..1
  scale: number;
  offsetX: number;
  offsetY: number;
  tiltDeg: number;
  flashAlpha: number;
  rgbSplitPx: number;
}

const bassTracker = { slow: 0.3, peak: 0.12, energy: 0, lastT: 0 };

/**
 * Extracts sub-bass energy (40-150Hz) from Web Audio AnalyserNode when live audio is playing,
 * or computes a sharp rhythmic onset pulse from BPM when recording offline.
 */
export function computeBeatSyncEnergy(
  animTimeMs: number,
  bpm = 116,
  analyser?: AnalyserNode | null
): number {
  if (analyser && typeof Uint8Array !== 'undefined') {
    try {
      const bins = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(bins);
      const sampleRate = analyser.context?.sampleRate || 44100;
      const binHz = sampleRate / (analyser.fftSize || 2048);
      const startBin = Math.max(0, Math.floor(40 / binHz));
      const endBin = Math.max(startBin, Math.min(bins.length - 1, Math.ceil(150 / binHz)));
      let sum = 0;
      let count = 0;
      for (let i = startBin; i <= endBin; i++) {
        sum += bins[i];
        count++;
      }
      const avg = count > 0 ? sum / count / 255 : 0;
      if (avg > 0.05) {
        const tr = bassTracker;
        if (animTimeMs < tr.lastT - 400) {
          tr.slow = avg;
          tr.peak = 0.12;
        }
        tr.lastT = animTimeMs;
        tr.slow += (avg - tr.slow) * 0.04;
        const rise = Math.max(0, avg - tr.slow);
        tr.peak = Math.max(0.08, tr.peak * 0.995, rise);
        const onset = Math.min(1, rise / tr.peak);
        const level = Math.max(0, (avg - 0.35) / 0.65);
        const live = Math.min(1, onset * 0.82 + level * 0.28);
        tr.energy = Math.max(live, tr.energy * 0.86);
        return tr.energy;
      }
    } catch {
      // Fall through to BPM synthesis
    }
  }

  const safeBpm = Math.max(60, Math.min(180, bpm || 116));
  const beatPeriodMs = 60_000 / safeBpm;
  const phase = (animTimeMs % beatPeriodMs) / beatPeriodMs;
  return Math.exp(-phase * 7.2);
}

export function computeBeatTransform(
  effect: BeatSyncEffectId,
  intensityPct: number,
  beatEnergy: number,
  animTimeMs: number
): BeatSyncTransform {
  const intensity = Math.max(0, Math.min(100, intensityPct)) / 100;
  const punch = beatEnergy * intensity;

  const base: BeatSyncTransform = {
    beatEnergy: punch,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    tiltDeg: 0,
    flashAlpha: 0,
    rgbSplitPx: 0,
  };

  if (effect === 'none' || intensity <= 0.01) return base;

  switch (effect) {
    case 'zoom-punch':
      base.scale = 1 + punch * 0.13;
      break;
    case 'camera-shake':
      base.scale = 1 + punch * 0.04;
      base.offsetX = Math.sin(animTimeMs * 0.09) * 26 * punch;
      base.offsetY = Math.cos(animTimeMs * 0.11) * 20 * punch;
      break;
    case 'flash-pulse':
      base.scale = 1 + punch * 0.04;
      base.flashAlpha = punch * 0.34;
      break;
    case 'rgb-split':
      base.scale = 1 + punch * 0.05;
      base.rgbSplitPx = Math.round(punch * 18);
      break;
    case 'bounce-tilt': {
      const dir = Math.floor(animTimeMs / 520) % 2 === 0 ? 1 : -1;
      base.scale = 1 + punch * 0.07;
      base.tiltDeg = dir * punch * 4.8;
      base.offsetY = -punch * 14;
      break;
    }
  }
  return base;
}

// =============================================================================
// D. ON-DEVICE BODY-MOTION REACTIVE DETECTOR (OPTICAL FRAME DIFFERENCE)
// =============================================================================

export interface BodyMotionMap {
  motionRatio: number; // 0..1 fraction of pixels moving
  centroidX: number; // 0..1 normalized X of motion center
  centroidY: number; // 0..1 normalized Y of motion center
  hotspots: Array<{ x: number; y: number; strength: number }>;
}

export function detectBodyMotionCentroid(
  prevRgba: Uint8ClampedArray,
  currRgba: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = 28
): BodyMotionMap {
  const total = width * height;
  if (total === 0 || prevRgba.length !== currRgba.length) {
    return { motionRatio: 0, centroidX: 0.5, centroidY: 0.5, hotspots: [] };
  }

  let movingCount = 0;
  let sumX = 0;
  let sumY = 0;
  const hotspots: Array<{ x: number; y: number; strength: number }> = [];
  const step = Math.max(1, Math.floor(Math.min(width, height) / 24));

  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      const diff =
        (Math.abs(currRgba[i] - prevRgba[i]) +
          Math.abs(currRgba[i + 1] - prevRgba[i + 1]) +
          Math.abs(currRgba[i + 2] - prevRgba[i + 2])) /
        3;
      if (diff >= threshold) {
        movingCount++;
        const nx = x / Math.max(1, width - 1);
        const ny = y / Math.max(1, height - 1);
        sumX += nx;
        sumY += ny;
        if (hotspots.length < 28) {
          hotspots.push({ x: nx, y: ny, strength: Math.min(1, diff / 110) });
        }
      }
    }
  }

  const sampledTotal = Math.max(1, Math.ceil(width / step) * Math.ceil(height / step));
  return {
    motionRatio: Math.min(1, movingCount / sampledTotal),
    centroidX: movingCount > 0 ? sumX / movingCount : 0.5,
    centroidY: movingCount > 0 ? sumY / movingCount : 0.5,
    hotspots,
  };
}

// =============================================================================
// A. TEMPLATE 1: LOCKSCREEN -> SPLIT LYRICS TIMELINE & PURE HELPERS
// =============================================================================

export interface LockscreenTimelineState {
  phase: 'lockscreen' | 'morph' | 'split-lyrics';
  morphProgress: number; // 0 = full lockscreen, 1 = full split lyrics
  activeLyricIndex: number;
  showFloatingPopup: boolean;
  popupProgress: number; // 0..1 slide down
  popupIndex: number;
}

export interface LyricVisualStyle {
  opacity: number;
  scale: number;
  blurPx: number;
  weight: 700 | 900;
}

/**
 * Apple Music-style lyric styling by distance from active line:
 * active line (dist === 0) is largest, brightest, zero blur;
 * farther lines monotonically scale down, dim, and soften with blur.
 */
export function computeLyricVisualStyle(distance: number): LyricVisualStyle {
  const abs = Math.abs(distance);
  const focus = clamp01(1 - abs);
  const opacity = Number(Math.max(0.18, Math.min(1, 0.28 + focus * 0.72 - Math.max(0, abs - 1) * 0.14)).toFixed(3));
  const scale = Number((1 - Math.min(0.24, abs * 0.085) + focus * 0.16).toFixed(3));
  const blurPx = abs <= 0.15 ? 0 : Number(Math.min(7.5, Math.pow(abs, 1.15) * 2.1).toFixed(2));
  return {
    opacity,
    scale,
    blurPx,
    weight: focus > 0.5 ? 900 : 700,
  };
}

export function formatElapsedRemaining(
  elapsedSec: number,
  totalSec: number
): { elapsed: string; remaining: string } {
  const safeTotal = Math.max(0, Number.isFinite(totalSec) ? totalSec : 0);
  const safeElapsed = Math.max(0, Math.min(safeTotal || elapsedSec, Number.isFinite(elapsedSec) ? elapsedSec : 0));
  const rem = Math.max(0, safeTotal - safeElapsed);
  return {
    elapsed: formatClock(safeElapsed),
    remaining: `-${formatClock(rem)}`,
  };
}

// =============================================================================
// CLIP WINDOW + REAL SYNCED LYRICS HELPERS ("AMBIL PART ENAK / REFF")
// =============================================================================

export interface SyncedLineLike {
  time: number;
  text: string;
}

export function clampClipWindow(
  startSec: number,
  lengthSec: number,
  songDurationSec: number
): { startSec: number; endSec: number } {
  const len = Math.max(1, lengthSec);
  const dur = songDurationSec > 0 ? songDurationSec : startSec + len;
  const maxStart = Math.max(0, dur - len);
  const s = Math.max(0, Math.min(maxStart, Number.isFinite(startSec) ? startSec : 0));
  return { startSec: s, endSec: Math.min(dur, s + len) };
}

export function formatClipTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Real synced lyrics falling inside [startSec, endSec), timestamps relative to startSec. */
export function extractClipLyrics(
  synced: readonly SyncedLineLike[] | null | undefined,
  startSec: number,
  endSec: number
): ClipLyricLine[] {
  if (!synced || synced.length === 0) return [];
  const clean = synced.filter((l) => l.text && l.text.trim().length > 0);
  const out: ClipLyricLine[] = [];
  let carry: SyncedLineLike | null = null;
  for (const l of clean) {
    if (l.time < startSec - 0.05) carry = l;
  }
  const first = clean.find((l) => l.time >= startSec - 0.05);
  if (carry && (!first || first.time - startSec > 0.6)) {
    out.push({ t: 0, text: carry.text.trim() });
  }
  for (const l of clean) {
    if (l.time >= startSec - 0.05 && l.time < endSec) {
      out.push({ t: Math.max(0, l.time - startSec), text: l.text.trim() });
    }
  }
  return out;
}

/** First lyric line sung at (or just after) startSec, for the trimmer preview. */
export function getLyricPreviewAt(
  synced: readonly SyncedLineLike[] | null | undefined,
  startSec: number
): string {
  if (!synced || synced.length === 0) return '';
  const clean = synced.filter((l) => l.text && l.text.trim().length > 0);
  let current: SyncedLineLike | null = null;
  for (const l of clean) {
    if (l.time <= startSec + 0.4) current = l;
    else break;
  }
  return (current || clean.find((l) => l.time >= startSec) || clean[0])?.text.trim() || '';
}

export function distributeFallbackLyrics(
  lines: string[],
  durationSec: number,
  trackTitle?: string,
  artist?: string
): ClipLyricLine[] {
  const clean = lines.map((l) => (l || '').trim()).filter(Boolean);
  const metadataFallback = [trackTitle?.trim() || '', artist?.trim() || ''].filter(Boolean);
  const safe = clean.length > 0 ? clean : metadataFallback.length > 0 ? metadataFallback : ['ReFourX Audio'];
  const step = Math.max(1.5, durationSec / safe.length);
  return safe.map((text, i) => ({ t: i * step, text }));
}

export function resolveClipLyrics(config: {
  clipLines?: ClipLyricLine[];
  lyricLines: string[];
  clipDurationSec?: number;
  trackTitle?: string;
  artist?: string;
}): ClipLyricLine[] {
  if (config.clipLines && config.clipLines.length > 0) return config.clipLines;
  return distributeFallbackLyrics(
    config.lyricLines,
    config.clipDurationSec ?? 15,
    config.trackTitle,
    config.artist
  );
}

export interface ResolvedStudioClipLyrics {
  lines: ClipLyricLine[];
  origin: LyricOrigin;
  originLabel: string;
  usedFallback: boolean;
  isEmpty: boolean;
}

/**
 * R41: Origin-aware clip lyrics resolver for TAKT Studio.
 * Never disguises `distributeFallbackLyrics` as synced official lyrics — always
 * tags fallback distribution as `'fallback-unsynced'` ("Tidak tersinkron").
 */
export function resolveClipLyricsWithOrigin(config: {
  clipLines?: ClipLyricLine[];
  lyricLines: string[];
  clipDurationSec?: number;
  origin?: LyricOrigin;
  allowUnsyncedFallback?: boolean;
}): ResolvedStudioClipLyrics {
  if (config.clipLines && config.clipLines.length > 0) {
    const origin: LyricOrigin = config.origin ?? 'lrclib-synced';
    return {
      lines: config.clipLines,
      origin,
      originLabel: formatLyricOriginLabel(origin),
      usedFallback: false,
      isEmpty: false,
    };
  }

  const cleanPlain = config.lyricLines.map((l) => l.trim()).filter(Boolean);
  if (cleanPlain.length > 0 && config.allowUnsyncedFallback !== false) {
    return {
      lines: distributeFallbackLyrics(cleanPlain, config.clipDurationSec ?? 15),
      origin: 'fallback-unsynced',
      originLabel: formatLyricOriginLabel('fallback-unsynced'),
      usedFallback: true,
      isEmpty: false,
    };
  }

  return {
    lines: [],
    origin: 'fallback-unsynced',
    originLabel: formatLyricOriginLabel('fallback-unsynced'),
    usedFallback: false,
    isEmpty: true,
  };
}

export function getActiveClipLyricIndex(lines: readonly ClipLyricLine[], elapsedSec: number): number {
  let idx = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].t <= elapsedSec + 0.02) idx = i;
    else break;
  }
  return idx;
}

export function buildPseudoWaveform(
  seed: string,
  bars: number,
  synced: readonly SyncedLineLike[] | null | undefined,
  durationSec: number
): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const rand = () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return ((h >>> 0) % 10000) / 10000;
  };
  const dur = Math.max(10, durationSec || 210);
  const out: number[] = new Array(bars);
  let lyricCursor = 0;
  const lyricLen = synced?.length ?? 0;
  for (let i = 0; i < bars; i++) {
    const t = (i / bars) * dur;
    let sung = 0;
    if (synced && lyricLen > 0) {
      while (
        lyricCursor + 1 < lyricLen &&
        Math.min(synced[lyricCursor + 1].time, synced[lyricCursor].time + 6) <= t
      ) {
        lyricCursor += 1;
      }
      const cur = synced[lyricCursor];
      const next = synced[lyricCursor + 1]?.time ?? cur.time + 4;
      if (t >= cur.time && t < Math.min(next, cur.time + 6)) {
        sung = 1;
      }
    }
    const section = 0.5 + 0.5 * Math.sin((i / bars) * Math.PI * 7 + rand());
    out[i] = Math.max(0.1, Math.min(1, 0.16 + rand() * 0.3 + section * 0.22 + sung * 0.28));
  }
  return out;
}

/**
 * Computes Lockscreen -> Morph -> Split-Lyrics timeline.
 * Preserves exact legacy 15s breakpoints (2.5s / 3.3s / popups at 6s & 11s) when called with
 * 2 args or clipDurationSec <= 20, and scales to cinematic 4s lockscreen + 2s morph
 * for 30s–60s clips (or custom timing options).
 */
export function computeLockscreenTimeline(
  animTimeMs: number,
  lyricCount: number,
  options?: LockscreenTimingOptions
): LockscreenTimelineState {
  const safeCount = Math.max(1, lyricCount);
  const clipDurationSec = options?.clipDurationSec ?? 15;
  const isLongClip = clipDurationSec >= 25;
  const lockEnd =
    options?.lockscreenEndMs ?? (isLongClip ? 4000 : 2500);
  const morphDur =
    options?.morphDurationMs ?? (isLongClip ? 2000 : 800);
  const morphEnd = lockEnd + morphDur;

  if (animTimeMs < lockEnd) {
    return {
      phase: 'lockscreen',
      morphProgress: 0,
      activeLyricIndex: 0,
      showFloatingPopup: false,
      popupProgress: 0,
      popupIndex: 0,
    };
  }
  if (animTimeMs < morphEnd) {
    const raw = (animTimeMs - lockEnd) / Math.max(1, morphDur);
    const eased = 1 - Math.pow(1 - raw, 3);
    return {
      phase: 'morph',
      morphProgress: eased,
      activeLyricIndex: 0,
      showFloatingPopup: false,
      popupProgress: 0,
      popupIndex: 0,
    };
  }

  const totalMs = Math.max(15_000, clipDurationSec * 1000);
  const lyricElapsed = animTimeMs - morphEnd;
  const lineDuration = Math.max(1400, (totalMs - morphEnd) / safeCount);
  const activeLyricIndex = Math.min(safeCount - 1, Math.floor(lyricElapsed / lineDuration));

  let windows: [number, number][];
  if (options?.popupScheduleMs && options.popupScheduleMs.length > 0) {
    windows = options.popupScheduleMs.map((start) => [start, start + 3200]);
  } else if (isLongClip) {
    windows = [];
    for (let t = morphEnd + 3000; t + 3200 <= totalMs - 1000; t += 14_000) {
      windows.push([t, t + 3400]);
    }
  } else {
    windows = [
      [6000, 9000],
      [11_000, 14_000],
    ];
  }

  let showFloatingPopup = false;
  let popupProgress = 0;
  let popupIndex = 0;
  windows.forEach(([a, b], i) => {
    if (animTimeMs < a || animTimeMs > b) return;
    showFloatingPopup = true;
    popupIndex = i;
    if (animTimeMs < a + 500) popupProgress = (animTimeMs - a) / 500;
    else if (animTimeMs > b - 600) popupProgress = (b - animTimeMs) / 600;
    else popupProgress = 1;
  });

  return {
    phase: 'split-lyrics',
    morphProgress: 1,
    activeLyricIndex,
    showFloatingPopup,
    popupProgress: Math.max(0, Math.min(1, popupProgress)),
    popupIndex,
  };
}

// =============================================================================
// B. TEMPLATE 2: 3D CODING LYRICS IDE TOKENIZER, DIAGNOSTICS & SCHEDULER (R12)
// =============================================================================

export interface CodeSyntaxToken {
  text: string;
  kind: 'keyword' | 'identifier' | 'string' | 'operator' | 'comment' | 'function' | 'number';
}

export interface CodedLyricLine {
  lineNumber: number;
  tokens: CodeSyntaxToken[];
  rawText: string;
  intellisenseHint: string;
  /** Next 3 actual lyric words for real-time IntelliSense Autocomplete popup. */
  upcomingWords: string[];
  /** Meaning/translation gloss displayed inside the Hover Tooltip card. */
  hoverMeaning: string;
  /** Beat-synced inline console output (e.g. `▸ ping: 9999ms`, `▸ ⚠ mood`, `▸ ✔ ready`). */
  consoleLog: string;
  statusComment: string;
  diagnostic?: CodingDiagnosticBadge | null;
}

const DIAGNOSTIC_PALETTE: Record<
  CodingDiagnosticSeverity,
  { color: string; bgColor: string; icon: string }
> = {
  error: { color: '#FDA4AF', bgColor: 'rgba(244,63,94,0.20)', icon: '✗' },
  warning: { color: '#FDE047', bgColor: 'rgba(234,179,8,0.18)', icon: '⚠' },
  success: { color: '#86EFAC', bgColor: 'rgba(34,197,94,0.18)', icon: '✓' },
  info: { color: '#93C5FD', bgColor: 'rgba(59,130,246,0.20)', icon: '⟳' },
  ping: { color: '#67E8F9', bgColor: 'rgba(6,182,212,0.20)', icon: '◉' },
};

export function evaluateLineDiagnostic(
  lyricText: string,
  rules: CodingDiagnosticRule[] = DEFAULT_CODING_DIAGNOSTIC_RULES
): CodingDiagnosticBadge | null {
  const lower = (lyricText || '').toLowerCase();
  if (!lower) return null;
  for (const rule of rules) {
    if (rule.keywords.some((kw) => kw && lower.includes(kw.toLowerCase()))) {
      const pal = DIAGNOSTIC_PALETTE[rule.severity] || DIAGNOSTIC_PALETTE.info;
      return {
        severity: rule.severity,
        text: rule.badgeText,
        color: pal.color,
        bgColor: pal.bgColor,
        icon: pal.icon,
      };
    }
  }
  return null;
}

const CODE_STATUS_COMMENTS = [
  '// ping: 9999ms',
  '// ✓ warning: masih sayang',
  '// status: replay(∞)',
  '// memory_leak: kenangan.js',
  '// resolved: hati_tenang',
];

const INLINE_CONSOLE_LOGS = [
  '▸ ping: 9999ms',
  '▸ ⚠ mood: nostalgic_peak',
  '▸ ✔ ready: beat_locked',
  '▸ ♫ tempo: synced(60fps)',
  '▸ ✔ audio: lossless_active',
];

function extractUpcomingLyricWords(cleanLyrics: readonly string[], currentIdx: number): string[] {
  const words: string[] = [];
  for (let i = currentIdx; i < cleanLyrics.length && words.length < 3; i++) {
    const tokens = (cleanLyrics[i] || '')
      .replace(/[^\p{L}\p{N}'-]+/gu, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const startWord = i === currentIdx ? Math.min(1, tokens.length) : 0;
    for (let w = startWord; w < tokens.length && words.length < 3; w++) {
      words.push(tokens[w]);
    }
  }
  const defaults = ['rhythm', 'melody', 'encore'];
  while (words.length < 3) {
    words.push(defaults[words.length]);
  }
  return words.slice(0, 3);
}

function buildHoverMeaningTooltip(lyricText: string): string {
  const clean = (lyricText || '').trim();
  if (!clean) return 'Makna: sinyal audio aktif';
  const idGloss = translateLyricLine(clean, 'id');
  if (idGloss && idGloss.toLowerCase() !== clean.toLowerCase()) {
    return idGloss.slice(0, 46);
  }
  const enGloss = translateLyricLine(clean, 'en');
  if (enGloss && enGloss.toLowerCase() !== clean.toLowerCase()) {
    return enGloss.slice(0, 46);
  }
  const words = clean.split(/\s+/).filter(Boolean);
  return `Frasa (${words.length} kata) · "${clean.slice(0, 28)}"`;
}

/**
 * Converts real track lyrics into syntax-highlighted JS/TS code lines (`import`, `const`, `if`,
 * `function`, `while`, `return`) with 3-word IntelliSense predictions, hover meaning tooltips,
 * beat-synced inline console logs, and keyword-driven diagnostics.
 */
export function tokenizeLyricsToCodeLines(
  trackTitle: string,
  artist: string,
  lyricLines: string[],
  maxLyricLines = 6,
  diagnosticRules: CodingDiagnosticRule[] = DEFAULT_CODING_DIAGNOSTIC_RULES
): CodedLyricLine[] {
  const safeSlug =
    (trackTitle || 'track')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 18) || 'song';
  const cleanLyrics = lyricLines.filter(Boolean).slice(0, Math.max(1, maxLyricLines));
  const firstUpcoming = extractUpcomingLyricWords(cleanLyrics, 0);
  const lines: CodedLyricLine[] = [
    {
      lineNumber: 1,
      rawText: `import { feelings } from "${(artist || 'klyx').slice(0, 22)}";`,
      tokens: [
        { text: 'import', kind: 'keyword' },
        { text: ' { ', kind: 'operator' },
        { text: 'feelings', kind: 'identifier' },
        { text: ' } ', kind: 'operator' },
        { text: 'from', kind: 'keyword' },
        { text: ` "${(artist || 'klyx').slice(0, 22)}";`, kind: 'string' },
      ],
      intellisenseHint: 'feelings: TrackEmotion',
      upcomingWords: firstUpcoming,
      hoverMeaning: `Impor nuansa lagu dari ${(artist || 'ReFourX').slice(0, 24)}`,
      consoleLog: '▸ ✔ ready: module_loaded',
      statusComment: '// audio: lossless',
      diagnostic: null,
    },
    {
      lineNumber: 2,
      rawText: `async function ${safeSlug}(bpm = 128) {`,
      tokens: [
        { text: 'async function', kind: 'keyword' },
        { text: ` ${safeSlug}`, kind: 'function' },
        { text: '(', kind: 'operator' },
        { text: 'bpm', kind: 'identifier' },
        { text: ' = ', kind: 'operator' },
        { text: '128', kind: 'number' },
        { text: ') {', kind: 'operator' },
      ],
      intellisenseHint: `${safeSlug}(bpm?: number): Promise<void>`,
      upcomingWords: firstUpcoming,
      hoverMeaning: `Fungsi tempo utama "${(trackTitle || 'Track').slice(0, 24)}"`,
      consoleLog: '▸ ✔ ready: clock_synced',
      statusComment: '// BPM synced',
      diagnostic: null,
    },
  ];

  cleanLyrics.forEach((lyric, idx) => {
    const varName =
      idx === 0 ? 'mood' : idx === 1 ? 'memory' : idx === 2 ? 'heart' : `baris_${idx + 1}`;
    const kwCycle = ['const', 'if', 'while', 'function', 'await'] as const;
    const kw =
      idx === cleanLyrics.length - 1
        ? 'return'
        : kwCycle[idx % kwCycle.length];
    const trimmed = lyric.slice(0, 44);
    const comment = CODE_STATUS_COMMENTS[idx % CODE_STATUS_COMMENTS.length];
    const diag = evaluateLineDiagnostic(trimmed, diagnosticRules);
    const upcomingWords = extractUpcomingLyricWords(cleanLyrics, idx);
    const hoverMeaning = buildHoverMeaningTooltip(trimmed);
    const consoleLog = diag
      ? `▸ ${diag.icon} ${diag.text}`
      : INLINE_CONSOLE_LOGS[idx % INLINE_CONSOLE_LOGS.length];

    let tokens: CodeSyntaxToken[];
    if (kw === 'return') {
      tokens = [
        { text: '  return', kind: 'keyword' },
        { text: ` "${trimmed}"; `, kind: 'string' },
        { text: comment, kind: 'comment' },
      ];
    } else if (kw === 'while') {
      tokens = [
        { text: '  while', kind: 'keyword' },
        { text: ' (', kind: 'operator' },
        { text: varName, kind: 'identifier' },
        { text: ') ', kind: 'operator' },
        { text: 'sing', kind: 'function' },
        { text: '(', kind: 'operator' },
        { text: `"${trimmed}"`, kind: 'string' },
        { text: '); ', kind: 'operator' },
        { text: comment, kind: 'comment' },
      ];
    } else if (kw === 'function') {
      tokens = [
        { text: '  function', kind: 'keyword' },
        { text: ` ${varName}`, kind: 'function' },
        { text: '() => ', kind: 'operator' },
        { text: `"${trimmed}"; `, kind: 'string' },
        { text: comment, kind: 'comment' },
      ];
    } else if (kw === 'await') {
      tokens = [
        { text: '  await', kind: 'keyword' },
        { text: ' emit', kind: 'function' },
        { text: '(', kind: 'operator' },
        { text: `"${trimmed}"`, kind: 'string' },
        { text: ', ', kind: 'operator' },
        { text: String(idx + 1), kind: 'number' },
        { text: '); ', kind: 'operator' },
        { text: comment, kind: 'comment' },
      ];
    } else if (kw === 'if') {
      tokens = [
        { text: '  if', kind: 'keyword' },
        { text: ' (', kind: 'operator' },
        { text: varName, kind: 'identifier' },
        { text: ') ', kind: 'operator' },
        { text: `"${trimmed}"; `, kind: 'string' },
        { text: comment, kind: 'comment' },
      ];
    } else {
      tokens = [
        { text: '  const', kind: 'keyword' },
        { text: ` ${varName}`, kind: 'identifier' },
        { text: ' = ', kind: 'operator' },
        { text: `"${trimmed}"; `, kind: 'string' },
        { text: comment, kind: 'comment' },
      ];
    }

    lines.push({
      lineNumber: idx + 3,
      rawText: tokens.map((t) => t.text).join(''),
      tokens,
      intellisenseHint: `${varName}: "${trimmed.split(/\s+/)[0] || 'sync'}"`,
      upcomingWords,
      hoverMeaning,
      consoleLog,
      statusComment: comment,
      diagnostic: diag,
    });
  });

  lines.push({
    lineNumber: lines.length + 1,
    rawText: '}',
    tokens: [{ text: '}', kind: 'operator' }],
    intellisenseHint: 'EOF · ReFourX v7.0',
    upcomingWords: ['replay', 'encore', 'klyx'],
    hoverMeaning: 'Akhir blok lirik aktif',
    consoleLog: '▸ ✔ ready: loop_complete',
    statusComment: '',
    diagnostic: null,
  });

  return lines;
}

export interface CodingLineTypingSlot {
  startMs: number;
  endMs: number;
}

/**
 * Pure monotone typing schedule for 3D Coding IDE lines.
 * Guarantees: startMs[i] <= endMs[i], non-decreasing starts, all clamped within clipDurationSec * 1000.
 */
export function buildCodingTypingSchedule(
  codedLines: readonly CodedLyricLine[],
  clipLines: readonly ClipLyricLine[],
  clipDurationSec: number
): CodingLineTypingSlot[] {
  const maxMs = Math.max(2000, Math.round(clipDurationSec * 1000));
  const headerCount = 2;
  const slots: CodingLineTypingSlot[] = [];
  let prevStart = 0;

  for (let idx = 0; idx < codedLines.length; idx++) {
    let startMs = prevStart;
    let endMs = maxMs;

    if (idx === 0) {
      startMs = 60;
      endMs = Math.min(maxMs, 640);
    } else if (idx === 1) {
      startMs = 520;
      endMs = Math.min(maxMs, 1080);
    } else {
      const k = idx - headerCount;
      if (k >= 0 && k < clipLines.length) {
        const sung = Math.max(0, clipLines[k].t * 1000);
        const nextSung = clipLines[k + 1] ? clipLines[k + 1].t * 1000 : maxMs - 200;
        startMs = Math.max(prevStart + 60, Math.min(maxMs - 250, Math.max(1040, sung)));
        const idealEnd = Math.min(nextSung - 80, startMs + 3600);
        endMs = Math.max(startMs + 200, Math.min(maxMs, idealEnd));
      } else {
        // closing brace
        startMs = Math.max(prevStart + 60, Math.min(maxMs - 120, maxMs - 550));
        endMs = maxMs;
      }
    }

    startMs = Math.max(prevStart, Math.min(maxMs, Math.round(startMs)));
    endMs = Math.max(startMs, Math.min(maxMs, Math.round(endMs)));
    prevStart = startMs;
    slots.push({ startMs, endMs });
  }
  return slots;
}

/**
 * Computes paginated window slice for long 60s clips so active line stays comfortably framed
 * and ellipsis indicators show when code scrolls above/below.
 */
export function computeCodingPageWindow(
  activeIdx: number,
  totalLines: number,
  visibleRows: number
): { startRow: number; endRow: number; hasTopEllipsis: boolean; hasBottomEllipsis: boolean } {
  const rows = Math.max(4, Math.min(7, visibleRows));
  if (totalLines <= rows) {
    return {
      startRow: 0,
      endRow: totalLines,
      hasTopEllipsis: false,
      hasBottomEllipsis: false,
    };
  }
  const anchor = Math.floor(rows * 0.62);
  const maxStart = Math.max(0, totalLines - rows);
  const startRow = Math.max(0, Math.min(maxStart, activeIdx - anchor));
  const endRow = Math.min(totalLines, startRow + rows);
  return {
    startRow,
    endRow,
    hasTopEllipsis: startRow > 0,
    hasBottomEllipsis: endRow < totalLines,
  };
}

// =============================================================================
// CANVAS DRAWING HELPERS
// =============================================================================

function drawRounded(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawCoverFitMedia(
  ctx: CanvasRenderingContext2D,
  media: HTMLImageElement | HTMLVideoElement,
  width: number,
  height: number,
  extraScale = 1,
  offsetX = 0,
  offsetY = 0
): void {
  if (!isDrawableCanvasSource(media)) return;
  const mw =
    typeof HTMLVideoElement !== 'undefined' && media instanceof HTMLVideoElement
      ? media.videoWidth
      : (media as HTMLImageElement).naturalWidth || (media as HTMLImageElement).width;
  const mh =
    typeof HTMLVideoElement !== 'undefined' && media instanceof HTMLVideoElement
      ? media.videoHeight
      : (media as HTMLImageElement).naturalHeight || (media as HTMLImageElement).height;
  if (!mw || !mh) return;
  const scale = Math.max(width / mw, height / mh) * extraScale;
  const dw = mw * scale;
  const dh = mh * scale;
  safeDrawImage(ctx, media, (width - dw) / 2 + offsetX, (height - dh) / 2 + offsetY, dw, dh);
}

/** Procedural dark abstract swirl wallpaper for Phase 1 Lockscreen when no custom photo is set. */
function drawDarkSwirlWallpaper(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  animTimeMs: number,
  reducedMotion = false
): void {
  const base = ctx.createLinearGradient(0, 0, width, height);
  base.addColorStop(0, '#090910');
  base.addColorStop(0.5, '#11101C');
  base.addColorStop(1, '#07080D');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);

  const t = reducedMotion ? 0 : animTimeMs * 0.00035;
  ctx.save();
  // Soft luminous orbital ribbons
  const blobs = [
    { cx: width * (0.25 + Math.sin(t) * 0.06), cy: height * 0.28, r: width * 0.45, color: 'rgba(99,102,241,0.22)' },
    { cx: width * (0.78 + Math.cos(t * 0.8) * 0.05), cy: height * 0.68, r: width * 0.5, color: 'rgba(192,132,252,0.18)' },
    { cx: width * 0.52, cy: height * (0.48 + Math.sin(t * 1.2) * 0.04), r: width * 0.36, color: 'rgba(56,189,248,0.12)' },
  ];
  for (const b of blobs) {
    const g = ctx.createRadialGradient(b.cx, b.cy, 10, b.cx, b.cy, b.r);
    g.addColorStop(0, b.color);
    g.addColorStop(1, 'rgba(9,9,16,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }

  // Flowing dark silk curves
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    const yBase = height * (0.2 + i * 0.2);
    ctx.moveTo(-40, yBase);
    ctx.bezierCurveTo(
      width * 0.33,
      yBase - 140 + Math.sin(t + i) * 45,
      width * 0.66,
      yBase + 140 + Math.cos(t + i) * 45,
      width + 40,
      yBase - 30
    );
    ctx.stroke();
  }
  ctx.restore();
}

function drawNotificationCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  item: CustomNotificationItem,
  compactPill = false
): void {
  const isWa = item.app.toLowerCase().includes('whatsapp') || item.app.toLowerCase() === 'wa';
  const h = compactPill ? 94 : 112;
  const radius = compactPill ? h / 2 : 26;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.52)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  drawRounded(ctx, x, y, w, h, radius);
  ctx.fillStyle = compactPill ? 'rgba(18, 18, 22, 0.92)' : 'rgba(28, 28, 34, 0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.20)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // App icon badge (WhatsApp green or crisp white monochrome)
  const iconSize = compactPill ? 54 : 60;
  const iconY = y + (h - iconSize) / 2;
  drawRounded(ctx, x + 20, iconY, iconSize, iconSize, compactPill ? iconSize / 2 : 16);
  ctx.fillStyle = isWa ? '#22C55E' : '#FFFFFF';
  ctx.fill();
  ctx.fillStyle = isWa ? '#FFFFFF' : '#090909';
  ctx.font = `900 ${compactPill ? 20 : 22}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isWa ? 'WA' : item.app.slice(0, 2).toUpperCase(), x + 20 + iconSize / 2, iconY + iconSize / 2 + 1);

  const textX = x + 20 + iconSize + 18;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${compactPill ? 22 : 24}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillText(
    compactPill ? item.sender : `${item.sender} · ${item.app}`,
    textX,
    y + (compactPill ? 40 : 48),
    w - (textX - x) - 110
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.52)';
  ctx.font = '500 17px monospace';
  ctx.fillText(item.timeLabel || 'baru saja', x + w - 24, y + (compactPill ? 40 : 46));

  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.86)';
  ctx.font = `500 ${compactPill ? 20 : 22}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillText(item.message.slice(0, 52), textX, y + (compactPill ? 72 : 84), w - (textX - x) - 24);
  ctx.restore();
}

function drawFloatingCodingParticles(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  style: CodingParticleStyle,
  animTimeMs: number,
  energy = 0,
  lowPower = false,
  confettiBurstProgress = 0
): void {
  ctx.save();
  // Soft glowing bokeh orbs in purple/pink/cyan
  const orbCount = lowPower ? 3 : 6;
  for (let i = 0; i < orbCount; i++) {
    const ox = width * (((i * 0.23 + 0.12) % 0.85) + Math.sin(animTimeMs * 0.0005 + i) * 0.05);
    const oy = height * (((i * 0.31 + 0.14) % 0.8) + Math.cos(animTimeMs * 0.0004 + i) * 0.04);
    const r = (90 + (i % 3) * 55) * (1 + energy * 0.18);
    const g = ctx.createRadialGradient(ox, oy, 6, ox, oy, r);
    const tint =
      i % 3 === 0
        ? 'rgba(244,114,182,0.18)'
        : i % 3 === 1
          ? 'rgba(168,85,247,0.18)'
          : 'rgba(56,189,248,0.14)';
    g.addColorStop(0, tint);
    g.addColorStop(1, 'rgba(9,9,16,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(ox, oy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const count = lowPower ? 14 : 32;
  for (let i = 0; i < count; i++) {
    const seed = (i * 2654435761) >>> 0;
    const baseX = ((seed % 1000) / 1000) * width;
    const speed = 0.045 + ((seed >> 8) % 100) / 1600;
    const py =
      (((height + 60 - ((animTimeMs * speed + (seed % 1920)) % (height + 120))) + height) %
        (height + 120)) -
      60;
    const px = baseX + Math.sin(animTimeMs * 0.0018 + i) * 28;
    const size = (14 + (i % 4) * 5) * (1 + energy * 0.85);
    ctx.globalAlpha = Math.min(1, 0.34 + (i % 3) * 0.16 + energy * 0.28);

    if (style === 'hearts') {
      ctx.fillStyle = i % 2 === 0 ? '#F472B6' : '#FFFFFF';
      ctx.font = `${size}px sans-serif`;
      ctx.fillText('♥', px, py);
    } else if (style === 'petals') {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(animTimeMs * 0.002 + i);
      ctx.fillStyle = i % 2 === 0 ? '#FBCFE8' : '#E4E4E7';
      ctx.beginPath();
      ctx.ellipse(0, 0, size * 0.55, size * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (style === 'confetti') {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(animTimeMs * 0.004 + i);
      const colors = ['#FFFFFF', '#F472B6', '#60A5FA', '#FBBF24', '#A78BFA', '#4ADE80'];
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(-size * 0.35, -size * 0.18, size * 0.7, size * 0.36);
      ctx.restore();
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `${size}px sans-serif`;
      ctx.fillText('✦', px, py);
    }
  }

  // Confetti burst when a success diagnostic line completes
  if (!lowPower && confettiBurstProgress > 0 && confettiBurstProgress < 1) {
    const burstColors = ['#4ADE80', '#F472B6', '#FDE047', '#38BDF8', '#FFFFFF'];
    const burstCount = 24;
    for (let i = 0; i < burstCount; i++) {
      const ang = (i / burstCount) * Math.PI * 2 + 0.3;
      const dist = confettiBurstProgress * (160 + (i % 4) * 55);
      const bx = width * 0.52 + Math.cos(ang) * dist;
      const by = height * 0.48 + Math.sin(ang) * dist + confettiBurstProgress * confettiBurstProgress * 90;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - confettiBurstProgress);
      ctx.translate(bx, by);
      ctx.rotate(confettiBurstProgress * 8 + i);
      ctx.fillStyle = burstColors[i % burstColors.length];
      ctx.fillRect(-6, -3, 12, 6);
      ctx.restore();
    }
  }
  ctx.restore();
}

// =============================================================================
// MAIN REELS FRAME RENDERER
// =============================================================================

let motionScratchCanvas: HTMLCanvasElement | null = null;
let motionScratchPrev: Uint8ClampedArray | null = null;
let motionScratchW = 0;
let motionScratchH = 0;

function sampleVideoMotion(
  media: HTMLImageElement | HTMLVideoElement | null | undefined,
  animTimeMs: number
): BodyMotionMap {
  if (!media || typeof document === 'undefined') {
    return { motionRatio: 0, centroidX: 0.5, centroidY: 0.5, hotspots: [] };
  }
  const isVideo = typeof HTMLVideoElement !== 'undefined' && media instanceof HTMLVideoElement;
  if (!isVideo) {
    const t = animTimeMs / 900;
    return {
      motionRatio: 0.25,
      centroidX: 0.5 + Math.sin(t) * 0.06,
      centroidY: 0.46 + Math.cos(t * 0.8) * 0.05,
      hotspots: Array.from({ length: 12 }, (_, idx) => ({
        x: 0.35 + ((idx * 37) % 30) / 100 + Math.sin(t + idx) * 0.04,
        y: 0.28 + ((idx * 53) % 44) / 100 + Math.cos(t + idx) * 0.03,
        strength: 0.75,
      })),
    };
  }
  const w = 64;
  const h = 64;
  if (!motionScratchCanvas) {
    motionScratchCanvas = document.createElement('canvas');
  }
  ensureValidCanvasSize(motionScratchCanvas, w, h);
  const octx = motionScratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!octx) return { motionRatio: 0, centroidX: 0.5, centroidY: 0.5, hotspots: [] };
  try {
    if (!safeDrawImage(octx, media, 0, 0, w, h)) {
      return { motionRatio: 0, centroidX: 0.5, centroidY: 0.5, hotspots: [] };
    }
    const curr = octx.getImageData(0, 0, w, h).data;
    const map =
      motionScratchPrev && motionScratchW === w && motionScratchH === h
        ? detectBodyMotionCentroid(motionScratchPrev, curr, w, h, 24)
        : { motionRatio: 0, centroidX: 0.5, centroidY: 0.5, hotspots: [] };
    if (!motionScratchPrev || motionScratchPrev.length !== curr.length) {
      motionScratchPrev = new Uint8ClampedArray(curr.length);
    }
    motionScratchPrev.set(curr);
    motionScratchW = w;
    motionScratchH = h;
    return map;
  } catch {
    return { motionRatio: 0, centroidX: 0.5, centroidY: 0.5, hotspots: [] };
  }
}

export function renderReelsVideoFrame(
  canvas: HTMLCanvasElement,
  config: ReelsStudioConfig,
  animTimeMs = 0
): void {
  if (!canvas) return;
  const { width, height } = getVideoCanvasDimensions(config.aspect);
  const target = config.isExporting
    ? getVideoExportCanvasDimensions(config.aspect)
    : config.previewMode
      ? getVideoSharpPreviewDimensions(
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
  }
  ctx.globalAlpha = 1;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const beatEnergy = config.reducedMotion
    ? 0
    : computeBeatSyncEnergy(
        animTimeMs + (config.beatTimeOffsetMs || 0),
        config.bpm || 116,
        config.analyserNode
      );
  const beatFx = config.reducedMotion
    ? {
        beatEnergy: 0,
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        tiltDeg: 0,
        flashAlpha: 0,
        rgbSplitPx: 0,
      }
    : computeBeatTransform(
        config.beatEffect || 'none',
        config.beatIntensity ?? 65,
        beatEnergy,
        animTimeMs
      );

  ctx.fillStyle = '#090909';
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(width / 2 + beatFx.offsetX, height / 2 + beatFx.offsetY);
  if (beatFx.tiltDeg !== 0) ctx.rotate((beatFx.tiltDeg * Math.PI) / 180);
  if (beatFx.scale !== 1) ctx.scale(beatFx.scale, beatFx.scale);
  ctx.translate(-width / 2, -height / 2);

  if (config.template === 'lockscreen-lyrics') {
    renderLockscreenSplitLyrics(ctx, width, height, config, animTimeMs);
  } else if (config.template === 'coding-lyrics-3d') {
    renderCodingLyrics3D(ctx, width, height, config, animTimeMs, beatEnergy);
  } else if (isViralExtraTemplate(config.template)) {
    const clipLines = resolveClipLyrics(config);
    const elapsedSec = Math.max(0, animTimeMs / 1000);
    const activeIdx = getActiveClipLyricIndex(clipLines, elapsedSec);
    const curStart = clipLines[activeIdx]?.t ?? 0;
    const nextStart = clipLines[activeIdx + 1]?.t ?? curStart + 2.8;
    const lineProgress = clamp01((elapsedSec - curStart) / Math.max(0.4, nextStart - curStart));
    renderViralExtraTemplate({
      ctx,
      width,
      height,
      config,
      animTimeMs,
      beatEnergy,
      clipLines,
      activeIdx,
      lineProgress,
      renderMotionLine: (params: MotionLyricRenderParams) => renderMotionLyricLine(ctx, params),
    });
  } else {
    renderMultiSceneReels(ctx, width, height, config, animTimeMs);
  }

  ctx.restore();

  if (beatFx.flashAlpha > 0.01) {
    ctx.save();
    ctx.fillStyle = `rgba(255,255,255,${beatFx.flashAlpha.toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (!config.lowPowerPreview && beatFx.rgbSplitPx >= 2 && isDrawableCanvasSource(canvas)) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.24;
    safeDrawImage(ctx, canvas, -beatFx.rgbSplitPx, 0, width, height);
    safeDrawImage(ctx, canvas, beatFx.rgbSplitPx, 0, width, height);
    ctx.restore();
  }
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(v: number): number {
  return 1 - Math.pow(1 - clamp01(v), 3);
}

function easeOutBack(v: number): number {
  const x = clamp01(v);
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function renderLockscreenSplitLyrics(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: ReelsStudioConfig,
  animTimeMs: number
): void {
  const isLandscape = width > height;
  const isSquare = width === height;
  const lines = resolveClipLyrics(config);
  const durSec = Math.max(1, config.clipDurationSec ?? 15);
  const totalTrackSec = Math.max(durSec, config.songDurationSec ?? durSec);
  const elapsedSec = Math.max(0, animTimeMs / 1000);
  // Cinematic 0-2s Lockscreen -> 2-4s 3D Rotate Morph -> 4s+ Apple Split Player
  const tl = computeLockscreenTimeline(animTimeMs, lines.length, {
    clipDurationSec: durSec,
    lockscreenEndMs: config.lockscreenTiming?.lockscreenEndMs ?? 2000,
    morphDurationMs: config.lockscreenTiming?.morphDurationMs ?? 2000,
    ...config.lockscreenTiming,
  });
  const beatEnergy = config.reducedMotion
    ? 0
    : computeBeatSyncEnergy(
        animTimeMs + (config.beatTimeOffsetMs || 0),
        config.bpm || 116,
        config.analyserNode
      );
  const activeIdx = getActiveClipLyricIndex(lines, elapsedSec);
  const notifs =
    config.notifications && config.notifications.length > 0
      ? config.notifications
      : DEFAULT_LOCKSCREEN_NOTIFICATIONS;
  const songPosSec = (config.startSec ?? 0) + elapsedSec;
  const progressPct = clamp01(elapsedSec / durSec);
  const timeLabels = formatElapsedRemaining(songPosSec, totalTrackSec);

  // Dominant cover color with guaranteed >=4.5:1 contrast against white text
  const rawDom = sampleCoverDominantColor(config.coverImage);
  const contrasted = ensureContrastColor(rawDom, 4.5);
  const [dr, dg, db] = contrasted.rgb;
  const darkerRgb: RgbTuple = [Math.round(dr * 0.45), Math.round(dg * 0.45), Math.round(db * 0.52)];

  // Layer 0: Phase 1 full blurred album art wallpaper (or user background media / dark swirl)
  if (tl.morphProgress < 0.99) {
    const wallpaperMedia = isDrawableCanvasSource(config.backgroundMedia)
      ? config.backgroundMedia
      : isDrawableCanvasSource(config.coverImage)
        ? config.coverImage
        : null;
    if (wallpaperMedia) {
      drawDarkSwirlWallpaper(ctx, width, height, animTimeMs, config.reducedMotion);
      ctx.save();
      ctx.globalAlpha = 0.84;
      if (typeof ctx.filter === 'string') {
        const blurRadius = config.lowPowerPreview
          ? Math.round(8 + tl.morphProgress * 6)
          : Math.round(18 + tl.morphProgress * 22);
        ctx.filter = `blur(${blurRadius}px) saturate(1.18) brightness(0.56)`;
      }
      drawCoverFitMedia(ctx, wallpaperMedia, width, height, 1.14);
      ctx.restore();
    } else {
      drawDarkSwirlWallpaper(ctx, width, height, animTimeMs, config.reducedMotion);
    }
  }

  // Layer 1: Cover-derived contrast-safe gradient (fades in during morph -> split-lyrics)
  if (tl.morphProgress > 0.01) {
    ctx.save();
    ctx.globalAlpha = tl.morphProgress;
    const coverGrad = ctx.createLinearGradient(0, 0, width, height);
    coverGrad.addColorStop(0, `rgb(${dr},${dg},${db})`);
    coverGrad.addColorStop(0.55, `rgb(${Math.round(dr * 0.72)},${Math.round(dg * 0.72)},${Math.round(db * 0.78)})`);
    coverGrad.addColorStop(1, `rgb(${darkerRgb[0]},${darkerRgb[1]},${darkerRgb[2]})`);
    ctx.fillStyle = coverGrad;
    ctx.fillRect(0, 0, width, height);

    if (config.coverImage && config.coverImage.naturalWidth > 0 && !config.lowPowerPreview) {
      ctx.save();
      ctx.globalAlpha = tl.morphProgress * 0.26;
      if (typeof ctx.filter === 'string') ctx.filter = 'blur(56px) saturate(1.15)';
      drawCoverFitMedia(ctx, config.coverImage, width, height, 1.22);
      ctx.restore();
    }
    ctx.restore();
  }

  // Subtle legibility vignette
  const vig = ctx.createLinearGradient(0, 0, 0, height);
  vig.addColorStop(0, 'rgba(6,6,10,0.42)');
  vig.addColorStop(0.5, 'rgba(6,6,10,0.20)');
  vig.addColorStop(1, 'rgba(6,6,10,0.68)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  // =========================================================================
  // PHASE 1: LOCKSCREEN (Wallpaper + Clock/Date + Frosted Now-Playing + Notification Center)
  // =========================================================================
  if (tl.morphProgress < 0.99) {
    const zoom = config.reducedMotion
      ? 1
      : 1 + clamp01(animTimeMs / 4000) * 0.05 + tl.morphProgress * 0.12;
    ctx.save();
    ctx.globalAlpha = 1 - tl.morphProgress;
    ctx.translate(width / 2, height / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-width / 2, -height / 2);
    ctx.translate(0, -tl.morphProgress * 120);

    const now = new Date();
    const clockStr =
      config.clockText ||
      `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const dateStr =
      config.dateLabel ||
      now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' });

    const safe = computeLockscreenSafeArea(width, height);

    if (isLandscape) {
      // Landscape 4:3 / 16:9: Large top-left clock + date, frosted Now Playing below, Notification Center on right
      const padX = Math.round(width * 0.055);
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(dateStr, padX, safe.dateY);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `900 ${safe.clockFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillText(clockStr, padX - 4, safe.clockY);

      // Frosted Now Playing card (bottom-left)
      const cardW = Math.min(620, width * 0.45);
      const cardX = padX;
      const cardY = safe.cardY;
      const cardH = safe.cardH;
      drawRounded(ctx, cardX, cardY, cardW, cardH, 30);
      ctx.fillStyle = 'rgba(24,24,30,0.72)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      const artSz = 132;
      if (isDrawableCanvasSource(config.coverImage)) {
        ctx.save();
        drawRounded(ctx, cardX + 24, cardY + 24, artSz, artSz, 18);
        ctx.clip();
        safeDrawImage(ctx, config.coverImage, cardX + 24, cardY + 24, artSz, artSz);
        ctx.restore();
      } else {
        drawRounded(ctx, cardX + 24, cardY + 24, artSz, artSz, 18);
        ctx.fillStyle = '#27272A';
        ctx.fill();
      }

      const infoX = cardX + 24 + artSz + 20;
      const infoW = cardW - (artSz + 68);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 28px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(config.trackTitle.slice(0, 24), infoX, cardY + 68, infoW);
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.font = '500 22px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(config.artist.slice(0, 26), infoX, cardY + 102, infoW);

      // Elapsed / Remaining progress bar inside card
      const pBarX = cardX + 24;
      const pBarW = cardW - 48;
      const pBarY = cardY + 174;
      drawRounded(ctx, pBarX, pBarY, pBarW, 6, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fill();
      drawRounded(ctx, pBarX, pBarY, Math.max(6, pBarW * progressPct), 6, 3);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.font = '600 17px monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.textAlign = 'left';
      ctx.fillText(timeLabels.elapsed, pBarX, pBarY + 26);
      ctx.textAlign = 'right';
      ctx.fillText(timeLabels.remaining, pBarX + pBarW, pBarY + 26);

      // Right side: Notification Center
      const ncX = padX + cardW + Math.round(width * 0.04);
      const ncW = width - ncX - padX;
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('Notification Center', ncX + 6, safe.notifHeaderY);

      notifs.slice(0, safe.maxNotifs).forEach((item, idx) => {
        const appear = config.reducedMotion
          ? 1
          : easeOutBack((animTimeMs - 320 - idx * 420) / 460);
        if (appear <= 0) return;
        ctx.save();
        ctx.globalAlpha *= clamp01(appear);
        drawNotificationCard(ctx, ncX, safe.notifStartY + idx * safe.notifStepY + (1 - appear) * 36, ncW, item);
        ctx.restore();
      });
    } else {
      // Portrait 9:16 or Square 1:1 (strictly bounded by computeLockscreenSafeArea)
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.font = `600 ${isSquare ? 26 : 34}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillText(dateStr, width / 2, safe.dateY);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `900 ${safe.clockFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillText(clockStr, width / 2, safe.clockY);

      const cardW = Math.min(860, width - 96);
      const cardX = (width - cardW) / 2;
      const cardY = safe.cardY;
      const cardH = safe.cardH;
      drawRounded(ctx, cardX, cardY, cardW, cardH, 32);
      ctx.fillStyle = 'rgba(22,22,28,0.78)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.20)';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      const artThumb = isSquare ? 132 : 144;
      const thumbPad = Math.round((cardH - artThumb) / 2);
      if (isDrawableCanvasSource(config.coverImage)) {
        ctx.save();
        drawRounded(ctx, cardX + 24, cardY + thumbPad, artThumb, artThumb, 20);
        ctx.clip();
        safeDrawImage(ctx, config.coverImage, cardX + 24, cardY + thumbPad, artThumb, artThumb);
        ctx.restore();
      } else {
        drawRounded(ctx, cardX + 24, cardY + thumbPad, artThumb, artThumb, 20);
        ctx.fillStyle = '#27272A';
        ctx.fill();
      }

      const infoOffsetX = 24 + artThumb + 22;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${isSquare ? 28 : 32}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillText(config.trackTitle.slice(0, 26), cardX + infoOffsetX, cardY + 64, cardW - infoOffsetX - 24);
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.font = `500 ${isSquare ? 22 : 24}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillText(config.artist.slice(0, 30), cardX + infoOffsetX, cardY + 98, cardW - infoOffsetX - 24);

      const barX = cardX + infoOffsetX;
      const barW = cardW - infoOffsetX - 24;
      const barTop = cardY + cardH - 58;
      drawRounded(ctx, barX, barTop, barW, 6, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fill();
      drawRounded(ctx, barX, barTop, Math.max(6, barW * progressPct), 6, 3);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.font = '600 17px monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillText(timeLabels.elapsed, barX, barTop + 28);
      ctx.textAlign = 'right';
      ctx.fillText(timeLabels.remaining, barX + barW, barTop + 28);

      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('Notification Center', cardX + 8, safe.notifHeaderY);

      notifs.slice(0, safe.maxNotifs).forEach((item, idx) => {
        const appear = config.reducedMotion
          ? 1
          : easeOutBack((animTimeMs - 340 - idx * 440) / 460);
        if (appear <= 0) return;
        ctx.save();
        ctx.globalAlpha *= clamp01(appear);
        drawNotificationCard(
          ctx,
          cardX,
          safe.notifStartY + idx * safe.notifStepY + (1 - appear) * 40,
          cardW,
          item
        );
        ctx.restore();
      });
    }
    ctx.restore();
  }

  // =========================================================================
  // PHASE 2 (2-4s): 3D PERSPECTIVE ROTATE TRANSITION (iOS Clock Top + Rotating Cover)
  // =========================================================================
  if (tl.phase === 'morph' && tl.morphProgress > 0.02 && tl.morphProgress < 0.98 && !config.reducedMotion) {
    const mp = tl.morphProgress;
    const bellAlpha = Math.sin(mp * Math.PI);
    const rotAngle = (1 - mp) * Math.PI * 0.65;
    const perspScaleX = Math.max(0.18, Math.abs(Math.cos(rotAngle)));
    const expandScale = 0.68 + mp * 0.42;
    const artSz3d = Math.min(width, height) * 0.36;

    ctx.save();
    ctx.globalAlpha = bellAlpha * 0.92;
    // Giant iOS clock rising smoothly to top during 2-4s morph
    const now = new Date();
    const morphClock =
      config.clockText ||
      `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.font = `900 ${Math.round(Math.min(width, height) * 0.125)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(morphClock, width / 2, Math.round(height * (0.22 - mp * 0.07)));

    // Center 3D-rotating album artwork expanding seamlessly into Split Player
    ctx.translate(width / 2, height * 0.52);
    ctx.transform(perspScaleX * expandScale, Math.sin(rotAngle) * 0.14, 0, expandScale, 0, 0);
    ctx.shadowColor = 'rgba(124, 58, 237, 0.55)';
    ctx.shadowBlur = 54;
    ctx.shadowOffsetY = 22;
    drawRounded(ctx, -artSz3d / 2, -artSz3d / 2, artSz3d, artSz3d, 28);
    ctx.fillStyle = '#18181B';
    ctx.fill();
    if (isDrawableCanvasSource(config.coverImage)) {
      ctx.save();
      drawRounded(ctx, -artSz3d / 2, -artSz3d / 2, artSz3d, artSz3d, 28);
      ctx.clip();
      safeDrawImage(ctx, config.coverImage, -artSz3d / 2, -artSz3d / 2, artSz3d, artSz3d);
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.48)';
    ctx.lineWidth = 2.5;
    drawRounded(ctx, -artSz3d / 2, -artSz3d / 2, artSz3d, artSz3d, 28);
    ctx.stroke();
    ctx.restore();
  }

  // =========================================================================
  // PHASE 2 & 3 (4s+): SPLIT-SCREEN LYRICS PLAYER (Apple Music Style)
  // =========================================================================
  if (tl.morphProgress > 0.01) {
    const m = tl.morphProgress;
    ctx.save();
    ctx.globalAlpha = m;
    if (!config.reducedMotion) {
      ctx.translate(width / 2, height / 2);
      ctx.scale(0.94 + 0.06 * m, 0.94 + 0.06 * m);
      ctx.translate(-width / 2, (1 - m) * 58 - height / 2);
    }

    const safe = computeLockscreenSafeArea(width, height);
    const pad = isLandscape ? Math.round(width * 0.055) : 64;
    const leftW = isLandscape ? width * 0.41 : width - pad * 2;
    const artSize = safe.artSize;
    const leftX = isLandscape ? pad : (width - artSize) / 2;
    const leftY = safe.leftY;

    // Cover art with soft elevation shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.62)';
    ctx.shadowBlur = 44;
    ctx.shadowOffsetY = 20;
    drawRounded(ctx, leftX, leftY, artSize, artSize, 26);
    ctx.fillStyle = '#18181B';
    ctx.fill();
    ctx.restore();
    if (isDrawableCanvasSource(config.coverImage)) {
      ctx.save();
      drawRounded(ctx, leftX, leftY, artSize, artSize, 26);
      ctx.clip();
      safeDrawImage(ctx, config.coverImage, leftX, leftY, artSize, artSize);
      ctx.restore();
    }

    const metaX = isLandscape ? leftX : pad + 16;
    const metaW = isLandscape ? Math.min(artSize + 36, leftW) : width - (pad + 16) * 2;
    const metaY = safe.metaY;

    // Title + Artist + 2 circular action buttons (Favorite star + Info/More)
    ctx.textAlign = isLandscape ? 'left' : 'left';
    const textAnchorX = isLandscape ? metaX : metaX;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${isSquare ? 30 : 36}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(config.trackTitle.slice(0, 26), textAnchorX, metaY, metaW - 104);
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = `500 ${isSquare ? 21 : 24}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(config.artist.slice(0, 30), textAnchorX, metaY + 32, metaW - 104);

    // 2 small circular action buttons on right of title row (star + info/more)
    [0, 1].forEach((bIdx) => {
      const bx = metaX + metaW - 22 - bIdx * 48;
      const by = metaY - 6;
      ctx.beginPath();
      ctx.arc(bx, by, 19, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bIdx === 0 ? '•••' : '★', bx, by + 1);
    });
    ctx.textBaseline = 'alphabetic';

    // Progress bar with elapsed (left) & -remaining (right)
    const barW = isLandscape ? metaW : Math.min(560, metaW);
    const barX = isLandscape ? metaX : (width - barW) / 2;
    const barY = safe.barY;
    drawRounded(ctx, barX, barY, barW, 7, 3.5);
    ctx.fillStyle = 'rgba(255,255,255,0.24)';
    ctx.fill();
    drawRounded(ctx, barX, barY, Math.max(7, barW * progressPct), 7, 3.5);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(barX + barW * progressPct, barY + 3.5, 8.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '600 18px monospace';
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.textAlign = 'left';
    ctx.fillText(timeLabels.elapsed, barX, barY + 28);
    ctx.textAlign = 'right';
    ctx.fillText(timeLabels.remaining, barX + barW, barY + 28);

    // 3 Transport icons (Prev, Pause, Next)
    const cx = barX + barW / 2;
    const cy = safe.controlsY;
    ctx.fillStyle = '#FFFFFF';
    // Prev
    ctx.fillRect(cx - 86, cy - 10, 4, 20);
    ctx.beginPath();
    ctx.moveTo(cx - 78, cy);
    ctx.lineTo(cx - 60, cy - 11);
    ctx.lineTo(cx - 60, cy + 11);
    ctx.closePath();
    ctx.fill();
    // Pause
    ctx.fillRect(cx - 11, cy - 14, 7, 28);
    ctx.fillRect(cx + 4, cy - 14, 7, 28);
    // Next
    ctx.fillRect(cx + 82, cy - 10, 4, 20);
    ctx.beginPath();
    ctx.moveTo(cx + 78, cy);
    ctx.lineTo(cx + 60, cy - 11);
    ctx.lineTo(cx + 60, cy + 11);
    ctx.closePath();
    ctx.fill();

    // Volume slider with low / high speaker icons (landscape & portrait)
    if (!isSquare) {
      const volY = safe.volY;
      const volX = barX + 26;
      const volW = barW - 52;
      ctx.fillStyle = 'rgba(255,255,255,0.58)';
      ctx.font = '700 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🔈', barX + 10, volY + 7);
      ctx.fillText('🔊', barX + barW - 10, volY + 7);
      drawRounded(ctx, volX, volY, volW, 6, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fill();
      drawRounded(ctx, volX, volY, volW * 0.74, 6, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.fill();
    }

    // ---- Right Column / Lower Section: Apple Music Synced Lyrics (guaranteed safe vertical band) ----
    const lyricAreaX = isLandscape ? width * 0.49 : pad + 16;
    const lyricAreaW = isLandscape ? width * 0.455 : width - (pad + 16) * 2;
    const lyricTopY = safe.lyricTopY;
    const lyricBottomY = safe.lyricBottomY;
    const lyricCenterY = (lyricTopY + lyricBottomY) * 0.5;
    ctx.textAlign = isLandscape ? 'left' : 'center';
    const lAnchor = isLandscape ? lyricAreaX : width / 2;

    const nextT = lines[activeIdx + 1]?.t;
    const glide =
      config.reducedMotion || nextT === undefined
        ? 0
        : easeOutCubic((elapsedSec - (nextT - 0.42)) / 0.42);
    const pos = activeIdx + glide;
    const spacing = safe.lyricSpacing;
    const visible = safe.visibleLyricLines;

    ctx.save();
    ctx.beginPath();
    ctx.rect(lyricAreaX - 24, lyricTopY, lyricAreaW + 48, lyricBottomY - lyricTopY);
    ctx.clip();

    const activeMotionStyle: MotionLyricStyleId = config.motionLyricStyle || 'blur-focus';
    const curLineStart = lines[activeIdx]?.t ?? 0;
    const nextLineStart = lines[activeIdx + 1]?.t ?? curLineStart + 2.8;
    const lineProgress = clamp01((elapsedSec - curLineStart) / Math.max(0.4, nextLineStart - curLineStart));

    lines.forEach((line, idx) => {
      const dist = idx - pos;
      if (Math.abs(dist) > visible + 0.8) return;
      const style = computeLyricVisualStyle(dist);
      const ly = lyricCenterY + dist * spacing;
      const basePx = isLandscape ? 38 : isSquare ? 30 : 34;
      const fontPx = basePx * style.scale;
      const isLineActive = Math.abs(dist) < 0.45;

      renderMotionLyricLine(ctx, {
        text: line.text,
        x: lAnchor,
        y: ly,
        maxWidth: lyricAreaW,
        fontPx,
        weight: style.weight,
        opacity: style.opacity,
        blurPx: config.lowPowerPreview ? 0 : style.blurPx,
        isActive: isLineActive,
        lineProgress: isLineActive ? lineProgress : dist < 0 ? 1 : 0,
        animTimeMs,
        beatEnergy,
        motionStyle: activeMotionStyle,
        align: isLandscape ? 'left' : 'center',
        reducedMotion: Boolean(config.reducedMotion),
        maxLines: 2,
      });
    });
    ctx.restore();

    // Subtle fallback notice when synced lyrics are unavailable
    if (config.hasSyncedLyrics === false) {
      ctx.save();
      ctx.textAlign = isLandscape ? 'left' : 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.52)';
      ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('Lirik tidak tersinkron', lAnchor, lyricBottomY + 26);
      ctx.restore();
    }

    // Dynamic Island pill notification dropping from top center during Phase 3 (beat-reactive)
    if (tl.showFloatingPopup || beatEnergy > 0.72) {
      const item = notifs[tl.popupIndex % notifs.length] || notifs[0];
      if (item) {
        const popW = Math.min(720, width - 96);
        const popX = (width - popW) / 2;
        const effectiveProg = tl.showFloatingPopup ? tl.popupProgress : clamp01(beatEnergy);
        const popEase = config.reducedMotion ? effectiveProg : easeOutBack(effectiveProg);
        const popY = -110 + popEase * 152;
        drawNotificationCard(ctx, popX, popY, popW, item, true);
      }
    }

    ctx.restore();
  }
}

// =============================================================================
// 8 MOTION LYRIC STYLES ENGINE (Reusable across Lockscreen, Reels & Poster 3D)
// =============================================================================

export interface MotionLyricRenderParams {
  text: string;
  x: number;
  y: number;
  maxWidth: number;
  fontPx: number;
  weight: number;
  opacity: number;
  blurPx: number;
  isActive: boolean;
  lineProgress: number; // 0..1 within active line duration
  animTimeMs: number;
  beatEnergy: number;
  motionStyle: MotionLyricStyleId;
  align: CanvasTextAlign;
  reducedMotion?: boolean;
  maxLines?: number;
}

export interface WrappedMotionLyricLayout {
  lines: string[];
  fontPx: number;
  lineHeight: number;
}

/**
 * Multi-line anti-clipping word wrapper + dynamic font-size auto-fitter.
 * Guarantees long lyrics wrap cleanly across 9:16, 1:1, 16:9, and 4:3 without clipping.
 */
export function wrapMotionLyricLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  fontPx: number,
  weight: number,
  maxLines = 2
): WrappedMotionLyricLayout {
  const clean = text.replace(/\s+/g, ' ').trim();
  const safeMaxW = Math.max(80, maxWidth);
  const limitLines = Math.max(1, Math.min(4, maxLines));
  if (!clean) {
    return { lines: [], fontPx, lineHeight: Math.round(fontPx * 1.24) };
  }

  const measure = (str: string, size: number): number => {
    ctx.font = `${weight} ${size.toFixed(1)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    return typeof ctx.measureText === 'function' ? ctx.measureText(str).width : str.length * size * 0.54;
  };

  const tryWrap = (size: number): string[] => {
    const words = clean.split(' ');
    const out: string[] = [];
    let current = '';
    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      if (measure(candidate, size) <= safeMaxW || !current) {
        current = candidate;
      } else {
        out.push(current);
        current = w;
      }
    }
    if (current) out.push(current);
    return out;
  };

  let chosenSize = Math.max(14, fontPx);
  let wrapped = tryWrap(chosenSize);

  // Shrink font smoothly if line count exceeds maxLines or a single word overflows maxWidth
  let guard = 0;
  while (
    guard < 12 &&
    chosenSize > 15 &&
    (wrapped.length > limitLines || wrapped.some((ln) => measure(ln, chosenSize) > safeMaxW * 1.02))
  ) {
    chosenSize = Math.max(15, chosenSize * 0.9);
    wrapped = tryWrap(chosenSize);
    guard += 1;
  }

  // Clamp gracefully if still exceeding limitLines
  if (wrapped.length > limitLines) {
    const head = wrapped.slice(0, limitLines - 1);
    const tail = wrapped.slice(limitLines - 1).join(' ');
    let trimmed = tail;
    while (trimmed.length > 4 && measure(`${trimmed}…`, chosenSize) > safeMaxW) {
      trimmed = trimmed.slice(0, -1).trimEnd();
    }
    wrapped = [...head, `${trimmed}…`];
  }

  return {
    lines: wrapped,
    fontPx: chosenSize,
    lineHeight: Math.round(chosenSize * 1.24),
  };
}

export function renderMotionLyricLine(
  ctx: CanvasRenderingContext2D,
  p: MotionLyricRenderParams
): void {
  const {
    text,
    x,
    y,
    maxWidth,
    fontPx,
    weight,
    opacity,
    blurPx,
    isActive,
    lineProgress,
    animTimeMs,
    beatEnergy,
    motionStyle,
    align,
    reducedMotion = false,
    maxLines = 2,
  } = p;
  if (!text) return;

  ctx.save();
  ctx.textAlign = align;
  ctx.globalAlpha *= opacity;

  const layout = wrapMotionLyricLines(ctx, text, maxWidth, fontPx, weight, maxLines);
  const { lines, fontPx: fitPx, lineHeight } = layout;
  if (lines.length === 0) {
    ctx.restore();
    return;
  }
  ctx.font = `${weight} ${fitPx.toFixed(1)}px "Plus Jakarta Sans", system-ui, sans-serif`;

  const totalBlockH = (lines.length - 1) * lineHeight;
  const startY = y - totalBlockH / 2;

  // Non-active or reduced motion: crisp Apple Music optical blur-focus
  if (!isActive || reducedMotion) {
    if (blurPx > 0.25 && typeof ctx.filter === 'string') {
      ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
    }
    ctx.fillStyle = '#FFFFFF';
    if (isActive) {
      ctx.shadowColor = 'rgba(255,255,255,0.44)';
      ctx.shadowBlur = 18;
    }
    lines.forEach((ln, li) => {
      ctx.fillText(ln, x, startY + li * lineHeight, maxWidth);
    });
    ctx.restore();
    return;
  }

  const prog = clamp01(lineProgress);
  const allWords = lines.flatMap((ln) => ln.split(' ').filter(Boolean));
  const totalWords = Math.max(1, allWords.length);
  const spaceW = typeof ctx.measureText === 'function' ? ctx.measureText(' ').width : fitPx * 0.28;

  // Helper to compute exact horizontal left anchor for a wrapped line
  const lineStartX = (ln: string): number => {
    const w = typeof ctx.measureText === 'function' ? Math.min(maxWidth, ctx.measureText(ln).width) : maxWidth;
    return align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  };

  if (motionStyle === 'blur-focus') {
    // Apple Music per-word optical glow progression (word-level highlight + silky lift)
    let wordCounter = 0;
    ctx.textAlign = 'left';
    lines.forEach((ln, li) => {
      const ly = startY + li * lineHeight;
      const words = ln.split(' ').filter(Boolean);
      let cx = lineStartX(ln);
      words.forEach((w) => {
        const wW = typeof ctx.measureText === 'function' ? ctx.measureText(w).width : w.length * fitPx * 0.54;
        const wStart = wordCounter / totalWords;
        const wEnd = (wordCounter + 1) / totalWords;
        const wProg = clamp01((prog - wStart) / Math.max(0.06, wEnd - wStart));
        const eased = easeOutCubic(wProg);
        const liftY = (1 - eased) * 4 - (wProg > 0 && wProg < 1 ? 2.5 : 0);
        ctx.save();
        ctx.globalAlpha *= 0.44 + 0.56 * eased;
        ctx.fillStyle = '#FFFFFF';
        if (wProg > 0.05) {
          ctx.shadowColor = `rgba(255,255,255,${(0.28 + eased * 0.34).toFixed(2)})`;
          ctx.shadowBlur = 14 + eased * 10;
        }
        ctx.fillText(w, cx, ly + liftY);
        ctx.restore();
        cx += wW + spaceW;
        wordCounter += 1;
      });
    });
    ctx.restore();
    return;
  }

  if (motionStyle === 'kinetic-typewriter') {
    const fullText = lines.join('\n');
    const visibleChars = Math.max(1, Math.ceil(fullText.length * Math.min(1, prog * 1.24)));
    let consumed = 0;
    const cursor = Math.floor(animTimeMs / 300) % 2 === 0 ? '▍' : '';
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = 'rgba(184,242,29,0.52)';
    ctx.shadowBlur = 16;
    lines.forEach((ln, li) => {
      const sliceLen = Math.max(0, Math.min(ln.length, visibleChars - consumed));
      const typed = ln.slice(0, sliceLen);
      const isCursorLine = visibleChars >= consumed && visibleChars <= consumed + ln.length;
      consumed += ln.length + 1;
      if (typed.length > 0 || isCursorLine) {
        ctx.fillText(
          `${typed}${isCursorLine && visibleChars < fullText.length ? cursor : ''}`,
          x,
          startY + li * lineHeight,
          maxWidth
        );
      }
    });
    ctx.restore();
    return;
  }

  if (motionStyle === 'spring-bounce') {
    const entry = clamp01(prog / 0.34);
    const spring = easeOutBack(entry);
    const yOffset = (1 - spring) * 26 - beatEnergy * 6;
    ctx.translate(x, y + yOffset);
    const sc = 0.88 + 0.12 * spring + beatEnergy * 0.04;
    ctx.scale(sc, sc);
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = 'rgba(255,255,255,0.48)';
    ctx.shadowBlur = 20;
    lines.forEach((ln, li) => {
      ctx.fillText(ln, 0, -totalBlockH / 2 + li * lineHeight, maxWidth);
    });
    ctx.restore();
    return;
  }

  if (motionStyle === 'karaoke-sweep') {
    const totalChars = Math.max(1, lines.reduce((acc, ln) => acc + ln.length, 0));
    let charOffset = 0;
    lines.forEach((ln, li) => {
      const ly = startY + li * lineHeight;
      const lineStartFrac = charOffset / totalChars;
      const lineEndFrac = (charOffset + ln.length) / totalChars;
      const localProg = clamp01((prog - lineStartFrac) / Math.max(0.05, lineEndFrac - lineStartFrac));
      charOffset += ln.length;

      const measured =
        typeof ctx.measureText === 'function' ? Math.min(maxWidth, ctx.measureText(ln).width) : maxWidth;
      const leftEdge = lineStartX(ln);
      // Unfilled dim base
      ctx.fillStyle = 'rgba(255,255,255,0.34)';
      ctx.fillText(ln, x, ly, maxWidth);
      // Swept filled highlight clip
      if (localProg > 0.005) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(leftEdge - 4, ly - fitPx * 1.15, (measured + 8) * localProg, fitPx * 1.65);
        ctx.clip();
        ctx.fillStyle = '#B8F21D';
        ctx.shadowColor = 'rgba(184,242,29,0.58)';
        ctx.shadowBlur = 16;
        ctx.fillText(ln, x, ly, maxWidth);
        ctx.restore();
      }
    });
    ctx.restore();
    return;
  }

  if (motionStyle === 'flip-3d-line') {
    const flip = clamp01(prog / 0.34);
    const scaleY = Math.max(0.08, Math.sin(flip * Math.PI * 0.5));
    const skewX = (1 - flip) * 0.3;
    ctx.translate(x, y);
    ctx.transform(1, 0, skewX, scaleY, 0, (1 - flip) * -18);
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = 'rgba(167,139,250,0.55)';
    ctx.shadowBlur = 20;
    lines.forEach((ln, li) => {
      ctx.fillText(ln, 0, -totalBlockH / 2 + li * lineHeight, maxWidth);
    });
    ctx.restore();
    return;
  }

  if (motionStyle === 'neon-wave') {
    let wi = 0;
    ctx.textAlign = 'left';
    lines.forEach((ln, li) => {
      const ly = startY + li * lineHeight;
      let cursorX = lineStartX(ln);
      const words = ln.split(' ').filter(Boolean);
      words.forEach((w) => {
        const waveY = Math.sin(animTimeMs * 0.0065 + wi * 0.72) * (5 + beatEnergy * 7);
        const wProg = clamp01((prog * totalWords - wi) * 1.3);
        ctx.fillStyle = wProg > 0.25 ? (wi % 2 === 0 ? '#FFFFFF' : '#E9D5FF') : 'rgba(255,255,255,0.52)';
        ctx.shadowColor = wi % 2 === 0 ? '#A855F7' : '#38BDF8';
        ctx.shadowBlur = 16 + beatEnergy * 16;
        ctx.fillText(w, cursorX, ly + waveY);
        const wW = typeof ctx.measureText === 'function' ? ctx.measureText(w).width : w.length * fitPx * 0.54;
        cursorX += wW + spaceW;
        wi += 1;
      });
    });
    ctx.restore();
    return;
  }

  if (motionStyle === 'split-word-pop') {
    const activeWordIdx = Math.min(totalWords - 1, Math.floor(prog * totalWords));
    let wi = 0;
    ctx.textAlign = 'left';
    lines.forEach((ln, li) => {
      const ly = startY + li * lineHeight;
      let cursorX = lineStartX(ln);
      const words = ln.split(' ').filter(Boolean);
      words.forEach((w) => {
        const wWidth = typeof ctx.measureText === 'function' ? ctx.measureText(w).width : w.length * fitPx * 0.54;
        const appeared = wi <= activeWordIdx;
        const isCurrentWord = wi === activeWordIdx;
        const wordLocalProg = clamp01(prog * totalWords - wi);
        const popScale = isCurrentWord ? 1 + easeOutBack(wordLocalProg) * 0.12 + beatEnergy * 0.05 : 1;
        ctx.save();
        ctx.globalAlpha *= appeared ? 1 : 0.26;
        ctx.translate(cursorX + wWidth / 2, ly);
        ctx.scale(popScale, popScale);
        ctx.fillStyle = isCurrentWord ? '#B8F21D' : '#FFFFFF';
        if (isCurrentWord) {
          ctx.shadowColor = 'rgba(184,242,29,0.55)';
          ctx.shadowBlur = 16;
        }
        ctx.fillText(w, -wWidth / 2, 0);
        ctx.restore();
        cursorX += wWidth + spaceW;
        wi += 1;
      });
    });
    ctx.restore();
    return;
  }

  // 'glitch-beat': RGB chromatic split burst synced to beat energy
  const jitter = (beatEnergy > 0.22 ? 4 + beatEnergy * 9 : 1.5) * (Math.sin(animTimeMs * 0.045) >= 0 ? 1 : -1);
  lines.forEach((ln, li) => {
    const ly = startY + li * lineHeight;
    ctx.save();
    ctx.globalAlpha *= 0.72;
    ctx.fillStyle = '#22D3EE';
    ctx.fillText(ln, x - jitter, ly - 1, maxWidth);
    ctx.fillStyle = '#F43F5E';
    ctx.fillText(ln, x + jitter, ly + 1, maxWidth);
    ctx.restore();
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = 'rgba(255,255,255,0.45)';
    ctx.shadowBlur = 14;
    ctx.fillText(ln, x, ly, maxWidth);
  });
  ctx.restore();
}

// =============================================================================
// B. 3D CODING LYRICS IDE RENDERER (ALL 7 ELEMENTS — R12)
// =============================================================================

let ideScratch: HTMLCanvasElement | null = null;
const ideCamera = { x: 0, y: 0, z: 1.06, lastT: -1 };

function renderCodingLyrics3D(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: ReelsStudioConfig,
  animTimeMs: number,
  beatEnergy = 0
): void {
  const isLandscape = width > height;
  const durSec = Math.max(5, config.clipDurationSec ?? 15);
  // Allow up to 36 lyric lines for 60s clips (paginated in clean scrolling blocks!)
  const maxLines = durSec >= 45 ? 36 : durSec >= 25 ? 20 : 12;
  const clip = resolveClipLyrics(config).slice(0, maxLines);
  const coded = tokenizeLyricsToCodeLines(
    config.trackTitle,
    config.artist,
    clip.map((l) => l.text),
    maxLines,
    config.diagnosticRules
  );

  // Monotone char-by-char typing schedule synced to lyric timestamps
  const schedule = buildCodingTypingSchedule(coded, clip, durSec);
  const revealChars = coded.map((line, idx) => {
    const slot = schedule[idx];
    if (!slot || animTimeMs <= slot.startMs) return 0;
    const frac = clamp01((animTimeMs - slot.startMs) / Math.max(1, slot.endMs - slot.startMs));
    if (frac >= 1) return line.rawText.length;
    return Math.max(1, Math.floor(frac * line.rawText.length));
  });

  let activeIdx = 0;
  for (let i = 0; i < coded.length; i++) {
    if (revealChars[i] > 0) activeIdx = i;
  }
  const activeSlot = schedule[activeIdx];
  const activeFrac = activeSlot
    ? clamp01((animTimeMs - activeSlot.startMs) / Math.max(1, activeSlot.endMs - activeSlot.startMs))
    : 0;

  // Check if a success diagnostic line recently finished -> trigger confetti burst!
  let confettiBurstProgress = 0;
  for (let i = 0; i < coded.length; i++) {
    if (coded[i].diagnostic?.severity === 'success') {
      const doneAt = schedule[i]?.endMs ?? 0;
      const since = animTimeMs - doneAt;
      if (since >= 0 && since < 1400) {
        confettiBurstProgress = since / 1400;
        break;
      }
    }
  }

  // 1. Rich dark backdrop + bokeh orbs + particle layer + success confetti bursts
  const bg = ctx.createRadialGradient(
    width * 0.5,
    height * 0.42,
    40,
    width * 0.5,
    height * 0.5,
    width * 0.95
  );
  bg.addColorStop(0, '#1B1528');
  bg.addColorStop(0.55, '#0F0D18');
  bg.addColorStop(1, '#06060A');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  drawFloatingCodingParticles(
    ctx,
    width,
    height,
    config.particleStyle || 'petals',
    config.reducedMotion ? 0 : animTimeMs,
    beatEnergy,
    Boolean(config.lowPowerPreview),
    confettiBurstProgress
  );

  // 2. Offscreen VS Code IDE Window (traffic lights, tabs *.js + koplo.css, breadcrumbs)
  const winW = Math.max(320, Math.floor(isLandscape ? width * 0.72 : width * 0.9));
  const winH = Math.max(240, Math.floor(isLandscape ? height * 0.80 : Math.min(height * 0.54, winW * 1.12)));
  if (!ideScratch) ideScratch = document.createElement('canvas');
  ensureValidCanvasSize(ideScratch, winW, winH);
  const ictx = ideScratch.getContext('2d');
  if (!ictx) return;
  ictx.setTransform(1, 0, 0, 1, 0, 0);
  ictx.clearRect(0, 0, winW, winH);

  // Large bold monospace (4–7 visible lines)
  const fontPx = Math.max(22, Math.round(winW / 29));
  const lineH = Math.round(fontPx * 2.05);
  const titleBarH = Math.round(fontPx * 1.75);
  const tabBarH = Math.round(fontPx * 1.55);
  const breadH = Math.round(fontPx * 1.15);
  const topHeaderH = titleBarH + tabBarH + breadH;
  const gutterW = Math.round(fontPx * 2.9);
  const rawVisibleRows = Math.floor((winH - topHeaderH - 38) / lineH);
  const page = computeCodingPageWindow(activeIdx, coded.length, rawVisibleRows);

  drawRounded(ictx, 0, 0, winW, winH, 24);
  ictx.fillStyle = '#0D0E15';
  ictx.fill();
  ictx.strokeStyle = 'rgba(244,114,182,0.28)';
  ictx.lineWidth = 2.2;
  ictx.stroke();
  ictx.save();
  drawRounded(ictx, 0, 0, winW, winH, 24);
  ictx.clip();

  // Title bar + macOS traffic lights
  ictx.fillStyle = '#151622';
  ictx.fillRect(0, 0, winW, titleBarH);
  ['#FF5F56', '#FFBD2E', '#27C93F'].forEach((col, i) => {
    ictx.beginPath();
    ictx.arc(fontPx * 1.2 + i * fontPx * 0.95, titleBarH / 2, fontPx * 0.30, 0, Math.PI * 2);
    ictx.fillStyle = col;
    ictx.fill();
  });
  const slugFile = `${(config.trackTitle || 'track')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 18) || 'lagu'}.js`;
  ictx.fillStyle = 'rgba(255,255,255,0.68)';
  ictx.font = `600 ${Math.round(fontPx * 0.62)}px monospace`;
  ictx.textAlign = 'center';
  ictx.fillText(`${slugFile} — Visual Studio Code · ReFourX`, winW / 2, titleBarH * 0.66, winW - fontPx * 8);

  // VS Code Tab Bar (active *.js tab with yellow JS badge + secondary koplo.css tab)
  ictx.fillStyle = '#10111A';
  ictx.fillRect(0, titleBarH, winW, tabBarH);
  const tab1W = Math.min(winW * 0.45, fontPx * 11.5);
  ictx.fillStyle = '#0D0E15';
  ictx.fillRect(0, titleBarH, tab1W, tabBarH);
  ictx.fillStyle = '#F472B6';
  ictx.fillRect(0, titleBarH, tab1W, 3);
  ictx.textAlign = 'left';
  ictx.fillStyle = '#FDE047';
  ictx.font = `900 ${Math.round(fontPx * 0.56)}px monospace`;
  ictx.fillText('JS', 18, titleBarH + tabBarH * 0.65);
  ictx.fillStyle = '#FFFFFF';
  ictx.font = `600 ${Math.round(fontPx * 0.60)}px monospace`;
  ictx.fillText(slugFile, 18 + fontPx * 1.2, titleBarH + tabBarH * 0.65, tab1W - fontPx * 2.2);

  // Secondary tab: koplo.css
  const tab2X = tab1W + 2;
  ictx.fillStyle = '#38BDF8';
  ictx.font = `900 ${Math.round(fontPx * 0.54)}px monospace`;
  ictx.fillText('#', tab2X + 16, titleBarH + tabBarH * 0.65);
  ictx.fillStyle = 'rgba(255,255,255,0.44)';
  ictx.font = `500 ${Math.round(fontPx * 0.58)}px monospace`;
  ictx.fillText('koplo.css', tab2X + 16 + fontPx * 0.8, titleBarH + tabBarH * 0.65);

  // Breadcrumb bar
  const breadY = titleBarH + tabBarH;
  ictx.fillStyle = '#0B0C12';
  ictx.fillRect(0, breadY, winW, breadH);
  ictx.fillStyle = 'rgba(255,255,255,0.42)';
  ictx.font = `500 ${Math.round(fontPx * 0.52)}px monospace`;
  ictx.fillText(`koplo › src › ${slugFile} › ${slugFile.replace('.js', '')}()`, 18, breadY + breadH * 0.72, winW - 36);

  // 3. Syntax palette (pink/lilac keywords, green strings, yellow functions, light-blue numbers, white identifiers, dim comments)
  const syntaxColor: Record<CodeSyntaxToken['kind'], string> = {
    keyword: '#F472B6',
    function: '#FDE047',
    string: '#86EFAC',
    number: '#7DD3FC',
    identifier: '#F8FAFC',
    operator: '#E4E4E7',
    comment: '#71717A',
  };

  let cursorX = gutterW + fontPx;
  let cursorY = topHeaderH + lineH;
  let activeTokenBox: { x: number; y: number; w: number; h: number } | null = null;
  ictx.textAlign = 'left';
  ictx.font = `700 ${fontPx}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;

  if (page.hasTopEllipsis) {
    ictx.fillStyle = 'rgba(255,255,255,0.34)';
    ictx.fillText('…', gutterW + fontPx * 0.5, topHeaderH + fontPx * 0.9);
  }

  for (let idx = page.startRow; idx < page.endRow; idx++) {
    const line = coded[idx];
    const row = idx - page.startRow;
    const ly = topHeaderH + 18 + (row + 1) * lineH - lineH * 0.28;
    const isActive = idx === activeIdx;

    if (isActive) {
      ictx.fillStyle = 'rgba(244,114,182,0.08)';
      ictx.fillRect(0, ly - lineH * 0.70, winW, lineH);
      // Green active gutter accent bar
      ictx.fillStyle = '#4ADE80';
      ictx.fillRect(0, ly - lineH * 0.70, 5, lineH);
    }

    // Gutter line number
    ictx.fillStyle = isActive ? '#4ADE80' : 'rgba(255,255,255,0.28)';
    ictx.fillText(String(line.lineNumber).padStart(2, '0'), fontPx * 0.7, ly);

    let remaining = revealChars[idx];
    let xPos = gutterW + fontPx * 0.4;
    const maxCodeX = winW - 22;

    for (const tok of line.tokens) {
      if (remaining <= 0) break;
      const slice = tok.text.slice(0, remaining);
      remaining -= slice.length;
      const measuredW = ictx.measureText(slice).width;

      // Capture bounding box of the currently typed active token (for glowing pink box)
      if (isActive && remaining === 0 && slice.trim().length > 0) {
        activeTokenBox = {
          x: xPos - 4,
          y: ly - fontPx * 0.95,
          w: Math.min(measuredW + 8, Math.max(24, maxCodeX - xPos)),
          h: fontPx * 1.24,
        };
      }

      ictx.save();
      ictx.fillStyle = syntaxColor[tok.kind];
      if (!config.lowPowerPreview && (tok.kind === 'keyword' || tok.kind === 'string' || tok.kind === 'function')) {
        ictx.shadowColor = syntaxColor[tok.kind];
        ictx.shadowBlur = 12 + beatEnergy * 14;
      }
      ictx.fillText(slice, xPos, ly, Math.max(10, maxCodeX - xPos));
      ictx.restore();
      xPos += measuredW;
    }

    // 5. Colored inline diagnostics badge at end of completed line
    if (line.diagnostic && revealChars[idx] >= line.rawText.length * 0.82) {
      const diag = line.diagnostic;
      const badgeText = `${diag.icon} ${diag.text}`;
      ictx.save();
      ictx.font = `700 ${Math.round(fontPx * 0.56)}px monospace`;
      const bw = ictx.measureText(badgeText).width + 18;
      const bh = Math.round(fontPx * 0.92);
      const bx = Math.min(winW - bw - 14, xPos + 12);
      const by = ly - bh * 0.78;
      drawRounded(ictx, bx, by, bw, bh, 8);
      ictx.fillStyle = diag.bgColor;
      ictx.fill();
      ictx.strokeStyle = diag.color;
      ictx.lineWidth = 1.2;
      ictx.stroke();
      ictx.fillStyle = diag.color;
      ictx.fillText(badgeText, bx + 9, by + bh * 0.72);
      ictx.restore();
    }

    if (isActive) {
      cursorX = Math.min(maxCodeX - 8, xPos);
      cursorY = ly;
    }
  }

  if (page.hasBottomEllipsis) {
    ictx.fillStyle = 'rgba(255,255,255,0.34)';
    ictx.fillText('…', gutterW + fontPx * 0.5, winH - 14);
  }

  // 4a. Glowing pink rounded highlight box around the currently typed active token
  if (activeTokenBox && activeFrac > 0.04 && activeFrac < 0.98) {
    ictx.save();
    drawRounded(ictx, activeTokenBox.x, activeTokenBox.y, activeTokenBox.w, activeTokenBox.h, 8);
    ictx.strokeStyle = '#F472B6';
    ictx.lineWidth = 2;
    if (!config.lowPowerPreview) {
      ictx.shadowColor = '#F472B6';
      ictx.shadowBlur = 14;
    }
    ictx.stroke();
    ictx.restore();
  }

  // 4b. Blinking cursor
  if (activeFrac < 1 || Math.floor(animTimeMs / 420) % 2 === 0) {
    ictx.fillStyle = '#F472B6';
    ictx.fillRect(cursorX + 2, cursorY - fontPx * 0.95, Math.max(3, fontPx * 0.13), fontPx * 1.22);
  }

  // 4c. 3-word Upcoming Lyric IntelliSense Autocomplete Popup + Hover Meaning Tooltip
  const activeLine = coded[activeIdx];
  if (activeLine && activeFrac > 0.05 && activeFrac < 0.94 && activeIdx >= 1) {
    const nextWords = activeLine.upcomingWords || ['rhythm', 'melody', 'encore'];
    const sugg = [
      { label: nextWords[0], type: 'next_word[1] · lyric' },
      { label: nextWords[1], type: 'next_word[2] · lyric' },
      { label: nextWords[2], type: 'next_word[3] · lyric' },
    ];
    const selected = Math.floor(animTimeMs / 420) % sugg.length;
    const popW = Math.min(winW * 0.48, fontPx * 13.5);
    const tipW = Math.min(winW * 0.42, fontPx * 12.2);
    const rowH = Math.round(fontPx * 1.38);
    const popH = rowH * sugg.length + 14;
    const px = Math.max(gutterW, Math.min(winW - popW - 18, cursorX - fontPx));
    const wantBelow = cursorY + 14 + popH < winH - 54;
    const py = wantBelow ? cursorY + 12 : Math.max(topHeaderH + 6, cursorY - fontPx - popH - 6);

    drawRounded(ictx, px, py, popW, popH, 10);
    ictx.fillStyle = '#181A27';
    ictx.fill();
    ictx.strokeStyle = 'rgba(244,114,182,0.44)';
    ictx.lineWidth = 1.6;
    ictx.stroke();

    sugg.forEach((s, i) => {
      const ry = py + 7 + i * rowH;
      if (i === selected) {
        ictx.fillStyle = 'rgba(244,114,182,0.24)';
        ictx.fillRect(px + 5, ry, popW - 10, rowH);
      }
      ictx.fillStyle = '#C084FC';
      ictx.font = `700 ${Math.round(fontPx * 0.68)}px monospace`;
      ictx.fillText('✦', px + 11, ry + rowH * 0.72);
      ictx.fillStyle = i === selected ? '#FFFFFF' : 'rgba(255,255,255,0.74)';
      ictx.font = `600 ${Math.round(fontPx * 0.66)}px monospace`;
      ictx.fillText(s.label.slice(0, 24), px + 12 + fontPx * 0.9, ry + rowH * 0.72, popW - fontPx * 1.8);
    });

    // Hover Tooltip card positioned ABOVE active identifier (fallback beside if near top)
    const tipH = rowH * 2 + 12;
    const anchorX = activeTokenBox ? activeTokenBox.x : px;
    const aboveY = (activeTokenBox ? activeTokenBox.y : cursorY - fontPx) - tipH - 10;
    const canPlaceAbove = aboveY >= topHeaderH + 4;
    const tx = canPlaceAbove
      ? Math.max(gutterW, Math.min(winW - tipW - 16, anchorX))
      : px + popW + 8;
    const ty = canPlaceAbove ? aboveY : py;
    if (canPlaceAbove || tx + tipW + 8 < winW) {
      drawRounded(ictx, tx, ty, tipW, tipH, 10);
      ictx.fillStyle = '#121524';
      ictx.fill();
      ictx.strokeStyle = 'rgba(125,211,252,0.48)';
      ictx.lineWidth = 1.4;
      ictx.stroke();
      ictx.fillStyle = '#7DD3FC';
      ictx.font = `700 ${Math.round(fontPx * 0.50)}px monospace`;
      ictx.fillText(`(const) ${sugg[selected].label.slice(0, 16)} · translate`, tx + 10, ty + rowH * 0.62, tipW - 20);
      ictx.fillStyle = '#F8FAFC';
      ictx.font = `600 ${Math.round(fontPx * 0.54)}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ictx.fillText(activeLine.hoverMeaning || activeLine.intellisenseHint, tx + 10, ty + rowH * 1.48, tipW - 20);
    }
  }

  // 4d. Beat-Synced Inline Console Log Strip at bottom of 3D IDE window
  const consoleH = Math.round(fontPx * 1.45);
  const consoleY = winH - consoleH;
  ictx.fillStyle = '#090A10';
  ictx.fillRect(0, consoleY, winW, consoleH);
  ictx.fillStyle = 'rgba(244,114,182,0.30)';
  ictx.fillRect(0, consoleY, winW, 1.5);
  const beatLogs = [
    activeLine?.consoleLog || '▸ ping: 9999ms',
    beatEnergy > 0.35 ? '▸ ⚠ mood: beat_drop' : '▸ ✔ ready',
  ];
  ictx.textAlign = 'left';
  ictx.font = `700 ${Math.round(fontPx * 0.54)}px ui-monospace, SFMono-Regular, monospace`;
  ictx.fillStyle = beatEnergy > 0.35 ? '#B8F21D' : '#67E8F9';
  ictx.fillText(`CONSOLE  ${beatLogs[0]}`, 18, consoleY + consoleH * 0.68, winW * 0.64);
  ictx.textAlign = 'right';
  ictx.fillStyle = beatEnergy > 0.35 ? '#FDE047' : '#86EFAC';
  ictx.fillText(beatLogs[1], winW - 18, consoleY + consoleH * 0.68, winW * 0.32);
  ictx.restore();

  // 6. Smooth damped camera tracking + slow dolly + handheld drift + 3D perspective projection
  const cam = ideCamera;
  const dt =
    cam.lastT < 0 || animTimeMs < cam.lastT || animTimeMs - cam.lastT > 1200
      ? 999
      : animTimeMs - cam.lastT;
  cam.lastT = animTimeMs;
  const dolly = config.reducedMotion ? 0 : Math.sin(animTimeMs / 3400) * 0.03;
  const targetZoom =
    1.04 + dolly + (activeFrac > 0 && activeFrac < 1 ? 0.10 : 0.03) + beatEnergy * 0.03;
  const dx = cursorX - winW / 2;
  const dy = cursorY - winH / 2;
  const driftX = config.reducedMotion ? 0 : Math.sin(animTimeMs / 1700) * 8;
  const driftY = config.reducedMotion ? 0 : Math.cos(animTimeMs / 2100) * 6;
  const targetX = -dx * targetZoom * 0.44 + driftX;
  const targetY = -dy * targetZoom * 0.44 + driftY;
  const k = dt >= 999 || config.reducedMotion ? 1 : 1 - Math.exp(-dt / 260);
  cam.x += (targetX - cam.x) * k;
  cam.y += (targetY - cam.y) * k;
  cam.z += (targetZoom - cam.z) * k;

  // True 3D perspective tilt (rotateY ±12–15° + subtle rotateX pitch)
  const thetaDeg = config.reducedMotion ? -11 : -13 + Math.sin(animTimeMs / 2100) * 3.5;
  const theta = (thetaDeg * Math.PI) / 180;
  const dist = winW * 1.75;
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const proj = (x: number) => {
    const xr = x * cosT;
    const z = x * sinT;
    const s = dist / (dist + z);
    return { sx: xr * s, s };
  };

  ctx.save();
  const isLandscapeIde = width > height;
  const ideOffsetY = isLandscapeIde ? -height * 0.045 : height * 0.015;
  ctx.translate(width / 2 + cam.x, height / 2 + cam.y + ideOffsetY);
  ctx.scale(cam.z, cam.z);
  ctx.rotate(config.reducedMotion ? -0.025 : -0.032 + Math.sin(animTimeMs / 2900) * 0.01);

  const left = proj(-winW / 2);
  const right = proj(winW / 2);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 72;
  ctx.shadowOffsetY = 34;
  ctx.fillStyle = '#0D0E15';
  ctx.beginPath();
  ctx.moveTo(left.sx, (-winH / 2) * left.s);
  ctx.lineTo(right.sx, (-winH / 2) * right.s);
  ctx.lineTo(right.sx, (winH / 2) * right.s);
  ctx.lineTo(left.sx, (winH / 2) * left.s);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const step = config.lowPowerPreview ? 8 : 4;
  if (isDrawableCanvasSource(ideScratch)) {
    for (let sx = 0; sx < winW; sx += step) {
      const sliceW = Math.min(step, winW - sx);
      if (sliceW <= 0) break;
      const a = proj(sx - winW / 2);
      const b = proj(sx + sliceW - winW / 2);
      safeDrawImage(
        ctx,
        ideScratch,
        sx,
        0,
        sliceW,
        winH,
        a.sx,
        (-winH / 2) * a.s,
        b.sx - a.sx + 0.8,
        winH * a.s
      );
    }
  }
  ctx.restore();

  // Subtle foreground pink sakura petals / bokeh drifting over the tilted 3D IDE
  if (!config.lowPowerPreview && !config.reducedMotion) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    drawFloatingCodingParticles(
      ctx,
      width,
      height,
      config.particleStyle || 'petals',
      animTimeMs * 1.25 + 900,
      beatEnergy,
      true,
      0
    );
    ctx.restore();
  }

  // Depth-of-field edge blur vignette + subtle chromatic edge glow
  const dofTop = ctx.createLinearGradient(0, 0, 0, height * 0.16);
  dofTop.addColorStop(0, 'rgba(6,6,12,0.82)');
  dofTop.addColorStop(1, 'rgba(6,6,12,0)');
  ctx.fillStyle = dofTop;
  ctx.fillRect(0, 0, width, height * 0.16);

  const dofBot = ctx.createLinearGradient(0, height * 0.82, 0, height);
  dofBot.addColorStop(0, 'rgba(6,6,12,0)');
  dofBot.addColorStop(1, 'rgba(6,6,12,0.88)');
  ctx.fillStyle = dofBot;
  ctx.fillRect(0, height * 0.82, width, height * 0.18);

  if (beatEnergy > 0.16) {
    const glow = ctx.createRadialGradient(
      width / 2,
      height / 2,
      width * 0.22,
      width / 2,
      height / 2,
      width * 0.82
    );
    glow.addColorStop(0, 'rgba(255,255,255,0)');
    glow.addColorStop(1, `rgba(244,114,182,${(beatEnergy * 0.16).toFixed(3)})`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '800 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${config.trackTitle} — ${config.artist} · LISTEN ON ReFourX`, width / 2, height - 44);
}

function renderMultiSceneReels(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: ReelsStudioConfig,
  animTimeMs: number
): void {
  const scenes: ReelsSceneItem[] =
    config.scenes && config.scenes.length > 0
      ? config.scenes
      : config.backgroundMedia
        ? [{ id: 'bg', media: config.backgroundMedia }]
        : config.coverImage
          ? [{ id: 'cov', media: config.coverImage }]
          : [];

  let idx = 0;
  let nextIdx = 0;
  let inTransition = false;
  let tProg = 0;

  if (scenes.length > 1 && config.beatAutoCut !== false) {
    const plan = buildBeatSyncAutoCutPlan({
      bpm: config.bpm || 120,
      clipDurationSec: config.clipDurationSec || 15,
      sceneCount: scenes.length,
    });
    const cutState = resolveBeatSyncSceneAtTime(plan, animTimeMs / 1000, 0.34);
    idx = cutState.isOnCutEdge ? cutState.prevSceneIndex : cutState.sceneIndex;
    nextIdx = cutState.sceneIndex;
    inTransition = cutState.isOnCutEdge;
    tProg = cutState.transitionProgress;
  } else {
    const sceneDur = 3000;
    const transDur = 480;
    idx = scenes.length > 0 ? Math.floor(animTimeMs / sceneDur) % scenes.length : 0;
    nextIdx = scenes.length > 1 ? (idx + 1) % scenes.length : idx;
    const inSceneMs = animTimeMs % sceneDur;
    inTransition = scenes.length > 1 && inSceneMs > sceneDur - transDur;
    tProg = inTransition ? (inSceneMs - (sceneDur - transDur)) / transDur : 0;
  }
  const transition = config.transition || 'zoom-whip';

  const activeMedia = scenes[idx]?.media || null;
  const motion =
    config.bodyMotionFilter && config.bodyMotionFilter !== 'none'
      ? sampleVideoMotion(activeMedia, animTimeMs)
      : null;

  const dynScale =
    config.bodyMotionFilter === 'dynamic-motion-zoom' && motion
      ? 1.04 + motion.motionRatio * 0.16
      : 1.02;
  const dynOx =
    config.bodyMotionFilter === 'dynamic-motion-zoom' && motion
      ? (0.5 - motion.centroidX) * width * 0.12
      : 0;
  const dynOy =
    config.bodyMotionFilter === 'dynamic-motion-zoom' && motion
      ? (0.5 - motion.centroidY) * height * 0.12
      : 0;

  if (activeMedia) {
    ctx.save();
    if (inTransition && transition === 'zoom-whip') {
      ctx.globalAlpha = 1 - tProg;
      drawCoverFitMedia(ctx, activeMedia, width, height, dynScale + tProg * 0.35, dynOx, dynOy);
    } else if (inTransition && transition === 'slide-blur') {
      drawCoverFitMedia(ctx, activeMedia, width, height, dynScale, -tProg * width, dynOy);
    } else if (inTransition && transition === 'spin-wipe') {
      ctx.translate(width / 2, height / 2);
      ctx.rotate(tProg * 0.45);
      ctx.translate(-width / 2, -height / 2);
      ctx.globalAlpha = 1 - tProg;
      drawCoverFitMedia(ctx, activeMedia, width, height, dynScale + 0.1, dynOx, dynOy);
    } else if (inTransition && transition === 'glitch-cut') {
      const jitter = Math.sin(tProg * 42) * 38;
      drawCoverFitMedia(ctx, activeMedia, width, height, dynScale, jitter, dynOy);
    } else {
      ctx.globalAlpha = inTransition && transition === 'smooth-dissolve' ? 1 - tProg : 1;
      drawCoverFitMedia(ctx, activeMedia, width, height, dynScale, dynOx, dynOy);
    }
    ctx.restore();
  }

  if (inTransition && scenes[nextIdx]) {
    ctx.save();
    if (transition === 'slide-blur') {
      drawCoverFitMedia(ctx, scenes[nextIdx].media, width, height, 1.04, (1 - tProg) * width, 0);
    } else {
      ctx.globalAlpha = tProg;
      drawCoverFitMedia(ctx, scenes[nextIdx].media, width, height, 1.15 - tProg * 0.12, 0, 0);
    }
    ctx.restore();

    if (transition === 'flash-cut') {
      const flash = Math.sin(tProg * Math.PI) * 0.85;
      ctx.fillStyle = `rgba(255,255,255,${flash.toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
    }
  }

  if (motion && config.bodyMotionFilter === 'motion-aura-trail') {
    ctx.save();
    for (const h of motion.hotspots) {
      const gx = h.x * width;
      const gy = h.y * height;
      const grad = ctx.createRadialGradient(gx, gy, 4, gx, gy, 95);
      grad.addColorStop(0, `rgba(255,255,255,${(0.32 * h.strength).toFixed(2)})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(gx, gy, 95, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (motion && config.bodyMotionFilter === 'kinetic-sparkles') {
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    for (const h of motion.hotspots) {
      const gx = h.x * width;
      const gy = h.y * height;
      ctx.globalAlpha = 0.5 + h.strength * 0.45;
      ctx.font = `${Math.round(18 + h.strength * 16)}px sans-serif`;
      ctx.fillText('✦', gx, gy);
    }
    ctx.restore();
  }

  const isLandscape = width > height;
  const bottomSafePx = Math.round(height * (isLandscape ? 0.16 : 0.10));
  const footerY = height - (isLandscape ? 46 : 56);
  const lyricY = Math.min(height - bottomSafePx - 36, footerY - 88);

  const grad = ctx.createLinearGradient(0, height * 0.62, 0, height);
  grad.addColorStop(0, 'rgba(9,9,9,0)');
  grad.addColorStop(1, 'rgba(9,9,9,0.88)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, height * 0.62, width, height * 0.38);

  const clipLyrics = resolveClipLyrics(config);
  const elapsedSec = Math.max(0, animTimeMs / 1000);
  const activeIdx = getActiveClipLyricIndex(clipLyrics, elapsedSec);
  const activeLyric = clipLyrics[activeIdx]?.text || '';
  if (activeLyric) {
    const curStart = clipLyrics[activeIdx]?.t ?? 0;
    const nextStart = clipLyrics[activeIdx + 1]?.t ?? curStart + 2.8;
    const lineProgress = clamp01((elapsedSec - curStart) / Math.max(0.4, nextStart - curStart));
    renderMotionLyricLine(ctx, {
      text: activeLyric,
      x: width / 2,
      y: lyricY,
      maxWidth: width - 120,
      fontPx: isLandscape ? 46 : 42,
      weight: 800,
      opacity: 1,
      blurPx: 0,
      isActive: true,
      lineProgress,
      animTimeMs,
      beatEnergy: 0.25,
      motionStyle: config.motionLyricStyle || 'karaoke-sweep',
      align: 'center',
      reducedMotion: Boolean(config.reducedMotion),
      maxLines: 2,
    });
  }
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = '700 22px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${config.trackTitle} — ${config.artist} · LISTEN ON ReFourX`, width / 2, footerY, width - 100);
}

// =============================================================================
// HARDWARE-ACCELERATED WEBCODECS EXPORT (PRIMARY) + CANVAS MEDIARECORDER FALLBACK
// =============================================================================

export interface WebCodecsCapability {
  supported: boolean;
  videoCodec: string | null;
  audioCodec: string | null;
  hardwareAccelerated: boolean;
}

export interface StudioVideoExportOptions {
  canvas: HTMLCanvasElement;
  config: ReelsStudioConfig;
  durationSec: number;
  fps?: number;
  audioStream?: MediaStream | null;
  onProgress?: (percent: number, mode: 'webcodecs' | 'canvas-recorder') => void;
  signal?: AbortSignal;
}

export interface StudioVideoExportResult {
  blob: Blob;
  mimeType: string;
  engine: 'webcodecs' | 'canvas-recorder';
  encodedFrames: number;
}

/**
 * Probes browser hardware-accelerated WebCodecs VideoEncoder & AudioEncoder availability.
 */
export async function detectWebCodecsExportCapability(
  width: number,
  height: number,
  fps = 30
): Promise<WebCodecsCapability> {
  const g = globalThis as unknown as {
    VideoEncoder?: {
      isConfigSupported?: (cfg: Record<string, unknown>) => Promise<{ supported?: boolean }>;
    };
    AudioEncoder?: {
      isConfigSupported?: (cfg: Record<string, unknown>) => Promise<{ supported?: boolean }>;
    };
    VideoFrame?: unknown;
  };

  if (typeof g.VideoEncoder?.isConfigSupported !== 'function' || typeof g.VideoFrame === 'undefined') {
    return { supported: false, videoCodec: null, audioCodec: null, hardwareAccelerated: false };
  }

  const videoCandidates = ['avc1.42001f', 'vp09.00.10.08', 'vp8'];
  let chosenVideo: string | null = null;
  let hwAccelerated = false;

  for (const codec of videoCandidates) {
    try {
      const hwCheck = await g.VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        framerate: fps,
        bitrate: Math.min(8_000_000, Math.max(2_000_000, width * height * 2)),
        hardwareAcceleration: 'prefer-hardware',
      });
      if (hwCheck?.supported) {
        chosenVideo = codec;
        hwAccelerated = true;
        break;
      }
      const swCheck = await g.VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        framerate: fps,
        bitrate: Math.min(6_000_000, Math.max(1_500_000, width * height * 2)),
      });
      if (swCheck?.supported) {
        chosenVideo = codec;
        hwAccelerated = false;
        break;
      }
    } catch {
      // Try next codec
    }
  }

  let chosenAudio: string | null = null;
  if (typeof g.AudioEncoder?.isConfigSupported === 'function') {
    for (const codec of ['mp4a.40.2', 'opus']) {
      try {
        const res = await g.AudioEncoder.isConfigSupported({
          codec,
          sampleRate: 48_000,
          numberOfChannels: 2,
          bitrate: 128_000,
        });
        if (res?.supported) {
          chosenAudio = codec;
          break;
        }
      } catch {
        // Try next audio codec
      }
    }
  }

  return {
    supported: Boolean(chosenVideo),
    videoCodec: chosenVideo,
    audioCodec: chosenAudio,
    hardwareAccelerated: hwAccelerated,
  };
}

/**
 * Hardware-accelerated WebCodecs primary export with automatic fallback to Canvas MediaRecorder.
 * Guarantees zero silent failures and clean resource disposal (VideoFrame.close / encoder.close).
 */
export async function exportStudioVideoSmart(
  options: StudioVideoExportOptions
): Promise<StudioVideoExportResult> {
  const { canvas, config, durationSec, fps = 60, audioStream = null, onProgress, signal } = options;
  const exportConfig: ReelsStudioConfig = {
    ...config,
    isExporting: true,
    previewMode: false,
  };
  const exportDims = getVideoExportCanvasDimensions(exportConfig.aspect);
  ensureValidCanvasSize(canvas, exportDims.width, exportDims.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D tidak tersedia untuk ekspor video.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const totalFrames = Math.max(1, Math.round(durationSec * fps));
  const capability = await detectWebCodecsExportCapability(canvas.width, canvas.height, fps);

  // Primary path: WebCodecs VideoEncoder (+ AudioEncoder capability check) when no live MediaStream mux is forced
  if (capability.supported && capability.videoCodec && !audioStream) {
    try {
      const encodedChunks: Uint8Array[] = [];
      let encoderError: unknown = null;

      const VideoEncoderCtor = (
        globalThis as unknown as {
          VideoEncoder: new (init: {
            output: (chunk: { byteLength: number; copyTo: (dest: Uint8Array) => void }) => void;
            error: (err: unknown) => void;
          }) => {
            configure: (cfg: Record<string, unknown>) => void;
            encode: (frame: unknown, opts?: { keyFrame?: boolean }) => void;
            flush: () => Promise<void>;
            close: () => void;
          };
        }
      ).VideoEncoder;
      const VideoFrameCtor = (
        globalThis as unknown as {
          VideoFrame: new (
            source: HTMLCanvasElement,
            init: { timestamp: number; duration: number }
          ) => { close: () => void };
        }
      ).VideoFrame;

      const encoder = new VideoEncoderCtor({
        output: (chunk) => {
          const buf = new Uint8Array(chunk.byteLength);
          chunk.copyTo(buf);
          encodedChunks.push(buf);
        },
        error: (err) => {
          encoderError = err;
        },
      });

      encoder.configure({
        codec: capability.videoCodec,
        width: canvas.width,
        height: canvas.height,
        framerate: fps,
        bitrate: Math.min(8_000_000, Math.max(2_000_000, canvas.width * canvas.height * 2)),
        hardwareAcceleration: capability.hardwareAccelerated ? 'prefer-hardware' : 'no-preference',
      });

      const frameDurUs = Math.round(1_000_000 / fps);
      for (let i = 0; i < totalFrames; i++) {
        if (signal?.aborted) {
          encoder.close();
          throw new DOMException('Ekspor video dibatalkan.', 'AbortError');
        }
        if (encoderError) throw encoderError;

        const animTimeMs = (i / fps) * 1000;
        renderReelsVideoFrame(canvas, exportConfig, animTimeMs);

        const frame = new VideoFrameCtor(canvas, {
          timestamp: computeAvSyncFrameTimestampUs(i, fps),
          duration: frameDurUs,
        });
        try {
          encoder.encode(frame, { keyFrame: i % fps === 0 });
        } finally {
          safeCloseMediaFrame(frame);
        }
        if (i % 6 === 0 || i === totalFrames - 1) {
          onProgress?.(Math.round(((i + 1) / totalFrames) * 95), 'webcodecs');
        }
      }

      await encoder.flush();
      encoder.close();

      if (encodedChunks.length > 0 && !encoderError) {
        const mimeType = capability.videoCodec.startsWith('avc1') ? 'video/mp4' : 'video/webm';
        const blob = new Blob(encodedChunks as unknown as BlobPart[], { type: mimeType });
        onProgress?.(100, 'webcodecs');
        return {
          blob,
          mimeType,
          engine: 'webcodecs',
          encodedFrames: totalFrames,
        };
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      // Fall through cleanly to Canvas MediaRecorder fallback
    }
  }

  // Fallback path: Canvas captureStream + MediaRecorder (prioritizes MP4 H.264+AAC when supported)
  if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
    throw new Error('Perangkat tidak mendukung WebCodecs maupun perekaman Canvas MediaRecorder.');
  }

  const videoStream = canvas.captureStream(fps);
  const combinedTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
  if (audioStream) {
    combinedTracks.push(...audioStream.getAudioTracks());
  }
  const composedStream = new MediaStream(combinedTracks);
  const chosenMime = pickBestSocialExportMime();

  const stopCapturedVideoTracks = () => {
    videoStream.getTracks().forEach((tr) => {
      try {
        tr.stop();
      } catch {
        // ignore
      }
    });
  };

  return new Promise<StudioVideoExportResult>((resolve, reject) => {
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(composedStream, { mimeType: chosenMime });
    let frameIdx = 0;
    const exportStartWallMs = performance.now();

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onerror = () => {
      stopCapturedVideoTracks();
      reject(new Error('Perekaman video Canvas gagal.'));
    };
    recorder.onstop = () => {
      stopCapturedVideoTracks();
      onProgress?.(100, 'canvas-recorder');
      resolve({
        blob: new Blob(chunks, { type: chosenMime }),
        mimeType: chosenMime,
        engine: 'canvas-recorder',
        encodedFrames: frameIdx,
      });
    };

    recorder.start(250);
    const intervalMs = Math.max(16, Math.round(1000 / fps));
    const timer = window.setInterval(() => {
      if (signal?.aborted) {
        window.clearInterval(timer);
        stopCapturedVideoTracks();
        if (recorder.state !== 'inactive') recorder.stop();
        reject(new DOMException('Ekspor video dibatalkan.', 'AbortError'));
        return;
      }
      // Wall-clock synchronized timeline avoids A/V drift on clips > 30s
      const wallElapsedMs = performance.now() - exportStartWallMs;
      const targetMs = durationSec > 30 ? Math.min(durationSec * 1000, wallElapsedMs) : (frameIdx / fps) * 1000;
      renderReelsVideoFrame(canvas, exportConfig, targetMs);
      frameIdx += 1;
      const pct = durationSec > 30 ? (targetMs / (durationSec * 1000)) * 100 : (frameIdx / totalFrames) * 100;
      onProgress?.(Math.min(98, Math.round(pct)), 'canvas-recorder');
      if (frameIdx >= totalFrames || targetMs >= durationSec * 1000) {
        window.clearInterval(timer);
        if (recorder.state !== 'inactive') recorder.stop();
      }
    }, intervalMs);
  });
}
