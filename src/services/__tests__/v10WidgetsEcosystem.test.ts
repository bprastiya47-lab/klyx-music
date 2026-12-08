import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_WIDGET_MOODS,
  computeWidgetSnapshotSignature,
  dispatchWidgetAction,
  extractActiveLyricWindow,
  isValidWidgetAction,
  loadWidgetPrefs,
  parseWidgetDeepLink,
  resetWidgetBridgeForTests,
  saveWidgetPrefs,
  subscribeWidgetActions,
  syncWidgetSnapshotEventDriven,
} from '../../features/v10/widgets/widgetBridge';
import {
  patchManifestContent,
  patchStringsXmlContent,
} from '../../../scripts/patch-android.mjs';

const require = createRequire(import.meta.url);
const electronSecurity = require('../../../electron/security.cjs');

const ROOT = path.resolve(process.cwd());

describe('ReFourX v10 Session 2 — Cross-Platform Widget Ecosystem', () => {
  beforeEach(() => {
    resetWidgetBridgeForTests();
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.clear();
    }
  });

  it('deduplicates identical widget snapshots so updates are strictly event-driven (zero polling)', async () => {
    const baseDraft = {
      trackId: 'track-1',
      title: 'Laskar Pelangi',
      artist: 'Nidji',
      artworkUrl: 'https://example.com/cover.jpg',
      artworkThumbnailBase64: null,
      isPlaying: true,
      isLiked: false,
      activeLyricLine: 'Mimpi adalah kunci',
      prevLyricLine: '',
      nextLyricLine: 'Untuk kita menaklukkan dunia',
      accentHex: '#C4F135',
      auraRgb: '196, 241, 53',
      moodPresets: DEFAULT_WIDGET_MOODS,
      voiceListening: false,
    };

    const first = await syncWidgetSnapshotEventDriven(baseDraft);
    const second = await syncWidgetSnapshotEventDriven({ ...baseDraft });
    const third = await syncWidgetSnapshotEventDriven({
      ...baseDraft,
      activeLyricLine: 'Untuk kita menaklukkan dunia',
      prevLyricLine: 'Mimpi adalah kunci',
      nextLyricLine: 'Berlarilah tanpa lelah',
    });

    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(third).toBe(true);
    expect(computeWidgetSnapshotSignature(baseDraft)).not.toEqual(
      computeWidgetSnapshotSignature({ ...baseDraft, isPlaying: false })
    );
  });

  it('extracts synchronized prev/active/next lyric stanza window accurately with offset', () => {
    const synced = [
      { time: 10, text: 'Baris pertama' },
      { time: 20, text: 'Baris kedua aktif' },
      { time: 30, text: 'Baris ketiga berikutnya' },
    ];

    const early = extractActiveLyricWindow(synced, 5, 0);
    expect(early.index).toBe(0);
    expect(early.activeLine).toBe('Baris pertama');
    expect(early.nextLine).toBe('Baris kedua aktif');

    const mid = extractActiveLyricWindow(synced, 21, 0);
    expect(mid.index).toBe(1);
    expect(mid.prevLine).toBe('Baris pertama');
    expect(mid.activeLine).toBe('Baris kedua aktif');
    expect(mid.nextLine).toBe('Baris ketiga berikutnya');

    const withOffset = extractActiveLyricWindow(synced, 29.5, 1000);
    expect(withOffset.index).toBe(2);
    expect(withOffset.activeLine).toBe('Baris ketiga berikutnya');
  });

  it('strictly allowlists widget deep-links and rejects malicious schemes or unknown actions', () => {
    const summonX = parseWidgetDeepLink('refourx://widget?action=ACTION_SUMMON_X', 'android_widget');
    expect(summonX?.action).toBe('ACTION_SUMMON_X');
    expect(summonX?.source).toBe('android_widget');

    const mood = parseWidgetDeepLink('refourx://widget?action=ACTION_PLAY_MOOD&mood=fokus', 'ios_widget');
    expect(mood?.action).toBe('ACTION_PLAY_MOOD');
    expect(mood?.moodId).toBe('fokus');

    const voiceShortcut = parseWidgetDeepLink('refourx://voice', 'ios_widget');
    expect(voiceShortcut?.action).toBe('ACTION_SUMMON_X');

    const legacyKlyx = parseWidgetDeepLink('klyx://widget?action=ACTION_NEXT', 'android_widget');
    expect(legacyKlyx?.action).toBe('ACTION_NEXT');

    expect(parseWidgetDeepLink('https://evil.example/widget?action=ACTION_SUMMON_X')).toBeNull();
    expect(parseWidgetDeepLink('javascript:alert(1)')).toBeNull();
    expect(parseWidgetDeepLink('refourx://widget?action=DROP_TABLE')).toBeNull();
  });

  it('dispatches validated widget actions and persists clamped widget prefs', () => {
    const spy = vi.fn();
    const unsub = subscribeWidgetActions(spy);

    expect(isValidWidgetAction('ACTION_SUMMON_X')).toBe(true);
    expect(isValidWidgetAction('ACTION_HACK')).toBe(false);

    expect(
      dispatchWidgetAction({
        action: 'ACTION_SUMMON_X',
        source: 'global_shortcut',
        timestamp: Date.now(),
      })
    ).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].action).toBe('ACTION_SUMMON_X');

    unsub();

    const saved = saveWidgetPrefs({
      desktopMiniWidgetEnabled: true,
      desktopMiniWidgetOpacity: 0.2, // should clamp to >= 0.65
    });
    expect(saved.desktopMiniWidgetEnabled).toBe(true);
    expect(saved.desktopMiniWidgetOpacity).toBe(0.65);
    expect(loadWidgetPrefs().desktopMiniWidgetEnabled).toBe(true);
  });

  it('validates Electron widget action allowlist and refourx://auth protocol support', () => {
    expect(electronSecurity.isAllowedWidgetAction('ACTION_SUMMON_X')).toBe(true);
    expect(electronSecurity.isAllowedWidgetAction('ACTION_PLAY_PAUSE')).toBe(true);
    expect(electronSecurity.isAllowedWidgetAction('ACTION_PLAY_MOOD')).toBe(true);
    expect(electronSecurity.isAllowedWidgetAction('EVAL_JS')).toBe(false);
    expect(electronSecurity.isValidTaktAuthCallbackUrl('refourx://auth?code=abc')).toBe(true);
  });

  it('registers all 3 Android AppWidgetProviders idempotently with updatePeriodMillis="0" (event-driven)', () => {
    const sampleManifest = `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="TAKT">
        <activity android:name=".MainActivity">
        </activity>
    </application>
</manifest>`;
    const once = patchManifestContent(sampleManifest);
    const twice = patchManifestContent(once);
    expect(once).toBe(twice);
    expect(once).toContain('android:name=".widgets.ReFourXPlayerWidget"');
    expect(once).toContain('android:name=".widgets.ReFourXLyricsWidget"');
    expect(once).toContain('android:name=".widgets.ReFourXQuickMoodWidget"');
    expect(once).toContain('android:scheme="refourx" android:host="widget"');

    const sampleStrings = `<resources><string name="app_name">TAKT</string></resources>`;
    const patchedStrings = patchStringsXmlContent(sampleStrings);
    expect(patchedStrings).toContain('<string name="app_name">ReFourX</string>');
    expect(patchedStrings).toContain('name="widget_refourx_player_desc"');

    for (const infoXml of [
      'widget_refourx_player_info.xml',
      'widget_refourx_lyrics_info.xml',
      'widget_refourx_quick_mood_info.xml',
    ]) {
      const content = fs.readFileSync(
        path.join(ROOT, 'native', 'android', 'res', 'xml', infoXml),
        'utf8'
      );
      expect(content).toContain('android:updatePeriodMillis="0"');
    }
  });

  it('exposes iOS App Groups WidgetKit bridge and reloadAllTimelines in KlyxAudioEnginePlugin.swift', () => {
    const swiftSrc = fs.readFileSync(
      path.join(ROOT, 'ios', 'App', 'App', 'KlyxAudioEnginePlugin.swift'),
      'utf8'
    );
    const objcSrc = fs.readFileSync(
      path.join(ROOT, 'ios', 'App', 'App', 'KlyxAudioEnginePlugin.m'),
      'utf8'
    );
    expect(swiftSrc).toContain('group.id.my.ohternyatapedia.takt.widgets');
    expect(swiftSrc).toContain('WidgetCenter.shared.reloadAllTimelines()');
    expect(swiftSrc).toContain('func updateWidgetState');
    expect(swiftSrc).toContain('func consumePendingWidgetAction');
    expect(objcSrc).toContain('CAP_PLUGIN_METHOD(updateWidgetState');
    expect(objcSrc).toContain('CAP_PLUGIN_METHOD(consumePendingWidgetAction');
  });
});
