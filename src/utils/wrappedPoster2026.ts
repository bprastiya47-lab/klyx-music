import type { WrappedStats2026, WrappedVisualModelId } from './wrappedStats';

/**
 * Renders a high-resolution 1080x1920 9:16 Shareable Poster Card matching
 * ReFourX Wrapped 2026 Slide 5 across all 4 visual models:
 *   - kinetic-swiss (Deep Forest #0F2418 + Cream Ticket)
 *   - cyber-vinyl   (Obsidian Gold #0A0C10 + Neon Cyan/Gold VIP Pass)
 *   - editorial-zine (Espresso Ink #1B1613 + Vermilion Thermal Receipt)
 *   - aurora-aura   (Adaptive Sonic Aura Gradient + Holographic Collector Pass)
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
          bg: '#0A0C10',
          accent: '#22D3EE',
          accent2: '#F5C451',
          ticketBg: '#151A24',
          ticketInk: '#F4F7F4',
          ticketMuted: '#94A3B8',
          tapeBg: '#22D3EE',
          edition: 'NEON VINYL VIP PASS',
        }
      : modelId === 'editorial-zine'
        ? {
            bg: '#1B1613',
            accent: '#E63946',
            accent2: '#F4EFE4',
            ticketBg: '#F4EFE4',
            ticketInk: '#111312',
            ticketMuted: '#5C5752',
            tapeBg: '#E63946',
            edition: 'ANALOG ZINE RECEIPT',
          }
        : modelId === 'aurora-aura'
          ? {
              bg: '#09100E',
              accent: stats.auraPrimaryHex || '#C4F135',
              accent2: stats.auraSecondaryHex || '#22D3EE',
              ticketBg: '#121918',
              ticketInk: '#F4F7F4',
              ticketMuted: '#9CA8A4',
              tapeBg: stats.auraSecondaryHex || '#22D3EE',
              edition: 'SONIC AURA COLLECTOR',
            }
          : {
              bg: '#0F2418',
              accent: '#C4F135',
              accent2: '#F3F2EC',
              ticketBg: '#E8E5D8',
              ticketInk: '#0B0F0C',
              ticketMuted: '#535A55',
              tapeBg: '#6D7A5B',
              edition: 'REFOURX WRAPPED 2026',
            };

  // 1. Model-Aware Background
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);

  if (modelId === 'aurora-aura' || modelId === 'cyber-vinyl') {
    const glow1 = ctx.createRadialGradient(220, 320, 40, 220, 320, 640);
    glow1.addColorStop(0, `${theme.accent}44`);
    glow1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, W, H);

    const glow2 = ctx.createRadialGradient(880, 1480, 40, 880, 1480, 680);
    glow2.addColorStop(0, `${theme.accent2}38`);
    glow2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, W, H);
  }

  // Subtle organic paper speckles
  ctx.fillStyle = 'rgba(243, 242, 236, 0.045)';
  for (let i = 0; i < 420; i++) {
    const x = ((i * 1973) % W);
    const y = ((i * 4219) % H);
    const r = (i % 3) + 0.8;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Top tag pill
  ctx.save();
  ctx.strokeStyle = `${theme.accent}73`;
  ctx.lineWidth = 2.5;
  ctx.fillStyle = 'rgba(11, 15, 12, 0.55)';
  ctx.beginPath();
  ctx.roundRect(W / 2 - 260, 96, 520, 62, 31);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = theme.accent;
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${theme.edition} · ${stats.percentile.toUpperCase()}`, W / 2, 128);
  ctx.restore();

  // 3. Skewed Giant Condensed 2-Tone Persona Headline
  const badgeWords = stats.sonicPersona.badge.trim().split(/\s+/);
  const line1 = (badgeWords[0] || 'PENJELAJAH').toUpperCase();
  const line2 = (badgeWords.slice(1).join(' ') || 'LARUT').toUpperCase();

  ctx.save();
  ctx.translate(W / 2, 360);
  ctx.rotate((-6 * Math.PI) / 180);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#F3F2EC';
  ctx.font = '900 138px "Outfit", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(line1, 0, -68);

  ctx.fillStyle = theme.accent;
  ctx.font = '900 168px "Outfit", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(line2, 0, 82);
  ctx.restore();

  // 4. Tilted Perforated Concert Ticket Stub / VIP Pass / Receipt
  ctx.save();
  ctx.translate(W / 2, 955);
  ctx.rotate((modelId === 'editorial-zine' ? -4 : -14) * (Math.PI / 180));

  const tw = 820;
  const th = 390;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 24;
  ctx.fillStyle = theme.ticketBg;
  ctx.beginPath();
  ctx.roundRect(-tw / 2, -th / 2, tw, th, 20);
  ctx.fill();
  ctx.shadowColor = 'transparent';

  if (modelId === 'cyber-vinyl' || modelId === 'aurora-aura') {
    ctx.strokeStyle = `${theme.accent}70`;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Perforated notches left & right
  ctx.fillStyle = theme.bg;
  ctx.beginPath();
  ctx.arc(-tw / 2, 0, 26, 0, Math.PI * 2);
  ctx.arc(tw / 2, 0, 26, 0, Math.PI * 2);
  ctx.fill();

  // Dashed ticket tear line
  ctx.strokeStyle = modelId === 'cyber-vinyl' || modelId === 'aurora-aura' ? 'rgba(255,255,255,0.22)' : 'rgba(11, 15, 12, 0.28)';
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 10]);
  ctx.beginPath();
  ctx.moveTo(-140, -th / 2 + 18);
  ctx.lineTo(-140, th / 2 - 18);
  ctx.stroke();
  ctx.setLineDash([]);

  // Metallic Silver RX Foil Seal (left stub)
  const sealGrad = ctx.createLinearGradient(-340, -65, -210, 65);
  sealGrad.addColorStop(0, '#D4D8D5');
  sealGrad.addColorStop(0.45, '#FFFFFF');
  sealGrad.addColorStop(1, '#7A827D');
  ctx.fillStyle = sealGrad;
  ctx.beginPath();
  ctx.arc(-275, 0, 74, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(11, 15, 12, 0.35)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#0B0F0C';
  ctx.font = '900 54px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('RX', -275, 4);

  // Ticket metadata + barcode (right main body)
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.ticketMuted;
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(`LISTENER · ${(listenerName || 'PENDENGAR').toUpperCase().slice(0, 18)}`, -108, -126);
  ctx.fillStyle = theme.ticketInk;
  ctx.font = '800 34px "Outfit", sans-serif';
  ctx.fillText(`${stats.totalMinutes.toLocaleString('en-US')} MENIT · ${stats.sonicPersona.title.toUpperCase()}`, -108, -82);

  ctx.strokeStyle = modelId === 'cyber-vinyl' || modelId === 'aurora-aura' ? 'rgba(255,255,255,0.16)' : 'rgba(11, 15, 12, 0.2)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-108, -46);
  ctx.lineTo(366, -46);
  ctx.stroke();

  // Real crisp vector barcode
  const bxStart = -104;
  const byStart = -24;
  const bh = 136;
  ctx.fillStyle = theme.ticketInk;
  let cursor = bxStart;
  const codeSeed = `${stats.totalMinutes}${stats.streakDays}2026REFOURX`;
  for (let i = 0; i < 64 && cursor < 362; i++) {
    const ch = codeSeed.charCodeAt(i % codeSeed.length);
    const barW = ((ch + i * 7) % 3) * 2.4 + 2.6;
    const gap = ((ch + i * 5) % 2) * 3 + 3.2;
    ctx.fillRect(cursor, byStart, barW, bh);
    cursor += barW + gap;
  }

  ctx.fillStyle = theme.ticketInk;
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(
    `2026  ${String(stats.totalMinutes).padStart(6, '0')}  ${String(stats.streakDays).padStart(3, '0')}  RX-01`,
    128,
    144
  );
  ctx.restore();

  // 5. Accent Ribbon + Peak Hour Badge overlapping top of ticket
  ctx.save();
  ctx.translate(W / 2 - 20, 742);
  ctx.rotate((-19 * Math.PI) / 180);
  ctx.fillStyle = theme.tapeBg;
  ctx.fillRect(-310, -44, 620, 88);
  ctx.fillStyle = '#F3F2EC';
  ctx.beginPath();
  ctx.roundRect(-105, -30, 210, 60, 14);
  ctx.fill();
  ctx.strokeStyle = '#0B0F0C';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#0B0F0C';
  ctx.font = '800 34px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(stats.peakHour.slice(0, 5), 0, 2);
  ctx.restore();

  // 6. Starburst Streak Sticker ("48 HARI")
  ctx.save();
  ctx.translate(230, 825);
  ctx.fillStyle = '#F3F2EC';
  ctx.beginPath();
  const spikes = 16;
  for (let i = 0; i < spikes * 2; i++) {
    const rad = i % 2 === 0 ? 112 : 84;
    const angle = (i * Math.PI) / spikes;
    const x = Math.cos(angle) * rad;
    const y = Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#0B0F0C';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 58px "Outfit", sans-serif';
  ctx.fillText(String(stats.streakDays), 0, -14);
  ctx.font = '800 28px "JetBrains Mono", monospace';
  ctx.fillText('HARI', 0, 34);
  ctx.restore();

  // 7. Bottom Summary Stats Block (Top Artist, Top Track, Top Genre, Mood)
  ctx.save();
  ctx.fillStyle = 'rgba(11, 15, 12, 0.58)';
  ctx.strokeStyle = 'rgba(243, 242, 236, 0.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(84, 1340, W - 168, 360, 32);
  ctx.fill();
  ctx.stroke();

  const rows: Array<[string, string]> = [
    ['ARTIS #01', `${stats.topArtists[0]?.name ?? '-'} (${stats.topArtists[0]?.plays ?? 0}x)`],
    ['LAGU #01', `${stats.topTracks[0]?.title ?? '-'} · ${stats.topTracks[0]?.artist ?? ''}`],
    ['GENRE UTAMA', stats.topGenre],
    ['MOOD DNA', `${stats.moodProfile.title} · ${stats.peakHour}`],
  ];
  rows.forEach(([k, v], idx) => {
    const y = 1404 + idx * 78;
    ctx.fillStyle = '#C4F135';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(k, 128, y);
    ctx.fillStyle = '#F3F2EC';
    ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(v.slice(0, 38), 128, y + 34);
  });
  ctx.restore();

  // 8. Footer Brand Wordmark
  ctx.fillStyle = '#F3F2EC';
  ctx.font = '800 34px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('REFOURX 2026', W / 2, 1816);
  ctx.fillStyle = 'rgba(243, 242, 236, 0.55)';
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText('LOCAL-FIRST AUDIO · REFOURX.VERCEL.APP', W / 2, 1858);

  return canvas;
}
