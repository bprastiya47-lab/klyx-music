/**
 * Cross-Platform App Version Auto-Update Poller (Web, PWA, Capacitor Android/iOS, Electron).
 * Periodically polls `/version.json` (generated during `vite build`) with `cache: 'no-store'`
 * so clients detect new releases automatically and refresh stale bundles cleanly.
 */

export interface AppVersionManifest {
  version: string;
  buildTime: string;
  buildId: string;
}

const VERSION_STORAGE_KEY = 'klyx_active_build_id_v1';
const DEFAULT_POLL_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

export async function purgeStaleWorkboxCaches(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const keys = await window.caches.keys();
    await Promise.all(
      keys
        .filter((k) => /workbox|precache|takt-|klyx-/i.test(k))
        .map((k) => window.caches.delete(k))
    );
  } catch {
    // Ignore cache API errors
  }
}

export async function reloadWithFreshBundle(): Promise<void> {
  await purgeStaleWorkboxCaches();
  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}

export async function checkLatestAppVersion(
  fetchFn: typeof fetch = fetch
): Promise<AppVersionManifest | null> {
  if (typeof window === 'undefined') return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  try {
    const res = await fetchFn(`./version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<AppVersionManifest>;
    if (!data || typeof data.buildId !== 'string' || !data.buildId.trim()) {
      return null;
    }
    return {
      version: String(data.version || '7.2.0'),
      buildTime: String(data.buildTime || ''),
      buildId: data.buildId.trim(),
    };
  } catch {
    return null;
  }
}

/**
 * Starts silent background version polling on startup, every 15 minutes, and on tab focus/reconnect.
 * Returns a cleanup function that stops all timers and listeners.
 */
export function startVersionAutoCheck(
  onUpdateAvailable: (manifest: AppVersionManifest) => void,
  intervalMs = DEFAULT_POLL_INTERVAL_MS
): () => void {
  if (typeof window === 'undefined') return () => {};

  let initialBuildId: string | null = null;
  try {
    initialBuildId = sessionStorage.getItem(VERSION_STORAGE_KEY);
  } catch {
    initialBuildId = null;
  }

  let notified = false;
  let lastCheckedAt = 0;

  const runCheck = async (force = false) => {
    if (notified) return;
    const now = Date.now();
    if (!force && now - lastCheckedAt < 60_000) return;
    lastCheckedAt = now;

    const latest = await checkLatestAppVersion();
    if (!latest) return;

    if (!initialBuildId) {
      initialBuildId = latest.buildId;
      try {
        sessionStorage.setItem(VERSION_STORAGE_KEY, latest.buildId);
      } catch {
        // Ignore storage errors
      }
      return;
    }

    if (latest.buildId !== initialBuildId) {
      notified = true;
      try {
        sessionStorage.setItem(VERSION_STORAGE_KEY, latest.buildId);
      } catch {
        // Ignore storage errors
      }
      await purgeStaleWorkboxCaches();
      onUpdateAvailable(latest);
      window.dispatchEvent(
        new CustomEvent('klyx:app-update-available', { detail: latest })
      );
      window.setTimeout(() => {
        void reloadWithFreshBundle();
      }, 1500);
    }
  };

  const startupTimer = window.setTimeout(() => void runCheck(true), 4000);
  const pollTimer = window.setInterval(() => void runCheck(false), intervalMs);

  const onVisible = () => {
    if (document.visibilityState === 'visible') {
      void runCheck(false);
    }
  };
  const onOnline = () => {
    void runCheck(true);
  };

  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onOnline);

  return () => {
    window.clearTimeout(startupTimer);
    window.clearInterval(pollTimer);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('online', onOnline);
  };
}
