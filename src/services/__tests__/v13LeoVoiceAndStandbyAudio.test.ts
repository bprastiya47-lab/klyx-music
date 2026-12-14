import { describe, expect, it, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  getLeoVoiceSampleText,
  loadLeoVoiceGender,
  resolveLeoVoicePitch,
  saveLeoVoiceGender,
  selectPreferredLeoVoice,
  type VoiceCandidateLike,
} from '../../features/v10/voiceBot/leoVoiceProfile';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return readFileSync(resolve(ROOT, relPath), 'utf8');
}

describe('v13 Leo Voice Profile & Non-Interrupting Standby Audio Focus', () => {
  beforeEach(() => {
    try {
      window.localStorage.clear();
    } catch {
      // Ignore in non-DOM environments
    }
  });

  describe('1. Leo Male Voice Default & Gender Selection (Web & Android)', () => {
    it('defaults to male voice for Leo and persists user changes', () => {
      expect(loadLeoVoiceGender()).toBe('male');
      expect(saveLeoVoiceGender('female')).toBe('female');
      expect(loadLeoVoiceGender()).toBe('female');
      expect(saveLeoVoiceGender('system')).toBe('system');
      expect(loadLeoVoiceGender()).toBe('system');
      expect(saveLeoVoiceGender('male')).toBe('male');
      expect(loadLeoVoiceGender()).toBe('male');
    });

    it('selects male Indonesian voices (Microsoft Ardi / id-id-x-ide-local) over female defaults', () => {
      const idVoices: VoiceCandidateLike[] = [
        { name: 'Microsoft Gadis Online (Natural) - Indonesian', lang: 'id-ID' },
        { name: 'id-id-x-idc-local', lang: 'id-ID', localService: true },
        { name: 'Microsoft Ardi Online (Natural) - Indonesian', lang: 'id-ID' },
        { name: 'id-id-x-ide-local', lang: 'id-ID', localService: true },
      ];

      const malePick = selectPreferredLeoVoice(idVoices, 'id-ID', 'male');
      expect(malePick.matchedGender).toBe(true);
      expect(malePick.voice?.name.toLowerCase()).toMatch(/ardi|id-id-x-ide/);

      const femalePick = selectPreferredLeoVoice(idVoices, 'id-ID', 'female');
      expect(femalePick.matchedGender).toBe(true);
      expect(femalePick.voice?.name.toLowerCase()).toMatch(/gadis|id-id-x-idc/);
    });

    it('selects male English voices (Google UK English Male / en-us-x-iom) over female defaults', () => {
      const enVoices: VoiceCandidateLike[] = [
        { name: 'Microsoft Aria Online (Natural) - English (United States)', lang: 'en-US' },
        { name: 'en-us-x-sfg-local', lang: 'en-US', localService: true },
        { name: 'en-us-x-iom-local', lang: 'en-US', localService: true },
      ];

      const malePick = selectPreferredLeoVoice(enVoices, 'en-US', 'male');
      expect(malePick.matchedGender).toBe(true);
      expect(malePick.voice?.name).toBe('en-us-x-iom-local');
    });

    it('falls back to a deeper masculine pitch when a device only has female Indonesian voices', () => {
      const femaleOnlyVoices: VoiceCandidateLike[] = [
        { name: 'Microsoft Gadis - Indonesian', lang: 'id-ID' },
        { name: 'id-id-x-idc-local', lang: 'id-ID', localService: true },
      ];

      const pick = selectPreferredLeoVoice(femaleOnlyVoices, 'id-ID', 'male');
      expect(pick.matchedGender).toBe(false);
      expect(resolveLeoVoicePitch('male', false, 1.0)).toBe(0.78);
      expect(resolveLeoVoicePitch('male', true, 1.0)).toBe(0.94);
      expect(resolveLeoVoicePitch('female', true, 1.0)).toBe(1.03);
      expect(resolveLeoVoicePitch('system', true, 1.0)).toBe(1.0);
    });

    it('provides localized Leo voice sample text for settings preview', () => {
      expect(getLeoVoiceSampleText('id-ID')).toContain('Leo');
      expect(getLeoVoiceSampleText('en-US')).toContain('Leo');
    });
  });

  describe('2. Android Native Standby Must Not Stop Music on Ambient Sound', () => {
    it('uses smart audio focus in TaktPlaybackService so passive standby probes never pause playback', () => {
      const playbackJava = readRepoFile('native/android/TaktPlaybackService.java');
      expect(playbackJava).toContain('.setAudioAttributes(audioAttributes, false)');
      expect(playbackJava).toContain('playbackFocusChangeListener');
      expect(playbackJava).toContain('ReFourXVoiceService.isStandbyProbeInProgress()');
      expect(playbackJava).toContain('isPhoneCallAudioMode()');
      expect(playbackJava).toContain('public static boolean isPlayingAudio()');
      expect(playbackJava).toContain('requestPlaybackAudioFocus()');
      expect(playbackJava).toContain('abandonPlaybackAudioFocus()');
    });

    it('tracks standby probe state, routes speaker playback through silent VAD, and selects male TTS in ReFourXVoiceService', () => {
      const voiceJava = readRepoFile('native/android/ReFourXVoiceService.java');
      expect(voiceJava).toContain('isStandbyProbeInProgress()');
      expect(voiceJava).toContain('STANDBY_PROBE_FOCUS_GRACE_MS');
      expect(voiceJava).toContain('if (TaktPlaybackService.isPlayingAudio())');
      expect(voiceJava).toContain('VAD_MIN_VOICE_RMS_PLAYING_SPEAKER');
      expect(voiceJava).toContain('VAD_TRIGGER_CONSECUTIVE_FRAMES_PLAYING');
      expect(voiceJava).toContain('DEFAULT_VOICE_GENDER = "male"');
      expect(voiceJava).toContain('applyLeoTtsVoice(');
      expect(voiceJava).toContain('id-id-x-ide');
      expect(voiceJava).toContain('matchedTargetVoice ? 0.95f : 0.78f');
    });

    it('wires voiceGender & setNativeVoiceGender through TaktPlayerPlugin and Settings UI', () => {
      const pluginJava = readRepoFile('native/android/TaktPlayerPlugin.java');
      expect(pluginJava).toContain('setNativeVoiceGender');
      expect(pluginJava).toContain('isNativeTtsSpeakingNow()');
      expect(pluginJava).toContain('ReFourXVoiceService.applyLeoTtsVoice(');

      const settingsCard = readRepoFile('src/features/v10/voiceBot/LeoBrainSettingsCard.tsx');
      expect(settingsCard).toContain('Suara Leo');
      expect(settingsCard).toContain('Pria · Leo');
      expect(settingsCard).toContain('Tes Suara');
    });
  });
});
