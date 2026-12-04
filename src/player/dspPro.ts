/**
 * TAKT v4.0 OMEGA DSP Pro Engine (Milestone 2.3).
 * - 10-Band Equalizer + AutoEQ Headphone Database
 * - FX Studio (Bass Boost, 3D Spatial, Reverb, Tempo/Pitch, Slowed+Reverb, Nightcore, 8D Audio)
 * - Karaoke Vocal Remover (0..100%)
 * - Focus & Ambience Sound Mixer (Rain, Cafe, Fireplace, Ocean, Brown/Pink/White Noise)
 * - A-B Loop & ReplayGain Loudness Normalization
 */

export const EQ_10_BAND_FREQUENCIES = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export interface AutoEqHeadphonePreset {
  id: string;
  brand: string;
  model: string;
  gains: number[]; // 10 bands (-12..+12 dB)
}

export const AUTO_EQ_HEADPHONE_PRESETS: readonly AutoEqHeadphonePreset[] = [
  { id: 'flat', brand: 'Reference', model: 'Flat Studio', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'sony-xm5', brand: 'Sony', model: 'WH-1000XM5 (Balanced)', gains: [-2.5, -3.0, -2.0, -0.5, 1.0, 1.5, 2.0, 1.5, 0.5, 0] },
  { id: 'airpods-pro-2', brand: 'Apple', model: 'AirPods Pro 2', gains: [0.5, 0, -0.5, 0, 0.5, 1.0, 1.5, 0.5, 0, 0.5] },
  { id: 'moondrop-chu-2', brand: 'Moondrop', model: 'Chu II (IEM)', gains: [1.0, 0.5, 0, -0.5, 0, 0.5, -1.0, 0, 0.5, 1.0] },
  { id: 'kz-zsn-pro', brand: 'KZ', model: 'ZSN Pro (V-Tame)', gains: [-1.5, -1.0, 0, 1.0, 1.5, 0.5, -2.5, -3.0, -1.5, 0] },
  { id: 'jbl-tune', brand: 'JBL', model: 'Tune Series', gains: [-2.0, -1.5, -0.5, 0.5, 1.0, 1.5, 1.0, 0.5, 0.5, 0] },
  { id: 'sennheiser-hd600', brand: 'Sennheiser', model: 'HD 600 (Sub-Lift)', gains: [3.5, 2.0, 0.5, 0, 0, 0, -0.5, 0, 0.5, 1.0] },
];

export type FxPresetId = 'normal' | 'slowed-reverb' | 'nightcore' | '8d-spatial' | 'bass-head' | 'karaoke';

export interface DspProState {
  gains10: number[];
  bassBoostDb: number; // 0..12
  spatialWidth: number; // 0..100
  reverbMix: number; // 0..100
  reverbRoom: 'room' | 'hall' | 'studio';
  playbackRate: number; // 0.5..2.0
  preservePitch: boolean;
  vocalDucking: number; // 0..100 (Karaoke vocal remover)
  eightDEnabled: boolean;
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
  replayGainEnabled: true,
  targetLufs: -14,
};

export function applyFxPreset(base: DspProState, preset: FxPresetId): DspProState {
  switch (preset) {
    case 'slowed-reverb':
      return { ...base, playbackRate: 0.84, preservePitch: false, reverbMix: 55, reverbRoom: 'hall', eightDEnabled: false };
    case 'nightcore':
      return { ...base, playbackRate: 1.24, preservePitch: false, reverbMix: 12, eightDEnabled: false };
    case '8d-spatial':
      return { ...base, spatialWidth: 85, reverbMix: 28, eightDEnabled: true };
    case 'bass-head':
      return { ...base, bassBoostDb: 8, gains10: [6, 5, 3, 1, 0, 0, 1, 1.5, 1, 0.5] };
    case 'karaoke':
      return { ...base, vocalDucking: 85, reverbMix: 18 };
    case 'normal':
    default:
      return { ...DEFAULT_DSP_PRO_STATE, gains10: [...base.gains10] };
  }
}

export type AmbienceId = 'rain' | 'cafe' | 'fireplace' | 'ocean' | 'brown-noise' | 'pink-noise' | 'white-noise';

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

export function computeReplayGainLinear(measuredLufs: number, targetLufs = -14): number {
  const deltaDb = Math.max(-12, Math.min(6, targetLufs - measuredLufs));
  return Number(Math.pow(10, deltaDb / 20).toFixed(4));
}
