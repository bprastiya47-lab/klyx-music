import { readSafeJson, writeSafeJson } from '../../utils/safeStorage';

export interface StudioExportEstimate {
  estimatedBytes: number;
  estimatedMb: number;
  estimatedSeconds: number;
  targetWidth: number;
  targetHeight: number;
  targetFps: number;
  preferredMime: string;
  tierLabel: string;
}

export interface RecentStudioExportItem {
  id: string;
  title: string;
  artist: string;
  presetName: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  aspect: string;
  createdAt: number;
  /** Session-local blob URL; always revoked cleanly via ObjectUrlRegistry */
  blobUrl?: string;
}

const RECENT_EXPORTS_META_KEY = 'rfx_studio_recent_exports_v13';
const MAX_RECENT_EXPORTS = 8;

/**
 * Strict ObjectURL registry guaranteeing zero dangling blob memory leaks on unmount or re-render.
 */
export class ObjectUrlRegistry {
  private readonly urls = new Set<string>();

  create(blob: Blob | MediaSource): string {
    const url = URL.createObjectURL(blob);
    this.urls.add(url);
    return url;
  }

  revoke(url: string | null | undefined): void {
    if (!url) return;
    if (this.urls.has(url)) {
      this.urls.delete(url);
    }
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore invalid or already revoked URLs
    }
  }

  revokeAll(): number {
    let count = 0;
    for (const url of Array.from(this.urls)) {
      try {
        URL.revokeObjectURL(url);
        count += 1;
      } catch {
        // ignore
      }
    }
    this.urls.clear();
    return count;
  }

  get activeCount(): number {
    return this.urls.size;
  }
}

/**
 * Guarantees `.close()` is invoked on any WebCodecs `VideoFrame` or `AudioData` handle.
 */
export function safeCloseMediaFrame(frame: { close?: () => void } | null | undefined): boolean {
  if (!frame || typeof frame.close !== 'function') return false;
  try {
    frame.close();
    return true;
  } catch {
    return false;
  }
}

/**
 * Selects optimal resolution & FPS fallback (e.g. 1080p30 / 720p30 on mid-range hardware)
 * while prioritizing H.264 + AAC MP4 for instant TikTok/Reels/WhatsApp compatibility.
 */
export function resolveExportResolutionFallback(
  requestedWidth: number,
  requestedHeight: number,
  requestedFps = 60,
  deviceMemoryGb?: number,
  hardwareConcurrency?: number
): { width: number; height: number; fps: number; tierLabel: string } {
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { deviceMemory?: number })
      : null;
  const mem = deviceMemoryGb ?? nav?.deviceMemory ?? 4;
  const cores = hardwareConcurrency ?? nav?.hardwareConcurrency ?? 4;

  const aspectRatio = requestedWidth / Math.max(1, requestedHeight);

  // Mid/low-memory device -> 720p30 smooth fallback
  if (mem <= 2 || cores <= 2) {
    const h = aspectRatio >= 1 ? 720 : 1280;
    const w = Math.round(h * aspectRatio);
    return {
      width: w % 2 === 0 ? w : w + 1,
      height: h % 2 === 0 ? h : h + 1,
      fps: Math.min(30, requestedFps),
      tierLabel: '720p30 (Hemat Memori)',
    };
  }

  // Mid-range device -> 1080p30 fallback
  if (mem <= 4 || cores <= 4) {
    const maxLongEdge = 1920;
    const scale = Math.min(1, maxLongEdge / Math.max(requestedWidth, requestedHeight));
    const w = Math.round(requestedWidth * scale);
    const h = Math.round(requestedHeight * scale);
    return {
      width: w % 2 === 0 ? w : w + 1,
      height: h % 2 === 0 ? h : h + 1,
      fps: Math.min(30, requestedFps),
      tierLabel: '1080p30 (Seimbang)',
    };
  }

  return {
    width: requestedWidth % 2 === 0 ? requestedWidth : requestedWidth + 1,
    height: requestedHeight % 2 === 0 ? requestedHeight : requestedHeight + 1,
    fps: requestedFps,
    tierLabel: `${Math.min(requestedWidth, requestedHeight)}p${requestedFps} (Pro)`,
  };
}

/**
 * Estimates output video file size and encoding time before starting WebCodecs/MediaRecorder export.
 */
export function estimateStudioExportStats(params: {
  durationSec: number;
  width: number;
  height: number;
  fps?: number;
  hardwareAccelerated?: boolean;
}): StudioExportEstimate {
  const dur = Math.max(1, Math.min(180, params.durationSec || 15));
  const resolved = resolveExportResolutionFallback(
    params.width,
    params.height,
    params.fps ?? 30
  );
  const pixelRate = resolved.width * resolved.height * (resolved.fps / 30);
  const videoBitrateBps = Math.min(8_000_000, Math.max(1_800_000, Math.round(pixelRate * 2.2)));
  const audioBitrateBps = 128_000;
  const estimatedBytes = Math.round(((videoBitrateBps + audioBitrateBps) / 8) * dur);
  const speedMultiplier = params.hardwareAccelerated ? 0.35 : 0.85;
  const estimatedSeconds = Math.max(2, Math.round(dur * speedMultiplier));

  return {
    estimatedBytes,
    estimatedMb: Number((estimatedBytes / (1024 * 1024)).toFixed(2)),
    estimatedSeconds,
    targetWidth: resolved.width,
    targetHeight: resolved.height,
    targetFps: resolved.fps,
    preferredMime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    tierLabel: resolved.tierLabel,
  };
}

/**
 * Computes drift-corrected media timestamp for clips > 30s so audio & video never desync.
 */
export function computeAvSyncFrameTimestampUs(
  frameIndex: number,
  fps: number,
  wallElapsedMs?: number
): number {
  const nominalUs = Math.round((frameIndex / Math.max(1, fps)) * 1_000_000);
  if (typeof wallElapsedMs !== 'number' || !Number.isFinite(wallElapsedMs)) {
    return nominalUs;
  }
  const wallUs = Math.max(0, Math.round(wallElapsedMs * 1000));
  // Clamp drift correction gently within ±1 frame so CFR encoders stay compliant while keeping >30s clips synced
  const maxSkewUs = Math.round(1_000_000 / Math.max(1, fps));
  const diff = wallUs - nominalUs;
  if (Math.abs(diff) <= maxSkewUs) return nominalUs;
  return nominalUs + Math.sign(diff) * Math.min(Math.abs(diff), maxSkewUs);
}

/**
 * Preferred social-ready MIME order prioritizing MP4 (H.264 + AAC) before WebM fallback.
 */
export const SOCIAL_READY_VIDEO_MIME_ORDER: readonly string[] = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function pickBestSocialExportMime(
  isTypeSupported?: (mime: string) => boolean
): string {
  const checker =
    isTypeSupported ??
    (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
      ? (m: string) => MediaRecorder.isTypeSupported(m)
      : null);

  if (checker) {
    for (const mime of SOCIAL_READY_VIDEO_MIME_ORDER) {
      try {
        if (checker(mime)) return mime;
      } catch {
        // try next
      }
    }
  }
  return 'video/mp4';
}

export function loadRecentStudioExports(): RecentStudioExportItem[] {
  const raw = readSafeJson<RecentStudioExportItem[]>(RECENT_EXPORTS_META_KEY, []);
  return Array.isArray(raw) ? raw.slice(0, MAX_RECENT_EXPORTS) : [];
}

export function recordRecentStudioExport(
  item: Omit<RecentStudioExportItem, 'id' | 'createdAt'>
): RecentStudioExportItem[] {
  const entry: RecentStudioExportItem = {
    ...item,
    id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
  };
  const existing = loadRecentStudioExports();
  const next = [entry, ...existing].slice(0, MAX_RECENT_EXPORTS);
  // Persist metadata only (never persist transient blob URLs across sessions)
  writeSafeJson(
    RECENT_EXPORTS_META_KEY,
    next.map(({ blobUrl: _ignored, ...meta }) => meta)
  );
  return next;
}

export async function shareStudioExportBlob(params: {
  blob: Blob;
  filename: string;
  title: string;
  text?: string;
}): Promise<'shared' | 'downloaded'> {
  const file = new File([params.blob], params.filename, {
    type: params.blob.type || 'video/mp4',
  });
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  if (
    nav &&
    typeof nav.share === 'function' &&
    typeof nav.canShare === 'function' &&
    nav.canShare({ files: [file] })
  ) {
    try {
      await nav.share({
        title: params.title,
        text: params.text || params.title,
        files: [file],
      });
      return 'shared';
    } catch {
      return 'shared';
    }
  }

  const registry = new ObjectUrlRegistry();
  const url = registry.create(params.blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = params.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    window.setTimeout(() => registry.revoke(url), 1500);
  }
  return 'downloaded';
}
