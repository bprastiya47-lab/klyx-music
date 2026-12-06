import type { Track } from '../types/music';
import type { AuraPreset } from '../utils/appPreferences';
import { analyzeTrackPsychology } from '../utils/musicPsychology';
import type { ListenEvent } from './wrappedStore';

/**
 * TAKT v5.0 Signature — Sonic Aura Engine.
 * Generates a unique living visual identity ring for each listener from real Wrapped & Psychology data,
 * and blends two mutual listeners' Auras into a new unified color signature.
 */

export interface SonicAuraProfile {
  primaryHex: string;
  secondaryHex: string;
  glowHex: string;
  avgBpm: number;
  energyScore: number; // 0..100
  valenceScore: number; // 0..100
  nightRatio: number; // 0..1
  dominantMood: string;
  label: string;
  harmonics: number[]; // 12 normalized ring radii (0.78..1.18)
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function hslToHex(h: number, s: number, l: number): string {
  const hh = ((h % 360) + 360) % 360;
  const ss = clamp(s, 0, 100) / 100;
  const ll = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;
  let r = 0, g = 0, b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [184, 224, 74];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function mixHex(a: string, b: string): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const toHex = (n: number) => Math.round(n).toString(16).padStart(2, '0');
  return `#${toHex((r1 + r2) / 2)}${toHex((g1 + g2) / 2)}${toHex((b1 + b2) / 2)}`;
}

export function computeSonicAura(
  events: readonly ListenEvent[],
  recentTracks: readonly Track[] = []
): SonicAuraProfile {
  let totalBpm = 0;
  let totalArousal = 0;
  let totalValence = 0;
  let count = 0;
  let nightPlays = 0;
  const moodCounts = new Map<string, number>();

  for (const ev of events.slice(-200)) {
    const hr = new Date(ev.timestamp).getHours();
    if (hr >= 21 || hr <= 5) nightPlays += 1;
    const mood = ev.mood || 'Tenang';
    moodCounts.set(mood, (moodCounts.get(mood) || 0) + 1);

    const p = analyzeTrackPsychology({
      id: ev.trackId,
      title: ev.title,
      artist: ev.artist,
      genre: ev.genre,
      duration: Math.round(ev.durationMs / 1000) || 180,
      artworkUrl: null,
      streamUrl: null,
      source: 'studio',
    });
    totalBpm += p.estimatedBpm;
    totalArousal += p.arousal;
    totalValence += p.valence;
    count += 1;
  }

  if (count === 0 && recentTracks.length > 0) {
    for (const tr of recentTracks.slice(0, 20)) {
      const p = analyzeTrackPsychology(tr);
      totalBpm += p.estimatedBpm;
      totalArousal += p.arousal;
      totalValence += p.valence;
      const m = p.quadrantLabel.split(/\s+/)[0] || 'Fokus';
      moodCounts.set(m, (moodCounts.get(m) || 0) + 1);
      count += 1;
    }
  }

  const avgBpm = count > 0 ? Math.round(totalBpm / count) : 102;
  const avgArousal = count > 0 ? totalArousal / count : 0.12;
  const avgValence = count > 0 ? totalValence / count : 0.22;
  const nightRatio = events.length > 0 ? Number((nightPlays / Math.min(200, events.length)).toFixed(2)) : 0.35;

  const energyScore = Math.round(clamp((avgArousal + 1) * 50, 8, 98));
  const valenceScore = Math.round(clamp((avgValence + 1) * 50, 8, 98));

  const dominantMood =
    [...moodCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ||
    (nightRatio > 0.5 ? 'Nocturnal' : energyScore > 60 ? 'Energik' : 'Hangat');

  // Map psychoacoustic profile to Dark Luxury spectrum hues
  const baseHue =
    nightRatio > 0.55
      ? 235 - energyScore * 0.45 // deep indigo-cyan nocturnal
      : valenceScore > 58
        ? 78 + (energyScore - 50) * 0.65 // signature lime-gold luminous
        : 155 + (50 - valenceScore) * 1.1; // emerald-teal reflective

  const primaryHex = hslToHex(baseHue, 74, 58);
  const secondaryHex = hslToHex(baseHue + 44, 68, 52);
  const glowHex = hslToHex(baseHue - 18, 82, 64);

  const harmonics = Array.from({ length: 12 }, (_, i) => {
    const wave =
      Math.sin((i / 12) * Math.PI * 2 + avgBpm * 0.07) * 0.1 +
      Math.cos((i / 6) * Math.PI * 2 + nightRatio * 4.2) * 0.06;
    return Number(clamp(0.95 + wave, 0.78, 1.18).toFixed(3));
  });

  const label =
    nightRatio > 0.55
      ? 'Nocturnal Pulse'
      : energyScore >= 68
        ? 'Kinetic Lime'
        : valenceScore >= 62
          ? 'Warm Horizon'
          : 'Velvet Drift';

  return {
    primaryHex,
    secondaryHex,
    glowHex,
    avgBpm,
    energyScore,
    valenceScore,
    nightRatio,
    dominantMood,
    label,
    harmonics,
  };
}

/**
 * Blends two Sonic Auras into one harmonious new visual Aura for Mutual Blend Playlists.
 */
export function blendSonicAuras(a: SonicAuraProfile, b: SonicAuraProfile): SonicAuraProfile {
  const harmonics = a.harmonics.map((val, i) =>
    Number(((val + (b.harmonics[i] ?? 1)) / 2).toFixed(3))
  );
  const avgBpm = Math.round((a.avgBpm + b.avgBpm) / 2);
  const energyScore = Math.round((a.energyScore + b.energyScore) / 2);
  const valenceScore = Math.round((a.valenceScore + b.valenceScore) / 2);
  const nightRatio = Number(((a.nightRatio + b.nightRatio) / 2).toFixed(2));

  return {
    primaryHex: mixHex(a.primaryHex, b.primaryHex),
    secondaryHex: mixHex(a.secondaryHex, b.secondaryHex),
    glowHex: mixHex(a.glowHex, b.glowHex),
    avgBpm,
    energyScore,
    valenceScore,
    nightRatio,
    dominantMood: `${a.dominantMood} × ${b.dominantMood}`,
    label: `Blend · ${a.label.split(' ')[0]} ${b.label.split(' ')[0]}`,
    harmonics,
  };
}

export const AURA_PRESET_OPTIONS: Array<{
  id: AuraPreset;
  label: string;
  primaryHex: string;
  secondaryHex: string;
  glowHex: string;
}> = [
  {
    id: 'auto',
    label: 'Otomatis (Dari Musik)',
    primaryHex: '#C4F135',
    secondaryHex: '#22C55E',
    glowHex: '#D9F99D',
  },
  {
    id: 'kinetic-lime',
    label: 'Kinetic Lime',
    primaryHex: '#C4F135',
    secondaryHex: '#1DB954',
    glowHex: '#E5FF80',
  },
  {
    id: 'nocturnal-pulse',
    label: 'Nocturnal Pulse',
    primaryHex: '#6366F1',
    secondaryHex: '#06B6D4',
    glowHex: '#818CF8',
  },
  {
    id: 'warm-horizon',
    label: 'Warm Horizon',
    primaryHex: '#F59E0B',
    secondaryHex: '#EC4899',
    glowHex: '#FCD34D',
  },
  {
    id: 'velvet-drift',
    label: 'Velvet Drift',
    primaryHex: '#14B8A6',
    secondaryHex: '#8B5CF6',
    glowHex: '#5EEAD4',
  },
];

/**
 * Resolves the active user Sonic Aura profile, applying an explicit user preset if chosen
 * while preserving real psychoacoustic metrics (BPM, energy, valence, harmonics).
 */
export function resolveUserSonicAura(
  events: readonly ListenEvent[],
  recentTracks: readonly Track[] = [],
  preset: AuraPreset = 'auto'
): SonicAuraProfile {
  const base = computeSonicAura(events, recentTracks);
  if (!preset || preset === 'auto') return base;
  const chosen = AURA_PRESET_OPTIONS.find((opt) => opt.id === preset);
  if (!chosen) return base;
  return {
    ...base,
    primaryHex: chosen.primaryHex,
    secondaryHex: chosen.secondaryHex,
    glowHex: chosen.glowHex,
    label: chosen.label,
  };
}
