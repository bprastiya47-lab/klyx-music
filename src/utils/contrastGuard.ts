/**
 * WCAG 2.1 contrast ratio utilities for dynamic album-art tinting & theme verification.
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
