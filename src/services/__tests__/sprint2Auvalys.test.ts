import { describe, expect, it } from 'vitest';
import {
  AmbienceSynthesizer,
  generateBrownNoiseSamples,
  generateCrackleSamples,
  generatePinkNoiseSamples,
} from '../../audio/ambienceSynth';
import {
  applyFxPreset,
  AUTO_EQ_HEADPHONE_PRESETS,
  DEFAULT_DSP_PRO_STATE,
  EQ_10_BAND_FREQUENCIES,
  generateImpulseResponseSamples,
  mapTenBandToFiveBandEq,
  normalizeABLoop,
  shouldTriggerABLoop,
} from '../../player/dspPro';
import {
  buildKaraokeLinesFromLyrics,
  computeCapoFret,
  deleteTimedMoment,
  getGuitarChordDiagram,
  getTrackTimedMoments,
  romanizeLyricLine,
  saveTimedMoment,
  translateLyricLine,
  transposeChord,
} from '../lyricsAndChords';
import {
  computeSubjectCutoutAlpha,
  getStudioDimensions,
  STUDIO_TEMPLATES,
} from '../studioRenderer';

describe('Sprint 2 — Real Auvalys Features Verification', () => {
  it('10-Band EQ, AutoEQ presets, Reverb IR & A-B Loop logic work accurately', () => {
    expect(EQ_10_BAND_FREQUENCIES).toEqual([32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]);
    expect(AUTO_EQ_HEADPHONE_PRESETS.length).toBeGreaterThanOrEqual(8);
    expect(AUTO_EQ_HEADPHONE_PRESETS.every((p) => p.gains.length === 10)).toBe(true);

    const mapped5 = mapTenBandToFiveBandEq([4, 2, 0, -2, 2, 4, 0, 0, -2, -4]);
    expect(mapped5).toEqual([3, -1, 3, 0, -3]);

    const slowed = applyFxPreset(DEFAULT_DSP_PRO_STATE, 'slowed-reverb');
    expect(slowed.playbackRate).toBe(0.85);
    expect(slowed.reverbMix).toBeGreaterThan(40);

    const nightcore = applyFxPreset(DEFAULT_DSP_PRO_STATE, 'nightcore');
    expect(nightcore.playbackRate).toBe(1.22);

    const lofi = applyFxPreset(DEFAULT_DSP_PRO_STATE, 'lofi-radio');
    expect(lofi.lofiRadioEnabled).toBe(true);

    const irHall = generateImpulseResponseSamples(44100, 'hall');
    const irStudio = generateImpulseResponseSamples(44100, 'studio');
    expect(irHall.length).toBeGreaterThan(irStudio.length);
    expect(irHall.left.length).toBe(irHall.length);
    expect(irHall.right.length).toBe(irHall.length);

    const loop = normalizeABLoop(30, 60, 200);
    expect(loop.enabled).toBe(true);
    expect(shouldTriggerABLoop(45, loop)).toBe(false);
    expect(shouldTriggerABLoop(59.95, loop)).toBe(true);
    expect(shouldTriggerABLoop(60.5, loop)).toBe(true);
  });

  it('ambienceSynth generates realistic noise buffers and manages channel volumes cleanly', () => {
    const pink = generatePinkNoiseSamples(2048);
    const brown = generateBrownNoiseSamples(2048);
    const crackle = generateCrackleSamples(4096);

    expect(pink.length).toBe(2048);
    expect(brown.length).toBe(2048);
    expect(pink.some((v) => Math.abs(v) > 0.01)).toBe(true);
    expect(brown.some((v) => Math.abs(v) > 0.01)).toBe(true);
    expect(crackle.length).toBe(4096);

    const synth = new AmbienceSynthesizer();
    expect(synth.getActiveCount()).toBe(0);
    synth.setChannelVolume('rain', 65);
    synth.setChannelVolume('fireplace', 40);
    expect(synth.getVolumes().rain).toBe(65);
    expect(synth.getVolumes().fireplace).toBe(40);
    expect(synth.getActiveCount()).toBe(2);

    synth.setChannelVolume('rain', 0);
    expect(synth.getActiveCount()).toBe(1);

    synth.stopAll();
    expect(synth.getActiveCount()).toBe(0);
  });

  it('lyricsAndChords supports karaoke interpolation, transpose, SVG chord diagrams, romanization, translation & timed moments', () => {
    const lines = buildKaraokeLinesFromLyrics(
      {
        synced: [
          { time: 10, text: 'Hold my hand tonight' },
          { time: 14, text: 'Under the stars' },
        ],
        plain: null,
      },
      180,
      'seed-1'
    );
    expect(lines.length).toBe(2);
    expect(lines[0].words.length).toBe(4);
    expect(lines[0].chords?.length).toBeGreaterThan(0);

    expect(transposeChord('C', 3)).toBe('D#');
    expect(transposeChord('F#m', -2)).toBe('Em');
    expect(computeCapoFret(-2)).toBe(2);

    const fDiag = getGuitarChordDiagram('F');
    expect(fDiag.frets).toEqual([1, 3, 3, 2, 1, 1]);
    expect(fDiag.barre?.fret).toBe(1);

    const b7Diag = getGuitarChordDiagram('B7');
    expect(b7Diag.frets.length).toBe(6);
    expect(getGuitarChordDiagram('Bm').baseFret).toBe(2);
    expect(getGuitarChordDiagram('C#m').baseFret).toBe(4);

    // Romanization (Japanese, Korean, Arabic, Latin)
    expect(romanizeLyricLine('さくら')).toBe('sakura');
    expect(romanizeLyricLine('사랑')).toBe('sarang');
    expect(romanizeLyricLine('سلام')).toBe('slam');
    expect(romanizeLyricLine('Hello world')).toBeNull();

    // Translation
    const idTr = translateLyricLine('I love night stars', 'id');
    expect(idTr.toLowerCase()).toContain('cinta');
    expect(idTr.toLowerCase()).toContain('bintang');

    // Timed moments CRUD
    const saved = saveTimedMoment({
      trackId: 'track-sprint2',
      title: 'Test Track',
      artist: 'Test Artist',
      positionSec: 42,
      note: 'Bridge terbaik',
    });
    expect(getTrackTimedMoments('track-sprint2').some((m) => m.id === saved.id)).toBe(true);
    deleteTimedMoment(saved.id);
    expect(getTrackTimedMoments('track-sprint2').some((m) => m.id === saved.id)).toBe(false);
  });

  it('studioRenderer exposes 5 premium templates and real 3-layer foreground subject cutout segmentation', () => {
    expect(STUDIO_TEMPLATES.length).toBe(5);
    expect(STUDIO_TEMPLATES.map((t) => t.id)).toEqual([
      'warm-charcoal',
      'spotify-editorial',
      'vinyl-glass',
      'neon-lime',
      'polaroid-story',
    ]);
    expect(getStudioDimensions('9:16')).toEqual({ width: 1080, height: 1920 });
    expect(getStudioDimensions('1:1')).toEqual({ width: 1080, height: 1080 });

    // Create a synthetic 40x40 portrait image: uniform dark background (10,10,10) with bright subject in center (230,210,190)
    const w = 40;
    const h = 40;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const isSubject = x >= 14 && x <= 26 && y >= 14 && y <= 30;
        rgba[i] = isSubject ? 230 : 10;
        rgba[i + 1] = isSubject ? 210 : 10;
        rgba[i + 2] = isSubject ? 190 : 10;
        rgba[i + 3] = 255;
      }
    }

    const mask = computeSubjectCutoutAlpha(rgba, w, h, 50);
    const cornerAlpha = mask[0]; // top-left background
    const centerAlpha = mask[22 * w + 20]; // center subject
    expect(cornerAlpha).toBe(0);
    expect(centerAlpha).toBeGreaterThan(200);
  });
});
