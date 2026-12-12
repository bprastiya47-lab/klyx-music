import React from 'react';
import { Check, Copy, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { APP_VERSION } from '../brand/brand';
import { diagLog, exportDiagReport } from '../lib/diag';
import { setSafeModeSessionActive } from '../utils/appPreferences';
import { saveHandsFreeVoiceEnabled } from '../features/v10/voiceBot/voiceEngine';

export interface ErrorBoundaryProps {
  children: React.ReactNode;
  variant?: 'screen' | 'modal';
  featureName?: string;
  onRecover?: () => void;
  onClose?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  copiedDiag: boolean;
  copyError: string | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      copiedDiag: false,
      copyError: null,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || 'Terjadi kesalahan tampilan tidak terduga.',
      copiedDiag: false,
      copyError: null,
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    const scope = this.props.featureName || 'AppRoot';
    const stackLine = info?.componentStack
      ? info.componentStack.trim().split('\n')[0]?.trim() || ''
      : '';
    diagLog(
      scope,
      'error',
      'REACT_ERROR_BOUNDARY',
      `${error?.message || 'Unknown render error'}${stackLine ? ` (${stackLine})` : ''}`
    );
  }

  handleRecoverSession = (): void => {
    this.setState({
      hasError: false,
      errorMessage: '',
      copiedDiag: false,
      copyError: null,
    });
    this.props.onRecover?.();
  };

  handleCopyDiagnostics = async (): Promise<void> => {
    const report = exportDiagReport({
      appVersion: APP_VERSION,
      engineKind: this.props.featureName ? `isolated:${this.props.featureName}` : 'app-shell',
      platform: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
    });
    const fullText = `${report}\n\nLast Error: ${this.state.errorMessage || 'N/A'}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullText);
        this.setState({ copiedDiag: true, copyError: null });
        return;
      }
      this.setState({
        copiedDiag: false,
        copyError: 'Papan klip tidak tersedia di browser ini.',
      });
    } catch {
      this.setState({
        copiedDiag: false,
        copyError: 'Gagal menyalin diagnostik ke papan klip.',
      });
    }
  };

  handleEnterSafeMode = (): void => {
    // Disables visualizer, theme animations & always-on wake-word for this session
    // without touching playlists, preferences, or offline audio cache.
    setSafeModeSessionActive(true);
    saveHandsFreeVoiceEnabled(false);
    diagLog(
      this.props.featureName || 'ErrorBoundary',
      'info',
      'SAFE_MODE_ACTIVATED',
      'Visualizer, animasi tema, dan wake-word dinonaktifkan sementara.'
    );

    if (this.props.variant === 'modal') {
      this.handleRecoverSession();
      return;
    }

    this.setState({
      hasError: false,
      errorMessage: '',
      copiedDiag: false,
      copyError: null,
    });
  };

  override render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isModal = this.props.variant === 'modal';
    const title = isModal
      ? `${this.props.featureName || 'Panel fitur'} mengalami gangguan`
      : 'ReFourX perlu dipulihkan';
    const subtitle = isModal
      ? 'Musik di latar tetap berjalan normal. Playlist dan lagu offline kamu tetap aman.'
      : 'Pemulihan otomatis aktif agar layar tidak kosong. Playlist dan lagu offline kamu tetap aman.';

    const wrapperClass = isModal
      ? 'fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4'
      : 'min-h-screen bg-[#090909] text-[#FFFFFF] flex items-center justify-center p-6';

    return (
      <div className={wrapperClass} role="alertdialog" aria-modal="true" aria-label={title}>
        <div className="w-full max-w-md rounded-3xl bg-[#141416] border border-white/[0.10] p-6 space-y-5 text-center shadow-2xl text-white">
          <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center mx-auto text-white">
            <ShieldAlert className="w-6 h-6" aria-hidden="true" />
          </div>

          <div className="space-y-1.5">
            <h1 className="font-display text-lg sm:text-xl font-bold text-balance">{title}</h1>
            <p className="text-xs text-white/65 leading-relaxed">{subtitle}</p>
            {this.state.errorMessage && (
              <p className="mt-2 rounded-xl bg-black/45 border border-white/[0.08] px-3 py-2 font-mono text-[11px] text-white/60 break-words">
                {this.state.errorMessage}
              </p>
            )}
            {this.state.copyError && (
              <p className="text-[11px] text-amber-300">{this.state.copyError}</p>
            )}
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={this.handleRecoverSession}
              className="w-full min-h-[44px] rounded-xl bg-[#C4F135] hover:bg-[#d2f75b] text-[#090909] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Pulihkan Sesi</span>
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={this.handleEnterSafeMode}
                className="min-h-[44px] px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.10] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-[#C4F135]" aria-hidden="true" />
                <span>Mode Aman</span>
              </button>

              <button
                type="button"
                onClick={() => void this.handleCopyDiagnostics()}
                className="min-h-[44px] px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.10] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {this.state.copiedDiag ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                    <span>Diagnostik Disalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-white/75" aria-hidden="true" />
                    <span>Salin Diagnostik</span>
                  </>
                )}
              </button>
            </div>

            {isModal && this.props.onClose && (
              <button
                type="button"
                onClick={() => {
                  this.handleRecoverSession();
                  this.props.onClose?.();
                }}
                className="w-full min-h-[44px] rounded-xl text-white/65 hover:text-white text-xs font-medium transition-colors cursor-pointer"
              >
                Tutup Panel
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
