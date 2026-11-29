import type { SyncedLyricLine } from '../types/music';

export function getIndonesianGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 4 && hour < 11) return 'Selamat Pagi';
  if (hour >= 11 && hour < 15) return 'Selamat Siang';
  if (hour >= 15 && hour < 18) return 'Selamat Sore';
  return 'Selamat Malam';
}

export function parseLrc(raw: string | null | undefined): SyncedLyricLine[] {
  if (!raw) return [];
  const lines = raw.split(/\r?\n/);
  const result: SyncedLyricLine[] = [];
  const timeRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const line of lines) {
    const matches = [...line.matchAll(timeRegex)];
    if (matches.length === 0) continue;
    const text = line.replace(timeRegex, '').trim();
    if (!text) continue;

    for (const m of matches) {
      const mins = parseInt(m[1], 10);
      const secs = parseInt(m[2], 10);
      const fracStr = m[3] || '0';
      const frac = parseInt(fracStr.padEnd(3, '0').slice(0, 3), 10) / 1000;
      result.push({ time: mins * 60 + secs + frac, text });
    }
  }

  result.sort((a, b) => a.time - b.time);
  return result;
}

// Serene eye-comfort Spatial Acoustic Lounge aura tones (Champagne Gold, Soft Mist Blue, Acoustic Sage, Warm Amber)
const LOUNGE_AURA_PALETTE = [
  '229, 185, 128', // Warm Champagne Gold
  '125, 162, 198', // Midnight Mist Blue
  '120, 178, 162', // Acoustic Sage
  '204, 152, 118', // Soft Terracotta Sand
  '156, 146, 196', // Twilight Slate Lavender
  '196, 168, 116', // Brushed Brass
];

export function getTrackFallbackColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return LOUNGE_AURA_PALETTE[h % LOUNGE_AURA_PALETTE.length];
}

const extractedColorCache = new Map<string, string>();

/**
 * Extracts a calm, eye-comfort dominant RGB color from the active song's cover art
 * for the top ambient aura and Expanded Dynamic Island glow.
 */
export async function extractDominantColor(
  imageUrl: string | null | undefined,
  fallbackSeed: string
): Promise<string> {
  const fallback = getTrackFallbackColor(fallbackSeed);
  if (!imageUrl) return fallback;

  const cached = extractedColorCache.get(imageUrl);
  if (cached) return cached;

  try {
    const sampleUrl =
      imageUrl.startsWith('blob:') || imageUrl.startsWith('/')
        ? imageUrl
        : `/api/media-proxy?url=${encodeURIComponent(imageUrl)}`;

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Load failed'));
      el.src = sampleUrl;
    });

    const canvas = document.createElement('canvas');
    const size = 24;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return fallback;

    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);

    let bestScore = -1;
    let bestR = 229;
    let bestG = 185;
    let bestB = 128;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];
      if (a < 180) continue;

      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const lum = (max + min) / 2;
      const sat = max === 0 ? 0 : (max - min) / max;

      if (lum < 38 || lum > 220) continue;
      const score = sat * 1.35 + (1 - Math.abs(lum - 130) / 130) * 0.65;
      if (score > bestScore) {
        bestScore = score;
        // Soften slightly toward warm slate so aura stays comfortable on eyes
        bestR = Math.round(r * 0.85 + 229 * 0.15);
        bestG = Math.round(g * 0.85 + 185 * 0.15);
        bestB = Math.round(b * 0.85 + 128 * 0.15);
      }
    }

    const rgb = bestScore > 0.14 ? `${bestR}, ${bestG}, ${bestB}` : fallback;
    extractedColorCache.set(imageUrl, rgb);
    return rgb;
  } catch {
    return fallback;
  }
}
