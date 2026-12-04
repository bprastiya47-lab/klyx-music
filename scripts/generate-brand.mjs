#!/usr/bin/env node
/**
 * TAKT v5.3 Monochrome Brand Asset Generator & Verifier.
 * Reads public/brand/logo.svg, syncs public/icon.svg, rasterizes crisp
 * anti-aliased monochrome PNGs (#090909 + #FFFFFF monogram) with zero
 * native dependencies, and verifies required PWA/Android icon assets.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const LOGO_SVG = path.join(ROOT, 'public', 'brand', 'logo.svg');
const PUBLIC_ICON_SVG = path.join(ROOT, 'public', 'icon.svg');
const ANDROID_STAT_ICON = path.join(ROOT, 'native', 'android', 'res', 'drawable', 'ic_stat_takt.xml');

// Pure-Node PNG encoder (RGBA 8-bit)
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

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function sdRoundedRect(px, py, x, y, w, h, r) {
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;
  const hx = w * 0.5 - r;
  const hy = h * 0.5 - r;
  const dx = Math.abs(px - cx) - hx;
  const dy = Math.abs(py - cy) - hy;
  const out = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return out + inside - r;
}

function renderMonochromeIcon(size, maskable = false) {
  const rgba = Buffer.alloc(size * size * 4);
  const scale = maskable ? 0.8 : 1.0;
  const pad = (512 * (1 - scale)) * 0.5;
  const rects = [
    { x: 84, y: 96, w: 344, h: 64, r: 18, a: 1.0 },
    { x: 220, y: 192, w: 72, h: 224, r: 18, a: 1.0 },
    { x: 120, y: 204, w: 50, h: 132, r: 14, a: 0.48 },
    { x: 342, y: 204, w: 50, h: 132, r: 14, a: 0.48 },
    { x: 120, y: 366, w: 50, h: 48, r: 14, a: 0.82 },
    { x: 342, y: 366, w: 50, h: 48, r: 14, a: 0.82 },
  ].map((rc) => ({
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
      // Background #090909 (9, 9, 9) -> Foreground #FFFFFF (255, 255, 255)
      const c = Math.round(9 + (255 - 9) * fgAlpha);
      const idx = (py * size + px) * 4;
      rgba[idx] = c;
      rgba[idx + 1] = c;
      rgba[idx + 2] = c;
      rgba[idx + 3] = 255;
    }
  }
  return encodePng(size, size, rgba);
}

const REQUIRED_ASSETS = [
  'public/brand/logo.svg',
  'public/icon.svg',
  'public/pwa-192x192.png',
  'public/pwa-512x512.png',
  'public/pwa-maskable-512x512.png',
  'public/apple-touch-icon.png',
  'native/android/res/drawable/ic_stat_takt.xml',
];

function main() {
  if (!fs.existsSync(LOGO_SVG)) {
    console.error(`[generate-brand] ERROR: Source logo missing at ${LOGO_SVG}`);
    process.exit(1);
  }
  const svg = fs.readFileSync(LOGO_SVG, 'utf8');
  fs.writeFileSync(PUBLIC_ICON_SVG, svg, 'utf8');

  // Rasterize pure monochrome PNG icons
  fs.writeFileSync(path.join(ROOT, 'public', 'pwa-192x192.png'), renderMonochromeIcon(192, false));
  fs.writeFileSync(path.join(ROOT, 'public', 'pwa-512x512.png'), renderMonochromeIcon(512, false));
  fs.writeFileSync(path.join(ROOT, 'public', 'pwa-maskable-512x512.png'), renderMonochromeIcon(512, true));
  fs.writeFileSync(path.join(ROOT, 'public', 'apple-touch-icon.png'), renderMonochromeIcon(180, false));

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

  console.log('[generate-brand] Pure monochrome SVG + PNG icons generated and verified.');
}

main();
