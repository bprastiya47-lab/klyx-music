import React, { useRef } from 'react';
import { AudioLines, HardDrive, Layers, Mic, Radio, X } from 'lucide-react';
import { APP_VERSION } from '../brand/brand';
import { useModalFocusTrap } from '../utils/a11yFocusTrap';
import { triggerHaptic } from '../utils/appPreferences';
import { WHATS_NEW_V13_HIGHLIGHTS, markWhatsNewSeen } from '../utils/demoAndRelease';

interface WhatsNewV13ModalProps {
  open: boolean;
  onClose: () => void;
  onOpenSourceStatus?: () => void;
}

const HIGHLIGHT_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  'leo-ai-copilot': Mic,
  'liquid-glass-bubble': Layers,
  'artist-radar-deeplink': Radio,
  'true-gapless-loudness': AudioLines,
  'offline-deck-pro': HardDrive,
};

export const WhatsNewV13Modal: React.FC<WhatsNewV13ModalProps> = ({
  open,
  onClose,
  onOpenSourceStatus,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);

  const handleClose = () => {
    markWhatsNewSeen(APP_VERSION);
    triggerHaptic(6);
    onClose();
  };

  useModalFocusTrap(open, panelRef, handleClose);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="refourx-whats-new-title"
      className="fixed inset-0 z-[94] bg-[#04070F]/80 backdrop-blur-md flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        style={{
          backgroundColor: 'rgba(12, 18, 30, 0.88)',
          backdropFilter: 'blur(24px) saturate(160%)',
          WebkitBackdropFilter: 'blur(24px) saturate(160%)',
          boxShadow:
            '0 28px 80px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.06)',
        }}
        className="w-full max-w-[500px] max-h-[84dvh] flex flex-col rounded-[24px] border border-white/[0.08] overflow-hidden focus:outline-none"
      >
        {/* Typographic-First Editorial Header (zero pasted-on logo box) */}
        <div className="shrink-0 flex items-start justify-between gap-4 px-6 pt-6 pb-4">
          <div className="min-w-0 space-y-1">
            <div className="inline-flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#3B82F6]" aria-hidden="true" />
              <span className="font-mono text-[11px] font-medium tracking-[0.08em] text-[#60A5FA]">
                v{APP_VERSION}
              </span>
            </div>
            <h2
              id="refourx-whats-new-title"
              className="font-display text-[20px] sm:text-[22px] font-bold tracking-tight text-[#F8FAFC] leading-tight"
            >
              Catatan Rilis ReFourX
            </h2>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Tutup Catatan Rilis"
            className="w-9 h-9 -mr-1 rounded-full hover:bg-white/[0.08] text-slate-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Editorial Release Feed with Smooth Bottom Fade Mask */}
        <ul className="rfx-scroll-fade-mask flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 pt-3 pb-10 space-y-5">
          {WHATS_NEW_V13_HIGHLIGHTS.map((item) => {
            const Icon = HIGHLIGHT_ICONS[item.id] ?? AudioLines;
            return (
              <li key={item.id} className="flex items-start gap-3.5">
                <span className="mt-0.5 w-7 h-7 rounded-lg bg-white/[0.04] border border-white/[0.07] text-slate-300/80 flex items-center justify-center shrink-0">
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <h3 className="text-[13.5px] font-semibold text-[#F8FAFC] leading-snug tracking-[-0.01em]">
                    {item.title}
                  </h3>
                  <p className="text-[12.5px] text-slate-200/70 leading-relaxed line-clamp-2">
                    {item.description}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>

        {/* Balanced Proportional Footer Action Bar */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-6 py-4 border-t border-white/[0.07] bg-[#090E1A]/75">
          {onOpenSourceStatus ? (
            <button
              type="button"
              onClick={() => {
                markWhatsNewSeen(APP_VERSION);
                onClose();
                onOpenSourceStatus();
              }}
              className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-medium text-slate-300 hover:text-white cursor-pointer transition-colors"
            >
              Status Sumber
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={handleClose}
            style={{
              boxShadow:
                'inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 8px 22px rgba(37, 99, 235, 0.35)',
            }}
            className="min-h-[40px] px-6 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white text-xs sm:text-[13px] font-semibold tracking-[-0.01em] cursor-pointer active:scale-[0.98] transition-all"
          >
            Lanjutkan
          </button>
        </div>
      </div>
    </div>
  );
};
