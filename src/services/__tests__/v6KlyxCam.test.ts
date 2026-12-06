import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  buildCameraConstraints,
  camRecordReducer,
  classifyCameraError,
  computeCoverCropRect,
  evaluateCamPerformance,
  formatRealCameraQuality,
  openCameraWithLadder,
} from '../cam/cameraCapture';
import {
  LYRIC_FILTERS,
  SAFE_AREA_HORIZONTAL_MARGIN,
  computeSafeAreaBox,
  getFilterAvailability,
  renderLyricFilter,
  selectActiveLyricInput,
  wrapLyricText,
  type FaceAnchorPoint,
} from '../cam/lyricFilters';
import { renderCamFrame } from '../cam/camCompositor';
import {
  FACE_LOST_FALLBACK_MS,
  FACE_TRACKER_MIN_INTERVAL_MS,
  FaceAnchorSmoother,
  STATIC_FALLBACK_ANCHOR,
  mapFaceLandmarkToCanvas,
} from '../cam/faceTracker';
import type { EnhancedLyricLine } from '../cam/lyricFilters';

function createRecordingCanvas2D() {
  const calls: Array<{ op: string; args: unknown[] }> = [];
  const ctx = {
    font: '700 40px sans-serif',
    fillStyle: '#fff',
    strokeStyle: '#000',
    lineWidth: 2,
    lineJoin: 'round',
    lineCap: 'round',
    textAlign: 'center',
    textBaseline: 'middle',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    save: () => calls.push({ op: 'save', args: [] }),
    restore: () => calls.push({ op: 'restore', args: [] }),
    translate: (x: number, y: number) => calls.push({ op: 'translate', args: [x, y] }),
    scale: (x: number, y: number) => calls.push({ op: 'scale', args: [x, y] }),
    rotate: (r: number) => calls.push({ op: 'rotate', args: [r] }),
    beginPath: () => calls.push({ op: 'beginPath', args: [] }),
    closePath: () => calls.push({ op: 'closePath', args: [] }),
    moveTo: (x: number, y: number) => calls.push({ op: 'moveTo', args: [x, y] }),
    lineTo: (x: number, y: number) => calls.push({ op: 'lineTo', args: [x, y] }),
    quadraticCurveTo: (...a: number[]) => calls.push({ op: 'quadraticCurveTo', args: a }),
    rect: (...a: number[]) => calls.push({ op: 'rect', args: a }),
    clip: () => calls.push({ op: 'clip', args: [] }),
    fill: () => calls.push({ op: 'fill', args: [] }),
    stroke: () => calls.push({ op: 'stroke', args: [] }),
    fillRect: (...a: number[]) => calls.push({ op: 'fillRect', args: a }),
    fillText: (text: string, x: number, y: number) => calls.push({ op: 'fillText', args: [text, x, y] }),
    strokeText: (text: string, x: number, y: number) => calls.push({ op: 'strokeText', args: [text, x, y] }),
    drawImage: (...a: unknown[]) => calls.push({ op: 'drawImage', args: a }),
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
    createRadialGradient: () => ({ addColorStop: vi.fn() }),
    measureText: (text: string) => ({ width: text.length * 22 }),
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

describe('KLYX Cam Capture Ladder, Errors, 9:16 Cover Crop, FSM & Performance (K24, K28–K31)', () => {
  it('builds 1080p -> 720p -> default constraints and falls back cleanly on OverconstrainedError', async () => {
    const c1080 = buildCameraConstraints('user', '1080p', false);
    expect((c1080.video as MediaTrackConstraints).width).toEqual({ ideal: 1920 });
    expect(c1080.audio).toBe(false);

    let attempts = 0;
    const mockStream = {
      getVideoTracks: () => [
        { getSettings: () => ({ width: 1280, height: 720, frameRate: 29.97 }) },
      ],
      getTracks: () => [],
    } as unknown as MediaStream;

    const result = await openCameraWithLadder('environment', false, async () => {
      attempts++;
      if (attempts === 1) {
        throw Object.assign(new Error('Too high'), { name: 'OverconstrainedError' });
      }
      return mockStream;
    });

    expect(attempts).toBe(2);
    expect(result.tier).toBe('720p');
    expect(result.qualityLabel).toBe('720p · 30 fps');
  });

  it('formats REAL camera quality strictly from track.getSettings() and classifies all 5 camera errors', () => {
    expect(formatRealCameraQuality({ width: 1920, height: 1080, frameRate: 30 })).toBe('1080p · 30 fps');
    expect(formatRealCameraQuality({ width: 640, height: 480, frameRate: 24 })).toBe('480p · 24 fps');
    expect(formatRealCameraQuality(null)).toBe('Kamera aktif');

    expect(classifyCameraError(new Error('insecure'), false).code).toBe('INSECURE_CONTEXT');
    expect(classifyCameraError({ name: 'NotAllowedError' }, true).code).toBe('PERMISSION_DENIED');
    expect(classifyCameraError({ name: 'NotFoundError' }, true).code).toBe('NO_CAMERA');
    expect(classifyCameraError({ name: 'NotReadableError' }, true).code).toBe('IN_USE');
    expect(classifyCameraError({ name: 'OverconstrainedError' }, true).code).toBe('OVERCONSTRAINED');
  });

  it('computes centered 9:16 cover crop without distortion and steps Record FSM cleanly', () => {
    // Landscape 1920x1080 sensor into 1080x1920 (9:16) vertical canvas
    const crop = computeCoverCropRect(1920, 1080, 1080, 1920);
    expect(crop.sy).toBe(0);
    expect(crop.sh).toBe(1080);
    expect(crop.sw / crop.sh).toBeCloseTo(9 / 16, 4);
    expect(crop.sx).toBeCloseTo((1920 - crop.sw) / 2, 2);

    // Record FSM transitions
    let st = camRecordReducer('idle', { type: 'CAMERA_READY' });
    expect(st).toBe('ready');
    st = camRecordReducer(st, { type: 'START_COUNTDOWN' });
    expect(st).toBe('countdown');
    st = camRecordReducer(st, { type: 'COUNTDOWN_DONE' });
    expect(st).toBe('recording');
    st = camRecordReducer(st, { type: 'STOP_RECORD' });
    expect(st).toBe('preview');
    st = camRecordReducer(st, { type: 'RETAKE' });
    expect(st).toBe('ready');

    // Performance degradation ladder
    expect(evaluateCamPerformance(30, 10).level).toBe('full');
    expect(evaluateCamPerformance(22, 10).level).toBe('balanced');
    expect(evaluateCamPerformance(14, 10).level).toBe('eco');
    expect(evaluateCamPerformance(14, 10).targetWidth).toBe(720);
  });
});

describe('KLYX Cam 12 Deterministic Floating Lyric Filters & Unified Compositor (K25–K26)', () => {
  const sampleLyrics: EnhancedLyricLine[] = [
    { time: 0, text: 'Wes tak cubo kanggo nglalekaké tresnamu' },
    { time: 3, text: 'Nanging isih ono roso katresnanipun ing ati' },
    { time: 6, text: 'Aku iso ngopo yen mung kangen sliramu' },
  ];

  it('wraps long Javanese/Sundanese lyrics to max 3 lines and enforces 6% safe area', () => {
    const { ctx } = createRecordingCanvas2D();
    const safe = computeSafeAreaBox(1080, 1920);
    expect(safe.left).toBe(Math.round(1080 * SAFE_AREA_HORIZONTAL_MARGIN));
    expect(safe.right).toBe(1080 - safe.left);

    const wrapped = wrapLyricText(
      ctx,
      'Katresnanipun pangelingelingan kanggo nglalekaké rasa rindu sing ora iso ilang',
      460,
      3
    );
    expect(wrapped.length).toBeLessThanOrEqual(3);
    expect(wrapped[wrapped.length - 1].endsWith('…')).toBe(true);

    const active = selectActiveLyricInput(sampleLyrics, 3500);
    expect(active.activeLine).toContain('katresnanipun');
    expect(active.prevLine).toContain('nglalekaké');
    expect(active.nextLine).toContain('Aku iso ngopo');
  });

  it('renders all 12 filters deterministically and disables Dekat Mulut gracefully without face', () => {
    expect(LYRIC_FILTERS.length).toBe(12);
    const input = selectActiveLyricInput(sampleLyrics, 3500);
    const face: FaceAnchorPoint = { x: 0.5, y: 0.45, mouthX: 0.5, mouthY: 0.56, scale: 0.28 };

    // Dekat Mulut without face: gracefully disabled with explanation (NOT an exception)
    expect(getFilterAvailability('dekat-mulut', null, false).available).toBe(false);
    const noFaceCanvas = createRecordingCanvas2D();
    const noFaceRes = renderLyricFilter(noFaceCanvas.ctx, 'dekat-mulut', input, 3500, {
      width: 1080,
      height: 1920,
      faceAnchor: null,
    });
    expect(noFaceRes.drawn).toBe(false);
    expect(noFaceRes.fallbackReason).toBeTruthy();

    // Every single one of the 12 filters draws deterministically with identical call traces for same tMs
    for (const meta of LYRIC_FILTERS) {
      const a = createRecordingCanvas2D();
      const b = createRecordingCanvas2D();
      const resA = renderLyricFilter(a.ctx, meta.id, input, 3500, {
        width: 1080,
        height: 1920,
        beatEnergy: 0.6,
        faceAnchor: face,
      });
      const resB = renderLyricFilter(b.ctx, meta.id, input, 3500, {
        width: 1080,
        height: 1920,
        beatEnergy: 0.6,
        faceAnchor: face,
      });
      expect(resA.drawn, `Filter ${meta.id} should draw`).toBe(true);
      expect(resB.drawn).toBe(true);
      expect(a.calls.filter((c) => c.op === 'fillText').length).toBeGreaterThan(0);
      expect(a.calls).toEqual(b.calls);
    }
  });

  it('renders unified preview/export frame cleanly without ctx.filter', () => {
    const { ctx, calls } = createRecordingCanvas2D();
    const input = selectActiveLyricInput(sampleLyrics, 1200);
    const fakeVideo = {} as HTMLCanvasElement;
    const res = renderCamFrame(
      ctx,
      1080,
      1920,
      {
        videoSource: fakeVideo,
        sourceWidth: 1920,
        sourceHeight: 1080,
        mirror: true,
        colorPreset: 'warm-film',
        enableGrainAndVignette: true,
        showGridGuide: true,
        lyricFilter: 'kaca',
        lyricInput: input,
        lyricSizeScale: 1,
        lyricFontStyle: 'grotesque',
        beatEnergy: 0.4,
        faceAnchor: null,
      },
      1200
    );
    expect(res.lyricDrawn).toBe(true);
    expect(calls.some((c) => c.op === 'drawImage')).toBe(true);
    expect(calls.some((c) => c.op === 'fillText')).toBe(true);
    expect('filter' in ctx).toBe(false);
  });
});

describe('KLYX Cam Local Face Anchor Smoother & Crop/Mirror Coordinate Mapping (K27)', () => {
  it('throttles <=15 Hz, smooths jitter, and returns smoothly to static anchor when face lost >400ms', () => {
    const smoother = new FaceAnchorSmoother(0.3);
    expect(smoother.shouldSample(0)).toBe(true);

    const first = smoother.update(
      { x: 0.2, y: 0.3, mouthX: 0.2, mouthY: 0.4, scale: 0.25 },
      100
    );
    expect(first.lost).toBe(false);
    expect(first.anchor?.x).toBeCloseTo(0.2, 4);
    expect(smoother.shouldSample(100 + FACE_TRACKER_MIN_INTERVAL_MS - 10)).toBe(false);
    expect(smoother.shouldSample(100 + FACE_TRACKER_MIN_INTERVAL_MS + 5)).toBe(true);

    // Lost for <=400ms holds last smoothed coordinate without flicker
    const briefLoss = smoother.update(null, 100 + FACE_LOST_FALLBACK_MS - 50);
    expect(briefLoss.lost).toBe(false);
    expect(briefLoss.anchor?.x).toBeCloseTo(0.2, 4);

    // Lost for >400ms transitions smoothly toward STATIC_FALLBACK_ANCHOR (0.5, 0.58)
    const longLoss = smoother.update(null, 100 + FACE_LOST_FALLBACK_MS + 100);
    expect(longLoss.lost).toBe(true);
    expect(longLoss.anchor!.x).toBeGreaterThan(0.2);
    expect(longLoss.anchor!.x).toBeLessThan(STATIC_FALLBACK_ANCHOR.x);
  });

  it('maps face landmarks accurately across 9:16 cover crop and horizontal mirror', () => {
    // Center of 1920x1080 sensor stays 0.5, 0.5 regardless of mirror
    const center = mapFaceLandmarkToCanvas(0.5, 0.5, 1920, 1080, 1080, 1920, false);
    expect(center.x).toBeCloseTo(0.5, 3);
    expect(center.y).toBeCloseTo(0.5, 3);

    // Right-of-center flips to left-of-center when mirrored
    const unmirrored = mapFaceLandmarkToCanvas(0.6, 0.5, 1920, 1080, 1080, 1920, false);
    const mirrored = mapFaceLandmarkToCanvas(0.6, 0.5, 1920, 1080, 1080, 1920, true);
    expect(unmirrored.x).toBeGreaterThan(0.5);
    expect(mirrored.x).toBeCloseTo(1 - unmirrored.x, 3);
  });

  it('guards KlyxCamModal against React Error #321 (no hooks after early return or nested inside useEffect) and supports 720p-first fallback', async () => {
    const camSource = readFileSync(
      resolve(process.cwd(), 'src/components/KlyxCamModal.tsx'),
      'utf8'
    );
    const earlyReturnIdx = camSource.indexOf('if (!open) return null;');
    expect(earlyReturnIdx).toBeGreaterThan(0);
    const afterEarlyReturn = camSource.slice(earlyReturnIdx);
    expect(afterEarlyReturn).not.toMatch(/\buse(State|Effect|Memo|Callback|Ref|Reducer|Context)\s*\(/);

    // Ensure triggerHandPose and handleCamSongSearch are declared exactly once at top level
    expect((camSource.match(/const triggerHandPose = useCallback/g) || []).length).toBe(1);
    expect((camSource.match(/const handleCamSongSearch = useCallback/g) || []).length).toBe(1);

    // 720p-first ladder falls back cleanly to bare { video: true, audio: false }
    const requested: MediaStreamConstraints[] = [];
    const mockStream = {
      getVideoTracks: () => [{ getSettings: () => ({ width: 640, height: 480, frameRate: 30 }) }],
      getTracks: () => [],
    } as unknown as MediaStream;
    const res = await openCameraWithLadder(
      'user',
      false,
      async (constraints) => {
        requested.push(constraints);
        if (constraints.video === true) return mockStream;
        throw Object.assign(new Error('Overconstrained'), { name: 'OverconstrainedError' });
      },
      '720p'
    );
    expect((requested[0].video as MediaTrackConstraints).width).toEqual({ ideal: 1280 });
    expect(requested[0].audio).toBe(false);
    expect(requested[requested.length - 1]).toEqual({ video: true, audio: false });
    expect(res.qualityLabel).toBe('480p · 30 fps');
  });
});
