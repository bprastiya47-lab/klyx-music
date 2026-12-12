/**
 * WCAG 2.1 contrast ratio, saturation clamping & editorial album-accent utilities
 * for both Obsidian Dark (#0B0F0C) and Light Editorial Matte (#F6F5F2) themes.
 */

export function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-f]{6}$/i.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`.toUpperCase();
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) * 0.5;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = ((h % 1) + 1) % 1;
  const sn = Math.max(0, Math.min(1, s));
  const ln = Math.max(0, Math.min(1, l));
  if (sn === 0) {
    const v = Math.round(ln * 255);
    return [v, v, v];
  }
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [
    Math.round(hue2rgb(hn + 1 / 3) * 255),
    Math.round(hue2rgb(hn) * 255),
    Math.round(hue2rgb(hn - 1 / 3) * 255),
  ];
}

export function relativeLuminance(hex: string): number {
  const rgb = parseHexRgb(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

/**
 * Clamps HSL saturation of an accent color so dynamic album-art hues stay calm,
 * muted, and editorial without harsh neon oversaturation.
 */
export function clampAccentSaturation(hex: string, maxSaturation = 0.52): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return hex;
  const [h, s, l] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
  const clampedS = Math.min(s, Math.max(0, Math.min(1, maxSaturation)));
  const [r, g, b] = hslToRgb(h, clampedS, l);
  return rgbToHex(r, g, b);
}

/**
 * Derives a single muted, saturation-clamped editorial accent color from an album cover hue
 * and iteratively tunes lightness to guarantee WCAG AA contrast (>= minRatio, default 4.5:1)
 * against the target background (works for both Obsidian Dark and Light Editorial Matte).
 */
export function deriveMutedAlbumAccent(
  rawHex: string,
  backgroundHex: string,
  opts?: {
    fallbackHex?: string;
    minRatio?: number;
    maxSaturation?: number;
  }
): string {
  const minRatio = opts?.minRatio ?? 4.5;
  const maxSaturation = opts?.maxSaturation ?? 0.5;
  const bgLum = relativeLuminance(backgroundHex);
  const isLightBg = bgLum >= 0.45;
  const fallbackHex = opts?.fallbackHex ?? (isLightBg ? '#3F6212' : '#C4F135');

  const rgb = parseHexRgb(rawHex);
  if (!rgb) return fallbackHex;

  const [h, rawS, rawL] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
  const s = Math.min(rawS, maxSaturation);
  // Start near an editorial sweet spot for the active polarity
  let l = isLightBg ? Math.min(rawL, 0.38) : Math.max(rawL, 0.58);

  for (let step = 0; step < 18; step++) {
    const [r, g, b] = hslToRgb(h, s, l);
    const candidate = rgbToHex(r, g, b);
    if (contrastRatio(candidate, backgroundHex) >= minRatio) {
      return candidate;
    }
    l = isLightBg ? Math.max(0.12, l - 0.03) : Math.min(0.88, l + 0.03);
  }

  return ensureAccessibleColor(
    rgbToHex(...hslToRgb(h, s, isLightBg ? 0.16 : 0.84)),
    backgroundHex,
    fallbackHex,
    minRatio
  );
}

/**
 * Guarantees >= minRatio (default 4.5:1) contrast between foreground and background.
 * Falls back to `fallbackHex` if `candidateHex` fails contrast.
 */
export function ensureAccessibleColor(
  candidateHex: string,
  backgroundHex: string,
  fallbackHex = '#FFFFFF',
  minRatio = 4.5
): string {
  if (contrastRatio(candidateHex, backgroundHex) >= minRatio) {
    return candidateHex;
  }
  return fallbackHex;
}
