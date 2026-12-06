/**
 * KLYX Cam — Camera Capture Ladder, Real Quality Inspector, Error Classifier,
 * 9:16 Cover-Crop Math, Recording FSM, & Thermal/FPS Degradation Ladder (K24, K28–K31).
 */

export type CameraFacingMode = 'user' | 'environment';
export type CameraConstraintTier = '1080p' | '720p' | 'default';
export type CamAspectRatio = '9:16' | '4:5' | '1:1' | '16:9';

export const CAM_ASPECT_RATIOS: ReadonlyArray<{
  id: CamAspectRatio;
  label: string;
  hint: string;
  cssClass: string;
}> = [
  { id: '9:16', label: '9:16', hint: 'Reels/TikTok', cssClass: 'aspect-[9/16] h-full max-h-[64dvh]' },
  { id: '4:5', label: '4:5', hint: 'IG Feed', cssClass: 'aspect-[4/5] h-full max-h-[64dvh]' },
  { id: '1:1', label: '1:1', hint: 'Square', cssClass: 'aspect-square h-full max-h-[56dvh]' },
  { id: '16:9', label: '16:9', hint: 'Landscape', cssClass: 'aspect-video w-full max-w-[680px]' },
];

export function getCamAspectDimensions(
  aspect: CamAspectRatio,
  level: 'full' | 'balanced' | 'eco' = 'full'
): { width: number; height: number } {
  const eco = level === 'eco';
  switch (aspect) {
    case '4:5':
      return eco ? { width: 720, height: 900 } : { width: 1080, height: 1350 };
    case '1:1':
      return eco ? { width: 720, height: 720 } : { width: 1080, height: 1080 };
    case '16:9':
      return eco ? { width: 1280, height: 720 } : { width: 1920, height: 1080 };
    case '9:16':
    default:
      return eco ? { width: 720, height: 1280 } : { width: 1080, height: 1920 };
  }
}

export type CameraErrorCode =
  | 'PERMISSION_DENIED'
  | 'NO_CAMERA'
  | 'IN_USE'
  | 'INSECURE_CONTEXT'
  | 'OVERCONSTRAINED'
  | 'UNKNOWN';

export interface ClassifiedCameraError {
  code: CameraErrorCode;
  title: string;
  message: string;
  actionLabel: string;
}

export interface CameraCapabilitiesInfo {
  torchSupported: boolean;
  focusSupported: boolean;
  zoomRange: { min: number; max: number } | null;
}

export interface CoverCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export type CamRecordState = 'idle' | 'ready' | 'countdown' | 'recording' | 'preview';
export type CamRecordEvent =
  | { type: 'CAMERA_READY' }
  | { type: 'START_COUNTDOWN' }
  | { type: 'COUNTDOWN_DONE' }
  | { type: 'CANCEL_COUNTDOWN' }
  | { type: 'STOP_RECORD' }
  | { type: 'RETAKE' }
  | { type: 'RESET' };

export const CAM_CONSTRAINT_LADDER: readonly CameraConstraintTier[] = ['1080p', '720p', 'default'];

/**
 * Pure constraint builder for the 1080p -> 720p -> default capture fallback ladder (K24).
 */
export function buildCameraConstraints(
  facingMode: CameraFacingMode,
  tier: CameraConstraintTier,
  includeMic = false
): MediaStreamConstraints {
  const audio: boolean | MediaTrackConstraints = includeMic
    ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    : false;

  if (tier === '1080p') {
    return {
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30, max: 60 },
      },
      audio,
    };
  }
  if (tier === '720p') {
    return {
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30 },
      },
      audio,
    };
  }
  return {
    video: { facingMode },
    audio,
  };
}

/**
 * Formats the REAL camera stream resolution & frame rate directly from `track.getSettings()`.
 * Never fabricates "HD" or "4K" when hardware provides lower resolution (K24).
 */
export function formatRealCameraQuality(
  settings: Partial<Pick<MediaTrackSettings, 'width' | 'height' | 'frameRate'>> | null | undefined
): string {
  if (!settings) return 'Kamera aktif';
  const w = typeof settings.width === 'number' && settings.width > 0 ? Math.round(settings.width) : 0;
  const h = typeof settings.height === 'number' && settings.height > 0 ? Math.round(settings.height) : 0;
  const fps =
    typeof settings.frameRate === 'number' && settings.frameRate > 0
      ? Math.round(settings.frameRate)
      : 0;
  if (!w || !h) {
    return fps > 0 ? `${fps} fps` : 'Kamera aktif';
  }
  const shortSide = Math.min(w, h);
  const resLabel = shortSide >= 1080 ? '1080p' : shortSide >= 720 ? '720p' : `${shortSide}p`;
  return fps > 0 ? `${resLabel} · ${fps} fps` : resLabel;
}

/**
 * Inspects optional hardware capabilities (torch, focus, zoom) safely via `track.getCapabilities()`.
 */
export function inspectCameraCapabilities(track: MediaStreamTrack | null | undefined): CameraCapabilitiesInfo {
  const empty: CameraCapabilitiesInfo = {
    torchSupported: false,
    focusSupported: false,
    zoomRange: null,
  };
  if (!track || typeof track.getCapabilities !== 'function') return empty;
  try {
    const caps = track.getCapabilities() as MediaTrackCapabilities & {
      torch?: boolean;
      focusMode?: string[];
      zoom?: { min: number; max: number };
    };
    return {
      torchSupported: Boolean(caps?.torch),
      focusSupported: Array.isArray(caps?.focusMode) && caps.focusMode.length > 0,
      zoomRange:
        caps?.zoom && typeof caps.zoom.min === 'number' && typeof caps.zoom.max === 'number'
          ? { min: caps.zoom.min, max: caps.zoom.max }
          : null,
    };
  } catch {
    return empty;
  }
}

/**
 * Classifies browser/OS camera errors into actionable Indonesian states (K29).
 */
export function classifyCameraError(err: unknown, isSecureContext = true): ClassifiedCameraError {
  if (!isSecureContext) {
    return {
      code: 'INSECURE_CONTEXT',
      title: 'Koneksi tidak aman (HTTPS diperlukan)',
      message:
        'Kamera hanya bisa diakses lewat HTTPS atau localhost. Buka KLYX melalui tautan HTTPS resmi.',
      actionLabel: 'Mengerti',
    };
  }

  const name =
    err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
  const msg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message: unknown }).message)
      : String(err || '');
  const lower = `${name} ${msg}`.toLowerCase();

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    lower.includes('permission') ||
    lower.includes('denied')
  ) {
    return {
      code: 'PERMISSION_DENIED',
      title: 'Izin kamera ditolak',
      message:
        'Aktifkan izin Kamera (dan Mikrofon jika merekam suara) di pengaturan browser atau perangkat Anda.',
      actionLabel: 'Aktifkan Kamera / Coba Minta Izin Lagi',
    };
  }

  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    lower.includes('no camera') ||
    lower.includes('requested device not found')
  ) {
    return {
      code: 'NO_CAMERA',
      title: 'Kamera tidak ditemukan',
      message: 'Tidak ada perangkat kamera yang terdeteksi pada perangkat ini.',
      actionLabel: 'Periksa Ulang',
    };
  }

  if (
    name === 'NotReadableError' ||
    name === 'TrackStartError' ||
    lower.includes('in use') ||
    lower.includes('could not start video source')
  ) {
    return {
      code: 'IN_USE',
      title: 'Kamera sedang dipakai aplikasi lain',
      message:
        'Tutup aplikasi lain yang menggunakan kamera (mis. panggilan video atau kamera sistem), lalu coba lagi.',
      actionLabel: 'Coba Lagi',
    };
  }

  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return {
      code: 'OVERCONSTRAINED',
      title: 'Resolusi kamera tidak didukung',
      message: 'Kamera perangkat tidak mendukung resolusi yang diminta. Mencoba mode standar...',
      actionLabel: 'Gunakan Mode Standar',
    };
  }

  return {
    code: 'UNKNOWN',
    title: 'Kamera gagal dibuka',
    message: msg || 'Terjadi kendala saat mengakses kamera perangkat.',
    actionLabel: 'Coba Lagi',
  };
}

/**
 * Opens camera following the 1080p -> 720p -> default fallback ladder.
 */
export async function openCameraWithLadder(
  facingMode: CameraFacingMode,
  includeMic = false,
  getUserMediaFn?: (constraints: MediaStreamConstraints) => Promise<MediaStream>,
  startTier: CameraConstraintTier = '1080p'
): Promise<{ stream: MediaStream; tier: CameraConstraintTier; qualityLabel: string }> {
  const gum =
    getUserMediaFn ??
    (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia
      ? (c: MediaStreamConstraints) => navigator.mediaDevices.getUserMedia(c)
      : null);

  if (!gum) {
    throw Object.assign(new Error('getUserMedia tidak tersedia pada browser ini.'), {
      name: 'NotFoundError',
    });
  }

  const startIdx = Math.max(0, CAM_CONSTRAINT_LADDER.indexOf(startTier));
  const tiersToTry = CAM_CONSTRAINT_LADDER.slice(startIdx);

  let lastError: unknown = null;
  for (const tier of tiersToTry) {
    try {
      // ALWAYS request video-only first (`audio: false`) so blocked/missing mic NEVER triggers false camera denial
      const stream = await gum(buildCameraConstraints(facingMode, tier, false));
      if (includeMic) {
        try {
          const micStream = await gum({
            video: false,
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          });
          for (const audioTrack of micStream.getAudioTracks()) {
            stream.addTrack(audioTrack);
          }
        } catch {
          // Non-fatal: keep live video feed running even if microphone is unavailable/denied
        }
      }
      const videoTrack = stream.getVideoTracks()[0];
      const settings = videoTrack && typeof videoTrack.getSettings === 'function'
        ? videoTrack.getSettings()
        : null;
      return {
        stream,
        tier,
        qualityLabel: formatRealCameraQuality(settings),
      };
    } catch (err) {
      lastError = err;
      const classified = classifyCameraError(err, true);
      // Do not keep retrying permission denial or missing hardware across lower tiers
      if (classified.code === 'PERMISSION_DENIED' || classified.code === 'NO_CAMERA') {
        throw err;
      }
    }
  }
  // Final ultra-compatible fallback: bare { video: true, audio: false }
  try {
    const fallbackStream = await gum({ video: true, audio: false });
    if (includeMic) {
      try {
        const micStream = await gum({
          video: false,
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        for (const audioTrack of micStream.getAudioTracks()) {
          fallbackStream.addTrack(audioTrack);
        }
      } catch {
        // Non-fatal
      }
    }
    const videoTrack = fallbackStream.getVideoTracks()[0];
    const settings =
      videoTrack && typeof videoTrack.getSettings === 'function' ? videoTrack.getSettings() : null;
    return {
      stream: fallbackStream,
      tier: 'default',
      qualityLabel: formatRealCameraQuality(settings),
    };
  } catch (fallbackErr) {
    throw lastError ?? fallbackErr ?? new Error('Gagal membuka kamera.');
  }
}

/**
 * Stops every track in a MediaStream safely (required on modal close & `visibilitychange`, K24).
 */
export function stopMediaStream(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore track already ended
    }
  }
}

/**
 * Pure 9:16 cover-crop geometry: centers and crops source dimensions to fill destination
 * without distortion or black bars (K25).
 */
export function computeCoverCropRect(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): CoverCropRect {
  const safeSrcW = Math.max(1, srcW);
  const safeSrcH = Math.max(1, srcH);
  const safeDstW = Math.max(1, dstW);
  const safeDstH = Math.max(1, dstH);

  const srcAspect = safeSrcW / safeSrcH;
  const dstAspect = safeDstW / safeDstH;

  if (srcAspect > dstAspect) {
    // Source is wider than destination -> crop left & right
    const sw = safeSrcH * dstAspect;
    const sx = (safeSrcW - sw) / 2;
    return { sx, sy: 0, sw, sh: safeSrcH };
  }
  // Source is taller than destination -> crop top & bottom
  const sh = safeSrcW / dstAspect;
  const sy = (safeSrcH - sh) / 2;
  return { sx: 0, sy, sw: safeSrcW, sh };
}

/**
 * Pure recording FSM reducer: `idle -> ready -> countdown -> recording -> preview` (K28).
 */
export function camRecordReducer(state: CamRecordState, event: CamRecordEvent): CamRecordState {
  switch (event.type) {
    case 'CAMERA_READY':
      return state === 'idle' ? 'ready' : state;
    case 'START_COUNTDOWN':
      return state === 'ready' ? 'countdown' : state;
    case 'CANCEL_COUNTDOWN':
      return state === 'countdown' ? 'ready' : state;
    case 'COUNTDOWN_DONE':
      return state === 'countdown' || state === 'ready' ? 'recording' : state;
    case 'STOP_RECORD':
      return state === 'recording' ? 'preview' : state;
    case 'RETAKE':
      return state === 'preview' ? 'ready' : state;
    case 'RESET':
      return 'idle';
    default:
      return state;
  }
}

export interface CamPerformanceTier {
  level: 'full' | 'balanced' | 'eco';
  targetWidth: number;
  targetHeight: number;
  videoBitsPerSecond: number;
  enableBloomAndGrain: boolean;
  particleMultiplier: number;
  warningMessage: string | null;
}

/**
 * Selects optimal video bitrate & degrades render load automatically when FPS drops (K31).
 */
export function evaluateCamPerformance(measuredFps: number, recordingDurationSec = 0): CamPerformanceTier {
  if (measuredFps > 0 && measuredFps < 18) {
    return {
      level: 'eco',
      targetWidth: 720,
      targetHeight: 1280,
      videoBitsPerSecond: 3_500_000,
      enableBloomAndGrain: false,
      particleMultiplier: 0.4,
      warningMessage:
        'FPS kamera turun (<18 fps). Efek berat dikurangi & resolusi disesuaikan ke 720p agar tetap lancar.',
    };
  }
  if ((measuredFps > 0 && measuredFps < 25) || recordingDurationSec >= 45) {
    return {
      level: 'balanced',
      targetWidth: 1080,
      targetHeight: 1920,
      videoBitsPerSecond: 6_000_000,
      enableBloomAndGrain: false,
      particleMultiplier: 0.7,
      warningMessage:
        recordingDurationSec >= 45
          ? 'Rekaman panjang: efek ringan diaktifkan agar perangkat tidak cepat panas.'
          : null,
    };
  }
  return {
    level: 'full',
    targetWidth: 1080,
    targetHeight: 1920,
    videoBitsPerSecond: 8_000_000,
    enableBloomAndGrain: true,
    particleMultiplier: 1,
    warningMessage: null,
  };
}
