import { Capacitor } from '@capacitor/core';
import { isStandaloneNativeApk } from '../lib/api';

/**
 * Cross-Platform App Version Auto-Update Poller (Web, PWA, Standalone Android APK, iOS, Electron).
 * - Web/PWA: Polls `./version.json` on the current origin with `cache: 'no-store'`.
 * - Standalone Android APK: Polls GitHub Releases API directly (`GITHUB_RELEASES_LATEST_URL`)
 *   so APK updates never depend on Vercel web hosting.
 */

export interface AppVersionManifest {
  version: string;
  buildTime: string;
  buildId: string;
  downloadUrl?: string;
  source?: 'web' | 'github-releases';
}

export const GITHUB_RELEASES_LATEST_URL =
  'https://api.github.com/repos/bprastiya47-lab/klyx-music/releases/latest';

const VERSION_STORAGE_KEY = 'refourx_active_build_id_v1';
const LEGACY_VERSION_STORAGE_KEY = 'klyx_active_build_id_v1';
const DEFAULT_POLL_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

/** Cache buckets that store user-owned offline data and must never be purged automatically. */
const PROTECTED_CACHE_PREFIXES = [
  'refourx-offline-audio-',
  'refourx-whisper-weights-',
  'klyx-offline-audio-',
  'klyx-whisper-weights-',
];

function isProtectedCacheKey(key: string): boolean {
  return PROTECTED_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function isSafeGitHubReleaseAssetUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'github.com' ||
      host.endsWith('.github.com') ||
      host === 'objects.githubusercontent.com' ||
      host.endsWith('.githubusercontent.com')
    );
  } catch {
    return false;
  }
}

/**
 * Converts a GitHub Releases `/releases/latest` JSON response into an `AppVersionManifest`.
 */
export function parseGitHubReleaseToManifest(payload: unknown): AppVersionManifest | null {
  if (!payload || typeof payload !== 'object') return null;
  const raw = payload as {
    id?: number | string;
    tag_name?: string;
    name?: string;
    published_at?: string;
    html_url?: string;
    assets?: Array<{ name?: string; browser_download_url?: string }>;
  };

  const tag = String(raw.tag_name || raw.name || '').trim();
  const cleanVersion = tag.replace(/^v/i, '').trim();
  const buildId = tag || (raw.id !== undefined ? `gh-${raw.id}` : '');
  if (!buildId) return null;

  const apkAsset = Array.isArray(raw.assets)
    ? raw.assets.find(
        (asset) =>
          typeof asset?.name === 'string' &&
          /\.apk$/i.test(asset.name) &&
          isSafeGitHubReleaseAssetUrl(asset.browser_download_url)
      )
    : undefined;

  const downloadUrl = apkAsset?.browser_download_url
    ? apkAsset.browser_download_url
    : isSafeGitHubReleaseAssetUrl(raw.html_url)
      ? raw.html_url
      : undefined;

  return {
    version: cleanVersion || '11.0.0',
    buildTime: String(raw.published_at || ''),
    buildId: `github-${buildId}`,
    downloadUrl,
    source: 'github-releases',
  };
}

/**
 * Identifies legacy `takt`/`klyx` caches or outdated Workbox precache buckets
 * (e.g. v1 precaches or precaches bound to an older domain/origin).
 */
export function isLegacyOrOutdatedCacheKey(
  key: string,
  currentOrigin?: string
): boolean {
  if (isProtectedCacheKey(key)) return false;

  // Any legacy TAKT cache bucket
  if (/takt/i.test(key)) {
    return true;
  }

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
 * Asynchronously deletes legacy `takt`/`klyx` caches and outdated Workbox precache buckets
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
        .filter(
          (k) =>
            !isProtectedCacheKey(k) &&
            /workbox|precache|takt|klyx-html-navigation|refourx-html-navigation/i.test(k)
        )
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
  fetchFn: typeof fetch = fetch,
  opts?: { standaloneApk?: boolean }
): Promise<AppVersionManifest | null> {
  if (typeof window === 'undefined') return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  const useStandaloneGithub = opts?.standaloneApk ?? isStandaloneNativeApk();
  if (useStandaloneGithub) {
    try {
      const res = await fetchFn(GITHUB_RELEASES_LATEST_URL, {
        cache: 'no-store',
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!res.ok) return null;
      const data = await res.json();
      return parseGitHubReleaseToManifest(data);
    } catch {
      return null;
    }
  }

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
      version: String(data.version || '11.0.0'),
      buildTime: String(data.buildTime || ''),
      buildId: data.buildId.trim(),
      source: 'web',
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
    initialBuildId =
      sessionStorage.getItem(VERSION_STORAGE_KEY) ||
      sessionStorage.getItem(LEGACY_VERSION_STORAGE_KEY);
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
