import { describe, expect, it, vi } from 'vitest';
import {
  applyFineSyncOffset,
  autoSyncPastedLyricsWithRmsOnsets,
  detectRmsVocalOnsets,
} from '../lyrics/aligner';
import {
  computeLockscreenTimeline,
  disposeStudioResources,
  MOTION_LYRIC_STYLES,
  renderMotionLyricLine,
  tokenizeLyricsToCodeLines,
} from '../studioVideoEngine';
import {
  getStudioDimensions,
  getStudioPreviewDimensions,
  renderStudioPosterToCanvas,
} from '../studioRenderer';

function makeMock2dContext() {
  const gradStub = { addColorStop: vi.fn() };
  return {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    transform: vi.fn(),
    setTransform: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    setLineDash: vi.fn(),
    strokeRect: vi.fn(),
    ellipse: vi.fn(),
    roundRect: vi.fn(),
    arc: vi.fn(),
    arcTo: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    clearRect: vi.fn(),
    fillText: vi.fn(),
    drawImage: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: text.length * 14 })),
    createLinearGradient: vi.fn(() => gradStub),
    createRadialGradient: vi.fn(() => gradStub),
    fillStyle: '#FFFFFF',
    strokeStyle: '#FFFFFF',
    lineWidth: 1,
    font: '700 24px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetY: 0,
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high',
    filter: 'none',
  } as unknown as CanvasRenderingContext2D;
}

describe('KLYX Studio Graphics & RMS Auto-Sync Upgrade', () => {
  it('1. 3D Coding converts lyrics into JS syntax (import/const/if/while/function) with 3 upcoming words, hover meaning & console log', () => {
    const coded = tokenizeLyricsToCodeLines(
      'Rindu Malam',
      'KLYX Band',
      [
        'Malam ini bintang bersinar terang',
        'Aku masih menunggu kamu pulang',
        'Jauh jarak memisahkan hati kita',
        'Tetap tenang sampai pagi tiba',
        'Kita bertemu lagi di mimpi',
      ],
      6
    );

    const rawJoined = coded.map((c) => c.rawText).join('\n');
    expect(rawJoined).toContain('import');
    expect(rawJoined).toContain('async function');
    expect(rawJoined).toContain('const ');
    expect(rawJoined).toContain('if (');
    expect(rawJoined).toContain('while (');
    expect(rawJoined).toContain('function ');
    expect(rawJoined).toContain('return ');

    const firstLyricLine = coded[2];
    expect(firstLyricLine.upcomingWords).toHaveLength(3);
    expect(firstLyricLine.hoverMeaning.length).toBeGreaterThan(4);
    expect(firstLyricLine.consoleLog).toContain('▸');
  });

  it('2. Lockscreen supports 0-2s lockscreen -> 2-4s 3D morph -> 4s+ Apple split player timeline', () => {
    const timing = { clipDurationSec: 15, lockscreenEndMs: 2000, morphDurationMs: 2000 };
    const phase1 = computeLockscreenTimeline(1200, 6, timing);
    expect(phase1.phase).toBe('lockscreen');
    expect(phase1.morphProgress).toBe(0);

    const phase2 = computeLockscreenTimeline(3000, 6, timing);
    expect(phase2.phase).toBe('morph');
    expect(phase2.morphProgress).toBeGreaterThan(0);
    expect(phase2.morphProgress).toBeLessThan(1);

    const phase3 = computeLockscreenTimeline(4500, 6, timing);
    expect(phase3.phase).toBe('split-lyrics');
    expect(phase3.morphProgress).toBe(1);
  });

  it('3. Poster 3D renders Ultra-HD radial vortex + 4 floating 3D cards at 540x960 preview and 1080x1920 export', () => {
    const ctx = makeMock2dContext();
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ctx),
    } as unknown as HTMLCanvasElement;

    renderStudioPosterToCanvas(
      fakeCanvas,
      {
        aspect: '9:16',
        trackTitle: 'Neon Vortex',
        artist: 'KLYX Artist',
        lyricLines: ['Langit ungu bersinar'],
        layoutPreset: 'four-corners-3d',
        previewMode: true,
        isExporting: false,
        ultraHdVortex: true,
      },
      1200
    );
    expect({ width: fakeCanvas.width, height: fakeCanvas.height }).toEqual(
      getStudioPreviewDimensions('9:16')
    );

    renderStudioPosterToCanvas(
      fakeCanvas,
      {
        aspect: '9:16',
        trackTitle: 'Neon Vortex',
        artist: 'KLYX Artist',
        lyricLines: ['Langit ungu bersinar'],
        layoutPreset: 'four-corners-3d',
        previewMode: false,
        isExporting: true,
        ultraHdVortex: true,
      },
      1200
    );
    expect({ width: fakeCanvas.width, height: fakeCanvas.height }).toEqual(
      getStudioDimensions('9:16')
    );

    disposeStudioResources({ canvas: fakeCanvas });
    expect(fakeCanvas.width).toBe(0);
    expect(fakeCanvas.height).toBe(0);
  });

  it('4a. Exposes all 8 Motion Lyric styles and renders each cleanly without throwing', () => {
    expect(MOTION_LYRIC_STYLES).toHaveLength(8);
    const ids = MOTION_LYRIC_STYLES.map((m) => m.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'kinetic-typewriter',
        'spring-bounce',
        'karaoke-sweep',
        'flip-3d-line',
        'neon-wave',
        'blur-focus',
        'split-word-pop',
        'glitch-beat',
      ])
    );

    const ctx = makeMock2dContext();
    for (const style of MOTION_LYRIC_STYLES) {
      renderMotionLyricLine(ctx, {
        text: 'Kita menari di bawah cahaya',
        x: 540,
        y: 600,
        maxWidth: 800,
        fontPx: 42,
        weight: 800,
        opacity: 1,
        blurPx: 0,
        isActive: true,
        lineProgress: 0.55,
        animTimeMs: 2400,
        beatEnergy: 0.65,
        motionStyle: style.id,
        align: 'center',
      });
    }
    expect((ctx.fillText as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThanOrEqual(8);
  });

  it('4b. Detects RMS vocal onsets from audio buffer and auto-syncs pasted lyrics with fine-offset slider', () => {
    const sr = 16000;
    const durSec = 10;
    const pcm = new Float32Array(sr * durSec);
    // Inject 3 clear vocal energy bursts at 1.5s, 4.5s, and 7.5s
    const burstStarts = [1.5, 4.5, 7.5];
    for (const bs of burstStarts) {
      const s0 = Math.floor(bs * sr);
      const s1 = Math.floor((bs + 0.8) * sr);
      for (let i = s0; i < s1 && i < pcm.length; i++) {
        pcm[i] = 0.65 * Math.sin((2 * Math.PI * 320 * i) / sr);
      }
    }

    const onsets = detectRmsVocalOnsets(pcm, sr, { minGapSec: 1.0 });
    expect(onsets.length).toBeGreaterThanOrEqual(3);
    expect(Math.abs(onsets[0] - 1.5)).toBeLessThan(0.35);
    expect(Math.abs(onsets[1] - 4.5)).toBeLessThan(0.35);
    expect(Math.abs(onsets[2] - 7.5)).toBeLessThan(0.35);

    const pasted = 'Baris pertama lagu\nBaris kedua lagu\nBaris ketiga lagu';
    const res = autoSyncPastedLyricsWithRmsOnsets(pasted, pcm, sr, {
      startSec: 0,
      endSec: 10,
    });
    expect(res.usedAudioEnergy).toBe(true);
    expect(res.lines).toHaveLength(3);
    expect(res.lines[0].time).toBeLessThan(res.lines[1].time);
    expect(res.lines[1].time).toBeLessThan(res.lines[2].time);

    const nudged = applyFineSyncOffset(res.lines, 500);
    expect(nudged[0].time).toBeCloseTo(res.lines[0].time + 0.5, 2);
  });
});
