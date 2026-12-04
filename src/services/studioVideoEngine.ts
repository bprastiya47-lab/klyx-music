/**
 * TAKT v6.0 Viral Reels Studio Video Engine (100% On-Device, 30FPS WebM/MP4).
 *
 * Includes:
 * A. Lockscreen -> Split Lyrics (Phase 1: 0-3s Lockscreen + custom notifications -> Phase 2: 3-15s Split Lyrics + floating pop-up)
 * B. 3D Coding Lyrics IDE (tilted macOS editor, live typewriter, syntax highlighting, IntelliSense pop-up, dynamic pan/zoom & particles)
 * C. Beat-Sync "Jedag-Jedug" Engine (Web Audio AnalyserNode sub-bass 40-150Hz onset + BPM fallback, 5 beat effects)
 * D. Multi-Scene (1-5 clips/photos) with 6 cinematic transitions + On-Device Body-Motion Reactive Filter (frame-difference optical motion map)
 */

export type StudioVideoAspect = '9:16' | '16:9' | '1:1';
export type ReelsTemplateId =
  | 'poster-3d'
  | 'lockscreen-lyrics'
  | 'coding-lyrics-3d'
  | 'multi-scene-reels';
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
  // Lockscreen custom notifications
  notifications?: CustomNotificationItem[];
  clockText?: string;
  dateLabel?: string;
  // 3D Coding IDE options
  particleStyle?: CodingParticleStyle;
  // Beat-Sync Jedag-Jedug
  beatEffect?: BeatSyncEffectId;
  beatIntensity?: number; // 0..100
  analyserNode?: AnalyserNode | null;
  // Transitions & Body-Motion
  transition?: SceneTransitionId;
  bodyMotionFilter?: BodyMotionFilterId;
}

export const REELS_TEMPLATES: readonly { id: ReelsTemplateId; label: string; subtitle: string }[] = [
  { id: 'poster-3d', label: 'Poster 3D', subtitle: 'Depth 3D + 6 Kartu' },
  { id: 'lockscreen-lyrics', label: 'Lockscreen', subtitle: 'Layar Kunci → Lirik' },
  { id: 'coding-lyrics-3d', label: '3D Coding', subtitle: 'IDE Lirik Estetik' },
  { id: 'multi-scene-reels', label: 'Reels Klip', subtitle: 'Multi-Foto + Motion' },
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
    app: 'TAKT DM',
    sender: 'Lingkar Malam',
    message: 'Lagi muter lagu yang sama nih 🎧',
    timeLabel: '2m lalu',
  },
];

export function getVideoCanvasDimensions(aspect: StudioVideoAspect): { width: number; height: number } {
  if (aspect === '16:9') return { width: 1920, height: 1080 };
  if (aspect === '1:1') return { width: 1080, height: 1080 };
  return { width: 1080, height: 1920 };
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
      const startBin = Math.max(1, Math.floor(40 / binHz));
      const endBin = Math.min(bins.length - 1, Math.ceil(150 / binHz));
      let sum = 0;
      let count = 0;
      for (let i = startBin; i <= endBin; i++) {
        sum += bins[i];
        count++;
      }
      const avg = count > 0 ? sum / count / 255 : 0;
      if (avg > 0.05) {
        // Onset emphasis curve
        return Math.min(1, Math.pow(Math.max(0, (avg - 0.18) / 0.82), 1.35));
      }
    } catch {
      // Fall through to BPM synthesis
    }
  }

  const safeBpm = Math.max(60, Math.min(180, bpm || 116));
  const beatPeriodMs = 60_000 / safeBpm;
  const phase = (animTimeMs % beatPeriodMs) / beatPeriodMs;
  // Crisp exponential decay attack on every beat (authentic jedag-jedug punch)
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

/**
 * Pure on-device frame-difference motion detector for Body-Motion Reactive Filters.
 */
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
// A. TEMPLATE 1: LOCKSCREEN -> SPLIT LYRICS TIMELINE & RENDERER
// =============================================================================

export interface LockscreenTimelineState {
  phase: 'lockscreen' | 'morph' | 'split-lyrics';
  morphProgress: number; // 0 = full lockscreen, 1 = full split lyrics
  activeLyricIndex: number;
  showFloatingPopup: boolean;
  popupProgress: number; // 0..1 slide down
}

export function computeLockscreenTimeline(
  animTimeMs: number,
  lyricCount: number
): LockscreenTimelineState {
  const safeCount = Math.max(1, lyricCount);
  if (animTimeMs < 2600) {
    return {
      phase: 'lockscreen',
      morphProgress: 0,
      activeLyricIndex: 0,
      showFloatingPopup: false,
      popupProgress: 0,
    };
  }
  if (animTimeMs < 3400) {
    const raw = (animTimeMs - 2600) / 800;
    const eased = 1 - Math.pow(1 - raw, 3);
    return {
      phase: 'morph',
      morphProgress: eased,
      activeLyricIndex: 0,
      showFloatingPopup: false,
      popupProgress: 0,
    };
  }

  const lyricElapsed = animTimeMs - 3400;
  const lineDuration = 11_600 / safeCount;
  const activeLyricIndex = Math.min(safeCount - 1, Math.floor(lyricElapsed / Math.max(1400, lineDuration)));

  const showFloatingPopup = animTimeMs >= 5600 && animTimeMs <= 10400;
  let popupProgress = 0;
  if (showFloatingPopup) {
    if (animTimeMs < 6100) popupProgress = (animTimeMs - 5600) / 500;
    else if (animTimeMs > 9800) popupProgress = (10400 - animTimeMs) / 600;
    else popupProgress = 1;
  }

  return {
    phase: 'split-lyrics',
    morphProgress: 1,
    activeLyricIndex,
    showFloatingPopup,
    popupProgress: Math.max(0, Math.min(1, popupProgress)),
  };
}

// =============================================================================
// B. TEMPLATE 2: 3D CODING LYRICS IDE TOKENIZER
// =============================================================================

export interface CodeSyntaxToken {
  text: string;
  kind: 'keyword' | 'identifier' | 'string' | 'operator' | 'comment';
}

export interface CodedLyricLine {
  lineNumber: number;
  tokens: CodeSyntaxToken[];
  rawText: string;
  intellisenseHint: string;
  statusComment: string;
}

const CODE_STATUS_COMMENTS = [
  '// ping: 9999ms',
  '// ✓ warning: masih sayang',
  '// status: replay(∞)',
  '// memory_leak: kenangan.ts',
  '// resolved: hati_tenang',
];

/**
 * Converts real track lyrics into syntax-highlighted TypeScript code lines
 * with automatic IntelliSense autocomplete hints and aesthetic inline comments.
 */
export function tokenizeLyricsToCodeLines(
  trackTitle: string,
  artist: string,
  lyricLines: string[]
): CodedLyricLine[] {
  const safeSlug = (trackTitle || 'track')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 18) || 'song';
  const cleanLyrics = lyricLines.filter(Boolean).slice(0, 6);
  const lines: CodedLyricLine[] = [
    {
      lineNumber: 1,
      rawText: `import { feelings } from "${(artist || 'takt').slice(0, 22)}";`,
      tokens: [
        { text: 'import', kind: 'keyword' },
        { text: ' { ', kind: 'operator' },
        { text: 'feelings', kind: 'identifier' },
        { text: ' } ', kind: 'operator' },
        { text: 'from', kind: 'keyword' },
        { text: ` "${(artist || 'takt').slice(0, 22)}";`, kind: 'string' },
      ],
      intellisenseHint: 'feelings: TrackEmotion',
      statusComment: '// audio: lossless',
    },
    {
      lineNumber: 2,
      rawText: `function ${safeSlug}() {`,
      tokens: [
        { text: 'function', kind: 'keyword' },
        { text: ` ${safeSlug}`, kind: 'identifier' },
        { text: '() {', kind: 'operator' },
      ],
      intellisenseHint: `${safeSlug}(): Promise<void>`,
      statusComment: '// BPM synced',
    },
  ];

  cleanLyrics.forEach((lyric, idx) => {
    const varName = idx === 0 ? 'mood' : idx === 1 ? 'memory' : idx === 2 ? 'heart' : `line${idx + 1}`;
    const kw = idx === cleanLyrics.length - 1 ? 'return' : idx % 2 === 0 ? 'const' : 'if';
    const trimmed = lyric.slice(0, 46);
    const comment = CODE_STATUS_COMMENTS[idx % CODE_STATUS_COMMENTS.length];

    const tokens: CodeSyntaxToken[] =
      kw === 'return'
        ? [
            { text: '  return', kind: 'keyword' },
            { text: ` "${trimmed}"; `, kind: 'string' },
            { text: comment, kind: 'comment' },
          ]
        : kw === 'if'
          ? [
              { text: '  if', kind: 'keyword' },
              { text: ' (', kind: 'operator' },
              { text: varName, kind: 'identifier' },
              { text: ') ', kind: 'operator' },
              { text: `"${trimmed}"; `, kind: 'string' },
              { text: comment, kind: 'comment' },
            ]
          : [
              { text: '  const', kind: 'keyword' },
              { text: ` ${varName}`, kind: 'identifier' },
              { text: ' = ', kind: 'operator' },
              { text: `"${trimmed}"; `, kind: 'string' },
              { text: comment, kind: 'comment' },
            ];

    lines.push({
      lineNumber: idx + 3,
      rawText: tokens.map((t) => t.text).join(''),
      tokens,
      intellisenseHint: `${varName}: "${trimmed.split(/\s+/)[0] || 'sync'}"`,
      statusComment: comment,
    });
  });

  lines.push({
    lineNumber: lines.length + 1,
    rawText: '}',
    tokens: [{ text: '}', kind: 'operator' }],
    intellisenseHint: 'EOF · TAKT v6.0',
    statusComment: '',
  });

  return lines;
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
  ctx.drawImage(media, (width - dw) / 2 + offsetX, (height - dh) / 2 + offsetY, dw, dh);
}

function drawNotificationCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  item: CustomNotificationItem
): void {
  const h = 112;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  drawRounded(ctx, x, y, w, h, 26);
  ctx.fillStyle = 'rgba(22, 22, 24, 0.86)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // App monochrome icon badge
  drawRounded(ctx, x + 18, y + 24, 60, 60, 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.fillStyle = '#090909';
  ctx.font = '900 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(item.app.slice(0, 2).toUpperCase(), x + 48, y + 55);

  // Header: App + Sender + Time
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${item.sender} · ${item.app}`, x + 94, y + 48, w - 210);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.48)';
  ctx.font = '500 18px monospace';
  ctx.fillText(item.timeLabel || 'baru saja', x + w - 22, y + 46);

  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = '500 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(item.message.slice(0, 48), x + 94, y + 84, w - 118);
  ctx.restore();
}

function drawFloatingCodingParticles(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  style: CodingParticleStyle,
  animTimeMs: number
): void {
  ctx.save();
  const count = 24;
  for (let i = 0; i < count; i++) {
    const seed = (i * 2654435761) >>> 0;
    const baseX = ((seed % 1000) / 1000) * width;
    const speed = 0.045 + ((seed >> 8) % 100) / 1600;
    const py = ((height + 60 - ((animTimeMs * speed + (seed % 1920)) % (height + 120))) + height) % (height + 120) - 60;
    const px = baseX + Math.sin(animTimeMs * 0.0018 + i) * 28;
    const size = 14 + (i % 4) * 5;
    ctx.globalAlpha = 0.32 + (i % 3) * 0.16;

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
      const colors = ['#FFFFFF', '#F472B6', '#60A5FA', '#FBBF24', '#A78BFA'];
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(-size * 0.35, -size * 0.18, size * 0.7, size * 0.36);
      ctx.restore();
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `${size}px sans-serif`;
      ctx.fillText('✦', px, py);
    }
  }
  ctx.restore();
}

// =============================================================================
// MAIN REELS FRAME RENDERER
// =============================================================================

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
    // Gentle procedural motion hotspots for static photo preview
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
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const octx = off.getContext('2d', { willReadFrequently: true });
  if (!octx) return { motionRatio: 0, centroidX: 0.5, centroidY: 0.5, hotspots: [] };
  try {
    octx.drawImage(media, 0, 0, w, h);
    const curr = octx.getImageData(0, 0, w, h).data;
    const map =
      motionScratchPrev && motionScratchW === w && motionScratchH === h
        ? detectBodyMotionCentroid(motionScratchPrev, curr, w, h, 24)
        : { motionRatio: 0, centroidX: 0.5, centroidY: 0.5, hotspots: [] };
    motionScratchPrev = new Uint8ClampedArray(curr);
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
  const { width, height } = getVideoCanvasDimensions(config.aspect);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const beatEnergy = computeBeatSyncEnergy(animTimeMs, config.bpm || 116, config.analyserNode);
  const beatFx = computeBeatTransform(
    config.beatEffect || 'none',
    config.beatIntensity ?? 65,
    beatEnergy,
    animTimeMs
  );

  // Base obsidian canvas
  ctx.fillStyle = '#090909';
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  // Apply Beat-Sync Jedag-Jedug camera transform around canvas center
  ctx.translate(width / 2 + beatFx.offsetX, height / 2 + beatFx.offsetY);
  if (beatFx.tiltDeg !== 0) ctx.rotate((beatFx.tiltDeg * Math.PI) / 180);
  if (beatFx.scale !== 1) ctx.scale(beatFx.scale, beatFx.scale);
  ctx.translate(-width / 2, -height / 2);

  if (config.template === 'lockscreen-lyrics') {
    renderLockscreenSplitLyrics(ctx, width, height, config, animTimeMs);
  } else if (config.template === 'coding-lyrics-3d') {
    renderCodingLyrics3D(ctx, width, height, config, animTimeMs);
  } else {
    renderMultiSceneReels(ctx, width, height, config, animTimeMs);
  }

  ctx.restore();

  // Beat-Sync Flash Pulse post-FX
  if (beatFx.flashAlpha > 0.01) {
    ctx.save();
    ctx.fillStyle = `rgba(255,255,255,${beatFx.flashAlpha.toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Beat-Sync RGB Split post-FX (brief chromatic edge bars)
  if (beatFx.rgbSplitPx >= 2) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.24;
    ctx.drawImage(canvas, -beatFx.rgbSplitPx, 0);
    ctx.drawImage(canvas, beatFx.rgbSplitPx, 0);
    ctx.restore();
  }
}

function renderLockscreenSplitLyrics(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: ReelsStudioConfig,
  animTimeMs: number
): void {
  const isLandscape = width > height;
  const lyrics = config.lyricLines.length > 0 ? config.lyricLines : ['Dengarkan musik tanpa batas'];
  const tl = computeLockscreenTimeline(animTimeMs, lyrics.length);
  const notifs =
    config.notifications && config.notifications.length > 0
      ? config.notifications
      : DEFAULT_LOCKSCREEN_NOTIFICATIONS;

  // Background media or blurred album cover
  if (config.backgroundMedia) {
    ctx.save();
    if (typeof ctx.filter === 'string') {
      ctx.filter = `blur(${Math.round(8 + tl.morphProgress * 18)}px) brightness(0.48)`;
    }
    drawCoverFitMedia(ctx, config.backgroundMedia, width, height, 1.08);
    ctx.restore();
  } else if (config.coverImage && config.coverImage.naturalWidth > 0) {
    ctx.save();
    if (typeof ctx.filter === 'string') ctx.filter = 'grayscale(0.75) blur(48px) brightness(0.38)';
    drawCoverFitMedia(ctx, config.coverImage, width, height, 1.18);
    ctx.restore();
  }

  // Dark vignette overlay
  const vig = ctx.createLinearGradient(0, 0, 0, height);
  vig.addColorStop(0, 'rgba(9,9,9,0.55)');
  vig.addColorStop(0.5, 'rgba(9,9,9,0.35)');
  vig.addColorStop(1, 'rgba(9,9,9,0.88)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  // PHASE 1: LOCKSCREEN (fades & scales out during morph)
  if (tl.morphProgress < 0.99) {
    ctx.save();
    ctx.globalAlpha = 1 - tl.morphProgress;
    const shiftY = -tl.morphProgress * 140;
    ctx.translate(0, shiftY);

    const now = new Date();
    const clockStr =
      config.clockText ||
      `${String(now.getHours()).padStart(2, '0')}.${String(now.getMinutes()).padStart(2, '0')}`;
    const dateStr =
      config.dateLabel ||
      now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' });

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.font = `600 ${isLandscape ? 28 : 34}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(dateStr, width / 2, isLandscape ? 120 : 210);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${isLandscape ? 148 : 196}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(clockStr, width / 2, isLandscape ? 268 : 400);

    // Mini Player Card on Lockscreen
    const cardW = Math.min(860, width - 110);
    const cardX = (width - cardW) / 2;
    const cardY = isLandscape ? 320 : 480;
    const cardH = 196;
    drawRounded(ctx, cardX, cardY, cardW, cardH, 32);
    ctx.fillStyle = 'rgba(20,20,22,0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    if (config.coverImage && config.coverImage.naturalWidth > 0) {
      ctx.save();
      drawRounded(ctx, cardX + 24, cardY + 24, 148, 148, 20);
      ctx.clip();
      ctx.drawImage(config.coverImage, cardX + 24, cardY + 24, 148, 148);
      ctx.restore();
    } else {
      drawRounded(ctx, cardX + 24, cardY + 24, 148, 148, 20);
      ctx.fillStyle = '#27272A';
      ctx.fill();
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 32px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(config.trackTitle.slice(0, 26), cardX + 196, cardY + 76, cardW - 224);
    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    ctx.font = '500 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(config.artist.slice(0, 30), cardX + 196, cardY + 114, cardW - 224);

    // Thin progress bar
    drawRounded(ctx, cardX + 196, cardY + 144, cardW - 228, 6, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fill();
    drawRounded(ctx, cardX + 196, cardY + 144, (cardW - 228) * 0.34, 6, 3);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    // 2 Custom Notification Bubbles
    notifs.slice(0, 2).forEach((item, idx) => {
      drawNotificationCard(ctx, cardX, cardY + cardH + 26 + idx * 128, cardW, item);
    });
    ctx.restore();
  }

  // PHASE 2: SPLIT-SCREEN LYRICS PLAYER (morphs in smoothly)
  if (tl.morphProgress > 0.01) {
    ctx.save();
    ctx.globalAlpha = tl.morphProgress;

    const pad = 64;
    const leftW = isLandscape ? width * 0.42 : width - pad * 2;
    const artSize = isLandscape ? 360 : 320;
    const leftX = isLandscape ? pad + 20 : (width - artSize) / 2;
    const leftY = isLandscape ? (height - artSize - 180) / 2 : 250;

    // Cover Art
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 18;
    drawRounded(ctx, leftX, leftY, artSize, artSize, 26);
    ctx.fillStyle = '#18181B';
    ctx.fill();
    if (config.coverImage && config.coverImage.naturalWidth > 0) {
      ctx.clip();
      ctx.drawImage(config.coverImage, leftX, leftY, artSize, artSize);
    }
    ctx.restore();

    // Title, Artist, Progress Bar & Controls
    const metaX = isLandscape ? leftX : pad + 20;
    const metaW = isLandscape ? leftW - 40 : width - (pad + 20) * 2;
    const metaY = leftY + artSize + 52;
    ctx.textAlign = isLandscape ? 'left' : 'center';
    const textAnchorX = isLandscape ? metaX : width / 2;

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 36px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(config.trackTitle.slice(0, 28), textAnchorX, metaY, metaW);

    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    ctx.font = '500 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(config.artist.slice(0, 32), textAnchorX, metaY + 38, metaW);

    const barX = isLandscape ? metaX : (width - 520) / 2;
    const barW = isLandscape ? Math.min(420, metaW) : 520;
    const barY = metaY + 68;
    drawRounded(ctx, barX, barY, barW, 6, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fill();
    const pct = Math.min(1, 0.15 + (animTimeMs / 15_000) * 0.78);
    drawRounded(ctx, barX, barY, barW * pct, 6, 3);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    // Transport icons ⏮  ❚❚  ⏭
    const cx = barX + barW / 2;
    const cy = barY + 46;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(cx - 80, cy - 10, 4, 20);
    ctx.beginPath();
    ctx.moveTo(cx - 72, cy);
    ctx.lineTo(cx - 56, cy - 10);
    ctx.lineTo(cx - 56, cy + 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(cx - 10, cy - 12, 6, 24);
    ctx.fillRect(cx + 4, cy - 12, 6, 24);
    ctx.fillRect(cx + 76, cy - 10, 4, 20);
    ctx.beginPath();
    ctx.moveTo(cx + 72, cy);
    ctx.lineTo(cx + 56, cy - 10);
    ctx.lineTo(cx + 56, cy + 10);
    ctx.closePath();
    ctx.fill();

    // Right/Bottom Synchronized Lyrics Stream
    const lyricAreaX = isLandscape ? width * 0.48 : pad + 20;
    const lyricAreaW = isLandscape ? width * 0.46 : width - (pad + 20) * 2;
    const lyricCenterY = isLandscape ? height * 0.5 : height * 0.69;
    ctx.textAlign = isLandscape ? 'left' : 'center';
    const lAnchor = isLandscape ? lyricAreaX : width / 2;

    lyrics.forEach((line, idx) => {
      const dist = idx - tl.activeLyricIndex;
      if (Math.abs(dist) > 3) return;
      const ly = lyricCenterY + dist * (isLandscape ? 86 : 78);
      ctx.save();
      if (dist === 0) {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `900 ${isLandscape ? 48 : 44}px "Plus Jakarta Sans", system-ui, sans-serif`;
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.30)';
        ctx.font = `700 ${isLandscape ? 34 : 32}px "Plus Jakarta Sans", system-ui, sans-serif`;
      }
      ctx.fillText(line.slice(0, 38), lAnchor, ly, lyricAreaW);
      ctx.restore();
    });

    // Mid-song Floating Custom Notification Pop-Up sliding down at top
    if (tl.showFloatingPopup && notifs[0]) {
      const popW = Math.min(820, width - 96);
      const popX = (width - popW) / 2;
      const popY = -120 + tl.popupProgress * 184;
      drawNotificationCard(ctx, popX, popY, popW, notifs[0]);
    }

    ctx.restore();
  }
}

function renderCodingLyrics3D(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: ReelsStudioConfig,
  animTimeMs: number
): void {
  const coded = tokenizeLyricsToCodeLines(config.trackTitle, config.artist, config.lyricLines);
  const totalChars = coded.reduce((s, l) => s + l.rawText.length, 0);
  const typedChars = Math.min(totalChars, Math.floor((animTimeMs / 13_500) * totalChars) + 18);

  // Subtle dark ambient grid background
  const bg = ctx.createRadialGradient(width * 0.5, height * 0.45, 40, width * 0.5, height * 0.5, width * 0.9);
  bg.addColorStop(0, '#18181B');
  bg.addColorStop(1, '#070709');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Floating particles behind IDE
  drawFloatingCodingParticles(ctx, width, height, config.particleStyle || 'stars', animTimeMs);

  // Determine active typing line for dynamic camera pan & zoom
  let acc = 0;
  let activeIdx = 0;
  for (let i = 0; i < coded.length; i++) {
    acc += coded[i].rawText.length;
    if (typedChars <= acc) {
      activeIdx = i;
      break;
    }
    activeIdx = i;
  }

  const camZoom = 1.03 + Math.sin(animTimeMs / 1800) * 0.025;
  const camPanY = (activeIdx - coded.length / 2) * -18;

  ctx.save();
  ctx.translate(width / 2, height / 2 + camPanY);
  // Subtle 3D tilted IDE perspective via affine skew + rotation
  ctx.scale(camZoom, camZoom);
  ctx.transform(1, -0.045, 0.06, 0.98, 0, 0);

  const winW = Math.min(width - 110, 960);
  const winH = Math.min(height * 0.58, 760);
  const wx = -winW / 2;
  const wy = -winH / 2;

  // IDE window shadow + macOS dark frame
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.78)';
  ctx.shadowBlur = 64;
  ctx.shadowOffsetY = 28;
  drawRounded(ctx, wx, wy, winW, winH, 24);
  ctx.fillStyle = '#0D0E12';
  ctx.fill();
  ctx.restore();

  drawRounded(ctx, wx, wy, winW, winH, 24);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // macOS Title Bar + Traffic Lights
  ctx.fillStyle = '#15171E';
  drawRounded(ctx, wx + 1, wy + 1, winW - 2, 54, 22);
  ctx.fill();

  const dots = ['#FF5F56', '#FFBD2E', '#27C93F'];
  dots.forEach((col, i) => {
    ctx.beginPath();
    ctx.arc(wx + 28 + i * 24, wy + 28, 7, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
  });

  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = '600 18px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${config.trackTitle.toLowerCase().replace(/\s+/g, '_').slice(0, 22)}.ts — TAKT IDE`, 0, wy + 34);

  // Syntax-highlighted typewriter lines
  const syntaxColor: Record<CodeSyntaxToken['kind'], string> = {
    keyword: '#C084FC',
    identifier: '#60A5FA',
    string: '#FBBF24',
    operator: '#E4E4E7',
    comment: '#71717A',
  };

  let remaining = typedChars;
  let cursorX = wx + 86;
  let cursorY = wy + 104;
  const lineH = 54;

  ctx.textAlign = 'left';
  ctx.font = '600 22px monospace';

  coded.forEach((line, idx) => {
    const ly = wy + 104 + idx * lineH;
    if (ly > wy + winH - 54) return;

    // Active line highlight bar
    if (idx === activeIdx) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(wx + 12, ly - 30, winW - 24, 42);
    }

    // Line number
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillText(String(line.lineNumber).padStart(2, '0'), wx + 26, ly);

    let xPos = wx + 74;
    for (const tok of line.tokens) {
      if (remaining <= 0) break;
      const slice = tok.text.slice(0, remaining);
      remaining -= slice.length;
      ctx.fillStyle = syntaxColor[tok.kind];
      ctx.fillText(slice, xPos, ly);
      xPos += ctx.measureText(slice).width;
      if (idx === activeIdx) {
        cursorX = xPos;
        cursorY = ly;
      }
    }
  });

  // Blinking cursor
  if (Math.floor(animTimeMs / 420) % 2 === 0) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(cursorX + 2, cursorY - 22, 3, 28);
  }

  // IntelliSense / Autocomplete Pop-up following active line
  const activeLine = coded[activeIdx];
  if (activeLine) {
    const popW = 360;
    const popH = 92;
    const px = Math.min(wx + winW - popW - 20, Math.max(wx + 72, cursorX - 40));
    const py = Math.min(wy + winH - popH - 16, cursorY + 18);

    drawRounded(ctx, px, py, popW, popH, 12);
    ctx.fillStyle = '#1B1D26';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 17px monospace';
    ctx.fillText(`ƒ ${activeLine.intellisenseHint.slice(0, 32)}`, px + 14, py + 34);
    ctx.fillStyle = 'rgba(255,255,255,0.58)';
    ctx.font = '500 15px monospace';
    ctx.fillText(activeLine.statusComment || '// TAKT Studio v6.0', px + 14, py + 66);
  }

  ctx.restore();

  // Minimal monochrome footer tag
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '800 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${config.trackTitle} — ${config.artist} · LISTEN ON TAKT`, width / 2, height - 48);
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

  const sceneDur = 3000;
  const transDur = 480;
  const idx = scenes.length > 0 ? Math.floor(animTimeMs / sceneDur) % scenes.length : 0;
  const nextIdx = scenes.length > 1 ? (idx + 1) % scenes.length : idx;
  const inSceneMs = animTimeMs % sceneDur;
  const inTransition = scenes.length > 1 && inSceneMs > sceneDur - transDur;
  const tProg = inTransition ? (inSceneMs - (sceneDur - transDur)) / transDur : 0;
  const transition = config.transition || 'zoom-whip';

  // Body-Motion Reactive analysis on active scene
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

  // Draw active scene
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
      const jitter = (Math.sin(tProg * 42) * 38);
      drawCoverFitMedia(ctx, activeMedia, width, height, dynScale, jitter, dynOy);
    } else {
      ctx.globalAlpha = inTransition && transition === 'smooth-dissolve' ? 1 - tProg : 1;
      drawCoverFitMedia(ctx, activeMedia, width, height, dynScale, dynOx, dynOy);
    }
    ctx.restore();
  }

  // Draw incoming transition scene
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

  // Body-Motion Reactive Filter Visual Overlays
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

  // Minimal bottom editorial caption & track tag
  const grad = ctx.createLinearGradient(0, height * 0.68, 0, height);
  grad.addColorStop(0, 'rgba(9,9,9,0)');
  grad.addColorStop(1, 'rgba(9,9,9,0.88)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, height * 0.68, width, height * 0.32);

  const activeLyric =
    config.lyricLines[Math.floor(animTimeMs / 3000) % Math.max(1, config.lyricLines.length)] || '';
  if (activeLyric) {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 42px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(activeLyric.slice(0, 38), width / 2, height - 148, width - 100);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = '700 22px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${config.trackTitle} — ${config.artist} · LISTEN ON TAKT`, width / 2, height - 62);
}
