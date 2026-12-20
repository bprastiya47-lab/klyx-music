import { useEffect, useRef, useState } from 'react';
import { apiUrl } from '../lib/api';

export const ONLINE_RECHECK_EVENT = 'refourx:recheck-online';

export function isDesktopElectronRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as { taktDesktop?: unknown };
  if (win.taktDesktop) return true;
  if (typeof navigator !== 'undefined' && /\bElectron\b/i.test(navigator.userAgent || '')) {
    return true;
  }
  return false;
}

/**
 * Lightweight connectivity health-ping to guard against captive portals / "fake online" states.
 * Uses separate AbortControllers for `/api/health` (6000ms) and `./version.json` fallback (4000ms)
 * so an API timeout never aborts the static origin fallback.
 * On Electron Desktop (`127.0.0.1`), verifies local `/api/health` plus a proxy-tolerant remote check
 * so normal Windows desktop sessions never stall falsely on "Tidak ada jaringan".
 */
export async function checkNetworkHealthPing(
  fetchFn: typeof fetch = fetch,
  timeoutMs = 6000,
  fallbackTimeoutMs = 4000
): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  if (typeof window === 'undefined' || typeof fetchFn !== 'function') {
    return true;
  }

  const isElectron = isDesktopElectronRuntime();

  // Primary ping: /api/health with dedicated AbortController (6000ms)
  let localHealthOk = false;
  const apiController = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const apiTimer = apiController
    ? window.setTimeout(() => apiController.abort(), timeoutMs)
    : null;
  try {
    const target = apiUrl(`/api/health?t=${Date.now()}`);
    const res = await fetchFn(target, {
      method: 'GET',
      cache: 'no-store',
      signal: apiController?.signal,
    });
    if (res.ok) {
      localHealthOk = true;
      if (!isElectron) return true;
    }
  } catch {
    // Fall through to static origin / desktop internet probe
  } finally {
    if (apiTimer !== null) window.clearTimeout(apiTimer);
  }

  // Electron Desktop: local loopback server is alive; run a lightweight, proxy-tolerant internet probe
  if (isElectron && localHealthOk) {
    const netController = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const netTimer = netController
      ? window.setTimeout(() => netController.abort(), Math.min(timeoutMs, 5000))
      : null;
    try {
      const probeRes = await fetchFn(`https://refourx.vercel.app/version.json?t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        signal: netController?.signal,
      });
      if (probeRes.ok || probeRes.status < 500) return true;
    } catch {
      // Behind strict corporate/school proxies or slow DNS, do not falsely force offline when local server & OS say online
      return typeof navigator === 'undefined' || navigator.onLine !== false;
    } finally {
      if (netTimer !== null) window.clearTimeout(netTimer);
    }
    return true;
  }

  // Fallback ping: ./version.json with its own AbortController (4000ms); healthy when status < 500
  const fallbackController =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  const fallbackTimer = fallbackController
    ? window.setTimeout(() => fallbackController.abort(), fallbackTimeoutMs)
    : null;
  try {
    const fallbackRes = await fetchFn(`./version.json?t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      signal: fallbackController?.signal,
    });
    return fallbackRes.ok || fallbackRes.status < 500;
  } catch {
    return false;
  } finally {
    if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
  }
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const consecutiveFailuresRef = useRef(0);

  useEffect(() => {
    let active = true;

    const verifyOnline = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        consecutiveFailuresRef.current = 2;
        if (active) setIsOnline(false);
        return;
      }
      const reachable = await checkNetworkHealthPing();
      if (!active) return;

      if (reachable) {
        consecutiveFailuresRef.current = 0;
        setIsOnline(true);
      } else if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        consecutiveFailuresRef.current = 2;
        setIsOnline(false);
      } else {
        consecutiveFailuresRef.current += 1;
        if (consecutiveFailuresRef.current >= 2) {
          setIsOnline(false);
        }
      }
    };

    const handleOnline = () => {
      consecutiveFailuresRef.current = 0;
      setIsOnline(true);
      void verifyOnline();
    };
    const handleOffline = () => {
      consecutiveFailuresRef.current = 2;
      setIsOnline(false);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void verifyOnline();
      }
    };
    const handleRecheck = () => {
      consecutiveFailuresRef.current = 0;
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        setIsOnline(true);
      }
      void verifyOnline();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener(ONLINE_RECHECK_EVENT, handleRecheck);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(ONLINE_RECHECK_EVENT, handleRecheck);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Auto-retry every 12s while falsely marked offline even though browser reports navigator.onLine === true
  useEffect(() => {
    if (isOnline) return;
    let active = true;
    const retryTimer = window.setInterval(async () => {
      if (!active) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const reachable = await checkNetworkHealthPing();
      if (active && reachable) {
        consecutiveFailuresRef.current = 0;
        setIsOnline(true);
      }
    }, 12_000);

    return () => {
      active = false;
      window.clearInterval(retryTimer);
    };
  }, [isOnline]);

  return isOnline;
}
