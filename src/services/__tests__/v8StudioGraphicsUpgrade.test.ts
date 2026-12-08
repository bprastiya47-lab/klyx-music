import { describe, expect, it, vi } from 'vitest';
import {
  applyFineSyncOffset,
  autoSyncPastedLyricsWithRmsOnsets,
  detectRmsVocalOnsets,
} from '../lyrics/aligner';
import {
  computeLockscreenSafeArea,
  computeLockscreenTimeline,
  disposeStudioResources,
  distributeFallbackLyrics,
  getVideoExportCanvasDimensions,
  getVideoSharpPreviewDimensions,
  MOTION_LYRIC_STYLES,
  renderMotionLyricLine,
  renderReelsVideoFrame,
  tokenizeLyricsToCodeLines,
} from '../studioVideoEngine';
import {
  computeStudioPosterSafeLayout,
  getStudioExportDimensions,
  getStudioSharpPreviewDimensions,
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

  it('3. Poster 3D & Video Engine render crisp HD preview (720x1280 / 1080x1080 / 1280x720) & full export (1080x1920 / 1440x1440 / 1920x1080) with high imageSmoothingQuality', () => {
    const ctx = makeMock2dContext();
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ctx),
    } as unknown as HTMLCanvasElement;

    const aspectCases = [
      { aspect: '9:16' as const, preview: { width: 720, height: 1280 }, exportDims: { width: 1080, height: 1920 } },
      { aspect: '1:1' as const, preview: { width: 1080, height: 1080 }, exportDims: { width: 1440, height: 1440 } },
      { aspect: '16:9' as const, preview: { width: 1280, height: 720 }, exportDims: { width: 1920, height: 1080 } },
    ];

    for (const tc of aspectCases) {
      expect(getStudioSharpPreviewDimensions(tc.aspect, 360, 640, 2)).toEqual(tc.preview);
      expect(getVideoSharpPreviewDimensions(tc.aspect, 360, 640, 2)).toEqual(tc.preview);
      expect(getStudioExportDimensions(tc.aspect)).toEqual(tc.exportDims);
      expect(getVideoExportCanvasDimensions(tc.aspect)).toEqual(tc.exportDims);

      // Poster sharp preview
      renderStudioPosterToCanvas(
        fakeCanvas,
        {
          aspect: tc.aspect,
          trackTitle: 'Neon Vortex',
          artist: 'KLYX Artist',
          lyricLines: ['Langit ungu bersinar'],
          layoutPreset: 'hero-center',
          cardFormat: 'polaroid',
          previewMode: true,
          isExporting: false,
          dpr: 2,
          ultraHdVortex: true,
        },
        1200
      );
      expect({ width: fakeCanvas.width, height: fakeCanvas.height }).toEqual(tc.preview);
      expect(ctx.imageSmoothingEnabled).toBe(true);
      expect(ctx.imageSmoothingQuality).toBe('high');

      // Poster full export
      renderStudioPosterToCanvas(
        fakeCanvas,
        {
          aspect: tc.aspect,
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
      expect({ width: fakeCanvas.width, height: fakeCanvas.height }).toEqual(tc.exportDims);
      expect(ctx.imageSmoothingEnabled).toBe(true);
      expect(ctx.imageSmoothingQuality).toBe('high');

      // Reels Video sharp preview & full export
      renderReelsVideoFrame(
        fakeCanvas,
        {
          template: 'lockscreen-lyrics',
          aspect: tc.aspect,
          trackTitle: 'Neon Vortex',
          artist: 'KLYX Artist',
          lyricLines: ['Baris satu', 'Baris dua', 'Baris tiga'],
          previewMode: true,
          isExporting: false,
          dpr: 2,
        },
        4500
      );
      expect({ width: fakeCanvas.width, height: fakeCanvas.height }).toEqual(tc.preview);
      expect(ctx.imageSmoothingEnabled).toBe(true);
      expect(ctx.imageSmoothingQuality).toBe('high');

      renderReelsVideoFrame(
        fakeCanvas,
        {
          template: 'multi-scene-reels',
          aspect: tc.aspect,
          trackTitle: 'Neon Vortex',
          artist: 'KLYX Artist',
          lyricLines: ['Baris satu', 'Baris dua'],
          previewMode: false,
          isExporting: true,
        },
        2000
      );
      expect({ width: fakeCanvas.width, height: fakeCanvas.height }).toEqual(tc.exportDims);
      expect(ctx.imageSmoothingEnabled).toBe(true);
      expect(ctx.imageSmoothingQuality).toBe('high');
    }

    disposeStudioResources({ canvas: fakeCanvas });
    expect(fakeCanvas.width).toBe(0);
    expect(fakeCanvas.height).toBe(0);
  });

  it('3b. Responsive Aspect Layout Engine prevents Polaroid/Lyric & Lockscreen collisions and eliminates dummy Mandarin/placeholder text', () => {
    // 1. Polaroid + Lyrics in 1:1 & 16:9 must split left/right without overlapping
    for (const aspect of ['1:1', '16:9'] as const) {
      const layout = computeStudioPosterSafeLayout(aspect, 'polaroid', 'hero-center', true);
      expect(layout.mode).toBe('split-horizontal');
      expect(layout.cardZone.right).toBeLessThan(layout.lyricZone.left);
      if (aspect === '16:9') {
        expect(layout.footerSafeBottomRatio).toBeGreaterThanOrEqual(0.14);
        expect(layout.lyricZone.bottom).toBeLessThanOrEqual(1 - 0.14);
      }
    }

    // 2. Polaroid + Lyrics in 9:16 must stack cleanly (lyrics above card)
    const verticalLayout = computeStudioPosterSafeLayout('9:16', 'polaroid', 'hero-center', true);
    expect(verticalLayout.mode).toBe('stacked-vertical');
    expect(verticalLayout.lyricZone.bottom).toBeLessThan(verticalLayout.cardZone.top);

    // 3. Lockscreen safe areas across 9:16, 1:1, 16:9 guarantee zero vertical collisions
    const lock916 = computeLockscreenSafeArea(1080, 1920);
    expect(lock916.clockY).toBeLessThan(lock916.cardY);
    expect(lock916.cardY + lock916.cardH).toBeLessThan(lock916.notifHeaderY);
    expect(lock916.playerBottomY).toBeLessThan(lock916.lyricTopY);
    expect(lock916.visibleLyricLines).toBe(3);

    const lock11 = computeLockscreenSafeArea(1080, 1080);
    expect(lock11.clockY).toBeLessThan(lock11.cardY);
    expect(lock11.cardY + lock11.cardH).toBeLessThan(lock11.notifHeaderY);
    expect(lock11.playerBottomY).toBeLessThan(lock11.lyricTopY);
    expect(lock11.visibleLyricLines).toBe(3);

    const lock169 = computeLockscreenSafeArea(1920, 1080);
    expect(lock169.footerSafeBottomPx / 1080).toBeGreaterThanOrEqual(0.14);
    expect(lock169.lyricBottomY).toBeLessThanOrEqual(1080 * (1 - 0.14));
    expect(lock169.visibleLyricLines).toBe(3);

    // 4. Fallback lyrics when empty use real active track title/artist — never dummy Mandarin or generic placeholder
    const fallback = distributeFallbackLyrics([], 15, 'Hati-Hati di Jalan', 'Tulus');
    const joined = fallback.map((l) => l.text).join(' ');
    expect(joined).toContain('Hati-Hati di Jalan');
    expect(joined).toContain('Tulus');
    expect(joined).not.toMatch(/I WILL BE FINE|虽然|Dengarkan musik tanpa batas/i);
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
