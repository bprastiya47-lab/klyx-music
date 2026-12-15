import React from 'react';
import { AlertTriangle, RotateCcw, X } from 'lucide-react';

interface StudioErrorBoundaryProps {
  children: React.ReactNode;
  onClose?: () => void;
  onResetSafeMode?: () => void;
}

interface StudioErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Prevents any transient canvas/WebAudio/UI error inside ReFourX Studio from force-closing
 * or white-screening the entire application, offering instant 1-tap safe recovery.
 */
export class StudioErrorBoundary extends React.Component<
  StudioErrorBoundaryProps,
  StudioErrorBoundaryState
> {
  constructor(props: StudioErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): StudioErrorBoundaryState {
    const msg =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
          ? error
          : 'Terjadi gangguan grafis sementara di ReFourX Studio.';
    return { hasError: true, errorMessage: msg };
  }

  componentDidCatch(error: unknown): void {
    // Keep failure contained inside Studio without crashing parent audio player
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('[ReFourX Studio] Caught recoverable render error:', error);
    }
  }

  handleRecover = () => {
    this.props.onResetSafeMode?.();
    this.setState({ hasError: false, errorMessage: '' });
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="fixed inset-0 z-[100] bg-[#070A08]/95 backdrop-blur-xl flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-[#111612] border border-[#C4F135]/30 p-5 space-y-4 shadow-2xl">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-300" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-white">
                ReFourX Studio Dilindungi Anti-Crash
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Memori grafis sempat penuh atau terjadi gangguan sementara. Pemutar musikmu tetap aman.
              </p>
              {this.state.errorMessage && (
                <p className="text-[11px] font-mono text-amber-200/80 bg-black/40 rounded-lg px-2.5 py-1.5 break-words">
                  {this.state.errorMessage.slice(0, 180)}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleRecover}
              className="flex-1 h-10 rounded-xl bg-[#C4F135] hover:bg-[#d2f85a] text-[#070A08] font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Pulihkan Mode Hemat RAM</span>
            </button>
            {this.props.onClose && (
              <button
                type="button"
                onClick={this.props.onClose}
                className="h-10 px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Tutup</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
