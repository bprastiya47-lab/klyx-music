/**
 * TAKT Studio v4.3 — 100% On-Device Poster, Lyric Card, Multi-Track Showcase,
 * Real 3-Layer Depth Cutout Effect & 15s Animated Story Video Renderer (S19).
 * All image/cutout compositing runs strictly locally on Canvas; NEVER uploads user photos/videos.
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
    bg: '#0C100D',
    bgSecondary: '#162019',
    fg: '#EDEBE3',
    muted: 'rgba(237,235,227,0.68)',
    accent: '#B8E04A',
    cardBg: 'rgba(18, 25, 20, 0.78)',
    cardBorder: 'rgba(237, 235, 227, 0.14)',
    isLight: false,
  },
  {
    id: 'spotify-editorial',
    name: 'Spotify Editorial',
    bg: '#14261C',
    bgSecondary: '#0A130E',
    fg: '#F5F4EE',
    muted: 'rgba(245,244,238,0.72)',
    accent: '#B8E04A',
    cardBg: 'rgba(12, 20, 15, 0.84)',
    cardBorder: 'rgba(184, 224, 74, 0.28)',
    isLight: false,
  },
  {
    id: 'vinyl-glass',
    name: 'Vinyl Glass',
    bg: '#101214',
    bgSecondary: '#1B1F23',
    fg: '#EDEBE3',
    muted: 'rgba(237,235,227,0.66)',
    accent: '#D8F279',
    cardBg: 'rgba(255, 255, 255, 0.09)',
    cardBorder: 'rgba(255, 255, 255, 0.22)',
    isLight: false,
  },
  {
    id: 'neon-lime',
    name: 'Neon Lime',
    bg: '#090D0A',
    bgSecondary: '#172410',
    fg: '#F4F7EC',
    muted: 'rgba(244,247,236,0.72)',
    accent: '#C4F249',
    cardBg: 'rgba(196, 242, 73, 0.12)',
    cardBorder: 'rgba(196, 242, 73, 0.55)',
    isLight: false,
  },
  {
    id: 'polaroid-story',
    name: 'Polaroid Story',
    bg: '#F3EFE4',
    bgSecondary: '#E7E1D2',
    fg: '#151916',
    muted: 'rgba(21,25,22,0.65)',
    accent: '#4C6B14',
    cardBg: 'rgba(255, 255, 255, 0.88)',
    cardBorder: 'rgba(21, 25, 22, 0.14)',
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
  grad.addColorStop(0, '#16211A');
  grad.addColorStop(1, '#0C100D');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, size, size);

  // Concentric geometric rings (TAKT GeometricCover signature)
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

  // Initials badge
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = '#EDEBE3';
  ctx.font = `700 ${Math.round(size * 0.28)}px "Plus Jakarta Sans", system-ui, sans-serif`;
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
 * Uses border background color estimation + luminance/edge contrast + portrait center-prior
 * with controllable feather softness (0..100). Returns alpha channel (0..255) per pixel.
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

  // 1. Estimate background mean RGB from outer border pixels (top/left/right edges)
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
    const idxL = (y * width) * 4;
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

      // Color distance from border background (normalized 0..1)
      const dr = r - bgR;
      const dg = g - bgG;
      const db = b - bgB;
      const colorDist = Math.min(1, Math.sqrt(dr * dr + dg * dg + db * db) / 210);

      // Local edge gradient magnitude (horizontal + vertical luminance diff)
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      let edgeStrength = 0;
      if (x + 1 < width && y + 1 < height) {
        const ir = i + 4;
        const ib = i + width * 4;
        const lumR = 0.299 * rgba[ir] + 0.587 * rgba[ir + 1] + 0.114 * rgba[ir + 2];
        const lumB = 0.299 * rgba[ib] + 0.587 * rgba[ib + 1] + 0.114 * rgba[ib + 2];
        edgeStrength = Math.min(1, (Math.abs(lum - lumR) + Math.abs(lum - lumB)) / 140);
      }

      // Portrait / subject center-lower prior (subjects usually sit horizontally centered and lower-mid)
      const dx = (nx - 0.5) / 0.34;
      const dy = (ny - 0.56) / 0.44;
      const radialDist = Math.sqrt(dx * dx + dy * dy);
      const centerPrior = Math.max(0, 1 - radialDist * 0.85);

      // Combined foreground score
      const score = colorDist * 0.52 + centerPrior * 0.38 + edgeStrength * 0.18;

      if (score <= threshold - featherSpan / 2) {
        alpha[p] = 0;
      } else if (score >= threshold + featherSpan / 2) {
        alpha[p] = 255;
      } else {
        const t = (score - (threshold - featherSpan / 2)) / featherSpan;
        // Smoothstep feathering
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
  // Work at 1/4 resolution for instant 60fps-ready on-device segmentation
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

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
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

function drawSpectrumStrip(
  ctx: CanvasRenderingContext2D,
  width: number,
  yBase: number,
  accent: string,
  animTimeMs: number
): void {
  const barCount = 32;
  const gap = 10;
  const usableW = width - 160;
  const barW = (usableW - gap * (barCount - 1)) / barCount;
  const phase = animTimeMs / 190;

  ctx.save();
  ctx.fillStyle = accent;
  ctx.globalAlpha = animTimeMs > 0 ? 0.58 : 0.34;
  for (let i = 0; i < barCount; i++) {
    const wave =
      Math.sin(i * 0.48 + phase) * 0.5 +
      Math.cos(i * 0.25 - phase * 0.7) * 0.5;
    const h = 18 + Math.abs(wave) * 76;
    drawRoundedRect(ctx, 80 + i * (barW + gap), yBase - h, barW, h, barW / 2);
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

  // Background gradient
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, tpl.bg);
  bgGrad.addColorStop(1, tpl.bgSecondary);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Vinyl Glass decorative disc motif
  if (config.template === 'vinyl-glass') {
    ctx.save();
    ctx.strokeStyle = 'rgba(237,235,227,0.06)';
    ctx.lineWidth = 3;
    for (let r = 180; r <= 460; r += 44) {
      ctx.beginPath();
      ctx.arc(width * 0.85, height * 0.18, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Polaroid Story inner cream border
  if (config.template === 'polaroid-story') {
    ctx.save();
    ctx.strokeStyle = 'rgba(21,25,22,0.12)';
    ctx.lineWidth = 4;
    drawRoundedRect(ctx, 44, 44, width - 88, height - 88, 36);
    ctx.stroke();
    ctx.restore();
  }

  // =========================================================================
  // MODE 3: PHOTO + REAL 3-LAYER DEPTH CUTOUT EFFECT
  // =========================================================================
  if (mode === 'photo-depth' && config.backgroundPhoto) {
    const photo = config.backgroundPhoto;
    const scale = Math.max(width / photo.width, height / photo.height);
    const drawW = photo.width * scale;
    const drawH = photo.height * scale;
    const drawX = (width - drawW) / 2;
    const drawY = (height - drawH) / 2;

    // LAYER 1: Blurred background photo + cinematic gradient
    ctx.save();
    if (typeof ctx.filter === 'string') {
      ctx.filter = config.enableDepthCutout ? 'blur(10px) saturate(1.12)' : 'blur(4px)';
    }
    ctx.drawImage(photo, drawX, drawY, drawW, drawH);
    ctx.restore();

    const vignette = ctx.createLinearGradient(0, 0, 0, height);
    vignette.addColorStop(0, 'rgba(12,16,13,0.45)');
    vignette.addColorStop(0.5, 'rgba(12,16,13,0.22)');
    vignette.addColorStop(1, 'rgba(12,16,13,0.88)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);

    // LAYER 2: Floating Glassmorphism Music / Lyric Card at customizable vertical position
    const cardPosPct = Math.max(15, Math.min(85, config.cardVerticalPos ?? 54));
    const cardW = width - 136;
    const lines = config.lyricLines.slice(0, 4);
    const cardH = isStory ? 420 : 340;
    const cardX = 68;
    const cardY = Math.round(((height - cardH) * cardPosPct) / 100);

    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
    ctx.fillStyle = 'rgba(14, 20, 16, 0.74)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(237, 235, 227, 0.24)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Cover + Title inside floating glass card
    drawArtworkOrFallback(ctx, config.coverImage, cardX + 34, cardY + 34, 112, config.trackTitle, accent);
    ctx.fillStyle = '#EDEBE3';
    ctx.font = '700 34px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(config.trackTitle.slice(0, 30), cardX + 168, cardY + 80, cardW - 202);
    ctx.fillStyle = 'rgba(237,235,227,0.72)';
    ctx.font = '500 26px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(config.artist.slice(0, 32), cardX + 168, cardY + 122, cardW - 202);

    // Lyric lines in middle card
    ctx.fillStyle = '#EDEBE3';
    ctx.font = '700 36px "Plus Jakarta Sans", system-ui, sans-serif';
    lines.forEach((ln, idx) => {
      const isLit = animTimeMs > 0 && idx === Math.floor(animTimeMs / 3000) % Math.max(1, lines.length);
      ctx.fillStyle = isLit ? accent : '#EDEBE3';
      ctx.fillText(ln.slice(0, 42), cardX + 36, cardY + 204 + idx * 52, cardW - 72);
    });
    ctx.restore();

    // LAYER 3: On-device Subject Foreground Cutout composited ABOVE the floating card!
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

    drawSpectrumStrip(ctx, width, height - 110, accent, animTimeMs);
  }
  // =========================================================================
  // MODE 2: MULTI-TRACK POSTER (1-5 LAGU ALA AUVALYS)
  // =========================================================================
  else if (mode === 'multi-track') {
    const items = (config.tracks && config.tracks.length > 0
      ? config.tracks
      : [{ id: 'current', title: config.trackTitle, artist: config.artist, durationSec: 210, coverImage: config.coverImage }]
    ).slice(0, 5);

    ctx.fillStyle = tpl.fg;
    ctx.font = `800 ${isStory ? 62 : 48}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText('Lagu Pilihan Hari Ini', 80, isStory ? 230 : 170);

    ctx.fillStyle = tpl.muted;
    ctx.font = '500 28px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`${items.length} lagu diputar di TAKT`, 80, isStory ? 282 : 212);

    const startY = isStory ? 360 : 254;
    const cardH = isStory ? 210 : 132;
    const gap = isStory ? 28 : 18;
    const cardW = width - 160;
    const artSize = isStory ? 148 : 94;

    items.forEach((item, idx) => {
      const y = startY + idx * (cardH + gap);
      ctx.save();
      drawRoundedRect(ctx, 80, y, cardW, cardH, 28);
      ctx.fillStyle = tpl.cardBg;
      ctx.fill();
      ctx.strokeStyle = tpl.cardBorder;
      ctx.lineWidth = 2;
      ctx.stroke();

      // Track number pill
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
      ctx.font = `700 ${isStory ? 36 : 28}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillText(item.title.slice(0, 34), textX, y + cardH * 0.44, textMaxW);

      ctx.fillStyle = tpl.muted;
      ctx.font = `500 ${isStory ? 26 : 22}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillText(item.artist.slice(0, 36), textX, y + cardH * 0.72, textMaxW);

      // Duration right-aligned
      ctx.fillStyle = accent;
      ctx.font = `700 ${isStory ? 26 : 22}px monospace`;
      ctx.textAlign = 'right';
      ctx.fillText(formatTrackDur(item.durationSec), 80 + cardW - 32, y + cardH * 0.56);
      ctx.textAlign = 'left';
      ctx.restore();
    });

    drawSpectrumStrip(ctx, width, height - 120, accent, animTimeMs);
  }
  // =========================================================================
  // MODE 1: LYRIC CARD (1-5 BARIS LIRIK + HD ALBUM COVER)
  // =========================================================================
  else {
    const cardX = 76;
    const cardW = width - 152;
    const cardY = isStory ? 240 : 140;
    const cardH = isStory ? 1320 : 760;

    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 42);
    ctx.fillStyle = tpl.cardBg;
    ctx.fill();
    ctx.strokeStyle = tpl.cardBorder;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Header: HD Album Cover + Title & Artist
    const coverSize = isStory ? 168 : 124;
    drawArtworkOrFallback(
      ctx,
      config.coverImage,
      cardX + 48,
      cardY + 48,
      coverSize,
      `${config.trackTitle}-${config.artist}`,
      accent
    );

    const metaX = cardX + 48 + coverSize + 30;
    const metaMaxW = cardW - (coverSize + 126);
    ctx.fillStyle = tpl.fg;
    ctx.font = `800 ${isStory ? 40 : 34}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(config.trackTitle.slice(0, 32), metaX, cardY + 48 + coverSize * 0.42, metaMaxW);

    ctx.fillStyle = tpl.muted;
    ctx.font = `500 ${isStory ? 30 : 25}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(config.artist.slice(0, 34), metaX, cardY + 48 + coverSize * 0.76, metaMaxW);

    // Lyric lines (1..5) with animated highlight during 15s video capture
    const rawLines = config.lyricLines.slice(0, 5);
    const activeAnimIdx =
      animTimeMs > 0 ? Math.floor(animTimeMs / 2800) % Math.max(1, rawLines.length) : -1;

    ctx.font = `700 ${isStory ? 54 : 40}px "Plus Jakarta Sans", system-ui, sans-serif`;
    let cursorY = cardY + coverSize + (isStory ? 165 : 115);
    const lineHeight = isStory ? 74 : 56;
    const maxTextW = cardW - 96;

    rawLines.forEach((line, idx) => {
      const wrapped = wrapTextLines(ctx, line, maxTextW).slice(0, 2);
      const isHighlighted = activeAnimIdx === idx;
      ctx.fillStyle = isHighlighted ? accent : tpl.fg;
      ctx.globalAlpha = activeAnimIdx >= 0 && !isHighlighted ? 0.65 : 1;
      for (const wLine of wrapped) {
        if (cursorY < cardY + cardH - 120) {
          ctx.fillText(wLine, cardX + 48, cursorY, maxTextW);
          cursorY += lineHeight;
        }
      }
      cursorY += isStory ? 22 : 12;
    });
    ctx.restore();

    drawSpectrumStrip(ctx, width, height - 115, accent, animTimeMs);
  }

  // Brand signature (clean, zero developer jargon)
  ctx.save();
  ctx.fillStyle = accent;
  ctx.font = '800 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('TAKT STUDIO', 80, 96);

  ctx.fillStyle = tpl.muted;
  ctx.font = '500 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(config.aspect === '9:16' ? 'STORY' : 'FEED', width - 80, 96);
  ctx.restore();
}
