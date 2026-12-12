import { BRAND } from '../../brand/brand';
import type { Track } from '../../types/music';
import { cleanDisplayTrackTitle } from '../lyrics/match';
import {
  LYRIC_CARD_DIMENSIONS,
  type LyricCardAspectRatio,
  type LyricCardTemplateId,
} from '../lyricQuoteCard';
import { computeSmartCropRect } from './aestheticUserVideoEngine';

export const MULTI_SONG_POSTER_MIN_TRACKS = 1;
export const MULTI_SONG_POSTER_MAX_TRACKS = 5;

export interface MultiSongPosterTrackItem {
  id: string;
  title: string;
  artist: string;
  artworkUrl?: string | null;
  durationSec?: number;
}

export interface MultiSongPosterConfig {
  tracks: MultiSongPosterTrackItem[];
  ratio: LyricCardAspectRatio;
  template: LyricCardTemplateId;
  headline: string;
  subtitle?: string;
  showWatermark: boolean;
  /** Optional dim intensity (0.2..0.75) over user photo/video background */
  backdropDim: number;
}

export function clampMultiSongPosterTracks(
  tracks: readonly MultiSongPosterTrackItem[]
): MultiSongPosterTrackItem[] {
  const seen = new Set<string>();
  const out: MultiSongPosterTrackItem[] = [];
  for (const t of tracks) {
    if (!t || !t.id || seen.has(t.id)) continue;
    seen.add(t.id);
    out.push({
      ...t,
      title: cleanDisplayTrackTitle(t.title || 'Tanpa Judul', t.artist),
      artist: (t.artist || 'Artis').trim(),
    });
    if (out.length >= MULTI_SONG_POSTER_MAX_TRACKS) break;
  }
  return out;
}

export function trackToPosterItem(track: Track): MultiSongPosterTrackItem {
  return {
    id: track.id,
    title: cleanDisplayTrackTitle(track.title, track.artist),
    artist: track.artist,
    artworkUrl: track.artworkUrl ?? null,
    durationSec: track.duration,
  };
}

interface PosterPalette {
  bg: string;
  cardBg: string;
  cardBorder: string;
  ink: string;
  muted: string;
  accent: string;
  scrimTop: string;
  scrimBottom: string;
}

function getPosterPalette(template: LyricCardTemplateId): PosterPalette {
  switch (template) {
    case 'alabaster-light':
      return {
        bg: '#F2EDE2',
        cardBg: 'rgba(255, 253, 248, 0.86)',
        cardBorder: 'rgba(23, 23, 23, 0.14)',
        ink: '#171717',
        muted: 'rgba(23, 23, 23, 0.62)',
        accent: '#2D4A2E',
        scrimTop: 'rgba(242, 237, 226, 0.35)',
        scrimBottom: 'rgba(242, 237, 226, 0.86)',
      };
    case 'film-35mm':
      return {
        bg: '#16120F',
        cardBg: 'rgba(26, 21, 17, 0.76)',
        cardBorder: 'rgba(251, 234, 206, 0.18)',
        ink: '#FBF3E4',
        muted: 'rgba(251, 243, 228, 0.68)',
        accent: '#E2B37B',
        scrimTop: 'rgba(18, 14, 11, 0.38)',
        scrimBottom: 'rgba(16, 12, 9, 0.86)',
      };
    case 'swiss-minimal':
      return {
        bg: '#101113',
        cardBg: 'rgba(18, 19, 22, 0.78)',
        cardBorder: 'rgba(255, 255, 255, 0.16)',
        ink: '#F8F8F6',
        muted: 'rgba(248, 248, 246, 0.62)',
        accent: '#FFFFFF',
        scrimTop: 'rgba(12, 13, 15, 0.35)',
        scrimBottom: 'rgba(12, 13, 15, 0.88)',
      };
    case 'matte-dark':
    default:
      return {
        bg: '#090C0A',
        cardBg: 'rgba(14, 18, 15, 0.78)',
        cardBorder: 'rgba(255, 255, 255, 0.14)',
        ink: '#F6F8F6',
        muted: 'rgba(246, 248, 246, 0.64)',
        accent: '#C4F135',
        scrimTop: 'rgba(8, 11, 9, 0.35)',
        scrimBottom: 'rgba(8, 11, 9, 0.86)',
      };
  }
}

function drawRoundedRect(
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

export interface RenderMultiSongPosterOptions {
  canvas: HTMLCanvasElement;
  config: MultiSongPosterConfig;
  backgroundMedia?: HTMLImageElement | HTMLVideoElement | null;
  trackArtworkMap?: Map<string, HTMLImageElement | null>;
}

/**
 * Renders an Auvalys-inspired Multi-Song Editorial Poster combining 1 personal photo/video frame
 * with 1 to 5 selected music cards onto a high-resolution Canvas (9:16, 4:5, or 1:1).
 */
export function renderMultiSongPosterCanvas(opts: RenderMultiSongPosterOptions): {
  width: number;
  height: number;
  renderedTrackCount: number;
  template: LyricCardTemplateId;
} {
  const spec = LYRIC_CARD_DIMENSIONS[opts.config.ratio] ?? LYRIC_CARD_DIMENSIONS['9:16'];
  const { width, height } = spec;
  const tracks = clampMultiSongPosterTracks(opts.config.tracks);
  const palette = getPosterPalette(opts.config.template);

  opts.canvas.width = width;
  opts.canvas.height = height;
  const ctx = opts.canvas.getContext('2d');
  if (!ctx) {
    return {
      width,
      height,
      renderedTrackCount: tracks.length,
      template: opts.config.template,
    };
  }

  // 1. Base editorial fill + optional user photo/video frame with Smart Crop
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  const bg = opts.backgroundMedia;
  if (bg) {
    const srcW = 'videoWidth' in bg ? bg.videoWidth : bg.naturalWidth;
    const srcH = 'videoHeight' in bg ? bg.videoHeight : bg.naturalHeight;
    if (srcW > 0 && srcH > 0) {
      const crop = computeSmartCropRect(srcW, srcH, width, height);
      ctx.drawImage(bg, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height);
    }
  }

  // Adaptive editorial scrim so stacked song cards remain effortlessly legible
  const dim = Math.max(0.2, Math.min(0.8, opts.config.backdropDim ?? 0.52));
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, palette.scrimTop);
  grad.addColorStop(0.45, `rgba(8, 10, 9, ${(dim * 0.65).toFixed(3)})`);
  grad.addColorStop(1, palette.scrimBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const padX = Math.round(width * 0.072);
  const contentW = width - padX * 2;
  const topY = opts.config.ratio === '9:16' ? 148 : 88;

  // 2. Editorial Headline & Date / Mood Subtitle
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = palette.accent;
  ctx.font = '700 22px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(
    `${String(tracks.length).padStart(2, '0')} TRACKS · EDITORIAL MIX`,
    padX,
    topY
  );

  ctx.fillStyle = palette.ink;
  ctx.font =
    opts.config.template === 'film-35mm'
      ? 'italic 700 58px Georgia, "Times New Roman", serif'
      : '700 54px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText((opts.config.headline || 'Soundtrack Hari Ini').trim(), padX, topY + 38, contentW);

  if (opts.config.subtitle?.trim()) {
    ctx.fillStyle = palette.muted;
    ctx.font = '500 26px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(opts.config.subtitle.trim(), padX, topY + 110, contentW);
  }

  // 3. Stacked Song Cards (1..5 cards, gracefully scaled to fit aspect ratio)
  const cardsBottomY = height - (opts.config.ratio === '9:16' ? 148 : 92);
  const cardGap = tracks.length >= 4 ? 18 : 24;
  const cardH =
    opts.config.ratio === '1:1'
      ? tracks.length >= 4
        ? 112
        : 136
      : tracks.length >= 5
        ? 152
        : 172;
  const totalStackH = tracks.length * cardH + Math.max(0, tracks.length - 1) * cardGap;
  const stackStartY = Math.max(topY + 178, cardsBottomY - totalStackH);

  tracks.forEach((item, idx) => {
    const cy = stackStartY + idx * (cardH + cardGap);
    ctx.save();
    drawRoundedRect(ctx, padX, cy, contentW, cardH, 26);
    ctx.fillStyle = palette.cardBg;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = palette.cardBorder;
    ctx.stroke();

    const thumbSize = cardH - 34;
    const thumbX = padX + 18;
    const thumbY = cy + 17;

    ctx.save();
    drawRoundedRect(ctx, thumbX, thumbY, thumbSize, thumbSize, 16);
    ctx.clip();
    const artImg = opts.trackArtworkMap?.get(item.id) ?? null;
    if (artImg && artImg.complete && artImg.naturalWidth > 0) {
      const side = Math.min(artImg.naturalWidth, artImg.naturalHeight);
      ctx.drawImage(
        artImg,
        (artImg.naturalWidth - side) / 2,
        (artImg.naturalHeight - side) / 2,
        side,
        side,
        thumbX,
        thumbY,
        thumbSize,
        thumbSize
      );
    } else {
      ctx.fillStyle = palette.bg;
      ctx.fillRect(thumbX, thumbY, thumbSize, thumbSize);
      ctx.fillStyle = palette.accent;
      ctx.font = '700 34px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('♪', thumbX + thumbSize / 2, thumbY + thumbSize / 2);
    }
    ctx.restore();

    const textX = thumbX + thumbSize + 24;
    const textMaxW = padX + contentW - textX - 68;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    ctx.fillStyle = palette.ink;
    ctx.font = `700 ${cardH < 130 ? 27 : 31}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(item.title, textX, cy + (cardH < 130 ? 24 : 38), textMaxW);

    ctx.fillStyle = palette.muted;
    ctx.font = `500 ${cardH < 130 ? 21 : 24}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(item.artist, textX, cy + (cardH < 130 ? 60 : 84), textMaxW);

    // Index badge right
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.accent;
    ctx.font = '700 22px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(String(idx + 1).padStart(2, '0'), padX + contentW - 24, cy + cardH / 2);

    ctx.restore();
  });

  // 4. Optional Subtle ReFourX Watermark Lockup
  if (opts.config.showWatermark) {
    const footerY = height - (opts.config.ratio === '9:16' ? 76 : 44);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.ink;
    ctx.globalAlpha = 0.72;
    ctx.font = '700 23px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(BRAND.name, padX, footerY);

    ctx.textAlign = 'right';
    ctx.font = '500 19px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText('MULTI-SONG POSTER', padX + contentW, footerY);
    ctx.globalAlpha = 1;
  }

  return {
    width,
    height,
    renderedTrackCount: tracks.length,
    template: opts.config.template,
  };
}
