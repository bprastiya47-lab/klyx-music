/**
 * KLYX v9 Cam Pro Engine (Features 34–37)
 *
 * Modular engine covering:
 * - Feature 34: 5 Viral iPhone-style 1080p HD LUT shaders (Vivid Warm, Rich Contrast,
 *   Silvertone Film, Golden Hour Halation, Night Flash).
 * - Feature 35: Face-Tracked 3D AR Lyrics driven by One-Euro Filter head pose
 *   (head-orbit, shoulder-side, head-tilt-3d) with lip-sync mouth-open pulse.
 * - Feature 36: HD Live Photo controller (1.5s pre-shutter + 1.5s post-shutter = 3.0s motion + audio).
 * - Feature 37: Bluetooth Lip-Sync Latency Calibrator (interactive tap-beat measurement + persistent
 *   offset) & frame-accurate 0.5x / 1x / 1.5x audio muxing math.
 * - Anti-FC Zero Memory Leak Disposer (WEBGL_lose_context, MediaStream stop, canvas zeroing).
 */

import {
  CAM_COLOR_PRESETS,
  CamWebGLColorGrader,
  getColorPresetShaderUniforms,
  type CamColorPreset,
  type CamColorPresetId,
} from '../../../services/cam/camCompositor';
import {
  computeLipSyncLyricClockMs,
  computeLipSyncMuxStartSec,
  computeLipSyncWallDurationSec,
  LIVE_PHOTO_POST_MS,
  LIVE_PHOTO_PRE_MS,
  LivePhotoRingBuffer,
  stopMediaStream,
  type LipSyncSpeedRate,
} from '../../../services/cam/cameraCapture';
import {
  LocalFaceTracker,
  STATIC_FALLBACK_ANCHOR,
} from '../../../services/cam/faceTracker';
import type { ArLyricPlacementMode, FaceAnchorPoint } from '../../../services/cam/lyricFilters';
import { readSafeStorage, writeSafeStorage } from '../core/safeStorage';

// =============================================================================
// FEATURE 34 — VIRAL IPHONE 1080p HD LUT CATALOG
// =============================================================================

export const VIRAL_IPHONE_LUT_IDS: readonly CamColorPresetId[] = [
  'iphone-vivid-warm',
  'rich-contrast',
  'silvertone-film',
  'golden-hour-halation',
  'night-flash',
] as const;

export const CAM_PRO_1080P_DIMENSIONS = {
  '9:16': { width: 1080, height: 1920 },
  '16:9': { width: 1920, height: 1080 },
  '1:1': { width: 1080, height: 1080 },
} as const;

export function getViralIphoneLutPresets(): CamColorPreset[] {
  return VIRAL_IPHONE_LUT_IDS.map((id) => {
    const found = CAM_COLOR_PRESETS.find((p) => p.id === id);
    return found ?? CAM_COLOR_PRESETS[0];
  });
}

export function getViralLutShaderConfig(presetId: CamColorPresetId) {
  return getColorPresetShaderUniforms(presetId);
}

// =============================================================================
// FEATURE 35 — FACE-TRACKED 3D AR LYRIC TRANSFORM (ONE-EURO + LIP-SYNC PULSE)
// =============================================================================

export interface ArLyric3DTransform {
  /** Normalized 0..1 destination canvas X */
  xNorm: number;
  /** Normalized 0..1 destination canvas Y */
  yNorm: number;
  /** Head roll tilt in radians (clamped for comfortable readability) */
  tiltRad: number;
  /** Horizontal perspective skew derived from head yaw */
  skewX: number;
  /** Combined scale including camera distance + lip-sync mouth pulse */
  scale: number;
  /** Isolated mouth lip-sync pulse multiplier (1.0 .. 1.24) */
  mouthPulseScale: number;
  /** Depth parallax offset in pixels for 3D shadow separation */
  depthParallaxPx: number;
}

/**
 * Computes smooth 3D AR lyric placement from a One-Euro filtered `FaceAnchorPoint`.
 * Supports head-orbit, shoulder-side, head-tilt-3d, and mouth-beat-pulse modes.
 */
export function computeFaceTrackedArTransform(
  anchor: FaceAnchorPoint | null | undefined,
  mode: ArLyricPlacementMode,
  beatEnergy = 0,
  tMs = 0
): ArLyric3DTransform {
  const safeAnchor = anchor ?? STATIC_FALLBACK_ANCHOR;
  const yawDeg = Math.max(-45, Math.min(45, safeAnchor.yawDeg ?? 0));
  const pitchDeg = Math.max(-35, Math.min(35, safeAnchor.pitchDeg ?? 0));
  const rollDeg = Math.max(-35, Math.min(35, safeAnchor.rollDeg ?? 0));
  const mouthOpen = Math.max(0, Math.min(1, safeAnchor.mouthOpen ?? 0));
  const distanceNorm = Math.max(0, Math.min(1, safeAnchor.distanceNorm ?? 0.5));
  const clampedBeat = Math.max(0, Math.min(1, beatEnergy));

  // Mouth-open lip-sync pulse blended gently with audio beat energy
  const mouthPulseScale = Number(
    (1 + mouthOpen * 0.18 + clampedBeat * 0.06).toFixed(3)
  );
  const distanceScale = 1.12 - distanceNorm * 0.22;

  let xNorm = safeAnchor.x;
  let yNorm = safeAnchor.y;
  let tiltRad = (rollDeg * Math.PI) / 180;
  let skewX = (yawDeg / 45) * 0.18;

  switch (mode) {
    case 'head-orbit': {
      const orbitAngle = tMs * 0.0014 + (yawDeg * Math.PI) / 180;
      const radiusX = Math.max(0.14, safeAnchor.scale * 0.65);
      const radiusY = Math.max(0.08, safeAnchor.scale * 0.34);
      xNorm = safeAnchor.x + Math.sin(orbitAngle) * radiusX;
      yNorm = Math.max(0.12, safeAnchor.y - safeAnchor.scale * 0.72 + Math.cos(orbitAngle) * radiusY * 0.35);
      tiltRad *= 0.65;
      break;
    }
    case 'shoulder-side': {
      // Automatically anchor opposite to the direction the user turns their head
      const useRightShoulder = yawDeg <= 0;
      xNorm = useRightShoulder
        ? (safeAnchor.shoulderRightX ?? Math.min(0.84, safeAnchor.x + 0.24))
        : (safeAnchor.shoulderLeftX ?? Math.max(0.16, safeAnchor.x - 0.24));
      yNorm = useRightShoulder
        ? (safeAnchor.shoulderRightY ?? Math.min(0.82, safeAnchor.y + 0.22))
        : (safeAnchor.shoulderLeftY ?? Math.min(0.82, safeAnchor.y + 0.22));
      tiltRad *= 0.35;
      break;
    }
    case 'head-tilt-3d': {
      xNorm = safeAnchor.x + (yawDeg / 45) * 0.09;
      yNorm = Math.max(0.14, safeAnchor.y - safeAnchor.scale * 0.56 + (pitchDeg / 35) * 0.07);
      tiltRad = Math.max(-0.42, Math.min(0.42, (rollDeg * Math.PI) / 180));
      skewX = (yawDeg / 45) * 0.26;
      break;
    }
    case 'mouth-beat-pulse': {
      xNorm = safeAnchor.mouthX;
      yNorm = Math.min(0.86, safeAnchor.mouthY + 0.09);
      tiltRad *= 0.4;
      break;
    }
    default: {
      xNorm = 0.5;
      yNorm = 0.72;
      tiltRad = 0;
      skewX = 0;
      break;
    }
  }

  return {
    xNorm: Math.max(0.1, Math.min(0.9, Number(xNorm.toFixed(4)))),
    yNorm: Math.max(0.1, Math.min(0.9, Number(yNorm.toFixed(4)))),
    tiltRad: Number(tiltRad.toFixed(4)),
    skewX: Number(skewX.toFixed(4)),
    scale: Number((distanceScale * mouthPulseScale).toFixed(3)),
    mouthPulseScale,
    depthParallaxPx: Number(((yawDeg / 45) * 14).toFixed(2)),
  };
}

// =============================================================================
// FEATURE 36 — HD LIVE PHOTO CONTROLLER (1.5s PRE + 1.5s POST + AUDIO)
// =============================================================================

export const V9_LIVE_PHOTO_WINDOW_MS = {
  preMs: LIVE_PHOTO_PRE_MS, // 1500ms
  postMs: LIVE_PHOTO_POST_MS, // 1500ms
  totalMs: LIVE_PHOTO_PRE_MS + LIVE_PHOTO_POST_MS, // 3000ms
} as const;

export interface LivePhotoCaptureBundle {
  stillBlob: Blob | null;
  motionVideoBlob: Blob;
  totalDurationMs: number;
  chunkCount: number;
  hasBackgroundAudio: boolean;
  capturedAtMs: number;
}

export class V9LivePhotoController {
  private readonly ring: LivePhotoRingBuffer;
  private shutterTimestampMs: number | null = null;

  constructor(mimeType = 'video/webm') {
    this.ring = new LivePhotoRingBuffer(mimeType, LIVE_PHOTO_PRE_MS, LIVE_PHOTO_POST_MS);
  }

  pushChunk(blob: Blob, nowMs = Date.now()): void {
    this.ring.pushChunk(blob, nowMs);
  }

  markShutter(nowMs = Date.now()): void {
    this.shutterTimestampMs = nowMs;
  }

  assembleBundle(
    stillBlob: Blob | null,
    _mimeType: string,
    hasBackgroundAudio: boolean,
    nowMs = Date.now()
  ): LivePhotoCaptureBundle {
    const shutterAt = this.shutterTimestampMs ?? nowMs;
    const assembled = this.ring.assembleWindow(shutterAt);
    const totalDurationMs = Math.min(
      V9_LIVE_PHOTO_WINDOW_MS.totalMs,
      Math.max(0, assembled.preDurationMs + assembled.postDurationMs)
    );
    return {
      stillBlob,
      motionVideoBlob: assembled.blob,
      totalDurationMs,
      chunkCount: assembled.chunkCount,
      hasBackgroundAudio,
      capturedAtMs: shutterAt,
    };
  }

  dispose(): void {
    this.ring.dispose();
    this.shutterTimestampMs = null;
  }
}

// =============================================================================
// FEATURE 37 — BLUETOOTH LIP-SYNC LATENCY CALIBRATOR & SPEED MUXER
// =============================================================================

const BT_LATENCY_STORAGE_KEY = 'klyx_cam_bt_latency_ms_v9';

export interface LipSyncMuxPlan {
  speedRate: LipSyncSpeedRate;
  latencyOffsetMs: number;
  lyricClockMs: number;
  audioMuxStartSec: number;
  wallRecordDurationSec: number;
  audioPlaybackRate: number;
}

export function loadCalibratedBluetoothLatencyMs(fallbackMs = 35): number {
  const raw = readSafeStorage(BT_LATENCY_STORAGE_KEY);
  if (!raw) return fallbackMs;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallbackMs;
  return Math.max(-250, Math.min(450, parsed));
}

export function saveCalibratedBluetoothLatencyMs(latencyMs: number): number {
  const clamped = Math.max(-250, Math.min(450, Math.round(latencyMs)));
  writeSafeStorage(BT_LATENCY_STORAGE_KEY, String(clamped));
  return clamped;
}

/**
 * Measures real user audio-to-tap Bluetooth latency from an interactive metronome tap test.
 * Uses trimmed median delta so a single mistap never corrupts calibration.
 */
export function computeTapCalibrationLatencyMs(
  expectedBeatTimesMs: readonly number[],
  userTapTimesMs: readonly number[]
): { latencyMs: number; sampleCount: number; confidence: 'high' | 'medium' | 'low' } {
  const count = Math.min(expectedBeatTimesMs.length, userTapTimesMs.length);
  if (count === 0) {
    return { latencyMs: 35, sampleCount: 0, confidence: 'low' };
  }
  const deltas: number[] = [];
  for (let i = 0; i < count; i++) {
    const d = userTapTimesMs[i] - expectedBeatTimesMs[i];
    if (Number.isFinite(d) && d >= -300 && d <= 500) {
      deltas.push(d);
    }
  }
  if (deltas.length === 0) {
    return { latencyMs: 35, sampleCount: 0, confidence: 'low' };
  }
  deltas.sort((a, b) => a - b);
  const mid = Math.floor(deltas.length / 2);
  const median =
    deltas.length % 2 === 1
      ? deltas[mid]
      : (deltas[mid - 1] + deltas[mid]) / 2;
  const latencyMs = Math.max(-250, Math.min(450, Math.round(median)));
  const confidence = deltas.length >= 4 ? 'high' : deltas.length >= 2 ? 'medium' : 'low';
  return { latencyMs, sampleCount: deltas.length, confidence };
}

/**
 * Computes frame-accurate lyric clock, audio mux start offset, and wall-clock record duration
 * for Lip-Sync Studio at 0.5x, 1x, or 1.5x speed with Bluetooth latency compensation.
 */
export function computeFrameAccurateLipSyncPlan(options: {
  clipStartSec: number;
  clipDurationSec: number;
  wallElapsedMs: number;
  speedRate: LipSyncSpeedRate;
  latencyOffsetMs: number;
}): LipSyncMuxPlan {
  const safeLatency = Math.max(0, Math.min(450, Math.round(options.latencyOffsetMs)));
  const lyricClockMs = computeLipSyncLyricClockMs(
    options.wallElapsedMs,
    safeLatency,
    options.speedRate
  );
  const audioMuxStartSec = computeLipSyncMuxStartSec(
    options.clipStartSec,
    safeLatency,
    options.speedRate
  );
  const wallRecordDurationSec = computeLipSyncWallDurationSec(
    options.clipDurationSec,
    options.speedRate
  );
  return {
    speedRate: options.speedRate,
    latencyOffsetMs: safeLatency,
    lyricClockMs,
    audioMuxStartSec,
    wallRecordDurationSec,
    audioPlaybackRate: options.speedRate,
  };
}

// =============================================================================
// ANTI-FC ZERO-LEAK CAMERA SESSION DISPOSER
// =============================================================================

export interface DisposableCamSession {
  rafIds?: ReadonlyArray<number | null | undefined>;
  mediaStream?: MediaStream | null;
  webglGrader?: CamWebGLColorGrader | null;
  faceTracker?: LocalFaceTracker | null;
  livePhotoController?: V9LivePhotoController | null;
  livePhotoRing?: LivePhotoRingBuffer | null;
  canvas?: HTMLCanvasElement | null;
}

export function disposeKlyxCamSession(session: DisposableCamSession): void {
  if (session.rafIds && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
    for (const id of session.rafIds) {
      if (typeof id === 'number' && id > 0) {
        window.cancelAnimationFrame(id);
      }
    }
  }
  stopMediaStream(session.mediaStream);
  session.webglGrader?.dispose();
  session.faceTracker?.dispose();
  session.livePhotoController?.dispose();
  session.livePhotoRing?.dispose();
  if (session.canvas) {
    try {
      const gl =
        (session.canvas.getContext?.('webgl2') as WebGL2RenderingContext | null) ||
        (session.canvas.getContext?.('webgl') as WebGLRenderingContext | null);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // 2D-only canvas
    }
    try {
      session.canvas.width = 0;
      session.canvas.height = 0;
    } catch {
      // Ignore detached canvas
    }
  }
}
