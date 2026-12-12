import { beforeEach, describe, expect, it } from 'vitest';
import { computeVirtualWindow } from '../../components/VirtualTrackList';
import {
  LIBRARY_PIN_STORAGE_KEY,
  MAX_LIBRARY_PINS,
  isLibraryItemPinned,
  loadLibraryPins,
  removeLibraryPin,
  saveLibraryPins,
  toggleLibraryPin,
} from '../../utils/libraryPinning';
import {
  buildWeeklyListeningSnapshot,
  computeLocalAchievementBadges,
} from '../listeningInsights';
import {
  POMODORO_50_FOCUS_SEC,
  POMODORO_FOCUS_SEC,
  advanceStudyPomodoroTick,
  getStudyModeStatus,
  startSmartStudySession,
  stopSmartStudySession,
} from '../../audio/ambienceSynth';
import {
  ONBOARDING_PRESETS,
  applyOnboardingPreset,
  getSavedOnboardingPreset,
} from '../../utils/onboardingPresets';
import { getAppLocale, setAppLocale, translate } from '../../i18n';
import {
  FOLLOW_SUBSCRIBE_CHANNELS,
  OHTERNYATA_ECOSYSTEM_APPS,
  WHATS_NEW_V13_HIGHLIGHTS,
  buildNonPersonalBugReport,
  getDemoShowcaseCatalog,
  isDemoShowcaseMode,
  isSourceStatusRoute,
  markWhatsNewSeen,
  shouldShowWhatsNew,
} from '../../utils/demoAndRelease';
import { writeSafeStorage } from '../../utils/safeStorage';
import type { ListenEvent } from '../wrappedStore';

describe('ReFourX v13 Sprint 6B — Virtualisasi, Pinning, Weekly, Pomodoro, i18n & Demo', () => {
  beforeEach(() => {
    try {
      window.localStorage.clear();
    } catch {
      // ignore
    }
    stopSmartStudySession();
    setAppLocale('id');
  });

  it('computes O(1) virtualized window for 5,000+ tracks with bounded rendered nodes', () => {
    const winStart = computeVirtualWindow({
      totalCount: 5500,
      itemHeight: 64,
      scrollTop: 0,
      viewportHeight: 640,
      overscan: 6,
    });
    expect(winStart.totalHeight).toBe(5500 * 64);
    expect(winStart.startIndex).toBe(0);
    expect(winStart.visibleCount).toBeLessThan(25);
    expect(winStart.offsetTop).toBe(0);
    expect(winStart.offsetBottom).toBeGreaterThan(300_000);

    const winMid = computeVirtualWindow({
      totalCount: 5500,
      itemHeight: 64,
      scrollTop: 2500 * 64,
      viewportHeight: 640,
      overscan: 5,
    });
    expect(winMid.startIndex).toBe(2495);
    expect(winMid.endIndex).toBe(2515);
    expect(winMid.visibleCount).toBe(20);
    expect(winMid.offsetTop + winMid.visibleCount * 64 + winMid.offsetBottom).toBe(
      winMid.totalHeight
    );
  });

  it('enforces max 6 pinned library items, toggle, removal, and safeStorage persistence', () => {
    writeSafeStorage(LIBRARY_PIN_STORAGE_KEY, '[]');
    for (let i = 1; i <= MAX_LIBRARY_PINS; i++) {
      const res = toggleLibraryPin({
        id: `pl-${i}`,
        kind: 'playlist',
        title: `Playlist ${i}`,
      });
      expect(res.pinned).toBe(true);
      expect(res.limitReached).toBe(false);
    }
    expect(loadLibraryPins()).toHaveLength(6);
    expect(isLibraryItemPinned('playlist', 'pl-1')).toBe(true);
    expect(isLibraryItemPinned('pl-2')).toBe(true);

    const seventh = toggleLibraryPin({
      id: 'pl-7',
      kind: 'playlist',
      title: 'Playlist 7',
    });
    expect(seventh.pinned).toBe(false);
    expect(seventh.limitReached).toBe(true);
    expect(loadLibraryPins()).toHaveLength(6);

    removeLibraryPin('playlist', 'pl-1');
    expect(isLibraryItemPinned('playlist', 'pl-1')).toBe(false);
    expect(loadLibraryPins()).toHaveLength(5);

    saveLibraryPins([]);
    expect(loadLibraryPins()).toHaveLength(0);
  });

  it('builds 7-day Weekly Listening Snapshot and calm local achievement badges', () => {
    const now = Date.now();
    const events: ListenEvent[] = [
      {
        id: 'ev-1',
        trackId: 't1',
        title: 'Monolith Horizon',
        artist: 'Aether Field',
        genre: 'Ambient',
        mood: 'Fokus',
        playedMs: 240_000,
        durationMs: 240_000,
        timestamp: now - 1000 * 60 * 60 * 2,
      },
      {
        id: 'ev-2',
        trackId: 't1',
        title: 'Monolith Horizon',
        artist: 'Aether Field',
        genre: 'Ambient',
        mood: 'Fokus',
        playedMs: 240_000,
        durationMs: 240_000,
        timestamp: now - 1000 * 60 * 60 * 26,
      },
      {
        id: 'ev-3',
        trackId: 't2',
        title: 'Braun Tape 01',
        artist: 'ReFourX Ensemble',
        genre: 'Lo-Fi',
        mood: 'Tenang',
        playedMs: 210_000,
        durationMs: 210_000,
        timestamp: now - 1000 * 60 * 60 * 50,
      },
    ];

    const weekly = buildWeeklyListeningSnapshot(events, [], now);
    expect(weekly.dailyBars).toHaveLength(7);
    expect(weekly.totalPlays).toBe(3);
    expect(weekly.totalMinutes).toBeGreaterThanOrEqual(11);
    expect(weekly.topTrack?.title).toBe('Monolith Horizon');
    expect(weekly.topArtist?.artist).toBe('Aether Field');

    const badges = computeLocalAchievementBadges(events, []);
    expect(badges.length).toBeGreaterThanOrEqual(3);
    expect(badges.every((b) => typeof b.title === 'string' && typeof b.unlocked === 'boolean')).toBe(
      true
    );
  });

  it('manages Smart Study Pomodoro 25m and 50m sessions with tick progression', () => {
    const s25 = startSmartStudySession(25, 'rain');
    expect(s25.active).toBe(true);
    expect(s25.phase).toBe('focus');
    expect(s25.focusDurationMinutes).toBe(25);
    expect(s25.remainingSec).toBe(POMODORO_FOCUS_SEC);

    const ticked = advanceStudyPomodoroTick();
    expect(ticked.remainingSec).toBe(POMODORO_FOCUS_SEC - 1);

    const s50 = startSmartStudySession(50, 'cafe');
    expect(s50.focusDurationMinutes).toBe(50);
    expect(s50.remainingSec).toBe(POMODORO_50_FOCUS_SEC);

    const stopped = stopSmartStudySession();
    expect(stopped.active).toBe(false);
    expect(getStudyModeStatus().active).toBe(false);
  });

  it('applies 4 onboarding presets and switches bilingual ID/EN dictionary cleanly', () => {
    expect(ONBOARDING_PRESETS).toHaveLength(4);
    const audiophilePrefs = applyOnboardingPreset('audiophile');
    expect(audiophilePrefs.audioQuality).toBe('high');
    expect(getSavedOnboardingPreset()).toBe('audiophile');

    const saverPrefs = applyOnboardingPreset('saver');
    expect(saverPrefs.audioQuality).toBe('low');
    expect(saverPrefs.smartBatteryNetworkSaver).toBe(true);
    expect(getSavedOnboardingPreset()).toBe('saver');

    expect(getAppLocale()).toBe('id');
    expect(translate('settings.title')).toBe('Pengaturan');

    setAppLocale('en');
    expect(getAppLocale()).toBe('en');
    expect(translate('settings.title')).toBe('Settings');
    expect(translate('settings.language')).toBe('App Language');
  });

  it('supports Demo Showcase (?demo=1), /status route, What’s New once-per-version, sanitized bug report, and OHTERNYATA metadata', () => {
    expect(isDemoShowcaseMode('?demo=1')).toBe(true);
    expect(isDemoShowcaseMode('?demo=true')).toBe(true);
    expect(isDemoShowcaseMode('?demo=0')).toBe(false);
    expect(isSourceStatusRoute('/status', '')).toBe(true);
    expect(isSourceStatusRoute('/', '?view=status')).toBe(true);
    expect(isSourceStatusRoute('/', '')).toBe(false);

    const demoCatalog = getDemoShowcaseCatalog();
    expect(demoCatalog.length).toBeGreaterThanOrEqual(4);
    expect(demoCatalog[0].title.length).toBeGreaterThan(0);

    expect(WHATS_NEW_V13_HIGHLIGHTS.length).toBeGreaterThanOrEqual(4);
    expect(shouldShowWhatsNew('13.0.0')).toBe(true);
    markWhatsNewSeen('13.0.0');
    expect(shouldShowWhatsNew('13.0.0')).toBe(false);
    expect(shouldShowWhatsNew('13.1.0')).toBe(true);

    const report = buildNonPersonalBugReport({
      appVersion: '13.0.0',
      platform: 'web',
      osLabel: 'Linux',
      locale: 'id',
      theme: 'warm',
      online: true,
      note: 'User email user@example.com and token=secret123456',
    });
    expect(report).toContain('v13.0.0');
    expect(report).toContain('Linux');
    expect(report).not.toContain('user@example.com');
    expect(report).not.toContain('secret123456');
    expect(report).toContain('[redacted-email]');
    expect(report).toContain('[redacted-param]');

    expect(FOLLOW_SUBSCRIBE_CHANNELS.map((c) => c.id)).toEqual(['youtube', 'tiktok', 'instagram']);
    expect(FOLLOW_SUBSCRIBE_CHANNELS.map((c) => c.action)).toEqual([
      'Subscribe',
      'Follow',
      'Follow',
    ]);
    expect(OHTERNYATA_ECOSYSTEM_APPS.map((a) => a.name)).toEqual([
      'OHTERNYATAPEDIA',
      'PsyMetric',
      'KlipSynth',
    ]);
  });
});
