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
  clearApiCache,
  dataTracker,
  loadExtraDataSaver,
  saveExtraDataSaver,
} from './utils/dataTracker';
import { analyzeTrackPsychology } from './utils/musicPsychology';
import {
  loadPlaylists,
  loadRecentlyPlayed,
  pushRecentlyPlayed,
  savePlaylists,
} from './utils/playlistsStorage';

export default function App() {
  const isOnline = useOnlineStatus();

  // Curved-path 1.3s Splash Intro (plays on load & replayable anytime from top bar)
  const [showSplash, setShowSplash] = useState(true);
  const [splashKey, setSplashKey] = useState(0);

  // Primary 4-tab Lounge navigation: Jelajah, Eksplorasi, Playlist, Offline Deck
  const [activeTab, setActiveTab] = useState<NavTab>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'home'
  );

  // Overlays & Modals
  const [islandExpanded, setIslandExpanded] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [eqOpen, setEqOpen] = useState(false);
  const [listenOpen, setListenOpen] = useState(false);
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

  // Full-Length Global Search State (600ms debounced + 6 neutral filter modes)
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [searchFilterMode, setSearchFilterMode] = useState<SearchFilterMode>('all');
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchFromCache, setSearchFromCache] = useState(false);

  // Custom Playlists
  const [playlists, setPlaylists] = useState<CustomPlaylist[]>(loadPlaylists);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{
    playlistId: string;
    done: number;
    total: number;
  } | null>(null);

  // IndexedDB Offline Deck
  const [offlineTracks, setOfflineTracks] = useState<OfflineTrackMeta[]>([]);
  const [downloads, setDownloads] = useState<Record<string, DownloadState>>({});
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
    onTrackStarted: handleTrackStarted,
  });

  const offlineIds = useMemo(() => new Set(offlineTracks.map((t) => t.id)), [offlineTracks]);

  const totalSessionBytes =
    dataStats.apiBytes +
    dataStats.artworkBytes +
    dataStats.streamBytes +
    dataStats.offlineDownloadBytes;

  useEffect(() => {
    return dataTracker.subscribe(setDataStats);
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
        if (listenOpen) setListenOpen(false);
        else if (contextTrack) setContextTrack(null);
        else if (eqOpen) setEqOpen(false);
        else if (queueOpen) setQueueOpen(false);
        else if (islandExpanded) setIslandExpanded(false);
        return;
      }
      if (
        e.code === 'Space' &&
        !listenOpen &&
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
  }, [contextTrack, eqOpen, islandExpanded, listenOpen, player, queueOpen]);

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

  const handleQuickExploreMood = useCallback((query: string, mode: SearchFilterMode) => {
    setSearchFilterMode(mode);
    setSearchInput(query);
    setDebouncedQuery(query);
  }, []);

  // Psychological similarity search triggered from Dynamic Island Player
  const handleFindSimilarByPsychology = useCallback(
    (track: Track) => {
      const profile = analyzeTrackPsychology(track);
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

  const handleDownloadTrack = useCallback(
    async (track: Track, silent = false) => {
      if (offlineIds.has(track.id) || downloads[track.id]?.status === 'downloading') {
        return true;
      }

      setDownloads((prev) => ({
        ...prev,
        [track.id]: { trackId: track.id, progress: 5, status: 'downloading' },
      }));

      try {
        const bundle = await downloadTrackBundle(track, extraDataSaver, (progress) => {
          setDownloads((prev) => ({
            ...prev,
            [track.id]: { trackId: track.id, progress, status: 'downloading' },
          }));
        });

        await saveTrackOffline(track, bundle.audioBlob, bundle.artworkBlob, {
          syncedRaw: bundle.syncedLyricsRaw,
          plain: bundle.plainLyrics,
        });
        await refreshOfflineVault();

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
        setDownloads((prev) => {
          const next = { ...prev };
          delete next[track.id];
          return next;
        });
        if (!silent) {
          const msg = err instanceof Error ? err.message : 'Gagal mengunduh lagu.';
          showToast(`Gagal simpan offline: ${msg}`);
        }
        return false;
      }
    },
    [downloads, extraDataSaver, offlineIds, refreshOfflineVault, showToast]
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
    (playlistId: string, index: number, direction: -1 | 1) => {
      updatePlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          const targetIdx = index + direction;
          if (targetIdx < 0 || targetIdx >= pl.tracks.length) return pl;
          const nextTracks = [...pl.tracks];
          const [moved] = nextTracks.splice(index, 1);
          nextTracks.splice(targetIdx, 0, moved);
          return { ...pl, tracks: nextTracks, updatedAt: Date.now() };
        })
      );
    },
    [updatePlaylists]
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
    window.setTimeout(() => setCacheClearedMsg(null), 3500);
  }, []);

  const handleResetSessionData = useCallback(() => {
    dataTracker.resetSession();
    showToast('Penghitung Data Sesi direset ke 0 KB.');
  }, [showToast]);

  const hasCurrentTrack = Boolean(player.currentTrack);

  return (
    <div className="relative min-h-screen bg-[#0A0C10] text-[#F1F5F9] flex flex-col">
      {/* Curved-Path 1.30s Intro Splash Screen */}
      {showSplash && (
        <SplashIntro
          key={splashKey}
          visible={showSplash}
          onComplete={handleSplashComplete}
        />
      )}

      {/* Soft Ambient Acoustic Aura at Top of Viewport */}
      <div
        aria-hidden="true"
        className="fixed inset-x-0 top-0 h-[440px] pointer-events-none transition-all duration-1000 z-0"
        style={{
          background: `radial-gradient(ellipse 70% 55% at 50% -10%, rgba(${player.ambientColor}, 0.16) 0%, rgba(${player.ambientColor}, 0.04) 48%, transparent 78%)`,
        }}
      />

      {/* Floating Top Bar */}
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
        onReplayIntro={handleReplayIntro}
      />

      {/* Offline Banner */}
      {!isOnline && (
        <div className="relative z-20 mx-3 sm:mx-6 mt-3">
          <div className="max-w-[1400px] mx-auto rounded-2xl bg-[#13161E]/95 border border-[#E5B980]/30 px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
            <span className="inline-flex items-center gap-2 font-medium text-[#F1F5F9]">
              <WifiOff className="w-3.5 h-3.5 text-[#E5B980] shrink-0" />
              <span>Offline Deck Aktif — Memutar lagu tersimpan lokal (0 KB kuota).</span>
            </span>
            {activeTab !== 'offline' && (
              <button
                type="button"
                onClick={() => setActiveTab('offline')}
                className="font-mono text-[11px] font-semibold text-[#E5B980] hover:underline whitespace-nowrap cursor-pointer"
              >
                Buka Offline Deck
              </button>
            )}
          </div>
        </div>
      )}

      {/* Playback Error Banner */}
      {player.error && (
        <div className="relative z-20 mx-3 sm:mx-6 mt-3">
          <div className="max-w-[1400px] mx-auto rounded-2xl bg-[#13161E] border border-[#E5B980]/45 px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
            <span className="text-[#F1F5F9]">{player.error}</span>
            <button
              type="button"
              onClick={player.clearError}
              aria-label="Tutup pesan kesalahan"
              className="text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Canvas with Smooth Tab Transitions */}
      <main
        className={`relative z-10 flex-1 ${hasCurrentTrack ? 'pb-44 md:pb-28' : 'pb-24 md:pb-12'}`}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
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
                onRefresh={() => setHomeRefreshNonce((n) => n + 1)}
                onPlayTrack={player.playTrack}
                onTogglePlayPause={player.togglePlayPause}
                onDownloadTrack={(t) => handleDownloadTrack(t)}
                onOpenContextMenu={setContextTrack}
                onGoExplore={() => setActiveTab('search')}
              />
            )}

            {activeTab === 'search' && (
              <SearchView
                searchInput={searchInput}
                debouncedQuery={debouncedQuery}
                filterMode={searchFilterMode}
                results={searchResults}
                isLoading={searchLoading}
                fromCache={searchFromCache}
                extraDataSaver={extraDataSaver}
                currentTrack={player.currentTrack}
                isPlaying={player.isPlaying}
                offlineIds={offlineIds}
                downloads={downloads}
                onSearchChange={setSearchInput}
                onFilterModeChange={handleFilterModeChange}
                onQuickExploreMood={handleQuickExploreMood}
                onOpenListenModal={() => setListenOpen(true)}
                onPlayTrack={player.playTrack}
                onTogglePlayPause={player.togglePlayPause}
                onDownloadTrack={(t) => handleDownloadTrack(t)}
                onOpenContextMenu={setContextTrack}
              />
            )}

            {activeTab === 'playlists' && (
              <PlaylistsView
                playlists={playlists}
                selectedPlaylistId={selectedPlaylistId}
                extraDataSaver={extraDataSaver}
                currentTrack={player.currentTrack}
                isPlaying={player.isPlaying}
                offlineIds={offlineIds}
                downloads={downloads}
                batchProgress={batchProgress}
                showCreateModal={showCreatePlaylistModal}
                onSetShowCreateModal={setShowCreatePlaylistModal}
                onSelectPlaylist={setSelectedPlaylistId}
                onCreatePlaylist={handleCreatePlaylist}
                onDeletePlaylist={handleDeletePlaylist}
                onRemoveTrackFromPlaylist={handleRemoveTrackFromPlaylist}
                onReorderPlaylistTrack={handleReorderPlaylistTrack}
                onDownloadAllPlaylist={handleDownloadAllPlaylist}
                onPlayTrack={player.playTrack}
                onTogglePlayPause={player.togglePlayPause}
                onDownloadTrack={(t) => handleDownloadTrack(t)}
                onOpenContextMenu={setContextTrack}
                onGoSearch={() => setActiveTab('search')}
              />
            )}

            {activeTab === 'offline' && (
              <OfflineDeckView
                offlineTracks={offlineTracks}
                extraDataSaver={extraDataSaver}
                isOnline={isOnline}
                currentTrack={player.currentTrack}
                isPlaying={player.isPlaying}
                onPlayTrack={player.playTrack}
                onTogglePlayPause={player.togglePlayPause}
                onOpenContextMenu={setContextTrack}
                onDeleteOffline={handleDeleteOffline}
                onClearAllOffline={handleClearAllOffline}
                onGoExplore={() => setActiveTab('home')}
                onSaveStarterPack={handleSaveStarterPack}
                isSavingStarter={isSavingStarter}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Centered Floating Dynamic Island Dock */}
      <DynamicIslandPlayer
        player={player}
        expanded={islandExpanded}
        onSetExpanded={setIslandExpanded}
        extraDataSaver={extraDataSaver}
        isOfflineSaved={Boolean(player.currentTrack && offlineIds.has(player.currentTrack.id))}
        downloadState={player.currentTrack ? downloads[player.currentTrack.id] : undefined}
        onDownloadTrack={(t) => handleDownloadTrack(t)}
        onOpenQueue={() => setQueueOpen(true)}
        onOpenEq={() => setEqOpen(true)}
        onOpenContextMenu={setContextTrack}
        onFindSimilarByPsychology={handleFindSimilarByPsychology}
      />

      {/* Mobile Floating Pill Navigation */}
      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab !== 'playlists') setSelectedPlaylistId(null);
        }}
        offlineCount={offlineTracks.length}
      />

      {/* TAKT Listen Song Recognizer Modal (Audio + Web Speech / LRCLIB) */}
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

      {/* Track Context Menu (•••) */}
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

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-4 right-4 sm:left-auto sm:right-6 z-50 sm:max-w-sm rounded-2xl border border-[#E5B980]/40 bg-[#13161E]/95 backdrop-blur-2xl px-4 py-3 text-xs text-[#F1F5F9] shadow-2xl flex items-center justify-between gap-3 ${
            hasCurrentTrack ? 'bottom-40 md:bottom-24' : 'bottom-24 md:bottom-6'
          }`}
        >
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup notifikasi"
            className="text-[#94A3B8] hover:text-[#F1F5F9] shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
