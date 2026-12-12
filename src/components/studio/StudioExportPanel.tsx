import React from 'react';
import { CheckCircle2, Clock, HardDrive, Redo2, Share2, Undo2 } from 'lucide-react';
import {
  estimateStudioExportStats,
  type RecentStudioExportItem,
} from '../../services/studio/webCodecsPipeline';

export interface StudioExportPanelProps {
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  includeAudio: boolean;
  canUndo: boolean;
  canRedo: boolean;
  draftSavedAt: number | null;
  recentExports: readonly RecentStudioExportItem[];
  onUndo: () => void;
  onRedo: () => void;
  onShareLastExport?: () => void;
  hasShareableLastBlob?: boolean;
}

/**
 * Modular Studio Export & Draft Utility Panel:
 * - 20-step Undo/Redo controls + IndexedDB Auto-Save status
 * - Live estimated file size & render time (MP4 H.264 + AAC priority)
 * - Recent Exports gallery
 */
export const StudioExportPanel: React.FC<StudioExportPanelProps> = ({
  width,
  height,
  fps,
  durationSec,
  includeAudio,
  canUndo,
  canRedo,
  draftSavedAt,
  recentExports,
  onUndo,
  onRedo,
  onShareLastExport,
  hasShareableLastBlob = false,
}) => {
  const estimate = estimateStudioExportStats({
    width,
    height,
    fps,
    durationSec,
    hardwareAccelerated: includeAudio,
  });

  return (
    <div className="space-y-3">
      {/* 20-Step Undo/Redo & Auto-Save Status */}
      <div className="rounded-xl bg-[#101411] border border-white/10 p-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label="Urungkan perubahan Studio"
            className="h-8 px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] disabled:opacity-35 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Undo</span>
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            aria-label="Ulangi perubahan Studio"
            className="h-8 px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] disabled:opacity-35 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
            <span>Redo</span>
          </button>
        </div>
        <div className="inline-flex items-center gap-1 text-[10px] text-white/55">
          <CheckCircle2 className="w-3 h-3 text-[#C4F135]" />
          <span>{draftSavedAt ? 'Draf tersimpan' : 'Auto-Save aktif'}</span>
        </div>
      </div>

      {/* Live Export Estimator Card */}
      <div className="rounded-xl bg-[#101411] border border-white/10 p-3 space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-white/85">Estimasi Ekspor Sosial</span>
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#C4F135]/15 text-[#C4F135]">
            MP4 H.264 + AAC
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 text-[11px] text-white/65 pt-0.5">
          <div className="inline-flex items-center gap-1.5">
            <HardDrive className="w-3.5 h-3.5 text-white/45" />
            <span>~{estimate.estimatedMb.toFixed(1)} MB</span>
          </div>
          <div className="inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-white/45" />
            <span>~{estimate.estimatedSeconds} detik</span>
          </div>
        </div>
        <p className="text-[10px] text-white/45 font-mono">
          {estimate.targetWidth}×{estimate.targetHeight} · {estimate.targetFps}fps · {estimate.tierLabel}
        </p>
      </div>

      {/* Recent Exports Gallery */}
      {recentExports.length > 0 && (
        <div className="rounded-xl bg-[#101411] border border-white/10 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-white/85">Hasil Ekspor Terakhir</span>
            {hasShareableLastBlob && onShareLastExport && (
              <button
                type="button"
                onClick={onShareLastExport}
                className="h-6 px-2 rounded-md bg-[#C4F135]/15 hover:bg-[#C4F135]/25 text-[#C4F135] text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Share2 className="w-3 h-3" />
                <span>Bagikan Lagi</span>
              </button>
            )}
          </div>
          <div className="space-y-1 max-h-28 overflow-y-auto no-scrollbar">
            {recentExports.slice(0, 5).map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-white/[0.04] text-[10.5px]"
              >
                <span className="text-white/85 truncate">
                  {item.title} · {item.presetName}
                </span>
                <span className="font-mono text-white/45 shrink-0">
                  {(item.sizeBytes / (1024 * 1024)).toFixed(1)} MB · {Math.round(item.durationSec)}d
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
