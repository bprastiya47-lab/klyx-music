import { Capacitor } from '@capacitor/core';

/**
 * ReFourX API & Media Proxy URL Resolver
 * Routes `/api/*` requests to `https://refourx.vercel.app` when needed, while
 * allowing Standalone Android APK builds to run fully on-device (direct HTTPS
 * artwork, native NewPipe search, native ExoPlayer stream, native LRCLIB lyrics).
 */

export const DEFAULT_CLOUD_API_BASE =
  (typeof import.meta.env.VITE_API_BASE_URL === 'string' &&
    import.meta.env.VITE_API_BASE_URL.trim().replace(/\/+$/, '')) ||
  'https://refourx.vercel.app';

export interface DesktopDiagnosticsSnapshot {
  platform: string;
  arch: string;
  wayland: boolean;
  mpris: {
    dbusActive: boolean;
    busName: string;
    statusPath: string;
    socketPath: string;
  } | null;
  ytdlpVerified: boolean;
  ytdlpReason: string;
  trayActive: boolean;
  safeStorageAvailable: boolean;
}

export interface TaktDesktopBridge {
  platform: string;
  version: string;
  apiBase: string;
  openLogs?: () => void;
  retryApp?: () => void;
  enterOfflineMode?: () => void;
  getTrayOnClose?: () => Promise<boolean>;
  setTrayOnClose?: (enabled: boolean) => Promise<void>;
  setAlwaysOnTop?: (enabled: boolean) => Promise<boolean>;
  getMediaShortcuts?: () => Promise<Record<string, string>>;
  setMediaShortcuts?: (shortcuts: Record<string, string>) => Promise<Record<string, string>>;
  vaultSet?: (provider: string, jsonValue: string) => Promise<boolean>;
  vaultGet?: (provider: string) => Promise<string | null>;
  vaultDelete?: (provider: string) => Promise<boolean>;
  vaultClearAll?: () => Promise<boolean>;
  setDiscordPresence?: (payload: {
    title: string;
    artist?: string;
    remainingSec?: number;
  }) => Promise<boolean>;
  clearDiscordPresence?: () => Promise<boolean>;
  checkForUpdates?: () => Promise<{ ok: boolean; version?: string | null; reason?: string }>;
  downloadUpdate?: () => Promise<boolean>;
  installUpdate?: () => Promise<boolean>;
  onUpdaterEvent?: (cb: (payload: Record<string, unknown>) => void) => () => void;
  getDesktopDiagnostics?: () => Promise<DesktopDiagnosticsSnapshot>;
  onMediaCommand?: (cb: (cmd: string) => void) => () => void;
  pushWidgetState?: (snapshot: unknown) => Promise<boolean>;
  setMiniWidgetOpen?: (open: boolean) => Promise<boolean>;
  getMiniWidgetOpen?: () => Promise<boolean>;
  setMiniWidgetAlwaysOnTop?: (enabled: boolean) => Promise<boolean>;
  setMiniWidgetOpacity?: (opacity: number) => Promise<number>;
  sendWidgetAction?: (payload: {
    action: string;
    moodId?: string;
    source?: string;
    timestamp?: number;
  }) => Promise<boolean>;
  focusMainWindow?: () => Promise<boolean>;
  onWidgetState?: (cb: (snapshot: unknown) => void) => () => void;
  onWidgetAction?: (cb: (payload: unknown) => void) => () => void;
  onMiniWidgetVisibilityChange?: (cb: (open: boolean) => void) => () => void;
}

declare global {
  interface Window {
    taktDesktop?: TaktDesktopBridge;
  }
}

export function isDesktopElectronRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.taktDesktop);
}

/**
 * Returns true when running inside the decoupled Standalone Android APK
 * (Capacitor Android shell or explicit `VITE_APK_STANDALONE=1` build).
 */
export function isStandaloneNativeApk(): boolean {
  try {
    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
      return true;
    }
  } catch {
    // Ignore when Capacitor bridge is not present
  }
  return import.meta.env.VITE_APK_STANDALONE === '1';
}

export function isNativeOrStaticRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  if (isDesktopElectronRuntime()) {
    return false;
  }
  const { protocol, hostname } = window.location;
  if (protocol === 'file:' || protocol === 'capacitor:' || protocol === 'ionic:') {
    return true;
  }
  if (hostname === 'localhost' && !import.meta.env.DEV) {
    return true;
  }
  return false;
}

export function getApiBaseUrl(): string {
  if (isDesktopElectronRuntime()) {
    return window.taktDesktop?.apiBase ?? '';
  }

  const configured =
    typeof import.meta.env.VITE_API_BASE_URL === 'string'
      ? import.meta.env.VITE_API_BASE_URL.trim().replace(/\/+$/, '')
      : '';

  if (isNativeOrStaticRuntime()) {
    return configured || DEFAULT_CLOUD_API_BASE;
  }

  return configured;
}

/**
 * Resolves any backend path (e.g. `/api/catalog/search?...` or `/api/media-proxy?url=...`)
 * into an absolute cloud URL on native/static runtimes, or a same-origin path on web dev/hosting.
 */
export function apiUrl(path: string): string {
  if (!path) return path;
  if (/^(https?:|blob:|data:)/i.test(path)) {
    return path;
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

function isSafeDirectPublicHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host) return false;
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Wraps an external audio or image URL with ReFourX's SSRF-safe media proxy using `apiUrl(...)`.
 * On Standalone Android APK, safe public HTTPS URLs (such as album artwork) load directly on-device
 * without depending on the Vercel `/api/media-proxy` endpoint.
 */
export function mediaProxyUrl(targetUrl: string): string {
  if (!targetUrl) return targetUrl;
  if (/^(blob:|data:)/i.test(targetUrl)) {
    return targetUrl;
  }
  if (targetUrl.startsWith('/api/media-proxy')) {
    return apiUrl(targetUrl);
  }
  if (isStandaloneNativeApk() && isSafeDirectPublicHttpsUrl(targetUrl)) {
    return targetUrl;
  }
  return apiUrl(`/api/media-proxy?url=${encodeURIComponent(targetUrl)}`);
}
