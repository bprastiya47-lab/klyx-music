import { Capacitor } from '@capacitor/core';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { DesktopMiniWidget } from './components/DesktopMiniWidget.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import {
  cleanupLegacyCachesOnStartup,
  purgeStaleWorkboxCaches,
} from './services/autoUpdater';
import './index.css';

const isNativeCapacitor = Capacitor.isNativePlatform();
const isElectronDesktop =
  typeof window !== 'undefined' &&
  Boolean((window as unknown as { taktDesktop?: unknown }).taktDesktop);
const isStandaloneMiniWidget =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('mode') === 'mini-widget';

if (import.meta.env.DEV) {
  // Always unregister any stale Service Worker & clear Cache Storage in dev
  // so HMR and `:root` CSS edits take effect immediately without stale PWA bundles.
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
  }
  if (typeof window !== 'undefined' && 'caches' in window) {
    window.caches
      .keys()
      .then((keys) => Promise.all(keys.map((k) => window.caches.delete(k))))
      .catch(() => {});
  }
} else if (isNativeCapacitor || isElectronDesktop) {
  // CRITICAL APK FIX: Never run a PWA Service Worker inside Capacitor/Electron native shells.
  // Proactively unregister any stale SW & purge Workbox caches from older APK installs so updates never black-screen.
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
  }
  void purgeStaleWorkboxCaches();
} else if (!isStandaloneMiniWidget) {
  // Asynchronously purge legacy `takt` caches and outdated workbox precache buckets on web startup
  // without blocking initial render, interrupting active playback, or triggering a jarring reload.
  void cleanupLegacyCachesOnStartup();

  const canRegisterSw =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'https:' ||
      (window.location.protocol === 'http:' && window.location.hostname === 'localhost'));

  if (canRegisterSw) {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      let controllerReloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (controllerReloaded) return;
        controllerReloaded = true;
        const RELOAD_GUARD_KEY = 'refourx_sw_controller_reloaded_v1';
        try {
          if (window.sessionStorage.getItem(RELOAD_GUARD_KEY) === '1') return;
          window.sessionStorage.setItem(RELOAD_GUARD_KEY, '1');
        } catch {
          // Ignore sessionStorage restrictions in private contexts
        }
        void cleanupLegacyCachesOnStartup().finally(() => {
          window.location.reload();
        });
      });
    }

    const updateSW = registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        // Silently check for updated PWA builds every 15 minutes
        window.setInterval(() => {
          if (navigator.onLine) {
            registration.update().catch(() => {});
          }
        }, 15 * 60 * 1000);
      },
      onNeedRefresh() {
        // Purge stale workbox caches in the background and let the user opt in to reload
        // instead of forcing an automatic reload that interrupts playback or flashes black.
        void cleanupLegacyCachesOnStartup();
        window.dispatchEvent(
          new CustomEvent('takt:sw-update-available', {
            detail: {
              reload: () => {
                void purgeStaleWorkboxCaches().finally(() => {
                  void updateSW(true);
                });
              },
            },
          })
        );
      },
    });
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    {isStandaloneMiniWidget ? <DesktopMiniWidget mode="electron-window" /> : <App />}
  </ErrorBoundary>
);
