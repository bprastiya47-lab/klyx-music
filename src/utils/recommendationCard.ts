import type { Track } from '../types/music';

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

function truncateLine(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  const clean = (text || '').trim();
  if (!clean) return '';
  if (ctx.measureText(clean).width <= maxW) return clean;
  let out = clean;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxW) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

/**
 * Renders a clean 4:5 editorial "Kartu Rekomendasi Lagu ReFourX" mini poster (1080×1350)
 * featuring the Sculptural Folded-Ribbon X monogram and plain domain footer `refourx.vercel.app`.
 */
export function renderTrackRecommendationCard(track: Track): HTMLCanvasElement {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // Matte obsidian editorial base
  ctx.fillStyle = '#0B0F0C';
  ctx.fillRect(0, 0, W, H);

  // Subtle tonal card container
  ctx.fillStyle = '#141A16';
  ctx.fillRect(68, 68, W - 136, H - 136);
  ctx.strokeStyle = 'rgba(244, 247, 244, 0.09)';
  ctx.lineWidth = 2;
  ctx.strokeRect(68, 68, W - 136, H - 136);

  const padX = 124;
  const contentW = W - padX * 2;

  // Header label
  ctx.fillStyle = '#C4F135';
  ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('REKOMENDASI LAGU · ReFourX', padX, 156);

  // Sculptural Folded-Ribbon X monogram in top-right corner (scaled to 48px)
  const mx = W - padX - 48;
  const my = 122;
  const s = 48 / 512;
  const drawPoly = (pts: number[][], fill: string) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => {
      if (i === 0) ctx.moveTo(mx + x * s, my + y * s);
      else ctx.lineTo(mx + x * s, my + y * s);
    });
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  drawPoly([[272, 198], [346, 98], [418, 108], [306, 232]], '#C8D0CA');
  drawPoly([[94, 404], [206, 280], [240, 314], [166, 414]], '#95A098');
  drawPoly([[94, 108], [134, 103], [378, 409], [334, 414]], '#B4BEB7');
  drawPoly([[134, 103], [178, 98], [418, 404], [378, 409]], '#F4F7F4');
  drawPoly([[129, 104], [145, 102], [383, 408], [367, 410]], '#C4F135');

  // Architectural cover block (tonal geometric square)
  const artY = 232;
  const artSize = 540;
  const artX = Math.round((W - artSize) / 2);
  ctx.fillStyle = '#1B231E';
  ctx.fillRect(artX, artY, artSize, artSize);
  ctx.strokeStyle = 'rgba(244, 247, 244, 0.12)';
  ctx.lineWidth = 2;
  ctx.strokeRect(artX, artY, artSize, artSize);

  // Subtle folded diagonal motif inside art placeholder
  ctx.fillStyle = 'rgba(196, 241, 53, 0.10)';
  ctx.beginPath();
  ctx.moveTo(artX + 90, artY + 90);
  ctx.lineTo(artX + 185, artY + 80);
  ctx.lineTo(artX + 450, artY + 450);
  ctx.lineTo(artX + 355, artY + 460);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#F4F7F4';
  ctx.font = '800 58px "Outfit", system-ui, sans-serif';
  const initials = (track.title || 'RX').trim().slice(0, 2).toUpperCase();
  const initW = ctx.measureText(initials).width;
  ctx.fillText(initials, artX + (artSize - initW) / 2, artY + artSize / 2 + 20);

  // Track Title & Artist
  ctx.fillStyle = '#F4F7F4';
  ctx.font = '800 54px "Outfit", system-ui, sans-serif';
  ctx.fillText(truncateLine(ctx, track.title, contentW), padX, 886);

  ctx.fillStyle = 'rgba(244, 247, 244, 0.72)';
  ctx.font = '600 34px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(truncateLine(ctx, track.artist || 'ReFourX Artist', contentW), padX, 948);

  // Clean metadata strip
  const metaText = `${track.genre || 'Musik'} · ${formatDuration(track.duration || 0)}`;
  ctx.fillStyle = 'rgba(244, 247, 244, 0.50)';
  ctx.font = '500 26px "JetBrains Mono", monospace';
  ctx.fillText(truncateLine(ctx, metaText, contentW), padX, 1010);

  // Divider + Plain domain footer
  ctx.fillStyle = 'rgba(244, 247, 244, 0.10)';
  ctx.fillRect(padX, 1138, contentW, 2);

  ctx.fillStyle = '#F4F7F4';
  ctx.font = '700 28px "Outfit", system-ui, sans-serif';
  ctx.fillText('ReFourX', padX, 1208);

  const domain = 'refourx.vercel.app';
  ctx.fillStyle = 'rgba(244, 247, 244, 0.56)';
  ctx.font = '500 24px "JetBrains Mono", monospace';
  const domW = ctx.measureText(domain).width;
  ctx.fillText(domain, padX + contentW - domW, 1208);

  return canvas;
}

export async function downloadTrackRecommendationCard(track: Track): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const canvas = renderTrackRecommendationCard(track);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  try {
    const slug =
      (track.title || 'lagu')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'lagu';
    const a = document.createElement('a');
    a.href = url;
    a.download = `refourx-rekomendasi-${slug}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
}
