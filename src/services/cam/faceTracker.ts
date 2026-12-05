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
};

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
 * Adaptive exponential / One-Euro-style anchor smoother with lost-face >400ms smooth return
 * to static anchor and <=15 Hz throttle guard (K27).
 */
export class FaceAnchorSmoother {
  private current: FaceAnchorPoint | null = null;
  private lastDetectedAtMs = -Infinity;
  private lastSampleAtMs = -Infinity;
  private readonly alpha: number;

  constructor(alpha = 0.28) {
    this.alpha = Math.max(0.05, Math.min(0.9, alpha));
  }

  shouldSample(nowMs: number): boolean {
    return nowMs - this.lastSampleAtMs >= FACE_TRACKER_MIN_INTERVAL_MS;
  }

  /**
   * Feeds a new detection (or `null` when no face is found at `nowMs`).
   * - While detected: exponentially smooths coordinates.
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
        this.current = { ...detected };
      } else {
        const a = this.alpha;
        this.current = {
          x: this.current.x + (detected.x - this.current.x) * a,
          y: this.current.y + (detected.y - this.current.y) * a,
          mouthX: this.current.mouthX + (detected.mouthX - this.current.mouthX) * a,
          mouthY: this.current.mouthY + (detected.mouthY - this.current.mouthY) * a,
          scale: this.current.scale + (detected.scale - this.current.scale) * a,
        };
      }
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
    this.current = {
      x: this.current.x + (STATIC_FALLBACK_ANCHOR.x - this.current.x) * returnAlpha,
      y: this.current.y + (STATIC_FALLBACK_ANCHOR.y - this.current.y) * returnAlpha,
      mouthX: this.current.mouthX + (STATIC_FALLBACK_ANCHOR.mouthX - this.current.mouthX) * returnAlpha,
      mouthY: this.current.mouthY + (STATIC_FALLBACK_ANCHOR.mouthY - this.current.mouthY) * returnAlpha,
      scale: this.current.scale + (STATIC_FALLBACK_ANCHOR.scale - this.current.scale) * returnAlpha,
    };
    return { anchor: { ...this.current }, lost: true };
  }

  reset(): void {
    this.current = null;
    this.lastDetectedAtMs = -Infinity;
    this.lastSampleAtMs = -Infinity;
  }
}

interface NativeFaceDetectorInstance {
  detect: (
    image: HTMLVideoElement | HTMLCanvasElement | ImageBitmap
  ) => Promise<Array<{ boundingBox: { x: number; y: number; width: number; height: number } }>>;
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
    nowMs: number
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
      const mouthNormX = (box.x + box.width / 2) / srcW;
      const mouthNormY = (box.y + box.height * 0.78) / srcH;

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

      return this.smoother.update(
        {
          x: mappedCenter.x,
          y: mappedCenter.y,
          mouthX: mappedMouth.x,
          mouthY: mappedMouth.y,
          scale: Math.max(0.1, Math.min(0.8, box.width / srcW)),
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
