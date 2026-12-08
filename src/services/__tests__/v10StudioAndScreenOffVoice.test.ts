import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { hasWakeWord, parseVoiceIntent } from '../../features/v10/voiceBot/intentParser';
import {
  getNativeScreenOffVoiceStatus,
  isAndroidScreenOffVoiceSupported,
  mapNativeRouteToVoiceAudioRoute,
} from '../../features/v10/voiceBot/nativeVoiceBridge';
import { patchManifestContent } from '../../../scripts/patch-android.mjs';

const ROOT = path.resolve(__dirname, '../../..');

describe('ReFourX Studio TDZ Crash Fix (Strict DAG — Zero Circular Imports)', () => {
  it('loads studioUltraHdEngine before studioVideoEngine without MOTION_LYRIC_STYLES TDZ ReferenceError', async () => {
    vi.resetModules();
    const ultraHd = await import('../../features/v9/studio/studioUltraHdEngine');
    const videoEngine = await import('../studioVideoEngine');

    expect(Array.isArray(ultraHd.V9_KINETIC_MOTION_STYLES)).toBe(true);
    expect(ultraHd.V9_KINETIC_MOTION_STYLES).toHaveLength(8);
    expect(ultraHd.V9_KINETIC_MOTION_STYLES).toBe(videoEngine.MOTION_LYRIC_STYLES);
    expect(ultraHd.isSupportedKineticMotionStyle('kinetic-typewriter')).toBe(true);
    expect(ultraHd.sanitizeStudioLyricLines([])).toEqual(['ReFourX Studio']);

    const plan = ultraHd.buildBeatSyncAutoCutPlan({ bpm: 124, clipDurationSec: 15, sceneCount: 3 });
    expect(plan.cutTimesSec[0]).toBe(0);
    expect(plan.cutTimesSec.length).toBeGreaterThanOrEqual(2);
    const scene = ultraHd.resolveBeatSyncSceneAtTime(plan, 2.5);
    expect(scene.sceneIndex).toBeGreaterThanOrEqual(0);
  });

  it('enforces strict acyclic DAG between beatSyncAutoCut, studioVideoEngine, and studioUltraHdEngine', () => {
    const videoSrc = fs.readFileSync(path.join(ROOT, 'src/services/studioVideoEngine.ts'), 'utf8');
    const leafSrc = fs.readFileSync(
      path.join(ROOT, 'src/features/v9/studio/beatSyncAutoCut.ts'),
      'utf8'
    );
    const ultraSrc = fs.readFileSync(
      path.join(ROOT, 'src/features/v9/studio/studioUltraHdEngine.ts'),
      'utf8'
    );

    expect(videoSrc).not.toMatch(/from\s+['"][^'"]*studioUltraHdEngine['"]/);
    expect(videoSrc).toMatch(/from\s+['"]\.\.\/features\/v9\/studio\/beatSyncAutoCut['"]/);
    expect(leafSrc).not.toMatch(/^\s*import\s+/m);
    expect(ultraSrc).not.toMatch(/export\s+const\s+V9_KINETIC_MOTION_STYLES\s*=\s*MOTION_LYRIC_STYLES/);
  });
});

describe('ReFourX Voice Assistant X — Zero-Touch "Hello X" / "Halo X" & Android Screen-Off Service', () => {
  it('recognizes natural Indonesian & English "Hello X" / "Halo X" / "Helo X" wake phrases', () => {
    expect(hasWakeWord('Hello X')).toBe(true);
    expect(hasWakeWord('Hello, X')).toBe(true);
    expect(hasWakeWord('Helo X')).toBe(true);
    expect(hasWakeWord('Halo X')).toBe(true);
    expect(hasWakeWord('Hey X')).toBe(true);

    const wakeOnly = parseVoiceIntent('Hello X');
    expect(wakeOnly.type).toBe('wake_only');
    expect(wakeOnly.hadWakeWord).toBe(true);

    const nextEn = parseVoiceIntent('Hello X, next');
    expect(nextEn.type).toBe('next');
    expect(nextEn.hadWakeWord).toBe(true);
    expect(nextEn.language).toBe('en-US');

    const playId = parseVoiceIntent('Helo X putar lagu Hati-Hati di Jalan');
    expect(playId.type).toBe('play_song');
    expect(playId.hadWakeWord).toBe(true);
    expect(playId.query).toBe('Hati-Hati di Jalan');
    expect(playId.language).toBe('id-ID');
  });

  it('registers FOREGROUND_SERVICE_MICROPHONE and ReFourXVoiceService idempotently in AndroidManifest', () => {
    const sampleManifest = `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="TAKT">
        <activity android:name=".MainActivity">
        </activity>
    </application>
</manifest>`;

    const patchedOnce = patchManifestContent(sampleManifest);
    const patchedTwice = patchManifestContent(patchedOnce);

    expect(patchedOnce).toBe(patchedTwice);
    expect(patchedOnce).toContain('android.permission.FOREGROUND_SERVICE_MICROPHONE');
    expect(patchedOnce).toContain('android.permission.BLUETOOTH_CONNECT');
    expect(patchedOnce).toContain('android:name=".ReFourXVoiceService"');
    expect(patchedOnce).toContain('android:foregroundServiceType="microphone"');
  });

  it('wires native ReFourXVoiceService and TaktPlaybackService screen-off ducking + TWS button hooks', () => {
    const voiceSvc = fs.readFileSync(
      path.join(ROOT, 'native/android/ReFourXVoiceService.java'),
      'utf8'
    );
    const playbackSvc = fs.readFileSync(
      path.join(ROOT, 'native/android/TaktPlaybackService.java'),
      'utf8'
    );
    const pluginSrc = fs.readFileSync(
      path.join(ROOT, 'native/android/TaktPlayerPlugin.java'),
      'utf8'
    );

    expect(voiceSvc).toContain('FOREGROUND_SERVICE_TYPE_MICROPHONE');
    expect(voiceSvc).toContain('SpeechRecognizer');
    expect(voiceSvc).toContain('TextToSpeech');
    expect(voiceSvc).toContain('executeVoiceTransport');
    expect(voiceSvc).toContain('setVoiceDucking');

    expect(playbackSvc).toContain('onMediaButtonEvent');
    expect(playbackSvc).toContain('KEYCODE_VOICE_ASSIST');
    expect(playbackSvc).toContain('setVoiceDucking');
    expect(playbackSvc).toContain('0.15f');

    expect(pluginSrc).toContain('startScreenOffVoiceStandby');
    expect(pluginSrc).toContain('stopScreenOffVoiceStandby');
    expect(pluginSrc).toContain('triggerNativeVoiceListening');
    expect(pluginSrc).toContain('getScreenOffVoiceStatus');
  });

  it('degrades gracefully on non-Android web runtimes', async () => {
    expect(isAndroidScreenOffVoiceSupported()).toBe(false);
    const status = await getNativeScreenOffVoiceStatus();
    expect(status.supported).toBe(false);
    expect(status.standbyRunning).toBe(false);
    expect(mapNativeRouteToVoiceAudioRoute('bluetooth_tws').kind).toBe('bluetooth_tws');
    expect(mapNativeRouteToVoiceAudioRoute('wired_headset').kind).toBe('wired_headset');
    expect(mapNativeRouteToVoiceAudioRoute('speaker').kind).toBe('speaker');
  });
});
