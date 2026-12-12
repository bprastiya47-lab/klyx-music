import { stopMediaStream } from './cameraCapture';
import type { CamColorPresetId } from './camCompositor';

export type CamProCaptureMode = 'video' | 'multi-clip' | 'photo';
export type CamTimerOption = 0 | 3 | 5 | 10;

export const CAM_TIMER_OPTIONS: readonly CamTimerOption[] = [0, 3, 5, 10];

export interface CamNaturalFilmFilter {
  id: string;
  label: string;
  subtitle: string;
  colorPresetId: CamColorPresetId;
  exposureBias: number;
}

/**
 * 6 curated natural film color filters for ReFourX Cam Pro (zero neon clutter).
 * Each maps cleanly onto CamWebGLColorGrader / Canvas 2D fallback presets.
 */
export const CAM_NATURAL_FILM_FILTERS: readonly CamNaturalFilmFilter[] = [
  {
    id: 'natural-clean',
    label: 'Natural Clean',
    subtitle: 'Warna kulit akurat',
    colorPresetId: 'natural',
    exposureBias: 0,
  },
  {
    id: 'twilight-35mm',
    label: '35mm Twilight',
    subtitle: 'Biru senja lembut',
    colorPresetId: 'cool-night',
    exposureBias: -0.15,
  },
  {
    id: 'portra-warm',
    label: 'Kodak Portra',
    subtitle: 'Hangat analog natural',
    colorPresetId: 'warm-film',
    exposureBias: 0.1,
  },
  {
    id: 'matte-bw',
    label: 'Matte B&W',
    subtitle: 'Monokrom editorial',
    colorPresetId: 'bw-hifi',
    exposureBias: -0.1,
  },
  {
    id: 'lofi-dream',
    label: 'Soft Dreamy',
    subtitle: 'Halation lembut lo-fi',
    colorPresetId: 'soft-skin-glow',
    exposureBias: 0.15,
  },
  {
    id: 'dusk-cinema',
    label: 'Dusk Cinema',
    subtitle: 'Kontras perak film',
    colorPresetId: 'silvertone-film',
    exposureBias: -0.2,
  },
];

/** 15fps face-detection throttle (~67ms) paired with smooth 60fps lerp interpolation. */
export const FACE_TRACKER_THROTTLE_MS = 67;

export interface FacePoseState {
  x: number;
  y: number;
  scale: number;
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
}

/**
 * Linearly interpolates between two 15fps face poses at 60fps display cadence.
 */
export function interpolateFacePose(
  prev: FacePoseState,
  next: FacePoseState,
  alpha: number
): FacePoseState {
  const t = Math.max(0, Math.min(1, alpha));
  const lerp = (a: number, b: number) => a + (b - a) * t;
  return {
    x: lerp(prev.x, next.x),
    y: lerp(prev.y, next.y),
    scale: lerp(prev.scale, next.scale),
    yawDeg: lerp(prev.yawDeg, next.yawDeg),
    pitchDeg: lerp(prev.pitchDeg, next.pitchDeg),
    rollDeg: lerp(prev.rollDeg, next.rollDeg),
  };
}

/**
 * Safe WebGL2 feature detection so non-WebGL2 devices degrade cleanly to Canvas 2D compositor.
 */
export function isWebGl2Supported(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    return Boolean(gl);
  } catch {
    return false;
  }
}

/**
 * Safely toggles hardware camera torch/flash via MediaStreamTrack constraints.
 */
export async function applyCameraTorch(
  track: MediaStreamTrack | null | undefined,
  enabled: boolean
): Promise<boolean> {
  if (!track || typeof track.applyConstraints !== 'function') return false;
  try {
    await track.applyConstraints({
      advanced: [{ torch: enabled } as MediaTrackConstraintSet],
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Safely adjusts hardware camera exposure compensation (-2.0 .. +2.0 EV) when supported.
 */
export async function applyCameraExposure(
  track: MediaStreamTrack | null | undefined,
  ev: number
): Promise<boolean> {
  if (!track || typeof track.applyConstraints !== 'function') return false;
  const clamped = Math.max(-2, Math.min(2, ev));
  try {
    await track.applyConstraints({
      advanced: [{ exposureCompensation: clamped } as MediaTrackConstraintSet],
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Computes normalized 0..1 microphone VU level from time-domain PCM bytes (0..255).
 */
export function computeMicVuLevel(timeDomainBytes: ArrayLike<number>): number {
  const len = timeDomainBytes.length;
  if (!len) return 0;
  let sumSq = 0;
  for (let i = 0; i < len; i++) {
    const centered = (Number(timeDomainBytes[i]) - 128) / 128;
    sumSq += centered * centered;
  }
  const rms = Math.sqrt(sumSq / len);
  return Math.max(0, Math.min(1, rms * 2.4));
}

/**
 * Captures the current composited Cam canvas (camera + natural film filter + upright lyrics)
 * as a crisp PNG photo blob for Single Photo + Lyric Overlay mode.
 */
export function captureCamPhotoWithLyricBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png', 0.96);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Guarantees every MediaStreamTrack is stopped so camera/mic hardware indicator turns off immediately.
 */
export function stopAllCameraTracks(stream: MediaStream | null | undefined): number {
  if (!stream) return 0;
  const tracks = typeof stream.getTracks === 'function' ? stream.getTracks() : [];
  const count = tracks.length;
  stopMediaStream(stream);
  return count;
}

export interface CamMultiClipSegment {
  id: string;
  objectUrl: string;
  blob: Blob;
  durationSec: number;
  mimeType: string;
}
