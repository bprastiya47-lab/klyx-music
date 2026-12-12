import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'panel';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);

  // Subtle, non-intrusive Service Worker update detection (never interrupts active playback)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    let active = true;
    let regRef: ServiceWorkerRegistration | null = null;

    const handleUpdateFound = () => {
      const installing = regRef?.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (
          active &&
          installing.state === 'installed' &&
          navigator.serviceWorker.controller
        ) {
          setWaitingWorker(installing);
        }
      });
    };

    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (!active || !reg) return;
        regRef = reg;
        if (reg.waiting && navigator.serviceWorker.controller) {
          setWaitingWorker(reg.waiting);
        }
        reg.addEventListener('updatefound', handleUpdateFound);
      })
      .catch(() => {
        // Ignore on unsupported contexts
      });

    return () => {
      active = false;
      regRef?.removeEventListener('updatefound', handleUpdateFound);
    };
  }, []);

  const applyServiceWorkerUpdate = () => {
    if (waitingWorker) {
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    }
    window.location.reload();
  };

  const swUpdateBanner =
    waitingWorker && !updateDismissed ? (
      <div
        role="status"
        className="mt-2 flex items-center justify-between gap-2 rounded-2xl border border-[var(--takt-accent)]/30 bg-[var(--takt-accent)]/10 px-3 py-2 text-xs text-white"
      >
        <div className="min-w-0">
          <p className="font-semibold text-[var(--takt-accent)]">Pembaruan PWA siap</p>
          <p className="text-[11px] text-white/65 truncate">
            Muat ulang kapan saja tanpa memutus lagu sekarang.
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={applyServiceWorkerUpdate}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--takt-accent)] px-2.5 py-1 text-[11px] font-semibold text-[#090909] cursor-pointer hover:opacity-90"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Perbarui</span>
          </button>
          <button
            type="button"
            onClick={() => setUpdateDismissed(true)}
            aria-label="Tunda pembaruan"
            className="rounded-full p-1 text-white/60 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    ) : null;

  if (isInstalled) {
    if (variant === 'panel') {
      return (
        <div>
          <span className="font-mono text-[11px] text-white/60">
            Terpasang (Standalone)
          </span>
          {swUpdateBanner}
        </div>
      );
    }
    return swUpdateBanner;
  }

  if (isInstallable) {
    return (
      <div className={variant === 'header' ? 'w-full' : ''}>
        <button
          type="button"
          onClick={install}
          className={
            variant === 'header'
              ? 'w-full inline-flex items-center justify-center gap-2 h-10 px-4 rounded-full bg-[var(--takt-accent)] text-[#090909] font-semibold text-xs hover:opacity-90 active:scale-[0.97] transition-all whitespace-nowrap cursor-pointer'
              : 'inline-flex items-center justify-center gap-2 min-h-[40px] px-5 rounded-full bg-[var(--takt-accent)] text-[#090909] font-semibold text-xs hover:opacity-90 active:scale-[0.97] transition-all whitespace-nowrap cursor-pointer'
          }
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Install ReFourX</span>
        </button>
        {swUpdateBanner}
      </div>
    );
  }

  if (isIOS || variant === 'panel') {
    return (
      <>
        <div className={variant === 'header' ? 'w-full' : ''}>
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            className={
              variant === 'header'
                ? 'w-full inline-flex items-center justify-center gap-2 h-10 px-4 rounded-full border border-white/[0.08] bg-[#141414] text-white font-medium text-xs hover:border-[var(--takt-accent)] transition-colors whitespace-nowrap cursor-pointer'
                : 'inline-flex items-center justify-center gap-2 min-h-[40px] px-4 rounded-full border border-white/[0.08] bg-white/5 text-white font-medium text-xs hover:border-[var(--takt-accent)] transition-colors whitespace-nowrap cursor-pointer'
            }
          >
            <Download className="w-3.5 h-3.5 text-[var(--takt-accent)] shrink-0" />
            <span>{isIOS ? 'Install di iPhone' : 'Install PWA'}</span>
          </button>
          {swUpdateBanner}
        </div>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="takt-install-guide-title"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full sm:max-w-sm rounded-t-[28px] sm:rounded-[28px] border border-white/[0.08] bg-[#141414]/95 backdrop-blur-xl p-6 shadow-2xl pb-safe"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sm:hidden flex justify-center pb-3">
                <div className="w-10 h-1 rounded-full bg-white/20" />
              </div>

              <div className="flex items-start justify-between gap-4 border-b border-white/[0.06] pb-4">
                <div>
                  <h3
                    id="takt-install-guide-title"
                    className="font-display text-2xl font-semibold tracking-tight text-white"
                  >
                    Pasang ReFourX
                  </h3>
                  <p className="mt-1 text-xs text-white/60">
                    Akses Offline Deck instan dari layar utama perangkat.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Tutup panduan instalasi"
                  className="w-10 h-10 rounded-full bg-white/5 border border-white/[0.08] flex items-center justify-center text-white/70 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ol className="mt-5 space-y-3 text-sm text-white/70">
                {isIOS ? (
                  <>
                    <li className="flex items-start gap-3">
                      <span className="font-mono text-xs text-[var(--takt-accent)] pt-0.5">01</span>
                      <span>
                        Ketuk tombol{' '}
                        <strong className="text-white inline-flex items-center gap-1">
                          <Share className="w-3.5 h-3.5 inline" /> Bagikan (Share)
                        </strong>{' '}
                        di Safari.
                      </span>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="font-mono text-xs text-[var(--takt-accent)] pt-0.5">02</span>
                      <span>
                        Pilih <strong className="text-white">Tambahkan ke Layar Utama</strong>.
                      </span>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="font-mono text-xs text-[var(--takt-accent)] pt-0.5">03</span>
                      <span>
                        Ketuk <strong className="text-white">Tambah</strong> untuk membuka ReFourX
                        dalam mode layar penuh.
                      </span>
                    </li>
                  </>
                ) : (
                  <>
                    <li className="flex items-start gap-3">
                      <span className="font-mono text-xs text-[var(--takt-accent)] pt-0.5">01</span>
                      <span>
                        Buka menu browser lalu pilih{' '}
                        <strong className="text-white">
                          Install ReFourX / Tambahkan ke Layar Utama
                        </strong>
                        .
                      </span>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="font-mono text-xs text-[var(--takt-accent)] pt-0.5">02</span>
                      <span>
                        Service Worker menyimpan antarmuka agar tetap dapat dibuka tanpa jaringan.
                      </span>
                    </li>
                  </>
                )}
              </ol>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full min-h-[46px] rounded-full bg-[var(--takt-accent)] text-[#090909] font-semibold text-sm hover:opacity-90 active:scale-[0.97] transition-all cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return swUpdateBanner;
};
