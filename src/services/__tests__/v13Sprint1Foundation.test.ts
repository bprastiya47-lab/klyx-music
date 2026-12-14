import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  clearSafeMemoryStorage,
  readSafeJson,
  readSafeStorage,
  removeSafeStorage,
  writeSafeJson,
  writeSafeStorage,
} from '../../utils/safeStorage';
import * as legacySafeStorage from '../../features/v9/core/safeStorage';
import {
  CURRENT_PREFS_SCHEMA_VERSION,
  DEFAULT_PREFERENCES,
  PREFS_SCHEMA_VERSION_KEY,
  PREFS_STORAGE_KEY,
  isBatterySaverVisualThrottleActive,
  loadAppPreferences,
  migratePreferencesSchemaIfNeeded,
  setSafeModeSessionActive,
  toggleUltraBatterySaverPreferences,
} from '../../utils/appPreferences';
import {
  PLAYBACK_LOCK_CHANNEL,
  createMultiTabPlaybackGuard,
  type MultiTabPlaybackMessage,
} from '../multiTabGuard';
import { shouldAnimateBeatVisuals } from '../../components/BeatReactiveVisuals';
import { OEM_BATTERY_GUIDES } from '../../data/batteryGuides';
import { diagLog, getDiagEvents, clearDiagEvents } from '../../lib/diag';

const ROOT = process.cwd();
const readRepoFile = (relPath: string): string =>
  fs.readFileSync(path.join(ROOT, relPath), 'utf8');

describe('ReFourX v13 Sprint 1 — Foundation, Refactor, Android Battery & Linux Prep', () => {
  beforeEach(() => {
    clearSafeMemoryStorage();
    setSafeModeSessionActive(false);
    clearDiagEvents();
  });

  describe('1. safeStorage consolidation & schema migration', () => {
    it('re-exports canonical safeStorage from features/v9/core/safeStorage without duplication', () => {
      expect(legacySafeStorage.readSafeStorage).toBe(readSafeStorage);
      expect(legacySafeStorage.writeSafeStorage).toBe(writeSafeStorage);
      expect(legacySafeStorage.removeSafeStorage).toBe(removeSafeStorage);
      expect(legacySafeStorage.readSafeJson).toBe(readSafeJson);
      expect(legacySafeStorage.writeSafeJson).toBe(writeSafeJson);
    });

    it('gracefully falls back to memory storage on QuotaExceededError', () => {
      const originalStorage = globalThis.localStorage;
      const quotaErrorStorage = {
        getItem: () => null,
        setItem: () => {
          const err = new Error('QuotaExceededError');
          err.name = 'QuotaExceededError';
          throw err;
        },
        removeItem: () => {},
        clear: () => {},
        key: () => null,
        length: 0,
      } as unknown as Storage;

      Object.defineProperty(globalThis, 'localStorage', {
        value: quotaErrorStorage,
        configurable: true,
        writable: true,
      });

      try {
        const persistedToDisk = writeSafeStorage('refourx_test_quota', 'saved-in-memory');
        expect(persistedToDisk).toBe(false);
        expect(readSafeStorage('refourx_test_quota')).toBe('saved-in-memory');
      } finally {
        Object.defineProperty(globalThis, 'localStorage', {
          value: originalStorage,
          configurable: true,
          writable: true,
        });
      }
    });

    it('migrates v12 preferences cleanly to v13 schema version without losing user prefs', () => {
      writeSafeStorage(PREFS_SCHEMA_VERSION_KEY, '12');
      const v12Sample = {
        audioQuality: 'high' as const,
        crossfadeSec: 6,
        regionCode: 'ID' as const,
      };
      const res = migratePreferencesSchemaIfNeeded(v12Sample);
      expect(res.fromVersion).toBe(12);
      expect(res.toVersion).toBe(CURRENT_PREFS_SCHEMA_VERSION);
      expect(res.migrated.audioQuality).toBe('high');
      expect(res.migrated.crossfadeSec).toBe(6);
      expect(res.migrated.visualizerEnabled).toBe(true);
      expect(res.migrated.ultraBatterySaver).toBe(false);
      expect(res.migrated.smartQueueMode).toBe('strict');
      expect(readSafeStorage(PREFS_SCHEMA_VERSION_KEY)).toBe(String(CURRENT_PREFS_SCHEMA_VERSION));

      // loadAppPreferences also preserves v12 keys
      writeSafeStorage(PREFS_STORAGE_KEY, JSON.stringify(v12Sample));
      const loaded = loadAppPreferences();
      expect(loaded.audioQuality).toBe('high');
      expect(loaded.crossfadeSec).toBe(6);
    });

    it('keeps diag ring buffer strictly capped at 200 entries', () => {
      for (let i = 0; i < 245; i++) {
        diagLog('sprint1Test', 'info', `EVT_${i}`, `detail-${i}`);
      }
      const buf = getDiagEvents();
      expect(buf.length).toBe(200);
      expect(buf[0].code).toBe('EVT_45');
      expect(buf[199].code).toBe('EVT_244');
    });
  });

  describe('2. Multi-Tab BroadcastChannel Playback Guard', () => {
    it('pauses older tab when a newer tab claims playback on refourx_playback_lock', () => {
      type Listener = (ev: MessageEvent<unknown>) => void;
      const listeners = new Map<string, Set<Listener>>();

      class FakeBroadcastChannel {
        readonly name: string;
        private readonly ownListeners = new Set<Listener>();
        constructor(name: string) {
          this.name = name;
          if (!listeners.has(name)) listeners.set(name, new Set());
        }
        addEventListener(_type: string, fn: Listener) {
          this.ownListeners.add(fn);
          listeners.get(this.name)?.add(fn);
        }
        removeEventListener(_type: string, fn: Listener) {
          this.ownListeners.delete(fn);
          listeners.get(this.name)?.delete(fn);
        }
        postMessage(data: unknown) {
          const all = listeners.get(this.name);
          if (!all) return;
          for (const fn of all) {
            if (!this.ownListeners.has(fn)) {
              fn({ data } as MessageEvent<unknown>);
            }
          }
        }
        close() {
          const all = listeners.get(this.name);
          if (all) {
            for (const fn of this.ownListeners) all.delete(fn);
          }
          this.ownListeners.clear();
        }
      }

      const tabAYield = vi.fn<(msg: MultiTabPlaybackMessage) => void>();
      const tabBYield = vi.fn<(msg: MultiTabPlaybackMessage) => void>();

      const guardA = createMultiTabPlaybackGuard(tabAYield, {
        tabId: 'tab-A',
        channelFactory: (n) => new FakeBroadcastChannel(n) as unknown as BroadcastChannel,
      });
      const guardB = createMultiTabPlaybackGuard(tabBYield, {
        tabId: 'tab-B',
        channelFactory: (n) => new FakeBroadcastChannel(n) as unknown as BroadcastChannel,
      });

      expect(PLAYBACK_LOCK_CHANNEL).toBe('refourx_playback_lock');

      guardB.claimPlayback('Lagu Baru');
      expect(tabAYield).toHaveBeenCalledTimes(1);
      expect(tabAYield.mock.calls[0][0].tabId).toBe('tab-B');
      expect(tabAYield.mock.calls[0][0].trackTitle).toBe('Lagu Baru');
      expect(tabBYield).not.toHaveBeenCalled();

      guardA.dispose();
      guardB.dispose();
    });
  });

  describe('3. Mode Ultra Hemat Baterai & Visualizer RAF Power Throttle', () => {
    it('snapshots and automatically restores visualizer, autoRadio, live theme animations, and hands-free voice', () => {
      const initial = {
        ...DEFAULT_PREFERENCES,
        visualizerEnabled: true,
        autoRadioEnabled: true,
        festivalLiveAnimationsEnabled: true,
        ultraBatterySaver: false,
      };

      const enabled = toggleUltraBatterySaverPreferences(initial, true, true);
      expect(enabled.nextPrefs.ultraBatterySaver).toBe(true);
      expect(enabled.nextPrefs.visualizerEnabled).toBe(false);
      expect(enabled.nextPrefs.autoRadioEnabled).toBe(false);
      expect(enabled.nextPrefs.festivalLiveAnimationsEnabled).toBe(false);
      expect(enabled.nextHandsFreeVoiceEnabled).toBe(false);
      expect(enabled.nextPrefs.ultraBatterySaverSnapshot).toEqual({
        visualizerEnabled: true,
        autoRadioEnabled: true,
        festivalLiveAnimationsEnabled: true,
        handsFreeVoiceEnabled: true,
      });
      expect(isBatterySaverVisualThrottleActive(enabled.nextPrefs)).toBe(true);

      const restored = toggleUltraBatterySaverPreferences(
        enabled.nextPrefs,
        false,
        enabled.nextHandsFreeVoiceEnabled
      );
      expect(restored.nextPrefs.ultraBatterySaver).toBe(false);
      expect(restored.nextPrefs.ultraBatterySaverSnapshot).toBeNull();
      expect(restored.nextPrefs.visualizerEnabled).toBe(true);
      expect(restored.nextPrefs.autoRadioEnabled).toBe(true);
      expect(restored.nextPrefs.festivalLiveAnimationsEnabled).toBe(true);
      expect(restored.nextHandsFreeVoiceEnabled).toBe(true);
      expect(isBatterySaverVisualThrottleActive(restored.nextPrefs)).toBe(false);
    });

    it('halts visualizer animations immediately when tab is hidden, Android UI is paused, or battery throttle is active', () => {
      expect(shouldAnimateBeatVisuals({ isPlaying: true })).toBe(true);
      expect(shouldAnimateBeatVisuals({ isPlaying: true, documentHidden: true })).toBe(false);
      expect(shouldAnimateBeatVisuals({ isPlaying: true, androidUiPaused: true })).toBe(false);
      expect(shouldAnimateBeatVisuals({ isPlaying: true, batterySaverThrottle: true })).toBe(false);
      expect(shouldAnimateBeatVisuals({ isPlaying: true, reducedMotion: true })).toBe(false);
    });

    it('provides updated ReFourX OEM battery guides for HyperOS, OneUI, ColorOS, and FuntouchOS', () => {
      const ids = OEM_BATTERY_GUIDES.map((g) => g.id);
      expect(ids).toEqual(expect.arrayContaining(['hyperos', 'oneui', 'coloros', 'funtouchos']));
      const hyperos = OEM_BATTERY_GUIDES.find((g) => g.id === 'hyperos');
      expect(hyperos?.osName).toContain('HyperOS');
      const oneui = OEM_BATTERY_GUIDES.find((g) => g.id === 'oneui');
      expect(oneui?.osName).toContain('OneUI');
      const coloros = OEM_BATTERY_GUIDES.find((g) => g.id === 'coloros');
      expect(coloros?.osName).toContain('ColorOS');
      const funtouch = OEM_BATTERY_GUIDES.find((g) => g.id === 'funtouchos');
      expect(funtouch?.osName).toContain('FuntouchOS');
    });
  });

  describe('4. Android Native Hardening, Linux Prep & Architecture Invariants', () => {
    it('hardens TaktPlaybackService, MainActivity, TaktPlaybackStore, ReFourXVoiceService, Widgets, and ProGuard', () => {
      const playbackJava = readRepoFile('native/android/TaktPlaybackService.java');
      expect(playbackJava).toContain('PAUSE_FOREGROUND_GRACE_MS = 60_000L');
      expect(playbackJava).toContain('STOP_FOREGROUND_DETACH');
      expect(playbackJava).toContain('Intent.ACTION_SCREEN_OFF');
      expect(playbackJava).toContain('releasePlaybackLocks()');

      const mainActivityJava = readRepoFile('native/android/MainActivity.java');
      expect(mainActivityJava).toContain('refourx:android-ui-pause');
      expect(mainActivityJava).toContain('refourx:android-ui-resume');
      expect(mainActivityJava).toContain('ReFourXVoiceService.setAppForeground(false)');

      const storeJava = readRepoFile('native/android/TaktPlaybackStore.java');
      expect(storeJava).toContain('STORE_IO_EXECUTOR');

      const voiceJava = readRepoFile('native/android/ReFourXVoiceService.java');
      expect(voiceJava).toContain('LOW_BATTERY_PAUSE_THRESHOLD_PCT = 15');
      expect(voiceJava).toContain('isPowerSaveMode()');
      expect(voiceJava).toContain('MAX_CONSECUTIVE_NO_MATCH = 3');
      expect(voiceJava).toContain('abandonTtsAudioFocus()');

      const widgetHelperJava = readRepoFile('native/android/widgets/ReFourXWidgetHelper.java');
      expect(widgetHelperJava).toContain('MAX_WIDGET_COVER_PX = 256');
      expect(widgetHelperJava).toContain('Bitmap.Config.RGB_565');
      expect(widgetHelperJava).toContain('isScreenInteractive');
      expect(widgetHelperJava).toContain('toRoundedBitmap');

      const proguard = readRepoFile('native/android/proguard-takt.pro');
      expect(proguard).toContain('-optimizationpasses 2');
      expect(proguard).toContain('ReFourXVoiceService');
      expect(proguard).toContain('TaktPlaybackService');
    });

    it('prepares first-class Linux desktop Wayland/VA-API flags, electron-builder targets, and docs', () => {
      const electronMain = readRepoFile('electron/main.cjs');
      expect(electronMain).toContain("'ozone-platform-hint', 'auto'");
      expect(electronMain).toContain('VaapiVideoDecodeLinuxGL');
      expect(electronMain).toContain("process.platform === 'linux'");

      const pkg = JSON.parse(readRepoFile('package.json')) as {
        scripts: Record<string, string>;
        dependencies: Record<string, string>;
        devDependencies: Record<string, string>;
        build: {
          appId: string;
          linux?: { target?: Array<{ target: string }>; category?: string; icon?: string };
        };
      };

      expect(pkg.build.appId).toBe('id.my.ohternyatapedia.takt');
      expect(pkg.dependencies['fake-indexeddb']).toBeUndefined();
      expect(pkg.devDependencies['fake-indexeddb']).toBeDefined();
      expect(pkg.scripts['check-brand']).toBeUndefined();
      expect(pkg.scripts['check:brand']).toBeDefined();
      expect(pkg.scripts['check:arch']).toBe('node scripts/check-arch.mjs');

      const linuxTargets = (pkg.build.linux?.target ?? []).map((t) => t.target);
      expect(linuxTargets).toEqual(expect.arrayContaining(['AppImage', 'deb', 'rpm']));
      expect(pkg.build.linux?.category).toContain('AudioVideo');

      const linuxDoc = readRepoFile('docs/INSTALL-LINUX.md');
      expect(linuxDoc).toContain('AppImage');
      expect(linuxDoc).toContain('.deb');
      expect(linuxDoc).toContain('.rpm');
      expect(linuxDoc).toContain('Hyprland');
      expect(linuxDoc).toContain('--ozone-platform-hint=auto');
    });

    it('preserves mandatory UI invariants (Beranda ornaments, X Siaga pill, STUDIO & AUDIO sidebar)', () => {
      const appTsx = readRepoFile('src/App.tsx');
      expect(appTsx).toContain('<FloatingTopBar');
      expect(appTsx).toContain('<VoiceOrbOverlay');
      expect(appTsx).toContain('<AppModalRegistry');
      expect(appTsx).toContain('createMultiTabPlaybackGuard');
      expect(appTsx).toContain('FestivalLiveBackdrop');

      const sidebarTsx = readRepoFile('src/components/FloatingTopBar.tsx');
      expect(sidebarTsx).toContain('Studio & Audio');
      expect(sidebarTsx).toContain('Beranda');

      const voiceOrbTsx = readRepoFile('src/features/v10/voiceBot/VoiceOrbOverlay.tsx');
      expect(voiceOrbTsx).toContain('Leo Siaga');
    });
  });
});
