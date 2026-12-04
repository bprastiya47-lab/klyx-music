import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Download,
  FileDown,
  FileUp,
  Heart,
  Link2,
  ListMusic,
  Loader2,
  Lock,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { generateSmartPlaylists } from '../services/metadataEnricher';
import { exportCsvPlaylist, exportM3uPlaylist } from '../services/security/mediaFileGuard';
import {
  isPlaylistPinLocked,
  lockPlaylistWithPin,
  removePlaylistPinLock,
  verifyPlaylistPin,
} from '../services/security/playlistVault';
import { loadWrappedEvents } from '../services/wrappedStore';
import type { CustomPlaylist, DownloadState, Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
import { formatDuration } from '../utils/dataTracker';
import { PlaylistCollage } from './PlaylistCollage';
import { TrackArtwork } from './TrackArtwork';

interface PlaylistsViewProps {
  playlists: CustomPlaylist[];
  selectedPlaylistId: string | null;
  onSelectPlaylist: (id: string | null) => void;
  extraDataSaver: boolean;
  currentTrack: Track | null;
  isPlaying: boolean;
  offlineIds: Set<string>;
  downloads: Record<string, DownloadState>;
  batchProgress: { playlistId: string; done: number; total: number } | null;
  onCreatePlaylist: (name: string, description: string) => void;
  onRenamePlaylist?: (playlistId: string, newName: string) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  onReorderPlaylistTrack?: (playlistId: string, fromIdx: number, toIdx: number) => void;
  onExportPlaylists?: () => void;
  onImportPlaylistsJson?: (rawJson: string) => void;
  onImportPublicUrl?: (url: string) => Promise<{ ok: boolean; message: string }>;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onTogglePlayPause: () => void;
  onDownloadTrack: (track: Track) => void;
  onBatchDownloadPlaylist: (playlist: CustomPlaylist) => void;
  onOpenContextMenu: (track: Track) => void;
  showCreateModal: boolean;
  onSetShowCreateModal: (open: boolean) => void;
}

export const PlaylistsView: React.FC<PlaylistsViewProps> = ({
  playlists,
  selectedPlaylistId,
  onSelectPlaylist,
  extraDataSaver,
  currentTrack,
  isPlaying,
  offlineIds,
  downloads,
  batchProgress,
  onCreatePlaylist,
  onRenamePlaylist,
  onDeletePlaylist,
  onRemoveTrackFromPlaylist,
  onReorderPlaylistTrack,
  onExportPlaylists,
  onImportPlaylistsJson,
  onImportPublicUrl,
  onPlayTrack,
  onTogglePlayPause,
  onDownloadTrack,
  onBatchDownloadPlaylist,
  onOpenContextMenu,
  showCreateModal,
  onSetShowCreateModal,
}) => {
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [showImportLinkModal, setShowImportLinkModal] = useState(false);
  const [importLinkUrl, setImportLinkUrl] = useState('');
  const [importLinkLoading, setImportLinkLoading] = useState(false);
  const [importLinkError, setImportLinkError] = useState<string | null>(null);
  const [pinModalPlaylistId, setPinModalPlaylistId] = useState<string | null>(null);
  const [pinModalMode, setPinModalMode] = useState<'lock' | 'unlock' | 'remove'>('lock');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [unlockedSessionIds, setUnlockedSessionIds] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedPlaylist = playlists.find((p) => p.id === selectedPlaylistId) || null;
  const allLibraryTracks = playlists.flatMap((p) => p.tracks);
  const smartPlaylists = generateSmartPlaylists(loadWrappedEvents(), allLibraryTracks);

  const triggerDownloadText = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinModalPlaylistId) return;
    setPinError(null);
    if (pinModalMode === 'lock') {
      const ok = await lockPlaylistWithPin(pinModalPlaylistId, pinInput);
      if (!ok) {
        setPinError('Masukkan 4 hingga 8 digit angka PIN.');
        return;
      }
      setUnlockedSessionIds((prev) => prev.filter((id) => id !== pinModalPlaylistId));
      setPinModalPlaylistId(null);
      setPinInput('');
    } else if (pinModalMode === 'unlock') {
      const ok = await verifyPlaylistPin(pinModalPlaylistId, pinInput);
      if (!ok) {
        setPinError('PIN salah. Silakan coba lagi.');
        return;
      }
      setUnlockedSessionIds((prev) => [...new Set([...prev, pinModalPlaylistId])]);
      setPinModalPlaylistId(null);
      setPinInput('');
    } else {
      const ok = await removePlaylistPinLock(pinModalPlaylistId, pinInput);
      if (!ok) {
        setPinError('PIN salah. Kunci tidak dapat dilepas.');
        return;
      }
      setPinModalPlaylistId(null);
      setPinInput('');
    }
  };

  const handleImportLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onImportPublicUrl || !importLinkUrl.trim() || importLinkLoading) return;
    setImportLinkLoading(true);
    setImportLinkError(null);
    try {
      const res = await onImportPublicUrl(importLinkUrl.trim());
      if (res.ok) {
        setImportLinkUrl('');
        setShowImportLinkModal(false);
      } else {
        setImportLinkError(res.message);
      }
    } catch (err) {
      setImportLinkError(
        err instanceof Error ? err.message : 'Gagal mengimpor tautan playlist publik.'
      );
    } finally {
      setImportLinkLoading(false);
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onCreatePlaylist(newName.trim(), newDesc.trim());
    setNewName('');
    setNewDesc('');
    onSetShowCreateModal(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onImportPlaylistsJson) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportPlaylistsJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6 pb-36 md:pb-24">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={handleFileChange}
      />

      {!selectedPlaylist ? (
        <>
          {/* Header */}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[var(--takt-accent)]">
                KOLEKSI PRIBADI
              </p>
              <h1 className="font-display text-[26px] md:text-[32px] font-bold tracking-[-0.025em] text-[#F5F7F5] leading-tight mt-0.5">
                Playlist Saya
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onImportPublicUrl && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    setImportLinkError(null);
                    setShowImportLinkModal(true);
                  }}
                  title="Impor Tautan YouTube / Spotify"
                  className="h-10 px-3.5 rounded-full bg-[#141B16] border border-[var(--takt-accent)]/35 hover:border-[var(--takt-accent)]/70 text-[12px] text-[var(--takt-accent)] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Impor Tautan</span>
                </button>
              )}
              {onImportPlaylistsJson && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Impor JSON Playlist"
                  className="h-10 px-3.5 rounded-full bg-[#141B16] border border-white/[0.08] hover:border-white/20 text-[12px] text-white/80 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">JSON</span>
                </button>
              )}
              {onExportPlaylists && (
                <button
                  type="button"
                  onClick={onExportPlaylists}
                  title="Ekspor JSON Playlist"
                  className="h-10 px-3.5 rounded-full bg-[#141B16] border border-white/[0.08] hover:border-white/20 text-[12px] text-white/80 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Ekspor</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onSetShowCreateModal(true);
                }}
                className="h-10 px-4 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] font-semibold text-[12.5px] inline-flex items-center gap-1.5 takt-lime-glow cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Playlist Baru</span>
              </button>
            </div>
          </div>

          {/* Playlist Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {playlists.map((pl) => {
              const totalDur = pl.tracks.reduce((acc, t) => acc + (t.duration || 0), 0);
              const offlineCount = pl.tracks.filter((t) => offlineIds.has(t.id)).length;
              return (
                <div
                  key={pl.id}
                  onClick={() => {
                    triggerHaptic(6);
                    onSelectPlaylist(pl.id);
                  }}
                  className="group rounded-[24px] bg-[#141B16] border border-white/[0.07] hover:border-[var(--takt-accent)]/35 p-4 flex items-center gap-4 transition-all cursor-pointer"
                >
                  <PlaylistCollage
                    playlistId={pl.id}
                    name={pl.name}
                    tracks={pl.tracks}
                    extraDataSaver={extraDataSaver}
                    offlineIds={offlineIds}
                    className="w-20 h-20 rounded-2xl shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {pl.isSystemLiked && (
                        <Heart className="w-4 h-4 text-[var(--takt-accent)] fill-current shrink-0" />
                      )}
                      <h3 className="font-display text-[17px] font-semibold text-[#F5F7F5] truncate group-hover:text-[var(--takt-accent)] transition-colors">
                        {pl.name}
                      </h3>
                    </div>
                    <p className="text-[12px] text-[#9EA89F] line-clamp-1 mt-0.5">
                      {pl.description || 'Koleksi kustom TAKT'}
                    </p>
                    <div className="mt-2 flex items-center gap-2 font-mono text-[10.5px] text-white/55">
                      <span>{pl.tracks.length} lagu</span>
                      <span>·</span>
                      <span>{formatDuration(totalDur)}</span>
                      {offlineCount > 0 && (
                        <>
                          <span>·</span>
                          <span className="text-[var(--takt-accent)]">{offlineCount} offline</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        /* Selected Playlist Detail */
        <div className="space-y-5">
          <button
            type="button"
            onClick={() => onSelectPlaylist(null)}
            className="h-9 px-3.5 rounded-full bg-[#141B16] border border-white/[0.08] text-[12.5px] text-white/80 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Semua Playlist</span>
          </button>

          {/* Hero Card */}
          <div className="rounded-[28px] bg-[#141B16] border border-white/[0.07] p-5 flex flex-col sm:flex-row sm:items-center gap-5">
            <PlaylistCollage
              playlistId={selectedPlaylist.id}
              name={selectedPlaylist.name}
              tracks={selectedPlaylist.tracks}
              extraDataSaver={extraDataSaver}
              offlineIds={offlineIds}
              className="w-28 h-28 sm:w-32 sm:h-32 rounded-[22px] shrink-0 mx-auto sm:mx-0"
            />
            <div className="min-w-0 flex-1 text-center sm:text-left">
              {renamingId === selectedPlaylist.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (renameValue.trim() && onRenamePlaylist) {
                      onRenamePlaylist(selectedPlaylist.id, renameValue.trim());
                    }
                    setRenamingId(null);
                  }}
                  className="flex items-center gap-2 justify-center sm:justify-start"
                >
                  <input
                    type="text"
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    autoFocus
                    className="h-10 px-3.5 rounded-full bg-[#0B0F0C] border border-[var(--takt-accent)]/50 text-[15px] text-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-10 px-4 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] text-[12px] font-semibold cursor-pointer"
                  >
                    Simpan
                  </button>
                </form>
              ) : (
                <div className="flex items-center justify-center sm:justify-start gap-2">
                  {selectedPlaylist.isSystemLiked && (
                    <Heart className="w-5 h-5 text-[var(--takt-accent)] fill-current shrink-0" />
                  )}
                  <h2 className="font-display text-[24px] font-bold text-[#F5F7F5] truncate">
                    {selectedPlaylist.name}
                  </h2>
                  {onRenamePlaylist && !selectedPlaylist.isSystemLiked && (
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingId(selectedPlaylist.id);
                        setRenameValue(selectedPlaylist.name);
                      }}
                      aria-label="Ubah nama playlist"
                      className="w-8 h-8 rounded-full bg-white/[0.05] hover:bg-white/[0.1] flex items-center justify-center text-white/60 hover:text-white cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              <p className="text-[13px] text-[#9EA89F] mt-1">
                {selectedPlaylist.description || 'Koleksi kustom TAKT'}
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <button
                  type="button"
                  disabled={selectedPlaylist.tracks.length === 0}
                  onClick={() => {
                    if (selectedPlaylist.tracks[0]) {
                      triggerHaptic(8);
                      onPlayTrack(selectedPlaylist.tracks[0], selectedPlaylist.tracks);
                    }
                  }}
                  className="h-11 px-5 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] font-semibold text-[13px] inline-flex items-center gap-2 disabled:opacity-40 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Putar Playlist</span>
                </button>

                <button
                  type="button"
                  disabled={
                    selectedPlaylist.tracks.length === 0 ||
                    batchProgress?.playlistId === selectedPlaylist.id
                  }
                  onClick={() => onBatchDownloadPlaylist(selectedPlaylist)}
                  className="h-11 px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-[#F5F7F5] text-[12.5px] font-medium inline-flex items-center gap-2 disabled:opacity-40 cursor-pointer"
                >
                  {batchProgress?.playlistId === selectedPlaylist.id ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-[var(--takt-accent)]" />
                      <span>
                        {batchProgress.done}/{batchProgress.total}
                      </span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4 text-[var(--takt-accent)]" />
                      <span>Simpan Semua Offline</span>
                    </>
                  )}
                </button>

                {playlists.length > 1 && !selectedPlaylist.isSystemLiked && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeletePlaylist(selectedPlaylist.id);
                      onSelectPlaylist(null);
                    }}
                    aria-label="Hapus playlist"
                    className="w-11 h-11 rounded-full bg-red-500/10 hover:bg-red-500/20 border border-red-400/25 text-red-300 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Track List */}
          {selectedPlaylist.tracks.length === 0 ? (
            <div className="rounded-[24px] bg-[#141B16] border border-white/[0.06] p-8 text-center space-y-2">
              <ListMusic className="w-8 h-8 text-white/30 mx-auto" />
              <p className="font-display text-[16px] font-semibold text-[#F5F7F5]">
                Playlist masih kosong
              </p>
              <p className="text-[12.5px] text-[#9EA89F]">
                Tambahkan lagu dari tombol titik tiga atau layar Sedang Diputar.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {selectedPlaylist.tracks.map((track, idx) => {
                const isActive = currentTrack?.id === track.id;
                const isSaved = offlineIds.has(track.id);
                const isDownloading = downloads[track.id]?.status === 'downloading';

                return (
                  <div
                    key={track.id}
                    onClick={() => {
                      triggerHaptic(6);
                      if (isActive) onTogglePlayPause();
                      else onPlayTrack(track, selectedPlaylist.tracks);
                    }}
                    className={`rounded-[20px] px-3 py-2.5 border flex items-center gap-3 transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[var(--takt-accent-soft)] border-[var(--takt-accent)]/35'
                        : 'bg-[#141B16] border-white/[0.06] hover:border-white/[0.14]'
                    }`}
                  >
                    <span className="font-mono text-[11px] text-white/40 w-5 text-center shrink-0">
                      {idx + 1}
                    </span>
                    <TrackArtwork
                      track={track}
                      extraDataSaver={extraDataSaver}
                      className="w-11 h-11 rounded-2xl shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-[13.5px] font-semibold truncate ${
                          isActive ? 'text-[var(--takt-accent)]' : 'text-[#F5F7F5]'
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="text-[12px] text-[#9EA89F] truncate">
                        {track.artist} · {formatDuration(track.duration)}
                      </p>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      {onReorderPlaylistTrack && (
                        <>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onReorderPlaylistTrack(selectedPlaylist.id, idx, idx - 1)}
                            aria-label="Naikkan urutan"
                            className="w-8 h-8 rounded-full text-white/45 hover:text-white disabled:opacity-20 flex items-center justify-center cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === selectedPlaylist.tracks.length - 1}
                            onClick={() => onReorderPlaylistTrack(selectedPlaylist.id, idx, idx + 1)}
                            aria-label="Turunkan urutan"
                            className="w-8 h-8 rounded-full text-white/45 hover:text-white disabled:opacity-20 flex items-center justify-center cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => onDownloadTrack(track)}
                        disabled={isSaved || isDownloading}
                        aria-label="Simpan offline"
                        className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${
                          isSaved ? 'text-[var(--takt-accent)]' : 'text-white/55 hover:text-white'
                        }`}
                      >
                        {isDownloading ? (
                          <Loader2 className="w-4 h-4 animate-spin text-[var(--takt-accent)]" />
                        ) : isSaved ? (
                          <Check className="w-4 h-4" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveTrackFromPlaylist(selectedPlaylist.id, track.id)}
                        aria-label="Hapus dari playlist"
                        className="w-9 h-9 rounded-full text-white/45 hover:text-red-300 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenContextMenu(track)}
                        aria-label="Opsi lagu"
                        className="w-9 h-9 rounded-full text-white/45 hover:text-white flex items-center justify-center cursor-pointer"
                      >
                        {isActive && isPlaying ? (
                          <Pause className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                        ) : (
                          <MoreHorizontal className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Selected Playlist Vault PIN Gate + M3U/CSV Export */}
          {selectedPlaylist && (
            <div className="pt-4 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    triggerDownloadText(
                      exportM3uPlaylist(selectedPlaylist.tracks),
                      `${selectedPlaylist.name.slice(0, 32)}.m3u8`,
                      'audio/x-mpegurl'
                    )
                  }
                  className="h-8 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs text-white/80 cursor-pointer"
                >
                  Ekspor M3U8
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerDownloadText(
                      exportCsvPlaylist(selectedPlaylist.tracks),
                      `${selectedPlaylist.name.slice(0, 32)}.csv`,
                      'text/csv'
                    )
                  }
                  className="h-8 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs text-white/80 cursor-pointer"
                >
                  Ekspor CSV
                </button>
              </div>
              {(() => {
                const locked = isPlaylistPinLocked(selectedPlaylist.id);
                const unlocked = unlockedSessionIds.includes(selectedPlaylist.id);
                return (
                  <button
                    type="button"
                    onClick={() => {
                      setPinModalPlaylistId(selectedPlaylist.id);
                      setPinModalMode(locked ? (unlocked ? 'remove' : 'unlock') : 'lock');
                      setPinInput('');
                      setPinError(null);
                    }}
                    className="h-8 px-3.5 rounded-full bg-white/[0.08] hover:bg-[#B8E04A] hover:text-[#0C100D] text-xs font-semibold text-[#EDEBE3] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    {locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                    <span>
                      {locked ? (unlocked ? 'Lepas Kunci PIN' : 'Buka Kunci PIN') : 'Kunci dengan PIN'}
                    </span>
                  </button>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* Smart Playlists Otomatis (Paling Sering Diputar, Tengah Malam, Baru Ditambahkan, Permata Terlupakan) */}
      {!selectedPlaylist && smartPlaylists.length > 0 && (
        <section className="space-y-3 pt-4 border-t border-white/[0.06]">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#B8E04A]" />
            <h2 className="font-display text-base font-bold text-[#EDEBE3]">
              Smart Playlists Otomatis
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {smartPlaylists.map((sp) => {
              const matchedTracks = sp.trackIds
                .map((id) => allLibraryTracks.find((t) => t.id === id))
                .filter((t): t is Track => Boolean(t));
              return (
                <button
                  key={sp.id}
                  type="button"
                  disabled={matchedTracks.length === 0}
                  onClick={() => {
                    if (matchedTracks.length > 0) onPlayTrack(matchedTracks[0], matchedTracks);
                  }}
                  className="rounded-2xl bg-[#141B16] hover:bg-[#1B251E] disabled:opacity-55 border border-white/[0.07] p-4 text-left space-y-1.5 transition-colors cursor-pointer"
                >
                  <p className="text-xs font-bold text-[#EDEBE3] truncate">{sp.name}</p>
                  <p className="text-[11px] text-white/55 line-clamp-2">{sp.subtitle}</p>
                  <p className="font-mono text-[10px] text-[#B8E04A] pt-1">
                    {sp.trackIds.length} lagu terdeteksi
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Playlist Vault PIN Modal (PBKDF2) */}
      {pinModalPlaylistId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Kunci PIN Playlist Vault"
          onClick={() => setPinModalPlaylistId(null)}
          className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => void handlePinSubmit(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-3xl bg-[#111713] border border-white/10 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#EDEBE3]">
                {pinModalMode === 'lock'
                  ? 'Kunci Playlist (PIN)'
                  : pinModalMode === 'unlock'
                    ? 'Buka Playlist Terkunci'
                    : 'Lepas Kunci PIN'}
              </h3>
              <button
                type="button"
                onClick={() => setPinModalPlaylistId(null)}
                className="w-8 h-8 rounded-full bg-white/[0.08] text-white/75 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="password"
              inputMode="numeric"
              pattern="\d{4,8}"
              maxLength={8}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
              placeholder="Masukkan 4–8 digit PIN..."
              className="w-full h-11 px-4 rounded-xl bg-[#0C100D] border border-white/10 text-center font-mono text-base tracking-[0.3em] text-[#EDEBE3] focus:outline-none focus:border-[#B8E04A]"
            />
            {pinError && <p className="text-xs text-rose-400 text-center">{pinError}</p>}
            <button
              type="submit"
              className="w-full h-10 rounded-full bg-[#B8E04A] text-[#0C100D] text-xs font-bold cursor-pointer"
            >
              Konfirmasi PIN
            </button>
          </form>
        </div>
      )}

      {/* Create Playlist Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-[72] flex items-end md:items-center justify-center md:p-6">
          <div
            onClick={() => onSetShowCreateModal(false)}
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
          />
          <form
            onSubmit={handleCreateSubmit}
            className="relative w-full md:max-w-[440px] rounded-t-[28px] md:rounded-[28px] bg-[#101612] border border-white/[0.10] p-6 space-y-4 shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-[20px] font-bold text-[#F5F7F5]">
                Buat Playlist Baru
              </h3>
              <button
                type="button"
                onClick={() => onSetShowCreateModal(false)}
                className="w-9 h-9 rounded-full bg-white/[0.06] flex items-center justify-center text-white/70 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <input
                type="text"
                required
                maxLength={64}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Nama playlist (mis. Malam Tenang)"
                className="w-full h-11 px-4 rounded-full bg-[#141B16] border border-white/[0.1] focus:border-[var(--takt-accent)]/60 focus:outline-none text-[14px] text-[#F5F7F5]"
              />
              <input
                type="text"
                maxLength={140}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Deskripsi singkat (opsional)"
                className="w-full h-11 px-4 rounded-full bg-[#141B16] border border-white/[0.1] focus:border-[var(--takt-accent)]/60 focus:outline-none text-[13.5px] text-[#F5F7F5]"
              />
            </div>
            <button
              type="submit"
              className="w-full h-12 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] font-semibold text-[14px] takt-lime-glow cursor-pointer"
            >
              Simpan Playlist
            </button>
          </form>
        </div>
      )}

      {/* Import Public YouTube / Spotify Playlist Modal (K8) */}
      {showImportLinkModal && (
        <div className="fixed inset-0 z-[72] flex items-end md:items-center justify-center md:p-6">
          <div
            onClick={() => !importLinkLoading && setShowImportLinkModal(false)}
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
          />
          <form
            onSubmit={handleImportLinkSubmit}
            className="relative w-full md:max-w-[460px] rounded-t-[28px] md:rounded-[28px] bg-[#101612] border border-white/[0.10] p-6 space-y-4 shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-[20px] font-bold text-[#F5F7F5]">
                  Impor Playlist Publik
                </h3>
                <p className="text-[12px] text-[#9EA89F] mt-0.5">
                  Tempel tautan playlist YouTube atau Spotify yang bersifat publik.
                </p>
              </div>
              <button
                type="button"
                disabled={importLinkLoading}
                onClick={() => setShowImportLinkModal(false)}
                className="w-9 h-9 rounded-full bg-white/[0.06] flex items-center justify-center text-white/70 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <input
                type="url"
                required
                value={importLinkUrl}
                onChange={(e) => setImportLinkUrl(e.target.value)}
                placeholder="https://www.youtube.com/playlist?list=... atau https://open.spotify.com/playlist/..."
                className="w-full h-11 px-4 rounded-full bg-[#141B16] border border-white/[0.1] focus:border-[var(--takt-accent)]/60 focus:outline-none text-[13.5px] text-[#F5F7F5]"
              />
              {importLinkError && (
                <p className="text-[12px] text-amber-300 px-1">{importLinkError}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={importLinkLoading || !importLinkUrl.trim()}
              className="w-full h-12 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] font-semibold text-[14px] takt-lime-glow disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {importLinkLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Memuat daftar lagu...</span>
                </>
              ) : (
                <>
                  <Link2 className="w-4 h-4" />
                  <span>Impor Sekarang</span>
                </>
              )}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
