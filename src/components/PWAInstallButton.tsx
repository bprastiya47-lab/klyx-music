import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'panel';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'panel') {
      return (
        <span className="font-mono text-[11px] text-[#8E8D8A]">
          Terpasang (Standalone)
        </span>
      );
    }
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'header'
            ? 'w-full inline-flex items-center justify-center gap-2 h-9 px-3 rounded-[4px] bg-[#FF4D2D] text-[#0D0D0F] font-semibold text-xs hover:bg-[#FF6245] transition-colors whitespace-nowrap cursor-pointer'
            : 'inline-flex items-center justify-center gap-2 min-h-[38px] px-4 rounded-[4px] bg-[#FF4D2D] text-[#0D0D0F] font-semibold text-xs hover:bg-[#FF6245] transition-colors whitespace-nowrap cursor-pointer'
        }
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install TAKT</span>
      </button>
    );
  }

  if (isIOS || variant === 'panel') {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'header'
              ? 'w-full inline-flex items-center justify-center gap-2 h-9 px-3 rounded-[4px] border border-white/[0.08] bg-[#141417] text-[#F4F3EF] font-medium text-xs hover:border-[#FF4D2D] transition-colors whitespace-nowrap cursor-pointer'
              : 'inline-flex items-center justify-center gap-2 min-h-[38px] px-4 rounded-[4px] border border-white/[0.08] bg-[#09090B] text-[#F4F3EF] font-medium text-xs hover:border-[#FF4D2D] transition-colors whitespace-nowrap cursor-pointer'
          }
        >
          <Download className="w-3.5 h-3.5 text-[#FF4D2D] shrink-0" />
          <span>{isIOS ? 'Install di iPhone' : 'Install PWA'}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="takt-install-guide-title"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-[6px] border border-white/[0.1] bg-[#141417] p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4 border-b border-white/[0.07] pb-4">
                <div>
                  <h3
                    id="takt-install-guide-title"
                    className="font-display text-2xl font-semibold tracking-tight text-[#F4F3EF]"
                  >
                    Pasang TAKT
                  </h3>
                  <p className="mt-1 text-xs text-[#8E8D8A]">
                    Akses Offline Deck instan dari layar utama perangkat.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Tutup panduan instalasi"
                  className="w-9 h-9 rounded-[4px] border border-white/[0.08] flex items-center justify-center text-[#8E8D8A] hover:text-[#F4F3EF] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ol className="mt-5 space-y-3 text-sm text-[#8E8D8A]">
                {isIOS ? (
                  <>
                    <li className="flex items-start gap-3">
                      <span className="font-mono text-xs text-[#FF4D2D] pt-0.5">01</span>
                      <span>
                        Ketuk tombol{' '}
                        <strong className="text-[#F4F3EF] inline-flex items-center gap-1">
                          <Share className="w-3.5 h-3.5 inline" /> Bagikan (Share)
                        </strong>{' '}
                        di Safari.
                      </span>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="font-mono text-xs text-[#FF4D2D] pt-0.5">02</span>
                      <span>
                        Pilih <strong className="text-[#F4F3EF]">Tambahkan ke Layar Utama</strong>.
                      </span>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="font-mono text-xs text-[#FF4D2D] pt-0.5">03</span>
                      <span>
                        Ketuk <strong className="text-[#F4F3EF]">Tambah</strong> untuk membuka TAKT
                        dalam mode layar penuh.
                      </span>
                    </li>
                  </>
                ) : (
                  <>
                    <li className="flex items-start gap-3">
                      <span className="font-mono text-xs text-[#FF4D2D] pt-0.5">01</span>
                      <span>
                        Buka menu browser lalu pilih{' '}
                        <strong className="text-[#F4F3EF]">
                          Install TAKT / Tambahkan ke Layar Utama
                        </strong>
                        .
                      </span>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="font-mono text-xs text-[#FF4D2D] pt-0.5">02</span>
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
                className="mt-6 w-full min-h-[44px] rounded-[4px] bg-[#FF4D2D] text-[#0D0D0F] font-semibold text-sm hover:bg-[#FF6245] transition-colors cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
