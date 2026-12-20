import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Loader2,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { AudioPlayerController } from '../hooks/useAudioPlayer';
import { useModalFocusTrap } from '../utils/a11yFocusTrap';
import { triggerHaptic } from '../utils/appPreferences';
import { formatDuration } from '../utils/dataTracker';
import {
  analyzeTrackCategory,
  type SmartQueueMode,
} from '../utils/musicPsychology';
import { TrackArtwork } from './TrackArtwork';
import { VirtualTrackList } from './VirtualTrackList';

const SMART_QUEUE_MODES: ReadonlyArray<{
  id: SmartQueueMode;
  label: string;
  description: string;
}> = [
  {
    id: 'strict',
    label: 'Senada',
    description: 'Kunci ketat bahasa, genre, dan suasana lagu aktif',
  },
  {
    id: 'artist',
    label: 'Artis Mirip',
    description: 'Fokus artis yang sama dan artis serumpun',
  },
  {
    id: 'chill',
    label: 'Santai',
    description: 'Tempo tenang dan melankolis dalam bahasa yang sama',
  },
  {
    id: 'energetic',
    label: 'Semangat',
    description: 'Ritme lebih cerah dan energik dalam bahasa yang sama',
  },
];

interface QueueDrawerProps {
  open: boolean;
  player: AudioPlayerController;
  offlineIds: Set<string>;
  extraDataSaver?: boolean;
  seedTrackTitle?: string | null;
  smartQueueMode?: SmartQueueMode;
  onChangeSmartQueueMode?: (mode: SmartQueueMode) => void;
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
  smartQueueMode = 'strict',
  onChangeSmartQueueMode,
  refreshingSmartQueue = false,
  onRefreshSmartQueue,
  onToast,
  onUndoToast,
  onClose,
}) => {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [creatingSlot, setCreatingSlot] = useState(false);
  const [newSlotName, setNewSlotName] = useState('');
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const queueScrollRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap(open, dialogRef, onClose);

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
  const activeCategory = currentTrack ? analyzeTrackCategory(currentTrack) : null;
  const activeVibeLabel = activeCategory?.summaryLabel ?? null;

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
                : 'bg-[#121713] border-white/[0.05] hover:bg-[#171D19] hover:border-white/[0.12]'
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
            <p className="text-[11px] text-[#8E9690] truncate">
              {track.artist}
              {track.source === 'local' ? ' · Lokal' : isSaved ? ' · Offline' : ''}
            </p>
            {failedInfo && (
              <p className="text-[10.5px] text-amber-300/80 truncate mt-0.5">
                Gagal: {failedInfo.kind} — ketuk untuk coba ulang
              </p>
            )}
          </div>
        </button>

        <span className="font-mono text-[11px] tabular-nums text-[#8E9690] shrink-0 hidden sm:inline">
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
        ref={dialogRef}
        className="w-full md:max-w-md max-h-[86vh] md:max-h-none md:h-full rounded-t-[28px] md:rounded-none bg-[#0E0E0E] border-t md:border-t-0 md:border-l border-white/[0.10] flex flex-col shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="px-4 sm:px-5 pt-3 pb-3.5 border-b border-white/[0.08] space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-[#FFFFFF]">Antrean</h2>
              <p className="text-[11px] text-[#8E9690] truncate mt-0.5">
                {player.isPlaylistContext
                  ? `Mode Playlist · ${player.queue.length} lagu`
                  : activeVibeLabel
                    ? `Terkunci · ${activeVibeLabel}`
                    : `${player.queue.length} trek dalam daftar`}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup antrean"
              className="min-w-[44px] min-h-[44px] -mr-1.5 -mt-1 rounded-full hover:bg-white/[0.10] flex items-center justify-center text-white/85 shrink-0 cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Multiple Concurrent Play Queues (Musicolet-style slots) */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {player.queueSlots.map((slot) => {
                const isActiveSlot = slot.id === player.activeQueueSlotId;
                return (
                  <div
                    key={slot.id}
                    className={`inline-flex items-center rounded-xl border shrink-0 transition-colors ${
                      isActiveSlot
                        ? 'bg-[var(--takt-accent)] text-[#0B0F0C] border-transparent font-bold'
                        : 'bg-[#121713] border-white/[0.08] text-white/75 hover:text-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (isActiveSlot) return;
                        triggerHaptic(6);
                        void player.switchPlayQueueSlot(slot.id);
                        onToast?.(`Beralih ke antrean "${slot.name}"`);
                      }}
                      className="h-8 px-2.5 text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span className="truncate max-w-[110px]">{slot.name}</span>
                      <span
                        className={`font-mono text-[10px] tabular-nums ${
                          isActiveSlot ? 'text-[#0B0F0C]/75' : 'text-white/45'
                        }`}
                      >
                        {slot.items.length}
                      </span>
                    </button>
                    {!slot.isDefault && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(5);
                          player.deletePlayQueueSlot(slot.id);
                        }}
                        aria-label={`Hapus slot antrean ${slot.name}`}
                        className={`pr-2 pl-0.5 h-8 inline-flex items-center cursor-pointer ${
                          isActiveSlot ? 'text-[#0B0F0C]/70 hover:text-[#0B0F0C]' : 'text-white/40 hover:text-rose-300'
                        }`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
              {player.queueSlots.length < 8 && (
                <button
                  type="button"
                  onClick={() => setCreatingSlot((v) => !v)}
                  aria-label="Buat slot antrean baru"
                  className="h-8 px-2.5 rounded-xl bg-[#121713] hover:bg-[#171D19] border border-dashed border-white/20 text-[11px] text-white/75 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Slot</span>
                </button>
              )}
            </div>

            {creatingSlot && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const created = player.createPlayQueueSlot(newSlotName || 'Antrean Kustom');
                  if (created) {
                    setNewSlotName('');
                    setCreatingSlot(false);
                    void player.switchPlayQueueSlot(created.id);
                    onToast?.(`Antrean "${created.name}" dibuat.`);
                  }
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={newSlotName}
                  onChange={(e) => setNewSlotName(e.target.value)}
                  placeholder="Nama antrean (mis. Gym, Malam)..."
                  className="flex-1 h-8 px-2.5 rounded-lg bg-[#121713] border border-white/15 text-xs text-white placeholder:text-white/40 focus:outline-none"
                />
                <button
                  type="submit"
                  className="h-8 px-3 rounded-lg bg-[#FFFFFF] text-[#0B0F0C] text-[11px] font-bold cursor-pointer"
                >
                  Buat
                </button>
              </form>
            )}
          </div>

          {/* Quick Queue Mode Selector (Hidden in strict Playlist/Offline mode) */}
          {!player.isPlaylistContext && currentTrack && onChangeSmartQueueMode && (
            <div className="space-y-1.5">
              <div
                role="radiogroup"
                aria-label="Mode antrean otomatis"
                className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#121713] border border-white/[0.08]"
              >
                {SMART_QUEUE_MODES.map((m) => {
                  const active = smartQueueMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      title={m.description}
                      disabled={refreshingSmartQueue}
                      onClick={() => {
                        triggerHaptic(6);
                        onChangeSmartQueueMode(m.id);
                      }}
                      className={`min-h-[40px] px-1.5 rounded-lg text-[11px] whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60 ${
                        active
                          ? 'bg-[#FFFFFF] text-[#0B0F0C] font-bold shadow-sm'
                          : 'text-[#8E9690] hover:text-white hover:bg-white/[0.06] font-medium'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[10.5px] text-white/45 truncate px-0.5">
                {SMART_QUEUE_MODES.find((m) => m.id === smartQueueMode)?.description}
              </p>
            </div>
          )}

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
                className="h-9 px-3.5 rounded-xl bg-[#FFFFFF] hover:bg-[#C8D0CA] disabled:opacity-60 text-[#0B0F0C] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {refreshingSmartQueue ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>Segarkan Radio</span>
              </button>
            )}

            {player.queue.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={handleDeduplicate}
                  className="h-9 px-3 rounded-xl bg-[#121713] hover:bg-[#171D19] border border-white/[0.10] text-[11px] font-semibold text-white/85 inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Hapus Duplikat</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    player.clearQueue();
                    if (onUndoToast) {
                      onUndoToast('Antrean dibersihkan.', () => {
                        player.undoQueueChange();
                      });
                    } else {
                      onToast?.('Antrean dibersihkan.');
                    }
                  }}
                  className="h-9 px-3 rounded-xl bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] text-[11px] font-semibold text-[#8E9690] hover:text-white cursor-pointer transition-colors"
                >
                  Bersihkan
                </button>
              </>
            )}

            {player.canUndoQueue && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  if (player.undoQueueChange()) {
                    onToast?.('Perubahan antrean diurungkan.');
                  }
                }}
                className="h-9 px-3 rounded-xl bg-[var(--takt-accent-soft)] border border-[var(--takt-accent)]/35 text-[11px] font-bold text-[var(--takt-accent)] inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Urungkan</span>
              </button>
            )}
          </div>
        </div>

        {/* Spotify-style Structured Queue Body: Sedang Diputar -> Berikutnya */}
        <div
          ref={queueScrollRef}
          className="flex-1 overflow-y-auto px-3.5 sm:px-4 py-3 space-y-4 pb-8"
        >
          {player.queue.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#8E9690]">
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
                  <div className="rounded-[14px] bg-[#121713] border border-white/[0.05] px-3.5 py-4 text-center text-xs text-[#8E9690]">
                    {player.isPlaylistContext
                      ? 'Ini lagu terakhir dalam playlist.'
                      : 'Menyiapkan lagu berikutnya yang selaras dengan suasana lagu ini...'}
                  </div>
                ) : (
                  <VirtualTrackList
                    items={upcomingEntries}
                    itemHeight={58}
                    gap={6}
                    scrollContainerRef={queueScrollRef}
                    getKey={({ track, idx }) => `${track.id}-${idx}`}
                    renderItem={({ track, idx }) => renderRow(track, idx, false)}
                    ariaLabel="Daftar antrean berikutnya"
                  />
                )}
              </section>

              {/* Section 3: Sebelumnya (collapsible/subtle history in current session) */}
              {historyEntries.length > 0 && (
                <section className="space-y-2 pt-2 border-t border-white/[0.06]">
                  <h3 className="px-1 text-[11px] font-bold uppercase tracking-wider text-white/40">
                    Sebelumnya ({historyEntries.length})
                  </h3>
                  <div className="opacity-70">
                    <VirtualTrackList
                      items={historyEntries}
                      itemHeight={58}
                      gap={6}
                      scrollContainerRef={queueScrollRef}
                      getKey={({ track, idx }) => `hist-${track.id}-${idx}`}
                      renderItem={({ track, idx }) => renderRow(track, idx, false)}
                      ariaLabel="Riwayat antrean sebelumnya"
                    />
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
