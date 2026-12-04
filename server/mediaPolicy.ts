import { Transform } from 'node:stream';
import type { Response } from 'express';

export type MediaKind = 'audio' | 'image';

export const MAX_AUDIO_BYTES = 256 * 1024 * 1024; // 256 MB
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB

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
  }
}

/**
 * Creates a Transform stream that enforces a hard byte limit while streaming,
 * immediately aborting the stream if upstream sends more bytes than allowed.
 */
export function createByteLimitTransform(maxBytes: number, onLimitExceeded?: () => void): Transform {
  let seen = 0;
  return new Transform({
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
