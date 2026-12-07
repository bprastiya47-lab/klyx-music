/**
 * TAKT v4.3 DSP Pro Engine:
 * - Real 10-Band Equalizer (32Hz – 16kHz) + AutoEQ Headphone Presets
 * - FX Studio (Bass Boost, Reverb Room/Hall/Studio, 8D Spatial LFO, Slowed+Reverb, Nightcore, Lo-Fi Radio)
 * - Karaoke Vocal Remover (0..100% center-channel phase cancellation)
 * - Focus & Ambience Sound Mixer (Rain, Cafe, Fireplace, Ocean, Brown/Pink Noise)
 * - Real A-B Loop & ReplayGain Loudness Normalization
 */

export const EQ_10_BAND_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export const EQ_10_BAND_LABELS = ['32', '64', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'] as const;

export interface AutoEqHeadphonePreset {
  id: string;
  brand: string;
  model: string;
  gains: number[]; // 10 bands (-12..+12 dB)
}

export const AUTO_EQ_HEADPHONE_PRESETS: readonly AutoEqHeadphonePreset[] = [
  { id: 'flat', brand: 'Flat', model: 'Netral', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'sony-xm5', brand: 'Sony', model: 'WH-1000XM5', gains: [-2.5, -3.0, -2.0, -0.5, 1.0, 1.5, 2.0, 1.5, 0.5, 0] },
  { id: 'airpods-pro-2', brand: 'AirPods', model: 'Pro', gains: [0.5, 0, -0.5, 0, 0.5, 1.0, 1.5, 0.5, 0, 0.5] },
  { id: 'moondrop-chu-2', brand: 'Moondrop', model: 'Chu II', gains: [1.0, 0.5, 0, -0.5, 0, 0.5, -1.0, 0, 0.5, 1.0] },
  { id: 'kz-zsn-pro', brand: 'KZ', model: 'ZSN Pro', gains: [-1.5, -1.0, 0, 1.0, 1.5, 0.5, -2.5, -3.0, -1.5, 0] },
  { id: 'jbl-bass', brand: 'JBL', model: 'Bass', gains: [4.5, 3.5, 2.0, 0.5, -0.5, 0, 1.0, 1.5, 1.0, 0.5] },
  { id: 'sennheiser-hd600', brand: 'Sennheiser', model: 'HD600', gains: [3.5, 2.0, 0.5, 0, 0, 0, -0.5, 0, 0.5, 1.0] },
  { id: 'studio-vocal', brand: 'Studio', model: 'Vocal', gains: [-2.0, -1.0, 0, 1.5, 3.0, 3.5, 2.5, 1.5, 0.5, 0] },
];

export type FxPresetId =
  | 'normal'
  | 'slowed-reverb'
  | 'nightcore'
  | '8d-spatial'
  | 'lofi-radio'
  | 'bass-head'
  | 'karaoke';

export type ReverbRoomType = 'room' | 'hall' | 'studio';

export interface DspProState {
  gains10: number[];
  bassBoostDb: number; // 0..12
  spatialWidth: number; // 0..100
  reverbMix: number; // 0..100
  reverbRoom: ReverbRoomType;
  playbackRate: number; // 0.5..2.0
  preservePitch: boolean;
  vocalDucking: number; // 0..100 (Karaoke vocal remover)
  eightDEnabled: boolean;
  lofiRadioEnabled: boolean;
  replayGainEnabled: boolean;
  targetLufs: number; // default -14
}

export const DEFAULT_DSP_PRO_STATE: DspProState = {
  gains10: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  bassBoostDb: 0,
  spatialWidth: 0,
  reverbMix: 0,
  reverbRoom: 'studio',
  playbackRate: 1.0,
  preservePitch: true,
  vocalDucking: 0,
  eightDEnabled: false,
  lofiRadioEnabled: false,
  replayGainEnabled: true,
  targetLufs: -14,
};

export function applyFxPreset(base: DspProState, preset: FxPresetId): DspProState {
  switch (preset) {
    case 'slowed-reverb':
      return {
        ...base,
        playbackRate: 0.85,
        preservePitch: false,
        reverbMix: 55,
        reverbRoom: 'hall',
        eightDEnabled: false,
        lofiRadioEnabled: false,
      };
    case 'nightcore':
      return {
        ...base,
        playbackRate: 1.22,
        preservePitch: false,
        reverbMix: 12,
        eightDEnabled: false,
        lofiRadioEnabled: false,
      };
    case '8d-spatial':
      return {
        ...base,
        playbackRate: 1.0,
        spatialWidth: 88,
        reverbMix: 28,
        reverbRoom: 'hall',
        eightDEnabled: true,
        lofiRadioEnabled: false,
      };
    case 'lofi-radio':
      return {
        ...base,
        playbackRate: 0.96,
        preservePitch: true,
        reverbMix: 18,
        reverbRoom: 'room',
        eightDEnabled: false,
        lofiRadioEnabled: true,
        gains10: [-3, -1, 1.5, 2.5, 2, 1, -1.5, -3.5, -5, -6],
      };
    case 'bass-head':
      return {
        ...base,
        bassBoostDb: 8,
        lofiRadioEnabled: false,
        gains10: [6, 5, 3, 1, 0, 0, 1, 1.5, 1, 0.5],
      };
    case 'karaoke':
      return {
        ...base,
        vocalDucking: 85,
        reverbMix: 18,
        reverbRoom: 'studio',
        lofiRadioEnabled: false,
      };
    case 'normal':
    default:
      return { ...DEFAULT_DSP_PRO_STATE, gains10: [...base.gains10] };
  }
}

export function mapTenBandToFiveBandEq(gains10: readonly number[]): [number, number, number, number, number] {
  const safe = (idx: number) => (typeof gains10[idx] === 'number' && Number.isFinite(gains10[idx]) ? gains10[idx] : 0);
  return [
    Math.round(((safe(0) + safe(1)) / 2) * 2) / 2,
    Math.round(((safe(2) + safe(3)) / 2) * 2) / 2,
    Math.round(((safe(4) + safe(5)) / 2) * 2) / 2,
    Math.round(((safe(6) + safe(7)) / 2) * 2) / 2,
    Math.round(((safe(8) + safe(9)) / 2) * 2) / 2,
  ];
}

/**
 * Generates deterministic procedural stereo Impulse Response samples for Web Audio ConvolverNode.
 */
export function generateImpulseResponseSamples(
  sampleRate: number,
  room: ReverbRoomType
): { left: Float32Array; right: Float32Array; length: number } {
  const durationSec = room === 'hall' ? 2.6 : room === 'room' ? 1.35 : 0.75;
  const decay = room === 'hall' ? 2.4 : room === 'room' ? 3.2 : 4.2;
  const length = Math.max(1024, Math.floor(sampleRate * durationSec));
  const left = new Float32Array(length);
  const right = new Float32Array(length);

  // Deterministic LCG PRNG so reverb impulse is smooth & reproducible
  let seedL = room === 'hall' ? 1337 : room === 'room' ? 4242 : 7777;
  let seedR = seedL + 9973;
  const nextRand = (s: number) => (Math.imul(1664525, s) + 1013904223) >>> 0;

  for (let i = 0; i < length; i++) {
    const t = i / length;
    const env = Math.pow(1 - t, decay);
    seedL = nextRand(seedL);
    seedR = nextRand(seedR);
    const nL = (seedL / 0xffffffff) * 2 - 1;
    const nR = (seedR / 0xffffffff) * 2 - 1;
    left[i] = nL * env;
    right[i] = nR * env;
  }

  return { left, right, length };
}

export type AmbienceId =
  | 'rain'
  | 'cafe'
  | 'fireplace'
  | 'ocean'
  | 'brown-noise'
  | 'pink-noise'
  | 'white-noise';

export interface AmbienceMixState {
  volumes: Record<AmbienceId, number>; // 0..100
}

export const DEFAULT_AMBIENCE_MIX: AmbienceMixState = {
  volumes: {
    rain: 0,
    cafe: 0,
    fireplace: 0,
    ocean: 0,
    'brown-noise': 0,
    'pink-noise': 0,
    'white-noise': 0,
  },
};

export interface ABLoopState {
  enabled: boolean;
  pointASec: number | null;
  pointBSec: number | null;
}

export function normalizeABLoop(pointA: number | null, pointB: number | null, durationSec: number): ABLoopState {
  if (pointA === null || pointB === null || durationSec <= 0) {
    return { enabled: false, pointASec: pointA, pointBSec: pointB };
  }
  const a = Math.max(0, Math.min(durationSec, pointA));
  const b = Math.max(0, Math.min(durationSec, pointB));
  if (Math.abs(b - a) < 1) {
    return { enabled: false, pointASec: a, pointBSec: null };
  }
  return {
    enabled: true,
    pointASec: Math.min(a, b),
    pointBSec: Math.max(a, b),
  };
}

export function shouldTriggerABLoop(currentTimeSec: number, loop: ABLoopState): boolean {
  if (!loop.enabled || loop.pointASec === null || loop.pointBSec === null) return false;
  if (loop.pointBSec <= loop.pointASec) return false;
  return currentTimeSec >= loop.pointBSec - 0.12;
}

export function computeReplayGainLinear(measuredLufs: number, targetLufs = -14): number {
  const deltaDb = Math.max(-12, Math.min(6, targetLufs - measuredLufs));
  return Number(Math.pow(10, deltaDb / 20).toFixed(4));
}
