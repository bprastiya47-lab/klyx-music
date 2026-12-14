import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  patchBuildGradleContent,
  patchManifestContent,
  patchStringsXmlContent,
} from '../../../scripts/patch-android.mjs';
import {
  applyFloatingIslandConfig,
  classifyAudioOutputDevice,
  getAudioOutputDeviceBadge,
  loadFloatingIslandConfig,
  loadUsbDacBitPerfectPref,
  normalizeFloatingIslandConfig,
  saveFloatingIslandConfig,
  setUsbDacBitPerfectPref,
} from '../nativeFloatingIsland';
import { resetNativeAndroidPluginCacheForTest } from '../../player/engine/nativeAndroid';
import { clearSafeMemoryStorage } from '../../utils/safeStorage';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('ReFourX v13 Sprint 3B — Native Android Lanjutan, Floating Island & iOS Parity', () => {
  beforeEach(() => {
    clearSafeMemoryStorage();
    resetNativeAndroidPluginCacheForTest();
  });

  describe('1. Floating Dynamic Island Overlay Config & Audio Output Device Bridge', () => {
    it('normalizes and persists Floating Dynamic Island Overlay config safely', () => {
      expect(loadFloatingIslandConfig()).toEqual({ enabled: false, size: 'compact' });

      const saved = saveFloatingIslandConfig({
        enabled: true,
        size: 'standard',
        x: 42.6,
        y: -12,
      });
      expect(saved).toEqual({
        enabled: true,
        size: 'standard',
        x: 43,
        y: 0,
      });
      expect(loadFloatingIslandConfig()).toEqual(saved);

      const fallback = normalizeFloatingIslandConfig({
        enabled: false,
        size: 'unknown' as 'compact',
        x: Number.NaN,
      });
      expect(fallback).toEqual({ enabled: false, size: 'compact' });
    });

    it('gracefully applies Floating Island config on non-Android environments without throwing', async () => {
      const res = await applyFloatingIslandConfig({ enabled: true, size: 'standard' });
      expect(res.requiresPermission).toBe(false);
      expect(res.nativeApplied).toBe(false);
      expect(res.config.size).toBe('standard');
    });

    it('classifies USB-DAC, wired headset, Bluetooth, and speaker outputs accurately', () => {
      const usbDac = classifyAudioOutputDevice({
        type: 'usb-dac',
        productName: 'FiiO KA13',
        isUsbDac: true,
        supportsDirectHiRes: true,
        maxSampleRateHz: 192000,
        usbDacBitPerfect: true,
      });
      expect(usbDac.type).toBe('usb-dac');
      expect(usbDac.isUsbDac).toBe(true);
      expect(usbDac.supportsDirectHiRes).toBe(true);
      expect(getAudioOutputDeviceBadge(usbDac)).toBe('USB-DAC Bit-Perfect · 192 kHz');

      const wired = classifyAudioOutputDevice({ type: 'wired', productName: 'Sony IEM' });
      expect(wired.type).toBe('wired');
      expect(getAudioOutputDeviceBadge(wired)).toBe('Headset Kabel · Sony IEM');

      const bt = classifyAudioOutputDevice({ type: 'bluetooth', productName: 'AirPods Pro' });
      expect(bt.type).toBe('bluetooth');
      expect(getAudioOutputDeviceBadge(bt)).toBe('Bluetooth · AirPods Pro');

      const speaker = classifyAudioOutputDevice(undefined);
      expect(speaker.type).toBe('speaker');
      expect(speaker.maxSampleRateHz).toBe(48000);
    });

    it('persists USB-DAC Bit-Perfect preference safely', async () => {
      expect(loadUsbDacBitPerfectPref()).toBe(false);
      await setUsbDacBitPerfectPref(true);
      expect(loadUsbDacBitPerfectPref()).toBe(true);
      await setUsbDacBitPerfectPref(false);
      expect(loadUsbDacBitPerfectPref()).toBe(false);
    });
  });

  describe('2. Native Android Refactor, Media3/USB-DAC, Android Auto, Tile, PiP & Floating Island', () => {
    it('extracts AudioDspBridge, DeviceAudioMonitor, OfflineStorageManager, and OfflineCachePolicy cleanly', () => {
      const dspBridge = readRepoFile('native/android/AudioDspBridge.java');
      expect(dspBridge).toContain('setUsbDacBitPerfect');
      expect(dspBridge).toContain('TEN_BAND_HZ');
      expect(dspBridge).toContain('Equalizer');
      expect(dspBridge).toContain('LoudnessEnhancer');

      const deviceMonitor = readRepoFile('native/android/DeviceAudioMonitor.java');
      expect(deviceMonitor).toContain('AudioDeviceCallback');
      expect(deviceMonitor).toContain('TYPE_USB_DEVICE');
      expect(deviceMonitor).toContain('TYPE_BLUETOOTH_A2DP');
      expect(deviceMonitor).toContain('TYPE_WIRED_HEADSET');

      const offlineMgr = readRepoFile('native/android/OfflineStorageManager.java');
      expect(offlineMgr).toContain('TaktStreamResolver.getHttpClient()');
      expect(offlineMgr).toContain('OfflineCachePolicy');

      const playbackService = readRepoFile('native/android/TaktPlaybackService.java');
      expect(playbackService).toContain('AudioDspBridge');
      expect(playbackService).toContain('DeviceAudioMonitor');
      expect(playbackService).toContain('setUsbDacBitPerfect');

      const streamResolver = readRepoFile('native/android/TaktStreamResolver.java');
      expect(streamResolver).toContain('SHARED_HTTP_CLIENT');
      expect(streamResolver).toContain('ConnectionPool');
    });

    it('implements Android Auto MediaLibraryService, Quick Tile, Floating Island, Shortcuts & MainActivity Edge-to-Edge/PiP', () => {
      const autoService = readRepoFile('native/android/ReFourXMediaLibraryService.java');
      expect(autoService).toContain('extends MediaLibraryService');
      expect(autoService).toContain('onGetLibraryRoot');
      expect(autoService).toContain('onGetChildren');
      expect(autoService).toContain('NODE_FAVORITES');
      expect(autoService).toContain('NODE_PLAYLISTS');
      expect(autoService).toContain('NODE_OFFLINE');

      const tileService = readRepoFile('native/android/ReFourXQuickTileService.java');
      expect(tileService).toContain('extends TileService');
      expect(tileService).toContain('ACTION_WIDGET_PLAY_PAUSE');

      const islandService = readRepoFile('native/android/ReFourXFloatingIslandService.java');
      expect(islandService).toContain('Settings.canDrawOverlays');
      expect(islandService).toContain('TYPE_APPLICATION_OVERLAY');
      expect(islandService).toContain('Intent.ACTION_SCREEN_OFF');
      expect(islandService).toContain('ACTION_WIDGET_PLAY_PAUSE');

      const mainActivity = readRepoFile('native/android/MainActivity.java');
      expect(mainActivity).toContain('WindowCompat.setDecorFitsSystemWindows');
      expect(mainActivity).toContain('PictureInPictureParams');
      expect(mainActivity).toContain('handleIncomingAudioIntent');
      expect(mainActivity).toContain('OfflineCachePolicy.isAllowedIncomingAudioMime');

      const shortcutsXml = readRepoFile('native/android/res/xml/shortcuts.xml');
      expect(shortcutsXml).toContain('shortcut_search');
      expect(shortcutsXml).toContain('shortcut_offline');
      expect(shortcutsXml).toContain('shortcut_voice_x');
    });

    it('patches AndroidManifest, build.gradle (ABI splits), and strings.xml idempotently', () => {
      const baseManifest = `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="TAKT">
        <activity android:name=".MainActivity">
        </activity>
    </application>
</manifest>`;
      const onceM = patchManifestContent(baseManifest);
      const twiceM = patchManifestContent(onceM);
      expect(onceM).toBe(twiceM);
      expect(onceM).toContain('android.permission.SYSTEM_ALERT_WINDOW');
      expect(onceM).toContain('android:foregroundServiceType="mediaPlayback"');
      expect(onceM).toContain('android:foregroundServiceType="microphone"');
      expect(onceM).toContain('android:name=".ReFourXMediaLibraryService"');
      expect(onceM).toContain('android:name=".ReFourXQuickTileService"');
      expect(onceM).toContain('android:name=".ReFourXFloatingIslandService"');
      expect(onceM).toContain('android:supportsPictureInPicture="true"');
      expect(onceM).toContain('android.app.shortcuts');
      expect(onceM).toContain('android:mimeType="audio/*"');

      const baseGradle = `android {
    defaultConfig {
        versionCode 1
        versionName "1.0"
    }
    buildTypes {
        release {
            minifyEnabled false
        }
    }
}
dependencies {
    implementation "androidx.appcompat:appcompat:1.6.1"
}`;
      const onceG = patchBuildGradleContent(baseGradle);
      const twiceG = patchBuildGradleContent(onceG);
      expect(onceG).toBe(twiceG);
      expect(onceG).toContain('include "arm64-v8a", "armeabi-v7a"');
      expect(onceG).toContain('universalApk true');

      const baseStrings = `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <string name="app_name">TAKT</string>\n</resources>`;
      const onceS = patchStringsXmlContent(baseStrings);
      expect(onceS).toBe(patchStringsXmlContent(onceS));
      expect(onceS).toContain('shortcut_search_short');
      expect(onceS).toContain('shortcut_offline_short');
      expect(onceS).toContain('shortcut_voice_short');
    });
  });

  describe('3. iOS Native Parity (10-Band EQ, Soft Limiter, AirPlay & WidgetKit/Dynamic Island)', () => {
    it('completes iOS AVAudioEngine 10-band EQ, AVAudioUnitDynamicsProcessor, AVRoutePickerView, and WidgetKit templates', () => {
      const swiftMapper = readRepoFile('ios/App/App/KlyxBoostMapper.swift');
      expect(swiftMapper).toContain('eq10BandFrequencies');
      expect(swiftMapper).toContain('expandTo10Bands');
      expect(swiftMapper).toContain('softLimiterThresholdDb');

      const swiftPlugin = readRepoFile('ios/App/App/KlyxAudioEnginePlugin.swift');
      expect(swiftPlugin).toContain('AVAudioUnitEQ(numberOfBands: 10)');
      expect(swiftPlugin).toContain('AVAudioUnitDynamicsProcessor');
      expect(swiftPlugin).toContain('AVRoutePickerView');
      expect(swiftPlugin).toContain('presentAirPlayPicker');
      expect(swiftPlugin).toContain('audioRouteChanged');
      expect(swiftPlugin).toContain('MPMediaItemArtwork');

      const objcMacro = readRepoFile('ios/App/App/KlyxAudioEnginePlugin.m');
      expect(objcMacro).toContain('CAP_PLUGIN_METHOD(presentAirPlayPicker');
      expect(objcMacro).toContain('CAP_PLUGIN_METHOD(getAudioRoute');

      const widgetSwift = readRepoFile('ios/App/App/ReFourXWidgetKitTemplates.swift');
      expect(widgetSwift).toContain('ReFourXHomeWidget');
      expect(widgetSwift).toContain('.systemSmall');
      expect(widgetSwift).toContain('.systemMedium');
      expect(widgetSwift).toContain('ReFourXLockScreenWidget');
      expect(widgetSwift).toContain('.accessoryRectangular');
      expect(widgetSwift).toContain('ReFourXLiveActivityAttributes');
      expect(widgetSwift).toContain('ActivityConfiguration');
      expect(widgetSwift).toContain('DynamicIsland');
    });
  });

  describe('4. Frozen Invariants & Protected UI Elements', () => {
    it('preserves appId, legacy URL schemes, seasonal Beranda ornament, X Siaga pill, and STUDIO & AUDIO sidebar', () => {
      const cap = JSON.parse(readRepoFile('capacitor.config.json')) as {
        appId: string;
        plugins: { App: { customUrlSchemes: string[] } };
      };
      expect(cap.appId).toBe('id.my.ohternyatapedia.takt');
      expect(cap.plugins.App.customUrlSchemes).toEqual(
        expect.arrayContaining(['takt', 'klyx', 'refourx'])
      );

      const sidebar = readRepoFile('src/components/FloatingTopBar.tsx');
      expect(sidebar.toLowerCase()).toContain('studio &');
      expect(sidebar).toContain('Beranda');

      const voiceOrb = readRepoFile('src/features/v10/voiceBot/VoiceOrbOverlay.tsx');
      expect(voiceOrb).toContain('Leo Siaga');
    });
  });
});
