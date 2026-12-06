import { describe, expect, it } from 'vitest';
import {
  appendSmartQueueTracks,
  buildPlaylistQueueState,
  deduplicateQueue,
  extractCoreSongTitleKey,
  replaceUpcomingQueue,
  shouldAppendInfiniteSmartQueue,
  shouldAutoPopulateSmartQueue,
} from '../../player/queueController';
import type { LyricsCandidate, Track } from '../../types/music';
import { normalizeLyricsQuery, scoreLrclibCandidate } from '../../utils/colorAndLyrics';
import {
  analyzeTrackPsychology,
  detectStrictVibeProfile,
  normalizeTrackMetadata,
} from '../../utils/musicPsychology';
import {
  buildPersonalizedCorpusSeeds,
  detectSmartQueueSubGenreCluster,
  isCompilationOrSpamTrack,
  isSameSongDuplicate,
  rankSmartQueueCandidates,
  scoreSmartQueueCandidate,
} from '../musicEngine';

function makeTrack(overrides: Partial<Track> & { id: string; title: string; artist: string }): Track {
  return {
    genre: 'Pop',
    duration: 245,
    artworkUrl: null,
    streamUrl: null,
    source: 'youtube',
    ...overrides,
  };
}

describe('v5.4 Smart Seed-Matched Queue & 3-Layer LRCLIB Lyrics Engine', () => {
  it('normalizes noisy YouTube titles like "LYODRA - Pesan Terakhir - Mario G. Klau Official" cleanly', () => {
    const q1 = normalizeLyricsQuery(
      'LYODRA - Pesan Terakhir - Mario G. Klau Official',
      'Mario G. Klau Official'
    );
    expect(q1.cleanArtist).toBe('LYODRA');
    expect(q1.cleanTitle).toBe('Pesan Terakhir');

    const q2 = normalizeLyricsQuery(
      'Hindia - Evaluasi (Official Music Video) [4K HD]',
      'Sun Eater Official'
    );
    expect(q2.cleanArtist).toBe('Hindia');
    expect(q2.cleanTitle).toBe('Evaluasi');

    const q3 = normalizeLyricsQuery(
      'Tulus - Hati-Hati di Jalan | Official Lyric Video',
      'Tulus - Topic'
    );
    expect(q3.cleanArtist).toBe('Tulus');
    expect(q3.cleanTitle).toBe('Hati-Hati di Jalan');

    const norm = normalizeTrackMetadata('Pesan Terakhir (Sped Up + Reverb)', 'Lyodra Official');
    expect(norm.canonicalKey).toBe('pesan terakhir');
  });

  it('rejects same-song covers/remixes/sped-up duplicates and long compilation videos (>10 min)', () => {
    expect(isSameSongDuplicate('LYODRA - Pesan Terakhir', 'Pesan Terakhir - Acoustic Cover')).toBe(
      true
    );
    expect(isSameSongDuplicate('Pesan Terakhir', 'Pesan Terakhir (Sped Up Remix)')).toBe(true);
    expect(isSameSongDuplicate('Pesan Terakhir', 'Pesan Terakhir (Slowed + Reverb) Lirik')).toBe(
      true
    );
    expect(isSameSongDuplicate('Pesan Terakhir', 'Sial')).toBe(false);

    expect(
      isCompilationOrSpamTrack(
        makeTrack({ id: 'long-1', title: 'Lagu Galau Indonesia', artist: 'Mix', duration: 3600 })
      )
    ).toBe(true);
    expect(
      isCompilationOrSpamTrack(
        makeTrack({
          id: 'comp-1',
          title: 'Full Album Pop Indonesia Nonstop 1 Jam No Iklan',
          artist: 'Channel',
          duration: 320,
        })
      )
    ).toBe(true);
    expect(
      isCompilationOrSpamTrack(
        makeTrack({ id: 'ok-1', title: 'Sial', artist: 'Mahalini', duration: 243 })
      )
    ).toBe(false);
  });

  it('ranks Smart Queue by language/mood/BPM similarity and caps max 2 tracks per artist', () => {
    const seed = makeTrack({
      id: 'seed-lyodra',
      title: 'LYODRA - Pesan Terakhir - Mario G. Klau Official',
      artist: 'Mario G. Klau Official',
      genre: 'Pop Indonesia',
      bpm: 78,
      duration: 262,
    });

    const psych = analyzeTrackPsychology(seed);
    expect(psych.languageProfile).toBe('id');
    expect(psych.cleanArtist).toBe('LYODRA');
    expect(psych.cleanTitle).toBe('Pesan Terakhir');

    const candidates: Track[] = [
      // Duplicate cover & sped up of seed -> MUST BE REJECTED
      makeTrack({
        id: 'dup-1',
        title: 'Pesan Terakhir (Cover Akustik)',
        artist: 'Cover Channel',
        bpm: 78,
      }),
      makeTrack({
        id: 'dup-2',
        title: 'Pesan Terakhir - Sped Up Version',
        artist: 'SpeedUp',
        bpm: 95,
      }),
      // Long compilation -> MUST BE REJECTED
      makeTrack({
        id: 'spam-1',
        title: 'Full Album Galau Indonesia 1 Jam Nonstop',
        artist: 'Playlist ID',
        duration: 3720,
      }),
      // Strong Indonesian ballad matches (Mahalini x3 -> max 2 allowed)
      makeTrack({
        id: 'id-1',
        title: 'Sial',
        artist: 'Mahalini',
        genre: 'Pop Indonesia',
        bpm: 80,
      }),
      makeTrack({
        id: 'id-2',
        title: 'Melawan Restu',
        artist: 'Mahalini',
        genre: 'Pop Indonesia',
        bpm: 76,
      }),
      makeTrack({
        id: 'id-3',
        title: 'Sisa Rasa',
        artist: 'Mahalini',
        genre: 'Pop Indonesia',
        bpm: 74,
      }),
      makeTrack({
        id: 'id-4',
        title: 'Usai',
        artist: 'Tiara Andini',
        genre: 'Pop Indonesia',
        bpm: 82,
      }),
      // Unrelated high-BPM Phonk track -> should score much lower
      makeTrack({
        id: 'phonk-1',
        title: 'METAMORPHOSIS',
        artist: 'INTERWORLD',
        genre: 'Phonk',
        bpm: 138,
      }),
    ];

    expect(scoreSmartQueueCandidate(seed, candidates[3])).toBeGreaterThan(
      scoreSmartQueueCandidate(seed, candidates[7])
    );

    const ranked = rankSmartQueueCandidates(seed, candidates, [], [], 10);
    const ids = ranked.map((t) => t.id);

    // Duplicates & spam strictly excluded
    expect(ids).not.toContain('dup-1');
    expect(ids).not.toContain('dup-2');
    expect(ids).not.toContain('spam-1');

    // Max 2 tracks from Mahalini
    const mahaliniCount = ranked.filter((t) => t.artist === 'Mahalini').length;
    expect(mahaliniCount).toBe(2);

    // Hard Vibe Lock: unrelated Phonk track is strictly rejected for indo-sad seed!
    expect(ids).not.toContain('phonk-1');
    expect(ids).toContain('id-1');
    expect(ids).toContain('id-4');
  });

  it('enforces 100% pure Playlist queue without Auto-Radio injection and locks strict Vibes for DJ Jawa, Indo Sad & English Sad', () => {
    // 1. Pure Playlist queue order preserved & Auto-Radio blocked while in playlist context
    const plTracks = [
      makeTrack({ id: 'p1', title: 'Lagu Satu', artist: 'Artis A' }),
      makeTrack({ id: 'p2', title: 'Lagu Dua', artist: 'Artis B' }),
      makeTrack({ id: 'p3', title: 'Lagu Tiga', artist: 'Artis C' }),
    ];
    const plState = buildPlaylistQueueState(plTracks, 'p2');
    expect(plState.items.map((t) => t.id)).toEqual(['p1', 'p2', 'p3']);
    expect(plState.currentIndex).toBe(1);
    expect(
      shouldAutoPopulateSmartQueue({ isPlaylistContext: true, queueLength: 1, autoRadioEnabled: true })
    ).toBe(false);
    expect(
      shouldAutoPopulateSmartQueue({ isPlaylistContext: false, queueLength: 1, autoRadioEnabled: true })
    ).toBe(true);

    // 2. DJ NEGORO ANGIN SLOW VIRAL TIKTOK -> dj-jawa (strictly rejects Dangdut Koplo!)
    const djJawaSeed = makeTrack({
      id: 'dj-seed',
      title: 'DJ NEGORO ANGIN SLOW VIRAL TIKTOK',
      artist: 'DJ Remix Channel',
      genre: 'DJ Remix',
    });
    expect(detectStrictVibeProfile(djJawaSeed)).toBe('dj-jawa');

    const djRanked = rankSmartQueueCandidates(djJawaSeed, [
      makeTrack({ id: 'dj-ok', title: 'DJ Klebus Slow Bass Viral TikTok', artist: 'DJ Jawa' }),
      makeTrack({ id: 'koplo-no', title: 'Cundamani (Live Dangdut Koplo)', artist: 'Denny Caknan' }),
      makeTrack({ id: 'sad-no', title: 'Pesan Terakhir', artist: 'Lyodra' }),
    ]);
    expect(djRanked.map((t) => t.id)).toEqual(['dj-ok']);

    // 3. Lyodra - Pesan Terakhir -> indo-sad (strictly rejects DJ & Dangdut!)
    const indoSadSeed = makeTrack({
      id: 'indo-sad-seed',
      title: 'Lyodra - Pesan Terakhir',
      artist: 'Lyodra',
    });
    expect(detectStrictVibeProfile(indoSadSeed)).toBe('indo-sad');
    const indoSadRanked = rankSmartQueueCandidates(indoSadSeed, [
      makeTrack({ id: 'bernadya-ok', title: 'Satu Bulan', artist: 'Bernadya' }),
      makeTrack({ id: 'dj-no', title: 'DJ Rungkad Full Bass Remix', artist: 'DJ Viral' }),
      makeTrack({ id: 'dangdut-no', title: 'Rungkad Koplo', artist: 'Happy Asmara' }),
    ]);
    expect(indoSadRanked.map((t) => t.id)).toEqual(['bernadya-ok']);

    // 4. Billie Eilish / Joji -> en-sad (strictly rejects Indonesian songs!)
    const billieSeed = makeTrack({
      id: 'en-1',
      title: 'Billie Eilish - Birds of a Feather',
      artist: 'Billie Eilish',
    });
    const jojiSeed = makeTrack({
      id: 'en-2',
      title: 'Joji - Glimpse of Us',
      artist: 'Joji',
    });
    expect(detectStrictVibeProfile(billieSeed)).toBe('en-sad');
    expect(detectStrictVibeProfile(jojiSeed)).toBe('en-sad');

    const enRanked = rankSmartQueueCandidates(jojiSeed, [
      makeTrack({ id: 'conan-ok', title: 'Heather', artist: 'Conan Gray' }),
      makeTrack({ id: 'indo-no', title: 'Sial', artist: 'Mahalini' }),
      makeTrack({ id: 'dj-indo-no', title: 'DJ Slow Bass Viral', artist: 'DJ Indo' }),
    ]);
    expect(enRanked.map((t) => t.id)).toEqual(['conan-ok']);
  });

  it('deduplicates and replaces upcoming queue while preserving active track', () => {
    const t1 = makeTrack({ id: '1', title: 'Pesan Terakhir', artist: 'Lyodra' });
    const t2 = makeTrack({ id: '2', title: 'Sial', artist: 'Mahalini' });
    const t2Dup = makeTrack({ id: '3', title: 'Sial (Cover Lirik)', artist: 'Random' });
    const t4 = makeTrack({ id: '4', title: 'Usai', artist: 'Tiara Andini' });

    const dedup = deduplicateQueue({ items: [t1, t2, t2Dup, t4], currentIndex: 0 });
    expect(dedup.removedCount).toBe(1);
    expect(dedup.next.items.map((t) => t.id)).toEqual(['1', '2', '4']);

    const replaced = replaceUpcomingQueue({ items: [t1, t2], currentIndex: 0 }, [t4]);
    expect(replaced.items.map((t) => t.id)).toEqual(['1', '4']);
    expect(replaced.currentIndex).toBe(0);
  });

  it('scores LRCLIB candidates preferring syncedLyrics and close duration (±15s)', () => {
    const syncedClose: LyricsCandidate = {
      id: 101,
      trackName: 'Pesan Terakhir',
      artistName: 'Lyodra',
      duration: 260,
      syncedLyrics: '[00:12.00] Telah kucoba terus bertahan\n[00:18.00] Tentang cinta yang ku rasa',
      plainLyrics: 'Telah kucoba terus bertahan',
      sourceLayer: 2,
    };
    const plainFar: LyricsCandidate = {
      id: 102,
      trackName: 'Pesan Terakhir',
      artistName: 'Lyodra',
      duration: 340,
      syncedLyrics: null,
      plainLyrics: 'Telah kucoba terus bertahan',
      sourceLayer: 3,
    };

    expect(scoreLrclibCandidate(syncedClose, 'Pesan Terakhir', 'Lyodra', 262)).toBeGreaterThan(
      scoreLrclibCandidate(plainFar, 'Pesan Terakhir', 'Lyodra', 262)
    );
  });

  it('triggers infinite Smart Queue refill when remaining <= 2 and appends 8-10 personalized tracks without repeating last 30 history items', () => {
    expect(
      shouldAppendInfiniteSmartQueue({
        isPlaylistContext: false,
        queueLength: 5,
        currentIndex: 2, // remaining = 2
        autoRadioEnabled: true,
      })
    ).toBe(true);
    expect(
      shouldAppendInfiniteSmartQueue({
        isPlaylistContext: false,
        queueLength: 8,
        currentIndex: 2, // remaining = 5
        autoRadioEnabled: true,
      })
    ).toBe(false);
    expect(
      shouldAppendInfiniteSmartQueue({
        isPlaylistContext: true,
        queueLength: 3,
        currentIndex: 2, // remaining = 0, but inside playlist
        autoRadioEnabled: true,
      })
    ).toBe(false);

    const baseTracks = [
      makeTrack({ id: 'q1', title: 'Track One', artist: 'Artist A' }),
      makeTrack({ id: 'q2', title: 'Track Two', artist: 'Artist B' }),
    ];
    const batch = Array.from({ length: 10 }, (_, i) =>
      makeTrack({ id: `n${i + 1}`, title: `Fresh Song ${i + 1}`, artist: `Artist ${i + 1}` })
    );
    const appended = appendSmartQueueTracks(
      { items: baseTracks, currentIndex: 1 },
      [...batch, makeTrack({ id: 'hist-1', title: 'Old History Track', artist: 'Old Artist' })],
      ['hist-1'],
      ['Old History Track']
    );
    expect(appended.items.length).toBe(12); // 2 existing + 10 fresh, excluding hist-1
    expect(appended.currentIndex).toBe(1);
    expect(appended.items.some((t) => t.id === 'hist-1')).toBe(false);

    const seed = makeTrack({
      id: 'afro-1',
      title: 'Love Nwantiti',
      artist: 'CKay',
      genre: 'Afrobeats',
    });
    const seedsBatch0 = buildPersonalizedCorpusSeeds(
      seed,
      {
        likedTracks: [makeTrack({ id: 'lk1', title: 'Essence', artist: 'Wizkid' })],
        listenHistory: [{ title: 'Calm Down', artist: 'Rema' }],
        batchOffset: 0,
      },
      6
    );
    const seedsBatch1 = buildPersonalizedCorpusSeeds(seed, { batchOffset: 1 }, 6);
    expect(seedsBatch0.length).toBeGreaterThanOrEqual(6);
    expect(seedsBatch0).not.toEqual(seedsBatch1);
  });

  it('isolates DJ Mengkane / Modern Pop Jawa from 80s/90s Classic Dangdut, blocks back-to-back same-song covers, and enforces 90s-360s duration cap', () => {
    const djSeed = makeTrack({
      id: 'dj-nresnani',
      title: 'Dj NRESNANI full mengkane',
      artist: 'DJ Remix Viral',
      duration: 210,
    });
    expect(detectSmartQueueSubGenreCluster(djSeed)).toBe('dj-remix-breakbeat');

    // Classic 80s/90s dangdut tracks MUST NEVER enter a DJ Remix / Mengkane queue
    const rankedDj = rankSmartQueueCandidates(djSeed, [
      makeTrack({ id: 'dj-ok-1', title: 'DJ Klebus Mengkane Full Bass', artist: 'DJ Viral', duration: 220 }),
      makeTrack({ id: 'klasik-1', title: 'Mansyur S - Khana', artist: 'Mansyur S', duration: 260 }),
      makeTrack({ id: 'klasik-2', title: 'Rhoma Irama - Begadang', artist: 'Rhoma Irama', duration: 240 }),
      makeTrack({ id: 'klasik-3', title: 'Evie Tamala - Selamat Malam', artist: 'Evie Tamala', duration: 280 }),
      makeTrack({ id: 'klasik-long', title: 'Mansyur S - Pelaminan Kelabu', artist: 'Mansyur S', duration: 427 }),
      makeTrack({ id: 'dj-too-long', title: 'DJ Nonstop Mengkane Extended', artist: 'DJ Club', duration: 430 }),
      makeTrack({ id: 'dj-too-short', title: 'DJ Intro Teaser', artist: 'DJ Club', duration: 45 }),
    ]);
    expect(rankedDj.map((t) => t.id)).toEqual(['dj-ok-1']);

    // Corpus seeds for DJ Mengkane MUST NEVER include Rhoma Irama / Mansyur S / Evie Tamala
    const djSeeds = buildPersonalizedCorpusSeeds(djSeed, undefined, 8);
    expect(djSeeds.some((q) => /rhoma\s*irama|mansyur\s*s|evie\s*tamala|pelaminan\s*kelabu/i.test(q))).toBe(false);

    // Classic dangdut cluster ONLY triggers when seed itself is classic dangdut
    const classicSeed = makeTrack({
      id: 'rhoma-seed',
      title: 'Rhoma Irama - Begadang',
      artist: 'Rhoma Irama',
      duration: 240,
    });
    expect(detectSmartQueueSubGenreCluster(classicSeed)).toBe('dangdut-klasik');
    const classicSeeds = buildPersonalizedCorpusSeeds(classicSeed, undefined, 6);
    expect(classicSeeds.some((q) => /mansyur\s*s|evie\s*tamala|elvy\s*sukaesih|meggy\s*z|rhoma\s*irama/i.test(q))).toBe(true);

    // Core-song deduplication blocks "Kartonyono Medot Janji - WSA MUSIC" + "Nella Kharisma - Kartonyono Medot Janji"
    expect(extractCoreSongTitleKey('Kartonyono Medot Janji - WSA MUSIC', 'WSA MUSIC')).toBe(
      'kartonyono medot janji'
    );
    expect(extractCoreSongTitleKey('Nella Kharisma - Kartonyono Medot Janji', 'Nella Kharisma')).toBe(
      'kartonyono medot janji'
    );

    const koploSeed = makeTrack({
      id: 'koplo-seed',
      title: 'Denny Caknan - Wirang',
      artist: 'Denny Caknan',
      duration: 250,
    });
    expect(detectSmartQueueSubGenreCluster(koploSeed)).toBe('pop-jawa-koplo-modern');
    const koploRanked = rankSmartQueueCandidates(koploSeed, [
      makeTrack({ id: 'kmj-1', title: 'Kartonyono Medot Janji - WSA MUSIC', artist: 'WSA MUSIC', duration: 270 }),
      makeTrack({ id: 'kmj-2', title: 'Nella Kharisma - Kartonyono Medot Janji', artist: 'Nella Kharisma', duration: 265 }),
      makeTrack({ id: 'klasik-no', title: 'Mansyur S - Khana', artist: 'Mansyur S', duration: 255 }),
    ]);
    expect(koploRanked.length).toBe(1);
    // Keeps only 1 version (preferring real artist Nella Kharisma over generic channel WSA MUSIC)
    expect(koploRanked[0].id).toBe('kmj-2');
  });
});
