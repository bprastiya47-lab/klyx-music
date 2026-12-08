import { describe, expect, it, vi } from 'vitest';
import {
  computeCapoFret,
  GUITAR_CHORD_FINGERINGS,
  loadTimedMoments,
  parseEnhancedLrc,
  saveTimedMoment,
  transposeChord,
} from '../lyricsAndChords';
import {
  applyCardTransformDelta,
  buildLutCanvasFilter,
  clampCardTransform,
  computeSmartSnap,
  computeSubjectCutoutAlpha,
  formatCameraDate,
  getDefaultCardTransforms,
  getStudioDimensions,
  hitTestStudioCard,
  renderStudioPosterToCanvas,
  STUDIO_CARD_FORMATS,
  STUDIO_FILM_LUTS,
  STUDIO_LAYOUT_PRESETS,
  type StudioCardFormat,
} from '../studioRenderer';

function createMockCanvasContext() {
  const calls: string[] = [];
  const grad = { addColorStop: vi.fn() };
  const ctx = {
    filter: 'none',
    fillStyle: '#000',
    strokeStyle: '#fff',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetY: 0,
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    imageSmoothingEnabled: true,
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    arcTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    clip: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    strokeRect: vi.fn(),
    setLineDash: vi.fn(),
    fillRect: vi.fn(() => calls.push('fillRect')),
    fillText: vi.fn((txt: string) => calls.push(`text:${txt}`)),
    drawImage: vi.fn(() => calls.push('drawImage')),
    measureText: vi.fn((txt: string) => ({ width: txt.length * 14 })),
    createLinearGradient: vi.fn(() => grad),
    createRadialGradient: vi.fn(() => grad),
  };
  return { ctx, calls };
}

describe('Milestone 3: Next-Gen Karaoke Lyrics, Chords & TAKT Studio Pro Max v5.3', () => {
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
    expect(saved.note).toBe('bReff favorit/b');
    expect(saved.note).not.toContain('<');
    expect(loadTimedMoments().some((m) => m.id === saved.id)).toBe(true);

    expect(getStudioDimensions('9:16')).toEqual({ width: 1080, height: 1920 });
    expect(getStudioDimensions('1:1')).toEqual({ width: 1080, height: 1080 });
  });

  it('exposes 6 original TAKT card formats, 5 layout presets, 6 film LUTs, and smart snap guides', () => {
    expect(STUDIO_CARD_FORMATS.map((f) => f.id)).toEqual([
      'glass',
      'cd',
      'polaroid',
      'vinyl',
      'cassette',
      'ticket',
    ]);
    expect(STUDIO_LAYOUT_PRESETS.map((p) => p.id)).toEqual([
      'four-corners-3d',
      'diagonal-cascade',
      'hero-center',
      'twin-split',
      'top5-stack',
    ]);
    expect(STUDIO_FILM_LUTS.map((l) => l.id)).toEqual([
      'original',
      'noir-bw',
      'warm-film',
      'matte-editorial',
      'midnight-cool',
      'faded-vintage',
    ]);

    expect(buildLutCanvasFilter('original', 0)).toBe('none');
    expect(buildLutCanvasFilter('noir-bw', 50)).toContain('grayscale(1)');
    expect(buildLutCanvasFilter('noir-bw', 50)).toContain('blur(16px)');
    expect(formatCameraDate(new Date(2026, 11, 4))).toBe('04 · 12 · 26');

    const snapped = computeSmartSnap(0.51, 0.49);
    expect(snapped.x).toBe(0.5);
    expect(snapped.y).toBe(0.5);
    expect(snapped.verticalLines).toEqual([0.5]);
    expect(snapped.horizontalLines).toEqual([0.5]);
  });

  it('generates layout presets and enforces drag/tilt/scale bounds + card hit-testing', () => {
    const corners = getDefaultCardTransforms('four-corners-3d', '9:16', 4);
    expect(corners.length).toBe(4);
    expect(getDefaultCardTransforms('diagonal-cascade', '9:16', 3).length).toBe(3);
    expect(getDefaultCardTransforms('twin-split', '1:1', 2).length).toBe(2);
    expect(getDefaultCardTransforms('hero-center', '9:16', 1).length).toBe(1);
    expect(getDefaultCardTransforms('top5-stack', '9:16', 5).length).toBe(1);

    const clamped = clampCardTransform({
      id: 'card-0',
      x: 1.5,
      y: -0.2,
      tiltDeg: 48,
      scale: 2.5,
    });
    expect(clamped.x).toBe(0.94);
    expect(clamped.y).toBe(0.06);
    expect(clamped.tiltDeg).toBe(25);
    expect(clamped.scale).toBe(1.35);

    const updated = applyCardTransformDelta(corners, 1, { x: 0.62, y: 0.35, tiltDeg: -12, scale: 1.1 });
    expect(updated[1].x).toBe(0.62);
    expect(updated[1].tiltDeg).toBe(-12);
    expect(updated[1].scale).toBe(1.1);

    const hitIdx = hitTestStudioCard(corners, corners[2].x, corners[2].y, 'glass', '9:16');
    expect(hitIdx).toBe(2);
    expect(hitTestStudioCard(corners, 0.5, 0.5, 'glass', '9:16')).toBe(-1);
  });

  it('supports foreground cutout segmentation with Refine Mask Brush add/erase and 3-layer compositing', () => {
    const w = 40;
    const h = 40;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const isSubject = x >= 14 && x <= 26 && y >= 14 && y <= 30;
        rgba[i] = isSubject ? 235 : 12;
        rgba[i + 1] = isSubject ? 215 : 12;
        rgba[i + 2] = isSubject ? 195 : 12;
        rgba[i + 3] = 255;
      }
    }

    const baseMask = computeSubjectCutoutAlpha(rgba, w, h, 50, 50);
    expect(baseMask[0]).toBeLessThan(60);
    expect(baseMask[22 * w + 20]).toBeGreaterThan(180);

    // Refine brush: add subject at top-left corner, erase at center
    const refinedMask = computeSubjectCutoutAlpha(rgba, w, h, 50, 50, [
      { mode: 'add', x: 0.02, y: 0.02, radius: 0.12 },
      { mode: 'erase', x: 0.5, y: 0.55, radius: 0.12 },
    ]);
    expect(refinedMask[0]).toBeGreaterThan(200);
    expect(refinedMask[22 * w + 20]).toBeLessThan(40);

    // Render all 6 card formats + Magazine Masthead + Snap Guides + Layer 3 cutout on mock canvas
    const formats: StudioCardFormat[] = ['glass', 'cd', 'polaroid', 'vinyl', 'cassette', 'ticket'];
    for (const fmt of formats) {
      const { ctx, calls } = createMockCanvasContext();
      const fakeCanvas = {
        width: 0,
        height: 0,
        getContext: () => ctx,
      } as unknown as HTMLCanvasElement;
      const fakePhoto = {
        width: 1080,
        height: 1920,
        naturalWidth: 1080,
        naturalHeight: 1920,
      } as unknown as HTMLImageElement;
      const fakeCutout = { width: 270, height: 480 } as unknown as HTMLCanvasElement;

      renderStudioPosterToCanvas(
        fakeCanvas,
        {
          aspect: '9:16',
          trackTitle: 'Evaluasi',
          artist: 'Hindia',
          lyricLines: ['Bilas muka gosok gigi evaluasi'],
          tracks: [
            { id: '1', title: 'Evaluasi', artist: 'Hindia', durationSec: 194 },
            { id: '2', title: 'Secukupnya', artist: 'Hindia', durationSec: 205 },
          ],
          backgroundMedia: fakePhoto,
          externalCutoutCanvas: fakeCutout,
          enableDepthCutout: true,
          filmLut: 'noir-bw',
          cardFormat: fmt,
          layoutPreset: fmt === 'ticket' ? 'top5-stack' : 'twin-split',
          activeSnapGuides: { verticalLines: [0.5], horizontalLines: [0.5] },
          stamps: {
            showDate: true,
            dateText: '04 · 12 · 26',
            showMoodBpm: true,
            moodBpmText: 'NOIR · 118 BPM',
            showLocation: true,
            locationText: 'JAKARTA, ID',
            showStreak: true,
            streakDays: 14,
            showListenTag: true,
            showEditorialLyric: true,
            showMagazineMasthead: true,
          },
        },
        1200
      );

      expect(fakeCanvas.width).toBe(1080);
      expect(fakeCanvas.height).toBe(1920);
      // Layer 1 photo + Layer 3 cutout canvas both drawn
      expect(calls.filter((c) => c === 'drawImage').length).toBeGreaterThanOrEqual(2);
      expect(calls.some((c) => c === 'text:EDITION · VOL. 05')).toBe(true);
      expect(calls.some((c) => c === 'text:LISTEN ON ReFourX')).toBe(true);
    }
  });
});
