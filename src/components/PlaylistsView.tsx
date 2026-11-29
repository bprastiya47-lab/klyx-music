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
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-8">
      {activePlaylist ? (
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => onSelectPlaylist(null)}
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Semua Playlist</span>
          </button>

          {/* Editorial Lounge Playlist Hero */}
          <div className="rounded-3xl bg-[#13161E] border border-white/[0.06] p-5 sm:p-7 flex flex-col sm:flex-row gap-6 items-start sm:items-end">
            <PlaylistCollage
              playlistId={activePlaylist.id}
              name={activePlaylist.name}
              tracks={activePlaylist.tracks}
              extraDataSaver={extraDataSaver}
              offlineIds={offlineIds}
              className="w-40 h-40 sm:w-48 sm:h-48 rounded-2xl shadow-2xl shrink-0"
            />

            <div className="flex-1 min-w-0 space-y-3">
              <p className="font-mono text-[10px] tracking-[0.18em] text-[#E5B980] font-semibold">
                PLAYLIST KUSTOM
              </p>
              <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#F1F5F9]">
                {activePlaylist.name}
              </h1>
              {activePlaylist.description && (
                <p className="text-sm text-[#94A3B8] max-w-xl">{activePlaylist.description}</p>
              )}
              <p className="font-mono text-xs text-[#94A3B8] tabular-nums">
                {activePlaylist.tracks.length} lagu ·{' '}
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
                  className="min-h-[44px] px-5 rounded-full bg-[#E5B980] hover:bg-[#F0CCA0] disabled:opacity-40 text-[#0A0C10] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-[#0A0C10]" />
                  <span>Putar Playlist</span>
                </button>

                <button
                  type="button"
                  disabled={activePlaylist.tracks.length < 2}
                  onClick={() => {
                    const shuffled = [...activePlaylist.tracks].sort(() => Math.random() - 0.5);
                    onPlayTrack(shuffled[0], shuffled);
                  }}
                  className="min-h-[44px] px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.06] disabled:opacity-40 text-[#F1F5F9] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Shuffle className="w-4 h-4 text-[#E5B980]" />
                  <span>Acak</span>
                </button>

                <button
                  type="button"
                  disabled={
                    activePlaylist.tracks.length === 0 ||
                    batchProgress?.playlistId === activePlaylist.id
                  }
                  onClick={() => onDownloadAllPlaylist(activePlaylist)}
                  className="min-h-[44px] px-4 rounded-full bg-white/[0.06] hover:bg-[#E5B980]/15 hover:border-[#E5B980]/45 border border-white/[0.08] disabled:opacity-50 text-[#F1F5F9] text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  {batchProgress?.playlistId === activePlaylist.id ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-[#E5B980]" />
                      <span className="font-mono tabular-nums">
                        Mengunduh {batchProgress.done}/{batchProgress.total}...
                      </span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4 text-[#E5B980]" />
                      <span>Unduh Semua ke Offline</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onDeletePlaylist(activePlaylist.id)}
                  title="Hapus playlist"
                  className="min-h-[44px] px-3.5 rounded-full bg-white/[0.04] hover:bg-red-500/15 hover:text-red-400 text-[#94A3B8] text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Hapus</span>
                </button>
              </div>
            </div>
          </div>

          {activePlaylist.tracks.length === 0 ? (
            <div className="rounded-3xl bg-[#13161E] border border-white/[0.06] p-10 text-center space-y-3">
              <p className="font-display text-lg font-bold text-[#F1F5F9]">
                Playlist ini masih kosong
              </p>
              <p className="text-xs sm:text-sm text-[#94A3B8] max-w-md mx-auto">
                Ketuk ikon titik tiga (<strong className="text-[#F1F5F9]">•••</strong>) pada lagu
                mana pun di Jelajah atau Eksplorasi, lalu pilih &ldquo;Tambahkan ke Playlist&rdquo;.
              </p>
              <button
                type="button"
                onClick={onGoSearch}
                className="min-h-[44px] px-5 rounded-full bg-[#E5B980] hover:bg-[#F0CCA0] text-[#0A0C10] text-xs font-bold cursor-pointer"
              >
                Eksplorasi Lagu Sekarang
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {activePlaylist.tracks.map((track, idx) => {
                const isCurrent = currentTrack?.id === track.id;
                const isTrackPlaying = isCurrent && isPlaying;
                const isSaved = offlineIds.has(track.id);
                const dl = downloads[track.id];

                return (
                  <div
                    key={`${track.id}-${idx}`}
                    className={`rounded-2xl p-2.5 sm:p-3 flex items-center gap-3 border transition-colors ${
                      isCurrent
                        ? 'bg-[#E5B980]/12 border-[#E5B980]/45'
                        : 'bg-[#13161E] hover:bg-[#191D28] border-white/[0.06]'
                    }`}
                  >
                    <span className="font-mono text-xs tabular-nums text-[#94A3B8] w-6 text-center shrink-0">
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
                      <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0">
                        <TrackArtwork
                          track={track}
                          extraDataSaver={extraDataSaver}
                          isOfflineSaved={isSaved}
                          isActive={isCurrent}
                          className="w-full h-full rounded-xl"
                        />
                        {isCurrent && (
                          <div className="absolute inset-0 bg-[#0A0C10]/60 flex items-center justify-center">
                            {isTrackPlaying ? (
                              <Pause className="w-4 h-4 text-[#E5B980] fill-[#E5B980]" />
                            ) : (
                              <Play className="w-4 h-4 text-[#E5B980] fill-[#E5B980]" />
                            )}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm font-semibold truncate ${
                            isCurrent ? 'text-[#E5B980]' : 'text-[#F1F5F9]'
                          }`}
                        >
                          {track.title}
                        </p>
                        <div className="flex items-center gap-1.5 text-xs text-[#94A3B8] truncate">
                          <span className="truncate">{track.artist}</span>
                          <span>·</span>
                          <span className="font-mono text-[11px] tabular-nums shrink-0">
                            {formatDuration(track.duration)}
                          </span>
                          {isSaved && (
                            <>
                              <span>·</span>
                              <span className="font-mono text-[10px] text-[#E5B980] font-semibold shrink-0">
                                OFFLINE READY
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
                        className="w-8 h-8 rounded-full hover:bg-white/[0.08] disabled:opacity-25 flex items-center justify-center text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === activePlaylist.tracks.length - 1}
                        onClick={() => onReorderPlaylistTrack(activePlaylist.id, idx, 1)}
                        aria-label="Geser ke bawah"
                        className="w-8 h-8 rounded-full hover:bg-white/[0.08] disabled:opacity-25 flex items-center justify-center text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>

                      {!isSaved ? (
                        <button
                          type="button"
                          onClick={() => onDownloadTrack(track)}
                          disabled={dl?.status === 'downloading'}
                          aria-label={`Simpan offline ${track.title}`}
                          className="w-8 h-8 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-[#94A3B8] hover:text-[#E5B980] cursor-pointer"
                        >
                          {dl?.status === 'downloading' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E5B980]" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                        </button>
                      ) : (
                        <span className="w-8 h-8 flex items-center justify-center text-[#E5B980]">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => onOpenContextMenu(track)}
                        aria-label="Opsi lagu"
                        className="hidden sm:flex w-8 h-8 rounded-full hover:bg-white/[0.08] items-center justify-center text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onRemoveTrackFromPlaylist(activePlaylist.id, track.id)}
                        aria-label={`Keluarkan ${track.title} dari playlist`}
                        className="w-8 h-8 rounded-full hover:bg-red-500/15 flex items-center justify-center text-[#94A3B8] hover:text-red-400 cursor-pointer"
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
        <div className="space-y-6">
          <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#E5B980]">
                Koleksi Pribadi
              </p>
              <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#F1F5F9]">
                Playlist Kamu
              </h1>
              <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
                Sampul kolase 4 lagu otomatis &amp; unduh satu klik ke Offline Deck.
              </p>
            </div>

            <button
              type="button"
              onClick={() => onSetShowCreateModal(true)}
              className="min-h-[44px] px-5 rounded-full bg-[#E5B980] hover:bg-[#F0CCA0] text-[#0A0C10] text-xs font-bold inline-flex items-center justify-center gap-2 shadow-[0_6px_20px_rgba(229,185,128,0.25)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Buat Playlist Baru</span>
            </button>
          </header>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {playlists.map((pl) => {
              const savedCount = pl.tracks.filter((t) => offlineIds.has(t.id)).length;
              return (
                <article
                  key={pl.id}
                  onClick={() => onSelectPlaylist(pl.id)}
                  className="group rounded-2xl bg-[#13161E] hover:bg-[#191D28] border border-white/[0.06] hover:border-[#E5B980]/30 p-3.5 transition-all cursor-pointer"
                >
                  <div className="relative">
                    <PlaylistCollage
                      playlistId={pl.id}
                      name={pl.name}
                      tracks={pl.tracks}
                      extraDataSaver={extraDataSaver}
                      offlineIds={offlineIds}
                      className="w-full aspect-square rounded-xl shadow-lg"
                    />
                    {pl.tracks.length > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlayTrack(pl.tracks[0], pl.tracks);
                        }}
                        aria-label={`Putar playlist ${pl.name}`}
                        className="absolute bottom-2.5 right-2.5 w-11 h-11 rounded-full bg-[#E5B980] text-[#0A0C10] shadow-xl flex items-center justify-center opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all cursor-pointer"
                      >
                        <Play className="w-5 h-5 fill-[#0A0C10] ml-0.5" />
                      </button>
                    )}
                  </div>

                  <div className="mt-3">
                    <h2 className="font-display text-sm sm:text-base font-bold text-[#F1F5F9] truncate">
                      {pl.name}
                    </h2>
                    <p className="text-xs text-[#94A3B8] truncate mt-0.5">
                      {pl.tracks.length} lagu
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A0C10]/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Buat Playlist Baru"
          onClick={() => onSetShowCreateModal(false)}
        >
          <form
            onSubmit={handleCreateSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[#13161E] border border-white/[0.08] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#F1F5F9]">
                Buat Playlist Kustom
              </h2>
              <button
                type="button"
                onClick={() => onSetShowCreateModal(false)}
                className="w-9 h-9 rounded-full bg-white/[0.06] flex items-center justify-center text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="playlist-name-input"
                  className="block text-xs font-semibold text-[#94A3B8] mb-1.5"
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
                  className="w-full h-11 px-3.5 rounded-xl bg-[#0A0C10] border border-white/[0.08] text-sm text-[#F1F5F9] placeholder:text-[#94A3B8]/60 focus:outline-none focus:border-[#E5B980]"
                />
              </div>

              <div>
                <label
                  htmlFor="playlist-desc-input"
                  className="block text-xs font-semibold text-[#94A3B8] mb-1.5"
                >
                  Deskripsi (Opsional)
                </label>
                <textarea
                  id="playlist-desc-input"
                  rows={2}
                  maxLength={140}
                  value={descInput}
                  onChange={(e) => setDescInput(e.target.value)}
                  placeholder="Lagu santai buat perjalanan jauh tanpa sinyal..."
                  className="w-full p-3.5 rounded-xl bg-[#0A0C10] border border-white/[0.08] text-sm text-[#F1F5F9] placeholder:text-[#94A3B8]/60 focus:outline-none focus:border-[#E5B980] resize-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => onSetShowCreateModal(false)}
                className="min-h-[42px] px-4 rounded-full bg-white/[0.06] text-xs font-semibold text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={!nameInput.trim()}
                className="min-h-[42px] px-5 rounded-full bg-[#E5B980] hover:bg-[#F0CCA0] disabled:opacity-40 text-[#0A0C10] text-xs font-bold cursor-pointer"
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
