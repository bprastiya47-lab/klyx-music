import { BRAND } from '../brand/brand';
import type { Track } from '../types/music';
import type { HomeCurationCategoryId } from '../utils/homeCuration';

interface SynthTrackSpec {
  id: string;
  title: string;
  artist: string;
  genre: string;
  category: HomeCurationCategoryId;
  mood: string;
  bpm: number;
  duration: number;
  chords: number[][]; // MIDI note arrays per bar
  bassNotes: number[];
  style: 'lofi' | 'electronic' | 'jazz' | 'ambient' | 'hiphop' | 'pop';
}

const STUDIO_SPECS: SynthTrackSpec[] = [
  {
    id: 'takt-studio-01',
    title: 'Braun Tape 01 (Rain & Rhodes)',
    artist: `${BRAND.features.studio} Ensemble`,
    genre: 'Lo-Fi & Study',
    category: 'lofi',
    mood: 'Calm & Focus',
    bpm: 78,
    duration: 48,
    chords: [
      [53, 57, 60, 64, 67],
      [52, 55, 59, 62, 64],
      [50, 53, 57, 60, 64],
      [48, 52, 55, 59, 62],
    ],
    bassNotes: [41, 40, 38, 36],
    style: 'lofi',
  },
  {
    id: 'takt-studio-02',
    title: 'Dieter Pulse 124',
    artist: 'Kronberg Modular',
    genre: 'EDM & Electronic',
    category: 'edm-electronic',
    mood: 'Energetic Drive',
    bpm: 122,
    duration: 48,
    chords: [
      [57, 60, 64, 67],
      [53, 57, 60, 64],
      [50, 53, 57, 60],
      [52, 55, 59, 62],
    ],
    bassNotes: [45, 41, 38, 40],
    style: 'electronic',
  },
  {
    id: 'takt-studio-03',
    title: 'Midnight Study Desk',
    artist: 'Koto & Tape',
    genre: 'Lo-Fi & Study',
    category: 'lofi',
    mood: 'Late Night Chill',
    bpm: 72,
    duration: 52,
    chords: [
      [55, 59, 62, 66],
      [52, 55, 59, 62],
      [48, 52, 55, 59],
      [50, 54, 57, 60],
    ],
    bassNotes: [43, 40, 36, 38],
    style: 'lofi',
  },
  {
    id: 'takt-studio-04',
    title: 'Zurich Espresso Quartet',
    artist: 'Senn Acoustic Trio',
    genre: 'Jazz & Acoustic',
    category: 'rnb-soul',
    mood: 'Warm Lounge',
    bpm: 94,
    duration: 46,
    chords: [
      [50, 53, 57, 60, 64],
      [55, 59, 62, 65, 69],
      [48, 52, 55, 59, 62],
      [57, 61, 64, 67, 71],
    ],
    bassNotes: [38, 43, 36, 45],
    style: 'jazz',
  },
  {
    id: 'takt-studio-05',
    title: 'Concrete Boom Bap 90',
    artist: 'MPC Signal Unit',
    genre: 'Hip-Hop',
    category: 'rnb-soul',
    mood: 'Headnod Groove',
    bpm: 90,
    duration: 44,
    chords: [
      [51, 55, 58, 62],
      [48, 51, 55, 58],
      [53, 56, 60, 63],
      [58, 62, 65, 68],
    ],
    bassNotes: [39, 36, 41, 34],
    style: 'hiphop',
  },
  {
    id: 'takt-studio-06',
    title: 'Monolith Horizon Drift',
    artist: 'Aether Field Lab',
    genre: 'Ambient',
    category: 'lofi',
    mood: 'Deep Focus',
    bpm: 60,
    duration: 56,
    chords: [
      [48, 55, 60, 64, 71],
      [45, 52, 57, 60, 67],
      [41, 48, 53, 57, 64],
      [43, 50, 55, 59, 66],
    ],
    bassNotes: [36, 33, 29, 31],
    style: 'ambient',
  },
  {
    id: 'takt-studio-07',
    title: 'Glass Corridor Pop',
    artist: 'Nordic Stereo',
    genre: 'Pop Global',
    category: 'global-pop',
    mood: 'Uplifting Bright',
    bpm: 112,
    duration: 45,
    chords: [
      [52, 56, 59, 64],
      [49, 52, 56, 59],
      [57, 61, 64, 68],
      [59, 63, 66, 69],
    ],
    bassNotes: [40, 37, 45, 35],
    style: 'pop',
  },
  {
    id: 'takt-studio-08',
    title: 'Sub-Zero Dub Chords',
    artist: 'Taktgeber Berlin',
    genre: 'EDM & Electronic',
    category: 'edm-electronic',
    mood: 'Nocturnal Club',
    bpm: 118,
    duration: 48,
    chords: [
      [50, 53, 57, 60],
      [50, 53, 57, 62],
      [46, 50, 53, 57],
      [48, 52, 55, 58],
    ],
    bassNotes: [38, 38, 34, 36],
    style: 'electronic',
  },
  {
    id: 'takt-studio-09',
    title: 'Analog Blue Note',
    artist: 'Helvetia Vinyl Club',
    genre: 'Jazz & Acoustic',
    category: 'rnb-soul',
    mood: 'Velvet Midnight',
    bpm: 86,
    duration: 50,
    chords: [
      [53, 57, 60, 63],
      [46, 50, 53, 56],
      [55, 58, 62, 65],
      [48, 52, 55, 58],
    ],
    bassNotes: [41, 34, 43, 36],
    style: 'jazz',
  },
  {
    id: 'takt-studio-10',
    title: 'Dusty Cassette 84',
    artist: 'Sore Senja Collective',
    genre: 'Pop Indonesia',
    category: 'indo-pop',
    mood: 'Nostalgic Senja',
    bpm: 84,
    duration: 46,
    chords: [
      [57, 60, 64, 67, 71],
      [50, 53, 57, 60, 64],
      [55, 59, 62, 65],
      [48, 52, 55, 59],
    ],
    bassNotes: [45, 38, 43, 36],
    style: 'hiphop',
  },
  {
    id: 'takt-studio-11',
    title: 'Sunlight Over Concrete',
    artist: 'Atelier Indie',
    genre: 'Pop Indonesia',
    category: 'indo-pop',
    mood: 'Sunny Indie',
    bpm: 108,
    duration: 45,
    chords: [
      [55, 59, 62, 66],
      [50, 54, 57, 62],
      [52, 55, 59, 62],
      [48, 52, 55, 59],
    ],
    bassNotes: [43, 38, 40, 36],
    style: 'pop',
  },
  {
    id: 'takt-studio-12',
    title: 'Deep Focus Sine Field',
    artist: 'Oscillator 04',
    genre: 'Ambient',
    category: 'lofi',
    mood: 'Meditative Calm',
    bpm: 64,
    duration: 54,
    chords: [
      [50, 57, 62, 65, 69],
      [46, 53, 58, 62, 65],
      [48, 55, 60, 64, 67],
      [45, 52, 57, 60, 64],
    ],
    bassNotes: [38, 34, 36, 33],
    style: 'ambient',
  },
  {
    id: 'takt-studio-13',
    title: 'Velvet Jakarta Soul',
    artist: `${BRAND.features.studio} R&B Unit`,
    genre: 'R&B & Soul',
    category: 'rnb-soul',
    mood: 'Smooth Late Night',
    bpm: 88,
    duration: 48,
    chords: [
      [54, 57, 61, 64, 68],
      [52, 56, 59, 63, 66],
      [49, 52, 56, 59, 63],
      [51, 54, 58, 61, 64],
    ],
    bassNotes: [42, 40, 37, 39],
    style: 'jazz',
  },
  {
    id: 'takt-studio-14',
    title: 'Shibuya Arcade Overdrive',
    artist: 'KLYX OST Lab',
    genre: 'Anime & Game OST',
    category: 'anime-game-ost',
    mood: 'Heroic Synth',
    bpm: 128,
    duration: 46,
    chords: [
      [57, 60, 64, 69],
      [53, 57, 60, 65],
      [55, 59, 62, 67],
      [52, 55, 59, 64],
    ],
    bassNotes: [45, 41, 43, 40],
    style: 'electronic',
  },
  {
    id: 'takt-studio-15',
    title: 'Pantai Timur Skank 96',
    artist: 'Nusantara Dub Club',
    genre: 'Reggae & Ska',
    category: 'reggae-ska',
    mood: 'Island Chill',
    bpm: 96,
    duration: 48,
    chords: [
      [55, 59, 62, 67],
      [50, 54, 57, 62],
      [52, 55, 59, 64],
      [48, 52, 55, 60],
    ],
    bassNotes: [43, 38, 40, 36],
    style: 'pop',
  },
  {
    id: 'takt-studio-16',
    title: 'Senja Pantura Acoustic',
    artist: 'KLYX Nusantara Session',
    genre: 'Jawa & Sunda',
    category: 'jawa-sunda',
    mood: 'Warm Regional',
    bpm: 92,
    duration: 46,
    chords: [
      [50, 53, 57, 62],
      [48, 52, 55, 60],
      [46, 50, 53, 58],
      [45, 49, 52, 57],
    ],
    bassNotes: [38, 36, 34, 33],
    style: 'lofi',
  },
];

export const BUILTIN_STUDIO_CATEGORY_MAP: Record<string, HomeCurationCategoryId> =
  Object.fromEntries(STUDIO_SPECS.map((s) => [s.id, s.category]));

export const BUILTIN_STUDIO_TRACKS: Track[] = STUDIO_SPECS.map((s) => ({
  id: s.id,
  title: s.title,
  artist: s.artist,
  album: `${BRAND.features.studio} · ${s.mood}`,
  genre: s.genre,
  duration: s.duration,
  artworkUrl: null,
  artworkHdUrl: null,
  streamUrl: null,
  previewUrl: null,
  source: 'studio',
  bpm: s.bpm,
}));

export function getBuiltinTracksByCategory(category: HomeCurationCategoryId): Track[] {
  return BUILTIN_STUDIO_TRACKS.filter((t) => BUILTIN_STUDIO_CATEGORY_MAP[t.id] === category);
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Memory cache so each studio track WAV is synthesized at most once per session
const wavBlobCache = new Map<string, Blob>();

/**
 * Generates a genuinely musical, warm stereo 16-bit WAV Blob (22050 Hz)
 * for any built-in TAKT Studio track (0 KB external network usage).
 */
export function synthesizeStudioTrackBlob(trackId: string): Blob {
  const cached = wavBlobCache.get(trackId);
  if (cached) return cached;

  const spec = STUDIO_SPECS.find((s) => s.id === trackId) || STUDIO_SPECS[0];
  const sampleRate = 22050;
  const totalSamples = Math.floor(spec.duration * sampleRate);
  const numChannels = 2;
  const bytesPerSample = 2;
  const dataSize = totalSamples * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  // RIFF WAV header
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  const beatSec = 60 / spec.bpm;
  const barSec = beatSec * 4;
  const twoPi = Math.PI * 2;

  // Deterministic pseudo-random noise for soft brush hi-hat / vinyl warmth
  let seed = 1337 + trackId.charCodeAt(trackId.length - 1) * 97;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };

  // Precompute chord frequencies
  const chordFreqs = spec.chords.map((c) => c.map(midiToFreq));
  const bassFreqs = spec.bassNotes.map(midiToFreq);

  // Simple one-pole lowpass state for warm analog character
  let lpL = 0;
  let lpR = 0;
  const lpAlpha =
    spec.style === 'ambient' ? 0.14 : spec.style === 'lofi' ? 0.22 : 0.34;

  let offset = 44;
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const barIdx = Math.floor(t / barSec) % spec.chords.length;
    const barPos = (t % barSec) / barSec; // 0..1
    const beatPos = (t % beatSec) / beatSec; // 0..1
    const beatInBar = Math.floor((t % barSec) / beatSec); // 0..3
    const eighthPos = (t % (beatSec / 2)) / (beatSec / 2);

    // Master fade in / out
    let masterEnv = 1;
    if (t < 1.2) masterEnv = t / 1.2;
    else if (t > spec.duration - 2.0) masterEnv = Math.max(0, (spec.duration - t) / 2.0);

    // 1. Warm Rhodes / Pad Chords with gentle stereo detune
    const freqs = chordFreqs[barIdx];
    const chordAttack =
      spec.style === 'ambient'
        ? Math.sin(barPos * Math.PI)
        : Math.min(1, barPos * 28) * Math.exp(-barPos * (spec.style === 'electronic' ? 2.4 : 1.45));

    let padL = 0;
    let padR = 0;
    const lfo = Math.sin(twoPi * 0.45 * t) * 0.0018;
    for (let n = 0; n < freqs.length; n++) {
      const f = freqs[n];
      const phaseL = twoPi * f * (1 + lfo) * t;
      const phaseR = twoPi * f * (1 - lfo + 0.0011) * t;
      // Warm electric piano timbre (fundamental + soft 2nd harmonic)
      const voiceL = Math.sin(phaseL) + 0.22 * Math.sin(phaseL * 2) * Math.exp(-barPos * 3.5);
      const voiceR = Math.sin(phaseR) + 0.22 * Math.sin(phaseR * 2) * Math.exp(-barPos * 3.5);
      padL += voiceL;
      padR += voiceR;
    }
    const chordGain = (spec.style === 'ambient' ? 0.14 : 0.115) * chordAttack;
    padL *= chordGain;
    padR *= chordGain;

    // 2. Melodic Arpeggio / Pluck motif
    let arpL = 0;
    let arpR = 0;
    if (spec.style !== 'ambient') {
      const step = Math.floor(t / (beatSec / 2)) % freqs.length;
      const arpFreq = freqs[step] * 2;
      const arpEnv = Math.min(1, eighthPos * 35) * Math.exp(-eighthPos * 5.2);
      const arpWave = Math.sin(twoPi * arpFreq * t) * 0.075 * arpEnv;
      const pan = step % 2 === 0 ? 0.65 : 0.35;
      arpL = arpWave * pan;
      arpR = arpWave * (1 - pan);
    }

    // 3. Deep Analog Bass
    const bf = bassFreqs[barIdx];
    const bassEnv =
      spec.style === 'ambient'
        ? 0.6 + 0.4 * Math.sin(barPos * Math.PI)
        : Math.min(1, beatPos * 24) * Math.exp(-beatPos * (spec.style === 'electronic' ? 3.2 : 1.9));
    const bass =
      (Math.sin(twoPi * bf * t) * 0.24 + Math.sin(twoPi * bf * 2 * t) * 0.05) * bassEnv;

    // 4. Tactile Studio Percussion (Kick, Brush Snare, Closed Hat)
    let drumL = 0;
    let drumR = 0;
    if (spec.style !== 'ambient') {
      // Kick on beat 0 & 2 (or all 4 on electronic)
      const isKickBeat =
        spec.style === 'electronic'
          ? true
          : beatInBar === 0 || (spec.style === 'hiphop' && beatInBar === 2 && barPos > 0.55) || beatInBar === 2;
      if (isKickBeat && beatPos < 0.32) {
        const kEnv = Math.exp(-beatPos * 19);
        const kPitch = 44 + 85 * Math.exp(-beatPos * 34);
        const kick = Math.sin(twoPi * kPitch * (beatPos * beatSec)) * 0.28 * kEnv;
        drumL += kick;
        drumR += kick;
      }

      // Soft snare / rimshot on beats 1 & 3
      if ((beatInBar === 1 || beatInBar === 3) && beatPos < 0.25) {
        const sEnv = Math.exp(-beatPos * 24);
        const snare = (nextRand() * 0.14 + Math.sin(twoPi * 185 * t) * 0.08) * sEnv;
        drumL += snare * 0.95;
        drumR += snare * 1.05;
      }

      // Crisp rhythmic hi-hat on 8th notes
      if (eighthPos < 0.14) {
        const hEnv = Math.exp(-eighthPos * 42);
        const hat = nextRand() * 0.045 * hEnv;
        drumL += hat * 1.1;
        drumR += hat * 0.9;
      }
    }

    // Subtle analog tape floor for lofi/jazz
    const tapeNoise =
      spec.style === 'lofi' || spec.style === 'jazz' ? nextRand() * 0.0045 : 0;

    // Mix & apply warm analog one-pole filter
    const rawL = (padL + arpL + bass + drumL + tapeNoise) * masterEnv;
    const rawR = (padR + arpR + bass + drumR + tapeNoise) * masterEnv;

    lpL += lpAlpha * (rawL - lpL);
    lpR += lpAlpha * (rawR - lpR);

    // Soft tanh saturation to prevent clipping
    const outL = Math.tanh(lpL * 1.25);
    const outR = Math.tanh(lpR * 1.25);

    view.setInt16(offset, Math.max(-32767, Math.min(32767, Math.round(outL * 32767))), true);
    view.setInt16(offset + 2, Math.max(-32767, Math.min(32767, Math.round(outR * 32767))), true);
    offset += 4;
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  wavBlobCache.set(trackId, blob);
  return blob;
}

function writeAscii(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}
