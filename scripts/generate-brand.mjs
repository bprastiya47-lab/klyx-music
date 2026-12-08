#!/usr/bin/env node
/**
 * ReFourX v10 Brand Asset Derivative Generator & Verifier.
 * Single-source pipeline with zero native dependencies:
 * - Emits crisp minimal geometric X mark & ReFourX SVG suite (no blurry neon glow)
 * - Syncs public/brand/mark.svg -> public/brand/logo.svg & public/icon.svg
 * - Rasterizes anti-aliased minimal geometric X PNGs on matte obsidian (#0B0F0C)
 *   (16, 32, 48, 64, 128, 180, 192, 256, 512, maskable-512)
 * - Generates OG 1200x630 (public/og-image.png) and Splash 1080x1920 (public/splash-refourx.png & public/splash-klyx.png)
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
 * Signed distance to a convex polygon (for razor-sharp anti-aliased diagonal strokes of the X mark).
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
    // Cross product check (clockwise in screen coords Y-down)
    if (ex * wy - ey * wx < 0) inside = false;
  }
  return inside ? -d : d;
}

// Canonical 512x512 Minimal Geometric X Polygons (clockwise in Y-down coordinates):
// Secondary stroke (bottom-left -> top-right): crisp white #F4F7F4, split subtly around center seam
// Primary stroke (top-left -> bottom-right): crisp electric lime #C4F135 cutting clean across
const X_STROKE_WHITE_LOWER_512 = [
  [104, 408],
  [216, 296],
  [260, 340],
  [188, 408],
];
const X_STROKE_WHITE_UPPER_512 = [
  [296, 216],
  [324, 104],
  [408, 104],
  [296, 216],
];
// Full clean geometric X beams (crisp chamfered architectural diagonals)
const X_BEAM_BACK_512 = [
  [104, 408],
  [324, 104],
  [408, 104],
  [188, 408],
];
const X_BEAM_FRONT_512 = [
  [104, 104],
  [188, 104],
  [408, 408],
  [324, 408],
];
// Thin matte obsidian cut framing the electric lime beam where it crosses the white beam
const X_SEAM_CUT_512 = [
  [90, 104],
  [202, 104],
  [422, 408],
  [310, 408],
];

function scalePoly(poly, scale, pad) {
  return poly.map(([x, y]) => [pad + x * scale, pad + y * scale]);
}

function buildBrandSvgSuite(bgHex, accentHex, fgHex) {
  const markSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none" role="img" aria-label="ReFourX">
  <rect width="512" height="512" rx="112" fill="${bgHex}" />
  <!-- Secondary crossing diagonal (bottom-left to top-right) in crisp off-white -->
  <polygon points="104,408 324,104 408,104 188,408" fill="${fgHex}" />
  <!-- Architectural seam separation -->
  <polygon points="94,104 198,104 418,408 314,408" fill="${bgHex}" />
  <!-- Primary diagonal (top-left to bottom-right) in crisp electric lime -->
  <polygon points="104,104 188,104 408,408 324,408" fill="${accentHex}" />
</svg>
`;

  const markMonoSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none" role="img" aria-label="ReFourX">
  <polygon points="104,408 324,104 408,104 188,408" fill="currentColor" fill-opacity="0.72" />
  <polygon points="104,104 188,104 408,408 324,408" fill="currentColor" />
</svg>
`;

  const mark16Svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" role="img" aria-label="ReFourX">
  <rect width="16" height="16" rx="3.5" fill="${bgHex}" />
  <polygon points="3,13 10.1,3 13,3 5.9,13" fill="${fgHex}" />
  <polygon points="3,3 5.9,3 13,13 10.1,13" fill="${accentHex}" />
</svg>
`;

  const wordmarkSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 264 48" fill="none" role="img" aria-label="ReFourX">
  <text x="4" y="36" fill="${fgHex}" font-family="Outfit, Plus Jakarta Sans, system-ui, sans-serif" font-size="36" font-weight="700" letter-spacing="-0.035em">ReFour</text>
  <polygon points="196,40 227,8 239,8 208,40" fill="${fgHex}" />
  <polygon points="196,8 208,8 239,40 227,40" fill="${accentHex}" />
</svg>
`;

  const lockupSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 324 64" fill="none" role="img" aria-label="ReFourX">
  <g transform="translate(6, 6) scale(0.1015625)">
    <rect width="512" height="512" rx="112" fill="${bgHex}" />
    <polygon points="104,408 324,104 408,104 188,408" fill="${fgHex}" />
    <polygon points="94,104 198,104 418,408 314,408" fill="${bgHex}" />
    <polygon points="104,104 188,104 408,408 324,408" fill="${accentHex}" />
  </g>
  <g transform="translate(72, 8)">
    <text x="0" y="36" fill="${fgHex}" font-family="Outfit, Plus Jakarta Sans, system-ui, sans-serif" font-size="36" font-weight="700" letter-spacing="-0.035em">ReFour</text>
    <polygon points="194,40 225,8 237,8 206,40" fill="${fgHex}" />
    <polygon points="194,8 206,8 237,40 225,40" fill="${accentHex}" />
  </g>
</svg>
`;

  return { markSvg, markMonoSvg, mark16Svg, wordmarkSvg, lockupSvg };
}

export function renderReFourXSquarePng(size, opts = {}) {
  const { maskable = false, bgHex = '#0B0F0C', accentHex = '#C4F135', fgHex = '#F4F7F4' } = opts;
  const rgba = Buffer.alloc(size * size * 4);
  const bg = hexToRgb(bgHex);
  const lime = hexToRgb(accentHex);
  const white = hexToRgb(fgHex);
  const scale = maskable ? 0.74 : 0.92;
  const pad = 512 * (1 - scale) * 0.5;
  const backPoly = scalePoly(X_BEAM_BACK_512, scale, pad);
  const seamPoly = scalePoly(X_SEAM_CUT_512, scale, pad);
  const frontPoly = scalePoly(X_BEAM_FRONT_512, scale, pad);

  const aa = Math.max(1.2, (512 / size) * 1.15);

  for (let py = 0; py < size; py++) {
    const vy = ((py + 0.5) / size) * 512;
    for (let px = 0; px < size; px++) {
      const vx = ((px + 0.5) / size) * 512;

      const dBack = sdConvexPolygon(vx, vy, backPoly);
      const covBack = Math.max(0, Math.min(1, 0.5 - dBack / aa));

      const dSeam = sdConvexPolygon(vx, vy, seamPoly);
      const covSeam = size >= 32 ? Math.max(0, Math.min(1, 0.5 - dSeam / aa)) : 0;

      const dFront = sdConvexPolygon(vx, vy, frontPoly);
      const covFront = Math.max(0, Math.min(1, 0.5 - dFront / aa));

      // Composite: matte obsidian -> crisp white back stroke -> obsidian seam -> crisp lime front stroke
      let r = bg[0] + (white[0] - bg[0]) * covBack;
      let g = bg[1] + (white[1] - bg[1]) * covBack;
      let b = bg[2] + (white[2] - bg[2]) * covBack;

      if (covSeam > 0) {
        r = r + (bg[0] - r) * covSeam;
        g = g + (bg[1] - g) * covSeam;
        b = b + (bg[2] - b) * covSeam;
      }

      if (covFront > 0) {
        r = r + (lime[0] - r) * covFront;
        g = g + (lime[1] - g) * covFront;
        b = b + (lime[2] - b) * covFront;
      }

      const idx = (py * size + px) * 4;
      rgba[idx] = Math.round(r);
      rgba[idx + 1] = Math.round(g);
      rgba[idx + 2] = Math.round(b);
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
  const lime = hexToRgb(accentHex);
  const white = hexToRgb(fgHex);

  const cx = width * 0.5;
  const cy = height * 0.5;
  const half = markSize * 0.5;
  const scale = markSize / 512;
  const ox = cx - half;
  const oy = cy - half;
  const aa = 1.25 / scale;

  for (let y = 0; y < height; y++) {
    const inMarkY = y >= oy - 4 && y <= oy + markSize + 4;
    for (let x = 0; x < width; x++) {
      // Crisp matte obsidian field (zero blurry neon glow)
      let r = bg[0];
      let g = bg[1];
      let b = bg[2];

      if (inMarkY && x >= ox - 4 && x <= ox + markSize + 4) {
        const vx = (x - ox) / scale;
        const vy = (y - oy) / scale;

        const dBack = sdConvexPolygon(vx, vy, X_BEAM_BACK_512);
        const covBack = Math.max(0, Math.min(1, 0.5 - dBack / aa));

        const dSeam = sdConvexPolygon(vx, vy, X_SEAM_CUT_512);
        const covSeam = Math.max(0, Math.min(1, 0.5 - dSeam / aa));

        const dFront = sdConvexPolygon(vx, vy, X_BEAM_FRONT_512);
        const covFront = Math.max(0, Math.min(1, 0.5 - dFront / aa));

        r = r + (white[0] - r) * covBack;
        g = g + (white[1] - g) * covBack;
        b = b + (white[2] - b) * covBack;

        if (covSeam > 0) {
          r = r + (bg[0] - r) * covSeam;
          g = g + (bg[1] - g) * covSeam;
          b = b + (bg[2] - b) * covSeam;
        }
        if (covFront > 0) {
          r = r + (lime[0] - r) * covFront;
          g = g + (lime[1] - g) * covFront;
          b = b + (lime[2] - b) * covFront;
        }
      }

      const idx = (y * width + x) * 4;
      rgba[idx] = Math.round(r);
      rgba[idx + 1] = Math.round(g);
      rgba[idx + 2] = Math.round(b);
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

function buildAndroidVectorXml(primaryFillColor, secondaryFillColor, scaleToAdaptiveSafeZone = false) {
  const s = scaleToAdaptiveSafeZone ? 60 / 512 : 24 / 512;
  const o = scaleToAdaptiveSafeZone ? 24 : 0;
  const vp = scaleToAdaptiveSafeZone ? 108 : 24;
  const backPath = polyToPathData(X_BEAM_BACK_512, s, o);
  const frontPath = polyToPathData(X_BEAM_FRONT_512, s, o);

  return `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${vp}dp"
    android:height="${vp}dp"
    android:viewportWidth="${vp}"
    android:viewportHeight="${vp}">
    <path android:fillColor="${secondaryFillColor}" android:pathData="${backPath}" />
    <path android:fillColor="${primaryFillColor}" android:pathData="${frontPath}" />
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
  'public/splash-refourx.png',
  'public/splash-klyx.png',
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

  // Emit canonical ReFourX SVG suite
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
  fs.writeFileSync(path.join(ROOT, 'public', 'splash-klyx.png'), splashBuf);

  // Android adaptive icons + pure monochrome #FFFFFF notification small icon
  fs.mkdirSync(ANDROID_DRAWABLE_DIR, { recursive: true });
  fs.writeFileSync(ANDROID_STAT_ICON, buildAndroidVectorXml('#FFFFFF', '#FFFFFF', false), 'utf8');
  fs.writeFileSync(
    path.join(ANDROID_DRAWABLE_DIR, 'ic_launcher_foreground.xml'),
    buildAndroidVectorXml(accentHex, fgHex, true),
    'utf8'
  );
  fs.writeFileSync(
    path.join(ANDROID_DRAWABLE_DIR, 'ic_launcher_monochrome.xml'),
    buildAndroidVectorXml('#FFFFFF', '#FFFFFF', true),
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

  console.log(`[generate-brand] Generated & verified ${REQUIRED_ASSETS.length} ReFourX brand assets.`);
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  main();
}
