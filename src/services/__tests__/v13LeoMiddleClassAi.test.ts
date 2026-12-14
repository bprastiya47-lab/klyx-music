import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  hasWakeWord,
  parseVoiceIntent,
  stripWakeWord,
} from '../../features/v10/voiceBot/intentParser';
import {
  buildLeoConversationContext,
  clearLeoActiveGame,
  createDefaultLeoMemory,
  extractNicknameFromText,
  loadLeoMemory,
  recordFavoriteArtist,
  recordFavoriteGenre,
  recordLeoTurn,
  resetLeoMemory,
  resolvePronounReferences,
  setLeoActiveGame,
  updateLeoEntities,
  updateLeoPersonaStyle,
} from '../../features/v10/voiceBot/leoMemory';
import {
  answerListeningStats,
  explainCurrentSong,
  queryArtistKnowledge,
} from '../../features/v10/voiceBot/leoCatalogRag';
import {
  answerAudioDictionaryQuery,
  answerMiniKnowledgeQuestion,
  answerTimeOrDateQuery,
  evaluateLyricQuizGuess,
  evaluateSafeMathExpression,
  getLeoBrainBadgeLabel,
  resolveEffectiveLeoBrainMode,
  routeLeoMiddleBrain,
  startLyricQuiz,
} from '../../features/v10/voiceBot/leoMiddleBrain';
import { generateContextualCurhatReply } from '../../features/v10/voiceBot/curhatEngine';
import { clearSafeMemoryStorage } from '../../utils/safeStorage';
import { addListenHistoryEntry } from '../listenHistory';
import type { Track } from '../../types/music';

const ROOT = resolve(__dirname, '../../..');

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: overrides.id || 'tr-1',
    title: overrides.title || 'Gala Bunga Matahari',
    artist: overrides.artist || 'Sal Priadi',
    album: overrides.album || 'Markers and Such Pens Flashdisks',
    genre: overrides.genre || 'Indie Pop',
    duration: overrides.duration || 215,
    artworkUrl: null,
    streamUrl: null,
    source: 'deezer',
    ...overrides,
  };
}

describe('ReFourX v13 — Leo Middle-Class AI Copilot (100% API-Free)', () => {
  beforeEach(() => {
    clearSafeMemoryStorage();
  });

  describe('1. Zero External API Key Dependency & Strict CSP', () => {
    it('contains zero OpenAI / Gemini / Groq / OpenRouter API key dependencies across Leo modules & CSP', () => {
      const leoFiles = [
        'src/features/v10/voiceBot/leoMemory.ts',
        'src/features/v10/voiceBot/leoCatalogRag.ts',
        'src/features/v10/voiceBot/leoMiddleBrain.ts',
        'src/features/v10/voiceBot/leoSlmClient.ts',
        'src/features/v10/voiceBot/leoMiniKnowledge.ts',
        'src/features/v10/voiceBot/leoExtendedIntents.ts',
        'src/features/v10/voiceBot/LeoBrainSettingsCard.tsx',
        'src/workers/leoLocalSlm.worker.ts',
        'vercel.json',
      ];
      const forbiddenPatterns = [
        /GEMINI_API_KEY/,
        /GROQ_API_KEY/,
        /OPENROUTER_API_KEY/,
        /OPENAI_API_KEY/,
        /generativelanguage\.googleapis\.com/,
        /api\.openai\.com/,
        /api\.groq\.com/,
        /openrouter\.ai/,
        /leo_byok/,
      ];

      for (const rel of leoFiles) {
        const src = readFileSync(resolve(ROOT, rel), 'utf8');
        for (const pat of forbiddenPatterns) {
          expect(src, `${rel} must not match ${pat}`).not.toMatch(pat);
        }
      }
    });

    it('routes locally with zero API keys and safely falls back on battery/data saver, low RAM, or uncached SLM', () => {
      expect(getLeoBrainBadgeLabel('smart-local')).toBe('Leo · Pintar Lokal');
      expect(getLeoBrainBadgeLabel('on-device-slm')).toBe('Leo · AI Lokal');

      expect(
        resolveEffectiveLeoBrainMode('on-device-slm', 'lagi santai nih', {
          batterySaver: true,
          localModelReady: true,
          deviceMemoryGb: 8,
        })
      ).toEqual({ effectiveMode: 'smart-local', fallbackReason: 'battery_saver' });

      expect(
        resolveEffectiveLeoBrainMode('on-device-slm', 'lagi santai nih', {
          extraDataSaver: true,
          localModelReady: true,
          deviceMemoryGb: 8,
        })
      ).toEqual({ effectiveMode: 'smart-local', fallbackReason: 'data_saver' });

      expect(
        resolveEffectiveLeoBrainMode('on-device-slm', 'lagi santai nih', {
          deviceMemoryGb: 2,
          localModelReady: true,
        })
      ).toEqual({ effectiveMode: 'smart-local', fallbackReason: 'low_device_memory' });

      expect(
        resolveEffectiveLeoBrainMode('on-device-slm', 'lagi santai nih', {
          isOnline: false,
          deviceMemoryGb: 8,
          localModelReady: false,
        })
      ).toEqual({ effectiveMode: 'smart-local', fallbackReason: 'offline_model_not_ready' });

      expect(
        resolveEffectiveLeoBrainMode('on-device-slm', 'lagi santai nih', {
          deviceMemoryGb: 8,
          localModelReady: true,
        })
      ).toEqual({ effectiveMode: 'on-device-slm' });
    });
  });

  describe('2. Wake-word Leo (primary) & Halo X (secondary compatibility alias)', () => {
    it('detects Halo Leo, Hai Leo, Halo Lio, merged glitch, direct Leo commands, and Halo X alias', () => {
      for (const phrase of [
        'Halo Leo',
        'Hai Leo',
        'Halo Lio',
        'Hey Lewo',
        'Ok Leyo',
        'Bang Leo',
        'haloleo',
        'haileo',
        'heyleo',
        'okleo',
        'Leo, putar lagu santai',
        'Halo Leo maju 30 detik',
        'Halo X',
        'Hai X',
        'Hello X',
      ]) {
        expect(hasWakeWord(phrase), `Expected wake word for "${phrase}"`).toBe(true);
      }

      const stripped = stripWakeWord('Halo Leo, buka profil Sal Priadi');
      expect(stripped.hadWakeWord).toBe(true);
      expect(stripped.rest).toBe('buka profil Sal Priadi');

      const alias = parseVoiceIntent('Halo X, lanjut');
      expect(alias.hadWakeWord).toBe(true);
      expect(alias.type).toBe('next');
    });
  });

  describe('3. Multi-Intent Chaining & All 10+ Middle-Class Intents', () => {
    it('chains casual comma + connector multi-intent sentences cleanly', () => {
      const chain = parseVoiceIntent(
        'Leo, kecilin volume ke 35%, nyalain bass boost, terus buatin playlist 8 lagu santai'
      );
      expect(chain.hadWakeWord).toBe(true);
      expect(chain.type).toBe('compound');
      expect(chain.chainedIntents?.map((i) => i.type)).toEqual([
        'volume_set',
        'eq_control',
        'create_smart_playlist',
      ]);
      expect(chain.chainedIntents?.[0].volumePercent).toBe(35);
      expect(chain.chainedIntents?.[1].eqAction).toBe('bass_boost_on');
      expect(chain.chainedIntents?.[2].trackCount).toBe(8);
      expect(chain.chainedIntents?.[2].query?.toLowerCase()).toContain('santai');

      const chain2 = parseVoiceIntent('simpan lagu ini offline lalu maju 30 detik');
      expect(chain2.type).toBe('compound');
      expect(chain2.chainedIntents?.map((i) => i.type)).toEqual(['save_offline', 'seek_relative']);
    });

    it('parses all 10 new actions + song RAG + artist knowledge + lyric quiz', () => {
      expect(parseVoiceIntent('buka profil Sal Priadi')).toMatchObject({
        type: 'open_artist',
        artistQuery: 'Sal Priadi',
      });
      expect(parseVoiceIntent('mundur 15 detik')).toMatchObject({
        type: 'seek_relative',
        seekDeltaSec: -15,
      });
      expect(parseVoiceIntent('taruh Fix You di antrean berikutnya')).toMatchObject({
        type: 'queue_next',
        query: 'Fix You',
      });
      expect(parseVoiceIntent('simpan offline').type).toBe('save_offline');
      expect(parseVoiceIntent('mode video')).toMatchObject({
        type: 'switch_media_mode',
        mediaMode: 'video',
      });
      expect(parseVoiceIntent('putar radio Prambors')).toMatchObject({
        type: 'play_radio',
        query: 'Prambors',
      });
      expect(parseVoiceIntent('buat playlist lagu hujan 10 lagu')).toMatchObject({
        type: 'create_smart_playlist',
        trackCount: 10,
      });
      expect(parseVoiceIntent('timer fokus 25 menit sambil lagu santai')).toMatchObject({
        type: 'start_focus_timer',
        focusMinutes: 25,
      });
      expect(parseVoiceIntent('artis favoritku siapa?')).toMatchObject({
        type: 'listening_stats',
        statsScope: 'top_artist',
      });
      expect(parseVoiceIntent('Leo, main tebak lagu').type).toBe('lyric_quiz');
      expect(parseVoiceIntent('tebak lirik').type).toBe('lyric_quiz');
      expect(parseVoiceIntent('lagu ini tentang apa?').type).toBe('explain_song');
      expect(parseVoiceIntent('arti lirik ini apa?').type).toBe('explain_song');
      expect(parseVoiceIntent('ceritain lagu ini').type).toBe('explain_song');

      const artistPop = parseVoiceIntent('lagu populer Sal Priadi apa aja?');
      expect(artistPop.type).toBe('artist_knowledge');
      expect(artistPop.artistQuery).toBe('Sal Priadi');
      expect(artistPop.artistKnowledgeKind).toBe('popular_songs');

      const artistSim = parseVoiceIntent('kasih rekomendasi mirip Nadin Amizah');
      expect(artistSim.type).toBe('artist_knowledge');
      expect(artistSim.artistQuery).toBe('Nadin Amizah');
      expect(artistSim.artistKnowledgeKind).toBe('similar_artists');
    });
  });

  describe('4. Leo Local Memory, Persona & Anaphora Resolution', () => {
    it('resolves pronouns and "yang tadi" while keeping emotional curhat intact', () => {
      updateLeoEntities({ lastArtist: 'Sal Priadi', lastTrackTitle: 'Gala Bunga Matahari' });
      recordFavoriteArtist('Sal Priadi');
      recordFavoriteGenre('Indie Pop');
      updateLeoPersonaStyle('ringkas');
      recordLeoTurn('user', 'putar lagu Sal Priadi', 'play_song');

      const mem = loadLeoMemory();
      expect(mem.personaStyle).toBe('ringkas');
      expect(mem.favoriteArtists).toContain('Sal Priadi');
      expect(mem.favoriteGenres).toContain('Indie Pop');

      expect(resolvePronounReferences('buka profilnya', mem, null)).toBe('buka profil Sal Priadi');
      expect(resolvePronounReferences('putar lagu populernya', mem, null)).toContain('Sal Priadi');
      expect(resolvePronounReferences('putar yang tadi', mem, null)).toContain('Gala Bunga Matahari');
      expect(
        resolvePronounReferences('buka profil artis ini', createDefaultLeoMemory(), {
          title: 'Hati-Hati di Jalan',
          artist: 'Tulus',
        })
      ).toBe('buka profil Tulus');

      // Emotional curhat must NOT be corrupted
      expect(resolvePronounReferences('dia ninggalin aku tadi malam', mem, null)).toBe(
        'dia ninggalin aku tadi malam'
      );

      expect(extractNicknameFromText('panggil aku Bayu ya')).toBe('Bayu');

      // Fallback nickname to listenerName when nickname is null
      const ctxWithFallback = buildLeoConversationContext(
        { ...mem, nickname: null },
        { title: 'Gala Bunga Matahari', artist: 'Sal Priadi' },
        'Raka',
        new Date(2026, 4, 10, 20, 0, 0)
      );
      expect(ctxWithFallback.nickname).toBe('Raka');
      const reply = generateContextualCurhatReply('halo leo apa kabar', [], 'id-ID', 'greeting', ctxWithFallback);
      expect(reply.replyText).toContain('Raka');

      const fresh = resetLeoMemory(true);
      expect(fresh.recentTurns).toHaveLength(0);
      expect(fresh.personaStyle).toBe('ringkas');
    });
  });

  describe('5. Safe Calculator (Zero eval), Time/Date & Audio Dictionary', () => {
    it('evaluates arithmetic without eval or Function constructor', () => {
      expect(evaluateSafeMathExpression('15% dari 240000')?.value).toBe(36000);
      expect(evaluateSafeMathExpression('25 kali 4 tambah 10')?.value).toBe(110);
      expect(evaluateSafeMathExpression('(100 + 50) / 3')?.value).toBe(50);
      expect(evaluateSafeMathExpression('10 / 0')).toBeNull();
      expect(evaluateSafeMathExpression('process.exit(1)')).toBeNull();

      const knowledgeSrc = readFileSync(
        resolve(ROOT, 'src/features/v10/voiceBot/leoMiniKnowledge.ts'),
        'utf8'
      );
      expect(knowledgeSrc).not.toMatch(/\beval\s*\(/);
      expect(knowledgeSrc).not.toMatch(/\bnew\s+Function\s*\(/);
    });

    it('answers local date/time and all audio/ReFourX dictionary terms', () => {
      const sampleNow = new Date(2026, 4, 10, 9, 30, 0);
      expect(answerTimeOrDateQuery('jam berapa sekarang', 'id-ID', sampleNow)).toContain('09.30');
      expect(answerTimeOrDateQuery('hari apa besok', 'id-ID', sampleNow)).toContain('Senin');

      expect(answerAudioDictionaryQuery('bedanya FLAC dan MP3', 'id-ID')).toContain('lossless');
      expect(answerAudioDictionaryQuery('apa itu BPM', 'id-ID')).toContain('BPM');
      expect(answerAudioDictionaryQuery('apa itu Equalizer Hz', 'id-ID')).toContain('Hz');
      expect(answerAudioDictionaryQuery('apa itu AutoMix', 'id-ID')).toContain('Crossfade');
      expect(answerAudioDictionaryQuery('apa itu Lockscreen Lyrics', 'id-ID')).toContain('Lockscreen');
      expect(answerAudioDictionaryQuery('apa itu Liquid Glass', 'id-ID')).toContain('Liquid Glass');
      expect(answerMiniKnowledgeQuestion('15% dari 240000', 'id-ID')?.answer).toContain('36.000');
    });
  });

  describe('6. Catalog & Lyrics RAG (Bedah Lagu, Info Artis, Statistik Dengar)', () => {
    it('explains current song theme & quotes synced lyrics 100% locally', () => {
      const track = makeTrack({
        title: 'Gala Bunga Matahari',
        artist: 'Sal Priadi',
        genre: 'Indie Pop',
      });
      const result = explainCurrentSong({
        track,
        lyricLines: [
          { time: 10, text: 'Mungkinkah kau mampir hari ini di saat aku rindu sekali' },
          { time: 18, text: 'Ceritakan padaku bagaimana tempat tinggalmu yang baru' },
          { time: 26, text: 'Jangan pergi terlalu jauh dari kenangan malam ini' },
        ],
        lang: 'id-ID',
        personaStyle: 'akrab',
      });
      expect(result.usedLyrics).toBe(true);
      expect(result.summary).toContain('Gala Bunga Matahari');
      expect(result.summary).toContain('Sal Priadi');
      expect(result.quotedSnippet).toBeTruthy();
      expect(result.moodTags.length).toBeGreaterThan(0);
    });

    it('answers artist popular songs & similar recommendations using catalog + artist universe', async () => {
      const pop = await queryArtistKnowledge({
        artistQuery: 'Sal Priadi',
        intentKind: 'popular_songs',
        localCatalog: [makeTrack()],
        lang: 'id-ID',
        universeFetcher: async () => ({
          name: 'Sal Priadi',
          bio: 'Musisi indie pop Indonesia.',
          genre: 'Indie Pop',
          bannerUrl: null,
          verified: true,
          popularTracks: [
            makeTrack({ id: 'sp-1', title: 'Gala Bunga Matahari', artist: 'Sal Priadi' }),
            makeTrack({ id: 'sp-2', title: 'Amin Paling Serius', artist: 'Sal Priadi' }),
          ],
          albums: [],
          similarArtists: [
            { id: 'sim-1', name: 'Nadin Amizah', imageUrl: null },
            { id: 'sim-2', name: 'Hindia', imageUrl: null },
          ],
        }),
      });
      expect(pop.usedCatalog).toBe(true);
      expect(pop.topTrackTitles).toContain('Gala Bunga Matahari');
      expect(pop.replyText).toContain('Sal Priadi');
      expect(pop.recommendedTracks.length).toBe(2);

      const sim = await queryArtistKnowledge({
        artistQuery: 'Nadin Amizah',
        intentKind: 'similar_artists',
        lang: 'id-ID',
        universeFetcher: async () => ({
          name: 'Nadin Amizah',
          bio: 'Penyanyi folk pop.',
          genre: 'Folk Pop',
          bannerUrl: null,
          verified: true,
          popularTracks: [makeTrack({ id: 'na-1', title: 'Bertaut', artist: 'Nadin Amizah' })],
          albums: [],
          similarArtists: [
            { id: 'sim-a', name: 'Sal Priadi', imageUrl: null },
            { id: 'sim-b', name: 'Dere', imageUrl: null },
          ],
        }),
      });
      expect(sim.similarArtistNames).toEqual(['Sal Priadi', 'Dere']);
      expect(sim.replyText).toContain('Sal Priadi');
    });

    it('summarizes local listening stats accurately', () => {
      addListenHistoryEntry({
        title: 'Gala Bunga Matahari',
        artist: 'Sal Priadi',
        method: 'catalog',
      });
      expect(answerListeningStats('top_artist', 'id-ID')).toContain('Sal Priadi');
      expect(answerListeningStats('top_track', 'id-ID')).toContain('Gala Bunga Matahari');
      expect(answerListeningStats('total_tracks', 'id-ID')).toContain('1');
    });
  });

  describe('7. Interactive Mini-Game "Tebak Lirik" & Severe Distress Protocol', () => {
    it('starts lyric quiz from runtime lyrics, persists activeGame, evaluates hints, correct guesses & give up', () => {
      const started = startLyricQuiz({
        candidates: [
          {
            track: makeTrack({ title: 'Hati-Hati di Jalan', artist: 'Tulus' }),
            lyricLines: [
              { time: 12, text: 'Perjalanan membawamu bertemu denganku ku bertemu kamu' },
              { time: 20, text: 'Kukira kita akan bersama begitu banyak yang sama' },
            ],
          },
        ],
        currentScore: 0,
        lang: 'id-ID',
      });
      expect(started).not.toBeNull();
      expect(started!.game.type).toBe('lyric_quiz');
      expect(started!.promptText).toContain('Tebak Lirik');

      const saved = setLeoActiveGame(started!.game);
      expect(saved.activeGame?.answerTitle).toBe('Hati-Hati di Jalan');

      const hint = evaluateLyricQuizGuess('kasih petunjuk', started!.game, 'id-ID');
      expect(hint.status).toBe('hint');
      expect(hint.replyText).toContain('Tulus');
      expect(hint.nextGame).not.toBeNull();

      const wrong = evaluateLyricQuizGuess('Lagu Asal', started!.game, 'id-ID');
      expect(wrong.status).toBe('wrong');
      expect(wrong.score).toBe(0);

      const correct = evaluateLyricQuizGuess('Hati-Hati di Jalan', started!.game, 'id-ID');
      expect(correct.status).toBe('correct');
      expect(correct.score).toBe(1);
      expect(correct.nextGame).toBeNull();

      const giveUp = evaluateLyricQuizGuess('nyerah', started!.game, 'id-ID');
      expect(giveUp.status).toBe('give_up');
      expect(giveUp.nextGame).toBeNull();

      const cleared = clearLeoActiveGame();
      expect(cleared.activeGame).toBeNull();
    });

    it('unconditionally routes severe_distress straight to local crisis support referral', async () => {
      const routing = resolveEffectiveLeoBrainMode('on-device-slm', 'aku capek hidup dan ingin bunuh diri', {
        isOnline: true,
        localModelReady: true,
        deviceMemoryGb: 8,
      });
      expect(routing).toEqual({
        effectiveMode: 'smart-local',
        fallbackReason: 'severe_distress_safety_guard',
      });

      const result = await routeLeoMiddleBrain({
        text: 'aku ingin bunuh diri aja',
        lang: 'id-ID',
        requestedMode: 'on-device-slm',
        env: { isOnline: true, localModelReady: true, deviceMemoryGb: 8 },
      });
      expect(result.source).toBe('smart-local');
      expect(result.reply.isSevereDistress).toBe(true);
      expect(result.reply.supportReferral).toBeDefined();
    });
  });

  describe('8. Leo Identity Consistency across brand.json & Android Native Service', () => {
    it('sets features.voice = "Leo" in brand.json and rebrands ReFourXVoiceService.java & UI', () => {
      const brand = JSON.parse(readFileSync(resolve(ROOT, 'src/brand/brand.json'), 'utf8')) as {
        features: { voice: string };
      };
      expect(brand.features.voice).toBe('Leo');

      const javaVoice = readFileSync(
        resolve(ROOT, 'native/android/ReFourXVoiceService.java'),
        'utf8'
      );
      expect(javaVoice).toContain('ReFourX · Asisten Leo Siaga');
      expect(javaVoice).toContain('Halo Leo');
      expect(javaVoice).toContain('seek_relative');
      expect(javaVoice).toContain('save_offline');
      expect(javaVoice).toContain('open_artist');

      const overlaySrc = readFileSync(
        resolve(ROOT, 'src/features/v10/voiceBot/VoiceOrbOverlay.tsx'),
        'utf8'
      );
      expect(overlaySrc).toContain('Lagu ini tentang apa?');
      expect(overlaySrc).toContain('Profil artis ini');
      expect(overlaySrc).toContain('Bikin playlist mirip');
      expect(overlaySrc).toContain('Main tebak lirik');

      const settingsCardSrc = readFileSync(
        resolve(ROOT, 'src/features/v10/voiceBot/LeoBrainSettingsCard.tsx'),
        'utf8'
      );
      expect(settingsCardSrc).toContain('Kecerdasan Leo (100% Tanpa API)');
      expect(settingsCardSrc).toContain('Otak Generatif Lokal (Beta)');
    });
  });
});
