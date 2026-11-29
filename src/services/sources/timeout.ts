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
