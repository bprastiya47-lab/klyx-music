import { describe, expect, it, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  getLeoVoiceSampleText,
  loadLeoVoiceGender,
  prepareNaturalTtsText,
  resolveLeoVoicePitch,
  saveLeoVoiceGender,
  selectPreferredLeoVoice,
  type VoiceCandidateLike,
} from '../../features/v10/voiceBot/leoVoiceProfile';
import { resolveEffectiveVoiceFeedbackProfile } from '../../features/v10/voiceBot/voiceFeedback';
import { hasWakeWord, stripWakeWord } from '../../features/v10/voiceBot/intentParser';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return readFileSync(resolve(ROOT, relPath), 'utf8');
}

describe('v13 Leo Voice Profile, Natural TTS Calibration & Non-Interrupting Standby Audio Focus', () => {
  beforeEach(() => {
    try {
      window.localStorage.clear();
    } catch {
      // Ignore in non-DOM environments
    }
  });

  describe('1. Leo Light Natural Male Voice, Neural Priority & TTS Preprocessor', () => {
    it('defaults to male voice for Leo and persists user changes', () => {
      expect(loadLeoVoiceGender()).toBe('male');
      expect(saveLeoVoiceGender('female')).toBe('female');
      expect(loadLeoVoiceGender()).toBe('female');
      expect(saveLeoVoiceGender('system')).toBe('system');
      expect(loadLeoVoiceGender()).toBe('system');
      expect(saveLeoVoiceGender('male')).toBe('male');
      expect(loadLeoVoiceGender()).toBe('male');
    });

    it('prioritizes Neural/Natural high-quality male Indonesian voices over generic local voices', () => {
      const idVoices: VoiceCandidateLike[] = [
        { name: 'Microsoft Gadis Online (Natural) - Indonesian', lang: 'id-ID' },
        { name: 'Basic Male Indonesian', lang: 'id-ID', localService: true },
        { name: 'Microsoft Ardi Online (Natural) - Indonesian', lang: 'id-ID' },
      ];

      const malePick = selectPreferredLeoVoice(idVoices, 'id-ID', 'male');
      expect(malePick.matchedGender).toBe(true);
      expect(malePick.voice?.name).toBe('Microsoft Ardi Online (Natural) - Indonesian');

      const femalePick = selectPreferredLeoVoice(idVoices, 'id-ID', 'female');
      expect(femalePick.matchedGender).toBe(true);
      expect(femalePick.voice?.name).toBe('Microsoft Gadis Online (Natural) - Indonesian');
    });

    it('selects male English Neural/WaveNet voices over female defaults', () => {
      const enVoices: VoiceCandidateLike[] = [
        { name: 'Microsoft Aria Online (Natural) - English (United States)', lang: 'en-US' },
        { name: 'en-us-x-sfg-local', lang: 'en-US', localService: true },
        { name: 'en-us-x-iom-local', lang: 'en-US', localService: true },
      ];

      const malePick = selectPreferredLeoVoice(enVoices, 'en-US', 'male');
      expect(malePick.matchedGender).toBe(true);
      expect(malePick.voice?.name).toBe('en-us-x-iom-local');
    });

    it('keeps Leo pitch light, clear, and strictly >= 0.92 (zero robotic 0.78 distortion)', () => {
      const femaleOnlyVoices: VoiceCandidateLike[] = [
        { name: 'Microsoft Gadis - Indonesian', lang: 'id-ID' },
        { name: 'id-id-x-idc-local', lang: 'id-ID', localService: true },
      ];

      const pick = selectPreferredLeoVoice(femaleOnlyVoices, 'id-ID', 'male');
      expect(pick.matchedGender).toBe(false);

      // Male matched = 1.01 (light & relaxed), fallback = 0.94 (never below 0.92 even in night mode)
      expect(resolveLeoVoicePitch('male', true, 1.0)).toBe(1.01);
      expect(resolveLeoVoicePitch('male', false, 1.0)).toBe(0.94);
      expect(resolveLeoVoicePitch('male', false, 0.98)).toBeGreaterThanOrEqual(0.92);
      expect(resolveLeoVoicePitch('male', false, 0.7)).toBeGreaterThanOrEqual(0.92);
      expect(resolveLeoVoicePitch('female', true, 1.0)).toBe(1.03);
      expect(resolveLeoVoicePitch('female', false, 1.0)).toBe(1.06);
      expect(resolveLeoVoicePitch('system', true, 1.0)).toBe(1.0);
    });

    it('calibrates relaxed tempo rates across normal, concise, and night feedback profiles', () => {
      const day = new Date(2026, 5, 1, 14, 0, 0);
      const night = new Date(2026, 5, 1, 23, 30, 0);

      const normal = resolveEffectiveVoiceFeedbackProfile('normal', day);
      expect(normal.rate).toBe(1.08);
      expect(normal.pitch).toBe(1.01);

      const concise = resolveEffectiveVoiceFeedbackProfile('concise', day);
      expect(concise.rate).toBe(1.12);
      expect(concise.pitch).toBe(1.02);

      const quiet = resolveEffectiveVoiceFeedbackProfile('auto', night);
      expect(quiet.volume).toBe(0.46);
      expect(quiet.rate).toBe(0.99);
      expect(quiet.pitch).toBe(0.98);
    });

    it('cleans emojis, markdown, stiff separators, and technical abbreviations via prepareNaturalTtsText', () => {
      const idOut = prepareNaturalTtsText('🎵 **EQ** Bass Boost · 80% | 120 BPM — ReFourX v13 & Leo!', 'id-ID');
      expect(idOut).not.toContain('🎵');
      expect(idOut).not.toContain('**');
      expect(idOut).not.toContain('·');
      expect(idOut).not.toContain('|');
      expect(idOut).not.toContain('—');
      expect(idOut).toContain('equalizer');
      expect(idOut).toContain('80 persen');
      expect(idOut).toContain('120 B P M');
      expect(idOut).toContain('versi 13');
      expect(idOut).toContain(' dan ');

      const enOut = prepareNaturalTtsText('EQ · 65% & v13.2', 'en-US');
      expect(enOut).toContain('equalizer');
      expect(enOut).toContain('65 percent');
      expect(enOut).toContain(' and ');
      expect(enOut).toContain('version 13.2');
    });

    it('provides localized Leo voice sample text for settings preview', () => {
      expect(getLeoVoiceSampleText('id-ID')).toContain('Leo');
      expect(getLeoVoiceSampleText('en-US')).toContain('Leo');
    });
  });

  describe('2. Android Native Standby, Neural TTS Selection & Wake-Word Responsiveness', () => {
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

    it('selects installed high-quality neural voices with light non-robotic pitch & responsive standby in ReFourXVoiceService', () => {
      const voiceJava = readRepoFile('native/android/ReFourXVoiceService.java');
      expect(voiceJava).toContain('isStandbyProbeInProgress()');
      expect(voiceJava).toContain('STANDBY_PROBE_FOCUS_GRACE_MS');
      expect(voiceJava).toContain('if (TaktPlaybackService.isPlayingAudio())');
      expect(voiceJava).toContain('VAD_MIN_VOICE_RMS_PLAYING_SPEAKER');
      expect(voiceJava).toContain('VAD_TRIGGER_CONSECUTIVE_FRAMES_PLAYING');
      expect(voiceJava).toContain('DEFAULT_VOICE_GENDER = "male"');
      expect(voiceJava).toContain('applyLeoTtsVoice(');
      expect(voiceJava).toContain('KEY_FEATURE_NOT_INSTALLED');
      expect(voiceJava).toContain('Voice.QUALITY_VERY_HIGH');
      expect(voiceJava).toContain('id-id-x-dfz');
      expect(voiceJava).toContain('id-id-x-ide');
      expect(voiceJava).toContain('matchedTargetVoice ? 1.01f : 0.94f');
      expect(voiceJava).toContain('NORMAL_TTS_RATE = 1.07f');
      expect(voiceJava).not.toContain('0.78f');
      // Responsive foreground + background + screen-off wake-word detection without 30s deaf sleep
      expect(voiceJava).toContain('shouldUseDirectStandbyNow()');
      expect(voiceJava).toContain('WAKE_ANYWHERE_PATTERN');
      expect(voiceJava).toContain('recognizerWatchdogTask');
      expect(voiceJava).toContain('wakeLockRenewTask');
      expect(voiceJava).toContain('screenStateReceiver');
      expect(voiceJava).toContain('STANDBY_VAD_HANDOVER_DELAY_MS');
      expect(voiceJava).toContain('PARTIAL_WAKE_SETTLE_MS');
      expect(voiceJava).not.toContain('STANDBY_NO_MATCH_COOLDOWN_MS = 30_000L');
    });

    it('detects wake-word "Hello Leo" / "Halo Leo" even when preceded by song lyrics or fuzzy Indonesian STT variants', () => {
      expect(hasWakeWord('cinta kamu hello leo')).toBe(true);
      expect(stripWakeWord('cinta kamu hello leo putar lagu tulus')).toEqual({
        hadWakeWord: true,
        rest: 'putar lagu tulus',
      });
      expect(hasWakeWord('halo rio')).toBe(true);
      expect(hasWakeWord('hello neo')).toBe(true);
      expect(hasWakeWord('helo liyo')).toBe(true);
      // Bare non-Leo names without wake greeting must NOT false-trigger
      expect(hasWakeWord('rio lagi makan')).toBe(false);
      expect(hasWakeWord('neo matrix')).toBe(false);
    });

    it('wires voiceGender, setNativeVoiceGender & light voice selector through TaktPlayerPlugin and Settings UI', () => {
      const pluginJava = readRepoFile('native/android/TaktPlayerPlugin.java');
      expect(pluginJava).toContain('setNativeVoiceGender');
      expect(pluginJava).toContain('isNativeTtsSpeakingNow()');
      expect(pluginJava).toContain('ReFourXVoiceService.applyLeoTtsVoice(');
      expect(pluginJava).toContain('1.07f');

      const settingsCard = readRepoFile('src/features/v10/voiceBot/LeoBrainSettingsCard.tsx');
      expect(settingsCard).toContain('Suara Leo');
      expect(settingsCard).toContain('Pria Enteng');
      expect(settingsCard).toContain('Bawaan Perangkat');
      expect(settingsCard).toContain('Tes Suara Leo');
    });
  });
});
