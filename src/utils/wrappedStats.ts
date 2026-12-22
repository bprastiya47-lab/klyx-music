import type { Track } from '../types/music';
import { computeSonicAura } from '../services/sonicAura';
import {
  computeWrappedSummary,
  inferMusicalGenreLabel,
  loadWrappedEvents,
  type ListenEvent,
} from '../services/wrappedStore';

export type WrappedVisualModelId =
  | 'kinetic-swiss'
  | 'cyber-vinyl'
  | 'editorial-zine'
  | 'aurora-aura';

export interface WrappedVisualModelMeta {
  id: WrappedVisualModelId;
  label: string;
  shortLabel: string;
  tagline: string;
  previewHex: string;
}

export const WRAPPED_VISUAL_MODELS: ReadonlyArray<WrappedVisualModelMeta> = [
  {
    id: 'kinetic-swiss',
    label: 'Swiss Editorial',
    shortLabel: 'Swiss',
    tagline: 'Electric Lime · Grid Tipografi · Arsip 2026',
    previewHex: '#C4F135',
  },
  {
    id: 'cyber-vinyl',
    label: 'Studio Mastering',
    shortLabel: 'Studio',
    tagline: 'Matte Graphite · Tungsten Amber · Skala VU',
    previewHex: '#E8A838',
  },
  {
    id: 'editorial-zine',
    label: 'Majalah Analog',
    shortLabel: 'Zine',
    tagline: 'Kertas Cetak · Tinta Vermilion · Katalog',
    previewHex: '#C8322B',
  },
  {
    id: 'aurora-aura',
    label: 'Galeri Darkroom',
    shortLabel: 'Darkroom',
    tagline: 'Kanvas Gelap · Aksen Tonal · Kolektor',
    previewHex: '#8FA89B',
  },
];

export interface WrappedStats2026 {
  totalMinutes: number;
  totalPlays: number;
  percentile: string;
  streakDays: number;
  peakHour: string;
  topArtists: Array<{ name: string; plays: number; avatarUrl?: string }>;
  topTracks: Array<{ title: string; artist: string; plays: number; coverUrl?: string }>;
  topGenre: string;
  genreDistribution: Array<{ name: string; percent: number }>;
  moodProfile: {
    title: string;
    description: string;
    scores: { fokus: number; santai: number; galau: number; energi: number };
  };
  sonicPersona: {
    badge: string;
    title: string;
    summary: string;
  };
  auraPrimaryHex: string;
  auraSecondaryHex: string;
  autoModelId: WrappedVisualModelId;
  sourceLabel: 'live-events' | 'recent-tracks' | 'sample';
  isSampleFallback: boolean;
}

export const DEFAULT_WRAPPED_STATS_2026: WrappedStats2026 = {
  totalMinutes: 42810,
  totalPlays: 1240,
  percentile: 'Top 1%',
  streakDays: 48,
  peakHour: '23:00 (Larut Malam)',
  topArtists: [
    { name: 'DJ NEGORO', plays: 314 },
    { name: 'Hindia', plays: 242 },
    { name: 'Sheila On 7', plays: 198 },
    { name: '.Feast', plays: 164 },
    { name: 'Padi', plays: 139 },
  ],
  topTracks: [
    { title: 'Kenangan Lagu', artist: 'DJ NEGORO', plays: 188 },
    { title: 'Hujan Sore', artist: 'Hindia', plays: 146 },
    { title: 'Rumah ke Rumah', artist: 'Hindia', plays: 129 },
    { title: 'Peradaban', artist: '.Feast', plays: 112 },
    { title: 'Kasih Jangan Kau Pergi', artist: 'Sheila On 7', plays: 97 },
  ],
  topGenre: 'Indie Folk & Pop Nusantara',
  genreDistribution: [
    { name: 'Indie Folk', percent: 42 },
    { name: 'Pop', percent: 26 },
    { name: 'Rock', percent: 18 },
    { name: 'Alternative', percent: 14 },
  ],
  moodProfile: {
    title: 'MIDNIGHT INDUSTRIAL',
    description:
      'Penjelajah Larut yang mencari kehangatan di malam hari lewat denting akustik dan ketukan tenang.',
    scores: { fokus: 25, santai: 36, galau: 23, energi: 16 },
  },
  sonicPersona: {
    badge: 'PENJELAJAH LARUT',
    title: 'The Night Voyager',
    summary: 'Tipe pendengar yang paling aktif saat dunia sedang tertidur.',
  },
  auraPrimaryHex: '#C4F135',
  auraSecondaryHex: '#22D3EE',
  autoModelId: 'kinetic-swiss',
  sourceLabel: 'sample',
  isSampleFallback: true,
};

function computePercentileLabel(totalMinutes: number, totalPlays: number): string {
  if (totalMinutes >= 25000) return 'Top 0.5%';
  if (totalMinutes >= 10000) return 'Top 1%';
  if (totalMinutes >= 4000) return 'Top 3%';
  if (totalMinutes >= 1500) return 'Top 5%';
  if (totalMinutes >= 300 || totalPlays >= 80) return 'Top 10%';
  if (totalMinutes >= 60 || totalPlays >= 20) return 'Top 15%';
  return 'Pendengar Aktif';
}

function formatHourSlot(hour: number): string {
  const safe = ((Math.floor(hour) % 24) + 24) % 24;
  const hh = `${String(safe).padStart(2, '0')}:00`;
  const slot =
    safe >= 22 || safe < 4
      ? 'Larut Malam'
      : safe < 11
        ? 'Pagi Cerah'
        : safe < 16
          ? 'Fokus Siang'
          : 'Senja & Sore';
  return `${hh} (${slot})`;
}

function formatPeakHourWindow(events: readonly ListenEvent[]): { hour: number; label: string } {
  if (events.length === 0) {
    const nowHour = new Date().getHours();
    return { hour: nowHour, label: formatHourSlot(nowHour) };
  }
  const buckets = new Array<number>(24).fill(0);
  for (const ev of events) {
    const h = new Date(ev.timestamp).getHours();
    if (h >= 0 && h < 24) buckets[h] += 1;
  }
  let bestHour = 0;
  let bestCount = -1;
  for (let h = 0; h < 24; h++) {
    if (buckets[h] > bestCount) {
      bestCount = buckets[h];
      bestHour = h;
    }
  }
  return { hour: bestHour, label: formatHourSlot(bestHour) };
}

function resolveSonicPersonaFromHourAndMood(
  peakHour: number,
  dominantMood: 'fokus' | 'santai' | 'galau' | 'energi'
): WrappedStats2026['sonicPersona'] {
  if (peakHour >= 22 || peakHour < 4) {
    return {
      badge: 'PENJELAJAH LARUT',
      title: 'The Night Voyager',
      summary: 'Tipe pendengar yang paling aktif saat dunia sedang tertidur.',
    };
  }
  if (dominantMood === 'energi') {
    return {
      badge: 'PEMACU RITME',
      title: 'The Kinetic Pulse',
      summary: 'Selalu menyalakan ruangan dengan ketukan cepat dan energi tanpa rem.',
    };
  }
  if (dominantMood === 'fokus') {
    return {
      badge: 'ARSITEK FOKUS',
      title: 'The Deep Architect',
      summary: 'Mengubah setiap jam kerja dan belajar menjadi ruang aliran tanpa distraksi.',
    };
  }
  if (dominantMood === 'galau') {
    return {
      badge: 'PENYAIR SENJA',
      title: 'The Lyric Alchemist',
      summary: 'Menyelami tiap bait lirik dan melodi hangat sebagai teman refleksi.',
    };
  }
  return {
    badge: 'PENGELANA NADA',
    title: 'The Velvet Drifter',
    summary: 'Mengalir tenang lintas genre dengan selera kurasi yang tak terburu-buru.',
  };
}

function resolveMoodProfile(
  scores: { fokus: number; santai: number; galau: number; energi: number },
  peakHour: number
): WrappedStats2026['moodProfile'] {
  const entries = (Object.entries(scores) as Array<[keyof typeof scores, number]>).sort(
    (a, b) => b[1] - a[1]
  );
  const top = entries[0]?.[0] ?? 'santai';
  if (top === 'energi') {
    return {
      title: 'KINETIC VOLTAGE',
      description:
        'Energi kinetik penuh adrenalin — ritme padat, hook tajam, dan dinamika tinggi sepanjang hari.',
      scores,
    };
  }
  if (top === 'galau') {
    return {
      title: 'VELVET NOSTALGIA',
      description:
        'Puitis dan atmosferik — merangkul melodi melankolis dengan lirik yang membekas lama.',
      scores,
    };
  }
  if (top === 'fokus') {
    return {
      title: 'SWISS MONOLITH',
      description:
        'Presisi, jernih, dan terukur — pilihan bunyi yang menjaga fokus dan ketenangan kerja.',
      scores,
    };
  }
  if (peakHour >= 21 || peakHour < 4) {
    return {
      title: 'MIDNIGHT INDUSTRIAL',
      description:
        'Penjelajah Larut yang mencari kehangatan di malam hari lewat denting akustik dan ketukan tenang.',
      scores,
    };
  }
  return {
    title: 'GOLDEN HORIZON',
    description:
      'Hangat, organik, dan santai — perpaduan akustik lembut dan groove yang nyaman diputar berulang.',
    scores,
  };
}

export function resolveAutoWrappedModel(
  dominantMood: 'fokus' | 'santai' | 'galau' | 'energi',
  peakHour: number
): WrappedVisualModelId {
  if (dominantMood === 'energi') return 'cyber-vinyl';
  if (dominantMood === 'galau') return 'editorial-zine';
  if (dominantMood === 'santai' && (peakHour < 21 && peakHour >= 5)) return 'aurora-aura';
  if (dominantMood === 'fokus') return 'kinetic-swiss';
  return peakHour >= 21 || peakHour < 4 ? 'kinetic-swiss' : 'aurora-aura';
}

function normalizeGenres(genreMap: Map<string, number>): {
  topGenre: string;
  genreDistribution: Array<{ name: string; percent: number }>;
} {
  const sorted = [...genreMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  if (sorted.length === 0) {
    return {
      topGenre: 'Indo Pop & Global Pop',
      genreDistribution: [
        { name: 'Indo Pop', percent: 55 },
        { name: 'Global Pop', percent: 45 },
      ],
    };
  }
  const total = sorted.reduce((acc, [, c]) => acc + c, 0) || 1;
  let remaining = 100;
  const dist = sorted.map(([name, count], idx) => {
    if (idx === sorted.length - 1) {
      return { name, percent: Math.max(1, remaining) };
    }
    const p = Math.max(5, Math.min(remaining - (sorted.length - 1 - idx), Math.round((count / total) * 100)));
    remaining = Math.max(1, remaining - p);
    return { name, percent: p };
  });
  const topGenre =
    dist.length >= 2 ? `${dist[0].name} & ${dist[1].name}` : dist[0]?.name || 'Indo Pop';
  return { topGenre, genreDistribution: dist };
}

function normalizeMoodScores(raw: {
  fokus: number;
  santai: number;
  galau: number;
  energi: number;
}): { fokus: number; santai: number; galau: number; energi: number } {
  const total = raw.fokus + raw.santai + raw.galau + raw.energi || 1;
  const fokus = Math.max(5, Math.round((raw.fokus / total) * 100));
  const santai = Math.max(5, Math.round((raw.santai / total) * 100));
  const galau = Math.max(5, Math.round((raw.galau / total) * 100));
  const energi = Math.max(5, 100 - fokus - santai - galau);
  const sum = fokus + santai + galau + energi;
  if (sum !== 100) {
    return { fokus, santai: Math.max(5, santai + (100 - sum)), galau, energi };
  }
  return { fokus, santai, galau, energi };
}

/**
 * Computes 100% live-synchronized ReFourX Wrapped 2026 stats from `localStorage`
 * listening events AND `recentTracks`, keeping exact parity with `Statistik` & `Profil`.
 * Only returns `DEFAULT_WRAPPED_STATS_2026` when BOTH local play events and recent tracks are completely empty.
 */
export function computeWrappedStats2026(
  eventsOverride?: readonly ListenEvent[],
  recentTracks: readonly Track[] = []
): WrappedStats2026 {
  const events = eventsOverride ? [...eventsOverride] : loadWrappedEvents();
  const summary = computeWrappedSummary(events, 'all');

  // True empty state (brand-new install with zero recorded plays and zero recent tracks)
  if (summary.totalPlays === 0 && recentTracks.length === 0) {
    return { ...DEFAULT_WRAPPED_STATS_2026 };
  }

  const artByTrackId = new Map<string, string>();
  const artByTitle = new Map<string, string>();
  const artByArtist = new Map<string, string>();
  for (const tr of recentTracks) {
    const img = tr.artworkHdUrl || tr.artworkUrl;
    if (!img) continue;
    artByTrackId.set(tr.id, img);
    artByTitle.set(tr.title.toLowerCase(), img);
    const artistKey = tr.artist.toLowerCase();
    if (!artByArtist.has(artistKey)) artByArtist.set(artistKey, img);
  }

  const aura = computeSonicAura(events, [...recentTracks]);

  // CASE A: Real recorded play events exist in localStorage (100% synced with Statistik & Profil!)
  if (summary.totalPlays > 0) {
    const topArtists = summary.topArtists.slice(0, 5).map((a) => ({
      name: a.artist,
      plays: a.plays,
      avatarUrl: artByArtist.get(a.artist.toLowerCase()),
    }));

    const topTracks = summary.topTracks.slice(0, 5).map((t) => ({
      title: t.title,
      artist: t.artist,
      plays: t.plays,
      coverUrl:
        artByTrackId.get(t.trackId) ||
        artByTitle.get(t.title.toLowerCase()) ||
        artByArtist.get(t.artist.toLowerCase()),
    }));

    const genreMap = new Map<string, number>();
    for (const ev of events) {
      const g = inferMusicalGenreLabel(ev.genre, ev.title, ev.artist);
      genreMap.set(g, (genreMap.get(g) ?? 0) + 1);
    }
    const { topGenre, genreDistribution } = normalizeGenres(genreMap);

    const rawMood = { fokus: 1, santai: 1, galau: 1, energi: 1 };
    for (const ev of events) {
      const m = `${ev.mood || ''} ${ev.genre || ''} ${ev.title || ''}`.toLowerCase();
      if (/fokus|focus|study|ambient|instrumental|lofi|piano/i.test(m)) rawMood.fokus += 3;
      else if (/galau|melankolis|sad|ballad|reflektif|sial|hujan|senja|evaluasi/i.test(m)) rawMood.galau += 3;
      else if (/energi|semangat|workout|party|remix|intens|cerah|dj|koplo|apt|rock|phonk/i.test(m)) rawMood.energi += 3;
      else rawMood.santai += 3;
    }
    if (aura.avgBpm >= 115) rawMood.energi += 2;
    else if (aura.avgBpm <= 88) rawMood.santai += 2;
    else rawMood.fokus += 1;

    const scores = normalizeMoodScores(rawMood);
    const peak = formatPeakHourWindow(events);
    const dominantMood = (
      Object.entries(scores) as Array<[keyof typeof scores, number]>
    ).sort((a, b) => b[1] - a[1])[0][0];

    const totalMinutes = Math.max(1, summary.totalMinutes);
    return {
      totalMinutes,
      totalPlays: summary.totalPlays,
      percentile: computePercentileLabel(totalMinutes, summary.totalPlays),
      streakDays: Math.max(1, summary.dailyStreak),
      peakHour: peak.label,
      topArtists,
      topTracks,
      topGenre,
      genreDistribution,
      moodProfile: resolveMoodProfile(scores, peak.hour),
      sonicPersona: resolveSonicPersonaFromHourAndMood(peak.hour, dominantMood),
      auraPrimaryHex: aura.primaryHex || '#C4F135',
      auraSecondaryHex: aura.secondaryHex || '#22D3EE',
      autoModelId: resolveAutoWrappedModel(dominantMood, peak.hour),
      sourceLabel: 'live-events',
      isSampleFallback: false,
    };
  }

  // CASE B: Zero >=30s events yet, but user already played tracks in `recentTracks`
  const trackCounts = new Map<string, { title: string; artist: string; plays: number; coverUrl?: string }>();
  const artistCounts = new Map<string, { name: string; plays: number; avatarUrl?: string }>();
  const genreMap = new Map<string, number>();
  const rawMood = { fokus: 1, santai: 1, galau: 1, energi: 1 };
  let estimatedSec = 0;

  for (const tr of recentTracks) {
    estimatedSec += tr.duration && tr.duration > 30 ? tr.duration : 180;
    const img = tr.artworkHdUrl || tr.artworkUrl || undefined;
    const tKey = `${tr.title.toLowerCase()}::${tr.artist.toLowerCase()}`;
    const existingTrack = trackCounts.get(tKey);
    if (existingTrack) existingTrack.plays += 1;
    else trackCounts.set(tKey, { title: tr.title, artist: tr.artist, plays: 1, coverUrl: img });

    const aKey = tr.artist.toLowerCase();
    const existingArtist = artistCounts.get(aKey);
    if (existingArtist) existingArtist.plays += 1;
    else artistCounts.set(aKey, { name: tr.artist, plays: 1, avatarUrl: img });

    const g = inferMusicalGenreLabel(tr.genre, tr.title, tr.artist);
    genreMap.set(g, (genreMap.get(g) ?? 0) + 1);

    const text = `${tr.genre || ''} ${tr.title} ${tr.artist}`.toLowerCase();
    if (/fokus|lofi|ambient|acoustic|instrumental/i.test(text)) rawMood.fokus += 3;
    else if (/galau|sad|sial|hujan|senja|hati|kenangan|evaluasi/i.test(text)) rawMood.galau += 3;
    else if (/dj|remix|koplo|apt|rock|party|phonk|dance/i.test(text)) rawMood.energi += 3;
    else rawMood.santai += 3;
  }

  const topTracks = [...trackCounts.values()].sort((a, b) => b.plays - a.plays).slice(0, 5);
  const topArtists = [...artistCounts.values()].sort((a, b) => b.plays - a.plays).slice(0, 5);
  const { topGenre, genreDistribution } = normalizeGenres(genreMap);
  const scores = normalizeMoodScores(rawMood);
  const peak = formatPeakHourWindow([]);
  const dominantMood = (
    Object.entries(scores) as Array<[keyof typeof scores, number]>
  ).sort((a, b) => b[1] - a[1])[0][0];
  const totalMinutes = Math.max(1, Math.round(estimatedSec / 60));

  return {
    totalMinutes,
    totalPlays: recentTracks.length,
    percentile: computePercentileLabel(totalMinutes, recentTracks.length),
    streakDays: 1,
    peakHour: peak.label,
    topArtists,
    topTracks,
    topGenre,
    genreDistribution,
    moodProfile: resolveMoodProfile(scores, peak.hour),
    sonicPersona: resolveSonicPersonaFromHourAndMood(peak.hour, dominantMood),
    auraPrimaryHex: aura.primaryHex || '#C4F135',
    auraSecondaryHex: aura.secondaryHex || '#22D3EE',
    autoModelId: resolveAutoWrappedModel(dominantMood, peak.hour),
    sourceLabel: 'recent-tracks',
    isSampleFallback: false,
  };
}
