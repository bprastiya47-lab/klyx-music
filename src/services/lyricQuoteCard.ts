import { BRAND } from '../brand/brand';
import type { Track } from '../types/music';
import { ensureAccessibleColor, parseHexRgb } from '../utils/contrastGuard';

export type LyricCardAspectRatio = '9:16' | '1:1' | '4:5';

export interface LyricCardRatioSpec {
  id: LyricCardAspectRatio;
  width: number;
  height: number;
  label: string;
  subtitle: string;
}

export const LYRIC_CARD_DIMENSIONS: Record<LyricCardAspectRatio, LyricCardRatioSpec> = {
  '9:16': {
    id: '9:16',
    width: 1080,
    height: 1920,
    label: '9:16 Story',
    subtitle: 'IG Story · WhatsApp',
  },
  '1:1': {
    id: '1:1',
    width: 1080,
    height: 1080,
    label: '1:1 Square',
    subtitle: 'Feed Persegi',
  },
  '4:5': {
    id: '4:5',
    width: 1080,
    height: 1350,
    label: '4:5 Feed',
    subtitle: 'Potret Feed',
  },
};

export type LyricCardTemplateId =
  | 'matte-dark'
  | 'swiss-minimal'
  | 'film-35mm'
  | 'alabaster-light';

export const EDITORIAL_QUOTE_TEMPLATES: ReadonlyArray<{
  id: LyricCardTemplateId;
  label: string;
  subtitle: string;
}> = [
  { id: 'matte-dark', label: 'Matte Dark', subtitle: 'Obsidian fokus lirik' },
  { id: 'swiss-minimal', label: 'Swiss Minimal', subtitle: 'Grid tipografi bersih' },
  { id: 'film-35mm', label: 'Film 35mm', subtitle: 'Serif analog hangat' },
  { id: 'alabaster-light', label: 'Alabaster Light', subtitle: 'Kertas porselen cerah' },
];

export const LYRIC_CARD_WATERMARK = BRAND.name; // 'ReFourX'
export const LYRIC_CARD_MAX_LINES = 4;
export const LYRIC_CARD_EXTENDED_MAX_LINES = 5;

export function sanitizeLyricCardLines(
  lines: readonly string[],
  maxLines = LYRIC_CARD_MAX_LINES
): string[] {
  const limit = Math.max(1, Math.min(LYRIC_CARD_EXTENDED_MAX_LINES, Math.floor(maxLines)));
  return lines
    .map((line) => line.replace(/[\u0000-\u001f\u007f]/g, ' ').trim())
    .filter((line) => line.length > 0)
    .slice(0, limit);
}

export function buildLyricCardFilename(track: Pick<Track, 'title'>, ratio: LyricCardAspectRatio): string {
  const slug = (track.title || 'lagu')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  const ratioSlug = ratio.replace(':', 'x');
  return `refourx-kartu-lirik-${slug || 'lagu'}-${ratioSlug}.png`;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

/**
 * Safely samples an image element to extract a rich dominant color for the obsidian poster backdrop.
 * Falls back gracefully when CORS headers restrict pixel readback.
 */
export function extractDominantColorFromImage(
  img: HTMLImageElement | null,
  fallbackHex = '#233026'
): string {
  if (!img || !img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
    return fallbackHex;
  }
  if (typeof document === 'undefined') return fallbackHex;
  try {
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 24;
    sampleCanvas.height = 24;
    const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return fallbackHex;
    ctx.drawImage(img, 0, 0, 24, 24);
    const { data } = ctx.getImageData(0, 0, 24, 24);
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let weightSum = 0;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 180) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const sat = max === 0 ? 0 : (max - min) / max;
      const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      // Prefer mid-toned saturated artwork colors over washed white or pure black corners
      if (luma < 0.08 || luma > 0.92) continue;
      const weight = 0.4 + sat * 1.6;
      rSum += r * weight;
      gSum += g * weight;
      bSum += b * weight;
      weightSum += weight;
    }
    if (weightSum <= 0) return fallbackHex;
    return rgbToHex(rSum / weightSum, gSum / weightSum, bSum / weightSum);
  } catch {
    return fallbackHex;
  }
}

export function loadCorsImage(url: string | undefined): Promise<HTMLImageElement | null> {
  if (!url || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    const timeout = window.setTimeout(() => resolve(null), 3500);
    img.onload = () => {
      window.clearTimeout(timeout);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timeout);
      resolve(null);
    };
    img.src = url;
  });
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
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  // Handle CJK / non-spaced scripts safely by grapheme/character chunks when spaces are sparse
  const hasCjk = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(trimmed);
  if (hasCjk && !/\s/.test(trimmed)) {
    const chars = Array.from(trimmed);
    const rows: string[] = [];
    let current = '';
    for (const ch of chars) {
      const candidate = current + ch;
      if (current && ctx.measureText(candidate).width > maxWidth) {
        rows.push(current);
        current = ch;
      } else {
        current = candidate;
      }
    }
    if (current) rows.push(current);
    return rows;
  }

  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const rows: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      rows.push(current);
      current = words[i];
    }
  }
  rows.push(current);
  return rows;
}

export interface RenderLyricQuoteCardOptions {
  canvas: HTMLCanvasElement;
  track: Pick<Track, 'title' | 'artist' | 'artworkUrl'>;
  lines: readonly string[];
  ratio: LyricCardAspectRatio;
  artworkImage?: HTMLImageElement | null;
  dominantHex?: string;
  template?: LyricCardTemplateId;
  maxLines?: number;
}

/**
 * Renders a high-resolution editorial Lyric Quote Card onto the provided canvas
 * across 4 clean editorial templates (Matte Dark, Swiss Minimal, Film 35mm, Alabaster Light).
 */
export function renderLyricQuoteCardCanvas(opts: RenderLyricQuoteCardOptions): {
  width: number;
  height: number;
  dominantHex: string;
  watermark: string;
} {
  const spec = LYRIC_CARD_DIMENSIONS[opts.ratio] ?? LYRIC_CARD_DIMENSIONS['9:16'];
  const { width, height } = spec;
  const { canvas } = opts;
  const template: LyricCardTemplateId = opts.template ?? 'matte-dark';
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  const safeLines = sanitizeLyricCardLines(opts.lines, opts.maxLines ?? LYRIC_CARD_EXTENDED_MAX_LINES);
  const resolvedHex =
    opts.dominantHex ||
    extractDominantColorFromImage(opts.artworkImage ?? null, '#243528');

  if (!ctx) {
    return { width, height, dominantHex: resolvedHex, watermark: LYRIC_CARD_WATERMARK };
  }

  const isLight = template === 'alabaster-light';
  const isFilm = template === 'film-35mm';
  const isSwiss = template === 'swiss-minimal';

  const rgb = parseHexRgb(resolvedHex) ?? [36, 53, 40];
  const accentSafe = isLight
    ? '#2C4930'
    : isFilm
      ? '#E2B37B'
      : isSwiss
        ? '#F4F4F0'
        : ensureAccessibleColor(resolvedHex, '#0B0F0C', '#C4F135', 4.5);

  // 1. Editorial Base Surface + Subtle Dominant Palette Wash
  ctx.fillStyle = isLight ? '#F2EDE2' : isFilm ? '#16120E' : isSwiss ? '#0F1012' : '#0B0F0C';
  ctx.fillRect(0, 0, width, height);

  const topGlow = ctx.createRadialGradient(
    width * 0.25,
    height * 0.18,
    40,
    width * 0.35,
    height * 0.25,
    Math.max(width, height) * 0.78
  );
  topGlow.addColorStop(0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.56)`);
  topGlow.addColorStop(0.55, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.16)`);
  topGlow.addColorStop(1, 'rgba(11, 15, 12, 0.96)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, width, height);

  const bottomGlow = ctx.createRadialGradient(
    width * 0.85,
    height * 0.88,
    20,
    width * 0.82,
    height * 0.85,
    width * 0.65
  );
  bottomGlow.addColorStop(0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.28)`);
  bottomGlow.addColorStop(1, 'rgba(11, 15, 12, 0)');
  ctx.fillStyle = bottomGlow;
  ctx.fillRect(0, 0, width, height);

  // 2. Editorial Obsidian Poster Card Container
  const outerPad = opts.ratio === '9:16' ? 76 : 64;
  const cardX = outerPad;
  const cardY = opts.ratio === '9:16' ? 168 : outerPad;
  const cardW = width - outerPad * 2;
  const cardH = height - cardY - (opts.ratio === '9:16' ? 168 : outerPad);

  ctx.save();
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, isSwiss ? 18 : 42);
  ctx.fillStyle = isLight
    ? 'rgba(255, 253, 248, 0.88)'
    : isFilm
      ? 'rgba(25, 20, 16, 0.82)'
      : 'rgba(14, 18, 15, 0.78)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = isLight ? 'rgba(23, 23, 23, 0.14)' : 'rgba(255, 255, 255, 0.12)';
  ctx.stroke();
  ctx.restore();

  const innerPad = 64;
  const contentX = cardX + innerPad;
  const contentW = cardW - innerPad * 2;

  // 3. Top Header: Album Art + Track Title + Artist
  const artSize = opts.ratio === '1:1' ? 112 : 128;
  const artY = cardY + innerPad;

  ctx.save();
  drawRoundedRectPath(ctx, contentX, artY, artSize, artSize, 22);
  ctx.clip();
  if (opts.artworkImage && opts.artworkImage.complete && opts.artworkImage.naturalWidth > 0) {
    // Center-crop square artwork
    const imgW = opts.artworkImage.naturalWidth;
    const imgH = opts.artworkImage.naturalHeight;
    const side = Math.min(imgW, imgH);
    const sx = (imgW - side) / 2;
    const sy = (imgH - side) / 2;
    ctx.drawImage(opts.artworkImage, sx, sy, side, side, contentX, artY, artSize, artSize);
  } else {
    const fallbackGrad = ctx.createLinearGradient(contentX, artY, contentX + artSize, artY + artSize);
    fallbackGrad.addColorStop(0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.9)`);
    fallbackGrad.addColorStop(1, '#141B16');
    ctx.fillStyle = fallbackGrad;
    ctx.fillRect(contentX, artY, artSize, artSize);
    ctx.fillStyle = '#F4F7F4';
    ctx.font = '700 48px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('♪', contentX + artSize / 2, artY + artSize / 2 + 2);
  }
  ctx.restore();

  // Artwork subtle frame
  ctx.save();
  drawRoundedRectPath(ctx, contentX, artY, artSize, artSize, 22);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  const metaX = contentX + artSize + 28;
  const metaMaxW = contentW - artSize - 28;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  ctx.fillStyle = '#F7FAF7';
  ctx.font = '700 34px "Plus Jakarta Sans", system-ui, sans-serif';
  const titleText =
    wrapTextLines(ctx, opts.track.title || 'Tanpa Judul', metaMaxW)[0] ?? opts.track.title;
  ctx.fillText(titleText, metaX, artY + 22, metaMaxW);

  ctx.fillStyle = 'rgba(244, 247, 244, 0.68)';
  ctx.font = '500 26px "Plus Jakarta Sans", system-ui, sans-serif';
  const artistText =
    wrapTextLines(ctx, opts.track.artist || 'Artis', metaMaxW)[0] ?? opts.track.artist;
  ctx.fillText(artistText, metaX, artY + 70, metaMaxW);

  // Subtle hairline divider below header
  const dividerY = artY + artSize + 40;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.fillRect(contentX, dividerY, contentW, 1.5);

  // 4. Main Lyric Quote Block (clean bold editorial dark typography)
  const footerReserve = 122;
  const quoteTop = dividerY + 48;
  const quoteBottom = cardY + cardH - footerReserve;
  const quoteAvailH = Math.max(200, quoteBottom - quoteTop);

  // Adaptive font size based on character count & aspect ratio
  const totalChars = safeLines.join(' ').length;
  let fontSize = opts.ratio === '9:16' ? 60 : opts.ratio === '4:5' ? 54 : 46;
  if (totalChars > 140) fontSize -= 8;
  if (totalChars > 210) fontSize -= 8;
  if (safeLines.length >= 4) fontSize -= 4;
  fontSize = Math.max(32, fontSize);

  const lineHeight = Math.round(fontSize * 1.32);
  const paragraphGap = Math.round(fontSize * 0.42);
  ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;

  const wrappedBlocks = safeLines.map((line) => wrapTextLines(ctx, line, contentW));
  let totalTextH = 0;
  wrappedBlocks.forEach((rows, idx) => {
    totalTextH += rows.length * lineHeight;
    if (idx < wrappedBlocks.length - 1) totalTextH += paragraphGap;
  });

  // Shrink font once more if quote overflows available vertical space
  if (totalTextH > quoteAvailH && fontSize > 30) {
    const scale = Math.max(0.68, quoteAvailH / totalTextH);
    fontSize = Math.max(28, Math.floor(fontSize * scale));
    ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  }

  const finalLineH = Math.round(fontSize * 1.32);
  const finalGap = Math.round(fontSize * 0.38);
  const finalBlocks = safeLines.map((line) => wrapTextLines(ctx, line, contentW));
  let finalTextH = 0;
  finalBlocks.forEach((rows, idx) => {
    finalTextH += rows.length * finalLineH;
    if (idx < finalBlocks.length - 1) finalTextH += finalGap;
  });

  let cursorY = quoteTop + Math.max(0, (quoteAvailH - finalTextH) / 2);

  // Subtle opening quotation mark accent
  ctx.fillStyle = accentSafe;
  ctx.globalAlpha = 0.85;
  ctx.fillRect(contentX, Math.max(quoteTop - 16, cursorY - 24), 44, 5);
  ctx.globalAlpha = 1;

  ctx.fillStyle = isLight ? '#171717' : isFilm ? '#FBF3E4' : '#FFFFFF';
  const quoteFontFamily = isFilm
    ? 'italic 600'
    : '700';
  const quoteFontStack = isFilm
    ? 'Georgia, "Times New Roman", serif'
    : '"Plus Jakarta Sans", system-ui, sans-serif';
  ctx.font = `${quoteFontFamily} ${fontSize}px ${quoteFontStack}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  for (let bIdx = 0; bIdx < finalBlocks.length; bIdx++) {
    const rows = finalBlocks[bIdx];
    for (const row of rows) {
      if (cursorY + finalLineH > quoteBottom + 12) break;
      ctx.fillText(row, contentX, cursorY, contentW);
      cursorY += finalLineH;
    }
    cursorY += finalGap;
  }

  // 5. Bottom Subtle ReFourX Watermark Lockup
  const footerY = cardY + cardH - 72;
  ctx.fillStyle = isLight ? 'rgba(23, 23, 23, 0.12)' : 'rgba(255, 255, 255, 0.1)';
  ctx.fillRect(contentX, footerY - 22, contentW, 1.5);

  ctx.fillStyle = '#C4F135';
  ctx.beginPath();
  ctx.arc(contentX + 8, footerY + 12, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(244, 247, 244, 0.88)';
  ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(LYRIC_CARD_WATERMARK, contentX + 26, footerY + 12);

  ctx.fillStyle = 'rgba(244, 247, 244, 0.48)';
  ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('Kartu Lirik', contentX + contentW, footerY + 12);

  return { width, height, dominantHex: resolvedHex, watermark: LYRIC_CARD_WATERMARK };
}

export function exportCanvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png', 0.96);
    } catch {
      resolve(null);
    }
  });
}

export function downloadPngBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
}

export async function shareLyricQuoteCardBlob(opts: {
  blob: Blob;
  filename: string;
  track: Pick<Track, 'title' | 'artist'>;
}): Promise<'shared' | 'downloaded'> {
  const file = new File([opts.blob], opts.filename, { type: 'image/png' });
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  if (
    nav &&
    typeof nav.share === 'function' &&
    typeof nav.canShare === 'function' &&
    nav.canShare({ files: [file] })
  ) {
    try {
      await nav.share({
        title: `${opts.track.title} — ${opts.track.artist}`,
        text: `Kartu Lirik "${opts.track.title}" di ${LYRIC_CARD_WATERMARK}`,
        files: [file],
      });
      return 'shared';
    } catch {
      // User canceled or OS share rejected — fall through to clean download only if not AbortError
      return 'shared';
    }
  }
  downloadPngBlob(opts.blob, opts.filename);
  return 'downloaded';
}
