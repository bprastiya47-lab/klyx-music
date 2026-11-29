import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Download,
  Loader2,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import type { CustomPlaylist, DownloadState, Track } from '../types/music';
import { formatDuration } from '../utils/dataTracker';
import { PlaylistCollage } from './PlaylistCollage';
import { TrackArtwork } from './TrackArtwork';

interface PlaylistsViewProps {
  playlists: CustomPlaylist[];
  selectedPlaylistId: string | null;
  extraDataSaver: boolean;
  currentTrack: Track | null;
  isPlaying: boolean;
  offlineIds: Set<string>;
  downloads: Record<string, DownloadState>;
  batchProgress: { playlistId: string; done: number; total: number } | null;
  showCreateModal: boolean;
  onSetShowCreateModal: (open: boolean) => void;
  onSelectPlaylist: (id: string | null) => void;
  onCreatePlaylist: (name: string, description: string) => void;
  onDeletePlaylist: (id: string) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  onReorderPlaylistTrack: (playlistId: string, index: number, direction: -1 | 1) => void;
  onDownloadAllPlaylist: (playlist: CustomPlaylist) => void;
  onPlayTrack: (track: Track, list: Track[]) => void;
  onTogglePlayPause: () => void;
  onDownloadTrack: (track: Track) => void;
  onOpenContextMenu: (track: Track) => void;
  onGoSearch: () => void;
}

export const PlaylistsView: React.FC<PlaylistsViewProps> = ({
  playlists,
  selectedPlaylistId,
  extraDataSaver,
  currentTrack,
  isPlaying,
  offlineIds,
  downloads,
  batchProgress,
  showCreateModal,
  onSetShowCreateModal,
  onSelectPlaylist,
  onCreatePlaylist,
  onDeletePlaylist,
  onRemoveTrackFromPlaylist,
  onReorderPlaylistTrack,
  onDownloadAllPlaylist,
  onPlayTrack,
  onTogglePlayPause,
  onDownloadTrack,
  onOpenContextMenu,
  onGoSearch,
}) => {
  const [nameInput, setNameInput] = useState('');
  const [descInput, setDescInput] = useState('');

  const activePlaylist = playlists.find((p) => p.id === selectedPlaylistId) || null;

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = nameInput.trim();
    if (!cleanName) return;
    onCreatePlaylist(cleanName, descInput.trim());
    setNameInput('');
    setDescInput('');
    onSetShowCreateModal(false);
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-8 pt-7 sm:pt-10 pb-8">
      {activePlaylist ? (
        <div className="space-y-8">
          <button
            type="button"
            onClick={() => onSelectPlaylist(null)}
            className="inline-flex items-center gap-2 text-xs font-medium text-[#8E8D8A] hover:text-[#F4F3EF] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali ke Daftar Playlist</span>
          </button>

          {/* Editorial Playlist Header */}
          <div className="pb-8 border-b border-white/[0.07] flex flex-col sm:flex-row gap-6 items-start sm:items-end">
            <PlaylistCollage
              playlistId={activePlaylist.id}
              name={activePlaylist.name}
              tracks={activePlaylist.tracks}
              extraDataSaver={extraDataSaver}
              offlineIds={offlineIds}
              className="w-40 h-40 sm:w-48 sm:h-48 rounded-[4px] border border-white/[0.1] shrink-0"
            />

            <div className="flex-1 min-w-0 space-y-3">
              <p className="font-mono text-[11px] text-[#FF4D2D]">Playlist Kustom</p>
              <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-[#F4F3EF] leading-[1.06]">
                {activePlaylist.name}
              </h1>
              {activePlaylist.description && (
                <p className="text-sm text-[#8E8D8A] max-w-xl">{activePlaylist.description}</p>
              )}
              <p className="font-mono text-xs text-[#8E8D8A] tabular-nums">
                {activePlaylist.tracks.length} trek ·{' '}
                {activePlaylist.tracks.filter((t) => offlineIds.has(t.id)).length} tersimpan offline
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={activePlaylist.tracks.length === 0}
                  onClick={() =>
                    activePlaylist.tracks.length > 0 &&
                    onPlayTrack(activePlaylist.tracks[0], activePlaylist.tracks)
                  }
                  className="min-h-[44px] px-5 rounded-[4px] bg-[#FF4D2D] hover:bg-[#FF6245] disabled:opacity-40 text-[#0D0D0F] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Putar Playlist</span>
                </button>

                <button
                  type="button"
                  disabled={activePlaylist.tracks.length < 2}
                  onClick={() => {
                    const shuffled = [...activePlaylist.tracks].sort(() => Math.random() - 0.5);
                    onPlayTrack(shuffled[0], shuffled);
                  }}
                  className="min-h-[44px] px-4 rounded-[4px] bg-[#141417] hover:bg-[#1A1A1E] border border-white/[0.08] disabled:opacity-40 text-[#F4F3EF] text-xs font-medium inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Shuffle className="w-4 h-4 text-[#8E8D8A]" />
                  <span>Acak</span>
                </button>

                <button
                  type="button"
                  disabled={
                    activePlaylist.tracks.length === 0 ||
                    batchProgress?.playlistId === activePlaylist.id
                  }
                  onClick={() => onDownloadAllPlaylist(activePlaylist)}
                  className="min-h-[44px] px-4 rounded-[4px] bg-[#141417] hover:border-[#FF4D2D] border border-white/[0.08] disabled:opacity-50 text-[#F4F3EF] text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {batchProgress?.playlistId === activePlaylist.id ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-[#FF4D2D]" />
                      <span className="font-mono tabular-nums">
                        Mengunduh {batchProgress.done}/{batchProgress.total}...
                      </span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4 text-[#FF4D2D]" />
                      <span>Unduh Semua</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onDeletePlaylist(activePlaylist.id)}
                  title="Hapus playlist"
                  className="min-h-[44px] px-3.5 rounded-[4px] border border-white/[0.07] hover:border-red-500/40 hover:text-red-400 text-[#8E8D8A] text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Hapus</span>
                </button>
              </div>
            </div>
          </div>

          {activePlaylist.tracks.length === 0 ? (
            <div className="rounded-[4px] bg-[#141417] border border-white/[0.07] p-10 text-center space-y-3">
              <p className="font-display text-2xl font-semibold text-[#F4F3EF]">
                Playlist ini masih kosong
              </p>
              <p className="text-xs sm:text-sm text-[#8E8D8A] max-w-md mx-auto">
                Ketuk ikon titik tiga (<strong className="text-[#F4F3EF]">•••</strong>) pada lagu
                mana pun di Jelajah atau Eksplorasi, lalu pilih Tambahkan ke Playlist.
              </p>
              <button
                type="button"
                onClick={onGoSearch}
                className="min-h-[44px] px-5 rounded-[4px] bg-[#FF4D2D] hover:bg-[#FF6245] text-[#0D0D0F] text-xs font-semibold cursor-pointer"
              >
                Eksplorasi Lagu
              </button>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.07] border-b border-white/[0.07]">
              {activePlaylist.tracks.map((track, idx) => {
                const isCurrent = currentTrack?.id === track.id;
                const isTrackPlaying = isCurrent && isPlaying;
                const isSaved = offlineIds.has(track.id);
                const dl = downloads[track.id];

                return (
                  <div
                    key={`${track.id}-${idx}`}
                    className={`py-3 px-2 -mx-2 rounded-[4px] flex items-center gap-3 transition-colors ${
                      isCurrent ? 'bg-[#141417]' : 'hover:bg-[#141417]/60'
                    }`}
                  >
                    <span
                      className={`font-mono text-xs tabular-nums w-6 text-right shrink-0 ${
                        isCurrent ? 'text-[#FF4D2D]' : 'text-[#5E5D5A]'
                      }`}
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        isCurrent
                          ? onTogglePlayPause()
                          : onPlayTrack(track, activePlaylist.tracks)
                      }
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="relative w-11 h-11 rounded-[3px] overflow-hidden border border-white/[0.08] shrink-0">
                        <TrackArtwork
                          track={track}
                          extraDataSaver={extraDataSaver}
                          isOfflineSaved={isSaved}
                          isActive={isCurrent}
                          className="w-full h-full rounded-none"
                        />
                        {isCurrent && (
                          <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                            {isTrackPlaying ? (
                              <Pause className="w-4 h-4 text-[#FF4D2D] fill-[#FF4D2D]" />
                            ) : (
                              <Play className="w-4 h-4 text-[#FF4D2D] fill-[#FF4D2D]" />
                            )}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm font-medium truncate ${
                            isCurrent ? 'text-[#FF4D2D]' : 'text-[#F4F3EF]'
                          }`}
                        >
                          {track.title}
                        </p>
                        <div className="flex items-center gap-1.5 text-xs text-[#8E8D8A] truncate mt-0.5">
                          <span className="truncate">{track.artist}</span>
                          <span>·</span>
                          <span className="font-mono text-[11px] tabular-nums shrink-0">
                            {formatDuration(track.duration)}
                          </span>
                          {isSaved && (
                            <>
                              <span>·</span>
                              <span className="font-mono text-[10px] text-[#FF4D2D] shrink-0">
                                Offline
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onReorderPlaylistTrack(activePlaylist.id, idx, -1)}
                        aria-label="Geser ke atas"
                        className="w-8 h-8 rounded-[4px] hover:bg-white/[0.06] disabled:opacity-25 flex items-center justify-center text-[#8E8D8A] hover:text-[#F4F3EF] cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === activePlaylist.tracks.length - 1}
                        onClick={() => onReorderPlaylistTrack(activePlaylist.id, idx, 1)}
                        aria-label="Geser ke bawah"
                        className="w-8 h-8 rounded-[4px] hover:bg-white/[0.06] disabled:opacity-25 flex items-center justify-center text-[#8E8D8A] hover:text-[#F4F3EF] cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>

                      {!isSaved ? (
                        <button
                          type="button"
                          onClick={() => onDownloadTrack(track)}
                          disabled={dl?.status === 'downloading'}
                          aria-label={`Simpan offline ${track.title}`}
                          className="w-8 h-8 rounded-[4px] hover:bg-white/[0.06] flex items-center justify-center text-[#8E8D8A] hover:text-[#FF4D2D] cursor-pointer"
                        >
                          {dl?.status === 'downloading' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF4D2D]" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                        </button>
                      ) : (
                        <span className="w-8 h-8 flex items-center justify-center text-[#FF4D2D]">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => onOpenContextMenu(track)}
                        aria-label="Opsi lagu"
                        className="hidden sm:flex w-8 h-8 rounded-[4px] hover:bg-white/[0.06] items-center justify-center text-[#8E8D8A] hover:text-[#F4F3EF] cursor-pointer"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onRemoveTrackFromPlaylist(activePlaylist.id, track.id)}
                        aria-label={`Keluarkan ${track.title} dari playlist`}
                        className="w-8 h-8 rounded-[4px] hover:bg-red-500/10 flex items-center justify-center text-[#8E8D8A] hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-white/[0.07]">
            <div>
              <p className="font-mono text-[11px] text-[#8E8D8A]">Koleksi Pribadi</p>
              <h1 className="mt-1.5 font-display text-4xl sm:text-5xl font-semibold tracking-tight text-[#F4F3EF] leading-[1.05]">
                Playlist Kamu
              </h1>
              <p className="text-xs sm:text-sm text-[#8E8D8A] mt-2">
                Sampul kolase 4 trek otomatis dengan unduh satu klik ke Offline Deck.
              </p>
            </div>

            <button
              type="button"
              onClick={() => onSetShowCreateModal(true)}
              className="min-h-[44px] px-5 rounded-[4px] bg-[#FF4D2D] hover:bg-[#FF6245] text-[#0D0D0F] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Buat Playlist</span>
            </button>
          </header>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
            {playlists.map((pl) => {
              const savedCount = pl.tracks.filter((t) => offlineIds.has(t.id)).length;
              return (
                <article
                  key={pl.id}
                  onClick={() => onSelectPlaylist(pl.id)}
                  className="group cursor-pointer flex flex-col"
                >
                  <div className="relative rounded-[4px] overflow-hidden border border-white/[0.08] group-hover:border-white/[0.22] transition-colors bg-[#141417]">
                    <PlaylistCollage
                      playlistId={pl.id}
                      name={pl.name}
                      tracks={pl.tracks}
                      extraDataSaver={extraDataSaver}
                      offlineIds={offlineIds}
                      className="w-full aspect-square rounded-none border-0"
                    />
                    {pl.tracks.length > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlayTrack(pl.tracks[0], pl.tracks);
                        }}
                        aria-label={`Putar playlist ${pl.name}`}
                        className="absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-[#FF4D2D] text-[#0D0D0F] flex items-center justify-center opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all cursor-pointer"
                      >
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </button>
                    )}
                  </div>

                  <div className="mt-2.5">
                    <h2 className="font-display text-xl font-semibold text-[#F4F3EF] truncate group-hover:text-white">
                      {pl.name}
                    </h2>
                    <p className="font-mono text-[11px] tabular-nums text-[#8E8D8A] truncate mt-0.5">
                      {pl.tracks.length} trek
                      {savedCount > 0 ? ` · ${savedCount} offline` : ''}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* CREATE PLAYLIST MODAL */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Buat Playlist Baru"
          onClick={() => onSetShowCreateModal(false)}
        >
          <form
            onSubmit={handleCreateSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-[6px] bg-[#141417] border border-white/[0.1] p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/[0.07] pb-4">
              <h2 className="font-display text-2xl font-semibold text-[#F4F3EF]">
                Buat Playlist Kustom
              </h2>
              <button
                type="button"
                onClick={() => onSetShowCreateModal(false)}
                aria-label="Tutup dialog"
                className="w-9 h-9 rounded-[4px] border border-white/[0.07] hover:border-white/[0.2] flex items-center justify-center text-[#8E8D8A] hover:text-[#F4F3EF] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="playlist-name-input"
                  className="block text-xs font-medium text-[#8E8D8A] mb-1.5"
                >
                  Nama Playlist
                </label>
                <input
                  id="playlist-name-input"
                  type="text"
                  required
                  maxLength={50}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Misal: Late Night Ambient & Focus"
                  className="w-full h-11 px-3.5 rounded-[4px] bg-[#09090B] border border-white/[0.08] text-sm text-[#F4F3EF] placeholder:text-[#5E5D5A] focus:outline-none focus:border-[#FF4D2D]"
                />
              </div>

              <div>
                <label
                  htmlFor="playlist-desc-input"
                  className="block text-xs font-medium text-[#8E8D8A] mb-1.5"
                >
                  Deskripsi (Opsional)
                </label>
                <textarea
                  id="playlist-desc-input"
                  rows={2}
                  maxLength={140}
                  value={descInput}
                  onChange={(e) => setDescInput(e.target.value)}
                  placeholder="Koleksi lagu untuk perjalanan tanpa sinyal..."
                  className="w-full p-3.5 rounded-[4px] bg-[#09090B] border border-white/[0.08] text-sm text-[#F4F3EF] placeholder:text-[#5E5D5A] focus:outline-none focus:border-[#FF4D2D] resize-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => onSetShowCreateModal(false)}
                className="min-h-[42px] px-4 rounded-[4px] border border-white/[0.08] text-xs font-medium text-[#8E8D8A] hover:text-[#F4F3EF] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={!nameInput.trim()}
                className="min-h-[42px] px-5 rounded-[4px] bg-[#FF4D2D] hover:bg-[#FF6245] disabled:opacity-40 text-[#0D0D0F] text-xs font-semibold cursor-pointer"
              >
                Simpan Playlist
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
