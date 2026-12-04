import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { AnimatePresence, motion } from 'motion/react';
import { Radio, RefreshCw, WifiOff, X } from 'lucide-react';
import { BUILTIN_STUDIO_TRACKS, synthesizeStudioTrackBlob } from './audio/builtinCatalog';
import { DynamicIslandPlayer } from './components/DynamicIslandPlayer';
import { FloatingTopBar } from './components/FloatingTopBar';
import { HomeView, type SavedSessionResume } from './components/HomeView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { QueueDrawer } from './components/QueueDrawer';
import { SearchView } from './components/SearchView';
import { SplashIntro } from './components/SplashIntro';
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
  fetchAutoRadioTracks,
  fetchHomeShelves,
  importPublicPlaylist,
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
  getLikedTrackIds,
  loadPlaylists,
  loadRecentlyPlayed,
  loadSearchHistory,
  parseImportedPlaylistsJson,
  pushRecentlyPlayed,
  pushSearchHistory,
  removeSearchHistoryItem,
  savePlaylists,
  toggleTrackLiked,
} from './utils/playlistsStorage';

import { QueueEditorController } from './player/queueEditor';
import { shouldAutoPopulateSmartQueue } from './player/queueController';
import { CURATED_RADIO_STATIONS } from './services/sources/providers/radioAndPodcast';
import { recordWrappedEvent } from './services/wrappedStore';
import {
  handleOAuthCallback,
  loadUserAuthProfile,
  saveUserAuthProfile,
  type UserAuthProfile,
} from './services/auth/oauthManager';
import {
  extractProfileMetaFromSession,
  supabase,
} from './services/social/supabaseClient';
import { TAKT_HUB_ICONS, type CommandAction } from './components/CommandPalette';

// Perceptual performance: code-split secondary views & heavy modals
const ArtistProfileView = lazy(() =>
  import('./components/ArtistProfileView').then((m) => ({ default: m.ArtistProfileView }))
);
const MoodCompassModal = lazy(() =>
  import('./components/MoodCompassModal').then((m) => ({ default: m.MoodCompassModal }))
);
const TimeCapsuleModal = lazy(() =>
  import('./components/TimeCapsuleModal').then((m) => ({ default: m.TimeCapsuleModal }))
);
const SoundcheckModal = lazy(() =>
  import('./components/SoundcheckModal').then((m) => ({ default: m.SoundcheckModal }))
);
const WrappedStoryModal = lazy(() =>
  import('./components/WrappedStoryModal').then((m) => ({ default: m.WrappedStoryModal }))
);
import { OnboardingMiniModal, shouldShowOnboarding } from './components/OnboardingMiniModal';
const CommandPalette = lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette }))
);
const DrivingModeModal = lazy(() =>
  import('./components/DrivingModeModal').then((m) => ({ default: m.DrivingModeModal }))
);
const EqualizerModal = lazy(() =>
  import('./components/EqualizerModal').then((m) => ({ default: m.EqualizerModal }))
);
const OfflineDeckView = lazy(() =>
  import('./components/OfflineDeckView').then((m) => ({ default: m.OfflineDeckView }))
);
const PlaylistsView = lazy(() =>
  import('./components/PlaylistsView').then((m) => ({ default: m.PlaylistsView }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const SocialHubView = lazy(() =>
  import('./components/SocialHubView').then((m) => ({ default: m.SocialHubView }))
);
const TaktListenModal = lazy(() =>
  import('./components/TaktListenModal').then((m) => ({ default: m.TaktListenModal }))
);
const TaktStudioModal = lazy(() =>
  import('./components/TaktStudioModal').then((m) => ({ default: m.TaktStudioModal }))
);

const LAST_SESSION_STORAGE_KEY = 'takt_last_session_v1';
const MAX_CONCURRENT_DOWNLOADS = 2;

function loadSavedSession(): SavedSessionResume | null {
  try {
    const raw = localStorage.getItem(LAST_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedSessionResume>;
    if (!parsed?.track?.id || !parsed?.track?.title) return null;
    // Ignore stale sessions older than 7 days
    if (typeof parsed.savedAt === 'number' && Date.now() - parsed.savedAt > 7 * 24 * 60 * 60 * 1000) {
      return null;
    }
    return {
      track: parsed.track,
      positionSec: typeof parsed.positionSec === 'number' ? Math.max(0, parsed.positionSec) : 0,
      queue: Array.isArray(parsed.queue) && parsed.queue.length > 0 ? parsed.queue : [parsed.track],
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export default function App() {
  const isOnline = useOnlineStatus();

  // Preferences (listener name, audio quality, crossfade, accent theme, language, offline limit, auto-mix)
  const [preferences, setPreferences] = useState<AppPreferences>(loadAppPreferences);

  useEffect(() => {
    applyAccentTheme(preferences.accentTheme);
  }, [preferences.accentTheme]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', preferences.surfaceTheme || 'warm');
    }
  }, [preferences.surfaceTheme]);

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
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [drivingOpen, setDrivingOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioCustomLyrics, setStudioCustomLyrics] = useState<string[] | null>(null);
  const [pendingDmMomentText, setPendingDmMomentText] = useState<string | null>(null);
  const [selectedArtistName, setSelectedArtistName] = useState<string | null>(null);
  const [moodCompassOpen, setMoodCompassOpen] = useState(false);
  const [timeCapsuleOpen, setTimeCapsuleOpen] = useState(false);
  const [soundcheckOpen, setSoundcheckOpen] = useState(false);
  const [wrappedStoryOpen, setWrappedStoryOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(() => shouldShowOnboarding());
  const [userProfile, setUserProfile] = useState<UserAuthProfile | null>(() => loadUserAuthProfile());
  const [settingsFocusSection, setSettingsFocusSection] = useState<'diagnostics' | null>(null);

  // Global Ctrl+K / Cmd+K shortcut for TAKT Hub Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  const [contextTrack, setContextTrack] = useState<Track | null>(null);
  const [showCreatePlaylistModal, setShowCreatePlaylistModal] = useState(false);

  // Data Saver & Session Telemetry
  const [extraDataSaver, setExtraDataSaver] = useState<boolean>(loadExtraDataSaver);
  const [dataStats, setDataStats] = useState<DataUsageStats>(() => dataTracker.getStats());
  const [cacheClearedMsg, setCacheClearedMsg] = useState<string | null>(null);

  // Home Curated Full-Length Global Shelves, Session Resume & Recently Played
  const [shelves, setShelves] = useState<HomeShelf[]>([]);
  const [homeLoading, setHomeLoading] = useState(true);
  const [homeFromCache, setHomeFromCache] = useState(false);
  const [homeUpdatedAt, setHomeUpdatedAt] = useState<number | undefined>(undefined);
  const [homeOnlineFailed, setHomeOnlineFailed] = useState(false);
  const [homeRefreshNonce, setHomeRefreshNonce] = useState(0);
  const [recentlyPlayed, setRecentlyPlayed] = useState<Track[]>(loadRecentlyPlayed);
  const [savedSession, setSavedSession] = useState<SavedSessionResume | null>(loadSavedSession);
  const playedHistoryIdsRef = useRef<string[]>(loadRecentlyPlayed().map((t) => t.id));

  // Full-Length Global Progressive Search State + Pagination
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [searchFilterMode, setSearchFilterMode] = useState<SearchFilterMode>('all');
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchLoadingMore, setSearchLoadingMore] = useState(false);
  const [searchNextPageToken, setSearchNextPageToken] = useState<string | undefined>(undefined);
  const [searchAllFailed, setSearchAllFailed] = useState(false);
  const [searchFromCache, setSearchFromCache] = useState(false);
  const [searchRetryNonce, setSearchRetryNonce] = useState(0);
  const [searchHistory, setSearchHistory] = useState<string[]>(loadSearchHistory);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Custom Playlists
  const [playlists, setPlaylists] = useState<CustomPlaylist[]>(loadPlaylists);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{
    playlistId: string;
    done: number;
    total: number;
  } | null>(null);

  // IndexedDB Offline Deck & Concurrency-Limited Cancellable Downloads (max 2)
  const [offlineTracks, setOfflineTracks] = useState<OfflineTrackMeta[]>([]);
  const [downloads, setDownloads] = useState<Record<string, DownloadState>>({});
  const [downloadTracks, setDownloadTracks] = useState<Record<string, Track>>({});
  const downloadControllersRef = useRef<Map<string, AbortController>>(new Map());
  const downloadQueueRef = useRef<
    Array<{ track: Track; silent: boolean; resolve: (ok: boolean) => void }>
  >([]);
  const activeDownloadsCountRef = useRef<number>(0);
  const [isSavingStarter, setIsSavingStarter] = useState(false);

  // Toast feedback & Service Worker auto-update prompt
  const [toast, setToast] = useState<string | null>(null);
  const [swUpdateReload, setSwUpdateReload] = useState<(() => void) | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onSwUpdate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ reload?: () => void }>).detail;
      if (detail?.reload) {
        setSwUpdateReload(() => detail.reload!);
      }
    };
    window.addEventListener('takt:sw-update-available', onSwUpdate);
    return () => window.removeEventListener('takt:sw-update-available', onSwUpdate);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3600);
  }, []);

  // Handle real OAuth redirects (root `/`, `/auth/callback`, and native `takt://auth` deep link)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const processOAuthUrl = (urlStr: string, cleanHistory: boolean) => {
      void handleOAuthCallback(urlStr).then((res) => {
        if (!res.handled) return;
        if (res.profile) {
          setUserProfile(res.profile);
          if (res.profile.name) {
            handleUpdatePreferences({ listenerName: res.profile.name });
          }
        }
        if (res.message) {
          showToast(res.message);
        }
        if (cleanHistory) {
          try {
            window.history.replaceState({}, document.title, '/');
          } catch {
            // Ignore history restriction
          }
        }
      });
    };

    processOAuthUrl(window.location.href, true);

    if (!Capacitor.isNativePlatform()) return;
    let listenerHandle: { remove: () => Promise<void> } | null = null;
    void CapApp.addListener('appUrlOpen', ({ url }) => {
      if (url && (url.startsWith('takt://auth') || url.includes('code=') || url.includes('access_token='))) {
        processOAuthUrl(url, false);
      }
    }).then((handle) => {
      listenerHandle = handle;
    });

    return () => {
      void listenerHandle?.remove();
    };
  }, [handleUpdatePreferences, showToast]);

  // Keep Header, Settings, and TAKT Sosial reactively synced with Supabase Auth state
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') && session) {
        const meta = extractProfileMetaFromSession(session);
        const existing = loadUserAuthProfile();
        const nextProfile: UserAuthProfile = {
          name: meta.name,
          email: meta.email,
          avatarUrl: meta.avatarUrl,
          providers: { ...(existing?.providers || {}), [meta.provider]: true },
          syncedAt: Date.now(),
        };
        saveUserAuthProfile(nextProfile);
        setUserProfile(nextProfile);
        if (meta.name) {
          handleUpdatePreferences({ listenerName: meta.name });
        }
      } else if (event === 'SIGNED_OUT') {
        saveUserAuthProfile(null);
        setUserProfile(null);
      }
    });

    // Hydrate existing active session on mount if tokens exist in vault
    void supabase.auth.getSession().then(({ data: sessionData }) => {
      if (sessionData.session) {
        const meta = extractProfileMetaFromSession(sessionData.session);
        const existing = loadUserAuthProfile();
        const nextProfile: UserAuthProfile = {
          name: meta.name,
          email: meta.email,
          avatarUrl: meta.avatarUrl,
          providers: { ...(existing?.providers || {}), [meta.provider]: true },
          syncedAt: Date.now(),
        };
        saveUserAuthProfile(nextProfile);
        setUserProfile(nextProfile);
      }
    });

    return () => {
      data.subscription.unsubscribe();
    };
  }, [handleUpdatePreferences]);

  const handleTrackStarted = useCallback((track: Track) => {
    setRecentlyPlayed(pushRecentlyPlayed(track));
    playedHistoryIdsRef.current = [
      track.id,
      ...playedHistoryIdsRef.current.filter((id) => id !== track.id),
    ].slice(0, 20);
    setSavedSession(null);
    const psych = analyzeTrackPsychology(track);
    recordWrappedEvent({
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      genre: track.genre || 'Musik',
      mood: psych.quadrantLabel,
      playedMs: 35_000,
      durationMs: Math.max(35_000, (track.duration || 180) * 1000),
      timestamp: Date.now(),
    });
  }, []);

  const shelvesRef = useRef<HomeShelf[]>(shelves);
  shelvesRef.current = shelves;
  const recentlyPlayedRef = useRef<Track[]>(recentlyPlayed);
  recentlyPlayedRef.current = recentlyPlayed;
  const preferencesRef = useRef<AppPreferences>(preferences);
  preferencesRef.current = preferences;
  const [smartQueueSeedTitle, setSmartQueueSeedTitle] = useState<string | null>(null);
  const [refreshingSmartQueue, setRefreshingSmartQueue] = useState(false);
  const smartQueueAutoSeededIdRef = useRef<string | null>(null);

  const handleQueueEnded = useCallback(
    async (lastTrack: Track): Promise<Track[]> => {
      const prefs = preferencesRef.current;
      const excludeIds = Array.from(new Set([lastTrack.id, ...playedHistoryIdsRef.current]));
      const excludeTitles = recentlyPlayedRef.current.slice(0, 12).map((t) => t.title);
      if (prefs.autoRadioEnabled && (typeof navigator === 'undefined' || navigator.onLine)) {
        const radioTracks = await fetchAutoRadioTracks(
          lastTrack,
          excludeIds,
          prefs.regionCode,
          excludeTitles
        );
        if (radioTracks.length > 0) {
          setSmartQueueSeedTitle(lastTrack.title);
          showToast(`Antrean Pintar menambahkan ${radioTracks.length} lagu selaras.`);
          return radioTracks;
        }
      }
      if (prefs.autoMixEnabled) {
        const pool = [...shelvesRef.current.flatMap((s) => s.tracks), ...recentlyPlayedRef.current];
        const excludeSet = new Set(excludeIds);
        const candidates = pool.filter((t) => !excludeSet.has(t.id));
        return rankTracksByPsychology(candidates, [lastTrack, ...recentlyPlayedRef.current]).slice(
          0,
          4
        );
      }
      return [];
    },
    [showToast]
  );

  const player = useAudioPlayer({
    extraDataSaver,
    audioQuality: preferences.audioQuality,
    crossfadeSec: preferences.crossfadeSec,
    skipSilenceEnabled: preferences.skipSilenceEnabled,
    loadTimeoutSec: preferences.loadTimeoutSec,
    onTrackStarted: handleTrackStarted,
    onQueueEnded: handleQueueEnded,
  });

  // Smart Queue Auto-Populate: ONLY when user plays 1 single track from Home/Search (NEVER inside a Playlist/Offline Deck!)
  useEffect(() => {
    const active = player.currentTrack;
    if (
      !active ||
      active.source === 'studio' ||
      !shouldAutoPopulateSmartQueue({
        isPlaylistContext: player.isPlaylistContext,
        queueLength: player.queue.length,
        autoRadioEnabled: preferences.autoRadioEnabled,
      }) ||
      smartQueueAutoSeededIdRef.current === active.id ||
      (typeof navigator !== 'undefined' && !navigator.onLine)
    ) {
      return;
    }

    smartQueueAutoSeededIdRef.current = active.id;
    let cancelled = false;
    const excludeIds = Array.from(new Set([active.id, ...playedHistoryIdsRef.current]));
    const excludeTitles = recentlyPlayedRef.current.slice(0, 12).map((t) => t.title);

    void fetchAutoRadioTracks(active, excludeIds, preferences.regionCode, excludeTitles).then(
      (smartTracks) => {
        if (cancelled || smartTracks.length === 0) return;
        setSmartQueueSeedTitle(active.title);
        player.replaceUpcomingQueue(smartTracks);
      }
    );

    return () => {
      cancelled = true;
    };
  }, [
    player.currentTrack,
    player.isPlaylistContext,
    player.queue.length,
    player.replaceUpcomingQueue,
    preferences.autoRadioEnabled,
    preferences.regionCode,
  ]);

  const handleRefreshSmartQueue = useCallback(async () => {
    const active = player.currentTrack;
    if (!active || refreshingSmartQueue) return;
    setRefreshingSmartQueue(true);
    try {
      const excludeIds = Array.from(new Set([active.id, ...playedHistoryIdsRef.current]));
      const excludeTitles = recentlyPlayedRef.current.slice(0, 10).map((t) => t.title);
      const fresh = await fetchAutoRadioTracks(
        active,
        excludeIds,
        preferencesRef.current.regionCode,
        excludeTitles
      );
      if (fresh.length > 0) {
        // Light Fisher-Yates shuffle on top-ranked matches for fresh variety
        const shuffled = [...fresh];
        for (let i = shuffled.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        player.replaceUpcomingQueue(shuffled);
        setSmartQueueSeedTitle(active.title);
        showToast(`Antrean Pintar diperbarui (${shuffled.length} lagu selaras).`);
      } else {
        showToast('Belum ada rekomendasi baru untuk lagu ini.');
      }
    } finally {
      setRefreshingSmartQueue(false);
    }
  }, [player, refreshingSmartQueue, showToast]);

  const offlineIds = useMemo(() => new Set(offlineTracks.map((t) => t.id)), [offlineTracks]);
  const likedIds = useMemo(() => getLikedTrackIds(playlists), [playlists]);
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

  // Sprint 3: Windows Electron Desktop Discord Rich Presence (optional, toggleable in Settings)
  useEffect(() => {
    const desktop = (
      window as unknown as {
        taktDesktop?: {
          setDiscordPresence?: (p: { title: string; artist: string; remainingSec: number }) => Promise<boolean>;
          clearDiscordPresence?: () => Promise<boolean>;
        };
      }
    ).taktDesktop;
    if (!desktop?.setDiscordPresence) return;

    if (preferences.discordRpcEnabled === false || !player.currentTrack || !player.isPlaying) {
      void desktop.clearDiscordPresence?.();
      return;
    }

    const remainingSec = Math.max(0, (player.duration || 0) - (player.currentTime || 0));
    void desktop.setDiscordPresence({
      title: player.currentTrack.title,
      artist: player.currentTrack.artist,
      remainingSec,
    });
  }, [
    player.currentTrack,
    player.duration,
    player.isPlaying,
    preferences.discordRpcEnabled,
  ]);

  // Support deep-link ?v=VIDEO_ID (direct playback) and ?q=... shared track URLs on launch (K11)
  const deepLinkHandledRef = useRef(false);
  useEffect(() => {
    if (typeof window === 'undefined' || deepLinkHandledRef.current) return;
    deepLinkHandledRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const sharedVideoId = params.get('v')?.trim();
    if (sharedVideoId && /^[A-Za-z0-9_-]{11}$/.test(sharedVideoId)) {
      const deepTrack: Track = {
        id: `yt-${sharedVideoId}`,
        videoId: sharedVideoId,
        title: 'Memuat lagu dari tautan...',
        artist: 'TAKT Global',
        genre: 'Full Audio',
        duration: 210,
        artworkUrl: `https://i.ytimg.com/vi/${sharedVideoId}/hqdefault.jpg`,
        artworkHdUrl: `https://i.ytimg.com/vi/${sharedVideoId}/maxresdefault.jpg`,
        streamUrl: null,
        source: 'youtube',
      };
      // Try enriching metadata in background while starting playback right away
      void searchFullCatalog(sharedVideoId, 'all', { limit: 3, expandUnofficial: false })
        .then((res) => {
          const exact = res.tracks.find((t) => t.videoId === sharedVideoId) || res.tracks[0];
          if (exact) {
            void player.playTrack(exact);
          } else {
            void player.playTrack(deepTrack);
          }
        })
        .catch(() => {
          void player.playTrack(deepTrack);
        });
      return;
    }

    const sharedQuery = params.get('q')?.trim();
    if (sharedQuery) {
      setActiveTab('search');
      setSearchInput(sharedQuery);
      setDebouncedQuery(sharedQuery);
    }
  }, [player]);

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

  // Fetch Curated Global Home Shelves with Stale-While-Revalidate + Region support
  useEffect(() => {
    let mounted = true;
    setHomeLoading(true);
    fetchHomeShelves(homeRefreshNonce > 0, preferences.regionCode, (fresh) => {
      if (!mounted) return;
      setShelves(fresh.shelves);
      setHomeFromCache(fresh.fromCache);
      setHomeUpdatedAt(fresh.updatedAt);
      setHomeOnlineFailed(fresh.onlineFailed);
    })
      .then((res) => {
        if (!mounted) return;
        setShelves(res.shelves);
        setHomeFromCache(res.fromCache);
        setHomeUpdatedAt(res.updatedAt);
        setHomeOnlineFailed(res.onlineFailed);
        setHomeLoading(false);
      })
      .catch(() => {
        if (!mounted) return;
        setHomeOnlineFailed(true);
        setHomeLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [homeRefreshNonce, preferences.regionCode]);

  // 420ms debounced search (snappier perception; autocomplete fires at 180ms inside SearchView)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 420);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Execute Full-Length Global Multi-Source Progressive Search
  useEffect(() => {
    if (!debouncedQuery) {
      setSearchResults([]);
      setSearchLoading(false);
      setSearchFromCache(false);
      setSearchNextPageToken(undefined);
      setSearchAllFailed(false);
      return;
    }

    const controller = new AbortController();
    let mounted = true;
    setSearchLoading(true);
    setSearchAllFailed(false);
    setSearchNextPageToken(undefined);

    searchFullCatalog(debouncedQuery, searchFilterMode, {
      signal: controller.signal,
      regionCode: preferences.regionCode,
      language: preferences.language,
      bypassCache: searchRetryNonce > 0,
      onPartialResults: (partialTracks) => {
        if (!mounted || controller.signal.aborted) return;
        if (partialTracks.length > 0) {
          setSearchResults(partialTracks);
          setSearchAllFailed(false);
        }
      },
    })
      .then((res) => {
        if (!mounted || controller.signal.aborted) return;
        setSearchResults(res.tracks);
        setSearchFromCache(res.fromCache);
        setSearchNextPageToken(res.nextPageToken);
        setSearchAllFailed(res.allFailed);
        setSearchLoading(false);
        if (res.tracks.length > 0) {
          setSearchHistory(pushSearchHistory(debouncedQuery));
        }
      })
      .catch(() => {
        if (!mounted || controller.signal.aborted) return;
        setSearchAllFailed(true);
        setSearchLoading(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [
    debouncedQuery,
    preferences.language,
    preferences.regionCode,
    searchFilterMode,
    searchRetryNonce,
  ]);

  const handleLoadMoreSearch = useCallback(async () => {
    if (!debouncedQuery || !searchNextPageToken || searchLoadingMore || searchLoading) return;
    setSearchLoadingMore(true);
    try {
      const res = await searchFullCatalog(debouncedQuery, searchFilterMode, {
        regionCode: preferences.regionCode,
        language: preferences.language,
        pageToken: searchNextPageToken,
      });
      setSearchResults((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        const extra = res.tracks.filter((t) => !seen.has(t.id));
        return [...prev, ...extra];
      });
      setSearchNextPageToken(res.nextPageToken);
    } finally {
      setSearchLoadingMore(false);
    }
  }, [
    debouncedQuery,
    preferences.language,
    preferences.regionCode,
    searchFilterMode,
    searchLoading,
    searchLoadingMore,
    searchNextPageToken,
  ]);

  // Desktop Keyboard Shortcuts (K12): Space, ArrowLeft/Right (±5s), Shift+Arrow (prev/next), / (search), Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (settingsOpen) {
          setSettingsOpen(false);
          setSettingsFocusSection(null);
        } else if (listenOpen) setListenOpen(false);
        else if (contextTrack) setContextTrack(null);
        else if (eqOpen) setEqOpen(false);
        else if (queueOpen) setQueueOpen(false);
        else if (islandExpanded) setIslandExpanded(false);
        return;
      }

      const isTyping =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable);

      if (e.key === '/' && !isTyping && !settingsOpen && !listenOpen && !eqOpen) {
        e.preventDefault();
        setIslandExpanded(false);
        setActiveTab('search');
        window.setTimeout(() => searchInputRef.current?.focus(), 60);
        return;
      }

      if (isTyping || listenOpen || settingsOpen || !player.currentTrack) return;

      if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        void player.togglePlayPause();
      } else if (e.key === 'ArrowRight' && e.shiftKey) {
        e.preventDefault();
        void player.nextTrack();
      } else if (e.key === 'ArrowLeft' && e.shiftKey) {
        e.preventDefault();
        void player.prevTrack();
      } else if (e.key === 'ArrowRight' && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        player.seekTo(Math.min(player.duration || player.currentTime + 5, player.currentTime + 5));
      } else if (e.key === 'ArrowLeft' && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        player.seekTo(Math.max(0, player.currentTime - 5));
      } else if (e.key.toLowerCase() === 'v' && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        const cur = preferencesRef.current.videoMode;
        const next = cur === 'auto' ? 'now-playing' : cur === 'now-playing' ? 'hidden' : 'auto';
        handleUpdatePreferences({ videoMode: next });
        const label =
          next === 'auto'
            ? 'Otomatis'
            : next === 'now-playing'
              ? 'Hanya di Now Playing'
              : 'Sembunyikan';
        showToast(`Mode Video: ${label}`);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    contextTrack,
    eqOpen,
    handleUpdatePreferences,
    islandExpanded,
    listenOpen,
    player,
    queueOpen,
    settingsOpen,
    showToast,
  ]);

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
      const shareUrl = track.videoId
        ? `${window.location.origin}${window.location.pathname}?v=${encodeURIComponent(track.videoId)}`
        : `${window.location.origin}${window.location.pathname}?q=${encodeURIComponent(`${track.title} ${track.artist}`)}`;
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

  const handleResumeSavedSession = useCallback(() => {
    if (!savedSession) return;
    const { track, queue, positionSec } = savedSession;
    setSavedSession(null);
    void player.playTrack(track, queue).then(() => {
      if (positionSec > 2) {
        window.setTimeout(() => {
          player.seekTo(positionSec);
        }, 700);
      }
    });
  }, [player, savedSession]);

  const handleDismissSavedSession = useCallback(() => {
    setSavedSession(null);
    try {
      localStorage.removeItem(LAST_SESSION_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, []);

  const handleShufflePlayTracks = useCallback(
    (tracks: Track[]) => {
      if (tracks.length === 0) return;
      const shuffled = [...tracks];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      void player.playTrack(shuffled[0], shuffled);
    },
    [player]
  );

  const handleCancelDownload = useCallback(
    (trackId: string) => {
      // Remove from pending queue if queued
      const queuedIdx = downloadQueueRef.current.findIndex((item) => item.track.id === trackId);
      if (queuedIdx >= 0) {
        const [removed] = downloadQueueRef.current.splice(queuedIdx, 1);
        removed.resolve(false);
      }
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
      setDownloadTracks((prev) => {
        const next = { ...prev };
        delete next[trackId];
        return next;
      });
      showToast('Unduhan offline dibatalkan.');
    },
    [showToast]
  );

  const pumpDownloadQueueRef = useRef<() => void>(() => {});

  const runSingleDownload = useCallback(
    async (track: Track, silent: boolean): Promise<boolean> => {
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

        await saveTrackOffline(
          track,
          bundle.audioBlob,
          bundle.artworkBlob,
          {
            syncedRaw: bundle.syncedLyricsRaw,
            plain: bundle.plainLyrics,
          },
          bundle.nativeByteSize
        );
        await refreshOfflineVault();

        downloadControllersRef.current.delete(track.id);
        setDownloads((prev) => {
          const next = { ...prev };
          delete next[track.id];
          return next;
        });
        setDownloadTracks((prev) => {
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
        setDownloadTracks((prev) => {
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
    [extraDataSaver, preferences.audioQuality, refreshOfflineVault, showToast]
  );

  pumpDownloadQueueRef.current = () => {
    while (
      activeDownloadsCountRef.current < MAX_CONCURRENT_DOWNLOADS &&
      downloadQueueRef.current.length > 0
    ) {
      const next = downloadQueueRef.current.shift()!;
      activeDownloadsCountRef.current += 1;
      void runSingleDownload(next.track, next.silent).then((ok) => {
        activeDownloadsCountRef.current = Math.max(0, activeDownloadsCountRef.current - 1);
        next.resolve(ok);
        pumpDownloadQueueRef.current();
      });
    }
  };

  const handleDownloadTrack = useCallback(
    async (track: Track, silent = false) => {
      if (
        offlineIds.has(track.id) ||
        downloads[track.id]?.status === 'downloading' ||
        downloads[track.id]?.status === 'queued'
      ) {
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

      setDownloadTracks((prev) => ({ ...prev, [track.id]: track }));
      setDownloads((prev) => ({
        ...prev,
        [track.id]: { trackId: track.id, progress: 0, status: 'queued' },
      }));

      return new Promise<boolean>((resolve) => {
        downloadQueueRef.current.push({ track, silent, resolve });
        pumpDownloadQueueRef.current();
      });
    },
    [
      downloads,
      offlineIds,
      offlineUsedBytes,
      preferences.offlineLimitMb,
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

  const handleToggleLike = useCallback(
    (track: Track) => {
      let becameLiked = false;
      updatePlaylists((prev) => {
        const res = toggleTrackLiked(prev, track);
        becameLiked = res.liked;
        return res.playlists;
      });
      showToast(
        becameLiked
          ? `"${track.title}" ditambahkan ke Disukai.`
          : `"${track.title}" dihapus dari Disukai.`
      );
    },
    [showToast, updatePlaylists]
  );

  const handleImportPublicUrl = useCallback(
    async (url: string): Promise<{ ok: boolean; message: string }> => {
      try {
        const imported = await importPublicPlaylist(url);
        const now = Date.now();
        const newPl: CustomPlaylist = {
          id: `pl-url-${now}-${Math.random().toString(36).slice(2, 6)}`,
          name: imported.name,
          description: imported.description,
          tracks: imported.tracks,
          createdAt: now,
          updatedAt: now,
        };
        updatePlaylists((prev) => [prev[0], newPl, ...prev.slice(1)].filter(Boolean));
        setSelectedPlaylistId(newPl.id);
        setActiveTab('playlists');
        showToast(
          `Playlist "${imported.name}" (${imported.tracks.length} lagu) berhasil diimpor.`
        );
        return { ok: true, message: 'Berhasil diimpor.' };
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Gagal mengimpor tautan playlist publik.';
        return { ok: false, message: msg };
      }
    },
    [showToast, updatePlaylists]
  );

  const handleDeletePlaylist = useCallback(
    (playlistId: string) => {
      updatePlaylists((prev) => prev.filter((pl) => pl.id !== playlistId || pl.isSystemLiked));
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

  const commandActions = useMemo<CommandAction[]>(() => {
    const firstRadio = CURATED_RADIO_STATIONS[0];
    return [
      {
        id: 'hub-wrapped-story',
        label: 'TAKT Wrapped Story (5 Slide)',
        subtitle: 'Lihat kilas balik musikmu, Lagu #1, Sonic Aura & ekspor Story 9:16',
        category: 'Studio & Lirik',
        icon: <TAKT_HUB_ICONS.Sparkles className="w-4 h-4" />,
        onSelect: () => setWrappedStoryOpen(true),
      },
      {
        id: 'hub-mood-compass',
        label: 'TAKT Mood Compass & Flow Session',
        subtitle: 'Kompas perasaan 2D interaktif + Flow Fokus 25m, Olahraga 45m & Tidur 30m',
        category: 'Pemutar & Audio',
        icon: <TAKT_HUB_ICONS.Sparkles className="w-4 h-4" />,
        onSelect: () => setMoodCompassOpen(true),
      },
      {
        id: 'hub-time-capsule',
        label: 'TAKT Time Capsule (Kapsul Waktu Musik)',
        subtitle: 'Kunci 1 lagu & catatan kenangan hingga tanggal spesial di masa depan',
        category: 'Studio & Lirik',
        icon: <TAKT_HUB_ICONS.Flame className="w-4 h-4" />,
        onSelect: () => setTimeCapsuleOpen(true),
      },
      {
        id: 'hub-soundcheck',
        label: 'TAKT Soundcheck & Ear-Safety Lab',
        subtitle: 'Uji stereo Kiri/Kanan, Sub-Bass 30–120Hz, Sweep 20Hz–20kHz & pengaman telinga',
        category: 'Pemutar & Audio',
        icon: <TAKT_HUB_ICONS.Sliders className="w-4 h-4" />,
        onSelect: () => setSoundcheckOpen(true),
      },
      {
        id: 'hub-eq',
        label: 'Equalizer, AutoEQ & DSP Pro',
        subtitle: '5-Band EQ, Slowed+Reverb, 8D Spatial, Ambience Mixer & A-B Loop',
        category: 'Pemutar & Audio',
        icon: <TAKT_HUB_ICONS.Sliders className="w-4 h-4" />,
        onSelect: () => setEqOpen(true),
      },
      {
        id: 'hub-studio',
        label: 'TAKT Studio — Poster Lirik & Video Klip',
        subtitle: 'Buat Story 9:16, 1:1 & Video WebM langsung di perangkat Anda',
        category: 'Studio & Lirik',
        icon: <TAKT_HUB_ICONS.Sparkles className="w-4 h-4" />,
        onSelect: () => setStudioOpen(true),
      },
      {
        id: 'hub-social',
        label: 'TAKT Sosial, DM, Streak Api & Lingkar',
        subtitle: 'Music Notes 24 jam, Pesan Aman, Dengar Bersama, Quiz & Kalender Musik',
        category: 'Sosial & Lingkar',
        icon: <TAKT_HUB_ICONS.Flame className="w-4 h-4" />,
        onSelect: () => setActiveTab('social'),
      },
      {
        id: 'hub-driving',
        label: 'Mode Berkendara (Driving Mode)',
        subtitle: 'Layar kontras tinggi dengan tombol ekstra besar >= 64px',
        category: 'Pemutar & Audio',
        icon: <TAKT_HUB_ICONS.Car className="w-4 h-4" />,
        onSelect: () => setDrivingOpen(true),
      },
      {
        id: 'hub-listen',
        label: 'TAKT Listen — Deteksi Lagu',
        subtitle: 'Kenali lagu lewat mikrofon atau potongan lirik',
        category: 'Pemutar & Audio',
        icon: <TAKT_HUB_ICONS.Mic className="w-4 h-4" />,
        onSelect: () => setListenOpen(true),
      },
      {
        id: 'hub-radio',
        label: `Putar Radio: ${firstRadio.name}`,
        subtitle: `Siaran langsung ${firstRadio.bitrateKbps} kbps (${firstRadio.tags.join(', ')})`,
        category: 'Pemutar & Audio',
        icon: <TAKT_HUB_ICONS.Radio className="w-4 h-4" />,
        onSelect: () => {
          void player.playTrack({
            id: firstRadio.id,
            title: firstRadio.name,
            artist: `Radio ${firstRadio.country}`,
            genre: firstRadio.tags[0] || 'Radio',
            duration: 3600,
            artworkUrl: null,
            streamUrl: firstRadio.streamUrl,
            source: 'radio',
          });
        },
      },
      {
        id: 'hub-dedupe-queue',
        label: 'Rapikan Antrean (Hapus Duplikat)',
        subtitle: 'Bersihkan trek ganda di antrean aktif menggunakan Queue Editor',
        category: 'Pemutar & Audio',
        icon: <TAKT_HUB_ICONS.Disc3 className="w-4 h-4" />,
        onSelect: () => {
          const editor = new QueueEditorController(player.queue, player.queueIndex);
          const snap = editor.getSnapshot();
          showToast(`Antrean terverifikasi (${snap.items.length} trek aktif).`);
          setQueueOpen(true);
        },
      },
      {
        id: 'hub-settings',
        label: 'Pengaturan, Cloud Sync & OAuth Vault',
        subtitle: 'Tema 4-Permukaan, Google/Spotify PKCE, Cadangan AES-GCM & Wrapped',
        category: 'Pengaturan',
        icon: <TAKT_HUB_ICONS.Palette className="w-4 h-4" />,
        onSelect: () => setSettingsOpen(true),
      },
    ];
  }, [player, showToast]);

  return (
    <div className="relative min-h-screen bg-[#090909] text-[#FFFFFF] flex flex-col overflow-x-hidden">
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
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onOpenSocial={() => setActiveTab('social')}
        onOpenStudio={() => setStudioOpen(true)}
        onOpenDriving={() => setDrivingOpen(true)}
        onReplayIntro={handleReplayIntro}
      />

      {/* Main Content Workspace */}
      <div className="relative z-10 md:pl-[236px] flex-1 flex flex-col min-w-0">
        {/* Offline Banner */}
        {!isOnline && (
          <div className="border-b border-white/[0.06] bg-[#141414]/90 backdrop-blur-md px-4 sm:px-8 py-2.5 flex items-center justify-between gap-3 text-xs">
            <span className="inline-flex items-center gap-2 font-medium text-[#FFFFFF]">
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

        {/* Actionable Playback Error Banner */}
        {player.error && (
          <div className="border-b border-amber-400/30 bg-[#141414]/95 px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-[#FFFFFF] flex-1 min-w-[200px]">{player.error}</span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void player.retryCurrentTrack()}
                className="h-7 px-2.5 rounded-full bg-[var(--takt-accent)] text-[#090909] font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Coba lagi</span>
              </button>
              {player.loadingTimedOut && (
                <button
                  type="button"
                  onClick={() => void player.extendLoadingTimeout(30)}
                  className="h-7 px-2.5 rounded-full bg-white/[0.1] hover:bg-white/[0.16] border border-[var(--takt-accent)]/35 text-[var(--takt-accent)] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Tambah waktu +30 dtk</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void player.playAlternateVersion()}
                className="h-7 px-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <Radio className="w-3 h-3 text-[var(--takt-accent)]" />
                <span>Putar versi lain</span>
              </button>
              <button
                type="button"
                onClick={player.clearError}
                aria-label="Tutup pesan kesalahan"
                className="text-[#A1A1AA] hover:text-[#FFFFFF] cursor-pointer ml-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Main Canvas with safe mobile bottom padding for floating glass pill nav + mini player */}
        <main
          className={`flex-1 w-full max-w-none lg:max-w-[1440px] mx-auto px-4 md:px-8 pt-3 md:pt-6 ${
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
                  updatedAt={homeUpdatedAt}
                  onlineFailed={homeOnlineFailed}
                  isOnline={isOnline}
                  extraDataSaver={extraDataSaver}
                  audioQuality={preferences.audioQuality}
                  currentTrack={player.currentTrack}
                  isPlaying={player.isPlaying}
                  offlineIds={offlineIds}
                  likedIds={likedIds}
                  downloads={downloads}
                  listenerName={userProfile?.name || preferences.listenerName}
                  userAvatarUrl={userProfile?.avatarUrl}
                  isLoggedIn={Boolean(userProfile)}
                  language={preferences.language}
                  regionCode={preferences.regionCode}
                  activeCategoryMode={searchFilterMode}
                  savedSession={savedSession}
                  onResumeSavedSession={handleResumeSavedSession}
                  onDismissSavedSession={handleDismissSavedSession}
                  onRegionChange={(code) => handleUpdatePreferences({ regionCode: code })}
                  onRefresh={() => setHomeRefreshNonce((n) => n + 1)}
                  onPlayTrack={player.playTrack}
                  onTogglePlayPause={player.togglePlayPause}
                  onToggleLike={handleToggleLike}
                  onDownloadTrack={(t) => handleDownloadTrack(t)}
                  onOpenContextMenu={setContextTrack}
                  onGoExplore={() => setActiveTab('search')}
                  onSelectCategory={handleHomeSelectCategory}
                  onSelectMoodActivity={(q, mode) => {
                    setSearchFilterMode(mode);
                    setSearchInput(q);
                    setDebouncedQuery(q);
                    setActiveTab('search');
                  }}
                  onOpenQueue={() => setQueueOpen(true)}
                  onOpenEq={() => setEqOpen(true)}
                  onOpenSettings={(focus) => {
                    setSettingsFocusSection(focus ?? null);
                    setSettingsOpen(true);
                  }}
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
                  isLoadingMore={searchLoadingMore}
                  hasMore={Boolean(searchNextPageToken)}
                  allSourcesFailed={searchAllFailed}
                  fromCache={searchFromCache}
                  isOnline={isOnline}
                  extraDataSaver={extraDataSaver}
                  audioQuality={preferences.audioQuality}
                  currentTrack={player.currentTrack}
                  isPlaying={player.isPlaying}
                  offlineIds={offlineIds}
                  likedIds={likedIds}
                  downloads={downloads}
                  searchHistory={searchHistory}
                  language={preferences.language}
                  inputRef={searchInputRef}
                  onSelectHistory={(term) => {
                    setSearchInput(term);
                    setDebouncedQuery(term);
                  }}
                  onRemoveHistory={(term) => setSearchHistory(removeSearchHistoryItem(term))}
                  onClearHistory={handleClearSearchHistory}
                  onLoadMore={handleLoadMoreSearch}
                  onRetrySearch={() => setSearchRetryNonce((n) => n + 1)}
                  onOpenDiagnostics={() => {
                    setSettingsFocusSection('diagnostics');
                    setSettingsOpen(true);
                  }}
                  onOpenListen={() => setListenOpen(true)}
                  onPlayTrack={player.playTrack}
                  onShufflePlay={handleShufflePlayTracks}
                  onAddToQueue={(t) => {
                    player.addToQueue(t);
                    showToast(`"${t.title}" ditambahkan ke antrean.`);
                  }}
                  onToggleLike={handleToggleLike}
                  onTogglePlayPause={player.togglePlayPause}
                  onDownloadTrack={(t) => handleDownloadTrack(t)}
                  onOpenContextMenu={setContextTrack}
                  onQuickExploreMood={handleQuickExploreMood}
                  onOpenArtist={setSelectedArtistName}
                />
              )}

              {activeTab === 'playlists' && (
                <Suspense
                  fallback={
                    <div className="space-y-4 py-4 animate-pulse">
                      <div className="h-8 w-44 rounded-full bg-[#141414]" />
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                        <div className="h-44 rounded-[24px] bg-[#141414]" />
                        <div className="h-44 rounded-[24px] bg-[#141414]" />
                      </div>
                    </div>
                  }
                >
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
                    onImportPublicUrl={handleImportPublicUrl}
                    onPlayTrack={player.playTrack}
                    onTogglePlayPause={player.togglePlayPause}
                    onDownloadTrack={(t) => handleDownloadTrack(t)}
                    onBatchDownloadPlaylist={handleDownloadAllPlaylist}
                    onOpenContextMenu={setContextTrack}
                    showCreateModal={showCreatePlaylistModal}
                    onSetShowCreateModal={setShowCreatePlaylistModal}
                  />
                </Suspense>
              )}

              {activeTab === 'social' && (
                <Suspense
                  fallback={
                    <div className="space-y-4 py-8 px-6 animate-pulse">
                      <div className="h-8 w-44 rounded-full bg-[#141414]" />
                      <div className="h-64 rounded-[26px] bg-[#141414]" />
                    </div>
                  }
                >
                  <SocialHubView
                    player={player}
                    userProfile={userProfile}
                    onUserProfileChange={setUserProfile}
                    recentTracks={recentlyPlayed}
                    initialMomentText={pendingDmMomentText}
                    onClearInitialMoment={() => setPendingDmMomentText(null)}
                    onPlayTrack={(t) => void player.playTrack(t)}
                    onOpenAuthSettings={() => setSettingsOpen(true)}
                    onOpenWrappedStory={() => setWrappedStoryOpen(true)}
                  />
                </Suspense>
              )}

              {activeTab === 'offline' && (
                <Suspense
                  fallback={
                    <div className="space-y-4 py-4 animate-pulse">
                      <div className="h-8 w-44 rounded-full bg-[#141414]" />
                      <div className="h-44 rounded-[26px] bg-[#141414]" />
                    </div>
                  }
                >
                  <OfflineDeckView
                    offlineTracks={offlineTracks}
                    isOnline={isOnline}
                    extraDataSaver={extraDataSaver}
                    dataStats={dataStats}
                    offlineLimitMb={preferences.offlineLimitMb}
                    currentTrack={player.currentTrack}
                    isPlaying={player.isPlaying}
                    isSavingStarter={isSavingStarter}
                    downloads={downloads}
                    downloadTracks={downloadTracks}
                    onCancelDownload={handleCancelDownload}
                    onPlayTrack={player.playTrack}
                    onTogglePlayPause={player.togglePlayPause}
                    onDeleteOfflineTrack={handleDeleteOffline}
                    onClearAllOffline={handleClearAllOffline}
                    onSaveStarterPack={handleSaveStarterPack}
                    onClearApiCache={handleClearApiCache}
                    onOpenContextMenu={setContextTrack}
                    onRefreshOffline={() => void refreshOfflineVault()}
                    cacheClearedMsg={cacheClearedMsg}
                  />
                </Suspense>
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
        isLiked={Boolean(player.currentTrack && likedIds.has(player.currentTrack.id))}
        offlineIds={offlineIds}
        downloadState={player.currentTrack ? downloads[player.currentTrack.id] : undefined}
        language={preferences.language}
        videoMode={preferences.videoMode}
        onUpdateVideoMode={(mode) => handleUpdatePreferences({ videoMode: mode })}
        onDownloadTrack={(t) => handleDownloadTrack(t)}
        onCancelDownload={handleCancelDownload}
        onToggleLike={handleToggleLike}
        onOpenQueue={() => setQueueOpen(true)}
        onOpenEq={() => setEqOpen(true)}
        onOpenContextMenu={setContextTrack}
        onFindSimilarByPsychology={handleFindSimilarByPsychology}
        onShareTrack={handleShareTrack}
        onOpenStudio={(pickedLines) => {
          setStudioCustomLyrics(pickedLines && pickedLines.length > 0 ? pickedLines : null);
          setStudioOpen(true);
        }}
        onOpenSocial={() => {
          setIslandExpanded(false);
          setActiveTab('social');
        }}
        onShareMomentToDm={(moment) => {
          setIslandExpanded(false);
          setPendingDmMomentText(
            `Momen "${moment.note}" di ${moment.title} — ${moment.artist}`
          );
          setActiveTab('social');
        }}
        onOpenDriving={() => setDrivingOpen(true)}
        onOpenArtist={setSelectedArtistName}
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
      {listenOpen && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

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
      {eqOpen && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

      {/* Play Queue Drawer */}
      <QueueDrawer
        open={queueOpen}
        player={player}
        offlineIds={offlineIds}
        seedTrackTitle={smartQueueSeedTitle}
        refreshingSmartQueue={refreshingSmartQueue}
        onRefreshSmartQueue={() => void handleRefreshSmartQueue()}
        onToast={showToast}
        onClose={() => setQueueOpen(false)}
      />

      {/* TAKT v5.0: Wrapped Story 5-Slide Showcase & First-Run Onboarding Mini */}
      {wrappedStoryOpen && (
        <Suspense fallback={null}>
          <WrappedStoryModal
            open={wrappedStoryOpen}
            listenerName={userProfile?.name || preferences.listenerName || 'Pendengar TAKT'}
            recentTracks={recentlyPlayed}
            onClose={() => setWrappedStoryOpen(false)}
            onPlayTrack={(t) => {
              setWrappedStoryOpen(false);
              void player.playTrack(t);
            }}
          />
        </Suspense>
      )}

      {!showSplash && onboardingOpen && (
        <OnboardingMiniModal
          open={onboardingOpen}
          onDismiss={() => setOnboardingOpen(false)}
        />
      )}

      {/* TAKT v5.0 SIGNATURE MODALS: Mood Compass, Time Capsule & Soundcheck Lab */}
      {moodCompassOpen && (
        <Suspense fallback={null}>
          <MoodCompassModal
            open={moodCompassOpen}
            catalog={[...recentlyPlayed, ...playlists.flatMap((pl) => pl.tracks)]}
            onClose={() => setMoodCompassOpen(false)}
            onPlayQueue={(tracks, flowLabel) => {
              if (tracks.length > 0) {
                void player.playTrack(tracks[0], tracks);
                if (flowLabel) showToast(`${flowLabel} dimulai (${tracks.length} lagu).`);
              }
            }}
          />
        </Suspense>
      )}

      {timeCapsuleOpen && (
        <Suspense fallback={null}>
          <TimeCapsuleModal
            open={timeCapsuleOpen}
            currentTrack={player.currentTrack}
            onClose={() => setTimeCapsuleOpen(false)}
            onPlayTrack={(t) => void player.playTrack(t)}
          />
        </Suspense>
      )}

      {soundcheckOpen && (
        <Suspense fallback={null}>
          <SoundcheckModal
            open={soundcheckOpen}
            safeListeningEnabled={preferences.safeListeningEnabled !== false}
            onToggleSafeListening={() =>
              handleUpdatePreferences({
                safeListeningEnabled: preferences.safeListeningEnabled === false,
              })
            }
            listeningMinutesToday={Math.round(
              recentlyPlayed.reduce((acc, t) => acc + (t.duration || 180), 0) / 60
            )}
            onClose={() => setSoundcheckOpen(false)}
          />
        </Suspense>
      )}

      {/* TAKT v4.5: Full-Screen Artist & Album Universe */}
      {selectedArtistName && (
        <Suspense fallback={null}>
          <ArtistProfileView
            artistName={selectedArtistName}
            localCatalog={[...recentlyPlayed, ...playlists.flatMap((pl) => pl.tracks)]}
            onClose={() => setSelectedArtistName(null)}
            onPlayTrack={(t, list) => {
              void player.playTrack(t, list);
            }}
            onSelectArtist={setSelectedArtistName}
            onSearchAlbum={(q) => {
              setSearchInput(q);
              setActiveTab('search');
            }}
          />
        </Suspense>
      )}

      {/* TAKT v4.1 OMEGA LIVE: Command Palette (Ctrl+K) */}
      {commandPaletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette
            open={commandPaletteOpen}
            onClose={() => setCommandPaletteOpen(false)}
            actions={commandActions}
          />
        </Suspense>
      )}

      {/* TAKT v4.1 OMEGA LIVE: Driving / Car Mode */}
      {drivingOpen && (
        <Suspense fallback={null}>
          <DrivingModeModal
            open={drivingOpen}
            track={player.currentTrack}
            isPlaying={player.isPlaying}
            currentTime={player.currentTime}
            duration={player.duration}
            isLiked={Boolean(player.currentTrack && likedIds.has(player.currentTrack.id))}
            onClose={() => setDrivingOpen(false)}
            onTogglePlay={player.togglePlayPause}
            onNext={player.nextTrack}
            onPrev={player.prevTrack}
            onToggleLike={
              player.currentTrack
                ? () => handleToggleLike(player.currentTrack!)
                : undefined
            }
          />
        </Suspense>
      )}

      {/* TAKT v4.3: TAKT Studio (Kartu Lirik, Poster 1-5 Lagu, Foto Depth Cutout, 15s Video) */}
      {studioOpen && (
        <Suspense fallback={null}>
          <TaktStudioModal
            open={studioOpen}
            trackTitle={player.currentTrack?.title || 'TAKT Audio'}
            artist={player.currentTrack?.artist || 'Pendengar TAKT'}
            currentTrack={player.currentTrack}
            availableTracks={[
              ...recentlyPlayed,
              ...playlists.flatMap((pl) => pl.tracks),
            ]}
            defaultLyrics={
              studioCustomLyrics ||
              player.lyrics?.synced?.slice(0, 4).map((l) => l.text) || [
                'Dengarkan musik tanpa batas',
                'Dengan ruang gelap hangat TAKT',
              ]
            }
            playback={{
              isPlaying: player.isPlaying,
              duration: player.duration,
              syncedLyrics: player.lyrics?.synced ?? [],
              getPlaybackTime: player.getPlaybackTime,
              seekTo: player.seekTo,
              togglePlayPause: player.togglePlayPause,
              getAnalyserNode: player.getAnalyserNode,
              getAudioCaptureStream: player.getAudioCaptureStream,
            }}
            onClose={() => {
              setStudioOpen(false);
              setStudioCustomLyrics(null);
            }}
          />
        </Suspense>
      )}

      {/* TAKT Sosial & DM is now a full-screen primary page (activeTab === 'social') */}

      {/* Settings & Personalization Modal */}
      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            open={settingsOpen}
            onClose={() => {
              setSettingsOpen(false);
              setSettingsFocusSection(null);
            }}
            preferences={preferences}
            onUpdatePreferences={handleUpdatePreferences}
            extraDataSaver={extraDataSaver}
            onToggleExtraDataSaver={handleToggleExtraDataSaver}
            offlineUsedBytes={offlineUsedBytes}
            sessionBytes={totalSessionBytes}
            onClearApiCache={handleClearApiCache}
            onClearSearchHistory={handleClearSearchHistory}
            onReplayIntro={handleReplayIntro}
            onOpenEq={() => setEqOpen(true)}
            userProfile={userProfile}
            onUserProfileChange={setUserProfile}
            initialFocusSection={settingsFocusSection}
            playbackDiagnostics={{
              activeEngineKind: player.activeEngineKind,
              queueParityInSync: player.queueParityInSync,
              consecutiveNativeFailures: player.consecutiveNativeFailures,
              lastStateGuard: player.lastStateGuard,
              failedTracks: player.failedTracks,
            }}
          />
        </Suspense>
      )}

      {/* Contextual Android Notification Permission Banner (shown once after first playback, dismissible) */}
      {player.notificationPermissionBanner.visible && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-4 right-4 sm:left-auto sm:right-6 z-[81] sm:max-w-sm rounded-2xl takt-glass border border-amber-400/35 px-4 py-3 text-xs text-[#FFFFFF] shadow-[0_14px_40px_rgba(0,0,0,0.75)] flex items-center justify-between gap-3 ${
            hasCurrentTrack ? 'bottom-[216px] md:bottom-36' : 'bottom-[142px] md:bottom-20'
          }`}
        >
          <span className="leading-snug">
            {player.notificationPermissionBanner.permanentlyDenied
              ? 'Izin notifikasi mati. Buka Pengaturan agar kontrol layar kunci tampil.'
              : 'Izinkan notifikasi agar kontrol pemutar tampil di layar kunci.'}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (player.notificationPermissionBanner.permanentlyDenied) {
                  player.openNativeAppSettings();
                } else {
                  void player.requestNotificationPermission();
                }
              }}
              className="px-3 py-1.5 rounded-full bg-[var(--takt-accent)] text-[#090909] font-semibold cursor-pointer"
            >
              {player.notificationPermissionBanner.permanentlyDenied ? 'Pengaturan' : 'Izinkan'}
            </button>
            <button
              type="button"
              onClick={player.dismissNotificationBanner}
              aria-label="Tutup banner izin notifikasi"
              className="px-2 py-1.5 rounded-full bg-white/[0.08] text-white/75 hover:text-white cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* One-tap In-App Battery Exemption Banner (shown once after playback starts if OS restricts background) */}
      {!player.notificationPermissionBanner.visible && player.batteryOptimizationBannerVisible && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-4 right-4 sm:left-auto sm:right-6 z-[81] sm:max-w-sm rounded-2xl takt-glass border border-[var(--takt-accent)]/35 px-4 py-3 text-xs text-[#FFFFFF] shadow-[0_14px_40px_rgba(0,0,0,0.75)] flex items-center justify-between gap-3 ${
            hasCurrentTrack ? 'bottom-[216px] md:bottom-36' : 'bottom-[142px] md:bottom-20'
          }`}
        >
          <span className="leading-snug">
            Izinkan TAKT berjalan di latar belakang agar lagu tidak berhenti saat layar mati.
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                void player.requestBatteryExemptionFromBanner();
              }}
              className="px-3 py-1.5 rounded-full bg-[var(--takt-accent)] text-[#090909] font-semibold cursor-pointer"
            >
              Izinkan
            </button>
            <button
              type="button"
              onClick={player.dismissBatteryBanner}
              className="px-2 py-1.5 rounded-full bg-white/[0.08] text-white/75 hover:text-white cursor-pointer"
            >
              Nanti
            </button>
          </div>
        </div>
      )}

      {/* Service Worker Auto-Update Toast */}
      {swUpdateReload && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-4 right-4 sm:left-auto sm:right-6 z-[82] sm:max-w-sm rounded-full takt-glass border border-[var(--takt-accent)]/40 px-4 py-2.5 text-xs text-[#FFFFFF] shadow-[0_14px_40px_rgba(0,0,0,0.75)] flex items-center justify-between gap-3 ${
            hasCurrentTrack ? 'bottom-[216px] md:bottom-36' : 'bottom-[142px] md:bottom-20'
          }`}
        >
          <span className="pl-1">Versi baru tersedia — muat ulang</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => swUpdateReload()}
              className="h-7 px-3 rounded-full bg-[var(--takt-accent)] text-[#090909] font-semibold text-[11px] cursor-pointer"
            >
              Muat ulang
            </button>
            <button
              type="button"
              onClick={() => setSwUpdateReload(null)}
              aria-label="Tutup pemberitahuan pembaruan"
              className="text-white/55 hover:text-[#FFFFFF] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Floating Glass Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-4 right-4 sm:left-auto sm:right-6 z-[80] sm:max-w-sm rounded-full takt-glass px-4 py-3 text-xs text-[#FFFFFF] shadow-[0_14px_40px_rgba(0,0,0,0.65)] flex items-center justify-between gap-3 ${
            hasCurrentTrack ? 'bottom-[162px] md:bottom-24' : 'bottom-[88px] md:bottom-6'
          }`}
        >
          <span className="pl-1">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup notifikasi"
            className="text-white/55 hover:text-[#FFFFFF] shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
