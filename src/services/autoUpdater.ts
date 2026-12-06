import { Capacitor } from '@capacitor/core';

/**
 * Cross-Platform App Version Auto-Update Poller (Web, PWA, Capacitor Android/iOS, Electron).
 * Periodically polls `./version.json` on the current origin with `cache: 'no-store'`
 * so clients detect new releases cleanly without forcing jarring reload loops on web.
 */

export interface AppVersionManifest {
  version: string;
  buildTime: string;
  buildId: string;
}

const VERSION_STORAGE_KEY = 'klyx_active_build_id_v1';
const DEFAULT_POLL_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

/** Cache buckets that store user-owned offline data and must never be purged automatically. */
const PROTECTED_CACHE_PREFIXES = ['klyx-offline-audio-', 'klyx-whisper-weights-'];

function isProtectedCacheKey(key: string): boolean {
  return PROTECTED_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix));
}

/**
 * Identifies legacy `takt` caches or outdated Workbox precache buckets
 * (e.g. v1 precaches or precaches bound to an older domain/origin).
 */
export function isLegacyOrOutdatedCacheKey(
  key: string,
  currentOrigin?: string
): boolean {
  if (isProtectedCacheKey(key)) return false;

  // Any legacy TAKT cache bucket
  if (/takt/i.test(key)) return true;

  // Outdated Workbox precache versions (v1 or unversioned legacy precache)
  if (/^workbox-precache-v1\b/i.test(key) || /^precache-/i.test(key)) {
    return true;
  }

  // Workbox precache belonging to a different origin (e.g. old Vercel domain)
  if (/^workbox-precache/i.test(key)) {
    const originMatch = key.match(/https?:\/\/[^/\s]+/i);
    if (originMatch && currentOrigin && originMatch[0].toLowerCase() !== currentOrigin.toLowerCase()) {
      return true;
    }
  }

  return false;
}

/**
 * Asynchronously deletes legacy `takt` caches and outdated Workbox precache buckets
 * without interrupting active playback or triggering a page reload.
 */
export async function cleanupLegacyCachesOnStartup(): Promise<string[]> {
  if (typeof window === 'undefined' || !('caches' in window)) return [];
  try {
    const keys = await window.caches.keys();
    const currentOrigin = window.location?.origin;
    const toDelete = keys.filter((k) => isLegacyOrOutdatedCacheKey(k, currentOrigin));
    await Promise.all(toDelete.map((k) => window.caches.delete(k)));
    return toDelete;
  } catch {
    return [];
  }
}

export async function purgeStaleWorkboxCaches(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const keys = await window.caches.keys();
    await Promise.all(
      keys
        .filter((k) => !isProtectedCacheKey(k) && /workbox|precache|takt|klyx-html-navigation/i.test(k))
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
    // Always fetch version manifest from the current origin; never redirect to legacy domains.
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
 * Never triggers an automatic `window.location.reload()` loop on web (`!Capacitor.isNativePlatform()`).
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
      // Purge stale caches in the background so the next navigation uses the latest assets,
      // but NEVER force an automatic `window.location.reload()` on web (!Capacitor.isNativePlatform()).
      await purgeStaleWorkboxCaches();
      onUpdateAvailable(latest);
      window.dispatchEvent(
        new CustomEvent('klyx:app-update-available', { detail: latest })
      );
      if (Capacitor.isNativePlatform()) {
        // Native shells load bundled assets; no web reload loop needed.
        return;
      }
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
