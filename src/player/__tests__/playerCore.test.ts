import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDurationLabel, formatPositionLabel, resolveDuration } from '../resolveDuration';
import { mapFiveBandEqToDeviceBands } from '../eq';
import { deserializePlaybackSession, serializePlaybackSession } from '../session';
import { buildExpandedVariantQueries, classifyTrackBadge } from '../trackBadge';
import {
  isNativeAndroidPlayerAvailable,
  NativeAndroidPlayerEngine,
  resetNativeAndroidPluginCacheForTest,
} from '../engine/nativeAndroid';
import type { Track } from '../../types/music';

describe('resolveDuration & time formatting', () => {
  it('returns null when all candidates are NaN, Infinity, 0, negative, or absurd', () => {
    expect(
      resolveDuration({
        engineDurationSec: Number.NaN,
        audioDurationSec: Number.POSITIVE_INFINITY,
        youtubeDurationSec: 0,
        resolvedDurationSec: -15,
        trackDurationSec: 999_999,
      })
    ).toBeNull();
  });

  it('respects strict priority order engine -> audio -> youtube -> resolved -> track', () => {
    expect(
      resolveDuration({
        engineDurationSec: 215,
        audioDurationSec: 210,
        trackDurationSec: 200,
      })
    ).toBe(215);

    expect(
      resolveDuration({
        engineDurationSec: Number.NaN,
        audioDurationSec: 0,
        youtubeDurationSec: 184,
        trackDurationSec: 180,
      })
    ).toBe(184);
  });

  it('formats invalid duration as --:-- instead of fake 00:00', () => {
    expect(formatDurationLabel(null)).toBe('--:--');
    expect(formatDurationLabel(0)).toBe('--:--');
    expect(formatDurationLabel(Number.NaN)).toBe('--:--');
    expect(formatDurationLabel(Number.POSITIVE_INFINITY)).toBe('--:--');
    expect(formatDurationLabel(205)).toBe('03:25');
    expect(formatDurationLabel(3661)).toBe('1:01:01');
    expect(formatPositionLabel(-5)).toBe('00:00');
    expect(formatPositionLabel(65)).toBe('01:05');
  });
});

describe('mapFiveBandEqToDeviceBands', () => {
  it('maps 5-band dB gains cleanly onto 5, 7, and 10 device bands with millibel clamping', () => {
    const gains = [6, 3, 0, -3, 18]; // 18 dB exceeds +1500 mB max
    const five = mapFiveBandEqToDeviceBands(gains, [60, 230, 910, 3600, 14000], -1500, 1500);
    expect(five).toEqual([600, 300, 0, -300, 1500]);

    const ten = mapFiveBandEqToDeviceBands(
      [6, 0, 0, 0, -6],
      [31, 60, 125, 250, 500, 1000, 2000, 4000, 8000, 16000],
      -1200,
      1200
    );
    expect(ten).toHaveLength(10);
    expect(ten[0]).toBe(600); // clamped to lowest band
    expect(ten[9]).toBe(-600); // clamped to highest band
    expect(ten[2]).toBeGreaterThan(0); // interpolated between 60Hz (+6dB) and 230Hz (0dB)
    expect(ten[2]).toBeLessThan(600);
  });

  it('returns empty array when device reports 0 bands', () => {
    expect(mapFiveBandEqToDeviceBands([1, 2, 3, 4, 5], [], -1500, 1500)).toEqual([]);
  });
});

describe('playback session serialization & restoration', () => {
  const sampleTrack: Track = {
    id: 'yt-test123',
    videoId: 'dQw4w9WgXcQ',
    title: 'Pesan Terakhir',
    artist: 'Lyodra',
    genre: 'Pop',
    duration: 242,
    artworkUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg',
    artworkHdUrl: null,
    streamUrl: null,
    source: 'youtube',
  };

  it('round-trips session and always restores with shouldAutoPlay = false', () => {
    const raw = serializePlaybackSession({
      queue: [sampleTrack],
      currentIndex: 0,
      positionSec: 74.34,
      repeatMode: 'all',
      shuffle: true,
    });
    const restored = deserializePlaybackSession(raw);
    expect(restored).not.toBeNull();
    expect(restored?.shouldAutoPlay).toBe(false);
    expect(restored?.currentIndex).toBe(0);
    expect(restored?.positionSec).toBe(74.3);
    expect(restored?.repeatMode).toBe('all');
    expect(restored?.shuffle).toBe(true);
    expect(restored?.queue[0].title).toBe('Pesan Terakhir');
  });

  it('rejects malformed or wrong-version session payloads safely', () => {
    expect(deserializePlaybackSession('not-json')).toBeNull();
    expect(deserializePlaybackSession('{"version":1,"queue":[]}')).toBeNull();
    expect(deserializePlaybackSession(null)).toBeNull();
  });
});

describe('classifyTrackBadge & variant query expansion', () => {
  it('classifies official, remix/DJ/koplo, cover, live, and fan uploads accurately', () => {
    expect(classifyTrackBadge('Negoro Angin DJ Remix Full Bass', 'DJ Viral')).toBe('Remix');
    expect(classifyTrackBadge('Kopi Dangdut Koplo', 'Om Adella')).toBe('Remix');
    expect(classifyTrackBadge('Pesan Terakhir (Acoustic Cover)', 'Nabila')).toBe('Cover');
    expect(classifyTrackBadge('Bohemian Rhapsody (Live at Wembley)', 'Queen')).toBe('Live');
    expect(classifyTrackBadge('Blinding Lights (Official Audio)', 'The Weeknd')).toBe('Resmi');
    expect(classifyTrackBadge('Lagu Santai Sore', 'Budi')).toBe('Unggahan');
  });

  it('expands sparse search queries with remix, cover, koplo, and live variants', () => {
    const queries = buildExpandedVariantQueries('pesan terakhir');
    expect(queries).toContain('pesan terakhir');
    expect(queries).toContain('pesan terakhir remix');
    expect(queries).toContain('pesan terakhir koplo');
    expect(queries).toContain('pesan terakhir cover');
    expect(queries).toContain('pesan terakhir live');
  });
});

describe('NativeAndroidPlayerEngine — Capacitor 6 direct bridge detection', () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    resetNativeAndroidPluginCacheForTest();
    Object.defineProperty(globalThis, 'window', { configurable: true, value: originalWindow });
  });

  it('activates via Capacitor.nativePromise when Plugins.TaktPlayer is not pre-populated', async () => {
    const nativePromise = vi.fn().mockResolvedValue(undefined);
    const addListener = vi.fn().mockReturnValue({ remove: vi.fn().mockResolvedValue(undefined) });

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        Capacitor: {
          isNativePlatform: () => true,
          isPluginAvailable: (name: string) => name === 'TaktPlayer',
          nativePromise,
          addListener,
          Plugins: {},
        },
      },
    });

    expect(isNativeAndroidPlayerAvailable()).toBe(true);
    const engine = new NativeAndroidPlayerEngine();
    await engine.load([{ id: '1', title: 'Test', artist: 'Artist', videoId: 'dQw4w9WgXcQ' }], 0, 0);
    await engine.play();

    expect(nativePromise).toHaveBeenCalledWith(
      'TaktPlayer',
      'load',
      expect.objectContaining({ startIndex: 0, startPositionMs: 0 })
    );
    expect(nativePromise).toHaveBeenCalledWith('TaktPlayer', 'play', {});
    engine.dispose();
  });
});
