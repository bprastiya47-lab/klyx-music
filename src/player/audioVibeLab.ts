import {
  DEFAULT_DSP_PRO_STATE,
  mapTenBandToFiveBandEq,
  type DspProState,
  type ReverbRoomType,
} from './dspPro';

/**
 * ReFourX v12 Real-Time Audio Vibe Lab:
 * - Full Web Audio DSP (Convolver Reverb, 8D Spatial Orbit LFO, 10-Band EQ, pitch-free speed) on Web/PC
 * - Native ExoPlayer speed + 5-band EQ mapping on Android APK
 * - Sleep Timer 15-second gentle cosine fade-out curve
 */

export type AudioVibePresetId =
  | 'normal'
  | 'slowed-reverb'
  | 'nightcore'
  | '8d-orbit'
  | 'concert-hall';

export interface AudioVibePresetSpec {
  id: AudioVibePresetId;
  label: string;
  shortDesc: string;
  playbackRate: number;
  preservePitch: boolean;
  reverbMix: number; // 0..100
  reverbRoom: ReverbRoomType;
  eightDEnabled: boolean;
  spatialWidth: number; // 0..100
  bassBoostDb: number; // 0..12
  gains10: readonly number[];
  androidNativeNote: string;
}

export const AUDIO_VIBE_PRESETS: readonly AudioVibePresetSpec[] = [
  {
    id: 'normal',
    label: 'Normal',
    shortDesc: 'Suara asli studio tanpa efek tambahan',
    playbackRate: 1.0,
    preservePitch: true,
    reverbMix: 0,
    reverbRoom: 'studio',
    eightDEnabled: false,
    spatialWidth: 0,
    bassBoostDb: 0,
    gains10: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    androidNativeNote: 'Kecepatan 1.0× & EQ flat pada ExoPlayer native',
  },
  {
    id: 'slowed-reverb',
    label: 'Slowed + Reverb',
    shortDesc: '0.86× hangat, syahdu, dan melayang',
    playbackRate: 0.86,
    preservePitch: false,
    reverbMix: 46,
    reverbRoom: 'hall',
    eightDEnabled: false,
    spatialWidth: 42,
    bassBoostDb: 2.5,
    gains10: [2.5, 2, 1, 0, -0.5, -1, -1.5, -2, -2, -2.5],
    androidNativeNote: 'ExoPlayer 0.86× + kurva EQ hangat 5-band (Reverb penuh di Web/PC)',
  },
  {
    id: 'nightcore',
    label: 'Nightcore',
    shortDesc: '1.18× cerah, cepat, dan penuh energi',
    playbackRate: 1.18,
    preservePitch: false,
    reverbMix: 10,
    reverbRoom: 'studio',
    eightDEnabled: false,
    spatialWidth: 24,
    bassBoostDb: 1,
    gains10: [1, 0.5, 0, 0, 0.5, 1.5, 2.5, 3, 2.5, 2],
    androidNativeNote: 'ExoPlayer 1.18× + kurva EQ treble cerah 5-band',
  },
  {
    id: '8d-orbit',
    label: '8D Orbit',
    shortDesc: 'Putaran audio spasial mengelilingi kepala',
    playbackRate: 1.0,
    preservePitch: true,
    reverbMix: 26,
    reverbRoom: 'studio',
    eightDEnabled: true,
    spatialWidth: 92,
    bassBoostDb: 1.5,
    gains10: [1.5, 1, 0, 0, 0.5, 1, 1.5, 1.5, 1, 0.5],
    androidNativeNote: 'EQ spasial 5-band di ExoPlayer (orbit 8D penuh di Web/PC)',
  },
  {
    id: 'concert-hall',
    label: 'Concert Hall',
    shortDesc: 'Gema megah & panggung akustik lebar',
    playbackRate: 1.0,
    preservePitch: true,
    reverbMix: 58,
    reverbRoom: 'hall',
    eightDEnabled: false,
    spatialWidth: 68,
    bassBoostDb: 2,
    gains10: [2, 1.5, 0.5, 0, 0.5, 1.5, 2, 2.5, 2, 1.5],
    androidNativeNote: 'EQ akustik panggung 5-band di ExoPlayer (Convolver penuh di Web/PC)',
  },
];

export function getAudioVibePreset(id: AudioVibePresetId): AudioVibePresetSpec {
  return AUDIO_VIBE_PRESETS.find((p) => p.id === id) ?? AUDIO_VIBE_PRESETS[0];
}

export function applyAudioVibePresetToState(
  base: DspProState,
  presetId: AudioVibePresetId
): DspProState {
  const spec = getAudioVibePreset(presetId);
  if (spec.id === 'normal') {
    return {
      ...DEFAULT_DSP_PRO_STATE,
      replayGainEnabled: base.replayGainEnabled,
      targetLufs: base.targetLufs,
    };
  }
  return {
    ...base,
    playbackRate: spec.playbackRate,
    preservePitch: spec.preservePitch,
    reverbMix: spec.reverbMix,
    reverbRoom: spec.reverbRoom,
    eightDEnabled: spec.eightDEnabled,
    spatialWidth: spec.spatialWidth,
    bassBoostDb: spec.bassBoostDb,
    lofiRadioEnabled: false,
    vocalDucking: 0,
    gains10: [...spec.gains10],
  };
}

export interface AndroidNativeVibeMapping {
  presetId: AudioVibePresetId;
  rate: number;
  bands5: [number, number, number, number, number];
  nativeNote: string;
}

export function mapVibePresetToAndroidNative(
  presetId: AudioVibePresetId
): AndroidNativeVibeMapping {
  const spec = getAudioVibePreset(presetId);
  return {
    presetId: spec.id,
    rate: spec.playbackRate,
    bands5: mapTenBandToFiveBandEq(spec.gains10),
    nativeNote: spec.androidNativeNote,
  };
}

/**
 * Clamp Smart Crossfade duration strictly to 0..12 seconds.
 */
export function clampSmartCrossfadeSec(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(12, Math.round(value)));
}

export const SLEEP_GENTLE_FADE_SEC = 15;

/**
 * Computes a gentle raised-cosine fade-out multiplier (`1.0` -> `0.0`) during the final
 * 15 seconds of Sleep Timer so music never cuts off abruptly.
 */
export function computeSleepFadeMultiplier(
  remainingSec: number,
  fadeWindowSec = SLEEP_GENTLE_FADE_SEC
): number {
  if (!Number.isFinite(remainingSec) || fadeWindowSec <= 0) return 1;
  if (remainingSec <= 0) return 0;
  if (remainingSec >= fadeWindowSec) return 1;
  const progress = Math.max(0, Math.min(1, remainingSec / fadeWindowSec));
  // Raised-cosine S-curve: smooth start, gentle landing near 0
  return Number((0.5 - 0.5 * Math.cos(Math.PI * progress)).toFixed(4));
}
