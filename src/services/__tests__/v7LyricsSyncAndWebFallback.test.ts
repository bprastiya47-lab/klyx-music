import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  cleanLyricQueryTitle,
  cleanTitleVariants,
  computeEffectiveLyricTimeSec,
  computeSeekTimeForLyricSec,
  computeStrictTitleOverlap,
  estimateSmartMvIntroOffsetMs,
  findActiveLyricIndex,
  formatOffsetLabel,
  hasSavedTrackLyricOffset,
  isLikelyRemixTrack,
  loadTrackLyricOffsetMs,
  pickBestLrclibCandidate,
  saveTrackLyricOffsetMs,
  scoreCandidate,
  STRICT_TITLE_SIMILARITY_MIN,
} from '../lyricsEngine';
import { normalizeLyricsQuery, scoreLrclibCandidate } from '../../utils/colorAndLyrics';
import {
  isNativeAndroidPlayerAvailable,
  resetNativeAndroidPluginCacheForTest,
} from '../../player/engine/nativeAndroid';
import { areTracksSameSong, buildHomeCuratedSections } from '../../utils/homeCuration';
import {
  pickBestInvidiousAudioStream,
  pickBestPipedAudioStream,
} from '../offlineCache';
import type { HomeShelf, Track } from '../../types/music';

function makeTrack(id: string, title: string, artist: string): Track {
  return {
    id,
    title,
    artist,
    genre: 'Pop',
    duration: 215,
    artworkUrl: 'https://i.ytimg.com/vi/clean123456/mqdefault.jpg',
    streamUrl: null,
    source: 'youtube',
  };
}

describe('Lyrics Query Cleaning, Strict Gate, Real-Time Sync, Web Fallback & Home Shelves', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    resetNativeAndroidPluginCacheForTest();
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, String(v));
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
        clear: () => {
          store.clear();
        },
      },
    });
  });

  afterEach(() => {
    resetNativeAndroidPluginCacheForTest();
    if (originalWindow !== undefined) {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: originalWindow,
      });
    }
  });

  it('cleans noisy DJ/remix titles like "DJ I WILL BE FINE - WIRO | BY FIRA RMX" and rejects unrelated lyrics (<0.6 overlap)', () => {
    const cleaned = cleanLyricQueryTitle(
      'DJ I WILL BE FINE - WIRO | BY FIRA RMX [Bass Beton Style Enaff] (Slowed Reverb)',
      'Fira Rmx'
    );
    expect(cleaned.toLowerCase()).toBe('i will be fine');

    const variants = cleanTitleVariants('DJ I WILL BE FINE - WIRO | BY FIRA RMX', 'Fira Rmx');
    expect(variants[0].title.toLowerCase()).toBe('i will be fine');

    const norm = normalizeLyricsQuery('DJ I WILL BE FINE - WIRO | BY FIRA RMX', 'Fira Rmx');
    expect(norm.cleanTitle.toLowerCase()).toBe('i will be fine');

    // Strict overlap gate: "Sa Su Kasih Hati" MUST be rejected for "I Will Be Fine"
    expect(computeStrictTitleOverlap('I Will Be Fine', 'Sa Su Kasih Hati')).toBeLessThan(
      STRICT_TITLE_SIMILARITY_MIN
    );
    expect(computeStrictTitleOverlap('I Will Be Fine', 'I Will Be Fine')).toBe(1);

    const wrongCandidate = {
      id: 999,
      trackName: 'Sa Su Kasih Hati',
      artistName: 'Timur Remix',
      duration: 215,
      syncedLyrics: '[00:10.00] Tong su kosong barang ko yang bikin\n[00:14.00] Sa su kasih hati',
    };
    expect(
      scoreCandidate(
        { title: 'DJ I WILL BE FINE - WIRO | BY FIRA RMX', artist: 'Fira Rmx', durationSec: 215 },
        wrongCandidate
      )
    ).toBeLessThan(0);
    expect(
      pickBestLrclibCandidate(
        { title: 'DJ I WILL BE FINE - WIRO | BY FIRA RMX', artist: 'Fira Rmx', durationSec: 215 },
        [wrongCandidate]
      )
    ).toBeNull();

    expect(
      scoreLrclibCandidate(
        {
          id: 999,
          trackName: 'Sa Su Kasih Hati',
          artistName: 'Timur Remix',
          duration: 215,
          syncedLyrics: '[00:10.00] Tong su kosong barang ko yang bikin',
          plainLyrics: null,
          sourceLayer: 2,
        },
        'I Will Be Fine',
        'Wiro',
        215
      )
    ).toBeLessThan(0);

    expect(isLikelyRemixTrack('DJ I WILL BE FINE - WIRO | BY FIRA RMX', 'Fira Rmx')).toBe(true);
  });

  it('syncs active lyric lines via binary search and persists per-track offsetMs in localStorage', () => {
    const lines = [
      { startSec: 5.0 },
      { startSec: 10.5 },
      { startSec: 16.0 },
      { startSec: 22.25 },
    ];
    expect(findActiveLyricIndex(lines, 2.0, 0)).toBe(-1);
    expect(findActiveLyricIndex(lines, 5.0, 0)).toBe(0);
    expect(findActiveLyricIndex(lines, 10.6, 0)).toBe(1);
    expect(findActiveLyricIndex(lines, 25.0, 0)).toBe(3);

    // Shared formula: effectiveLyricTimeMs = (currentTimeSec * 1000) - offsetMs
    // Positive offset (+1000ms) DELAYS lyrics (for MV intro); negative (-1000ms) shifts lyrics EARLIER
    expect(findActiveLyricIndex(lines, 11.0, 1000)).toBe(0);
    expect(findActiveLyricIndex(lines, 9.6, -1000)).toBe(1);
    expect(computeEffectiveLyricTimeSec(46, 13500)).toBeCloseTo(32.5, 2);
    expect(computeSeekTimeForLyricSec(32.5, 13500)).toBeCloseTo(46.0, 2);

    // Smart MV intro-offset estimation: Ed Sheeran - Shape of You (Official Music Video) 263s vs 233s -> 13500ms
    expect(
      estimateSmartMvIntroOffsetMs({
        trackTitle: 'Ed Sheeran - Shape of You (Official Music Video)',
        trackDurationSec: 263,
        lrcDurationSec: 233,
      })
    ).toBe(13500);
    // Does not trigger on Official Audio or small deltas (< 6s)
    expect(
      estimateSmartMvIntroOffsetMs({
        trackTitle: 'Ed Sheeran - Shape of You (Official Audio)',
        trackDurationSec: 263,
        lrcDurationSec: 233,
      })
    ).toBe(0);
    expect(
      estimateSmartMvIntroOffsetMs({
        trackTitle: 'Ed Sheeran - Shape of You (Official Music Video)',
        trackDurationSec: 236,
        lrcDurationSec: 233,
      })
    ).toBe(0);

    expect(hasSavedTrackLyricOffset('trk-1')).toBe(false);
    expect(loadTrackLyricOffsetMs('trk-1')).toBe(0);
    saveTrackLyricOffsetMs('trk-1', 500);
    expect(hasSavedTrackLyricOffset('trk-1')).toBe(true);
    expect(loadTrackLyricOffsetMs('trk-1')).toBe(500);
    expect(formatOffsetLabel(500)).toBe('+0.5s');
    expect(formatOffsetLabel(-500)).toBe('-0.5s');
    saveTrackLyricOffsetMs('trk-1', 0);
    expect(hasSavedTrackLyricOffset('trk-1')).toBe(true);
    expect(loadTrackLyricOffsetMs('trk-1')).toBe(0);
    expect(formatOffsetLabel(0)).toBe('0.0s');
  });

  it('guards TaktPlayer on web even when Capacitor Web Proxy populates window.Capacitor.Plugins.TaktPlayer', () => {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        Capacitor: {
          isNativePlatform: () => false,
          isPluginAvailable: () => true,
          Plugins: {
            TaktPlayer: {
              load: () => Promise.reject(new Error("'TaktPlayer' plugin is not implemented on web")),
              downloadOfflineTrack: () =>
                Promise.reject(new Error("'TaktPlayer' plugin is not implemented on web")),
            },
          },
        },
      },
    });
    expect(isNativeAndroidPlayerAvailable()).toBe(false);
  });

  it('removes duplicate HomeView filter bar and fills 8–12 distinct real songs across Home shelves', () => {
    const homeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/HomeView.tsx'),
      'utf8'
    );
    expect(homeSrc).not.toContain('aria-label="Filter Beranda"');

    // Deduplicates noisy remix uploads of the same song
    expect(
      areTracksSameSong(
        makeTrack('a', 'DJ I WILL BE FINE - WIRO | BY FIRA RMX', 'Fira Rmx'),
        makeTrack('b', 'DJ I Will Be Fine Slowed Reverb Full Bass', 'Channel B')
      )
    ).toBe(true);

    const tracks = Array.from({ length: 12 }, (_, i) =>
      makeTrack(`trk-${i + 1}`, `Lagu Asli Nomor ${i + 1}`, `Artis ${i + 1}`)
    );
    const shelves: HomeShelf[] = [
      { id: 'shelf-1', title: 'Trending', subtitle: 'Populer', tracks },
    ];
    const curated = buildHomeCuratedSections(shelves, []);
    expect(curated.onlineShelves[0].tracks.length).toBeGreaterThanOrEqual(8);
    expect(curated.onlineShelves[0].tracks.length).toBeLessThanOrEqual(12);
    expect(curated.recommendedTracks.length).toBeGreaterThanOrEqual(8);
    expect(curated.recommendedTracks.length).toBeLessThanOrEqual(12);
  });

  it('prefers itag 140 (audio/mp4) and itag 251 (audio/webm) in Piped & Invidious offline mirror rotation', () => {
    const pipedUrl = pickBestPipedAudioStream([
      { url: 'https://cdn.example/low.webm', mimeType: 'audio/webm', bitrate: 64000, itag: 249 },
      { url: 'https://cdn.example/m4a.mp4', mimeType: 'audio/mp4', bitrate: 128000, itag: 140 },
      { url: 'https://cdn.example/opus.webm', mimeType: 'audio/webm', bitrate: 160000, itag: 251 },
    ]);
    expect(pipedUrl).toBe('https://cdn.example/m4a.mp4');

    const invUrl = pickBestInvidiousAudioStream([
      { url: 'https://inv.example/video.mp4', type: 'video/mp4', itag: '18', bitrate: '500000' },
      { url: 'https://inv.example/opus251.webm', type: 'audio/webm; codecs="opus"', itag: '251', bitrate: '160000' },
      { url: 'https://inv.example/low.webm', type: 'audio/webm', itag: '249', bitrate: '50000' },
    ]);
    expect(invUrl).toBe('https://inv.example/opus251.webm');
  });
});
