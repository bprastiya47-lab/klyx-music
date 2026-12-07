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
 * Supports full 1080p HD at 60fps or 30fps without degrading facial sharpness.
 */
export function buildCameraConstraints(
  facingMode: CameraFacingMode,
  tier: CameraConstraintTier,
  includeMic = false,
  prefer60Fps = false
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
        frameRate: prefer60Fps ? { ideal: 60, max: 60 } : { ideal: 30, max: 60 },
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
        frameRate: prefer60Fps ? { ideal: 60, max: 60 } : { ideal: 30 },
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
  startTier: CameraConstraintTier = '1080p',
  prefer60Fps = false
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
      const stream = await gum(buildCameraConstraints(facingMode, tier, false, prefer60Fps));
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

// ============================================================================
// Lip-Sync Studio Mode — Bluetooth Latency Compensation & Speed Rate Math
// ============================================================================

export type LipSyncSpeedRate = 0.5 | 1 | 1.5;
export const LIP_SYNC_SPEEDS: readonly LipSyncSpeedRate[] = [0.5, 1, 1.5];

export interface BluetoothLatencyEstimate {
  latencyMs: number;
  source: 'audio-context' | 'bluetooth-heuristic' | 'default';
  isLikelyBluetooth: boolean;
  label: string;
}

const BLUETOOTH_DEVICE_REGEX =
  /(bluetooth|airpods|buds|tws|headset|hands-free|a2dp|sony\s?(wh|wf)|bose|jbl|anker|beats|marshall|jabra|sennheiser|freebuds|earbuds)/i;

/**
 * Estimates hardware audio output latency (including Bluetooth A2DP delay) using
 * WebAudio `outputLatency + baseLatency` and optional audio output device labels.
 */
export function estimateAudioOutputLatencyMs(
  audioCtx?: Partial<Pick<AudioContext, 'outputLatency' | 'baseLatency'>> | null,
  audioDeviceLabel?: string
): BluetoothLatencyEstimate {
  const labelText = (audioDeviceLabel || '').trim();
  const isBtLabel = Boolean(labelText && BLUETOOTH_DEVICE_REGEX.test(labelText));

  const rawOutSec =
    typeof audioCtx?.outputLatency === 'number' && Number.isFinite(audioCtx.outputLatency) && audioCtx.outputLatency > 0
      ? audioCtx.outputLatency
      : 0;
  const rawBaseSec =
    typeof audioCtx?.baseLatency === 'number' && Number.isFinite(audioCtx.baseLatency) && audioCtx.baseLatency > 0
      ? audioCtx.baseLatency
      : 0;

  if (rawOutSec > 0) {
    const measuredMs = Math.round(Math.min(500, Math.max(10, (rawOutSec + rawBaseSec) * 1000)));
    const isLikelyBluetooth = isBtLabel || measuredMs >= 110;
    return {
      latencyMs: measuredMs,
      source: 'audio-context',
      isLikelyBluetooth,
      label: isLikelyBluetooth
        ? `Bluetooth terdeteksi (~${measuredMs} ms)`
        : `Output audio (~${measuredMs} ms)`,
    };
  }

  if (isBtLabel) {
    return {
      latencyMs: 145,
      source: 'bluetooth-heuristic',
      isLikelyBluetooth: true,
      label: 'Kompensasi Bluetooth (~145 ms)',
    };
  }

  const fallbackMs = rawBaseSec > 0 ? Math.round(Math.max(25, rawBaseSec * 1000 + 20)) : 35;
  return {
    latencyMs: fallbackMs,
    source: 'default',
    isLikelyBluetooth: false,
    label: `Speaker / Kabel (~${fallbackMs} ms)`,
  };
}

/**
 * Probes `navigator.mediaDevices.enumerateDevices()` safely for active Bluetooth audio outputs.
 */
export async function detectAudioOutputLatencyEstimate(
  audioCtx?: Partial<Pick<AudioContext, 'outputLatency' | 'baseLatency'>> | null
): Promise<BluetoothLatencyEstimate> {
  let activeLabel = '';
  try {
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const btOutput = devices.find(
        (d) => d.kind === 'audiooutput' && BLUETOOTH_DEVICE_REGEX.test(d.label || '')
      );
      if (btOutput) {
        activeLabel = btOutput.label;
      } else {
        const defaultOut = devices.find((d) => d.kind === 'audiooutput' && d.label);
        if (defaultOut) activeLabel = defaultOut.label;
      }
    }
  } catch {
    // Permission or sandbox restricted; fall back to AudioContext estimate
  }
  return estimateAudioOutputLatencyMs(audioCtx, activeLabel);
}

/**
 * Computes the latency-compensated & speed-scaled lyric/song clock during Lip-Sync recording.
 * When Bluetooth delays speaker output by `latencyMs`, the visual lyric cue stays synchronized
 * with what the singer actually hears so lip movement matches the muxed original track.
 */
export function computeLipSyncLyricClockMs(
  rawElapsedMs: number,
  latencyCompensationMs: number,
  speedRate: LipSyncSpeedRate = 1
): number {
  const safeSpeed = speedRate > 0 ? speedRate : 1;
  const clampedLatency = Math.max(0, Math.min(600, latencyCompensationMs));
  return Math.max(0, rawElapsedMs * safeSpeed - clampedLatency);
}

/**
 * Computes the exact wall-clock capture duration required to cover `targetClipSec` of song
 * at the chosen Lip-Sync recording speed (`0.5x`, `1x`, `1.5x`).
 */
export function computeLipSyncWallDurationSec(
  targetClipSec: number,
  speedRate: LipSyncSpeedRate = 1
): number {
  const safeSpeed = speedRate > 0 ? speedRate : 1;
  return Number((Math.max(1, targetClipSec) / safeSpeed).toFixed(2));
}

/**
 * Computes frame-accurate song start offset (in seconds) for audio muxing after Lip-Sync capture.
 */
export function computeLipSyncMuxStartSec(
  songStartSec: number,
  latencyCompensationMs: number,
  speedRate: LipSyncSpeedRate = 1
): number {
  const safeSpeed = speedRate > 0 ? speedRate : 1;
  const clampedLatencySec = Math.max(0, Math.min(0.6, latencyCompensationMs / 1000));
  return Math.max(0, Number((songStartSec + clampedLatencySec * (safeSpeed >= 1 ? 1 : safeSpeed)).toFixed(3)));
}

// ============================================================================
// HD Live Photo — 1.5s Pre-Shutter + 1.5s Post-Shutter Rolling Ring Buffer
// ============================================================================

export const LIVE_PHOTO_PRE_MS = 1500;
export const LIVE_PHOTO_POST_MS = 1500;
export const LIVE_PHOTO_TOTAL_MS = LIVE_PHOTO_PRE_MS + LIVE_PHOTO_POST_MS;

export interface LivePhotoChunk {
  blob: Blob;
  timestampMs: number;
  isHeader?: boolean;
}

export interface LivePhotoCaptureResult {
  stillDataUrl: string;
  stillBlob: Blob | null;
  videoBlob: Blob;
  videoMime: string;
  durationMs: number;
  preDurationMs: number;
  postDurationMs: number;
  chunkCount: number;
}

/**
 * Rolling ring buffer for HD Live Photos:
 * - Retains the WebM/MP4 initialization header chunk (chunk 0) plus the last `1500ms` of chunks.
 * - On shutter press, locks the pre-shutter chunks, waits `1500ms` for post-shutter motion+audio,
 *   and seals a complete 3-second looping video alongside the crisp HD still image.
 */
export class LivePhotoRingBuffer {
  private headerChunk: LivePhotoChunk | null = null;
  private rollingChunks: LivePhotoChunk[] = [];
  private readonly preWindowMs: number;
  private readonly postWindowMs: number;
  private readonly mimeType: string;
  private disposed = false;

  constructor(
    mimeType = 'video/webm',
    preWindowMs = LIVE_PHOTO_PRE_MS,
    postWindowMs = LIVE_PHOTO_POST_MS
  ) {
    this.mimeType = mimeType;
    this.preWindowMs = Math.max(300, preWindowMs);
    this.postWindowMs = Math.max(300, postWindowMs);
  }

  pushChunk(blob: Blob, timestampMs: number): void {
    if (this.disposed || !blob || blob.size === 0) return;
    if (!this.headerChunk) {
      this.headerChunk = { blob, timestampMs, isHeader: true };
      return;
    }
    this.rollingChunks.push({ blob, timestampMs });
    this.prune(timestampMs);
  }

  private prune(nowMs: number): void {
    // Retain full pre + post Live Photo span so post-shutter chunks never evict the 1.5s pre-shutter window
    const cutoff = nowMs - (this.preWindowMs + this.postWindowMs + 300);
    while (this.rollingChunks.length > 0 && this.rollingChunks[0].timestampMs < cutoff) {
      this.rollingChunks.shift();
    }
    // Hard cap to prevent runaway RAM if timestamps stall
    if (this.rollingChunks.length > 64) {
      this.rollingChunks.splice(0, this.rollingChunks.length - 64);
    }
  }

  /**
   * Returns all chunks covering `[shutterMs - preWindowMs, shutterMs + postWindowMs]`,
   * always prefixed by the container header chunk so the resulting video Blob is playable.
   */
  assembleWindow(shutterMs: number): {
    blob: Blob;
    chunkCount: number;
    preDurationMs: number;
    postDurationMs: number;
  } {
    const minTs = shutterMs - this.preWindowMs;
    const maxTs = shutterMs + this.postWindowMs;
    const inWindow = this.rollingChunks.filter((c) => c.timestampMs >= minTs && c.timestampMs <= maxTs);

    const parts: Blob[] = [];
    if (this.headerChunk) {
      parts.push(this.headerChunk.blob);
    }
    for (const c of inWindow) {
      parts.push(c.blob);
    }

    const earliest = inWindow.length > 0 ? inWindow[0].timestampMs : shutterMs;
    const latest = inWindow.length > 0 ? inWindow[inWindow.length - 1].timestampMs : shutterMs;

    return {
      blob: new Blob(parts, { type: this.mimeType }),
      chunkCount: parts.length,
      preDurationMs: Math.max(0, Math.min(this.preWindowMs, Math.round(shutterMs - earliest))),
      postDurationMs: Math.max(0, Math.min(this.postWindowMs, Math.round(latest - shutterMs))),
    };
  }

  getBufferedCount(): number {
    return (this.headerChunk ? 1 : 0) + this.rollingChunks.length;
  }

  getMimeType(): string {
    return this.mimeType;
  }

  clear(): void {
    this.headerChunk = null;
    this.rollingChunks = [];
  }

  dispose(): void {
    this.disposed = true;
    this.clear();
  }
}
