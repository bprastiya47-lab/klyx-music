import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Only register Service Worker in standard HTTP(S) web environments (skip file:// and capacitor:// native shells)
const canRegisterSw =
  typeof window !== 'undefined' &&
  (window.location.protocol === 'https:' ||
    (window.location.protocol === 'http:' && window.location.hostname === 'localhost'));

if (canRegisterSw && !window.location.protocol.startsWith('capacitor')) {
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

createRoot(document.getElementById('root')!).render(<App />);
