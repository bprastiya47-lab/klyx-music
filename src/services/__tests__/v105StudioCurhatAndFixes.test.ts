import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  ensureValidCanvasSize,
  isDrawableCanvasSource,
  safeDrawImage,
  STUDIO_DEFAULT_CANVAS_HEIGHT,
  STUDIO_DEFAULT_CANVAS_WIDTH,
} from '../studioCanvasGuard';
import {
  ALL_REELS_TEMPLATES,
  MOTION_LYRIC_STYLES,
  REELS_TEMPLATES,
  renderMotionLyricLine,
  renderReelsVideoFrame,
  wrapMotionLyricLines,
} from '../studioVideoEngine';
import { renderStudioPosterToCanvas } from '../studioRenderer';
import { VIRAL_EXTRA_TEMPLATES } from '../studioViralPresets';
import {
  detectCurhatInput,
  generateCurhatReply,
  type CurhatCategory,
} from '../../features/v10/voiceBot/curhatEngine';
import { parseVoiceIntent } from '../../features/v10/voiceBot/intentParser';

function createMockCanvasContext() {
  const gradient = { addColorStop: vi.fn() };
  const drawImage = vi.fn();
  const fillText = vi.fn();
  const ctx = {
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
    arc: vi.fn(),
    arcTo: vi.fn(),
    ellipse: vi.fn(),
    bezierCurveTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    roundRect: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    clearRect: vi.fn(),
    fillText,
    drawImage,
    setLineDash: vi.fn(),
    createLinearGradient: vi.fn(() => gradient),
    createRadialGradient: vi.fn(() => gradient),
    measureText: vi.fn((text: string) => ({ width: text.length * 16 })),
    getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(24 * 24 * 4) })),
    fillStyle: '#000',
    strokeStyle: '#fff',
    font: '700 24px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    lineWidth: 1,
    lineCap: 'butt',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetY: 0,
    filter: 'none',
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high',
  };
  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    drawImage,
    fillText,
  };
}

function createMockCanvas(width = 720, height = 1280) {
  const { ctx, drawImage, fillText } = createMockCanvasContext();
  const canvas = {
    width,
    height,
    getContext: vi.fn(() => ctx),
  } as unknown as HTMLCanvasElement;
  return { canvas, ctx, drawImage, fillText };
}

describe('ReFourX v10.5 — Studio Crash Guard, 14 Presets, Motion Lyrics, Curhat & Android Fix', () => {
  it('blocks zero-size canvases and unloaded images in safeDrawImage and initializes default 720x1280', () => {
    const { ctx, drawImage } = createMockCanvasContext();
    const zeroCanvas = { width: 0, height: 0 } as HTMLCanvasElement;
    const unloadedImg = { complete: true, naturalWidth: 0, naturalHeight: 0, width: 0, height: 0 } as HTMLImageElement;
    const validCanvas = { width: 320, height: 320 } as HTMLCanvasElement;

    expect(isDrawableCanvasSource(zeroCanvas)).toBe(false);
    expect(isDrawableCanvasSource(unloadedImg)).toBe(false);
    expect(isDrawableCanvasSource(validCanvas)).toBe(true);

    expect(safeDrawImage(ctx, zeroCanvas, 0, 0, 100, 100)).toBe(false);
    expect(safeDrawImage(ctx, unloadedImg, 0, 0, 100, 100)).toBe(false);
    expect(drawImage).not.toHaveBeenCalled();

    expect(safeDrawImage(ctx, validCanvas, 0, 0, 100, 100)).toBe(true);
    expect(drawImage).toHaveBeenCalledTimes(1);

    const dims = ensureValidCanvasSize(zeroCanvas, 0, -50);
    expect(dims).toEqual({
      width: STUDIO_DEFAULT_CANVAS_WIDTH,
      height: STUDIO_DEFAULT_CANVAS_HEIGHT,
    });
    expect(zeroCanvas.width).toBe(720);
    expect(zeroCanvas.height).toBe(1280);
  });

  it('registers all 14 Studio presets (3 reference + Reels + 10 viral) and renders every template without crashing', () => {
    expect(VIRAL_EXTRA_TEMPLATES.length).toBe(10);
    expect(REELS_TEMPLATES.length).toBe(4);
    expect(ALL_REELS_TEMPLATES.length).toBe(14);

    // Ensure every non-poster reels template renders cleanly on mocked 2D context
    for (const tpl of ALL_REELS_TEMPLATES) {
      if (tpl.id === 'poster-3d') continue;
      if (tpl.id === 'coding-lyrics-3d') continue; // needs document.createElement('canvas') in browser
      const { canvas } = createMockCanvas(720, 1280);
      expect(() =>
        renderReelsVideoFrame(
          canvas,
          {
            template: tpl.id,
            aspect: '9:16',
            trackTitle: 'Hati-Hati di Jalan',
            artist: 'Tulus',
            bpm: 108,
            lyricLines: [
              'Kukira kita akan bersama begitu banyak yang sama',
              'Latarmu dan latarku yang sempat melaju seirama',
            ],
            motionLyricStyle: 'karaoke-sweep',
            previewMode: true,
          },
          4500
        )
      ).not.toThrow();
    }

    // 3D Poster with default avatar, 4 tilted cards, and nameplate renders cleanly even from 0x0 canvas
    const { canvas: posterCanvas } = createMockCanvas(0, 0);
    expect(() =>
      renderStudioPosterToCanvas(
        posterCanvas,
        {
          aspect: '9:16',
          trackTitle: 'Berubah',
          artist: 'ReFourX',
          lyricLines: ['Berubah bersama waktu'],
          nameplateText: '-pann sc',
          layoutPreset: 'four-corners-3d',
          cardFormat: 'glass',
          ultraHdVortex: true,
          tracks: [
            { id: '1', title: 'Berubah', artist: 'Tenxi, Jemsii', durationSec: 205 },
            { id: '2', title: 'Kasih Aba Aba', artist: 'Naykilla, Tenxi', durationSec: 194 },
            { id: '3', title: 'Garam & Madu', artist: 'Tenxi, Naykilla', durationSec: 212 },
            { id: '4', title: 'Sial', artist: 'Mahalini', durationSec: 230 },
          ],
          previewMode: true,
        },
        1200
      )
    ).not.toThrow();
    expect(posterCanvas.width).toBeGreaterThan(0);
    expect(posterCanvas.height).toBeGreaterThan(0);
  });

  it('wraps long motion lyrics cleanly without clipping and renders all 8 motion lyric styles', () => {
    const { ctx } = createMockCanvasContext();
    const longLine =
      'Ku kira kita akan bersama begitu banyak hal yang sama sepanjang malam yang tak pernah usai';
    const layout = wrapMotionLyricLines(ctx, longLine, 360, 42, 800, 2);

    expect(layout.lines.length).toBeGreaterThanOrEqual(1);
    expect(layout.lines.length).toBeLessThanOrEqual(2);
    expect(layout.fontPx).toBeLessThanOrEqual(42);
    expect(layout.fontPx).toBeGreaterThanOrEqual(15);

    for (const style of MOTION_LYRIC_STYLES) {
      expect(() =>
        renderMotionLyricLine(ctx, {
          text: longLine,
          x: 360,
          y: 640,
          maxWidth: 360,
          fontPx: 36,
          weight: 800,
          opacity: 1,
          blurPx: 0,
          isActive: true,
          lineProgress: 0.55,
          animTimeMs: 1500,
          beatEnergy: 0.4,
          motionStyle: style.id,
          align: 'center',
          maxLines: 2,
        })
      ).not.toThrow();
    }
  });

  it('detects all 6 bilingual curhat categories 100% locally and routes via parseVoiceIntent without breaking playback commands', () => {
    const cases: { text: string; expected: CurhatCategory; lang: 'id-ID' | 'en-US' }[] = [
      { text: 'X aku baru aja diputusin pacar, sakit hati banget', expected: 'heartbreak', lang: 'id-ID' },
      { text: 'I am so heartbroken after the breakup', expected: 'heartbreak', lang: 'en-US' },
      { text: 'Aku capek banget kerjaan numpuk dan overthinking terus', expected: 'burnout', lang: 'id-ID' },
      { text: 'I feel completely burned out and overwhelmed today', expected: 'burnout', lang: 'en-US' },
      { text: 'Malam ini aku kesepian banget, nggak ada temen ngobrol', expected: 'lonely', lang: 'id-ID' },
      { text: 'I feel so lonely tonight, keep me company', expected: 'lonely', lang: 'en-US' },
      { text: 'Semangatin aku dong, aku lagi down dan takut gagal', expected: 'motivation', lang: 'id-ID' },
      { text: 'I need motivation right now, cheer me up', expected: 'motivation', lang: 'en-US' },
      { text: 'Aku lagi jatuh cinta banget nih, senyum sendiri terus', expected: 'in_love', lang: 'id-ID' },
      { text: 'I think I am falling in love with my crush', expected: 'in_love', lang: 'en-US' },
      { text: 'Halo X aku lagi gabut nih mau cerita santai', expected: 'casual_chat', lang: 'id-ID' },
      { text: 'Hey X I am bored, can we talk for a bit', expected: 'casual_chat', lang: 'en-US' },
    ];

    for (const c of cases) {
      const det = detectCurhatInput(c.text);
      expect(det.isCurhat).toBe(true);
      expect(det.category).toBe(c.expected);
      expect(det.language).toBe(c.lang);

      const reply1 = generateCurhatReply(c.text, c.lang, c.expected);
      const reply2 = generateCurhatReply(c.text, c.lang, c.expected);
      expect(reply1.replyText.length).toBeGreaterThan(20);
      expect(reply1.ttsText.length).toBeGreaterThan(20);
      expect(reply1.therapyQueries.length).toBeGreaterThanOrEqual(2);
      expect(reply1.quickChips.length).toBe(3);
      expect(reply1.replyText).not.toBe(reply2.replyText);

      const intent = parseVoiceIntent(c.text);
      expect(intent.type).toBe('curhat');
      expect(intent.curhatCategory).toBe(c.expected);
    }

    // Explicit playback & search commands must NEVER be hijacked by curhat
    expect(parseVoiceIntent('next').type).toBe('next');
    expect(parseVoiceIntent('pause').type).toBe('pause');
    expect(parseVoiceIntent('putar lagu Sial Mahalini').type).toBe('play_song');
    expect(parseVoiceIntent('blokir lagu ini').type).toBe('block');
  });

  it('fixes Android TaktPlaybackService MediaSession.Callback.super.onMediaButtonEvent compile error', () => {
    const javaSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'native/android/TaktPlaybackService.java'),
      'utf8'
    );
    expect(javaSrc).toContain(
      'return MediaSession.Callback.super.onMediaButtonEvent(session, controllerInfo, intent);'
    );
    expect(javaSrc).not.toContain(
      'return super.onMediaButtonEvent(session, controllerInfo, intent);'
    );
  });
});
