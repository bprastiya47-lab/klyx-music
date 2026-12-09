#!/usr/bin/env node
/**
 * ReFourX v12 Brand Asset Derivative Generator & Verifier.
 * Single-source pipeline with zero native dependencies:
 * - Emits the "Obsidian Acoustic Prism X" ReFourX SVG suite (sculpted notched X + twin wave bars + core node)
 * - Syncs public/brand/mark.svg -> public/brand/logo.svg & public/icon.svg
 * - Rasterizes anti-aliased Obsidian Acoustic Prism X PNGs on matte obsidian (#0B0F0C)
 *   (16, 32, 48, 64, 128, 180, 192, 256, 512, maskable-512)
 * - Generates OG 1200x630 (public/og-image.png) and Splash 1080x1920 (public/splash-refourx.png)
 * - Generates Android adaptive icon XMLs (foreground, background, monochrome) & ic_stat_takt.xml (#FFFFFF)
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const BRAND_JSON = path.join(ROOT, 'src', 'brand', 'brand.json');
const BRAND_DIR = path.join(ROOT, 'public', 'brand');
const MARK_SVG = path.join(BRAND_DIR, 'mark.svg');
const MARK_MONO_SVG = path.join(BRAND_DIR, 'mark-mono.svg');
const MARK_16_SVG = path.join(BRAND_DIR, 'mark-16.svg');
const WORDMARK_SVG = path.join(BRAND_DIR, 'wordmark.svg');
const LOCKUP_SVG = path.join(BRAND_DIR, 'lockup.svg');
const LOGO_SVG = path.join(BRAND_DIR, 'logo.svg');
const PUBLIC_ICON_SVG = path.join(ROOT, 'public', 'icon.svg');
const ANDROID_DRAWABLE_DIR = path.join(ROOT, 'native', 'android', 'res', 'drawable');
const ANDROID_STAT_ICON = path.join(ANDROID_DRAWABLE_DIR, 'ic_stat_takt.xml');

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

export function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function hexToRgb(hex) {
  const clean = String(hex || '#C4F135').replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Signed distance to a clockwise convex polygon in Y-down coordinates.
 * Negative = inside, positive = outside.
 */
function sdConvexPolygon(px, py, pts) {
  let d = Infinity;
  let inside = true;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % n];
    const ex = bx - ax;
    const ey = by - ay;
    const wx = px - ax;
    const wy = py - ay;
    const t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1)));
    const dx = wx - ex * t;
    const dy = wy - ey * t;
    const segDist = Math.hypot(dx, dy);
    if (segDist < d) d = segDist;
    if (ex * wy - ey * wx < 0) inside = false;
  }
  return inside ? -d : d;
}

function sdRoundedBox(px, py, cx, cy, halfW, halfH, radius) {
  const qx = Math.abs(px - cx) - (halfW - radius);
  const qy = Math.abs(py - cy) - (halfH - radius);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

// Canonical 512x512 "Obsidian Acoustic Prism X" Polygons (all strictly convex & clockwise in Y-down space):
// 1. Split Platinum Counter-Diagonal Wings (bottom-left & top-right)
const X_WING_BL_512 = [
  [120, 392],
  [220, 292],
  [256, 328],
  [184, 400],
];
const X_WING_TR_512 = [
  [256, 184],
  [328, 112],
  [392, 120],
  [292, 220],
];

// 2. Sculpted Electric Lime Primary Prism Diagonal (top-left -> bottom-right)
const X_PRISM_LIME_512 = [
  [120, 120],
  [184, 112],
  [392, 392],
  [328, 400],
];

// 3. Central Precision Acoustic Diamond Cutout (Obsidian) + Inner Platinum Node
const X_CORE_CUT_512 = [
  [256, 228],
  [284, 256],
  [256, 284],
  [228, 256],
];
const X_CORE_NODE_512 = [
  [256, 241],
  [271, 256],
  [256, 271],
  [241, 256],
];

// 4. Twin Studio Acoustic Wave Bars flanking left & right waist
const X_WAVE_LEFT_BOX = { cx: 92, cy: 256, hw: 15, hh: 36, r: 15 };
const X_WAVE_RIGHT_BOX = { cx: 420, cy: 256, hw: 15, hh: 36, r: 15 };

function scalePoly(poly, scale, pad) {
  return poly.map(([x, y]) => [pad + x * scale, pad + y * scale]);
}

function buildBrandSvgSuite(bgHex, accentHex, fgHex) {
  const ringHex = '#1F2C23';
  const markSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none" role="img" aria-label="ReFourX">
  <rect width="512" height="512" rx="124" fill="${bgHex}" />
  <rect x="18" y="18" width="476" height="476" rx="108" stroke="${ringHex}" stroke-width="10" />
  <!-- Architectural split acoustic turntable arcs -->
  <path d="M120 92 A192 192 0 0 1 420 392" stroke="#243529" stroke-width="10" stroke-linecap="round" />
  <path d="M392 420 A192 192 0 0 1 92 120" stroke="#243529" stroke-width="10" stroke-linecap="round" />
  <!-- Twin studio acoustic wave bars -->
  <rect x="77" y="220" width="30" height="72" rx="15" fill="${accentHex}" />
  <rect x="405" y="220" width="30" height="72" rx="15" fill="${accentHex}" />
  <!-- Sculpted platinum counter-diagonal wings -->
  <polygon points="120,392 220,292 256,328 184,400" fill="${fgHex}" />
  <polygon points="256,184 328,112 392,120 292,220" fill="${fgHex}" />
  <!-- Primary faceted electric lime diagonal -->
  <polygon points="120,120 184,112 392,392 328,400" fill="${accentHex}" />
  <!-- Precision central acoustic diamond core -->
  <polygon points="256,228 284,256 256,284 228,256" fill="${bgHex}" />
  <polygon points="256,241 271,256 256,271 241,256" fill="${fgHex}" />
</svg>
`;

  const markMonoSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none" role="img" aria-label="ReFourX">
  <rect x="77" y="220" width="30" height="72" rx="15" fill="currentColor" fill-opacity="0.8" />
  <rect x="405" y="220" width="30" height="72" rx="15" fill="currentColor" fill-opacity="0.8" />
  <polygon points="120,392 220,292 256,328 184,400" fill="currentColor" fill-opacity="0.72" />
  <polygon points="256,184 328,112 392,120 292,220" fill="currentColor" fill-opacity="0.72" />
  <polygon points="120,120 184,112 392,392 328,400" fill="currentColor" />
</svg>
`;

  const mark16Svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" role="img" aria-label="ReFourX">
  <rect width="16" height="16" rx="4" fill="${bgHex}" />
  <rect x="1.5" y="6.6" width="1.2" height="2.8" rx="0.6" fill="${accentHex}" />
  <rect x="13.3" y="6.6" width="1.2" height="2.8" rx="0.6" fill="${accentHex}" />
  <polygon points="3.5,12.5 6.8,9.2 8,10.4 5.6,12.7" fill="${fgHex}" />
  <polygon points="8,5.6 10.4,3.3 12.5,3.5 9.2,6.8" fill="${fgHex}" />
  <polygon points="3.5,3.5 5.6,3.3 12.5,12.5 10.4,12.7" fill="${accentHex}" />
</svg>
`;

  const wordmarkSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 264 48" fill="none" role="img" aria-label="ReFourX">
  <text x="4" y="36" fill="${fgHex}" font-family="Outfit, Plus Jakarta Sans, system-ui, sans-serif" font-size="36" font-weight="700" letter-spacing="-0.035em">ReFour</text>
  <polygon points="196,40 212,24 217,29 207,40.5" fill="${fgHex}" />
  <polygon points="218,19 228,7.5 239,8 223,24" fill="${fgHex}" />
  <polygon points="196,8 207,7.5 239,40 228,40.5" fill="${accentHex}" />
  <polygon points="217.5,21 220.5,24 217.5,27 214.5,24" fill="${bgHex}" />
</svg>
`;

  const lockupSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 328 64" fill="none" role="img" aria-label="ReFourX">
  <g transform="translate(6, 6) scale(0.1015625)">
    <rect width="512" height="512" rx="124" fill="${bgHex}" />
    <rect x="18" y="18" width="476" height="476" rx="108" stroke="${ringHex}" stroke-width="10" />
    <rect x="77" y="220" width="30" height="72" rx="15" fill="${accentHex}" />
    <rect x="405" y="220" width="30" height="72" rx="15" fill="${accentHex}" />
    <polygon points="120,392 220,292 256,328 184,400" fill="${fgHex}" />
    <polygon points="256,184 328,112 392,120 292,220" fill="${fgHex}" />
    <polygon points="120,120 184,112 392,392 328,400" fill="${accentHex}" />
    <polygon points="256,228 284,256 256,284 228,256" fill="${bgHex}" />
    <polygon points="256,241 271,256 256,271 241,256" fill="${fgHex}" />
  </g>
  <g transform="translate(72, 8)">
    <text x="0" y="36" fill="${fgHex}" font-family="Outfit, Plus Jakarta Sans, system-ui, sans-serif" font-size="36" font-weight="700" letter-spacing="-0.035em">ReFour</text>
    <polygon points="194,40 210,24 215,29 205,40.5" fill="${fgHex}" />
    <polygon points="216,19 226,7.5 237,8 221,24" fill="${fgHex}" />
    <polygon points="194,8 205,7.5 237,40 226,40.5" fill="${accentHex}" />
    <polygon points="215.5,21 218.5,24 215.5,27 212.5,24" fill="${bgHex}" />
  </g>
</svg>
`;

  return { markSvg, markMonoSvg, mark16Svg, wordmarkSvg, lockupSvg };
}

function compositePrismPixel(vx, vy, opts) {
  const { bg, ring, lime, white, scale, pad, aa, showDetail } = opts;

  let r = bg[0];
  let g = bg[1];
  let b = bg[2];

  // Subtle architectural obsidian inner bevel ring
  if (showDetail) {
    const outerRingD = Math.abs(sdRoundedBox(vx, vy, 256, 256, 232 * scale, 232 * scale, 102 * scale)) - 5 * scale;
    const covRing = Math.max(0, Math.min(1, 0.5 - outerRingD / aa));
    if (covRing > 0) {
      r = r + (ring[0] - r) * covRing;
      g = g + (ring[1] - g) * covRing;
      b = b + (ring[2] - b) * covRing;
    }
  }

  // Twin acoustic wave bars
  const dWaveL = sdRoundedBox(
    vx,
    vy,
    pad + X_WAVE_LEFT_BOX.cx * scale,
    pad + X_WAVE_LEFT_BOX.cy * scale,
    X_WAVE_LEFT_BOX.hw * scale,
    X_WAVE_LEFT_BOX.hh * scale,
    X_WAVE_LEFT_BOX.r * scale
  );
  const dWaveR = sdRoundedBox(
    vx,
    vy,
    pad + X_WAVE_RIGHT_BOX.cx * scale,
    pad + X_WAVE_RIGHT_BOX.cy * scale,
    X_WAVE_RIGHT_BOX.hw * scale,
    X_WAVE_RIGHT_BOX.hh * scale,
    X_WAVE_RIGHT_BOX.r * scale
  );
  const covWave = Math.max(0, Math.min(1, 0.5 - Math.min(dWaveL, dWaveR) / aa));
  if (covWave > 0) {
    r = r + (lime[0] - r) * covWave;
    g = g + (lime[1] - g) * covWave;
    b = b + (lime[2] - b) * covWave;
  }

  // Split platinum wings
  const dWingBL = sdConvexPolygon(vx, vy, opts.wingBL);
  const dWingTR = sdConvexPolygon(vx, vy, opts.wingTR);
  const covWings = Math.max(0, Math.min(1, 0.5 - Math.min(dWingBL, dWingTR) / aa));
  if (covWings > 0) {
    r = r + (white[0] - r) * covWings;
    g = g + (white[1] - g) * covWings;
    b = b + (white[2] - b) * covWings;
  }

  // Sculpted electric lime primary prism diagonal
  const dLime = sdConvexPolygon(vx, vy, opts.prismLime);
  const covLime = Math.max(0, Math.min(1, 0.5 - dLime / aa));
  if (covLime > 0) {
    r = r + (lime[0] - r) * covLime;
    g = g + (lime[1] - g) * covLime;
    b = b + (lime[2] - b) * covLime;
  }

  // Central precision diamond core cut + platinum acoustic node
  if (showDetail) {
    const dCut = sdConvexPolygon(vx, vy, opts.coreCut);
    const covCut = Math.max(0, Math.min(1, 0.5 - dCut / aa));
    if (covCut > 0) {
      r = r + (bg[0] - r) * covCut;
      g = g + (bg[1] - g) * covCut;
      b = b + (bg[2] - b) * covCut;
    }

    const dNode = sdConvexPolygon(vx, vy, opts.coreNode);
    const covNode = Math.max(0, Math.min(1, 0.5 - dNode / aa));
    if (covNode > 0) {
      r = r + (white[0] - r) * covNode;
      g = g + (white[1] - g) * covNode;
      b = b + (white[2] - b) * covNode;
    }
  }

  return [Math.round(r), Math.round(g), Math.round(b)];
}

export function renderReFourXSquarePng(size, opts = {}) {
  const { maskable = false, bgHex = '#0B0F0C', accentHex = '#C4F135', fgHex = '#F4F7F4' } = opts;
  const rgba = Buffer.alloc(size * size * 4);
  const bg = hexToRgb(bgHex);
  const ring = hexToRgb('#223026');
  const lime = hexToRgb(accentHex);
  const white = hexToRgb(fgHex);
  const scale = maskable ? 0.72 : 0.94;
  const pad = 512 * (1 - scale) * 0.5;
  const aa = Math.max(1.2, (512 / size) * 1.15);

  const shapeOpts = {
    bg,
    ring,
    lime,
    white,
    scale,
    pad,
    aa,
    showDetail: size >= 32,
    wingBL: scalePoly(X_WING_BL_512, scale, pad),
    wingTR: scalePoly(X_WING_TR_512, scale, pad),
    prismLime: scalePoly(X_PRISM_LIME_512, scale, pad),
    coreCut: scalePoly(X_CORE_CUT_512, scale, pad),
    coreNode: scalePoly(X_CORE_NODE_512, scale, pad),
  };

  for (let py = 0; py < size; py++) {
    const vy = ((py + 0.5) / size) * 512;
    for (let px = 0; px < size; px++) {
      const vx = ((px + 0.5) / size) * 512;
      const [r, g, b] = compositePrismPixel(vx, vy, shapeOpts);
      const idx = (py * size + px) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }
  return encodePng(size, size, rgba);
}

// Backward-compatible export name for generate-ico.mjs & existing tests
export const renderKlyxSquarePng = renderReFourXSquarePng;

function renderBannerPng(width, height, opts = {}) {
  const { bgHex = '#0B0F0C', accentHex = '#C4F135', fgHex = '#F4F7F4', markSize = 260 } = opts;
  const rgba = Buffer.alloc(width * height * 4);
  const bg = hexToRgb(bgHex);
  const ring = hexToRgb('#223026');
  const lime = hexToRgb(accentHex);
  const white = hexToRgb(fgHex);

  const cx = width * 0.5;
  const cy = height * 0.5;
  const half = markSize * 0.5;
  const scale = markSize / 512;
  const ox = cx - half;
  const oy = cy - half;
  const aa = 1.25 / scale;

  const shapeOpts = {
    bg,
    ring,
    lime,
    white,
    scale: 1,
    pad: 0,
    aa,
    showDetail: true,
    wingBL: X_WING_BL_512,
    wingTR: X_WING_TR_512,
    prismLime: X_PRISM_LIME_512,
    coreCut: X_CORE_CUT_512,
    coreNode: X_CORE_NODE_512,
  };

  for (let y = 0; y < height; y++) {
    const inMarkY = y >= oy - 6 && y <= oy + markSize + 6;
    for (let x = 0; x < width; x++) {
      let r = bg[0];
      let g = bg[1];
      let b = bg[2];

      if (inMarkY && x >= ox - 6 && x <= ox + markSize + 6) {
        const vx = (x - ox) / scale;
        const vy = (y - oy) / scale;
        [r, g, b] = compositePrismPixel(vx, vy, shapeOpts);
      }

      const idx = (y * width + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }
  return encodePng(width, height, rgba);
}

function polyToPathData(poly, s, o) {
  return (
    poly
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${(o + x * s).toFixed(2)},${(o + y * s).toFixed(2)}`)
      .join(' ') + ' Z'
  );
}

function rectToPathData(cx, cy, hw, hh, s, o) {
  const x0 = (o + (cx - hw) * s).toFixed(2);
  const y0 = (o + (cy - hh) * s).toFixed(2);
  const x1 = (o + (cx + hw) * s).toFixed(2);
  const y1 = (o + (cy + hh) * s).toFixed(2);
  return `M${x0},${y0} L${x1},${y0} L${x1},${y1} L${x0},${y1} Z`;
}

function buildAndroidVectorXml(primaryFillColor, secondaryFillColor, scaleToAdaptiveSafeZone = false, bgCutColor = null) {
  const s = scaleToAdaptiveSafeZone ? 64 / 512 : 24 / 512;
  const o = scaleToAdaptiveSafeZone ? 22 : 0;
  const vp = scaleToAdaptiveSafeZone ? 108 : 24;

  const wingBLPath = polyToPathData(X_WING_BL_512, s, o);
  const wingTRPath = polyToPathData(X_WING_TR_512, s, o);
  const limePath = polyToPathData(X_PRISM_LIME_512, s, o);
  const waveLPath = rectToPathData(X_WAVE_LEFT_BOX.cx, X_WAVE_LEFT_BOX.cy, X_WAVE_LEFT_BOX.hw, X_WAVE_LEFT_BOX.hh, s, o);
  const waveRPath = rectToPathData(X_WAVE_RIGHT_BOX.cx, X_WAVE_RIGHT_BOX.cy, X_WAVE_RIGHT_BOX.hw, X_WAVE_RIGHT_BOX.hh, s, o);
  const coreCutPath = polyToPathData(X_CORE_CUT_512, s, o);
  const coreNodePath = polyToPathData(X_CORE_NODE_512, s, o);

  const coreLines = bgCutColor
    ? `    <path android:fillColor="${bgCutColor}" android:pathData="${coreCutPath}" />
    <path android:fillColor="${secondaryFillColor}" android:pathData="${coreNodePath}" />\n`
    : '';

  return `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${vp}dp"
    android:height="${vp}dp"
    android:viewportWidth="${vp}"
    android:viewportHeight="${vp}">
    <path android:fillColor="${primaryFillColor}" android:pathData="${waveLPath}" />
    <path android:fillColor="${primaryFillColor}" android:pathData="${waveRPath}" />
    <path android:fillColor="${secondaryFillColor}" android:pathData="${wingBLPath}" />
    <path android:fillColor="${secondaryFillColor}" android:pathData="${wingTRPath}" />
    <path android:fillColor="${primaryFillColor}" android:pathData="${limePath}" />
${coreLines}</vector>
`;
}

const REQUIRED_ASSETS = [
  'public/brand/mark.svg',
  'public/brand/mark-mono.svg',
  'public/brand/mark-16.svg',
  'public/brand/wordmark.svg',
  'public/brand/lockup.svg',
  'public/brand/logo.svg',
  'public/icon.svg',
  'public/favicon-16x16.png',
  'public/favicon-32x32.png',
  'public/pwa-192x192.png',
  'public/pwa-512x512.png',
  'public/pwa-maskable-512x512.png',
  'public/apple-touch-icon.png',
  'public/og-image.png',
  'public/splash-refourx.png',
  'native/android/res/drawable/ic_stat_takt.xml',
  'native/android/res/drawable/ic_launcher_foreground.xml',
  'native/android/res/drawable/ic_launcher_background.xml',
  'native/android/res/drawable/ic_launcher_monochrome.xml',
];

function main() {
  const brand = fs.existsSync(BRAND_JSON)
    ? JSON.parse(fs.readFileSync(BRAND_JSON, 'utf8'))
    : { colors: { background: '#0B0F0C', accent: '#C4F135', foreground: '#F4F7F4' } };

  const bgHex = brand.colors?.background || '#0B0F0C';
  const accentHex = brand.colors?.accent || '#C4F135';
  const fgHex = brand.colors?.foreground || '#F4F7F4';

  // Emit canonical ReFourX "Obsidian Acoustic Prism X" SVG suite
  fs.mkdirSync(BRAND_DIR, { recursive: true });
  const svgs = buildBrandSvgSuite(bgHex, accentHex, fgHex);
  fs.writeFileSync(MARK_SVG, svgs.markSvg, 'utf8');
  fs.writeFileSync(MARK_MONO_SVG, svgs.markMonoSvg, 'utf8');
  fs.writeFileSync(MARK_16_SVG, svgs.mark16Svg, 'utf8');
  fs.writeFileSync(WORDMARK_SVG, svgs.wordmarkSvg, 'utf8');
  fs.writeFileSync(LOCKUP_SVG, svgs.lockupSvg, 'utf8');
  fs.writeFileSync(LOGO_SVG, svgs.markSvg, 'utf8');
  fs.writeFileSync(PUBLIC_ICON_SVG, svgs.markSvg, 'utf8');

  // Rasterize PWA, favicon, apple-touch, and ICO staging icons
  fs.writeFileSync(path.join(ROOT, 'public', 'favicon-16x16.png'), renderReFourXSquarePng(16, { bgHex, accentHex, fgHex }));
  fs.writeFileSync(path.join(ROOT, 'public', 'favicon-32x32.png'), renderReFourXSquarePng(32, { bgHex, accentHex, fgHex }));
  fs.writeFileSync(path.join(ROOT, 'public', 'apple-touch-icon.png'), renderReFourXSquarePng(180, { bgHex, accentHex, fgHex }));
  fs.writeFileSync(path.join(ROOT, 'public', 'pwa-192x192.png'), renderReFourXSquarePng(192, { bgHex, accentHex, fgHex }));
  fs.writeFileSync(path.join(ROOT, 'public', 'pwa-512x512.png'), renderReFourXSquarePng(512, { bgHex, accentHex, fgHex }));
  fs.writeFileSync(
    path.join(ROOT, 'public', 'pwa-maskable-512x512.png'),
    renderReFourXSquarePng(512, { maskable: true, bgHex, accentHex, fgHex })
  );

  // OG 1200x630 & Splash 1080x1920
  fs.writeFileSync(
    path.join(ROOT, 'public', 'og-image.png'),
    renderBannerPng(1200, 630, { bgHex, accentHex, fgHex, markSize: 280 })
  );
  const splashBuf = renderBannerPng(1080, 1920, { bgHex, accentHex, fgHex, markSize: 320 });
  fs.writeFileSync(path.join(ROOT, 'public', 'splash-refourx.png'), splashBuf);

  // Android adaptive icons + pure monochrome #FFFFFF notification small icon
  fs.mkdirSync(ANDROID_DRAWABLE_DIR, { recursive: true });
  fs.writeFileSync(ANDROID_STAT_ICON, buildAndroidVectorXml('#FFFFFF', '#FFFFFF', false, null), 'utf8');
  fs.writeFileSync(
    path.join(ANDROID_DRAWABLE_DIR, 'ic_launcher_foreground.xml'),
    buildAndroidVectorXml(accentHex, fgHex, true, bgHex),
    'utf8'
  );
  fs.writeFileSync(
    path.join(ANDROID_DRAWABLE_DIR, 'ic_launcher_monochrome.xml'),
    buildAndroidVectorXml('#FFFFFF', '#FFFFFF', true, null),
    'utf8'
  );
  fs.writeFileSync(
    path.join(ANDROID_DRAWABLE_DIR, 'ic_launcher_background.xml'),
    `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path android:fillColor="${bgHex}" android:pathData="M0,0 L108,0 L108,108 L0,108 Z" />
    <path
        android:fillColor="#00000000"
        android:strokeColor="#1D2A21"
        android:strokeWidth="1.6"
        android:pathData="M24,54 A30,30 0 1,1 84,54 A30,30 0 1,1 24,54 Z" />
</vector>
`,
    'utf8'
  );

  for (const rel of REQUIRED_ASSETS) {
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full)) {
      console.error(`[generate-brand] ERROR: Missing brand asset ${rel}`);
      process.exit(1);
    }
  }

  const statXml = fs.readFileSync(ANDROID_STAT_ICON, 'utf8');
  if (!statXml.includes('android:fillColor="#FFFFFF"')) {
    console.error('[generate-brand] ERROR: Android notification icon must be pure monochrome #FFFFFF');
    process.exit(1);
  }

  console.log(`[generate-brand] Generated & verified ${REQUIRED_ASSETS.length} ReFourX Acoustic Prism X brand assets.`);
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  main();
}
