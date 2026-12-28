import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HomeShelf, Track } from '../../types/music';
import {
  areTracksSameSong,
  buildHomeCuratedSections,
  buildRegionDiscoverySeeds,
  dedupeHomeTracks,
  HOME_CURATION_CATEGORY_SEEDS,
  isCleanHomeTrack,
  isNonMusicBroadcastOrJunk,
} from '../../utils/homeCuration';
import { isCompilationOrSpamTrack } from '../musicEngine';
import { archiveProvider } from '../sources/providers/archive';

function makeTrack(overrides: Partial<Track> & { id: string; title: string; artist: string }): Track {
  return {
    genre: 'Pop',
    duration: 230,
    artworkUrl: 'https://i.ytimg.com/vi/clean123456/mqdefault.jpg',
    streamUrl: null,
    source: 'youtube',
    ...overrides,
  };
}

describe('Home Curation Quality & Non-Music Broadcast Filtering', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects VOA radio broadcasts, political interviews, Archive waveform rips, and spam MP3 aggregators', () => {
    const pollutedTracks: Track[] = [
      makeTrack({
        id: 'archive-voa-1',
        title: 'VOA1 [Voice of America] - The Hits : May 2017',
        artist: 'Internet Archive',
        source: 'archive',
        artworkUrl: 'https://archive.org/services/img/voa-1',
      }),
      makeTrack({
        id: 'archive-voa-2',
        title: 'VOA [Voice of America] Africa : June 01, 2017 11:00AM-12:00PM EDT',
        artist: 'Internet Archive',
        source: 'archive',
        artworkUrl: 'https://archive.org/services/img/voa-2',
      }),
      makeTrack({
        id: 'yt-news-1',
        title: 'Africa Is More Than Coups, Wars and Famines',
        artist: 'The Africa Report',
        source: 'youtube',
      }),
      makeTrack({
        id: 'archive-rip-1',
        title: 'Sandrina Goyang 2 Jari Original Musikan.net',
        artist: 'Internet Archive',
        source: 'archive',
        artworkUrl: 'https://archive.org/services/img/sandrina-musikan',
      }),
      makeTrack({
        id: 'yt-interview-1',
        title: 'Exclusive Interview with Policy Minister on Global Economy',
        artist: 'World News Channel',
        source: 'youtube',
      }),
    ];

    for (const tr of pollutedTracks) {
      expect(isCleanHomeTrack(tr)).toBe(false);
      expect(isCompilationOrSpamTrack(tr)).toBe(true);
    }

    expect(
      isNonMusicBroadcastOrJunk({
        title: 'VOA [Voice of America] Africa : June 01, 2017 11:00AM-12:00PM EDT',
        artist: 'Voice of America',
      })
    ).toBe(true);
    expect(
      isNonMusicBroadcastOrJunk({
        title: 'Sandrina Goyang 2 Jari Original Musikan.net',
        artist: 'Uploader',
      })
    ).toBe(true);
  });

  it('preserves legitimate Pop, Dangdut/Koplo, EDM, and DJ/Remix/TikTok music tracks', () => {
    const cleanSongs: Track[] = [
      makeTrack({
        id: 'yt-ndx',
        title: 'NDX AKA - Tresno Tekan Mati New Version ( Official Lyric Video )',
        artist: 'NDXAKA',
        duration: 266,
      }),
      makeTrack({
        id: 'yt-siska',
        title: 'SISKA AMANDA - CINTA TAK HARUS MEMILIKI | Feat. BINTANG FORTUNA (Official Music Video)',
        artist: 'MUARA BINTANG',
        duration: 280,
      }),
      makeTrack({
        id: 'yt-sandrina',
        title: 'Sandrina - Goyang 2 Jari (Official Music Video)',
        artist: 'Sani Music Indonesia Official',
        duration: 215,
      }),
      makeTrack({
        id: 'yt-alok',
        title: 'Alok & Alan Walker - Headlights (feat. KIDDO)',
        artist: "Spinnin' Records",
        duration: 162,
      }),
      makeTrack({
        id: 'yt-tesla',
        title: 'Tesla Electro Mix | (Super Slowed - TikTok Version)',
        artist: 'Bloodmoon',
        duration: 145,
        badge: 'remix',
      }),
      makeTrack({
        id: 'yt-dj-fine',
        title: 'DJ I Will Be Fine Slowed Viral TikTok',
        artist: 'DJ Remix Viral',
        duration: 32,
        badge: 'remix',
      }),
    ];

    for (const song of cleanSongs) {
      expect(isCleanHomeTrack(song)).toBe(true);
      expect(isCompilationOrSpamTrack(song)).toBe(false);
    }
  });

  it('deduplicates same songs across providers/uploads and keeps Direkomendasikan fresh vs Baru Diputar', () => {
    const sandrinaOfficial = makeTrack({
      id: 'yt-sandrina-official',
      videoId: 'sand1111111',
      title: 'Sandrina - Goyang 2 Jari (Official Music Video)',
      artist: 'Sani Music Indonesia Official',
      badge: 'resmi',
    });
    const sandrinaDuplicate = makeTrack({
      id: 'yt-sandrina-dup',
      videoId: 'sand2222222',
      title: 'Sandrina - Goyang 2 Jari (Lirik Video)',
      artist: 'Lirik Channel',
      artworkUrl: null,
    });
    const sandrinaArchive = makeTrack({
      id: 'archive-sandrina',
      title: 'Sandrina Goyang 2 Jari Original Musikan.net',
      artist: 'Internet Archive',
      source: 'archive',
      artworkUrl: 'https://archive.org/services/img/sandrina',
    });
    const voaPolluted = makeTrack({
      id: 'archive-voa-1',
      title: 'VOA1 [Voice of America] - The Hits',
      artist: 'Internet Archive',
      source: 'archive',
      artworkUrl: 'https://archive.org/services/img/voa1',
    });
    const africaReport = makeTrack({
      id: 'yt-africa',
      title: 'Africa Is More Than Coups, Wars and Famines',
      artist: 'The Africa Report',
    });
    const ndxTrack = makeTrack({
      id: 'yt-ndx',
      videoId: 'ndx11111111',
      title: 'NDX AKA - Tresno Tekan Mati New Version ( Official Lyric Video )',
      artist: 'NDXAKA',
    });

    expect(areTracksSameSong(sandrinaOfficial, sandrinaDuplicate)).toBe(true);
    expect(dedupeHomeTracks([sandrinaDuplicate, sandrinaOfficial, sandrinaArchive])).toEqual([
      sandrinaOfficial,
    ]);

    const freshCatalog: Track[] = [
      sandrinaOfficial, // already in recentlyPlayed -> must NOT repeat in Direkomendasikan!
      sandrinaDuplicate, // duplicate of recentlyPlayed -> must NOT repeat in Direkomendasikan!
      voaPolluted, // archive junk -> must be stripped
      makeTrack({ id: 'cat-1', title: 'Alok & Alan Walker - Headlights', artist: 'Alok' }),
      makeTrack({ id: 'cat-2', title: 'Inna - Hot (Slowed + Reverb)', artist: 'Inna' }),
      makeTrack({ id: 'cat-3', title: 'Mahalini - Sial', artist: 'Mahalini' }),
      makeTrack({ id: 'cat-4', title: 'Lyodra - Pesan Terakhir', artist: 'Lyodra' }),
      makeTrack({ id: 'cat-5', title: 'Tulus - Hati-Hati di Jalan', artist: 'Tulus' }),
      makeTrack({ id: 'cat-6', title: 'Denny Caknan - Cundamani', artist: 'Denny Caknan' }),
    ];

    const shelves: HomeShelf[] = [
      {
        id: 'trending-id',
        title: 'Trending di Indonesia',
        subtitle: 'Hits Indonesia',
        tracks: freshCatalog,
      },
    ];

    const recentlyPlayed: Track[] = [
      ndxTrack,
      africaReport,
      voaPolluted,
      sandrinaOfficial,
      sandrinaArchive,
    ];

    const curated = buildHomeCuratedSections(shelves, recentlyPlayed);

    // Baru Diputar only shows clean, deduplicated music
    expect(curated.cleanRecent.map((t) => t.id)).toEqual(['yt-ndx', 'yt-sandrina-official']);

    // Circumplex label counts only clean recent tracks (2), never polluted history (5)
    expect(curated.psychState.adaptationLabel).toContain('2 trek');

    // Putar Cepat has 6 unique clean songs, zero Archive/VOA/news/duplicates
    expect(curated.quickPicks).toHaveLength(6);
    expect(curated.quickPicks.every((t) => t.source !== 'archive')).toBe(true);
    expect(curated.quickPicks.some((t) => t.id === 'yt-africa')).toBe(false);

    // Direkomendasikan contains ONLY fresh songs not already in Baru Diputar
    const recentIds = new Set(curated.cleanRecent.map((t) => t.id));
    expect(curated.recommendedTracks.length).toBeGreaterThanOrEqual(6);
    for (const rec of curated.recommendedTracks) {
      expect(recentIds.has(rec.id)).toBe(false);
      expect(curated.cleanRecent.some((r) => areTracksSameSong(r, rec))).toBe(false);
      expect(rec.source).not.toBe('archive');
    }
  });

  it('archiveProvider filters out VOA/news collections and >10min broadcasts while keeping clean music', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          response: {
            docs: [
              {
                identifier: 'voa-africa-2017',
                title: 'VOA [Voice of America] Africa : June 01, 2017 11:00AM-12:00PM EDT',
                creator: 'Voice of America',
                collection: ['voiceofamerica', 'radio'],
                length: '3600',
              },
              {
                identifier: 'long-podcast-1',
                title: 'Late Night Radio Show',
                creator: 'Broadcast Net',
                collection: ['podcasts'],
                length: '42:10',
              },
              {
                identifier: 'musikan-rip',
                title: 'Sandrina Goyang 2 Jari Original Musikan.net',
                creator: 'Uploader',
                collection: ['opensource_audio'],
                length: '215',
              },
              {
                identifier: 'clean-jazz-1',
                title: 'Blue Midnight Quartet',
                creator: 'Public Domain Jazz Ensemble',
                collection: ['netlabels'],
                length: '03:45',
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await archiveProvider.search('jazz', { limit: 6 });
    expect(res.tracks).toHaveLength(1);
    expect(res.tracks[0].id).toBe('archive-clean-jazz-1');
    expect(res.tracks[0].duration).toBe(225);
  });

  it('locks Spotify-style Song Radio strictly to seed mood/genre (Sad song NEVER queues Dangdut, Bollywood, or Arabic)', async () => {
    const { rankSmartQueueCandidates } = await import('../musicEngine');
    const { detectStrictVibeProfile, getVibeDisplayLabel } = await import('../../utils/musicPsychology');

    const sadSeed = makeTrack({
      id: 'yt-bernadya-1',
      title: 'Bernadya - Satu Bulan (Official Music Video)',
      artist: 'Bernadya',
    });
    expect(detectStrictVibeProfile(sadSeed)).toBe('indo-sad');
    expect(getVibeDisplayLabel('indo-sad')).toBe('Pop Galau Indonesia');

    const mixedPool: Track[] = [
      makeTrack({ id: 'dangdut-1', title: 'Sandrina - Goyang 2 Jari', artist: 'Sani Music Indonesia' }),
      makeTrack({ id: 'dangdut-2', title: 'NDX AKA - Tresno Tekan Mati', artist: 'NDXAKA' }),
      makeTrack({ id: 'dangdut-3', title: 'Denny Caknan - Cundamani', artist: 'Denny Caknan' }),
      makeTrack({ id: 'bolly-1', title: 'Patola Video Song | Blackmail', artist: 'T-Series' }),
      makeTrack({ id: 'arab-1', title: 'Kamro - Aman Aman (Arabic Music)', artist: 'Kamro' }),
      makeTrack({ id: 'dj-1', title: 'DJ Slow Bass Viral TikTok', artist: 'DJ Remix' }),
      makeTrack({ id: 'sad-ok-1', title: 'Mahalini - Sisa Rasa', artist: 'Mahalini' }),
      makeTrack({ id: 'sad-ok-2', title: 'For Revenge - Serana', artist: 'For Revenge' }),
      makeTrack({ id: 'sad-ok-3', title: 'Idgitaf - Satu-Satu', artist: 'Idgitaf' }),
    ];

    expect(detectStrictVibeProfile(mixedPool[0])).toBe('dangdut');
    expect(detectStrictVibeProfile(mixedPool[1])).toBe('dangdut');
    expect(detectStrictVibeProfile(mixedPool[3])).toBe('bollywood');
    expect(detectStrictVibeProfile(mixedPool[4])).toBe('arabic');

    const queued = rankSmartQueueCandidates(sadSeed, mixedPool, [], [], 10);
    const queuedIds = queued.map((t) => t.id);

    expect(queuedIds).toEqual(expect.arrayContaining(['sad-ok-1', 'sad-ok-2', 'sad-ok-3']));
    expect(queuedIds).not.toContain('dangdut-1');
    expect(queuedIds).not.toContain('dangdut-2');
    expect(queuedIds).not.toContain('dangdut-3');
    expect(queuedIds).not.toContain('bolly-1');
    expect(queuedIds).not.toContain('arab-1');
    expect(queuedIds).not.toContain('dj-1');
  });

  it('builds real YouTube thumbnail fallback candidates even when primary artwork is missing or from metadata CDN', async () => {
    const { buildTrackArtworkCandidates } = await import('../../components/TrackArtwork');

    const missingArt = buildTrackArtworkCandidates({
      id: 'yt-abc12345678',
      videoId: 'abc12345678',
      artworkUrl: null,
      source: 'youtube',
    });
    expect(missingArt).toContain('https://i.ytimg.com/vi/abc12345678/mqdefault.jpg');
    expect(missingArt).toContain('https://i.ytimg.com/vi/abc12345678/hqdefault.jpg');

    const itunesEnriched = buildTrackArtworkCandidates({
      id: 'yt-xyz98765432',
      videoId: 'xyz98765432',
      artworkUrl: 'https://is2-ssl.mzstatic.com/image/thumb/cover.jpg',
      source: 'youtube',
    });
    expect(itunesEnriched[0]).toBe('https://is2-ssl.mzstatic.com/image/thumb/cover.jpg');
    expect(itunesEnriched).toContain('https://i.ytimg.com/vi/xyz98765432/mqdefault.jpg');
    expect(itunesEnriched.some((u) => u.includes('/api/media-proxy') && u.includes('kind=image'))).toBe(true);
  });

  it('builds region-weighted discovery seeds covering expanded Indonesian & global categories with zero duplicates', () => {
    const idSeeds = buildRegionDiscoverySeeds('ID', 15);
    expect(idSeeds).toHaveLength(15);

    const uniqueQueries = new Set(idSeeds.map((s) => s.query.toLowerCase()));
    expect(uniqueQueries.size).toBe(idSeeds.length);

    const categories = new Set(idSeeds.map((s) => s.category));
    const requiredCategories = [
      'musik-timur',
      'pop-melayu-minang',
      'jawa-sunda',
      'dangdut-koplo-dj',
      'indo-pop',
      'rnb-soul',
      'anime-game-ost',
      'lofi',
    ] as const;
    for (const cat of requiredCategories) {
      expect(HOME_CURATION_CATEGORY_SEEDS[cat]).toBeDefined();
      expect(categories.has(cat)).toBe(true);
    }

    // Top-weighted ID seeds prioritize Indonesian regional/pop categories first
    expect(idSeeds[0].category).toBe('indo-pop');
    expect(idSeeds.slice(0, 5).every((s) => s.regionWeightId >= 0.85)).toBe(true);

    // Global region shifts weighting toward global categories
    const globalSeeds = buildRegionDiscoverySeeds('US', 10);
    expect(globalSeeds[0].category).toBe('global-pop');
  });

  it('prevents repetitive back-to-back artist clustering and duplicate recommendations on Home', () => {
    const clusteredCatalog: Track[] = [
      makeTrack({ id: 'a1', title: 'Tulus - Monokrom', artist: 'Tulus', genre: 'Pop Indonesia' }),
      makeTrack({ id: 'a2', title: 'Tulus - Ruang Sendiri', artist: 'Tulus', genre: 'Pop Indonesia' }),
      makeTrack({ id: 'a3', title: 'Tulus - Pamit', artist: 'Tulus', genre: 'Pop Indonesia' }),
      makeTrack({ id: 'b1', title: 'Fauzana - Ciinan Bana', artist: 'Fauzana', genre: 'Pop Melayu & Minang' }),
      makeTrack({ id: 'c1', title: 'Near - Kar Na Su Sayang', artist: 'Near', genre: 'Musik Timur' }),
      makeTrack({ id: 'd1', title: 'Didi Kempot - Pamer Bojo', artist: 'Didi Kempot', genre: 'Jawa & Sunda' }),
      makeTrack({ id: 'e1', title: 'SZA - Kill Bill', artist: 'SZA', genre: 'R&B & Soul' }),
      makeTrack({ id: 'f1', title: 'LiSA - Gurenge', artist: 'LiSA', genre: 'Anime & Game OST' }),
      makeTrack({ id: 'g1', title: 'Nujabes - Aruarian Dance', artist: 'Nujabes', genre: 'Lo-Fi & Fokus' }),
    ];

    const shelves: HomeShelf[] = [
      { id: 'mixed-home', title: 'Eksplorasi', subtitle: 'Lintas Genre', tracks: clusteredCatalog },
    ];

    const curated = buildHomeCuratedSections(shelves, []);
    const recIds = curated.recommendedTracks.map((t) => t.id);

    // Zero duplicates
    expect(new Set(recIds).size).toBe(recIds.length);
    // Max 2 tracks per artist (3rd Tulus track excluded)
    expect(curated.recommendedTracks.filter((t) => t.artist === 'Tulus').length).toBeLessThanOrEqual(2);
    // Diverse genres represented
    expect(new Set(curated.recommendedTracks.map((t) => t.genre)).size).toBeGreaterThanOrEqual(5);
    // No consecutive tracks from the same artist
    for (let i = 1; i < curated.recommendedTracks.length; i++) {
      expect(curated.recommendedTracks[i].artist).not.toBe(curated.recommendedTracks[i - 1].artist);
    }
  });

  it('blocks listicle/compilation spam (Top 10, Best Songs of 2025, MsMojo, YouQuiz) & enforces 60–540s guard + cross-shelf dedupe + 15s pre-resolve', async () => {
    const { shouldPreResolveNextTrack, filterQueueAgainstListenHistory } = await import(
      '../../player/queueController'
    );

    const listicles: Track[] = [
      makeTrack({ id: 'l1', title: 'Top 10 Biggest Songs of 2025', artist: 'MsMojo', duration: 310 }),
      makeTrack({ id: 'l2', title: 'Best Songs of 2025 Nonstop Mix', artist: 'YouQuiz', duration: 280 }),
      makeTrack({ id: 'l3', title: '1 Hour Pop Hits Compilation', artist: 'HitsTV', duration: 3600 }),
      makeTrack({ id: 'l4', title: 'Short Jingle Clip', artist: 'Random', duration: 35 }),
      makeTrack({ id: 'l5', title: 'Extended 12 Minute Live Jam', artist: 'Band', duration: 720 }),
    ];
    for (const bad of listicles) {
      expect(isCleanHomeTrack(bad)).toBe(false);
      expect(isCompilationOrSpamTrack(bad)).toBe(true);
    }

    // Cross-shelf deduplication keeps each song in only one Home shelf
    const shared = makeTrack({ id: 'shared-1', title: 'Tulus - Monokrom', artist: 'Tulus', duration: 214 });
    const unique2 = makeTrack({ id: 'u2', title: 'Fauzana - Ciinan Bana', artist: 'Fauzana', duration: 276 });
    const curated = buildHomeCuratedSections(
      [
        { id: 'shelf-1', title: 'Pop Indonesia', subtitle: 'Hits', tracks: [shared] },
        { id: 'shelf-2', title: 'Pop Melayu', subtitle: 'Minang', tracks: [shared, unique2] },
      ],
      []
    );
    // Cross-shelf dedupe keeps each song in only one shelf and NEVER injects synthetic studio filler while online
    expect(curated.onlineShelves[0].tracks.map((t) => t.id)).toEqual(['shared-1']);
    expect(curated.onlineShelves[1].tracks.map((t) => t.id)).toEqual(['u2']);
    expect(curated.onlineShelves.flatMap((s) => s.tracks).every((t) => t.source !== 'studio')).toBe(true);

    // Pre-resolve next queued track in the final 15 seconds of playback
    expect(
      shouldPreResolveNextTrack({
        currentTimeSec: 180,
        durationSec: 210,
        isPlaying: true,
        nextTrackId: 'next-1',
      })
    ).toBe(false);
    expect(
      shouldPreResolveNextTrack({
        currentTimeSec: 196,
        durationSec: 210,
        isPlaying: true,
        nextTrackId: 'next-1',
      })
    ).toBe(true);
    expect(
      shouldPreResolveNextTrack({
        currentTimeSec: 196,
        durationSec: 210,
        isPlaying: true,
        nextTrackId: 'next-1',
        alreadyPreResolvedId: 'next-1',
      })
    ).toBe(false);

    // Listen history deduplication
    const filtered = filterQueueAgainstListenHistory(
      [shared, unique2],
      ['shared-1']
    );
    expect(filtered.map((t) => t.id)).toEqual(['u2']);
  });

  it('caps repetitive tracks from the same artist to max 1 per Home shelf so fallback indie catalogs never flood Beranda', async () => {
    const { capTracksPerArtist } = await import('../../utils/homeCuration');
    const flooded: Track[] = [
      makeTrack({ id: 'tz-1', title: 'Drop it', artist: 'Tameez Abramjee' }),
      makeTrack({ id: 'tz-2', title: 'The beginning', artist: 'Tameez Abramjee' }),
      makeTrack({ id: 'tz-3', title: 'Danger Girl', artist: 'Tameez Abramjee' }),
      makeTrack({ id: 'art-2', title: 'Good Days', artist: 'SZA' }),
      makeTrack({ id: 'art-3', title: 'Hati-Hati di Jalan', artist: 'Tulus' }),
      makeTrack({ id: 'art-4', title: 'Satu Bulan', artist: 'Bernadya' }),
    ];
    const capped = capTracksPerArtist(flooded, 1);
    expect(capped.map((t) => t.id)).toEqual(['tz-1', 'art-2', 'art-3', 'art-4']);
  });
});
