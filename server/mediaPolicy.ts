import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Response } from 'express';

export type MediaKind = 'audio' | 'image';

export const MAX_AUDIO_BYTES = 256 * 1024 * 1024; // 256 MB
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB
export const STREAM_HIGH_WATER_MARK_BYTES = 64 * 1024; // 64 KB backpressure buffer

const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
]);

const ALLOWED_AUDIO_MIME_PREFIXES = ['audio/'];
const ALLOWED_AUDIO_EXACT = new Set([
  'video/mp4',
  'video/webm',
  'application/ogg',
]);

export interface ContentTypeDecision {
  allowed: boolean;
  kind?: MediaKind;
  effectiveContentType?: string;
}

export interface ParsedByteRange {
  valid: boolean;
  unsatisfiable?: boolean;
  start?: number;
  end?: number;
  normalizedHeader?: string;
}

/**
 * Parses and validates single-range HTTP `Range: bytes=...` headers for smooth 206 audio seeking.
 */
export function parseHttpByteRange(
  rawRangeHeader: string | undefined | null,
  totalBytes?: number
): ParsedByteRange {
  if (!rawRangeHeader || typeof rawRangeHeader !== 'string') {
    return { valid: false };
  }
  const trimmed = rawRangeHeader.trim();
  const match = trimmed.match(/^bytes=(\d*)-(\d*)$/i);
  if (!match) {
    return { valid: false };
  }
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) {
    return { valid: false };
  }

  // Suffix range: bytes=-500 (last 500 bytes)
  if (!rawStart && rawEnd) {
    const suffixLen = Number(rawEnd);
    if (!Number.isSafeInteger(suffixLen) || suffixLen <= 0) {
      return { valid: false };
    }
    if (typeof totalBytes === 'number' && totalBytes > 0) {
      const start = Math.max(0, totalBytes - suffixLen);
      const end = totalBytes - 1;
      return { valid: true, start, end, normalizedHeader: `bytes=${start}-${end}` };
    }
    return { valid: true, normalizedHeader: `bytes=-${suffixLen}` };
  }

  const start = Number(rawStart);
  if (!Number.isSafeInteger(start) || start < 0) {
    return { valid: false };
  }

  if (rawEnd) {
    const end = Number(rawEnd);
    if (!Number.isSafeInteger(end) || end < start) {
      return { valid: false };
    }
    if (typeof totalBytes === 'number' && totalBytes >= 0) {
      if (start >= totalBytes) {
        return { valid: false, unsatisfiable: true };
      }
      const clampedEnd = Math.min(end, totalBytes - 1);
      return {
        valid: true,
        start,
        end: clampedEnd,
        normalizedHeader: `bytes=${start}-${clampedEnd}`,
      };
    }
    return { valid: true, start, end, normalizedHeader: `bytes=${start}-${end}` };
  }

  // Open-ended range: bytes=start-
  if (typeof totalBytes === 'number' && totalBytes >= 0) {
    if (start >= totalBytes) {
      return { valid: false, unsatisfiable: true };
    }
    const end = totalBytes - 1;
    return { valid: true, start, end, normalizedHeader: `bytes=${start}-${end}` };
  }
  return { valid: true, start, normalizedHeader: `bytes=${start}-` };
}

/**
 * Strictly validates upstream Content-Type against TAKT's media allowlist.
 * Rejects text/html, image/svg+xml, application/javascript, text/xml, etc.
 */
export function evaluateMediaContentType(
  rawContentType: string | null,
  expectedKind: MediaKind,
  urlPath: string
): ContentTypeDecision {
  const normalized = (rawContentType || '').split(';')[0].trim().toLowerCase();
  if (!normalized) {
    return { allowed: false };
  }

  // Explicitly forbid executable/active document types
  if (
    normalized === 'image/svg+xml' ||
    normalized.startsWith('text/') ||
    normalized.includes('html') ||
    normalized.includes('javascript') ||
    normalized.includes('ecmascript') ||
    normalized.includes('xml')
  ) {
    return { allowed: false };
  }

  if (expectedKind === 'image') {
    if (ALLOWED_IMAGE_MIME.has(normalized)) {
      return { allowed: true, kind: 'image', effectiveContentType: normalized };
    }
    return { allowed: false };
  }

  // Audio/stream path
  if (
    ALLOWED_AUDIO_MIME_PREFIXES.some((p) => normalized.startsWith(p)) ||
    ALLOWED_AUDIO_EXACT.has(normalized)
  ) {
    return { allowed: true, kind: 'audio', effectiveContentType: normalized };
  }

  // Coerce application/octet-stream only if path/host is a known audio stream
  if (normalized === 'application/octet-stream') {
    const lowerPath = urlPath.toLowerCase();
    const looksLikeAudio =
      lowerPath.includes('videoplayback') ||
      lowerPath.includes('/stream') ||
      /\.(mp3|m4a|aac|ogg|opus|webm|flac|wav)(\?|$)/i.test(lowerPath);
    if (looksLikeAudio) {
      return { allowed: true, kind: 'audio', effectiveContentType: 'audio/mpeg' };
    }
  }

  return { allowed: false };
}

/**
 * Applies mandatory hardening headers on every media-proxy response
 * and ensures upstream Set-Cookie, CSP, and Refresh headers are never leaked.
 */
export function applyMediaProxySecurityHeaders(
  res: Response,
  kind: MediaKind,
  effectiveContentType: string
): void {
  res.removeHeader('set-cookie');
  res.removeHeader('refresh');
  res.setHeader('Content-Type', effectiveContentType);
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  if (kind === 'audio') {
    res.setHeader('Content-Disposition', 'attachment');
    res.setHeader('Accept-Ranges', 'bytes');
  }
}

/**
 * Applies HTTP 206 Partial Content / Range metadata headers cleanly from upstream response.
 */
export function applyHttpRangeHeaders(
  res: Response,
  upstreamStatus: number,
  headers: {
    contentLength?: string | null;
    contentRange?: string | null;
    acceptRanges?: string | null;
    cacheControl?: string | null;
  }
): void {
  res.status(upstreamStatus === 206 ? 206 : 200);
  if (headers.contentLength) res.setHeader('content-length', headers.contentLength);
  if (headers.contentRange) res.setHeader('content-range', headers.contentRange);
  if (headers.acceptRanges) res.setHeader('accept-ranges', headers.acceptRanges);
  if (headers.cacheControl) res.setHeader('cache-control', headers.cacheControl);
}

/**
 * Creates a Transform stream with bounded 64KB highWaterMark that enforces a hard byte limit
 * while streaming, preserving real backpressure to keep memory low during audio seeking.
 */
export function createByteLimitTransform(maxBytes: number, onLimitExceeded?: () => void): Transform {
  let seen = 0;
  return new Transform({
    highWaterMark: STREAM_HIGH_WATER_MARK_BYTES,
    transform(chunk, _encoding, callback) {
      seen += chunk.length;
      if (seen > maxBytes) {
        if (onLimitExceeded) onLimitExceeded();
        callback(new Error('MEDIA_SIZE_LIMIT_EXCEEDED'));
        return;
      }
      callback(null, chunk);
    },
  });
}

/**
 * Streams a Web ReadableStream to an Express Response using Node.js `stream/promises` `pipeline`
 * with bounded highWaterMark backpressure and automatic cleanup on client abort or byte limit overflow.
 */
export async function streamWithBackpressure(
  upstreamBody: Parameters<typeof Readable.fromWeb>[0],
  res: Response,
  maxBytes: number,
  options?: {
    signal?: AbortSignal;
    onLimitExceeded?: () => void;
  }
): Promise<void> {
  const nodeStream = Readable.fromWeb(upstreamBody, {
    highWaterMark: STREAM_HIGH_WATER_MARK_BYTES,
  });
  const limiter = createByteLimitTransform(maxBytes, () => {
    options?.onLimitExceeded?.();
    nodeStream.destroy();
  });

  try {
    await pipeline(nodeStream, limiter, res, {
      signal: options?.signal,
      end: true,
    });
  } catch (err) {
    nodeStream.destroy();
    limiter.destroy();
    const code = (err as NodeJS.ErrnoException)?.code;
    // Ignore normal client disconnects / range scrub aborts
    if (
      code === 'ABORT_ERR' ||
      code === 'ERR_STREAM_PREMATURE_CLOSE' ||
      options?.signal?.aborted
    ) {
      return;
    }
    throw err;
  }
}
