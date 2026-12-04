/**
 * Milestone 3.2: TAKT Studio — 100% On-Device Poster, Lyric Card & Short Video Renderer (S19).
 * All image/cutout compositing runs locally in browser Canvas; NEVER uploads user photos/videos.
 */

export type StudioAspectRatio = '9:16' | '1:1';
export type StudioTemplateId = 'warm-charcoal' | 'neon-spectrum' | 'editorial-bone';

export interface StudioPosterConfig {
  aspect: StudioAspectRatio;
  template: StudioTemplateId;
  trackTitle: string;
  artist: string;
  lyricLines: string[]; // 1..5 lines
  accentHex?: string;
  backgroundPhoto?: HTMLImageElement | null;
  enableDepthCutout?: boolean;
}

export function getStudioDimensions(aspect: StudioAspectRatio): { width: number; height: number } {
  return aspect === '9:16' ? { width: 1080, height: 1920 } : { width: 1080, height: 1080 };
}

export function renderStudioPosterToCanvas(
  canvas: HTMLCanvasElement,
  config: StudioPosterConfig
): void {
  const { width, height } = getStudioDimensions(config.aspect);
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isLight = config.template === 'editorial-bone';
  const bg = isLight ? '#F5F3EC' : '#0C100D';
  const fg = isLight ? '#161B17' : '#EDEBE3';
  const accent = config.accentHex || (isLight ? '#4D6B12' : '#B8E04A');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Optional user photo background (processed 100% on-device)
  if (config.backgroundPhoto) {
    const img = config.backgroundPhoto;
    const scale = Math.max(width / img.width, height / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    ctx.save();
    ctx.globalAlpha = config.enableDepthCutout ? 0.85 : 0.42;
    ctx.drawImage(img, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
    ctx.restore();

    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, 'rgba(12,16,13,0.55)');
    grad.addColorStop(0.55, 'rgba(12,16,13,0.35)');
    grad.addColorStop(1, 'rgba(12,16,13,0.92)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  // Subtle decorative live-spectrum bars along bottom
  const barCount = 28;
  const barGap = 12;
  const usableW = width - 160;
  const barW = (usableW - barGap * (barCount - 1)) / barCount;
  ctx.save();
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.28;
  for (let i = 0; i < barCount; i++) {
    const h = 28 + Math.abs(Math.sin(i * 0.55)) * 96;
    ctx.fillRect(80 + i * (barW + barGap), height - 110 - h, barW, h);
  }
  ctx.restore();

  // Lyric lines (1..5)
  const lines = config.lyricLines.slice(0, 5);
  const startY = config.aspect === '9:16' ? 560 : 280;
  ctx.fillStyle = fg;
  ctx.font = '700 54px "Plus Jakarta Sans", system-ui, sans-serif';
  lines.forEach((line, idx) => {
    ctx.fillText(line.slice(0, 48), 88, startY + idx * 82, width - 176);
  });

  // Track footer & TAKT watermark
  ctx.fillStyle = accent;
  ctx.font = '700 34px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(config.trackTitle.slice(0, 44), 88, height - 260, width - 176);

  ctx.fillStyle = fg;
  ctx.globalAlpha = 0.72;
  ctx.font = '500 28px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(config.artist.slice(0, 44), 88, height - 210, width - 176);

  ctx.globalAlpha = 0.9;
  ctx.fillStyle = accent;
  ctx.font = '700 24px monospace';
  ctx.fillText('TAKT · OMEGA STUDIO', 88, 96);
}
