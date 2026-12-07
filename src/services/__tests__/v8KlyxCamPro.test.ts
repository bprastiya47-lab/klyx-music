import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCameraConstraints,
  computeLipSyncLyricClockMs,
  computeLipSyncMuxStartSec,
  computeLipSyncWallDurationSec,
  estimateAudioOutputLatencyMs,
  LIP_SYNC_SPEEDS,
  LIVE_PHOTO_POST_MS,
  LIVE_PHOTO_PRE_MS,
  LIVE_PHOTO_TOTAL_MS,
  LivePhotoRingBuffer,
} from '../cam/cameraCapture';
import {
  estimateHeadPoseFromFace,
  FaceAnchorSmoother,
  OneEuroFilter1D,
} from '../cam/faceTracker';
import {
  AR_LYRIC_PLACEMENTS,
  computeArLyricTransform,
  LYRIC_FILTERS,
  renderLyricFilter,
  type ActiveLyricInput,
  type FaceAnchorPoint,
} from '../cam/lyricFilters';
import {
  CAM_COLOR_PRESETS,
  CAM_FRAGMENT_SHADER_SRC,
  CAM_VERTEX_SHADER_SRC,
  CamWebGLColorGrader,
  getColorPresetShaderUniforms,
  renderCamFrame,
  type CamColorPresetId,
} from '../cam/camCompositor';

function createMock2DCtx() {
  const calls: string[] = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'round',
    font: '',
    textAlign: 'center',
    textBaseline: 'middle',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    save: vi.fn(() => calls.push('save')),
    restore: vi.fn(() => calls.push('restore')),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    transform: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    drawImage: vi.fn(),
    fillText: vi.fn(),
    strokeText: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: text.length * 16 })),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, raw: ctx };
}

function createMockWebGLContext() {
  const loseContext = vi.fn();
  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88e4,
    FLOAT: 0x1406,
    TEXTURE_2D: 0x0de1,
    TEXTURE0: 0x84c0,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    CLAMP_TO_EDGE: 0x812f,
    LINEAR: 0x2601,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    TRIANGLES: 0x0004,
    createShader: vi.fn(() => ({ id: 'shader' })),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    getShaderParameter: vi.fn(() => true),
    deleteShader: vi.fn(),
    createProgram: vi.fn(() => ({ id: 'program' })),
    attachShader: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: vi.fn(() => true),
    deleteProgram: vi.fn(),
    useProgram: vi.fn(),
    createBuffer: vi.fn(() => ({ id: 'buffer' })),
    bindBuffer: vi.fn(),
    bufferData: vi.fn(),
    deleteBuffer: vi.fn(),
    getAttribLocation: vi.fn(() => 0),
    enableVertexAttribArray: vi.fn(),
    vertexAttribPointer: vi.fn(),
    createTexture: vi.fn(() => ({ id: 'texture' })),
    bindTexture: vi.fn(),
    texParameteri: vi.fn(),
    texImage2D: vi.fn(),
    deleteTexture: vi.fn(),
    activeTexture: vi.fn(),
    getUniformLocation: vi.fn((_p: unknown, name: string) => ({ name })),
    uniform1i: vi.fn(),
    uniform1f: vi.fn(),
    uniform2f: vi.fn(),
    uniform4f: vi.fn(),
    viewport: vi.fn(),
    drawArrays: vi.fn(),
    getExtension: vi.fn((name: string) => (name === 'WEBGL_lose_context' ? { loseContext } : null)),
  };
  return { gl: gl as unknown as WebGLRenderingContext, raw: gl, loseContext };
}

const SAMPLE_LYRIC: ActiveLyricInput = {
  activeLine: 'Malam ini bintang menari bersama kita',
  prevLine: 'Langkah pelan menyusuri kota',
  nextLine: 'Jangan biarkan nada ini berhenti',
  words: ['Malam', 'ini', 'bintang', 'menari', 'bersama', 'kita'],
  activeWordIndex: 2,
  lineProgress: 0.45,
};

describe('v8 KLYX Cam Pro — Viral iPhone WebGL LUT Shaders & 1080p 60fps', () => {
  it('registers all 6 requested viral iPhone & Cinema LUT presets with calibrated uniforms', () => {
    const requiredPresets: CamColorPresetId[] = [
      'iphone-vivid-warm',
      'rich-contrast',
      'silvertone-film',
      'golden-hour-halation',
      'soft-skin-glow',
      'night-flash',
    ];
    for (const id of requiredPresets) {
      const preset = CAM_COLOR_PRESETS.find((p) => p.id === id);
      expect(preset, `Missing preset ${id}`).toBeDefined();
      expect(preset!.shader.sharpen).toBeGreaterThan(0);
    }

    expect(getColorPresetShaderUniforms('iphone-vivid-warm').warmth).toBeGreaterThan(0.08);
    expect(getColorPresetShaderUniforms('rich-contrast').contrast).toBeGreaterThan(1.2);
    expect(getColorPresetShaderUniforms('silvertone-film').monochrome).toBe(1);
    expect(getColorPresetShaderUniforms('golden-hour-halation').halation).toBeGreaterThan(0.25);
    expect(getColorPresetShaderUniforms('soft-skin-glow').skinGlow).toBeGreaterThan(0.25);
    expect(getColorPresetShaderUniforms('night-flash').flashFalloff).toBeGreaterThan(0.3);
    expect(CAM_VERTEX_SHADER_SRC).toContain('a_uv');
    expect(CAM_FRAGMENT_SHADER_SRC).toContain('u_halation');
    expect(CAM_FRAGMENT_SHADER_SRC).toContain('u_skinGlow');
    expect(CAM_FRAGMENT_SHADER_SRC).toContain('u_flashFalloff');
  });

  it('compiles WebGL shader, grades 1080p frame on GPU, and cleanly disposes GPU textures & context', () => {
    const fakeCanvas = { width: 0, height: 0 } as HTMLCanvasElement;
    const { gl, raw, loseContext } = createMockWebGLContext();

    const grader = new CamWebGLColorGrader(fakeCanvas, gl);
    expect(grader.isReady()).toBe(true);

    const out = grader.renderFrame(
      {} as HTMLVideoElement,
      1920,
      1080,
      1080,
      1920,
      true,
      'golden-hour-halation',
      true,
      1250
    );
    expect(out).toBe(fakeCanvas);
    expect(fakeCanvas.width).toBe(1080);
    expect(fakeCanvas.height).toBe(1920);
    expect(raw.texImage2D).toHaveBeenCalledTimes(1);
    expect(raw.drawArrays).toHaveBeenCalledWith(raw.TRIANGLES, 0, 6);

    grader.dispose();
    expect(grader.isReady()).toBe(false);
    expect(raw.deleteTexture).toHaveBeenCalledTimes(1);
    expect(raw.deleteProgram).toHaveBeenCalledTimes(1);
    expect(raw.deleteBuffer).toHaveBeenCalledTimes(2);
    expect(loseContext).toHaveBeenCalledTimes(1);
    expect(fakeCanvas.width).toBe(0);
    expect(fakeCanvas.height).toBe(0);
  });

  it('renders all 6 iPhone/Cinema presets in Canvas 2D fallback with ZERO ctx.filter usage', () => {
    const presets: CamColorPresetId[] = [
      'iphone-vivid-warm',
      'rich-contrast',
      'silvertone-film',
      'golden-hour-halation',
      'soft-skin-glow',
      'night-flash',
    ];
    for (const preset of presets) {
      const { ctx, raw } = createMock2DCtx();
      const res = renderCamFrame(
        ctx,
        1080,
        1920,
        {
          videoSource: null,
          sourceWidth: 1920,
          sourceHeight: 1080,
          mirror: false,
          colorPreset: preset,
          enableGrainAndVignette: true,
          showGridGuide: false,
          lyricFilter: 'melayang',
          lyricInput: SAMPLE_LYRIC,
          lyricSizeScale: 1,
          lyricFontStyle: 'grotesque',
          beatEnergy: 0.6,
          faceAnchor: null,
        },
        2000
      );
      expect(res.lyricDrawn).toBe(true);
      expect('filter' in raw).toBe(false);
    }
  });

  it('supports 1080p 60fps capture constraints while preserving default 30fps constraint compatibility', () => {
    const c60 = buildCameraConstraints('user', '1080p', false, true);
    expect(c60.video).toEqual({
      facingMode: { ideal: 'user' },
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      frameRate: { ideal: 60, max: 60 },
    });

    const c30 = buildCameraConstraints('user', '1080p', false);
    expect(c30.video).toEqual({
      facingMode: { ideal: 'user' },
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      frameRate: { ideal: 30, max: 60 },
    });
  });
});

describe('v8 KLYX Cam Pro — One-Euro Filter, Head Pose & 4 AR Lyric Placement Modes', () => {
  it('suppresses micro-jitter via One-Euro Filter while tracking deliberate head motion', () => {
    const filter = new OneEuroFilter1D(1.0, 0.03, 1.0);
    const noisy = [0.5, 0.515, 0.486, 0.512, 0.489, 0.509, 0.491, 0.506];
    const filtered = noisy.map((v, i) => filter.filter(v, i * 67));
    const rawRange = Math.max(...noisy.slice(1)) - Math.min(...noisy.slice(1));
    const filteredRange = Math.max(...filtered.slice(1)) - Math.min(...filtered.slice(1));
    expect(filteredRange).toBeLessThan(rawRange * 0.75);

    // Deliberate movement to 0.8 should converge smoothly
    let moved = 0.5;
    for (let i = 1; i <= 8; i++) {
      moved = filter.filter(0.8, 600 + i * 67);
    }
    expect(moved).toBeGreaterThan(0.72);
  });

  it('estimates pitch, yaw, roll, distance, mouthOpen, and shoulder anchors from face landmarks', () => {
    const poseNormal = estimateHeadPoseFromFace(
      { x: 400, y: 200, width: 320, height: 380 },
      1280,
      720,
      { x: 0.45, y: 0.48 },
      false,
      [
        { type: 'eye', locations: [{ x: 490, y: 310 }, { x: 630, y: 345 }] },
        { type: 'nose', locations: [{ x: 605, y: 410 }] },
        { type: 'mouth', locations: [{ x: 560, y: 490 }, { x: 560, y: 525 }] },
      ],
      0.5
    );
    expect(poseNormal.rollDeg).toBeGreaterThan(8);
    expect(poseNormal.yawDeg).toBeGreaterThan(10);
    expect(poseNormal.distanceNorm).toBeGreaterThanOrEqual(0);
    expect(poseNormal.distanceNorm).toBeLessThanOrEqual(1);
    expect(poseNormal.mouthOpen).toBeGreaterThan(0.35);
    expect(poseNormal.shoulderRightX).toBeGreaterThan(0.45);
    expect(poseNormal.shoulderLeftX).toBeLessThan(0.45);

    const poseMirrored = estimateHeadPoseFromFace(
      { x: 400, y: 200, width: 320, height: 380 },
      1280,
      720,
      { x: 0.55, y: 0.48 },
      true,
      [
        { type: 'eye', locations: [{ x: 490, y: 310 }, { x: 630, y: 345 }] },
        { type: 'nose', locations: [{ x: 605, y: 410 }] },
      ],
      0.5
    );
    expect(poseMirrored.rollDeg).toBeCloseTo(-poseNormal.rollDeg, 1);
    expect(poseMirrored.yawDeg).toBeCloseTo(-poseNormal.yawDeg, 1);
  });

  it('smooths head pose inside FaceAnchorSmoother and preserves all 12 lyric filters + 4 AR modes', () => {
    expect(LYRIC_FILTERS.length).toBe(12);
    expect(AR_LYRIC_PLACEMENTS.map((p) => p.id)).toEqual([
      'static',
      'head-orbit',
      'shoulder-side',
      'head-tilt-3d',
      'mouth-beat-pulse',
    ]);

    const smoother = new FaceAnchorSmoother();
    smoother.update({ x: 0.5, y: 0.5, mouthX: 0.5, mouthY: 0.6, scale: 0.28, yawDeg: 0, rollDeg: 0 }, 100);
    const step = smoother.update(
      { x: 0.55, y: 0.5, mouthX: 0.55, mouthY: 0.6, scale: 0.28, yawDeg: 24, rollDeg: 15 },
      200
    );
    expect(step.anchor?.yawDeg).toBeGreaterThan(0);
    expect(step.anchor?.yawDeg).toBeLessThan(24);
    expect(step.anchor?.rollDeg).toBeGreaterThan(0);
    expect(step.anchor?.rollDeg).toBeLessThan(15);
  });

  it('computes distinct transforms for all 4 Face-Tracked AR lyric placement modes', () => {
    const face: FaceAnchorPoint = {
      x: 0.36,
      y: 0.46,
      mouthX: 0.36,
      mouthY: 0.55,
      scale: 0.26,
      pitchDeg: 12,
      yawDeg: 18,
      rollDeg: 14,
      distanceNorm: 0.35,
      mouthOpen: 0.78,
      shoulderLeftX: 0.14,
      shoulderLeftY: 0.68,
      shoulderRightX: 0.64,
      shoulderRightY: 0.68,
    };

    const orbit = computeArLyricTransform('head-orbit', face, 1080, 1920, 0.5, 1200);
    expect(orbit.anchorY).toBeLessThan(face.y * 1920);

    const shoulder = computeArLyricTransform('shoulder-side', face, 1080, 1920, 0.5, 1200);
    // Face is on left (0.36), so lyric should favor open right shoulder side (> 0.5 * 1080)
    expect(shoulder.anchorX).toBeGreaterThan(540);

    const tilt3d = computeArLyricTransform('head-tilt-3d', face, 1080, 1920, 0.5, 1200);
    expect(Math.abs(tilt3d.rotationRad)).toBeGreaterThan(0.2);
    expect(Math.abs(tilt3d.skewX)).toBeGreaterThan(0.05);
    expect(Math.abs(tilt3d.skewY)).toBeGreaterThan(0.02);

    const pulseLow = computeArLyricTransform(
      'mouth-beat-pulse',
      { ...face, mouthOpen: 0.05 },
      1080,
      1920,
      0.05,
      1200
    );
    const pulseHigh = computeArLyricTransform(
      'mouth-beat-pulse',
      { ...face, mouthOpen: 0.9 },
      1080,
      1920,
      0.85,
      1200
    );
    expect(pulseHigh.scaleX).toBeGreaterThan(pulseLow.scaleX + 0.15);

    const { ctx } = createMock2DCtx();
    const rendered = renderLyricFilter(ctx, 'neon', SAMPLE_LYRIC, 1200, {
      width: 1080,
      height: 1920,
      faceAnchor: face,
      arPlacementMode: 'head-tilt-3d',
      beatEnergy: 0.7,
    });
    expect(rendered.drawn).toBe(true);
  });
});

describe('v8 KLYX Cam Pro — Lip-Sync Studio Mode, Bluetooth Latency & HD Live Photo', () => {
  it('detects Bluetooth headset output latency & scales Lip-Sync 0.5x / 1x / 1.5x accurately', () => {
    expect(LIP_SYNC_SPEEDS).toEqual([0.5, 1, 1.5]);

    const btEst = estimateAudioOutputLatencyMs(null, 'AirPods Pro Bluetooth Stereo');
    expect(btEst.isLikelyBluetooth).toBe(true);
    expect(btEst.latencyMs).toBeGreaterThanOrEqual(120);

    const ctxEst = estimateAudioOutputLatencyMs({ outputLatency: 0.16, baseLatency: 0.01 });
    expect(ctxEst.source).toBe('audio-context');
    expect(ctxEst.latencyMs).toBe(170);
    expect(ctxEst.isLikelyBluetooth).toBe(true);

    // 15s clip at 0.5x takes 30s wall clock; at 1.5x takes 10s wall clock
    expect(computeLipSyncWallDurationSec(15, 0.5)).toBe(30);
    expect(computeLipSyncWallDurationSec(15, 1)).toBe(15);
    expect(computeLipSyncWallDurationSec(15, 1.5)).toBe(10);

    // Latency compensation offsets lyric clock and mux start cleanly
    expect(computeLipSyncLyricClockMs(2000, 150, 1)).toBe(1850);
    expect(computeLipSyncLyricClockMs(2000, 100, 0.5)).toBe(900);
    expect(computeLipSyncMuxStartSec(10, 150, 1)).toBeCloseTo(10.15, 2);
  });

  it('captures 1.5s pre-shutter + 1.5s post-shutter (3.0s) Live Photo ring buffer & disposes cleanly', () => {
    expect(LIVE_PHOTO_PRE_MS).toBe(1500);
    expect(LIVE_PHOTO_POST_MS).toBe(1500);
    expect(LIVE_PHOTO_TOTAL_MS).toBe(3000);

    const ring = new LivePhotoRingBuffer('video/webm', 1500, 1500);
    // Header chunk at t=0
    ring.pushChunk(new Blob(['HDR'], { type: 'video/webm' }), 0);
    // Old chunks that should be pruned before shutter at t=5000
    ring.pushChunk(new Blob(['OLD1'], { type: 'video/webm' }), 1000);
    ring.pushChunk(new Blob(['OLD2'], { type: 'video/webm' }), 2000);
    // Pre-shutter 1.5s window (3500..5000)
    ring.pushChunk(new Blob(['PRE1'], { type: 'video/webm' }), 3600);
    ring.pushChunk(new Blob(['PRE2'], { type: 'video/webm' }), 4400);
    ring.pushChunk(new Blob(['SHUT'], { type: 'video/webm' }), 5000);
    // Post-shutter 1.5s window (5000..6500)
    ring.pushChunk(new Blob(['POST1'], { type: 'video/webm' }), 5750);
    ring.pushChunk(new Blob(['POST2'], { type: 'video/webm' }), 6450);

    const assembled = ring.assembleWindow(5000);
    expect(assembled.blob.type).toBe('video/webm');
    // Header + 5 chunks inside [3500..6500]
    expect(assembled.chunkCount).toBe(6);
    expect(assembled.preDurationMs).toBe(1400);
    expect(assembled.postDurationMs).toBe(1450);

    ring.dispose();
    expect(ring.getBufferedCount()).toBe(0);
    // Pushing after dispose is a safe no-op
    ring.pushChunk(new Blob(['AFTER'], { type: 'video/webm' }), 7000);
    expect(ring.getBufferedCount()).toBe(0);
  });

  it('guarantees KlyxCamModal cleans up MediaStream, WebGL grader, FaceTracker & LivePhoto buffer on close', () => {
    const modalPath = path.resolve(process.cwd(), 'src/components/KlyxCamModal.tsx');
    const src = fs.readFileSync(modalPath, 'utf8');
    expect(src).toContain('webglGraderRef.current.dispose()');
    expect(src).toContain('faceTrackerRef.current.dispose()');
    expect(src).toContain('stopMediaStream(streamRef.current)');
    expect(src).toContain('stopLivePhotoRing()');
    expect(src).toContain('livePhotoBufferRef.current.dispose()');

    // React Error #321 guard: zero hooks after `if (!open) return null;`
    const guardIdx = src.indexOf('if (!open) return null;');
    expect(guardIdx).toBeGreaterThan(0);
    const afterGuard = src.slice(guardIdx);
    expect(afterGuard).not.toMatch(/\buse(State|Effect|Memo|Callback|Ref|Reducer|Context)\s*\(/);
  });
});
