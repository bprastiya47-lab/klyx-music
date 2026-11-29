import React, { useState } from 'react';
import {
  Check,
  Download,
  ListMusic,
  ListPlus,
  Loader2,
  Play,
  Plus,
  X,
} from 'lucide-react';
import type { CustomPlaylist, DownloadState, Track } from '../types/music';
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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0A0C10]/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Menu opsi ${track.title}`}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#13161E] border border-white/[0.08] shadow-2xl overflow-hidden pb-safe"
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
            className="w-14 h-14 rounded-xl"
          />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-base text-[#F1F5F9] truncate">{track.title}</p>
            <p className="text-xs text-[#94A3B8] truncate mt-0.5">
              {track.artist} · {track.genre}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup menu"
            className="min-w-[40px] min-h-[40px] rounded-full bg-white/[0.05] hover:bg-white/[0.1] flex items-center justify-center text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!showPlaylistPicker ? (
          <div className="p-2.5 space-y-1">
            <button
              type="button"
              onClick={() => {
                onPlayNow(track);
                onClose();
              }}
              className="w-full min-h-[48px] px-3.5 rounded-xl flex items-center gap-3.5 text-sm font-medium text-[#F1F5F9] hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 text-[#E5B980] fill-[#E5B980]" />
              <span>Putar Sekarang</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onPlayNext(track);
                onClose();
              }}
              className="w-full min-h-[48px] px-3.5 rounded-xl flex items-center gap-3.5 text-sm font-medium text-[#F1F5F9] hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <ListMusic className="w-4 h-4 text-[#94A3B8]" />
              <span>Putar Berikutnya</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onAddToQueue(track);
                onClose();
              }}
              className="w-full min-h-[48px] px-3.5 rounded-xl flex items-center gap-3.5 text-sm font-medium text-[#F1F5F9] hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <ListPlus className="w-4 h-4 text-[#94A3B8]" />
              <span>Tambahkan ke Antrean</span>
            </button>

            <button
              type="button"
              onClick={() => setShowPlaylistPicker(true)}
              className="w-full min-h-[48px] px-3.5 rounded-xl flex items-center justify-between text-sm font-medium text-[#F1F5F9] hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-3.5">
                <Plus className="w-4 h-4 text-[#E5B980]" />
                <span>Tambahkan ke Playlist</span>
              </span>
              <span className="text-xs text-[#94A3B8]">{playlists.length} playlist</span>
            </button>

            {isOfflineSaved ? (
              <div className="w-full min-h-[48px] px-3.5 rounded-xl flex items-center justify-between text-sm font-medium text-[#E5B980] bg-[#E5B980]/10">
                <span className="inline-flex items-center gap-3.5">
                  <Check className="w-4 h-4" />
                  <span>Tersimpan di Offline Deck</span>
                </span>
                <span className="font-mono text-[11px]">OFFLINE READY</span>
              </div>
            ) : downloadState?.status === 'downloading' ? (
              <div className="w-full min-h-[48px] px-3.5 rounded-xl flex items-center justify-between text-sm font-medium text-[#F1F5F9] bg-white/[0.04]">
                <span className="inline-flex items-center gap-3.5">
                  <Loader2 className="w-4 h-4 animate-spin text-[#E5B980]" />
                  <span>Mengunduh Audio &amp; Lirik...</span>
                </span>
                <span className="font-mono text-xs tabular-nums text-[#E5B980]">
                  {downloadState.progress}%
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onDownloadOffline(track);
                  onClose();
                }}
                className="w-full min-h-[48px] px-3.5 rounded-xl flex items-center justify-between text-sm font-medium text-[#F1F5F9] hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-3.5">
                  <Download className="w-4 h-4 text-[#E5B980]" />
                  <span>Simpan Offline (Audio + Lirik)</span>
                </span>
                <span className="font-mono text-[11px] text-[#94A3B8]">IndexedDB</span>
              </button>
            )}
          </div>
        ) : (
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#94A3B8] tracking-wide">
                PILIH PLAYLIST TUJUAN
              </p>
              <button
                type="button"
                onClick={() => setShowPlaylistPicker(false)}
                className="text-xs text-[#E5B980] hover:underline cursor-pointer"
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
                      onAddTrackToPlaylist(pl.id, track);
                      setShowPlaylistPicker(false);
                      onClose();
                    }}
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-50 flex items-center justify-between text-left transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F1F5F9] truncate">{pl.name}</p>
                      <p className="text-[11px] text-[#94A3B8]">{pl.tracks.length} lagu</p>
                    </div>
                    {alreadyIn ? (
                      <span className="font-mono text-[11px] text-[#E5B980]">Sudah Ada</span>
                    ) : (
                      <Plus className="w-4 h-4 text-[#E5B980] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            <form
              onSubmit={handleQuickCreate}
              className="pt-2 border-t border-white/[0.06] flex gap-2"
            >
              <input
                type="text"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                placeholder="Buat playlist baru..."
                maxLength={48}
                className="flex-1 h-10 px-3 rounded-xl bg-[#0A0C10] border border-white/[0.08] text-xs text-[#F1F5F9] placeholder:text-[#94A3B8]/60 focus:outline-none focus:border-[#E5B980]"
              />
              <button
                type="submit"
                disabled={!newPlaylistName.trim()}
                className="h-10 px-4 rounded-xl bg-[#E5B980] text-[#0A0C10] text-xs font-semibold hover:bg-[#F0CCA0] disabled:opacity-40 cursor-pointer whitespace-nowrap"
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
