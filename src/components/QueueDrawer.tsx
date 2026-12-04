import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { AudioPlayerController } from '../hooks/useAudioPlayer';
import { triggerHaptic } from '../utils/appPreferences';
import { formatDuration } from '../utils/dataTracker';

interface QueueDrawerProps {
  open: boolean;
  player: AudioPlayerController;
  offlineIds: Set<string>;
  seedTrackTitle?: string | null;
  refreshingSmartQueue?: boolean;
  onRefreshSmartQueue?: () => void;
  onToast?: (msg: string) => void;
  onClose: () => void;
}

export const QueueDrawer: React.FC<QueueDrawerProps> = ({
  open,
  player,
  offlineIds,
  seedTrackTitle,
  refreshingSmartQueue = false,
  onRefreshSmartQueue,
  onToast,
  onClose,
}) => {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  if (!open) return null;

  const activeSeedTitle = seedTrackTitle || player.currentTrack?.title || null;

  const handleDeduplicate = () => {
    triggerHaptic(6);
    const removed = player.deduplicateQueue();
    onToast?.(
      removed > 0
        ? `${removed} lagu duplikat dihapus dari antrean.`
        : 'Antrean sudah bersih tanpa duplikat.'
    );
  };

  return (
    <div
      className="fixed inset-0 z-[72] flex items-end md:items-stretch md:justify-end bg-black/75 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Antrean Putar TAKT"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-md max-h-[86vh] md:max-h-none md:h-full rounded-t-[28px] md:rounded-none bg-[#0E0E0E] border-t md:border-t-0 md:border-l border-white/[0.10] flex flex-col shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="px-4 sm:px-5 pt-3 pb-3.5 border-b border-white/[0.08] space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-[#FFFFFF]">Antrean Putar</h2>
              <p className="text-[11px] text-white/60 truncate mt-0.5">
                {activeSeedTitle
                  ? `Diputar Berikutnya — Selaras dengan ${activeSeedTitle}`
                  : `${player.queue.length} trek dalam daftar`}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup antrean"
              className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-white/85 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Smart Queue Actions Bar */}
          <div className="flex flex-wrap items-center gap-1.5">
            {onRefreshSmartQueue && player.currentTrack && (
              <button
                type="button"
                disabled={refreshingSmartQueue}
                onClick={() => {
                  triggerHaptic(8);
                  onRefreshSmartQueue();
                }}
                className="h-8 px-3 rounded-full bg-[#FFFFFF] hover:bg-[#E4E4E7] disabled:opacity-60 text-[#090909] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {refreshingSmartQueue ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>Acak Ulang Antrean Pintar</span>
              </button>
            )}

            {player.queue.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={handleDeduplicate}
                  className="h-8 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.10] text-[11px] font-semibold text-white/85 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Hapus Duplikat</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    player.clearQueue();
                    onToast?.('Antrean dibersihkan.');
                  }}
                  className="h-8 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-[11px] font-semibold text-white/70 cursor-pointer"
                >
                  Bersihkan
                </button>
              </>
            )}
          </div>
        </div>

        {/* Queue List with Smooth Drag-Reorder */}
        <div className="flex-1 overflow-y-auto px-3.5 sm:px-4 py-3 space-y-1.5 pb-8">
          {player.queue.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#A1A1AA]">
              Antrean masih kosong. Putar lagu untuk membangun Antrean Pintar otomatis.
            </div>
          ) : (
            player.queue.map((track, idx) => {
              const isCurrent = idx === player.queueIndex;
              const isSaved = offlineIds.has(track.id);
              const failedInfo = player.failedTracks[track.id];
              const isDragTarget = dragOverIndex === idx && dragIndex !== null && dragIndex !== idx;

              return (
                <div
                  key={`${track.id}-${idx}`}
                  draggable
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverIndex !== idx) setDragOverIndex(idx);
                  }}
                  onDragLeave={() => {
                    if (dragOverIndex === idx) setDragOverIndex(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragIndex !== null && dragIndex !== idx) {
                      triggerHaptic(5);
                      player.moveQueueItem(dragIndex, idx);
                    }
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  className={`flex items-center gap-2 px-2.5 py-2.5 rounded-[16px] border transition-colors ${
                    isDragTarget
                      ? 'bg-white/[0.16] border-[#FFFFFF]'
                      : isCurrent
                        ? 'bg-white/[0.10] border-white/35'
                        : failedInfo
                          ? 'bg-white/[0.04] border-white/25'
                          : 'bg-[#141414] border-white/[0.06] hover:border-white/[0.16]'
                  }`}
                >
                  <span
                    className="text-white/30 hover:text-white/70 cursor-grab active:cursor-grabbing shrink-0 hidden sm:inline-flex"
                    title="Seret untuk ubah urutan"
                  >
                    <GripVertical className="w-3.5 h-3.5" />
                  </span>

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      if (isCurrent) player.togglePlayPause();
                      else player.jumpToQueueIndex(idx);
                    }}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <span className="font-mono text-xs tabular-nums w-5 text-[#A1A1AA] shrink-0 flex justify-center">
                      {isCurrent ? (
                        player.isPlaying ? (
                          <Pause className="w-3.5 h-3.5 text-[#FFFFFF] fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 text-[#FFFFFF] fill-current" />
                        )
                      ) : (
                        String(idx + 1).padStart(2, '0')
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-[13px] font-semibold truncate ${
                          isCurrent ? 'text-[#FFFFFF]' : 'text-white/90'
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="text-[11px] text-[#A1A1AA] truncate">
                        {track.artist}
                        {isSaved ? ' · Offline' : ''}
                      </p>
                      {failedInfo && (
                        <p className="text-[10.5px] text-white/60 truncate mt-0.5">
                          Gagal: {failedInfo.kind} — ketuk untuk coba ulang
                        </p>
                      )}
                    </div>
                  </button>

                  <span className="font-mono text-[11px] tabular-nums text-[#A1A1AA] shrink-0 hidden sm:inline">
                    {formatDuration(track.duration)}
                  </span>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => {
                        triggerHaptic(5);
                        player.moveQueueItem(idx, idx - 1);
                      }}
                      aria-label={`Naikkan ${track.title}`}
                      className="w-7 h-7 rounded-full hover:bg-white/[0.10] disabled:opacity-20 flex items-center justify-center text-white/60 hover:text-white cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === player.queue.length - 1}
                      onClick={() => {
                        triggerHaptic(5);
                        player.moveQueueItem(idx, idx + 1);
                      }}
                      aria-label={`Turunkan ${track.title}`}
                      className="w-7 h-7 rounded-full hover:bg-white/[0.10] disabled:opacity-20 flex items-center justify-center text-white/60 hover:text-white cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          player.removeFromQueue(idx);
                        }}
                        aria-label={`Hapus ${track.title} dari antrean`}
                        className="w-7 h-7 rounded-full hover:bg-white/[0.12] flex items-center justify-center text-white/45 hover:text-[#FFFFFF] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
