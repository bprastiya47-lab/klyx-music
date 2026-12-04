/**
 * TAKT Studio v5.1 — Magazine / Editorial Quality On-Device Story & Poster Renderer (S19).
 * - Blurred Dominant-Color Album Mesh + Subtle Film Grain
 * - True Multi-Line Word Wrapping (titles & lyrics never clipped mid-word)
 * - Frosted Glass Player Card with deep drop shadow, mini progress bar & live waveform
 * - Natural 3-Layer Depth Cutout Effect (border background color + edge-aware feathering)
 * - 5 Premium Templates & 15s Animated WebM Story support
 */

export type StudioAspectRatio = '9:16' | '1:1';
export type StudioCreationMode = 'lyric-card' | 'multi-track' | 'photo-depth';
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

export interface StudioPosterConfig {
  aspect: StudioAspectRatio;
  template: StudioTemplateId;
  mode?: StudioCreationMode;
  trackTitle: string;
  artist: string;
  lyricLines: string[]; // 1..5 lines
  tracks?: StudioTrackItem[]; // 1..5 tracks for multi-track mode
  coverImage?: HTMLImageElement | null;
  accentHex?: string;
  backgroundPhoto?: HTMLImageElement | null;
  enableDepthCutout?: boolean;
  cutoutSoftness?: number; // 0..100 (default 55)
  cardVerticalPos?: number; // 15..85 percentage (default 54)
}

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

export const STUDIO_TEMPLATES: readonly StudioTemplateMeta[] = [
  {
    id: 'warm-charcoal',
    name: 'Warm Charcoal',
    bg: '#090909',
    bgSecondary: '#18231B',
    meshGlow: 'rgba(255, 255, 255, 0.24)',
    fg: '#F5F5F2',
    muted: 'rgba(237,235,227,0.70)',
    accent: '#FFFFFF',
    cardBg: 'rgba(16, 23, 18, 0.78)',
    cardBorder: 'rgba(255, 255, 255, 0.16)',
    isLight: false,
  },
  {
    id: 'spotify-editorial',
    name: 'Spotify Editorial',
    bg: '#0F2217',
    bgSecondary: '#07100B',
    meshGlow: 'rgba(140, 235, 110, 0.28)',
    fg: '#FAF9F4',
    muted: 'rgba(250,249,244,0.74)',
    accent: '#FFFFFF',
    cardBg: 'rgba(10, 18, 13, 0.84)',
    cardBorder: 'rgba(255, 255, 255, 0.34)',
    isLight: false,
  },
  {
    id: 'vinyl-glass',
    name: 'Vinyl Glass',
    bg: '#111417',
    bgSecondary: '#1D2228',
    meshGlow: 'rgba(216, 242, 121, 0.18)',
    fg: '#F2F0E8',
    muted: 'rgba(242,240,232,0.68)',
    accent: '#E4E4E7',
    cardBg: 'rgba(255, 255, 255, 0.10)',
    cardBorder: 'rgba(255, 255, 255, 0.26)',
    isLight: false,
  },
  {
    id: 'neon-lime',
    name: 'Neon Lime',
    bg: '#0D0D0D',
    bgSecondary: '#16280E',
    meshGlow: 'rgba(196, 242, 73, 0.32)',
    fg: '#F6FAEE',
    muted: 'rgba(246,250,238,0.74)',
    accent: '#FFFFFF',
    cardBg: 'rgba(196, 242, 73, 0.11)',
    cardBorder: 'rgba(196, 242, 73, 0.55)',
    isLight: false,
  },
  {
    id: 'polaroid-story',
    name: 'Polaroid Story',
    bg: '#F4F0E6',
    bgSecondary: '#E7E0CF',
    meshGlow: 'rgba(76, 107, 20, 0.14)',
    fg: '#141915',
    muted: 'rgba(20,25,21,0.65)',
    accent: '#4C6B14',
    cardBg: 'rgba(255, 255, 255, 0.90)',
    cardBorder: 'rgba(20, 25, 21, 0.14)',
    isLight: true,
  },
];

export function getStudioTemplate(id: StudioTemplateId): StudioTemplateMeta {
  return STUDIO_TEMPLATES.find((t) => t.id === id) || STUDIO_TEMPLATES[0];
}

export function getStudioDimensions(aspect: StudioAspectRatio): { width: number; height: number } {
  return aspect === '9:16' ? { width: 1080, height: 1920 } : { width: 1080, height: 1080 };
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

function drawSubtleFilmGrain(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.save();
  ctx.globalAlpha = 0.045;
  let seed = 987654321;
  const next = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  const step = 12;
  for (let i = 0; i < 1400; i++) {
    const x = Math.floor(next() * (width / step)) * step;
    const y = Math.floor(next() * (height / step)) * step;
    ctx.fillStyle = next() > 0.5 ? '#FFFFFF' : '#000000';
    ctx.fillRect(x, y, 3, 3);
  }
  ctx.restore();
}

function drawBlurredAlbumMeshBg(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  tpl: StudioTemplateMeta,
  coverImg: HTMLImageElement | null | undefined
): void {
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, tpl.bg);
  bgGrad.addColorStop(1, tpl.bgSecondary);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Blurred dominant-color album mesh when HD cover is available
  if (coverImg && coverImg.naturalWidth > 0 && coverImg.naturalHeight > 0 && !tpl.isLight) {
    ctx.save();
    if (typeof ctx.filter === 'string') {
      ctx.filter = 'blur(72px) saturate(1.45) brightness(0.62)';
    }
    ctx.globalAlpha = 0.78;
    const scale = Math.max(width / coverImg.naturalWidth, height / coverImg.naturalHeight) * 1.2;
    const dw = coverImg.naturalWidth * scale;
    const dh = coverImg.naturalHeight * scale;
    ctx.drawImage(coverImg, (width - dw) / 2, (height - dh) / 2, dw, dh);
    ctx.restore();

    const overlay = ctx.createLinearGradient(0, 0, 0, height);
    overlay.addColorStop(0, 'rgba(12,16,13,0.42)');
    overlay.addColorStop(0.5, 'rgba(12,16,13,0.34)');
    overlay.addColorStop(1, 'rgba(10,14,11,0.82)');
    ctx.fillStyle = overlay;
    ctx.fillRect(0, 0, width, height);
  } else {
    // Rich radial editorial mesh glow
    const rad1 = ctx.createRadialGradient(width * 0.22, height * 0.18, 40, width * 0.22, height * 0.18, width * 0.85);
    rad1.addColorStop(0, tpl.meshGlow);
    rad1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rad1;
    ctx.fillRect(0, 0, width, height);

    const rad2 = ctx.createRadialGradient(width * 0.84, height * 0.78, 30, width * 0.84, height * 0.78, width * 0.7);
    rad2.addColorStop(0, tpl.meshGlow);
    rad2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rad2;
    ctx.fillRect(0, 0, width, height);
  }

  drawSubtleFilmGrain(ctx, width, height);
}

function drawGeometricCoverFallback(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  seedText: string,
  accent: string
): void {
  let hash = 0;
  for (let i = 0; i < seedText.length; i++) {
    hash = (hash * 31 + seedText.charCodeAt(i)) >>> 0;
  }

  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, Math.round(size * 0.14));
  ctx.clip();

  const grad = ctx.createLinearGradient(x, y, x + size, y + size);
  grad.addColorStop(0, '#1A271E');
  grad.addColorStop(1, '#090909');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, size, size);

  const cx = x + size * (0.35 + ((hash % 30) / 100));
  const cy = y + size * (0.35 + (((hash >> 4) % 30) / 100));
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(2, size * 0.025);
  for (let i = 1; i <= 3; i++) {
    ctx.globalAlpha = 0.22 + i * 0.14;
    ctx.beginPath();
    ctx.arc(cx, cy, size * (0.16 * i), 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.globalAlpha = 0.94;
  ctx.fillStyle = '#F5F5F2';
  ctx.font = `800 ${Math.round(size * 0.28)}px "Plus Jakarta Sans", system-ui, sans-serif`;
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
  accent: string
): void {
  // Deep soft drop shadow behind square cover
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 14;
  drawRoundedRect(ctx, x, y, size, size, Math.round(size * 0.14));
  ctx.fillStyle = '#090909';
  ctx.fill();
  ctx.restore();

  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    ctx.save();
    drawRoundedRect(ctx, x, y, size, size, Math.round(size * 0.14));
    ctx.clip();
    const scale = Math.max(size / img.naturalWidth, size / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, x + (size - dw) / 2, y + (size - dh) / 2, dw, dh);
    ctx.restore();
    return;
  }
  drawGeometricCoverFallback(ctx, x, y, size, seed, accent);
}

/**
 * Pure on-device foreground segmentation for Depth Cutout Effect (Layer 3).
 * Samples border background color + luminance/edge contrast + portrait center-prior
 * with smoothstep feathering controlled by `softness` (0..100).
 */
export function computeSubjectCutoutAlpha(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  softness = 55
): Uint8ClampedArray {
  const total = width * height;
  const alpha = new Uint8ClampedArray(total);
  if (total === 0) return alpha;

  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  let borderCount = 0;
  const borderStep = Math.max(1, Math.floor(Math.min(width, height) / 40));

  for (let x = 0; x < width; x += borderStep) {
    const idx = x * 4;
    bgR += rgba[idx];
    bgG += rgba[idx + 1];
    bgB += rgba[idx + 2];
    borderCount++;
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
  const featherSpan = 0.14 + (clampedSoft / 100) * 0.34;
  const threshold = 0.42;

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
        alpha[p] = 0;
      } else if (score >= threshold + featherSpan / 2) {
        alpha[p] = 255;
      } else {
        const t = (score - (threshold - featherSpan / 2)) / featherSpan;
        const smooth = t * t * (3 - 2 * t);
        alpha[p] = Math.round(smooth * 255);
      }
    }
  }

  return alpha;
}

function createForegroundCutoutCanvas(
  photo: HTMLImageElement,
  targetW: number,
  targetH: number,
  softness: number
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const segW = Math.max(120, Math.round(targetW / 4));
  const segH = Math.max(120, Math.round(targetH / 4));

  const off = document.createElement('canvas');
  off.width = segW;
  off.height = segH;
  const octx = off.getContext('2d', { willReadFrequently: true });
  if (!octx) return null;

  const scale = Math.max(segW / photo.width, segH / photo.height);
  const dw = photo.width * scale;
  const dh = photo.height * scale;
  octx.drawImage(photo, (segW - dw) / 2, (segH - dh) / 2, dw, dh);

  try {
    const imgData = octx.getImageData(0, 0, segW, segH);
    const mask = computeSubjectCutoutAlpha(imgData.data, segW, segH, softness);
    for (let i = 0; i < mask.length; i++) {
      imgData.data[i * 4 + 3] = mask[i];
    }
    octx.putImageData(imgData, 0, 0);
    return off;
  } catch {
    return null;
  }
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

function drawMiniPlayerBarAndWaveform(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  accent: string,
  muted: string,
  animTimeMs: number
): void {
  // Subtle progress track
  ctx.save();
  drawRoundedRect(ctx, x, y, w, 6, 3);
  ctx.fillStyle = muted;
  ctx.globalAlpha = 0.25;
  ctx.fill();

  const pct = animTimeMs > 0 ? 0.25 + ((animTimeMs % 15000) / 15000) * 0.65 : 0.42;
  drawRoundedRect(ctx, x, y, Math.max(24, w * pct), 6, 3);
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.95;
  ctx.fill();

  // Compact live waveform bars underneath
  const barCount = 28;
  const gap = 8;
  const barW = (w - gap * (barCount - 1)) / barCount;
  const phase = animTimeMs / 180;
  ctx.fillStyle = accent;
  ctx.globalAlpha = animTimeMs > 0 ? 0.62 : 0.36;
  for (let i = 0; i < barCount; i++) {
    const wave = Math.sin(i * 0.52 + phase) * 0.5 + Math.cos(i * 0.27 - phase * 0.8) * 0.5;
    const h = 10 + Math.abs(wave) * 34;
    drawRoundedRect(ctx, x + i * (barW + gap), y + 48 - h, barW, h, barW / 2);
    ctx.fill();
  }
  ctx.restore();
}

export function renderStudioPosterToCanvas(
  canvas: HTMLCanvasElement,
  config: StudioPosterConfig,
  animTimeMs = 0
): void {
  const { width, height } = getStudioDimensions(config.aspect);
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const tpl = getStudioTemplate(config.template);
  const accent = config.accentHex || tpl.accent;
  const mode: StudioCreationMode = config.mode || (config.backgroundPhoto ? 'photo-depth' : 'lyric-card');
  const isStory = config.aspect === '9:16';

  // Editorial Blurred Dominant-Color Album Mesh + Film Grain
  drawBlurredAlbumMeshBg(ctx, width, height, tpl, config.coverImage);

  // Vinyl Glass subtle groove motif
  if (config.template === 'vinyl-glass') {
    ctx.save();
    ctx.strokeStyle = 'rgba(245,245,242,0.07)';
    ctx.lineWidth = 2.5;
    for (let r = 170; r <= 440; r += 42) {
      ctx.beginPath();
      ctx.arc(width * 0.84, height * 0.16, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Polaroid Story warm outer frame
  if (config.template === 'polaroid-story') {
    ctx.save();
    ctx.strokeStyle = 'rgba(20,25,21,0.12)';
    ctx.lineWidth = 4;
    drawRoundedRect(ctx, 42, 42, width - 84, height - 84, 34);
    ctx.stroke();
    ctx.restore();
  }

  // =========================================================================
  // MODE 3: PHOTO + NATURAL 3-LAYER DEPTH CUTOUT EFFECT
  // =========================================================================
  if (mode === 'photo-depth' && config.backgroundPhoto) {
    const photo = config.backgroundPhoto;
    const scale = Math.max(width / photo.width, height / photo.height);
    const drawW = photo.width * scale;
    const drawH = photo.height * scale;
    const drawX = (width - drawW) / 2;
    const drawY = (height - drawH) / 2;

    // LAYER 1: Softly blurred photo background + cinematic vignette
    ctx.save();
    if (typeof ctx.filter === 'string') {
      ctx.filter = config.enableDepthCutout ? 'blur(10px) saturate(1.12)' : 'blur(3px)';
    }
    ctx.drawImage(photo, drawX, drawY, drawW, drawH);
    ctx.restore();

    const vignette = ctx.createLinearGradient(0, 0, 0, height);
    vignette.addColorStop(0, 'rgba(12,16,13,0.40)');
    vignette.addColorStop(0.5, 'rgba(12,16,13,0.22)');
    vignette.addColorStop(1, 'rgba(12,16,13,0.88)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);

    // LAYER 2: Frosted Glass Floating Card at customizable vertical position
    const cardPosPct = Math.max(15, Math.min(85, config.cardVerticalPos ?? 54));
    const cardW = width - 132;
    const lines = config.lyricLines.slice(0, 4);
    const cardH = isStory ? 440 : 350;
    const cardX = 66;
    const cardY = Math.round(((height - cardH) * cardPosPct) / 100);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 44;
    ctx.shadowOffsetY = 18;
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
    ctx.fillStyle = 'rgba(14, 20, 16, 0.76)';
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    drawArtworkOrFallback(ctx, config.coverImage, cardX + 34, cardY + 34, 114, config.trackTitle, accent);
    ctx.fillStyle = '#F5F5F2';
    ctx.font = '800 34px "Plus Jakarta Sans", system-ui, sans-serif';
    const wrappedTitle = wrapTextLines(ctx, config.trackTitle, cardW - 208).slice(0, 2);
    wrappedTitle.forEach((tLine, ti) => {
      ctx.fillText(tLine, cardX + 170, cardY + 76 + ti * 40);
    });

    ctx.fillStyle = 'rgba(245,245,242,0.70)';
    ctx.font = '500 25px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(config.artist.slice(0, 36), cardX + 170, cardY + 76 + wrappedTitle.length * 40 + 4);

    ctx.font = '700 34px "Plus Jakarta Sans", system-ui, sans-serif';
    let ly = cardY + 218;
    lines.forEach((ln, idx) => {
      const isLit = animTimeMs > 0 && idx === Math.floor(animTimeMs / 3000) % Math.max(1, lines.length);
      ctx.fillStyle = isLit ? accent : '#F5F5F2';
      const wrapped = wrapTextLines(ctx, ln, cardW - 72).slice(0, 1);
      if (wrapped[0] && ly < cardY + cardH - 36) {
        ctx.fillText(wrapped[0], cardX + 36, ly);
        ly += 48;
      }
    });
    ctx.restore();

    // LAYER 3: Natural Subject Foreground Cutout composited ABOVE the card
    if (config.enableDepthCutout !== false) {
      const cutoutCanvas = createForegroundCutoutCanvas(
        photo,
        width,
        height,
        config.cutoutSoftness ?? 55
      );
      if (cutoutCanvas) {
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(cutoutCanvas, 0, 0, width, height);
        ctx.restore();
      }
    }

    drawMiniPlayerBarAndWaveform(ctx, 84, height - 130, width - 168, accent, '#FFFFFF', animTimeMs);
  }
  // =========================================================================
  // MODE 2: MULTI-TRACK EDITORIAL POSTER (1–5 LAGU ALA AUVALYS)
  // =========================================================================
  else if (mode === 'multi-track') {
    const items = (config.tracks && config.tracks.length > 0
      ? config.tracks
      : [{ id: 'current', title: config.trackTitle, artist: config.artist, durationSec: 210, coverImage: config.coverImage }]
    ).slice(0, 5);

    ctx.fillStyle = tpl.fg;
    ctx.font = `800 ${isStory ? 60 : 46}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText('Lagu Pilihan Hari Ini', 80, isStory ? 225 : 165);

    ctx.fillStyle = tpl.muted;
    ctx.font = '500 28px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`${items.length} trek berputar di TAKT`, 80, isStory ? 276 : 208);

    const startY = isStory ? 344 : 246;
    const cardH = isStory ? 214 : 132;
    const gap = isStory ? 26 : 16;
    const cardW = width - 160;
    const artSize = isStory ? 148 : 94;

    items.forEach((item, idx) => {
      const y = startY + idx * (cardH + gap);
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.32)';
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 10;
      drawRoundedRect(ctx, 80, y, cardW, cardH, 28);
      ctx.fillStyle = tpl.cardBg;
      ctx.fill();
      ctx.restore();

      ctx.save();
      drawRoundedRect(ctx, 80, y, cardW, cardH, 28);
      ctx.strokeStyle = tpl.cardBorder;
      ctx.lineWidth = 2;
      ctx.stroke();

      const artPad = Math.round((cardH - artSize) / 2);
      drawArtworkOrFallback(
        ctx,
        item.coverImage,
        80 + artPad,
        y + artPad,
        artSize,
        `${item.title}-${item.artist}`,
        accent
      );

      const textX = 80 + artPad + artSize + 28;
      const textMaxW = cardW - (artPad + artSize + 150);

      ctx.fillStyle = tpl.fg;
      ctx.font = `700 ${isStory ? 34 : 26}px "Plus Jakarta Sans", system-ui, sans-serif`;
      const wrappedT = wrapTextLines(ctx, item.title, textMaxW).slice(0, 2);
      wrappedT.forEach((line, li) => {
        ctx.fillText(line, textX, y + (wrappedT.length > 1 ? cardH * 0.36 : cardH * 0.44) + li * (isStory ? 38 : 30));
      });

      ctx.fillStyle = tpl.muted;
      ctx.font = `500 ${isStory ? 25 : 21}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillText(item.artist.slice(0, 34), textX, y + cardH * 0.78, textMaxW);

      ctx.fillStyle = accent;
      ctx.font = `700 ${isStory ? 25 : 21}px monospace`;
      ctx.textAlign = 'right';
      ctx.fillText(formatTrackDur(item.durationSec), 80 + cardW - 32, y + cardH * 0.55);
      ctx.textAlign = 'left';
      ctx.restore();
    });

    drawMiniPlayerBarAndWaveform(ctx, 80, height - 134, width - 160, accent, tpl.muted, animTimeMs);
  }
  // =========================================================================
  // MODE 1: FROSTED GLASS EDITORIAL LYRIC CARD (1–5 BARIS + COVER HD)
  // =========================================================================
  else {
    const cardX = 74;
    const cardW = width - 148;
    const cardY = isStory ? 210 : 122;
    const cardH = isStory ? 1420 : 810;

    // Frosted Glass Card with Deep Shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
    ctx.shadowBlur = 52;
    ctx.shadowOffsetY = 22;
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 42);
    ctx.fillStyle = tpl.cardBg;
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 42);
    ctx.strokeStyle = tpl.cardBorder;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Header: HD Square Cover + Multi-Line Wrapped Title & Artist
    const coverSize = isStory ? 180 : 132;
    drawArtworkOrFallback(
      ctx,
      config.coverImage,
      cardX + 48,
      cardY + 48,
      coverSize,
      `${config.trackTitle}-${config.artist}`,
      accent
    );

    const metaX = cardX + 48 + coverSize + 32;
    const metaMaxW = cardW - (coverSize + 128);
    ctx.fillStyle = tpl.fg;
    ctx.font = `800 ${isStory ? 38 : 32}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const wrappedTitle = wrapTextLines(ctx, config.trackTitle, metaMaxW).slice(0, 2);
    wrappedTitle.forEach((tLine, ti) => {
      ctx.fillText(tLine, metaX, cardY + 96 + ti * (isStory ? 44 : 36));
    });

    ctx.fillStyle = tpl.muted;
    ctx.font = `500 ${isStory ? 28 : 24}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(
      config.artist.slice(0, 38),
      metaX,
      cardY + 96 + wrappedTitle.length * (isStory ? 44 : 36) + 10,
      metaMaxW
    );

    // Lyric lines (1..5) with automatic word wrapping (never clipped mid-word)
    const rawLines = config.lyricLines.slice(0, 5);
    const activeAnimIdx =
      animTimeMs > 0 ? Math.floor(animTimeMs / 2800) % Math.max(1, rawLines.length) : -1;

    ctx.font = `800 ${isStory ? 52 : 38}px "Plus Jakarta Sans", system-ui, sans-serif`;
    let cursorY = cardY + coverSize + (isStory ? 156 : 108);
    const lineHeight = isStory ? 68 : 50;
    const maxTextW = cardW - 96;

    rawLines.forEach((line, idx) => {
      const wrapped = wrapTextLines(ctx, line, maxTextW).slice(0, 2);
      const isHighlighted = activeAnimIdx === idx;
      ctx.fillStyle = isHighlighted ? accent : tpl.fg;
      ctx.globalAlpha = activeAnimIdx >= 0 && !isHighlighted ? 0.58 : 1;
      for (const wLine of wrapped) {
        if (cursorY < cardY + cardH - 160) {
          ctx.fillText(wLine, cardX + 48, cursorY);
          cursorY += lineHeight;
        }
      }
      cursorY += isStory ? 20 : 12;
    });
    ctx.globalAlpha = 1;

    // Mini Player Progress Bar & Live Waveform inside the card footer
    drawMiniPlayerBarAndWaveform(
      ctx,
      cardX + 48,
      cardY + cardH - 110,
      cardW - 96,
      accent,
      tpl.muted,
      animTimeMs
    );
    ctx.restore();
  }

  // Minimal Elegant TAKT Watermark
  ctx.save();
  ctx.fillStyle = accent;
  ctx.font = '800 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('TAKT', 80, height - 48);

  ctx.fillStyle = tpl.muted;
  ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(config.aspect === '9:16' ? 'STORY 9:16' : 'FEED 1:1', width - 80, height - 48);
  ctx.restore();
}
