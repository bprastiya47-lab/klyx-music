import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { AnimatePresence, motion } from 'motion/react';
import { Radio, RefreshCw, WifiOff, X } from 'lucide-react';
import { BUILTIN_STUDIO_TRACKS, synthesizeStudioTrackBlob } from './audio/builtinCatalog';
import { DynamicIslandPlayer } from './components/DynamicIslandPlayer';
import { FloatingTopBar, type TopBarCategory } from './components/FloatingTopBar';
import { HomeView, type SavedSessionResume } from './components/HomeView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { QueueDrawer } from './components/QueueDrawer';
import { SearchView } from './components/SearchView';
import { SplashIntro } from './components/SplashIntro';
import { EntryGateScreen } from './components/EntryGateScreen';
import { XKilatLoader } from './components/XKilatLoader';
import { TrackContextMenu } from './components/TrackContextMenu';
import { FestivalLiveBackdrop } from './components/FestivalLiveBackdrop';
import { APP_VERSION, BRAND, isAcceptedNativeScheme } from './brand/brand';
import { startVersionAutoCheck } from './services/autoUpdater';
import {
  applyFullAppFestivalTheme,
  hasBirthdayCelebratedThisYear,
  isBirthdayToday,
  markBirthdayCelebratedThisYear,
  resolveActiveFestivalTheme,
} from './utils/festivalThemes';
import {
  loadLastIntroVersion,
  markIntroVersionSeen,
  resolveStartupIntroMode,
  type ResolvedIntroMode,
} from './brand/introState';
import {
  clearEntryChoice,
  hasHandledGuestBackupPrompt,
  loadEntryChoice,
  markGuestBackupPromptHandled,
  resolveEntryView,
  saveEntryChoice,
  shouldOfferGuestBackup,
  type EntryChoice,
} from './services/auth/entryGate';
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
  rankSmartQueueCandidates,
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
  applyNightComfortAttribute,
  loadAppPreferences,
  saveAppPreferences,
  type AppPreferences,
} from './utils/appPreferences';
import {
  getLongTrackResumePosition,
  saveLongTrackResumePosition,
} from './player/dspPro';
import {
  clearApiCache,
  dataTracker,
  loadExtraDataSaver,
  saveExtraDataSaver,
} from './utils/dataTracker';
import { analyzeTrackPsychology } from './utils/musicPsychology';
import { dedupeHomeTracks } from './utils/homeCuration';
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
import {
  buildVoiceDeduplicatedQueue,
  shouldAppendInfiniteSmartQueue,
  shouldAutoPopulateSmartQueue,
} from './player/queueController';
import { loadListenHistory } from './services/listenHistory';
import { CURATED_RADIO_STATIONS } from './services/sources/providers/radioAndPodcast';
import { formatSanitizedTrackDiagnostic } from './services/sources/registry';
import { recordWrappedEvent } from './services/wrappedStore';
import {
  handleOAuthCallback,
  loadUserAuthProfile,
  saveUserAuthProfile,
  type UserAuthProfile,
} from './services/auth/oauthManager';
import { useAuthState } from './services/auth/authState';
import {
  extractProfileMetaFromSession,
  supabase,
} from './services/social/supabaseClient';
import { TAKT_HUB_ICONS, type CommandAction } from './features/v9/core/commandTypes';
import {
  applyDynamicAlbumAppTheme,
  enforceGlobalViewportLock,
  evaluateSmartPowerAndNetworkState,
  subscribeSmartPowerAndNetwork,
} from './features/v9/core/themeAndPowerEngine';
import {
  loadCrashRecoverySnapshot,
  markCleanSessionExit,
  movePlaylistToTrash,
  restorePlaylistFromTrash,
  saveCrashRecoverySnapshot,
} from './features/v9/core/ergonomicsEngine';
import {
  blockTrack,
  filterBlockedTracks,
  type BlockMode,
} from './features/v10/songBlocker/blockerEngine';
import {
  createVoiceXController,
  detectVoiceAudioRoute,
  isVoiceRecognitionSupported,
  loadAutoListenFollowUpEnabled,
  loadHandsFreeVoiceEnabled,
  loadVoiceTtsEnabled,
  saveAutoListenFollowUpEnabled,
  saveHandsFreeVoiceEnabled,
  saveVoiceTtsEnabled,
  type VoiceAudioRouteInfo,
  type VoiceEngineStatus,
  type VoiceXController,
} from './features/v10/voiceBot/voiceEngine';
import {
  buildVoiceConfirmationText,
  speakVoiceFeedback,
  stopVoiceFeedback,
} from './features/v10/voiceBot/voiceFeedback';
import { parseVoiceIntent, type ParsedVoiceIntent } from './features/v10/voiceBot/intentParser';
import {
  appendCurhatTurn,
  generateContextualCurhatReply,
  pickWakeGreeting,
  type CurhatTurn,
} from './features/v10/voiceBot/curhatEngine';
import {
  cancelNativeVoiceListening,
  getNativeScreenOffVoiceStatus,
  isAndroidScreenOffVoiceSupported,
  mapNativeRouteToVoiceAudioRoute,
  requestAndroidBatteryOptimizationExemption,
  startNativeScreenOffVoiceStandby,
  stopNativeScreenOffVoiceStandby,
  subscribeNativeVoiceCommands,
  subscribeNativeVoicePartial,
  subscribeNativeVoiceStatus,
  triggerNativeScreenOffVoiceListening,
} from './features/v10/voiceBot/nativeVoiceBridge';
import {
  VoiceOrbOverlay,
  type CurhatCompanionState,
} from './features/v10/voiceBot/VoiceOrbOverlay';
import { DesktopMiniWidget } from './components/DesktopMiniWidget';
import {
  DEFAULT_WIDGET_MOODS,
  dispatchWidgetAction,
  downscaleArtworkToThumbnailBase64,
  extractActiveLyricWindow,
  initNativeWidgetActionListeners,
  isElectronDesktopRuntime,
  parseWidgetDeepLink,
  subscribeWidgetActions,
  syncWidgetSnapshotEventDriven,
  useWidgetPrefs,
  type WidgetActionPayload,
} from './features/v10/widgets/widgetBridge';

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
const SongClipStoryComposerModal = lazy(() =>
  import('./components/SongClipStoryComposerModal').then((m) => ({
    default: m.SongClipStoryComposerModal,
  }))
);
const StoryViewerModal = lazy(() =>
  import('./components/StoryViewerModal').then((m) => ({ default: m.StoryViewerModal }))
);
import {
  loadKlyxStories,
  reactToKlyxStory,
  replyToKlyxStory,
  type KlyxStoryItem,
} from './services/social/storyStore';
const BirthdayCelebrationModal = lazy(() =>
  import('./components/BirthdayCelebrationModal').then((m) => ({
    default: m.BirthdayCelebrationModal,
  }))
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
const ProfileModal = lazy(() =>
  import('./components/ProfileModal').then((m) => ({ default: m.ProfileModal }))
);
const SocialHubView = lazy(() =>
  import('./components/SocialHubView').then((m) => ({ default: m.SocialHubView }))
);
const KlyxListenModal = lazy(() =>
  import('./components/KlyxListenModal').then((m) => ({ default: m.KlyxListenModal }))
);
const KlyxStudioModal = lazy(() =>
  import('./components/KlyxStudioModal').then((m) => ({ default: m.KlyxStudioModal }))
);
const VolumeBoosterModal = lazy(() =>
  import('./components/VolumeBoosterModal').then((m) => ({ default: m.VolumeBoosterModal }))
);
const KlyxCamModal = lazy(() =>
  import('./components/KlyxCamModal').then((m) => ({ default: m.KlyxCamModal }))
);

function ModalSuspenseFallback({ label = 'Memuat...' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className="fixed inset-0 z-[95] flex items-center justify-center bg-[#060606]/65 backdrop-blur-sm"
    >
      <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#0A0A0A]/90 px-4 py-3 shadow-2xl">
        <XKilatLoader variant="mini" size={18} />
        <span className="text-xs font-medium text-white/85">{label}</span>
      </div>
    </div>
  );
}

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

  // KLYX v6 3-mode Intro (full 3s / short 1.2s / reduced 0.6s / off 0s)
  const [introModeResolved, setIntroModeResolved] = useState<ResolvedIntroMode>(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return resolveStartupIntroMode({
      preference: loadAppPreferences().introMode ?? 'short',
      lastSeenVersion: loadLastIntroVersion(),
      currentVersion: APP_VERSION,
      reducedMotion: prefersReduced,
    });
  });
  const [showSplash, setShowSplash] = useState<boolean>(() => introModeResolved !== 'off');
  const [splashKey, setSplashKey] = useState(0);

  // KLYX v6 Front Door + Guest Mode persistent state (K13-K18)
  const [entryChoice, setEntryChoice] = useState<EntryChoice>(() => loadEntryChoice());
  const prevEntryChoiceRef = useRef<EntryChoice>(entryChoice);
  const [guestBackupDialogOpen, setGuestBackupDialogOpen] = useState(false);

  // Primary 4-tab navigation: Home, Search, Playlists, Offline Deck
  const [activeTab, setActiveTab] = useState<NavTab>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'home'
  );

  // Overlays & Modals
  const [islandExpanded, setIslandExpanded] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [eqOpen, setEqOpen] = useState(false);
  const [boosterOpen, setBoosterOpen] = useState(false);
  const [highBoostConfirmed, setHighBoostConfirmed] = useState(false);
  const [camOpen, setCamOpen] = useState(false);
  const [listenOpen, setListenOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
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
  const [birthdayOpen, setBirthdayOpen] = useState(false);
  const [simulateBirthdayActive, setSimulateBirthdayActive] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(() => shouldShowOnboarding());
  const [userProfile, setUserProfile] = useState<UserAuthProfile | null>(() => loadUserAuthProfile());
  const [settingsFocusSection, setSettingsFocusSection] = useState<'diagnostics' | null>(null);
  const [batteryState, setBatteryState] = useState<{ level: number | null; charging: boolean | null }>({
    level: null,
    charging: null,
  });
  const [undoToast, setUndoToast] = useState<{ message: string; onUndo: () => void } | null>(null);
  const undoToastTimerRef = useRef<number | null>(null);

  const showUndoToast = useCallback((message: string, onUndo: () => void) => {
    if (undoToastTimerRef.current) window.clearTimeout(undoToastTimerRef.current);
    setUndoToast({ message, onUndo });
    undoToastTimerRef.current = window.setTimeout(() => {
      setUndoToast(null);
      undoToastTimerRef.current = null;
    }, 5000);
  }, []);

  const activeFestival = useMemo(
    () =>
      resolveActiveFestivalTheme({
        autoEnabled: preferences.autoFestivalTheme !== false,
        previewMode: preferences.festivalThemePreview || 'auto',
        birthDate: preferences.birthDate,
        simulateBirthday: simulateBirthdayActive,
        listenerName: userProfile?.name || preferences.listenerName || 'Pendengar',
      }),
    [
      preferences.autoFestivalTheme,
      preferences.birthDate,
      preferences.festivalThemePreview,
      preferences.listenerName,
      simulateBirthdayActive,
      userProfile?.name,
    ]
  );

  // Pillar 1 & 3: Inject Full-App Celebration Theme tokens + Night Comfort Mode + Native StatusBar
  useEffect(() => {
    const nightDimmed = applyNightComfortAttribute(preferences.nightComfortMode ?? 'auto');
    applyFullAppFestivalTheme(activeFestival, {
      surfaceTheme: preferences.surfaceTheme,
      nightDimmed,
    });
  }, [activeFestival, preferences.nightComfortMode, preferences.surfaceTheme]);

  // Monitor battery & cellular network state for Smart Battery & Network Saver (v9 Feature 3)
  const [networkSnapshot, setNetworkSnapshot] = useState<{
    effectiveConnectionType: string | null;
    downlinkMbps: number | null;
    saveData: boolean;
  }>({ effectiveConnectionType: null, downlinkMbps: null, saveData: false });

  useEffect(() => {
    enforceGlobalViewportLock();
    return subscribeSmartPowerAndNetwork((snap) => {
      setBatteryState({ level: snap.batteryLevel, charging: snap.batteryCharging });
      setNetworkSnapshot({
        effectiveConnectionType: snap.effectiveConnectionType,
        downlinkMbps: snap.downlinkMbps,
        saveData: snap.saveData,
      });
    });
  }, []);

  const smartPowerDecision = useMemo(
    () =>
      evaluateSmartPowerAndNetworkState({
        batteryLevel: batteryState.level,
        batteryCharging: batteryState.charging,
        effectiveConnectionType: networkSnapshot.effectiveConnectionType,
        downlinkMbps: networkSnapshot.downlinkMbps,
        saveData: networkSnapshot.saveData,
        userPreferredQuality: preferences.audioQuality,
      }),
    [batteryState.charging, batteryState.level, networkSnapshot, preferences.audioQuality]
  );

  // Automatic once-per-year birthday celebration trigger
  useEffect(() => {
    if (showSplash) return;
    if (isBirthdayToday(preferences.birthDate) && !hasBirthdayCelebratedThisYear()) {
      markBirthdayCelebratedThisYear();
      setBirthdayOpen(true);
    }
  }, [preferences.birthDate, showSplash]);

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

  // KLYX Playable Song-Clip Stories
  const [klyxStories, setKlyxStories] = useState<KlyxStoryItem[]>(() => loadKlyxStories());
  const [storyComposerState, setStoryComposerState] = useState<{
    open: boolean;
    track: Track | null;
    wrappedBadge?: string | null;
  }>({ open: false, track: null, wrappedBadge: null });
  const [storyViewerState, setStoryViewerState] = useState<{ open: boolean; index: number }>({
    open: false,
    index: 0,
  });

  // Full-Length Global Progressive Search State + Pagination
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeTopCategory, setActiveTopCategory] = useState<TopBarCategory>('all');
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

  // Toast feedback, Track Diagnostic modal & Service Worker auto-update prompt
  const [toast, setToast] = useState<string | null>(null);
  const [trackDiagOpen, setTrackDiagOpen] = useState(false);
  const [swUpdateReload, setSwUpdateReload] = useState<(() => void) | null>(null);
  const [desktopUpdate, setDesktopUpdate] = useState<{
    status: 'available' | 'downloading' | 'downloaded';
    version?: string;
    percent?: number;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const desktopBridge = (
      window as unknown as {
        taktDesktop?: {
          onUpdaterEvent?: (
            cb: (ev: { status?: string; version?: string; percent?: number }) => void
          ) => () => void;
        };
      }
    ).taktDesktop;
    if (!desktopBridge?.onUpdaterEvent) return;
    return desktopBridge.onUpdaterEvent((ev) => {
      if (ev.status === 'available' || ev.status === 'downloading' || ev.status === 'downloaded') {
        setDesktopUpdate({
          status: ev.status,
          version: ev.version,
          percent: ev.percent,
        });
      } else if (ev.status === 'error') {
        setDesktopUpdate(null);
      }
    });
  }, []);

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

  const authState = useAuthState();

  // Handle real OAuth redirects (root `/`, `/auth/callback`, native Android `takt://auth` + cold start, Electron `takt://auth`)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const processOAuthUrl = (urlStr: string, cleanHistory: boolean) => {
      void handleOAuthCallback(urlStr).then((res) => {
        const landedOnCallback =
          cleanHistory && window.location.pathname.endsWith('/auth/callback');
        if (!res.handled) {
          if (landedOnCallback) {
            try {
              window.history.replaceState({}, document.title, '/');
            } catch {
              // Ignore history restriction
            }
          }
          return;
        }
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

    // Electron Desktop custom protocol `takt://auth` or `klyx://auth` callback listener (K5)
    const desktopBridge = (
      window as unknown as {
        taktDesktop?: { onAuthCallback?: (cb: (url: string) => void) => () => void };
      }
    ).taktDesktop;
    const isNativeAuthUrl = (u: string): boolean => {
      try {
        const parsed = new URL(u);
        const scheme = parsed.protocol.replace(/:$/, '').toLowerCase();
        if (scheme === 'com.klyx.music' && parsed.hostname === 'auth') return true;
        return isAcceptedNativeScheme(parsed.protocol) && parsed.hostname === 'auth';
      } catch {
        return false;
      }
    };
    const unsubDesktopAuth = desktopBridge?.onAuthCallback
      ? desktopBridge.onAuthCallback((url) => {
          if (url && isNativeAuthUrl(url)) {
            processOAuthUrl(url, false);
          }
        })
      : null;

    if (!Capacitor.isNativePlatform()) {
      return () => {
        unsubDesktopAuth?.();
      };
    }

    // Android APK cold-start deep-link recovery (`getLaunchUrl`)
    void CapApp.getLaunchUrl()
      .then((launch) => {
        const url = launch?.url;
        if (!url) return;
        const widgetIntent = parseWidgetDeepLink(
          url,
          Capacitor.getPlatform() === 'ios' ? 'ios_widget' : 'android_widget'
        );
        if (widgetIntent) {
          dispatchWidgetAction(widgetIntent);
          return;
        }
        if (isNativeAuthUrl(url) || url.includes('code=') || url.includes('access_token=')) {
          processOAuthUrl(url, false);
        }
      })
      .catch(() => {});

    let listenerHandle: { remove: () => Promise<void> } | null = null;
    void CapApp.addListener('appUrlOpen', ({ url }) => {
      if (!url) return;
      const widgetIntent = parseWidgetDeepLink(
        url,
        Capacitor.getPlatform() === 'ios' ? 'ios_widget' : 'android_widget'
      );
      if (widgetIntent) {
        dispatchWidgetAction(widgetIntent);
        return;
      }
      if (isNativeAuthUrl(url) || url.includes('code=') || url.includes('access_token=')) {
        processOAuthUrl(url, false);
      }
    }).then((handle) => {
      listenerHandle = handle;
    });

    return () => {
      unsubDesktopAuth?.();
      void listenerHandle?.remove();
    };
  }, [handleUpdatePreferences, showToast]);

  // Keep Header, Settings, KLYX Sosial, and EntryGate reactively synced with authoritative authState
  useEffect(() => {
    if (authState.status === 'signedIn') {
      if (authState.session) {
        const meta = extractProfileMetaFromSession(authState.session);
        const existing = loadUserAuthProfile();
        const nextProfile: UserAuthProfile = {
          name: meta.name,
          email: meta.email,
          avatarUrl: meta.avatarUrl,
          providers: {
            ...(existing?.providers || {}),
            ...(authState.providers.google ? { google: true } : {}),
            ...(authState.providers.spotify ? { spotify: true } : {}),
            [meta.provider]: true,
          },
          syncedAt: Date.now(),
        };
        saveUserAuthProfile(nextProfile);
        setUserProfile(nextProfile);
        if (meta.name) {
          handleUpdatePreferences({ listenerName: meta.name });
        }
      } else if (authState.standaloneSignedIn) {
        const existing = loadUserAuthProfile();
        if (existing) {
          const nextProfile: UserAuthProfile = {
            ...existing,
            providers: {
              ...existing.providers,
              ...(authState.providers.google ? { google: true } : {}),
              ...(authState.providers.spotify ? { spotify: true } : {}),
            },
          };
          saveUserAuthProfile(nextProfile);
          setUserProfile(nextProfile);
        }
      }
      if (
        shouldOfferGuestBackup(
          prevEntryChoiceRef.current,
          'signedIn',
          hasHandledGuestBackupPrompt()
        )
      ) {
        setGuestBackupDialogOpen(true);
      }
      saveEntryChoice('account');
      setEntryChoice('account');
      prevEntryChoiceRef.current = 'account';
    } else if (authState.status === 'signedOut') {
      if (authState.reason) {
        showToast(authState.reason);
      }
      saveUserAuthProfile(null);
      setUserProfile(null);
    }
  }, [
    authState.providers.google,
    authState.providers.spotify,
    authState.reason,
    authState.session,
    authState.standaloneSignedIn,
    authState.status,
    handleUpdatePreferences,
    showToast,
  ]);

  const entryView = resolveEntryView(authState.status, entryChoice);

  // Android hardware Back button exits cleanly when user is on the Front Door (K18)
  useEffect(() => {
    if (entryView !== 'front_door' || !Capacitor.isNativePlatform()) return;
    let backHandle: { remove: () => Promise<void> } | null = null;
    void CapApp.addListener('backButton', () => {
      void CapApp.exitApp();
    }).then((h) => {
      backHandle = h;
    });
    return () => {
      void backHandle?.remove();
    };
  }, [entryView]);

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
  const smartQueueInFlightRef = useRef<boolean>(false);
  const smartQueueBatchRef = useRef<number>(0);
  const playlistsRef = useRef(playlists);
  playlistsRef.current = playlists;

  const buildSmartQueueContext = useCallback(
    (seedTrack: Track, extraQueueTracks: Track[] = [], overrideMode?: AppPreferences['smartQueueMode']) => {
      const recent30 = recentlyPlayedRef.current.slice(0, 30);
      const likedPl = playlistsRef.current.find((pl) => pl.id === 'liked-songs');
      const likedTracks = likedPl ? likedPl.tracks.slice(0, 30) : [];
      const listenHistory = loadListenHistory().slice(0, 30);
      const mode = overrideMode ?? preferencesRef.current.smartQueueMode ?? 'strict';
      const excludeIds = Array.from(
        new Set([
          seedTrack.id,
          ...extraQueueTracks.map((t) => t.id),
          ...recent30.map((t) => t.id),
          ...Array.from(playedHistoryIdsRef.current).slice(-30),
        ])
      );
      const excludeTitles = Array.from(
        new Set([
          seedTrack.title,
          ...extraQueueTracks.map((t) => t.title),
          ...recent30.map((t) => t.title),
        ])
      );
      return {
        excludeIds,
        excludeTitles,
        options: {
          recentTracks: recent30,
          likedTracks,
          listenHistory,
          targetCount: 10,
          batchOffset: smartQueueBatchRef.current++,
          mode,
        },
      };
    },
    []
  );

  const handleQueueEnded = useCallback(
    async (lastTrack: Track): Promise<Track[]> => {
      const prefs = preferencesRef.current;
      const mode = prefs.smartQueueMode ?? 'strict';
      const ctx = buildSmartQueueContext(lastTrack, [], mode);
      if (prefs.autoRadioEnabled && (typeof navigator === 'undefined' || navigator.onLine)) {
        const radioTracks = await fetchAutoRadioTracks(
          lastTrack,
          ctx.excludeIds,
          prefs.regionCode,
          ctx.excludeTitles,
          ctx.options
        );
        if (radioTracks.length > 0) {
          setSmartQueueSeedTitle(lastTrack.title);
          showToast(`Antrean Pintar menambahkan ${radioTracks.length} lagu selaras.`);
          return radioTracks;
        }
      }
      if (prefs.autoMixEnabled) {
        const pool = dedupeHomeTracks([
          ...shelvesRef.current.flatMap((s) => s.tracks),
          ...recentlyPlayedRef.current,
        ]);
        return rankSmartQueueCandidates(lastTrack, pool, ctx.excludeIds, ctx.excludeTitles, 10, mode);
      }
      return [];
    },
    [buildSmartQueueContext, showToast]
  );

  const effectiveStreamingQuality =
    preferences.smartBatteryNetworkSaver !== false
      ? smartPowerDecision.recommendedQuality
      : preferences.audioQuality;

  const player = useAudioPlayer({
    extraDataSaver: extraDataSaver || (preferences.smartBatteryNetworkSaver !== false && smartPowerDecision.saverActive),
    audioQuality: effectiveStreamingQuality,
    crossfadeSec: preferences.crossfadeSec,
    skipSilenceEnabled: preferences.skipSilenceEnabled,
    loadTimeoutSec: preferences.loadTimeoutSec,
    boostRemember: preferences.boostRemember ?? false,
    preferBoostableSource: preferences.boostPreferBoostableSource ?? false,
    onTrackStarted: handleTrackStarted,
    onQueueEnded: handleQueueEnded,
  });

  // Feature 2: Dynamic Album-Art Full-App Theme when mode === 'album-dynamic'
  useEffect(() => {
    if (preferences.festivalThemePreview === 'album-dynamic') {
      applyDynamicAlbumAppTheme(player.ambientColor);
    }
  }, [player.ambientColor, preferences.festivalThemePreview]);

  // Feature 7: Crash Auto-Recovery (periodic checkpoint + pagehide clean exit + startup restore)
  useEffect(() => {
    if (!savedSession) {
      const recovered = loadCrashRecoverySnapshot();
      if (recovered && !recovered.cleanExit && recovered.positionSec > 3) {
        setSavedSession({
          track: recovered.currentTrack,
          positionSec: recovered.positionSec,
          queue: recovered.queue,
          savedAt: recovered.savedAt,
        });
      }
    }
    const onPageHide = () => markCleanSessionExit();
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, []);

  useEffect(() => {
    if (!player.currentTrack) return;
    saveCrashRecoverySnapshot({
      currentTrack: player.currentTrack,
      queue: player.queue,
      queueIndex: player.queueIndex,
      positionSec: player.currentTime,
      wasPlaying: player.isPlaying,
      cleanExit: false,
    });
  }, [player.currentTrack, player.currentTime, player.isPlaying, player.queue, player.queueIndex]);

  // Infinite Personalized Smart Queue: whenever remaining tracks <= 2 (or initial single-track play),
  // continuously fetch & append 8-10 unique real tracks (NEVER inside a Playlist/Offline Deck!).
  useEffect(() => {
    const active = player.currentTrack;
    const needsInitial = shouldAutoPopulateSmartQueue({
      isPlaylistContext: player.isPlaylistContext,
      queueLength: player.queue.length,
      autoRadioEnabled: preferences.autoRadioEnabled,
    });
    const needsInfiniteRefill = shouldAppendInfiniteSmartQueue({
      isPlaylistContext: player.isPlaylistContext,
      queueLength: player.queue.length,
      currentIndex: player.queueIndex,
      autoRadioEnabled: preferences.autoRadioEnabled,
      minRemaining: 2,
    });

    if (
      !active ||
      active.source === 'studio' ||
      (!needsInitial && !needsInfiniteRefill) ||
      smartQueueInFlightRef.current ||
      (typeof navigator !== 'undefined' && !navigator.onLine)
    ) {
      return;
    }

    smartQueueInFlightRef.current = true;
    let cancelled = false;
    const ctx = buildSmartQueueContext(active, player.queue);

    void fetchAutoRadioTracks(
      active,
      ctx.excludeIds,
      preferences.regionCode,
      ctx.excludeTitles,
      ctx.options
    )
      .then((smartTracks) => {
        if (cancelled || smartTracks.length === 0) return;
        setSmartQueueSeedTitle(active.title);
        if (needsInitial) {
          player.replaceUpcomingQueue(smartTracks);
        } else {
          player.appendToQueueBatch(smartTracks);
        }
      })
      .finally(() => {
        smartQueueInFlightRef.current = false;
      });

    return () => {
      cancelled = true;
    };
  }, [
    buildSmartQueueContext,
    player.appendToQueueBatch,
    player.currentTrack,
    player.isPlaylistContext,
    player.queue,
    player.queue.length,
    player.queueIndex,
    player.replaceUpcomingQueue,
    preferences.autoRadioEnabled,
    preferences.regionCode,
  ]);

  const handleRefreshSmartQueue = useCallback(
    async (overrideMode?: AppPreferences['smartQueueMode']) => {
      const active = player.currentTrack;
      if (!active || refreshingSmartQueue) return;
      const mode = overrideMode ?? preferencesRef.current.smartQueueMode ?? 'strict';
      setRefreshingSmartQueue(true);
      try {
        const ctx = buildSmartQueueContext(active, overrideMode ? [] : player.queue, mode);
        const fresh = await fetchAutoRadioTracks(
          active,
          ctx.excludeIds,
          preferencesRef.current.regionCode,
          ctx.excludeTitles,
          ctx.options
        );
        if (fresh.length > 0) {
          const ordered = [...fresh];
          if (mode !== 'artist') {
            for (let i = ordered.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1));
              [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
            }
          }
          player.replaceUpcomingQueue(ordered);
          setSmartQueueSeedTitle(active.title);
          const modeLabels: Record<NonNullable<AppPreferences['smartQueueMode']>, string> = {
            strict: 'Senada',
            artist: 'Artis Mirip',
            chill: 'Santai',
            energetic: 'Semangat',
          };
          showToast(
            overrideMode
              ? `Mode antrean: ${modeLabels[mode]} (${ordered.length} lagu selaras).`
              : `Antrean Pintar diperbarui (${ordered.length} lagu selaras).`
          );
        } else {
          showToast('Belum ada rekomendasi baru yang benar-benar selaras.');
        }
      } finally {
        setRefreshingSmartQueue(false);
      }
    },
    [buildSmartQueueContext, player, refreshingSmartQueue, showToast]
  );

  const handleChangeSmartQueueMode = useCallback(
    (nextMode: NonNullable<AppPreferences['smartQueueMode']>) => {
      if ((preferencesRef.current.smartQueueMode ?? 'strict') === nextMode) return;
      handleUpdatePreferences({ smartQueueMode: nextMode });
      void handleRefreshSmartQueue(nextMode);
    },
    [handleRefreshSmartQueue, handleUpdatePreferences]
  );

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
        artist: 'ReFourX Global',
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
      showToast('Koneksi terputus — ReFourX otomatis beralih ke Offline Deck.');
    } else if (!prevOnlineRef.current && isOnline) {
      showToast('Koneksi aktif kembali — katalog global penuh siap.');
    }
    prevOnlineRef.current = isOnline;
  }, [isOnline, showToast]);

  // Smart Auto-Mix Psychology: ONLY appends strictly vibe-compatible tracks at end of queue (never jumps Sad -> Dangdut)
  const autoMixLastTrackIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!preferences.autoMixEnabled || !player.currentTrack || !player.isPlaying) return;
    if (player.isPlaylistContext) return;
    if (player.queue.length === 0 || player.queueIndex < player.queue.length - 1) return;
    if (autoMixLastTrackIdRef.current === player.currentTrack.id) return;

    const seed = player.currentTrack;
    const pool = dedupeHomeTracks([...shelves.flatMap((s) => s.tracks), ...recentlyPlayed]);
    const existingIds = Array.from(new Set([...player.queue.map((t) => t.id), seed.id]));
    const existingTitles = player.queue.map((t) => t.title);
    const strictMatches = rankSmartQueueCandidates(
      seed,
      pool,
      existingIds,
      existingTitles,
      8,
      preferences.smartQueueMode ?? 'strict'
    );

    if (strictMatches.length > 0) {
      autoMixLastTrackIdRef.current = seed.id;
      player.appendToQueueBatch(strictMatches);
    }
  }, [
    player,
    preferences.autoMixEnabled,
    preferences.smartQueueMode,
    recentlyPlayed,
    shelves,
  ]);

  // Fetch Curated Global Home Shelves with Stale-While-Revalidate + 15-min Background Auto-Refresh
  useEffect(() => {
    let mounted = true;
    let lastBgRefresh = Date.now();
    if (shelves.length === 0) setHomeLoading(true);

    const applyFresh = (fresh: {
      shelves: HomeShelf[];
      fromCache: boolean;
      updatedAt: number;
      onlineFailed: boolean;
    }) => {
      if (!mounted) return;
      setShelves(fresh.shelves);
      setHomeFromCache(fresh.fromCache);
      setHomeUpdatedAt(fresh.updatedAt);
      setHomeOnlineFailed(fresh.onlineFailed);
    };

    fetchHomeShelves(homeRefreshNonce > 0, preferences.regionCode, applyFresh)
      .then((res) => {
        applyFresh(res);
        if (mounted) setHomeLoading(false);
      })
      .catch(() => {
        if (!mounted) return;
        setHomeOnlineFailed(true);
        setHomeLoading(false);
      });

    // Silent periodic background catalog hydration (every 15 minutes + on reconnect/focus)
    const silentBgRefresh = (minGapMs: number) => {
      if (!mounted || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
      const now = Date.now();
      if (now - lastBgRefresh < minGapMs) return;
      lastBgRefresh = now;
      void fetchHomeShelves(true, preferences.regionCode, applyFresh)
        .then((res) => {
          if (res.shelves.length > 0) applyFresh(res);
        })
        .catch(() => {});
    };

    const intervalId = window.setInterval(() => silentBgRefresh(14 * 60 * 1000), 15 * 60 * 1000);
    const onOnline = () => silentBgRefresh(60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') silentBgRefresh(10 * 60 * 1000);
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      mounted = false;
      window.clearInterval(intervalId);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [homeRefreshNonce, preferences.regionCode]);

  // Cross-platform version.json poller (Web, Capacitor, Electron)
  useEffect(() => {
    return startVersionAutoCheck((manifest) => {
      showToast(`ReFourX diperbarui ke versi terbaru (v${manifest.version})`);
    });
  }, [showToast]);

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
        if (profileOpen) {
          setProfileOpen(false);
        } else if (settingsOpen) {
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

      if (e.key === '/' && !isTyping && !profileOpen && !settingsOpen && !listenOpen && !eqOpen) {
        e.preventDefault();
        setIslandExpanded(false);
        setActiveTab('search');
        window.setTimeout(() => searchInputRef.current?.focus(), 60);
        return;
      }

      if (isTyping || listenOpen || profileOpen || settingsOpen || !player.currentTrack) return;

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
    profileOpen,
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
    setIntroModeResolved('full');
    setSplashKey((k) => k + 1);
    setShowSplash(true);
  }, []);

  const handleSplashComplete = useCallback(() => {
    markIntroVersionSeen(APP_VERSION);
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
      const shareText = `Dengarkan "${track.title}" oleh ${track.artist} di ReFourX`;
      try {
        if (navigator.share) {
          await navigator.share({
            title: `${track.title} — ReFourX`,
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
          bundle.nativeByteSize,
          bundle.cacheMode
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
          showToast(
            bundle.cacheMode === 'metadata-only'
              ? `"${track.title}" tersimpan di Offline Deck (Siap Putar Cepat · Metadata & Lirik).`
              : `"${track.title}" tersimpan di Offline Deck (0 KB saat diputar).`
          );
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
          // Never spam raw Capacitor web-unimplemented plugin errors over lyrics on web browsers
          if (!/TaktPlayer.*not implemented on web|plugin is not implemented/i.test(msg)) {
            showToast(`Gagal simpan offline: ${msg}`);
          }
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
    async (track: Track, silent = false, forceRetry = false) => {
      if (
        (!forceRetry && offlineIds.has(track.id)) ||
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
      let removedTrack: Track | null = null;
      let removedIdx = -1;
      let targetPlaylistName = '';
      updatePlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          const idx = pl.tracks.findIndex((t) => t.id === trackId);
          if (idx >= 0) {
            removedTrack = pl.tracks[idx];
            removedIdx = idx;
            targetPlaylistName = pl.name;
          }
          return { ...pl, tracks: pl.tracks.filter((t) => t.id !== trackId), updatedAt: Date.now() };
        })
      );
      if (removedTrack) {
        const trackSnapshot = removedTrack as Track;
        showUndoToast(
          `"${trackSnapshot.title}" dihapus dari ${targetPlaylistName || 'playlist'}.`,
          () => {
            updatePlaylists((prev) =>
              prev.map((pl) => {
                if (pl.id !== playlistId) return pl;
                if (pl.tracks.some((t) => t.id === trackSnapshot.id)) return pl;
                const restored = [...pl.tracks];
                const insertAt = Math.max(0, Math.min(restored.length, removedIdx));
                restored.splice(insertAt, 0, trackSnapshot);
                return { ...pl, tracks: restored, updatedAt: Date.now() };
              })
            );
          }
        );
      }
    },
    [showUndoToast, updatePlaylists]
  );

  // Pillar 3: Auto-Resume for Long Tracks (>15 min) — save progress periodically & restore on track load
  const lastLongResumeTrackRef = useRef<string | null>(null);
  useEffect(() => {
    const cur = player.currentTrack;
    if (!cur || !player.isPlaying) return;
    if (player.duration >= 900) {
      saveLongTrackResumePosition(cur.id, player.currentTime, player.duration);
    }
  }, [player.currentTrack, player.currentTime, player.duration, player.isPlaying]);

  useEffect(() => {
    const cur = player.currentTrack;
    if (!cur || lastLongResumeTrackRef.current === cur.id) return;
    if (player.duration >= 900) {
      lastLongResumeTrackRef.current = cur.id;
      const savedPos = getLongTrackResumePosition(cur.id);
      if (savedPos && savedPos > 15 && player.currentTime < 8) {
        player.seekTo(savedPos);
      }
    }
  }, [player, player.currentTrack, player.duration, player.currentTime]);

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

  const handleImportBundles = useCallback(
    async (bundles: import('./services/importers/types').ParsedPlaylistBundle[]) => {
      if (bundles.length === 0) return;
      const { buildLazyPlaylistTracks, mergeImportedPlaylistIntoLibrary } = await import(
        './services/importers/matcher'
      );
      let lastTargetId: string | null = null;
      let totalAdded = 0;
      let mergedCount = 0;

      updatePlaylists((prev) => {
        let next = [...prev];
        for (const bundle of bundles) {
          const lazyTracks = buildLazyPlaylistTracks(bundle.entries, bundle.originLabel);
          const merged = mergeImportedPlaylistIntoLibrary(next, {
            name: bundle.name,
            description: bundle.description || bundle.originLabel,
            tracks: lazyTracks,
            importOrigin: bundle.originLabel,
            importNote: bundle.warnings.length > 0 ? bundle.warnings.join(' ') : undefined,
          });
          next = merged.playlists;
          lastTargetId = merged.targetPlaylist.id;
          totalAdded += merged.addedCount;
          if (merged.mergedExisting) mergedCount++;
        }
        return next;
      });

      if (lastTargetId) {
        setSelectedPlaylistId(lastTargetId);
      }
      setActiveTab('playlists');
      showToast(
        mergedCount > 0
          ? `${bundles.length} playlist diperbarui (${totalAdded} lagu baru, tanpa duplikat).`
          : `${bundles.length} playlist (${totalAdded} lagu) siap — dicocokkan saat diputar atau tekan "Siapkan semua".`
      );
    },
    [showToast, updatePlaylists]
  );

  const handleUpdatePlaylistTrack = useCallback(
    (playlistId: string, trackId: string, updated: Track) => {
      updatePlaylists((prev) =>
        prev.map((pl) =>
          pl.id !== playlistId
            ? pl
            : {
                ...pl,
                updatedAt: Date.now(),
                tracks: pl.tracks.map((t) => (t.id === trackId ? updated : t)),
              }
        )
      );
    },
    [updatePlaylists]
  );

  const handleImportPublicUrl = useCallback(
    async (
      url: string
    ): Promise<{
      ok: boolean;
      message: string;
      fetchedCount?: number;
      totalAvailable?: number;
      truncated?: boolean;
      sourceNote?: string;
    }> => {
      try {
        const imported = await importPublicPlaylist(url);
        const { mergeImportedPlaylistIntoLibrary } = await import('./services/importers/matcher');
        let targetId = '';
        updatePlaylists((prev) => {
          const merged = mergeImportedPlaylistIntoLibrary(prev, {
            name: imported.name,
            description: imported.description,
            tracks: imported.tracks,
            importOrigin: imported.originLabel,
            importNote: imported.sourceNote,
            sourceUrl: url.trim(),
            lastSyncedAt: Date.now(),
          });
          targetId = merged.targetPlaylist.id;
          return merged.playlists;
        });
        if (targetId) setSelectedPlaylistId(targetId);
        setActiveTab('playlists');
        showToast(
          imported.sourceNote ||
            `Playlist "${imported.name}" (${imported.fetchedCount} dari ${imported.totalAvailable} lagu) berhasil diimpor.`
        );
        return {
          ok: true,
          message: imported.sourceNote || 'Berhasil diimpor.',
          fetchedCount: imported.fetchedCount,
          totalAvailable: imported.totalAvailable,
          truncated: imported.truncated,
          sourceNote: imported.sourceNote,
        };
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Gagal mengimpor tautan playlist publik.';
        return { ok: false, message: msg };
      }
    },
    [showToast, updatePlaylists]
  );

  const handleResyncPlaylist = useCallback(
    async (
      playlist: CustomPlaylist
    ): Promise<{ ok: boolean; addedCount: number; message: string }> => {
      if (!playlist.sourceUrl) {
        return { ok: false, addedCount: 0, message: 'Playlist ini tidak memiliki tautan sumber.' };
      }
      try {
        const imported = await importPublicPlaylist(playlist.sourceUrl);
        const { mergeImportedPlaylistIntoLibrary } = await import('./services/importers/matcher');
        let addedCount = 0;
        const syncedAt = Date.now();
        updatePlaylists((prev) => {
          const merged = mergeImportedPlaylistIntoLibrary(prev, {
            name: playlist.name,
            description: imported.description,
            tracks: imported.tracks,
            importOrigin: imported.originLabel,
            importNote: imported.sourceNote,
            sourceUrl: playlist.sourceUrl,
            lastSyncedAt: syncedAt,
          });
          addedCount = merged.addedCount;
          return merged.playlists;
        });
        const providerName = /spotify\.com/i.test(playlist.sourceUrl) ? 'Spotify' : 'YouTube';
        const message =
          addedCount > 0
            ? `+${addedCount} lagu baru disinkronkan dari ${providerName}`
            : `Sudah sinkron dengan ${providerName} — tidak ada lagu baru.`;
        showToast(message);
        return { ok: true, addedCount, message };
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Gagal menyinkronkan ulang playlist dari sumber.';
        showToast(msg);
        return { ok: false, addedCount: 0, message: msg };
      }
    },
    [showToast, updatePlaylists]
  );

  const handleDeletePlaylist = useCallback(
    (playlistId: string) => {
      let deletedPl: CustomPlaylist | null = null;
      updatePlaylists((prev) => {
        const found = prev.find((pl) => pl.id === playlistId && !pl.isSystemLiked) || null;
        if (found) deletedPl = found;
        return prev.filter((pl) => pl.id !== playlistId || pl.isSystemLiked);
      });
      setSelectedPlaylistId(null);
      if (deletedPl) {
        const snapshot = deletedPl as CustomPlaylist;
        movePlaylistToTrash(snapshot);
        showUndoToast(
          `Playlist "${snapshot.name}" dipindahkan ke Tempat Sampah (7 hari).`,
          () => {
            restorePlaylistFromTrash(snapshot.id);
            updatePlaylists((prev) =>
              prev.some((p) => p.id === snapshot.id) ? prev : [snapshot, ...prev]
            );
          }
        );
      }
    },
    [showUndoToast, updatePlaylists]
  );

  const handleRestoreTrashedPlaylist = useCallback(
    (restored: CustomPlaylist) => {
      updatePlaylists((prev) =>
        prev.some((p) => p.id === restored.id) ? prev : [restored, ...prev]
      );
      showToast(`Playlist "${restored.name}" dipulihkan dari Tempat Sampah.`);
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
      showToast('3 trek ReFourX Studio tersimpan di Offline Deck (0 KB internet).');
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
        label: 'ReFourX Wrapped Story (5 Slide)',
        subtitle: 'Lihat kilas balik musikmu, Lagu #1, Sonic Aura & ekspor Story 9:16',
        category: 'Studio & Lirik',
        icon: <TAKT_HUB_ICONS.Sparkles className="w-4 h-4" />,
        onSelect: () => setWrappedStoryOpen(true),
      },
      {
        id: 'hub-mood-compass',
        label: 'ReFourX Mood Compass & Flow Session',
        subtitle: 'Kompas perasaan 2D interaktif + Flow Fokus 25m, Olahraga 45m & Tidur 30m',
        category: 'Pemutar & Audio',
        icon: <TAKT_HUB_ICONS.Sparkles className="w-4 h-4" />,
        onSelect: () => setMoodCompassOpen(true),
      },
      {
        id: 'hub-time-capsule',
        label: 'ReFourX Time Capsule (Kapsul Waktu Musik)',
        subtitle: 'Kunci 1 lagu & catatan kenangan hingga tanggal spesial di masa depan',
        category: 'Studio & Lirik',
        icon: <TAKT_HUB_ICONS.Flame className="w-4 h-4" />,
        onSelect: () => setTimeCapsuleOpen(true),
      },
      {
        id: 'hub-soundcheck',
        label: 'ReFourX Soundcheck & Ear-Safety Lab',
        subtitle: 'Uji stereo Kiri/Kanan, Sub-Bass 30–120Hz, Sweep 20Hz–20kHz & pengaman telinga',
        category: 'Pemutar & Audio',
        icon: <TAKT_HUB_ICONS.Sliders className="w-4 h-4" />,
        onSelect: () => setSoundcheckOpen(true),
      },
      {
        id: 'hub-video-mode',
        label: 'Ganti Mode Audio / Video',
        subtitle: `Saat ini: ${
          preferences.videoMode === 'auto'
            ? 'Otomatis'
            : preferences.videoMode === 'now-playing'
              ? 'Hanya di Now Playing'
              : 'Audio Saja'
        }`,
        category: 'Pemutar & Audio',
        shortcut: 'V',
        icon: <TAKT_HUB_ICONS.Film className="w-4 h-4" />,
        onSelect: () => {
          const cur = preferencesRef.current.videoMode;
          const next = cur === 'auto' ? 'now-playing' : cur === 'now-playing' ? 'hidden' : 'auto';
          handleUpdatePreferences({ videoMode: next });
          const label =
            next === 'auto'
              ? 'Otomatis'
              : next === 'now-playing'
                ? 'Hanya di Now Playing'
                : 'Audio Saja';
          showToast(`Mode Video: ${label}`);
        },
      },
      {
        id: 'hub-lyrics',
        label: 'Buka Lirik Lagu Aktif',
        subtitle: player.currentTrack
          ? `Lihat lirik sinkron untuk "${player.currentTrack.title}"`
          : 'Putar lagu terlebih dahulu untuk menampilkan lirik sinkron',
        category: 'Studio & Lirik',
        shortcut: 'L',
        icon: <TAKT_HUB_ICONS.FileText className="w-4 h-4" />,
        onSelect: () => {
          if (player.currentTrack) {
            setIslandExpanded(true);
          } else {
            showToast('Belum ada lagu yang sedang diputar.');
          }
        },
      },
      {
        id: 'hub-eq',
        label: 'Equalizer, AutoEQ & DSP Pro',
        subtitle: '10-Band EQ, Slowed+Reverb, 8D Spatial, Ambience Mixer & A-B Loop',
        category: 'Pemutar & Audio',
        shortcut: 'E',
        icon: <TAKT_HUB_ICONS.Sliders className="w-4 h-4" />,
        onSelect: () => setEqOpen(true),
      },
      {
        id: 'hub-booster',
        label: 'Volume Booster (100% – 400%)',
        subtitle: 'Penguat volume dengan limiter anti-distorsi & pengaman telinga',
        category: 'Pemutar & Audio',
        shortcut: 'B',
        icon: <TAKT_HUB_ICONS.Volume2 className="w-4 h-4" />,
        onSelect: () => setBoosterOpen(true),
      },
      {
        id: 'hub-studio',
        label: 'ReFourX Studio — Poster Lirik & Video Klip',
        subtitle: 'Buat Story 9:16, 1:1 & Video WebM langsung di perangkat Anda',
        category: 'Studio & Lirik',
        icon: <TAKT_HUB_ICONS.Sparkles className="w-4 h-4" />,
        onSelect: () => setStudioOpen(true),
      },
      {
        id: 'hub-cam',
        label: 'ReFourX Cam — Kamera HD + 12 Filter Lirik',
        subtitle: 'Rekam video 9:16 dengan lirik mengambang 100% di perangkat',
        category: 'Studio & Lirik',
        icon: <TAKT_HUB_ICONS.Sparkles className="w-4 h-4" />,
        onSelect: () => setCamOpen(true),
      },
      {
        id: 'hub-social',
        label: 'ReFourX Sosial, DM, Streak Api & Lingkar',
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
        label: 'ReFourX Listen — Deteksi Lagu',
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
        id: 'hub-profile',
        label: 'Profil & Akun ReFourX',
        subtitle: 'Sonic Aura, Edit Profil, Streak, Wrapped, Time Capsule & Tautan Akun',
        category: 'Pengaturan',
        shortcut: 'P',
        icon: <TAKT_HUB_ICONS.User className="w-4 h-4" />,
        onSelect: () => setProfileOpen(true),
      },
      {
        id: 'hub-settings',
        label: 'Pengaturan Aplikasi & Audio',
        subtitle: 'Kualitas Audio, Crossfade, Sumber Streaming, Cache Offline, Tema & Mode Anak',
        category: 'Pengaturan',
        shortcut: ',',
        icon: <TAKT_HUB_ICONS.Settings className="w-4 h-4" />,
        onSelect: () => setSettingsOpen(true),
      },
    ];
  }, [handleUpdatePreferences, player, preferences.videoMode, showToast]);

  // ---------------------------------------------------------------------------
  // ReFourX v10: Song Blocker (Quick 3-mode instant apply + queue auto-skip)
  // ---------------------------------------------------------------------------
  const handleBlockTrack = useCallback(
    (track: Track, mode: BlockMode) => {
      const knownSnapshot: Track[] = [
        ...player.queue,
        ...recentlyPlayed,
        ...playlists.flatMap((pl) => pl.tracks),
        ...shelves.flatMap((s) => s.tracks),
      ];
      const entry = blockTrack(track, mode, knownSnapshot);
      void player.purgeBlockedFromQueueAndSkip();
      if (mode === 'artist') {
        showToast(`Artis "${track.artist}" diblokir dari rekomendasi dan antrean.`);
      } else if (mode === 'exact_only') {
        showToast(`"${track.title}" (versi ini saja) diblokir.`);
      } else {
        const dupInfo =
          entry.matchedDuplicateCount > 0
            ? ` (+${entry.matchedDuplicateCount} duplikat)`
            : '';
        showToast(`"${track.title}" dan semua duplikatnya${dupInfo} diblokir.`);
      }
    },
    [player, playlists, recentlyPlayed, shelves, showToast]
  );

  // ---------------------------------------------------------------------------
  // ReFourX v11: Global Hands-Free Voice Assistant "X" (Android Native-First + Multi-Turn Curhat + Anti-Duplicate)
  // ---------------------------------------------------------------------------
  const androidNativeVoice = useMemo(() => isAndroidScreenOffVoiceSupported(), []);
  const voiceRecognitionSupported = useMemo(
    () => androidNativeVoice || isVoiceRecognitionSupported(),
    [androidNativeVoice]
  );
  const [voiceStatus, setVoiceStatus] = useState<VoiceEngineStatus>('idle');
  const [voiceDrawerOpen, setVoiceDrawerOpen] = useState<boolean>(false);
  const [handsFreeVoice, setHandsFreeVoice] = useState<boolean>(() => loadHandsFreeVoiceEnabled());
  const [screenOffVoiceActive, setScreenOffVoiceActive] = useState<boolean>(false);
  const [voiceTtsEnabled, setVoiceTtsEnabled] = useState<boolean>(() => loadVoiceTtsEnabled());
  const [autoListenFollowUp, setAutoListenFollowUp] = useState<boolean>(() =>
    loadAutoListenFollowUpEnabled()
  );
  const [autoListenCountdownSec, setAutoListenCountdownSec] = useState<number | null>(null);
  const [voiceTranscript, setVoiceTranscript] = useState<string>('');
  const [voiceFeedbackText, setVoiceFeedbackText] = useState<string>('');
  const [voiceErrorText, setVoiceErrorText] = useState<string | null>(null);
  const [curhatCompanion, setCurhatCompanion] = useState<CurhatCompanionState | null>(null);
  const [voiceChatTurns, setVoiceChatTurns] = useState<CurhatTurn[]>([]);
  const [voiceAudioRoute, setVoiceAudioRoute] = useState<VoiceAudioRouteInfo>({
    kind: 'speaker',
    label: 'Speaker Perangkat',
  });
  const voiceControllerRef = useRef<VoiceXController | null>(null);
  const preMuteVoiceVolumeRef = useRef<number>(0.85);
  const voiceTtsEnabledRef = useRef<boolean>(voiceTtsEnabled);
  voiceTtsEnabledRef.current = voiceTtsEnabled;
  const autoListenFollowUpRef = useRef<boolean>(autoListenFollowUp);
  autoListenFollowUpRef.current = autoListenFollowUp;
  const voiceChatTurnsRef = useRef<CurhatTurn[]>(voiceChatTurns);
  voiceChatTurnsRef.current = voiceChatTurns;
  const autoListenTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const cancelAutoListenCountdown = useCallback(() => {
    if (autoListenTimerRef.current) {
      clearInterval(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
    setAutoListenCountdownSec(null);
  }, []);

  // Detect active Bluetooth TWS / wired headset / speaker route dynamically
  useEffect(() => {
    let active = true;
    const refreshRoute = async () => {
      const info = await detectVoiceAudioRoute();
      if (active) setVoiceAudioRoute(info);
    };
    void refreshRoute();
    const onDevChange = () => void refreshRoute();
    navigator.mediaDevices?.addEventListener?.('devicechange', onDevChange);
    return () => {
      active = false;
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDevChange);
    };
  }, []);

  const startVoiceListeningForSource = useCallback(
    async (source: 'orb_tap' | 'auto_listen_followup' | 'headset_button', langOverride?: 'id-ID' | 'en-US') => {
      const lang = langOverride ?? (preferences.language === 'en' ? 'en-US' : 'id-ID');
      setVoiceErrorText(null);
      setVoiceFeedbackText('');
      cancelAutoListenCountdown();
      stopVoiceFeedback();

      if (isAndroidScreenOffVoiceSupported()) {
        setVoiceDrawerOpen(true);
        setVoiceStatus('listening');
        const res = await triggerNativeScreenOffVoiceListening(source, lang);
        if (res.audioRoute) {
          setVoiceAudioRoute(mapNativeRouteToVoiceAudioRoute(res.audioRoute));
        }
        if (res.permissionRequested) {
          setVoiceStatus('idle');
          showToast('Izinkan mikrofon Android agar Asisten X dapat mendengar.');
        } else if (!res.triggered) {
          setVoiceStatus('idle');
        }
        return;
      }

      if (isVoiceRecognitionSupported()) {
        setVoiceDrawerOpen(true);
        voiceControllerRef.current?.triggerActiveListening(lang);
        return;
      }

      // iOS Safari / restricted Mobile Web: open Interactive Companion Drawer cleanly in Instant Chat Mode
      setVoiceDrawerOpen(true);
      setVoiceStatus('idle');
    },
    [cancelAutoListenCountdown, preferences.language, showToast]
  );

  const startAutoListenFollowUpCountdown = useCallback(
    (lang: 'id-ID' | 'en-US') => {
      cancelAutoListenCountdown();
      if (!autoListenFollowUpRef.current || !voiceRecognitionSupported) return;
      let remaining = 5;
      setAutoListenCountdownSec(remaining);
      autoListenTimerRef.current = setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          cancelAutoListenCountdown();
          void startVoiceListeningForSource('auto_listen_followup', lang);
        } else {
          setAutoListenCountdownSec(remaining);
        }
      }, 1000);
    },
    [cancelAutoListenCountdown, startVoiceListeningForSource, voiceRecognitionSupported]
  );

  const executeVoiceIntentRef = useRef<(intent: ParsedVoiceIntent) => Promise<void>>(async () => {});
  executeVoiceIntentRef.current = async (intent: ParsedVoiceIntent) => {
    cancelAutoListenCountdown();
    setVoiceErrorText(null);
    setVoiceDrawerOpen(true);

    const recordAssistantReply = (
      text: string,
      opts?: { moodLabel?: string; category?: CurhatTurn['category'] }
    ) => {
      if (!text.trim()) return;
      setVoiceChatTurns((prev) => {
        const next = appendCurhatTurn(prev, {
          role: 'assistant',
          text,
          timestamp: Date.now(),
          moodLabel: opts?.moodLabel,
          category: opts?.category,
        });
        voiceChatTurnsRef.current = next;
        return next;
      });
    };

    const userDisplayText = (intent.cleanedCommand || intent.rawTranscript || '').trim();
    if (userDisplayText && intent.type !== 'wake_only') {
      setVoiceChatTurns((prev) => {
        const next = appendCurhatTurn(prev, {
          role: 'user',
          text: userDisplayText,
          timestamp: Date.now(),
        });
        voiceChatTurnsRef.current = next;
        return next;
      });
    }

    const speakAndRestore = async (
      text: string,
      opts?: { skipChatLog?: boolean; moodLabel?: string; category?: CurhatTurn['category'] }
    ) => {
      setVoiceFeedbackText(text);
      if (!opts?.skipChatLog) {
        recordAssistantReply(text, { moodLabel: opts?.moodLabel, category: opts?.category });
      }
      if (voiceTtsEnabledRef.current && text.trim()) {
        setVoiceStatus('speaking');
        await speakVoiceFeedback(text, intent.language, {
          onStart: () => player.setVoiceAudioDucking(true),
          onEnd: () => player.setVoiceAudioDucking(false),
        });
      } else {
        player.setVoiceAudioDucking(false);
      }
      setVoiceStatus((prev) => (prev === 'speaking' || prev === 'processing' ? 'idle' : prev));
    };

    const searchDeduplicatedTracks = async (query: string, maxResults = 10): Promise<Track[]> => {
      const res = await searchFullCatalog(query, 'all', {
        limit: Math.max(12, maxResults * 2),
        regionCode: preferences.regionCode,
        language: preferences.language,
      });
      const deduped = buildVoiceDeduplicatedQueue(res.tracks, { query, maxResults });
      if (deduped.length > 0) return deduped;
      return filterBlockedTracks(res.tracks).slice(0, maxResults);
    };

    try {
      switch (intent.type) {
        case 'wake_only': {
          const msg = pickWakeGreeting(intent.language);
          setVoiceDrawerOpen(true);
          await speakAndRestore(msg, { category: 'greeting' });
          if (isAndroidScreenOffVoiceSupported() || isVoiceRecognitionSupported()) {
            void startVoiceListeningForSource('auto_listen_followup', intent.language);
          }
          return;
        }
        case 'next': {
          await player.nextTrack();
          await speakAndRestore(buildVoiceConfirmationText('next', intent.language));
          return;
        }
        case 'prev': {
          await player.prevTrack();
          await speakAndRestore(buildVoiceConfirmationText('prev', intent.language));
          return;
        }
        case 'repeat_track': {
          player.seekTo(0);
          if (!player.isPlaying && player.currentTrack) {
            await player.togglePlayPause();
          }
          await speakAndRestore(buildVoiceConfirmationText('repeat_track', intent.language));
          return;
        }
        case 'pause': {
          if (player.isPlaying) {
            await player.togglePlayPause();
          }
          await speakAndRestore(buildVoiceConfirmationText('pause', intent.language));
          return;
        }
        case 'play': {
          if (!player.isPlaying) {
            if (player.currentTrack) {
              await player.togglePlayPause();
            } else {
              const firstSafe = filterBlockedTracks([
                ...recentlyPlayed,
                ...shelves.flatMap((s) => s.tracks),
              ])[0];
              if (firstSafe) {
                await player.playTrack(firstSafe);
              }
            }
          }
          await speakAndRestore(buildVoiceConfirmationText('play', intent.language));
          return;
        }
        case 'volume_up': {
          const nextVol = Math.min(1, Math.round((player.volume + 0.15) * 100) / 100);
          player.setVolume(nextVol);
          await speakAndRestore(
            buildVoiceConfirmationText('volume_up', intent.language, {
              volumePercent: Math.round(nextVol * 100),
            })
          );
          return;
        }
        case 'volume_down': {
          const nextVol = Math.max(0.05, Math.round((player.volume - 0.15) * 100) / 100);
          player.setVolume(nextVol);
          await speakAndRestore(
            buildVoiceConfirmationText('volume_down', intent.language, {
              volumePercent: Math.round(nextVol * 100),
            })
          );
          return;
        }
        case 'volume_set': {
          const pct = Math.max(0, Math.min(100, intent.volumePercent ?? 50));
          player.setVolume(Math.round(pct) / 100);
          await speakAndRestore(
            buildVoiceConfirmationText('volume_set', intent.language, {
              volumePercent: Math.round(pct),
            })
          );
          return;
        }
        case 'volume_mute': {
          const willMute = player.volume > 0.01;
          if (willMute) {
            preMuteVoiceVolumeRef.current = Math.max(0.2, player.volume);
            player.setVolume(0);
          } else {
            player.setVolume(preMuteVoiceVolumeRef.current || 0.8);
          }
          await speakAndRestore(
            buildVoiceConfirmationText('volume_mute', intent.language, { muted: willMute })
          );
          return;
        }
        case 'set_speed': {
          const rate = Math.max(0.75, Math.min(1.5, intent.playbackRate ?? 1));
          player.setPlaybackRate(rate);
          await speakAndRestore(
            buildVoiceConfirmationText('set_speed', intent.language, { playbackRate: rate })
          );
          return;
        }
        case 'toggle_shuffle': {
          const nextShuffle = !player.shuffle;
          player.toggleShuffle();
          await speakAndRestore(
            buildVoiceConfirmationText('toggle_shuffle', intent.language, {
              shuffleEnabled: nextShuffle,
            })
          );
          return;
        }
        case 'cycle_repeat': {
          const nextRepeat: 'off' | 'all' | 'one' =
            player.repeat === 'off' ? 'all' : player.repeat === 'all' ? 'one' : 'off';
          player.cycleRepeat();
          await speakAndRestore(
            buildVoiceConfirmationText('cycle_repeat', intent.language, {
              repeatMode: nextRepeat,
            })
          );
          return;
        }
        case 'like': {
          const curr = player.currentTrack;
          if (curr && !likedIds.has(curr.id)) {
            handleToggleLike(curr);
          }
          await speakAndRestore(
            buildVoiceConfirmationText('like', intent.language, { trackTitle: curr?.title })
          );
          return;
        }
        case 'block': {
          const curr = player.currentTrack;
          if (curr) {
            handleBlockTrack(curr, 'track_and_duplicates');
          }
          await speakAndRestore(
            buildVoiceConfirmationText('block', intent.language, { trackTitle: curr?.title })
          );
          return;
        }
        case 'identify_current': {
          const curr = player.currentTrack;
          await speakAndRestore(
            buildVoiceConfirmationText('identify_current', intent.language, {
              trackTitle: curr?.title,
              trackArtist: curr?.artist,
            })
          );
          return;
        }
        case 'whats_next': {
          const upcoming =
            player.queueIndex >= 0 && player.queueIndex + 1 < player.queue.length
              ? player.queue[player.queueIndex + 1]
              : null;
          await speakAndRestore(
            buildVoiceConfirmationText('whats_next', intent.language, {
              nextTrackTitle: upcoming?.title,
              nextTrackArtist: upcoming?.artist,
            })
          );
          return;
        }
        case 'tell_time': {
          const now = new Date();
          const isEn = intent.language === 'en-US';
          const locale = isEn ? 'en-US' : 'id-ID';
          const timeStr = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
          const dateStr = now.toLocaleDateString(locale, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          });
          const wantsDate = /hari\s+apa|tanggal|day|date/i.test(intent.cleanedCommand);
          const timeText = wantsDate
            ? isEn
              ? `Today is ${dateStr}, and it is ${timeStr}.`
              : `Hari ini ${dateStr}, sekarang jam ${timeStr}.`
            : isEn
              ? `It is ${timeStr} right now.`
              : `Sekarang jam ${timeStr}.`;
          await speakAndRestore(
            buildVoiceConfirmationText('tell_time', intent.language, { timeText })
          );
          return;
        }
        case 'sleep_timer': {
          const requested = intent.sleepMinutes;
          if (requested === null || requested === 0) {
            player.setSleepTimer(null);
            await speakAndRestore(
              buildVoiceConfirmationText('sleep_timer', intent.language, { sleepMinutes: null })
            );
          } else if (requested === 'end-of-track') {
            player.setSleepTimer('end-of-track');
            await speakAndRestore(
              buildVoiceConfirmationText('sleep_timer', intent.language, {
                sleepMinutes: 'end-of-track',
              })
            );
          } else {
            const mins = typeof requested === 'number' ? requested : 30;
            const snapped: 15 | 30 | 45 | 60 =
              mins <= 22 ? 15 : mins <= 37 ? 30 : mins <= 52 ? 45 : 60;
            player.setSleepTimer(snapped);
            await speakAndRestore(
              buildVoiceConfirmationText('sleep_timer', intent.language, { sleepMinutes: snapped })
            );
          }
          return;
        }
        case 'lyrics_mode': {
          const shouldOpen = intent.lyricsAction !== 'close';
          setIslandExpanded(shouldOpen);
          await speakAndRestore(
            buildVoiceConfirmationText('lyrics_mode', intent.language, {
              lyricsOpened: shouldOpen,
            })
          );
          return;
        }
        case 'add_to_playlist': {
          const curr = player.currentTrack;
          if (!curr) {
            await speakAndRestore(
              buildVoiceConfirmationText('add_to_playlist', intent.language, { found: false })
            );
            return;
          }
          const desiredName = (intent.targetPlaylistName || 'Favorit X').trim();
          const lower = desiredName.toLowerCase();
          const existing = playlists.find(
            (pl) =>
              pl.name.toLowerCase() === lower ||
              pl.name.toLowerCase().includes(lower) ||
              lower.includes(pl.name.toLowerCase())
          );
          if (existing) {
            handleAddTrackToPlaylist(existing.id, curr);
            await speakAndRestore(
              buildVoiceConfirmationText('add_to_playlist', intent.language, {
                found: true,
                trackTitle: curr.title,
                playlistName: existing.name,
              })
            );
          } else {
            handleQuickCreatePlaylistWithTrack(desiredName, curr);
            await speakAndRestore(
              buildVoiceConfirmationText('add_to_playlist', intent.language, {
                found: true,
                trackTitle: curr.title,
                playlistName: desiredName,
              })
            );
          }
          return;
        }
        case 'tempo_slower': {
          const baseArtist = player.currentTrack?.artist;
          const q = baseArtist
            ? `${baseArtist} acoustic slow chill`
            : 'slow acoustic lofi chill relaxing';
          const safe = await searchDeduplicatedTracks(q, 8);
          if (safe.length > 0) {
            await player.playTrack(safe[0], safe);
          }
          await speakAndRestore(
            buildVoiceConfirmationText('tempo_slower', intent.language, { found: safe.length > 0 })
          );
          return;
        }
        case 'tempo_faster': {
          const baseArtist = player.currentTrack?.artist;
          const q = baseArtist
            ? `${baseArtist} upbeat energy hits`
            : 'upbeat pop workout energy hits';
          const safe = await searchDeduplicatedTracks(q, 8);
          if (safe.length > 0) {
            await player.playTrack(safe[0], safe);
          }
          await speakAndRestore(
            buildVoiceConfirmationText('tempo_faster', intent.language, { found: safe.length > 0 })
          );
          return;
        }
        case 'play_similar': {
          const curr = player.currentTrack;
          const q = curr ? `${curr.artist} ${curr.title} similar songs mix` : 'chill indie pop mix';
          const candidates = await searchDeduplicatedTracks(q, 10);
          const safe = curr ? candidates.filter((t) => t.id !== curr.id) : candidates;
          if (safe.length > 0) {
            await player.playTrack(safe[0], safe.slice(0, 8));
          }
          await speakAndRestore(
            buildVoiceConfirmationText('play_similar', intent.language, {
              found: safe.length > 0,
              trackTitle: curr?.title,
            })
          );
          return;
        }
        case 'play_playlist': {
          const target = (intent.playlistName || '').toLowerCase();
          const matched = playlists.find(
            (pl) =>
              pl.name.toLowerCase() === target ||
              pl.name.toLowerCase().includes(target) ||
              target.includes(pl.name.toLowerCase())
          );
          const safeTracks = matched ? filterBlockedTracks(matched.tracks) : [];
          if (matched && safeTracks.length > 0) {
            await player.playTrack(safeTracks[0], safeTracks);
            await speakAndRestore(
              buildVoiceConfirmationText('play_playlist', intent.language, {
                found: true,
                playlistName: matched.name,
              })
            );
          } else {
            await speakAndRestore(
              buildVoiceConfirmationText('play_playlist', intent.language, { found: false })
            );
          }
          return;
        }
        case 'play_mood': {
          const q = intent.moodQuery || intent.query || 'chill music';
          setVoiceFeedbackText(
            intent.language === 'en-US'
              ? `Finding ${intent.moodKey || 'mood'} songs...`
              : `Mencari lagu mood ${intent.moodKey || 'pilihan'}...`
          );
          const safe = await searchDeduplicatedTracks(q, 10);
          if (safe.length > 0) {
            player.setVoiceAudioDucking(false);
            void player.playTrack(safe[0], safe);
          }
          await speakAndRestore(
            buildVoiceConfirmationText('play_mood', intent.language, {
              moodKey: intent.moodKey,
              found: safe.length > 0,
            })
          );
          return;
        }
        case 'play_song':
        case 'search': {
          const q = intent.query || '';
          if (!q) {
            await speakAndRestore(
              buildVoiceConfirmationText('play_song', intent.language, { found: false })
            );
            return;
          }
          setCurhatCompanion(null);
          setVoiceFeedbackText(
            intent.language === 'en-US' ? `Searching "${q}"...` : `Mencari "${q}"...`
          );
          const safe = await searchDeduplicatedTracks(q, 10);
          if (safe.length > 0) {
            const top = safe[0];
            player.setVoiceAudioDucking(false);
            // Start playback immediately without blocking Bot X's spoken confirmation on stream buffering
            void player.playTrack(top, safe);
            await speakAndRestore(
              buildVoiceConfirmationText(intent.type, intent.language, {
                found: true,
                trackTitle: top.title,
                trackArtist: top.artist,
              })
            );
          } else {
            await speakAndRestore(
              buildVoiceConfirmationText(intent.type, intent.language, { found: false })
            );
          }
          return;
        }
        case 'curhat': {
          const userMsg = intent.cleanedCommand || intent.rawTranscript;
          const reply = generateContextualCurhatReply(
            userMsg,
            voiceChatTurnsRef.current,
            intent.language,
            intent.curhatCategory
          );
          const isEmotionalCurhat =
            reply.category === 'heartbreak' ||
            reply.category === 'burnout' ||
            reply.category === 'lonely' ||
            reply.category === 'motivation' ||
            reply.category === 'in_love';

          setCurhatCompanion({
            active: true,
            userMessage: userMsg,
            reply,
            therapyTracks: [],
            isSearchingTherapy: isEmotionalCurhat,
          });

          // Speak warm reply immediately; only curate & auto-play therapy queue for genuine emotional curhat
          const ttsPromise = speakAndRestore(reply.ttsText, {
            moodLabel: reply.moodLabel,
            category: reply.category,
          });

          let therapyQueue: Track[] = [];
          if (isEmotionalCurhat) {
            const rawCollected: Track[] = [];
            const seenIds = new Set<string>();

            for (const q of reply.therapyQueries) {
              if (rawCollected.length >= 12) break;
              try {
                const res = await searchFullCatalog(q, 'all', {
                  limit: 8,
                  regionCode: preferences.regionCode,
                  language: preferences.language,
                });
                for (const tr of res.tracks) {
                  if (!seenIds.has(tr.id)) {
                    seenIds.add(tr.id);
                    rawCollected.push(tr);
                  }
                }
              } catch {
                // Continue with next therapy query or offline fallback
              }
            }

            therapyQueue = buildVoiceDeduplicatedQueue(rawCollected, {
              query: reply.therapyQueries[0] || userMsg,
              maxResults: 5,
            });

            if (therapyQueue.length < 5) {
              const localFallback = filterBlockedTracks([
                ...recentlyPlayed,
                ...shelves.flatMap((s) => s.tracks),
              ]);
              const merged = [...therapyQueue];
              const existingIds = new Set(merged.map((t) => t.id));
              for (const tr of localFallback) {
                if (!existingIds.has(tr.id)) {
                  existingIds.add(tr.id);
                  merged.push(tr);
                  if (merged.length >= 5) break;
                }
              }
              therapyQueue = merged.slice(0, 5);
            }

            setCurhatCompanion((prev) =>
              prev && prev.active
                ? {
                    ...prev,
                    therapyTracks: therapyQueue,
                    isSearchingTherapy: false,
                  }
                : prev
            );
          }

          await ttsPromise;
          if (isEmotionalCurhat && therapyQueue.length > 0) {
            player.setVoiceAudioDucking(false);
            await player.playTrack(therapyQueue[0], therapyQueue);
          }

          // Only run 5s auto-listen countdown if user explicitly enabled Auto-Dengar AND during emotional curhat
          if (isEmotionalCurhat && autoListenFollowUpRef.current) {
            startAutoListenFollowUpCountdown(intent.language);
          }
          return;
        }
        default: {
          await speakAndRestore(buildVoiceConfirmationText('unknown', intent.language));
        }
      }
    } catch {
      player.setVoiceAudioDucking(false);
      setVoiceStatus('idle');
      setVoiceErrorText('Gagal memproses perintah suara. Periksa koneksi atau coba ketik langsung.');
    }
  };

  // Mount global Voice Assistant "X" controller once & wire TWS/wired headset triggers
  useEffect(() => {
    const controller = createVoiceXController({
      onStatusChange: (nextStatus) => setVoiceStatus(nextStatus),
      onTranscript: (text) => setVoiceTranscript(text),
      onIntent: (intent) => executeVoiceIntentRef.current(intent),
      onDuckAudio: (ducked) => player.setVoiceAudioDucking(ducked),
      onError: (msg) => setVoiceErrorText(msg),
    });
    voiceControllerRef.current = controller;

    if (loadHandsFreeVoiceEnabled()) {
      if (isAndroidScreenOffVoiceSupported()) {
        void startNativeScreenOffVoiceStandby(preferences.language === 'en' ? 'en-US' : 'id-ID').then(
          (res) => {
            if (res.started) setScreenOffVoiceActive(true);
          }
        );
      } else if (isVoiceRecognitionSupported()) {
        controller.startStandby();
      }
    }

    player.registerVoiceAssistantTrigger(() => {
      void startVoiceListeningForSource('headset_button', 'id-ID');
    });

    return () => {
      cancelAutoListenCountdown();
      player.registerVoiceAssistantTrigger(null);
      stopVoiceFeedback();
      controller.dispose();
      voiceControllerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ReFourX v11 Android Native Screen-Off Voice X ("Hello X" / "Halo X" + TWS Button)
  useEffect(() => {
    if (!isAndroidScreenOffVoiceSupported()) return;
    let active = true;
    void getNativeScreenOffVoiceStatus().then((st) => {
      if (!active) return;
      setScreenOffVoiceActive(Boolean(st.standbyRunning));
      if (st.audioRoute) {
        setVoiceAudioRoute(mapNativeRouteToVoiceAudioRoute(st.audioRoute));
      }
      if (st.standbyRunning) {
        // Yield WebView SpeechRecognition standby so native Foreground Service owns the mic cleanly
        voiceControllerRef.current?.stopStandby();
      }
    });

    const unsubStatus = subscribeNativeVoiceStatus((ev) => {
      if (!active) return;
      setScreenOffVoiceActive(ev.standbyRunning);
      setVoiceAudioRoute(mapNativeRouteToVoiceAudioRoute(ev.audioRoute));
      if (ev.standbyRunning) {
        voiceControllerRef.current?.stopStandby();
      }
      if (ev.listening) {
        setVoiceErrorText(null);
        setVoiceStatus('listening');
      } else if (ev.phase === 'no_match') {
        if (ev.message) {
          setVoiceErrorText(ev.message);
        }
        setVoiceStatus(ev.standbyRunning ? 'standby' : 'idle');
      } else if (ev.phase === 'standby') {
        setVoiceStatus('standby');
      } else if (ev.phase === 'stopped' || ev.phase === 'idle') {
        setVoiceStatus('idle');
      }
    });

    const unsubPartial = subscribeNativeVoicePartial((ev) => {
      if (!active) return;
      setVoiceErrorText(null);
      setVoiceTranscript(ev.transcript);
    });

    const unsubCmd = subscribeNativeVoiceCommands((ev) => {
      if (!active) return;
      setVoiceTranscript(ev.rawTranscript);
      if (ev.commandType === 'wake_only') {
        const greetingText = ev.query?.trim() || pickWakeGreeting(ev.language);
        setVoiceDrawerOpen(true);
        setVoiceStatus('listening');
        setVoiceFeedbackText(greetingText);
        setVoiceChatTurns((prev) => {
          const next = appendCurhatTurn(prev, {
            role: 'assistant',
            text: greetingText,
            timestamp: Date.now(),
            category: 'greeting',
          });
          voiceChatTurnsRef.current = next;
          return next;
        });
        return;
      }
      if (ev.handledNatively) {
        setVoiceFeedbackText(
          ev.language === 'en-US'
            ? `Executed natively: ${ev.commandType}`
            : `Perintah dijalankan: ${ev.rawTranscript}`
        );
        return;
      }
      // Online search / play_song / playlist / mood / curhat / free-chat / smart intents forwarded from native service
      const parsed = parseVoiceIntent(ev.rawTranscript);
      void executeVoiceIntentRef.current(parsed);
    });

    return () => {
      active = false;
      unsubStatus();
      unsubPartial();
      unsubCmd();
    };
  }, []);

  const handleActivateVoiceX = useCallback(() => {
    void startVoiceListeningForSource('orb_tap');
  }, [startVoiceListeningForSource]);

  const handleCancelVoiceX = useCallback(() => {
    cancelAutoListenCountdown();
    stopVoiceFeedback();
    voiceControllerRef.current?.cancelListening();
    if (isAndroidScreenOffVoiceSupported()) {
      void cancelNativeVoiceListening();
    }
    setVoiceStatus((prev) => (prev === 'standby' ? 'standby' : 'idle'));
    setVoiceErrorText(null);
  }, [cancelAutoListenCountdown]);

  const handleToggleHandsFreeVoiceX = useCallback(() => {
    const lang = preferences.language === 'en' ? 'en-US' : 'id-ID';
    if (isAndroidScreenOffVoiceSupported()) {
      const currentlyOn = handsFreeVoice || screenOffVoiceActive;
      const next = !currentlyOn;
      saveHandsFreeVoiceEnabled(next);
      setHandsFreeVoice(next);
      if (next) {
        void startNativeScreenOffVoiceStandby(lang).then((res) => {
          if (res.permissionRequested) {
            showToast('Izinkan mikrofon & notifikasi Android agar "Hai X" / "Hello X" siaga saat layar mati.');
          } else if (res.started) {
            setScreenOffVoiceActive(true);
            if (res.ignoringBatteryOptimizations === false) {
              showToast('Siaga Layar Mati aktif! Izinkan bebas optimasi baterai agar "Hai X" tetap responsif saat sleep.');
              void requestAndroidBatteryOptimizationExemption();
            } else {
              showToast('Siaga Layar Mati "Hai X" / "Hello X" aktif di latar belakang Android.');
            }
          } else {
            saveHandsFreeVoiceEnabled(false);
            setHandsFreeVoice(false);
            showToast(res.error || 'Gagal menyalakan layanan mikrofon latar belakang Android.');
          }
        });
      } else {
        void stopNativeScreenOffVoiceStandby().then(() => {
          setScreenOffVoiceActive(false);
          showToast('Siaga Layar Mati "Halo X" dimatikan.');
        });
      }
      return;
    }

    setHandsFreeVoice((prev) => {
      const next = !prev;
      saveHandsFreeVoiceEnabled(next);
      if (next) {
        if (!isVoiceRecognitionSupported()) {
          saveHandsFreeVoiceEnabled(false);
          setVoiceDrawerOpen(true);
          showToast('Mode chat interaktif X terbuka — mikrofon latar tidak didukung di browser ini.');
          return false;
        }
        voiceControllerRef.current?.startStandby();
        showToast('Siaga Hands-Free "Halo X" / "Hey X" aktif (tetap jalan saat jendela diminimize).');
      } else {
        voiceControllerRef.current?.stopStandby();
        showToast('Siaga Hands-Free "Halo X" dimatikan.');
      }
      return next;
    });
  }, [handsFreeVoice, preferences.language, screenOffVoiceActive, showToast]);

  const handleToggleVoiceTts = useCallback(() => {
    setVoiceTtsEnabled((prev) => {
      const next = !prev;
      saveVoiceTtsEnabled(next);
      if (!next) stopVoiceFeedback();
      return next;
    });
  }, []);

  const handleToggleAutoListenFollowUp = useCallback(() => {
    setAutoListenFollowUp((prev) => {
      const next = !prev;
      saveAutoListenFollowUpEnabled(next);
      if (!next) cancelAutoListenCountdown();
      return next;
    });
  }, [cancelAutoListenCountdown]);

  const handleSubmitTypedVoiceCommand = useCallback(
    (cmd: string) => {
      cancelAutoListenCountdown();
      setVoiceDrawerOpen(true);
      setVoiceErrorText(null);
      setVoiceFeedbackText('');
      setVoiceStatus('processing');
      void voiceControllerRef.current?.submitTextCommand(cmd);
    },
    [cancelAutoListenCountdown]
  );

  // ReFourX v10 Session 2: Event-Driven Cross-Platform Widget Sync & Inbound Action Router
  const [widgetPrefs, updateWidgetPrefs] = useWidgetPrefs();
  const [widgetArtworkThumb, setWidgetArtworkThumb] = useState<{
    url: string;
    base64: string | null;
  }>({ url: '', base64: null });

  const currentTrackArtwork =
    player.currentTrack?.artworkUrl || player.currentTrack?.artworkHdUrl || '';
  useEffect(() => {
    if (!currentTrackArtwork) {
      setWidgetArtworkThumb({ url: '', base64: null });
      return;
    }
    let cancelled = false;
    void downscaleArtworkToThumbnailBase64(currentTrackArtwork, 128).then((b64) => {
      if (!cancelled) {
        setWidgetArtworkThumb({ url: currentTrackArtwork, base64: b64 });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [currentTrackArtwork]);

  const widgetLyricWindow = useMemo(
    () =>
      extractActiveLyricWindow(
        player.lyrics?.synced,
        player.currentTime,
        player.lyricOffsetMs
      ),
    [player.lyrics?.synced, player.currentTime, player.lyricOffsetMs]
  );

  const currentTrackId = player.currentTrack?.id || null;
  const currentTrackTitle = player.currentTrack?.title || 'ReFourX Music';
  const currentTrackArtist = player.currentTrack?.artist || 'Ketuk Putar atau panggil Bot X';
  const currentTrackLiked = Boolean(currentTrackId && likedIds.has(currentTrackId));
  const widgetAccentHex = activeFestival?.accentHex || '#C4F135';
  const widgetAuraRgb = player.ambientColor || '196, 241, 53';
  const widgetVoiceListening = voiceStatus === 'listening';
  const widgetThumbReady =
    widgetArtworkThumb.url === currentTrackArtwork ? widgetArtworkThumb.base64 : null;
  const widgetActiveLyric = widgetPrefs.syncLyricsToNativeWidgets
    ? widgetLyricWindow.activeLine
    : '';
  const widgetPrevLyric = widgetPrefs.syncLyricsToNativeWidgets ? widgetLyricWindow.prevLine : '';
  const widgetNextLyric = widgetPrefs.syncLyricsToNativeWidgets ? widgetLyricWindow.nextLine : '';

  useEffect(() => {
    void syncWidgetSnapshotEventDriven({
      trackId: currentTrackId,
      title: currentTrackTitle,
      artist: currentTrackArtist,
      artworkUrl: currentTrackArtwork || null,
      artworkThumbnailBase64: widgetThumbReady,
      isPlaying: player.isPlaying,
      isLiked: currentTrackLiked,
      activeLyricLine: widgetActiveLyric,
      prevLyricLine: widgetPrevLyric,
      nextLyricLine: widgetNextLyric,
      accentHex: widgetAccentHex,
      auraRgb: widgetAuraRgb,
      moodPresets: DEFAULT_WIDGET_MOODS,
      voiceListening: widgetVoiceListening,
    });
  }, [
    currentTrackArtist,
    currentTrackArtwork,
    currentTrackId,
    currentTrackLiked,
    currentTrackTitle,
    player.isPlaying,
    widgetAccentHex,
    widgetActiveLyric,
    widgetAuraRgb,
    widgetNextLyric,
    widgetPrevLyric,
    widgetThumbReady,
    widgetVoiceListening,
  ]);

  const handleWidgetActionRef = useRef<(payload: WidgetActionPayload) => Promise<void>>(async () => {});
  handleWidgetActionRef.current = async (payload: WidgetActionPayload) => {
    switch (payload.action) {
      case 'ACTION_PREV': {
        player.prevTrack();
        return;
      }
      case 'ACTION_NEXT': {
        player.nextTrack();
        return;
      }
      case 'ACTION_PLAY_PAUSE': {
        if (player.currentTrack) {
          player.togglePlayPause();
          return;
        }
        const likedPl = playlists.find((p) => p.id === 'liked');
        const fallbackPool = filterBlockedTracks(
          likedPl && likedPl.tracks.length > 0 ? likedPl.tracks : recentlyPlayed
        );
        if (fallbackPool.length > 0) {
          await player.playTrack(fallbackPool[0], fallbackPool.slice(0, 20));
        }
        return;
      }
      case 'ACTION_LIKE': {
        if (player.currentTrack) {
          handleToggleLike(player.currentTrack);
        }
        return;
      }
      case 'ACTION_SUMMON_X': {
        handleActivateVoiceX();
        return;
      }
      case 'ACTION_PLAY_MOOD': {
        const moodId = payload.moodId || 'favorites';
        if (moodId === 'favorites') {
          const likedPl = playlists.find((p) => p.id === 'liked');
          const safeLiked = filterBlockedTracks(likedPl?.tracks || []);
          if (safeLiked.length > 0) {
            await player.playTrack(safeLiked[0], safeLiked.slice(0, 30));
            showToast('Memutar Lagu Favorit dari Widget ReFourX.');
          } else {
            showToast('Belum ada Lagu Favorit tersimpan.');
          }
          return;
        }
        const preset = DEFAULT_WIDGET_MOODS.find((m) => m.id === moodId);
        const query = preset?.query || (moodId === 'fokus' ? 'lofi deep focus study' : 'chill acoustic mix');
        showToast(`Menyiapkan ${preset?.label || 'Mix ReFourX'}...`);
        try {
          const results = await searchFullCatalog(query, 'all');
          const safe = filterBlockedTracks(results.tracks || []);
          if (safe.length > 0) {
            await player.playTrack(safe[0], safe.slice(0, 15));
          } else {
            showToast(`Tidak menemukan lagu untuk ${preset?.label || moodId}.`);
          }
        } catch {
          showToast('Gagal memuat mood — periksa koneksi internet.');
        }
      }
    }
  };

  useEffect(() => {
    const stopNativeListeners = initNativeWidgetActionListeners();
    const stopActionSub = subscribeWidgetActions((payload) => {
      void handleWidgetActionRef.current(payload);
    });
    return () => {
      stopActionSub();
      stopNativeListeners();
    };
  }, []);

  return (
    <>
      {/* Single Persistent Top-Level Intro Overlay: never unmounts or restarts when authState transitions */}
      {showSplash && (
        <SplashIntro
          key={splashKey}
          visible={showSplash}
          mode={introModeResolved}
          onComplete={handleSplashComplete}
        />
      )}

      {entryView === 'splash_skeleton' ? (
        <div className="min-h-screen bg-[#060606] text-white flex flex-col items-center justify-center">
          {!showSplash && (
            <XKilatLoader variant="fullscreen" label="Memulihkan sesi ReFourX..." />
          )}
        </div>
      ) : entryView === 'front_door' ? (
        <div className="relative min-h-screen bg-[#0B0F0C] text-[#F4F7F4]">
          <EntryGateScreen
            authReason={authState.reason}
            onContinueGuest={() => {
              saveEntryChoice('guest');
              prevEntryChoiceRef.current = 'guest';
              setEntryChoice('guest');
              showToast('Masuk sebagai Tamu — semua fitur lokal siap dipakai.');
            }}
            onAuthenticated={(profile) => {
              if (profile) setUserProfile(profile);
              saveEntryChoice('account');
              prevEntryChoiceRef.current = 'account';
              setEntryChoice('account');
            }}
          />
        </div>
      ) : (
        <div className="relative min-h-screen max-w-[100vw] bg-[var(--klyx-bg-base,#0B0F0C)] text-[var(--takt-text,#F4F7F4)] flex flex-col overflow-x-hidden">
          {/* Subtle Ambient Dark-Green Radial Atmosphere */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-x-0 top-0 h-[360px] opacity-30 transition-colors duration-700"
            style={{
              background: `radial-gradient(ellipse 75% 55% at 50% -10%, rgba(${player.ambientColor}, 0.24), transparent 72%)`,
            }}
          />

      {/* Desktop Compact Sidebar (228px / 68px) + Top Bar (h-14) + Mobile Sub-Tab Header */}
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
        activeCategory={activeTopCategory}
        onSelectCategory={(cat) => {
          setActiveTopCategory(cat);
          if (cat === 'podcast') {
            setSearchInput('npr tiny desk concert');
            setActiveTab('search');
          } else if (cat === 'radio') {
            setSearchInput('lofi hip hop radio 24/7');
            setActiveTab('search');
          } else if (cat === 'music' || cat === 'all') {
            if (activeTab === 'search' && (searchInput === 'npr tiny desk concert' || searchInput === 'lofi hip hop radio 24/7')) {
              setSearchInput('');
            }
            setActiveTab('home');
          }
        }}
        sidebarCollapsed={sidebarCollapsed}
        onToggleSidebarCollapse={() => setSidebarCollapsed((c) => !c)}
        isOnline={isOnline}
        offlineCount={offlineTracks.length}
        sessionBytes={totalSessionBytes}
        extraDataSaver={extraDataSaver}
        eqEnabled={player.eqEnabled}
        listenerName={userProfile?.name || preferences.listenerName}
        userAvatarUrl={userProfile?.avatarUrl}
        regionCode={preferences.regionCode}
        isLoggedIn={authState.status === 'signedIn'}
        onToggleExtraDataSaver={handleToggleExtraDataSaver}
        onOpenEq={() => setEqOpen(true)}
        onOpenListen={() => setListenOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onOpenSocial={() => setActiveTab('social')}
        onOpenStudio={() => setStudioOpen(true)}
        onOpenCam={() => setCamOpen(true)}
        onOpenDriving={() => setDrivingOpen(true)}
        onReplayIntro={handleReplayIntro}
      />

      {/* Main Content Workspace */}
      <div
        className={`relative z-10 md:pt-14 flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ${
          sidebarCollapsed ? 'md:pl-[68px]' : 'md:pl-[228px]'
        }`}
      >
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
              {player.lastTrackDiagnostic && (
                <button
                  type="button"
                  onClick={() => setTrackDiagOpen(true)}
                  className="h-7 px-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-white/90 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Detail</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setTrackDiagOpen(false);
                  player.clearError();
                }}
                aria-label="Tutup pesan kesalahan"
                className="text-[#A1A1AA] hover:text-[#FFFFFF] cursor-pointer ml-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* TAKT v5: Sanitized Track Diagnostic Modal ("Diagnostik Lagu" — R22) */}
        {trackDiagOpen && player.lastTrackDiagnostic && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Diagnostik Lagu"
            className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setTrackDiagOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-2xl bg-[#111111] border border-white/[0.14] p-4 sm:p-5 space-y-3 text-left shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold text-white">Diagnostik Lagu</h2>
                  <p className="text-[11px] text-white/55">
                    Ringkasan tangga sumber yang dicoba (tanpa token/URL rahasia)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTrackDiagOpen(false)}
                  aria-label="Tutup Diagnostik Lagu"
                  className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <pre className="max-h-64 overflow-auto rounded-xl bg-[#090909] border border-white/[0.08] p-3 text-[11px] leading-relaxed font-mono text-white/85 whitespace-pre-wrap break-words">
                {formatSanitizedTrackDiagnostic(player.lastTrackDiagnostic)}
              </pre>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const text = formatSanitizedTrackDiagnostic(player.lastTrackDiagnostic!);
                    if (navigator.clipboard?.writeText) {
                      void navigator.clipboard.writeText(text).then(() => {
                        showToast('Laporan diagnostik lagu disalin.');
                      });
                    }
                  }}
                  className="h-9 px-3.5 rounded-full bg-white text-[#090909] text-xs font-extrabold cursor-pointer"
                >
                  Salin laporan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTrackDiagOpen(false);
                    void player.playAlternateVersion();
                  }}
                  className="h-9 px-3.5 rounded-full bg-white/[0.10] hover:bg-white/[0.18] text-white text-xs font-bold cursor-pointer"
                >
                  Putar versi lain
                </button>
              </div>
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
                  activeTopCategory={activeTopCategory}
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
                  onOpenProfile={() => setProfileOpen(true)}
                  onOpenSettings={(focus) => {
                    setSettingsFocusSection(focus ?? null);
                    setSettingsOpen(true);
                  }}
                  activeFestival={activeFestival}
                  onOpenBirthdayCard={() => setBirthdayOpen(true)}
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
                  fallback={<XKilatLoader variant="inline" label="Memuat Playlist..." />}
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
                    onUpdatePlaylistTrack={handleUpdatePlaylistTrack}
                    onExportPlaylists={handleExportPlaylists}
                    onImportPlaylistsJson={handleImportPlaylistsJson}
                    onImportBundles={handleImportBundles}
                    onImportPublicUrl={handleImportPublicUrl}
                    onResyncPlaylist={handleResyncPlaylist}
                    onPlayTrack={player.playTrack}
                    onTogglePlayPause={player.togglePlayPause}
                    onDownloadTrack={(t) => handleDownloadTrack(t)}
                    onBatchDownloadPlaylist={handleDownloadAllPlaylist}
                    onOpenContextMenu={setContextTrack}
                    showCreateModal={showCreatePlaylistModal}
                    onSetShowCreateModal={setShowCreatePlaylistModal}
                    onRestoreTrashedPlaylist={handleRestoreTrashedPlaylist}
                  />
                </Suspense>
              )}

              {activeTab === 'social' && (
                <Suspense
                  fallback={<XKilatLoader variant="inline" label="Memuat ReFourX Sosial..." />}
                >
                  <SocialHubView
                    player={player}
                    userProfile={userProfile}
                    onUserProfileChange={setUserProfile}
                    recentTracks={recentlyPlayed}
                    initialMomentText={pendingDmMomentText}
                    onClearInitialMoment={() => setPendingDmMomentText(null)}
                    onPlayTrack={(t) => void player.playTrack(t)}
                    onOpenAuthSettings={() => setProfileOpen(true)}
                    onOpenWrappedStory={() => setWrappedStoryOpen(true)}
                    onOpenStudio={() => setStudioOpen(true)}
                    onOpenCam={() => setCamOpen(true)}
                    stories={klyxStories}
                    onOpenStoryComposer={(t) =>
                      setStoryComposerState({
                        open: true,
                        track: t || player.currentTrack || recentlyPlayed[0] || null,
                        wrappedBadge: null,
                      })
                    }
                    onOpenStoryViewer={(idx) => setStoryViewerState({ open: true, index: idx })}
                  />
                </Suspense>
              )}

              {activeTab === 'offline' && (
                <Suspense
                  fallback={<XKilatLoader variant="inline" label="Memuat Offline Deck..." />}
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
                    onRetryDownloadTrack={(t) => void handleDownloadTrack(t, false, true)}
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
        onOpenBooster={() => setBoosterOpen(true)}
        onOpenContextMenu={setContextTrack}
        onFindSimilarByPsychology={handleFindSimilarByPsychology}
        onShareTrack={handleShareTrack}
        onOpenSongClipStory={(t) => {
          setIslandExpanded(false);
          setStoryComposerState({ open: true, track: t, wrappedBadge: null });
        }}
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
        onBlockTrack={handleBlockTrack}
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
        eqEnabled={player.eqEnabled}
        extraDataSaver={extraDataSaver}
        onOpenStudio={() => setStudioOpen(true)}
        onOpenCam={() => setCamOpen(true)}
        onOpenEq={() => setEqOpen(true)}
        onOpenDriving={() => setDrivingOpen(true)}
        onToggleExtraDataSaver={handleToggleExtraDataSaver}
      />

      {/* TAKT Listen Acoustic Oscilloscope & Lyric Modal */}
      {listenOpen && (
        <Suspense fallback={null}>
          <KlyxListenModal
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
        onShareTrackToStory={(t) =>
          setStoryComposerState({ open: true, track: t, wrappedBadge: null })
        }
        onBlockTrack={handleBlockTrack}
      />

      {/* 5-Band Equalizer & Data Saver Modal */}
      {eqOpen && (
        <Suspense fallback={<ModalSuspenseFallback label="Memuat Equalizer..." />}>
          <EqualizerModal
            open={eqOpen}
            player={player}
            dataStats={dataStats}
            extraDataSaver={extraDataSaver}
            cacheClearedMsg={cacheClearedMsg}
            crossfadeSec={preferences.crossfadeSec}
            onChangeCrossfade={(sec) => handleUpdatePreferences({ crossfadeSec: sec })}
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
        extraDataSaver={extraDataSaver}
        seedTrackTitle={smartQueueSeedTitle}
        smartQueueMode={preferences.smartQueueMode ?? 'strict'}
        onChangeSmartQueueMode={handleChangeSmartQueueMode}
        refreshingSmartQueue={refreshingSmartQueue}
        onRefreshSmartQueue={() => void handleRefreshSmartQueue()}
        onToast={showToast}
        onUndoToast={showUndoToast}
        onClose={() => setQueueOpen(false)}
      />

      {/* Global Subtle Live Holiday Backdrop (GPU-composited, auto-paused on hidden tab / low battery / data saver) */}
      <FestivalLiveBackdrop
        themeId={activeFestival?.id ?? 'none'}
        liveAnimationsEnabled={preferences.festivalLiveAnimationsEnabled !== false}
        extraDataSaver={extraDataSaver}
        batteryLevel={batteryState.level}
        batteryCharging={batteryState.charging}
      />

      {/* 5-Second Undo Toast when removing tracks from queue or playlist */}
      {undoToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 -translate-x-1/2 z-[95] bottom-[154px] md:bottom-24 px-4 py-2.5 rounded-full bg-[#141715]/95 backdrop-blur-xl border border-white/15 shadow-2xl flex items-center gap-3 max-w-[92vw]"
        >
          <span className="text-xs font-medium text-white/90 truncate">{undoToast.message}</span>
          <button
            type="button"
            onClick={() => {
              if (undoToastTimerRef.current) window.clearTimeout(undoToastTimerRef.current);
              undoToast.onUndo();
              setUndoToast(null);
            }}
            className="h-7 px-3 rounded-full bg-[var(--klyx-accent-primary,#C4F135)] text-[var(--takt-accent-fg,#0B0F0C)] text-[11px] font-extrabold shrink-0 cursor-pointer"
          >
            Urungkan
          </button>
        </div>
      )}

      {/* KLYX Wrapped 5-Slide Editorial Story Showcase */}
      {wrappedStoryOpen && (
        <Suspense fallback={<ModalSuspenseFallback label="Memuat ReFourX Wrapped..." />}>
          <WrappedStoryModal
            open={wrappedStoryOpen}
            listenerName={userProfile?.name || preferences.listenerName || `Pendengar ${BRAND.name}`}
            userAvatarUrl={userProfile?.avatarUrl ?? null}
            recentTracks={recentlyPlayed}
            onClose={() => setWrappedStoryOpen(false)}
            onPlayTrack={(t) => {
              void player.playTrack(t);
            }}
            onOpenSongClipStory={(t, wrappedBadge) => {
              setWrappedStoryOpen(false);
              setStoryComposerState({
                open: true,
                track: t || player.currentTrack || recentlyPlayed[0] || null,
                wrappedBadge,
              });
            }}
            onShareToSocial={(payload) => {
              setPendingDmMomentText(`${payload.title}: ${payload.subtitle}`);
              setWrappedStoryOpen(false);
              setActiveTab('social');
              showToast('Kartu ReFourX Wrapped siap dibagikan di ReFourX Sosial & DM!');
            }}
          />
        </Suspense>
      )}

      {/* Universal Playable Song-Clip Story Composer */}
      {storyComposerState.open && (
        <Suspense fallback={null}>
          <SongClipStoryComposerModal
            open={storyComposerState.open}
            initialTrack={storyComposerState.track}
            initialWrappedBadge={storyComposerState.wrappedBadge ?? null}
            recentTracks={recentlyPlayed}
            authorName={userProfile?.name || preferences.listenerName || 'Pendengar ReFourX'}
            authorAvatarUrl={userProfile?.avatarUrl ?? null}
            isPlaying={player.isPlaying}
            onPreviewTrackClip={(track, startSec) => {
              if (player.currentTrack?.id === track.id) {
                player.seekTo(startSec);
                if (!player.isPlaying) player.togglePlayPause();
              } else {
                void player.playTrack(track).then(() => {
                  window.setTimeout(() => player.seekTo(startSec), 450);
                });
              }
            }}
            onTogglePlayPause={player.togglePlayPause}
            onStoryPosted={() => {
              setKlyxStories(loadKlyxStories());
              setStoryComposerState({ open: false, track: null, wrappedBadge: null });
              setActiveTab('social');
              showToast('Story cuplikan lagu berhasil diposting ke ReFourX Sosial!');
            }}
            onClose={() => setStoryComposerState({ open: false, track: null, wrappedBadge: null })}
          />
        </Suspense>
      )}

      {/* Full-Screen 9:16 Playable KLYX Story Viewer */}
      {storyViewerState.open && klyxStories.length > 0 && (
        <Suspense fallback={null}>
          <StoryViewerModal
            open={storyViewerState.open}
            stories={klyxStories}
            initialIndex={storyViewerState.index}
            viewerName={userProfile?.name || preferences.listenerName || 'Pendengar ReFourX'}
            onClose={() => setStoryViewerState({ open: false, index: 0 })}
            onPlayStoryClip={(track, startSec) => {
              if (player.currentTrack?.id === track.id) {
                player.seekTo(startSec);
                if (!player.isPlaying) player.togglePlayPause();
              } else {
                void player.playTrack(track).then(() => {
                  window.setTimeout(() => player.seekTo(startSec), 450);
                });
              }
            }}
            onPlayFullTrack={(track) => {
              setStoryViewerState({ open: false, index: 0 });
              void player.playTrack(track);
            }}
            onReact={(storyId, emoji) => {
              setKlyxStories(reactToKlyxStory(storyId, emoji));
            }}
            onReply={(storyId, sender, text) => {
              setKlyxStories(replyToKlyxStory(storyId, sender, text));
            }}
          />
        </Suspense>
      )}

      {birthdayOpen && (
        <Suspense fallback={null}>
          <BirthdayCelebrationModal
            open={birthdayOpen}
            listenerName={userProfile?.name || preferences.listenerName || `Pendengar ${BRAND.name}`}
            birthDate={preferences.birthDate}
            recentTracks={recentlyPlayed}
            onClose={() => setBirthdayOpen(false)}
            onPlayTrack={(t) => {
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

      {/* Global Command Palette (Ctrl+K / Cmd+K) */}
      {commandPaletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette
            open={commandPaletteOpen}
            onClose={() => setCommandPaletteOpen(false)}
            actions={commandActions}
            searchableTracks={[
              ...recentlyPlayed,
              ...playlists.flatMap((pl) => pl.tracks),
              ...shelves.flatMap((s) => s.tracks),
            ]}
            onPlayTrack={(t) => void player.playTrack(t)}
            onSearchCatalog={(q) => {
              setSearchInput(q);
              setDebouncedQuery(q);
              setActiveTab('search');
            }}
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
            voiceXActive={voiceStatus === 'listening' || voiceStatus === 'processing' || voiceStatus === 'speaking'}
            handsFreeXEnabled={handsFreeVoice}
            voiceXFeedback={voiceFeedbackText || voiceTranscript || voiceErrorText}
            onTriggerVoiceX={handleActivateVoiceX}
            onToggleHandsFreeX={handleToggleHandsFreeVoiceX}
          />
        </Suspense>
      )}

      {/* TAKT v4.3: TAKT Studio (Kartu Lirik, Poster 1-5 Lagu, Foto Depth Cutout, 15s Video) */}
      {studioOpen && (
        <Suspense fallback={<ModalSuspenseFallback label={`Memuat ${BRAND.features.studio}...`} />}>
          <KlyxStudioModal
            open={studioOpen}
            trackTitle={player.currentTrack?.title || `${BRAND.name} Audio`}
            artist={player.currentTrack?.artist || `Pendengar ${BRAND.name}`}
            currentTrack={player.currentTrack}
            availableTracks={[
              ...recentlyPlayed,
              ...playlists.flatMap((pl) => pl.tracks),
              ...shelves.flatMap((s) => s.tracks),
            ]}
            defaultLyrics={
              studioCustomLyrics ||
              player.lyrics?.synced?.slice(0, 4).map((l) => l.text) || [
                'Dengarkan musik tanpa batas',
                'Dengan ruang gelap hangat ReFourX',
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
              getActiveAudioUrl: player.getActiveAudioUrl,
              getActiveChannel: player.getActiveChannel,
            }}
            onOpenCam={() => setCamOpen(true)}
            onClose={() => {
              setStudioOpen(false);
              setStudioCustomLyrics(null);
            }}
          />
        </Suspense>
      )}

      {/* KLYX v6 Volume Booster Modal (100% - 400% + Limiter + Safety Gate) */}
      {boosterOpen && (
        <Suspense fallback={null}>
          <VolumeBoosterModal
            open={boosterOpen}
            onClose={() => setBoosterOpen(false)}
            boostPercent={player.boostPercent}
            onChangeBoostPercent={player.setBoostPercent}
            limiterActive={player.boostLimiterActive}
            unsupportedReason={player.boostUnsupportedReason}
            onSwitchToBoostableSource={() => void player.switchToBoostableSource()}
            currentTrackId={player.currentTrack?.id ?? null}
            currentTrackTitle={player.currentTrack?.title ?? null}
            perTrackSavedPercent={player.perTrackBoostPercent}
            onToggleSavePerTrack={(save) => void player.toggleSavePerTrackBoost(save)}
            boostRemember={preferences.boostRemember ?? false}
            onToggleBoostRemember={() =>
              handleUpdatePreferences({ boostRemember: !(preferences.boostRemember ?? false) })
            }
            preferBoostableSource={preferences.boostPreferBoostableSource ?? false}
            onTogglePreferBoostableSource={() =>
              handleUpdatePreferences({
                boostPreferBoostableSource: !(preferences.boostPreferBoostableSource ?? false),
              })
            }
            highBoostConfirmed={highBoostConfirmed}
            onConfirmHighBoost={() => setHighBoostConfirmed(true)}
          />
        </Suspense>
      )}

      {/* KLYX v6 Cam — Vertical HD Camera + 12 Floating Lyric Filters */}
      {camOpen && (
        <Suspense fallback={<ModalSuspenseFallback label={`Memuat ${BRAND.features.cam}...`} />}>
          <KlyxCamModal
            open={camOpen}
            onClose={() => setCamOpen(false)}
            player={player}
            fallbackTrack={recentlyPlayed[0] || BUILTIN_STUDIO_TRACKS[0] || null}
          />
        </Suspense>
      )}

      {/* K16: One-time opt-in Guest -> Account local backup dialog (default "Nanti", never auto-uploads) */}
      {guestBackupDialogOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="klyx-guest-backup-title"
          className="fixed inset-0 z-[92] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-3xl bg-[#151B16] border border-[#C4F135]/30 p-5 space-y-4">
            <h3 id="klyx-guest-backup-title" className="font-display text-base font-bold text-white">
              Cadangkan data lokal ke akun?
            </h3>
            <p className="text-xs text-white/70 leading-relaxed">
              Kamu sebelumnya memakai Mode Tamu. Jika ingin, playlist lokal, lagu disukai, dan
              riwayat dengar dapat dicadangkan ke akun barumu. Tidak ada data yang diunggah otomatis
              tanpa persetujuanmu.
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  markGuestBackupPromptHandled();
                  setGuestBackupDialogOpen(false);
                  showToast('Data lokal tetap tersimpan di perangkat ini.');
                }}
                className="flex-1 min-h-[44px] rounded-full bg-[#C4F135] text-[#0B0F0C] text-xs font-bold cursor-pointer"
              >
                Nanti saja
              </button>
              <button
                type="button"
                onClick={() => {
                  markGuestBackupPromptHandled();
                  setGuestBackupDialogOpen(false);
                  setProfileOpen(true);
                  showToast('Buka Profil & Akun > Sinkronkan untuk mencadangkan.');
                }}
                className="flex-1 min-h-[44px] rounded-full bg-white/10 hover:bg-white/15 text-white text-xs font-semibold cursor-pointer"
              >
                Cadangkan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAKT Sosial & DM is now a full-screen primary page (activeTab === 'social') */}

      {/* Dedicated User Profile & Account Modal */}
      {profileOpen && (
        <Suspense fallback={<ModalSuspenseFallback label="Memuat Profil..." />}>
          <ProfileModal
            open={profileOpen}
            onClose={() => setProfileOpen(false)}
            preferences={preferences}
            onUpdatePreferences={handleUpdatePreferences}
            recentTracks={recentlyPlayed}
            isGuestMode={authState.status !== 'signedIn' && entryChoice === 'guest'}
            onOpenFrontDoor={() => {
              clearEntryChoice();
              prevEntryChoiceRef.current = 'unset';
              setEntryChoice('unset');
            }}
            onSignOutComplete={() => {
              setProfileOpen(false);
              clearEntryChoice();
              prevEntryChoiceRef.current = 'unset';
              setEntryChoice('unset');
            }}
            userProfile={userProfile}
            onUserProfileChange={setUserProfile}
            onOpenWrappedStory={() => setWrappedStoryOpen(true)}
            onOpenTimeCapsule={() => setTimeCapsuleOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            onSimulateBirthday={() => {
              setSimulateBirthdayActive(true);
              setBirthdayOpen(true);
            }}
          />
        </Suspense>
      )}

      {/* Application & Audio Preferences Modal */}
      {settingsOpen && (
        <Suspense fallback={<ModalSuspenseFallback label="Memuat Pengaturan..." />}>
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
            onOpenBooster={() => setBoosterOpen(true)}
            onOpenProfile={() => setProfileOpen(true)}
            onSimulateBirthday={() => {
              setSimulateBirthdayActive(true);
              setBirthdayOpen(true);
            }}
            boostPercent={player.boostPercent}
            initialFocusSection={settingsFocusSection}
            onShowToast={showToast}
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
            Izinkan ReFourX berjalan di latar belakang agar lagu tidak berhenti saat layar mati.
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

      {/* Electron Desktop Delta Auto-Update Notification */}
      {desktopUpdate && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-4 right-4 sm:left-auto sm:right-6 z-[82] sm:max-w-sm rounded-full takt-glass border border-[var(--takt-accent)]/40 px-4 py-2.5 text-xs text-[#FFFFFF] shadow-[0_14px_40px_rgba(0,0,0,0.75)] flex items-center justify-between gap-3 ${
            hasCurrentTrack ? 'bottom-[216px] md:bottom-36' : 'bottom-[142px] md:bottom-20'
          }`}
        >
          <span className="pl-1 truncate">
            {desktopUpdate.status === 'downloaded'
              ? `Pembaruan ReFourX ${desktopUpdate.version ? `v${desktopUpdate.version} ` : ''}siap dipasang`
              : desktopUpdate.status === 'downloading'
                ? `Mengunduh pembaruan (${desktopUpdate.percent ?? 0}%)...`
                : `ReFourX ${desktopUpdate.version ? `v${desktopUpdate.version} ` : ''}tersedia`}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {desktopUpdate.status === 'available' && (
              <button
                type="button"
                onClick={() => {
                  const bridge = (
                    window as unknown as { taktDesktop?: { downloadUpdate?: () => Promise<boolean> } }
                  ).taktDesktop;
                  void bridge?.downloadUpdate?.();
                }}
                className="h-7 px-3 rounded-full bg-[var(--takt-accent)] text-[#090909] font-semibold text-[11px] cursor-pointer"
              >
                Unduh
              </button>
            )}
            {desktopUpdate.status === 'downloaded' && (
              <button
                type="button"
                onClick={() => {
                  const bridge = (
                    window as unknown as { taktDesktop?: { installUpdate?: () => Promise<boolean> } }
                  ).taktDesktop;
                  void bridge?.installUpdate?.();
                }}
                className="h-7 px-3 rounded-full bg-[var(--takt-accent)] text-[#090909] font-semibold text-[11px] cursor-pointer"
              >
                Pasang
              </button>
            )}
            <button
              type="button"
              onClick={() => setDesktopUpdate(null)}
              aria-label="Tutup pemberitahuan pembaruan desktop"
              className="text-white/55 hover:text-[#FFFFFF] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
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

      {/* ReFourX v10 Session 2: Draggable Web Floating Mini-Widget Preview (non-Electron) */}
      {!isElectronDesktopRuntime() && widgetPrefs.desktopMiniWidgetEnabled && (
        <DesktopMiniWidget
          mode="web-floating"
          onClose={() => updateWidgetPrefs({ desktopMiniWidgetEnabled: false })}
          onFocusMain={() => setActiveTab('home')}
        />
      )}

      {/* ReFourX v11: Global Hands-Free Voice Assistant "X" & Interactive Companion Drawer */}
      <VoiceOrbOverlay
        status={voiceStatus}
        drawerOpen={voiceDrawerOpen}
        handsFreeEnabled={handsFreeVoice}
        screenOffStandbyActive={screenOffVoiceActive}
        ttsEnabled={voiceTtsEnabled}
        autoListenEnabled={autoListenFollowUp}
        autoListenCountdownSec={autoListenCountdownSec}
        transcript={voiceTranscript}
        feedbackText={voiceFeedbackText}
        errorText={voiceErrorText}
        audioRoute={voiceAudioRoute}
        duckingActive={player.voiceDuckingActive}
        recognitionSupported={voiceRecognitionSupported}
        curhatCompanion={curhatCompanion}
        turns={voiceChatTurns}
        currentTrack={player.currentTrack}
        isPlaying={player.isPlaying}
        likedIds={likedIds}
        onOpenDrawer={() => setVoiceDrawerOpen(true)}
        onCloseDrawer={() => setVoiceDrawerOpen(false)}
        onActivateListening={handleActivateVoiceX}
        onCancelListening={handleCancelVoiceX}
        onToggleHandsFree={handleToggleHandsFreeVoiceX}
        onToggleTts={handleToggleVoiceTts}
        onToggleAutoListen={handleToggleAutoListenFollowUp}
        onCancelAutoListen={cancelAutoListenCountdown}
        onSubmitTypedCommand={handleSubmitTypedVoiceCommand}
        onDismissCompanion={() => setCurhatCompanion(null)}
        onPlayTherapyTrack={(track, queue) => {
          void player.playTrack(track, queue);
        }}
        onSkipTherapyTrack={() => {
          void player.nextTrack();
        }}
        onToggleLikeTrack={(track) => {
          handleToggleLike(track);
        }}
        onTogglePlayPause={() => {
          void player.togglePlayPause();
        }}
      />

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
      )}
    </>
  );
}
