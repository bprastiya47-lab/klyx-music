import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseVoiceIntent, hasWakeWord } from '../../features/v10/voiceBot/intentParser';
import {
  cleanColloquialMusicQuery,
  findMatchingLocalLibraryTracks,
  normalizeIndonesianColloquial,
  recoverUnknownVoiceIntent,
  resolveContextualFollowUpIntent,
} from '../../features/v10/voiceBot/leoSmartRecovery';
import { createDefaultLeoMemory } from '../../features/v10/voiceBot/leoMemory';
import type { Track } from '../../types/music';

const ROOT = path.resolve(__dirname, '../../..');

function makeTrack(id: string, title: string, artist: string): Track {
  return {
    id,
    title,
    artist,
    album: 'Single',
    genre: 'Pop',
    duration: 210,
    artworkUrl: 'https://example.com/art.jpg',
    streamUrl: 'https://example.com/audio.mp3',
    source: 'youtube',
  };
}

describe('ReFourX v13.2 Patch 9 — Wake-Word Android 11–15 Visibility & Native Play-Song', () => {
  it('injects Android 11+ <queries> for RecognitionService and TTS_SERVICE in patch-android.mjs', () => {
    const patcher = fs.readFileSync(path.join(ROOT, 'scripts/patch-android.mjs'), 'utf8');
    expect(patcher).toContain('<queries>');
    expect(patcher).toContain('android.speech.RecognitionService');
    expect(patcher).toContain('android.intent.action.TTS_SERVICE');
  });

  it('hardens ReFourXVoiceService.java so onEndOfSpeech never drops recognizerBusy and onError rescues partial wake-words', () => {
    const voiceSvc = fs.readFileSync(path.join(ROOT, 'native/android/ReFourXVoiceService.java'), 'utf8');
    // onEndOfSpeech must NOT reset recognizerBusy = false before onResults arrives
    const onEndMatch = voiceSvc.match(/public void onEndOfSpeech\(\)\s*\{([\s\S]*?)\n\s{4}\}/);
    expect(onEndMatch).not.toBeNull();
    expect(onEndMatch![1]).not.toContain('recognizerBusy = false');
    expect(onEndMatch![1]).toContain('STANDBY_END_OF_SPEECH_WATCHDOG_MS');

    // onError must rescue detected partial wake-word & one-breath & active partial commands
    expect(voiceSvc).toContain('savedPartialWake');
    expect(voiceSvc).toContain('savedOneBreath');
    expect(voiceSvc).toContain('savedActivePartial');
    expect(voiceSvc).toContain('Rescuing partial wake word on STT error');

    // Standby must NOT force 6000ms minimum length stall
    expect(voiceSvc).not.toContain('activeCommandMode ? 1500L : 6000L');

    // Native on-device song & mood playback works in foreground, background, and screen-off
    expect(voiceSvc).toContain('executeNativeVoiceSongSearch');
    expect(voiceSvc).toContain('TaktStreamResolver.searchCatalog');
    expect(voiceSvc).toContain('TaktPlaybackService.enqueueVoiceSearchItemsAndStart');
    expect(voiceSvc).toContain('extractMoodQuery');
    expect(voiceSvc).toContain('setSystemMusicVolumePercent');
    expect(voiceSvc).toContain('setNativeSleepTimer');
  });

  it('exposes playVoiceSearchItems and cold-start enqueueVoiceSearchItemsAndStart in TaktPlaybackService.java', () => {
    const playbackSvc = fs.readFileSync(path.join(ROOT, 'native/android/TaktPlaybackService.java'), 'utf8');
    expect(playbackSvc).toContain('public void playVoiceSearchItems(');
    expect(playbackSvc).toContain('public static boolean enqueueVoiceSearchItemsAndStart(');
    expect(playbackSvc).toContain('ACTION_PLAY_VOICE_SEARCH');
    expect(playbackSvc).toContain('case "SHUFFLE":');
  });

  it('commits one-breath standby song commands in Web/Desktop voiceEngine.ts without waiting forever for isFinal', () => {
    const engine = fs.readFileSync(
      path.join(ROOT, 'src/features/v10/voiceBot/voiceEngine.ts'),
      'utf8'
    );
    expect(engine).toContain('const standbySettleMs = isFastStandbyCommand ? 550 : 1200;');
  });
});

describe('ReFourX v13.2 Patch 9 — Supercharged 100% API-Free Leo AI NLU & Smart Recovery', () => {
  it('recognizes Halo Leo, Hello Leo, Hey Leo, and colloquial Indonesian STT variants', () => {
    for (const phrase of [
      'Halo Leo',
      'Hello Leo',
      'Hey Leo',
      'Hai Lio',
      'Oke Leo',
      'Halo Leo setel lagu Komang dong',
      'Hello Leo play Blinding Lights please',
      'Haloleo',
      'Heylo',
    ]) {
      expect(hasWakeWord(phrase)).toBe(true);
    }
  });

  it('parses casual Indonesian "setel lagu" phrasings cleanly without trailing fillers glued to query', () => {
    const cases: Array<[string, string]> = [
      ['Halo Leo setel lagu Komang dong', 'Komang'],
      ['Hello Leo tolong setelin lagu Hati-Hati di Jalan ya', 'Hati-Hati di Jalan'],
      ['bisa mainin lagu Sial Mahalini nih', 'Sial Mahalini'],
      ['aku pengen denger lagu Bertaut dong', 'Bertaut'],
      ['coba putarin lagu Nadin Amizah ya', 'Nadin Amizah'],
      ['Leo, play Starboy please', 'Starboy'],
    ];

    for (const [input, expectedQuery] of cases) {
      const parsed = parseVoiceIntent(input);
      expect(parsed.type).toBe('play_song');
      expect(parsed.query).toBe(expectedQuery);
    }
  });

  it('cleans colloquial fillers & normalizes Indonesian voice contractions', () => {
    expect(cleanColloquialMusicQuery('berjudul Komang dong ya')).toBe('Komang');
    expect(normalizeIndonesianColloquial('stelin lagu ini dan puterin lagi')).toBe(
      'setel lagu ini dan putar lagi'
    );
  });

  it('resolves contextual follow-ups from active track & memory', () => {
    const mem = createDefaultLeoMemory();
    mem.activeEntities.lastArtist = 'Tulus';
    const current = makeTrack('t1', 'Monokrom', 'Tulus');

    const moreByArtist = resolveContextualFollowUpIntent('lagu lain dari dia dong', 'id-ID', mem, current);
    expect(moreByArtist?.type).toBe('play_song');
    expect(moreByArtist?.query).toContain('Tulus');

    const somethingElse = resolveContextualFollowUpIntent('setel yang lain', 'id-ID', mem, current);
    expect(somethingElse?.type).toBe('play_similar');

    const openProfile = resolveContextualFollowUpIntent('buka profilnya', 'id-ID', mem, current);
    expect(openProfile?.type).toBe('open_artist');
    expect(openProfile?.artistQuery).toBe('Tulus');

    const louder = resolveContextualFollowUpIntent('lebih keras lagi', 'id-ID', mem, current);
    expect(louder?.type).toBe('volume_up');
  });

  it('recovers unknown utterances into local library playback, mood playback, followed artists, or warm chat without external API keys', () => {
    const pool = [
      makeTrack('1', 'Komang', 'Raim Laode'),
      makeTrack('2', 'Bertaut', 'Nadin Amizah'),
      makeTrack('3', 'Hati-Hati di Jalan', 'Tulus'),
    ];
    const mem = createDefaultLeoMemory();

    // Direct fuzzy local library match when user only says the song title
    const localHits = findMatchingLocalLibraryTracks('komang', pool);
    expect(localHits.length).toBe(1);
    expect(localHits[0].title).toBe('Komang');

    const recoveredLocal = recoverUnknownVoiceIntent('komang dong', {
      language: 'id-ID',
      libraryTracks: pool,
      followedArtists: ['Sal Priadi'],
      memory: mem,
    });
    expect(recoveredLocal.kind).toBe('play_local_track');
    if (recoveredLocal.kind === 'play_local_track') {
      expect(recoveredLocal.track.title).toBe('Komang');
    }

    // Followed artist bare name promotes to play_song
    const recoveredArtist = recoverUnknownVoiceIntent('Sal Priadi', {
      language: 'id-ID',
      libraryTracks: pool,
      followedArtists: ['Sal Priadi'],
      memory: mem,
    });
    expect(recoveredArtist.kind).toBe('intent');
    if (recoveredArtist.kind === 'intent') {
      expect(recoveredArtist.intent.type).toBe('play_song');
      expect(recoveredArtist.intent.query).toBe('Sal Priadi');
    }

    // Activity/mood inference
    const recoveredMood = recoverUnknownVoiceIntent('butuh musik buat nugas', {
      language: 'id-ID',
      libraryTracks: pool,
      memory: mem,
    });
    expect(recoveredMood.kind).toBe('intent');
    if (recoveredMood.kind === 'intent') {
      expect(recoveredMood.intent.type).toBe('play_mood');
      expect(recoveredMood.intent.moodKey).toBe('fokus');
    }

    // Conversational fallback instead of dead-end unknown error
    const recoveredChat = recoverUnknownVoiceIntent('menurutmu hari ini cerah banget ya', {
      language: 'id-ID',
      libraryTracks: pool,
      memory: mem,
    });
    expect(recoveredChat.kind).toBe('chat_fallback');

    // Verify zero external LLM API keys in leoSmartRecovery.ts
    const src = fs.readFileSync(
      path.join(ROOT, 'src/features/v10/voiceBot/leoSmartRecovery.ts'),
      'utf8'
    );
    expect(src).not.toMatch(/OPENAI_API_KEY|GEMINI_API_KEY|GROQ_API_KEY|OPENROUTER_API_KEY/);
  });
});
