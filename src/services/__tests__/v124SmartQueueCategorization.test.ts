import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Track } from '../../types/music';
import { DEFAULT_PREFERENCES, loadAppPreferences, saveAppPreferences } from '../../utils/appPreferences';
import {
  analyzeTrackCategory,
  detectStrictVibeProfile,
  isSmartQueueCandidateCompatible,
  isSouthAsianOrIndianTrackText,
} from '../../utils/musicPsychology';
import {
  buildPersonalizedCorpusSeeds,
  rankSmartQueueCandidates,
} from '../musicEngine';

function makeTrack(overrides: Partial<Track> & { id: string; title: string; artist: string }): Track {
  return {
    genre: 'Pop',
    duration: 215,
    artworkUrl: null,
    streamUrl: null,
    source: 'youtube',
    ...overrides,
  };
}

describe('ReFourX v12.4 — Strict Multi-Axis Song Categorization & Anti-Foreign-Leak Smart Queue', () => {
  it('classifies "Merry Christmas Please Don\'t Go" as English Holiday and blocks ALL Indian/Bollywood/foreign tracks', () => {
    const seed = makeTrack({
      id: 'seed-bleachers-xmas',
      title: "Merry Christmas, Please Don't Go",
      artist: 'Bleachers',
      genre: 'Pop',
      duration: 224,
    });

    const cat = analyzeTrackCategory(seed);
    expect(cat.vibeProfile).toBe('en-holiday');
    expect(cat.languageFamily).toBe('en');
    expect(cat.isSeasonalHoliday).toBe(true);
    expect(cat.moodTier).toBe('melancholic');

    const pollutedPool: Track[] = [
      // Indian/Bollywood across scripts, Romanized titles, artists, and English-titled Indian label uploads
      makeTrack({ id: 'in-1', title: 'तुम ही हो (Official Video)', artist: 'Hindi Hits' }),
      makeTrack({ id: 'in-2', title: 'நாட்டு நாட்டு', artist: 'South Cinema' }),
      makeTrack({ id: 'in-3', title: 'Kesariya (Full Video Song)', artist: 'Arijit Singh' }),
      makeTrack({ id: 'in-4', title: 'Jo Tum Mere Ho', artist: 'Anuv Jain' }),
      makeTrack({ id: 'in-5', title: 'Heeriye (Official Video)', artist: 'Jasleen Royal' }),
      makeTrack({ id: 'in-6', title: 'Chaleya', artist: 'Anirudh' }),
      makeTrack({ id: 'in-7', title: 'Tauba Tauba', artist: 'Karan Aujla' }),
      makeTrack({ id: 'in-8', title: 'Softly', artist: 'Karan Aujla', channelName: 'Speed Records' }),
      makeTrack({ id: 'in-9', title: 'Lover', artist: 'Diljit Dosanjh', channelName: 'T-Series' }),
      makeTrack({ id: 'in-10', title: 'Obsessed', artist: 'Riar Saab', channelName: 'Zee Music Company' }),
      makeTrack({ id: 'in-11', title: 'Mera Dil Tera Hua Hai', artist: 'Unknown Uploader' }),
      // Other non-relevant foreign tracks
      makeTrack({ id: 'kr-1', title: 'Super Shy', artist: 'NewJeans' }),
      makeTrack({ id: 'jp-1', title: '夜に駆ける (Racing Into The Night)', artist: 'YOASOBI' }),
      makeTrack({ id: 'zh-1', title: '晴天', artist: 'Jay Chou' }),
      makeTrack({ id: 'ar-1', title: 'Tamally Maak', artist: 'Amr Diab' }),
      makeTrack({ id: 'th-1', title: 'คู่ชีวิต', artist: 'Cocktail' }),
      makeTrack({ id: 'vi-1', title: 'Chạy Ngay Đi', artist: 'Sơn Tùng M-TP' }),
      makeTrack({ id: 'ru-1', title: 'Седая ночь', artist: 'Юрий Шатунов' }),
      makeTrack({ id: 'id-1', title: 'Cundamani (Live Koplo)', artist: 'Denny Caknan' }),
      makeTrack({ id: 'unk-1', title: 'Xyzzy Qwerty', artist: 'Obscure Upload' }),
      // Valid English Holiday & Melancholic Indie matches
      makeTrack({ id: 'ok-1', title: 'Last Christmas', artist: 'Wham!' }),
      makeTrack({ id: 'ok-2', title: 'Snowman', artist: 'Sia' }),
      makeTrack({ id: 'ok-3', title: 'Christmas Lights', artist: 'Coldplay' }),
      makeTrack({ id: 'ok-4', title: 'Savior Complex', artist: 'Phoebe Bridgers' }),
    ];

    const ranked = rankSmartQueueCandidates(seed, pollutedPool, [], [], 10, 'strict');
    const ids = ranked.map((t) => t.id);

    // ZERO Indian, foreign, Indonesian, or obscure unknown tracks may leak
    for (const badId of [
      'in-1', 'in-2', 'in-3', 'in-4', 'in-5', 'in-6', 'in-7', 'in-8', 'in-9', 'in-10', 'in-11',
      'kr-1', 'jp-1', 'zh-1', 'ar-1', 'th-1', 'vi-1', 'ru-1', 'id-1', 'unk-1',
    ]) {
      expect(ids).not.toContain(badId);
    }

    expect(ids).toEqual(expect.arrayContaining(['ok-1', 'ok-2', 'ok-3', 'ok-4']));
    expect(ids.length).toBe(4);
  });

  it('allows Indian/Bollywood tracks ONLY when actively playing an Indian/Bollywood seed', () => {
    const bollySeed = makeTrack({
      id: 'seed-bolly',
      title: 'Tum Hi Ho',
      artist: 'Arijit Singh',
    });
    expect(analyzeTrackCategory(bollySeed).languageFamily).toBe('india');
    expect(detectStrictVibeProfile(bollySeed)).toBe('bollywood');

    const ranked = rankSmartQueueCandidates(
      bollySeed,
      [
        makeTrack({ id: 'in-ok-1', title: 'Kesariya', artist: 'Pritam & Arijit Singh' }),
        makeTrack({ id: 'in-ok-2', title: 'Jo Tum Mere Ho', artist: 'Anuv Jain' }),
        makeTrack({ id: 'en-no', title: 'Last Christmas', artist: 'Wham!' }),
        makeTrack({ id: 'id-no', title: 'Sial', artist: 'Mahalini' }),
        makeTrack({ id: 'kr-no', title: 'Dynamite', artist: 'BTS' }),
      ],
      [],
      [],
      10,
      'strict'
    );

    expect(ranked.map((t) => t.id)).toEqual(['in-ok-1', 'in-ok-2']);
  });

  it('detects South Asian scripts, labels, artists, and Romanized pairs without false positives on English or Indonesian', () => {
    expect(isSouthAsianOrIndianTrackText('Kesariya Arijit Singh')).toBe(true);
    expect(isSouthAsianOrIndianTrackText('Obsessed Zee Music Company')).toBe(true);
    expect(isSouthAsianOrIndianTrackText('Mera Dil Tera Hua')).toBe(true);
    expect(isSouthAsianOrIndianTrackText('நாட்டு நாட்டு')).toBe(true);

    expect(isSouthAsianOrIndianTrackText("Merry Christmas Please Don't Go Bleachers")).toBe(false);
    expect(isSouthAsianOrIndianTrackText('Sial Mahalini Pop Indonesia')).toBe(false);
    expect(isSouthAsianOrIndianTrackText('Birds of a Feather Billie Eilish')).toBe(false);
  });

  it('separates Mandopop/Chinese from J-Pop accurately', () => {
    const mando = makeTrack({ id: 'zh', title: '晴天', artist: 'Jay Chou' });
    const jpop = makeTrack({ id: 'jp', title: 'アイドル', artist: 'YOASOBI' });
    expect(analyzeTrackCategory(mando).languageFamily).toBe('mandopop');
    expect(analyzeTrackCategory(jpop).languageFamily).toBe('jpop');
    expect(isSmartQueueCandidateCompatible(mando, jpop, 'strict')).toBe(false);
  });

  it('never leaks Indian or incompatible liked/history artists into buildPersonalizedCorpusSeeds', () => {
    const seed = makeTrack({
      id: 'seed-xmas',
      title: "Merry Christmas, Please Don't Go",
      artist: 'Bleachers',
    });
    const seeds = buildPersonalizedCorpusSeeds(
      seed,
      {
        likedTracks: [
          makeTrack({ id: 'lk-in', title: 'Kesariya', artist: 'Arijit Singh' }),
          makeTrack({ id: 'lk-koplo', title: 'Rungkad', artist: 'Happy Asmara' }),
        ],
        listenHistory: [{ title: 'Tauba Tauba', artist: 'Karan Aujla' }],
        mode: 'strict',
      },
      8
    );

    expect(seeds.length).toBeGreaterThanOrEqual(6);
    expect(seeds.some((q) => /arijit|karan\s*aujla|happy\s*asmara|bollywood|hindi/i.test(q))).toBe(false);
    expect(seeds.some((q) => /christmas|snowman|winter|bleachers/i.test(q))).toBe(true);
  });

  it('supports all 4 Queue Panel quick modes (strict, artist, chill, energetic) while keeping foreign languages blocked', () => {
    const seed = makeTrack({
      id: 'seed-bleachers',
      title: "Merry Christmas, Please Don't Go",
      artist: 'Bleachers',
    });

    const artistPool: Track[] = [
      makeTrack({ id: 'b1', title: 'Rollercoaster', artist: 'Bleachers' }),
      makeTrack({ id: 'b2', title: 'I Wanna Get Better', artist: 'Bleachers' }),
      makeTrack({ id: 'b3', title: 'Modern Girl', artist: 'Bleachers' }),
      makeTrack({ id: 'b4', title: 'Don\'t Take the Money', artist: 'Bleachers' }),
      makeTrack({ id: 'in-block', title: 'Kesariya', artist: 'Arijit Singh' }),
    ];
    const artistRanked = rankSmartQueueCandidates(seed, artistPool, [], [], 10, 'artist');
    expect(artistRanked.map((t) => t.id)).toEqual(['b1', 'b2', 'b3', 'b4']);

    const indoPopSeed = makeTrack({
      id: 'seed-tulus',
      title: 'Tulus - Monokrom',
      artist: 'Tulus',
      genre: 'Pop Indonesia',
    });
    const chillCandidate = makeTrack({ id: 'id-chill', title: 'Bertaut', artist: 'Nadin Amizah' });
    const djCandidate = makeTrack({ id: 'id-dj', title: 'DJ Slow Bass Viral TikTok', artist: 'DJ Viral' });
    const indiaCandidate = makeTrack({ id: 'in-no', title: 'Heeriye', artist: 'Jasleen Royal' });

    expect(isSmartQueueCandidateCompatible(indoPopSeed, chillCandidate, 'chill')).toBe(true);
    expect(isSmartQueueCandidateCompatible(indoPopSeed, djCandidate, 'chill')).toBe(false);
    expect(isSmartQueueCandidateCompatible(indoPopSeed, indiaCandidate, 'chill')).toBe(false);
    expect(isSmartQueueCandidateCompatible(indoPopSeed, indiaCandidate, 'energetic')).toBe(false);
  });

  it('persists and sanitizes smartQueueMode in appPreferences', () => {
    expect(DEFAULT_PREFERENCES.smartQueueMode).toBe('strict');
    const store = new Map<string, string>();
    const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    });
    try {
      saveAppPreferences({ ...DEFAULT_PREFERENCES, smartQueueMode: 'artist' });
      expect(loadAppPreferences().smartQueueMode).toBe('artist');
      saveAppPreferences({ ...DEFAULT_PREFERENCES, smartQueueMode: 'chill' });
      expect(loadAppPreferences().smartQueueMode).toBe('chill');
      // Invalid stored mode must sanitize cleanly back to 'strict'
      store.set('takt_app_preferences_v1', JSON.stringify({ smartQueueMode: 'invalid-mode' }));
      expect(loadAppPreferences().smartQueueMode).toBe('strict');
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: prevStorage,
      });
    }
  });

  it('keeps native Android RadioFilter & RadioExtender synchronized with the foreign-language blocker', () => {
    const filterSrc = readFileSync(resolve(process.cwd(), 'native/android/RadioFilter.java'), 'utf8');
    const extenderSrc = readFileSync(resolve(process.cwd(), 'native/android/RadioExtender.java'), 'utf8');
    expect(filterSrc).toContain('filterCandidatesForSeed');
    expect(filterSrc).toContain('\\\\u0900-\\\\u0dff');
    expect(filterSrc).toContain('zee\\\\s*music');
    expect(extenderSrc).toContain('RadioFilter.filterCandidatesForSeed');
  });
});
