import type { WrappedStats2026, WrappedVisualModelId } from './wrappedStats';

/**
 * Renders a crisp 1080x1920 9:16 Editorial Shareable Poster Card matching
 * ReFourX Wrapped 2026 across all 4 visual editions:
 *   - kinetic-swiss (Deep Forest #0F2418 + Archival Cream Sheet)
 *   - cyber-vinyl   (Matte Carbon #0B0D0C + Tungsten Amber Studio Spec Sheet)
 *   - editorial-zine (Press Black #191614 + Newsprint Archival Catalog)
 *   - aurora-aura   (Gallery Darkroom #0B0E0D + Restrained Tonal Sheet)
 */
export function renderWrapped2026PosterCard916(opts: {
  listenerName: string;
  stats: WrappedStats2026;
  modelId?: WrappedVisualModelId;
}): HTMLCanvasElement {
  const { listenerName, stats } = opts;
  const modelId = opts.modelId || stats.autoModelId || 'kinetic-swiss';
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const theme =
    modelId === 'cyber-vinyl'
      ? {
          bg: '#0B0D0C',
          fg: '#F3F1EB',
          muted: 'rgba(243, 241, 235, 0.58)',
          rule: 'rgba(243, 241, 235, 0.16)',
          accent: '#E8A838',
          plateBg: '#141716',
          plateInk: '#F3F1EB',
          plateMuted: 'rgba(243, 241, 235, 0.58)',
          plateRule: 'rgba(243, 241, 235, 0.14)',
          edition: 'STUDIO MASTERING · 2026',
        }
      : modelId === 'editorial-zine'
        ? {
            bg: '#191614',
            fg: '#F4EFE4',
            muted: 'rgba(244, 239, 228, 0.60)',
            rule: 'rgba(244, 239, 228, 0.18)',
            accent: '#C8322B',
            plateBg: '#F4EFE4',
            plateInk: '#141413',
            plateMuted: 'rgba(20, 20, 19, 0.58)',
            plateRule: 'rgba(20, 20, 19, 0.16)',
            edition: 'EDISI MAJALAH · 2026',
          }
        : modelId === 'aurora-aura'
          ? {
              bg: '#0B0E0D',
              fg: '#F3F2EC',
              muted: 'rgba(243, 242, 236, 0.58)',
              rule: 'rgba(243, 242, 236, 0.16)',
              accent: stats.auraPrimaryHex || '#C4F135',
              plateBg: '#121615',
              plateInk: '#F3F2EC',
              plateMuted: 'rgba(243, 242, 236, 0.58)',
              plateRule: 'rgba(243, 242, 236, 0.14)',
              edition: 'GALERI DARKROOM · 2026',
            }
          : {
              bg: '#0F2418',
              fg: '#F3F2EC',
              muted: 'rgba(243, 242, 236, 0.62)',
              rule: 'rgba(243, 242, 236, 0.18)',
              accent: '#C4F135',
              plateBg: '#E8E5D8',
              plateInk: '#0B0F0C',
              plateMuted: 'rgba(11, 15, 12, 0.58)',
              plateRule: 'rgba(11, 15, 12, 0.18)',
              edition: 'REFOURX WRAPPED · 2026',
            };

  const margin = 84;
  const contentW = W - margin * 2;

  // 1. Clean Matte Editorial Canvas
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);

  if (modelId === 'aurora-aura') {
    const wash = ctx.createLinearGradient(0, 0, W, H);
    wash.addColorStop(0, `${theme.accent}1F`);
    wash.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
    wash.addColorStop(1, 'rgba(255, 255, 255, 0.03)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, W, H);
  }

  // Subtle archival paper grain
  ctx.fillStyle = 'rgba(243, 242, 236, 0.025)';
  for (let i = 0; i < 320; i++) {
    const x = (i * 1973) % W;
    const y = (i * 4219) % H;
    const r = (i % 2) + 0.7;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Editorial Masthead Rule
  ctx.fillStyle = theme.muted;
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(theme.edition, margin, 118);

  ctx.textAlign = 'right';
  ctx.fillStyle = theme.accent;
  ctx.fillText(stats.percentile.toUpperCase(), W - margin, 118);

  ctx.strokeStyle = theme.rule;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(margin, 146);
  ctx.lineTo(W - margin, 146);
  ctx.stroke();

  // 3. Monumental Upright Persona Headline
  const badgeWords = stats.sonicPersona.badge.trim().split(/\s+/);
  const line1 = (badgeWords[0] || 'PENJELAJAH').toUpperCase();
  const line2 = (badgeWords.slice(1).join(' ') || 'LARUT').toUpperCase();

  ctx.textAlign = 'left';
  ctx.fillStyle = theme.fg;
  ctx.font = '900 116px "Outfit", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(line1, margin, 296);

  ctx.fillStyle = theme.accent;
  ctx.font = '900 128px "Outfit", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(line2, margin, 424);

  ctx.fillStyle = theme.muted;
  ctx.font = '500 32px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${stats.sonicPersona.title} · ${(listenerName || 'Pendengar').slice(0, 26)}`, margin, 492);

  // 4. Upright Archival Summary Plate (Swiss Grid)
  const plateY = 564;
  const plateH = 680;
  ctx.fillStyle = theme.plateBg;
  ctx.fillRect(margin, plateY, contentW, plateH);
  ctx.strokeStyle = theme.plateRule;
  ctx.lineWidth = 2;
  ctx.strokeRect(margin, plateY, contentW, plateH);

  // Big Listening Counter inside plate
  const pad = 56;
  ctx.fillStyle = theme.plateMuted;
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText('TOTAL WAKTU DENGAR', margin + pad, plateY + 76);

  ctx.fillStyle = theme.plateInk;
  ctx.font = '900 132px "Outfit", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(stats.totalMinutes.toLocaleString('id-ID'), margin + pad, plateY + 214);

  ctx.fillStyle = theme.plateMuted;
  ctx.font = '600 30px "Plus Jakarta Sans", sans-serif';
  const hours = Math.max(1, Math.round(stats.totalMinutes / 60));
  ctx.fillText(
    `menit · ${hours.toLocaleString('id-ID')} jam · ${stats.totalPlays.toLocaleString('id-ID')} putaran`,
    margin + pad,
    plateY + 270
  );

  // Horizontal rule inside plate
  ctx.strokeStyle = theme.plateRule;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(margin + pad, plateY + 318);
  ctx.lineTo(margin + contentW - pad, plateY + 318);
  ctx.stroke();

  // 2x2 Key Metrics inside plate
  const col2X = margin + contentW / 2 + 16;
  const drawSpec = (label: string, value: string, x: number, y: number) => {
    ctx.fillStyle = theme.plateMuted;
    ctx.font = '600 20px "JetBrains Mono", monospace';
    ctx.fillText(label, x, y);
    ctx.fillStyle = theme.plateInk;
    ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(value.slice(0, 22), x, y + 42);
  };

  drawSpec('ARTIS UTAMA', stats.topArtists[0]?.name ?? '—', margin + pad, plateY + 382);
  drawSpec('LAGU UTAMA', stats.topTracks[0]?.title ?? '—', col2X, plateY + 382);
  drawSpec('STREAK AKTIF', `${stats.streakDays} hari`, margin + pad, plateY + 492);
  drawSpec('JAM PUNCAK', stats.peakHour, col2X, plateY + 492);

  // Crisp minimal barcode footer inside plate
  ctx.strokeStyle = theme.plateRule;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(margin + pad, plateY + 572);
  ctx.lineTo(margin + contentW - pad, plateY + 572);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = theme.plateInk;
  let cursor = margin + pad;
  const codeSeed = `${stats.totalMinutes}${stats.streakDays}2026REFOURX`;
  for (let i = 0; i < 62 && cursor < margin + contentW - pad - 240; i++) {
    const ch = codeSeed.charCodeAt(i % codeSeed.length);
    const barW = ((ch + i * 7) % 3) * 2.2 + 2.4;
    const gap = ((ch + i * 5) % 2) * 2.8 + 3;
    ctx.fillRect(cursor, plateY + 598, barW, 48);
    cursor += barW + gap;
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = theme.plateMuted;
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText(`RFX-2026 · ${String(stats.totalMinutes).padStart(5, '0')}`, margin + contentW - pad, plateY + 632);

  // 5. Mood & Genre Editorial Strip below plate
  const stripY = 1320;
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.accent;
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText('PROFIL SUASANA & GENRE', margin, stripY);

  ctx.fillStyle = theme.fg;
  ctx.font = '800 42px "Outfit", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(stats.moodProfile.title, margin, stripY + 58);

  ctx.fillStyle = theme.muted;
  ctx.font = '500 28px "Plus Jakarta Sans", sans-serif';
  const genreLine = stats.genreDistribution
    .slice(0, 4)
    .map((g) => `${g.name} ${g.percent}%`)
    .join('  ·  ');
  ctx.fillText(genreLine, margin, stripY + 114);

  // Mood proportion hairline bars
  const moodList = [
    ['Fokus', stats.moodProfile.scores.fokus],
    ['Santai', stats.moodProfile.scores.santai],
    ['Galau', stats.moodProfile.scores.galau],
    ['Energi', stats.moodProfile.scores.energi],
  ] as const;

  moodList.forEach(([label, pct], idx) => {
    const rowY = stripY + 186 + idx * 62;
    ctx.fillStyle = theme.fg;
    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, margin, rowY);

    ctx.textAlign = 'right';
    ctx.font = '600 24px "JetBrains Mono", monospace';
    ctx.fillText(`${pct}%`, W - margin, rowY);

    const barX = margin + 148;
    const barW = contentW - 246;
    ctx.fillStyle = theme.rule;
    ctx.fillRect(barX, rowY - 18, barW, 12);
    ctx.fillStyle = idx === 0 ? theme.accent : theme.fg;
    ctx.fillRect(barX, rowY - 18, Math.max(16, (barW * pct) / 100), 12);
  });

  // 6. Quiet Editorial Colophon Footer
  ctx.strokeStyle = theme.rule;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(margin, 1766);
  ctx.lineTo(W - margin, 1766);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = theme.fg;
  ctx.font = '800 30px "Outfit", sans-serif';
  ctx.fillText('ReFourX 2026', margin, 1824);

  ctx.textAlign = 'right';
  ctx.fillStyle = theme.muted;
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText('ARSIP DENGAR LOKAL', W - margin, 1824);

  return canvas;
}
