import type { Track } from '../types/music';
import { computeWrappedSummary, type ListenEvent, type WrappedRange } from './wrappedStore';

export interface TopTrackInsight {
  trackId: string;
  title: string;
  artist: string;
  plays: number;
  minutes: number;
  track: Track | null;
}

export interface TopArtistInsight {
  artist: string;
  plays: number;
  minutes: number;
}

export interface HourlyActivityBar {
  hour: number;
  label: string;
  count: number;
  /** Height ratio 0..100 relative to the peak hour bucket. */
  ratioPct: number;
  isPeak: boolean;
}

export interface LiveListeningInsights {
  range: WrappedRange;
  rangeLabel: string;
  hasRecordedEvents: boolean;
  totalMinutes: number;
  totalHours: string;
  totalPlays: number;
  dailyStreak: number;
  topTracks: TopTrackInsight[];
  topArtists: TopArtistInsight[];
  hourlyBars: HourlyActivityBar[];
  peakHour: number;
  peakHourLabel: string;
  peakWindowLabel: string;
}

export function getWrappedRangeLabel(range: WrappedRange): string {
  if (range === 'month') return '30 Hari Terakhir';
  if (range === 'year') return 'Tahun Ini';
  return 'Semua Waktu';
}

export function formatHourLabel(hour: number): string {
  const safe = ((Math.floor(hour) % 24) + 24) % 24;
  return `${String(safe).padStart(2, '0')}:00`;
}

/**
 * Compute 100% on-device Live Listening Insights from local Wrapped events,
 * gracefully falling back to recentTracks when local play history is just starting.
 */
export function buildLiveListeningInsights(
  events: ListenEvent[],
  recentTracks: Track[],
  range: WrappedRange = 'all',
  nowMs: number = Date.now()
): LiveListeningInsights {
  const summary = computeWrappedSummary(events, range, nowMs);
  const hasRecordedEvents = summary.totalPlays > 0;

  const findTrack = (trackId: string, title: string): Track | null => {
    const lowerTitle = title.toLowerCase();
    return (
      recentTracks.find(
        (t) => t.id === trackId || t.title.toLowerCase() === lowerTitle
      ) ?? null
    );
  };

  let topTracks: TopTrackInsight[];
  if (summary.topTracks.length > 0) {
    topTracks = summary.topTracks.slice(0, 5).map((item) => ({
      trackId: item.trackId,
      title: item.title,
      artist: item.artist,
      plays: item.plays,
      minutes: Math.max(1, item.minutes),
      track: findTrack(item.trackId, item.title),
    }));
  } else {
    const seen = new Set<string>();
    topTracks = [];
    for (const tr of recentTracks) {
      if (seen.has(tr.id)) continue;
      seen.add(tr.id);
      const mins = Math.max(1, Math.round((tr.duration || 210) / 60));
      topTracks.push({
        trackId: tr.id,
        title: tr.title,
        artist: tr.artist,
        plays: 1,
        minutes: mins,
        track: tr,
      });
      if (topTracks.length >= 5) break;
    }
  }

  let topArtists: TopArtistInsight[];
  if (summary.topArtists.length > 0) {
    topArtists = summary.topArtists.slice(0, 5).map((item) => ({
      artist: item.artist,
      plays: item.plays,
      minutes: Math.max(1, item.minutes),
    }));
  } else {
    const artistAgg = new Map<string, { plays: number; minutes: number }>();
    for (const tr of recentTracks) {
      const name = (tr.artist || '').trim();
      if (!name) continue;
      const mins = Math.max(1, Math.round((tr.duration || 210) / 60));
      const prev = artistAgg.get(name) ?? { plays: 0, minutes: 0 };
      prev.plays += 1;
      prev.minutes += mins;
      artistAgg.set(name, prev);
    }
    topArtists = [...artistAgg.entries()]
      .sort((a, b) => b[1].plays - a[1].plays || b[1].minutes - a[1].minutes)
      .slice(0, 5)
      .map(([artist, stats]) => ({
        artist,
        plays: stats.plays,
        minutes: stats.minutes,
      }));
  }

  const totalMinutes = hasRecordedEvents
    ? summary.totalMinutes
    : Math.max(0, topTracks.reduce((acc, t) => acc + t.minutes, 0));
  const totalPlays = hasRecordedEvents ? summary.totalPlays : recentTracks.length;
  const dailyStreak = hasRecordedEvents ? Math.max(1, summary.dailyStreak) : totalPlays > 0 ? 1 : 0;

  const histogram = summary.hourlyHistogram.length === 24
    ? summary.hourlyHistogram
    : new Array<number>(24).fill(0);
  const maxBucket = Math.max(0, ...histogram);
  const peakHour = maxBucket > 0 ? summary.peakHour : new Date(nowMs).getHours();

  const hourlyBars: HourlyActivityBar[] = histogram.map((count, hour) => ({
    hour,
    label: formatHourLabel(hour),
    count,
    ratioPct: maxBucket > 0 ? Math.round((count / maxBucket) * 100) : 0,
    isPeak: maxBucket > 0 ? hour === peakHour : hour === peakHour && totalPlays > 0,
  }));

  const nextHour = (peakHour + 1) % 24;

  return {
    range,
    rangeLabel: getWrappedRangeLabel(range),
    hasRecordedEvents,
    totalMinutes,
    totalHours: (totalMinutes / 60).toFixed(1),
    totalPlays,
    dailyStreak,
    topTracks,
    topArtists,
    hourlyBars,
    peakHour,
    peakHourLabel: formatHourLabel(peakHour),
    peakWindowLabel: `${formatHourLabel(peakHour)} – ${formatHourLabel(nextHour)}`,
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

export interface RenderInsightsCardOptions {
  insights: LiveListeningInsights;
  listenerName: string;
}

/**
 * Render a crisp 9:16 Story (1080 x 1920) Dark Obsidian Statistics Card on an offscreen canvas.
 * 100% on-device, zero external network dependencies.
 */
export function renderListeningInsightsCard916({
  insights,
  listenerName,
}: RenderInsightsCardOptions): HTMLCanvasElement {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // 1. Dark Obsidian Base
  ctx.fillStyle = '#0B0F0C';
  ctx.fillRect(0, 0, W, H);

  // Subtle ambient emerald/lime radial depth (stays well under 10% accent budget)
  const topGlow = ctx.createRadialGradient(220, 180, 40, 220, 180, 760);
  topGlow.addColorStop(0, 'rgba(196, 241, 53, 0.14)');
  topGlow.addColorStop(0.55, 'rgba(20, 34, 24, 0.25)');
  topGlow.addColorStop(1, 'rgba(11, 15, 12, 0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, W, H);

  // Crisp outer editorial hairline
  drawRoundedRectPath(ctx, 42, 42, W - 84, H - 84, 44);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const padX = 86;
  const contentW = W - padX * 2;
  const cleanName = (listenerName || 'Pendengar').trim();

  // 2. Top Header
  ctx.fillStyle = '#C4F135';
  ctx.font = '700 28px "Inter", system-ui, sans-serif';
  ctx.fillText('ReFourX', padX, 126);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.50)';
  ctx.font = '500 24px "JetBrains Mono", monospace';
  ctx.fillText(`STATISTIK DENGAR · ${insights.rangeLabel.toUpperCase()}`, padX + 148, 125);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.font = '600 28px "Inter", system-ui, sans-serif';
  ctx.fillText(truncateText(ctx, `@${cleanName.toLowerCase().replace(/\s+/g, '')}`, contentW), padX, 174);

  // Thin divider
  ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.fillRect(padX, 206, contentW, 2);

  // 3. Hero Total Menit Dengar
  ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.fillText('TOTAL MENIT DENGAR', padX, 266);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 132px "Inter", system-ui, sans-serif';
  const minsStr = insights.totalMinutes.toLocaleString('id-ID');
  ctx.fillText(minsStr, padX, 398);

  const minsWidth = ctx.measureText(minsStr).width;
  ctx.fillStyle = '#C4F135';
  ctx.font = '700 40px "Inter", system-ui, sans-serif';
  ctx.fillText('menit', padX + minsWidth + 18, 392);

  // Secondary stat strip (Jam · Putaran · Streak)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
  ctx.font = '500 28px "JetBrains Mono", monospace';
  ctx.fillText(
    `${insights.totalHours} jam   ·   ${insights.totalPlays.toLocaleString('id-ID')} putaran   ·   ${insights.dailyStreak} hari streak`,
    padX,
    458
  );

  // 4. Top 5 Lagu Section
  let curY = 528;
  drawRoundedRectPath(ctx, padX, curY, contentW, 430, 32);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#C4F135';
  ctx.font = '700 23px "JetBrains Mono", monospace';
  ctx.fillText('TOP 5 LAGU', padX + 34, curY + 52);

  const tracks = insights.topTracks.slice(0, 5);
  if (tracks.length === 0) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.font = '500 26px "Inter", system-ui, sans-serif';
    ctx.fillText('Putar lagu favoritmu untuk mengisi daftar Top 5.', padX + 34, curY + 128);
  } else {
    tracks.forEach((item, idx) => {
      const rowY = curY + 106 + idx * 66;
      ctx.fillStyle = idx === 0 ? '#C4F135' : 'rgba(255, 255, 255, 0.42)';
      ctx.font = '700 26px "JetBrains Mono", monospace';
      ctx.fillText(String(idx + 1).padStart(2, '0'), padX + 34, rowY);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 27px "Inter", system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, item.title, contentW - 260), padX + 94, rowY - 4);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.font = '500 21px "Inter", system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, item.artist, contentW - 260), padX + 94, rowY + 23);

      const meta = `${item.plays}×`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.font = '600 23px "JetBrains Mono", monospace';
      const metaW = ctx.measureText(meta).width;
      ctx.fillText(meta, padX + contentW - 34 - metaW, rowY + 4);
    });
  }

  // 5. Top 5 Artis Section
  curY = 992;
  drawRoundedRectPath(ctx, padX, curY, contentW, 388, 32);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#C4F135';
  ctx.font = '700 23px "JetBrains Mono", monospace';
  ctx.fillText('TOP 5 ARTIS', padX + 34, curY + 52);

  const artists = insights.topArtists.slice(0, 5);
  const maxArtistPlays = Math.max(1, ...artists.map((a) => a.plays));
  if (artists.length === 0) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.font = '500 26px "Inter", system-ui, sans-serif';
    ctx.fillText('Belum ada artis tercatat.', padX + 34, curY + 128);
  } else {
    artists.forEach((item, idx) => {
      const rowY = curY + 106 + idx * 58;
      ctx.fillStyle = idx === 0 ? '#C4F135' : 'rgba(255, 255, 255, 0.42)';
      ctx.font = '700 25px "JetBrains Mono", monospace';
      ctx.fillText(String(idx + 1).padStart(2, '0'), padX + 34, rowY);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 26px "Inter", system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, item.artist, 430), padX + 94, rowY);

      // Minimalist horizontal proportion bar
      const barX = padX + 550;
      const barMaxW = 210;
      const barW = Math.max(16, Math.round((item.plays / maxArtistPlays) * barMaxW));
      drawRoundedRectPath(ctx, barX, rowY - 14, barMaxW, 10, 5);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fill();
      drawRoundedRectPath(ctx, barX, rowY - 14, barW, 10, 5);
      ctx.fillStyle = idx === 0 ? '#C4F135' : 'rgba(255, 255, 255, 0.45)';
      ctx.fill();

      const meta = `${item.plays}×`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.font = '600 22px "JetBrains Mono", monospace';
      const metaW = ctx.measureText(meta).width;
      ctx.fillText(meta, padX + contentW - 34 - metaW, rowY);
    });
  }

  // 6. Jam Dengar Paling Aktif (24-Hour Minimalist Bar Chart)
  curY = 1414;
  drawRoundedRectPath(ctx, padX, curY, contentW, 336, 32);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#C4F135';
  ctx.font = '700 23px "JetBrains Mono", monospace';
  ctx.fillText('JAM DENGAR PALING AKTIF', padX + 34, curY + 52);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  const peakText = `Puncak ${insights.peakWindowLabel}`;
  const peakW = ctx.measureText(peakText).width;
  ctx.fillText(peakText, padX + contentW - 34 - peakW, curY + 52);

  const chartLeft = padX + 34;
  const chartW = contentW - 68;
  const chartBottom = curY + 268;
  const chartMaxH = 165;
  const gap = 10;
  const barWidth = (chartW - gap * 23) / 24;

  insights.hourlyBars.forEach((bar, h) => {
    const hPx = bar.count > 0 ? Math.max(16, Math.round((bar.ratioPct / 100) * chartMaxH)) : 10;
    const bx = chartLeft + h * (barWidth + gap);
    const by = chartBottom - hPx;
    drawRoundedRectPath(ctx, bx, by, barWidth, hPx, 6);
    ctx.fillStyle = bar.isPeak
      ? '#C4F135'
      : bar.count > 0
        ? 'rgba(255, 255, 255, 0.42)'
        : 'rgba(255, 255, 255, 0.10)';
    ctx.fill();
  });

  // Axis hour labels (00, 06, 12, 18, 23)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
  ctx.font = '500 20px "JetBrains Mono", monospace';
  const tickHours = [0, 6, 12, 18, 23];
  for (const th of tickHours) {
    const tx = chartLeft + th * (barWidth + gap);
    const label = `${String(th).padStart(2, '0')}:00`;
    const offset = th === 23 ? -ctx.measureText(label).width + barWidth : 0;
    ctx.fillText(label, tx + offset, chartBottom + 36);
  }

  // 7. Clean Brand Footer
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.font = '500 22px "JetBrains Mono", monospace';
  ctx.fillText('ReFourX · 100% On-Device Listening Insights', padX, 1826);

  const dateStamp = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const dateW = ctx.measureText(dateStamp).width;
  ctx.fillText(dateStamp, padX + contentW - dateW, 1826);

  return canvas;
}

export async function exportInsightsCardPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export function buildInsightsPngFilename(listenerName: string): string {
  const slug =
    (listenerName || 'listener')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'listener';
  return `refourx-statistik-${slug}.png`;
}

/** Trigger direct browser PNG download with guaranteed ObjectURL cleanup. */
export async function downloadInsightsCardPng(
  canvas: HTMLCanvasElement,
  listenerName: string
): Promise<boolean> {
  const blob = await exportInsightsCardPngBlob(canvas);
  if (!blob || typeof document === 'undefined') return false;
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = buildInsightsPngFilename(listenerName);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
}
