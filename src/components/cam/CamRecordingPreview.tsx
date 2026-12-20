import React from 'react';
import { Download, Film, Image as ImageIcon, Share2, Trash2 } from 'lucide-react';
import type { CamMultiClipSegment } from '../../services/cam/camProControls';
import { triggerHaptic } from '../../utils/appPreferences';

export interface CamRecordingPreviewProps {
  capturedPhotoUrl: string | null;
  multiClipSegments: readonly CamMultiClipSegment[];
  onDownloadPhoto: () => void;
  onSharePhoto: () => void;
  onDiscardPhoto: () => void;
  onRemoveSegment: (segmentId: string) => void;
  onClearSegments: () => void;
  onDownloadSegment: (segment: CamMultiClipSegment) => void;
}

/**
 * Modular preview strip for Single Photo + Lyric Overlay and Multi-Clip recording segments.
 */
export const CamRecordingPreview: React.FC<CamRecordingPreviewProps> = ({
  capturedPhotoUrl,
  multiClipSegments,
  onDownloadPhoto,
  onSharePhoto,
  onDiscardPhoto,
  onRemoveSegment,
  onClearSegments,
  onDownloadSegment,
}) => {
  if (!capturedPhotoUrl && multiClipSegments.length === 0) return null;

  return (
    <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-3 space-y-3">
      {capturedPhotoUrl && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-white inline-flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-[#C4F135]" />
              Foto + Overlay Lirik Siap
            </span>
            <button
              type="button"
              onClick={onDiscardPhoto}
              className="text-[10.5px] text-white/55 hover:text-rose-300 cursor-pointer"
            >
              Buang
            </button>
          </div>
          <div className="flex items-center gap-3">
            <img
              src={capturedPhotoUrl}
              alt="Pratinjau foto dengan overlay lirik"
              className="w-16 h-24 rounded-xl object-cover border border-white/15 shrink-0"
            />
            <div className="flex-1 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  onSharePhoto();
                }}
                className="h-9 px-3 rounded-xl bg-[#C4F135] hover:bg-[#d3fa5c] text-[#090C0A] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Bagikan Foto</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(5);
                  onDownloadPhoto();
                }}
                className="h-9 px-3 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Simpan PNG</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {multiClipSegments.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-white inline-flex items-center gap-1.5">
              <Film className="w-3.5 h-3.5 text-[#C4F135]" />
              Segmen Multi-Klip ({multiClipSegments.length})
            </span>
            <button
              type="button"
              onClick={onClearSegments}
              className="text-[10.5px] text-white/55 hover:text-rose-300 cursor-pointer"
            >
              Hapus Semua
            </button>
          </div>
          <div className="space-y-1.5 max-h-32 overflow-y-auto no-scrollbar">
            {multiClipSegments.map((seg, idx) => (
              <div
                key={seg.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.04] border border-white/10"
              >
                <span className="text-[11px] text-white/85 truncate">
                  Klip #{idx + 1} · {seg.durationSec.toFixed(1)}d
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onDownloadSegment(seg)}
                    aria-label={`Unduh klip ${idx + 1}`}
                    className="p-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-white cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveSegment(seg.id)}
                    aria-label={`Hapus klip ${idx + 1}`}
                    className="p-1.5 rounded-lg text-white/45 hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
