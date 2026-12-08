import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../../utils/contrastGuard';
import {
  getFestivalGlobalTokens,
  resolveActiveFestivalTheme,
  shouldEnableCelebrationParticles,
  type FestivalThemeId,
} from '../../utils/festivalThemes';
import { getCelebrationChimeChordHz } from '../../audio/klyxChime';
import {
  CLOUD_SYNC_SCHEMA_VERSION,
  mergeCloudSnapshots,
  type CloudSyncSnapshot,
} from '../cloudSync';
import { normalizeAndroidFileProviderUri } from '../social/audioShareExporter';
import {
  applyNightComfortEqTrim,
  computeSmartLevelingGain,
  deleteSongMemoryPin,
  getDeviceEqProfile,
  getLongTrackResumePosition,
  getSongMemoryPin,
  isNightComfortHours,
  LONG_TRACK_RESUME_MIN_SEC,
  saveDeviceEqProfile,
  saveLongTrackResumePosition,
  saveSongMemoryPin,
} from '../../player/dspPro';

describe('Pillar 1 — Full-App Celebration Theme Engine & WCAG Contrast Guard', () => {
  it('guarantees WCAG contrast >= 4.5:1 for accent & >= 7:1 for body text across ALL celebration themes', () => {
    const allIds: FestivalThemeId[] = [
      'none',
      'islamic',
      'imlek',
      'independence-id',
      'christmas',
      'new-year',
      'birthday',
      'nyepi-waisak',
    ];

    for (const id of allIds) {
      const tokens = getFestivalGlobalTokens(id);
      expect(tokens.bgBase).toMatch(/^#[0-9a-f]{6}$/i);
      expect(tokens.accentPrimary).toMatch(/^#[0-9a-f]{6}$/i);
      expect(
        contrastRatio(tokens.textOnBg, tokens.bgBase),
        `Body text contrast failed on theme ${id}`
      ).toBeGreaterThanOrEqual(7.0);
      expect(
        contrastRatio(tokens.accentPrimary, tokens.bgBase),
        `Accent contrast failed on theme ${id}`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(tokens.textOnAccent, tokens.accentPrimary),
        `Text-on-accent contrast failed on theme ${id}`
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('auto-detects Ramadan/Idul Fitri, Imlek, 17 Agustus, Natal, Jan 1 New Year & User Birthday', () => {
    expect(
      resolveActiveFestivalTheme({ now: new Date('2026-03-21T10:00:00') })?.id
    ).toBe('islamic');
    expect(
      resolveActiveFestivalTheme({ now: new Date('2026-02-17T10:00:00') })?.id
    ).toBe('imlek');
    expect(
      resolveActiveFestivalTheme({ now: new Date('2026-08-17T10:00:00') })?.id
    ).toBe('independence-id');
    expect(
      resolveActiveFestivalTheme({ now: new Date('2026-12-25T10:00:00') })?.id
    ).toBe('christmas');
    expect(
      resolveActiveFestivalTheme({ now: new Date('2027-01-01T00:05:00') })?.id
    ).toBe('new-year');
    expect(
      resolveActiveFestivalTheme({
        now: new Date('2026-05-05T10:00:00'),
        birthDate: '1999-05-05',
      })?.id
    ).toBe('birthday');

    // Manual override to Standard Obsidian ('none') disables festival
    expect(
      resolveActiveFestivalTheme({
        now: new Date('2026-08-17T10:00:00'),
        previewMode: 'none',
      })
    ).toBeNull();
  });

  it('disables ambient celebration particles on low battery, data saver, or reduced motion & varies chime voicings', () => {
    expect(
      shouldEnableCelebrationParticles({
        hasActiveFestival: true,
        batteryLevel: 0.85,
        batteryCharging: false,
      })
    ).toBe(true);
    expect(
      shouldEnableCelebrationParticles({
        hasActiveFestival: true,
        batteryLevel: 0.15,
        batteryCharging: false,
      })
    ).toBe(false);
    expect(
      shouldEnableCelebrationParticles({
        hasActiveFestival: true,
        batteryLevel: 0.15,
        batteryCharging: true,
      })
    ).toBe(true);
    expect(
      shouldEnableCelebrationParticles({
        hasActiveFestival: true,
        extraDataSaver: true,
      })
    ).toBe(false);

    expect(getCelebrationChimeChordHz('islamic')).not.toEqual(getCelebrationChimeChordHz('none'));
    expect(getCelebrationChimeChordHz('imlek')).not.toEqual(getCelebrationChimeChordHz('new-year'));
  });
});

describe('Pillar 2 — Lazy Code-Splitting, Cloud Sync v8 & Android 11+ FileProvider', () => {
  it('keeps KlyxStudioModal, KlyxCamModal, WrappedStoryModal & SocialHubView lazy-loaded in App.tsx', () => {
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSrc).toMatch(/const KlyxStudioModal = lazy\(/);
    expect(appSrc).toMatch(/const KlyxCamModal = lazy\(/);
    expect(appSrc).toMatch(/const WrappedStoryModal = lazy\(/);
    expect(appSrc).toMatch(/const SocialHubView = lazy\(/);
    expect(appSrc).toContain('applyFullAppFestivalTheme(');
  });

  it('merges Cloud Sync v8 snapshots including vocabDeck, studioDrafts, festivalThemePrefs, pins & BT EQ', () => {
    const local: CloudSyncSnapshot = {
      schemaVersion: CLOUD_SYNC_SCHEMA_VERSION,
      updatedAt: 2000,
      playlists: [{ id: 'p1', name: 'Local', updatedAt: 2000, trackIds: ['t1'] }],
      likedTrackIds: ['t1'],
      vocabDeck: [
        {
          id: 'v1',
          word: '사랑해',
          phonetic: 'saranghae',
          meaning: 'aku mencintaimu',
          exampleLine: '사랑해',
          trackTitle: 'Seoul',
          script: 'ko',
          savedAt: 1000,
          reviewCount: 3,
        },
      ],
      studioDrafts: [{ id: 'd1', title: 'Draft 1', presetId: '3d-coding', updatedAt: 1500 }],
      festivalThemePrefs: { autoFestivalTheme: true, festivalThemePreview: 'auto' },
      songMemoryPins: { t1: { note: 'Momen hujan', updatedAt: 1200 } },
    };
    const remote: CloudSyncSnapshot = {
      schemaVersion: CLOUD_SYNC_SCHEMA_VERSION,
      updatedAt: 3000,
      playlists: [{ id: 'p1', name: 'Remote', updatedAt: 3000, trackIds: ['t2'] }],
      likedTrackIds: ['t2'],
      vocabDeck: [
        {
          id: 'v1r',
          word: '사랑해',
          phonetic: 'saranghae',
          meaning: 'I love you',
          exampleLine: '사랑해',
          trackTitle: 'Seoul',
          script: 'ko',
          savedAt: 2500,
          reviewCount: 1,
        },
        {
          id: 'v2',
          word: 'ありがとう',
          phonetic: 'arigatou',
          meaning: 'terima kasih',
          exampleLine: 'ありがとう',
          trackTitle: 'Tokyo',
          script: 'ja',
          savedAt: 2600,
          reviewCount: 2,
        },
      ],
      studioDrafts: [{ id: 'd2', title: 'Draft 2', presetId: 'lockscreen', updatedAt: 2800 }],
      festivalThemePrefs: { autoFestivalTheme: true, festivalThemePreview: 'islamic' },
      songMemoryPins: { t2: { note: 'Roadtrip Jogja', updatedAt: 2900 } },
    };

    const merged = mergeCloudSnapshots(local, remote);
    expect(merged.schemaVersion).toBe(8);
    expect(merged.vocabDeck?.length).toBe(2);
    // Deduped word keeps max reviewCount (3)
    const krCard = merged.vocabDeck?.find((c) => c.word === '사랑해');
    expect(krCard?.reviewCount).toBe(3);
    expect(merged.studioDrafts?.map((d) => d.id).sort()).toEqual(['d1', 'd2']);
    expect(merged.festivalThemePrefs?.festivalThemePreview).toBe('islamic');
    expect(merged.songMemoryPins?.t1?.note).toBe('Momen hujan');
    expect(merged.songMemoryPins?.t2?.note).toBe('Roadtrip Jogja');
  });

  it('normalizes Android cache URIs to FileProvider content:// URIs & wires FileProvider in MainActivity.java', () => {
    expect(
      normalizeAndroidFileProviderUri('file:///data/user/0/com.klyx.music/cache/klyx_share_123.mp3')
    ).toBe('content://com.klyx.music.fileprovider/my_cache_images/klyx_share_123.mp3');

    expect(
      normalizeAndroidFileProviderUri('content://com.klyx.music.fileprovider/my_cache_images/a.png')
    ).toBe('content://com.klyx.music.fileprovider/my_cache_images/a.png');

    const javaSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'native/android/MainActivity.java'),
      'utf8'
    );
    expect(javaSrc).toContain('FileProvider.getUriForFile');
    expect(javaSrc).toContain('FLAG_GRANT_READ_URI_PERMISSION');
  });
});

describe('Pillar 3 — User Comfort (Smart Leveling, Night Mode, BT EQ, Long-Track Resume & Memory Pins)', () => {
  it('computes Smart Volume Leveling gain & Adaptive Night Comfort high-frequency trim (>22:00)', () => {
    expect(computeSmartLevelingGain(0.45)).toBeLessThan(0.8);
    expect(computeSmartLevelingGain(0.08)).toBeGreaterThan(1.2);
    expect(computeSmartLevelingGain(0.18)).toBeCloseTo(1.0, 2);

    expect(isNightComfortHours(new Date('2026-06-01T22:30:00'))).toBe(true);
    expect(isNightComfortHours(new Date('2026-06-01T02:15:00'))).toBe(true);
    expect(isNightComfortHours(new Date('2026-06-01T14:00:00'))).toBe(false);

    const flat = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const night = applyNightComfortEqTrim(flat, true);
    expect(night[9]).toBeLessThan(-5); // 16kHz softened
    expect(night[8]).toBeLessThan(-3.5); // 8kHz softened
    expect(applyNightComfortEqTrim(flat, false)).toEqual(flat);
  });

  it('persists per-Bluetooth-device EQ/Booster profiles, auto-resumes >15m tracks & pins song memories', () => {
    const saved = saveDeviceEqProfile('Sony WH-1000XM5', [3, 2, 1, 0, 0, 0, 1, 2, 2, 1], 125);
    expect(saved.deviceKey).toBe('sony-wh-1000xm5');
    const recalled = getDeviceEqProfile('Sony WH-1000XM5');
    expect(recalled?.boostPercent).toBe(125);
    expect(recalled?.gains10[0]).toBe(3);

    // Short track (<15 min) does NOT store long-track resume
    expect(LONG_TRACK_RESUME_MIN_SEC).toBe(900);
    expect(saveLongTrackResumePosition('short-1', 120, 240)).toBe(false);
    expect(getLongTrackResumePosition('short-1')).toBeNull();

    // Long track (>15 min) saves & clears near end
    expect(saveLongTrackResumePosition('podcast-1', 640, 2400)).toBe(true);
    expect(getLongTrackResumePosition('podcast-1')).toBe(640);
    expect(saveLongTrackResumePosition('podcast-1', 2390, 2400)).toBe(false);
    expect(getLongTrackResumePosition('podcast-1')).toBeNull();

    // Song Memory Pin
    saveSongMemoryPin('track-pin-1', 'Lagu saat perjalanan malam ke Bandung');
    expect(getSongMemoryPin('track-pin-1')?.note).toBe('Lagu saat perjalanan malam ke Bandung');
    deleteSongMemoryPin('track-pin-1');
    expect(getSongMemoryPin('track-pin-1')).toBeNull();
  });
});
