import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Loader2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { AudioPlayerController } from '../hooks/useAudioPlayer';
import { triggerHaptic } from '../utils/appPreferences';
import { formatDuration } from '../utils/dataTracker';
import { detectStrictVibeProfile, getVibeDisplayLabel } from '../utils/musicPsychology';
import { TrackArtwork } from './TrackArtwork';

interface QueueDrawerProps {
  open: boolean;
  player: AudioPlayerController;
  offlineIds: Set<string>;
  extraDataSaver?: boolean;
  seedTrackTitle?: string | null;
  refreshingSmartQueue?: boolean;
  onRefreshSmartQueue?: () => void;
  onToast?: (msg: string) => void;
  onUndoToast?: (msg: string, onUndo: () => void) => void;
  onClose: () => void;
}

export const QueueDrawer: React.FC<QueueDrawerProps> = ({
  open,
  player,
  offlineIds,
  extraDataSaver = false,
  seedTrackTitle,
  refreshingSmartQueue = false,
  onRefreshSmartQueue,
  onToast,
  onUndoToast,
  onClose,
}) => {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  if (!open) return null;

  const currentIdx = player.queueIndex;
  const currentTrack =
    currentIdx >= 0 && currentIdx < player.queue.length
      ? player.queue[currentIdx]
      : player.currentTrack;

  const upcomingEntries = player.queue
    .map((track, idx) => ({ track, idx }))
    .filter(({ idx }) => idx > currentIdx);

  const historyEntries = player.queue
    .map((track, idx) => ({ track, idx }))
    .filter(({ idx }) => idx < currentIdx);

  const activeSeedTitle = seedTrackTitle || currentTrack?.title || null;
  const activeVibeLabel = currentTrack
    ? getVibeDisplayLabel(detectStrictVibeProfile(currentTrack))
    : null;

  const handleDeduplicate = () => {
    triggerHaptic(6);
    const removed = player.deduplicateQueue();
    onToast?.(
      removed > 0
        ? `${removed} lagu duplikat dihapus dari antrean.`
        : 'Antrean sudah bersih tanpa duplikat.'
    );
  };

  const renderRow = (track: (typeof player.queue)[number], idx: number, isCurrent: boolean) => {
    const isSaved = offlineIds.has(track.id);
    const failedInfo = player.failedTracks[track.id];
    const isDragTarget = dragOverIndex === idx && dragIndex !== null && dragIndex !== idx;

    return (
      <div
        key={`${track.id}-${idx}`}
        draggable={!isCurrent}
        onDragStart={() => !isCurrent && setDragIndex(idx)}
        onDragOver={(e) => {
          if (isCurrent) return;
          e.preventDefault();
          if (dragOverIndex !== idx) setDragOverIndex(idx);
        }}
        onDragLeave={() => {
          if (dragOverIndex === idx) setDragOverIndex(null);
        }}
        onDrop={(e) => {
          if (isCurrent) return;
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
        className={`flex items-center gap-2.5 px-2.5 py-2 rounded-[14px] border transition-colors ${
          isDragTarget
            ? 'bg-white/[0.16] border-[#FFFFFF]'
            : isCurrent
              ? 'bg-white/[0.08] border-[var(--takt-accent)]/40'
              : failedInfo
                ? 'bg-white/[0.04] border-white/20'
                : 'bg-[#141414] border-white/[0.05] hover:bg-[#1A1A1A] hover:border-white/[0.12]'
        }`}
      >
        {!isCurrent && (
          <span
            className="text-white/25 hover:text-white/70 cursor-grab active:cursor-grabbing shrink-0 hidden sm:inline-flex"
            title="Seret untuk ubah urutan"
          >
            <GripVertical className="w-3.5 h-3.5" />
          </span>
        )}

        <button
          type="button"
          onClick={() => {
            triggerHaptic(6);
            if (isCurrent) player.togglePlayPause();
            else player.jumpToQueueIndex(idx);
          }}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
        >
          <div className="relative w-10 h-10 rounded-lg overflow-hidden shrink-0">
            <TrackArtwork
              track={track}
              extraDataSaver={extraDataSaver}
              isOfflineSaved={isSaved}
              isActive={isCurrent}
              size="sm"
              className="w-full h-full rounded-none"
            />
            {isCurrent && (
              <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                {player.isPlaying ? (
                  <Pause className="w-4 h-4 text-[var(--takt-accent)] fill-current" />
                ) : (
                  <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                )}
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p
              className={`text-[13px] font-semibold truncate ${
                isCurrent ? 'text-[var(--takt-accent)]' : 'text-white/92'
              }`}
            >
              {track.title}
            </p>
            <p className="text-[11px] text-[#A1A1AA] truncate">
              {track.artist}
              {isSaved ? ' · Offline' : ''}
            </p>
            {failedInfo && (
              <p className="text-[10.5px] text-amber-300/80 truncate mt-0.5">
                Gagal: {failedInfo.kind} — ketuk untuk coba ulang
              </p>
            )}
          </div>
        </button>

        <span className="font-mono text-[11px] tabular-nums text-[#A1A1AA] shrink-0 hidden sm:inline">
          {formatDuration(track.duration)}
        </span>

        {!isCurrent && (
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              disabled={idx <= currentIdx + 1}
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
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                const removed = track;
                player.removeFromQueue(idx);
                onUndoToast?.(`"${removed.title}" dihapus dari antrean.`, () => {
                  player.playNextInQueue(removed);
                });
              }}
              aria-label={`Hapus ${track.title} dari antrean`}
              className="w-7 h-7 rounded-full hover:bg-white/[0.12] flex items-center justify-center text-white/45 hover:text-[#FFFFFF] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[72] flex items-end md:items-stretch md:justify-end bg-black/75 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Antrean Putar ReFourX"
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
              <h2 className="font-display text-lg font-bold text-[#FFFFFF]">Antrean</h2>
              <p className="text-[11px] text-white/60 truncate mt-0.5">
                {player.isPlaylistContext
                  ? `Mode Playlist · ${player.queue.length} lagu`
                  : activeVibeLabel
                    ? `Radio Lagu · Terkunci ke ${activeVibeLabel}`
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
            {onRefreshSmartQueue && currentTrack && !player.isPlaylistContext && (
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
                <span>Segarkan Radio Lagu</span>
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

        {/* Spotify-style Structured Queue Body: Sedang Diputar -> Berikutnya */}
        <div className="flex-1 overflow-y-auto px-3.5 sm:px-4 py-3 space-y-4 pb-8">
          {player.queue.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#A1A1AA]">
              Antrean masih kosong. Putar lagu untuk membangun Radio Lagu otomatis yang selaras.
            </div>
          ) : (
            <>
              {/* Section 1: Sedang Diputar */}
              {currentTrack && (
                <section className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-white/55">
                      Sedang Diputar
                    </h3>
                    {activeVibeLabel && !player.isPlaylistContext && (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[var(--takt-accent)]">
                        <Radio className="w-3 h-3" />
                        {activeVibeLabel}
                      </span>
                    )}
                  </div>
                  {renderRow(currentTrack, Math.max(0, currentIdx), true)}
                </section>
              )}

              {/* Section 2: Berikutnya */}
              <section className="space-y-2">
                <div className="px-1">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-white/55">
                    {player.isPlaylistContext
                      ? 'Berikutnya dari Playlist'
                      : activeSeedTitle
                        ? `Berikutnya · Radio ${activeSeedTitle}`
                        : 'Berikutnya'}
                  </h3>
                </div>

                {upcomingEntries.length === 0 ? (
                  <div className="rounded-[14px] bg-[#141414] border border-white/[0.05] px-3.5 py-4 text-center text-xs text-[#A1A1AA]">
                    {player.isPlaylistContext
                      ? 'Ini lagu terakhir dalam playlist.'
                      : 'Menyiapkan lagu berikutnya yang selaras dengan suasana lagu ini...'}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {upcomingEntries.map(({ track, idx }) => renderRow(track, idx, false))}
                  </div>
                )}
              </section>

              {/* Section 3: Sebelumnya (collapsible/subtle history in current session) */}
              {historyEntries.length > 0 && (
                <section className="space-y-2 pt-2 border-t border-white/[0.06]">
                  <h3 className="px-1 text-[11px] font-bold uppercase tracking-wider text-white/40">
                    Sebelumnya ({historyEntries.length})
                  </h3>
                  <div className="space-y-1.5 opacity-70">
                    {historyEntries.map(({ track, idx }) => renderRow(track, idx, false))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
