/**
 * TAKT v4.3 DSP Pro Engine:
 * - Real 10-Band Equalizer (32Hz – 16kHz) + AutoEQ Headphone Presets
 * - FX Studio (Bass Boost, Reverb Room/Hall/Studio, 8D Spatial LFO, Slowed+Reverb, Nightcore, Lo-Fi Radio)
 * - Karaoke Vocal Remover (0..100% center-channel phase cancellation)
 * - Focus & Ambience Sound Mixer (Rain, Cafe, Fireplace, Ocean, Brown/Pink Noise)
 * - Real A-B Loop & ReplayGain Loudness Normalization
 */

import { generateAcousticRoomImpulse } from '../features/v9/audio/proAudioDspEngine';
import { readSafeStorage, writeSafeStorage } from '../utils/safeStorage';

export const EQ_10_BAND_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export const EQ_10_BAND_LABELS = ['32', '64', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'] as const;

export type AudioOutputCategory = 'speaker' | 'wired' | 'bluetooth';

export const AUDIO_OUTPUT_CATEGORY_LABELS: Record<AudioOutputCategory, string> = {
  speaker: 'Speaker Perangkat',
  wired: 'Headphone Kabel / IEM',
  bluetooth: 'Bluetooth / TWS',
};

export interface AutoEqHeadphonePreset {
  id: string;
  brand: string;
  model: string;
  outputCategory?: AudioOutputCategory;
  gains: number[]; // 10 bands (-12..+12 dB)
}

export const AUTO_EQ_HEADPHONE_PRESETS: readonly AutoEqHeadphonePreset[] = [
  { id: 'flat', brand: 'Flat', model: 'Netral', outputCategory: 'speaker', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'sony-xm5', brand: 'Sony', model: 'WH-1000XM5', outputCategory: 'bluetooth', gains: [-2.5, -3.0, -2.0, -0.5, 1.0, 1.5, 2.0, 1.5, 0.5, 0] },
  { id: 'sony-wf-xm5', brand: 'Sony', model: 'WF-1000XM5', outputCategory: 'bluetooth', gains: [-1.5, -2.0, -1.0, 0, 0.5, 1.0, 2.0, 1.5, 1.0, 0.5] },
  { id: 'airpods-pro-2', brand: 'AirPods', model: 'Pro 2', outputCategory: 'bluetooth', gains: [0.5, 0, -0.5, 0, 0.5, 1.0, 1.5, 0.5, 0, 0.5] },
  { id: 'galaxy-buds-2-pro', brand: 'Samsung', model: 'Galaxy Buds2 Pro', outputCategory: 'bluetooth', gains: [-1.0, -0.5, 0, 0.5, 0.5, 0, -1.0, -1.5, 0.5, 0] },
  { id: 'soundcore-liberty-4', brand: 'Soundcore', model: 'Liberty 4', outputCategory: 'bluetooth', gains: [-2.5, -2.0, -1.0, 0.5, 1.0, 1.0, 0.5, -1.5, -2.0, 0] },
  { id: 'bose-qc-ultra', brand: 'Bose', model: 'QC Ultra', outputCategory: 'bluetooth', gains: [-2.0, -1.5, -0.5, 0.5, 1.0, 1.0, 1.5, 0.5, 0, 0.5] },
  { id: 'moondrop-chu-2', brand: 'Moondrop', model: 'Chu II', outputCategory: 'wired', gains: [1.0, 0.5, 0, -0.5, 0, 0.5, -1.0, 0, 0.5, 1.0] },
  { id: 'kz-zsn-pro', brand: 'KZ', model: 'ZSN Pro', outputCategory: 'wired', gains: [-1.5, -1.0, 0, 1.0, 1.5, 0.5, -2.5, -3.0, -1.5, 0] },
  { id: 'salnotes-zero', brand: '7Hz', model: 'Salnotes Zero', outputCategory: 'wired', gains: [2.0, 1.5, 0.5, 0, 0, 0, -0.5, -1.0, 0, 0.5] },
  { id: 'ath-m50x', brand: 'Audio-Technica', model: 'ATH-M50x', outputCategory: 'wired', gains: [-1.5, -1.0, 0, 1.0, 1.5, 0.5, -0.5, 1.0, -1.0, 0] },
  { id: 'sennheiser-hd600', brand: 'Sennheiser', model: 'HD600', outputCategory: 'wired', gains: [3.5, 2.0, 0.5, 0, 0, 0, -0.5, 0, 0.5, 1.0] },
  { id: 'jbl-bass', brand: 'JBL', model: 'Bass / TWS', outputCategory: 'bluetooth', gains: [4.5, 3.5, 2.0, 0.5, -0.5, 0, 1.0, 1.5, 1.0, 0.5] },
  { id: 'phone-speaker-clarity', brand: 'Speaker', model: 'Ponsel Jernih', outputCategory: 'speaker', gains: [-2.0, 0.5, 2.0, 1.5, 1.0, 1.5, 2.0, 1.0, 0.5, 0] },
  { id: 'laptop-speaker-warm', brand: 'Speaker', model: 'Laptop Hangat', outputCategory: 'speaker', gains: [1.5, 2.5, 2.0, 1.0, 0, 0.5, 1.0, 0.5, 0, -0.5] },
  { id: 'studio-vocal', brand: 'Studio', model: 'Vocal Reference', outputCategory: 'wired', gains: [-2.0, -1.0, 0, 1.5, 3.0, 3.5, 2.5, 1.5, 0.5, 0] },
];

export type ParametricFilterType = 'peaking' | 'lowshelf' | 'highshelf';

export interface ParametricEqBand {
  id: string;
  frequency: number; // 20..20000 Hz
  q: number; // 0.3..10
  gainDb: number; // -12..+12 dB
  type: ParametricFilterType;
  enabled: boolean;
}

export const DEFAULT_PARAMETRIC_EQ_BANDS: readonly ParametricEqBand[] = [
  { id: 'peq-1', frequency: 65, q: 0.8, gainDb: 0, type: 'lowshelf', enabled: true },
  { id: 'peq-2', frequency: 250, q: 1.2, gainDb: 0, type: 'peaking', enabled: true },
  { id: 'peq-3', frequency: 1000, q: 1.4, gainDb: 0, type: 'peaking', enabled: true },
  { id: 'peq-4', frequency: 3600, q: 1.4, gainDb: 0, type: 'peaking', enabled: true },
  { id: 'peq-5', frequency: 10500, q: 0.8, gainDb: 0, type: 'highshelf', enabled: true },
];

export function sanitizeParametricEqBand(band: ParametricEqBand): ParametricEqBand {
  const safeType: ParametricFilterType =
    band.type === 'lowshelf' || band.type === 'highshelf' || band.type === 'peaking'
      ? band.type
      : 'peaking';
  return {
    id: band.id || 'peq-band',
    frequency: Math.max(20, Math.min(20000, Math.round(Number.isFinite(band.frequency) ? band.frequency : 1000))),
    q: Number(Math.max(0.3, Math.min(10, Number.isFinite(band.q) ? band.q : 1.2)).toFixed(2)),
    gainDb: Number(
      Math.max(-12, Math.min(12, Math.round((Number.isFinite(band.gainDb) ? band.gainDb : 0) * 2) / 2)).toFixed(1)
    ),
    type: safeType,
    enabled: Boolean(band.enabled),
  };
}

export type FxPresetId =
  | 'normal'
  | 'slowed-reverb'
  | 'nightcore'
  | '8d-spatial'
  | 'concert-hall'
  | 'lofi-radio'
  | 'bass-head'
  | 'karaoke'
  | 'enhance-dialogue';

export type ReverbRoomType = 'room' | 'hall' | 'studio' | 'car-cabin';

export interface DspProState {
  gains10: number[];
  bassBoostDb: number; // 0..12
  spatialWidth: number; // 0..100
  reverbMix: number; // 0..100
  reverbRoom: ReverbRoomType;
  playbackRate: number; // 0.5..2.0
  preservePitch: boolean;
  vocalDucking: number; // 0..100 (Sing Mode / Karaoke vocal reducer)
  enhanceDialogueEnabled?: boolean;
  eightDEnabled: boolean;
  lofiRadioEnabled: boolean;
  replayGainEnabled: boolean;
  targetLufs: number; // default -14
  parametricEnabled?: boolean;
  parametricBands?: ParametricEqBand[];
  abBypassEnabled?: boolean;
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
  enhanceDialogueEnabled: false,
  eightDEnabled: false,
  lofiRadioEnabled: false,
  replayGainEnabled: true,
  targetLufs: -14,
  parametricEnabled: false,
  parametricBands: DEFAULT_PARAMETRIC_EQ_BANDS.map((b) => ({ ...b })),
  abBypassEnabled: false,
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
    case 'concert-hall':
      return {
        ...base,
        playbackRate: 1.0,
        preservePitch: true,
        spatialWidth: 68,
        reverbMix: 58,
        reverbRoom: 'hall',
        eightDEnabled: false,
        lofiRadioEnabled: false,
        gains10: [2, 1.5, 0.5, 0, 0.5, 1.5, 2, 2.5, 2, 1.5],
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
        enhanceDialogueEnabled: false,
        reverbMix: 18,
        reverbRoom: 'studio',
        lofiRadioEnabled: false,
      };
    case 'enhance-dialogue':
      return {
        ...base,
        vocalDucking: 0,
        enhanceDialogueEnabled: true,
        reverbMix: 0,
        spatialWidth: 0,
        eightDEnabled: false,
        lofiRadioEnabled: false,
        gains10: [-4.0, -3.0, -2.0, -1.5, 1.0, 2.5, 4.0, 3.5, 1.5, -1.0],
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
  return generateAcousticRoomImpulse(sampleRate, room);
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

// ============================================================================
// Pillar 3: Smart Volume Leveling, Adaptive Night Comfort (>22:00),
// Per-Bluetooth Device EQ Profiles, Long-Track Auto-Resume (>15m) & Song Memory Pins
// ============================================================================

/**
 * Computes smooth Smart Volume Leveling gain from live RMS energy (`0..1`) toward a comfortable
 * reference loudness (`targetRms = 0.18`), preventing jarring volume jumps between tracks.
 */
export function computeSmartLevelingGain(
  measuredRms: number,
  targetRms = 0.18
): number {
  if (!Number.isFinite(measuredRms) || measuredRms <= 0.005) return 1;
  const raw = targetRms / measuredRms;
  // Softly compress extreme corrections and clamp cleanly to avoid noise floor pumping or clipping
  const blended = 1 + (raw - 1) * 0.65;
  return Number(Math.max(0.58, Math.min(1.42, blended)).toFixed(3));
}

/**
 * Returns `true` during late-night hours (>= 22:00 or < 06:00 local time) for Adaptive Night Comfort Mode.
 */
export function isNightComfortHours(now = new Date()): boolean {
  const h = now.getHours();
  return h >= 22 || h < 6;
}

/**
 * Softens harsh treble frequencies (4 kHz, 8 kHz, 16 kHz) when Adaptive Night Comfort Mode is active,
 * preserving vocal warmth while preventing ear fatigue at night.
 */
export function applyNightComfortEqTrim(gains10: readonly number[], active: boolean): number[] {
  const base = gains10.length === 10 ? [...gains10] : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  if (!active) return base;
  const trim = [0, 0.5, 0.4, 0, 0, -0.5, -1.5, -2.8, -4.5, -6.5];
  return base.map((g, idx) =>
    Number(Math.max(-12, Math.min(12, g + (trim[idx] ?? 0))).toFixed(2))
  );
}

// --- Per-Bluetooth / Audio Output Device EQ & Booster Profiles ---

export interface BluetoothDeviceEqProfile {
  deviceKey: string;
  deviceLabel: string;
  gains10: number[];
  boostPercent: number;
  updatedAt: number;
}

const BT_EQ_PROFILES_KEY = 'klyx_device_eq_profiles_v1';
let memoryBtProfiles: Record<string, BluetoothDeviceEqProfile> = {};

export function normalizeAudioDeviceKey(label: string): string {
  return (
    label
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 64) || 'default-speaker'
  );
}

export function loadDeviceEqProfiles(): Record<string, BluetoothDeviceEqProfile> {
  try {
    const raw = readSafeStorage(BT_EQ_PROFILES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, BluetoothDeviceEqProfile>;
      if (parsed && typeof parsed === 'object') {
        memoryBtProfiles = parsed;
        return { ...parsed };
      }
    }
  } catch {
    // Fallback to memory
  }
  return { ...memoryBtProfiles };
}

export function saveDeviceEqProfile(
  deviceLabel: string,
  gains10: readonly number[],
  boostPercent = 100
): BluetoothDeviceEqProfile {
  const key = normalizeAudioDeviceKey(deviceLabel);
  const profile: BluetoothDeviceEqProfile = {
    deviceKey: key,
    deviceLabel: deviceLabel.trim().slice(0, 64) || 'Default Output',
    gains10: gains10.length === 10 ? [...gains10] : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    boostPercent: Math.max(100, Math.min(200, Math.round(boostPercent))),
    updatedAt: Date.now(),
  };
  const all = loadDeviceEqProfiles();
  all[key] = profile;
  memoryBtProfiles = { ...all };
  writeSafeStorage(BT_EQ_PROFILES_KEY, JSON.stringify(all));
  return profile;
}

export function getDeviceEqProfile(deviceLabel: string): BluetoothDeviceEqProfile | null {
  const key = normalizeAudioDeviceKey(deviceLabel);
  const all = loadDeviceEqProfiles();
  return all[key] ?? null;
}

/**
 * Classifies an audio output device label into `bluetooth`, `wired`, or `speaker`.
 */
export function classifyAudioOutputCategory(deviceLabel: string): AudioOutputCategory {
  const lower = (deviceLabel || '').toLowerCase();
  if (
    /(bluetooth|airpods|buds|tws|wireless|wf-|wh-|xm4|xm5|bose|soundcore|anker|jabra|beats|marshall|galaxy buds|freebuds|earfun|edifier|sony\s+wh|sony\s+wf|hands-free)/i.test(
      lower
    )
  ) {
    return 'bluetooth';
  }
  if (
    /(headphone|headset|earphone|iem|wired|3\.5|aux|jack|usb\s*dac|dongle|moondrop|kz|sennheiser|audio-technica|ath-|salnotes|truthear|tangzu|line\s*out)/i.test(
      lower
    )
  ) {
    return 'wired';
  }
  return 'speaker';
}

/**
 * Recommends the best curated AutoEQ preset for a detected output label & category.
 */
export function recommendAutoEqForOutput(
  deviceLabel: string,
  explicitCategory?: AudioOutputCategory
): AutoEqHeadphonePreset {
  const lower = (deviceLabel || '').toLowerCase();
  const byId = (id: string) =>
    AUTO_EQ_HEADPHONE_PRESETS.find((p) => p.id === id) ?? AUTO_EQ_HEADPHONE_PRESETS[0];

  if (/wf-1000|wf1000/.test(lower)) return byId('sony-wf-xm5');
  if (/sony|wh-1000|xm4|xm5/.test(lower)) return byId('sony-xm5');
  if (/airpods|earpods|beats/.test(lower)) return byId('airpods-pro-2');
  if (/galaxy\s*buds|samsung\s*buds/.test(lower)) return byId('galaxy-buds-2-pro');
  if (/soundcore|anker|liberty/.test(lower)) return byId('soundcore-liberty-4');
  if (/bose|quietcomfort|qc\s*ultra/.test(lower)) return byId('bose-qc-ultra');
  if (/moondrop|chu|aria|blessing/.test(lower)) return byId('moondrop-chu-2');
  if (/\bkz\b|zsn|edx|cca/.test(lower)) return byId('kz-zsn-pro');
  if (/salnotes|7hz/.test(lower)) return byId('salnotes-zero');
  if (/m50x|audio-technica|ath-/.test(lower)) return byId('ath-m50x');
  if (/sennheiser|hd600|hd650|momentum/.test(lower)) return byId('sennheiser-hd600');
  if (/jbl|flip|charge|partybox|car|mobil/.test(lower)) return byId('jbl-bass');

  const category = explicitCategory ?? classifyAudioOutputCategory(deviceLabel);
  if (category === 'bluetooth') return byId('airpods-pro-2');
  if (category === 'wired') return byId('studio-vocal');
  if (/macbook|laptop|desktop|realtek|built-in/.test(lower)) return byId('laptop-speaker-warm');
  return byId('phone-speaker-clarity');
}

export async function detectActiveAudioOutputLabel(): Promise<string> {
  try {
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outputs = devices.filter((d) => d.kind === 'audiooutput' && d.label);
      const bt = outputs.find((d) => classifyAudioOutputCategory(d.label) === 'bluetooth');
      if (bt) return bt.label;
      const wired = outputs.find((d) => classifyAudioOutputCategory(d.label) === 'wired');
      if (wired) return wired.label;
      if (outputs[0]?.label) return outputs[0].label;
    }
  } catch {
    // Permission restricted
  }
  return 'Speaker Perangkat';
}

// --- Auto-Resume for Long Tracks (> 15 Minutes) ---

export const LONG_TRACK_RESUME_MIN_SEC = 15 * 60; // 900 seconds (15 minutes)
const LONG_TRACK_RESUME_KEY = 'klyx_long_track_resume_v1';
let memoryLongResume: Record<string, { positionSec: number; durationSec: number; updatedAt: number }> = {};

function loadLongTrackResumeMap(): Record<
  string,
  { positionSec: number; durationSec: number; updatedAt: number }
> {
  if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
    try {
      const raw = localStorage.getItem(LONG_TRACK_RESUME_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as typeof memoryLongResume;
        if (parsed && typeof parsed === 'object') {
          memoryLongResume = parsed;
          return { ...parsed };
        }
      }
    } catch {
      // Fallback
    }
  }
  return { ...memoryLongResume };
}

function persistLongTrackResumeMap(map: typeof memoryLongResume): void {
  memoryLongResume = { ...map };
  if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
    try {
      localStorage.setItem(LONG_TRACK_RESUME_KEY, JSON.stringify(map));
    } catch {
      // Ignore
    }
  }
}

export function saveLongTrackResumePosition(
  trackId: string,
  positionSec: number,
  durationSec: number
): boolean {
  if (!trackId || durationSec < LONG_TRACK_RESUME_MIN_SEC) return false;
  const map = loadLongTrackResumeMap();
  // Clear bookmark when user finishes near the end (< 20s remaining)
  if (positionSec < 12 || durationSec - positionSec <= 20) {
    delete map[trackId];
    persistLongTrackResumeMap(map);
    return false;
  }
  map[trackId] = {
    positionSec: Math.floor(positionSec),
    durationSec: Math.floor(durationSec),
    updatedAt: Date.now(),
  };
  // Keep latest 60 long tracks
  const entries = Object.entries(map).sort((a, b) => b[1].updatedAt - a[1].updatedAt).slice(0, 60);
  persistLongTrackResumeMap(Object.fromEntries(entries));
  return true;
}

export function getLongTrackResumePosition(trackId: string): number | null {
  if (!trackId) return null;
  const entry = loadLongTrackResumeMap()[trackId];
  return entry && entry.positionSec >= 12 ? entry.positionSec : null;
}

export function clearLongTrackResumePosition(trackId: string): void {
  if (!trackId) return;
  const map = loadLongTrackResumeMap();
  if (trackId in map) {
    delete map[trackId];
    persistLongTrackResumeMap(map);
  }
}

// --- Song Memory Pins (Personal Notes Pinned to Tracks on Lyrics Screen) ---

export interface SongMemoryPin {
  trackId: string;
  note: string;
  updatedAt: number;
}

const SONG_MEMORY_PINS_KEY = 'klyx_song_memory_pins_v1';
let memorySongPins: Record<string, SongMemoryPin> = {};

export function loadSongMemoryPins(): Record<string, SongMemoryPin> {
  if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
    try {
      const raw = localStorage.getItem(SONG_MEMORY_PINS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, SongMemoryPin>;
        if (parsed && typeof parsed === 'object') {
          memorySongPins = parsed;
          return { ...parsed };
        }
      }
    } catch {
      // Fallback
    }
  }
  return { ...memorySongPins };
}

export function getSongMemoryPin(trackId: string): SongMemoryPin | null {
  if (!trackId) return null;
  return loadSongMemoryPins()[trackId] ?? null;
}

export function saveSongMemoryPin(trackId: string, rawNote: string): SongMemoryPin | null {
  const cleanNote = rawNote.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200);
  const pins = loadSongMemoryPins();
  if (!trackId || !cleanNote) {
    if (trackId && trackId in pins) {
      delete pins[trackId];
      memorySongPins = { ...pins };
      try {
        localStorage.setItem(SONG_MEMORY_PINS_KEY, JSON.stringify(pins));
      } catch {
        // Ignore
      }
    }
    return null;
  }
  const pin: SongMemoryPin = { trackId, note: cleanNote, updatedAt: Date.now() };
  pins[trackId] = pin;
  memorySongPins = { ...pins };
  if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
    try {
      localStorage.setItem(SONG_MEMORY_PINS_KEY, JSON.stringify(pins));
    } catch {
      // Ignore
    }
  }
  return pin;
}

export function deleteSongMemoryPin(trackId: string): void {
  saveSongMemoryPin(trackId, '');
}
