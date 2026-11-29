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
        <span className="font-mono text-[11px] text-[#94A3B8]">
          Terpasang (Standalone PWA)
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
            ? 'inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-[#E5B980] text-[#0A0C10] font-bold text-[11px] hover:bg-[#F0CCA0] transition-colors whitespace-nowrap shrink-0 cursor-pointer'
            : 'inline-flex items-center justify-center gap-2 min-h-[38px] px-4 rounded-full bg-[#E5B980] text-[#0A0C10] font-bold text-xs hover:bg-[#F0CCA0] transition-colors whitespace-nowrap cursor-pointer'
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
              ? 'inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-white/[0.08] bg-white/[0.04] text-[#F1F5F9] font-medium text-[11px] hover:border-[#E5B980]/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
              : 'inline-flex items-center justify-center gap-2 min-h-[38px] px-4 rounded-full border border-white/[0.08] bg-white/[0.05] text-[#F1F5F9] font-semibold text-xs hover:border-[#E5B980]/50 transition-colors whitespace-nowrap cursor-pointer'
          }
        >
          <Download className="w-3.5 h-3.5 text-[#E5B980] shrink-0" />
          <span>{isIOS ? 'Install di iPhone' : 'Install PWA'}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A0C10]/80 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="takt-install-guide-title"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-3xl border border-white/[0.08] bg-[#13161E] p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3
                    id="takt-install-guide-title"
                    className="font-display text-lg font-bold tracking-tight text-[#F1F5F9]"
                  >
                    Pasang TAKT ke Layar Utama
                  </h3>
                  <p className="mt-1 text-xs text-[#94A3B8]">
                    Akses Offline Deck instan tanpa memuat ulang aset aplikasi.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Tutup panduan instalasi"
                  className="w-9 h-9 rounded-full bg-white/[0.06] flex items-center justify-center text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ol className="mt-5 space-y-3 text-sm text-[#CBD5E1]">
                {isIOS ? (
                  <>
                    <li className="flex items-start gap-3">
                      <span className="font-mono text-xs text-[#E5B980] pt-0.5">01</span>
                      <span>
                        Ketuk tombol{' '}
                        <strong className="text-[#F1F5F9] inline-flex items-center gap-1">
                          <Share className="w-3.5 h-3.5 inline" /> Bagikan (Share)
                        </strong>{' '}
                        di Safari.
                      </span>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="font-mono text-xs text-[#E5B980] pt-0.5">02</span>
                      <span>
                        Pilih <strong className="text-[#F1F5F9]">Tambahkan ke Layar Utama</strong>.
                      </span>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="font-mono text-xs text-[#E5B980] pt-0.5">03</span>
                      <span>
                        Ketuk <strong className="text-[#F1F5F9]">Tambah</strong> untuk membuka TAKT
                        seperti aplikasi native.
                      </span>
                    </li>
                  </>
                ) : (
                  <>
                    <li className="flex items-start gap-3">
                      <span className="font-mono text-xs text-[#E5B980] pt-0.5">01</span>
                      <span>
                        Buka menu Chrome / Edge lalu pilih{' '}
                        <strong className="text-[#F1F5F9]">
                          Install TAKT / Tambahkan ke Layar Utama
                        </strong>
                        .
                      </span>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="font-mono text-xs text-[#E5B980] pt-0.5">02</span>
                      <span>
                        Service Worker menyimpan seluruh kode UI agar tetap dapat dibuka dalam mode
                        pesawat.
                      </span>
                    </li>
                  </>
                )}
              </ol>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full min-h-[44px] rounded-full bg-[#E5B980] text-[#0A0C10] font-bold text-sm hover:bg-[#F0CCA0] transition-colors cursor-pointer"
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
