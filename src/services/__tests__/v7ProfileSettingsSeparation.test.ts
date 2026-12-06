import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  loadAppPreferences,
  saveAppPreferences,
} from '../../utils/appPreferences';
import { AURA_PRESET_OPTIONS, resolveUserSonicAura } from '../sonicAura';

function readComponent(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('Task 3 — Separate User Profile from Application Settings', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, String(v));
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
        clear: () => {
          store.clear();
        },
      },
    });
  });

  it('persists profile fields (name, bio, auraPreset, profileVisibility) alongside audio/app settings independently', () => {
    // 1. Update profile fields (as done in ProfileModal)
    const initial = loadAppPreferences();
    expect(initial.listenerBio).toBe('');
    expect(initial.auraPreset).toBe('auto');
    expect(initial.profileVisibility).toBe('friends');

    saveAppPreferences({
      ...initial,
      listenerName: 'Bayu Pratama',
      listenerBio: 'Suka indie & synthwave malam',
      auraPreset: 'nocturnal-pulse',
      profileVisibility: 'public',
    });

    // 2. Update audio/app preferences (as done in SettingsModal) without clobbering profile
    const afterProfile = loadAppPreferences();
    expect(afterProfile.listenerName).toBe('Bayu Pratama');
    expect(afterProfile.listenerBio).toBe('Suka indie & synthwave malam');
    expect(afterProfile.auraPreset).toBe('nocturnal-pulse');
    expect(afterProfile.profileVisibility).toBe('public');

    saveAppPreferences({
      ...afterProfile,
      audioQuality: 'high',
      crossfadeSec: 6,
      videoMode: 'hidden',
      regionCode: 'JP',
      reduceGlare: true,
    });

    // 3. Verify both profile & settings persisted cleanly
    const finalPrefs = loadAppPreferences();
    expect(finalPrefs.listenerName).toBe('Bayu Pratama');
    expect(finalPrefs.listenerBio).toBe('Suka indie & synthwave malam');
    expect(finalPrefs.auraPreset).toBe('nocturnal-pulse');
    expect(finalPrefs.profileVisibility).toBe('public');
    expect(finalPrefs.audioQuality).toBe('high');
    expect(finalPrefs.crossfadeSec).toBe(6);
    expect(finalPrefs.videoMode).toBe('hidden');
    expect(finalPrefs.regionCode).toBe('JP');
    expect(finalPrefs.reduceGlare).toBe(true);
  });

  it('sanitizes invalid or overly long profile fields safely on load', () => {
    localStorage.setItem(
      'takt_app_preferences_v1',
      JSON.stringify({
        ...DEFAULT_PREFERENCES,
        listenerName: 'A'.repeat(60),
        listenerBio: `Halo\u0007dunia ${'x'.repeat(200)}`,
        auraPreset: 'invalid-preset',
        profileVisibility: 'invalid-visibility',
      })
    );
    const loaded = loadAppPreferences();
    expect(loaded.listenerName.length).toBe(32);
    expect(loaded.listenerBio?.length).toBeLessThanOrEqual(120);
    expect(loaded.listenerBio).not.toContain('\u0007');
    expect(loaded.auraPreset).toBe('auto');
    expect(loaded.profileVisibility).toBe('friends');
  });

  it('resolveUserSonicAura applies explicit aura presets while keeping auto fallback intact', () => {
    const autoAura = resolveUserSonicAura([], [], 'auto');
    expect(autoAura.harmonics).toHaveLength(12);

    const nocturnal = resolveUserSonicAura([], [], 'nocturnal-pulse');
    const nocturnalSpec = AURA_PRESET_OPTIONS.find((o) => o.id === 'nocturnal-pulse')!;
    expect(nocturnal.primaryHex).toBe(nocturnalSpec.primaryHex);
    expect(nocturnal.secondaryHex).toBe(nocturnalSpec.secondaryHex);
    expect(nocturnal.label).toBe('Nocturnal Pulse');
    expect(nocturnal.harmonics).toEqual(autoAura.harmonics);
  });

  it('ProfileModal owns identity, SonicAuraAvatar, auth linking, stats (Wrapped/TimeCapsule/Streak), and Quick Edit', () => {
    const src = readComponent('src/components/ProfileModal.tsx');
    expect(src).toContain('SonicAuraAvatar');
    expect(src).toContain('useAuthState');
    expect(src).toContain('AuthPrompt');
    expect(src).toContain('signOutUser');
    expect(src).toContain('startLinkProvider');
    expect(src).toContain('computeStreakTier');
    expect(src).toContain('onOpenWrappedStory');
    expect(src).toContain('onOpenTimeCapsule');
    expect(src).toContain('klyx-profile-name');
    expect(src).toContain('klyx-profile-bio');
    // Respects I18/I21 static guard: no hardcoded "Masuk dengan Google/Spotify/Email"
    expect(src).not.toMatch(/Masuk dengan\s+(Google|Spotify|Email)/i);
  });

  it('SettingsModal is strictly scoped to app & audio preferences without profile/account management', () => {
    const src = readComponent('src/components/SettingsModal.tsx');
    // Must contain technical/app preferences
    expect(src).toContain('Kualitas Audio');
    expect(src).toContain('Crossfade');
    expect(src).toContain('Mode Audio / Video Bawaan');
    expect(src).toContain('Sumber Pribadi');
    expect(src).toContain('Model Transkripsi Whisper');
    expect(src).toContain('Mode Anak');
    expect(src).toContain('Panduan Optimasi Baterai');
    expect(src).toContain('evaluateAllFeatureAccess');

    // Must NOT contain profile/account controls moved to ProfileModal
    expect(src).not.toContain('<AuthPrompt');
    expect(src).not.toContain("from './AuthPrompt'");
    expect(src).not.toContain('signOutUser');
    expect(src).not.toContain('startLinkProvider');
    expect(src).not.toContain('klyx-listener-name');
    expect(src).not.toContain('updateUserAvatarFromGallery');
  });

  it('FloatingTopBar has distinct Profile Pill & Settings Gear and no duplicate gear next to KLYX logo', () => {
    const src = readComponent('src/components/FloatingTopBar.tsx');
    expect(src).toContain('onOpenProfile');
    expect(src).toContain('onOpenSettings');
    expect(src).toContain('Buka Profil & Akun');
    expect(src).toContain('Buka Pengaturan Aplikasi');

    // Extract the Desktop Brand Plate section (between Brand Plate comment and Quick Catalog Search Field)
    const brandPlateMatch = src.match(
      /\{\/\* Brand Plate \*\/\}([\s\S]*?)\{\/\* Quick Catalog Search Field \*\/\}/
    );
    expect(brandPlateMatch).not.toBeNull();
    expect(brandPlateMatch![1]).not.toContain('<Settings');
    expect(brandPlateMatch![1]).not.toContain('onOpenSettings');
  });
});
