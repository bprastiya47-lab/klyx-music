import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../../..');
const require = createRequire(import.meta.url);
const electronSecurity = require('../../../electron/security.cjs') as {
  isAllowedMediaPermission: (permission: string, requestingUrl: string, serverOrigin: string) => boolean;
};

function readRepo(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('ReFourX v15.6 — Leo AI Mic, Foreground/Background/Screen-Off & Flagship Lockscreen Lyrics', () => {
  it('1.1 MainActivity & TaktPlayerPlugin auto-trigger listening after RECORD_AUDIO grant and report permanent denial', () => {
    const mainActivity = readRepo('native/android/MainActivity.java');
    const plugin = readRepo('native/android/TaktPlayerPlugin.java');

    expect(mainActivity).toContain('pendingVoiceTriggerAfterGrant');
    expect(mainActivity).toContain('pendingVoiceTriggerSource');
    expect(mainActivity).toContain('public void requestVoicePermissionAndTrigger(String source, String language)');
    expect(mainActivity).toContain('ReFourXVoiceService.triggerActiveListening(');
    expect(mainActivity).toContain('shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)');
    expect(mainActivity).toContain('"permission_permanently_denied"');

    expect(plugin).toContain('requestVoicePermissionAndTrigger(source, language)');
    expect(plugin).toContain('public void pushSyncedLyricsNative(PluginCall call)');
    expect(plugin).toContain('public void openLockscreenLyrics(PluginCall call)');
  });

  it('1.2 App.tsx, VoiceOrbOverlay.tsx, voiceEngine.ts, and Electron security prevent listening dead-states and allow same-origin audioCapture', () => {
    const appTsx = readRepo('src/App.tsx');
    const overlayTsx = readRepo('src/features/v10/voiceBot/VoiceOrbOverlay.tsx');
    const voiceEngine = readRepo('src/features/v10/voiceBot/voiceEngine.ts');

    for (const phase of [
      'permission_permanently_denied',
      'permission_denied',
      'fgs_blocked',
      'unavailable',
      'network_error',
      'audio_error',
      'battery_paused',
      "ev.phase === 'error'",
    ]) {
      expect(appTsx).toContain(phase);
    }
    expect(appTsx).toContain('15_000');
    expect(appTsx).toContain('pushSyncedLyricsNative');

    expect(overlayTsx).toContain('Coba Mic Lagi');
    expect(overlayTsx).toContain('Buka Pengaturan Izin');
    expect(overlayTsx).toContain('Pakai Chat Ketik');

    expect(voiceEngine).toContain('navigator.permissions');
    expect(voiceEngine).toContain("code === 'audio-capture'");
    expect(voiceEngine).toContain("code === 'network'");
    expect(voiceEngine).toContain('isElectronDesktopRuntime');

    // Electron strict own-origin guard for media AND audioCapture
    expect(
      electronSecurity.isAllowedMediaPermission(
        'audioCapture',
        'https://takt-music.vercel.app/home',
        'https://takt-music.vercel.app'
      )
    ).toBe(true);
    expect(
      electronSecurity.isAllowedMediaPermission(
        'audioCapture',
        'https://evil.example.com/home',
        'https://takt-music.vercel.app'
      )
    ).toBe(false);
    expect(
      electronSecurity.isAllowedMediaPermission(
        'media',
        'https://takt-music.vercel.app',
        'https://takt-music.vercel.app'
      )
    ).toBe(true);
    expect(
      electronSecurity.isAllowedMediaPermission(
        'geolocation',
        'https://takt-music.vercel.app',
        'https://takt-music.vercel.app'
      )
    ).toBe(false);
  });

  it('1.3 & 2.x ReFourXVoiceService supports on-device STT fallback, active retry/error reporting, Android 14/15 FGS reuse, chained & background/screen-off commands', () => {
    const voiceSvc = readRepo('native/android/ReFourXVoiceService.java');

    // Tuned wake-word & standby timings
    expect(voiceSvc).toContain('PARTIAL_WAKE_SETTLE_MS = 240L');
    expect(voiceSvc).toContain('STANDBY_FAST_POST_CAPTURE_COOLDOWN_MS = 260L');
    expect(voiceSvc).toContain('STANDBY_ACTIVE_BREATHER_MS = 350L');
    expect(voiceSvc).toContain('MAX_BACKOFF_MS = 5_000L');

    // Broadened direct "Leo <anything>" wake prefix without narrow lookahead
    expect(voiceSvc).toContain('leon|lion');
    expect(voiceSvc).toContain('Bicara ke Leo');

    // Android 14/15 FGS guard: reuse live activeService directly
    expect(voiceSvc).toContain('ReFourXVoiceService svc = activeService;');
    expect(voiceSvc).toContain('if (svc != null && !svc.isDestroyed)');

    // Android 12+ on-device STT fallback + offline hint
    expect(voiceSvc).toContain('SpeechRecognizer.isOnDeviceRecognitionAvailable(this)');
    expect(voiceSvc).toContain('SpeechRecognizer.createOnDeviceSpeechRecognizer(this)');
    expect(voiceSvc).toContain('RecognizerIntent.EXTRA_PREFER_OFFLINE');

    // Active error 1x retry + non-silent status dispatch
    expect(voiceSvc).toContain('ERROR_RECOGNIZER_BUSY');
    expect(voiceSvc).toContain('"network_error"');
    expect(voiceSvc).toContain('"audio_error"');

    // Native background/screen-off daily assistant, lyrics/lockscreen, chained commands, and non-silent delegation
    expect(voiceSvc).toContain('splitChainedCommands(');
    expect(voiceSvc).toContain('executeChainedCommandsAndRespond(');
    expect(voiceSvc).toContain('readCurrentBatteryPercent()');
    expect(voiceSvc).toContain('"native_time"');
    expect(voiceSvc).toContain('"native_date"');
    expect(voiceSvc).toContain('"native_battery"');
    expect(voiceSvc).toContain('"read_lyrics"');
    expect(voiceSvc).toContain('"open_lockscreen_lyrics"');
    expect(voiceSvc).toContain('perintah itu sudah Leo simpan dan akan dibuka begitu layar ReFourX aktif.');

    // Zero external paid LLM API keys invariant
    expect(voiceSvc).not.toMatch(/OPENAI_API_KEY|GEMINI_API_KEY|GROQ_API_KEY|OPENROUTER_API_KEY/);
  });

  it('3.x TaktPlaybackService, ReFourXLockscreenLyricsActivity, and patch-android.mjs deliver native synced lyrics engine, Media3 custom command, and flagship 5-line lockscreen player', () => {
    const playbackSvc = readRepo('native/android/TaktPlaybackService.java');
    const lockActivity = readRepo('native/android/ReFourXLockscreenLyricsActivity.java');
    const patcher = readRepo('scripts/patch-android.mjs');

    // Native LRC parser, JS bridge, LRCLIB HTTPS fetcher, 350ms screen-on ticker
    expect(playbackSvc).toContain('parseLrcContent(');
    expect(playbackSvc).toContain('setSyncedLyricsFromJs(');
    expect(playbackSvc).toContain('fetchLrclibSyncedLyrics(');
    expect(playbackSvc).toContain('https://lrclib.net/api/get?track_name=');
    expect(playbackSvc).toContain('https://lrclib.net/api/search?q=');
    expect(playbackSvc).toContain('NATIVE_LYRIC_TICK_MS = 350L');
    expect(playbackSvc).toContain('syncNativeLyricLinesForPosition(');
    expect(playbackSvc).toContain('getCurrentLockscreenPrev2Lyric()');
    expect(playbackSvc).toContain('getCurrentLockscreenNext2Lyric()');
    expect(playbackSvc).toContain('cycleRepeatMode()');

    // Media3 custom Lockscreen Lyrics command button
    expect(playbackSvc).toContain('CUSTOM_CMD_OPEN_LOCKSCREEN_LYRICS');
    expect(playbackSvc).toContain('Lirik Layar Kunci');
    expect(playbackSvc).toContain('setCustomLayout(');
    expect(playbackSvc).toContain('onCustomCommand(');

    // Flagship 5-line ReFourXLockscreenLyricsActivity
    expect(lockActivity).toContain('setShowWhenLocked(true)');
    expect(lockActivity).toContain('onNewIntent(Intent intent)');
    expect(lockActivity).toContain('prev2LyricView');
    expect(lockActivity).toContain('prevLyricView');
    expect(lockActivity).toContain('activeLyricView');
    expect(lockActivity).toContain('nextLyricView');
    expect(lockActivity).toContain('next2LyricView');
    expect(lockActivity).toContain('clockView');
    expect(lockActivity).toContain('Buka App');
    expect(lockActivity).toContain('Bicara ke Leo');
    expect(lockActivity).toContain('cycleRepeatMode()');
    expect(lockActivity).toContain('dispatchTransport("SHUFFLE")');
    expect(lockActivity).toContain('Memuat lirik sinkron...');

    // Manifest full-screen intent permission & lockscreen activity flags
    expect(patcher).toContain('android.permission.USE_FULL_SCREEN_INTENT');
    expect(patcher).toContain('android:showWhenLocked="true"');
    expect(patcher).toContain('android:excludeFromRecents="true"');
    expect(patcher).toContain('android:launchMode="singleTop"');
  });
});
