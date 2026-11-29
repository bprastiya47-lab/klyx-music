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
      className="fixed inset-0 z-50 flex justify-end bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-label="Antrean Putar TAKT"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#141417] border-l border-white/[0.08] h-full flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 h-16 border-b border-white/[0.07] flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#F4F3EF]">Antrean Putar</h2>
            <p className="font-mono text-[11px] tabular-nums text-[#8E8D8A]">
              {player.queue.length} trek dalam daftar
            </p>
          </div>
          <div className="flex items-center gap-2">
            {player.queue.length > 1 && (
              <button
                type="button"
                onClick={player.clearQueue}
                className="min-h-[36px] px-3 rounded-[4px] border border-white/[0.08] text-xs text-[#8E8D8A] hover:text-[#F4F3EF] cursor-pointer"
              >
                Bersihkan
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup antrean"
              className="w-9 h-9 rounded-[4px] border border-white/[0.08] hover:border-white/[0.2] flex items-center justify-center text-[#8E8D8A] hover:text-[#F4F3EF] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 divide-y divide-white/[0.07]">
          {player.queue.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#8E8D8A]">
              Antrean masih kosong. Putar lagu atau pilih menu titik tiga pada lagu mana pun.
            </div>
          ) : (
            player.queue.map((track, idx) => {
              const isCurrent = idx === player.queueIndex;
              const isSaved = offlineIds.has(track.id);

              return (
                <div
                  key={`${track.id}-${idx}`}
                  className={`flex items-center gap-3 py-3 transition-colors ${
                    isCurrent ? 'text-[#FF4D2D]' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      isCurrent ? player.togglePlayPause() : player.jumpToQueueIndex(idx)
                    }
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <span className="font-mono text-xs tabular-nums w-6 text-[#5E5D5A] shrink-0">
                      {isCurrent ? (
                        player.isPlaying ? (
                          <Pause className="w-3.5 h-3.5 text-[#FF4D2D] fill-[#FF4D2D]" />
                        ) : (
                          <Play className="w-3.5 h-3.5 text-[#FF4D2D] fill-[#FF4D2D]" />
                        )
                      ) : (
                        String(idx + 1).padStart(2, '0')
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-sm font-medium truncate ${
                          isCurrent ? 'text-[#FF4D2D]' : 'text-[#F4F3EF]'
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="text-xs text-[#8E8D8A] truncate">
                        {track.artist}
                        {isSaved ? ' · Offline' : ''}
                      </p>
                    </div>
                  </button>

                  <span className="font-mono text-[11px] tabular-nums text-[#8E8D8A] shrink-0">
                    {formatDuration(track.duration)}
                  </span>

                  {!isCurrent && (
                    <button
                      type="button"
                      onClick={() => player.removeFromQueue(idx)}
                      aria-label={`Hapus ${track.title} dari antrean`}
                      className="w-8 h-8 rounded-[4px] hover:bg-red-500/10 flex items-center justify-center text-[#8E8D8A] hover:text-red-400 cursor-pointer"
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
