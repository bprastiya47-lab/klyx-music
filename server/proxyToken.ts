import crypto from 'node:crypto';
import type { MediaKind } from './mediaPolicy';

export const MAX_PROXY_TOKEN_TTL_SEC = 6 * 60 * 60; // 6 hours

let ephemeralDevSecret: string | null = null;
let warnedDevSecret = false;

function isProductionEnv(): boolean {
  return process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
}

export function getActiveSigningSecrets(): string[] {
  const primary = process.env.PROXY_SIGNING_SECRET?.trim();
  const prev = process.env.PROXY_SIGNING_SECRET_PREV?.trim();

  if (primary) {
    return prev ? [primary, prev] : [primary];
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
}

function buildSigningMessage(payload: ProxyTokenPayload): string {
  return `${payload.videoId}|${payload.host.toLowerCase()}|${payload.exp}|${payload.kind}`;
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
  nowSec = Math.floor(Date.now() / 1000)
): { valid: boolean; reason?: 'NOT_CONFIGURED' | 'EXPIRED' | 'INVALID_FORMAT' | 'INVALID_SIGNATURE' } {
  const secrets = getActiveSigningSecrets();
  if (secrets.length === 0) {
    return { valid: false, reason: 'NOT_CONFIGURED' };
  }
  if (!token || !/^[A-Za-z0-9_-]{32,128}$/.test(token)) {
    return { valid: false, reason: 'INVALID_FORMAT' };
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
  for (const secret of secrets) {
    const expected = computeHmac(secret, msg);
    if (provided.length === expected.length && crypto.timingSafeEqual(provided, expected)) {
      return { valid: true };
    }
  }

  return { valid: false, reason: 'INVALID_SIGNATURE' };
}

export function buildSignedProxyPath(
  targetUrl: string,
  options: { videoId?: string; kind?: MediaKind; ttlSec?: number } = {}
): string | null {
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return null;
  }
  const kind: MediaKind = options.kind || 'audio';
  const ttlSec = Math.min(MAX_PROXY_TOKEN_TTL_SEC, Math.max(60, options.ttlSec || 3600));
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const videoId = options.videoId || '';
  const token = signProxyToken({
    videoId,
    host: parsed.hostname.toLowerCase(),
    exp,
    kind,
  });
  if (!token) return null;

  const params = new URLSearchParams({
    url: targetUrl,
    t: token,
    exp: String(exp),
    kind,
  });
  if (videoId) params.set('vid', videoId);
  return `/api/media-proxy?${params.toString()}`;
}
