import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  clampPlaybackPosition,
  getBestDuration,
  registerAndroidMediaCommandBridge,
  resetMissingSyncTimingWarningForTest,
  syncAndroidNativeTiming,
} from '../mediaLifecycle';

describe('getBestDuration', () => {
  it('prioritizes audioDuration -> youtubeDuration -> resolvedDuration -> track.duration', () => {
    expect(
      getBestDuration(
        { duration: 180 },
        { audioDuration: 215, youtubeDuration: 210, resolvedDuration: 205 }
      )
    ).toBe(215);

    expect(
      getBestDuration(
        { duration: 180 },
        { audioDuration: Number.POSITIVE_INFINITY, youtubeDuration: 210, resolvedDuration: 205 }
      )
    ).toBe(210);

    expect(
      getBestDuration(
        { duration: 180 },
        { audioDuration: Number.NaN, youtubeDuration: 0, resolvedDuration: 205 }
      )
    ).toBe(205);

    expect(
      getBestDuration(
        { duration: 180 },
        { audioDuration: -1, youtubeDuration: Number.NaN, resolvedDuration: 0 }
      )
    ).toBe(180);
  });

  it('returns 0 when no valid duration is available', () => {
    expect(getBestDuration({ duration: 0 }, { audioDuration: Number.POSITIVE_INFINITY })).toBe(0);
    expect(getBestDuration(null, Number.NaN)).toBe(0);
  });

  it('supports numeric liveDuration shorthand', () => {
    expect(getBestDuration({ duration: 180 }, 242)).toBe(242);
    expect(getBestDuration({ duration: 180 }, 0)).toBe(180);
  });
});

describe('clampPlaybackPosition', () => {
  it('clamps position cleanly to [0, duration]', () => {
    expect(clampPlaybackPosition(-10, 200)).toBe(0);
    expect(clampPlaybackPosition(55, 200)).toBe(55);
    expect(clampPlaybackPosition(250, 200)).toBe(200);
    expect(clampPlaybackPosition(Number.NaN, 200)).toBe(0);
  });

  it('allows non-negative position when duration is unknown (<= 0)', () => {
    expect(clampPlaybackPosition(42, 0)).toBe(42);
    expect(clampPlaybackPosition(42, -1)).toBe(42);
    expect(clampPlaybackPosition(-5, -1)).toBe(0);
  });
});

describe('Android native bridge timing & seek', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    resetMissingSyncTimingWarningForTest();
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      // @ts-expect-error test cleanup
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
    vi.restoreAllMocks();
  });

  it('sends durationMs = -1 when duration is unknown and clamps position when valid', () => {
    const syncTiming = vi.fn();
    // @ts-expect-error minimal mock window
    globalThis.window = { TaktAndroidMedia: { syncState: vi.fn(), syncTiming } };

    syncAndroidNativeTiming(12.5, 0);
    expect(syncTiming).toHaveBeenLastCalledWith(12500, -1);

    syncAndroidNativeTiming(300, 240);
    expect(syncTiming).toHaveBeenLastCalledWith(240000, 240000);
  });

  it('warns once when TaktAndroidMedia bridge lacks syncTiming', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // @ts-expect-error minimal mock window
    globalThis.window = { TaktAndroidMedia: { syncState: vi.fn() } };

    syncAndroidNativeTiming(10, 120);
    syncAndroidNativeTiming(11, 120);
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('converts native seek:<posMs> commands into seconds', () => {
    // @ts-expect-error minimal mock window
    globalThis.window = {};
    const onSeekTo = vi.fn();
    const cleanup = registerAndroidMediaCommandBridge({
      onPrev: vi.fn(),
      onNext: vi.fn(),
      onToggle: vi.fn(),
      onPlay: vi.fn(),
      onPause: vi.fn(),
      onStop: vi.fn(),
      onSeekTo,
    });

    globalThis.window.__taktNativeMediaCmd?.('seek:45500');
    expect(onSeekTo).toHaveBeenCalledWith(45.5);
    cleanup();
  });
});
