/**
 * KLYX Security & Infrastructure Resilience Suite:
 * - Strict client-side JWT structure & expiry validation (zero alg:none / expired tokens).
 * - Collision-resistant `X-Idempotency-Key` generator for chat & playlist mutations.
 * - `TrackSwitchRaceGuard` (`AbortController` anti-race-condition on rapid track switches).
 * - Exponential backoff with full jitter (`retryWithBackoffJitter`).
 * - `DebouncedDiskWriter` for coalescing rapid IndexedDB writes.
 * - `/api/health` observability probe with client round-trip latency measurement.
 */

export interface ClientJwtCheck {
  valid: boolean;
  userId?: string;
  exp?: number;
  expiresInSec?: number;
  reason?: string;
}

function decodeBase64UrlClient<T>(segment: string): T | null {
  try {
    const norm = segment.replace(/-/g, '+').replace(/_/g, '/');
    const pad = norm.length % 4 === 0 ? '' : '='.repeat(4 - (norm.length % 4));
    const b64 = `${norm}${pad}`;
    const raw =
      typeof atob === 'function'
        ? atob(b64)
        : Buffer.from(b64, 'base64').toString('utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * Validates a JWT string before attaching it as a Bearer credential.
 * Rejects malformed tokens, `alg: "none"`, missing `sub`, or expired `exp`.
 */
export function validateClientJwt(
  rawToken: string | null | undefined,
  nowSec = Math.floor(Date.now() / 1000)
): ClientJwtCheck {
  if (!rawToken || typeof rawToken !== 'string') {
    return { valid: false, reason: 'EMPTY_TOKEN' };
  }
  const token = rawToken.replace(/^Bearer\s+/i, '').trim();
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((p) => !/^[A-Za-z0-9_-]+$/.test(p))) {
    return { valid: false, reason: 'MALFORMED_JWT' };
  }
  const header = decodeBase64UrlClient<{ alg?: string }>(parts[0]);
  const payload = decodeBase64UrlClient<{ sub?: string; exp?: number; nbf?: number }>(parts[1]);
  if (!header || !payload || typeof header.alg !== 'string') {
    return { valid: false, reason: 'INVALID_ENCODING' };
  }
  if (header.alg.toLowerCase() === 'none') {
    return { valid: false, reason: 'ALG_NONE_REJECTED' };
  }
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
    return { valid: false, reason: 'MISSING_EXP' };
  }
  if (payload.exp <= nowSec) {
    return { valid: false, reason: 'EXPIRED' };
  }
  if (typeof payload.nbf === 'number' && payload.nbf > nowSec + 30) {
    return { valid: false, reason: 'NOT_YET_VALID' };
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.trim().length < 2) {
    return { valid: false, reason: 'MISSING_SUB' };
  }
  return {
    valid: true,
    userId: payload.sub.trim(),
    exp: payload.exp,
    expiresInSec: payload.exp - nowSec,
  };
}

/**
 * Creates a deterministic-safe `X-Idempotency-Key` header value for chat & playlist mutations.
 */
export function createIdempotencyKey(scope: 'chat' | 'playlist' | 'sync' | 'profile'): string {
  const cleanScope = scope.replace(/[^a-z0-9_-]/gi, '').slice(0, 16) || 'mut';
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  return `klyx_${cleanScope}_${rand}`;
}

export function buildIdempotentHeaders(
  scope: 'chat' | 'playlist' | 'sync' | 'profile',
  extra?: Record<string, string>
): Record<string, string> {
  return {
    ...(extra || {}),
    'X-Idempotency-Key': createIdempotencyKey(scope),
  };
}

/**
 * Anti-race-condition `AbortController` manager for rapid track switching & async fetches.
 * Calling `begin(key)` immediately aborts any previous in-flight operation and increments the sequence.
 */
export class TrackSwitchRaceGuard {
  private controller: AbortController | null = null;
  private seq = 0;
  private activeKey: string | null = null;

  public begin(trackKey: string): { signal: AbortSignal; seq: number } {
    this.abort();
    this.seq += 1;
    this.activeKey = trackKey;
    const ctrl = new AbortController();
    this.controller = ctrl;
    return { signal: ctrl.signal, seq: this.seq };
  }

  public isLatest(seq: number, trackKey?: string): boolean {
    if (seq !== this.seq) return false;
    if (trackKey !== undefined && this.activeKey !== trackKey) return false;
    return !this.controller?.signal.aborted;
  }

  public abort(): void {
    if (this.controller) {
      try {
        this.controller.abort();
      } catch {
        // Ignore already aborted
      }
      this.controller = null;
    }
  }

  public getCurrentSeq(): number {
    return this.seq;
  }
}

/**
 * Exponential backoff with full jitter for transient API/network retries.
 */
export async function retryWithBackoffJitter<T>(
  operation: (attempt: number) => Promise<T>,
  options?: {
    maxAttempts?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
    signal?: AbortSignal;
    shouldRetry?: (err: unknown, attempt: number) => boolean;
    randomFn?: () => number;
  }
): Promise<T> {
  const maxAttempts = Math.max(1, options?.maxAttempts ?? 3);
  const baseDelayMs = Math.max(10, options?.baseDelayMs ?? 120);
  const maxDelayMs = Math.max(baseDelayMs, options?.maxDelayMs ?? 4000);
  const randomFn = options?.randomFn ?? Math.random;
  const shouldRetry =
    options?.shouldRetry ??
    ((err: unknown) => {
      if (options?.signal?.aborted) return false;
      const msg = err instanceof Error ? err.message : String(err);
      return !/400|401|403|404|413|415/.test(msg);
    });

  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (options?.signal?.aborted) {
      throw new Error('Aborted');
    }
    try {
      return await operation(attempt);
    } catch (err) {
      lastErr = err;
      if (attempt >= maxAttempts || !shouldRetry(err, attempt)) {
        throw err;
      }
      const cap = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt - 1));
      const delayMs = Math.max(5, Math.round(randomFn() * cap));
      await new Promise<void>((resolve, reject) => {
        if (options?.signal?.aborted) {
          reject(new Error('Aborted'));
          return;
        }
        const onAbort = () => {
          clearTimeout(timer);
          reject(new Error('Aborted'));
        };
        const timer = setTimeout(() => {
          options?.signal?.removeEventListener('abort', onAbort);
          resolve();
        }, delayMs);
        options?.signal?.addEventListener('abort', onAbort, { once: true });
      });
    }
  }
  throw lastErr;
}

/**
 * Debounces rapid IndexedDB / storage writes per key so burst updates (playback position,
 * batch playlist matching, flashcard edits) coalesce into a single disk write.
 */
export class DebouncedDiskWriter<T> {
  private pending = new Map<string, T>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly delayMs: number;
  private readonly writeFn: (key: string, value: T) => Promise<void> | void;

  constructor(
    writeFn: (key: string, value: T) => Promise<void> | void,
    delayMs = 350
  ) {
    this.writeFn = writeFn;
    this.delayMs = Math.max(10, delayMs);
  }

  public schedule(key: string, value: T): void {
    this.pending.set(key, value);
    const existing = this.timers.get(key);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      void this.flush(key);
    }, this.delayMs);
    this.timers.set(key, timer);
  }

  public async flush(key?: string): Promise<void> {
    if (key !== undefined) {
      const t = this.timers.get(key);
      if (t) {
        clearTimeout(t);
        this.timers.delete(key);
      }
      if (!this.pending.has(key)) return;
      const val = this.pending.get(key) as T;
      this.pending.delete(key);
      await this.writeFn(key, val);
      return;
    }

    const keys = Array.from(this.pending.keys());
    for (const k of keys) {
      await this.flush(k);
    }
  }

  public getPendingCount(): number {
    return this.pending.size;
  }

  public dispose(): void {
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
    this.pending.clear();
  }
}

export interface ServerHealthSnapshot {
  ok: boolean;
  status: string;
  roundTripLatencyMs: number;
  serverLatencyMs?: number;
  uptimeSec?: number;
  timestamp?: string;
}

export async function checkServerHealth(
  baseUrl = '',
  fetchFn: typeof fetch = fetch
): Promise<ServerHealthSnapshot> {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    const url = `${baseUrl.replace(/\/+$/, '')}/api/health`;
    const res = await fetchFn(url, { cache: 'no-store' });
    const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const roundTripLatencyMs = Math.max(0, Math.round((end - start) * 100) / 100);
    if (!res.ok) {
      return { ok: false, status: `http-${res.status}`, roundTripLatencyMs };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      status?: string;
      latencyMs?: number;
      uptimeSec?: number;
      timestamp?: string;
    };
    return {
      ok: Boolean(data.ok),
      status: data.status || 'healthy',
      roundTripLatencyMs,
      serverLatencyMs: data.latencyMs,
      uptimeSec: data.uptimeSec,
      timestamp: data.timestamp,
    };
  } catch {
    const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      ok: false,
      status: 'unreachable',
      roundTripLatencyMs: Math.max(0, Math.round((end - start) * 100) / 100),
    };
  }
}

export const DEFAULT_CLOCK_SKEW_THRESHOLD_MS = 60_000; // 60 seconds

export interface ClockSkewReport {
  skewed: boolean;
  skewMs: number;
  serverTimeMs: number | null;
  warning: string | null;
}

/**
 * Compares device clock against authoritative server timestamp to catch JWT / TLS / Streak clock drift.
 */
export function assessClockSkew(
  serverTimeMs: number,
  clientNowMs = Date.now(),
  thresholdMs = DEFAULT_CLOCK_SKEW_THRESHOLD_MS
): ClockSkewReport {
  if (!Number.isFinite(serverTimeMs) || !Number.isFinite(clientNowMs)) {
    return { skewed: false, skewMs: 0, serverTimeMs: null, warning: null };
  }
  const skewMs = Math.round(clientNowMs - serverTimeMs);
  const absSkewMs = Math.abs(skewMs);
  const skewed = absSkewMs > Math.max(5_000, thresholdMs);
  const minutes = Math.max(1, Math.round(absSkewMs / 60_000));
  const direction = skewMs > 0 ? 'lebih cepat' : 'lebih lambat';
  return {
    skewed,
    skewMs,
    serverTimeMs,
    warning: skewed
      ? `Jam perangkat Anda tampak ${direction} sekitar ${minutes} menit dari waktu server. Aktifkan sinkronisasi waktu otomatis agar login dan streak berjalan lancar.`
      : null,
  };
}

export function assessClockSkewFromDateHeader(
  dateHeader: string | null | undefined,
  clientNowMs = Date.now(),
  thresholdMs = DEFAULT_CLOCK_SKEW_THRESHOLD_MS
): ClockSkewReport {
  if (!dateHeader) {
    return { skewed: false, skewMs: 0, serverTimeMs: null, warning: null };
  }
  const parsed = Date.parse(dateHeader);
  if (!Number.isFinite(parsed)) {
    return { skewed: false, skewMs: 0, serverTimeMs: null, warning: null };
  }
  return assessClockSkew(parsed, clientNowMs, thresholdMs);
}

export async function detectDeviceClockSkew(
  baseUrl = '',
  fetchFn: typeof fetch = fetch,
  thresholdMs = DEFAULT_CLOCK_SKEW_THRESHOLD_MS
): Promise<ClockSkewReport> {
  try {
    const t0 = Date.now();
    const url = `${baseUrl.replace(/\/+$/, '')}/api/health`;
    const res = await fetchFn(url, { cache: 'no-store' });
    const t1 = Date.now();
    const midpointMs = Math.round((t0 + t1) / 2);

    const dateHeader = res.headers?.get?.('date');
    if (dateHeader) {
      const headerReport = assessClockSkewFromDateHeader(dateHeader, midpointMs, thresholdMs);
      if (headerReport.serverTimeMs !== null) {
        return headerReport;
      }
    }
    if (res.ok) {
      const body = (await res.json().catch(() => null)) as { timestamp?: string } | null;
      if (body?.timestamp) {
        const tsMs = Date.parse(body.timestamp);
        if (Number.isFinite(tsMs)) {
          return assessClockSkew(tsMs, midpointMs, thresholdMs);
        }
      }
    }
  } catch {
    // Offline or unreachable server — do not falsely alarm user
  }
  return { skewed: false, skewMs: 0, serverTimeMs: null, warning: null };
}

