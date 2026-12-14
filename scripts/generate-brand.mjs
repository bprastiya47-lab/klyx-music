#!/usr/bin/env node
/**
 * ReFourX v13 Brand Asset Derivative Generator & Verifier.
 * Single-source pipeline with zero native dependencies — Concept #1: "Sculptural Folded-Ribbon X".
 * Canonical coordinate system: viewBox="0 0 240 240"
 * - Open titanium chevron wings: left (34,34)->(84,120)->(34,206), right (206,34)->(156,120)->(206,206)
 *   with 3D metallic linearGradients (#F4F7F4, #C8D0CA, #6D7771, #2A322D)
 * - Four inner V/triangular cavities framed by sharp electric lime (#C4F135) bevel edges over #0B0F0C
 * - Vertical interlocking central ribbon knot around (120,120) forming a dark central diamond aperture
 * - Syncs public/brand/mark.svg -> public/brand/logo.svg & public/icon.svg
 * - Rasterizes anti-aliased Folded-Ribbon X PNGs (16, 32, 48, 64, 128, 180, 192, 256, 512, maskable-512)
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

// Sculptural Folded-Ribbon X Titanium & Obsidian Palette
const TITANIUM_SPECULAR_HEX = '#F4F7F4';
const TITANIUM_LIGHT_HEX = '#C8D0CA';
const TITANIUM_MID_HEX = '#6D7771';
const TITANIUM_FOLD_HEX = '#2A322D';
const HAIRLINE_HEX = '#1E2721';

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

function lerpRgb(c1, c2, t) {
  const k = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return [
    c1[0] + (c2[0] - c1[0]) * k,
    c1[1] + (c2[1] - c1[1]) * k,
    c1[2] + (c2[2] - c1[2]) * k,
  ];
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

function sdSegment(px, py, ax, ay, bx, by) {
  const ex = bx - ax;
  const ey = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1)));
  return Math.hypot(wx - ex * t, wy - ey * t);
}

function sdRoundedBox(px, py, cx, cy, halfW, halfH, radius) {
  const qx = Math.abs(px - cx) - (halfW - radius);
  const qy = Math.abs(py - cy) - (halfH - radius);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

/**
 * Canonical 240x240 "Sculptural Folded-Ribbon X" Geometry (strictly convex clockwise facets for SDF & SVG).
 * Left chevron outer spine:  (34,34) -> (84,120) -> (34,206)
 * Right chevron outer spine: (206,34) -> (156,120) -> (206,206)
 */
export const RIBBON_FACETS_240 = [
  // Left wing — upper beveled titanium planes
  { pts: [[34, 34], [55, 47], [95, 95], [84, 120]], grad: 'highlight', androidFill: '#F4F7F4' },
  { pts: [[84, 120], [95, 95], [106, 102], [98, 114]], grad: 'highlight', androidFill: '#C8D0CA' },
  { pts: [[34, 34], [90, 34], [84, 47], [55, 47]], grad: 'topCap', androidFill: '#F4F7F4' },
  { pts: [[90, 34], [120, 82], [95, 95], [84, 47]], grad: 'midBrush', androidFill: '#C8D0CA' },
  { pts: [[120, 82], [106, 102], [95, 95]], grad: 'midBrush', androidFill: '#8A948E' },
  // Left wing — lower beveled titanium planes
  { pts: [[84, 120], [95, 145], [55, 193], [34, 206]], grad: 'midBrush', androidFill: '#C8D0CA' },
  { pts: [[84, 120], [98, 126], [106, 138], [95, 145]], grad: 'midBrush', androidFill: '#8A948E' },
  { pts: [[34, 206], [55, 193], [84, 193], [90, 206]], grad: 'shadowFold', androidFill: '#6D7771' },
  { pts: [[84, 193], [95, 145], [120, 158], [90, 206]], grad: 'shadowFold', androidFill: '#6D7771' },
  { pts: [[95, 145], [106, 138], [120, 158]], grad: 'shadowFold', androidFill: '#2A322D' },
  // Left elbow crease
  { pts: [[84, 120], [98, 114], [111, 120]], grad: 'lightFlat', androidFill: '#C8D0CA' },
  { pts: [[84, 120], [111, 120], [98, 126]], grad: 'foldFlat', androidFill: '#2A322D' },

  // Right wing — upper beveled titanium planes
  { pts: [[206, 34], [156, 120], [145, 95], [185, 47]], grad: 'midBrush', androidFill: '#C8D0CA' },
  { pts: [[156, 120], [142, 114], [134, 102], [145, 95]], grad: 'midBrush', androidFill: '#8A948E' },
  { pts: [[206, 34], [185, 47], [156, 47], [150, 34]], grad: 'topCap', androidFill: '#F4F7F4' },
  { pts: [[150, 34], [156, 47], [145, 95], [120, 82]], grad: 'highlight', androidFill: '#F4F7F4' },
  { pts: [[120, 82], [145, 95], [134, 102]], grad: 'highlight', androidFill: '#C8D0CA' },
  // Right wing — lower beveled titanium planes
  { pts: [[156, 120], [206, 206], [185, 193], [145, 145]], grad: 'shadowFold', androidFill: '#6D7771' },
  { pts: [[156, 120], [145, 145], [134, 138], [142, 126]], grad: 'shadowFold', androidFill: '#46504A' },
  { pts: [[206, 206], [150, 206], [156, 193], [185, 193]], grad: 'shadowFold', androidFill: '#2A322D' },
  { pts: [[150, 206], [120, 158], [145, 145], [156, 193]], grad: 'midBrush', androidFill: '#6D7771' },
  { pts: [[120, 158], [134, 138], [145, 145]], grad: 'midBrush', androidFill: '#46504A' },
  // Right elbow crease
  { pts: [[156, 120], [129, 120], [142, 114]], grad: 'lightFlat', androidFill: '#C8D0CA' },
  { pts: [[156, 120], [142, 126], [129, 120]], grad: 'foldFlat', androidFill: '#2A322D' },

  // Interlocking central ribbon knot at (120,120)
  // Under-tucked diagonals
  { pts: [[134, 102], [142, 114], [129, 120], [120, 108]], grad: 'shadowFold', androidFill: '#2A322D' },
  { pts: [[106, 138], [98, 126], [111, 120], [120, 132]], grad: 'shadowFold', androidFill: '#2A322D' },
  // Over-weaving vertical interlocking straps
  { pts: [[98, 114], [120, 82], [120, 108], [111, 120]], grad: 'knotTop', androidFill: '#F4F7F4' },
  { pts: [[120, 82], [134, 102], [120, 108]], grad: 'knotTop', androidFill: '#C8D0CA' },
  { pts: [[142, 126], [120, 158], [120, 132], [129, 120]], grad: 'knotBot', androidFill: '#C8D0CA' },
  { pts: [[120, 158], [106, 138], [120, 132]], grad: 'knotBot', androidFill: '#6D7771' },
];

// Four inner triangular/V cavities (clockwise in Y-down) framed in electric lime (#C4F135)
export const RIBBON_CAVITIES_240 = [
  [[55, 47], [84, 47], [95, 95]],
  [[55, 193], [95, 145], [84, 193]],
  [[185, 47], [145, 95], [156, 47]],
  [[185, 193], [156, 193], [145, 145]],
];

// Small dark central diamond aperture at (120,120)
export const CENTER_DIAMOND_240 = [
  [120, 108],
  [129, 120],
  [120, 132],
  [111, 120],
];

// Interlock obsidian seam lines separating over/under central straps
const INTERLOCK_SEAMS_240 = [
  [[120, 108], [134, 102]],
  [[120, 132], [106, 138]],
];

function scalePoly(poly, scale, pad) {
  return poly.map(([x, y]) => [pad + x * scale, pad + y * scale]);
}

function buildSculpturalInnerMarkup(prefix, bgHex, accentHex, fgHex) {
  return `  <defs>
    <linearGradient id="${prefix}hi" x1="34" y1="34" x2="106" y2="120" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${fgHex}" />
      <stop offset="58%" stop-color="${TITANIUM_LIGHT_HEX}" />
      <stop offset="100%" stop-color="#8E9992" />
    </linearGradient>
    <linearGradient id="${prefix}cap" x1="34" y1="34" x2="206" y2="50" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${fgHex}" />
      <stop offset="50%" stop-color="#D6DDD8" />
      <stop offset="100%" stop-color="#B8C2BC" />
    </linearGradient>
    <linearGradient id="${prefix}mid" x1="84" y1="34" x2="186" y2="196" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${TITANIUM_LIGHT_HEX}" />
      <stop offset="52%" stop-color="#8A948E" />
      <stop offset="100%" stop-color="${TITANIUM_MID_HEX}" />
    </linearGradient>
    <linearGradient id="${prefix}shd" x1="84" y1="120" x2="206" y2="206" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${TITANIUM_MID_HEX}" />
      <stop offset="56%" stop-color="#46504A" />
      <stop offset="100%" stop-color="${TITANIUM_FOLD_HEX}" />
    </linearGradient>
    <linearGradient id="${prefix}kt" x1="98" y1="82" x2="134" y2="120" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${fgHex}" />
      <stop offset="65%" stop-color="${TITANIUM_LIGHT_HEX}" />
      <stop offset="100%" stop-color="#86908A" />
    </linearGradient>
    <linearGradient id="${prefix}kb" x1="106" y1="120" x2="142" y2="158" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${TITANIUM_LIGHT_HEX}" />
      <stop offset="55%" stop-color="${TITANIUM_MID_HEX}" />
      <stop offset="100%" stop-color="${TITANIUM_FOLD_HEX}" />
    </linearGradient>
  </defs>
  <!-- Left Chevron Wing: (34,34) -> (84,120) -> (34,206) -->
  <g data-ribbon-part="left-wing">
    <polygon points="34,34 55,47 95,95 106,102 98,114 84,120" fill="url(#${prefix}hi)" />
    <polygon points="34,34 90,34 84,47 55,47" fill="url(#${prefix}cap)" />
    <polygon points="90,34 120,82 106,102 95,95 84,47" fill="url(#${prefix}mid)" />
    <polygon points="84,120 98,126 106,138 95,145 55,193 34,206" fill="url(#${prefix}mid)" />
    <polygon points="34,206 55,193 84,193 90,206" fill="url(#${prefix}shd)" />
    <polygon points="84,193 95,145 106,138 120,158 90,206" fill="url(#${prefix}shd)" />
    <polygon points="84,120 98,114 111,120" fill="${TITANIUM_LIGHT_HEX}" />
    <polygon points="84,120 111,120 98,126" fill="${TITANIUM_FOLD_HEX}" />
    <polygon points="55,47 84,47 95,95" fill="${bgHex}" />
    <path d="M 55 47 L 95 95 L 84 47 Z" stroke="${accentHex}" stroke-width="3.2" stroke-linejoin="miter" />
    <polygon points="55,193 95,145 84,193" fill="${bgHex}" />
    <path d="M 55 193 L 95 145 L 84 193 Z" stroke="${accentHex}" stroke-width="3.2" stroke-linejoin="miter" />
    <path d="M 34 34 L 90 34 M 34 34 L 84 120" stroke="${fgHex}" stroke-width="1.2" opacity="0.65" />
  </g>
  <!-- Right Chevron Wing: (206,34) -> (156,120) -> (206,206) -->
  <g data-ribbon-part="right-wing">
    <polygon points="206,34 156,120 142,114 134,102 145,95 185,47" fill="url(#${prefix}mid)" />
    <polygon points="206,34 185,47 156,47 150,34" fill="url(#${prefix}cap)" />
    <polygon points="150,34 156,47 145,95 134,102 120,82" fill="url(#${prefix}hi)" />
    <polygon points="156,120 206,206 185,193 145,145 134,138 142,126" fill="url(#${prefix}shd)" />
    <polygon points="206,206 150,206 156,193 185,193" fill="url(#${prefix}shd)" />
    <polygon points="150,206 120,158 134,138 145,145 156,193" fill="url(#${prefix}mid)" />
    <polygon points="156,120 129,120 142,114" fill="${TITANIUM_LIGHT_HEX}" />
    <polygon points="156,120 142,126 129,120" fill="${TITANIUM_FOLD_HEX}" />
    <polygon points="185,47 145,95 156,47" fill="${bgHex}" />
    <path d="M 185 47 L 145 95 L 156 47 Z" stroke="${accentHex}" stroke-width="3.2" stroke-linejoin="miter" />
    <polygon points="185,193 156,193 145,145" fill="${bgHex}" />
    <path d="M 185 193 L 145 145 L 156 193 Z" stroke="${accentHex}" stroke-width="3.2" stroke-linejoin="miter" />
    <path d="M 150 34 L 206 34 M 150 34 L 120 82" stroke="${fgHex}" stroke-width="1.2" opacity="0.55" />
  </g>
  <!-- Interlocking Central Ribbon Knot at (120,120) -->
  <g data-ribbon-part="center-knot">
    <polygon points="134,102 142,114 129,120 120,108" fill="url(#${prefix}shd)" />
    <polygon points="106,138 98,126 111,120 120,132" fill="url(#${prefix}shd)" />
    <polygon points="98,114 106,102 120,82 134,102 120,108 111,120" fill="url(#${prefix}kt)" />
    <polygon points="142,126 134,138 120,158 106,138 120,132 129,120" fill="url(#${prefix}kb)" />
    <path d="M 120 108 L 134 102 M 120 132 L 106 138" stroke="${bgHex}" stroke-width="2.4" />
    <polygon points="120,108 129,120 120,132 111,120" fill="${bgHex}" stroke="${TITANIUM_FOLD_HEX}" stroke-width="1.2" />
  </g>`;
}

export function buildBrandSvgSuite(bgHex, accentHex, fgHex) {
  const innerMark = buildSculpturalInnerMarkup('rfx-', bgHex, accentHex, fgHex);

  // 1. Canonical 240x240 Sculptural Folded-Ribbon X App Mark
  const markSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" fill="none" role="img" aria-label="ReFourX" data-brand-concept="sculptural-folded-ribbon-x">
  <rect width="240" height="240" rx="56" fill="${bgHex}" />
  <rect x="3" y="3" width="234" height="234" rx="53" stroke="${HAIRLINE_HEX}" stroke-width="2.5" />
${innerMark}
</svg>
`;

  // 2. Monochrome hollow folded-ribbon X silhouette (viewBox="0 0 240 240")
  const markMonoSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" fill="none" role="img" aria-label="ReFourX" data-brand-concept="sculptural-folded-ribbon-x">
  <path fill-rule="evenodd" clip-rule="evenodd" d="M 34 34 L 90 34 L 120 82 L 150 34 L 206 34 L 156 120 L 206 206 L 150 206 L 120 158 L 90 206 L 34 206 L 84 120 Z M 55 47 L 84 47 L 95 95 Z M 185 47 L 145 95 L 156 47 Z M 55 193 L 95 145 L 84 193 Z M 185 193 L 156 193 L 145 145 Z M 120 108 L 129 120 L 120 132 L 111 120 Z" fill="currentColor" />
</svg>
`;

  // 3. 16x16 Micro-Favicon Mark — simplified crisp hollow folded-ribbon X with bolder lime inner bevels
  const mark16Svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="16" height="16" fill="none" role="img" aria-label="ReFourX" data-brand-concept="sculptural-folded-ribbon-x">
  <rect width="240" height="240" rx="56" fill="${bgHex}" />
  <path fill-rule="evenodd" clip-rule="evenodd" d="M 34 34 L 90 34 L 120 82 L 150 34 L 206 34 L 156 120 L 206 206 L 150 206 L 120 158 L 90 206 L 34 206 L 84 120 Z M 55 48 L 83 48 L 95 96 Z M 185 48 L 145 96 L 157 48 Z M 55 192 L 95 144 L 83 192 Z M 185 192 L 157 192 L 145 144 Z M 120 107 L 130 120 L 120 133 L 110 120 Z" fill="${fgHex}" />
  <g stroke="${accentHex}" stroke-width="7" stroke-linejoin="miter" fill="none">
    <path d="M 55 48 L 95 96 L 83 48" />
    <path d="M 185 48 L 145 96 L 157 48" />
    <path d="M 55 192 L 95 144 L 83 192" />
    <path d="M 185 192 L 145 144 L 157 192" />
  </g>
</svg>
`;

  // 4. Unified Geometric Grotesque Wordmark: intact "ReFourX" (-0.03em tracking, #F4F7F4)
  const wordmarkSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 184 48" fill="none" role="img" aria-label="ReFourX" data-brand-concept="sculptural-folded-ribbon-x">
  <text x="4" y="36" fill="${fgHex}" font-family="Outfit, Plus Jakarta Sans, system-ui, sans-serif" font-size="38" font-weight="700" letter-spacing="-0.03em">ReFourX</text>
</svg>
`;

  // 5. Horizontal Brand Lockup: Sculptural Folded-Ribbon X emblem (left) + intact "ReFourX" wordmark (right)
  const innerLockup = buildSculpturalInnerMarkup('rfxl-', bgHex, accentHex, fgHex);
  const lockupSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 264 64" fill="none" role="img" aria-label="ReFourX" data-brand-concept="sculptural-folded-ribbon-x">
  <g transform="translate(6, 6) scale(0.216667)">
    <rect width="240" height="240" rx="56" fill="${bgHex}" />
    <rect x="3" y="3" width="234" height="234" rx="53" stroke="${HAIRLINE_HEX}" stroke-width="2.5" />
${innerLockup}
  </g>
  <text x="72" y="44" fill="${fgHex}" font-family="Outfit, Plus Jakarta Sans, system-ui, sans-serif" font-size="36" font-weight="700" letter-spacing="-0.03em">ReFourX</text>
</svg>
`;

  return { markSvg, markMonoSvg, mark16Svg, wordmarkSvg, lockupSvg };
}

function sampleGradientRgb(gradName, vx, vy, palette) {
  const { white, tiLight, tiMid, tiFold } = palette;
  switch (gradName) {
    case 'highlight': {
      const t = ((vx - 34) * 72 + (vy - 34) * 86) / (72 * 72 + 86 * 86);
      return lerpRgb(white, tiLight, t);
    }
    case 'topCap': {
      const t = (vx - 34) / 172;
      return lerpRgb(white, tiLight, t * 0.75);
    }
    case 'midBrush': {
      const t = ((vx - 84) * 102 + (vy - 34) * 162) / (102 * 102 + 162 * 162);
      return lerpRgb(tiLight, tiMid, t);
    }
    case 'shadowFold': {
      const t = ((vx - 84) * 122 + (vy - 120) * 86) / (122 * 122 + 86 * 86);
      return lerpRgb(tiMid, tiFold, t);
    }
    case 'knotTop': {
      const t = ((vx - 98) * 36 + (vy - 82) * 38) / (36 * 36 + 38 * 38);
      return lerpRgb(white, tiLight, t);
    }
    case 'knotBot': {
      const t = ((vx - 106) * 36 + (vy - 120) * 38) / (36 * 36 + 38 * 38);
      return lerpRgb(tiLight, tiFold, t);
    }
    case 'lightFlat':
      return tiLight;
    case 'foldFlat':
      return tiFold;
    default:
      return tiLight;
  }
}

function compositeFoldedRibbonPixel(vx, vy, opts) {
  const { bg, hairline, lime, palette, scale, aa, showDetail } = opts;

  let r = bg[0];
  let g = bg[1];
  let b = bg[2];

  // Subtle machined obsidian tile border on larger square icons
  if (showDetail) {
    const outerRingD = Math.abs(sdRoundedBox(vx, vy, 120, 120, 114 * scale, 114 * scale, 52 * scale)) - 1.25 * scale;
    const covRing = Math.max(0, Math.min(1, 0.5 - outerRingD / aa));
    if (covRing > 0) {
      r += (hairline[0] - r) * covRing;
      g += (hairline[1] - g) * covRing;
      b += (hairline[2] - b) * covRing;
    }
  }

  // 1. Metallic beveled titanium ribbon facets + interlocking central knot
  for (let i = 0; i < opts.facets.length; i++) {
    const f = opts.facets[i];
    const d = sdConvexPolygon(vx, vy, f.pts);
    const cov = Math.max(0, Math.min(1, 0.5 - d / aa));
    if (cov > 0) {
      const col = sampleGradientRgb(f.grad, (vx - opts.pad) / scale, (vy - opts.pad) / scale, palette);
      r += (col[0] - r) * cov;
      g += (col[1] - g) * cov;
      b += (col[2] - b) * cov;
    }
  }

  // 2. Interlock obsidian fold seams
  const seamHalfW = 1.2 * scale;
  for (let i = 0; i < opts.seams.length; i++) {
    const [[ax, ay], [bx, by]] = opts.seams[i];
    const d = sdSegment(vx, vy, ax, ay, bx, by) - seamHalfW;
    const cov = Math.max(0, Math.min(1, 0.5 - d / aa));
    if (cov > 0) {
      r += (bg[0] - r) * cov;
      g += (bg[1] - g) * cov;
      b += (bg[2] - b) * cov;
    }
  }

  // 3. Central obsidian diamond aperture at (120,120)
  const dDiamond = sdConvexPolygon(vx, vy, opts.diamond);
  const covDiamond = Math.max(0, Math.min(1, 0.5 - dDiamond / aa));
  if (covDiamond > 0) {
    r += (bg[0] - r) * covDiamond;
    g += (bg[1] - g) * covDiamond;
    b += (bg[2] - b) * covDiamond;
  }

  // 4. Four hollow obsidian V-cavities framed by crisp electric lime (#C4F135) inner bevels
  const bevelHalfW = Math.max(1.55 * scale, aa * 0.65);
  for (let i = 0; i < opts.cavities.length; i++) {
    const cav = opts.cavities[i];
    const dCav = sdConvexPolygon(vx, vy, cav);
    const covCav = Math.max(0, Math.min(1, 0.5 - dCav / aa));
    if (covCav > 0) {
      r += (bg[0] - r) * covCav;
      g += (bg[1] - g) * covCav;
      b += (bg[2] - b) * covCav;
    }
    const dEdge = Math.abs(dCav) - bevelHalfW;
    const covLime = Math.max(0, Math.min(1, 0.5 - dEdge / aa));
    if (covLime > 0) {
      r += (lime[0] - r) * covLime;
      g += (lime[1] - g) * covLime;
      b += (lime[2] - b) * covLime;
    }
  }

  return [Math.round(r), Math.round(g), Math.round(b)];
}

function buildRasterShapeOpts({ bgHex, accentHex, fgHex, scale, pad, aa, showDetail }) {
  const bg = hexToRgb(bgHex);
  const hairline = hexToRgb(HAIRLINE_HEX);
  const lime = hexToRgb(accentHex);
  const palette = {
    white: hexToRgb(fgHex || TITANIUM_SPECULAR_HEX),
    tiLight: hexToRgb(TITANIUM_LIGHT_HEX),
    tiMid: hexToRgb(TITANIUM_MID_HEX),
    tiFold: hexToRgb(TITANIUM_FOLD_HEX),
  };

  return {
    bg,
    hairline,
    lime,
    palette,
    scale,
    pad,
    aa,
    showDetail,
    facets: RIBBON_FACETS_240.map((f) => ({
      grad: f.grad,
      pts: scalePoly(f.pts, scale, pad),
    })),
    cavities: RIBBON_CAVITIES_240.map((c) => scalePoly(c, scale, pad)),
    diamond: scalePoly(CENTER_DIAMOND_240, scale, pad),
    seams: INTERLOCK_SEAMS_240.map((s) => scalePoly(s, scale, pad)),
  };
}

export function renderReFourXSquarePng(size, opts = {}) {
  const { maskable = false, bgHex = '#0B0F0C', accentHex = '#C4F135', fgHex = '#F4F7F4' } = opts;
  const rgba = Buffer.alloc(size * size * 4);
  const scale = maskable ? 0.72 : 0.94;
  const pad = 240 * (1 - scale) * 0.5;
  const aa = Math.max(0.65, (240 / size) * 1.15);

  const shapeOpts = buildRasterShapeOpts({
    bgHex,
    accentHex,
    fgHex,
    scale,
    pad,
    aa,
    showDetail: size >= 48 && !maskable,
  });

  for (let py = 0; py < size; py++) {
    const vy = ((py + 0.5) / size) * 240;
    for (let px = 0; px < size; px++) {
      const vx = ((px + 0.5) / size) * 240;
      const [r, g, b] = compositeFoldedRibbonPixel(vx, vy, shapeOpts);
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

  const cx = width * 0.5;
  const cy = height * 0.46;
  const half = markSize * 0.5;
  const scale = markSize / 240;
  const ox = cx - half;
  const oy = cy - half;
  const aa = 1.2 / scale;

  const shapeOpts = buildRasterShapeOpts({
    bgHex,
    accentHex,
    fgHex,
    scale: 1,
    pad: 0,
    aa,
    showDetail: false,
  });

  for (let y = 0; y < height; y++) {
    const inMarkY = y >= oy - 6 && y <= oy + markSize + 6;
    for (let x = 0; x < width; x++) {
      let r = bg[0];
      let g = bg[1];
      let b = bg[2];

      if (inMarkY && x >= ox - 6 && x <= ox + markSize + 6) {
        const vx = (x - ox) / scale;
        const vy = (y - oy) / scale;
        [r, g, b] = compositeFoldedRibbonPixel(vx, vy, shapeOpts);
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

function buildAndroidVectorXml({ monochrome = false, scaleToAdaptiveSafeZone = false, accentHex = '#C4F135', bgHex = '#0B0F0C' }) {
  const s = scaleToAdaptiveSafeZone ? 66 / 240 : 24 / 240;
  const o = scaleToAdaptiveSafeZone ? 21 : 0;
  const vp = scaleToAdaptiveSafeZone ? 108 : 24;

  if (monochrome) {
    // Pure white #FFFFFF hollow folded-ribbon X built from non-overlapping ribbon wall polygons
    // (leaves the 4 V-cavities & central diamond naturally hollow on all Android API levels!)
    const monoPaths = RIBBON_FACETS_240.map(
      (f) => `    <path android:fillColor="#FFFFFF" android:pathData="${polyToPathData(f.pts, s, o)}" />`
    ).join('\n');
    return `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${vp}dp"
    android:height="${vp}dp"
    android:viewportWidth="${vp}"
    android:viewportHeight="${vp}">
${monoPaths}
</vector>
`;
  }

  const facetPaths = RIBBON_FACETS_240.map(
    (f) =>
      `    <path android:fillColor="${f.androidFill}" android:pathData="${polyToPathData(f.pts, s, o)}" />`
  ).join('\n');

  const limeStrokeW = (3.2 * s).toFixed(2);
  const cavityPaths = RIBBON_CAVITIES_240.map(
    (c) =>
      `    <path android:fillColor="${bgHex}" android:strokeColor="${accentHex}" android:strokeWidth="${limeStrokeW}" android:strokeLineJoin="miter" android:pathData="${polyToPathData(c, s, o)}" />`
  ).join('\n');

  const diamondPath = polyToPathData(CENTER_DIAMOND_240, s, o);

  return `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${vp}dp"
    android:height="${vp}dp"
    android:viewportWidth="${vp}"
    android:viewportHeight="${vp}">
${facetPaths}
${cavityPaths}
    <path android:fillColor="${bgHex}" android:pathData="${diamondPath}" />
</vector>
`;
}

const ANDROID_MIPMAP_SPECS = [
  { bucket: 'mipmap-mdpi', size: 48 },
  { bucket: 'mipmap-hdpi', size: 72 },
  { bucket: 'mipmap-xhdpi', size: 96 },
  { bucket: 'mipmap-xxhdpi', size: 144 },
  { bucket: 'mipmap-xxxhdpi', size: 192 },
];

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
  'native/android/res/mipmap-mdpi/ic_launcher.png',
  'native/android/res/mipmap-hdpi/ic_launcher.png',
  'native/android/res/mipmap-xhdpi/ic_launcher.png',
  'native/android/res/mipmap-xxhdpi/ic_launcher.png',
  'native/android/res/mipmap-xxxhdpi/ic_launcher.png',
];

function main() {
  const brand = fs.existsSync(BRAND_JSON)
    ? JSON.parse(fs.readFileSync(BRAND_JSON, 'utf8'))
    : { colors: { background: '#0B0F0C', accent: '#C4F135', foreground: '#F4F7F4' } };

  const bgHex = brand.colors?.background || '#0B0F0C';
  const accentHex = brand.colors?.accent || '#C4F135';
  const fgHex = brand.colors?.foreground || '#F4F7F4';

  // Emit canonical 240x240 ReFourX "Sculptural Folded-Ribbon X" SVG suite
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
  const splashBuf = renderBannerPng(1080, 1920, { bgHex, accentHex, fgHex, markSize: 340 });
  fs.writeFileSync(path.join(ROOT, 'public', 'splash-refourx.png'), splashBuf);

  // Android adaptive icons + pure monochrome #FFFFFF notification small icon
  fs.mkdirSync(ANDROID_DRAWABLE_DIR, { recursive: true });
  fs.writeFileSync(
    ANDROID_STAT_ICON,
    buildAndroidVectorXml({ monochrome: true, scaleToAdaptiveSafeZone: false }),
    'utf8'
  );
  fs.writeFileSync(
    path.join(ANDROID_DRAWABLE_DIR, 'ic_launcher_foreground.xml'),
    buildAndroidVectorXml({ monochrome: false, scaleToAdaptiveSafeZone: true, accentHex, bgHex }),
    'utf8'
  );
  fs.writeFileSync(
    path.join(ANDROID_DRAWABLE_DIR, 'ic_launcher_monochrome.xml'),
    buildAndroidVectorXml({ monochrome: true, scaleToAdaptiveSafeZone: true }),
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

  // Android rasterized legacy & MIUI/Recents mipmap launcher icons across all 5 DPI buckets
  for (const spec of ANDROID_MIPMAP_SPECS) {
    const dir = path.join(ROOT, 'native', 'android', 'res', spec.bucket);
    fs.mkdirSync(dir, { recursive: true });
    const pngBuf = renderReFourXSquarePng(spec.size, { bgHex, accentHex, fgHex });
    fs.writeFileSync(path.join(dir, 'ic_launcher.png'), pngBuf);
    fs.writeFileSync(path.join(dir, 'ic_launcher_round.png'), pngBuf);
  }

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

  console.log(
    `[generate-brand] Generated & verified ${REQUIRED_ASSETS.length} ReFourX Sculptural Folded-Ribbon X (240x240) brand assets.`
  );
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  main();
}
