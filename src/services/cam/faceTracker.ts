/**
 * KLYX Cam — Optional On-Device Face Tracking Smoother & Coordinate Mapper (K27).
 *
 * Privacy guarantee (K32): 100% on-device. Never uploads camera frames or face landmarks.
 * Runtime detection uses browser-native Shape Detection `FaceDetector` when available.
 * Third-party CDN model downloads are intentionally NOT performed silently; if native
 * on-device detection is unavailable, the tracker reports a clear status so filters degrade
 * smoothly to a static safe anchor (and `Dekat Mulut` displays a friendly explanation).
 */

import { computeCoverCropRect } from './cameraCapture';
import type { FaceAnchorPoint } from './lyricFilters';

export const FACE_TRACKER_MAX_FPS = 15;
export const FACE_TRACKER_MIN_INTERVAL_MS = Math.ceil(1000 / FACE_TRACKER_MAX_FPS);
export const FACE_LOST_FALLBACK_MS = 400;

export const STATIC_FALLBACK_ANCHOR: FaceAnchorPoint = {
  x: 0.5,
  y: 0.58,
  mouthX: 0.5,
  mouthY: 0.64,
  scale: 0.25,
  pitchDeg: 0,
  yawDeg: 0,
  rollDeg: 0,
  distanceNorm: 0.5,
  mouthOpen: 0,
  shoulderLeftX: 0.28,
  shoulderLeftY: 0.74,
  shoulderRightX: 0.72,
  shoulderRightY: 0.74,
};

/**
 * Casiez et al. (2012) One-Euro Filter for jitter-free, low-latency real-time tracking.
 * Smooths micro-jitter when the head is still, and opens cutoff dynamically during fast turns.
 */
export class OneEuroFilter1D {
  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly dCutoff: number;
  private xPrev: number | null = null;
  private dxPrev = 0;
  private tPrevMs: number | null = null;

  constructor(minCutoff = 1.25, beta = 0.04, dCutoff = 1.0) {
    this.minCutoff = Math.max(0.05, minCutoff);
    this.beta = Math.max(0, beta);
    this.dCutoff = Math.max(0.05, dCutoff);
  }

  private static smoothingAlpha(cutoffHz: number, dtSec: number): number {
    const tau = 1 / (2 * Math.PI * cutoffHz);
    return 1 / (1 + tau / Math.max(1e-4, dtSec));
  }

  filter(value: number, timestampMs: number): number {
    if (this.xPrev === null || this.tPrevMs === null) {
      this.xPrev = value;
      this.dxPrev = 0;
      this.tPrevMs = timestampMs;
      return value;
    }

    const dtSec = Math.max(1 / 120, Math.min(0.5, (timestampMs - this.tPrevMs) / 1000));
    const dx = (value - this.xPrev) / dtSec;
    const aD = OneEuroFilter1D.smoothingAlpha(this.dCutoff, dtSec);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;

    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const alpha = OneEuroFilter1D.smoothingAlpha(cutoff, dtSec);
    const xHat = alpha * value + (1 - alpha) * this.xPrev;

    this.xPrev = xHat;
    this.dxPrev = dxHat;
    this.tPrevMs = timestampMs;
    return xHat;
  }

  reset(): void {
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrevMs = null;
  }
}

export interface DetectedFaceLandmark {
  type?: string;
  locations?: Array<{ x: number; y: number }>;
  location?: { x: number; y: number };
}

export interface EstimatedHeadPose {
  pitchDeg: number;
  yawDeg: number;
  rollDeg: number;
  distanceNorm: number;
  mouthOpen: number;
  shoulderLeftX: number;
  shoulderLeftY: number;
  shoulderRightX: number;
  shoulderRightY: number;
}

/**
 * Estimates real-time head pose (pitch, yaw, roll), camera distance, lip-sync mouth activity,
 * and shoulder anchors from FaceDetector bounding box + optional landmarks (eyes, nose, mouth).
 */
export function estimateHeadPoseFromFace(
  box: { x: number; y: number; width: number; height: number },
  srcW: number,
  srcH: number,
  mappedCenter: { x: number; y: number },
  mirrored: boolean,
  landmarks?: readonly DetectedFaceLandmark[],
  audioEnergy = 0
): EstimatedHeadPose {
  const safeSrcW = Math.max(1, srcW);
  const safeSrcH = Math.max(1, srcH);
  const faceW = Math.max(1, box.width);
  const faceH = Math.max(1, box.height);
  const boxCenterX = box.x + faceW / 2;
  const boxCenterY = box.y + faceH / 2;

  const getPoints = (kind: string): Array<{ x: number; y: number }> => {
    if (!landmarks) return [];
    const out: Array<{ x: number; y: number }> = [];
    for (const lm of landmarks) {
      if ((lm.type || '').toLowerCase() === kind) {
        if (Array.isArray(lm.locations)) out.push(...lm.locations);
        else if (lm.location) out.push(lm.location);
      }
    }
    return out;
  };

  const eyes = getPoints('eye');
  const mouthPts = getPoints('mouth');
  const nosePts = getPoints('nose');

  // Roll from eye-line angle (if 2 eyes detected)
  let rollDeg = 0;
  if (eyes.length >= 2) {
    const sortedEyes = [...eyes].sort((a, b) => a.x - b.x);
    const dx = sortedEyes[1].x - sortedEyes[0].x;
    const dy = sortedEyes[1].y - sortedEyes[0].y;
    if (Math.abs(dx) > 2) {
      rollDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
    }
  }

  // Yaw from nose/eye-midpoint horizontal offset within bounding box
  let yawDeg = 0;
  if (nosePts.length > 0) {
    const noseOffsetNorm = (nosePts[0].x - boxCenterX) / (faceW * 0.5);
    yawDeg = noseOffsetNorm * 42;
  } else if (eyes.length >= 2) {
    const eyeMidX = (eyes[0].x + eyes[1].x) / 2;
    yawDeg = ((eyeMidX - boxCenterX) / (faceW * 0.5)) * 38;
  } else {
    // Subtle fallback from horizontal framing
    yawDeg = ((boxCenterX / safeSrcW) - 0.5) * 14;
  }

  // Pitch from vertical eye-to-mouth or nose ratio within face bounding box
  let pitchDeg = 0;
  if (eyes.length >= 2 && mouthPts.length > 0) {
    const eyeMidY = (eyes[0].y + eyes[1].y) / 2;
    const mouthY = mouthPts[0].y;
    const midRatio = ((eyeMidY + mouthY) / 2 - box.y) / faceH;
    pitchDeg = (midRatio - 0.55) * 75;
  } else if (nosePts.length > 0) {
    const noseRatio = (nosePts[0].y - box.y) / faceH;
    pitchDeg = (noseRatio - 0.52) * 65;
  } else {
    pitchDeg = ((boxCenterY / safeSrcH) - 0.45) * 18;
  }

  if (mirrored) {
    yawDeg = -yawDeg;
    rollDeg = -rollDeg;
  }

  // Distance normalized: 0 = close-up (wide face), 1 = far (small face)
  const faceRatio = faceW / safeSrcW;
  const distanceNorm = Math.max(0, Math.min(1, 1 - (faceRatio - 0.12) / 0.48));

  // Mouth-open estimate from vertical spread of mouth landmarks (or audio beat proxy)
  let mouthOpen = Math.max(0, Math.min(1, audioEnergy * 0.85));
  if (mouthPts.length >= 2) {
    const ys = mouthPts.map((p) => p.y);
    const spread = (Math.max(...ys) - Math.min(...ys)) / faceH;
    mouthOpen = Math.max(mouthOpen, Math.min(1, spread * 4.5));
  }

  // Shoulder anchor estimates relative to mapped canvas center & face scale
  const normScale = Math.max(0.12, Math.min(0.6, faceRatio));
  const shoulderOffsetX = normScale * 0.92;
  const shoulderOffsetY = normScale * 0.85;

  return {
    pitchDeg: Math.max(-35, Math.min(35, Number(pitchDeg.toFixed(2)))),
    yawDeg: Math.max(-45, Math.min(45, Number(yawDeg.toFixed(2)))),
    rollDeg: Math.max(-35, Math.min(35, Number(rollDeg.toFixed(2)))),
    distanceNorm: Number(distanceNorm.toFixed(3)),
    mouthOpen: Number(mouthOpen.toFixed(3)),
    shoulderLeftX: Math.max(0.08, Math.min(0.92, mappedCenter.x - shoulderOffsetX)),
    shoulderLeftY: Math.max(0.15, Math.min(0.88, mappedCenter.y + shoulderOffsetY)),
    shoulderRightX: Math.max(0.08, Math.min(0.92, mappedCenter.x + shoulderOffsetX)),
    shoulderRightY: Math.max(0.15, Math.min(0.88, mappedCenter.y + shoulderOffsetY)),
  };
}

/**
 * Maps a raw normalized face coordinate (0..1 in source camera frame) into normalized
 * destination 9:16 canvas coordinates, accounting for cover-crop and horizontal mirror (K27).
 */
export function mapFaceLandmarkToCanvas(
  rawNormX: number,
  rawNormY: number,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  mirrored: boolean
): { x: number; y: number } {
  const crop = computeCoverCropRect(srcW, srcH, dstW, dstH);
  const srcPxX = rawNormX * srcW;
  const srcPxY = rawNormY * srcH;

  let canvasNormX = (srcPxX - crop.sx) / Math.max(1, crop.sw);
  const canvasNormY = (srcPxY - crop.sy) / Math.max(1, crop.sh);

  if (mirrored) {
    canvasNormX = 1 - canvasNormX;
  }

  return {
    x: Math.max(0, Math.min(1, canvasNormX)),
    y: Math.max(0, Math.min(1, canvasNormY)),
  };
}

/**
 * Adaptive One-Euro Filter anchor & head-pose smoother with lost-face >400ms smooth return
 * to static anchor and <=15 Hz throttle guard (K27).
 */
export class FaceAnchorSmoother {
  private current: FaceAnchorPoint | null = null;
  private lastDetectedAtMs = -Infinity;
  private lastSampleAtMs = -Infinity;
  private readonly minCutoff: number;
  private readonly beta: number;
  private filters: Record<string, OneEuroFilter1D> = {};

  constructor(alphaOrCutoff = 0.28, beta = 0.04) {
    // Preserve compatibility with legacy `new FaceAnchorSmoother(0.5)` callers while using One-Euro
    const clamped = Math.max(0.05, Math.min(0.9, alphaOrCutoff));
    this.minCutoff = 0.55 + clamped * 2.2;
    this.beta = Math.max(0, beta);
  }

  private filterChannel(key: string, val: number, nowMs: number): number {
    let f = this.filters[key];
    if (!f) {
      f = new OneEuroFilter1D(this.minCutoff, this.beta, 1.0);
      this.filters[key] = f;
    }
    return f.filter(val, nowMs);
  }

  shouldSample(nowMs: number): boolean {
    return nowMs - this.lastSampleAtMs >= FACE_TRACKER_MIN_INTERVAL_MS;
  }

  /**
   * Feeds a new detection (or `null` when no face is found at `nowMs`).
   * - While detected: smooths position + head pose via One-Euro Filter (zero jitter, low latency).
   * - Lost <= 400ms: holds last smoothed position to avoid flicker.
   * - Lost > 400ms: smoothly interpolates toward `STATIC_FALLBACK_ANCHOR` and signals `lost = true`.
   */
  update(
    detected: FaceAnchorPoint | null,
    nowMs: number
  ): { anchor: FaceAnchorPoint | null; lost: boolean } {
    this.lastSampleAtMs = nowMs;

    if (detected) {
      this.lastDetectedAtMs = nowMs;
      if (!this.current) {
        this.filters = {};
      }
      const next: FaceAnchorPoint = {
        x: this.filterChannel('x', detected.x, nowMs),
        y: this.filterChannel('y', detected.y, nowMs),
        mouthX: this.filterChannel('mouthX', detected.mouthX, nowMs),
        mouthY: this.filterChannel('mouthY', detected.mouthY, nowMs),
        scale: this.filterChannel('scale', detected.scale, nowMs),
        pitchDeg: this.filterChannel('pitchDeg', detected.pitchDeg ?? 0, nowMs),
        yawDeg: this.filterChannel('yawDeg', detected.yawDeg ?? 0, nowMs),
        rollDeg: this.filterChannel('rollDeg', detected.rollDeg ?? 0, nowMs),
        distanceNorm: this.filterChannel('distanceNorm', detected.distanceNorm ?? 0.5, nowMs),
        mouthOpen: this.filterChannel('mouthOpen', detected.mouthOpen ?? 0, nowMs),
        shoulderLeftX: this.filterChannel(
          'shoulderLeftX',
          detected.shoulderLeftX ?? Math.max(0.1, detected.x - detected.scale * 0.9),
          nowMs
        ),
        shoulderLeftY: this.filterChannel(
          'shoulderLeftY',
          detected.shoulderLeftY ?? Math.min(0.85, detected.y + detected.scale * 0.8),
          nowMs
        ),
        shoulderRightX: this.filterChannel(
          'shoulderRightX',
          detected.shoulderRightX ?? Math.min(0.9, detected.x + detected.scale * 0.9),
          nowMs
        ),
        shoulderRightY: this.filterChannel(
          'shoulderRightY',
          detected.shoulderRightY ?? Math.min(0.85, detected.y + detected.scale * 0.8),
          nowMs
        ),
      };
      this.current = next;
      return { anchor: { ...this.current }, lost: false };
    }

    const lostForMs = nowMs - this.lastDetectedAtMs;
    if (!this.current) {
      return { anchor: null, lost: true };
    }
    if (lostForMs <= FACE_LOST_FALLBACK_MS) {
      return { anchor: { ...this.current }, lost: false };
    }

    // Smoothly return toward static anchor over time once lost > 400ms
    const returnAlpha = 0.18;
    const lerp = (cur: number | undefined, target: number) =>
      (cur ?? target) + (target - (cur ?? target)) * returnAlpha;

    this.current = {
      x: lerp(this.current.x, STATIC_FALLBACK_ANCHOR.x),
      y: lerp(this.current.y, STATIC_FALLBACK_ANCHOR.y),
      mouthX: lerp(this.current.mouthX, STATIC_FALLBACK_ANCHOR.mouthX),
      mouthY: lerp(this.current.mouthY, STATIC_FALLBACK_ANCHOR.mouthY),
      scale: lerp(this.current.scale, STATIC_FALLBACK_ANCHOR.scale),
      pitchDeg: lerp(this.current.pitchDeg, 0),
      yawDeg: lerp(this.current.yawDeg, 0),
      rollDeg: lerp(this.current.rollDeg, 0),
      distanceNorm: lerp(this.current.distanceNorm, 0.5),
      mouthOpen: lerp(this.current.mouthOpen, 0),
      shoulderLeftX: lerp(this.current.shoulderLeftX, STATIC_FALLBACK_ANCHOR.shoulderLeftX ?? 0.28),
      shoulderLeftY: lerp(this.current.shoulderLeftY, STATIC_FALLBACK_ANCHOR.shoulderLeftY ?? 0.74),
      shoulderRightX: lerp(this.current.shoulderRightX, STATIC_FALLBACK_ANCHOR.shoulderRightX ?? 0.72),
      shoulderRightY: lerp(this.current.shoulderRightY, STATIC_FALLBACK_ANCHOR.shoulderRightY ?? 0.74),
    };
    return { anchor: { ...this.current }, lost: true };
  }

  reset(): void {
    this.current = null;
    this.filters = {};
    this.lastDetectedAtMs = -Infinity;
    this.lastSampleAtMs = -Infinity;
  }
}

interface NativeFaceDetectorInstance {
  detect: (
    image: HTMLVideoElement | HTMLCanvasElement | ImageBitmap
  ) => Promise<
    Array<{
      boundingBox: { x: number; y: number; width: number; height: number };
      landmarks?: DetectedFaceLandmark[];
    }>
  >;
}

export interface OnDeviceFaceTrackerStatus {
  supported: boolean;
  engine: 'native-face-detector' | 'unavailable';
  reason?: string;
}

export function getOnDeviceFaceTrackerStatus(): OnDeviceFaceTrackerStatus {
  if (typeof window !== 'undefined' && 'FaceDetector' in window) {
    return { supported: true, engine: 'native-face-detector' };
  }
  return {
    supported: false,
    engine: 'unavailable',
    reason:
      'Pelacakan wajah lokal (FaceDetector API) tidak tersedia di browser ini. Filter lirik tetap berjalan normal di posisi statis aman.',
  };
}

export class LocalFaceTracker {
  private detector: NativeFaceDetectorInstance | null = null;
  private smoother = new FaceAnchorSmoother();
  private busy = false;

  constructor() {
    if (typeof window !== 'undefined' && 'FaceDetector' in window) {
      try {
        const Ctor = (window as unknown as {
          FaceDetector: new (opts: { fastMode: boolean; maxDetectedFaces: number }) => NativeFaceDetectorInstance;
        }).FaceDetector;
        this.detector = new Ctor({ fastMode: true, maxDetectedFaces: 1 });
      } catch {
        this.detector = null;
      }
    }
  }

  isSupported(): boolean {
    return this.detector !== null;
  }

  async detectFrame(
    video: HTMLVideoElement,
    dstW: number,
    dstH: number,
    mirrored: boolean,
    nowMs: number,
    audioEnergy = 0
  ): Promise<{ anchor: FaceAnchorPoint | null; lost: boolean }> {
    if (!this.detector || this.busy || !this.smoother.shouldSample(nowMs)) {
      return { anchor: null, lost: false };
    }
    const srcW = video.videoWidth;
    const srcH = video.videoHeight;
    if (!srcW || !srcH) return { anchor: null, lost: true };

    this.busy = true;
    try {
      const faces = await this.detector.detect(video);
      const first = faces[0];
      if (!first?.boundingBox) {
        return this.smoother.update(null, nowMs);
      }
      const box = first.boundingBox;
      const centerNormX = (box.x + box.width / 2) / srcW;
      const centerNormY = (box.y + box.height / 2) / srcH;

      // Prefer real mouth landmark when available
      const mouthLm = first.landmarks?.find((l) => (l.type || '').toLowerCase() === 'mouth');
      const mouthPt = mouthLm?.locations?.[0] ?? mouthLm?.location;
      const mouthNormX = mouthPt ? mouthPt.x / srcW : (box.x + box.width / 2) / srcW;
      const mouthNormY = mouthPt ? mouthPt.y / srcH : (box.y + box.height * 0.78) / srcH;

      const mappedCenter = mapFaceLandmarkToCanvas(
        centerNormX,
        centerNormY,
        srcW,
        srcH,
        dstW,
        dstH,
        mirrored
      );
      const mappedMouth = mapFaceLandmarkToCanvas(
        mouthNormX,
        mouthNormY,
        srcW,
        srcH,
        dstW,
        dstH,
        mirrored
      );

      const pose = estimateHeadPoseFromFace(
        box,
        srcW,
        srcH,
        mappedCenter,
        mirrored,
        first.landmarks,
        audioEnergy
      );

      return this.smoother.update(
        {
          x: mappedCenter.x,
          y: mappedCenter.y,
          mouthX: mappedMouth.x,
          mouthY: mappedMouth.y,
          scale: Math.max(0.1, Math.min(0.8, box.width / srcW)),
          ...pose,
        },
        nowMs
      );
    } catch {
      return this.smoother.update(null, nowMs);
    } finally {
      this.busy = false;
    }
  }

  dispose(): void {
    this.smoother.reset();
    this.detector = null;
  }
}
