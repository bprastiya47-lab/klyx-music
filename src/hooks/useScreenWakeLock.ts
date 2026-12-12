import { useEffect, useState } from 'react';

/**
 * Keeps the screen awake via the Screen Wake Lock API while `active` is true
 * (used for Fullscreen Lyrics and Driving Mode). Automatically re-acquires when
 * returning to the foreground tab and cleanly releases on exit.
 */
export function useScreenWakeLock(active: boolean): { supported: boolean; locked: boolean } {
  const supported =
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof navigator.wakeLock?.request === 'function';
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    if (!active || !supported) {
      setLocked(false);
      return;
    }

    let cancelled = false;
    let sentinel: WakeLockSentinel | null = null;

    const acquire = async () => {
      try {
        if (!navigator.wakeLock?.request || document.visibilityState !== 'visible') return;
        const lock = await navigator.wakeLock.request('screen');
        if (cancelled) {
          await lock.release().catch(() => {});
          return;
        }
        sentinel = lock;
        setLocked(true);
        lock.addEventListener('release', () => {
          if (!cancelled) setLocked(false);
        });
      } catch {
        if (!cancelled) setLocked(false);
      }
    };

    void acquire();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && (!sentinel || sentinel.released)) {
        void acquire();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (sentinel && !sentinel.released) {
        void sentinel.release().catch(() => {});
      }
      setLocked(false);
    };
  }, [active, supported]);

  return { supported, locked };
}
