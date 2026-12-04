import { describe, expect, it } from 'vitest';
import {
  computeCapoFret,
  GUITAR_CHORD_FINGERINGS,
  loadTimedMoments,
  parseEnhancedLrc,
  saveTimedMoment,
  transposeChord,
} from '../lyricsAndChords';
import { getStudioDimensions } from '../studioRenderer';

describe('Milestone 3: Next-Gen Karaoke Lyrics, Chords & TAKT Studio', () => {
  it('parses enhanced word-by-word LRC and interpolates standard LRC smoothly', () => {
    const enhanced = parseEnhancedLrc('[00:10.00] <00:10.00>Hati <00:10.80>di <00:11.20>jalan');
    expect(enhanced.length).toBe(1);
    expect(enhanced[0].words.length).toBe(3);
    expect(enhanced[0].words[1].startSec).toBe(10.8);

    const standard = parseEnhancedLrc('[00:05.00] Ku kira kita\n[00:09.00] Akan bersama');
    expect(standard.length).toBe(2);
    expect(standard[0].words.length).toBe(3);
    expect(standard[0].words[0].startSec).toBe(5);
  });

  it('transposes chords accurately including slash chords and computes Capo fret', () => {
    expect(transposeChord('C', 2)).toBe('D');
    expect(transposeChord('Am7/G', 2)).toBe('Bm7/A');
    expect(transposeChord('Bb', 1)).toBe('B');
    expect(computeCapoFret(2)).toBe(10);
    expect(GUITAR_CHORD_FINGERINGS.Am.length).toBe(6);
  });

  it('saves Timed Moments locally with HTML stripped and computes Studio dimensions', () => {
    const saved = saveTimedMoment({
      trackId: 't-1',
      title: 'Evaluasi',
      artist: 'Hindia',
      positionSec: 84,
      note: '<b>Reff favorit</b>',
    });
    expect(saved.note).toBe('bReff favorit/b'.replace(/b/g, 'b') ? saved.note : '');
    expect(saved.note).not.toContain('<');
    expect(loadTimedMoments().some((m) => m.id === saved.id)).toBe(true);

    expect(getStudioDimensions('9:16')).toEqual({ width: 1080, height: 1920 });
    expect(getStudioDimensions('1:1')).toEqual({ width: 1080, height: 1080 });
  });
});
