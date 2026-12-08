import React from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Terjadi kesalahan tampilan tidak terduga.',
    };
  }

  override componentDidCatch(error: Error): void {
    console.error('[TAKT ErrorBoundary]', error);
  }

  handleReloadAndClearCache = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // Proceed to reload regardless
    }
    window.location.reload();
  };

  override render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#090909] text-[#FFFFFF] flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-3xl bg-[#141414] border border-white/[0.10] p-6 space-y-5 text-center shadow-2xl">
          <div className="w-12 h-12 rounded-2xl bg-[#FFFFFF]/15 border border-[#FFFFFF]/35 flex items-center justify-center mx-auto text-[#FFFFFF]">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-xl font-bold">ReFourX perlu dimuat ulang</h1>
            <p className="text-xs text-white/60 leading-relaxed">
              Pemulihan otomatis aktif agar layar tidak pernah kosong. Data playlist dan lagu offline Anda tetap aman.
            </p>
            {this.state.errorMessage && (
              <p className="mt-2 rounded-xl bg-black/40 border border-white/[0.06] px-3 py-2 font-mono text-[11px] text-white/55 break-words">
                {this.state.errorMessage}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={this.handleReloadAndClearCache}
            className="w-full h-11 rounded-full bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#090909] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Muat Ulang &amp; Bersihkan Cache</span>
          </button>
        </div>
      </div>
    );
  }
}
