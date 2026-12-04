import { Capacitor } from '@capacitor/core';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

const isNativeCapacitor = Capacitor.isNativePlatform();
const isElectronDesktop =
  typeof window !== 'undefined' &&
  Boolean((window as unknown as { taktDesktop?: unknown }).taktDesktop);

if (isNativeCapacitor || isElectronDesktop) {
  // CRITICAL APK FIX: Never run a PWA Service Worker inside Capacitor/Electron native shells.
  // Proactively unregister any stale SW & purge Workbox caches from older APK installs so updates never black-screen.
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
  }
  if (typeof window !== 'undefined' && 'caches' in window) {
    window.caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => /workbox|precache|takt-/i.test(k))
            .map((k) => window.caches.delete(k))
        )
      )
      .catch(() => {});
  }
} else {
  const canRegisterSw =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'https:' ||
      (window.location.protocol === 'http:' && window.location.hostname === 'localhost'));

  if (canRegisterSw) {
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        window.dispatchEvent(
          new CustomEvent('takt:sw-update-available', {
            detail: { reload: () => updateSW(true) },
          })
        );
      },
    });
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
