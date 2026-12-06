import { describe, expect, it, beforeEach } from 'vitest';
import type { Track } from '../../../types/music';
import { isSafeMediaUrl, isSafePlaylistImportUrl } from '../../../lib/proxySecurity';
import {
  getRankedPipedInstances,
  recordInstanceFailure,
  recordInstanceSuccess,
  resetInstanceHealthForTest,
} from '../instanceHealth';
import {
  buildUnofficialQueryVariants,
  classifyTrackBadge,
  dedupeAndMergeTracks,
  filterTracksByMode,
  getProviderPriority,
  normalizeTrackKey,
  stripNoiseSuffixes,
} from '../normalize';
import { selectOrderedSearchProviders } from '../registry';
import {
  getMaxAllowedDurationSec,
  isDurationWithinGuard,
  PLAYBACK_BUDGETS,
} from '../../../player/fallbackChain';
import {
  computeAdaptiveTimeouts,
  getConnectionTimeoutMultiplier,
  TimeoutError,
  withTimeout,
} from '../timeout';

function makeTrack(overrides: Partial<Track>): Track {
  return {
    id: overrides.id || 'yt-abc12345678',
    videoId: overrides.videoId,
    title: overrides.title || 'Pesan Terakhir',
    artist: overrides.artist || 'Lyodra',
    album: overrides.album,
    genre: overrides.genre || 'Pop',
    duration: overrides.duration || 240,
    artworkUrl:
      overrides.artworkUrl !== undefined
        ? overrides.artworkUrl
        : 'https://i.ytimg.com/vi/abc12345678/mqdefault.jpg',
    streamUrl: overrides.streamUrl ?? null,
    source: overrides.source || 'youtube',
    providerId: overrides.providerId,
    isPreviewOnly: overrides.isPreviewOnly,
    channelName: overrides.channelName,
    badge: overrides.badge,
  };
}

describe('Multi-Source Normalization, Deduplication & Priority', () => {
  it('normalizes title+artist stripping noise words and keeping unicode scripts intact', () => {
    expect(normalizeTrackKey('Pesan Terakhir (Official Music Video) HD', 'Lyodra - Topic')).toBe(
      'pesan terakhir::lyodra'
    );
    expect(normalizeTrackKey('夜に駆ける (Official Video)', 'YOASOBI')).toBe('夜に駆ける::yoasobi');
    expect(normalizeTrackKey('봄날 Spring Day [MV]', 'BTS')).toBe('봄날 spring day::bts');
    // Preserves Arabic, Cyrillic, Hangul, and Kanji without emptying
    expect(normalizeTrackKey('تملي معاك [Official Video]', 'عمرو دياب')).toBe('تملي معاك::عمرو دياب');
    expect(normalizeTrackKey('Группа крови (HD Audio)', 'Виктор Цой')).toBe('группа крови::виктор цой');
    expect(normalizeTrackKey('좋은 날 (Lyrics + Vietsub)', '아이유')).toBe('좋은 날::아이유');
    // Strips noisy suffixes while preserving important version tags (Remix, Koplo, Acoustic, Live)
    expect(stripNoiseSuffixes('Rungkad (Full Bass Jedag Jedug Koplo) [Official Video]')).toBe('Rungkad koplo');
    expect(stripNoiseSuffixes('Komang (Slowed + Reverb Remix) Lyrics + Vietsub')).toBe('Komang remix');
    expect(stripNoiseSuffixes('Hati-Hati di Jalan (Live Acoustic)')).toBe('Hati-Hati di Jalan live acoustic');
  });

  it('routes regional/remix queries ahead of strict studio catalog providers and honors extended long-mix duration guards', () => {
    const djProviders = selectOrderedSearchProviders('dj rungkad koplo full bass');
    expect(djProviders[0].id).not.toBe('spotify');
    expect(djProviders[djProviders.length - 1].id).toBe('spotify');

    const timurProviders = selectOrderedSearchProviders('near kar na su sayang');
    expect(timurProviders[0].id).not.toBe('spotify');

    const sundaProviders = selectOrderedSearchProviders('doel sumbang runtah sunda');
    expect(sundaProviders[0].id).not.toBe('spotify');

    const coverProviders = selectOrderedSearchProviders('pesan terakhir acoustic cover');
    expect(coverProviders[0].id).not.toBe('spotify');

    const standardProviders = selectOrderedSearchProviders('the weeknd blinding lights');
    expect(standardProviders[0].id).toBe('spotify');

    // Duration guard: 15 min for standard tracks, 4 hours for long-mix-nonstop / podcast-music
    expect(getMaxAllowedDurationSec('indo-pop')).toBe(PLAYBACK_BUDGETS.STANDARD_MAX_DURATION_SEC);
    expect(getMaxAllowedDurationSec('long-mix-nonstop')).toBe(PLAYBACK_BUDGETS.EXTENDED_MAX_DURATION_SEC);
    expect(getMaxAllowedDurationSec('podcast-music')).toBe(PLAYBACK_BUDGETS.EXTENDED_MAX_DURATION_SEC);
    expect(isDurationWithinGuard(3600, 'indo-pop')).toBe(false);
    expect(isDurationWithinGuard(3600, 'long-mix-nonstop')).toBe(true);
    expect(isDurationWithinGuard(7200, 'dj nonstop full bass 2 jam')).toBe(true);
    expect(isDurationWithinGuard(0, 'lofi hip hop radio 24/7')).toBe(true);
  });

  it('classifies official and unofficial uploads accurately without hiding them', () => {
    expect(classifyTrackBadge('Pesan Terakhir (Official Music Video)', 'Lyodra', 'Lyodra Official')).toBe('resmi');
    expect(classifyTrackBadge('Pesan Terakhir - Acoustic Guitar Cover', 'Budi')).toBe('cover');
    expect(classifyTrackBadge('Pesan Terakhir (Slowed + Reverb Remix)', 'DJ Night')).toBe('remix');
    expect(classifyTrackBadge('Pesan Terakhir Live Concert Jakarta', 'Lyodra')).toBe('live');
    expect(classifyTrackBadge('Pesan Terakhir Lirik Lagu', 'Channel Lirik')).toBe('lirik');
    expect(classifyTrackBadge('Pesan Terakhir', 'Fan Channel')).toBe('fans');
  });

  it('deduplicates identical videoIds & normalized keys while keeping covers/remixes separate and preferring full playable tracks over 30s previews', () => {
    const previewTrack = makeTrack({
      id: 'deezer-1',
      title: 'Pesan Terakhir',
      artist: 'Lyodra',
      source: 'deezer',
      providerId: 'deezer',
      isPreviewOnly: true,
      artworkUrl: 'https://cdn.dzcdn.net/cover.jpg',
      album: 'Lyodra',
    });
    const fullTrack = makeTrack({
      id: 'yt-vid11111111',
      videoId: 'vid11111111',
      title: 'Pesan Terakhir (Official Audio)',
      artist: 'Lyodra',
      source: 'youtube',
      providerId: 'piped-browser',
      artworkUrl: null,
    });
    const duplicateVideo = makeTrack({
      id: 'yt-vid11111111',
      videoId: 'vid11111111',
      title: 'Pesan Terakhir',
      artist: 'Lyodra',
      source: 'youtube',
      providerId: 'invidious-server',
    });
    const coverTrack = makeTrack({
      id: 'yt-cov22222222',
      videoId: 'cov22222222',
      title: 'Pesan Terakhir (Piano Cover)',
      artist: 'Lyodra',
      source: 'youtube',
      providerId: 'piped-browser',
    });

    const merged = dedupeAndMergeTracks([[previewTrack], [duplicateVideo, fullTrack, coverTrack]]);
    expect(merged).toHaveLength(2);
    expect(merged[0].videoId).toBe('vid11111111');
    expect(merged[0].isPreviewOnly).toBeFalsy();
    // Artwork & album enriched from Deezer metadata without replacing playable full track!
    expect(merged[0].artworkUrl).toBe('https://cdn.dzcdn.net/cover.jpg');
    expect(merged[0].album).toBe('Lyodra');
    // Cover survives separately
    expect(merged[1].videoId).toBe('cov22222222');
    expect(merged[1].badge).toBe('cover');
  });

  it('orders provider priority cleanly (YouTube API > Browser Piped/Invidious > Audius > Preview > Studio)', () => {
    expect(getProviderPriority('youtube-api', 'youtube')).toBeGreaterThan(
      getProviderPriority('invidious-browser', 'youtube')
    );
    expect(getProviderPriority('invidious-browser', 'youtube')).toBeGreaterThan(
      getProviderPriority('audius', 'audius')
    );
    expect(getProviderPriority('audius', 'audius')).toBeGreaterThan(
      getProviderPriority('deezer', 'deezer')
    );
    expect(getProviderPriority('deezer', 'deezer')).toBeGreaterThan(
      getProviderPriority('studio', 'studio')
    );
  });

  it('builds unofficial query variants without duplicating existing keywords', () => {
    expect(buildUnofficialQueryVariants('pesan terakhir', 'all')).toEqual([
      'pesan terakhir cover',
      'pesan terakhir remix',
    ]);
    expect(buildUnofficialQueryVariants('pesan terakhir cover', 'all')).toEqual([]);
    expect(buildUnofficialQueryVariants('pesan terakhir', 'live')).toEqual(['pesan terakhir live session']);
  });

  it('keeps all uploads when filter mode is all, and filters strictly on chip match', () => {
    const list = [
      makeTrack({ id: '1', title: 'Song (Official Audio)', badge: 'resmi' }),
      makeTrack({ id: '2', title: 'Song (Acoustic Cover)', badge: 'cover' }),
    ];
    expect(filterTracksByMode(list, 'all')).toHaveLength(2);
    expect(filterTracksByMode(list, 'cover')).toHaveLength(1);
    expect(filterTracksByMode(list, 'cover')[0].id).toBe('2');
  });
});

describe('Timeout & Instance Health Scoring', () => {
  beforeEach(() => {
    resetInstanceHealthForTest();
  });

  it('rejects with TimeoutError and triggers AbortController when promise exceeds limit', async () => {
    const ctrl = new AbortController();
    const slow = new Promise<string>((resolve) => {
      setTimeout(() => resolve('late'), 500);
    });
    await expect(withTimeout(slow, 40, 'slow-op', ctrl)).rejects.toBeInstanceOf(TimeoutError);
    expect(ctrl.signal.aborted).toBe(true);
  });

  it('resolves promptly when promise finishes within timeout', async () => {
    const fast = Promise.resolve('ok');
    await expect(withTimeout(fast, 200, 'fast-op')).resolves.toBe('ok');
  });

  it('ranks faster healthy instances first and cools down instances after 3 consecutive failures', () => {
    const initial = getRankedPipedInstances();
    const fastNode = initial[1];
    const brokenNode = initial[0];

    recordInstanceSuccess(fastNode, 120);
    recordInstanceFailure(brokenNode);
    recordInstanceFailure(brokenNode);
    recordInstanceFailure(brokenNode);

    const ranked = getRankedPipedInstances();
    expect(ranked[0]).toBe(fastNode);
    expect(ranked[ranked.length - 1]).toBe(brokenNode);
  });

  it('Promise.any stream resolve race picks fastest valid resolver even when others reject', async () => {
    const race = Promise.any([
      new Promise<string>((_res, rej) => setTimeout(() => rej(new Error('blocked')), 20)),
      new Promise<string>((res) => setTimeout(() => res('piped-direct-url'), 40)),
      new Promise<string>((res) => setTimeout(() => res('slow-server-url'), 250)),
    ]);
    await expect(race).resolves.toBe('piped-direct-url');
  });

  it('scales playback timeouts proportionally from loadTimeoutSec and connection effectiveType', () => {
    expect(getConnectionTimeoutMultiplier('4g')).toBe(1);
    expect(getConnectionTimeoutMultiplier('3g')).toBe(1.5);
    expect(getConnectionTimeoutMultiplier('2g')).toBe(2.5);
    expect(getConnectionTimeoutMultiplier('slow-2g')).toBe(2.5);
    expect(getConnectionTimeoutMultiplier(undefined)).toBe(1);

    const t30 = computeAdaptiveTimeouts(30, '4g');
    expect(t30.unlimited).toBe(false);
    expect(t30.effectiveWatchdogSec).toBe(30);
    expect(t30.watchdogMs).toBe(30_000);
    expect(t30.resolveRaceMs).toBe(12_000);
    expect(t30.htmlPlayMs).toBe(16_500);

    const t30On2g = computeAdaptiveTimeouts(30, '2g');
    expect(t30On2g.multiplier).toBe(2.5);
    expect(t30On2g.effectiveWatchdogSec).toBe(75);
    expect(t30On2g.watchdogMs).toBe(75_000);

    const tUnlimited = computeAdaptiveTimeouts(0, '4g');
    expect(tUnlimited.unlimited).toBe(true);
    expect(tUnlimited.watchdogMs).toBeNull();
    expect(tUnlimited.effectiveWatchdogSec).toBeNull();
  });
});

describe('Expanded Media Proxy & Playlist Import Allowlist', () => {
  it('allows Jamendo, Deezer, iTunes, and Archive HTTPS domains while still blocking loopback/private hosts', () => {
    expect(isSafeMediaUrl('https://mp3l.jamendo.com/track.mp3')).not.toBeNull();
    expect(isSafeMediaUrl('https://cdns-preview-a.dzcdn.net/stream/sample.mp3')).not.toBeNull();
    expect(isSafeMediaUrl('https://audio-ssl.itunes.apple.com/preview.m4a')).not.toBeNull();
    expect(isSafeMediaUrl('https://archive.org/download/sample/audio.mp3')).not.toBeNull();

    expect(isSafeMediaUrl('http://mp3l.jamendo.com/track.mp3')).toBeNull();
    expect(isSafeMediaUrl('https://127.0.0.1/audio.mp3')).toBeNull();
    expect(isSafeMediaUrl('https://evil-jamendo.com/audio.mp3')).toBeNull();
    expect(isSafeMediaUrl('https://user:pass@archive.org/file.mp3')).toBeNull();
  });

  it('validates public YouTube and Spotify playlist import URLs strictly', () => {
    const ytPl = isSafePlaylistImportUrl('https://www.youtube.com/playlist?list=PL1234567890abcdef');
    expect(ytPl?.kind).toBe('youtube');
    expect(ytPl?.playlistId).toBe('PL1234567890abcdef');

    const spPl = isSafePlaylistImportUrl('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M');
    expect(spPl?.kind).toBe('spotify');
    expect(spPl?.spotifyId).toBe('37i9dQZF1DXcBWIGoYBM5M');

    expect(isSafePlaylistImportUrl('http://youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(isSafePlaylistImportUrl('https://169.254.169.254/latest/meta-data')).toBeNull();
    expect(isSafePlaylistImportUrl('https://example.com/playlist/123')).toBeNull();
  });
});
