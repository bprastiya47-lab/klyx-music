import { describe, expect, it } from 'vitest';
import {
  buildPseudoWaveform,
  clampClipWindow,
  computeLockscreenTimeline,
  extractClipLyrics,
  formatClipTime,
  getActiveClipLyricIndex,
  getLyricPreviewAt,
} from '../studioVideoEngine';

const synced = [
  { time: 10, text: 'satu' },
  { time: 72, text: 'reff pertama' },
  { time: 80, text: 'reff kedua' },
  { time: 150, text: 'akhir' },
];

describe('studio clip trimmer helpers', () => {
  it('clamps the clip window inside the song', () => {
    expect(clampClipWindow(200, 30, 214)).toEqual({ startSec: 184, endSec: 214 });
    expect(clampClipWindow(-5, 15, 214)).toEqual({ startSec: 0, endSec: 15 });
    expect(formatClipTime(72)).toBe('01:12');
  });

  it('extracts real synced lyrics within startSec -> endSec relative to start', () => {
    const lines = extractClipLyrics(synced, 72, 87);
    expect(lines.map((l) => l.text)).toEqual(['reff pertama', 'reff kedua']);
    expect(lines[1].t).toBeCloseTo(8, 5);
    const carried = extractClipLyrics(synced, 75, 90);
    expect(carried[0].text).toBe('reff pertama');
    expect(carried[0].t).toBe(0);
    expect(getLyricPreviewAt(synced, 72)).toBe('reff pertama');
    expect(getActiveClipLyricIndex(lines, 9)).toBe(1);
  });

  it('builds a deterministic waveform and 6s / 11s lockscreen popups', () => {
    const a = buildPseudoWaveform('x', 40, synced, 200);
    expect(a).toEqual(buildPseudoWaveform('x', 40, synced, 200));
    expect(a.every((v) => v > 0 && v <= 1)).toBe(true);
    expect(computeLockscreenTimeline(6800, 4).popupIndex).toBe(0);
    const second = computeLockscreenTimeline(12000, 4);
    expect(second.showFloatingPopup).toBe(true);
    expect(second.popupIndex).toBe(1);
    expect(computeLockscreenTimeline(2000, 4).phase).toBe('lockscreen');
  });
});
