import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { WifiOff, X } from 'lucide-react';
import { BUILTIN_STUDIO_TRACKS, synthesizeStudioTrackBlob } from './audio/builtinCatalog';
import { DynamicIslandPlayer } from './components/DynamicIslandPlayer';
import { EqualizerModal } from './components/EqualizerModal';
import { FloatingTopBar } from './components/FloatingTopBar';
import { HomeView } from './components/HomeView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OfflineDeckView } from './components/OfflineDeckView';
import { PlaylistsView } from './components/PlaylistsView';
import { QueueDrawer } from './components/QueueDrawer';
import { SearchView } from './components/SearchView';
import { SettingsModal } from './components/SettingsModal';
import { SplashIntro } from './components/SplashIntro';
import { TaktListenModal } from './components/TaktListenModal';
import { TrackContextMenu } from './components/TrackContextMenu';
import {
  clearAllOfflineTracks,
  deleteOfflineTrack,
  getAllOfflineTracks,
  saveTrackOffline,
} from './db/offlineStore';
import { useAudioPlayer } from './hooks/useAudioPlayer';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  downloadTrackBundle,
  fetchHomeShelves,
  searchFullCatalog,
} from './services/musicEngine';
import {
  SEARCH_FILTER_OPTIONS,
  type CustomPlaylist,
  type DataUsageStats,
  type DownloadState,
  type HomeShelf,
  type NavTab,
  type OfflineTrackMeta,
  type SearchFilterMode,
  type Track,
} from './types/music';
import {
  applyAccentTheme,
  loadAppPreferences,
  saveAppPreferences,
  type AppPreferences,
} from './utils/appPreferences';
import {
  clearApiCache,
  dataTracker,
  loadExtraDataSaver,
  saveExtraDataSaver,
} from './utils/dataTracker';
import { analyzeTrackPsychology, rankTracksByPsychology } from './utils/musicPsychology';
import {
  clearSearchHistory,
  exportPlaylistsToJson,
  loadPlaylists,
  loadRecentlyPlayed,
  loadSearchHistory,
  parseImportedPlaylistsJson,
  pushRecentlyPlayed,
  pushSearchHistory,
  removeSearchHistoryItem,
  savePlaylists,
} from './utils/playlistsStorage';

export default function App() {
  const isOnline = useOnlineStatus();

  // Preferences (listener name, audio quality, crossfade, accent theme, language, offline limit, auto-mix)
  const [preferences, setPreferences] = useState<AppPreferences>(loadAppPreferences);

  useEffect(() => {
    applyAccentTheme(preferences.accentTheme);
  }, [preferences.accentTheme]);

  const handleUpdatePreferences = useCallback((patch: Partial<AppPreferences>) => {
    setPreferences((prev) => {
      const next: AppPreferences = { ...prev, ...patch };
      saveAppPreferences(next);
      return next;
    });
  }, []);

  // Curved-path <=1.15s skippable Splash Intro
  const [showSplash, setShowSplash] = useState(true);
  const [splashKey, setSplashKey] = useState(0);

  // Primary 4-tab navigation: Home, Search, Playlists, Offline Deck
  const [activeTab, setActiveTab] = useState<NavTab>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'home'
  );

  // Overlays & Modals
  const [islandExpanded, setIslandExpanded] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [eqOpen, setEqOpen] = useState(false);
  const [listenOpen, setListenOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [contextTrack, setContextTrack] = useState<Track | null>(null);
  const [showCreatePlaylistModal, setShowCreatePlaylistModal] = useState(false);

  // Data Saver & Session Telemetry
  const [extraDataSaver, setExtraDataSaver] = useState<boolean>(loadExtraDataSaver);
  const [dataStats, setDataStats] = useState<DataUsageStats>(() => dataTracker.getStats());
  const [cacheClearedMsg, setCacheClearedMsg] = useState<string | null>(null);

  // Home Curated Full-Length Global Shelves & Recently Played
  const [shelves, setShelves] = useState<HomeShelf[]>([]);
  const [homeLoading, setHomeLoading] = useState(true);
  const [homeFromCache, setHomeFromCache] = useState(false);
  const [homeRefreshNonce, setHomeRefreshNonce] = useState(0);
  const [recentlyPlayed, setRecentlyPlayed] = useState<Track[]>(loadRecentlyPlayed);

  // Full-Length Global Search State (600ms debounced + 6 neutral filter modes + search history)
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [searchFilterMode, setSearchFilterMode] = useState<SearchFilterMode>('all');
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchFromCache, setSearchFromCache] = useState(false);
  const [searchHistory, setSearchHistory] = useState<string[]>(loadSearchHistory);

  // Custom Playlists
  const [playlists, setPlaylists] = useState<CustomPlaylist[]>(loadPlaylists);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{
    playlistId: string;
    done: number;
    total: number;
  } | null>(null);

  // IndexedDB Offline Deck & Cancellable Downloads
  const [offlineTracks, setOfflineTracks] = useState<OfflineTrackMeta[]>([]);
  const [downloads, setDownloads] = useState<Record<string, DownloadState>>({});
  const downloadControllersRef = useRef<Map<string, AbortController>>(new Map());
  const [isSavingStarter, setIsSavingStarter] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3600);
  }, []);

  const handleTrackStarted = useCallback((track: Track) => {
    setRecentlyPlayed(pushRecentlyPlayed(track));
  }, []);

  const player = useAudioPlayer({
    extraDataSaver,
    audioQuality: preferences.audioQuality,
    crossfadeSec: preferences.crossfadeSec,
    onTrackStarted: handleTrackStarted,
  });

  const offlineIds = useMemo(() => new Set(offlineTracks.map((t) => t.id)), [offlineTracks]);
  const offlineUsedBytes = useMemo(
    () => offlineTracks.reduce((acc, t) => acc + (t.byteSize || 0), 0),
    [offlineTracks]
  );

  const totalSessionBytes =
    dataStats.apiBytes +
    dataStats.artworkBytes +
    dataStats.streamBytes +
    dataStats.offlineDownloadBytes;

  useEffect(() => {
    return dataTracker.subscribe(setDataStats);
  }, []);

  // Support deep-link ?q=... shared track URLs on launch
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const sharedQuery = params.get('q')?.trim();
    if (sharedQuery) {
      setActiveTab('search');
      setSearchInput(sharedQuery);
      setDebouncedQuery(sharedQuery);
    }
  }, []);

  const refreshOfflineVault = useCallback(async () => {
    const items = await getAllOfflineTracks();
    setOfflineTracks(items);
  }, []);

  useEffect(() => {
    refreshOfflineVault();
  }, [refreshOfflineVault]);

  // Auto-switch to Offline Deck when internet drops
  const prevOnlineRef = useRef(isOnline);
  useEffect(() => {
    if (prevOnlineRef.current && !isOnline) {
      setActiveTab('offline');
      showToast('Koneksi terputus — TAKT otomatis beralih ke Offline Deck.');
    } else if (!prevOnlineRef.current && isOnline) {
      showToast('Koneksi aktif kembali — katalog global penuh siap.');
    }
    prevOnlineRef.current = isOnline;
  }, [isOnline, showToast]);

  // Smart Auto-Mix Psychology: when playing the final song in queue, seamlessly queue 3 mood-aligned tracks
  const autoMixLastTrackIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!preferences.autoMixEnabled || !player.currentTrack || !player.isPlaying) return;
    if (player.queue.length === 0 || player.queueIndex < player.queue.length - 1) return;
    if (autoMixLastTrackIdRef.current === player.currentTrack.id) return;

    const pool = [...shelves.flatMap((s) => s.tracks), ...recentlyPlayed];
    const existingIds = new Set(player.queue.map((t) => t.id));
    const candidates = pool.filter((t) => !existingIds.has(t.id));
    if (candidates.length === 0) return;

    const ranked = rankTracksByPsychology(candidates, [player.currentTrack, ...recentlyPlayed]).slice(0, 3);
    if (ranked.length > 0) {
      autoMixLastTrackIdRef.current = player.currentTrack.id;
      for (const rec of ranked) {
        player.addToQueue(rec);
      }
    }
  }, [
    player,
    preferences.autoMixEnabled,
    recentlyPlayed,
    shelves,
  ]);

  // Fetch Curated 100% Globally Neutral Home Shelves
  useEffect(() => {
    let mounted = true;
    setHomeLoading(true);
    fetchHomeShelves(homeRefreshNonce > 0)
      .then((res) => {
        if (!mounted) return;
        setShelves(res.shelves);
        setHomeFromCache(res.fromCache);
        setHomeLoading(false);
      })
      .catch(() => {
        if (!mounted) return;
        setHomeLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [homeRefreshNonce]);

  // 600ms debounced search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 600);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Execute Full-Length Global Multi-Source Search
  useEffect(() => {
    if (!debouncedQuery) {
      setSearchResults([]);
      setSearchLoading(false);
      setSearchFromCache(false);
      return;
    }

    const controller = new AbortController();
    let mounted = true;
    setSearchLoading(true);

    searchFullCatalog(debouncedQuery, searchFilterMode, controller.signal)
      .then((res) => {
        if (!mounted) return;
        setSearchResults(res.tracks);
        setSearchFromCache(res.fromCache);
        setSearchLoading(false);
        if (res.tracks.length > 0) {
          setSearchHistory(pushSearchHistory(debouncedQuery));
        }
      })
      .catch(() => {
        if (!mounted || controller.signal.aborted) return;
        setSearchLoading(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [debouncedQuery, searchFilterMode]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (settingsOpen) setSettingsOpen(false);
        else if (listenOpen) setListenOpen(false);
        else if (contextTrack) setContextTrack(null);
        else if (eqOpen) setEqOpen(false);
        else if (queueOpen) setQueueOpen(false);
        else if (islandExpanded) setIslandExpanded(false);
        return;
      }
      if (
        e.code === 'Space' &&
        !listenOpen &&
        !settingsOpen &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement) &&
        !(e.target instanceof HTMLButtonElement) &&
        player.currentTrack
      ) {
        e.preventDefault();
        player.togglePlayPause();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [contextTrack, eqOpen, islandExpanded, listenOpen, player, queueOpen, settingsOpen]);

  const handleToggleExtraDataSaver = useCallback(() => {
    setExtraDataSaver((prev) => {
      const next = !prev;
      saveExtraDataSaver(next);
      showToast(
        next
          ? 'Mode Hemat Ekstra aktif — sampul diganti pola SVG 0-byte.'
          : 'Mode Hemat Ekstra dimatikan — sampul terkompresi aktif.'
      );
      return next;
    });
  }, [showToast]);

  const handleReplayIntro = useCallback(() => {
    setSplashKey((k) => k + 1);
    setShowSplash(true);
  }, []);

  const handleSplashComplete = useCallback(() => {
    setShowSplash(false);
  }, []);

  const handleFilterModeChange = useCallback(
    (mode: SearchFilterMode) => {
      setSearchFilterMode(mode);
      if (!searchInput.trim() && mode !== 'all') {
        const found = SEARCH_FILTER_OPTIONS.find((f) => f.id === mode);
        if (found) {
          setSearchInput(found.defaultQuery);
          setDebouncedQuery(found.defaultQuery);
        }
      }
    },
    [searchInput]
  );

  const handleHomeSelectCategory = useCallback((mode: SearchFilterMode) => {
    setSearchFilterMode(mode);
    if (mode !== 'all') {
      const found = SEARCH_FILTER_OPTIONS.find((f) => f.id === mode);
      if (found) {
        setSearchInput(found.defaultQuery);
        setDebouncedQuery(found.defaultQuery);
        setActiveTab('search');
      }
    }
  }, []);

  const handleQuickExploreMood = useCallback((query: string, mode: SearchFilterMode) => {
    setSearchFilterMode(mode);
    setSearchInput(query);
    setDebouncedQuery(query);
  }, []);

  // Psychological similarity search triggered from Full Player or TrackContextMenu
  const handleFindSimilarByPsychology = useCallback(
    (track: Track) => {
      const profile = analyzeTrackPsychology(track);
      setIslandExpanded(false);
      setActiveTab('search');
      setSearchFilterMode(profile.recommendedFilter);
      setSearchInput(profile.similarQuery);
      setDebouncedQuery(profile.similarQuery);
      showToast(
        `Mencari lagu global serupa: ${profile.quadrantLabel} (~${profile.estimatedBpm} BPM).`
      );
    },
    [showToast]
  );

  const handleShareTrack = useCallback(
    async (track: Track) => {
      const shareUrl = `${window.location.origin}${window.location.pathname}?q=${encodeURIComponent(`${track.title} ${track.artist}`)}`;
      const shareText = `Dengarkan "${track.title}" oleh ${track.artist} di TAKT`;
      try {
        if (navigator.share) {
          await navigator.share({
            title: `${track.title} — TAKT`,
            text: shareText,
            url: shareUrl,
          });
          return;
        }
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(`${shareText} · ${shareUrl}`);
          showToast('Tautan lagu disalin ke papan klip.');
          return;
        }
        showToast(shareText);
      } catch {
        // User cancelled native share sheet
      }
    },
    [showToast]
  );

  const handleCancelDownload = useCallback(
    (trackId: string) => {
      const controller = downloadControllersRef.current.get(trackId);
      if (controller) {
        controller.abort();
        downloadControllersRef.current.delete(trackId);
      }
      setDownloads((prev) => {
        const next = { ...prev };
        delete next[trackId];
        return next;
      });
      showToast('Unduhan offline dibatalkan.');
    },
    [showToast]
  );

  const handleDownloadTrack = useCallback(
    async (track: Track, silent = false) => {
      if (offlineIds.has(track.id) || downloads[track.id]?.status === 'downloading') {
        return true;
      }

      const limitBytes = preferences.offlineLimitMb * 1024 * 1024;
      if (offlineUsedBytes >= limitBytes) {
        if (!silent) {
          showToast(
            `Batas kuota offline (${preferences.offlineLimitMb} MB) tercapai. Naikkan batas di Pengaturan atau hapus lagu lama.`
          );
        }
        return false;
      }

      const controller = new AbortController();
      downloadControllersRef.current.set(track.id, controller);

      setDownloads((prev) => ({
        ...prev,
        [track.id]: { trackId: track.id, progress: 5, status: 'downloading' },
      }));

      try {
        const bundle = await downloadTrackBundle(
          track,
          extraDataSaver,
          (progress) => {
            setDownloads((prev) => ({
              ...prev,
              [track.id]: { trackId: track.id, progress, status: 'downloading' },
            }));
          },
          preferences.audioQuality,
          controller.signal
        );

        await saveTrackOffline(track, bundle.audioBlob, bundle.artworkBlob, {
          syncedRaw: bundle.syncedLyricsRaw,
          plain: bundle.plainLyrics,
        });
        await refreshOfflineVault();

        downloadControllersRef.current.delete(track.id);
        setDownloads((prev) => {
          const next = { ...prev };
          delete next[track.id];
          return next;
        });

        if (!silent) {
          showToast(`"${track.title}" tersimpan di Offline Deck (0 KB saat diputar).`);
        }
        return true;
      } catch (err) {
        downloadControllersRef.current.delete(track.id);
        setDownloads((prev) => {
          const next = { ...prev };
          delete next[track.id];
          return next;
        });
        const isAbort = err instanceof DOMException && err.name === 'AbortError';
        if (!silent && !isAbort) {
          const msg = err instanceof Error ? err.message : 'Gagal mengunduh lagu.';
          showToast(`Gagal simpan offline: ${msg}`);
        }
        return false;
      }
    },
    [
      downloads,
      extraDataSaver,
      offlineIds,
      offlineUsedBytes,
      preferences.audioQuality,
      preferences.offlineLimitMb,
      refreshOfflineVault,
      showToast,
    ]
  );

  const handleDownloadAllPlaylist = useCallback(
    async (playlist: CustomPlaylist) => {
      const pending = playlist.tracks.filter((t) => !offlineIds.has(t.id));
      if (pending.length === 0) {
        showToast('Seluruh lagu di playlist ini sudah tersimpan di Offline Deck.');
        return;
      }

      setBatchProgress({ playlistId: playlist.id, done: 0, total: pending.length });
      let successCount = 0;

      for (let i = 0; i < pending.length; i++) {
        const ok = await handleDownloadTrack(pending[i], true);
        if (ok) successCount += 1;
        setBatchProgress({ playlistId: playlist.id, done: i + 1, total: pending.length });
      }

      setBatchProgress(null);
      showToast(
        `${successCount} dari ${pending.length} lagu di "${playlist.name}" tersimpan di Offline Deck.`
      );
    },
    [handleDownloadTrack, offlineIds, showToast]
  );

  const updatePlaylists = useCallback((updater: (prev: CustomPlaylist[]) => CustomPlaylist[]) => {
    setPlaylists((prev) => {
      const next = updater(prev);
      savePlaylists(next);
      return next;
    });
  }, []);

  const handleCreatePlaylist = useCallback(
    (name: string, description: string) => {
      const newPl: CustomPlaylist = {
        id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        description,
        tracks: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      updatePlaylists((prev) => [newPl, ...prev]);
      setSelectedPlaylistId(newPl.id);
      setActiveTab('playlists');
      showToast(`Playlist "${name}" berhasil dibuat.`);
    },
    [showToast, updatePlaylists]
  );

  const handleRenamePlaylist = useCallback(
    (playlistId: string, newName: string) => {
      updatePlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId ? { ...pl, name: newName, updatedAt: Date.now() } : pl
        )
      );
      showToast(`Nama playlist diperbarui menjadi "${newName}".`);
    },
    [showToast, updatePlaylists]
  );

  const handleQuickCreatePlaylistWithTrack = useCallback(
    (name: string, track: Track) => {
      const newPl: CustomPlaylist = {
        id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        description: '',
        tracks: [track],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      updatePlaylists((prev) => [newPl, ...prev]);
      showToast(`"${track.title}" ditambahkan ke playlist baru "${name}".`);
    },
    [showToast, updatePlaylists]
  );

  const handleAddTrackToPlaylist = useCallback(
    (playlistId: string, track: Track) => {
      let targetName = '';
      updatePlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          targetName = pl.name;
          if (pl.tracks.some((t) => t.id === track.id)) return pl;
          return { ...pl, tracks: [...pl.tracks, track], updatedAt: Date.now() };
        })
      );
      if (targetName) {
        showToast(`"${track.title}" ditambahkan ke "${targetName}".`);
      }
    },
    [showToast, updatePlaylists]
  );

  const handleRemoveTrackFromPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      updatePlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId
            ? { ...pl, tracks: pl.tracks.filter((t) => t.id !== trackId), updatedAt: Date.now() }
            : pl
        )
      );
    },
    [updatePlaylists]
  );

  const handleReorderPlaylistTrack = useCallback(
    (playlistId: string, fromIdx: number, toIdx: number) => {
      updatePlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          if (fromIdx < 0 || toIdx < 0 || fromIdx >= pl.tracks.length || toIdx >= pl.tracks.length) {
            return pl;
          }
          const nextTracks = [...pl.tracks];
          const [moved] = nextTracks.splice(fromIdx, 1);
          nextTracks.splice(toIdx, 0, moved);
          return { ...pl, tracks: nextTracks, updatedAt: Date.now() };
        })
      );
    },
    [updatePlaylists]
  );

  const handleExportPlaylists = useCallback(() => {
    try {
      const json = exportPlaylistsToJson(playlists);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `takt-playlists-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`${playlists.length} playlist diekspor ke berkas JSON.`);
    } catch {
      showToast('Gagal mengekspor playlist.');
    }
  }, [playlists, showToast]);

  const handleImportPlaylistsJson = useCallback(
    (rawJson: string) => {
      try {
        const imported = parseImportedPlaylistsJson(rawJson);
        updatePlaylists((prev) => [...imported, ...prev]);
        showToast(`${imported.length} playlist berhasil diimpor.`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Berkas JSON tidak valid.';
        showToast(msg);
      }
    },
    [showToast, updatePlaylists]
  );

  const handleDeletePlaylist = useCallback(
    (playlistId: string) => {
      updatePlaylists((prev) => prev.filter((pl) => pl.id !== playlistId));
      setSelectedPlaylistId(null);
      showToast('Playlist dihapus.');
    },
    [showToast, updatePlaylists]
  );

  const handleDeleteOffline = useCallback(
    async (id: string) => {
      await deleteOfflineTrack(id);
      await refreshOfflineVault();
      showToast('Lagu dihapus dari memori lokal IndexedDB.');
    },
    [refreshOfflineVault, showToast]
  );

  const handleClearAllOffline = useCallback(async () => {
    await clearAllOfflineTracks();
    await refreshOfflineVault();
    showToast('Seluruh Offline Deck dibersihkan.');
  }, [refreshOfflineVault, showToast]);

  const handleSaveStarterPack = useCallback(async () => {
    if (isSavingStarter) return;
    setIsSavingStarter(true);
    try {
      const starter = BUILTIN_STUDIO_TRACKS.slice(0, 3);
      for (const track of starter) {
        const wavBlob = synthesizeStudioTrackBlob(track.id);
        await saveTrackOffline(track, wavBlob, null);
      }
      await refreshOfflineVault();
      showToast('3 trek TAKT Studio tersimpan di Offline Deck (0 KB internet).');
    } catch {
      showToast('Gagal menyimpan paket starter offline.');
    } finally {
      setIsSavingStarter(false);
    }
  }, [isSavingStarter, refreshOfflineVault, showToast]);

  const handleClearApiCache = useCallback(() => {
    const removed = clearApiCache();
    setCacheClearedMsg(`Cache API dibersihkan (${removed} entri).`);
    showToast(`Cache API dibersihkan (${removed} entri).`);
    window.setTimeout(() => setCacheClearedMsg(null), 3500);
  }, [showToast]);

  const handleClearSearchHistory = useCallback(() => {
    setSearchHistory(clearSearchHistory());
    showToast('Riwayat pencarian dibersihkan.');
  }, [showToast]);

  const handleResetSessionData = useCallback(() => {
    dataTracker.resetSession();
    showToast('Penghitung Data Sesi direset ke 0 KB.');
  }, [showToast]);

  const hasCurrentTrack = Boolean(player.currentTrack);

  return (
    <div className="relative min-h-screen bg-[#0B0F0C] text-[#F5F7F5] flex flex-col overflow-x-hidden">
      {/* Subtle Ambient Dark-Green Radial Atmosphere */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[360px] opacity-30 transition-colors duration-700"
        style={{
          background: `radial-gradient(ellipse 75% 55% at 50% -10%, rgba(${player.ambientColor}, 0.24), transparent 72%)`,
        }}
      />

      {/* Skippable <=1.15s Intro Splash Screen */}
      {showSplash && (
        <SplashIntro
          key={splashKey}
          visible={showSplash}
          onComplete={handleSplashComplete}
        />
      )}

      {/* Desktop Left Studio Rail (236px) & Sub-tab Compact Mobile Header */}
      <FloatingTopBar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab !== 'playlists') setSelectedPlaylistId(null);
        }}
        searchInput={searchInput}
        onQuickSearchFocus={() => setActiveTab('search')}
        onQuickSearchChange={(val) => {
          setSearchInput(val);
          if (activeTab !== 'search') setActiveTab('search');
        }}
        isOnline={isOnline}
        offlineCount={offlineTracks.length}
        sessionBytes={totalSessionBytes}
        extraDataSaver={extraDataSaver}
        eqEnabled={player.eqEnabled}
        onToggleExtraDataSaver={handleToggleExtraDataSaver}
        onOpenEq={() => setEqOpen(true)}
        onOpenListen={() => setListenOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onReplayIntro={handleReplayIntro}
      />

      {/* Main Content Workspace */}
      <div className="relative z-10 md:pl-[236px] flex-1 flex flex-col min-w-0">
        {/* Offline Banner */}
        {!isOnline && (
          <div className="border-b border-white/[0.06] bg-[#141B16]/90 backdrop-blur-md px-4 sm:px-8 py-2.5 flex items-center justify-between gap-3 text-xs">
            <span className="inline-flex items-center gap-2 font-medium text-[#F5F7F5]">
              <WifiOff className="w-3.5 h-3.5 text-[var(--takt-accent)] shrink-0" />
              <span>Offline Deck Aktif — Memutar rekaman lokal (0 KB).</span>
            </span>
            {activeTab !== 'offline' && (
              <button
                type="button"
                onClick={() => setActiveTab('offline')}
                className="font-mono text-[11px] text-[var(--takt-accent)] hover:underline whitespace-nowrap cursor-pointer"
              >
                Buka Offline Deck
              </button>
            )}
          </div>
        )}

        {/* Playback Error Banner */}
        {player.error && (
          <div className="border-b border-[var(--takt-accent)]/30 bg-[#141B16]/95 px-4 sm:px-8 py-2.5 flex items-center justify-between gap-3 text-xs">
            <span className="text-[#F5F7F5]">{player.error}</span>
            <button
              type="button"
              onClick={player.clearError}
              aria-label="Tutup pesan kesalahan"
              className="text-[#9EA89F] hover:text-[#F5F7F5] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Main Canvas with safe mobile bottom padding for floating glass pill nav + mini player */}
        <main
          className={`flex-1 max-w-6xl w-full mx-auto px-4 md:px-8 pt-4 md:pt-7 ${
            hasCurrentTrack ? 'pb-[184px] md:pb-[108px]' : 'pb-[108px] md:pb-12'
          }`}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeTab === 'home' && (
                <HomeView
                  shelves={shelves}
                  recentlyPlayed={recentlyPlayed}
                  isLoading={homeLoading}
                  fromCache={homeFromCache}
                  isOnline={isOnline}
                  extraDataSaver={extraDataSaver}
                  currentTrack={player.currentTrack}
                  isPlaying={player.isPlaying}
                  offlineIds={offlineIds}
                  downloads={downloads}
                  listenerName={preferences.listenerName}
                  language={preferences.language}
                  activeCategoryMode={searchFilterMode}
                  onRefresh={() => setHomeRefreshNonce((n) => n + 1)}
                  onPlayTrack={player.playTrack}
                  onTogglePlayPause={player.togglePlayPause}
                  onDownloadTrack={(t) => handleDownloadTrack(t)}
                  onOpenContextMenu={setContextTrack}
                  onGoExplore={() => setActiveTab('search')}
                  onSelectCategory={handleHomeSelectCategory}
                  onOpenQueue={() => setQueueOpen(true)}
                  onOpenEq={() => setEqOpen(true)}
                  onOpenSettings={() => setSettingsOpen(true)}
                />
              )}

              {activeTab === 'search' && (
                <SearchView
                  query={searchInput}
                  onQueryChange={setSearchInput}
                  filterMode={searchFilterMode}
                  onFilterModeChange={handleFilterModeChange}
                  results={searchResults}
                  isLoading={searchLoading}
                  fromCache={searchFromCache}
                  isOnline={isOnline}
                  extraDataSaver={extraDataSaver}
                  currentTrack={player.currentTrack}
                  isPlaying={player.isPlaying}
                  offlineIds={offlineIds}
                  downloads={downloads}
                  searchHistory={searchHistory}
                  language={preferences.language}
                  onSelectHistory={(term) => {
                    setSearchInput(term);
                    setDebouncedQuery(term);
                  }}
                  onRemoveHistory={(term) => setSearchHistory(removeSearchHistoryItem(term))}
                  onClearHistory={handleClearSearchHistory}
                  onOpenListen={() => setListenOpen(true)}
                  onPlayTrack={player.playTrack}
                  onTogglePlayPause={player.togglePlayPause}
                  onDownloadTrack={(t) => handleDownloadTrack(t)}
                  onOpenContextMenu={setContextTrack}
                  onQuickExploreMood={handleQuickExploreMood}
                />
              )}

              {activeTab === 'playlists' && (
                <PlaylistsView
                  playlists={playlists}
                  selectedPlaylistId={selectedPlaylistId}
                  onSelectPlaylist={setSelectedPlaylistId}
                  extraDataSaver={extraDataSaver}
                  currentTrack={player.currentTrack}
                  isPlaying={player.isPlaying}
                  offlineIds={offlineIds}
                  downloads={downloads}
                  batchProgress={batchProgress}
                  onCreatePlaylist={handleCreatePlaylist}
                  onRenamePlaylist={handleRenamePlaylist}
                  onDeletePlaylist={handleDeletePlaylist}
                  onRemoveTrackFromPlaylist={handleRemoveTrackFromPlaylist}
                  onReorderPlaylistTrack={handleReorderPlaylistTrack}
                  onExportPlaylists={handleExportPlaylists}
                  onImportPlaylistsJson={handleImportPlaylistsJson}
                  onPlayTrack={player.playTrack}
                  onTogglePlayPause={player.togglePlayPause}
                  onDownloadTrack={(t) => handleDownloadTrack(t)}
                  onBatchDownloadPlaylist={handleDownloadAllPlaylist}
                  onOpenContextMenu={setContextTrack}
                  showCreateModal={showCreatePlaylistModal}
                  onSetShowCreateModal={setShowCreatePlaylistModal}
                />
              )}

              {activeTab === 'offline' && (
                <OfflineDeckView
                  offlineTracks={offlineTracks}
                  isOnline={isOnline}
                  extraDataSaver={extraDataSaver}
                  dataStats={dataStats}
                  offlineLimitMb={preferences.offlineLimitMb}
                  currentTrack={player.currentTrack}
                  isPlaying={player.isPlaying}
                  isSavingStarter={isSavingStarter}
                  onPlayTrack={player.playTrack}
                  onTogglePlayPause={player.togglePlayPause}
                  onDeleteOfflineTrack={handleDeleteOffline}
                  onClearAllOffline={handleClearAllOffline}
                  onSaveStarterPack={handleSaveStarterPack}
                  onClearApiCache={handleClearApiCache}
                  onOpenContextMenu={setContextTrack}
                  cacheClearedMsg={cacheClearedMsg}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Floating Glass Mini Player + Full-Screen Now Playing */}
      <DynamicIslandPlayer
        player={player}
        expanded={islandExpanded}
        onSetExpanded={setIslandExpanded}
        extraDataSaver={extraDataSaver}
        isOfflineSaved={Boolean(player.currentTrack && offlineIds.has(player.currentTrack.id))}
        offlineIds={offlineIds}
        downloadState={player.currentTrack ? downloads[player.currentTrack.id] : undefined}
        language={preferences.language}
        onDownloadTrack={(t) => handleDownloadTrack(t)}
        onCancelDownload={handleCancelDownload}
        onOpenQueue={() => setQueueOpen(true)}
        onOpenEq={() => setEqOpen(true)}
        onOpenContextMenu={setContextTrack}
        onFindSimilarByPsychology={handleFindSimilarByPsychology}
        onShareTrack={handleShareTrack}
      />

      {/* Mobile Floating Dark-Green Glass Pill Bottom Nav */}
      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab !== 'playlists') setSelectedPlaylistId(null);
        }}
        onOpenListen={() => setListenOpen(true)}
        offlineCount={offlineTracks.length}
        language={preferences.language}
      />

      {/* TAKT Listen Acoustic Oscilloscope & Lyric Modal */}
      <TaktListenModal
        open={listenOpen}
        extraDataSaver={extraDataSaver}
        currentTrack={player.currentTrack}
        isPlaying={player.isPlaying}
        offlineIds={offlineIds}
        downloads={downloads}
        onClose={() => setListenOpen(false)}
        onPlayTrack={player.playTrack}
        onTogglePlayPause={player.togglePlayPause}
        onDownloadTrack={(t) => handleDownloadTrack(t)}
        onPauseCurrentBeforeListen={() => {
          if (player.isPlaying) player.togglePlayPause();
        }}
      />

      {/* Track Context Bottom Sheet */}
      <TrackContextMenu
        track={contextTrack}
        playlists={playlists}
        extraDataSaver={extraDataSaver}
        isOfflineSaved={Boolean(contextTrack && offlineIds.has(contextTrack.id))}
        downloadState={contextTrack ? downloads[contextTrack.id] : undefined}
        onClose={() => setContextTrack(null)}
        onPlayNow={(t) => player.playTrack(t)}
        onPlayNext={(t) => {
          player.playNextInQueue(t);
          showToast(`"${t.title}" akan diputar berikutnya.`);
        }}
        onAddToQueue={(t) => {
          player.addToQueue(t);
          showToast(`"${t.title}" ditambahkan ke antrean.`);
        }}
        onDownloadOffline={(t) => handleDownloadTrack(t)}
        onAddTrackToPlaylist={handleAddTrackToPlaylist}
        onQuickCreatePlaylist={handleQuickCreatePlaylistWithTrack}
        onFindSimilar={handleFindSimilarByPsychology}
        onShareTrack={handleShareTrack}
      />

      {/* 5-Band Equalizer & Data Saver Modal */}
      <EqualizerModal
        open={eqOpen}
        player={player}
        dataStats={dataStats}
        extraDataSaver={extraDataSaver}
        cacheClearedMsg={cacheClearedMsg}
        onClose={() => setEqOpen(false)}
        onToggleExtraDataSaver={handleToggleExtraDataSaver}
        onClearApiCache={handleClearApiCache}
        onResetSessionData={handleResetSessionData}
      />

      {/* Play Queue Drawer */}
      <QueueDrawer
        open={queueOpen}
        player={player}
        offlineIds={offlineIds}
        onClose={() => setQueueOpen(false)}
      />

      {/* Settings & Personalization Modal */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        preferences={preferences}
        onUpdatePreferences={handleUpdatePreferences}
        extraDataSaver={extraDataSaver}
        onToggleExtraDataSaver={handleToggleExtraDataSaver}
        offlineUsedBytes={offlineUsedBytes}
        sessionBytes={totalSessionBytes}
        onClearApiCache={handleClearApiCache}
        onClearSearchHistory={handleClearSearchHistory}
        onReplayIntro={handleReplayIntro}
      />

      {/* Floating Glass Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-4 right-4 sm:left-auto sm:right-6 z-[80] sm:max-w-sm rounded-full takt-glass px-4 py-3 text-xs text-[#F5F7F5] shadow-[0_14px_40px_rgba(0,0,0,0.65)] flex items-center justify-between gap-3 ${
            hasCurrentTrack ? 'bottom-[162px] md:bottom-24' : 'bottom-[88px] md:bottom-6'
          }`}
        >
          <span className="pl-1">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup notifikasi"
            className="text-white/55 hover:text-[#F5F7F5] shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
