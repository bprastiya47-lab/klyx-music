/**
 * KLYX Cam — 12 Pure Deterministic Floating Lyric Filters (K26).
 *
 * Every filter is a deterministic function of `(ctx, filterId, input, tMs, options)`.
 * Uses only standard Canvas 2D primitives (zero `ctx.filter`, zero external font network blocking)
 * so preview and export produce identical frames across Chrome, Safari/iOS, Android WebView, and Electron.
 */

export interface EnhancedLyricWord {
  text: string;
  time: number;
  endTime?: number;
}

export interface EnhancedLyricLine {
  time: number;
  text: string;
  words?: EnhancedLyricWord[];
}

export type LyricFilterId =
  | 'melayang'
  | 'orbit'
  | 'neon'
  | 'gelembung'
  | 'karaoke-pantul'
  | 'glitch-rgb'
  | 'tulisan-tangan'
  | 'kaca'
  | 'bayangan-panjang'
  | 'hujan-huruf'
  | 'dekat-mulut'
  | 'sorot-satu-kata';

export interface LyricFilterMeta {
  id: LyricFilterId;
  name: string;
  tagline: string;
  requiresFace?: boolean;
  defaultPalette: { primary: string; accent: string; bg: string };
}

export const LYRIC_FILTERS: readonly LyricFilterMeta[] = [
  {
    id: 'melayang',
    name: 'Melayang',
    tagline: 'Gerak melayang lembut mengikuti irama',
    defaultPalette: { primary: '#F4F7F4', accent: '#C4F135', bg: 'rgba(11,15,12,0.42)' },
  },
  {
    id: 'orbit',
    name: 'Orbit',
    tagline: 'Lirik mengitari titik fokus dalam lengkung halus',
    defaultPalette: { primary: '#F4F7F4', accent: '#C4F135', bg: 'rgba(11,15,12,0.36)' },
  },
  {
    id: 'neon',
    name: 'Neon',
    tagline: 'Kilau neon berlapis dengan inti terang kontras tinggi',
    defaultPalette: { primary: '#FFFFFF', accent: '#C4F135', bg: 'rgba(11,15,12,0.28)' },
  },
  {
    id: 'gelembung',
    name: 'Gelembung',
    tagline: 'Gelembung kata lembut yang mengapung dinamis',
    defaultPalette: { primary: '#0B0F0C', accent: '#C4F135', bg: 'rgba(244,247,244,0.92)' },
  },
  {
    id: 'karaoke-pantul',
    name: 'Karaoke Pantul',
    tagline: 'Kata aktif memantul dan menyala tepat ketukan',
    defaultPalette: { primary: '#F4F7F4', accent: '#C4F135', bg: 'rgba(11,15,12,0.48)' },
  },
  {
    id: 'glitch-rgb',
    name: 'Glitch RGB',
    tagline: 'Pergeseran kromatik RGB deterministik pada hentakan',
    defaultPalette: { primary: '#FFFFFF', accent: '#00F5D4', bg: 'rgba(11,15,12,0.45)' },
  },
  {
    id: 'tulisan-tangan',
    name: 'Tulisan Tangan',
    tagline: 'Sapuan kaligrafi bertahap seiring vokal berjalan',
    defaultPalette: { primary: '#FFFDF7', accent: '#FACC15', bg: 'rgba(11,15,12,0.40)' },
  },
  {
    id: 'kaca',
    name: 'Kaca',
    tagline: 'Kartu kaca buram bergaya editorial dengan tepi berkilau',
    defaultPalette: { primary: '#F4F7F4', accent: '#C4F135', bg: 'rgba(20,27,22,0.68)' },
  },
  {
    id: 'bayangan-panjang',
    name: 'Bayangan Panjang',
    tagline: 'Tipografi poster tebal dengan ekstrusi bayangan 45°',
    defaultPalette: { primary: '#F4F7F4', accent: '#C4F135', bg: '#0B0F0C' },
  },
  {
    id: 'hujan-huruf',
    name: 'Hujan Huruf',
    tagline: 'Kata berjatuhan berurutan dan mendarat rapi',
    defaultPalette: { primary: '#F4F7F4', accent: '#C4F135', bg: 'rgba(11,15,12,0.44)' },
  },
  {
    id: 'dekat-mulut',
    name: 'Dekat Mulut',
    tagline: 'Mengikuti posisi mulut saat pelacakan wajah aktif',
    requiresFace: true,
    defaultPalette: { primary: '#0B0F0C', accent: '#C4F135', bg: 'rgba(244,247,244,0.94)' },
  },
  {
    id: 'sorot-satu-kata',
    name: 'Sorot Satu Kata',
    tagline: 'Satu kata aktif berukuran sinematik di pusat perhatian',
    defaultPalette: { primary: '#FFFFFF', accent: '#C4F135', bg: 'rgba(11,15,12,0.34)' },
  },
];

export type LyricFontStyle = 'grotesque' | 'mono' | 'script';

export interface FaceAnchorPoint {
  /** Normalized 0..1 canvas X */
  x: number;
  /** Normalized 0..1 canvas Y */
  y: number;
  /** Normalized 0..1 mouth X */
  mouthX: number;
  /** Normalized 0..1 mouth Y */
  mouthY: number;
  /** Normalized face width 0..1 */
  scale: number;
  /** Estimated head pitch (nod up/down) in degrees (-35..35) */
  pitchDeg?: number;
  /** Estimated head yaw (turn left/right) in degrees (-45..45) */
  yawDeg?: number;
  /** Estimated head roll (tilt) in degrees (-35..35) */
  rollDeg?: number;
  /** Normalized camera distance estimate (0 = close, 1 = far) */
  distanceNorm?: number;
  /** Lip-sync mouth openness / vocal activity estimate (0..1) */
  mouthOpen?: number;
  /** Normalized left/right shoulder anchor points (0..1) */
  shoulderLeftX?: number;
  shoulderLeftY?: number;
  shoulderRightX?: number;
  shoulderRightY?: number;
}

export type ArLyricPlacementMode =
  | 'static'
  | 'head-orbit'
  | 'shoulder-side'
  | 'head-tilt-3d'
  | 'mouth-beat-pulse';

export interface ArLyricPlacementMeta {
  id: ArLyricPlacementMode;
  label: string;
  description: string;
}

export const AR_LYRIC_PLACEMENTS: readonly ArLyricPlacementMeta[] = [
  { id: 'static', label: 'Standar', description: 'Posisi seimbang aman di layar' },
  { id: 'head-orbit', label: 'Orbit Kepala', description: 'Lirik mengorbit halus di atas kepala' },
  { id: 'shoulder-side', label: 'Bahu / Samping', description: 'Mengikuti bahu & sisi wajah dinamis' },
  { id: 'head-tilt-3d', label: '3D Perspektif', description: 'Perspektif 3D mengikuti pitch, yaw & roll kepala' },
  { id: 'mouth-beat-pulse', label: 'Lip-Sync Pulse', description: 'Membesar reaktif saat lip-sync & ketukan beat' },
];

export interface ArLyricTransform {
  anchorX: number;
  anchorY: number;
  rotationRad: number;
  skewX: number;
  skewY: number;
  scaleX: number;
  scaleY: number;
  mode: ArLyricPlacementMode;
}

/**
 * Computes deterministic Face-Tracked AR lyric placement transform (position, 3D skew/tilt,
 * shoulder tracking, head orbit, or mouth-beat lip-sync pulse).
 */
export function computeArLyricTransform(
  mode: ArLyricPlacementMode,
  anchor: FaceAnchorPoint | null | undefined,
  width: number,
  height: number,
  beatEnergy: number,
  tMs: number
): ArLyricTransform {
  const safe = computeSafeAreaBox(width, height);
  const beat = Math.max(0, Math.min(1, beatEnergy));
  const tSec = tMs / 1000;

  // Fallback baseline when no face anchor or static mode
  const fallbackX = anchor ? anchor.x * width : width * 0.5;
  const fallbackY = anchor
    ? Math.max(safe.top + 36, (anchor.y - 0.14) * height)
    : height * 0.62;

  if (mode === 'static') {
    return {
      anchorX: fallbackX,
      anchorY: fallbackY,
      rotationRad: 0,
      skewX: 0,
      skewY: 0,
      scaleX: 1,
      scaleY: 1,
      mode,
    };
  }

  const fx = anchor ? anchor.x : 0.5;
  const fy = anchor ? anchor.y : 0.48;
  const fScale = anchor ? Math.max(0.12, Math.min(0.65, anchor.scale)) : 0.25;
  const pitchRad = ((anchor?.pitchDeg ?? 0) * Math.PI) / 180;
  const yawRad = ((anchor?.yawDeg ?? 0) * Math.PI) / 180;
  const rollRad = ((anchor?.rollDeg ?? 0) * Math.PI) / 180;
  const distScale = anchor?.distanceNorm !== undefined
    ? Math.max(0.82, Math.min(1.22, 1.18 - anchor.distanceNorm * 0.36))
    : 1;
  const mouthOpen = Math.max(0, Math.min(1, anchor?.mouthOpen ?? beat * 0.6));

  switch (mode) {
    case 'head-orbit': {
      // Elliptical halo orbiting above the crown of the head
      const orbitRx = Math.max(width * 0.09, fScale * width * 0.55);
      const orbitRy = Math.max(height * 0.024, fScale * height * 0.09);
      const orbitAngle = tSec * 1.45 + yawRad * 1.6;
      const crownY = (fy - fScale * 0.92) * height;
      const rawX = fx * width + Math.cos(orbitAngle) * orbitRx;
      const rawY = crownY + Math.sin(orbitAngle) * orbitRy;
      const clamped = clampPointToSafeArea(rawX, rawY, safe, safe.width * 0.14, 48);
      const depthScale = (0.94 + 0.12 * (0.5 + 0.5 * Math.sin(orbitAngle))) * distScale;
      return {
        anchorX: clamped.x,
        anchorY: clamped.y,
        rotationRad: rollRad * 0.55 + Math.cos(orbitAngle) * 0.04,
        skewX: Math.sin(orbitAngle) * 0.06,
        skewY: 0,
        scaleX: depthScale,
        scaleY: depthScale,
        mode,
      };
    }

    case 'shoulder-side': {
      // Automatically picks the open side of the frame relative to face X
      const useRightShoulder = fx <= 0.52;
      const sx = useRightShoulder
        ? (anchor?.shoulderRightX ?? Math.min(0.86, fx + fScale * 0.92))
        : (anchor?.shoulderLeftX ?? Math.max(0.14, fx - fScale * 0.92));
      const sy = useRightShoulder
        ? (anchor?.shoulderRightY ?? Math.min(0.78, fy + fScale * 0.72))
        : (anchor?.shoulderLeftY ?? Math.min(0.78, fy + fScale * 0.72));
      const floatY = Math.sin(tSec * 2.2) * 8;
      const clamped = clampPointToSafeArea(sx * width, sy * height + floatY, safe, safe.width * 0.18, 52);
      return {
        anchorX: clamped.x,
        anchorY: clamped.y,
        rotationRad: rollRad * 0.35 + (useRightShoulder ? -0.03 : 0.03),
        skewX: 0,
        skewY: 0,
        scaleX: 0.92 * distScale,
        scaleY: 0.92 * distScale,
        mode,
      };
    }

    case 'head-tilt-3d': {
      // 3D perspective shear & roll driven by real-time head pitch, yaw, roll, and camera distance
      const rawX = (fx + Math.sin(yawRad) * 0.12) * width;
      const rawY = (fy - fScale * 0.72 + Math.sin(pitchRad) * 0.08) * height;
      const clamped = clampPointToSafeArea(rawX, rawY, safe, safe.width * 0.15, 56);
      const foreshortenX = Math.max(0.78, Math.cos(yawRad * 0.85));
      const foreshortenY = Math.max(0.84, Math.cos(pitchRad * 0.85));
      return {
        anchorX: clamped.x,
        anchorY: clamped.y,
        rotationRad: rollRad,
        skewX: Math.max(-0.34, Math.min(0.34, Math.sin(yawRad) * 0.36)),
        skewY: Math.max(-0.22, Math.min(0.22, Math.sin(pitchRad) * 0.24)),
        scaleX: foreshortenX * distScale,
        scaleY: foreshortenY * distScale,
        mode,
      };
    }

    case 'mouth-beat-pulse': {
      // Anchors near mouth/lower chin and pulses energetically during lip-sync + bass beat
      const mx = (anchor?.mouthX ?? fx) * width;
      const my = ((anchor?.mouthY ?? fy + 0.08) + 0.085) * height;
      const clamped = clampPointToSafeArea(mx, my, safe, safe.width * 0.14, 52);
      const pulse = 1 + mouthOpen * 0.26 + beat * 0.22;
      return {
        anchorX: clamped.x,
        anchorY: clamped.y,
        rotationRad: rollRad * 0.4,
        skewX: 0,
        skewY: 0,
        scaleX: Math.min(1.42, pulse * distScale),
        scaleY: Math.min(1.42, pulse * distScale),
        mode,
      };
    }
  }
}

export interface ActiveLyricInput {
  activeLine: string;
  prevLine: string;
  nextLine: string;
  words: string[];
  activeWordIndex: number;
  /** 0..1 progress within active line */
  lineProgress: number;
}

export interface LyricFilterRenderOptions {
  width: number;
  height: number;
  /** 0.75 .. 1.4 font scale */
  sizeScale?: number;
  fontStyle?: LyricFontStyle;
  primaryColor?: string;
  accentColor?: string;
  /** 0..1 beat energy from WebAudio analyser */
  beatEnergy?: number;
  /** Optional smoothed face anchor in normalized 0..1 canvas coordinates */
  faceAnchor?: FaceAnchorPoint | null;
  /** Optional Face-Tracked AR lyric placement mode */
  arPlacementMode?: ArLyricPlacementMode;
  /** Particle multiplier (for thermal/FPS eco mode) */
  particleMultiplier?: number;
}

export interface LyricFilterAvailability {
  available: boolean;
  reason?: string;
}

export interface SafeAreaBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export const SAFE_AREA_HORIZONTAL_MARGIN = 0.06;
export const SAFE_AREA_TOP_MARGIN = 0.14;
export const SAFE_AREA_BOTTOM_MARGIN = 0.22;
export const MAX_LYRIC_WRAP_LINES = 3;

export function getFilterAvailability(
  filterId: LyricFilterId,
  faceAnchor: FaceAnchorPoint | null | undefined,
  faceTrackingEnabled: boolean
): LyricFilterAvailability {
  if (filterId === 'dekat-mulut') {
    if (!faceTrackingEnabled) {
      return {
        available: false,
        reason: 'Aktifkan Pelacakan Wajah (di perangkat) untuk memakai filter Dekat Mulut.',
      };
    }
    if (!faceAnchor) {
      return {
        available: false,
        reason: 'Wajah belum terdeteksi — arahkan kamera ke wajah atau pilih filter lain.',
      };
    }
  }
  return { available: true };
}

export function computeSafeAreaBox(width: number, height: number): SafeAreaBox {
  const left = Math.round(width * SAFE_AREA_HORIZONTAL_MARGIN);
  const right = Math.round(width * (1 - SAFE_AREA_HORIZONTAL_MARGIN));
  const top = Math.round(height * SAFE_AREA_TOP_MARGIN);
  const bottom = Math.round(height * (1 - SAFE_AREA_BOTTOM_MARGIN));
  return {
    left,
    right,
    top,
    bottom,
    width: Math.max(40, right - left),
    height: Math.max(40, bottom - top),
  };
}

export function clampPointToSafeArea(
  x: number,
  y: number,
  safe: SafeAreaBox,
  padX = 0,
  padY = 0
): { x: number; y: number } {
  const minX = Math.min(safe.right, safe.left + padX);
  const maxX = Math.max(safe.left, safe.right - padX);
  const minY = Math.min(safe.bottom, safe.top + padY);
  const maxY = Math.max(safe.top, safe.bottom - padY);
  return {
    x: Math.max(minX, Math.min(maxX, x)),
    y: Math.max(minY, Math.min(maxY, y)),
  };
}

export function resolveFontFamily(style: LyricFontStyle = 'grotesque'): string {
  switch (style) {
    case 'mono':
      return '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    case 'script':
      return 'Georgia, "Times New Roman", "Brush Script MT", serif';
    case 'grotesque':
    default:
      return '"Outfit", "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  }
}

/**
 * Wraps lyric text cleanly into at most `maxLines` (default 3) lines,
 * safely breaking extra-long Javanese/Sundanese compound words when needed (K26).
 */
export function wrapLyricText(
  ctx: Pick<CanvasRenderingContext2D, 'measureText'>,
  text: string,
  maxWidth: number,
  maxLines = MAX_LYRIC_WRAP_LINES
): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const limitW = Math.max(48, maxWidth);
  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  const pushSegment = (word: string) => {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= limitW) {
      current = candidate;
      return;
    }
    if (current) {
      lines.push(current);
      current = '';
    }
    if (ctx.measureText(word).width <= limitW) {
      current = word;
      return;
    }
    // Break very long single word (e.g., Javanese/Sundanese agglutinative words)
    let chunk = '';
    for (const ch of word) {
      if (ctx.measureText(chunk + ch).width > limitW && chunk.length > 0) {
        lines.push(chunk + '-');
        chunk = ch;
      } else {
        chunk += ch;
      }
    }
    current = chunk;
  };

  for (const w of words) {
    pushSegment(w);
  }
  if (current) lines.push(current);

  if (lines.length <= maxLines) return lines;
  const trimmed = lines.slice(0, maxLines);
  const last = trimmed[maxLines - 1];
  trimmed[maxLines - 1] = last.endsWith('…') ? last : `${last.slice(0, Math.max(1, last.length - 1))}…`;
  return trimmed;
}

/**
 * Pure deterministic selector returning the active line, neighbor lines, words, and active word index at `tMs`.
 */
export function selectActiveLyricInput(
  lines: readonly EnhancedLyricLine[],
  tMs: number
): ActiveLyricInput {
  if (!lines || lines.length === 0) {
    return {
      activeLine: '',
      prevLine: '',
      nextLine: '',
      words: [],
      activeWordIndex: 0,
      lineProgress: 0,
    };
  }

  const sec = Math.max(0, tMs / 1000);
  let activeIdx = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].time <= sec) {
      activeIdx = i;
    } else {
      break;
    }
  }

  const line = lines[activeIdx];
  const prevLine = activeIdx > 0 ? lines[activeIdx - 1].text : '';
  const nextLine = activeIdx + 1 < lines.length ? lines[activeIdx + 1].text : '';
  const startSec = line.time;
  const endSec =
    activeIdx + 1 < lines.length
      ? Math.max(startSec + 0.4, lines[activeIdx + 1].time)
      : startSec + 3.6;
  const lineProgress = Math.max(0, Math.min(1, (sec - startSec) / Math.max(0.25, endSec - startSec)));

  const timedWords = line.words && line.words.length > 0 ? line.words : null;
  const words = timedWords
    ? timedWords.map((w) => w.text)
    : line.text.trim().split(/\s+/).filter(Boolean);

  let activeWordIndex = 0;
  if (timedWords) {
    for (let i = 0; i < timedWords.length; i++) {
      if (timedWords[i].time <= sec) {
        activeWordIndex = i;
      } else {
        break;
      }
    }
  } else if (words.length > 0) {
    activeWordIndex = Math.min(words.length - 1, Math.floor(lineProgress * words.length));
  }

  return {
    activeLine: line.text,
    prevLine,
    nextLine,
    words,
    activeWordIndex,
    lineProgress,
  };
}

function drawRoundedRectPath(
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
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawTextWithContrast(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fill: string,
  strokeColor = 'rgba(11, 15, 12, 0.78)',
  strokeWidth = 6
): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineWidth = strokeWidth;
  ctx.strokeStyle = strokeColor;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/**
 * Pure deterministic renderer for all 12 KLYX Cam floating lyric filters (K26).
 * Returns `{ drawn: boolean; fallbackReason?: string }` so callers and tests can assert exact behavior.
 */
export function renderLyricFilter(
  ctx: CanvasRenderingContext2D,
  filterId: LyricFilterId,
  input: ActiveLyricInput,
  tMs: number,
  options: LyricFilterRenderOptions
): { drawn: boolean; fallbackReason?: string } {
  if (!input.activeLine.trim()) {
    return { drawn: false };
  }

  const { width, height } = options;
  const safe = computeSafeAreaBox(width, height);
  const scale = Math.max(0.7, Math.min(1.45, options.sizeScale ?? 1));
  const beat = Math.max(0, Math.min(1, options.beatEnergy ?? 0));
  const meta = LYRIC_FILTERS.find((f) => f.id === filterId) ?? LYRIC_FILTERS[0];
  const primary = options.primaryColor || meta.defaultPalette.primary;
  const accent = options.accentColor || meta.defaultPalette.accent;
  const fontFamily = resolveFontFamily(options.fontStyle);
  const baseFontSize = Math.round(Math.min(width, height) * 0.052 * scale);
  const tSec = tMs / 1000;

  // Special guard for Dekat Mulut when no face anchor is available (K26)
  if (filterId === 'dekat-mulut' && !options.faceAnchor) {
    return {
      drawn: false,
      fallbackReason: 'Filter Dekat Mulut membutuhkan pelacakan wajah aktif.',
    };
  }

  // Anchor coordinates & optional Face-Tracked AR placement transform
  const arMode: ArLyricPlacementMode = options.arPlacementMode ?? 'static';
  const arTransform = computeArLyricTransform(
    arMode,
    options.faceAnchor,
    width,
    height,
    beat,
    tMs
  );
  const rawAnchorX = arTransform.anchorX;
  const rawAnchorY = arTransform.anchorY;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Apply 3D head-pose / AR transform around anchor point when an AR mode is active
  if (
    arMode !== 'static' &&
    (Math.abs(arTransform.rotationRad) > 0.001 ||
      Math.abs(arTransform.skewX) > 0.001 ||
      Math.abs(arTransform.skewY) > 0.001 ||
      Math.abs(arTransform.scaleX - 1) > 0.005 ||
      Math.abs(arTransform.scaleY - 1) > 0.005)
  ) {
    ctx.translate(rawAnchorX, rawAnchorY);
    if (Math.abs(arTransform.rotationRad) > 0.001) {
      ctx.rotate(arTransform.rotationRad);
    }
    if (
      typeof ctx.transform === 'function' &&
      (Math.abs(arTransform.skewX) > 0.001 || Math.abs(arTransform.skewY) > 0.001)
    ) {
      ctx.transform(1, arTransform.skewY, arTransform.skewX, 1, 0, 0);
    }
    ctx.scale(arTransform.scaleX, arTransform.scaleY);
    ctx.translate(-rawAnchorX, -rawAnchorY);
  }

  switch (filterId) {
    case 'melayang': {
      ctx.font = `800 ${baseFontSize}px ${fontFamily}`;
      const lines = wrapLyricText(ctx, input.activeLine, safe.width * 0.92);
      const lineH = baseFontSize * 1.25;
      const floatY = Math.sin(tSec * 2.1) * (baseFontSize * 0.22);
      const breath = 1 + Math.sin(tSec * 2.8) * 0.025 + beat * 0.04;
      const anchor = clampPointToSafeArea(
        rawAnchorX,
        rawAnchorY + floatY,
        safe,
        safe.width * 0.1,
        (lines.length * lineH) / 2
      );

      ctx.translate(anchor.x, anchor.y);
      ctx.scale(breath, breath);

      if (input.prevLine) {
        ctx.save();
        ctx.font = `600 ${Math.round(baseFontSize * 0.62)}px ${fontFamily}`;
        ctx.globalAlpha = 0.45;
        drawTextWithContrast(ctx, input.prevLine, 0, -(lines.length * lineH) / 2 - baseFontSize * 0.85, primary, 'rgba(0,0,0,0.6)', 4);
        ctx.restore();
      }

      lines.forEach((line, idx) => {
        const y = (idx - (lines.length - 1) / 2) * lineH;
        drawTextWithContrast(ctx, line, 0, y, primary, 'rgba(11,15,12,0.82)', 7);
      });
      break;
    }

    case 'orbit': {
      ctx.font = `800 ${Math.round(baseFontSize * 0.94)}px ${fontFamily}`;
      const words = input.words.slice(0, 8);
      const center = clampPointToSafeArea(
        rawAnchorX,
        options.faceAnchor ? options.faceAnchor.y * height : height * 0.56,
        safe,
        safe.width * 0.25,
        safe.height * 0.2
      );
      const radiusX = Math.min(safe.width * 0.36, width * 0.34);
      const radiusY = Math.min(safe.height * 0.16, height * 0.12);

      words.forEach((word, i) => {
        const angle = -Math.PI * 0.85 + (i / Math.max(1, words.length - 1)) * Math.PI * 0.7 + Math.sin(tSec * 1.4 + i * 0.5) * 0.06;
        const wx = center.x + Math.cos(angle) * radiusX;
        const wy = center.y + Math.sin(angle) * radiusY;
        const clamped = clampPointToSafeArea(wx, wy, safe, 40, 24);
        const isActive = i === input.activeWordIndex;
        ctx.save();
        ctx.translate(clamped.x, clamped.y);
        ctx.rotate(Math.cos(angle) * 0.16);
        ctx.font = `${isActive ? 900 : 700} ${Math.round(baseFontSize * (isActive ? 1.06 + beat * 0.08 : 0.78))}px ${fontFamily}`;
        ctx.globalAlpha = isActive ? 1 : 0.65;
        drawTextWithContrast(ctx, word, 0, 0, isActive ? accent : primary, 'rgba(11,15,12,0.85)', 6);
        ctx.restore();
      });
      break;
    }

    case 'neon': {
      ctx.font = `900 ${baseFontSize}px ${fontFamily}`;
      const lines = wrapLyricText(ctx, input.activeLine, safe.width * 0.9);
      const lineH = baseFontSize * 1.24;
      const anchor = clampPointToSafeArea(rawAnchorX, rawAnchorY, safe, 40, (lines.length * lineH) / 2);
      const pulse = 0.78 + 0.22 * Math.sin(tSec * 6.2) + beat * 0.2;

      lines.forEach((line, idx) => {
        const y = anchor.y + (idx - (lines.length - 1) / 2) * lineH;
        // Multi-layer deterministic glow without ctx.filter
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.strokeStyle = accent;
        ctx.globalAlpha = Math.min(0.45, 0.25 * pulse);
        ctx.lineWidth = 20;
        ctx.strokeText(line, anchor.x, y);
        ctx.globalAlpha = Math.min(0.75, 0.5 * pulse);
        ctx.lineWidth = 10;
        ctx.strokeText(line, anchor.x, y);
        ctx.globalAlpha = 1;
        ctx.fillStyle = primary;
        ctx.fillText(line, anchor.x, y);
        ctx.restore();
      });
      break;
    }

    case 'gelembung': {
      ctx.font = `800 ${Math.round(baseFontSize * 0.88)}px ${fontFamily}`;
      const lines = wrapLyricText(ctx, input.activeLine, safe.width * 0.82);
      const lineH = baseFontSize * 1.48;
      const anchor = clampPointToSafeArea(rawAnchorX, rawAnchorY, safe, 40, (lines.length * lineH) / 2);

      lines.forEach((line, idx) => {
        const bobX = Math.sin(tSec * 2.2 + idx * 1.3) * 10;
        const bobY = Math.cos(tSec * 2.7 + idx * 0.9) * 6;
        const tw = Math.min(safe.width * 0.92, ctx.measureText(line).width + 44);
        const th = baseFontSize * 1.32;
        const bx = anchor.x + bobX - tw / 2;
        const by = anchor.y + bobY + (idx - (lines.length - 1) / 2) * lineH - th / 2;

        ctx.save();
        drawRoundedRectPath(ctx, bx, by, tw, th, th / 2);
        ctx.fillStyle = idx === 0 ? accent : meta.defaultPalette.bg;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(11,15,12,0.18)';
        ctx.stroke();
        ctx.fillStyle = '#0B0F0C';
        ctx.fillText(line, anchor.x + bobX, by + th / 2 + 1);
        ctx.restore();
      });
      break;
    }

    case 'karaoke-pantul': {
      ctx.font = `800 ${baseFontSize}px ${fontFamily}`;
      const words = input.words.slice(0, 12);
      const lines = wrapLyricText(ctx, words.join(' '), safe.width * 0.9);
      const lineH = baseFontSize * 1.32;
      const anchor = clampPointToSafeArea(rawAnchorX, rawAnchorY, safe, 40, (lines.length * lineH) / 2);
      let globalWordCursor = 0;

      lines.forEach((line, lineIdx) => {
        const lineWords = line.split(' ');
        const totalW = ctx.measureText(line).width;
        let cursorX = anchor.x - totalW / 2;
        const baseY = anchor.y + (lineIdx - (lines.length - 1) / 2) * lineH;

        ctx.textAlign = 'left';
        lineWords.forEach((w) => {
          const idx = globalWordCursor++;
          const isCurrent = idx === input.activeWordIndex;
          const isPassed = idx < input.activeWordIndex;
          const bounce = isCurrent
            ? -Math.abs(Math.sin(tSec * 9.5)) * (baseFontSize * 0.28) - beat * 8
            : 0;
          const wordColor = isCurrent ? accent : isPassed ? primary : 'rgba(244,247,244,0.58)';
          drawTextWithContrast(ctx, w, cursorX, baseY + bounce, wordColor, 'rgba(11,15,12,0.85)', 6);
          cursorX += ctx.measureText(`${w} `).width;
        });
      });
      ctx.textAlign = 'center';
      break;
    }

    case 'glitch-rgb': {
      ctx.font = `900 ${baseFontSize}px ${resolveFontFamily('mono')}`;
      const lines = wrapLyricText(ctx, input.activeLine.toUpperCase(), safe.width * 0.9);
      const lineH = baseFontSize * 1.24;
      const anchor = clampPointToSafeArea(rawAnchorX, rawAnchorY, safe, 40, (lines.length * lineH) / 2);
      const phase = Math.floor(tMs / 90);
      const jitter = ((phase * 37) % 11) - 5;
      const split = (4 + beat * 8) * (phase % 3 === 0 ? 1.4 : 0.75);

      lines.forEach((line, idx) => {
        const y = anchor.y + (idx - (lines.length - 1) / 2) * lineH;
        ctx.save();
        ctx.globalAlpha = 0.75;
        ctx.fillStyle = '#FF2E93';
        ctx.fillText(line, anchor.x - split, y + (idx % 2 === 0 ? 1 : -1));
        ctx.fillStyle = '#00F5D4';
        ctx.fillText(line, anchor.x + split, y - (idx % 2 === 0 ? 1 : -1));
        ctx.globalAlpha = 1;
        drawTextWithContrast(ctx, line, anchor.x + (phase % 5 === 0 ? jitter : 0), y, primary, 'rgba(0,0,0,0.85)', 5);
        ctx.restore();
      });
      break;
    }

    case 'tulisan-tangan': {
      const scriptSize = Math.round(baseFontSize * 1.06);
      ctx.font = `italic 700 ${scriptSize}px ${resolveFontFamily('script')}`;
      const lines = wrapLyricText(ctx, input.activeLine, safe.width * 0.88);
      const lineH = scriptSize * 1.28;
      const anchor = clampPointToSafeArea(rawAnchorX, rawAnchorY, safe, 40, (lines.length * lineH) / 2);
      const reveal = Math.max(0.18, Math.min(1, input.lineProgress * 1.25));

      lines.forEach((line, idx) => {
        const y = anchor.y + (idx - (lines.length - 1) / 2) * lineH;
        const lineW = ctx.measureText(line).width + 24;
        ctx.save();
        ctx.beginPath();
        ctx.rect(anchor.x - lineW / 2, y - scriptSize, lineW * reveal, scriptSize * 2);
        ctx.clip();
        drawTextWithContrast(ctx, line, anchor.x, y, primary, 'rgba(11,15,12,0.75)', 5);
        ctx.restore();
      });

      // Decorative underline flourish
      const underlineW = Math.min(safe.width * 0.5, 240) * reveal;
      const underlineY = anchor.y + (lines.length * lineH) / 2 + 12;
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(anchor.x - underlineW / 2, underlineY);
      ctx.quadraticCurveTo(anchor.x, underlineY + 8, anchor.x + underlineW / 2, underlineY - 2);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'kaca': {
      ctx.font = `700 ${Math.round(baseFontSize * 0.92)}px ${fontFamily}`;
      const lines = wrapLyricText(ctx, input.activeLine, safe.width * 0.82);
      const lineH = baseFontSize * 1.26;
      const cardW = Math.min(safe.width * 0.94, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 64);
      const cardH = lines.length * lineH + 44;
      const anchor = clampPointToSafeArea(rawAnchorX, rawAnchorY, safe, cardW / 2, cardH / 2);
      const x = anchor.x - cardW / 2;
      const y = anchor.y - cardH / 2;

      ctx.save();
      drawRoundedRectPath(ctx, x, y, cardW, cardH, 26);
      ctx.fillStyle = meta.defaultPalette.bg;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.stroke();

      // Top specular glass sheen
      const sheen = ctx.createLinearGradient(x, y, x, y + cardH * 0.45);
      sheen.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
      sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
      drawRoundedRectPath(ctx, x + 2, y + 2, cardW - 4, cardH * 0.45, 24);
      ctx.fillStyle = sheen;
      ctx.fill();

      // Accent top bar
      ctx.fillStyle = accent;
      drawRoundedRectPath(ctx, anchor.x - 24, y + 10, 48, 4, 2);
      ctx.fill();

      ctx.fillStyle = primary;
      lines.forEach((line, idx) => {
        const ly = anchor.y + (idx - (lines.length - 1) / 2) * lineH + 4;
        ctx.fillText(line, anchor.x, ly);
      });
      ctx.restore();
      break;
    }

    case 'bayangan-panjang': {
      ctx.font = `900 ${Math.round(baseFontSize * 1.04)}px ${fontFamily}`;
      const lines = wrapLyricText(ctx, input.activeLine.toUpperCase(), safe.width * 0.88);
      const lineH = baseFontSize * 1.24;
      const anchor = clampPointToSafeArea(rawAnchorX, rawAnchorY, safe, 40, (lines.length * lineH) / 2);
      const depthSteps = Math.max(4, Math.round(12 * (options.particleMultiplier ?? 1)));

      lines.forEach((line, idx) => {
        const y = anchor.y + (idx - (lines.length - 1) / 2) * lineH;
        for (let d = depthSteps; d >= 1; d--) {
          ctx.fillStyle = d === depthSteps ? 'rgba(11,15,12,0.55)' : 'rgba(11,15,12,0.88)';
          ctx.fillText(line, anchor.x + d * 1.5, y + d * 1.5);
        }
        ctx.fillStyle = idx === 0 ? accent : primary;
        ctx.fillText(line, anchor.x, y);
      });
      break;
    }

    case 'hujan-huruf': {
      ctx.font = `800 ${Math.round(baseFontSize * 0.94)}px ${fontFamily}`;
      const lines = wrapLyricText(ctx, input.activeLine, safe.width * 0.9);
      const lineH = baseFontSize * 1.3;
      const anchor = clampPointToSafeArea(rawAnchorX, rawAnchorY, safe, 40, (lines.length * lineH) / 2);

      lines.forEach((line, lIdx) => {
        const tokens = line.split(' ');
        const totalW = ctx.measureText(line).width;
        let cx = anchor.x - totalW / 2;
        const baseY = anchor.y + (lIdx - (lines.length - 1) / 2) * lineH;
        ctx.textAlign = 'left';

        tokens.forEach((tok, wIdx) => {
          const stagger = (lIdx * 4 + wIdx) * 0.08;
          const localP = Math.max(0, Math.min(1, (input.lineProgress - stagger * 0.5) / 0.35));
          const easeOut = 1 - Math.pow(1 - localP, 3);
          const dropY = (1 - easeOut) * -72;
          ctx.save();
          ctx.globalAlpha = 0.25 + 0.75 * easeOut;
          drawTextWithContrast(
            ctx,
            tok,
            cx,
            baseY + dropY,
            wIdx === input.activeWordIndex % Math.max(1, tokens.length) ? accent : primary,
            'rgba(11,15,12,0.85)',
            6
          );
          ctx.restore();
          cx += ctx.measureText(`${tok} `).width;
        });
      });
      ctx.textAlign = 'center';
      break;
    }

    case 'dekat-mulut': {
      const face = options.faceAnchor!;
      ctx.font = `800 ${Math.round(baseFontSize * 0.84)}px ${fontFamily}`;
      const lines = wrapLyricText(ctx, input.activeLine, safe.width * 0.62, 2);
      const lineH = baseFontSize * 1.16;
      const bubbleW = Math.min(safe.width * 0.74, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 44);
      const bubbleH = lines.length * lineH + 28;
      const targetX = face.mouthX * width + bubbleW * 0.28;
      const targetY = face.mouthY * height - bubbleH * 0.75;
      const clamped = clampPointToSafeArea(targetX, targetY, safe, bubbleW / 2, bubbleH / 2);
      const bx = clamped.x - bubbleW / 2;
      const by = clamped.y - bubbleH / 2;

      ctx.save();
      drawRoundedRectPath(ctx, bx, by, bubbleW, bubbleH, 22);
      ctx.fillStyle = meta.defaultPalette.bg;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = accent;
      ctx.stroke();

      // Tail pointing toward mouth
      ctx.beginPath();
      ctx.moveTo(bx + 24, by + bubbleH - 1);
      ctx.lineTo(bx + 12, by + bubbleH + 14);
      ctx.lineTo(bx + 42, by + bubbleH - 1);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#0B0F0C';
      lines.forEach((line, idx) => {
        ctx.fillText(line, clamped.x, clamped.y + (idx - (lines.length - 1) / 2) * lineH);
      });
      ctx.restore();
      break;
    }

    case 'sorot-satu-kata': {
      const word = input.words[input.activeWordIndex] || input.activeLine.split(' ')[0] || '';
      const heroSize = Math.round(baseFontSize * (1.72 + beat * 0.14));
      ctx.font = `900 ${heroSize}px ${fontFamily}`;
      const anchor = clampPointToSafeArea(rawAnchorX, rawAnchorY, safe, 48, heroSize);

      // Fit wide single word inside safe area
      const measured = ctx.measureText(word).width;
      const fitScale = measured > safe.width * 0.92 ? (safe.width * 0.92) / measured : 1;

      if (input.activeWordIndex > 0) {
        const prevW = input.words[input.activeWordIndex - 1];
        ctx.save();
        ctx.font = `700 ${Math.round(baseFontSize * 0.7)}px ${fontFamily}`;
        ctx.globalAlpha = 0.42;
        drawTextWithContrast(ctx, prevW, anchor.x, anchor.y - heroSize * 0.72, primary, 'rgba(0,0,0,0.65)', 4);
        ctx.restore();
      }

      ctx.save();
      ctx.translate(anchor.x, anchor.y);
      ctx.scale(fitScale, fitScale);
      drawTextWithContrast(ctx, word, 0, 0, accent, 'rgba(11,15,12,0.9)', 9);
      ctx.restore();

      if (input.activeWordIndex + 1 < input.words.length) {
        const nextW = input.words[input.activeWordIndex + 1];
        ctx.save();
        ctx.font = `700 ${Math.round(baseFontSize * 0.7)}px ${fontFamily}`;
        ctx.globalAlpha = 0.42;
        drawTextWithContrast(ctx, nextW, anchor.x, anchor.y + heroSize * 0.72, primary, 'rgba(0,0,0,0.65)', 4);
        ctx.restore();
      }
      break;
    }
  }

  ctx.restore();
  return { drawn: true };
}
