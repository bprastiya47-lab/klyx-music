import { loadAppPreferences, saveAppPreferences, type AppPreferences } from './appPreferences';
import { readSafeStorage, writeSafeStorage } from './safeStorage';

export type OnboardingPresetId = 'student' | 'audiophile' | 'saver' | 'creator';

export interface OnboardingPresetProfile {
  id: OnboardingPresetId;
  label: string;
  shortDesc: string;
  patch: Partial<AppPreferences>;
}

export const ONBOARDING_PRESET_KEY = 'refourx_onboarding_preset_v1';

export const ONBOARDING_PRESETS: readonly OnboardingPresetProfile[] = [
  {
    id: 'student',
    label: 'Pelajar / Fokus',
    shortDesc: 'Pomodoro 25/50m, nyaman mata & bebas distraksi',
    patch: {
      audioQuality: 'normal',
      introMode: 'short',
      nightComfortMode: 'on',
      reduceGlare: true,
      festivalLiveAnimationsEnabled: false,
    },
  },
  {
    id: 'audiophile',
    label: 'Audiophile / DSP',
    shortDesc: 'Bitrate maksimal, EQ Pro & normalisasi presisi',
    patch: {
      audioQuality: 'high',
      smartBatteryNetworkSaver: false,
      videoMode: 'now-playing',
      introMode: 'short',
    },
  },
  {
    id: 'saver',
    label: 'Hemat Kuota / Offline',
    shortDesc: 'Audio hemat bandwidth, cache offline otomatis',
    patch: {
      audioQuality: 'low',
      smartBatteryNetworkSaver: true,
      videoMode: 'hidden',
      introMode: 'off',
    },
  },
  {
    id: 'creator',
    label: 'Kreator Konten',
    shortDesc: 'Siap Studio, ReFourX Cam & ekspor poster lirik',
    patch: {
      audioQuality: 'high',
      smartBatteryNetworkSaver: false,
      introMode: 'full',
      festivalLiveAnimationsEnabled: true,
    },
  },
] as const;

export function getSavedOnboardingPreset(): OnboardingPresetId | null {
  const raw = readSafeStorage(ONBOARDING_PRESET_KEY);
  if (raw === 'student' || raw === 'audiophile' || raw === 'saver' || raw === 'creator') {
    return raw;
  }
  return null;
}

export function applyOnboardingPreset(presetId: OnboardingPresetId): AppPreferences {
  const found = ONBOARDING_PRESETS.find((p) => p.id === presetId) ?? ONBOARDING_PRESETS[0];
  writeSafeStorage(ONBOARDING_PRESET_KEY, found.id);
  const current = loadAppPreferences();
  const next: AppPreferences = { ...current, ...found.patch };
  saveAppPreferences(next);
  return next;
}
