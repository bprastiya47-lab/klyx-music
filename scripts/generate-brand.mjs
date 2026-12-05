#!/usr/bin/env node
/**
 * KLYX v7.0 Brand Asset Derivative Generator & Verifier (K9, K10).
 * Single-source pipeline with zero native dependencies:
 * - Syncs public/brand/mark.svg -> public/brand/logo.svg & public/icon.svg
 * - Rasterizes anti-aliased KLYX K-spectrum PNGs (16, 32, 48, 64, 128, 180, 192, 256, 512, maskable-512)
 * - Generates OG 1200x630 (public/og-image.png) and Splash 1080x1920 (public/splash-klyx.png)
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
const MARK_SVG = path.join(ROOT, 'public', 'brand', 'mark.svg');
const LOGO_SVG = path.join(ROOT, 'public', 'brand', 'logo.svg');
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

function sdRoundedRect(px, py, x, y, w, h, r) {
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;
  const hx = Math.max(0, w * 0.5 - r);
  const hy = Math.max(0, h * 0.5 - r);
  const dx = Math.abs(px - cx) - hx;
  const dy = Math.abs(py - cy) - hy;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

const BARS_FULL_512 = [
  { x: 104, y: 88, w: 60, h: 336, r: 20, a: 1.0 },
  { x: 192, y: 176, w: 52, h: 104, r: 18, a: 0.95 },
  { x: 268, y: 128, w: 52, h: 122, r: 18, a: 0.88 },
  { x: 344, y: 88, w: 56, h: 120, r: 18, a: 1.0 },
  { x: 192, y: 294, w: 52, h: 62, r: 18, a: 0.62 },
  { x: 268, y: 274, w: 52, h: 114, r: 18, a: 0.85 },
  { x: 344, y: 304, w: 56, h: 120, r: 18, a: 1.0 },
];

const BARS_SMALL_512 = [
  { x: 80, y: 80, w: 78, h: 352, r: 24, a: 1.0 },
  { x: 204, y: 172, w: 78, h: 154, r: 24, a: 1.0 },
  { x: 332, y: 80, w: 84, h: 154, r: 24, a: 1.0 },
  { x: 204, y: 352, w: 78, h: 80, r: 20, a: 0.78 },
  { x: 332, y: 280, w: 84, h: 152, r: 24, a: 1.0 },
];

export function renderKlyxSquarePng(size, opts = {}) {
  const { maskable = false, bgHex = '#0B0F0C', accentHex = '#C4F135' } = opts;
  const rgba = Buffer.alloc(size * size * 4);
  const bg = hexToRgb(bgHex);
  const fg = hexToRgb(accentHex);
  const scale = maskable ? 0.76 : 1.0;
  const pad = 512 * (1 - scale) * 0.5;
  const baseBars = size <= 24 ? BARS_SMALL_512 : BARS_FULL_512;
  const rects = baseBars.map((rc) => ({
    x: pad + rc.x * scale,
    y: pad + rc.y * scale,
    w: rc.w * scale,
    h: rc.h * scale,
    r: rc.r * scale,
    a: rc.a,
  }));

  const aa = 512 / size;
  for (let py = 0; py < size; py++) {
    const vy = ((py + 0.5) / size) * 512;
    for (let px = 0; px < size; px++) {
      const vx = ((px + 0.5) / size) * 512;
      let fgAlpha = 0;
      for (const rc of rects) {
        const d = sdRoundedRect(vx, vy, rc.x, rc.y, rc.w, rc.h, rc.r);
        if (d < aa) {
          const cov = Math.max(0, Math.min(1, 0.5 - d / aa)) * rc.a;
          if (cov > fgAlpha) fgAlpha = cov;
        }
      }
      const idx = (py * size + px) * 4;
      rgba[idx] = Math.round(bg[0] + (fg[0] - bg[0]) * fgAlpha);
      rgba[idx + 1] = Math.round(bg[1] + (fg[1] - bg[1]) * fgAlpha);
      rgba[idx + 2] = Math.round(bg[2] + (fg[2] - bg[2]) * fgAlpha);
      rgba[idx + 3] = 255;
    }
  }
  return encodePng(size, size, rgba);
}

function renderBannerPng(width, height, opts = {}) {
  const { bgHex = '#0B0F0C', accentHex = '#C4F135', markSize = 260 } = opts;
  const rgba = Buffer.alloc(width * height * 4);
  const bg = hexToRgb(bgHex);
  const fg = hexToRgb(accentHex);

  const cx = width * 0.5;
  const cy = height * 0.5;
  const half = markSize * 0.5;
  const scale = markSize / 512;
  const ox = cx - half;
  const oy = cy - half;
  const aa = 1.25 / scale;

  for (let y = 0; y < height; y++) {
    const dyGlow = (y - cy) / (height * 0.55);
    const inMarkY = y >= oy - 4 && y <= oy + markSize + 4;
    for (let x = 0; x < width; x++) {
      const dxGlow = (x - cx) / (width * 0.55);
      const distSq = dxGlow * dxGlow + dyGlow * dyGlow;
      const glow = Math.max(0, 1 - distSq) * 0.08;

      let fgAlpha = 0;
      if (inMarkY && x >= ox - 4 && x <= ox + markSize + 4) {
        const vx = (x - ox) / scale;
        const vy = (y - oy) / scale;
        for (const rc of BARS_FULL_512) {
          const d = sdRoundedRect(vx, vy, rc.x, rc.y, rc.w, rc.h, rc.r);
          if (d < aa) {
            const cov = Math.max(0, Math.min(1, 0.5 - d / aa)) * rc.a;
            if (cov > fgAlpha) fgAlpha = cov;
          }
        }
      }

      const rBg = Math.min(255, Math.round(bg[0] + fg[0] * glow));
      const gBg = Math.min(255, Math.round(bg[1] + fg[1] * glow));
      const bBg = Math.min(255, Math.round(bg[2] + fg[2] * glow));

      const idx = (y * width + x) * 4;
      rgba[idx] = Math.round(rBg + (fg[0] - rBg) * fgAlpha);
      rgba[idx + 1] = Math.round(gBg + (fg[1] - gBg) * fgAlpha);
      rgba[idx + 2] = Math.round(bBg + (fg[2] - bBg) * fgAlpha);
      rgba[idx + 3] = 255;
    }
  }
  return encodePng(width, height, rgba);
}

function buildAndroidVectorXml(fillColor, scaleToAdaptiveSafeZone = false) {
  // Adaptive icon 108dp viewport has 66dp inner safe zone -> map 512 onto [24..84]
  const s = scaleToAdaptiveSafeZone ? 60 / 512 : 24 / 512;
  const o = scaleToAdaptiveSafeZone ? 24 : 0;
  const vp = scaleToAdaptiveSafeZone ? 108 : 24;
  const rectPaths = BARS_FULL_512.map((b) => {
    const x = (o + b.x * s).toFixed(2);
    const y = (o + b.y * s).toFixed(2);
    const x2 = (o + (b.x + b.w) * s).toFixed(2);
    const y2 = (o + (b.y + b.h) * s).toFixed(2);
    return `    <path android:fillColor="${fillColor}" android:pathData="M${x},${y} L${x2},${y} L${x2},${y2} L${x},${y2} Z" />`;
  }).join('\n');

  return `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${vp}dp"
    android:height="${vp}dp"
    android:viewportWidth="${vp}"
    android:viewportHeight="${vp}">
${rectPaths}
</vector>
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
  'public/splash-klyx.png',
  'native/android/res/drawable/ic_stat_takt.xml',
  'native/android/res/drawable/ic_launcher_foreground.xml',
  'native/android/res/drawable/ic_launcher_background.xml',
  'native/android/res/drawable/ic_launcher_monochrome.xml',
];

function main() {
  if (!fs.existsSync(MARK_SVG)) {
    console.error(`[generate-brand] ERROR: Source mark SVG missing at ${MARK_SVG}`);
    process.exit(1);
  }
  const brand = fs.existsSync(BRAND_JSON)
    ? JSON.parse(fs.readFileSync(BRAND_JSON, 'utf8'))
    : { colors: { background: '#0B0F0C', accent: '#C4F135' } };

  const bgHex = brand.colors?.background || '#0B0F0C';
  const accentHex = brand.colors?.accent || '#C4F135';

  // Sync canonical SVG icons
  const svg = fs.readFileSync(MARK_SVG, 'utf8');
  fs.writeFileSync(LOGO_SVG, svg, 'utf8');
  fs.writeFileSync(PUBLIC_ICON_SVG, svg, 'utf8');

  // Rasterize PWA, favicon, apple-touch, and ICO staging icons
  fs.writeFileSync(path.join(ROOT, 'public', 'favicon-16x16.png'), renderKlyxSquarePng(16, { bgHex, accentHex }));
  fs.writeFileSync(path.join(ROOT, 'public', 'favicon-32x32.png'), renderKlyxSquarePng(32, { bgHex, accentHex }));
  fs.writeFileSync(path.join(ROOT, 'public', 'apple-touch-icon.png'), renderKlyxSquarePng(180, { bgHex, accentHex }));
  fs.writeFileSync(path.join(ROOT, 'public', 'pwa-192x192.png'), renderKlyxSquarePng(192, { bgHex, accentHex }));
  fs.writeFileSync(path.join(ROOT, 'public', 'pwa-512x512.png'), renderKlyxSquarePng(512, { bgHex, accentHex }));
  fs.writeFileSync(
    path.join(ROOT, 'public', 'pwa-maskable-512x512.png'),
    renderKlyxSquarePng(512, { maskable: true, bgHex, accentHex })
  );

  // OG 1200x630 & Splash 1080x1920
  fs.writeFileSync(
    path.join(ROOT, 'public', 'og-image.png'),
    renderBannerPng(1200, 630, { bgHex, accentHex, markSize: 280 })
  );
  fs.writeFileSync(
    path.join(ROOT, 'public', 'splash-klyx.png'),
    renderBannerPng(1080, 1920, { bgHex, accentHex, markSize: 320 })
  );

  // Android adaptive icons + pure monochrome #FFFFFF notification small icon
  fs.mkdirSync(ANDROID_DRAWABLE_DIR, { recursive: true });
  fs.writeFileSync(ANDROID_STAT_ICON, buildAndroidVectorXml('#FFFFFF', false), 'utf8');
  fs.writeFileSync(
    path.join(ANDROID_DRAWABLE_DIR, 'ic_launcher_foreground.xml'),
    buildAndroidVectorXml(accentHex, true),
    'utf8'
  );
  fs.writeFileSync(
    path.join(ANDROID_DRAWABLE_DIR, 'ic_launcher_monochrome.xml'),
    buildAndroidVectorXml('#FFFFFF', true),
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

  console.log(`[generate-brand] Generated & verified ${REQUIRED_ASSETS.length} KLYX brand assets.`);
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  main();
}
