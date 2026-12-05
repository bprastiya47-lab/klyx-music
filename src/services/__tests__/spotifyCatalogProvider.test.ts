import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildTrackArtworkCandidates } from '../../components/TrackArtwork';
import { isSafeImageUrl, isSafeMediaUrl } from '../../lib/proxySecurity';
import type { Track } from '../../types/music';
import { dedupeAndMergeTracks, getProviderPriority } from '../sources/normalize';
import {
  mapSpotifyItemToTrack,
  resetSpotifyCatalogStatusCacheForTest,
  spotifyCatalogProvider,
} from '../sources/providers/spotify';

describe('Spotify Web API Catalog Provider & Artwork Integration', () => {
  afterEach(() => {
    resetSpotifyCatalogStatusCacheForTest();
    vi.restoreAllMocks();
  });

  it('maps Spotify Web API track items into official Track metadata with square i.scdn.co cover art', () => {
    const track = mapSpotifyItemToTrack({
      id: '2plbrEY59IikOBgBGLjaoe',
      name: 'Die With A Smile',
      uri: 'spotify:track:2plbrEY59IikOBgBGLjaoe',
      duration_ms: 251_668,
      external_ids: { isrc: 'USUM72409273' },
      artists: [{ name: 'Lady Gaga' }, { name: 'Bruno Mars' }],
      album: {
        name: 'Die With A Smile',
        images: [
          { url: 'https://i.scdn.co/image/ab67616d0000b27382ea2e9e1858aa012c57cd45', width: 640, height: 640 },
          { url: 'https://i.scdn.co/image/ab67616d00001e0282ea2e9e1858aa012c57cd45', width: 300, height: 300 },
          { url: 'https://i.scdn.co/image/ab67616d0000485182ea2e9e1858aa012c57cd45', width: 64, height: 64 },
        ],
      },
    });

    expect(track).not.toBeNull();
    expect(track!.id).toBe('sp-2plbrEY59IikOBgBGLjaoe');
    expect(track!.source).toBe('spotify');
    expect(track!.title).toBe('Die With A Smile');
    expect(track!.artist).toBe('Lady Gaga, Bruno Mars');
    expect(track!.duration).toBe(252);
    expect(track!.artworkUrl).toBe('https://i.scdn.co/image/ab67616d00001e0282ea2e9e1858aa012c57cd45');
    expect(track!.artworkHdUrl).toBe('https://i.scdn.co/image/ab67616d0000b27382ea2e9e1858aa012c57cd45');
    expect(track!.importMeta?.isrc).toBe('USUM72409273');
  });

  it('merges matching Spotify and YouTube tracks keeping Spotify metadata/cover art while attaching playable videoId', () => {
    const spTrack: Track = {
      id: 'sp-abc123',
      title: 'Die With A Smile',
      artist: 'Lady Gaga, Bruno Mars',
      album: 'Die With A Smile',
      genre: 'Spotify',
      duration: 252,
      artworkUrl: 'https://i.scdn.co/image/ab67616d00001e0282ea2e9e1858aa012c57cd45',
      artworkHdUrl: 'https://i.scdn.co/image/ab67616d0000b27382ea2e9e1858aa012c57cd45',
      streamUrl: null,
      source: 'spotify',
      providerId: 'spotify',
      badge: 'resmi',
    };

    const ytTrack: Track = {
      id: 'yt-kPa7bsKwL-c',
      videoId: 'kPa7bsKwL-c',
      title: 'Die With A Smile (Official Music Video) HD',
      artist: 'Lady Gaga, Bruno Mars',
      genre: 'Pop',
      duration: 252,
      artworkUrl: 'https://i.ytimg.com/vi/kPa7bsKwL-c/mqdefault.jpg',
      streamUrl: null,
      source: 'youtube',
      providerId: 'piped-browser',
      badge: 'resmi',
    };

    const merged = dedupeAndMergeTracks([[ytTrack], [spTrack]]);
    expect(merged).toHaveLength(1);
    expect(merged[0].source).toBe('spotify');
    expect(merged[0].title).toBe('Die With A Smile');
    expect(merged[0].artworkHdUrl).toContain('i.scdn.co');
    expect(merged[0].videoId).toBe('kPa7bsKwL-c');
    expect(getProviderPriority('spotify', 'spotify')).toBeGreaterThan(
      getProviderPriority('youtube-api', 'youtube')
    );
  });

  it('falls back cleanly with empty tracks when server Spotify credentials are not configured', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ configured: false, tracks: [], source: 'spotify' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const res = await spotifyCatalogProvider.search('die with a smile', { limit: 10 });
    expect(res.tracks).toEqual([]);
    expect(res.providerId).toBe('spotify');
    spy.mockRestore();
  });

  it('allows Spotify i.scdn.co in media/image allowlist and prefers non-letterboxed YouTube thumbnails', () => {
    expect(isSafeImageUrl('https://i.scdn.co/image/ab67616d0000b27382ea2e9e1858aa012c57cd45')).not.toBeNull();
    expect(isSafeMediaUrl('https://i.scdn.co/image/ab67616d0000b27382ea2e9e1858aa012c57cd45')).not.toBeNull();
    expect(isSafeImageUrl('https://evil-scdn.co/image/test.jpg')).toBeNull();

    const spCandidates = buildTrackArtworkCandidates(
      {
        id: 'sp-1',
        source: 'spotify',
        artworkUrl: 'https://i.scdn.co/image/medium',
        artworkHdUrl: 'https://i.scdn.co/image/hd',
      },
      true
    );
    expect(spCandidates[0]).toBe('https://i.scdn.co/image/hd');

    const ytHdCandidates = buildTrackArtworkCandidates(
      {
        id: 'yt-kPa7bsKwL-c',
        videoId: 'kPa7bsKwL-c',
        source: 'youtube',
        artworkUrl: null,
        artworkHdUrl: null,
      },
      true
    );
    expect(ytHdCandidates[0]).toContain('maxresdefault.jpg');
    expect(ytHdCandidates[1]).toContain('mqdefault.jpg');
    expect(ytHdCandidates[2]).toContain('hqdefault.jpg');
  });
});
