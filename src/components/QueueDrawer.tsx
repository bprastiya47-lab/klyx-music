import React from 'react';
import { Pause, Play, Trash2, X } from 'lucide-react';
import type { AudioPlayerController } from '../hooks/useAudioPlayer';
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
      className="fixed inset-0 z-50 flex justify-end bg-[#0A0C10]/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Antrean Putar TAKT"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#13161E] border-l border-white/[0.06] h-full flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 h-16 border-b border-white/[0.06] flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#F1F5F9]">Antrean Putar</h2>
            <p className="font-mono text-[11px] tabular-nums text-[#94A3B8]">
              {player.queue.length} lagu dalam antrean
            </p>
          </div>
          <div className="flex items-center gap-2">
            {player.queue.length > 1 && (
              <button
                type="button"
                onClick={player.clearQueue}
                className="min-h-[36px] px-3 rounded-full bg-white/[0.06] text-xs text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
              >
                Bersihkan
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup antrean"
              className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {player.queue.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#94A3B8]">
              Antrean masih kosong. Putar lagu atau ketuk menu titik tiga pada lagu mana pun.
            </div>
          ) : (
            player.queue.map((track, idx) => {
              const isCurrent = idx === player.queueIndex;
              const isSaved = offlineIds.has(track.id);

              return (
                <div
                  key={`${track.id}-${idx}`}
                  className={`rounded-xl flex items-center gap-3 px-3 py-2.5 transition-colors ${
                    isCurrent
                      ? 'bg-[#E5B980]/12 border border-[#E5B980]/40'
                      : 'hover:bg-white/[0.04]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      isCurrent ? player.togglePlayPause() : player.jumpToQueueIndex(idx)
                    }
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <span className="font-mono text-xs tabular-nums w-6 text-[#94A3B8] shrink-0">
                      {isCurrent ? (
                        player.isPlaying ? (
                          <Pause className="w-3.5 h-3.5 text-[#E5B980] fill-[#E5B980]" />
                        ) : (
                          <Play className="w-3.5 h-3.5 text-[#E5B980] fill-[#E5B980]" />
                        )
                      ) : (
                        String(idx + 1).padStart(2, '0')
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-sm font-semibold truncate ${
                          isCurrent ? 'text-[#E5B980]' : 'text-[#F1F5F9]'
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="text-xs text-[#94A3B8] truncate">
                        {track.artist}
                        {isSaved ? ' · OFFLINE' : ''}
                      </p>
                    </div>
                  </button>

                  <span className="font-mono text-[11px] tabular-nums text-[#94A3B8] shrink-0">
                    {formatDuration(track.duration)}
                  </span>

                  {!isCurrent && (
                    <button
                      type="button"
                      onClick={() => player.removeFromQueue(idx)}
                      aria-label={`Hapus ${track.title} dari antrean`}
                      className="w-8 h-8 rounded-full hover:bg-red-500/15 flex items-center justify-center text-[#94A3B8] hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
