/**
 * ReFourX Studio v16.0 — 10 Cinema-Grade Visual Presets & Editorial Modes
 *
 * Pure 2D Canvas 60fps renderers safeguarded with `safeDrawImage` so zero-size
 * buffers never crash preview or HD video export.
 *
 * Presets:
 * 1. vinyl-turntable     — Tactile 33⅓ RPM audiophile turntable, dual specular sheen, sleeve shadow & articulated tonearm
 * 2. vhs-retro-cam       — 1998 VHS camcorder with chromatic RGB tracking fringe, CRT vignette, battery HUD & timecode
 * 3. chat-story-dm       — Frosted dark-glass DM thread with audio player card, read receipts & spring-typed lyrics
 * 4. polaroid-scrapbook  — Layered instant film prints, textured masking tape, amber camera date & Caveat captions
 * 5. neon-cyber-wave     — Sliced sunset synthwave horizon, starfield, mirrored spectrum bars & perspective chrome grid
 * 6. editorial-magazine  — Swiss high-fashion cover (ISSUE 16), hairline framing, editorial masthead & live VU bar
 * 7. ios-notes-diary     — Warm dark Apple Notes sheet, pinned audio widget, sweeping highlighter & blinking caret
 * 8. cd-y2k-player       — Frosted Y2K jewel case with ribbed spine, dual-prism CD diffraction & backlit LCD readout
 * 9. receipt-spotify-top — Serrated thermal music receipt, itemized lyric lines, subtotal metadata & dynamic barcode
 * 10. terminal-matrix-hud — Audiophile TUI console with window chrome, multi-band spectrum & syntax-highlighted lyrics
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

export type StudioPresetCategory = 'semua' | 'editorial' | 'analog' | 'sosial' | 'kinetik';

export interface StudioTemplateVisualMeta {
  category: Exclude<StudioPresetCategory, 'semua'>;
  swatchBg: string;
  swatchAccent: string;
  swatchInk: string;
  previewKind:
    | 'poster'
    | 'lockscreen'
    | 'coding'
    | 'reels'
    | 'vinyl'
    | 'vhs'
    | 'chat'
    | 'polaroid'
    | 'synth'
    | 'magazine'
    | 'notes'
    | 'cd'
    | 'receipt'
    | 'terminal';
}

export const STUDIO_TEMPLATE_VISUAL_META: Record<string, StudioTemplateVisualMeta> = {
  'poster-3d': {
    category: 'kinetik',
    swatchBg: 'linear-gradient(135deg, #1E1438 0%, #09090F 100%)',
    swatchAccent: '#C4F135',
    swatchInk: '#F4F7F4',
    previewKind: 'poster',
  },
  'lockscreen-lyrics': {
    category: 'sosial',
    swatchBg: 'linear-gradient(155deg, #171D1A 0%, #0A0D0B 100%)',
    swatchAccent: '#F4F7F4',
    swatchInk: '#F4F7F4',
    previewKind: 'lockscreen',
  },
  'coding-lyrics-3d': {
    category: 'kinetik',
    swatchBg: 'linear-gradient(145deg, #131824 0%, #090B10 100%)',
    swatchAccent: '#38BDF8',
    swatchInk: '#E2E8F0',
    previewKind: 'coding',
  },
  'multi-scene-reels': {
    category: 'kinetik',
    swatchBg: 'linear-gradient(135deg, #1F241D 0%, #0B0F0C 100%)',
    swatchAccent: '#C4F135',
    swatchInk: '#F4F7F4',
    previewKind: 'reels',
  },
  'vinyl-turntable': {
    category: 'analog',
    swatchBg: 'linear-gradient(145deg, #211B16 0%, #09090B 100%)',
    swatchAccent: '#E2B37B',
    swatchInk: '#F7F5EE',
    previewKind: 'vinyl',
  },
  'vhs-retro-cam': {
    category: 'analog',
    swatchBg: 'linear-gradient(145deg, #141E2B 0%, #1F0D18 100%)',
    swatchAccent: '#EF4444',
    swatchInk: '#F8FAFC',
    previewKind: 'vhs',
  },
  'chat-story-dm': {
    category: 'sosial',
    swatchBg: 'linear-gradient(155deg, #121A17 0%, #080B0A 100%)',
    swatchAccent: '#C4F135',
    swatchInk: '#F4F7F4',
    previewKind: 'chat',
  },
  'polaroid-scrapbook': {
    category: 'analog',
    swatchBg: 'linear-gradient(145deg, #2A2520 0%, #11100E 100%)',
    swatchAccent: '#F7F5EE',
    swatchInk: '#1C1917',
    previewKind: 'polaroid',
  },
  'neon-cyber-wave': {
    category: 'kinetik',
    swatchBg: 'linear-gradient(160deg, #1A0B2E 0%, #3B1254 55%, #090512 100%)',
    swatchAccent: '#F472B6',
    swatchInk: '#F8FAFC',
    previewKind: 'synth',
  },
  'editorial-magazine': {
    category: 'editorial',
    swatchBg: 'linear-gradient(145deg, #1A1D1B 0%, #0B0F0C 100%)',
    swatchAccent: '#C4F135',
    swatchInk: '#F4F7F4',
    previewKind: 'magazine',
  },
  'ios-notes-diary': {
    category: 'sosial',
    swatchBg: 'linear-gradient(145deg, #232220 0%, #161618 100%)',
    swatchAccent: '#FACC15',
    swatchInk: '#FEF9C3',
    previewKind: 'notes',
  },
  'cd-y2k-player': {
    category: 'analog',
    swatchBg: 'linear-gradient(145deg, #162235 0%, #080C14 100%)',
    swatchAccent: '#7DD3FC',
    swatchInk: '#E2E8F0',
    previewKind: 'cd',
  },
  'receipt-spotify-top': {
    category: 'editorial',
    swatchBg: 'linear-gradient(145deg, #ECEAE2 0%, #D8D5CB 100%)',
    swatchAccent: '#18181B',
    swatchInk: '#09090B',
    previewKind: 'receipt',
  },
  'terminal-matrix-hud': {
    category: 'editorial',
    swatchBg: 'linear-gradient(145deg, #0C150E 0%, #050806 100%)',
    swatchAccent: '#C4F135',
    swatchInk: '#D9F99D',
    previewKind: 'terminal',
  },
};

export const VIRAL_EXTRA_TEMPLATES: readonly {
  id: ViralExtraTemplateId;
  label: string;
  subtitle: string;
}[] = [
  { id: 'vinyl-turntable', label: 'Vinyl 3D', subtitle: 'Piringan 33⅓ RPM + Jarum' },
  { id: 'vhs-retro-cam', label: 'VHS 1998', subtitle: 'Kamera Retro + Timecode' },
  { id: 'chat-story-dm', label: 'Chat DM', subtitle: 'Utas Lirik + Kartu Lagu' },
  { id: 'polaroid-scrapbook', label: 'Polaroid', subtitle: 'Film Instan + Catatan' },
  { id: 'neon-cyber-wave', label: 'Cyber Wave', subtitle: 'Horizon Senja + Spektrum' },
  { id: 'editorial-magazine', label: 'Majalah', subtitle: 'Sampul Swiss Issue 16' },
  { id: 'ios-notes-diary', label: 'iOS Notes', subtitle: 'Catatan Harian + Sorotan' },
  { id: 'cd-y2k-player', label: 'Y2K CD', subtitle: 'Jewel Case + Prisma CD' },
  { id: 'receipt-spotify-top', label: 'Struk Lagu', subtitle: 'Kertas Termal + Barcode' },
  { id: 'terminal-matrix-hud', label: 'Terminal', subtitle: 'Konsol TUI + Spektrum' },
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
    ctx.filter = `blur(${blurPx}px) saturate(1.18)`;
  }
  const scale = Math.max(width / sw, height / sh) * 1.14;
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
    g.addColorStop(0, '#272927');
    g.addColorStop(1, '#0B0F0C');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, size, size);
    ctx.strokeStyle = 'rgba(196, 241, 53, 0.22)';
    ctx.lineWidth = Math.max(1.5, size * 0.014);
    ctx.beginPath();
    ctx.arc(x + size * 0.5, y + size * 0.5, size * 0.34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#C4F135';
    ctx.font = `800 ${Math.round(size * 0.26)}px "Outfit", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((seedText.slice(0, 2) || 'RX').toUpperCase(), x + size / 2, y + size / 2);
  }
  ctx.restore();
}

function drawSubtleAnalogGrain(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  animTimeMs: number,
  density = 180,
  alpha = 0.055
): void {
  ctx.save();
  let seed = (2166136261 + Math.floor(animTimeMs / 80) * 16777619) >>> 0;
  const rnd = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  ctx.globalAlpha = alpha;
  for (let i = 0; i < density; i++) {
    const x = rnd() * width;
    const y = rnd() * height;
    ctx.fillStyle = rnd() > 0.5 ? '#FFFFFF' : '#000000';
    ctx.fillRect(x, y, 2, 2);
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

// 1. VINYL TURNTABLE 3D (Audiophile Hi-Fi Edition)
function renderVinylTurntable(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, beatEnergy, clipLines, activeIdx, lineProgress } = rc;
  const isLandscape = width > height;

  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#17130F');
  bg.addColorStop(0.55, '#0D0C0B');
  bg.addColorStop(1, '#070708');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  drawCoverBackground(ctx, width, height, config.backgroundMedia || config.coverImage, 48, 0.36);

  // Warm audiophile room spotlight + deep edge vignette
  const vig = ctx.createRadialGradient(
    width * (isLandscape ? 0.32 : 0.5),
    height * (isLandscape ? 0.48 : 0.36),
    40,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.78
  );
  vig.addColorStop(0, 'rgba(226, 179, 123, 0.10)');
  vig.addColorStop(0.45, 'rgba(14, 12, 10, 0.34)');
  vig.addColorStop(1, 'rgba(5, 5, 7, 0.92)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  const discR = Math.min(width, height) * (isLandscape ? 0.295 : 0.305);
  const discCx = isLandscape ? width * 0.31 : width * 0.55;
  const discCy = isLandscape ? height * 0.48 : height * 0.35;
  const sleeveSize = discR * 1.9;
  const sleeveX = discCx - sleeveSize * 0.79;
  const sleeveY = discCy - sleeveSize * 0.5;
  const vinylCenterX = discCx + discR * 0.28;

  // Platter ambient rim shadow + subtle beat pulse ring
  ctx.save();
  ctx.beginPath();
  ctx.arc(vinylCenterX, discCy, discR * (1.03 + beatEnergy * 0.015), 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(226, 179, 123, ${(0.14 + beatEnergy * 0.16).toFixed(3)})`;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Spinning grooved audiophile vinyl disc
  ctx.save();
  ctx.translate(vinylCenterX, discCy);
  const spin = config.reducedMotion ? 0 : (animTimeMs / 1000) * 1.5;
  ctx.rotate(spin);

  ctx.shadowColor = 'rgba(0,0,0,0.82)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 14;
  ctx.beginPath();
  ctx.arc(0, 0, discR, 0, Math.PI * 2);
  ctx.fillStyle = '#09090B';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Outer bevel rim
  ctx.beginPath();
  ctx.arc(0, 0, discR - 2, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Micro-grooves with realistic track break bands
  for (let r = discR * 0.40; r < discR * 0.96; r += 6) {
    const isBandBreak = Math.abs(r - discR * 0.62) < 3.5 || Math.abs(r - discR * 0.80) < 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = isBandBreak ? 'rgba(255,255,255,0.11)' : 'rgba(255,255,255,0.048)';
    ctx.lineWidth = isBandBreak ? 1.8 : 1;
    ctx.stroke();
  }

  // Dual anisotropic conical specular sheen (stationary relative to light -> counter-rotate)
  ctx.save();
  ctx.rotate(-spin);
  const sheen = ctx.createLinearGradient(-discR, -discR * 0.65, discR, discR * 0.65);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.38, 'rgba(255,255,255,0.03)');
  sheen.addColorStop(0.48, 'rgba(255,248,235,0.16)');
  sheen.addColorStop(0.52, 'rgba(196,241,53,0.07)');
  sheen.addColorStop(0.62, 'rgba(255,255,255,0.02)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.arc(0, 0, discR * 0.97, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Center vinyl label artwork + inner paper ring + brushed metallic spindle
  const labelR = discR * 0.35;
  drawSafeSquareCover(ctx, config.coverImage, -labelR, -labelR, labelR * 2, labelR, config.trackTitle);
  ctx.beginPath();
  ctx.arc(0, 0, labelR, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.26)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, labelR * 0.18, 0, Math.PI * 2);
  ctx.fillStyle = '#D4D4D8';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, labelR * 0.10, 0, Math.PI * 2);
  ctx.fillStyle = '#09090B';
  ctx.fill();
  ctx.restore();

  // Album sleeve cover on left with tactile cardboard spine crease
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.78)';
  ctx.shadowBlur = 42;
  ctx.shadowOffsetX = 12;
  ctx.shadowOffsetY = 16;
  drawSafeSquareCover(ctx, config.coverImage, sleeveX, sleeveY, sleeveSize, 14, config.trackTitle);
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;

  // Spine crease highlight
  const crease = ctx.createLinearGradient(sleeveX, sleeveY, sleeveX + 22, sleeveY);
  crease.addColorStop(0, 'rgba(255,255,255,0.18)');
  crease.addColorStop(0.45, 'rgba(0,0,0,0.22)');
  crease.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = crease;
  drawRounded(ctx, sleeveX, sleeveY, 22, sleeveSize, 14);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.8;
  drawRounded(ctx, sleeveX, sleeveY, sleeveSize, sleeveSize, 14);
  ctx.stroke();
  ctx.restore();

  // Articulated S-shaped metallic tonearm + counterweight + cartridge headshell
  const armPivotX = discCx + discR * 1.12;
  const armPivotY = discCy - discR * 0.86;
  ctx.save();
  ctx.translate(armPivotX, armPivotY);
  ctx.rotate(0.40 + beatEnergy * 0.02);

  // Gimbal base
  ctx.fillStyle = '#27272A';
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Counterweight behind pivot
  ctx.fillStyle = '#A1A1AA';
  drawRounded(ctx, -9, -34, 18, 22, 4);
  ctx.fill();

  // Tonearm tube
  ctx.strokeStyle = '#E4E4E7';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-discR * 0.05, discR * 0.56, -discR * 0.26, discR * 0.90);
  ctx.stroke();

  // Cartridge headshell
  ctx.save();
  ctx.translate(-discR * 0.26, discR * 0.90);
  ctx.rotate(0.32);
  drawRounded(ctx, -8, -4, 16, 26, 4);
  ctx.fillStyle = '#18181B';
  ctx.fill();
  ctx.strokeStyle = '#C4F135';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#C4F135';
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Lyrics + refined editorial metadata zone
  const lyricX = isLandscape ? width * 0.72 : width * 0.5;
  const lyricY = isLandscape ? height * 0.47 : height * 0.71;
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
    ctx.fillStyle = 'rgba(247, 245, 238, 0.42)';
    ctx.font = `600 ${isLandscape ? 23 : 21}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(nextText.slice(0, 48), lyricX, lyricY + 104, lyricMaxW);
    ctx.restore();
  }

  // Hairline footer bar
  ctx.save();
  const footPad = Math.round(width * 0.08);
  ctx.strokeStyle = 'rgba(247, 245, 238, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(footPad, height - 74);
  ctx.lineTo(width - footPad, height - 74);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(247, 245, 238, 0.74)';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText(`SIDE A · 33⅓ RPM · ${config.trackTitle} — ${config.artist}`, width * 0.5, height - 42, width - footPad * 2);
  ctx.restore();
}

// 2. VHS 1998 CAMCORDER (Authentic Analog Tape Edition)
function renderVhsRetroCam(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, beatEnergy, clipLines, activeIdx, lineProgress } = rc;
  ctx.fillStyle = '#06080C';
  ctx.fillRect(0, 0, width, height);
  drawCoverBackground(ctx, width, height, config.backgroundMedia || config.coverImage, 7, 0.84);

  // Subtle retro cool-shadow + warm-halation wash
  const tint = ctx.createLinearGradient(0, 0, width, height);
  tint.addColorStop(0, 'rgba(12, 24, 42, 0.36)');
  tint.addColorStop(0.5, 'rgba(10, 14, 20, 0.18)');
  tint.addColorStop(1, 'rgba(34, 12, 22, 0.56)');
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, width, height);

  // CRT barrel vignette
  const crtVig = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    Math.min(width, height) * 0.28,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.72
  );
  crtVig.addColorStop(0, 'rgba(0,0,0,0)');
  crtVig.addColorStop(1, 'rgba(0,0,0,0.72)');
  ctx.fillStyle = crtVig;
  ctx.fillRect(0, 0, width, height);

  // CRT scanlines + RGB chromatic tracking band
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let y = 0; y < height; y += 5) {
    ctx.fillRect(0, y, width, 1.8);
  }
  const glitchY = (animTimeMs * 0.12) % height;
  const bandH = 12 + beatEnergy * 16;
  ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.fillRect(0, glitchY - 3, width, bandH);
  ctx.fillStyle = 'rgba(244, 63, 94, 0.08)';
  ctx.fillRect(0, glitchY + 3, width, bandH);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.fillRect(0, glitchY, width, bandH * 0.55);
  ctx.restore();

  drawSubtleAnalogGrain(ctx, width, height, animTimeMs, 140, 0.065);

  // Viewfinder brackets + center crosshair
  const m = 44;
  const bLen = 40;
  ctx.save();
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
  ctx.lineWidth = 2.5;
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

  // Subtle center focus reticle
  ctx.strokeStyle = 'rgba(255,255,255,0.24)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(width * 0.5 - 14, height * 0.48);
  ctx.lineTo(width * 0.5 + 14, height * 0.48);
  ctx.moveTo(width * 0.5, height * 0.48 - 14);
  ctx.lineTo(width * 0.5, height * 0.48 + 14);
  ctx.stroke();

  // Top-left phosphor REC indicator + SP tape speed
  const recOn = Math.floor(animTimeMs / 520) % 2 === 0;
  if (recOn) {
    ctx.shadowColor = 'rgba(239, 68, 68, 0.85)';
    ctx.shadowBlur = 14;
  }
  ctx.fillStyle = recOn ? '#EF4444' : 'rgba(239, 68, 68, 0.28)';
  ctx.beginPath();
  ctx.arc(m + 24, m + 28, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('REC   SP · HI-FI', m + 44, m + 36);

  // Top-right battery gauge + SMPTE timecode
  const elapsedSec = (config.startSec || 0) + animTimeMs / 1000;
  const frames = String(Math.floor((elapsedSec % 1) * 24)).padStart(2, '0');
  ctx.textAlign = 'right';
  ctx.fillText(`PLAY ▶  00:${formatMMSS(elapsedSec)}:${frames}`, width - m - 14, m + 36);

  // Mini battery bar beneath PLAY
  const batX = width - m - 62;
  const batY = m + 50;
  ctx.strokeStyle = 'rgba(248,250,252,0.65)';
  ctx.lineWidth = 1.8;
  ctx.strokeRect(batX, batY, 44, 18);
  ctx.fillStyle = 'rgba(248,250,252,0.65)';
  ctx.fillRect(batX + 44, batY + 5, 4, 8);
  ctx.fillStyle = '#C4F135';
  ctx.fillRect(batX + 3, batY + 3, 11, 12);
  ctx.fillRect(batX + 16, batY + 3, 11, 12);
  ctx.fillRect(batX + 29, batY + 3, 11, 12);

  // Bottom analog tape metadata
  ctx.fillStyle = 'rgba(254, 240, 138, 0.82)';
  ctx.font = '600 19px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('DEC 08 1998 · ReFourX VHS', width - m - 14, height - m - 16);
  ctx.fillStyle = 'rgba(248, 250, 252, 0.82)';
  ctx.textAlign = 'left';
  ctx.fillText(`${config.trackTitle.slice(0, 24)} — ${config.artist.slice(0, 18)}`, m + 14, height - m - 16);
  ctx.restore();

  // Subtle dark scrim band for crisp cinema subtitle legibility
  const subScrim = ctx.createLinearGradient(0, height * 0.58, 0, height * 0.86);
  subScrim.addColorStop(0, 'rgba(0,0,0,0)');
  subScrim.addColorStop(0.5, 'rgba(0,0,0,0.46)');
  subScrim.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = subScrim;
  ctx.fillRect(0, height * 0.58, width, height * 0.28);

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

// 3. CHAT STORY DM (Dark-Glass Editorial Thread Edition)
function renderChatStoryDm(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, beatEnergy, clipLines, activeIdx, lineProgress } = rc;
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#0C1210');
  bg.addColorStop(1, '#070908');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  drawCoverBackground(ctx, width, height, config.coverImage, 52, 0.26);

  const padX = Math.round(width * 0.068);
  const topBarH = 114;

  // Frosted header bar with hairline separator
  ctx.fillStyle = 'rgba(14, 19, 16, 0.90)';
  ctx.fillRect(0, 0, width, topBarH);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, topBarH);
  ctx.lineTo(width, topBarH);
  ctx.stroke();

  drawSafeSquareCover(ctx, config.coverImage, padX, 25, 64, 32, config.trackTitle);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#F4F7F4';
  ctx.font = '700 26px "Outfit", sans-serif';
  ctx.fillText(config.artist.slice(0, 26), padX + 82, 54, width - padX * 2 - 120);
  ctx.fillStyle = '#C4F135';
  ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Sedang memutar · ${config.trackTitle.slice(0, 26)}`, padX + 82, 82, width - padX * 2 - 120);

  // Embedded shared song card at top of conversation
  const cardY = topBarH + 26;
  const cardH = 88;
  drawRounded(ctx, padX, cardY, width - padX * 2, cardH, 20);
  ctx.fillStyle = 'rgba(22, 28, 24, 0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.11)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  drawSafeSquareCover(ctx, config.coverImage, padX + 14, cardY + 14, 60, 12, config.trackTitle);
  ctx.fillStyle = '#F4F7F4';
  ctx.font = '700 20px "Outfit", sans-serif';
  ctx.fillText(config.trackTitle.slice(0, 24), padX + 88, cardY + 40, width - padX * 2 - 220);
  ctx.fillStyle = 'rgba(244,247,244,0.58)';
  ctx.font = '500 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${config.artist.slice(0, 24)} · ReFourX`, padX + 88, cardY + 65, width - padX * 2 - 220);

  // Mini live waveform on right of song card
  const wfRight = width - padX - 20;
  for (let b = 0; b < 10; b++) {
    const h = 8 + Math.abs(Math.sin(animTimeMs * 0.008 + b * 0.7)) * (18 + beatEnergy * 18);
    ctx.fillStyle = b < 6 ? '#C4F135' : 'rgba(255,255,255,0.24)';
    drawRounded(ctx, wfRight - (10 - b) * 9, cardY + cardH / 2 - h / 2, 4, h, 2);
    ctx.fill();
  }

  // Visible chat messages leading up to activeIdx
  const startMsg = Math.max(0, activeIdx - 3);
  const visibleMsgs = clipLines.slice(startMsg, activeIdx + 1);
  let curY = cardY + cardH + 34;
  const maxBubbleW = width * 0.76;

  visibleMsgs.forEach((line, i) => {
    const absIdx = startMsg + i;
    const isOutgoing = absIdx % 2 === 1;
    const isLast = absIdx === activeIdx;
    const text = isLast
      ? line.text.slice(0, Math.max(2, Math.ceil(line.text.length * clamp01(lineProgress * 1.38))))
      : line.text;

    ctx.save();
    ctx.font = '600 26px "Plus Jakarta Sans", sans-serif';
    const words = text.split(/\s+/).filter(Boolean);
    const wrapped: string[] = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(test).width > maxBubbleW - 52 && cur) {
        wrapped.push(cur);
        cur = w;
      } else {
        cur = test;
      }
    }
    if (cur) wrapped.push(cur);
    const linesArr = wrapped.slice(0, 3);
    const widest = Math.max(138, ...linesArr.map((l) => ctx.measureText(l).width));
    const bw = Math.min(maxBubbleW, widest + 54);
    const bh = linesArr.length * 35 + 48;
    const bx = isOutgoing ? width - padX - bw : padX;

    ctx.shadowColor = 'rgba(0,0,0,0.34)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 8;
    drawRounded(ctx, bx, curY, bw, bh, 24);
    ctx.fillStyle = isOutgoing ? '#C4F135' : 'rgba(26, 33, 28, 0.94)';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    if (!isOutgoing) {
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    ctx.fillStyle = isOutgoing ? '#0B0F0C' : '#F4F7F4';
    ctx.textAlign = 'left';
    linesArr.forEach((ln, li) => {
      ctx.fillText(ln, bx + 24, curY + 40 + li * 35, bw - 48);
    });

    // Timestamp + read receipt
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = isOutgoing ? 'rgba(11,15,12,0.58)' : 'rgba(244,247,244,0.42)';
    const msgTime = formatMMSS((config.startSec || 0) + line.t);
    ctx.fillText(isOutgoing ? `${msgTime} ✓✓` : msgTime, bx + bw - 18, curY + bh - 12);
    ctx.restore();
    curY += bh + 18;
  });

  // Animated typing indicator pill below last message
  if (curY < height - 156) {
    drawRounded(ctx, padX, curY, 102, 44, 22);
    ctx.fillStyle = 'rgba(26, 33, 28, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    for (let d = 0; d < 3; d++) {
      const bounce = Math.sin(animTimeMs * 0.008 - d * 0.9) * 3.5;
      ctx.fillStyle = '#C4F135';
      ctx.beginPath();
      ctx.arc(padX + 29 + d * 22, curY + 22 + bounce, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Bottom music reply composer bar
  const footY = height - 90;
  drawRounded(ctx, padX, footY, width - padX * 2, 56, 28);
  ctx.fillStyle = 'rgba(18, 24, 20, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = 'rgba(244,247,244,0.56)';
  ctx.font = '500 19px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Balas lirik di ReFourX...', padX + 24, footY + 35);
}

// 4. POLAROID SCRAPBOOK (Layered Analog Film Edition)
function renderPolaroidScrapbook(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, beatEnergy, clipLines, activeIdx, lineProgress } = rc;
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#1D1A17');
  bg.addColorStop(0.55, '#13110F');
  bg.addColorStop(1, '#0B0A09');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  drawCoverBackground(ctx, width, height, config.backgroundMedia || config.coverImage, 44, 0.34);

  // Subtle warm darkroom vignette
  const vig = ctx.createRadialGradient(width * 0.5, height * 0.42, 60, width * 0.5, height * 0.5, Math.max(width, height) * 0.75);
  vig.addColorStop(0, 'rgba(242, 214, 179, 0.08)');
  vig.addColorStop(1, 'rgba(8, 7, 6, 0.88)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);
  drawSubtleAnalogGrain(ctx, width, height, animTimeMs, 110, 0.045);

  const isLandscape = width > height;
  const cardW = Math.min(width * (isLandscape ? 0.36 : 0.66), 500);
  const cardH = cardW * 1.24;
  const cx = isLandscape ? width * 0.30 : width * 0.5;
  const cy = isLandscape ? height * 0.50 : height * 0.41;
  const sway = config.reducedMotion ? -0.04 : Math.sin(animTimeMs * 0.0013) * 0.045 - 0.03;

  // Back secondary Polaroid print for tactile scrapbook depth
  ctx.save();
  ctx.translate(cx + cardW * 0.14, cy + cardH * 0.03);
  ctx.rotate(sway + 0.14);
  ctx.globalAlpha = 0.52;
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 32;
  drawRounded(ctx, -cardW * 0.44, -cardH * 0.44, cardW * 0.88, cardH * 0.88, 8);
  ctx.fillStyle = '#E7E2D6';
  ctx.fill();
  ctx.shadowBlur = 0;
  const backPad = cardW * 0.055;
  const backPhoto = cardW * 0.88 - backPad * 2;
  drawSafeSquareCover(ctx, config.coverImage, -cardW * 0.44 + backPad, -cardH * 0.44 + backPad, backPhoto, 3, config.artist);
  ctx.restore();

  // Foreground hero Polaroid print
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(sway);
  ctx.shadowColor = 'rgba(0,0,0,0.70)';
  ctx.shadowBlur = 48;
  ctx.shadowOffsetY = 20;
  drawRounded(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 9);
  const paperGrad = ctx.createLinearGradient(-cardW / 2, -cardH / 2, cardW / 2, cardH / 2);
  paperGrad.addColorStop(0, '#FAF8F2');
  paperGrad.addColorStop(1, '#EFECE2');
  ctx.fillStyle = paperGrad;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(28, 25, 23, 0.12)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Translucent textured masking tape strip on top
  ctx.save();
  ctx.rotate(-0.06);
  ctx.fillStyle = 'rgba(232, 220, 190, 0.72)';
  ctx.fillRect(-cardW * 0.19, -cardH / 2 - 18, cardW * 0.38, 34);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 1;
  ctx.strokeRect(-cardW * 0.19, -cardH / 2 - 18, cardW * 0.38, 34);
  ctx.restore();

  // Photo inside Polaroid with recessed inner shadow border
  const pad = cardW * 0.065;
  const photoSz = cardW - pad * 2;
  drawSafeSquareCover(ctx, config.coverImage, -cardW / 2 + pad, -cardH / 2 + pad, photoSz, 3, config.trackTitle);
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-cardW / 2 + pad, -cardH / 2 + pad, photoSz, photoSz);

  // Subtle amber analog camera date stamp inside bottom-right of photo
  ctx.fillStyle = 'rgba(251, 146, 60, 0.86)';
  ctx.font = `700 ${Math.round(cardW * 0.036)}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'right';
  ctx.fillText(`'26 · 35MM`, cardW / 2 - pad - 10, -cardH / 2 + pad + photoSz - 12);

  // Handwritten Caveat caption
  ctx.fillStyle = '#1C1917';
  ctx.font = `700 ${Math.round(cardW * 0.084)}px "Caveat", cursive, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(config.trackTitle.slice(0, 26), 0, cardH / 2 - cardH * 0.115, photoSz);
  ctx.fillStyle = '#57534E';
  ctx.font = `600 ${Math.round(cardW * 0.052)}px "Caveat", cursive, sans-serif`;
  ctx.fillText(`${config.artist.slice(0, 28)} · ReFourX`, 0, cardH / 2 - cardH * 0.042, photoSz);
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

// 5. NEON CYBER WAVE (Outrun Sunset & Mirrored Spectrum Edition)
function renderNeonCyberWave(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, beatEnergy, clipLines, activeIdx, lineProgress } = rc;
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#070312');
  sky.addColorStop(0.42, '#1A0830');
  sky.addColorStop(0.58, '#4C1D95');
  sky.addColorStop(0.62, '#1B0733');
  sky.addColorStop(1, '#05020C');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  const horizonY = height * 0.58;

  // Starfield shimmer in upper sky
  ctx.save();
  for (let s = 0; s < 32; s++) {
    const sx = ((s * 239 + 47) % 100) / 100 * width;
    const sy = ((s * 173 + 29) % 100) / 100 * (horizonY * 0.82);
    const alpha = 0.25 + 0.55 * Math.abs(Math.sin(animTimeMs * 0.002 + s));
    ctx.fillStyle = `rgba(248, 250, 252, ${alpha.toFixed(2)})`;
    ctx.fillRect(sx, sy, s % 3 === 0 ? 2.5 : 1.6, s % 3 === 0 ? 2.5 : 1.6);
  }
  ctx.restore();

  // Atmospheric horizon glow bloom
  const bloom = ctx.createRadialGradient(width * 0.5, horizonY, 10, width * 0.5, horizonY, width * 0.55);
  bloom.addColorStop(0, `rgba(244, 114, 182, ${(0.36 + beatEnergy * 0.16).toFixed(3)})`);
  bloom.addColorStop(0.5, 'rgba(139, 92, 246, 0.16)');
  bloom.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bloom;
  ctx.fillRect(0, horizonY - width * 0.4, width, width * 0.8);

  // Retro sliced outrun sun orb
  const sunR = Math.min(width, height) * (0.185 + beatEnergy * 0.008);
  const sunCy = horizonY - sunR * 0.28;
  const sunGrad = ctx.createLinearGradient(0, sunCy - sunR, 0, sunCy + sunR);
  sunGrad.addColorStop(0, '#FEF08A');
  sunGrad.addColorStop(0.45, '#FB7185');
  sunGrad.addColorStop(1, '#A855F7');
  ctx.save();
  ctx.beginPath();
  ctx.arc(width * 0.5, sunCy, sunR, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = sunGrad;
  ctx.fillRect(width * 0.5 - sunR, sunCy - sunR, sunR * 2, sunR * 2);
  // Horizontal retro sun slices
  ctx.fillStyle = '#2B0C47';
  for (let i = 0; i < 6; i++) {
    const sliceY = sunCy + sunR * (0.08 + i * 0.14);
    const sliceH = 3 + i * 2.2;
    ctx.fillRect(width * 0.5 - sunR, sliceY, sunR * 2, sliceH);
  }
  ctx.restore();

  // Perspective grid floor with horizon fade
  ctx.save();
  const gridFade = ctx.createLinearGradient(0, horizonY, 0, height);
  gridFade.addColorStop(0, 'rgba(56, 189, 248, 0.62)');
  gridFade.addColorStop(1, 'rgba(168, 85, 247, 0.24)');
  ctx.strokeStyle = gridFade;
  ctx.lineWidth = 1.8;
  const vpX = width * 0.5;
  for (let i = -9; i <= 9; i++) {
    ctx.beginPath();
    ctx.moveTo(vpX + i * 22, horizonY);
    ctx.lineTo(vpX + i * (width * 0.21), height);
    ctx.stroke();
  }
  const scroll = (animTimeMs * 0.0012) % 1;
  for (let row = 0; row < 11; row++) {
    const t = Math.pow((row + scroll) / 11, 2.1);
    const y = horizonY + t * (height - horizonY);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  // Crisp horizon laser rule
  ctx.strokeStyle = 'rgba(244, 114, 182, 0.75)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  ctx.lineTo(width, horizonY);
  ctx.stroke();
  ctx.restore();

  // Beat-synced audio spectrum bars with mirrored ground reflections
  const barCount = 30;
  const barSpanW = width * 0.84;
  const startX = (width - barSpanW) / 2;
  const step = barSpanW / barCount;
  for (let i = 0; i < barCount; i++) {
    const centerBias = 1 - Math.abs((i / (barCount - 1)) * 2 - 1) * 0.45;
    const wave = Math.abs(Math.sin(animTimeMs * 0.006 + i * 0.44)) * centerBias;
    const bh = 16 + wave * (68 + beatEnergy * 116);
    const bx = startX + i * step + 3;
    const bw = Math.max(3, step - 6);
    const barGrad = ctx.createLinearGradient(0, horizonY - bh, 0, horizonY);
    barGrad.addColorStop(0, i % 2 === 0 ? '#67E8F9' : '#F9A8D4');
    barGrad.addColorStop(1, i % 2 === 0 ? '#0284C7' : '#A855F7');
    ctx.fillStyle = barGrad;
    drawRounded(ctx, bx, horizonY - bh, bw, bh, 3);
    ctx.fill();

    // Soft mirrored reflection below horizon
    ctx.fillStyle = i % 2 === 0 ? 'rgba(56, 189, 248, 0.18)' : 'rgba(244, 114, 182, 0.16)';
    ctx.fillRect(bx, horizonY + 3, bw, bh * 0.34);
  }

  const activeText = clipLines[activeIdx]?.text || config.trackTitle;
  rc.renderMotionLine({
    text: activeText,
    x: width * 0.5,
    y: height * 0.29,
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
  ctx.fillStyle = 'rgba(248, 250, 252, 0.82)';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(`${config.trackTitle} · ${config.artist} · ReFourX`, width * 0.5, height - 46, width - 80);
}

// 6. EDITORIAL MAGAZINE (Swiss Cover Issue 16)
function renderEditorialMagazine(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, beatEnergy, clipLines, activeIdx, lineProgress } = rc;
  ctx.fillStyle = '#0B0F0C';
  ctx.fillRect(0, 0, width, height);
  drawCoverBackground(ctx, width, height, config.backgroundMedia || config.coverImage, 0, 0.86);

  const scrim = ctx.createLinearGradient(0, 0, 0, height);
  scrim.addColorStop(0, 'rgba(11,15,12,0.78)');
  scrim.addColorStop(0.35, 'rgba(11,15,12,0.18)');
  scrim.addColorStop(0.68, 'rgba(11,15,12,0.34)');
  scrim.addColorStop(1, 'rgba(11,15,12,0.95)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, width, height);

  const pad = Math.round(width * 0.055);

  // Outer editorial print hairline frame
  ctx.strokeStyle = 'rgba(244, 247, 244, 0.16)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(pad * 0.55, pad * 0.55, width - pad * 1.1, height - pad * 1.1);

  // Monumental Swiss Masthead
  ctx.fillStyle = '#F4F7F4';
  ctx.textAlign = 'center';
  ctx.font = `900 ${Math.round(width * 0.168)}px "Outfit", sans-serif`;
  ctx.fillText('ReFourX', width * 0.5, Math.round(height * 0.145), width - pad * 2);

  // Issue hairline metadata
  ctx.strokeStyle = 'rgba(244,247,244,0.34)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(pad, height * 0.174);
  ctx.lineTo(width - pad, height * 0.174);
  ctx.stroke();

  ctx.font = '600 17px "JetBrains Mono", monospace';
  ctx.fillStyle = '#C4F135';
  ctx.textAlign = 'left';
  ctx.fillText('ISSUE NO. 16 · SOUND ARCHIVE', pad, height * 0.198);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(244,247,244,0.82)';
  ctx.fillText(`${config.artist.toUpperCase().slice(0, 22)}`, width - pad, height * 0.198);

  // Beat-reactive editorial signal meter on upper-left margin
  const vuBaseY = height * 0.23;
  for (let i = 0; i < 12; i++) {
    const active = i / 12 < 0.28 + beatEnergy * 0.72;
    ctx.fillStyle = active ? '#C4F135' : 'rgba(244,247,244,0.18)';
    ctx.fillRect(pad + i * 11, vuBaseY, 6, 10);
  }

  // Lower editorial lyric headline with crisp accent kicker
  ctx.fillStyle = '#C4F135';
  ctx.fillRect(pad, height * 0.675, 42, 3);

  const activeText = clipLines[activeIdx]?.text || config.trackTitle;
  rc.renderMotionLine({
    text: activeText,
    x: pad,
    y: height * 0.755,
    maxWidth: width - pad * 2,
    fontPx: width > height ? 46 : 43,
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

  // Footer hairline + track credit + clean ISBN-style barcode
  ctx.strokeStyle = 'rgba(244,247,244,0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, height - 108);
  ctx.lineTo(width - pad, height - 108);
  ctx.stroke();

  const bcX = width - pad - 118;
  const bcY = height - 92;
  ctx.fillStyle = 'rgba(244,247,244,0.86)';
  for (let i = 0; i < 24; i++) {
    const bw = (i * 7) % 3 === 0 ? 3.8 : 1.8;
    ctx.fillRect(bcX + i * 5, bcY, bw, 40);
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = '#F4F7F4';
  ctx.font = '700 22px "Outfit", sans-serif';
  ctx.fillText(config.trackTitle.slice(0, 28), pad, height - 66, width - pad * 2 - 140);
  ctx.fillStyle = 'rgba(244,247,244,0.56)';
  ctx.font = '500 15px "JetBrains Mono", monospace';
  ctx.fillText(`REFOURX EDITION · ${config.bpm || 118} BPM`, pad, height - 42, width - pad * 2 - 140);
}

// 7. iOS NOTES DIARY (Warm Dark Apple Notes Edition)
function renderIosNotesDiary(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, clipLines, activeIdx, lineProgress } = rc;
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#1E1E20');
  bg.addColorStop(1, '#141416');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const pad = Math.round(width * 0.078);
  // Subtle warm dot grid texture
  ctx.fillStyle = 'rgba(255,255,255,0.032)';
  for (let y = 100; y < height - 80; y += 34) {
    for (let x = pad; x < width - pad; x += 34) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // iOS Notes top nav bar
  ctx.fillStyle = '#FACC15';
  ctx.font = '600 23px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('‹ Musik · Catatan', pad, 76);
  ctx.textAlign = 'right';
  ctx.fillText('Selesai', width - pad, 76);

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.42)';
  ctx.font = '500 17px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Hari ini · ${formatMMSS((config.startSec || 0) + animTimeMs / 1000)}`, width * 0.5, 126, width - pad * 2);

  // Pinned mini song header card inside note
  const pinY = 152;
  const pinH = 96;
  drawRounded(ctx, pad, pinY, width - pad * 2, pinH, 18);
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  drawSafeSquareCover(ctx, config.coverImage, pad + 14, pinY + 14, 68, 12, config.trackTitle);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 26px "Outfit", sans-serif';
  ctx.fillText(config.trackTitle.slice(0, 24), pad + 98, pinY + 46, width - pad * 2 - 116);
  ctx.fillStyle = 'rgba(255,255,255,0.58)';
  ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(config.artist.slice(0, 28), pad + 98, pinY + 74, width - pad * 2 - 116);

  // Typing lines with golden highlighter sweep behind active line
  const startLine = Math.max(0, activeIdx - 2);
  const shown = clipLines.slice(startLine, startLine + 6);
  let y = pinY + pinH + 74;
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
      const tw = Math.min(width - pad * 2, ctx.measureText(txt).width + 24);
      drawRounded(ctx, pad - 10, y - 33, tw, 46, 10);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.22)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.36)';
      ctx.lineWidth = 1;
      ctx.stroke();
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

  // Subtle bottom iOS notes footer bar
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, height - 76);
  ctx.lineTo(width - pad, height - 76);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.42)';
  ctx.font = '600 17px "JetBrains Mono", monospace';
  ctx.fillText('ReFourX Notes · Synced Lyrics', width * 0.5, height - 42);
}

// 8. Y2K CD PLAYER (Jewel Case + Iridescent Prism Edition)
function renderCdY2kPlayer(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, beatEnergy, clipLines, activeIdx, lineProgress } = rc;
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#101726');
  bg.addColorStop(0.5, '#0B1220');
  bg.addColorStop(1, '#05080F');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  drawCoverBackground(ctx, width, height, config.coverImage, 48, 0.30);

  const isLandscape = width > height;
  const discR = Math.min(width, height) * (isLandscape ? 0.295 : 0.305);
  const cx = isLandscape ? width * 0.31 : width * 0.5;
  const cy = isLandscape ? height * 0.48 : height * 0.35;

  // Translucent frosted Y2K jewel housing with ribbed left hinge
  const boxS = discR * 2.28;
  const boxX = cx - boxS / 2;
  const boxY = cy - boxS / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.68)';
  ctx.shadowBlur = 44;
  drawRounded(ctx, boxX, boxY, boxS, boxS, 24);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.34)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Ribbed jewel case hinge on left edge
  const hingeW = Math.round(boxS * 0.085);
  ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.fillRect(boxX + 4, boxY + 12, hingeW, boxS - 24);
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  for (let ry = boxY + 24; ry < boxY + boxS - 24; ry += 10) {
    ctx.beginPath();
    ctx.moveTo(boxX + 6, ry);
    ctx.lineTo(boxX + hingeW, ry);
    ctx.stroke();
  }

  // Spinning iridescent holographic CD
  const discCenterX = cx + hingeW * 0.35;
  ctx.translate(discCenterX, cy);
  const spin = config.reducedMotion ? 0 : (animTimeMs / 1000) * 1.95;
  ctx.rotate(spin);

  const cdGrad = ctx.createLinearGradient(-discR, -discR, discR, discR);
  cdGrad.addColorStop(0, '#E2E8F0');
  cdGrad.addColorStop(0.24, '#38BDF8');
  cdGrad.addColorStop(0.50, '#F472B6');
  cdGrad.addColorStop(0.76, '#C4F135');
  cdGrad.addColorStop(1, '#CBD5E1');
  ctx.beginPath();
  ctx.arc(0, 0, discR, 0, Math.PI * 2);
  ctx.fillStyle = cdGrad;
  ctx.fill();

  // Artwork printed onto CD face
  ctx.save();
  ctx.globalAlpha = 0.74;
  drawSafeSquareCover(ctx, config.coverImage, -discR * 0.74, -discR * 0.74, discR * 1.48, discR * 0.74, config.trackTitle);
  ctx.restore();

  // Dual opposing holographic prism diffraction cones
  ctx.save();
  ctx.rotate(-spin * 0.4);
  for (let side = 0; side < 2; side++) {
    ctx.rotate(Math.PI);
    const fan = ctx.createLinearGradient(0, -discR, discR * 0.6, 0);
    fan.addColorStop(0, 'rgba(255,255,255,0.30)');
    fan.addColorStop(0.5, 'rgba(125,211,252,0.18)');
    fan.addColorStop(1, 'rgba(244,114,182,0)');
    ctx.fillStyle = fan;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, discR, -0.55, 0.25);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Clear polycarbonate matrix ring + clamping teeth + spindle hole
  ctx.beginPath();
  ctx.arc(0, 0, discR * 0.30, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(226, 232, 240, 0.44)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, discR * 0.145, 0, Math.PI * 2);
  ctx.fillStyle = '#0B1220';
  ctx.fill();
  ctx.restore();

  // Backlit metallic LCD readout bar with live VU bars
  const lcdW = Math.min(width * (isLandscape ? 0.44 : 0.82), 540);
  const lcdX = (isLandscape ? width * 0.71 : width * 0.5) - lcdW / 2;
  const lcdY = isLandscape ? height * 0.21 : height * 0.61;
  drawRounded(ctx, lcdX, lcdY, lcdW, 68, 14);
  ctx.fillStyle = 'rgba(12, 30, 22, 0.94)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(196, 241, 53, 0.46)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  ctx.fillStyle = '#C4F135';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`CD-DA 01  ${config.trackTitle.slice(0, 18)}`, lcdX + 18, lcdY + 32, lcdW - 120);
  ctx.fillStyle = 'rgba(196, 241, 53, 0.65)';
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.fillText(
    `${formatMMSS((config.startSec || 0) + animTimeMs / 1000)}  ·  44.1kHz 16-BIT`,
    lcdX + 18,
    lcdY + 54,
    lcdW - 120
  );

  // Mini LCD VU equalizer bars on right
  for (let v = 0; v < 7; v++) {
    const h = 6 + Math.abs(Math.sin(animTimeMs * 0.009 + v * 0.8)) * (18 + beatEnergy * 18);
    ctx.fillStyle = '#C4F135';
    ctx.fillRect(lcdX + lcdW - 76 + v * 9, lcdY + 52 - h, 5, h);
  }

  const activeText = clipLines[activeIdx]?.text || config.trackTitle;
  rc.renderMotionLine({
    text: activeText,
    x: isLandscape ? width * 0.71 : width * 0.5,
    y: isLandscape ? height * 0.55 : height * 0.78,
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

// 9. AUDIO RECEIPT / TICKET (Serrated Thermal Paper Edition)
function renderReceiptSpotifyTop(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, beatEnergy, clipLines, activeIdx, lineProgress } = rc;
  ctx.fillStyle = '#0B0F0C';
  ctx.fillRect(0, 0, width, height);
  drawCoverBackground(ctx, width, height, config.coverImage, 44, 0.46);

  const rW = Math.min(width * 0.82, 580);
  const rH = Math.min(height * 0.80, 940);
  const rx = (width - rW) / 2;
  const ry = (height - rH) / 2;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.72)';
  ctx.shadowBlur = 48;
  ctx.shadowOffsetY = 18;

  // Authentic serrated thermal paper silhouette (top & bottom zig-zag teeth)
  const toothW = 16;
  const toothH = 9;
  const teeth = Math.max(8, Math.floor(rW / toothW));
  const stepW = rW / teeth;
  ctx.beginPath();
  ctx.moveTo(rx, ry + toothH);
  for (let i = 0; i < teeth; i++) {
    ctx.lineTo(rx + (i + 0.5) * stepW, ry);
    ctx.lineTo(rx + (i + 1) * stepW, ry + toothH);
  }
  ctx.lineTo(rx + rW, ry + rH - toothH);
  for (let i = teeth; i > 0; i--) {
    ctx.lineTo(rx + (i - 0.5) * stepW, ry + rH);
    ctx.lineTo(rx + (i - 1) * stepW, ry + rH - toothH);
  }
  ctx.closePath();

  const paperGrad = ctx.createLinearGradient(rx, ry, rx, ry + rH);
  paperGrad.addColorStop(0, '#F9F8F3');
  paperGrad.addColorStop(0.5, '#F3F1E9');
  paperGrad.addColorStop(1, '#ECE9DF');
  ctx.fillStyle = paperGrad;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.fillStyle = '#0B0F0C';
  ctx.textAlign = 'center';
  ctx.font = '800 32px "JetBrains Mono", monospace';
  ctx.fillText('ReFourX RECEIPT', width * 0.5, ry + 66);
  ctx.font = '600 17px "JetBrains Mono", monospace';
  ctx.fillStyle = '#52525B';
  ctx.fillText(`ORDER #${String(Math.floor(animTimeMs / 1000) + 160).padStart(4, '0')} · ${config.bpm || 116} BPM · V16`, width * 0.5, ry + 96);

  // Dashed divider
  ctx.setLineDash([7, 6]);
  ctx.strokeStyle = '#A1A1AA';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(rx + 32, ry + 118);
  ctx.lineTo(rx + rW - 32, ry + 118);
  ctx.stroke();
  ctx.setLineDash([]);

  // Mini cover + song info row
  drawSafeSquareCover(ctx, config.coverImage, rx + 36, ry + 136, 88, 10, config.trackTitle);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#09090B';
  ctx.font = '800 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(config.trackTitle.slice(0, 22), rx + 142, ry + 174, rW - 178);
  ctx.fillStyle = '#52525B';
  ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(config.artist.slice(0, 26), rx + 142, ry + 206, rW - 178);

  // Table column headers
  ctx.font = '700 14px "JetBrains Mono", monospace';
  ctx.fillStyle = '#71717A';
  ctx.fillText('NO  LYRIC LINE', rx + 36, ry + 252);
  ctx.textAlign = 'right';
  ctx.fillText('TIME', rx + rW - 36, ry + 252);

  // Lyric lines printed as receipt line items
  const start = Math.max(0, activeIdx - 2);
  const rows = clipLines.slice(start, start + 5);
  let y = ry + 296;
  rows.forEach((ln, i) => {
    const absIdx = start + i;
    const isAct = absIdx === activeIdx;
    if (isAct) {
      drawRounded(ctx, rx + 26, y - 30, rW - 52, 44, 8);
      ctx.fillStyle = '#0B0F0C';
      ctx.fill();
    }
    ctx.fillStyle = isAct ? '#C4F135' : '#27272A';
    ctx.font = `${isAct ? 700 : 500} 19px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(`${String(absIdx + 1).padStart(2, '0')}  ${ln.text.slice(0, 24)}`, rx + 38, y, rW - 134);
    ctx.textAlign = 'right';
    ctx.fillStyle = isAct ? 'rgba(196,241,53,0.8)' : '#71717A';
    ctx.fillText(formatMMSS((config.startSec || 0) + ln.t), rx + rW - 38, y);
    y += 54;
  });

  // Subtotal hairline
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = '#A1A1AA';
  ctx.beginPath();
  ctx.moveTo(rx + 32, ry + rH - 160);
  ctx.lineTo(rx + rW - 32, ry + rH - 160);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#18181B';
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.fillText('AUDIO QUALITY', rx + 36, ry + rH - 134);
  ctx.textAlign = 'right';
  ctx.fillText('HI-FI STUDIO', rx + rW - 36, ry + rH - 134);

  // Barcode footer
  const bcY = ry + rH - 110;
  ctx.fillStyle = '#09090B';
  const bcW = rW - 116;
  for (let i = 0; i < 46; i++) {
    const bw = (i * 5 + Math.floor(beatEnergy * 4)) % 3 === 0 ? 4.5 : 2;
    ctx.fillRect(rx + 58 + (i / 46) * bcW, bcY, bw, 46);
  }
  ctx.textAlign = 'center';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.fillStyle = '#52525B';
  ctx.fillText('THANK YOU FOR LISTENING ON ReFourX', width * 0.5, ry + rH - 38);
  ctx.restore();

  // Subtle progress pulse along bottom edge
  ctx.fillStyle = '#C4F135';
  ctx.fillRect(rx + 28, ry + rH - 22, (rW - 56) * clamp01(lineProgress), 3.5);
}

// 10. HACKER TERMINAL HUD (Audiophile TUI Monitor Edition)
function renderTerminalMatrixHud(rc: ViralPresetRenderContext): void {
  const { ctx, width, height, config, animTimeMs, beatEnergy, clipLines, activeIdx, lineProgress } = rc;
  ctx.fillStyle = '#040705';
  ctx.fillRect(0, 0, width, height);

  const pad = Math.round(width * 0.056);
  // Subtle cascading telemetry column backdrop
  ctx.save();
  ctx.fillStyle = 'rgba(196, 241, 53, 0.075)';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  const cols = 18;
  for (let c = 0; c < cols; c++) {
    const x = (c + 0.5) * (width / cols);
    const y = (animTimeMs * (0.055 + (c % 4) * 0.022) + c * 170) % height;
    ctx.fillText(c % 3 === 0 ? '01' : c % 3 === 1 ? 'RX' : '::', x, y);
  }
  ctx.restore();

  // Terminal window frame
  const winY = Math.round(height * 0.075);
  const winH = Math.round(height * 0.85);
  const winW = width - pad * 2;
  drawRounded(ctx, pad, winY, winW, winH, 18);
  ctx.fillStyle = 'rgba(8, 13, 10, 0.94)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(196, 241, 53, 0.34)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Top title bar with window chrome dots
  const titleH = 44;
  ctx.fillStyle = 'rgba(196, 241, 53, 0.06)';
  drawRounded(ctx, pad, winY, winW, titleH, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(196, 241, 53, 0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, winY + titleH);
  ctx.lineTo(pad + winW, winY + titleH);
  ctx.stroke();

  const dotColors = ['#F87171', '#FBBF24', '#C4F135'];
  dotColors.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(pad + 22 + i * 18, winY + 22, 5.5, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillStyle = 'rgba(244, 247, 244, 0.65)';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`refourx-tui — ${config.artist.slice(0, 18)}`, width * 0.5, winY + 27);

  // Command prompt header
  ctx.fillStyle = '#C4F135';
  ctx.font = '700 19px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`$ refourx play "${config.trackTitle.slice(0, 20)}" --sync`, pad + 26, winY + 84, winW - 52);

  // Live graphical multi-band spectrum inside terminal
  const specY = winY + 108;
  const specH = 52;
  const specBars = 28;
  const specStep = (winW - 52) / specBars;
  for (let i = 0; i < specBars; i++) {
    const lvl = Math.abs(Math.sin(animTimeMs * 0.008 + i * 0.52)) * (0.35 + beatEnergy * 0.65);
    const bh = Math.max(6, lvl * specH);
    ctx.fillStyle = i % 4 === 0 ? '#38BDF8' : '#C4F135';
    ctx.fillRect(pad + 26 + i * specStep, specY + specH - bh, Math.max(4, specStep - 5), bh);
  }

  // Active lyric rendered with chosen Motion Lyric style inside terminal
  const activeText = clipLines[activeIdx]?.text || config.trackTitle;
  const prevText = clipLines[activeIdx - 1]?.text || '';
  const nextText = clipLines[activeIdx + 1]?.text || '';

  if (prevText) {
    ctx.fillStyle = 'rgba(196, 241, 53, 0.34)';
    ctx.font = '600 21px "JetBrains Mono", monospace';
    ctx.fillText(`> ${prevText.slice(0, 40)}`, pad + 26, winY + winH * 0.39, winW - 52);
  }

  rc.renderMotionLine({
    text: activeText,
    x: pad + 26,
    y: winY + winH * 0.53,
    maxWidth: winW - 52,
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
    ctx.font = '500 21px "JetBrains Mono", monospace';
    ctx.fillText(`  ${nextText.slice(0, 40)}`, pad + 26, winY + winH * 0.70, winW - 52);
  }

  // Bottom status rule + timecode
  ctx.strokeStyle = 'rgba(196, 241, 53, 0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad + 26, winY + winH - 58);
  ctx.lineTo(pad + winW - 26, winY + winH - 58);
  ctx.stroke();

  ctx.fillStyle = 'rgba(196, 241, 53, 0.78)';
  ctx.font = '600 17px "JetBrains Mono", monospace';
  ctx.fillText(
    `200 OK · ${formatMMSS((config.startSec || 0) + animTimeMs / 1000)} · ${config.bpm || 118} BPM · 60FPS`,
    pad + 26,
    winY + winH - 28,
    winW - 52
  );
}

// ============================================================================
// ReFourX v16.0: Aesthetic User Video + Clean Editorial Presets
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
  badge: 'v16',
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
    subtitle: 'Sampul editorial tajam, garis presisi & kontras monokrom',
    badge: 'Editorial',
    supportsUserVideoClips: true,
    defaultGradeId: 'matte-monochrome',
    bgHex: '#111214',
    inkHex: '#F8F8F6',
    accentHex: '#C4F135',
  },
  {
    id: 'film-35mm',
    label: 'Film 35mm',
    subtitle: 'Piringan & film analog hangat dengan grain halus',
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
    subtitle: 'Obsidian pekat dengan fokus penuh pada lirik sinkron',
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
