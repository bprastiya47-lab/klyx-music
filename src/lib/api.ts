/**
 * TAKT API & Media Proxy URL Resolver
 * Automatically routes `/api/*` requests to the cloud backend when running in
 * native or static shells (Android Capacitor APK, iOS IPA, Electron EXE, file://).
 */

export const DEFAULT_CLOUD_API_BASE =
  (typeof import.meta.env.VITE_API_BASE_URL === 'string' && import.meta.env.VITE_API_BASE_URL.trim().replace(/\/+$/, '')) ||
  'https://klyxmusic.vercel.app';

export interface TaktDesktopBridge {
  platform: string;
  version: string;
  apiBase: string;
  openLogs?: () => void;
  retryApp?: () => void;
  getTrayOnClose?: () => Promise<boolean>;
  setTrayOnClose?: (enabled: boolean) => Promise<void>;
  onMediaCommand?: (cb: (cmd: string) => void) => () => void;
  pushWidgetState?: (snapshot: unknown) => Promise<boolean>;
  setMiniWidgetOpen?: (open: boolean) => Promise<boolean>;
  getMiniWidgetOpen?: () => Promise<boolean>;
  setMiniWidgetOpacity?: (opacity: number) => Promise<number>;
  sendWidgetAction?: (payload: { action: string; moodId?: string; source?: string; timestamp?: number }) => Promise<boolean>;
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

/**
 * Wraps an external audio or image URL with TAKT's SSRF-safe media proxy using `apiUrl(...)`
 * so album art and full-length streaming work seamlessly across Android APK, iOS IPA, Electron, and Web.
 */
export function mediaProxyUrl(targetUrl: string): string {
  if (!targetUrl) return targetUrl;
  if (/^(blob:|data:)/i.test(targetUrl)) {
    return targetUrl;
  }
  if (targetUrl.startsWith('/api/media-proxy')) {
    return apiUrl(targetUrl);
  }
  return apiUrl(`/api/media-proxy?url=${encodeURIComponent(targetUrl)}`);
}
