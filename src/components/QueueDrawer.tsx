import React from 'react';
import { ArrowDown, ArrowUp, Pause, Play, Trash2, X } from 'lucide-react';
import type { AudioPlayerController } from '../hooks/useAudioPlayer';
import { triggerHaptic } from '../utils/appPreferences';
import { formatDuration } from '../utils/dataTracker';

interface QueueDrawerProps {
  open: boolean;
  player: AudioPlayerController;
  offlineIds: Set<string>;
  onClose: () => void;
}

export const QueueDrawer: React.FC<QueueDrawerProps> = ({
  open,
  player,
  offlineIds,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[72] flex items-end md:items-stretch md:justify-end bg-black/75 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Antrean Putar TAKT"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-md max-h-[85vh] md:max-h-none md:h-full rounded-t-[28px] md:rounded-none bg-[#101612] border-t md:border-t-0 md:border-l border-white/[0.10] flex flex-col shadow-[0_24px_80px_rgba(0,0,0,0.8)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-[20px] font-bold text-[#F5F7F5]">Antrean Putar</h2>
            <p className="font-mono text-[11px] tabular-nums text-[#9EA89F]">
              {player.queue.length} trek dalam daftar
            </p>
          </div>
          <div className="flex items-center gap-2">
            {player.queue.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  player.clearQueue();
                }}
                className="min-h-[36px] px-3.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-white/80 cursor-pointer"
              >
                Bersihkan
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup antrean"
              className="w-9 h-9 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] flex items-center justify-center text-white/75 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-1.5 pb-8">
          {player.queue.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#9EA89F]">
              Antrean masih kosong. Putar lagu atau pilih menu titik tiga pada lagu mana pun.
            </div>
          ) : (
            player.queue.map((track, idx) => {
              const isCurrent = idx === player.queueIndex;
              const isSaved = offlineIds.has(track.id);
              const failedInfo = player.failedTracks[track.id];

              return (
                <div
                  key={`${track.id}-${idx}`}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-[18px] border transition-colors ${
                    isCurrent
                      ? 'bg-[var(--takt-accent-soft)] border-[var(--takt-accent)]/35'
                      : failedInfo
                        ? 'bg-red-500/10 border-red-400/25'
                        : 'bg-[#141B16] border-white/[0.05] hover:border-white/[0.12]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      if (isCurrent) player.togglePlayPause();
                      else player.jumpToQueueIndex(idx);
                    }}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <span className="font-mono text-xs tabular-nums w-6 text-[#9EA89F] shrink-0 flex justify-center">
                      {isCurrent ? (
                        player.isPlaying ? (
                          <Pause className="w-3.5 h-3.5 text-[var(--takt-accent)] fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 text-[var(--takt-accent)] fill-current" />
                        )
                      ) : (
                        String(idx + 1).padStart(2, '0')
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-[13.5px] font-semibold truncate ${
                          isCurrent ? 'text-[var(--takt-accent)]' : 'text-[#F5F7F5]'
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="text-[11.5px] text-[#9EA89F] truncate">
                        {track.artist}
                        {isSaved ? ' · Offline' : ''}
                      </p>
                      {failedInfo && (
                        <p className="text-[10.5px] text-amber-300 truncate mt-0.5">
                          Gagal: {failedInfo.kind} — ketuk untuk coba ulang
                        </p>
                      )}
                    </div>
                  </button>

                  <span className="font-mono text-[11px] tabular-nums text-[#9EA89F] shrink-0 hidden sm:inline">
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
                      className="w-7 h-7 rounded-full hover:bg-white/[0.08] disabled:opacity-20 flex items-center justify-center text-white/60 hover:text-white cursor-pointer"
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
                      className="w-7 h-7 rounded-full hover:bg-white/[0.08] disabled:opacity-20 flex items-center justify-center text-white/60 hover:text-white cursor-pointer"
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
                        className="w-8 h-8 rounded-full hover:bg-red-500/15 flex items-center justify-center text-white/50 hover:text-red-300 cursor-pointer"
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
