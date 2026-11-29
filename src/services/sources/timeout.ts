export class TimeoutError extends Error {
  public readonly label: string;
  public readonly timeoutMs: number;

  constructor(label: string, timeoutMs: number) {
    super(`Batas waktu habis (${timeoutMs}ms): ${label}`);
    this.name = 'TimeoutError';
    this.label = label;
    this.timeoutMs = timeoutMs;
  }
}

/**
 * Wraps any Promise with a strict timeout and optional AbortController cancellation.
 */
export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label = 'operasi',
  abortController?: AbortController
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        abortController?.abort();
      } catch {
        // Ignore abort errors
      }
      reject(new TimeoutError(label, ms));
    }, ms);

    promise.then(
      (val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/**
 * Links an optional external AbortSignal to a new timeout AbortController.
 */
export function createTimedAbortController(
  timeoutMs: number,
  externalSignal?: AbortSignal
): { controller: AbortController; cleanup: () => void } {
  const controller = new AbortController();

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  return {
    controller,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 3500
): Promise<Response> {
  const { controller, cleanup } = createTimedAbortController(timeoutMs, init.signal ?? undefined);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    cleanup();
  }
}

export async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = 3500,
  signal?: AbortSignal
): Promise<T> {
  const res = await fetchWithTimeout(
    url,
    {
      headers: { Accept: 'application/json' },
      signal,
    },
    timeoutMs
  );
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export function isInIframePreview(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export interface AdaptivePlaybackTimeouts {
  unlimited: boolean;
  multiplier: number;
  baseSec: number;
  effectiveWatchdogSec: number | null;
  watchdogMs: number | null;
  resolveProviderMs: number;
  resolveRaceMs: number;
  htmlPlayMs: number;
  ytApiMs: number;
  ytInitMs: number;
  alternateSearchMs: number;
}

/**
 * Returns a network-aware timeout multiplier using navigator.connection.effectiveType when available.
 * Safari, Firefox, and Electron without Network Information API cleanly default to 1x.
 */
export function getConnectionTimeoutMultiplier(effectiveTypeOverride?: string): number {
  let eff = effectiveTypeOverride?.toLowerCase();
  if (!eff && typeof navigator !== 'undefined') {
    const conn = (
      navigator as Navigator & {
        connection?: { effectiveType?: string };
      }
    ).connection;
    eff = conn?.effectiveType?.toLowerCase();
  }
  if (eff === 'slow-2g' || eff === '2g') return 2.5;
  if (eff === '3g') return 1.5;
  return 1;
}

/**
 * Derives all playback & stream-resolution timeouts proportionally from user preference `loadTimeoutSec`
 * (10–60s, default 30s, or 0 for unlimited / manual-cancel only) multiplied by connection speed.
 */
export function computeAdaptiveTimeouts(
  loadTimeoutSec = 30,
  effectiveTypeOverride?: string
): AdaptivePlaybackTimeouts {
  const multiplier = getConnectionTimeoutMultiplier(effectiveTypeOverride);
  const unlimited = !Number.isFinite(loadTimeoutSec) || loadTimeoutSec <= 0;

  if (unlimited) {
    return {
      unlimited: true,
      multiplier,
      baseSec: 0,
      effectiveWatchdogSec: null,
      watchdogMs: null,
      resolveProviderMs: Math.round(12_000 * multiplier),
      resolveRaceMs: Math.round(22_000 * multiplier),
      htmlPlayMs: Math.round(30_000 * multiplier),
      ytApiMs: Math.round(20_000 * multiplier),
      ytInitMs: Math.round(25_000 * multiplier),
      alternateSearchMs: Math.round(15_000 * multiplier),
    };
  }

  const baseSec = Math.max(10, Math.min(60, Math.round(loadTimeoutSec)));
  const effectiveWatchdogSec = Math.round(baseSec * multiplier);
  const watchdogMs = effectiveWatchdogSec * 1000;

  return {
    unlimited: false,
    multiplier,
    baseSec,
    effectiveWatchdogSec,
    watchdogMs,
    resolveProviderMs: Math.max(3000, Math.min(20_000, Math.round(watchdogMs * 0.22))),
    resolveRaceMs: Math.max(6000, Math.min(35_000, Math.round(watchdogMs * 0.4))),
    htmlPlayMs: Math.max(6000, Math.min(45_000, Math.round(watchdogMs * 0.55))),
    ytApiMs: Math.max(6000, Math.min(35_000, Math.round(watchdogMs * 0.5))),
    ytInitMs: Math.max(8000, Math.min(45_000, Math.round(watchdogMs * 0.65))),
    alternateSearchMs: Math.max(5000, Math.min(20_000, Math.round(watchdogMs * 0.35))),
  };
}
