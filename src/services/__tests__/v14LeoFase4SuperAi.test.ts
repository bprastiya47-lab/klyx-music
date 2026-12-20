import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseVoiceIntent } from '../../features/v10/voiceBot/intentParser';
import {
  answerChorusTimestampQuestion,
  buildSimilarVibeQuery,
} from '../../features/v10/voiceBot/leoCatalogRag';
import {
  createDefaultLeoMemory,
  getTimeSlotFavoriteMood,
  loadLeoMemory,
  recordLeoAudioPreference,
  recordLeoPlaybackPattern,
  recordLeoTrackRepeat,
  recordLeoTrackSkip,
  resetLeoMemory,
  resolveLeoTimeSlot,
} from '../../features/v10/voiceBot/leoMemory';
import { buildProactiveLeoChips } from '../../features/v10/voiceBot/leoProactiveChips';
import {
  cancelOnDeviceSlmGeneration,
  postProcessSlmReply,
} from '../../features/v10/voiceBot/leoSlmClient';
import { suggestLeoStudioClip } from '../../features/v10/voiceBot/leoStudioHelper';
import {
  prepareNaturalTtsText,
  resolveLeoVoicePitch,
  selectPreferredLeoVoice,
} from '../../features/v10/voiceBot/leoVoiceProfile';
import {
  buildVoiceConfirmationText,
  resolveEffectiveVoiceFeedbackProfile,
} from '../../features/v10/voiceBot/voiceFeedback';
import type { SyncedLyricLine, Track } from '../../types/music';

const SAMPLE_TRACK: Track = {
  id: 'rfx-f4-1',
  title: 'Hujan di Bulan Juni',
  artist: 'Sal Priadi',
  album: 'Serta Mulia',
  genre: 'Indie Acoustic',
  duration: 210,
  artworkUrl: null,
  streamUrl: null,
  source: 'studio',
};

const SAMPLE_SYNCED_LYRICS: SyncedLyricLine[] = [
  { time: 14, text: 'Langit sore mulai turun pelan di jendela' },
  { time: 32, text: 'Kita duduk diam mendengar rintik hujan' },
  { time: 68, text: 'Tak ada yang lebih tabah dari hujan bulan Juni' },
  { time: 75, text: 'Dirahasiakannya rintik rindunya kepada pohon berbunga itu' },
  { time: 83, text: 'Tak ada yang lebih tabah dari hujan bulan Juni' },
  { time: 92, text: 'Biarkan malam menyimpan kenangan kita bersama' },
  { time: 138, text: 'Tak ada yang lebih tabah dari hujan bulan Juni' },
];

describe('Fase 4 — Upgrade Leo AI Super Kuat (100% Local-First)', () => {
  beforeEach(() => {
    try {
      window.localStorage.clear();
    } catch {
      // Ignore in non-DOM environments
    }
  });

  describe('1. Multi-Intent Chaining & Bahasa Gaul / Campuran', () => {
    it('parses a 4-action natural chained utterance into sequential executable intents', () => {
      const parsed = parseVoiceIntent(
        'Leo putar lagu santai buat hujan, nyalain ambience hujan, aktifin bass boost, terus pasang sleep timer 30 menit'
      );
      expect(parsed.type).toBe('compound');
      expect(parsed.chainedIntents).toHaveLength(4);

      const [playMood, ambience, eq, sleep] = parsed.chainedIntents!;
      expect(playMood.type).toBe('play_mood');
      expect(playMood.moodKey).toBe('santai');
      expect(playMood.moodQuery).toContain('rain');

      expect(ambience.type).toBe('ambience_control');
      expect(ambience.ambienceId).toBe('rain');
      expect(ambience.ambienceAction).toBe('on');

      expect(eq.type).toBe('eq_control');
      expect(eq.eqAction).toBe('bass_boost_on');

      expect(sleep.type).toBe('sleep_timer');
      expect(sleep.sleepMinutes).toBe(30);
    });

    it('handles colloquial Indonesian/English slang and tone commands accurately', () => {
      expect(parseVoiceIntent('ganti yang lebih ngebeat').type).toBe('tempo_faster');
      expect(parseVoiceIntent('kencengin dikit').type).toBe('volume_up');
      expect(parseVoiceIntent('pelanin dikit').type).toBe('volume_down');

      const warmer = parseVoiceIntent('bikin suaranya lebih adem');
      expect(warmer.type).toBe('eq_control');
      expect(warmer.eqPresetName).toBe('Acoustic');

      expect(parseVoiceIntent('blokir lagu ini').type).toBe('block');
      expect(parseVoiceIntent('potong bagian reff buat studio').type).toBe('open_studio_clip');
      expect(parseVoiceIntent('bagian reff-nya mulai detik berapa?').type).toBe('chorus_timestamp');

      const calmerSimilar = parseVoiceIntent('carikan lagu vibes mirip ini tapi lebih tenang');
      expect(calmerSimilar.type).toBe('play_similar');
      expect(calmerSimilar.vibeShift).toBe('calmer');

      const ambOff = parseVoiceIntent('matikan suara hujan');
      expect(ambOff.type).toBe('ambience_control');
      expect(ambOff.ambienceId).toBe('rain');
      expect(ambOff.ambienceAction).toBe('off');
    });

    it('generates natural confirmation strings for ambience, studio clip, and chorus intents', () => {
      expect(
        buildVoiceConfirmationText('ambience_control', 'id-ID', {
          ambienceAction: 'on',
          ambienceLabel: 'hujan',
        })
      ).toContain('hujan');
      expect(buildVoiceConfirmationText('open_studio_clip', 'id-ID')).toContain('Studio');
    });
  });

  describe('2. Track, Lirik & Studio Intelligence', () => {
    it('pinpoints chorus timestamp and recommends matching editorial visual presets', () => {
      const suggestion = suggestLeoStudioClip({
        trackTitle: SAMPLE_TRACK.title,
        artist: SAMPLE_TRACK.artist,
        genre: SAMPLE_TRACK.genre,
        durationSec: SAMPLE_TRACK.duration,
        syncedLyrics: SAMPLE_SYNCED_LYRICS,
      });

      expect(suggestion.startSec).toBeGreaterThanOrEqual(60);
      expect(suggestion.startSec).toBeLessThanOrEqual(90);
      expect(suggestion.recommendedPresetId).toBe('film-35mm');
      expect(suggestion.recommendedTemplateId).toBe('vinyl-turntable');
      expect(suggestion.recommendedPresetLabel).toContain('Vinyl 3D');

      const chorusAns = answerChorusTimestampQuestion({
        track: SAMPLE_TRACK,
        lyricLines: SAMPLE_SYNCED_LYRICS,
        lang: 'id-ID',
      });
      expect(chorusAns.startSec).toBe(suggestion.startSec);
      expect(chorusAns.replyText).toContain(`detik ke-${suggestion.startSec}`);
      expect(chorusAns.replyText).toContain('Studio');
    });

    it('builds vibe-shifted similar track search queries', () => {
      const calmerQ = buildSimilarVibeQuery(SAMPLE_TRACK, 'calmer');
      expect(calmerQ.toLowerCase()).toContain('sal priadi');
      expect(calmerQ.toLowerCase()).toContain('calm');

      const energeticQ = buildSimilarVibeQuery(SAMPLE_TRACK, 'energetic');
      expect(energeticQ.toLowerCase()).toContain('upbeat');
    });
  });

  describe('3. Smart Long-Term Memory & Proactive Smart Chips', () => {
    it('learns time-slot listening patterns, skip vs repeat counts, EQ/ambience preferences, and resets cleanly', () => {
      const lateNight = new Date(2026, 11, 20, 23, 30, 0);
      const morning = new Date(2026, 11, 20, 8, 15, 0);
      expect(resolveLeoTimeSlot(lateNight)).toBe('larut');
      expect(resolveLeoTimeSlot(morning)).toBe('pagi');

      recordLeoPlaybackPattern('Nadin Amizah', 'santai', lateNight);
      recordLeoAudioPreference({ eqPreset: 'Bass Boost', ambience: 'rain' });
      recordLeoTrackSkip('Artist X');
      recordLeoTrackSkip('Artist X');
      let mem = recordLeoTrackSkip('Artist X');

      expect(mem.consecutiveSkipCount).toBe(3);
      expect(mem.skippedArtists['Artist X']).toBe(3);
      expect(mem.preferredEqPreset).toBe('Bass Boost');
      expect(mem.preferredAmbience).toBe('rain');
      expect(getTimeSlotFavoriteMood(mem, lateNight)).toBe('santai');

      mem = recordLeoTrackRepeat('Nadin Amizah', 'santai', lateNight);
      expect(mem.consecutiveSkipCount).toBe(0);
      expect(mem.repeatedArtists['Nadin Amizah']).toBe(1);

      const fresh = resetLeoMemory(true);
      expect(fresh.consecutiveSkipCount).toBe(0);
      expect(Object.keys(fresh.skippedArtists)).toHaveLength(0);
      expect(fresh.preferredEqPreset).toBeNull();
      expect(fresh.preferredAmbience).toBeNull();
      expect(loadLeoMemory().timeSlotPatterns.larut.plays).toBe(0);
    });

    it('generates contextual proactive chips for 3+ skips, late night, and active track with lyrics', () => {
      const skipMemory = { ...createDefaultLeoMemory(), consecutiveSkipCount: 3 };
      const skipChips = buildProactiveLeoChips({
        memory: skipMemory,
        currentTrack: SAMPLE_TRACK,
        hasSyncedLyrics: false,
        now: new Date(2026, 11, 20, 14, 0, 0),
      });
      expect(skipChips).toContain('Ganti mood lebih tenang');
      expect(skipChips).toContain('Ganti yang lebih ngebeat');

      const nightChips = buildProactiveLeoChips({
        memory: createDefaultLeoMemory(),
        currentTrack: null,
        hasSyncedLyrics: false,
        now: new Date(2026, 11, 20, 23, 45, 0),
      });
      expect(nightChips).toContain('Pasang sleep timer 30 menit');
      expect(nightChips).toContain('Nyalain ambience hujan');

      const lyricChips = buildProactiveLeoChips({
        memory: createDefaultLeoMemory(),
        currentTrack: SAMPLE_TRACK,
        hasSyncedLyrics: true,
        now: new Date(2026, 11, 20, 15, 0, 0),
      });
      expect(lyricChips).toContain('Makna lagu ini');
      expect(lyricChips).toContain('Reff mulai detik berapa?');
      expect(lyricChips).toContain('Potong bagian reff buat Studio');
    });
  });

  describe('4. SLM Post-Processing, Barge-In & Natural TTS Calibration', () => {
    it('strips leaked role prefixes/markdown and respects persona brevity', () => {
      const cleaned = postProcessSlmReply(
        'Leo: **Santai dulu ya!** Kalimat kedua ini tetap masuk. Kalimat ketiga harus dipotong untuk mode ringkas.',
        'ringkas'
      );
      expect(cleaned).not.toMatch(/^leo:/i);
      expect(cleaned).not.toContain('**');
      expect(cleaned).toContain('Santai dulu ya!');
      expect(cleaned).not.toContain('Kalimat ketiga');
      expect(cancelOnDeviceSlmGeneration()).toBe(false);
    });

    it('enforces non-robotic pitch >= 0.92, Neural voice priority, natural punctuation & Android TTS parity', () => {
      expect(resolveLeoVoicePitch('male', true)).toBe(1.01);
      expect(resolveLeoVoicePitch('male', false)).toBe(0.94);
      expect(resolveLeoVoicePitch('female', true)).toBe(1.03);
      expect(resolveLeoVoicePitch('system', false)).toBe(1.0);

      const picked = selectPreferredLeoVoice(
        [
          { name: 'Generic Male ID', lang: 'id-ID', localService: true },
          { name: 'Microsoft Ardi Online (Natural) - Indonesian', lang: 'id-ID' },
        ],
        'id-ID',
        'male'
      );
      expect(picked.voice?.name).toContain('Natural');

      const naturalText = prepareNaturalTtsText('EQ · Bass Boost 45% — ReFourX', 'id-ID');
      expect(naturalText).toContain('equalizer');
      expect(naturalText).toContain('45 persen');
      expect(naturalText).not.toContain('·');

      const dayProfile = resolveEffectiveVoiceFeedbackProfile('normal', new Date(2026, 5, 1, 13, 0));
      const nightProfile = resolveEffectiveVoiceFeedbackProfile('auto', new Date(2026, 5, 1, 23, 30));
      expect(dayProfile.rate).toBe(1.08);
      expect(nightProfile.rate).toBe(0.99);

      const javaVoice = readFileSync(
        resolve(process.cwd(), 'native/android/ReFourXVoiceService.java'),
        'utf8'
      );
      const javaPlugin = readFileSync(
        resolve(process.cwd(), 'native/android/TaktPlayerPlugin.java'),
        'utf8'
      );
      expect(javaVoice).toContain('Voice.QUALITY_VERY_HIGH');
      expect(javaVoice).toContain('matchedTargetVoice ? 1.01f : 0.94f');
      expect(javaPlugin).toContain('prepareNativeNaturalTtsText');
    });
  });
});
