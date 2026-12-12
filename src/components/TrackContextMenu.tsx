import React, { useRef, useState } from 'react';
import {
  Ban,
  Check,
  Download,
  Image as ImageIcon,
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
import { useModalFocusTrap } from '../utils/a11yFocusTrap';
import { downloadTrackRecommendationCard } from '../utils/recommendationCard';
import { TrackArtwork } from './TrackArtwork';
import { blockTrack, type BlockMode } from '../features/v10/songBlocker/blockerEngine';
import { BlockTrackChoiceMenu } from '../features/v10/songBlocker/BlockTrackChoicePopover';

interface TrackContextMenuProps {
  track: Track | null;
  playlists: CustomPlaylist[];
  extraDataSaver: boolean;
  isOfflineSaved: boolean;
  downloadState?: DownloadState;
  /** Optional desktop right-click viewport coordinates for floating menu placement. */
  anchorPoint?: { x: number; y: number } | null;
  onClose: () => void;
  onPlayNow: (track: Track) => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onDownloadOffline: (track: Track) => void;
  onAddTrackToPlaylist: (playlistId: string, track: Track) => void;
  onQuickCreatePlaylist: (name: string, initialTrack: Track) => void;
  onFindSimilar?: (track: Track) => void;
  onShareTrack?: (track: Track) => void;
  onShareTrackToStory?: (track: Track) => void;
  onBlockTrack?: (track: Track, mode: BlockMode) => void;
}

export const TrackContextMenu: React.FC<TrackContextMenuProps> = ({
  track,
  playlists,
  extraDataSaver,
  isOfflineSaved,
  downloadState,
  anchorPoint = null,
  onClose,
  onPlayNow,
  onPlayNext,
  onAddToQueue,
  onDownloadOffline,
  onAddTrackToPlaylist,
  onQuickCreatePlaylist,
  onFindSimilar,
  onShareTrack,
  onShareTrackToStory,
  onBlockTrack,
}) => {
  const [showPlaylistPicker, setShowPlaylistPicker] = useState(false);
  const [showBlockPicker, setShowBlockPicker] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [cardNotice, setCardNotice] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap(Boolean(track), panelRef, onClose);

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

  const handleExportRecommendationCard = async () => {
    triggerHaptic(8);
    const ok = await downloadTrackRecommendationCard(track);
    setCardNotice(
      ok
        ? 'Kartu Rekomendasi Lagu ReFourX tersimpan (refourx.vercel.app).'
        : 'Gagal membuat kartu rekomendasi.'
    );
    window.setTimeout(() => setCardNotice(null), 2600);
  };

  // Clamp desktop right-click anchored coordinates safely inside viewport
  const desktopAnchorStyle: React.CSSProperties | undefined =
    anchorPoint && typeof window !== 'undefined' && window.innerWidth >= 640
      ? {
          position: 'fixed',
          left: `${Math.max(16, Math.min(anchorPoint.x, window.innerWidth - 380))}px`,
          top: `${Math.max(16, Math.min(anchorPoint.y, window.innerHeight - 480))}px`,
          width: '360px',
        }
      : undefined;

  return (
    <div
      className="fixed inset-0 z-[74] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-md p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Menu opsi ${track.title}`}
      onClick={onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div
        ref={panelRef}
        style={desktopAnchorStyle}
        className="w-full sm:max-w-md rounded-t-[28px] sm:rounded-[24px] bg-[#121614] border-t sm:border border-white/[0.10] shadow-[0_30px_90px_rgba(0,0,0,0.85)] overflow-hidden pb-safe"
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
            <p className="font-semibold text-[14.5px] text-[#FFFFFF] truncate">{track.title}</p>
            <p className="text-xs text-[#A1A1AA] truncate mt-0.5">
              {track.artist} · {track.genre}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup menu opsi lagu"
            className="min-w-[44px] min-h-[44px] rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] flex items-center justify-center text-white/75 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {cardNotice && (
          <div className="px-4 py-2 bg-[#C4F135]/12 border-b border-[#C4F135]/25 text-xs font-medium text-[#C4F135]">
            {cardNotice}
          </div>
        )}

        {showBlockPicker ? (
          <BlockTrackChoiceMenu
            track={track}
            onCancel={() => setShowBlockPicker(false)}
            onSelectMode={(mode) => {
              triggerHaptic(10);
              if (onBlockTrack) {
                onBlockTrack(track, mode);
              } else {
                blockTrack(track, mode);
              }
              setShowBlockPicker(false);
              onClose();
            }}
          />
        ) : !showPlaylistPicker ? (
          <div className="p-2.5 space-y-1 max-h-[68vh] overflow-y-auto no-scrollbar">
            <button
              type="button"
              aria-label={`Putar sekarang ${track.title}`}
              onClick={() => {
                triggerHaptic(8);
                onPlayNow(track);
                onClose();
              }}
              className="w-full min-h-[48px] px-4 rounded-2xl flex items-center gap-3.5 text-sm font-medium text-[#FFFFFF] hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 text-[var(--takt-accent)] fill-current" />
              <span>Putar Sekarang</span>
            </button>

            <button
              type="button"
              aria-label={`Putar berikutnya ${track.title}`}
              onClick={() => {
                triggerHaptic(6);
                onPlayNext(track);
                onClose();
              }}
              className="w-full min-h-[48px] px-4 rounded-2xl flex items-center gap-3.5 text-sm font-medium text-[#FFFFFF] hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <ListMusic className="w-4 h-4 text-[#A1A1AA]" />
              <span>Putar Berikutnya</span>
            </button>

            <button
              type="button"
              aria-label={`Tambahkan ${track.title} ke antrean`}
              onClick={() => {
                triggerHaptic(6);
                onAddToQueue(track);
                onClose();
              }}
              className="w-full min-h-[48px] px-4 rounded-2xl flex items-center gap-3.5 text-sm font-medium text-[#FFFFFF] hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <ListPlus className="w-4 h-4 text-[#A1A1AA]" />
              <span>Tambahkan ke Antrean</span>
            </button>

            <button
              type="button"
              aria-label={`Tambahkan ${track.title} ke playlist`}
              onClick={() => setShowPlaylistPicker(true)}
              className="w-full min-h-[48px] px-4 rounded-2xl flex items-center justify-between text-sm font-medium text-[#FFFFFF] hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-3.5">
                <Plus className="w-4 h-4 text-[var(--takt-accent)]" />
                <span>Tambahkan ke Playlist</span>
              </span>
              <span className="rfx-numeric-mono text-xs text-[#A1A1AA]">
                {playlists.length}
              </span>
            </button>

            <button
              type="button"
              aria-label={`Unduh Kartu Rekomendasi Lagu ReFourX untuk ${track.title}`}
              onClick={() => void handleExportRecommendationCard()}
              className="w-full min-h-[48px] px-4 rounded-2xl flex items-center justify-between text-sm font-medium text-[#FFFFFF] hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-3.5">
                <ImageIcon className="w-4 h-4 text-[#C4F135]" />
                <span>Kartu Rekomendasi Lagu ReFourX</span>
              </span>
              <span className="text-[11px] text-white/45">PNG 4:5</span>
            </button>

            {onFindSimilar && (
              <button
                type="button"
                aria-label={`Cari lagu serupa dengan ${track.title}`}
                onClick={() => {
                  triggerHaptic(6);
                  onFindSimilar(track);
                  onClose();
                }}
                className="w-full min-h-[48px] px-4 rounded-2xl flex items-center gap-3.5 text-sm font-medium text-[#FFFFFF] hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-[var(--takt-accent)]" />
                <span>Cari Lagu Serupa (Psikologi Mood)</span>
              </button>
            )}

            {onShareTrackToStory && (
              <button
                type="button"
                aria-label={`Bagikan cuplikan ${track.title} ke Story`}
                onClick={() => {
                  triggerHaptic(8);
                  onShareTrackToStory(track);
                  onClose();
                }}
                className="w-full min-h-[48px] px-4 rounded-2xl flex items-center gap-3.5 text-sm font-semibold text-[#C4F135] hover:bg-[#C4F135]/10 transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-[#C4F135]" />
                <span>Bagikan ke Story (Cuplikan Lagu)</span>
              </button>
            )}

            {onShareTrack && (
              <button
                type="button"
                aria-label={`Bagikan lagu ${track.title}`}
                onClick={() => {
                  triggerHaptic(6);
                  onShareTrack(track);
                  onClose();
                }}
                className="w-full min-h-[48px] px-4 rounded-2xl flex items-center gap-3.5 text-sm font-medium text-[#FFFFFF] hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <Share2 className="w-4 h-4 text-[#A1A1AA]" />
                <span>Bagikan Lagu</span>
              </button>
            )}

            {isOfflineSaved ? (
              <div className="w-full min-h-[48px] px-4 rounded-2xl bg-[var(--takt-accent-soft)] flex items-center justify-between text-sm font-medium text-[var(--takt-accent)]">
                <span className="inline-flex items-center gap-3.5">
                  <Check className="w-4 h-4" />
                  <span>Tersimpan di Offline Deck</span>
                </span>
                <span className="rfx-numeric-mono text-[11px]">0 KB</span>
              </div>
            ) : downloadState?.status === 'downloading' ? (
              <div className="w-full min-h-[48px] px-4 rounded-2xl bg-white/[0.04] flex items-center justify-between text-sm font-medium text-[#FFFFFF]">
                <span className="inline-flex items-center gap-3.5">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--takt-accent)]" />
                  <span>Mengunduh Audio &amp; Lirik...</span>
                </span>
                <span className="rfx-numeric-mono text-xs text-[var(--takt-accent)]">
                  {downloadState.progress}%
                </span>
              </div>
            ) : (
              <button
                type="button"
                aria-label={`Simpan offline ${track.title}`}
                onClick={() => {
                  triggerHaptic(8);
                  onDownloadOffline(track);
                  onClose();
                }}
                className="w-full min-h-[48px] px-4 rounded-2xl flex items-center justify-between text-sm font-medium text-[#FFFFFF] hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-3.5">
                  <Download className="w-4 h-4 text-[var(--takt-accent)]" />
                  <span>Simpan Offline (Audio + Lirik)</span>
                </span>
                <span className="text-[11px] text-[#A1A1AA]">IndexedDB</span>
              </button>
            )}

            <button
              type="button"
              aria-label={`Blokir lagu ${track.title}`}
              onClick={() => {
                triggerHaptic(8);
                setShowBlockPicker(true);
              }}
              className="w-full min-h-[48px] px-4 rounded-2xl flex items-center justify-between text-sm font-medium text-rose-300 hover:bg-rose-500/[0.10] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-3.5">
                <Ban className="w-4 h-4 text-rose-400" />
                <span>Blokir Lagu</span>
              </span>
              <span className="text-[11px] text-rose-300/70">3 mode</span>
            </button>
          </div>
        ) : (
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#A1A1AA]">Pilih Playlist Tujuan</p>
              <button
                type="button"
                onClick={() => setShowPlaylistPicker(false)}
                className="min-h-[44px] px-2 text-xs text-[var(--takt-accent)] hover:underline cursor-pointer"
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
                    className="w-full min-h-[48px] px-3.5 rounded-2xl bg-[#141414] hover:bg-[#1D1D1D] border border-white/[0.06] disabled:opacity-50 flex items-center justify-between text-left transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#FFFFFF] truncate">{pl.name}</p>
                      <p className="rfx-numeric-mono text-[11px] text-[#A1A1AA]">
                        {pl.tracks.length} trek
                      </p>
                    </div>
                    {alreadyIn ? (
                      <span className="text-[11px] text-[var(--takt-accent)]">Sudah Ada</span>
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
                aria-label="Nama playlist baru"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                placeholder="Buat playlist baru..."
                maxLength={48}
                className="flex-1 min-h-[44px] px-4 rounded-full bg-[#141414] border border-white/[0.08] text-xs text-[#FFFFFF] placeholder:text-white/35 focus:outline-none focus:border-[var(--takt-accent)]"
              />
              <button
                type="submit"
                disabled={!newPlaylistName.trim()}
                className="min-h-[44px] px-4 rounded-full bg-[var(--takt-accent)] text-[#090909] text-xs font-semibold disabled:opacity-40 cursor-pointer whitespace-nowrap"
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
