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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Menu opsi ${track.title}`}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-[8px] sm:rounded-[6px] bg-[#141417] border border-white/[0.1] shadow-2xl overflow-hidden pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-3">
          <div className="w-9 h-1 rounded-full bg-white/20" />
        </div>

        <div className="p-4 sm:p-5 flex items-center gap-3.5 border-b border-white/[0.07]">
          <TrackArtwork
            track={track}
            extraDataSaver={extraDataSaver}
            isOfflineSaved={isOfflineSaved}
            className="w-12 h-12 rounded-[3px] border border-white/[0.08]"
          />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-sm text-[#F4F3EF] truncate">{track.title}</p>
            <p className="text-xs text-[#8E8D8A] truncate mt-0.5">
              {track.artist} · {track.genre}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup menu"
            className="min-w-[40px] min-h-[40px] rounded-[4px] border border-white/[0.07] hover:border-white/[0.2] flex items-center justify-center text-[#8E8D8A] hover:text-[#F4F3EF] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!showPlaylistPicker ? (
          <div className="p-2 divide-y divide-white/[0.05]">
            <button
              type="button"
              onClick={() => {
                onPlayNow(track);
                onClose();
              }}
              className="w-full min-h-[48px] px-3.5 rounded-[4px] flex items-center gap-3.5 text-sm font-medium text-[#F4F3EF] hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 text-[#FF4D2D] fill-[#FF4D2D]" />
              <span>Putar Sekarang</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onPlayNext(track);
                onClose();
              }}
              className="w-full min-h-[48px] px-3.5 rounded-[4px] flex items-center gap-3.5 text-sm font-medium text-[#F4F3EF] hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              <ListMusic className="w-4 h-4 text-[#8E8D8A]" />
              <span>Putar Berikutnya</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onAddToQueue(track);
                onClose();
              }}
              className="w-full min-h-[48px] px-3.5 rounded-[4px] flex items-center gap-3.5 text-sm font-medium text-[#F4F3EF] hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              <ListPlus className="w-4 h-4 text-[#8E8D8A]" />
              <span>Tambahkan ke Antrean</span>
            </button>

            <button
              type="button"
              onClick={() => setShowPlaylistPicker(true)}
              className="w-full min-h-[48px] px-3.5 rounded-[4px] flex items-center justify-between text-sm font-medium text-[#F4F3EF] hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-3.5">
                <Plus className="w-4 h-4 text-[#FF4D2D]" />
                <span>Tambahkan ke Playlist</span>
              </span>
              <span className="font-mono text-xs tabular-nums text-[#8E8D8A]">
                {playlists.length}
              </span>
            </button>

            {isOfflineSaved ? (
              <div className="w-full min-h-[48px] px-3.5 flex items-center justify-between text-sm font-medium text-[#FF4D2D]">
                <span className="inline-flex items-center gap-3.5">
                  <Check className="w-4 h-4" />
                  <span>Tersimpan di Offline Deck</span>
                </span>
                <span className="font-mono text-[11px]">0 KB</span>
              </div>
            ) : downloadState?.status === 'downloading' ? (
              <div className="w-full min-h-[48px] px-3.5 flex items-center justify-between text-sm font-medium text-[#F4F3EF]">
                <span className="inline-flex items-center gap-3.5">
                  <Loader2 className="w-4 h-4 animate-spin text-[#FF4D2D]" />
                  <span>Mengunduh Audio &amp; Lirik...</span>
                </span>
                <span className="font-mono text-xs tabular-nums text-[#FF4D2D]">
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
                className="w-full min-h-[48px] px-3.5 rounded-[4px] flex items-center justify-between text-sm font-medium text-[#F4F3EF] hover:bg-white/[0.05] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-3.5">
                  <Download className="w-4 h-4 text-[#FF4D2D]" />
                  <span>Simpan Offline (Audio + Lirik)</span>
                </span>
                <span className="font-mono text-[11px] text-[#8E8D8A]">IndexedDB</span>
              </button>
            )}
          </div>
        ) : (
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#8E8D8A]">Pilih Playlist Tujuan</p>
              <button
                type="button"
                onClick={() => setShowPlaylistPicker(false)}
                className="text-xs text-[#FF4D2D] hover:underline cursor-pointer"
              >
                Kembali
              </button>
            </div>

            <div className="max-h-52 overflow-y-auto divide-y divide-white/[0.06] border-y border-white/[0.06]">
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
                    className="w-full min-h-[46px] px-2 hover:bg-white/[0.04] disabled:opacity-50 flex items-center justify-between text-left transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F4F3EF] truncate">{pl.name}</p>
                      <p className="font-mono text-[11px] tabular-nums text-[#8E8D8A]">
                        {pl.tracks.length} trek
                      </p>
                    </div>
                    {alreadyIn ? (
                      <span className="font-mono text-[11px] text-[#FF4D2D]">Sudah Ada</span>
                    ) : (
                      <Plus className="w-4 h-4 text-[#FF4D2D] shrink-0" />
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
                className="flex-1 h-10 px-3 rounded-[4px] bg-[#09090B] border border-white/[0.08] text-xs text-[#F4F3EF] placeholder:text-[#5E5D5A] focus:outline-none focus:border-[#FF4D2D]"
              />
              <button
                type="submit"
                disabled={!newPlaylistName.trim()}
                className="h-10 px-4 rounded-[4px] bg-[#FF4D2D] text-[#0D0D0F] text-xs font-semibold hover:bg-[#FF6245] disabled:opacity-40 cursor-pointer whitespace-nowrap"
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
