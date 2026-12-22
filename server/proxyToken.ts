import crypto from 'node:crypto';
import type { MediaKind } from './mediaPolicy.js';

export const MAX_PROXY_TOKEN_TTL_SEC = 6 * 60 * 60; // 6 hours
export const DEFAULT_PROXY_TOKEN_TTL_SEC = 30 * 60; // 30 minutes short-lived session token

/**
 * Derives a compact, non-reversible session fingerprint from client IP + User-Agent
 * to bind short-lived media proxy tokens to the originating session without exposing PII.
 */
export function deriveSessionBinding(clientIp: string, userAgent?: string): string {
  const normIp = (clientIp || 'unknown').trim().toLowerCase();
  const normUa = (userAgent || '').trim().slice(0, 128);
  return crypto
    .createHash('sha256')
    .update(`klyx-sid|${normIp}|${normUa}`, 'utf8')
    .digest('base64url')
    .slice(0, 16);
}

let ephemeralDevSecret: string | null = null;
let warnedDevSecret = false;

function isProductionEnv(): boolean {
  return process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
}

export function getActiveSigningSecrets(): string[] {
  const primary = process.env.PROXY_SIGNING_SECRET?.trim();
  const prevAliases = [
    process.env.PROXY_SIGNING_SECRET_PREV?.trim(),
    process.env.PROXY_SIGNING_SECRET_PREVIOUS?.trim(),
    ...(process.env.PROXY_SIGNING_SECRET_FALLBACKS || '')
      .split(',')
      .map((s) => s.trim()),
  ].filter((s): s is string => Boolean(s && s !== primary));

  if (primary) {
    return Array.from(new Set([primary, ...prevAliases]));
  }

  if (isProductionEnv()) {
    return [];
  }

  if (!ephemeralDevSecret) {
    ephemeralDevSecret = crypto.randomBytes(32).toString('base64url');
    if (!warnedDevSecret) {
      warnedDevSecret = true;
      console.warn(
        '[TAKT] PROXY_SIGNING_SECRET belum disetel; memakai kunci acak per-proses untuk mode dev.'
      );
    }
  }
  return [ephemeralDevSecret];
}

export function isProxySigningConfigured(): boolean {
  return getActiveSigningSecrets().length > 0;
}

export interface ProxyTokenPayload {
  videoId: string;
  host: string;
  exp: number;
  kind: MediaKind;
  sid?: string;
}

function buildSigningMessage(payload: ProxyTokenPayload): string {
  const base = `${payload.videoId}|${payload.host.toLowerCase()}|${payload.exp}|${payload.kind}`;
  return payload.sid ? `${base}|${payload.sid}` : base;
}

function computeHmac(secret: string, message: string): Buffer {
  return crypto.createHmac('sha256', secret).update(message, 'utf8').digest();
}

export function signProxyToken(payload: ProxyTokenPayload): string | null {
  const secrets = getActiveSigningSecrets();
  if (secrets.length === 0) return null;
  const sig = computeHmac(secrets[0], buildSigningMessage(payload));
  return sig.toString('base64url');
}

export function verifyProxyToken(
  token: string,
  payload: ProxyTokenPayload,
  nowSec = Math.floor(Date.now() / 1000),
  expectedSid?: string
): {
  valid: boolean;
  keySlot?: 'primary' | 'previous';
  reason?: 'NOT_CONFIGURED' | 'EXPIRED' | 'INVALID_FORMAT' | 'INVALID_SIGNATURE' | 'SESSION_MISMATCH';
} {
  const secrets = getActiveSigningSecrets();
  if (secrets.length === 0) {
    return { valid: false, reason: 'NOT_CONFIGURED' };
  }
  if (!token || !/^[A-Za-z0-9_-]{32,128}$/.test(token)) {
    return { valid: false, reason: 'INVALID_FORMAT' };
  }
  if (payload.sid && expectedSid && payload.sid !== expectedSid) {
    return { valid: false, reason: 'SESSION_MISMATCH' };
  }
  if (!Number.isFinite(payload.exp) || payload.exp < nowSec) {
    return { valid: false, reason: 'EXPIRED' };
  }
  if (payload.exp > nowSec + MAX_PROXY_TOKEN_TTL_SEC + 60) {
    return { valid: false, reason: 'INVALID_FORMAT' };
  }

  let provided: Buffer;
  try {
    provided = Buffer.from(token, 'base64url');
  } catch {
    return { valid: false, reason: 'INVALID_FORMAT' };
  }

  const msg = buildSigningMessage(payload);
  for (let i = 0; i < secrets.length; i++) {
    const expected = computeHmac(secrets[i], msg);
    if (provided.length === expected.length && crypto.timingSafeEqual(provided, expected)) {
      return { valid: true, keySlot: i === 0 ? 'primary' : 'previous' };
    }
  }

  return { valid: false, reason: 'INVALID_SIGNATURE' };
}

export function buildSignedProxyPath(
  targetUrl: string,
  options: { videoId?: string; kind?: MediaKind; ttlSec?: number; sid?: string } = {}
): string | null {
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return null;
  }
  const kind: MediaKind = options.kind || 'audio';
  const ttlSec = Math.min(
    MAX_PROXY_TOKEN_TTL_SEC,
    Math.max(60, options.ttlSec || DEFAULT_PROXY_TOKEN_TTL_SEC)
  );
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const videoId = options.videoId || '';
  const sid = options.sid?.trim() || undefined;
  const token = signProxyToken({
    videoId,
    host: parsed.hostname.toLowerCase(),
    exp,
    kind,
    ...(sid ? { sid } : {}),
  });
  if (!token) return null;

  const params = new URLSearchParams({
    url: targetUrl,
    t: token,
    exp: String(exp),
    kind,
  });
  if (videoId) params.set('vid', videoId);
  if (sid) params.set('sid', sid);
  return `/api/media-proxy?${params.toString()}`;
}
