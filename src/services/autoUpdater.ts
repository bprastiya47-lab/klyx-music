import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { APP_VERSION } from '../brand/brand';
import { isStandaloneNativeApk } from '../lib/api';

/**
 * Cross-Platform App Version Auto-Update Poller (Web, PWA, Standalone Android APK, iOS, Electron).
 * - Web/PWA: Polls `./version.json` on the current origin with `cache: 'no-store'`.
 * - Standalone Android APK: Polls GitHub Releases API directly (`GITHUB_RELEASES_LATEST_URL`)
 *   and compares semantic version (`compareSemver`) against actual installed APK version.
 */

export interface AppVersionManifest {
  version: string;
  buildTime: string;
  buildId: string;
  downloadUrl?: string;
  checksumUrl?: string;
  sha256?: string;
  assetName?: string;
  source?: 'web' | 'github-releases';
}

export interface Sha256VerificationResult {
  valid: boolean;
  actualHex: string;
  expectedHex: string;
}

const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/i;

/**
 * Parses a standard SHA256SUMS.txt file (`<64-hex>  <filename>`) into a filename -> hex map.
 */
export function parseSha256SumsText(content: string): Map<string, string> {
  const result = new Map<string, string>();
  if (!content || typeof content !== 'string') return result;
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (!match) continue;
    const hash = match[1].toLowerCase();
    const filename = match[2].trim().split(/[\\/]/).pop() || '';
    if (filename && SHA256_HEX_PATTERN.test(hash)) {
      result.set(filename, hash);
    }
  }
  return result;
}

/**
 * Computes a lowercase SHA-256 hex digest using Web Crypto SubtleCrypto.
 */
export async function computeSha256Hex(data: ArrayBuffer | Uint8Array | string): Promise<string> {
  const bytes =
    typeof data === 'string'
      ? new TextEncoder().encode(data)
      : data instanceof Uint8Array
        ? data
        : new Uint8Array(data);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Verifies payload bytes/text against an expected SHA-256 hex checksum.
 */
export async function verifySha256Checksum(
  data: ArrayBuffer | Uint8Array | string,
  expectedHex: string
): Promise<Sha256VerificationResult> {
  const cleanExpected = String(expectedHex || '').trim().toLowerCase();
  const actualHex = await computeSha256Hex(data);
  if (!SHA256_HEX_PATTERN.test(cleanExpected)) {
    return { valid: false, actualHex, expectedHex: cleanExpected };
  }
  let diff = actualHex.length ^ cleanExpected.length;
  for (let i = 0; i < actualHex.length; i += 1) {
    diff |= actualHex.charCodeAt(i) ^ cleanExpected.charCodeAt(i);
  }
  return { valid: diff === 0, actualHex, expectedHex: cleanExpected };
}

export interface ManualUpdateCheckResult {
  status: 'available' | 'up-to-date' | 'offline' | 'error';
  installedVersion: string;
  latest: AppVersionManifest | null;
}

export interface StorageUsageEstimate {
  supported: boolean;
  totalUsageBytes: number;
  quotaBytes: number;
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

function parseSemverParts(raw: string): { nums: number[]; pre: string } {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^v/i, '')
    .split('+')[0]
    .trim();
  if (!cleaned) return { nums: [0, 0, 0], pre: '' };
  const dashIdx = cleaned.indexOf('-');
  const mainPart = dashIdx >= 0 ? cleaned.slice(0, dashIdx) : cleaned;
  const prePart = dashIdx >= 0 ? cleaned.slice(dashIdx + 1).trim() : '';
  const nums = mainPart
    .split('.')
    .map((seg) => {
      const m = seg.match(/\d+/);
      return m ? Number(m[0]) : 0;
    });
  while (nums.length < 3) nums.push(0);
  return { nums, pre: prePart };
}

/**
 * Compares two semantic version strings (e.g. "12.1.42" vs "v12.1.0").
 * Returns `1` if `a > b`, `-1` if `a < b`, or `0` if equal.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  const maxLen = Math.max(pa.nums.length, pb.nums.length);
  for (let i = 0; i < maxLen; i++) {
    const na = pa.nums[i] ?? 0;
    const nb = pb.nums[i] ?? 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  if (!pa.pre && pb.pre) return 1;
  if (pa.pre && !pb.pre) return -1;
  if (pa.pre && pb.pre) {
    if (pa.pre > pb.pre) return 1;
    if (pa.pre < pb.pre) return -1;
  }
  return 0;
}

/**
 * Returns the actual installed application version:
 * - Native Android/iOS: reads Capacitor `App.getInfo().version`, falling back to `APP_VERSION`.
 * - Web/Desktop: returns `APP_VERSION` synced from `package.json`.
 */
export async function getInstalledAppVersion(): Promise<string> {
  try {
    if (Capacitor.isNativePlatform()) {
      const info = await CapacitorApp.getInfo();
      if (info?.version && String(info.version).trim()) {
        return String(info.version).trim();
      }
    }
  } catch {
    // Fallback to bundled APP_VERSION
  }
  if (typeof window !== 'undefined' && window.taktDesktop?.version) {
    return String(window.taktDesktop.version).trim() || APP_VERSION;
  }
  return APP_VERSION;
}

export function isManifestNewerThanVersion(
  manifest: Pick<AppVersionManifest, 'version'>,
  installedVersion: string
): boolean {
  return compareSemver(manifest.version, installedVersion) > 0;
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
 * Automatically picks the right installer asset for Android (.apk), Windows (.exe/.zip),
 * or Linux (.AppImage/.deb/.rpm), plus the matching SHA256SUMS manifest when present.
 */
export function parseGitHubReleaseToManifest(
  payload: unknown,
  targetPlatform?: 'android' | 'win32' | 'linux' | 'web'
): AppVersionManifest | null {
  if (!payload || typeof payload !== 'object') return null;
  const raw = payload as {
    id?: number | string;
    tag_name?: string;
    name?: string;
    body?: string;
    published_at?: string;
    html_url?: string;
    assets?: Array<{ name?: string; browser_download_url?: string }>;
  };

  const tag = String(raw.tag_name || raw.name || '').trim();
  const bodyVersionMatch = String(raw.body || '').match(
    /(?:build-version:\s*|build\s+`?)(\d+\.\d+\.\d+(?:[-+][a-z0-9.]+)?)/i
  );
  const tagLooksNumeric = /^v?\.?\d+(?:\.\d+)+/i.test(tag);
  const cleanVersion = tagLooksNumeric
    ? tag.replace(/^v\.?/i, '').trim()
    : bodyVersionMatch?.[1]?.trim() || tag.replace(/^v\.?/i, '').trim();
  const buildId =
    tag === 'latest' && (bodyVersionMatch?.[1] || raw.published_at)
      ? `latest-${bodyVersionMatch?.[1] || raw.published_at}`
      : tag || (raw.id !== undefined ? `gh-${raw.id}` : '');
  if (!buildId) return null;

  const assets = Array.isArray(raw.assets) ? raw.assets : [];
  const resolvedPlatform =
    targetPlatform ||
    (typeof window !== 'undefined' && window.taktDesktop?.platform === 'linux'
      ? 'linux'
      : typeof window !== 'undefined' && window.taktDesktop?.platform === 'win32'
        ? 'win32'
        : 'android');

  const findAsset = (pattern: RegExp) =>
    assets.find(
      (asset) =>
        typeof asset?.name === 'string' &&
        pattern.test(asset.name) &&
        isSafeGitHubReleaseAssetUrl(asset.browser_download_url)
    );

  const primaryAsset =
    resolvedPlatform === 'linux'
      ? findAsset(/\.AppImage$/i) || findAsset(/\.deb$/i) || findAsset(/\.rpm$/i)
      : resolvedPlatform === 'win32'
        ? findAsset(/Setup.*\.exe$/i) || findAsset(/\.exe$/i) || findAsset(/\.zip$/i)
        : findAsset(/\.apk$/i);

  const checksumAsset =
    resolvedPlatform === 'linux'
      ? findAsset(/SHA256SUMS-linux\.txt$/i) || findAsset(/SHA256SUMS\.txt$/i)
      : findAsset(/SHA256SUMS\.txt$/i);

  const downloadUrl = primaryAsset?.browser_download_url
    ? primaryAsset.browser_download_url
    : isSafeGitHubReleaseAssetUrl(raw.html_url)
      ? raw.html_url
      : undefined;

  return {
    version: cleanVersion || APP_VERSION,
    buildTime: String(raw.published_at || ''),
    buildId: `github-${buildId}`,
    downloadUrl,
    assetName: primaryAsset?.name,
    checksumUrl: checksumAsset?.browser_download_url,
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

export async function estimateAppStorage(): Promise<StorageUsageEstimate> {
  if (typeof navigator === 'undefined' || typeof navigator.storage?.estimate !== 'function') {
    return { supported: false, totalUsageBytes: 0, quotaBytes: 0 };
  }
  try {
    const est = await navigator.storage.estimate();
    return {
      supported: true,
      totalUsageBytes: Math.max(0, Number(est?.usage || 0)),
      quotaBytes: Math.max(0, Number(est?.quota || 0)),
    };
  } catch {
    return { supported: false, totalUsageBytes: 0, quotaBytes: 0 };
  }
}

/**
 * Safely clears only temporary Cache API buckets (API responses, HTML navigation, stale precaches),
 * strictly preserving offline audio downloads, Whisper weights, playlists, and user account state.
 */
export async function clearTemporarySafeCaches(): Promise<{
  deletedCacheKeys: string[];
  estimatedFreedBytes: number;
}> {
  const before = await estimateAppStorage();
  const deletedCacheKeys: string[] = [];

  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const keys = await window.caches.keys();
      const safeToDelete = keys.filter((k) => !isProtectedCacheKey(k));
      await Promise.all(
        safeToDelete.map(async (k) => {
          const ok = await window.caches.delete(k);
          if (ok) deletedCacheKeys.push(k);
        })
      );
    } catch {
      // Ignore cache API errors
    }
  }

  const after = await estimateAppStorage();
  const estimatedFreedBytes =
    before.supported && after.supported
      ? Math.max(0, before.totalUsageBytes - after.totalUsageBytes)
      : 0;

  return { deletedCacheKeys, estimatedFreedBytes };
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
      version: String(data.version || APP_VERSION),
      buildTime: String(data.buildTime || ''),
      buildId: data.buildId.trim(),
      source: 'web',
    };
  } catch {
    return null;
  }
}

/**
 * On-demand version check triggered by "Cek Pembaruan Sekarang" in SettingsModal.
 * Compares `latest.version` against installed APK/app version via `compareSemver`.
 */
export async function checkForAppUpdateNow(opts?: {
  fetchFn?: typeof fetch;
  standaloneApk?: boolean;
  installedVersion?: string;
}): Promise<ManualUpdateCheckResult> {
  const installedVersion = opts?.installedVersion ?? (await getInstalledAppVersion());
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { status: 'offline', installedVersion, latest: null };
  }

  const latest = await checkLatestAppVersion(opts?.fetchFn ?? fetch, {
    standaloneApk: opts?.standaloneApk,
  });
  if (!latest) {
    return { status: 'error', installedVersion, latest: null };
  }

  const semverNewer = isManifestNewerThanVersion(latest, installedVersion);
  let webBuildChanged = false;
  if (latest.source === 'web' && typeof sessionStorage !== 'undefined') {
    try {
      const activeBuild =
        sessionStorage.getItem(VERSION_STORAGE_KEY) ||
        sessionStorage.getItem(LEGACY_VERSION_STORAGE_KEY);
      if (activeBuild && activeBuild !== latest.buildId) {
        webBuildChanged = true;
      }
    } catch {
      // Ignore storage access restrictions
    }
  }

  if (semverNewer || webBuildChanged) {
    return { status: 'available', installedVersion, latest };
  }
  return { status: 'up-to-date', installedVersion, latest };
}

/**
 * Starts silent background version polling on startup, every 15 minutes, and on tab focus/reconnect.
 * - On standalone Android APK: compares installed semver against GitHub Releases latest version.
 * - On Web/PWA: compares session buildId & semver against `./version.json` without reload loops.
 */
export function startVersionAutoCheck(
  onUpdateAvailable: (manifest: AppVersionManifest) => void,
  intervalMs = DEFAULT_POLL_INTERVAL_MS,
  opts?: { fetchFn?: typeof fetch; standaloneApk?: boolean; installedVersion?: string }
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

    const latest = await checkLatestAppVersion(opts?.fetchFn ?? fetch, {
      standaloneApk: opts?.standaloneApk,
    });
    if (!latest) return;

    // Standalone APK compares actual installed version against GitHub Releases semver
    if (latest.source === 'github-releases') {
      const installedVersion = opts?.installedVersion ?? (await getInstalledAppVersion());
      if (isManifestNewerThanVersion(latest, installedVersion)) {
        notified = true;
        try {
          sessionStorage.setItem(VERSION_STORAGE_KEY, latest.buildId);
        } catch {
          // Ignore storage errors
        }
        onUpdateAvailable(latest);
        window.dispatchEvent(
          new CustomEvent('klyx:app-update-available', { detail: latest })
        );
      }
      return;
    }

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
