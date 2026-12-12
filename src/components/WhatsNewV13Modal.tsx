import React, { useRef } from 'react';
import { Check, Sparkles, X } from 'lucide-react';
import { APP_VERSION } from '../brand/brand';
import { useModalFocusTrap } from '../utils/a11yFocusTrap';
import { triggerHaptic } from '../utils/appPreferences';
import { WHATS_NEW_V13_HIGHLIGHTS, markWhatsNewSeen } from '../utils/demoAndRelease';
import { ReFourXMark } from './KlyxLogo';

interface WhatsNewV13ModalProps {
  open: boolean;
  onClose: () => void;
  onOpenSourceStatus?: () => void;
}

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
      className="fixed inset-0 z-[94] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-3xl bg-[#111512] border border-white/[0.1] shadow-[0_24px_80px_rgba(0,0,0,0.85)] p-5 sm:p-6 space-y-5 focus:outline-none"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#171E18] border border-[#C4F135]/30 flex items-center justify-center shrink-0">
              <ReFourXMark size={26} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-[#C4F135]/15 text-[#C4F135] border border-[#C4F135]/30">
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  <span>Apa yang Baru</span>
                </span>
                <span className="font-mono text-[11px] text-white/50">v{APP_VERSION}</span>
              </div>
              <h2
                id="refourx-whats-new-title"
                className="font-display text-lg font-extrabold tracking-tight text-white mt-1"
              >
                Pembaruan ReFourX v13
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Tutup Apa yang Baru"
            className="min-w-[44px] min-h-[44px] rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white/70 hover:text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ul className="space-y-2.5">
          {WHATS_NEW_V13_HIGHLIGHTS.map((item) => (
            <li
              key={item.id}
              className="rounded-2xl bg-[#161B17] border border-white/[0.06] p-3.5 flex items-start gap-3"
            >
              <span className="w-6 h-6 rounded-lg bg-[#C4F135]/14 text-[#C4F135] flex items-center justify-center shrink-0 mt-0.5">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#C4F135]/90">
                    {item.tag}
                  </span>
                  <span className="text-white/25" aria-hidden="true">·</span>
                  <h3 className="text-xs sm:text-sm font-semibold text-white leading-snug">
                    {item.title}
                  </h3>
                </div>
                <p className="text-xs text-white/60 leading-relaxed">{item.description}</p>
              </div>
            </li>
          ))}
        </ul>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
          {onOpenSourceStatus && (
            <button
              type="button"
              onClick={() => {
                markWhatsNewSeen(APP_VERSION);
                onClose();
                onOpenSourceStatus();
              }}
              className="min-h-[44px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-white/85 cursor-pointer transition-colors"
            >
              Cek Status Sumber
            </button>
          )}
          <button
            type="button"
            onClick={handleClose}
            className="flex-1 min-h-[44px] px-5 rounded-xl bg-[#C4F135] hover:bg-[#D5FA62] text-[#0B0F0C] text-xs sm:text-sm font-extrabold cursor-pointer transition-colors"
          >
            Mulai Mendengarkan
          </button>
        </div>
      </div>
    </div>
  );
};
