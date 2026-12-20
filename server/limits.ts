import crypto from 'node:crypto';
import type { Request } from 'express';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export interface RateLimitStore {
  consume(key: string, maxRequests: number, windowMs: number): Promise<RateLimitResult>;
}

export interface TokenBucketConfig {
  capacity: number;
  refillPerSec: number;
  cost?: number;
}

interface TokenBucketEntry {
  tokens: number;
  lastRefillMs: number;
  violations: number;
  blockedUntilMs: number;
}

/**
 * Production-grade Token-Bucket Rate Limiter supporting dual per-IP & per-user throttling
 * with smooth refill and escalating abuse cooldown.
 */
export class TokenBucketRateLimiter {
  private buckets = new Map<string, TokenBucketEntry>();
  private readonly maxBuckets: number;

  constructor(maxBuckets = 6000) {
    this.maxBuckets = maxBuckets;
  }

  public consume(key: string, config: TokenBucketConfig, nowMs = Date.now()): RateLimitResult {
    const capacity = Math.max(1, config.capacity);
    const refillPerSec = Math.max(0.01, config.refillPerSec);
    const cost = Math.max(1, config.cost ?? 1);

    if (this.buckets.size > this.maxBuckets) {
      for (const [k, v] of this.buckets.entries()) {
        if (nowMs - v.lastRefillMs > 300_000 && nowMs > v.blockedUntilMs) {
          this.buckets.delete(k);
        }
      }
    }

    const existing = this.buckets.get(key);
    if (!existing) {
      const remaining = Math.max(0, capacity - cost);
      this.buckets.set(key, {
        tokens: remaining,
        lastRefillMs: nowMs,
        violations: 0,
        blockedUntilMs: 0,
      });
      return { allowed: true, remaining: Math.floor(remaining), retryAfterSec: 0 };
    }

    if (nowMs < existing.blockedUntilMs) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((existing.blockedUntilMs - nowMs) / 1000)),
      };
    }

    const elapsedSec = Math.max(0, (nowMs - existing.lastRefillMs) / 1000);
    const refilled = Math.min(capacity, existing.tokens + elapsedSec * refillPerSec);
    existing.lastRefillMs = nowMs;

    if (refilled < cost) {
      existing.tokens = refilled;
      existing.violations = Math.min(6, existing.violations + 1);
      const neededTokens = cost - refilled;
      let retrySec = Math.max(1, Math.ceil(neededTokens / refillPerSec));
      if (existing.violations >= 4) {
        const penaltySec = Math.min(120, existing.violations * 5);
        retrySec = Math.max(retrySec, penaltySec);
        existing.blockedUntilMs = nowMs + penaltySec * 1000;
      }
      return { allowed: false, remaining: 0, retryAfterSec: retrySec };
    }

    existing.tokens = refilled - cost;
    existing.violations = Math.max(0, existing.violations - 1);
    return {
      allowed: true,
      remaining: Math.floor(existing.tokens),
      retryAfterSec: 0,
    };
  }

  /**
   * Enforces BOTH per-IP and per-user token buckets simultaneously so neither an IP flood
   * nor a distributed compromised account can exhaust API resources.
   */
  public consumePerIpAndUser(
    ip: string,
    userId: string | null | undefined,
    ipConfig: TokenBucketConfig,
    userConfig?: TokenBucketConfig,
    nowMs = Date.now()
  ): RateLimitResult {
    const ipRes = this.consume(`ip:${ip || 'unknown'}`, ipConfig, nowMs);
    if (!ipRes.allowed) return ipRes;
    if (userId && userId.trim()) {
      const uRes = this.consume(
        `usr:${userId.trim()}`,
        userConfig ?? { capacity: Math.round(ipConfig.capacity * 1.25), refillPerSec: ipConfig.refillPerSec },
        nowMs
      );
      if (!uRes.allowed) return uRes;
      return {
        allowed: true,
        remaining: Math.min(ipRes.remaining, uRes.remaining),
        retryAfterSec: 0,
      };
    }
    return ipRes;
  }

  public reset(): void {
    this.buckets.clear();
  }
}

export interface JwtValidationResult {
  valid: boolean;
  userId?: string;
  email?: string;
  exp?: number;
  reason?: string;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
    const jsonStr = Buffer.from(`${normalized}${pad}`, 'base64').toString('utf8');
    return JSON.parse(jsonStr) as T;
  } catch {
    return null;
  }
}

/**
 * Strict fail-closed JWT validator:
 * - Rejects malformed tokens, `alg: "none"`, unsupported algorithms, expired `exp`, future `nbf`, or missing `sub`.
 * - ALWAYS requires a configured signing secret (`options.secret` or `SUPABASE_JWT_SECRET`) and verifies
 *   the HS256 HMAC-SHA256 signature using `crypto.timingSafeEqual` (fail-closed — never accepts unsigned/unverified JWTs).
 */
export function validateBearerJwt(
  authHeader: string | undefined | null,
  options?: { secret?: string; nowSec?: number }
): JwtValidationResult {
  if (!authHeader || typeof authHeader !== 'string') {
    return { valid: false, reason: 'MISSING_AUTH_HEADER' };
  }
  const match = authHeader.trim().match(/^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/);
  if (!match) {
    return { valid: false, reason: 'MALFORMED_BEARER_TOKEN' };
  }
  const token = match[1];
  const [headerB64, payloadB64, sigB64] = token.split('.');
  const header = decodeBase64UrlJson<{ alg?: string; typ?: string }>(headerB64);
  const payload = decodeBase64UrlJson<{ sub?: string; email?: string; exp?: number; nbf?: number }>(payloadB64);
  if (!header || !payload || typeof header.alg !== 'string') {
    return { valid: false, reason: 'INVALID_JWT_ENCODING' };
  }
  if (header.alg.toLowerCase() === 'none') {
    return { valid: false, reason: 'DISALLOWED_ALG_NONE' };
  }
  if (header.alg !== 'HS256') {
    return { valid: false, reason: 'UNSUPPORTED_JWT_ALG' };
  }
  const nowSec = options?.nowSec ?? Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
    return { valid: false, reason: 'MISSING_EXP' };
  }
  if (payload.exp <= nowSec) {
    return { valid: false, reason: 'TOKEN_EXPIRED' };
  }
  if (typeof payload.nbf === 'number' && payload.nbf > nowSec + 30) {
    return { valid: false, reason: 'TOKEN_NOT_YET_VALID' };
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.trim().length < 2) {
    return { valid: false, reason: 'MISSING_SUBJECT' };
  }

  const secret = (options?.secret ?? process.env.SUPABASE_JWT_SECRET ?? '').trim();
  if (!secret) {
    return { valid: false, reason: 'JWT_SECRET_NOT_CONFIGURED' };
  }

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${headerB64}.${payloadB64}`)
    .digest();
  const normSig = sigB64.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normSig.length % 4 === 0 ? '' : '='.repeat(4 - (normSig.length % 4));
  const provided = Buffer.from(`${normSig}${pad}`, 'base64');
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
    return { valid: false, reason: 'INVALID_SIGNATURE' };
  }

  return {
    valid: true,
    userId: payload.sub.trim(),
    email: typeof payload.email === 'string' ? payload.email : undefined,
    exp: payload.exp,
  };
}

const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_.:-]{8,128}$/;

/**
 * Guards mutating API requests (chat, playlists) via `X-Idempotency-Key` header.
 */
export class IdempotencyKeyGuard {
  private seen = new Map<string, number>();
  private readonly ttlMs: number;

  constructor(ttlMs = 10 * 60 * 1000) {
    this.ttlMs = ttlMs;
  }

  public isValidFormat(key: string): boolean {
    return IDEMPOTENCY_KEY_REGEX.test(key.trim());
  }

  /**
   * Returns `true` if the key is fresh and recorded, or `false` if it is a duplicate replay.
   */
  public claim(scope: string, key: string, nowMs = Date.now()): { accepted: boolean; reason?: string } {
    const clean = key.trim();
    if (!this.isValidFormat(clean)) {
      return { accepted: false, reason: 'INVALID_IDEMPOTENCY_KEY' };
    }
    if (this.seen.size > 5000) {
      for (const [k, exp] of this.seen.entries()) {
        if (nowMs > exp) this.seen.delete(k);
      }
    }
    const composite = `${scope}:${clean}`;
    const existingExp = this.seen.get(composite);
    if (existingExp && nowMs <= existingExp) {
      return { accepted: false, reason: 'DUPLICATE_IDEMPOTENCY_KEY' };
    }
    this.seen.set(composite, nowMs + this.ttlMs);
    return { accepted: true };
  }

  public reset(): void {
    this.seen.clear();
  }
}

/**
 * Default in-memory fixed-window rate limiter store with escalating abuse penalty backoff.
 */
export class MemoryRateLimitStore implements RateLimitStore {
  private hits = new Map<string, { count: number; resetAt: number; violations: number }>();

  async consume(key: string, maxRequests: number, windowMs: number): Promise<RateLimitResult> {
    const now = Date.now();
    if (this.hits.size > 4000) {
      for (const [k, v] of this.hits.entries()) {
        if (now > v.resetAt) this.hits.delete(k);
      }
    }

    const existing = this.hits.get(key);
    if (!existing || now > existing.resetAt) {
      this.hits.set(key, { count: 1, resetAt: now + windowMs, violations: 0 });
      return { allowed: true, remaining: Math.max(0, maxRequests - 1), retryAfterSec: 0 };
    }

    if (existing.count >= maxRequests) {
      existing.violations = Math.min(5, existing.violations + 1);
      if (existing.violations >= 3) {
        const penaltyMs = Math.min(windowMs * 4, windowMs * existing.violations);
        existing.resetAt = Math.max(existing.resetAt, now + penaltyMs);
      }
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - existing.count),
      retryAfterSec: 0,
    };
  }
}

/**
 * Upstash Redis REST fixed-window store (activated when UPSTASH_REDIS_REST_URL + TOKEN exist).
 * Falls back cleanly to memory store on transient network failure without silently disabling limits.
 */
export class UpstashRestRateLimitStore implements RateLimitStore {
  private fallback = new MemoryRateLimitStore();

  constructor(
    private readonly restUrl: string,
    private readonly restToken: string
  ) {}

  async consume(key: string, maxRequests: number, windowMs: number): Promise<RateLimitResult> {
    const windowSec = Math.max(1, Math.ceil(windowMs / 1000));
    const bucket = Math.floor(Date.now() / windowMs);
    const redisKey = `takt:rl:${key}:${bucket}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      const res = await fetch(`${this.restUrl.replace(/\/+$/, '')}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.restToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([
          ['INCR', redisKey],
          ['EXPIRE', redisKey, windowSec],
        ]),
        signal: controller.signal,
      });
      if (!res.ok) {
        return this.fallback.consume(key, maxRequests, windowMs);
      }
      const data = (await res.json()) as Array<{ result?: number }>;
      const count = Number(data?.[0]?.result || 1);
      if (count > maxRequests) {
        return { allowed: false, remaining: 0, retryAfterSec: windowSec };
      }
      return { allowed: true, remaining: Math.max(0, maxRequests - count), retryAfterSec: 0 };
    } catch {
      return this.fallback.consume(key, maxRequests, windowMs);
    } finally {
      clearTimeout(timer);
    }
  }
}

export function createRateLimitStore(): RateLimitStore {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) {
    return new UpstashRestRateLimitStore(url, token);
  }
  return new MemoryRateLimitStore();
}

/**
 * Extracts trusted client IP:
 * - On Vercel (process.env.VERCEL): ONLY trusts platform-injected x-vercel-forwarded-for.
 * - Outside Vercel: uses socket remoteAddress; ignores spoofable x-real-ip / x-forwarded-for
 *   unless TRUST_PROXY=1 is explicitly enabled by the operator.
 */
export function getTrustedClientIp(req: Request): string {
  if (process.env.VERCEL) {
    const vercelFwd = req.headers['x-vercel-forwarded-for'];
    if (typeof vercelFwd === 'string' && vercelFwd.trim()) {
      return vercelFwd.split(',')[0].trim();
    }
  }

  if (process.env.TRUST_PROXY === '1') {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) {
      return fwd.split(',')[0].trim();
    }
  }

  return req.socket?.remoteAddress || 'unknown';
}

export type QuotaProvider = 'youtube' | 'audd' | 'jamendo' | 'acoustid';

interface QuotaEntry {
  dayKey: string;
  used: number;
}

/**
 * Daily unit budget tracker with automatic 80% circuit breaker for quota-bearing APIs.
 */
export class QuotaGuard {
  private usage = new Map<QuotaProvider, QuotaEntry>();

  private getTodayKey(): string {
    return new Date().toISOString().slice(0, 10);
  }

  public getDailyBudget(provider: QuotaProvider): number {
    if (provider === 'youtube') {
      const parsed = Number(process.env.YOUTUBE_DAILY_UNIT_BUDGET);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 6000;
    }
    if (provider === 'audd') {
      const parsed = Number(process.env.AUDD_DAILY_UNIT_BUDGET);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 200;
    }
    if (provider === 'acoustid') {
      const parsed = Number(process.env.ACOUSTID_DAILY_UNIT_BUDGET);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 2000;
    }
    const parsed = Number(process.env.JAMENDO_DAILY_UNIT_BUDGET);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 3000;
  }

  public getUsed(provider: QuotaProvider): number {
    const today = this.getTodayKey();
    const cur = this.usage.get(provider);
    if (!cur || cur.dayKey !== today) return 0;
    return cur.used;
  }

  public isCircuitOpen(provider: QuotaProvider, priority = false): boolean {
    const budget = this.getDailyBudget(provider);
    const used = this.getUsed(provider);
    const threshold = priority ? budget : Math.floor(budget * 0.8);
    return used >= threshold;
  }

  public consume(provider: QuotaProvider, units: number, priority = false): boolean {
    if (this.isCircuitOpen(provider, priority)) {
      return false;
    }
    const today = this.getTodayKey();
    const current = this.getUsed(provider);
    this.usage.set(provider, { dayKey: today, used: current + units });
    return true;
  }

  public getStatus(provider: QuotaProvider): { used: number; budget: number; circuitOpen: boolean } {
    const used = this.getUsed(provider);
    const budget = this.getDailyBudget(provider);
    return { used, budget, circuitOpen: used >= Math.floor(budget * 0.8) };
  }

  public reset(): void {
    this.usage.clear();
  }
}

/**
 * Validates audio buffer magic bytes for WebM/Matroska, MP4/M4A, MP3/ID3, OGG, or WAV.
 */
export function isValidAudioMagicBytes(buf: Buffer): boolean {
  if (!buf || buf.length < 12) return false;
  // WebM / EBML: 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return true;
  // WAV / RIFF: "RIFF" ... "WAVE"
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WAVE') return true;
  // OGG: "OggS"
  if (buf.subarray(0, 4).toString('ascii') === 'OggS') return true;
  // MP3 ID3 or MPEG frame sync (0xFF 0xE0..0xFF)
  if (buf.subarray(0, 3).toString('ascii') === 'ID3') return true;
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return true;
  // MP4 / M4A: "ftyp" at offset 4
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') return true;
  // FLAC: "fLaC"
  if (buf.subarray(0, 4).toString('ascii') === 'fLaC') return true;
  return false;
}
