import { describe, expect, it } from 'vitest';
import {
  clampPlaybackPosition,
  getBestDuration,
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
