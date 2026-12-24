import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Download,
  EyeOff,
  FileDown,
  FileUp,
  Heart,
  HelpCircle,
  ListMusic,
  Loader2,
  Lock,
  MoreHorizontal,
  Pause,
  Pencil,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { extractPrimaryArtistName, generateSmartPlaylists } from '../services/metadataEnricher';
import {
  canStartOfflineDownload,
  estimatePlaylistDownloadBytes,
  loadSmartOfflineSettings,
} from '../services/offlineCache';
import { exportCsvPlaylist, exportM3uPlaylist } from '../services/security/mediaFileGuard';
import {
  isPlaylistPinLocked,
  lockPlaylistWithPin,
  removePlaylistPinLock,
  verifyPlaylistPin,
} from '../services/security/playlistVault';
import { loadWrappedEvents } from '../services/wrappedStore';
import {
  applyResolvedCandidateToTrack,
  computePlaylistImportSummary,
  formatImportSummaryText,
  isTrackLazyPending,
} from '../services/importers/matcher';
import {
  LazyMatchScheduler,
  resolveSingleImportedTrack,
  type MatchJobProgress,
} from '../services/importers/matchScheduler';
import type { ParsedPlaylistBundle } from '../services/importers/types';
import { searchAllSources } from '../services/sources/registry';
import type { CustomPlaylist, DownloadState, Track, TrackImportReviewCandidate } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
import { formatDuration } from '../utils/dataTracker';
import {
  loadTasteExclusions,
  togglePlaylistTasteExclusion,
} from '../utils/homeCuration';
import { PlaylistCollage } from './PlaylistCollage';
import {
  ARTIST_DEPTH_EXIT_MS,
  DetailCurtainContainer,
  isReducedMotionPreferred,
  REDUCED_MOTION_CROSSFADE_MS,
} from './transitions/RefourxPageTransition';
import {
  PlaylistImportHubModal,
  type PublicLinkImportFeedback,
} from './PlaylistImportHubModal';
import { SmartDynamicPlaylistsSection } from './playlists/SmartDynamicPlaylistsSection';
import { TrackArtwork } from './TrackArtwork';
import { VirtualTrackList } from './VirtualTrackList';
import {
  MAX_LIBRARY_PINS,
  isLibraryItemPinned,
  loadLibraryPins,
  removeLibraryPin,
  toggleLibraryPin,
  type PinnedLibraryItem,
} from '../utils/libraryPinning';
import {
  formatTrashRemainingDays,
  loadTrashedPlaylists,
  permanentlyDeleteTrashedPlaylist,
  restorePlaylistFromTrash,
  type TrashedPlaylistEntry,
} from '../features/v9/core/ergonomicsEngine';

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
  onUpdatePlaylistTrack?: (playlistId: string, trackId: string, updated: Track) => void;
  onUpdatePlaylistMixTransition?: (
    playlistId: string,
    config: CustomPlaylist['mixTransition']
  ) => void;
  onExportPlaylists?: () => void;
  onImportPlaylistsJson?: (rawJson: string) => void;
  onImportBundles?: (bundles: ParsedPlaylistBundle[]) => void;
  onImportPublicUrl?: (url: string) => Promise<PublicLinkImportFeedback>;
  onResyncPlaylist?: (
    playlist: CustomPlaylist
  ) => Promise<{ ok: boolean; addedCount: number; message: string }>;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onTogglePlayPause: () => void;
  onDownloadTrack: (track: Track) => void;
  onBatchDownloadPlaylist: (playlist: CustomPlaylist) => void;
  onOpenContextMenu: (track: Track) => void;
  showCreateModal: boolean;
  onSetShowCreateModal: (open: boolean) => void;
  onRestoreTrashedPlaylist?: (playlist: CustomPlaylist) => void;
  onOpenArtist?: (artistName: string) => void;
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
  onUpdatePlaylistTrack,
  onUpdatePlaylistMixTransition,
  onExportPlaylists,
  onImportPlaylistsJson,
  onImportBundles,
  onImportPublicUrl,
  onResyncPlaylist,
  onPlayTrack,
  onTogglePlayPause,
  onDownloadTrack,
  onBatchDownloadPlaylist,
  onOpenContextMenu,
  showCreateModal,
  onSetShowCreateModal,
  onRestoreTrashedPlaylist,
  onOpenArtist,
}) => {
  const [trashedEntries, setTrashedEntries] = useState<TrashedPlaylistEntry[]>(() =>
    loadTrashedPlaylists()
  );
  useEffect(() => {
    setTrashedEntries(loadTrashedPlaylists());
  }, [playlists]);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [resyncingId, setResyncingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [showImportHub, setShowImportHub] = useState(false);
  const [pinModalPlaylistId, setPinModalPlaylistId] = useState<string | null>(null);
  const [pinModalMode, setPinModalMode] = useState<'lock' | 'unlock' | 'remove'>('lock');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [unlockedSessionIds, setUnlockedSessionIds] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Lazy Matching Scheduler & Review / Manual Search UI (I8–I11)
  const schedulerRef = useRef<LazyMatchScheduler | null>(null);
  const [matchJob, setMatchJob] = useState<MatchJobProgress | null>(null);
  const [resolvingTrackId, setResolvingTrackId] = useState<string | null>(null);
  const [reviewTrack, setReviewTrack] = useState<Track | null>(null);
  const [manualSearchTrack, setManualSearchTrack] = useState<Track | null>(null);
  const [manualQuery, setManualQuery] = useState('');
  const [manualResults, setManualResults] = useState<Track[]>([]);
  const [manualLoading, setManualLoading] = useState(false);
  const [excludedPlaylistIds, setExcludedPlaylistIds] = useState<string[]>(
    () => loadTasteExclusions().excludedPlaylistIds
  );
  const [downloadGuardMsg, setDownloadGuardMsg] = useState<string | null>(null);
  const [pinnedItems, setPinnedItems] = useState<PinnedLibraryItem[]>(() => loadLibraryPins());
  const [pinNotice, setPinNotice] = useState<string | null>(null);

  const handleTogglePinPlaylist = (pl: CustomPlaylist) => {
    triggerHaptic(6);
    const res = toggleLibraryPin({
      id: pl.id,
      kind: 'playlist',
      title: pl.name,
      subtitle: `${pl.tracks.length} lagu`,
      artworkUrl: pl.tracks[0]?.artworkUrl,
    });
    setPinnedItems(res.items);
    if (res.limitReached) {
      setPinNotice(`Maksimal ${MAX_LIBRARY_PINS} item disematkan. Lepas satu pin terlebih dahulu.`);
      window.setTimeout(() => setPinNotice(null), 3200);
    } else {
      setPinNotice(res.pinned ? `"${pl.name}" disematkan ke atas Pustaka.` : `Pin "${pl.name}" dilepas.`);
      window.setTimeout(() => setPinNotice(null), 2200);
    }
  };

  const selectedPlaylist = playlists.find((p) => p.id === selectedPlaylistId) || null;
  const [detailExiting, setDetailExiting] = useState(false);
  const detailExitTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setDetailExiting(false);
    return () => {
      if (detailExitTimerRef.current !== null) {
        window.clearTimeout(detailExitTimerRef.current);
        detailExitTimerRef.current = null;
      }
    };
  }, [selectedPlaylistId]);

  const handleBackFromPlaylistDetail = () => {
    if (detailExiting) return;
    setDetailExiting(true);
    const ms = isReducedMotionPreferred() ? REDUCED_MOTION_CROSSFADE_MS : ARTIST_DEPTH_EXIT_MS;
    detailExitTimerRef.current = window.setTimeout(() => {
      detailExitTimerRef.current = null;
      setDetailExiting(false);
      onSelectPlaylist(null);
    }, ms);
  };
  const allLibraryTracks = playlists.flatMap((p) => p.tracks);
  const smartPlaylists = generateSmartPlaylists(loadWrappedEvents(), allLibraryTracks);

  useEffect(() => {
    return () => {
      schedulerRef.current?.cancel();
    };
  }, []);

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

  const handleStartBatchMatch = (pl: CustomPlaylist) => {
    triggerHaptic(8);
    schedulerRef.current?.cancel();
    const scheduler = new LazyMatchScheduler({
      playlistId: pl.id,
      tracks: pl.tracks,
      onTrackResolved: (trackId, updated) => {
        onUpdatePlaylistTrack?.(pl.id, trackId, updated);
      },
      onProgress: (prog) => {
        setMatchJob(prog);
      },
    });
    schedulerRef.current = scheduler;
    void scheduler.start();
  };

  const handlePlayMaybeLazyTrack = async (track: Track, pl: CustomPlaylist) => {
    if (!isTrackLazyPending(track)) {
      onPlayTrack(track, pl.tracks);
      return;
    }
    if (track.importMeta?.status === 'review' && track.importMeta.reviewCandidates?.length) {
      setReviewTrack(track);
      return;
    }
    if (resolvingTrackId) return;
    setResolvingTrackId(track.id);
    try {
      const { updatedTrack } = await resolveSingleImportedTrack(track);
      onUpdatePlaylistTrack?.(pl.id, track.id, updatedTrack);
      if (updatedTrack.importMeta?.status === 'ready') {
        const nextList = pl.tracks.map((t) => (t.id === track.id ? updatedTrack : t));
        onPlayTrack(updatedTrack, nextList);
      } else if (updatedTrack.importMeta?.status === 'review') {
        setReviewTrack(updatedTrack);
      } else {
        setManualSearchTrack(updatedTrack);
        setManualQuery(`${updatedTrack.title} ${updatedTrack.artist}`.trim());
        setManualResults([]);
      }
    } finally {
      setResolvingTrackId(null);
    }
  };

  const handlePickReviewCandidate = (
    plId: string,
    target: Track,
    candidate: TrackImportReviewCandidate | Track
  ) => {
    const score = 'score' in candidate ? candidate.score : 1;
    const upgraded = applyResolvedCandidateToTrack(target, candidate, score, 'manual');
    onUpdatePlaylistTrack?.(plId, target.id, upgraded);
    setReviewTrack(null);
    setManualSearchTrack(null);
    if (selectedPlaylist) {
      const nextList = selectedPlaylist.tracks.map((t) => (t.id === target.id ? upgraded : t));
      onPlayTrack(upgraded, nextList);
    }
  };

  const handleRunManualSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualQuery.trim() || manualLoading) return;
    setManualLoading(true);
    try {
      const res = await searchAllSources(manualQuery.trim(), {
        limit: 8,
        expandUnofficial: false,
      });
      setManualResults(res.tracks);
    } finally {
      setManualLoading(false);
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
    <div className="w-full min-w-0 space-y-6 pb-12 lg:pb-10">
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
              <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#C4F135]">
                KOLEKSI PRIBADI
              </p>
              <h1 className="font-display text-[26px] md:text-[32px] font-bold tracking-[-0.025em] text-[#F4F7F4] leading-tight mt-0.5">
                Playlist Saya
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  setShowImportHub(true);
                }}
                title="Hub Impor Playlist (CSV, JSON, M3U, Teks, Tautan, Spotify)"
                className="h-10 px-3.5 rounded-full bg-[#121713] hover:bg-[#171D19] border border-[#C4F135]/45 text-[12px] text-[#C4F135] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>ReFourX Hub · Impor</span>
              </button>
              {onImportPlaylistsJson && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Impor Cadangan JSON ReFourX"
                  className="h-10 px-3.5 rounded-full bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] text-[12px] text-[#F4F7F4] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <FileUp className="w-3.5 h-3.5 text-[#8E9690]" />
                  <span className="hidden sm:inline">Cadangan JSON</span>
                </button>
              )}
              {onExportPlaylists && (
                <button
                  type="button"
                  onClick={onExportPlaylists}
                  title="Ekspor JSON Playlist"
                  className="h-10 px-3.5 rounded-full bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] text-[12px] text-[#F4F7F4] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <FileDown className="w-3.5 h-3.5 text-[#8E9690]" />
                  <span className="hidden sm:inline">Ekspor</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onSetShowCreateModal(true);
                }}
                className="h-10 px-4 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] font-bold text-[12.5px] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Playlist Baru</span>
              </button>
            </div>
          </div>

          {/* Sprint 6B: Library Pinning (Max 6 Pinned Albums / Playlists / Artists) */}
          {pinNotice && (
            <p
              role="status"
              className="rounded-xl bg-[#121713] border border-[#C4F135]/35 px-3.5 py-2 text-[12px] text-[#F4F7F4]"
            >
              {pinNotice}
            </p>
          )}
          {pinnedItems.length > 0 && (
            <section aria-label="Item disematkan di pustaka" className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5">
                  <Pin className="w-3.5 h-3.5 text-[#C4F135]" />
                  <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8E9690] tabular-nums">
                    Disematkan ({pinnedItems.length}/{MAX_LIBRARY_PINS})
                  </h3>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {pinnedItems.map((pin) => {
                  const linkedPlaylist =
                    pin.kind === 'playlist' ? playlists.find((p) => p.id === pin.id) : null;
                  return (
                    <div
                      key={`${pin.kind}:${pin.id}`}
                      onClick={() => {
                        triggerHaptic(6);
                        if (linkedPlaylist) {
                          onSelectPlaylist(linkedPlaylist.id);
                        }
                      }}
                      className={`rounded-2xl bg-[#121713] border border-white/[0.08] px-3.5 py-2.5 flex items-center gap-3 transition-colors ${
                        linkedPlaylist ? 'hover:bg-[#171D19] hover:border-[#C4F135]/45 cursor-pointer' : ''
                      }`}
                    >
                      <div className="w-10 h-10 rounded-xl bg-[#0B0F0C] border border-white/[0.08] flex items-center justify-center shrink-0 overflow-hidden">
                        {pin.artworkUrl ? (
                          <img
                            src={pin.artworkUrl}
                            alt={pin.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover aspect-square"
                          />
                        ) : (
                          <Pin className="w-4 h-4 text-[#C4F135]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-semibold text-[#F4F7F4] truncate">{pin.title}</p>
                        <p className="text-[11px] font-mono tabular-nums text-[#8E9690] truncate">
                          {pin.kind === 'playlist'
                            ? linkedPlaylist
                              ? `Playlist · ${linkedPlaylist.tracks.length} lagu`
                              : pin.subtitle || 'Playlist'
                            : pin.kind === 'artist'
                              ? `Artis · ${pin.subtitle || 'Disematkan'}`
                              : `Album · ${pin.subtitle || 'Disematkan'}`}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Lepas pin ${pin.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerHaptic(5);
                          setPinnedItems(removeLibraryPin(pin.kind, pin.id));
                        }}
                        className="w-9 h-9 rounded-full text-[#636C66] hover:text-[#F4F7F4] hover:bg-white/[0.06] flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Playlist Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {playlists.map((pl) => {
              const totalDur = pl.tracks.reduce((acc, t) => acc + (t.duration || 0), 0);
              const offlineCount = pl.tracks.filter((t) => offlineIds.has(t.id)).length;
              const pinned = isLibraryItemPinned('playlist', pl.id, pinnedItems);
              return (
                <div
                  key={pl.id}
                  onClick={() => {
                    triggerHaptic(6);
                    onSelectPlaylist(pl.id);
                  }}
                  className="group relative rounded-2xl bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] hover:border-[#C4F135]/40 p-4 flex items-center gap-4 transition-colors cursor-pointer"
                >
                  <PlaylistCollage
                    playlistId={pl.id}
                    name={pl.name}
                    tracks={pl.tracks}
                    extraDataSaver={extraDataSaver}
                    offlineIds={offlineIds}
                    className="w-20 h-20 rounded-xl shrink-0"
                  />
                  <div className="min-w-0 flex-1 pr-7">
                    <div className="flex items-center gap-1.5">
                      {pl.isSystemLiked && (
                        <Heart className="w-4 h-4 text-[#C4F135] fill-current shrink-0" />
                      )}
                      <h3 className="font-display text-[17px] font-semibold text-[#F4F7F4] truncate group-hover:text-[#C4F135] transition-colors">
                        {pl.name}
                      </h3>
                    </div>
                    <p className="text-[12px] text-[#8E9690] line-clamp-1 mt-0.5">
                      {pl.description || 'Koleksi kustom ReFourX'}
                    </p>
                    <div className="mt-2 flex items-center gap-2 font-mono tabular-nums text-[10.5px] text-[#636C66]">
                      <span>{pl.tracks.length} lagu</span>
                      <span>·</span>
                      <span>{formatDuration(totalDur)}</span>
                      {offlineCount > 0 && (
                        <>
                          <span>·</span>
                          <span className="text-[#C4F135]">{offlineCount} offline</span>
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={pinned ? `Lepas pin ${pl.name}` : `Sematkan ${pl.name} ke atas pustaka`}
                    aria-pressed={pinned}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleTogglePinPlaylist(pl);
                    }}
                    className={`absolute top-3 right-3 w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      pinned
                        ? 'text-[#C4F135] bg-[#C4F135]/12'
                        : 'text-[#636C66] hover:text-[#F4F7F4] hover:bg-white/[0.06]'
                    }`}
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Sprint 5B: Smart Dynamic Playlists (4 Presets + Custom Rule Builder) */}
          <SmartDynamicPlaylistsSection
            playlists={playlists}
            offlineIds={offlineIds}
            onPlayTrack={onPlayTrack}
          />

          {/* Feature 9: 7-Day Playlist Trash Bin */}
          {trashedEntries.length > 0 && (
            <div className="mt-6 rounded-[24px] bg-[#111513] border border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Trash2 className="w-4 h-4 text-white/60" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-white/85">
                    Tempat Sampah Playlist · Simpan 7 Hari ({trashedEntries.length})
                  </h4>
                </div>
              </div>
              <div className="space-y-2">
                {trashedEntries.map((item) => (
                  <div
                    key={item.playlist.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#0B0F0C] border border-white/[0.07] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {item.playlist.name} ({item.playlist.tracks.length} lagu)
                      </p>
                      <p className="text-[10.5px] font-mono text-white/50">
                        {formatTrashRemainingDays(item.expiresAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          const res = restorePlaylistFromTrash(item.playlist.id);
                          setTrashedEntries(res.remaining);
                          if (res.restored) onRestoreTrashedPlaylist?.(res.restored);
                        }}
                        className="h-7 px-3 rounded-lg bg-[var(--takt-accent)] text-[#0B0F0C] text-[11px] font-bold cursor-pointer"
                      >
                        Pulihkan
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          setTrashedEntries(permanentlyDeleteTrashedPlaylist(item.playlist.id));
                        }}
                        className="h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-red-500/20 text-[11px] text-white/65 hover:text-red-200 cursor-pointer"
                      >
                        Hapus Permanen
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        /* Selected Playlist Detail */
        <DetailCurtainContainer exiting={detailExiting} className="space-y-5">
          <button
            type="button"
            onClick={handleBackFromPlaylistDetail}
            className="h-9 px-3.5 rounded-full bg-[#121713] border border-white/[0.08] text-[12.5px] text-white/80 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Semua Playlist</span>
          </button>

          {/* Hero Card */}
          <div className="rfx-artist-curtain-hero rounded-[28px] bg-[#121713] border border-white/[0.07] p-5 flex flex-col sm:flex-row sm:items-center gap-5">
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
                  <h2 className="font-display text-[24px] font-bold text-[#FFFFFF] truncate">
                    {selectedPlaylist.name}
                  </h2>
                  <button
                    type="button"
                    onClick={() => handleTogglePinPlaylist(selectedPlaylist)}
                    aria-label={
                      isLibraryItemPinned('playlist', selectedPlaylist.id, pinnedItems)
                        ? 'Lepas pin playlist'
                        : 'Sematkan playlist ke pustaka'
                    }
                    aria-pressed={isLibraryItemPinned('playlist', selectedPlaylist.id, pinnedItems)}
                    className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      isLibraryItemPinned('playlist', selectedPlaylist.id, pinnedItems)
                        ? 'bg-[var(--takt-accent)]/15 text-[var(--takt-accent)]'
                        : 'bg-white/[0.05] hover:bg-white/[0.1] text-white/60 hover:text-white'
                    }`}
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>
                  {onRenamePlaylist && !selectedPlaylist.isSystemLiked && (
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingId(selectedPlaylist.id);
                        setRenameValue(selectedPlaylist.name);
                      }}
                      aria-label="Ubah nama playlist"
                      className="w-9 h-9 rounded-full bg-white/[0.05] hover:bg-white/[0.1] flex items-center justify-center text-white/60 hover:text-white cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              <p className="text-[13px] text-[#8E9690] mt-1">
                {selectedPlaylist.description || 'Koleksi kustom ReFourX'}
              </p>

              {selectedPlaylist.importOrigin && (
                <p className="text-[11px] font-mono text-[#C4F135]/90 mt-1">
                  {selectedPlaylist.importOrigin}
                  {selectedPlaylist.lastSyncedAt
                    ? ` · Sinkron terakhir ${new Date(selectedPlaylist.lastSyncedAt).toLocaleString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`
                    : ''}
                </p>
              )}

              {selectedPlaylist.importNote && (
                <p className="text-[11.5px] text-amber-200/85 mt-1">
                  {selectedPlaylist.importNote}
                </p>
              )}

              {(() => {
                const summary = computePlaylistImportSummary(selectedPlaylist.tracks);
                const hasLazy =
                  Boolean(selectedPlaylist.importOrigin) ||
                  summary.pending > 0 ||
                  summary.review > 0 ||
                  summary.unmatched > 0;
                const activeJob =
                  matchJob && matchJob.playlistId === selectedPlaylist.id ? matchJob : null;
                return hasLazy ? (
                  <div className="mt-3 rounded-2xl bg-black/30 border border-white/[0.08] p-3 space-y-2 text-left">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-white/80">
                        {formatImportSummaryText(summary)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {(!activeJob ||
                          activeJob.status === 'idle' ||
                          activeJob.status === 'completed' ||
                          activeJob.status === 'cancelled') &&
                          summary.pending + summary.unmatched > 0 && (
                            <button
                              type="button"
                              onClick={() => handleStartBatchMatch(selectedPlaylist)}
                              className="h-8 px-3 rounded-full bg-[#C4F135] text-[#0B0F0C] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Sparkles className="w-3 h-3" />
                              <span>Siapkan semua</span>
                            </button>
                          )}
                        {activeJob?.status === 'running' && (
                          <>
                            <button
                              type="button"
                              onClick={() => schedulerRef.current?.pause()}
                              className="h-8 px-3 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Pause className="w-3 h-3" />
                              <span>Jeda</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => schedulerRef.current?.cancel()}
                              className="h-8 px-3 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-[11px] font-semibold text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Square className="w-3 h-3" />
                              <span>Batal</span>
                            </button>
                          </>
                        )}
                        {activeJob?.status === 'paused' && (
                          <>
                            <button
                              type="button"
                              onClick={() => schedulerRef.current?.resume()}
                              className="h-8 px-3 rounded-full bg-[#C4F135] text-[#0B0F0C] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>Lanjutkan</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => schedulerRef.current?.cancel()}
                              className="h-8 px-3 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-[11px] font-semibold text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Square className="w-3 h-3" />
                              <span>Batal</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    {activeJob &&
                      (activeJob.status === 'running' || activeJob.status === 'paused') && (
                        <div className="space-y-1">
                          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#C4F135] transition-all"
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.round(
                                    (activeJob.processed / Math.max(1, activeJob.total)) * 100
                                  )
                                )}%`,
                              }}
                            />
                          </div>
                          <p className="text-[10.5px] text-white/55">
                            {activeJob.status === 'paused' ? 'Dijeda · ' : 'Mencocokkan · '}
                            {activeJob.processed}/{activeJob.total} lagu
                            {activeJob.serverQuotaPaused
                              ? ' · Kuota server penuh, melanjutkan sumber klien saja.'
                              : ''}
                          </p>
                        </div>
                      )}
                  </div>
                ) : null;
              })()}

              <div className="mt-4 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                {selectedPlaylist.sourceUrl && onResyncPlaylist && (
                  <button
                    type="button"
                    disabled={resyncingId === selectedPlaylist.id}
                    onClick={() => {
                      triggerHaptic(8);
                      setResyncingId(selectedPlaylist.id);
                      void onResyncPlaylist(selectedPlaylist).finally(() => {
                        setResyncingId((cur) => (cur === selectedPlaylist.id ? null : cur));
                      });
                    }}
                    className="h-11 px-4 rounded-full bg-[#C4F135]/15 hover:bg-[#C4F135]/25 border border-[#C4F135]/40 text-[#C4F135] font-semibold text-[12.5px] inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-4 h-4 ${resyncingId === selectedPlaylist.id ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {resyncingId === selectedPlaylist.id ? 'Menyinkronkan...' : 'Sinkronkan Ulang'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={selectedPlaylist.tracks.length === 0}
                  onClick={() => {
                    if (selectedPlaylist.tracks[0]) {
                      triggerHaptic(8);
                      void handlePlayMaybeLazyTrack(selectedPlaylist.tracks[0], selectedPlaylist);
                    }
                  }}
                  className="h-11 px-5 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] font-semibold text-[13px] inline-flex items-center gap-2 disabled:opacity-40 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Putar Playlist</span>
                </button>

                {(() => {
                  const est = estimatePlaylistDownloadBytes(
                    selectedPlaylist.tracks,
                    'auto',
                    offlineIds
                  );
                  const isExcludedFromTaste = excludedPlaylistIds.includes(selectedPlaylist.id);
                  return (
                    <>
                      <button
                        type="button"
                        disabled={
                          selectedPlaylist.tracks.length === 0 ||
                          batchProgress?.playlistId === selectedPlaylist.id
                        }
                        onClick={() => {
                          const guard = canStartOfflineDownload(loadSmartOfflineSettings());
                          if (!guard.allowed) {
                            setDownloadGuardMsg(guard.reason || 'Unduhan dibatasi oleh setelan Wi-Fi.');
                            return;
                          }
                          setDownloadGuardMsg(null);
                          onBatchDownloadPlaylist(selectedPlaylist);
                        }}
                        className="h-11 px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-[#FFFFFF] text-[12.5px] font-medium inline-flex items-center gap-2 disabled:opacity-40 cursor-pointer"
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
                            <span>
                              {est.pendingCount > 0
                                ? `Unduh Seluruh Playlist (~${est.estimatedMb} MB)`
                                : 'Semua Sudah Offline'}
                            </span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          const res = togglePlaylistTasteExclusion(selectedPlaylist.id);
                          setExcludedPlaylistIds(res.state.excludedPlaylistIds);
                        }}
                        title="Kecualikan playlist ini agar tidak memengaruhi rekomendasi profil selera"
                        className={`h-11 px-3.5 rounded-full border text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          isExcludedFromTaste
                            ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                            : 'bg-white/[0.05] hover:bg-white/[0.09] border-white/[0.1] text-white/75'
                        }`}
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>
                          {isExcludedFromTaste
                            ? 'Dikecualikan dari Profil Selera'
                            : 'Kecualikan dari Profil Selera'}
                        </span>
                      </button>
                    </>
                  );
                })()}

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
              {downloadGuardMsg && (
                <p className="mt-2 text-[11.5px] text-amber-200">{downloadGuardMsg}</p>
              )}

              {onUpdatePlaylistMixTransition && (
                <div className="mt-3 pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-white/60">Transisi Mix:</span>
                  {(
                    [
                      ['crossfade', 'Crossfade'],
                      ['fade', 'Fade-In/Out'],
                      ['instant-cut', 'Potong Instan'],
                    ] as const
                  ).map(([mode, label]) => {
                    const currentMode = selectedPlaylist.mixTransition?.mode ?? 'crossfade';
                    const active = Boolean(selectedPlaylist.mixTransition) && currentMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          triggerHaptic(5);
                          onUpdatePlaylistMixTransition(selectedPlaylist.id, {
                            mode,
                            durationSec:
                              mode === 'instant-cut'
                                ? 0
                                : selectedPlaylist.mixTransition?.durationSec || 4,
                            autoMixTempoMatch: mode === 'crossfade',
                          });
                        }}
                        className={`h-7 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                          active
                            ? 'bg-[var(--takt-accent)] text-[#0B0F0C] font-bold'
                            : 'bg-white/[0.06] text-white/70 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                  {selectedPlaylist.mixTransition &&
                    selectedPlaylist.mixTransition.mode !== 'instant-cut' && (
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-white/70 ml-1">
                        <input
                          type="range"
                          min={1}
                          max={12}
                          step={1}
                          value={selectedPlaylist.mixTransition.durationSec}
                          onChange={(e) =>
                            onUpdatePlaylistMixTransition(selectedPlaylist.id, {
                              ...selectedPlaylist.mixTransition!,
                              durationSec: Number(e.target.value),
                            })
                          }
                          aria-label="Durasi transisi playlist"
                          className="w-20 takt-range"
                        />
                        <span className="font-mono tabular-nums text-white">
                          {selectedPlaylist.mixTransition.durationSec}s
                        </span>
                      </label>
                    )}
                </div>
              )}
            </div>
          </div>

          {/* Track List */}
          {selectedPlaylist.tracks.length === 0 ? (
            <div className="rounded-[24px] bg-[#121713] border border-white/[0.06] p-8 text-center space-y-2">
              <ListMusic className="w-8 h-8 text-white/30 mx-auto" />
              <p className="font-display text-[16px] font-semibold text-[#FFFFFF]">
                Playlist masih kosong
              </p>
              <p className="text-[12.5px] text-[#8E9690]">
                Tambahkan lagu dari tombol titik tiga atau layar Sedang Diputar.
              </p>
            </div>
          ) : (
            <VirtualTrackList
              items={selectedPlaylist.tracks}
              itemHeight={68}
              gap={8}
              overscan={6}
              ariaLabel={`Daftar lagu ${selectedPlaylist.name}`}
              getKey={(track, idx) => `${track.id}-${idx}`}
              renderItem={(track, idx) => {
                const isActive = currentTrack?.id === track.id;
                const isSaved = offlineIds.has(track.id);
                const isDownloading = downloads[track.id]?.status === 'downloading';
                const importStatus = track.importMeta?.status;
                const isResolvingThis = resolvingTrackId === track.id;

                return (
                  <div
                    onClick={() => {
                      triggerHaptic(6);
                      if (isActive) onTogglePlayPause();
                      else void handlePlayMaybeLazyTrack(track, selectedPlaylist);
                    }}
                    className={`h-[68px] rounded-[20px] px-3 border flex items-center gap-3 transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[var(--takt-accent-soft)] border-[var(--takt-accent)]/35'
                        : 'bg-[#121713] border-white/[0.06] hover:border-white/[0.14]'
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
                          isActive ? 'text-[var(--takt-accent)]' : 'text-[#FFFFFF]'
                        }`}
                      >
                        {track.title}
                      </p>
                      <div className="flex items-center gap-1 text-[12px] text-[#8E9690] min-w-0">
                        {onOpenArtist ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerHaptic(6);
                              onOpenArtist(extractPrimaryArtistName(track.artist));
                            }}
                            title={`Buka profil artis ${extractPrimaryArtistName(track.artist)}`}
                            className="hover:text-[#C4F135] hover:underline truncate text-left cursor-pointer transition-colors"
                          >
                            {track.artist}
                          </button>
                        ) : (
                          <span className="truncate">{track.artist}</span>
                        )}
                        <span className="shrink-0">
                          {track.duration > 0 ? ` · ${formatDuration(track.duration)}` : ''}
                          {isResolvingThis
                            ? ' · Mencocokkan sumber...'
                            : importStatus === 'pending'
                              ? ' · Ketuk untuk cocokan'
                              : importStatus === 'review'
                                ? ' · Perlu tinjau'
                                : importStatus === 'unmatched'
                                  ? ' · Tidak ditemukan'
                                  : ''}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      {importStatus === 'review' && (
                        <button
                          type="button"
                          onClick={() => setReviewTrack(track)}
                          className="h-8 px-2.5 rounded-full bg-amber-400/15 border border-amber-300/35 text-[11px] font-semibold text-amber-200 inline-flex items-center gap-1 cursor-pointer mr-1"
                        >
                          <HelpCircle className="w-3.5 h-3.5" />
                          <span>Tinjau</span>
                        </button>
                      )}
                      {importStatus === 'unmatched' && (
                        <button
                          type="button"
                          onClick={() => {
                            setManualSearchTrack(track);
                            setManualQuery(`${track.title} ${track.artist}`.trim());
                            setManualResults([]);
                          }}
                          className="h-8 px-2.5 rounded-full bg-rose-500/15 border border-rose-400/35 text-[11px] font-semibold text-rose-200 inline-flex items-center gap-1 cursor-pointer mr-1"
                        >
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>Cari Manual</span>
                        </button>
                      )}
                      {isResolvingThis && (
                        <Loader2 className="w-4 h-4 animate-spin text-[#C4F135] mr-1" />
                      )}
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
              }}
            />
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
                    className="h-8 px-3.5 rounded-full bg-white/[0.08] hover:bg-[#FFFFFF] hover:text-[#0B0F0C] text-xs font-semibold text-[#FFFFFF] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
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
        </DetailCurtainContainer>
      )}

      {/* Smart Playlists Otomatis (Paling Sering Diputar, Tengah Malam, Baru Ditambahkan, Permata Terlupakan) */}
      {!selectedPlaylist && smartPlaylists.length > 0 && (
        <section className="space-y-3 pt-4 border-t border-white/[0.06]">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#FFFFFF]" />
            <h2 className="font-display text-base font-bold text-[#FFFFFF]">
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
                  className="rounded-2xl bg-[#121713] hover:bg-[#1D1D1D] disabled:opacity-55 border border-white/[0.07] p-4 text-left space-y-1.5 transition-colors cursor-pointer"
                >
                  <p className="text-xs font-bold text-[#FFFFFF] truncate">{sp.name}</p>
                  <p className="text-[11px] text-white/55 line-clamp-2">{sp.subtitle}</p>
                  <p className="font-mono text-[10px] text-[#FFFFFF] pt-1">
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
            className="w-full max-w-xs rounded-3xl bg-[#121713] border border-white/10 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#FFFFFF]">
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
              className="w-full h-11 px-4 rounded-xl bg-[#0B0F0C] border border-white/10 text-center font-mono text-base tracking-[0.3em] text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
            />
            {pinError && <p className="text-xs text-rose-400 text-center">{pinError}</p>}
            <button
              type="submit"
              className="w-full h-10 rounded-full bg-[#FFFFFF] text-[#0B0F0C] text-xs font-bold cursor-pointer"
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
            className="relative w-full md:max-w-[440px] rounded-t-[28px] md:rounded-[28px] bg-[#121713] border border-white/[0.10] p-6 space-y-4 shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-[20px] font-bold text-[#FFFFFF]">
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
                className="w-full h-11 px-4 rounded-full bg-[#121713] border border-white/[0.1] focus:border-[var(--takt-accent)]/60 focus:outline-none text-[14px] text-[#FFFFFF]"
              />
              <input
                type="text"
                maxLength={140}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Deskripsi singkat (opsional)"
                className="w-full h-11 px-4 rounded-full bg-[#121713] border border-white/[0.1] focus:border-[var(--takt-accent)]/60 focus:outline-none text-[13.5px] text-[#FFFFFF]"
              />
            </div>
            <button
              type="submit"
              className="w-full h-12 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] font-semibold text-[14px]  cursor-pointer"
            >
              Simpan Playlist
            </button>
          </form>
        </div>
      )}

      {/* 4-Card Playlist Import Hub (I1, I6, I7, I12, I18–I20) */}
      <PlaylistImportHubModal
        open={showImportHub}
        onClose={() => setShowImportHub(false)}
        onImportBundles={(bundles) => onImportBundles?.(bundles)}
        onImportPublicUrl={onImportPublicUrl}
      />

      {/* Review Modal: "Apakah ini lagunya?" for 0.60–0.85 confidence matches (I9) */}
      {reviewTrack && selectedPlaylist && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tinjau kecocokan lagu"
          onClick={() => setReviewTrack(null)}
          className="fixed inset-0 z-[84] bg-black/75 backdrop-blur-md flex items-end md:items-center justify-center md:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full md:max-w-lg rounded-t-[28px] md:rounded-[28px] bg-[#121713] border border-white/10 p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10.5px] font-mono uppercase tracking-wider text-amber-300">
                  APAKAH INI LAGUNYA?
                </p>
                <h3 className="font-display text-lg font-bold text-white">
                  {reviewTrack.title}
                </h3>
                <p className="text-xs text-white/55">{reviewTrack.artist}</p>
              </div>
              <button
                type="button"
                onClick={() => setReviewTrack(null)}
                className="w-9 h-9 rounded-full bg-white/[0.06] text-white/75 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto">
              {(reviewTrack.importMeta?.reviewCandidates || []).map((cand) => (
                <button
                  key={cand.id}
                  type="button"
                  onClick={() =>
                    handlePickReviewCandidate(selectedPlaylist.id, reviewTrack, cand)
                  }
                  className="w-full rounded-2xl bg-[#171D19] hover:bg-[#171D19] border border-white/[0.08] p-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{cand.title}</p>
                    <p className="text-[11px] text-white/55 truncate">
                      {cand.artist} · {formatDuration(cand.duration)}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-[#C4F135] shrink-0">
                    {Math.round(cand.score * 100)}% · Pilih
                  </span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                const t = reviewTrack;
                setReviewTrack(null);
                setManualSearchTrack(t);
                setManualQuery(`${t.title} ${t.artist}`.trim());
                setManualResults([]);
              }}
              className="w-full h-10 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Bukan yang ini — Cari Manual</span>
            </button>
          </div>
        </div>
      )}

      {/* Manual Search Modal for unmatched (< 0.60) tracks (I9) */}
      {manualSearchTrack && selectedPlaylist && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cari lagu secara manual"
          onClick={() => setManualSearchTrack(null)}
          className="fixed inset-0 z-[84] bg-black/75 backdrop-blur-md flex items-end md:items-center justify-center md:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full md:max-w-lg rounded-t-[28px] md:rounded-[28px] bg-[#121713] border border-white/10 p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10.5px] font-mono uppercase tracking-wider text-[#C4F135]">
                  CARI MANUAL
                </p>
                <h3 className="font-display text-lg font-bold text-white">
                  {manualSearchTrack.title}
                </h3>
                <p className="text-xs text-white/55">{manualSearchTrack.artist}</p>
              </div>
              <button
                type="button"
                onClick={() => setManualSearchTrack(null)}
                className="w-9 h-9 rounded-full bg-white/[0.06] text-white/75 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleRunManualSearch(e)} className="flex gap-2">
              <input
                type="text"
                value={manualQuery}
                onChange={(e) => setManualQuery(e.target.value)}
                placeholder="Ketik judul atau artis..."
                className="flex-1 h-11 px-3.5 rounded-xl bg-[#171D19] border border-white/12 text-xs text-white focus:outline-none focus:border-[#C4F135]"
              />
              <button
                type="submit"
                disabled={manualLoading || !manualQuery.trim()}
                className="h-11 px-4 rounded-xl bg-[#C4F135] text-[#0B0F0C] text-xs font-bold cursor-pointer"
              >
                {manualLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Cari'}
              </button>
            </form>

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {manualResults.map((cand) => (
                <button
                  key={cand.id}
                  type="button"
                  onClick={() =>
                    handlePickReviewCandidate(selectedPlaylist.id, manualSearchTrack, cand)
                  }
                  className="w-full rounded-2xl bg-[#171D19] hover:bg-[#171D19] border border-white/[0.08] p-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{cand.title}</p>
                    <p className="text-[11px] text-white/55 truncate">
                      {cand.artist} · {formatDuration(cand.duration)}
                    </p>
                  </div>
                  <span className="text-xs font-bold text-[#C4F135] shrink-0">Pilih</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
