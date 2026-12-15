/**
 * ReFourX Studio Pro Overlay Post-Composite Renderer (Zero-Allocation, GPU-Friendly).
 *
 * Composites all visual Studio Pro layers cleanly onto any active Studio template canvas:
 *  - Pro Color Grading (Exposure, Contrast, Saturation, Warmth, Fade) without slow getImageData
 *  - 6 Audio-Reactive Visualizers (Neon Bars, Circular Halo, Wave Ribbon, Pulse Dots, Mirror EQ)
 *  - Dynamic Song Progress Bar (Top Thin, Bottom Pill, Corner Ring)
 *  - Bilingual Dual-Subtitle & Custom Font Pairing lyric bar
 *  - Viral Vector Stickers (NOW PLAYING, VIBE CHECK, FAVORIT, REPEAT 24/7, LIVE LYRICS, BPM)
 *  - Kinetic Creator Watermark (@handle, 4 corners, 3 styles, opacity)
 *  - Cinematic Intro/Outro Fade & Outro Credit Card ("Listen on ReFourX")
 *  - Social Safe-Zone Guide Overlay (preview-only; NEVER leaks into final PNG/video exports)
 */

import { translateLyricLine } from '../lyricsAndChords';
import {
  getFontFamilyForPairing,
  hasActiveStudioProOverlay,
  STUDIO_VIRAL_STICKERS,
  type StudioProConfig,
} from './studioProFeatures';

export interface StudioProRenderContext {
  canvas: HTMLCanvasElement;
  config: StudioProConfig;
  elapsedMs: number;
  clipDurationSec: number;
  trackTitle: string;
  artist: string;
  bpm?: number;
  activeLyricText?: string;
  beatEnergy?: number; // 0..1
  analyserNode?: AnalyserNode | null;
  isExporting: boolean;
  lowPowerPreview?: boolean;
}

// Reusable typed array so audio analyser reads allocate ZERO garbage per frame
let reusableFreqBins: Uint8Array<ArrayBuffer> | null = null;

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function readNormalizedSpectrumBars(
  count: number,
  elapsedMs: number,
  bpm: number,
  beatEnergy: number,
  analyser?: AnalyserNode | null
): number[] {
  const out = new Array<number>(count);
  if (analyser && typeof Uint8Array !== 'undefined') {
    const binCount = analyser.frequencyBinCount;
    if (!reusableFreqBins || reusableFreqBins.length !== binCount) {
      reusableFreqBins = new Uint8Array(binCount);
    }
    try {
      analyser.getByteFrequencyData(reusableFreqBins);
      const usableBins = Math.max(count, Math.floor(binCount * 0.6));
      const step = Math.max(1, Math.floor(usableBins / count));
      let energySum = 0;
      for (let i = 0; i < count; i++) {
        const val = (reusableFreqBins[Math.min(binCount - 1, i * step)] || 0) / 255;
        energySum += val;
        out[i] = Math.max(0.08, Math.min(1, val));
      }
      if (energySum > 0.15) return out;
    } catch {
      // Fall through cleanly to deterministic BPM curve
    }
  }

  const sec = elapsedMs / 1000;
  const beatHz = Math.max(0.8, (bpm || 116) / 60);
  const pulse = Math.pow(Math.max(0, Math.sin(sec * Math.PI * beatHz)), 2);
  const boost = 0.25 + beatEnergy * 0.45 + pulse * 0.3;

  for (let i = 0; i < count; i++) {
    const norm = i / Math.max(1, count - 1);
    const envelope = Math.sin(norm * Math.PI);
    const wave =
      0.5 +
      0.32 * Math.sin(sec * 5.2 + i * 0.65) +
      0.18 * Math.cos(sec * 8.1 - i * 0.42);
    out[i] = Math.max(0.1, Math.min(1, wave * (0.42 + envelope * 0.58) * boost));
  }
  return out;
}

function renderColorGradeLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  config: StudioProConfig
): void {
  const { exposure, contrast, saturation, warmth, fade } = config.colorGrade;
  if (exposure === 0 && contrast === 0 && saturation === 0 && warmth === 0 && fade === 0) {
    return;
  }

  ctx.save();
  // Warmth tint (amber for warm, cool cyan-blue for cold)
  if (warmth !== 0) {
    const alpha = Math.min(0.24, (Math.abs(warmth) / 30) * 0.2);
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = warmth > 0 ? `rgba(255, 168, 76, ${alpha})` : `rgba(88, 178, 255, ${alpha})`;
    ctx.fillRect(0, 0, w, h);
  }

  // Exposure lift or darken
  if (exposure !== 0) {
    const alpha = Math.min(0.28, (Math.abs(exposure) / 30) * 0.24);
    ctx.globalCompositeOperation = exposure > 0 ? 'screen' : 'multiply';
    ctx.fillStyle = exposure > 0 ? `rgba(255, 255, 255, ${alpha})` : `rgba(0, 0, 0, ${alpha})`;
    ctx.fillRect(0, 0, w, h);
  }

  // Contrast overlay punch
  if (contrast > 0) {
    const alpha = Math.min(0.24, (contrast / 40) * 0.2);
    ctx.globalCompositeOperation = 'overlay';
    ctx.fillStyle = `rgba(18, 18, 24, ${alpha})`;
    ctx.fillRect(0, 0, w, h);
  } else if (contrast < 0) {
    const alpha = Math.min(0.22, (Math.abs(contrast) / 30) * 0.18);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(128, 128, 134, ${alpha})`;
    ctx.fillRect(0, 0, w, h);
  }

  // Saturation (desaturate via color blend, boost via soft-light glow)
  if (saturation < 0) {
    const alpha = Math.min(0.88, Math.abs(saturation) / 50);
    ctx.globalCompositeOperation = 'saturation';
    ctx.fillStyle = `rgba(128, 128, 128, ${alpha})`;
    ctx.fillRect(0, 0, w, h);
  } else if (saturation > 0) {
    const alpha = Math.min(0.18, (saturation / 50) * 0.16);
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = `rgba(255, 92, 168, ${alpha})`;
    ctx.fillRect(0, 0, w, h);
  }

  // Matte analog film fade (lifts deep blacks cleanly)
  if (fade > 0) {
    const alpha = Math.min(0.26, (fade / 35) * 0.22);
    ctx.globalCompositeOperation = 'lighten';
    ctx.fillStyle = `rgba(38, 36, 44, ${alpha})`;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

function renderAudioVisualizerLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  config: StudioProConfig,
  elapsedMs: number,
  bpm: number,
  beatEnergy: number,
  analyser?: AnalyserNode | null,
  lowPowerPreview?: boolean
): void {
  if (config.visualizerStyle === 'off') return;
  const accent = config.visualizerAccent || '#C4F135';
  const count = config.visualizerStyle === 'circular-halo' ? 32 : 24;
  const bars = readNormalizedSpectrumBars(count, elapsedMs, bpm, beatEnergy, analyser);

  ctx.save();
  ctx.fillStyle = accent;
  ctx.strokeStyle = accent;
  if (!lowPowerPreview) {
    ctx.shadowColor = accent;
    ctx.shadowBlur = 12;
  }

  if (config.visualizerStyle === 'neon-bars' || config.visualizerStyle === 'mirror-eq') {
    const areaW = w * 0.68;
    const startX = (w - areaW) / 2;
    const baseY = h * 0.87;
    const maxH = h * 0.085;
    const gap = areaW / count;
    const barW = Math.max(3, gap * 0.56);

    for (let i = 0; i < count; i++) {
      const bh = Math.max(4, bars[i] * maxH);
      const bx = startX + i * gap;
      ctx.globalAlpha = 0.82;
      if (config.visualizerStyle === 'mirror-eq') {
        drawRoundedRectPath(ctx, bx, baseY - bh * 0.55, barW, bh * 1.1, barW / 2);
      } else {
        drawRoundedRectPath(ctx, bx, baseY - bh, barW, bh, barW / 2);
      }
      ctx.fill();
    }
  } else if (config.visualizerStyle === 'circular-halo') {
    const cx = w * 0.5;
    const cy = h * 0.46;
    const radius = Math.min(w, h) * 0.25;
    const maxSpike = Math.min(w, h) * 0.055;
    ctx.lineWidth = Math.max(2.5, w * 0.0045);
    ctx.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
      const len = 6 + bars[i] * maxSpike;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
      ctx.lineTo(cx + Math.cos(angle) * (radius + len), cy + Math.sin(angle) * (radius + len));
      ctx.stroke();
    }
  } else if (config.visualizerStyle === 'wave-ribbon') {
    const areaW = w * 0.76;
    const startX = (w - areaW) / 2;
    const midY = h * 0.84;
    const amp = h * 0.045;
    ctx.lineWidth = Math.max(3, w * 0.005);
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const x = startX + (i / (count - 1)) * areaW;
      const dir = i % 2 === 0 ? -1 : 1;
      const y = midY + dir * bars[i] * amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else if (config.visualizerStyle === 'pulse-dots') {
    const areaW = w * 0.64;
    const startX = (w - areaW) / 2;
    const y = h * 0.86;
    for (let i = 0; i < count; i++) {
      const x = startX + (i / (count - 1)) * areaW;
      const r = Math.max(2.5, (w * 0.004) + bars[i] * (w * 0.009));
      ctx.globalAlpha = 0.45 + bars[i] * 0.5;
      ctx.beginPath();
      ctx.arc(x, y - bars[i] * (h * 0.025), r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function renderProgressBarLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  config: StudioProConfig,
  progress01: number
): void {
  if (config.progressBarStyle === 'off') return;
  const pct = Math.max(0, Math.min(1, progress01));
  const accent = config.visualizerAccent || '#C4F135';

  ctx.save();
  if (config.progressBarStyle === 'top-thin') {
    const barH = Math.max(4, Math.round(h * 0.0045));
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(0, 0, w, barH);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, w * pct, barH);
  } else if (config.progressBarStyle === 'bottom-pill') {
    const barW = w * 0.56;
    const barH = Math.max(6, Math.round(h * 0.006));
    const bx = (w - barW) / 2;
    const by = h * 0.935;
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    drawRoundedRectPath(ctx, bx, by, barW, barH, barH / 2);
    ctx.fill();
    ctx.fillStyle = accent;
    drawRoundedRectPath(ctx, bx, by, Math.max(barH, barW * pct), barH, barH / 2);
    ctx.fill();
  } else if (config.progressBarStyle === 'corner-ring') {
    const r = Math.max(16, Math.round(Math.min(w, h) * 0.028));
    const cx = w - r * 2.1;
    const cy = h - r * 2.4;
    ctx.lineWidth = Math.max(3, r * 0.22);
    ctx.strokeStyle = 'rgba(255,255,255,0.24)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
    ctx.stroke();
  }
  ctx.restore();
}

function renderDualSubtitleLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  config: StudioProConfig,
  activeLyricText?: string
): void {
  if (!config.dualSubtitleEnabled) return;
  const raw = (activeLyricText || '').trim();
  if (!raw) return;
  const translated = translateLyricLine(raw, 'id');
  const display = translated && translated.toLowerCase() !== raw.toLowerCase() ? translated : raw;

  const fontSize = Math.round(Math.min(w, h) * 0.028 * Math.max(0.8, Math.min(1.35, config.lyricScale)));
  const yCenter = h * (0.76 + (config.lyricVerticalOffsetPct / 100) * 0.4);

  ctx.save();
  ctx.font = `600 ${fontSize}px ${getFontFamilyForPairing(config.fontPairing)}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const maxW = w * 0.82;
  const clipped = display.length > 62 ? `${display.slice(0, 61)}…` : display;
  const metrics = ctx.measureText(clipped);
  const pillW = Math.min(maxW, metrics.width + fontSize * 1.4);
  const pillH = fontSize * 1.9;

  ctx.fillStyle = 'rgba(8, 10, 12, 0.58)';
  drawRoundedRectPath(ctx, (w - pillW) / 2, yCenter - pillH / 2, pillW, pillH, pillH / 2);
  ctx.fill();

  if (config.lyricGlow) {
    ctx.shadowColor = 'rgba(196, 241, 53, 0.45)';
    ctx.shadowBlur = 10;
  }
  ctx.fillStyle = '#F4F4F5';
  ctx.fillText(clipped, w / 2, yCenter, maxW - fontSize);
  ctx.restore();
}

function renderViralStickerLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  config: StudioProConfig,
  bpm: number
): void {
  if (config.viralSticker === 'none') return;
  const meta = STUDIO_VIRAL_STICKERS.find((s) => s.id === config.viralSticker);
  if (!meta || !meta.badgeText) return;

  const label =
    config.viralSticker === 'bpm-badge' ? `⚡ ${Math.round(bpm || 116)} BPM` : meta.badgeText;
  const fontSize = Math.max(13, Math.round(Math.min(w, h) * 0.023));

  ctx.save();
  ctx.font = `800 ${fontSize}px ${getFontFamilyForPairing(config.fontPairing)}`;
  const textW = ctx.measureText(label).width;
  const padX = fontSize * 0.9;
  const pillW = textW + padX * 2;
  const pillH = fontSize * 2.05;
  const x = w * 0.06;
  const y = h * 0.065;

  ctx.fillStyle = 'rgba(10, 12, 14, 0.72)';
  ctx.strokeStyle = meta.accent;
  ctx.lineWidth = Math.max(1.5, w * 0.0022);
  drawRoundedRectPath(ctx, x, y, pillW, pillH, pillH / 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = meta.accent;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + padX, y + pillH / 2);
  ctx.restore();
}

function renderWatermarkLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  config: StudioProConfig
): void {
  const text = config.watermarkText.trim();
  if (!text) return;
  const fontSize = Math.max(13, Math.round(Math.min(w, h) * 0.024));
  const padEdgeX = w * 0.055;
  const padEdgeY = h * 0.065;

  ctx.save();
  ctx.globalAlpha = Math.max(0.2, Math.min(1, config.watermarkOpacity));
  ctx.font = `700 ${fontSize}px ${getFontFamilyForPairing(config.fontPairing)}`;
  const tw = ctx.measureText(text).width;
  const pillW = tw + fontSize * 1.4;
  const pillH = fontSize * 1.9;

  const isRight = config.watermarkPosition.includes('right');
  const isBottom = config.watermarkPosition.includes('bottom');
  const x = isRight ? w - padEdgeX - pillW : padEdgeX;
  const y = isBottom ? h - padEdgeY - pillH : padEdgeY;

  if (config.watermarkStyle === 'pill-glass') {
    ctx.fillStyle = 'rgba(12, 14, 16, 0.56)';
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.5;
    drawRoundedRectPath(ctx, x, y, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.stroke();
  } else if (config.watermarkStyle === 'editorial') {
    ctx.fillStyle = 'rgba(196, 241, 53, 0.92)';
    ctx.fillRect(x, y + pillH * 0.2, 4, pillH * 0.6);
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + fontSize * 0.7, y + pillH / 2);
  ctx.restore();
}

function renderFadeAndOutroCreditLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  config: StudioProConfig,
  elapsedSec: number,
  clipDurationSec: number,
  trackTitle: string,
  artist: string
): void {
  const safeDur = Math.max(1, clipDurationSec);
  let blackAlpha = 0;

  if (config.introFadeSec > 0 && elapsedSec < config.introFadeSec) {
    blackAlpha = Math.max(blackAlpha, 1 - elapsedSec / config.introFadeSec);
  }
  const remaining = safeDur - elapsedSec;
  if (config.outroFadeSec > 0 && remaining < config.outroFadeSec) {
    blackAlpha = Math.max(blackAlpha, 1 - Math.max(0, remaining) / config.outroFadeSec);
  }

  if (blackAlpha > 0.01) {
    ctx.save();
    ctx.fillStyle = `rgba(5, 7, 6, ${Math.min(1, blackAlpha)})`;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  // Outro credit card appears smoothly in the final 1.6s when enabled
  if (config.outroCreditEnabled && remaining <= 1.6) {
    const cardAlpha = Math.max(0, Math.min(1, (1.6 - Math.max(0, remaining)) / 0.55));
    ctx.save();
    ctx.globalAlpha = cardAlpha;
    ctx.fillStyle = 'rgba(6, 9, 7, 0.84)';
    ctx.fillRect(0, 0, w, h);
    const titleSize = Math.round(Math.min(w, h) * 0.044);
    const subSize = Math.round(Math.min(w, h) * 0.025);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#C4F135';
    ctx.font = `800 ${subSize}px ${getFontFamilyForPairing(config.fontPairing)}`;
    ctx.fillText('LISTEN ON REFOURX', w / 2, h * 0.44);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${titleSize}px ${getFontFamilyForPairing(config.fontPairing)}`;
    ctx.fillText(trackTitle.slice(0, 34), w / 2, h * 0.51, w * 0.84);
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = `500 ${subSize}px ${getFontFamilyForPairing(config.fontPairing)}`;
    ctx.fillText(artist.slice(0, 36), w / 2, h * 0.565, w * 0.8);
    ctx.restore();
  }
}

function renderSafeZoneGuideOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  platform: StudioProConfig['safeZonePlatform']
): void {
  if (platform === 'off') return;
  const topInset = platform === 'tiktok' ? 0.13 : platform === 'reels' ? 0.12 : 0.1;
  const bottomInset = platform === 'tiktok' ? 0.24 : platform === 'reels' ? 0.22 : platform === 'shorts' ? 0.2 : 0.15;
  const rightInset = platform === 'whatsapp' ? 0.04 : 0.15;
  const leftInset = 0.05;

  const safeX = w * leftInset;
  const safeY = h * topInset;
  const safeW = w * (1 - leftInset - rightInset);
  const safeH = h * (1 - topInset - bottomInset);

  ctx.save();
  ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
  ctx.fillRect(0, 0, w, safeY);
  ctx.fillRect(0, safeY + safeH, w, h - (safeY + safeH));
  ctx.fillRect(safeX + safeW, safeY, w - (safeX + safeW), safeH);

  ctx.strokeStyle = 'rgba(196, 241, 53, 0.82)';
  ctx.lineWidth = Math.max(2, w * 0.003);
  ctx.setLineDash([10, 8]);
  ctx.strokeRect(safeX, safeY, safeW, safeH);
  ctx.setLineDash([]);

  const fontSize = Math.max(12, Math.round(w * 0.022));
  ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
  ctx.fillStyle = '#C4F135';
  ctx.textAlign = 'left';
  ctx.fillText(`SAFE ZONE · ${platform.toUpperCase()} (tidak ikut terekspor)`, safeX + 8, safeY + fontSize + 6);
  ctx.restore();
}

/**
 * Composites all enabled Studio Pro layers in device-pixel coordinates on top of the active canvas.
 */
export function renderStudioProOverlays(opts: StudioProRenderContext): void {
  if (!opts.canvas || !hasActiveStudioProOverlay(opts.config, opts.isExporting)) {
    return;
  }
  const ctx = opts.canvas.getContext('2d');
  if (!ctx) return;

  const w = opts.canvas.width;
  const h = opts.canvas.height;
  if (w <= 0 || h <= 0) return;

  const elapsedSec = Math.max(0, opts.elapsedMs / 1000);
  const clipDur = Math.max(1, opts.clipDurationSec || 15);
  const progress01 = (elapsedSec % clipDur) / clipDur;

  ctx.save();
  if (typeof ctx.setTransform === 'function') {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  renderColorGradeLayer(ctx, w, h, opts.config);
  renderAudioVisualizerLayer(
    ctx,
    w,
    h,
    opts.config,
    opts.elapsedMs,
    opts.bpm || 116,
    opts.beatEnergy ?? 0.35,
    opts.analyserNode,
    opts.lowPowerPreview
  );
  renderProgressBarLayer(ctx, w, h, opts.config, progress01);
  renderDualSubtitleLayer(ctx, w, h, opts.config, opts.activeLyricText);
  renderViralStickerLayer(ctx, w, h, opts.config, opts.bpm || 116);
  renderWatermarkLayer(ctx, w, h, opts.config);
  renderFadeAndOutroCreditLayer(
    ctx,
    w,
    h,
    opts.config,
    elapsedSec,
    clipDur,
    opts.trackTitle,
    opts.artist
  );
  if (!opts.isExporting) {
    renderSafeZoneGuideOverlay(ctx, w, h, opts.config.safeZonePlatform);
  }
  ctx.restore();
}
