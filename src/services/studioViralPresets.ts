/**
 * ReFourX Studio v10.5 — 10 Viral Visual Presets ("Mix Viral Lengkap")
 *
 * Pure 2D Canvas 60fps renderers safeguarded with `safeDrawImage` so zero-size
 * buffers never crash preview or HD video export.
 *
 * Presets:
 * 1. vinyl-turntable     — Spinning 33RPM grooved vinyl + tonearm + kinetic lyrics
 * 2. vhs-retro-cam       — 1998 VHS camcorder scanlines + REC HUD + karaoke subtitle
 * 3. chat-story-dm       — Animated dark glass DM chat bubbles + song attachment card
 * 4. polaroid-scrapbook  — Drifting cream Polaroid cards + tape + Caveat handwritten captions
 * 5. neon-cyber-wave     — Retro perspective synthwave horizon + live beat spectrum
 * 6. editorial-magazine  — High-fashion monochrome + lime Swiss magazine cover
 * 7. ios-notes-diary     — Authentic Apple Notes sheet + blinking cursor + highlighted lyric
 * 8. cd-y2k-player       — Iridescent spinning Y2K CD jewel player + metallic LCD
 * 9. receipt-spotify-top — Perforated thermal music receipt / concert ticket + barcode
 * 10. terminal-matrix-hud — Crisp hacker terminal HUD + ASCII equalizer + shell lyrics
 */

import { isDrawableCanvasSource, safeDrawImage } from './studioCanvasGuard';
import type {
  ClipLyricLine,
  MotionLyricStyleId,
  ReelsStudioConfig,
} from './studioVideoEngine';

export type ViralExtraTemplateId =
  | 'vinyl-turntable'
  | 'vhs-retro-cam'
  | 'chat-story-dm'
  | 'polaroid-scrapbook'
  | 'neon-cyber-wave'
  | 'editorial-magazine'
  | 'ios-notes-diary'
  | 'cd-y2k-player'
  | 'receipt-spotify-top'
  | 'terminal-matrix-hud';

export const VIRAL_EXTRA_TEMPLATES: readonly {
  id: ViralExtraTemplateId;
  label: string;
  subtitle: string;
}[] = [
  { id: 'vinyl-turntable', label: 'Vinyl 3D', subtitle: 'Piringan 33RPM + Jarum' },
  { id: 'vhs-retro-cam', label: 'VHS 1998', subtitle: 'Kamera Retro + Scanline' },
  { id: 'chat-story-dm', label: 'Chat DM', subtitle: 'Gelembung Chat Lirik' },
  { id: 'polaroid-scrapbook', label: 'Polaroid', subtitle: 'Kolase Foto + Tulisan' },
  { id: 'neon-cyber-wave', label: 'Cyber Wave', subtitle: 'Grid Neon + Spektrum' },
  { id: 'editorial-magazine', label: 'Majalah', subtitle: 'Cover Editorial Swiss' },
  { id: 'ios-notes-diary', label: 'iOS Notes', subtitle: 'Catatan Harian Lirik' },
  { id: 'cd-y2k-player', label: 'Y2K CD', subtitle: 'Kepingan CD Hologram' },
  { id: 'receipt-spotify-top', label: 'Struk Lagu', subtitle: 'Struk Musik + Barcode' },
  { id: 'terminal-matrix-hud', label: 'Terminal', subtitle: 'CLI Hacker + ASCII EQ' },
];

export interface ViralPresetRenderContext {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  config: ReelsStudioConfig;
  animTimeMs: number;
  beatEnergy: number;
  clipLines: ClipLyricLine[];
  activeIdx: number;
  lineProgress: number;
  renderMotionLine: (params: {
    text: string;
    x: number;
    y: number;
    maxWidth: number;
    fontPx: number;
    weight: number;
    opacity: number;
    blurPx: number;
    isActive: boolean;
    lineProgress: number;
    animTimeMs: number;
    beatEnergy: number;
    motionStyle: MotionLyricStyleId;
    align: CanvasTextAlign;
    reducedMotion?: boolean;
    maxLines?: number;
  }) => void;
}

export function isViralExtraTemplate(id: string): id is ViralExtraTemplateId {
  return VIRAL_EXTRA_TEMPLATES.some((t) => t.id === id);
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function drawRounded(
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

function drawCoverBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  source: HTMLImageElement | HTMLVideoElement | null | undefined,
  blurPx = 38,
  alpha = 0.45
): void {
  if (!isDrawableCanvasSource(source)) return;
  const sw = 'videoWidth' in source ? source.videoWidth : source.naturalWidth;
  const sh = 'videoHeight' in source ? source.videoHeight : source.naturalHeight;
  if (sw <= 0 || sh <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (blurPx > 0 && typeof ctx.filter === 'string') {
    ctx.filter = `blur(${blurPx}px) saturate(1.15)`;
  }
  const scale = Math.max(width / sw, height / sh) * 1.12;
  const dw = sw * scale;
  const dh = sh * scale;
  safeDrawImage(ctx, source, (width - dw) / 2, (height - dh) / 2, dw, dh);
  ctx.restore();
}

function drawSafeSquareCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null | undefined,
  x: number,
  y: number,
  size: number,
  radius: number,
  seedText: string
): void {
  ctx.save();
  drawRounded(ctx, x, y, size, size, radius);
  ctx.clip();
  if (isDrawableCanvasSource(img) && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const scale = Math.max(size / img.naturalWidth, size / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    safeDrawImage(ctx, img, x + (size - dw) / 2, y + (size - dh) / 2, dw, dh);
  } else {
    const g = ctx.createLinearGradient(x, y, x + size, y + size);
    g.addColorStop(0, '#27272A');
    g.addColorStop(1, '#0B0F0C');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = '#C4F135';
    ctx.font = `800 ${Math.round(size * 0.28)}px "Outfit", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((seedText.slice(0, 2) || 'RX').toUpperCase(), x + size / 2, y + size / 2);
  }
  ctx.restore();
}

function formatMMSS(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function renderViralExtraTemplate(rc: ViralPresetRenderContext): void {
  const template = rc.config.template as ViralExtraTemplateId;
  switch (template) {
    case 'vinyl-turntable':
      renderVinylTurntable(rc);
      return;
    case 'vhs-retro-cam':
      renderVhsRetroCam(rc);
      return;
    case 'chat-story-dm':
      renderChatStoryDm(rc);
      return;
    case 'polaroid-scrapbook':
      renderPolaroidScrapbook(rc);
      return;
    case 'neon-cyber-wave':
      renderNeonCyberWave(rc);
      return;
    case 'editorial-magazine':
      renderEditorialMagazine(rc);
      return;
    case 'ios-notes-diary':
      renderIosNotesDiary(rc);
      return;
    case 'cd-y2k-player':
      renderCdY2kPlayer(rc);
      return;
    case 'receipt-spotify-top':
      renderReceiptSpotifyTop(rc);
      return;
    case 'terminal-matrix-hud':
    default:
      renderTerminalMatrixHud(rc);
      return;
  }
}

// 1. VINYL TURNTABLE 3D
function renderVinylTurntable(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, beatEnergy, clipLines, activeIdx, lineProgress } = rc;
  const isLandscape = width > height;
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#14110E');
  bg.addColorStop(1, '#09090B');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  drawCoverBackground(ctx, width, height, config.backgroundMedia || config.coverImage, 44, 0.32);

  // Subtle warm vignette
  const vig = ctx.createRadialGradient(width * 0.5, height * 0.44, 80, width * 0.5, height * 0.5, Math.max(width, height) * 0.72);
  vig.addColorStop(0, 'rgba(20,16,12,0.18)');
  vig.addColorStop(1, 'rgba(6,6,8,0.88)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  const discR = Math.min(width, height) * (isLandscape ? 0.29 : 0.30);
  const discCx = isLandscape ? width * 0.31 : width * 0.55;
  const discCy = isLandscape ? height * 0.48 : height * 0.35;
  const sleeveSize = discR * 1.88;
  const sleeveX = discCx - sleeveSize * 0.78;
  const sleeveY = discCy - sleeveSize * 0.5;

  // Spinning grooved black vinyl disc emerging right of sleeve
  ctx.save();
  ctx.translate(discCx + discR * 0.26, discCy);
  const spin = config.reducedMotion ? 0 : (animTimeMs / 1000) * 1.45;
  ctx.rotate(spin);

  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 42;
  ctx.beginPath();
  ctx.arc(0, 0, discR, 0, Math.PI * 2);
  ctx.fillStyle = '#0A0A0D';
  ctx.fill();
  ctx.shadowBlur = 0;

  // Grooves
  for (let r = discR * 0.42; r < discR * 0.96; r += 8) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  // Anisotropic light reflection sheen
  const sheen = ctx.createLinearGradient(-discR, -discR, discR, discR);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0.12)');
  sheen.addColorStop(0.55, 'rgba(196,241,53,0.08)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.arc(0, 0, discR, 0, Math.PI * 2);
  ctx.fill();

  // Center vinyl label artwork
  const labelR = discR * 0.34;
  drawSafeSquareCover(ctx, config.coverImage, -labelR, -labelR, labelR * 2, labelR, config.trackTitle);
  ctx.beginPath();
  ctx.arc(0, 0, labelR * 0.16, 0, Math.PI * 2);
  ctx.fillStyle = '#09090B';
  ctx.fill();
  ctx.restore();

  // Sleeve cover on left
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.68)';
  ctx.shadowBlur = 36;
  drawSafeSquareCover(ctx, config.coverImage, sleeveX, sleeveY, sleeveSize, 16, config.trackTitle);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  drawRounded(ctx, sleeveX, sleeveY, sleeveSize, sleeveSize, 16);
  ctx.stroke();
  ctx.restore();

  // Tonearm needle gently tracking
  const armPivotX = discCx + discR * 1.08;
  const armPivotY = discCy - discR * 0.85;
  ctx.save();
  ctx.translate(armPivotX, armPivotY);
  ctx.rotate(0.42 + beatEnergy * 0.025);
  ctx.strokeStyle = '#E4E4E7';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-discR * 0.25, discR * 0.92);
  ctx.stroke();
  ctx.fillStyle = '#C4F135';
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Lyrics + metadata zone
  const lyricX = isLandscape ? width * 0.72 : width * 0.5;
  const lyricY = isLandscape ? height * 0.48 : height * 0.72;
  const lyricMaxW = isLandscape ? width * 0.44 : width * 0.84;
  const activeText = clipLines[activeIdx]?.text || config.trackTitle;
  const nextText = clipLines[activeIdx + 1]?.text || '';

  rc.renderMotionLine({
    text: activeText,
    x: lyricX,
    y: lyricY,
    maxWidth: lyricMaxW,
    fontPx: isLandscape ? 42 : 38,
    weight: 800,
    opacity: 1,
    blurPx: 0,
    isActive: true,
    lineProgress,
    animTimeMs,
    beatEnergy,
    motionStyle: config.motionLyricStyle || 'karaoke-sweep',
    align: 'center',
    reducedMotion: config.reducedMotion,
    maxLines: 3,
  });

  if (nextText) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(244,247,244,0.42)';
    ctx.font = `600 ${isLandscape ? 24 : 22}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(nextText.slice(0, 48), lyricX, lyricY + 104, lyricMaxW);
    ctx.restore();
  }

  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(244,247,244,0.72)';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(`33⅓ RPM · ${config.trackTitle} — ${config.artist} · ReFourX`, width * 0.5, height - 46, width - 80);
  ctx.restore();
}

// 2. VHS 1998 CAMCORDER
function renderVhsRetroCam(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, beatEnergy, clipLines, activeIdx, lineProgress } = rc;
  ctx.fillStyle = '#07090D';
  ctx.fillRect(0, 0, width, height);
  drawCoverBackground(ctx, width, height, config.backgroundMedia || config.coverImage, 10, 0.78);

  // Retro green-magenta tint wash
  const tint = ctx.createLinearGradient(0, 0, width, height);
  tint.addColorStop(0, 'rgba(18, 28, 48, 0.42)');
  tint.addColorStop(1, 'rgba(38, 12, 24, 0.56)');
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, width, height);

  // CRT Scanlines + tracking jitter band
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let y = 0; y < height; y += 6) {
    ctx.fillRect(0, y, width, 2);
  }
  const glitchY = ((animTimeMs * 0.14) % height);
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.fillRect(0, glitchY, width, 18 + beatEnergy * 14);
  ctx.restore();

  // Viewfinder corner brackets
  const m = 48;
  const bLen = 42;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.72)';
  ctx.lineWidth = 3;
  [
    [m, m, 1, 1],
    [width - m, m, -1, 1],
    [m, height - m, 1, -1],
    [width - m, height - m, -1, -1],
  ].forEach(([cx, cy, dx, dy]) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dy * bLen);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * bLen, cy);
    ctx.stroke();
  });

  // Top-left REC blinking dot + SP mode
  const recOn = Math.floor(animTimeMs / 500) % 2 === 0;
  ctx.fillStyle = recOn ? '#EF4444' : 'rgba(239,68,68,0.25)';
  ctx.beginPath();
  ctx.arc(m + 24, m + 28, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('REC  ●  SP', m + 46, m + 37);

  // Top-right battery & counter
  ctx.textAlign = 'right';
  const elapsedSec = (config.startSec || 0) + animTimeMs / 1000;
  ctx.fillText(`PLAY ▶  00:${formatMMSS(elapsedSec)}`, width - m - 16, m + 37);
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = '600 20px "JetBrains Mono", monospace';
  ctx.fillText('DEC 08 1998 · ReFourX VHS', width - m - 16, height - m - 18);
  ctx.textAlign = 'left';
  ctx.fillText(`${config.trackTitle.slice(0, 24)} — ${config.artist.slice(0, 18)}`, m + 16, height - m - 18);
  ctx.restore();

  // Yellow-white cinema subtitle karaoke lyric near lower third
  const activeText = clipLines[activeIdx]?.text || config.trackTitle;
  rc.renderMotionLine({
    text: activeText,
    x: width * 0.5,
    y: height * 0.72,
    maxWidth: width * 0.82,
    fontPx: width > height ? 44 : 40,
    weight: 800,
    opacity: 1,
    blurPx: 0,
    isActive: true,
    lineProgress,
    animTimeMs,
    beatEnergy,
    motionStyle: config.motionLyricStyle || 'glitch-beat',
    align: 'center',
    reducedMotion: config.reducedMotion,
    maxLines: 3,
  });
}

// 3. CHAT STORY DM
function renderChatStoryDm(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, clipLines, activeIdx, lineProgress } = rc;
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#0C1116');
  bg.addColorStop(1, '#07090C');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  drawCoverBackground(ctx, width, height, config.coverImage, 48, 0.24);

  const padX = Math.round(width * 0.07);
  const topBarH = 112;
  // Chat header bar
  ctx.fillStyle = 'rgba(18, 24, 22, 0.88)';
  ctx.fillRect(0, 0, width, topBarH);
  drawSafeSquareCover(ctx, config.coverImage, padX, 24, 64, 32, config.trackTitle);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#F4F7F4';
  ctx.font = '700 26px "Outfit", sans-serif';
  ctx.fillText(config.artist.slice(0, 26), padX + 82, 52, width - padX * 2 - 120);
  ctx.fillStyle = '#C4F135';
  ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Sedang memutar · ${config.trackTitle.slice(0, 28)}`, padX + 82, 80, width - padX * 2 - 120);

  // Visible chat messages leading up to activeIdx
  const startMsg = Math.max(0, activeIdx - 3);
  const visibleMsgs = clipLines.slice(startMsg, activeIdx + 1);
  let curY = topBarH + 56;
  const maxBubbleW = width * 0.74;

  visibleMsgs.forEach((line, i) => {
    const absIdx = startMsg + i;
    const isOutgoing = absIdx % 2 === 1;
    const isLast = absIdx === activeIdx;
    const text = isLast
      ? line.text.slice(0, Math.max(2, Math.ceil(line.text.length * clamp01(lineProgress * 1.4))))
      : line.text;

    ctx.save();
    ctx.font = '600 27px "Plus Jakarta Sans", sans-serif';
    const words = text.split(/\s+/).filter(Boolean);
    const wrapped: string[] = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(test).width > maxBubbleW - 44 && cur) {
        wrapped.push(cur);
        cur = w;
      } else {
        cur = test;
      }
    }
    if (cur) wrapped.push(cur);
    const linesArr = wrapped.slice(0, 3);
    const widest = Math.max(120, ...linesArr.map((l) => ctx.measureText(l).width));
    const bw = Math.min(maxBubbleW, widest + 48);
    const bh = linesArr.length * 36 + 34;
    const bx = isOutgoing ? width - padX - bw : padX;

    drawRounded(ctx, bx, curY, bw, bh, 26);
    ctx.fillStyle = isOutgoing ? '#C4F135' : 'rgba(28, 35, 30, 0.94)';
    ctx.fill();
    if (!isOutgoing) {
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.fillStyle = isOutgoing ? '#0B0F0C' : '#F4F7F4';
    ctx.textAlign = 'left';
    linesArr.forEach((ln, li) => {
      ctx.fillText(ln, bx + 24, curY + 42 + li * 36, bw - 48);
    });
    ctx.restore();
    curY += bh + 22;
  });

  // Animated typing indicator pill below last message
  if (curY < height - 150) {
    drawRounded(ctx, padX, curY, 108, 48, 24);
    ctx.fillStyle = 'rgba(28, 35, 30, 0.88)';
    ctx.fill();
    for (let d = 0; d < 3; d++) {
      const bounce = Math.sin(animTimeMs * 0.008 - d * 0.9) * 4;
      ctx.fillStyle = '#C4F135';
      ctx.beginPath();
      ctx.arc(padX + 32 + d * 22, curY + 24 + bounce, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Bottom music share bar
  const footY = height - 92;
  drawRounded(ctx, padX, footY, width - padX * 2, 58, 29);
  ctx.fillStyle = 'rgba(20, 26, 22, 0.9)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.stroke();
  ctx.fillStyle = 'rgba(244,247,244,0.58)';
  ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Balas cerita di ReFourX...', padX + 26, footY + 36);
}

// 4. POLAROID SCRAPBOOK
function renderPolaroidScrapbook(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, beatEnergy, clipLines, activeIdx, lineProgress } = rc;
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#1B1917');
  bg.addColorStop(1, '#0E0D0C');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  drawCoverBackground(ctx, width, height, config.backgroundMedia || config.coverImage, 40, 0.3);

  const isLandscape = width > height;
  const cardW = Math.min(width * (isLandscape ? 0.38 : 0.68), 520);
  const cardH = cardW * 1.22;
  const cx = isLandscape ? width * 0.30 : width * 0.5;
  const cy = isLandscape ? height * 0.5 : height * 0.42;
  const sway = config.reducedMotion ? -0.04 : Math.sin(animTimeMs * 0.0014) * 0.05 - 0.03;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(sway);
  ctx.shadowColor = 'rgba(0,0,0,0.62)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 18;
  drawRounded(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 10);
  ctx.fillStyle = '#F7F5EE';
  ctx.fill();
  ctx.shadowBlur = 0;

  // Masking tape strip on top
  ctx.fillStyle = 'rgba(234, 224, 198, 0.65)';
  ctx.save();
  ctx.rotate(-0.08);
  ctx.fillRect(-cardW * 0.18, -cardH / 2 - 18, cardW * 0.36, 34);
  ctx.restore();

  // Photo inside Polaroid
  const pad = cardW * 0.065;
  const photoSz = cardW - pad * 2;
  drawSafeSquareCover(ctx, config.coverImage, -cardW / 2 + pad, -cardH / 2 + pad, photoSz, 4, config.trackTitle);

  // Handwritten Caveat caption
  ctx.fillStyle = '#1C1917';
  ctx.font = `700 ${Math.round(cardW * 0.085)}px "Caveat", cursive, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(config.trackTitle.slice(0, 26), 0, cardH / 2 - cardH * 0.11, photoSz);
  ctx.fillStyle = '#57534E';
  ctx.font = `600 ${Math.round(cardW * 0.055)}px "Caveat", cursive, sans-serif`;
  ctx.fillText(`${config.artist.slice(0, 28)} · ReFourX`, 0, cardH / 2 - cardH * 0.04, photoSz);
  ctx.restore();

  // Motion lyric below or right
  const activeText = clipLines[activeIdx]?.text || config.trackTitle;
  rc.renderMotionLine({
    text: activeText,
    x: isLandscape ? width * 0.72 : width * 0.5,
    y: isLandscape ? height * 0.5 : height * 0.80,
    maxWidth: isLandscape ? width * 0.42 : width * 0.84,
    fontPx: isLandscape ? 42 : 38,
    weight: 800,
    opacity: 1,
    blurPx: 0,
    isActive: true,
    lineProgress,
    animTimeMs,
    beatEnergy,
    motionStyle: config.motionLyricStyle || 'spring-bounce',
    align: 'center',
    reducedMotion: config.reducedMotion,
    maxLines: 3,
  });
}

// 5. NEON CYBER WAVE
function renderNeonCyberWave(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, beatEnergy, clipLines, activeIdx, lineProgress } = rc;
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#090414');
  sky.addColorStop(0.54, '#240B36');
  sky.addColorStop(0.62, '#4C1D95');
  sky.addColorStop(1, '#07040F');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  const horizonY = height * 0.58;
  // Retro sun orb
  const sunR = Math.min(width, height) * 0.19;
  const sunGrad = ctx.createLinearGradient(0, horizonY - sunR * 1.4, 0, horizonY);
  sunGrad.addColorStop(0, '#FDE047');
  sunGrad.addColorStop(0.55, '#F472B6');
  sunGrad.addColorStop(1, '#A855F7');
  ctx.save();
  ctx.beginPath();
  ctx.arc(width * 0.5, horizonY - sunR * 0.25, sunR, 0, Math.PI * 2);
  ctx.fillStyle = sunGrad;
  ctx.fill();
  ctx.restore();

  // Perspective grid lines scrolling toward viewer
  ctx.save();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 2;
  const vpX = width * 0.5;
  for (let i = -8; i <= 8; i++) {
    ctx.beginPath();
    ctx.moveTo(vpX + i * 24, horizonY);
    ctx.lineTo(vpX + i * (width * 0.19), height);
    ctx.stroke();
  }
  const scroll = ((animTimeMs * 0.0012) % 1);
  for (let row = 0; row < 10; row++) {
    const t = Math.pow((row + scroll) / 10, 2);
    const y = horizonY + t * (height - horizonY);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();

  // Beat-synced glowing audio spectrum bars along horizon
  const barCount = 28;
  const barSpanW = width * 0.84;
  const startX = (width - barSpanW) / 2;
  const step = barSpanW / barCount;
  for (let i = 0; i < barCount; i++) {
    const wave = Math.abs(Math.sin(animTimeMs * 0.006 + i * 0.48));
    const bh = 18 + wave * (65 + beatEnergy * 115);
    ctx.fillStyle = i % 2 === 0 ? '#22D3EE' : '#F472B6';
    ctx.fillRect(startX + i * step + 3, horizonY - bh, step - 6, bh);
  }

  const activeText = clipLines[activeIdx]?.text || config.trackTitle;
  rc.renderMotionLine({
    text: activeText,
    x: width * 0.5,
    y: height * 0.30,
    maxWidth: width * 0.86,
    fontPx: width > height ? 48 : 44,
    weight: 800,
    opacity: 1,
    blurPx: 0,
    isActive: true,
    lineProgress,
    animTimeMs,
    beatEnergy,
    motionStyle: config.motionLyricStyle || 'neon-wave',
    align: 'center',
    reducedMotion: config.reducedMotion,
    maxLines: 3,
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(244,247,244,0.82)';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(`${config.trackTitle} · ${config.artist} · ReFourX`, width * 0.5, height - 48, width - 80);
}

// 6. EDITORIAL MAGAZINE (Swiss Cover)
function renderEditorialMagazine(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, beatEnergy, clipLines, activeIdx, lineProgress } = rc;
  ctx.fillStyle = '#0B0F0C';
  ctx.fillRect(0, 0, width, height);
  drawCoverBackground(ctx, width, height, config.backgroundMedia || config.coverImage, 0, 0.84);

  const scrim = ctx.createLinearGradient(0, 0, 0, height);
  scrim.addColorStop(0, 'rgba(11,15,12,0.72)');
  scrim.addColorStop(0.45, 'rgba(11,15,12,0.22)');
  scrim.addColorStop(1, 'rgba(11,15,12,0.92)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, width, height);

  // Monumental Swiss Masthead
  const pad = Math.round(width * 0.06);
  ctx.fillStyle = '#F4F7F4';
  ctx.textAlign = 'center';
  ctx.font = `900 ${Math.round(width * 0.175)}px "Outfit", sans-serif`;
  ctx.fillText('ReFourX', width * 0.5, Math.round(height * 0.145), width - pad * 2);

  // Issue hairline metadata
  ctx.strokeStyle = 'rgba(244,247,244,0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pad, height * 0.175);
  ctx.lineTo(width - pad, height * 0.175);
  ctx.stroke();

  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillStyle = '#C4F135';
  ctx.textAlign = 'left';
  ctx.fillText('ISSUE NO. 10.5 · SOUND ARCHIVE', pad, height * 0.20);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(244,247,244,0.78)';
  ctx.fillText(`${config.artist.toUpperCase().slice(0, 22)}`, width - pad, height * 0.20);

  // Lower editorial lyric headline
  const activeText = clipLines[activeIdx]?.text || config.trackTitle;
  rc.renderMotionLine({
    text: activeText,
    x: pad,
    y: height * 0.76,
    maxWidth: width - pad * 2,
    fontPx: width > height ? 46 : 44,
    weight: 800,
    opacity: 1,
    blurPx: 0,
    isActive: true,
    lineProgress,
    animTimeMs,
    beatEnergy,
    motionStyle: config.motionLyricStyle || 'blur-focus',
    align: 'left',
    reducedMotion: config.reducedMotion,
    maxLines: 3,
  });

  // Mini barcode bottom-right
  const bcX = width - pad - 120;
  const bcY = height - 92;
  ctx.fillStyle = 'rgba(244,247,244,0.85)';
  for (let i = 0; i < 24; i++) {
    const bw = (i * 7) % 3 === 0 ? 4 : 2;
    ctx.fillRect(bcX + i * 5, bcY, bw, 42);
  }
  ctx.textAlign = 'left';
  ctx.font = '700 22px "Outfit", sans-serif';
  ctx.fillText(config.trackTitle.slice(0, 30), pad, height - 56, width - pad * 2 - 140);
}

// 7. iOS NOTES DIARY
function renderIosNotesDiary(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, clipLines, activeIdx, lineProgress } = rc;
  ctx.fillStyle = '#1C1C1E';
  ctx.fillRect(0, 0, width, height);

  const pad = Math.round(width * 0.08);
  // Subtle paper dot texture
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  for (let y = 80; y < height; y += 36) {
    for (let x = pad; x < width - pad; x += 36) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // iOS Notes top bar
  ctx.fillStyle = '#FACC15';
  ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('‹ Notes', pad, 76);
  ctx.textAlign = 'right';
  ctx.fillText('Done', width - pad, 76);

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Hari ini · ${config.trackTitle} — ${config.artist}`, width * 0.5, 134, width - pad * 2);

  // Floating mini album sticker top-right
  drawSafeSquareCover(ctx, config.coverImage, width - pad - 110, 162, 110, 18, config.trackTitle);

  // Note Title
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 38px "Outfit", sans-serif';
  ctx.fillText(config.trackTitle.slice(0, 22), pad, 218, width - pad * 2 - 130);

  // Typing lines with golden highlighter behind active line
  const startLine = Math.max(0, activeIdx - 2);
  const shown = clipLines.slice(startLine, startLine + 6);
  let y = 296;
  shown.forEach((line, idx) => {
    const realIdx = startLine + idx;
    const isAct = realIdx === activeIdx;
    const isPast = realIdx < activeIdx;
    const txt = isAct
      ? line.text.slice(0, Math.max(1, Math.ceil(line.text.length * clamp01(lineProgress * 1.25))))
      : line.text;

    ctx.save();
    ctx.font = `${isAct ? 700 : 500} 30px "Plus Jakarta Sans", sans-serif`;
    if (isAct) {
      const tw = Math.min(width - pad * 2, ctx.measureText(txt).width + 20);
      drawRounded(ctx, pad - 8, y - 32, tw, 44, 8);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.24)';
      ctx.fill();
    }
    ctx.fillStyle = isAct ? '#FEF08A' : isPast ? 'rgba(255,255,255,0.82)' : 'rgba(255,255,255,0.28)';
    ctx.fillText(txt, pad, y, width - pad * 2);
    if (isAct && Math.floor(animTimeMs / 380) % 2 === 0) {
      const cw = Math.min(width - pad * 2, ctx.measureText(txt).width);
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(pad + cw + 4, y - 28, 3, 34);
    }
    ctx.restore();
    y += 66;
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.42)';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText('ReFourX Notes · Synced Lyrics', width * 0.5, height - 48);
}

// 8. Y2K CD PLAYER
function renderCdY2kPlayer(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, beatEnergy, clipLines, activeIdx, lineProgress } = rc;
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#121826');
  bg.addColorStop(0.5, '#0F172A');
  bg.addColorStop(1, '#06090F');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  drawCoverBackground(ctx, width, height, config.coverImage, 44, 0.28);

  const isLandscape = width > height;
  const discR = Math.min(width, height) * (isLandscape ? 0.30 : 0.31);
  const cx = isLandscape ? width * 0.31 : width * 0.5;
  const cy = isLandscape ? height * 0.48 : height * 0.36;

  // Translucent frosted Y2K jewel housing
  const boxS = discR * 2.25;
  ctx.save();
  drawRounded(ctx, cx - boxS / 2, cy - boxS / 2, boxS, boxS, 36);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.36)';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Spinning iridescent holographic CD
  ctx.translate(cx, cy);
  ctx.rotate(config.reducedMotion ? 0 : (animTimeMs / 1000) * 1.9);
  const cdGrad = ctx.createLinearGradient(-discR, -discR, discR, discR);
  cdGrad.addColorStop(0, '#E2E8F0');
  cdGrad.addColorStop(0.28, '#38BDF8');
  cdGrad.addColorStop(0.52, '#F472B6');
  cdGrad.addColorStop(0.76, '#C4F135');
  cdGrad.addColorStop(1, '#CBD5E1');
  ctx.beginPath();
  ctx.arc(0, 0, discR, 0, Math.PI * 2);
  ctx.fillStyle = cdGrad;
  ctx.fill();

  // Artwork printed onto CD center with alpha ring
  ctx.save();
  ctx.globalAlpha = 0.72;
  drawSafeSquareCover(ctx, config.coverImage, -discR * 0.72, -discR * 0.72, discR * 1.44, discR * 0.72, config.trackTitle);
  ctx.restore();

  // Inner clear polycarbonate ring + spindle hole
  ctx.beginPath();
  ctx.arc(0, 0, discR * 0.28, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.42)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, discR * 0.14, 0, Math.PI * 2);
  ctx.fillStyle = '#0F172A';
  ctx.fill();
  ctx.restore();

  // Metallic LCD readout bar
  const lcdW = Math.min(width * 0.82, 540);
  const lcdX = (isLandscape ? width * 0.71 : width * 0.5) - lcdW / 2;
  const lcdY = isLandscape ? height * 0.22 : height * 0.62;
  drawRounded(ctx, lcdX, lcdY, lcdW, 64, 14);
  ctx.fillStyle = 'rgba(15, 36, 26, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(196, 241, 53, 0.5)';
  ctx.stroke();
  ctx.fillStyle = '#C4F135';
  ctx.font = '700 21px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`CD-DA 01  ${config.trackTitle.slice(0, 20)}`, lcdX + 18, lcdY + 39, lcdW - 36);

  const activeText = clipLines[activeIdx]?.text || config.trackTitle;
  rc.renderMotionLine({
    text: activeText,
    x: isLandscape ? width * 0.71 : width * 0.5,
    y: isLandscape ? height * 0.54 : height * 0.78,
    maxWidth: isLandscape ? width * 0.44 : width * 0.84,
    fontPx: isLandscape ? 40 : 38,
    weight: 800,
    opacity: 1,
    blurPx: 0,
    isActive: true,
    lineProgress,
    animTimeMs,
    beatEnergy,
    motionStyle: config.motionLyricStyle || 'split-word-pop',
    align: 'center',
    reducedMotion: config.reducedMotion,
    maxLines: 3,
  });
}

// 9. AUDIO RECEIPT / TICKET
function renderReceiptSpotifyTop(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, beatEnergy, clipLines, activeIdx, lineProgress } = rc;
  ctx.fillStyle = '#0B0F0C';
  ctx.fillRect(0, 0, width, height);
  drawCoverBackground(ctx, width, height, config.coverImage, 42, 0.45);

  const rW = Math.min(width * 0.82, 580);
  const rH = Math.min(height * 0.78, 920);
  const rx = (width - rW) / 2;
  const ry = (height - rH) / 2;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.68)';
  ctx.shadowBlur = 46;
  drawRounded(ctx, rx, ry, rW, rH, 16);
  ctx.fillStyle = '#F6F5F0';
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.fillStyle = '#0B0F0C';
  ctx.textAlign = 'center';
  ctx.font = '800 34px "JetBrains Mono", monospace';
  ctx.fillText('ReFourX RECEIPT', width * 0.5, ry + 62);
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillStyle = '#52525B';
  ctx.fillText(`ORDER #${String(Math.floor(animTimeMs / 1000) + 105).padStart(4, '0')} · ${config.bpm || 116} BPM`, width * 0.5, ry + 94);

  // Dashed divider
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = '#A1A1AA';
  ctx.beginPath();
  ctx.moveTo(rx + 32, ry + 118);
  ctx.lineTo(rx + rW - 32, ry + 118);
  ctx.stroke();
  ctx.setLineDash([]);

  // Mini cover + song info row
  drawSafeSquareCover(ctx, config.coverImage, rx + 36, ry + 138, 92, 10, config.trackTitle);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#09090B';
  ctx.font = '800 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(config.trackTitle.slice(0, 22), rx + 146, ry + 178, rW - 182);
  ctx.fillStyle = '#52525B';
  ctx.font = '600 19px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(config.artist.slice(0, 26), rx + 146, ry + 210, rW - 182);

  // Lyric lines printed as receipt line items
  const start = Math.max(0, activeIdx - 2);
  const rows = clipLines.slice(start, start + 5);
  let y = ry + 286;
  rows.forEach((ln, i) => {
    const absIdx = start + i;
    const isAct = absIdx === activeIdx;
    if (isAct) {
      drawRounded(ctx, rx + 26, y - 30, rW - 52, 44, 8);
      ctx.fillStyle = '#0B0F0C';
      ctx.fill();
    }
    ctx.fillStyle = isAct ? '#C4F135' : '#27272A';
    ctx.font = `${isAct ? 700 : 500} 20px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(`${String(absIdx + 1).padStart(2, '0')}  ${ln.text.slice(0, 28)}`, rx + 38, y, rW - 76);
    y += 54;
  });

  // Barcode footer
  const bcY = ry + rH - 108;
  ctx.fillStyle = '#09090B';
  const bcW = rW - 120;
  for (let i = 0; i < 42; i++) {
    const bw = (i * 5 + Math.floor(beatEnergy * 4)) % 3 === 0 ? 5 : 2.5;
    ctx.fillRect(rx + 60 + (i / 42) * bcW, bcY, bw, 46);
  }
  ctx.textAlign = 'center';
  ctx.font = '600 16px "JetBrains Mono", monospace';
  ctx.fillStyle = '#52525B';
  ctx.fillText('THANK YOU FOR LISTENING ON ReFourX', width * 0.5, ry + rH - 34);
  ctx.restore();

  // Subtle progress pulse at bottom edge of receipt
  ctx.fillStyle = '#C4F135';
  ctx.fillRect(rx + 16, ry + rH - 6, (rW - 32) * clamp01(lineProgress), 4);
}

// 10. HACKER TERMINAL HUD
function renderTerminalMatrixHud(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, beatEnergy, clipLines, activeIdx, lineProgress } = rc;
  ctx.fillStyle = '#050806';
  ctx.fillRect(0, 0, width, height);

  const pad = Math.round(width * 0.06);
  // Subtle green grid matrix rain backdrop
  ctx.save();
  ctx.fillStyle = 'rgba(196, 241, 53, 0.09)';
  ctx.font = '600 16px "JetBrains Mono", monospace';
  const cols = 18;
  for (let c = 0; c < cols; c++) {
    const x = (c + 0.5) * (width / cols);
    const y = ((animTimeMs * (0.06 + (c % 4) * 0.025) + c * 170) % height);
    ctx.fillText(c % 2 === 0 ? '01' : 'X#', x, y);
  }
  ctx.restore();

  // Terminal window frame
  const winY = Math.round(height * 0.08);
  const winH = Math.round(height * 0.84);
  drawRounded(ctx, pad, winY, width - pad * 2, winH, 20);
  ctx.fillStyle = 'rgba(9, 14, 10, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(196, 241, 53, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Header
  ctx.fillStyle = '#C4F135';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`refourx@studio:~$ play "${config.trackTitle.slice(0, 22)}" --sync`, pad + 26, winY + 46, width - pad * 2 - 52);

  // ASCII Waveform Equalizer
  const bars = 24;
  let eqStr = 'EQ [';
  for (let i = 0; i < bars; i++) {
    const lvl = Math.abs(Math.sin(animTimeMs * 0.008 + i * 0.6)) * (0.5 + beatEnergy * 0.5);
    eqStr += lvl > 0.72 ? '█' : lvl > 0.44 ? '▓' : lvl > 0.2 ? '▒' : '░';
  }
  eqStr += ']';
  ctx.fillStyle = '#38BDF8';
  ctx.font = '700 19px "JetBrains Mono", monospace';
  ctx.fillText(eqStr, pad + 26, winY + 86, width - pad * 2 - 52);

  // Active lyric rendered with chosen Motion Lyric style inside terminal
  const activeText = clipLines[activeIdx]?.text || config.trackTitle;
  const prevText = clipLines[activeIdx - 1]?.text || '';
  const nextText = clipLines[activeIdx + 1]?.text || '';

  if (prevText) {
    ctx.fillStyle = 'rgba(196, 241, 53, 0.32)';
    ctx.font = '600 22px "JetBrains Mono", monospace';
    ctx.fillText(`> ${prevText.slice(0, 42)}`, pad + 26, winY + winH * 0.34, width - pad * 2 - 52);
  }

  rc.renderMotionLine({
    text: activeText,
    x: pad + 26,
    y: winY + winH * 0.48,
    maxWidth: width - pad * 2 - 52,
    fontPx: width > height ? 40 : 36,
    weight: 800,
    opacity: 1,
    blurPx: 0,
    isActive: true,
    lineProgress,
    animTimeMs,
    beatEnergy,
    motionStyle: config.motionLyricStyle || 'kinetic-typewriter',
    align: 'left',
    reducedMotion: config.reducedMotion,
    maxLines: 3,
  });

  if (nextText) {
    ctx.fillStyle = 'rgba(244, 247, 244, 0.36)';
    ctx.font = '500 22px "JetBrains Mono", monospace';
    ctx.fillText(`  ${nextText.slice(0, 42)}`, pad + 26, winY + winH * 0.66, width - pad * 2 - 52);
  }

  ctx.fillStyle = 'rgba(196, 241, 53, 0.72)';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText(`STATUS: 200 OK · ${config.artist.slice(0, 24)} · 60FPS HD`, pad + 26, winY + winH - 32, width - pad * 2 - 52);
}

// ============================================================================
// ReFourX v13 Sprint 4B: Aesthetic User Video + Clean Editorial Presets
// ============================================================================

export type EditorialStudioPresetId =
  | 'aesthetic-user-video'
  | 'swiss-minimal'
  | 'film-35mm'
  | 'matte-dark'
  | 'alabaster-light';

export interface EditorialStudioPresetSpec {
  id: EditorialStudioPresetId;
  label: string;
  subtitle: string;
  badge: string;
  supportsUserVideoClips: boolean;
  defaultGradeId: 'twilight-35mm' | 'warm-nostalgia' | 'matte-monochrome' | 'soft-dreamy';
  bgHex: string;
  inkHex: string;
  accentHex: string;
}

export const AESTHETIC_USER_VIDEO_PRESET: EditorialStudioPresetSpec = {
  id: 'aesthetic-user-video',
  label: 'Aesthetic Video + Lirik',
  subtitle: 'Impor 1+ klip video/foto pribadi, Smart Crop, Color Grade 35mm & Smart Legibility Mask',
  badge: 'BARU v13',
  supportsUserVideoClips: true,
  defaultGradeId: 'twilight-35mm',
  bgHex: '#0B0E0C',
  inkHex: '#F7F5EE',
  accentHex: '#C4F135',
};

export const EDITORIAL_STUDIO_PRESETS: readonly EditorialStudioPresetSpec[] = [
  AESTHETIC_USER_VIDEO_PRESET,
  {
    id: 'swiss-minimal',
    label: 'Swiss Minimal',
    subtitle: 'Grid bersih, spasi lega & tipografi kontras tajam',
    badge: 'Editorial',
    supportsUserVideoClips: true,
    defaultGradeId: 'matte-monochrome',
    bgHex: '#111214',
    inkHex: '#F8F8F6',
    accentHex: '#E5E7EB',
  },
  {
    id: 'film-35mm',
    label: 'Film 35mm',
    subtitle: 'Warna analog hangat, grain halus & nuansa nostalgia',
    badge: 'Analog',
    supportsUserVideoClips: true,
    defaultGradeId: 'warm-nostalgia',
    bgHex: '#181411',
    inkHex: '#FBF3E4',
    accentHex: '#E2B37B',
  },
  {
    id: 'matte-dark',
    label: 'Matte Dark',
    subtitle: 'Hitam obsidian lembut dengan fokus penuh pada lirik',
    badge: 'AMOLED',
    supportsUserVideoClips: true,
    defaultGradeId: 'twilight-35mm',
    bgHex: '#090B0A',
    inkHex: '#F4F7F4',
    accentHex: '#C4F135',
  },
  {
    id: 'alabaster-light',
    label: 'Alabaster Light',
    subtitle: 'Kertas porselen hangat untuk kutipan elegan & cerah',
    badge: 'Terang',
    supportsUserVideoClips: false,
    defaultGradeId: 'soft-dreamy',
    bgHex: '#F3EFE6',
    inkHex: '#171717',
    accentHex: '#3B4D3B',
  },
];

