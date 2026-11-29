import React, { useState } from 'react';
import {
  Check,
  Download,
  ListMusic,
  ListPlus,
  Loader2,
  Play,
  Plus,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import type { CustomPlaylist, DownloadState, Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
import { TrackArtwork } from './TrackArtwork';

interface TrackContextMenuProps {
  track: Track | null;
  playlists: CustomPlaylist[];
  extraDataSaver: boolean;
  isOfflineSaved: boolean;
  downloadState?: DownloadState;
  onClose: () => void;
  onPlayNow: (track: Track) => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onDownloadOffline: (track: Track) => void;
  onAddTrackToPlaylist: (playlistId: string, track: Track) => void;
  onQuickCreatePlaylist: (name: string, initialTrack: Track) => void;
  onFindSimilar?: (track: Track) => void;
  onShareTrack?: (track: Track) => void;
}

export const TrackContextMenu: React.FC<TrackContextMenuProps> = ({
  track,
  playlists,
  extraDataSaver,
  isOfflineSaved,
  downloadState,
  onClose,
  onPlayNow,
  onPlayNext,
  onAddToQueue,
  onDownloadOffline,
  onAddTrackToPlaylist,
  onQuickCreatePlaylist,
  onFindSimilar,
  onShareTrack,
}) => {
  const [showPlaylistPicker, setShowPlaylistPicker] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  if (!track) return null;

  const handleQuickCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newPlaylistName.trim();
    if (!clean) return;
    onQuickCreatePlaylist(clean, track);
    setNewPlaylistName('');
    setShowPlaylistPicker(false);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[74] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-md p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Menu opsi ${track.title}`}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-[28px] sm:rounded-[28px] bg-[#101612] border-t sm:border border-white/[0.10] shadow-[0_30px_90px_rgba(0,0,0,0.85)] overflow-hidden pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-3">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        <div className="p-4 sm:p-5 flex items-center gap-3.5 border-b border-white/[0.06]">
          <TrackArtwork
            track={track}
            extraDataSaver={extraDataSaver}
            isOfflineSaved={isOfflineSaved}
            className="w-12 h-12 rounded-2xl shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-[14.5px] text-[#F5F7F5] truncate">{track.title}</p>
            <p className="text-xs text-[#9EA89F] truncate mt-0.5">
              {track.artist} · {track.genre}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup menu"
            className="min-w-[40px] min-h-[40px] rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] flex items-center justify-center text-white/75 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!showPlaylistPicker ? (
          <div className="p-2.5 space-y-1">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                onPlayNow(track);
                onClose();
              }}
              className="w-full min-h-[48px] px-4 rounded-2xl flex items-center gap-3.5 text-sm font-medium text-[#F5F7F5] hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 text-[var(--takt-accent)] fill-current" />
              <span>Putar Sekarang</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                onPlayNext(track);
                onClose();
              }}
              className="w-full min-h-[48px] px-4 rounded-2xl flex items-center gap-3.5 text-sm font-medium text-[#F5F7F5] hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <ListMusic className="w-4 h-4 text-[#9EA89F]" />
              <span>Putar Berikutnya</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                onAddToQueue(track);
                onClose();
              }}
              className="w-full min-h-[48px] px-4 rounded-2xl flex items-center gap-3.5 text-sm font-medium text-[#F5F7F5] hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <ListPlus className="w-4 h-4 text-[#9EA89F]" />
              <span>Tambahkan ke Antrean</span>
            </button>

            <button
              type="button"
              onClick={() => setShowPlaylistPicker(true)}
              className="w-full min-h-[48px] px-4 rounded-2xl flex items-center justify-between text-sm font-medium text-[#F5F7F5] hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-3.5">
                <Plus className="w-4 h-4 text-[var(--takt-accent)]" />
                <span>Tambahkan ke Playlist</span>
              </span>
              <span className="font-mono text-xs tabular-nums text-[#9EA89F]">
                {playlists.length}
              </span>
            </button>

            {onFindSimilar && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  onFindSimilar(track);
                  onClose();
                }}
                className="w-full min-h-[48px] px-4 rounded-2xl flex items-center gap-3.5 text-sm font-medium text-[#F5F7F5] hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-[var(--takt-accent)]" />
                <span>Cari Lagu Serupa (Psikologi Mood)</span>
              </button>
            )}

            {onShareTrack && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  onShareTrack(track);
                  onClose();
                }}
                className="w-full min-h-[48px] px-4 rounded-2xl flex items-center gap-3.5 text-sm font-medium text-[#F5F7F5] hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <Share2 className="w-4 h-4 text-[#9EA89F]" />
                <span>Bagikan Lagu</span>
              </button>
            )}

            {isOfflineSaved ? (
              <div className="w-full min-h-[48px] px-4 rounded-2xl bg-[var(--takt-accent-soft)] flex items-center justify-between text-sm font-medium text-[var(--takt-accent)]">
                <span className="inline-flex items-center gap-3.5">
                  <Check className="w-4 h-4" />
                  <span>Tersimpan di Offline Deck</span>
                </span>
                <span className="font-mono text-[11px]">0 KB</span>
              </div>
            ) : downloadState?.status === 'downloading' ? (
              <div className="w-full min-h-[48px] px-4 rounded-2xl bg-white/[0.04] flex items-center justify-between text-sm font-medium text-[#F5F7F5]">
                <span className="inline-flex items-center gap-3.5">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--takt-accent)]" />
                  <span>Mengunduh Audio &amp; Lirik...</span>
                </span>
                <span className="font-mono text-xs tabular-nums text-[var(--takt-accent)]">
                  {downloadState.progress}%
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onDownloadOffline(track);
                  onClose();
                }}
                className="w-full min-h-[48px] px-4 rounded-2xl flex items-center justify-between text-sm font-medium text-[#F5F7F5] hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-3.5">
                  <Download className="w-4 h-4 text-[var(--takt-accent)]" />
                  <span>Simpan Offline (Audio + Lirik)</span>
                </span>
                <span className="font-mono text-[11px] text-[#9EA89F]">IndexedDB</span>
              </button>
            )}
          </div>
        ) : (
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#9EA89F]">Pilih Playlist Tujuan</p>
              <button
                type="button"
                onClick={() => setShowPlaylistPicker(false)}
                className="text-xs text-[var(--takt-accent)] hover:underline cursor-pointer"
              >
                Kembali
              </button>
            </div>

            <div className="max-h-52 overflow-y-auto space-y-1.5">
              {playlists.map((pl) => {
                const alreadyIn = pl.tracks.some((t) => t.id === track.id);
                return (
                  <button
                    key={pl.id}
                    type="button"
                    disabled={alreadyIn}
                    onClick={() => {
                      triggerHaptic(6);
                      onAddTrackToPlaylist(pl.id, track);
                      setShowPlaylistPicker(false);
                      onClose();
                    }}
                    className="w-full min-h-[48px] px-3.5 rounded-2xl bg-[#141B16] hover:bg-[#19231C] border border-white/[0.06] disabled:opacity-50 flex items-center justify-between text-left transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F5F7F5] truncate">{pl.name}</p>
                      <p className="font-mono text-[11px] tabular-nums text-[#9EA89F]">
                        {pl.tracks.length} trek
                      </p>
                    </div>
                    {alreadyIn ? (
                      <span className="font-mono text-[11px] text-[var(--takt-accent)]">Sudah Ada</span>
                    ) : (
                      <Plus className="w-4 h-4 text-[var(--takt-accent)] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleQuickCreate} className="pt-2 flex gap-2">
              <input
                type="text"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                placeholder="Buat playlist baru..."
                maxLength={48}
                className="flex-1 h-10 px-4 rounded-full bg-[#141B16] border border-white/[0.08] text-xs text-[#F5F7F5] placeholder:text-white/35 focus:outline-none focus:border-[var(--takt-accent)]"
              />
              <button
                type="submit"
                disabled={!newPlaylistName.trim()}
                className="h-10 px-4 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] text-xs font-semibold disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                Buat &amp; Tambah
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
