import { useEffect, useState } from 'react';
import { apiUrl } from '../lib/api';

/**
 * Lightweight connectivity health-ping to guard against captive portals / "fake online" states.
 * Never throws; returns `true` if the app origin or API health endpoint responds without redirect trap.
 */
export async function checkNetworkHealthPing(
  fetchFn: typeof fetch = fetch,
  timeoutMs = 3500
): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  if (typeof window === 'undefined' || typeof fetchFn !== 'function') {
    return true;
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const target = apiUrl(`/api/health?t=${Date.now()}`);
    const res = await fetchFn(target, {
      method: 'GET',
      cache: 'no-store',
      signal: controller?.signal,
    });
    if (res.ok) return true;
    // Fallback to static version.json on pure static/PWA hosting
    const fallbackRes = await fetchFn(`./version.json?t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller?.signal,
    });
    return fallbackRes.ok;
  } catch {
    return false;
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    let active = true;

    const verifyOnline = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (active) setIsOnline(false);
        return;
      }
      const reachable = await checkNetworkHealthPing();
      if (active) setIsOnline(reachable);
    };

    const handleOnline = () => {
      setIsOnline(true);
      void verifyOnline();
    };
    const handleOffline = () => setIsOnline(false);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void verifyOnline();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return isOnline;
}
