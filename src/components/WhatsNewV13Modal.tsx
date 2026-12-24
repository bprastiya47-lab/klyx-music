import React, { useRef } from 'react';
import { X } from 'lucide-react';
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
      className="fixed inset-0 z-[94] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="w-full max-w-lg max-h-[86dvh] flex flex-col rounded-2xl bg-[#111512] border border-white/[0.1] shadow-[0_24px_72px_rgba(0,0,0,0.8)] overflow-hidden focus:outline-none"
      >
        {/* Fixed Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-5 sm:px-6 pt-5 pb-4 border-b border-white/[0.07]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#171C18] border border-white/[0.08] flex items-center justify-center shrink-0">
              <ReFourXMark size={20} withTile={false} />
            </div>
            <div className="min-w-0">
              <p className="font-mono text-[11px] text-[#8E9690] tracking-wide">
                v{APP_VERSION}
              </p>
              <h2
                id="refourx-whats-new-title"
                className="font-display text-base sm:text-lg font-bold tracking-tight text-[#F4F7F4] leading-tight"
              >
                Catatan Rilis ReFourX
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Tutup Catatan Rilis"
            className="w-9 h-9 rounded-full hover:bg-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4] flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Release Notes List */}
        <ul className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-white/[0.06] px-5 sm:px-6">
          {WHATS_NEW_V13_HIGHLIGHTS.map((item) => (
            <li key={item.id} className="py-4 space-y-1">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-[13.5px] font-semibold text-[#F4F7F4] leading-snug">
                  {item.title}
                </h3>
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#8E9690] shrink-0">
                  {item.tag}
                </span>
              </div>
              <p className="text-xs text-[#9AA39D] leading-relaxed">{item.description}</p>
            </li>
          ))}
        </ul>

        {/* Fixed Footer */}
        <div className="shrink-0 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 px-5 sm:px-6 py-4 border-t border-white/[0.07] bg-[#0E120F]">
          {onOpenSourceStatus && (
            <button
              type="button"
              onClick={() => {
                markWhatsNewSeen(APP_VERSION);
                onClose();
                onOpenSourceStatus();
              }}
              className="min-h-[42px] px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-[#D0D7D2] cursor-pointer transition-colors"
            >
              Status Sumber
            </button>
          )}
          <button
            type="button"
            onClick={handleClose}
            className="flex-1 min-h-[42px] px-5 rounded-xl bg-[#C4F135] hover:bg-[#D5FA62] text-[#0B0F0C] text-xs sm:text-sm font-bold cursor-pointer transition-colors"
          >
            Lanjutkan
          </button>
        </div>
      </div>
    </div>
  );
};
