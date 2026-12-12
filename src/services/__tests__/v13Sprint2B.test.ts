import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Track } from '../../types/music';
import { parseVoiceIntent } from '../../features/v10/voiceBot/intentParser';
import {
  correctVoiceSearchQuery,
  deduplicateVoiceSearchResults,
} from '../../features/v10/voiceBot/searchDeduplicate';
import {
  ALLOW_VOICE_RECORDING_DISK_PERSISTENCE,
  buildVoiceConfirmationText,
  isNightQuietHours,
  resolveEffectiveVoiceFeedbackProfile,
  saveVoiceFeedbackMode,
  toConciseVoiceReply,
} from '../../features/v10/voiceBot/voiceFeedback';
import {
  detectSevereDistress,
  generateContextualCurhatReply,
  recommendCurhatTracksFromCatalog,
} from '../../features/v10/voiceBot/curhatEngine';
import {
  BLOCK_SNOOZE_30D_MS,
  blockByChannel,
  blockByDurationRange,
  blockByKeyword,
  clearAllBlockedEntries,
  filterBlockedTracks,
  getSnoozeRemainingDays,
  isTrackBlocked,
  resetBlockerCacheForTests,
  snoozeTrack30Days,
} from '../../features/v10/songBlocker/blockerEngine';
import { isTrackAllowedInKidsMode, type KidsModeConfig } from '../kidsMode';
import { appendSmartQueueTracks } from '../../player/queueController';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function makeTrack(
  overrides: Partial<Track> & { id: string; title: string; artist: string }
): Track {
  return {
    album: 'Single',
    genre: 'Pop',
    artworkUrl: 'https://example.com/cover.jpg',
    streamUrl: 'https://example.com/audio.mp3',
    duration: 215,
    source: 'youtube',
    ...overrides,
  };
}

function makeKidsConfig(enabled: boolean): KidsModeConfig {
  return {
    enabled,
    dailyLimitMinutes: 60,
    approvedPlaylistOnly: false,
    approvedPlaylistIds: [],
    usedTodayMinutes: 0,
    lastUsageDay: new Date().toISOString().slice(0, 10),
  };
}

describe('ReFourX v13 Sprint 2B — Voice Assistant "Hai X", Curhat Engine & Advanced Blocker', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
    resetBlockerCacheForTests();
    clearAllBlockedEntries();
    saveVoiceFeedbackMode('auto');
  });

  describe('1. Voice Intent Parser — Compound Commands, Slang & Audio Controls', () => {
    it('parses compound commands chained with "lalu" / "terus"', () => {
      const intent1 = parseVoiceIntent('Hai X, kecilkan volume ke 40 persen lalu putar lagu santai');
      expect(intent1.type).toBe('compound');
      expect(intent1.chainedIntents).toBeDefined();
      expect(intent1.chainedIntents?.length).toBe(2);
      expect(intent1.chainedIntents?.[0].type).toBe('volume_set');
      expect(intent1.chainedIntents?.[0].volumePercent).toBe(40);
      expect(intent1.chainedIntents?.[1].type).toBe('play_mood');
      expect(intent1.chainedIntents?.[1].moodKey).toBe('santai');

      const intent2 = parseVoiceIntent('X, nyalain bass boost terus putar lagu Bernadya');
      expect(intent2.type).toBe('compound');
      expect(intent2.chainedIntents?.[0].type).toBe('eq_control');
      expect(intent2.chainedIntents?.[0].eqAction).toBe('bass_boost_on');
      expect(intent2.chainedIntents?.[1].type).toBe('play_song');
      expect(intent2.chainedIntents?.[1].query?.toLowerCase()).toContain('bernadya');
    });

    it('splits contextual "dan" for two explicit commands without breaking song titles containing "dan"', () => {
      const chained = parseVoiceIntent('sukai lagu ini dan lanjut');
      expect(chained.type).toBe('compound');
      expect(chained.chainedIntents?.[0].type).toBe('like');
      expect(chained.chainedIntents?.[1].type).toBe('next');

      const songWithDan = parseVoiceIntent('putar lagu Hujan dan Rindu');
      expect(songWithDan.type).toBe('play_song');
      expect(songWithDan.query?.toLowerCase()).toContain('hujan dan rindu');
    });

    it('recognizes Indonesian daily slang and EQ / Booster / Driving / Sleep Timer controls', () => {
      expect(parseVoiceIntent('gasin lagu berikutnya').type).toBe('next');
      expect(parseVoiceIntent('setelin lagu santai dong').type).toBe('play_mood');

      const eqOpen = parseVoiceIntent('buka equalizer');
      expect(eqOpen.type).toBe('eq_control');
      expect(eqOpen.eqAction).toBe('open');

      const bassOff = parseVoiceIntent('matikan bass boost');
      expect(bassOff.type).toBe('eq_control');
      expect(bassOff.eqAction).toBe('bass_boost_off');

      const booster = parseVoiceIntent('aktifin volume booster 180 persen');
      expect(booster.type).toBe('booster_control');
      expect(booster.boosterPercent).toBe(180);

      const driving = parseVoiceIntent('nyalain mode berkendara');
      expect(driving.type).toBe('driving_mode');
      expect(driving.drivingAction).toBe('open');

      const sleep = parseVoiceIntent('pasang sleep timer 30 menit');
      expect(sleep.type).toBe('sleep_timer');
      expect(sleep.sleepMinutes).toBe(30);
    });
  });

  describe('2. Phonetic Correction & Fuzzy Matching in Voice Search', () => {
    it('corrects common Indonesian & global STT phonetic mis-transcriptions', () => {
      const r1 = correctVoiceSearchQuery('bernadia satu bulan');
      expect(r1.changed).toBe(true);
      expect(r1.corrected.toLowerCase()).toContain('bernadya');

      const r2 = correctVoiceSearchQuery('jusi lusi lantas');
      expect(r2.changed).toBe(true);
      expect(r2.corrected.toLowerCase()).toContain('juicy luicy');

      const r3 = correctVoiceSearchQuery('tailor swif lover');
      expect(r3.changed).toBe(true);
      expect(r3.corrected.toLowerCase()).toContain('taylor swift');

      const r4 = correctVoiceSearchQuery('de wiken blinding lights');
      expect(r4.changed).toBe(true);
      expect(r4.corrected.toLowerCase()).toContain('the weeknd');
    });

    it('ranks official track above karaoke/remix after phonetic correction', () => {
      const tracks = [
        makeTrack({
          id: 't-karaoke',
          title: 'Satu Bulan (Karaoke Instrumental)',
          artist: 'Karaoke TV',
          duration: 200,
        }),
        makeTrack({
          id: 't-official',
          title: 'Satu Bulan',
          artist: 'Bernadya',
          duration: 201,
        }),
      ];
      const ranked = deduplicateVoiceSearchResults(tracks, { query: 'bernadia satu bulan' });
      expect(ranked[0]?.id).toBe('t-official');
    });
  });

  describe('3. Voice Feedback Night/Concise Mode & Privacy/Native Guards', () => {
    it('switches automatically to quieter concise mode during night hours', () => {
      const nightDate = new Date(2026, 5, 1, 23, 30, 0);
      const dayDate = new Date(2026, 5, 1, 14, 0, 0);

      expect(isNightQuietHours(nightDate)).toBe(true);
      expect(isNightQuietHours(dayDate)).toBe(false);

      const nightProfile = resolveEffectiveVoiceFeedbackProfile('auto', nightDate);
      expect(nightProfile.effectiveMode).toBe('night');
      expect(nightProfile.concise).toBe(true);
      expect(nightProfile.volume).toBeLessThan(0.55);

      const dayProfile = resolveEffectiveVoiceFeedbackProfile('auto', dayDate);
      expect(dayProfile.effectiveMode).toBe('normal');
      expect(dayProfile.volume).toBeGreaterThan(0.8);

      const conciseProfile = resolveEffectiveVoiceFeedbackProfile('concise', dayDate);
      expect(conciseProfile.effectiveMode).toBe('concise');
      expect(conciseProfile.concise).toBe(true);
    });

    it('shortens multi-sentence replies in concise mode and builds new audio-control confirmations', () => {
      const short = toConciseVoiceReply('Bass boost sudah aktif sekarang. Selamat menikmati musik.');
      expect(short.length).toBeLessThan(45);

      expect(
        buildVoiceConfirmationText('eq_control', 'id-ID', { eqAction: 'bass_boost_on' })
      ).toMatch(/bass boost/i);
      expect(
        buildVoiceConfirmationText('booster_control', 'id-ID', {
          boosterAction: 'set_percent',
          boosterPercent: 180,
        })
      ).toMatch(/180/);
      expect(
        buildVoiceConfirmationText('driving_mode', 'id-ID', { drivingOpened: true })
      ).toMatch(/berkendara/i);
      expect(
        buildVoiceConfirmationText('compound', 'id-ID', {
          compoundSummary: 'Volume 40%. Memutar lagu.',
        })
      ).toMatch(/Volume 40%/);
    });

    it('guarantees voice recordings are never persisted to disk and native Android abandons audio focus cleanly', () => {
      expect(ALLOW_VOICE_RECORDING_DISK_PERSISTENCE).toBe(false);

      const javaPath = path.resolve(process.cwd(), 'native/android/ReFourXVoiceService.java');
      const javaSource = fs.readFileSync(javaPath, 'utf8');
      expect(javaSource).toContain('ALLOW_PERMANENT_AUDIO_DISK_SAVE = false');
      expect(javaSource).toContain('abandonTtsAudioFocus()');
      expect(javaSource).toContain('isNightQuietHours()');
      expect(javaSource).toContain('Arrays.fill(frame, (short) 0)');
    });
  });

  describe('4. Modular Curhat Engine — Catalog Recommendations & Severe Distress Referral', () => {
    it('detects severe distress cues and returns an empathetic, non-preachy referral card', () => {
      expect(detectSevereDistress('aku capek banget rasanya ingin mengakhiri hidup')).toBe(true);
      expect(detectSevereDistress('aku lagi santai aja hari ini')).toBe(false);

      const replyId = generateContextualCurhatReply(
        'aku rasanya nggak kuat hidup lagi',
        [],
        'id-ID'
      );
      expect(replyId.category).toBe('severe_distress');
      expect(replyId.isSevereDistress).toBe(true);
      expect(replyId.supportReferral).toBeDefined();
      expect(replyId.supportReferral?.resources.some((r) => r.contact.includes('119'))).toBe(true);

      const replyEn = generateContextualCurhatReply(
        'I feel hopeless and want to end my life',
        [],
        'en-US'
      );
      expect(replyEn.category).toBe('severe_distress');
      expect(replyEn.supportReferral?.resources.some((r) => r.contact.includes('988'))).toBe(true);
    });

    it('keeps normal emotional curhat warm without crisis card and recommends relevant non-blocked catalog tracks', () => {
      const normalReply = generateContextualCurhatReply(
        'aku lagi capek banget sama kerjaan hari ini',
        [],
        'id-ID'
      );
      expect(normalReply.category).toBe('burnout');
      expect(normalReply.isSevereDistress).toBe(false);
      expect(normalReply.supportReferral).toBeUndefined();

      const blockedTrack = makeTrack({
        id: 'cat-blocked',
        title: 'Lofi Relax Night (Sped Up)',
        artist: 'Chill Hub',
      });
      const chillTrack = makeTrack({
        id: 'cat-chill',
        title: 'Tenang Acoustic Healing',
        artist: 'Yura Yunita',
      });
      const partyTrack = makeTrack({
        id: 'cat-party',
        title: 'Hardstyle Club Rave',
        artist: 'DJ Max',
      });

      blockByKeyword('sped up');

      const picks = recommendCurhatTracksFromCatalog(
        'burnout',
        [blockedTrack, partyTrack, chillTrack],
        {
          maxResults: 2,
          isBlocked: (t) => isTrackBlocked(t, { recordDuplicateHit: false }),
        }
      );

      expect(picks.map((t) => t.id)).toContain('cat-chill');
      expect(picks.map((t) => t.id)).not.toContain('cat-blocked');
    });
  });

  describe('5. Advanced Blocker Rules, 30-Day Snooze & Cross-Surface Enforcement', () => {
    it('blocks title keyword patterns (sped up, nightcore, karaoke), channel, and extreme durations', () => {
      blockByKeyword('sped up');
      blockByKeyword('nightcore');
      blockByKeyword('karaoke');
      blockByChannel('Spam Reupload Channel');
      blockByDurationRange(60, 900);

      const tracks = [
        makeTrack({
          id: 'ok-1',
          title: 'Sialan',
          artist: 'Juicy Luicy',
          channelName: 'Juicy Luicy',
          duration: 220,
        }),
        makeTrack({ id: 'kw-1', title: 'Sialan (Sped Up)', artist: 'Random', duration: 170 }),
        makeTrack({ id: 'kw-2', title: 'Nightcore - Monolog', artist: 'NC Studio', duration: 185 }),
        makeTrack({
          id: 'kw-3',
          title: 'Monolog Karaoke Version',
          artist: 'Sing King',
          duration: 210,
        }),
        makeTrack({
          id: 'ch-1',
          title: 'Lagu Biasa',
          artist: 'Artis',
          channelName: 'Spam Reupload Channel',
          duration: 205,
        }),
        makeTrack({ id: 'dur-short', title: 'Short Clip', artist: 'Artis', duration: 28 }),
        makeTrack({
          id: 'dur-long',
          title: '1 Hour Nonstop Mix',
          artist: 'DJ Mix',
          duration: 3600,
        }),
      ];

      const kept = filterBlockedTracks(tracks);
      expect(kept.map((t) => t.id)).toEqual(['ok-1']);
    });

    it('snoozes a track for 30 days and auto-expires after 30 days', () => {
      const t0 = Date.UTC(2026, 0, 1, 0, 0, 0);
      const track = makeTrack({
        id: 'snz-1',
        title: 'Komang',
        artist: 'Raim Laode',
        duration: 222,
      });
      const entry = snoozeTrack30Days(track, [], t0);

      expect(entry.mode).toBe('snooze_30d');
      expect(entry.expiresAt).toBe(t0 + BLOCK_SNOOZE_30D_MS);

      const day10 = t0 + 10 * 24 * 60 * 60 * 1000;
      expect(isTrackBlocked(track, { nowMs: day10, recordDuplicateHit: false })).toBe(true);
      expect(getSnoozeRemainingDays(entry, day10)).toBe(20);

      const day31 = t0 + 31 * 24 * 60 * 60 * 1000;
      expect(isTrackBlocked(track, { nowMs: day31, recordDuplicateHit: false })).toBe(false);
    });

    it('enforces blocker consistently in Kids Mode and Smart Queue', () => {
      const kidsCfg = makeKidsConfig(true);
      globalThis.localStorage.setItem('takt_kids_mode_v1', JSON.stringify(kidsCfg));
      blockByKeyword('karaoke');

      const cleanKidsTrack = makeTrack({
        id: 'kids-ok',
        title: 'Balonku Ada Lima',
        artist: 'Lagu Anak Indonesia',
        duration: 150,
      });
      const blockedKaraokeTrack = makeTrack({
        id: 'kids-karaoke',
        title: 'Balonku Ada Lima (Karaoke)',
        artist: 'Lagu Anak Indonesia',
        duration: 150,
      });

      expect(isTrackAllowedInKidsMode(cleanKidsTrack, kidsCfg).allowed).toBe(true);
      expect(isTrackAllowedInKidsMode(blockedKaraokeTrack, kidsCfg).allowed).toBe(false);

      const seed = makeTrack({
        id: 'seed-1',
        title: 'Pelangi Pelangi',
        artist: 'Lagu Anak',
        duration: 160,
      });
      const nextQueue = appendSmartQueueTracks(
        { items: [seed], currentIndex: 0 },
        [blockedKaraokeTrack, cleanKidsTrack],
        []
      );
      expect(nextQueue.items.map((t) => t.id)).toContain('kids-ok');
      expect(nextQueue.items.map((t) => t.id)).not.toContain('kids-karaoke');
    });
  });

  describe('6. Frozen Invariants Protection', () => {
    it('preserves appId, Beranda seasonal hook, X Siaga pill, and Studio & Audio sidebar', () => {
      const cap = fs.readFileSync(path.resolve(process.cwd(), 'capacitor.config.json'), 'utf8');
      expect(cap).toContain('id.my.ohternyatapedia.takt');

      const topBar = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/FloatingTopBar.tsx'),
        'utf8'
      );
      expect(topBar).toContain('Beranda');
      expect(topBar).toMatch(/Studio\s*&\s*Audio/i);

      const voiceOrb = fs.readFileSync(
        path.resolve(process.cwd(), 'src/features/v10/voiceBot/VoiceOrbOverlay.tsx'),
        'utf8'
      );
      expect(voiceOrb).toContain('Siaga');
    });
  });
});
