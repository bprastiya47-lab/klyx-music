import type { SearchFilterMode, Track } from '../types/music';

/**
 * TAKT Music Psychology Engine (100% Globally Neutral):
 * Combines Russell's Circumplex Model of Affect (Valence x Arousal)
 * with Circadian Adaptation & pure user-behavior learning (zero regional bias).
 */
export interface PsychoacousticProfile {
  valence: number; // -1.0 (Melancholic/Reflective) to +1.0 (Uplifting/Euphoric)
  arousal: number; // -1.0 (Calm/Ambient) to +1.0 (High-Energy/Driving)
  estimatedBpm: number;
  quadrantLabel: string;
  moodDescriptor: string;
  recommendedFilter: SearchFilterMode;
  similarQuery: string;
}

export interface CircadianPhase {
  id: 'morning' | 'daytime' | 'evening' | 'nocturnal';
  label: string;
  subtitle: string;
  targetValence: number;
  targetArousal: number;
  targetBpmRange: string;
  neutralDiscoveryQuery: string;
  recommendedFilter: SearchFilterMode;
}

export function getCircadianPhase(date = new Date()): CircadianPhase {
  const hour = date.getHours();

  if (hour >= 5 && hour < 11) {
    return {
      id: 'morning',
      label: 'Ritme Pagi · Energi Bertahap',
      subtitle: 'Valensi cerah dengan tempo moderat untuk membangun fokus harian',
      targetValence: 0.45,
      targetArousal: 0.25,
      targetBpmRange: '98–118 BPM',
      neutralDiscoveryQuery: 'uplifting indie acoustic morning chill global',
      recommendedFilter: 'official',
    };
  }

  if (hour >= 11 && hour < 17) {
    return {
      id: 'daytime',
      label: 'Aliran Siang · Fokus & Ritme',
      subtitle: 'Keseimbangan tempo stabil dan energi produktif lintas genre dunia',
      targetValence: 0.3,
      targetArousal: 0.52,
      targetBpmRange: '108–126 BPM',
      neutralDiscoveryQuery: 'deep focus electronic groove global hits',
      recommendedFilter: 'trending',
    };
  }

  if (hour >= 17 && hour < 22) {
    return {
      id: 'evening',
      label: 'Senja & Transisi · Hangat & Organik',
      subtitle: 'Penurunan intensitas bertahap dengan tekstur akustik dan synth hangat',
      targetValence: 0.15,
      targetArousal: -0.15,
      targetBpmRange: '84–106 BPM',
      neutralDiscoveryQuery: 'warm indie soul acoustic sunset session',
      recommendedFilter: 'acoustic',
    };
  }

  return {
    id: 'nocturnal',
    label: 'Ruang Malam · Ambient & Tenang',
    subtitle: 'Arousal rendah, reverb luas, dan ketukan presisi untuk relaksasi malam',
    targetValence: -0.05,
    targetArousal: -0.58,
    targetBpmRange: '66–88 BPM',
    neutralDiscoveryQuery: 'nocturnal ambient slowed reverb lofi chill',
    recommendedFilter: 'instrumental',
  };
}

function hashNormalized(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (Math.abs(h) % 1000) / 1000;
}

/**
 * Infers a Circumplex Model profile (Valence x Arousal + BPM) from track semantics
 * with zero geographic assumptions.
 */
export function analyzeTrackPsychology(track: Track): PsychoacousticProfile {
  const hay = `${track.title} ${track.artist} ${track.genre} ${track.album || ''}`.toLowerCase();
  const seed = hashNormalized(track.id);

  let valence = (seed - 0.5) * 0.35;
  let arousal = ((seed * 7.3) % 1 - 0.5) * 0.35;
  let bpm = track.bpm || Math.round(92 + seed * 32);
  let filter: SearchFilterMode = 'all';

  if (/(house|club|edm|techno|trance|drum|bass|remix|dance|synthwave|phonk|hyper)/.test(hay)) {
    arousal += 0.62;
    valence += 0.25;
    bpm = track.bpm || Math.round(120 + seed * 16);
    filter = 'remix';
  } else if (/(slowed|reverb|ambient|sleep|night|dream|rain|ethereal|drift|midnight)/.test(hay)) {
    arousal -= 0.62;
    valence -= 0.12;
    bpm = track.bpm || Math.round(66 + seed * 18);
    filter = 'remix';
  } else if (/(lofi|lo-fi|instrumental|study|focus|beats|piano|jazz|chillhop|minimal)/.test(hay)) {
    arousal -= 0.38;
    valence += 0.12;
    bpm = track.bpm || Math.round(74 + seed * 18);
    filter = 'instrumental';
  } else if (/(acoustic|unplugged|live|session|folk|ballad|stripped|guitar)/.test(hay)) {
    arousal -= 0.22;
    valence += 0.08;
    bpm = track.bpm || Math.round(78 + seed * 24);
    filter = 'acoustic';
  } else if (/(indie|alternative|shoegaze|post-punk|art|wave)/.test(hay)) {
    arousal += 0.1;
    valence -= 0.05;
    bpm = track.bpm || Math.round(96 + seed * 24);
    filter = 'official';
  } else if (/(rock|metal|punk|rap|hip hop|trap|funk)/.test(hay)) {
    arousal += 0.48;
    valence += 0.05;
    bpm = track.bpm || Math.round(112 + seed * 28);
    filter = 'trending';
  }

  valence = Math.max(-1, Math.min(1, valence));
  arousal = Math.max(-1, Math.min(1, arousal));

  let quadrantLabel: string;
  let moodDescriptor: string;
  let moodKeywords: string;

  if (valence >= 0 && arousal >= 0) {
    quadrantLabel = 'Energik & Cerah';
    moodDescriptor = 'Arousal tinggi · Valensi positif';
    moodKeywords = bpm >= 118 ? 'energetic electronic house synthwave' : 'uplifting global pop indie groove';
  } else if (valence >= 0 && arousal < 0) {
    quadrantLabel = 'Hangat & Tenang';
    moodDescriptor = 'Arousal rendah · Valensi nyaman';
    moodKeywords = filter === 'acoustic' ? 'warm acoustic unplugged live session' : 'warm chill lofi ambient beats';
  } else if (valence < 0 && arousal >= 0) {
    quadrantLabel = 'Intens & Dinamis';
    moodDescriptor = 'Arousal tinggi · Tekstur ekspresif';
    moodKeywords = 'dark electronic alternative driving rhythm';
  } else {
    quadrantLabel = 'Atmosferik & Reflektif';
    moodDescriptor = 'Arousal rendah · Ruang sunyi';
    moodKeywords = 'atmospheric ambient slowed reverb dreamy indie';
  }

  // Build a globally neutral similarity query combining artist nuance + psychoacoustic mood
  const cleanArtist = track.artist
    .replace(/\s*(official|music|channel|vevo|topic)$/i, '')
    .split(/[,&]|feat\.|ft\./i)[0]
    .trim();

  const similarQuery =
    track.source === 'studio'
      ? `${moodKeywords} instrumental`
      : `${cleanArtist} ${moodKeywords}`.trim();

  return {
    valence,
    arousal,
    estimatedBpm: bpm,
    quadrantLabel,
    moodDescriptor,
    recommendedFilter: filter,
    similarQuery,
  };
}

/**
 * Computes a listener's behavioral Circumplex centroid purely from their own listening history,
 * smoothly blended with the current Circadian phase (never using geographic assumptions).
 */
export function computeListenerCircumplexState(
  recentlyPlayed: Track[],
  date = new Date()
): {
  phase: CircadianPhase;
  blendedValence: number;
  blendedArousal: number;
  preferredBpm: number;
  adaptationLabel: string;
  isPersonalized: boolean;
} {
  const phase = getCircadianPhase(date);

  if (recentlyPlayed.length === 0) {
    const defaultBpm =
      phase.id === 'nocturnal' ? 78 : phase.id === 'evening' ? 94 : phase.id === 'morning' ? 108 : 118;
    return {
      phase,
      blendedValence: phase.targetValence,
      blendedArousal: phase.targetArousal,
      preferredBpm: defaultBpm,
      adaptationLabel: 'Adaptasi Sirkadian Global (Netral)',
      isPersonalized: false,
    };
  }

  const sample = recentlyPlayed.slice(0, 8).map(analyzeTrackPsychology);
  const avgValence = sample.reduce((s, p) => s + p.valence, 0) / sample.length;
  const avgArousal = sample.reduce((s, p) => s + p.arousal, 0) / sample.length;
  const avgBpm = Math.round(sample.reduce((s, p) => s + p.estimatedBpm, 0) / sample.length);

  // 65% user's own behavioral history + 35% circadian rhythm
  const blendedValence = avgValence * 0.65 + phase.targetValence * 0.35;
  const blendedArousal = avgArousal * 0.65 + phase.targetArousal * 0.35;

  return {
    phase,
    blendedValence,
    blendedArousal,
    preferredBpm: avgBpm,
    adaptationLabel: `Circumplex · Pola Dengar Anda (${recentlyPlayed.length} trek)`,
    isPersonalized: true,
  };
}

/**
 * Ranks a global pool of tracks by closeness to the listener's Circadian x Circumplex target.
 */
export function rankTracksByPsychology(
  tracks: Track[],
  recentlyPlayed: Track[],
  date = new Date()
): Track[] {
  const state = computeListenerCircumplexState(recentlyPlayed, date);
  const recentIds = new Set(recentlyPlayed.slice(0, 3).map((t) => t.id));

  return [...tracks].sort((a, b) => {
    const pa = analyzeTrackPsychology(a);
    const pb = analyzeTrackPsychology(b);

    const distA =
      Math.hypot(pa.valence - state.blendedValence, pa.arousal - state.blendedArousal) +
      (recentIds.has(a.id) ? 0.35 : 0);
    const distB =
      Math.hypot(pb.valence - state.blendedValence, pb.arousal - state.blendedArousal) +
      (recentIds.has(b.id) ? 0.35 : 0);

    return distA - distB;
  });
}
