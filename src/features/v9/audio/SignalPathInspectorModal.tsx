import React from 'react';
import { Activity, CheckCircle2, Cpu, Headphones, X } from 'lucide-react';
import type { AudiophileSignalPathReport } from './comfortAndSignalEngine';

interface SignalPathInspectorModalProps {
  open: boolean;
  report: AudiophileSignalPathReport;
  onClose: () => void;
}

/**
 * KLYX v9 Feature 20 — Audiophile Signal Path Inspector Modal.
 * Pure Editorial Obsidian & Warm Charcoal telemetry sheet (zero AI-slop gradients).
 */
export const SignalPathInspectorModal: React.FC<SignalPathInspectorModalProps> = ({
  open,
  report,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Inspektur Jalur Sinyal Audio"
      className="fixed inset-0 z-[88] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[88vh] overflow-y-auto rounded-t-[26px] sm:rounded-[26px] bg-[var(--klyx-bg-base,#0B0F0C)] border-t sm:border border-[var(--klyx-border-subtle,rgba(255,255,255,0.12))] p-5 sm:p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--klyx-surface-card,#151B16)] border border-white/10 text-[10px] font-mono uppercase tracking-wider text-[var(--klyx-accent-primary,#C4F135)]">
              <Activity className="w-3 h-3" />
              <span>Signal Path Inspector</span>
            </div>
            <h3 className="font-display text-lg sm:text-xl font-bold text-[#F4F7F4] mt-1.5">
              {report.qualityTier}
            </h3>
            <p className="text-xs text-white/60 mt-0.5">{report.activeEngineLabel}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Inspektur Sinyal"
            className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Top Telemetry Summary Grid */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-[var(--klyx-surface-card,#151B16)] border border-white/[0.08] p-2.5">
            <span className="block text-[10px] font-mono uppercase text-white/50">Codec</span>
            <span className="block text-xs font-bold text-[#F4F7F4] mt-0.5 truncate">
              {report.codecLabel}
            </span>
          </div>
          <div className="rounded-xl bg-[var(--klyx-surface-card,#151B16)] border border-white/[0.08] p-2.5">
            <span className="block text-[10px] font-mono uppercase text-white/50">Sample Rate</span>
            <span className="block text-xs font-bold font-mono text-[#F4F7F4] mt-0.5">
              {(report.sampleRateHz / 1000).toFixed(1)} kHz
            </span>
          </div>
          <div className="rounded-xl bg-[var(--klyx-surface-card,#151B16)] border border-white/[0.08] p-2.5">
            <span className="block text-[10px] font-mono uppercase text-white/50">Presisi DSP</span>
            <span className="block text-xs font-bold text-[#F4F7F4] mt-0.5 truncate">
              {report.processingBitDepth}
            </span>
          </div>
        </div>

        {/* Node-by-Node Signal Chain */}
        <div className="space-y-2">
          {report.stages.map((stage, idx) => (
            <div
              key={stage.id}
              className={`relative rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                stage.bypassed
                  ? 'bg-white/[0.02] border-white/[0.06] opacity-70'
                  : 'bg-[var(--klyx-surface-card,#151B16)] border-white/[0.10]'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  {idx === report.stages.length - 1 ? (
                    <Headphones className="w-3.5 h-3.5 text-[var(--klyx-accent-primary,#C4F135)] shrink-0" />
                  ) : stage.bypassed ? (
                    <Cpu className="w-3.5 h-3.5 text-white/40 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--klyx-accent-primary,#C4F135)] shrink-0" />
                  )}
                  <p className="text-xs font-bold text-[#F4F7F4] truncate">{stage.title}</p>
                </div>
                <p className="text-[11px] text-white/60 mt-0.5 truncate">{stage.detail}</p>
              </div>
              <span
                className={`shrink-0 px-2 py-0.5 rounded-md font-mono text-[10px] font-bold ${
                  stage.bypassed
                    ? 'bg-white/[0.06] text-white/50'
                    : 'bg-[var(--klyx-accent-primary,#C4F135)]/15 text-[var(--klyx-accent-primary,#C4F135)] border border-[var(--klyx-accent-primary,#C4F135)]/30'
                }`}
              >
                {stage.badge}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
