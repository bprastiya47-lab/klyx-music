import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { AnimatePresence } from 'motion/react';
import { Radio, RefreshCw, WifiOff, X } from 'lucide-react';
import { BUILTIN_STUDIO_TRACKS, synthesizeStudioTrackBlob } from './audio/builtinCatalog';
import { ambienceSynth, startSmartStudySession } from './audio/ambienceSynth';
import { DynamicIslandPlayer } from './components/DynamicIslandPlayer';
import {
  DesktopRightDock,
  loadDesktopRightDockPrefs,
  saveDesktopRightDockPrefs,
  type DesktopRightDockTab,
} from './components/DesktopRightDock';
import { FloatingTopBar, type TopBarCategory } from './components/FloatingTopBar';
import { HomeView, type SavedSessionResume } from './components/HomeView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { QueueDrawer } from './components/QueueDrawer';
import { SplashIntro } from './components/SplashIntro';
import { EntryGateScreen } from './components/EntryGateScreen';
import {
  DetailCurtainContainer,
  PrismDeckPanel,
} from './components/transitions/RefourxPageTransition';
import {
  LiquidOnboarding,
  type LiquidOnboardingExitReason,
} from './components/onboarding/LiquidOnboarding';
import {
  isOnboardingForceQuery,
  markLiquidOnboardingDone,
  shouldShowLiquidOnboarding,
} from './components/onboarding/onboardingState';
import { XKilatLoader } from './components/XKilatLoader';
import { TrackContextMenu } from './components/TrackContextMenu';
import { FestivalLiveBackdrop } from './components/FestivalLiveBackdrop';
import { prefetchNextTrackLyricsIfNeeded } from './services/lyrics/lyricsStore';
import { APP_VERSION, BRAND, isAcceptedNativeScheme } from './brand/brand';
import { startVersionAutoCheck } from './services/autoUpdater';
import {
  applyFullAppFestivalTheme,
  getLocalCalendarDayKey,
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
import { useScreenWakeLock } from './hooks/useScreenWakeLock';
import {
  clearDiscordPresence,
  syncDiscordPresence,
} from './services/integrations/discordRpc';
import {
  flushOfflineScrobbleQueue,
  shouldScrobbleTrack,
  submitTrackScrobble,
} from './services/integrations/scrobbler';
import { createHybridTrackFromLocalFile } from './services/hybridLibrary';
import { parseAppDeepLink } from './utils/deepLinkRouter';
import {
  canStartOfflineDownload,
  loadSmartOfflineSettings,
} from './services/offlineCache';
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
  isSafeModeSessionActive,
  loadAppPreferences,
  saveAppPreferences,
  toggleUltraBatterySaverPreferences,
  type AppPreferences,
} from './utils/appPreferences';
import { readSafeStorage, removeSafeStorage, writeSafeStorage } from './utils/safeStorage';
import { createMultiTabPlaybackGuard } from './services/multiTabGuard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppModalRegistry } from './components/AppModalRegistry';
import { useAppNavigation, useGlobalAppShortcuts } from './hooks/useAppNavigation';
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
  isTrackBlocked,
  type BlockMode,
} from './features/v10/songBlocker/blockerEngine';
import {
  LEO_NO_SLEEP_CHANGED_EVENT,
  createVoiceXController,
  detectVoiceAudioRoute,
  isVoiceRecognitionSupported,
  loadAutoListenFollowUpEnabled,
  loadHandsFreeVoiceEnabled,
  loadLeoNoSleepEnabled,
  loadVoiceTtsEnabled,
  saveAutoListenFollowUpEnabled,
  saveHandsFreeVoiceEnabled,
  saveLeoNoSleepEnabled,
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
import { correctVoiceSearchQuery } from './features/v10/voiceBot/searchDeduplicate';
import {
  appendCurhatTurn,
  pickWakeGreeting,
  recommendCurhatTracksFromCatalog,
  type CurhatTurn,
} from './features/v10/voiceBot/curhatEngine';
import {
  clearLeoActiveGame,
  extractNicknameFromText,
  addLeoUserFacts,
  extractUserFactsFromMessage,
  getLeoDislikedTerms,
  loadLeoMemory,
  recordFavoriteArtist,
  recordFavoriteGenre,
  recordLeoAudioPreference,
  recordLeoPlaybackPattern,
  recordLeoTrackRepeat,
  recordLeoTrackSkip,
  recordLeoTurn,
  resetLeoMemory,
  resolveLeoSelectionReference,
  resolvePronounReferences,
  setLeoActiveGame,
  updateLeoEntities,
  updateLeoNickname,
  updateLeoPersonaStyle,
  type LeoMemoryState,
  type LeoPersonaStyle,
} from './features/v10/voiceBot/leoMemory';
import {
  answerChorusTimestampQuestion,
  answerListeningStats,
  buildSimilarVibeQuery,
  explainCurrentSong,
  extractLyricContextAroundTime,
  queryArtistKnowledge,
} from './features/v10/voiceBot/leoCatalogRag';
import {
  cancelOnDeviceSlmGeneration,
  evaluateLyricQuizGuess,
  loadLeoBrainMode,
  routeLeoMiddleBrain,
  startLyricQuiz,
  subscribeLeoBrainMode,
  type LeoBrainMode,
  type LyricQuizCandidate,
} from './features/v10/voiceBot/leoMiddleBrain';
import {
  filterAgentCuratedTracks,
  isLeoUndoCommand,
  peekLeoUndoSnapshot,
  planLeoAgentActions,
  popLeoUndoSnapshot,
  pushLeoUndoSnapshot,
  type PlannedLeoAction,
} from './features/v10/voiceBot/leoAgentPlanner';
import { resolveLeoKnowledgeAnswer } from './features/v10/voiceBot/leoKnowledgeGrounding';
import { loadLeoSlmModelTier } from './features/v10/voiceBot/leoSlmClient';
import {
  cleanColloquialMusicQuery,
  findMatchingLocalLibraryTracks,
  recoverUnknownVoiceIntent,
} from './features/v10/voiceBot/leoSmartRecovery';
import {
  cancelNativeVoiceListening,
  getNativeScreenOffVoiceStatus,
  isAndroidScreenOffVoiceSupported,
  mapNativeRouteToVoiceAudioRoute,
  openNativeAppSettings,
  requestAndroidBatteryOptimizationExemption,
  setNativeAndroidVoiceNoSleep,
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
import {
  cleanMediaDisplayArtist,
  cleanMediaDisplayTitle,
  updateMediaSessionLyricLine,
  updateMediaSessionPositionState,
} from './lib/mediaLifecycle';
import {
  pushSyncedLyricsNative,
  setLockscreenLyricsConfigNative,
  updateLockscreenLyricNative,
} from './player/engine/nativeAndroid';
import { updateIosLockscreenLyric } from './player/iosPlayback';

import {
  loadKlyxStories,
  reactToKlyxStory,
  replyToKlyxStory,
  type KlyxStoryItem,
} from './services/social/storyStore';
import {
  getDemoShowcaseCatalog,
  isDemoShowcaseMode,
  isSourceStatusRoute,
  shouldShowWhatsNew,
} from './utils/demoAndRelease';
import { extractPrimaryArtistName } from './services/metadataEnricher';
import { parseArtistDeepLinkParams } from './services/followedArtistsFeed';
import {
  evaluateLeoRadioDjTurn,
  loadLeoRadioDjEnabled,
  speakLeoRadioDjIntro,
} from './features/v10/voiceBot/leoRadioDj';

// Perceptual performance: code-split secondary views & heavy overlays (v13.2 startup optimization)
const SearchView = lazy(() =>
  import('./components/SearchView').then((m) => ({ default: m.SearchView }))
);
const LyricsFullscreenView = lazy(() =>
  import('./components/LyricsFullscreenView').then((m) => ({ default: m.LyricsFullscreenView }))
);
const OnboardingMiniModal = lazy(() =>
  import('./components/OnboardingMiniModal').then((m) => ({ default: m.OnboardingMiniModal }))
);
const WhatsNewV13Modal = lazy(() =>
  import('./components/WhatsNewV13Modal').then((m) => ({ default: m.WhatsNewV13Modal }))
);
const SourceStatusView = lazy(() =>
  import('./components/SourceStatusView').then((m) => ({ default: m.SourceStatusView }))
);
const ArtistProfileView = lazy(() =>
  import('./components/ArtistProfileView').then((m) => ({ default: m.ArtistProfileView }))
);
const OfflineDeckView = lazy(() =>
  import('./components/OfflineDeckView').then((m) => ({ default: m.OfflineDeckView }))
);
const PlaylistsView = lazy(() =>
  import('./components/PlaylistsView').then((m) => ({ default: m.PlaylistsView }))
);
const SocialHubView = lazy(() =>
  import('./components/SocialHubView').then((m) => ({ default: m.SocialHubView }))
);
const KlyxStudioModal = lazy(() =>
  import('./components/KlyxStudioModal').then((m) => ({ default: m.KlyxStudioModal }))
);
const KlyxCamModal = lazy(() =>
  import('./components/KlyxCamModal').then((m) => ({ default: m.KlyxCamModal }))
);
const WrappedStoryModal = lazy(() =>
  import('./components/WrappedStoryModal').then((m) => ({ default: m.WrappedStoryModal }))
);

const LAST_SESSION_STORAGE_KEY = 'takt_last_session_v1';
const MAX_CONCURRENT_DOWNLOADS = 2;

function loadSavedSession(): SavedSessionResume | null {
  try {
    const raw = readSafeStorage(LAST_SESSION_STORAGE_KEY);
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

  // ReFourX v13 Sculptural Folded-Ribbon X Intro (full 2.4s / short 1.35s / reduced 0.5s / off 0s)
  // On native Android/iOS where the OS SplashScreen already shows the Folded-Ribbon X emblem,
  // prefer the crisp 1.35s short intro when user hasn't forced full mode so startup stays snappy.
  const [introModeResolved, setIntroModeResolved] = useState<ResolvedIntroMode>(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const savedPref = loadAppPreferences().introMode;
    return resolveStartupIntroMode({
      preference: savedPref ?? (Capacitor.isNativePlatform() ? 'short' : 'full'),
      lastSeenVersion: loadLastIntroVersion(),
      currentVersion: APP_VERSION,
      reducedMotion: prefersReduced,
      firstVisitOnly: false,
    });
  });
  const [showSplash, setShowSplash] = useState<boolean>(() => introModeResolved !== 'off');
  const [splashKey, setSplashKey] = useState(0);
  const [showLiquidOnboarding, setShowLiquidOnboarding] = useState<boolean>(() =>
    shouldShowLiquidOnboarding({
      isDemoMode: isDemoShowcaseMode(),
      isSourceStatus: isSourceStatusRoute(),
    })
  );
  const [liquidOnboardingKey, setLiquidOnboardingKey] = useState(0);
  const [loginEntranceEpoch, setLoginEntranceEpoch] = useState(0);
  const [horizonSplitActive, setHorizonSplitActive] = useState(false);
  const [oauthCallbackError, setOauthCallbackError] = useState<string | null>(null);

  // ReFourX Front Door + Guest Mode persistent state (K13-K18)
  const [entryChoice, setEntryChoice] = useState<EntryChoice>(() => loadEntryChoice());
  const prevEntryChoiceRef = useRef<EntryChoice>(entryChoice);
  const [guestBackupDialogOpen, setGuestBackupDialogOpen] = useState(false);

  // Primary navigation & modal open states (extracted to useAppNavigation hook)
  const {
    activeTab,
    setActiveTab,
    exitingTab,
    tabDirection,
    isTabTransitioning,
    tabTransitionEpoch,
    finishTabTransition,
    islandExpanded,
    setIslandExpanded,
    queueOpen,
    setQueueOpen,
    eqOpen,
    setEqOpen,
    boosterOpen,
    setBoosterOpen,
    camOpen,
    setCamOpen,
    listenOpen,
    setListenOpen,
    profileOpen,
    setProfileOpen,
    settingsOpen,
    setSettingsOpen,
    commandPaletteOpen,
    setCommandPaletteOpen,
    drivingOpen,
    setDrivingOpen,
    studioOpen,
    setStudioOpen,
    moodCompassOpen,
    setMoodCompassOpen,
    timeCapsuleOpen,
    setTimeCapsuleOpen,
    soundcheckOpen,
    setSoundcheckOpen,
    wrappedStoryOpen,
    setWrappedStoryOpen,
    birthdayOpen,
    setBirthdayOpen,
    selectedArtistName,
    setSelectedArtistName,
    artistExiting,
    closeArtistWithTransition,
    settingsFocusSection,
    setSettingsFocusSection,
  } = useAppNavigation();

  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [hasVisitedSearch, setHasVisitedSearch] = useState<boolean>(false);

  const handleOpenArtist = useCallback(
    (name: string, albumId?: string | null) => {
      const clean = extractPrimaryArtistName(name);
      if (!clean) return;
      setIslandExpanded(false);
      setSelectedArtistName(clean);
      setSelectedAlbumId(albumId?.trim() || null);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [setIslandExpanded, setSelectedArtistName]
  );

  const demoShowcaseMode = useMemo(() => isDemoShowcaseMode(), []);
  const [demoBannerDismissed, setDemoBannerDismissed] = useState(false);
  const [sourceStatusFullPage, setSourceStatusFullPage] = useState<boolean>(() =>
    isSourceStatusRoute()
  );
  const [sourceStatusOpen, setSourceStatusOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState<boolean>(
    () => !isDemoShowcaseMode() && !isSourceStatusRoute() && shouldShowWhatsNew(APP_VERSION)
  );
  const [highBoostConfirmed, setHighBoostConfirmed] = useState(false);
  const [studioCustomLyrics, setStudioCustomLyrics] = useState<string[] | null>(null);
  const [pendingDmMomentText, setPendingDmMomentText] = useState<string | null>(null);
  const [simulateBirthdayActive, setSimulateBirthdayActive] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(
    () => !isDemoShowcaseMode() && !isSourceStatusRoute() && readSafeStorage('takt_onboarding_v5_done') !== '1'
  );
  const [userProfile, setUserProfile] = useState<UserAuthProfile | null>(() => loadUserAuthProfile());
  const [safeModeActive, setSafeModeActive] = useState<boolean>(() => isSafeModeSessionActive());
  const [batteryState, setBatteryState] = useState<{ level: number | null; charging: boolean | null }>({
    level: null,
    charging: null,
  });

  useEffect(() => {
    const onSafeModeChange = () => setSafeModeActive(isSafeModeSessionActive());
    window.addEventListener('refourx:safe-mode-change', onSafeModeChange);
    return () => window.removeEventListener('refourx:safe-mode-change', onSafeModeChange);
  }, []);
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

  // Live device calendar tracker so automatic festival themes update immediately on midnight or date change
  const [calendarDayKey, setCalendarDayKey] = useState<string>(() =>
    getLocalCalendarDayKey(new Date())
  );

  useEffect(() => {
    const syncCalendarDay = () => {
      const nextKey = getLocalCalendarDayKey(new Date());
      setCalendarDayKey((prev) => (prev === nextKey ? prev : nextKey));
    };
    const onVisibility = () => {
      if (typeof document === 'undefined' || !document.hidden) syncCalendarDay();
    };
    window.addEventListener('focus', syncCalendarDay);
    document.addEventListener('visibilitychange', onVisibility);
    const intervalId = window.setInterval(syncCalendarDay, 30_000);
    return () => {
      window.removeEventListener('focus', syncCalendarDay);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(intervalId);
    };
  }, []);

  const activeFestival = useMemo(
    () =>
      resolveActiveFestivalTheme({
        autoEnabled: preferences.autoFestivalTheme !== false,
        previewMode: preferences.festivalThemePreview || 'auto',
        birthDate: preferences.birthDate,
        simulateBirthday: simulateBirthdayActive,
        listenerName: userProfile?.name || preferences.listenerName || 'Pendengar',
        now: new Date(),
      }),
    [
      calendarDayKey,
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
    if (preferences.festivalThemePreview === 'album-dynamic') return;
    applyFullAppFestivalTheme(activeFestival, {
      surfaceTheme: preferences.surfaceTheme,
      nightDimmed,
    });
  }, [
    activeFestival,
    preferences.festivalThemePreview,
    preferences.nightComfortMode,
    preferences.surfaceTheme,
  ]);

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

  // Global shortcuts (Ctrl+K, Esc, /, Space, Arrow, V) are consolidated in useGlobalAppShortcuts below.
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
  const [desktopRightDockOpen, setDesktopRightDockOpen] = useState<boolean>(
    () => loadDesktopRightDockPrefs().open
  );
  const [desktopRightDockTab, setDesktopRightDockTab] = useState<DesktopRightDockTab>(
    () => loadDesktopRightDockPrefs().activeTab
  );
  const [dockLyricsFullscreenOpen, setDockLyricsFullscreenOpen] = useState(false);
  const [activeTopCategory, setActiveTopCategory] = useState<TopBarCategory>('all');
  const [searchLyricMode, setSearchLyricMode] = useState(false);
  const [lyricSubmitNonce, setLyricSubmitNonce] = useState(0);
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
  const downloadsPausedRef = useRef<boolean>(false);
  const [downloadsPaused, setDownloadsPaused] = useState(false);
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
        if (res.error) {
          setOauthCallbackError(
            res.message || 'Autentikasi dibatalkan atau gagal. Silakan coba lagi.'
          );
        } else {
          setOauthCallbackError(null);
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
      if (prevEntryChoiceRef.current === 'account') {
        clearEntryChoice();
        prevEntryChoiceRef.current = 'unset';
        setEntryChoice('unset');
      }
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

  const entryView = demoShowcaseMode ? 'app' : resolveEntryView(authState.status, entryChoice);

  // Reset Sonic Horizon Split landing state cleanly when returning to Front Door or after landing settles
  useEffect(() => {
    if (entryView === 'front_door') {
      setHorizonSplitActive(false);
      return;
    }
    if (!horizonSplitActive) return;
    const timer = window.setTimeout(() => setHorizonSplitActive(false), 440);
    return () => window.clearTimeout(timer);
  }, [entryView, horizonSplitActive]);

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

  // Multi-Tab Playback Lock via BroadcastChannel('refourx_playback_lock'):
  // Pause older tab with a short toast when another ReFourX tab claims playback.
  const multiTabGuardRef = useRef<ReturnType<typeof createMultiTabPlaybackGuard> | null>(null);
  const isPlayingRef = useRef(player.isPlaying);
  isPlayingRef.current = player.isPlaying;
  const togglePlayPauseRef = useRef(player.togglePlayPause);
  togglePlayPauseRef.current = player.togglePlayPause;

  useEffect(() => {
    const guard = createMultiTabPlaybackGuard(() => {
      if (isPlayingRef.current) {
        void togglePlayPauseRef.current();
        showToast('Pemutaran dipindahkan ke tab ReFourX lain');
      }
    });
    multiTabGuardRef.current = guard;
    return () => {
      guard.dispose();
      multiTabGuardRef.current = null;
    };
  }, [showToast]);

  useEffect(() => {
    if (player.isPlaying) {
      multiTabGuardRef.current?.claimPlayback(player.currentTrack?.title);
    }
  }, [player.isPlaying, player.currentTrack?.id, player.currentTrack?.title]);

  // ReFourX v13 Sprint 4A: Prefetch next track lyrics once active track reaches >= 50% progress
  useEffect(() => {
    if (!isOnline || extraDataSaver || player.duration <= 0) return;
    const ratio = player.currentTime / player.duration;
    if (ratio < 0.5) return;
    const nextTrack = player.queue[player.queueIndex + 1];
    if (!nextTrack) return;
    void prefetchNextTrackLyricsIfNeeded(ratio, {
      id: nextTrack.id,
      title: nextTrack.title,
      artist: nextTrack.artist,
      album: nextTrack.album,
      durationSec: nextTrack.duration,
      videoId: nextTrack.videoId,
    });
  }, [
    isOnline,
    extraDataSaver,
    player.currentTime,
    player.duration,
    player.queue,
    player.queueIndex,
  ]);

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

  // Keep screen awake during Fullscreen Lyrics and Driving Mode (Screen Wake Lock API)
  useScreenWakeLock(islandExpanded || drivingOpen);

  // Desktop Discord Rich Presence (opt-in, PII-stripped)
  useEffect(() => {
    if (preferences.discordRpcEnabled === false || !player.currentTrack || !player.isPlaying) {
      void clearDiscordPresence();
      return;
    }
    void syncDiscordPresence({
      title: player.currentTrack.title,
      artist: player.currentTrack.artist,
      durationSec: player.duration,
      currentTimeSec: player.currentTime,
      isPlaying: player.isPlaying,
    });
  }, [
    player.currentTrack,
    player.duration,
    player.isPlaying,
    preferences.discordRpcEnabled,
  ]);

  // Optional Last.fm & ListenBrainz Scrobbling (submits once per track play past threshold, queues if offline)
  const scrobbledTrackKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const tr = player.currentTrack;
    if (!tr || !player.isPlaying) return;
    const playKey = `${tr.id}:${Math.floor(player.duration || 0)}`;
    if (scrobbledTrackKeyRef.current === playKey) return;
    if (!shouldScrobbleTrack(player.currentTime || 0, player.duration || tr.duration || 0)) return;
    scrobbledTrackKeyRef.current = playKey;
    void submitTrackScrobble(
      {
        title: tr.title,
        artist: tr.artist,
        album: tr.album,
        durationSec: player.duration || tr.duration,
        listenedAtSec: Math.floor(Date.now() / 1000),
      },
      { isOnline }
    );
  }, [isOnline, player.currentTime, player.currentTrack, player.duration, player.isPlaying]);

  // Support clean SPA deep links (/track/:id, /playlist/:id, /artist/:id), Web Share Target, ?v= & ?q=
  const deepLinkHandledRef = useRef(false);
  useEffect(() => {
    if (typeof window === 'undefined' || deepLinkHandledRef.current) return;
    deepLinkHandledRef.current = true;

    // PWA File Handlers API (.mp3/.flac/.wav/.ogg opened from OS)
    const launchQueue = (
      window as unknown as {
        launchQueue?: {
          setConsumer: (
            cb: (params: { files?: Array<{ getFile: () => Promise<File> }> }) => void
          ) => void;
        };
      }
    ).launchQueue;
    if (launchQueue?.setConsumer) {
      launchQueue.setConsumer((launchParams) => {
        const handles = launchParams?.files ?? [];
        if (handles.length === 0) return;
        void Promise.all(handles.map((h) => h.getFile().catch(() => null))).then(async (files) => {
          const playable: Track[] = [];
          for (const f of files) {
            if (!f) continue;
            const res = await createHybridTrackFromLocalFile(f);
            if (res.ok) playable.push(res.track);
          }
          if (playable.length > 0) {
            void player.playTrack(playable[0], playable);
            showToast(`Memutar ${playable.length} berkas audio lokal.`);
          }
        });
      });
    }

    const parsedRoute = parseAppDeepLink(window.location.href);
    if (parsedRoute.kind === 'offline') {
      setActiveTab('offline');
      return;
    }
    if (parsedRoute.kind === 'artist') {
      setSelectedArtistName(parsedRoute.id);
      return;
    }
    if (parsedRoute.kind === 'playlist') {
      setActiveTab('playlists');
      const localMatch = playlists.find(
        (pl) => pl.id === parsedRoute.id || pl.name.toLowerCase() === parsedRoute.id.toLowerCase()
      );
      if (localMatch && localMatch.tracks.length > 0) {
        void player.playTrack(localMatch.tracks[0], localMatch.tracks);
        showToast(`Membuka playlist "${localMatch.name}"`);
      }
      return;
    }
    if (parsedRoute.kind === 'track') {
      const targetId = parsedRoute.id;
      const localFound = [...recentlyPlayed, ...playlists.flatMap((pl) => pl.tracks)].find(
        (t) => t.id === targetId || t.videoId === targetId
      );
      if (localFound) {
        void player.playTrack(localFound);
        return;
      }
      void searchFullCatalog(targetId, 'all', { limit: 3, expandUnofficial: false })
        .then((res) => {
          const hit = res.tracks.find((t) => t.id === targetId || t.videoId === targetId) || res.tracks[0];
          if (hit) void player.playTrack(hit);
        })
        .catch(() => {});
      return;
    }
    if (parsedRoute.kind === 'share-target' && parsedRoute.query) {
      setActiveTab('search');
      setSearchInput(parsedRoute.query);
      setDebouncedQuery(parsedRoute.query);
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const artistDeepLink = parseArtistDeepLinkParams(window.location.search);
    if (artistDeepLink.artistName) {
      setSelectedArtistName(extractPrimaryArtistName(artistDeepLink.artistName) || artistDeepLink.artistName);
      setSelectedAlbumId(artistDeepLink.albumId);
      return;
    }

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
  }, [player, playlists, recentlyPlayed, setActiveTab, setSelectedArtistName, showToast]);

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
      void flushOfflineScrobbleQueue({ isOnline: true });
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

  // Global Desktop Keyboard Shortcuts (extracted to useGlobalAppShortcuts)
  const getVideoMode = useCallback(() => preferencesRef.current.videoMode, []);
  useGlobalAppShortcuts({
    profileOpen,
    setProfileOpen,
    settingsOpen,
    setSettingsOpen,
    setSettingsFocusSection,
    listenOpen,
    setListenOpen,
    contextTrack,
    setContextTrack,
    eqOpen,
    setEqOpen,
    queueOpen,
    setQueueOpen,
    islandExpanded,
    setIslandExpanded,
    setCommandPaletteOpen,
    setActiveTab,
    searchInputRef,
    currentTrack: player.currentTrack,
    currentTime: player.currentTime,
    duration: player.duration,
    togglePlayPause: player.togglePlayPause,
    nextTrack: player.nextTrack,
    prevTrack: player.prevTrack,
    seekTo: player.seekTo,
    getVideoMode,
    onUpdatePreferences: handleUpdatePreferences,
    showToast,
  });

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

  const handleReplayOnboarding = useCallback(() => {
    setLiquidOnboardingKey((k) => k + 1);
    setShowLiquidOnboarding(true);
  }, []);

  const handleLiquidOnboardingComplete = useCallback(
    (reason: LiquidOnboardingExitReason) => {
      markLiquidOnboardingDone();
      writeSafeStorage('takt_onboarding_v5_done', '1');
      setOnboardingOpen(false);
      setShowLiquidOnboarding(false);
      setLoginEntranceEpoch((n) => n + 1);

      // Remove ?onboarding=1 from URL bar after completion so reloads respect saved state
      if (typeof window !== 'undefined' && isOnboardingForceQuery(window.location.search)) {
        try {
          const url = new URL(window.location.href);
          url.searchParams.delete('onboarding');
          const nextUrl = `${url.pathname}${url.search}${url.hash}`;
          window.history.replaceState({}, '', nextUrl || '/');
        } catch {
          // Ignore History API restrictions
        }
      }

      // Clicking "Lanjut ke Login" while unauthenticated always directs cleanly to EntryGateScreen
      if (reason === 'cta' && authState.status !== 'signedIn' && entryChoice === 'guest') {
        clearEntryChoice();
        prevEntryChoiceRef.current = 'unset';
        setEntryChoice('unset');
      }
    },
    [authState.status, entryChoice]
  );

  const handleSplashComplete = useCallback(() => {
    markIntroVersionSeen(APP_VERSION);
    setShowSplash(false);
  }, []);

  // Warm lazy primary navigation views on idle after splash so switching tabs is instant with zero blank pause
  useEffect(() => {
    if (showSplash || entryView !== 'app') return;
    const timer = window.setTimeout(() => {
      void import('./components/PlaylistsView').catch(() => {});
      void import('./components/OfflineDeckView').catch(() => {});
      void import('./components/SocialHubView').catch(() => {});
    }, 900);
    return () => window.clearTimeout(timer);
  }, [entryView, showSplash]);

  // Remember & cleanly restore per-tab scroll position (never leave user stranded in blank space below shorter tabs)
  const tabScrollPositionsRef = useRef<Partial<Record<NavTab, number>>>({});
  const prevTabForScrollRef = useRef<NavTab>(activeTab);
  const tabGlideClass = tabDirection === 'forward' ? 'rfx-glide-forward' : 'rfx-glide-backward';
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prevTab = prevTabForScrollRef.current;
    if (prevTab !== activeTab) {
      tabScrollPositionsRef.current[prevTab] = window.scrollY;
      prevTabForScrollRef.current = activeTab;
    }
    if (activeTab === 'search' && !hasVisitedSearch) {
      setHasVisitedSearch(true);
    }
    if (selectedArtistName) {
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    const targetY =
      activeTab === 'home' || activeTab === 'search'
        ? (tabScrollPositionsRef.current[activeTab] ?? 0)
        : 0;
    const raf = window.requestAnimationFrame(() => {
      window.scrollTo({ top: targetY, behavior: 'auto' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeTab, selectedArtistName, hasVisitedSearch]);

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
    removeSafeStorage(LAST_SESSION_STORAGE_KEY);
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
    if (downloadsPausedRef.current) return;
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

  const handleTogglePauseDownloads = useCallback(() => {
    const nextPaused = !downloadsPausedRef.current;
    downloadsPausedRef.current = nextPaused;
    setDownloadsPaused(nextPaused);
    if (!nextPaused) {
      pumpDownloadQueueRef.current();
      showToast('Antrean unduhan dilanjutkan.');
    } else {
      showToast('Antrean unduhan dijeda.');
    }
  }, [showToast]);

  const handleCancelAllDownloads = useCallback(() => {
    for (const [, controller] of downloadControllersRef.current) {
      controller.abort();
    }
    downloadControllersRef.current.clear();
    while (downloadQueueRef.current.length > 0) {
      const removed = downloadQueueRef.current.shift()!;
      removed.resolve(false);
    }
    downloadsPausedRef.current = false;
    setDownloadsPaused(false);
    setDownloads({});
    setDownloadTracks({});
    setBatchProgress(null);
    showToast('Seluruh antrean unduhan dibatalkan.');
  }, [showToast]);

  const handleDownloadTrack = useCallback(
    async (track: Track, silent = false, forceRetry = false) => {
      if (
        (!forceRetry && offlineIds.has(track.id)) ||
        downloads[track.id]?.status === 'downloading' ||
        downloads[track.id]?.status === 'queued'
      ) {
        return true;
      }

      const wifiGuard = canStartOfflineDownload(loadSmartOfflineSettings());
      if (!wifiGuard.allowed) {
        if (!silent) {
          showToast(wifiGuard.reason || 'Unduhan dibatasi oleh setelan Hanya Wi-Fi.');
        }
        return false;
      }

      if (preferences.offlineLimitMb > 0) {
        const limitBytes = preferences.offlineLimitMb * 1024 * 1024;
        if (offlineUsedBytes >= limitBytes) {
          if (!silent) {
            showToast(
              `Batas kuota offline (${preferences.offlineLimitMb} MB) tercapai. Naikkan batas di Pengaturan atau hapus lagu lama.`
            );
          }
          return false;
        }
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

  const handleUpdatePlaylistMixTransition = useCallback(
    (playlistId: string, config: CustomPlaylist['mixTransition']) => {
      updatePlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId ? { ...pl, mixTransition: config, updatedAt: Date.now() } : pl
        )
      );
      if (selectedPlaylistId === playlistId) {
        player.setActivePlaylistMixTransition(config ?? null);
      }
      showToast(
        config?.mode === 'instant-cut'
          ? 'Transisi playlist: Potong Instan.'
          : config?.mode === 'fade'
            ? `Transisi playlist: Fade ${config.durationSec} dtk.`
            : `Transisi playlist: Crossfade ${config?.durationSec ?? 4} dtk.`
      );
    },
    [player, selectedPlaylistId, showToast, updatePlaylists]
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
      if (becameLiked) {
        if (track.artist) {
          const nextA = recordFavoriteArtist(track.artist);
          leoMemoryRef.current = nextA;
          setLeoMemory(nextA);
        }
        if (track.genre && !/^musik|populer|all$/i.test(track.genre)) {
          const nextG = recordFavoriteGenre(track.genre);
          leoMemoryRef.current = nextG;
          setLeoMemory(nextG);
        }
      }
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
      if (mode === 'snooze_30d') {
        showToast(`"${track.title}" di-snooze selama 30 hari dari pencarian dan antrean.`);
      } else if (mode === 'channel') {
        showToast(
          `Kanal "${track.channelName || track.artist}" diblokir dari pencarian dan antrean.`
        );
      } else if (mode === 'artist') {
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
  const [leoNoSleep, setLeoNoSleep] = useState<boolean>(() => loadLeoNoSleepEnabled());
  const [voiceTtsEnabled, setVoiceTtsEnabled] = useState<boolean>(() => loadVoiceTtsEnabled());
  const [autoListenFollowUp, setAutoListenFollowUp] = useState<boolean>(() =>
    loadAutoListenFollowUpEnabled()
  );
  const [autoListenCountdownSec, setAutoListenCountdownSec] = useState<number | null>(null);
  const [voiceTranscript, setVoiceTranscript] = useState<string>('');
  const [voiceFeedbackText, setVoiceFeedbackText] = useState<string>('');
  const [voiceErrorText, setVoiceErrorText] = useState<string | null>(null);
  const [voiceErrorNeedsSettings, setVoiceErrorNeedsSettings] = useState<boolean>(false);
  const [curhatCompanion, setCurhatCompanion] = useState<CurhatCompanionState | null>(null);
  const [voiceChatTurns, setVoiceChatTurns] = useState<CurhatTurn[]>([]);
  const [voiceStreamingText, setVoiceStreamingText] = useState<string>('');
  const [voiceStreamingSourceLabel, setVoiceStreamingSourceLabel] = useState<string>('Qwen2.5 Lokal');
  const [leoCanUndo, setLeoCanUndo] = useState<boolean>(false);
  const lastLeoRecommendedTracksRef = useRef<Track[]>([]);
  const [leoBrainMode, setLeoBrainMode] = useState<LeoBrainMode>(() => loadLeoBrainMode());
  const [leoMemory, setLeoMemory] = useState<LeoMemoryState>(() => loadLeoMemory());
  const leoMemoryRef = useRef<LeoMemoryState>(leoMemory);
  leoMemoryRef.current = leoMemory;

  useEffect(() => subscribeLeoBrainMode(setLeoBrainMode), []);

  useEffect(() => {
    if (!player.currentTrack) return;
    const nextMem = updateLeoEntities({
      lastArtist: player.currentTrack.artist,
      lastTrackTitle: player.currentTrack.title,
    });
    leoMemoryRef.current = nextMem;
    setLeoMemory(nextMem);
  }, [player.currentTrack]);

  const handleChangeLeoPersonaStyle = useCallback((style: LeoPersonaStyle) => {
    const next = updateLeoPersonaStyle(style);
    leoMemoryRef.current = next;
    setLeoMemory(next);
  }, []);

  const handleResetLeoMemory = useCallback(() => {
    const fresh = resetLeoMemory(true);
    leoMemoryRef.current = fresh;
    setLeoMemory(fresh);
    setVoiceChatTurns([]);
    voiceChatTurnsRef.current = [];
    setCurhatCompanion(null);
    showToast('Memori percakapan lokal Leo direset.');
  }, [showToast]);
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
      setVoiceErrorNeedsSettings(false);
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
          showToast('Izinkan mikrofon Android agar Asisten Leo dapat langsung mendengar.');
        } else if (!res.triggered) {
          setVoiceStatus('error');
          setVoiceErrorText('Gagal memulai mikrofon Android. Coba ketuk Mic lagi atau pakai Chat Ketik.');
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
  executeVoiceIntentRef.current = async (rawIntent: ParsedVoiceIntent) => {
    cancelAutoListenCountdown();
    setVoiceErrorText(null);
    setVoiceDrawerOpen(true);

    // Resolve nickname & anaphoric pronouns ("dia", "artis itu", "lagu populernya", "profilnya")
    const rawUtterance = (rawIntent.rawTranscript || rawIntent.cleanedCommand || '').trim();
    const detectedNick = extractNicknameFromText(rawUtterance);
    if (detectedNick) {
      const updatedNick = updateLeoNickname(detectedNick);
      leoMemoryRef.current = updatedNick;
      setLeoMemory(updatedNick);
    }
    const extractedFacts = extractUserFactsFromMessage(rawUtterance);
    if (extractedFacts.length > 0) {
      const updatedFactsMem = addLeoUserFacts(extractedFacts);
      leoMemoryRef.current = updatedFactsMem;
      setLeoMemory(updatedFactsMem);
    }

    let intent = rawIntent;
    if (
      rawUtterance &&
      rawIntent.type !== 'wake_only' &&
      rawIntent.type !== 'compound'
    ) {
      const resolvedText = resolvePronounReferences(
        rawUtterance,
        leoMemoryRef.current,
        player.currentTrack
      );
      if (resolvedText && resolvedText !== rawUtterance) {
        const reparsed = parseVoiceIntent(resolvedText);
        if (reparsed.type !== 'unknown') {
          intent = reparsed;
        }
      }
    }

    type ReplyMetaOpts = {
      skipChatLog?: boolean;
      moodLabel?: string;
      category?: CurhatTurn['category'];
      sourceLabel?: string;
      sourceUrl?: string;
      actionTraces?: string[];
      canUndo?: boolean;
    };

    const recordAssistantReply = (text: string, opts?: ReplyMetaOpts) => {
      if (!text.trim()) return;
      const nextMem = recordLeoTurn('leo', text, intent.type);
      leoMemoryRef.current = nextMem;
      setLeoMemory(nextMem);
      setVoiceChatTurns((prev) => {
        const next = appendCurhatTurn(prev, {
          role: 'assistant',
          text,
          timestamp: Date.now(),
          moodLabel: opts?.moodLabel,
          category: opts?.category,
          sourceLabel: opts?.sourceLabel,
          sourceUrl: opts?.sourceUrl,
          actionTraces: opts?.actionTraces,
          canUndo: opts?.canUndo,
        });
        voiceChatTurnsRef.current = next;
        return next;
      });
    };

    const userDisplayText = (intent.cleanedCommand || intent.rawTranscript || '').trim();
    if (userDisplayText && intent.type !== 'wake_only') {
      const nextMem = recordLeoTurn('user', userDisplayText, intent.type);
      leoMemoryRef.current = nextMem;
      setLeoMemory(nextMem);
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

    const speakAndRestore = async (text: string, opts?: ReplyMetaOpts) => {
      setVoiceStreamingText('');
      setVoiceFeedbackText(text);
      if (!opts?.skipChatLog) {
        recordAssistantReply(text, opts);
      }
      if (voiceTtsEnabledRef.current && text.trim()) {
        setVoiceStatus('speaking');
        voiceControllerRef.current?.notifyTtsSpeaking(true);
        try {
          await speakVoiceFeedback(text, intent.language, {
            onStart: () => player.setVoiceAudioDucking(true),
            onEnd: () => player.setVoiceAudioDucking(false),
          });
        } finally {
          player.setVoiceAudioDucking(false);
          voiceControllerRef.current?.notifyTtsSpeaking(false);
        }
      } else {
        player.setVoiceAudioDucking(false);
      }
      setVoiceStatus((prev) => (prev === 'speaking' || prev === 'processing' ? 'idle' : prev));
    };

    // 1-Step Undo execution ("eh gajadi", "balikin kayak tadi", "undo Leo")
    if (userDisplayText && isLeoUndoCommand(userDisplayText)) {
      const snap = popLeoUndoSnapshot();
      setLeoCanUndo(Boolean(peekLeoUndoSnapshot()));
      if (!snap) {
        await speakAndRestore(
          intent.language === 'en-US'
            ? 'Nothing recent to undo yet, everything is as it was.'
            : 'Belum ada aksi Leo terbaru yang perlu dibatalkan kok.',
          { sourceLabel: 'Pintar Lokal' }
        );
        return;
      }
      player.setVolume(snap.volume);
      if (snap.eqEnabled === false) {
        player.setEqEnabled(false);
      } else if (snap.eqPresetName) {
        const eqKey = snap.eqPresetName.toLowerCase();
        const presetId: 'flat' | 'bass-boost' | 'vocal-clarity' | 'late-night' =
          eqKey.includes('bass')
            ? 'bass-boost'
            : eqKey.includes('vocal')
              ? 'vocal-clarity'
              : eqKey.includes('night') || eqKey.includes('acoustic')
                ? 'late-night'
                : 'flat';
        player.applyEqPreset(presetId);
      }
      ambienceSynth.stopAll();
      for (const id of snap.activeAmbienceIds) {
        ambienceSynth.setChannelVolume(id as Parameters<typeof ambienceSynth.setChannelVolume>[0], 45);
      }
      player.setSleepTimer(
        snap.sleepTimerMinutes
          ? (snap.sleepTimerMinutes <= 22 ? 15 : snap.sleepTimerMinutes <= 37 ? 30 : snap.sleepTimerMinutes <= 52 ? 45 : 60)
          : null
      );
      if (snap.drivingModeOpen !== undefined) {
        setDrivingOpen(snap.drivingModeOpen);
      }
      await speakAndRestore(
        intent.language === 'en-US'
          ? 'Done! Reverted Leo’s last settings back to how they were.'
          : 'Oke, beres! Pengaturan audio & suasana sudah Leo kembalikan seperti sebelumnya.',
        { sourceLabel: 'Pintar Lokal', actionTraces: ['Urungkan Aksi Terakhir'] }
      );
      return;
    }

    // Intercept active "Tebak Lirik" mini-game answers unless user issued an explicit playback control or new quiz
    const activeQuiz = leoMemoryRef.current.activeGame;
    const quizBypassTypes = new Set<ParsedVoiceIntent['type']>([
      'wake_only',
      'lyric_quiz',
      'pause',
      'play',
      'next',
      'prev',
      'volume_up',
      'volume_down',
      'volume_set',
      'volume_mute',
    ]);
    if (
      activeQuiz?.type === 'lyric_quiz' &&
      userDisplayText &&
      !quizBypassTypes.has(intent.type)
    ) {
      const evalRes = evaluateLyricQuizGuess(userDisplayText, activeQuiz, intent.language);
      const nextMem = evalRes.nextGame
        ? setLeoActiveGame(evalRes.nextGame)
        : clearLeoActiveGame();
      leoMemoryRef.current = nextMem;
      setLeoMemory(nextMem);
      await speakAndRestore(evalRes.replyText, {
        moodLabel: `Tebak Lirik · Skor ${evalRes.score}`,
      });
      return;
    }

    const searchDeduplicatedTracks = async (query: string, maxResults = 10): Promise<Track[]> => {
      const cleanedQ = cleanColloquialMusicQuery(query) || query;
      const phonetic = correctVoiceSearchQuery(cleanedQ);
      const effectiveQuery = phonetic.corrected || cleanedQ;
      const localPool = filterBlockedTracks([
        ...recentlyPlayed,
        ...shelves.flatMap((s) => s.tracks),
        ...playlists.flatMap((p) => p.tracks),
      ]);
      try {
        const res = await searchFullCatalog(effectiveQuery, 'all', {
          limit: Math.max(12, maxResults * 2),
          regionCode: preferences.regionCode,
          language: preferences.language,
        });
        const deduped = buildVoiceDeduplicatedQueue(res.tracks, {
          query: effectiveQuery,
          maxResults,
        });
        if (deduped.length > 0) return deduped;
        const safeRaw = filterBlockedTracks(res.tracks).slice(0, maxResults);
        if (safeRaw.length > 0) return safeRaw;
      } catch {
        // Fall through cleanly to local library fuzzy match so offline/hiccup requests still play
      }
      return findMatchingLocalLibraryTracks(effectiveQuery, localPool, maxResults);
    };

    const executePlannedLeoActions = async (
      actions: PlannedLeoAction[],
      summary: string
    ): Promise<void> => {
      const activeAmbienceIds = Object.entries(ambienceSynth.getVolumes())
        .filter(([, vol]) => vol > 0)
        .map(([id]) => id);
      pushLeoUndoSnapshot({
        summary,
        volume: player.volume,
        eqPresetName: leoMemoryRef.current.preferredEqPreset,
        eqEnabled: true,
        activeAmbienceIds,
        sleepTimerMinutes: null,
        drivingModeOpen: drivingOpen,
      });
      setLeoCanUndo(true);

      const dislikedTerms = getLeoDislikedTerms(leoMemoryRef.current);
      const moodQueryMap: Record<string, string> = {
        fokus: 'lofi focus study instrumental chill beats',
        energi: 'upbeat workout running high energy pop dance',
        santai: 'acoustic chill slow relaxing calm indie',
        semangat: 'upbeat driving feel good energetic pop hits',
        galau: 'acoustic mellow ballad emotional indie',
        tidur: 'ambient soft piano sleep calm instrumental',
      };

      for (const action of actions) {
        if (action.type === 'play_mood') {
          const q = moodQueryMap[action.mood] || `${action.mood} music`;
          const found = filterAgentCuratedTracks(await searchDeduplicatedTracks(q, 10), {
            isBlocked: (t) => isTrackBlocked(t, { recordDuplicateHit: false }),
            dislikedTerms,
          });
          if (found.length > 0) {
            lastLeoRecommendedTracksRef.current = found;
            player.setVoiceAudioDucking(false);
            void player.playTrack(found[0], found);
          }
          const nextMem = updateLeoEntities({ lastMood: action.mood });
          leoMemoryRef.current = nextMem;
          setLeoMemory(nextMem);
        } else if (action.type === 'play_song') {
          const found = filterAgentCuratedTracks(await searchDeduplicatedTracks(action.query, 8), {
            isBlocked: (t) => isTrackBlocked(t, { recordDuplicateHit: false }),
            dislikedTerms,
          });
          if (found.length > 0) {
            lastLeoRecommendedTracksRef.current = found;
            player.setVoiceAudioDucking(false);
            void player.playTrack(found[0], found);
          }
        } else if (action.type === 'ambience_control') {
          if (!action.enabled) {
            if (action.sound === 'all') {
              ambienceSynth.stopAll();
            } else {
              ambienceSynth.setChannelVolume(action.sound, 0);
            }
          } else {
            const soundId = action.sound === 'all' ? 'rain' : action.sound;
            ambienceSynth.setChannelVolume(soundId, 45);
          }
        } else if (action.type === 'pomodoro_control') {
          const focusChoice: 25 | 50 = action.minutes >= 40 ? 50 : 25;
          startSmartStudySession(focusChoice, 'silent');
          const snappedSleep: 15 | 30 | 45 | 60 =
            action.minutes <= 22 ? 15 : action.minutes <= 37 ? 30 : action.minutes <= 52 ? 45 : 60;
          player.setSleepTimer(snappedSleep);
        } else if (action.type === 'eq_control') {
          const rawPreset = action.preset.toLowerCase();
          const mappedPreset: 'flat' | 'bass-boost' | 'vocal-clarity' | 'late-night' =
            rawPreset.includes('bass')
              ? 'bass-boost'
              : rawPreset.includes('vocal') || rawPreset.includes('vokal')
                ? 'vocal-clarity'
                : rawPreset.includes('night') || rawPreset.includes('acoustic')
                  ? 'late-night'
                  : 'flat';
          player.setEqEnabled(true);
          player.applyEqPreset(mappedPreset);
          const prefMem = recordLeoAudioPreference({ eqPreset: action.preset });
          leoMemoryRef.current = prefMem;
          setLeoMemory(prefMem);
        } else if (action.type === 'volume_set') {
          player.setVolume(Math.max(0.05, Math.min(1, action.percent / 100)));
        } else if (action.type === 'sleep_timer') {
          const snapped: 15 | 30 | 45 | 60 =
            action.minutes <= 22 ? 15 : action.minutes <= 37 ? 30 : action.minutes <= 52 ? 45 : 60;
          player.setSleepTimer(snapped);
        } else if (action.type === 'open_driving_mode') {
          setDrivingOpen(true);
        } else if (action.type === 'smart_curate') {
          const rawTracks = await searchDeduplicatedTracks(action.query, action.count + 4);
          const filtered = filterAgentCuratedTracks(rawTracks, {
            isBlocked: (t) => isTrackBlocked(t, { recordDuplicateHit: false }),
            dislikedTerms: [...dislikedTerms, ...action.excludeTerms],
          }).slice(0, action.count);
          if (filtered.length > 0) {
            lastLeoRecommendedTracksRef.current = filtered;
            player.setVoiceAudioDucking(false);
            void player.playTrack(filtered[0], filtered);
          }
        }
      }
    };

    // Selection & list co-reference ("yang nomor 2 aja", "masukin semua ke antrean", "yang versi akustik")
    if (userDisplayText && intent.type !== 'wake_only') {
      const selRef = resolveLeoSelectionReference(userDisplayText, player.currentTrack);
      if (selRef) {
        const candidatePool =
          lastLeoRecommendedTracksRef.current.length > 0
            ? lastLeoRecommendedTracksRef.current
            : (curhatCompanion?.therapyTracks ?? player.queue);
        if (selRef.kind === 'pick_index' && candidatePool[selRef.index]) {
          const chosen = candidatePool[selRef.index];
          player.setVoiceAudioDucking(false);
          void player.playTrack(chosen, candidatePool);
          await speakAndRestore(
            intent.language === 'en-US'
              ? `Playing #${selRef.index + 1}: "${chosen.title}" by ${chosen.artist}.`
              : `Siap, memutar urutan ke-${selRef.index + 1}: "${chosen.title}" dari ${chosen.artist}.`,
            { sourceLabel: 'Pintar Lokal' }
          );
          return;
        }
        if (selRef.kind === 'queue_all' && candidatePool.length > 0) {
          for (const tr of candidatePool.slice(0, 8)) {
            player.playNextInQueue(tr);
          }
          await speakAndRestore(
            intent.language === 'en-US'
              ? `Queued all ${Math.min(8, candidatePool.length)} tracks for you!`
              : `Beres! ${Math.min(8, candidatePool.length)} lagu tadi sudah Leo masukin ke antrean.`,
            { sourceLabel: 'Pintar Lokal' }
          );
          return;
        }
        if (selRef.kind === 'acoustic_variant') {
          const found = await searchDeduplicatedTracks(selRef.query, 6);
          if (found.length > 0) {
            lastLeoRecommendedTracksRef.current = found;
            player.setVoiceAudioDucking(false);
            void player.playTrack(found[0], found);
            await speakAndRestore(
              intent.language === 'en-US'
                ? `Found it! Playing "${found[0].title}".`
                : `Ketemu! Leo putarin "${found[0].title}" buat kamu.`,
              { sourceLabel: 'Pintar Lokal' }
            );
            return;
          }
        }
      }
    }

    // Deterministic Multi-Step Agentic Local Planner for natural scenario prompts
    const agentEligibleIntents = new Set<ParsedVoiceIntent['type']>([
      'curhat',
      'unknown',
      'mini_knowledge',
      'play_mood',
      'start_focus_timer',
      'play_similar',
    ]);
    if (
      userDisplayText &&
      agentEligibleIntents.has(intent.type) &&
      userDisplayText.split(/\s+/).length >= 3
    ) {
      const agentPlan = planLeoAgentActions(userDisplayText, {
        lang: intent.language,
        currentTrack: player.currentTrack,
        dislikedTerms: getLeoDislikedTerms(leoMemoryRef.current),
        favoriteArtists: leoMemoryRef.current.favoriteArtists,
        nickname: leoMemoryRef.current.nickname || userProfile?.name || preferences.listenerName,
      });
      if (agentPlan) {
        await executePlannedLeoActions(agentPlan.actions, agentPlan.scenario);
        await speakAndRestore(agentPlan.replyText, {
          moodLabel: 'Rencana Aksi',
          sourceLabel: agentPlan.sourceLabel,
          actionTraces: agentPlan.traceLabels,
          canUndo: agentPlan.canUndo,
        });
        return;
      }
    }

    const runSingleVoiceIntent = async (
      subIntent: ParsedVoiceIntent,
      suppressSpeak: boolean
    ): Promise<string> => {
      const replyAndMaybeSpeak = async (
        text: string,
        opts?: ReplyMetaOpts
      ): Promise<string> => {
        if (!suppressSpeak) {
          await speakAndRestore(text, opts);
        }
        return text;
      };

      switch (subIntent.type) {
        case 'wake_only': {
          const msg = pickWakeGreeting(subIntent.language);
          setVoiceDrawerOpen(true);
          await replyAndMaybeSpeak(msg, { category: 'greeting' });
          if (!suppressSpeak && (isAndroidScreenOffVoiceSupported() || isVoiceRecognitionSupported())) {
            void startVoiceListeningForSource('auto_listen_followup', subIntent.language);
          }
          return msg;
        }
        case 'next': {
          const skipMem = recordLeoTrackSkip(player.currentTrack?.artist);
          leoMemoryRef.current = skipMem;
          setLeoMemory(skipMem);
          await player.nextTrack();
          return replyAndMaybeSpeak(buildVoiceConfirmationText('next', subIntent.language));
        }
        case 'prev': {
          await player.prevTrack();
          return replyAndMaybeSpeak(buildVoiceConfirmationText('prev', subIntent.language));
        }
        case 'repeat_track': {
          const repMem = recordLeoTrackRepeat(
            player.currentTrack?.artist,
            leoMemoryRef.current.activeEntities.lastMood
          );
          leoMemoryRef.current = repMem;
          setLeoMemory(repMem);
          player.seekTo(0);
          if (!player.isPlaying && player.currentTrack) {
            await player.togglePlayPause();
          }
          return replyAndMaybeSpeak(buildVoiceConfirmationText('repeat_track', subIntent.language));
        }
        case 'pause': {
          if (player.isPlaying) {
            await player.togglePlayPause();
          }
          return replyAndMaybeSpeak(buildVoiceConfirmationText('pause', subIntent.language));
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
          return replyAndMaybeSpeak(buildVoiceConfirmationText('play', subIntent.language));
        }
        case 'volume_up': {
          const nextVol = Math.min(1, Math.round((player.volume + 0.15) * 100) / 100);
          player.setVolume(nextVol);
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('volume_up', subIntent.language, {
              volumePercent: Math.round(nextVol * 100),
            })
          );
        }
        case 'volume_down': {
          const nextVol = Math.max(0.05, Math.round((player.volume - 0.15) * 100) / 100);
          player.setVolume(nextVol);
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('volume_down', subIntent.language, {
              volumePercent: Math.round(nextVol * 100),
            })
          );
        }
        case 'volume_set': {
          const pct = Math.max(0, Math.min(100, subIntent.volumePercent ?? 50));
          player.setVolume(Math.round(pct) / 100);
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('volume_set', subIntent.language, {
              volumePercent: Math.round(pct),
            })
          );
        }
        case 'volume_mute': {
          const willMute = player.volume > 0.01;
          if (willMute) {
            preMuteVoiceVolumeRef.current = Math.max(0.2, player.volume);
            player.setVolume(0);
          } else {
            player.setVolume(preMuteVoiceVolumeRef.current || 0.8);
          }
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('volume_mute', subIntent.language, { muted: willMute })
          );
        }
        case 'set_speed': {
          const rate = Math.max(0.75, Math.min(1.5, subIntent.playbackRate ?? 1));
          player.setPlaybackRate(rate);
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('set_speed', subIntent.language, { playbackRate: rate })
          );
        }
        case 'toggle_shuffle': {
          const nextShuffle = !player.shuffle;
          player.toggleShuffle();
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('toggle_shuffle', subIntent.language, {
              shuffleEnabled: nextShuffle,
            })
          );
        }
        case 'cycle_repeat': {
          const nextRepeat: 'off' | 'all' | 'one' =
            player.repeat === 'off' ? 'all' : player.repeat === 'all' ? 'one' : 'off';
          player.cycleRepeat();
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('cycle_repeat', subIntent.language, {
              repeatMode: nextRepeat,
            })
          );
        }
        case 'like': {
          const curr = player.currentTrack;
          if (curr && !likedIds.has(curr.id)) {
            handleToggleLike(curr);
          }
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('like', subIntent.language, { trackTitle: curr?.title })
          );
        }
        case 'block': {
          const curr = player.currentTrack;
          if (curr) {
            handleBlockTrack(curr, 'track_and_duplicates');
          }
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('block', subIntent.language, { trackTitle: curr?.title })
          );
        }
        case 'eq_control': {
          const action = subIntent.eqAction ?? 'open';
          if (action === 'open') {
            setEqOpen(true);
          } else if (action === 'close') {
            setEqOpen(false);
          } else if (action === 'bass_boost_on') {
            player.setEqEnabled(true);
            player.applyEqPreset('bass-boost');
            const prefMem = recordLeoAudioPreference({ eqPreset: 'Bass Boost' });
            leoMemoryRef.current = prefMem;
            setLeoMemory(prefMem);
          } else if (action === 'bass_boost_off') {
            player.applyEqPreset('flat');
            const prefMem = recordLeoAudioPreference({ eqPreset: 'Flat' });
            leoMemoryRef.current = prefMem;
            setLeoMemory(prefMem);
          } else if (action === 'preset') {
            const rawPreset = (subIntent.eqPresetName || 'flat').toLowerCase();
            const mappedPreset: 'flat' | 'bass-boost' | 'vocal-clarity' | 'late-night' =
              rawPreset.includes('bass')
                ? 'bass-boost'
                : rawPreset.includes('vocal') || rawPreset.includes('vokal')
                  ? 'vocal-clarity'
                  : rawPreset.includes('night') || rawPreset.includes('malam') || rawPreset.includes('acoustic')
                    ? 'late-night'
                    : 'flat';
            player.setEqEnabled(true);
            player.applyEqPreset(mappedPreset);
            const prefMem = recordLeoAudioPreference({ eqPreset: subIntent.eqPresetName || mappedPreset });
            leoMemoryRef.current = prefMem;
            setLeoMemory(prefMem);
          }
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('eq_control', subIntent.language, {
              eqAction: action,
              eqPresetName: subIntent.eqPresetName,
            })
          );
        }
        case 'booster_control': {
          const action = subIntent.boosterAction ?? 'open';
          let appliedPercent = subIntent.boosterPercent;
          if (action === 'open') {
            setBoosterOpen(true);
          } else if (action === 'off') {
            appliedPercent = 100;
            player.setBoostPercent(100);
          } else if (action === 'on') {
            appliedPercent = Math.max(120, Math.min(200, subIntent.boosterPercent ?? 150));
            player.setBoostPercent(appliedPercent);
          } else if (action === 'set_percent') {
            appliedPercent = Math.max(100, Math.min(300, Math.round(subIntent.boosterPercent ?? 150)));
            player.setBoostPercent(appliedPercent);
          }
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('booster_control', subIntent.language, {
              boosterAction: action,
              boosterPercent: appliedPercent,
            })
          );
        }
        case 'driving_mode': {
          const shouldOpen = subIntent.drivingAction !== 'close';
          setDrivingOpen(shouldOpen);
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('driving_mode', subIntent.language, {
              drivingOpened: shouldOpen,
            })
          );
        }
        case 'identify_current': {
          const curr = player.currentTrack;
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('identify_current', subIntent.language, {
              trackTitle: curr?.title,
              trackArtist: curr?.artist,
            })
          );
        }
        case 'whats_next': {
          const upcoming =
            player.queueIndex >= 0 && player.queueIndex + 1 < player.queue.length
              ? player.queue[player.queueIndex + 1]
              : null;
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('whats_next', subIntent.language, {
              nextTrackTitle: upcoming?.title,
              nextTrackArtist: upcoming?.artist,
            })
          );
        }
        case 'tell_time': {
          const now = new Date();
          const isEn = subIntent.language === 'en-US';
          const locale = isEn ? 'en-US' : 'id-ID';
          const timeStr = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
          const dateStr = now.toLocaleDateString(locale, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          });
          const wantsDate = /hari\s+apa|tanggal|day|date/i.test(subIntent.cleanedCommand);
          const timeText = wantsDate
            ? isEn
              ? `Today is ${dateStr}, and it is ${timeStr}.`
              : `Hari ini ${dateStr}, sekarang jam ${timeStr}.`
            : isEn
              ? `It is ${timeStr} right now.`
              : `Sekarang jam ${timeStr}.`;
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('tell_time', subIntent.language, { timeText })
          );
        }
        case 'sleep_timer': {
          const requested = subIntent.sleepMinutes;
          if (requested === null || requested === 0) {
            player.setSleepTimer(null);
            return replyAndMaybeSpeak(
              buildVoiceConfirmationText('sleep_timer', subIntent.language, { sleepMinutes: null })
            );
          } else if (requested === 'end-of-track') {
            player.setSleepTimer('end-of-track');
            return replyAndMaybeSpeak(
              buildVoiceConfirmationText('sleep_timer', subIntent.language, {
                sleepMinutes: 'end-of-track',
              })
            );
          } else {
            const mins = typeof requested === 'number' ? requested : 30;
            const snapped: 15 | 30 | 45 | 60 =
              mins <= 22 ? 15 : mins <= 37 ? 30 : mins <= 52 ? 45 : 60;
            player.setSleepTimer(snapped);
            return replyAndMaybeSpeak(
              buildVoiceConfirmationText('sleep_timer', subIntent.language, {
                sleepMinutes: snapped,
              })
            );
          }
        }
        case 'lyrics_mode': {
          const shouldOpen = subIntent.lyricsAction !== 'close';
          setIslandExpanded(shouldOpen);
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('lyrics_mode', subIntent.language, {
              lyricsOpened: shouldOpen,
            })
          );
        }
        case 'add_to_playlist': {
          const curr = player.currentTrack;
          if (!curr) {
            return replyAndMaybeSpeak(
              buildVoiceConfirmationText('add_to_playlist', subIntent.language, { found: false })
            );
          }
          const desiredName = (subIntent.targetPlaylistName || 'Favorit X').trim();
          const lower = desiredName.toLowerCase();
          const existing = playlists.find(
            (pl) =>
              pl.name.toLowerCase() === lower ||
              pl.name.toLowerCase().includes(lower) ||
              lower.includes(pl.name.toLowerCase())
          );
          if (existing) {
            handleAddTrackToPlaylist(existing.id, curr);
            return replyAndMaybeSpeak(
              buildVoiceConfirmationText('add_to_playlist', subIntent.language, {
                found: true,
                trackTitle: curr.title,
                playlistName: existing.name,
              })
            );
          } else {
            handleQuickCreatePlaylistWithTrack(desiredName, curr);
            return replyAndMaybeSpeak(
              buildVoiceConfirmationText('add_to_playlist', subIntent.language, {
                found: true,
                trackTitle: curr.title,
                playlistName: desiredName,
              })
            );
          }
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
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('tempo_slower', subIntent.language, {
              found: safe.length > 0,
            })
          );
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
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('tempo_faster', subIntent.language, {
              found: safe.length > 0,
            })
          );
        }
        case 'play_similar': {
          const curr = player.currentTrack;
          const q = curr
            ? buildSimilarVibeQuery(curr, subIntent.vibeShift)
            : subIntent.vibeShift === 'calmer'
              ? 'acoustic calm mellow chill soft'
              : subIntent.vibeShift === 'energetic'
                ? 'upbeat energetic pop dance hits'
                : 'chill indie pop mix';
          const candidates = await searchDeduplicatedTracks(q, 10);
          const safe = curr ? candidates.filter((t) => t.id !== curr.id) : candidates;
          if (safe.length > 0) {
            await player.playTrack(safe[0], safe.slice(0, 8));
            const patMem = recordLeoPlaybackPattern(
              safe[0].artist,
              subIntent.vibeShift === 'calmer' ? 'santai' : subIntent.vibeShift === 'energetic' ? 'semangat' : undefined
            );
            leoMemoryRef.current = patMem;
            setLeoMemory(patMem);
          }
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('play_similar', subIntent.language, {
              found: safe.length > 0,
              trackTitle: curr?.title,
            })
          );
        }
        case 'play_playlist': {
          const target = (subIntent.playlistName || '').toLowerCase();
          const matched = playlists.find(
            (pl) =>
              pl.name.toLowerCase() === target ||
              pl.name.toLowerCase().includes(target) ||
              target.includes(pl.name.toLowerCase())
          );
          const safeTracks = matched ? filterBlockedTracks(matched.tracks) : [];
          if (matched && safeTracks.length > 0) {
            await player.playTrack(safeTracks[0], safeTracks);
            return replyAndMaybeSpeak(
              buildVoiceConfirmationText('play_playlist', subIntent.language, {
                found: true,
                playlistName: matched.name,
              })
            );
          } else {
            return replyAndMaybeSpeak(
              buildVoiceConfirmationText('play_playlist', subIntent.language, { found: false })
            );
          }
        }
        case 'play_mood': {
          const q = subIntent.moodQuery || subIntent.query || 'chill music';
          setVoiceFeedbackText(
            subIntent.language === 'en-US'
              ? `Finding ${subIntent.moodKey || 'mood'} songs...`
              : `Mencari lagu mood ${subIntent.moodKey || 'pilihan'}...`
          );
          const safe = await searchDeduplicatedTracks(q, 10);
          if (safe.length > 0) {
            player.setVoiceAudioDucking(false);
            void player.playTrack(safe[0], safe);
            const patMem = recordLeoPlaybackPattern(safe[0].artist, subIntent.moodKey);
            leoMemoryRef.current = patMem;
            setLeoMemory(patMem);
          }
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('play_mood', subIntent.language, {
              moodKey: subIntent.moodKey,
              found: safe.length > 0,
            })
          );
        }
        case 'play_song':
        case 'search': {
          const rawQ = subIntent.query || '';
          const q = correctVoiceSearchQuery(rawQ).corrected || rawQ;
          if (!q) {
            return replyAndMaybeSpeak(
              buildVoiceConfirmationText('play_song', subIntent.language, { found: false })
            );
          }
          setCurhatCompanion(null);
          setVoiceFeedbackText(
            subIntent.language === 'en-US' ? `Searching "${q}"...` : `Mencari "${q}"...`
          );
          const safe = await searchDeduplicatedTracks(q, 10);
          if (safe.length > 0) {
            const top = safe[0];
            player.setVoiceAudioDucking(false);
            const nextMem = updateLeoEntities({
              lastArtist: top.artist,
              lastTrackTitle: top.title,
            });
            leoMemoryRef.current = nextMem;
            setLeoMemory(nextMem);
            // Start playback immediately without blocking Leo's spoken confirmation on stream buffering
            void player.playTrack(top, safe);
            return replyAndMaybeSpeak(
              buildVoiceConfirmationText(subIntent.type, subIntent.language, {
                found: true,
                trackTitle: top.title,
                trackArtist: top.artist,
              })
            );
          } else {
            return replyAndMaybeSpeak(
              buildVoiceConfirmationText(subIntent.type, subIntent.language, { found: false })
            );
          }
        }
        case 'open_artist': {
          const artistQuery = (subIntent.artistQuery || subIntent.query || '').trim();
          if (artistQuery) {
            handleOpenArtist(artistQuery);
            const nextMem = recordFavoriteArtist(artistQuery);
            leoMemoryRef.current = nextMem;
            setLeoMemory(nextMem);
          }
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('open_artist', subIntent.language, { artistQuery })
          );
        }
        case 'seek_relative': {
          const delta = subIntent.seekDeltaSec ?? 15;
          const dur = player.duration > 0 ? player.duration : Number.POSITIVE_INFINITY;
          const target = Math.max(0, Math.min(dur, player.currentTime + delta));
          player.seekTo(target);
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('seek_relative', subIntent.language, { seekDeltaSec: delta })
          );
        }
        case 'queue_next': {
          const rawQ = subIntent.query || '';
          const q = correctVoiceSearchQuery(rawQ).corrected || rawQ;
          if (!q) {
            return replyAndMaybeSpeak(
              buildVoiceConfirmationText('queue_next', subIntent.language, { found: false })
            );
          }
          const safe = await searchDeduplicatedTracks(q, 5);
          if (safe.length > 0) {
            const top = safe[0];
            player.playNextInQueue(top);
            const nextMem = updateLeoEntities({
              lastArtist: top.artist,
              lastTrackTitle: top.title,
            });
            leoMemoryRef.current = nextMem;
            setLeoMemory(nextMem);
            return replyAndMaybeSpeak(
              buildVoiceConfirmationText('queue_next', subIntent.language, {
                found: true,
                trackTitle: top.title,
                trackArtist: top.artist,
              })
            );
          }
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('queue_next', subIntent.language, { found: false })
          );
        }
        case 'save_offline': {
          const curr = player.currentTrack;
          if (!curr) {
            return replyAndMaybeSpeak(
              buildVoiceConfirmationText('save_offline', subIntent.language, { found: false })
            );
          }
          void handleDownloadTrack(curr);
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('save_offline', subIntent.language, {
              found: true,
              trackTitle: curr.title,
              trackArtist: curr.artist,
            })
          );
        }
        case 'switch_media_mode': {
          const mode = subIntent.mediaMode || 'audio';
          if (mode === 'video') {
            handleUpdatePreferences({ videoMode: 'auto' });
          } else if (mode === 'alternate_source') {
            void player.playAlternateVersion();
          } else {
            handleUpdatePreferences({ videoMode: 'hidden' });
          }
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('switch_media_mode', subIntent.language, {
              mediaMode: mode,
            })
          );
        }
        case 'play_radio': {
          const queryLower = (subIntent.query || '').toLowerCase();
          const station =
            (queryLower
              ? CURATED_RADIO_STATIONS.find(
                  (st) =>
                    st.name.toLowerCase().includes(queryLower) ||
                    st.tags.some((tag) => tag.toLowerCase().includes(queryLower))
                )
              : null) || CURATED_RADIO_STATIONS[0];
          const radioTracks: Track[] = CURATED_RADIO_STATIONS.map((st) => ({
            id: st.id,
            title: st.name,
            artist: `Radio ${st.country}`,
            genre: st.tags[0] || 'Radio',
            duration: 3600,
            artworkUrl: null,
            streamUrl: st.streamUrl,
            source: 'radio',
          }));
          const pickedTrack = radioTracks.find((t) => t.id === station.id) || radioTracks[0];
          player.setVoiceAudioDucking(false);
          void player.playTrack(pickedTrack, radioTracks);
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('play_radio', subIntent.language, {
              radioStationName: station.name,
            })
          );
        }
        case 'create_smart_playlist': {
          const rawTopic = (subIntent.query || subIntent.playlistName || '').trim();
          const isSimilarShortcut = /^mirip(?:\s+ini|\s+lagu\s+ini)?$/i.test(rawTopic);
          const topic =
            isSimilarShortcut && player.currentTrack
              ? `${player.currentTrack.artist} ${player.currentTrack.genre || player.currentTrack.title}`.trim()
              : isSimilarShortcut
                ? 'lagu populer santai indonesia'
                : rawTopic;
          const desiredCount = Math.max(3, Math.min(20, subIntent.trackCount ?? 8));
          const playlistName =
            isSimilarShortcut && player.currentTrack
              ? `Mirip ${player.currentTrack.title}`.slice(0, 42)
              : (subIntent.playlistName || topic || 'Leo Smart Mix').trim();
          const safe = topic ? await searchDeduplicatedTracks(topic, desiredCount) : [];
          if (safe.length === 0) {
            return replyAndMaybeSpeak(
              buildVoiceConfirmationText('create_smart_playlist', subIntent.language, {
                found: false,
                playlistName,
              })
            );
          }
          const picked = safe.slice(0, desiredCount);
          const newPl: CustomPlaylist = {
            id: `pl-leo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: playlistName,
            description: `Smart Playlist oleh Leo (${picked.length} lagu · ${topic})`,
            tracks: picked,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          updatePlaylists((prev) => [newPl, ...prev]);
          const nextMem = updateLeoEntities({ lastPlaylistName: playlistName });
          leoMemoryRef.current = nextMem;
          setLeoMemory(nextMem);
          player.setVoiceAudioDucking(false);
          void player.playTrack(picked[0], picked);
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('create_smart_playlist', subIntent.language, {
              found: true,
              playlistName,
              trackCount: picked.length,
            })
          );
        }
        case 'start_focus_timer': {
          const mins = subIntent.focusMinutes ?? 25;
          const snappedSleep = mins <= 22 ? 15 : mins <= 37 ? 30 : mins <= 52 ? 45 : 60;
          player.setSleepTimer(snappedSleep);
          const moodQ = subIntent.moodQuery || 'lofi focus study instrumental';
          const safe = await searchDeduplicatedTracks(moodQ, 8);
          if (safe.length > 0) {
            player.setVoiceAudioDucking(false);
            void player.playTrack(safe[0], safe);
          }
          const nextMem = updateLeoEntities({ lastMood: 'fokus' });
          leoMemoryRef.current = nextMem;
          setLeoMemory(nextMem);
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('start_focus_timer', subIntent.language, {
              focusMinutes: mins,
            })
          );
        }
        case 'listening_stats': {
          const statsAnswer = answerListeningStats(
            subIntent.statsScope || 'summary',
            subIntent.language
          );
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('listening_stats', subIntent.language, {
              statsAnswer,
            })
          );
        }
        case 'explain_song': {
          const explanation = explainCurrentSong({
            track: player.currentTrack,
            lyricLines: player.lyrics?.synced,
            plainLyrics: player.lyrics?.plain,
            lang: subIntent.language,
            personaStyle: leoMemoryRef.current.personaStyle,
          });
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('explain_song', subIntent.language, {
              explanationText: explanation.summary,
            }),
            { moodLabel: explanation.moodTags[0] ? `Bedah Lagu · ${explanation.moodTags[0]}` : 'Bedah Lagu' }
          );
        }
        case 'ambience_control': {
          const ambId = subIntent.ambienceId ?? 'rain';
          const ambAction = subIntent.ambienceAction ?? 'on';
          const labelMap: Record<string, string> = {
            rain: subIntent.language === 'en-US' ? 'rain' : 'hujan',
            cafe: subIntent.language === 'en-US' ? 'cafe' : 'kafe',
            fireplace: subIntent.language === 'en-US' ? 'fireplace' : 'api unggun',
            ocean: subIntent.language === 'en-US' ? 'ocean waves' : 'ombak laut',
            'brown-noise': 'brown noise',
            'pink-noise': 'pink noise',
          };
          if (ambAction === 'off') {
            if (ambId === 'all') {
              ambienceSynth.stopAll();
            } else {
              ambienceSynth.setChannelVolume(ambId, 0);
            }
            const prefMem = recordLeoAudioPreference({ ambience: null });
            leoMemoryRef.current = prefMem;
            setLeoMemory(prefMem);
          } else {
            const targetId = ambId === 'all' ? 'rain' : ambId;
            ambienceSynth.setChannelVolume(targetId, 45);
            const prefMem = recordLeoAudioPreference({ ambience: targetId });
            leoMemoryRef.current = prefMem;
            setLeoMemory(prefMem);
          }
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('ambience_control', subIntent.language, {
              ambienceAction: ambAction,
              ambienceLabel: ambId === 'all' ? undefined : labelMap[ambId],
            })
          );
        }
        case 'chorus_timestamp': {
          const ans = answerChorusTimestampQuestion({
            track: player.currentTrack,
            lyricLines: player.lyrics?.synced,
            plainLyrics: player.lyrics?.plain,
            lang: subIntent.language,
          });
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('chorus_timestamp', subIntent.language, {
              chorusAnswer: ans.replyText,
            }),
            { moodLabel: 'Deteksi Reff' }
          );
        }
        case 'open_studio_clip': {
          const ans = answerChorusTimestampQuestion({
            track: player.currentTrack,
            lyricLines: player.lyrics?.synced,
            plainLyrics: player.lyrics?.plain,
            lang: subIntent.language,
          });
          if (player.currentTrack && ans.startSec > 0) {
            player.seekTo(ans.startSec);
          }
          setStudioOpen(true);
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('open_studio_clip', subIntent.language, {
              chorusAnswer: player.currentTrack ? ans.replyText : undefined,
            }),
            { moodLabel: 'ReFourX Studio' }
          );
        }
        case 'artist_knowledge': {
          const artistQuery = (
            subIntent.artistQuery ||
            subIntent.query ||
            player.currentTrack?.artist ||
            leoMemoryRef.current.activeEntities.lastArtist ||
            ''
          ).trim();
          if (!artistQuery) {
            return replyAndMaybeSpeak(
              subIntent.language === 'en-US'
                ? 'Which artist would you like Leo to look up?'
                : 'Mau cari info atau rekomendasi artis siapa nih?'
            );
          }
          const localCatalog: Track[] = [
            ...recentlyPlayed,
            ...shelves.flatMap((s) => s.tracks),
          ];
          const info = await queryArtistKnowledge({
            artistQuery,
            intentKind: subIntent.artistKnowledgeKind || 'popular_songs',
            localCatalog,
            lang: subIntent.language,
          });
          const nextMem = updateLeoEntities({ lastArtist: info.artistName });
          leoMemoryRef.current = nextMem;
          setLeoMemory(nextMem);
          if (info.recommendedTracks.length > 0) {
            setCurhatCompanion({
              active: true,
              userMessage: subIntent.cleanedCommand || artistQuery,
              reply: {
                category: 'casual_chat',
                language: subIntent.language,
                moodLabel: `Info Artis · ${info.artistName}`,
                accentHex: '#38BDF8',
                replyText: info.replyText,
                ttsText: info.replyText,
                therapyQueries: [info.artistName],
                therapyQueueTitle: `Daftar Putar ${info.artistName}`,
                quickChips: [
                  `Buka profil ${info.artistName}`,
                  `Bikin playlist ${info.artistName}`,
                  'Main tebak lirik',
                ],
              },
              therapyTracks: info.recommendedTracks.slice(0, 6),
              isSearchingTherapy: false,
            });
          }
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('artist_knowledge', subIntent.language, {
              knowledgeAnswer: info.replyText,
            }),
            { moodLabel: `Info Artis · ${info.artistName}` }
          );
        }
        case 'lyric_quiz': {
          const quizCandidates: LyricQuizCandidate[] = [];
          if (player.currentTrack && (player.lyrics?.synced?.length || player.lyrics?.plain)) {
            quizCandidates.push({
              track: player.currentTrack,
              lyricLines: player.lyrics?.synced,
              plainLyrics: player.lyrics?.plain,
            });
          }
          for (const off of offlineTracks) {
            if (off.syncedLyricsRaw || off.plainLyrics) {
              quizCandidates.push({
                track: { title: off.title, artist: off.artist, genre: off.genre },
                plainLyrics: off.syncedLyricsRaw || off.plainLyrics,
              });
            }
          }
          const libraryPool = filterBlockedTracks([
            ...recentlyPlayed,
            ...shelves.flatMap((s) => s.tracks),
          ]);
          if (quizCandidates.length === 0 && libraryPool.length > 0 && isOnline) {
            const sample = libraryPool[Math.floor(Math.random() * Math.min(libraryPool.length, 12))];
            try {
              const { resolveLyrics } = await import('./services/lyrics/providers');
              const fetched = await resolveLyrics({
                title: sample.title,
                artist: sample.artist,
                album: sample.album,
                durationSec: sample.duration,
              });
              if (fetched.result?.lines?.length || fetched.result?.plainText) {
                quizCandidates.push({
                  track: sample,
                  lyricLines: fetched.result.lines,
                  plainLyrics: fetched.result.plainText,
                });
              }
            } catch {
              // Fall back cleanly to library metadata clue
            }
          }
          if (quizCandidates.length === 0) {
            for (const tr of libraryPool.slice(0, 10)) {
              quizCandidates.push({ track: tr });
            }
          }
          const prevScore = leoMemoryRef.current.activeGame?.score ?? 0;
          const started = startLyricQuiz({
            candidates: quizCandidates,
            currentScore: prevScore,
            lang: subIntent.language,
          });
          if (!started) {
            return replyAndMaybeSpeak(
              subIntent.language === 'en-US'
                ? 'Play or save a few songs first so Leo can pick a Lyric Quiz challenge from your library!'
                : 'Putar atau simpan beberapa lagu dulu biar Leo bisa ambil soal Tebak Lirik dari perpustakaanmu!'
            );
          }
          const nextMem = setLeoActiveGame(started.game);
          leoMemoryRef.current = nextMem;
          setLeoMemory(nextMem);
          return replyAndMaybeSpeak(
            buildVoiceConfirmationText('lyric_quiz', subIntent.language, {
              quizText: started.promptText,
            }),
            { moodLabel: `Tebak Lirik · Skor ${started.game.score}` }
          );
        }
        case 'mini_knowledge': {
          const question = subIntent.rawQuestion || subIntent.cleanedCommand || '';
          const grounded = await resolveLeoKnowledgeAnswer({
            question,
            lang: subIntent.language,
            personaStyle: leoMemoryRef.current.personaStyle,
            currentTrack: player.currentTrack,
            lyricLines: player.lyrics?.synced,
            plainLyrics: player.lyrics?.plain,
            currentTimeSec: player.currentTime,
            isOnline,
            extraDataSaver: Boolean(extraDataSaver),
          });
          if (grounded) {
            return replyAndMaybeSpeak(grounded.answer, {
              sourceLabel: grounded.sourceLabel,
              sourceUrl: grounded.sourceUrl,
            });
          }
          const activeTier = loadLeoSlmModelTier();
          setVoiceStreamingSourceLabel(activeTier.startsWith('qwen25') ? 'Qwen2.5 Lokal' : 'SmolLM2 Lokal');
          const routedFallback = await routeLeoMiddleBrain({
            text: question,
            lang: subIntent.language,
            history: voiceChatTurnsRef.current,
            currentTrack: player.currentTrack,
            memory: leoMemoryRef.current,
            listenerName: userProfile?.name || preferences.listenerName,
            requestedMode: leoBrainMode,
            activeLyricSnippet: extractLyricContextAroundTime(player.lyrics?.synced, player.currentTime),
            topArtists: leoMemoryRef.current.favoriteArtists.slice(0, 3),
            onToken: (_chunk, accumulated) => setVoiceStreamingText(accumulated),
            env: {
              isOnline,
              batterySaver: Boolean(preferences.ultraBatterySaver || safeModeActive),
              extraDataSaver: Boolean(extraDataSaver),
            },
          });
          setVoiceStreamingText('');
          if (routedFallback.extractedAction) {
            await executePlannedLeoActions([routedFallback.extractedAction], 'slm_action');
          }
          return replyAndMaybeSpeak(routedFallback.reply.ttsText, {
            moodLabel: routedFallback.reply.moodLabel,
            category: routedFallback.reply.category,
            sourceLabel: routedFallback.sourceLabel,
            actionTraces: routedFallback.extractedAction ? [routedFallback.extractedAction.label] : undefined,
            canUndo: Boolean(routedFallback.extractedAction),
          });
        }
        case 'curhat': {
          const userMsg = subIntent.cleanedCommand || subIntent.rawTranscript;
          const knowledgeHit = await resolveLeoKnowledgeAnswer({
            question: userMsg,
            lang: subIntent.language,
            personaStyle: leoMemoryRef.current.personaStyle,
            currentTrack: player.currentTrack,
            lyricLines: player.lyrics?.synced,
            plainLyrics: player.lyrics?.plain,
            currentTimeSec: player.currentTime,
            isOnline,
            extraDataSaver: Boolean(extraDataSaver),
          });
          if (knowledgeHit) {
            return replyAndMaybeSpeak(knowledgeHit.answer, {
              sourceLabel: knowledgeHit.sourceLabel,
              sourceUrl: knowledgeHit.sourceUrl,
            });
          }
          const activeTier = loadLeoSlmModelTier();
          setVoiceStreamingSourceLabel(activeTier.startsWith('qwen25') ? 'Qwen2.5 Lokal' : 'SmolLM2 Lokal');
          const routed = await routeLeoMiddleBrain({
            text: userMsg,
            lang: subIntent.language,
            history: voiceChatTurnsRef.current,
            currentTrack: player.currentTrack,
            memory: leoMemoryRef.current,
            listenerName: userProfile?.name || preferences.listenerName,
            requestedMode: leoBrainMode,
            activeLyricSnippet: extractLyricContextAroundTime(player.lyrics?.synced, player.currentTime),
            topArtists: leoMemoryRef.current.favoriteArtists.slice(0, 3),
            onToken: (_chunk, accumulated) => setVoiceStreamingText(accumulated),
            env: {
              isOnline,
              batterySaver: Boolean(preferences.ultraBatterySaver || safeModeActive),
              extraDataSaver: Boolean(extraDataSaver),
            },
          });
          setVoiceStreamingText('');
          if (routed.extractedAction) {
            await executePlannedLeoActions([routed.extractedAction], 'slm_action');
          }
          const reply = routed.reply;
          const isEmotionalCurhat =
            reply.category === 'severe_distress' ||
            reply.category === 'heartbreak' ||
            reply.category === 'burnout' ||
            reply.category === 'lonely' ||
            reply.category === 'motivation' ||
            reply.category === 'in_love';

          const activeCatalogTracks: Track[] = [
            ...recentlyPlayed,
            ...shelves.flatMap((s) => s.tracks),
          ];
          const catalogMatches = isEmotionalCurhat
            ? recommendCurhatTracksFromCatalog(reply.category, activeCatalogTracks, {
                maxResults: 5,
                isBlocked: (t) => isTrackBlocked(t, { recordDuplicateHit: false }),
              })
            : [];

          setCurhatCompanion({
            active: true,
            userMessage: userMsg,
            reply,
            therapyTracks: catalogMatches,
            isSearchingTherapy: isEmotionalCurhat,
          });

          // Speak warm reply immediately; only curate & auto-play therapy queue for genuine emotional curhat
          const ttsPromise = replyAndMaybeSpeak(reply.ttsText, {
            moodLabel: reply.moodLabel,
            category: reply.category,
            sourceLabel: routed.sourceLabel,
            actionTraces: routed.extractedAction ? [routed.extractedAction.label] : undefined,
            canUndo: Boolean(routed.extractedAction),
          });

          let therapyQueue: Track[] = [...catalogMatches];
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
                // Continue with next therapy query or offline catalog fallback
              }
            }

            const onlineDeduped = buildVoiceDeduplicatedQueue(rawCollected, {
              query: reply.therapyQueries[0] || userMsg,
              maxResults: 5,
            });

            if (onlineDeduped.length > 0) {
              const merged = [...onlineDeduped];
              const existingIds = new Set(merged.map((t) => t.id));
              for (const tr of catalogMatches) {
                if (!existingIds.has(tr.id)) {
                  existingIds.add(tr.id);
                  merged.push(tr);
                  if (merged.length >= 5) break;
                }
              }
              therapyQueue = merged.slice(0, 5);
            } else if (therapyQueue.length < 5) {
              const localFallback = filterBlockedTracks(activeCatalogTracks);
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
          if (!suppressSpeak && isEmotionalCurhat && autoListenFollowUpRef.current) {
            startAutoListenFollowUpCountdown(subIntent.language);
          }
          return reply.ttsText;
        }
        default: {
          const fallbackText = (subIntent.cleanedCommand || subIntent.rawTranscript || '').trim();
          const localLibraryPool = filterBlockedTracks([
            ...recentlyPlayed,
            ...shelves.flatMap((s) => s.tracks),
            ...playlists.flatMap((p) => p.tracks),
          ]);
          const recovered = recoverUnknownVoiceIntent(fallbackText, {
            language: subIntent.language,
            libraryTracks: localLibraryPool,
            followedArtists: leoMemoryRef.current.favoriteArtists,
            currentTrack: player.currentTrack,
            memory: leoMemoryRef.current,
          });
          if (recovered.kind === 'intent') {
            return runSingleVoiceIntent(recovered.intent, suppressSpeak);
          }
          if (recovered.kind === 'play_local_track') {
            player.setVoiceAudioDucking(false);
            const nextMem = updateLeoEntities({
              lastArtist: recovered.track.artist,
              lastTrackTitle: recovered.track.title,
            });
            leoMemoryRef.current = nextMem;
            setLeoMemory(nextMem);
            void player.playTrack(recovered.track, recovered.queue);
            return replyAndMaybeSpeak(
              buildVoiceConfirmationText('play_song', recovered.language, {
                found: true,
                trackTitle: recovered.track.title,
                trackArtist: recovered.track.artist,
              })
            );
          }
          if (recovered.kind === 'chat_fallback') {
            const knowledgeHit = await resolveLeoKnowledgeAnswer({
              question: recovered.text,
              lang: recovered.language,
              personaStyle: leoMemoryRef.current.personaStyle,
              currentTrack: player.currentTrack,
              lyricLines: player.lyrics?.synced,
              plainLyrics: player.lyrics?.plain,
              currentTimeSec: player.currentTime,
              isOnline,
              extraDataSaver: Boolean(extraDataSaver),
            });
            if (knowledgeHit) {
              return replyAndMaybeSpeak(knowledgeHit.answer, {
                sourceLabel: knowledgeHit.sourceLabel,
                sourceUrl: knowledgeHit.sourceUrl,
              });
            }
            const activeTier = loadLeoSlmModelTier();
            setVoiceStreamingSourceLabel(activeTier.startsWith('qwen25') ? 'Qwen2.5 Lokal' : 'SmolLM2 Lokal');
            const routed = await routeLeoMiddleBrain({
              text: recovered.text,
              lang: recovered.language,
              history: voiceChatTurnsRef.current,
              currentTrack: player.currentTrack,
              memory: leoMemoryRef.current,
              listenerName: userProfile?.name || preferences.listenerName,
              requestedMode: leoBrainMode,
              activeLyricSnippet: extractLyricContextAroundTime(player.lyrics?.synced, player.currentTime),
              topArtists: leoMemoryRef.current.favoriteArtists.slice(0, 3),
              onToken: (_chunk, accumulated) => setVoiceStreamingText(accumulated),
              env: {
                isOnline,
                batterySaver: Boolean(preferences.ultraBatterySaver || safeModeActive),
                extraDataSaver: Boolean(extraDataSaver),
              },
            });
            setVoiceStreamingText('');
            if (routed.extractedAction) {
              await executePlannedLeoActions([routed.extractedAction], 'slm_action');
            }
            return replyAndMaybeSpeak(routed.reply.ttsText, {
              moodLabel: routed.reply.moodLabel,
              category: routed.reply.category,
              sourceLabel: routed.sourceLabel,
              actionTraces: routed.extractedAction ? [routed.extractedAction.label] : undefined,
              canUndo: Boolean(routed.extractedAction),
            });
          }
          return replyAndMaybeSpeak(buildVoiceConfirmationText('unknown', subIntent.language));
        }
      }
    };

    try {
      if (intent.type === 'compound' && intent.chainedIntents && intent.chainedIntents.length > 0) {
        const summaries: string[] = [];
        for (const sub of intent.chainedIntents) {
          const text = await runSingleVoiceIntent(sub, true);
          if (text.trim()) {
            summaries.push(text.trim());
          }
        }
        const combined = buildVoiceConfirmationText('compound', intent.language, {
          compoundSummary: summaries.join(' '),
        });
        await speakAndRestore(combined);
      } else {
        await runSingleVoiceIntent(intent, false);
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

    if (loadHandsFreeVoiceEnabled() || loadLeoNoSleepEnabled()) {
      if (isAndroidScreenOffVoiceSupported()) {
        void setNativeAndroidVoiceNoSleep(loadLeoNoSleepEnabled());
        void startNativeScreenOffVoiceStandby(preferences.language === 'en' ? 'en-US' : 'id-ID').then(
          (res) => {
            if (res.started) setScreenOffVoiceActive(true);
          }
        );
      } else if (isVoiceRecognitionSupported()) {
        controller.setNoSleep(loadLeoNoSleepEnabled());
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
        setVoiceErrorNeedsSettings(false);
        setVoiceStatus('listening');
      } else if (ev.phase === 'permission_permanently_denied') {
        setVoiceErrorNeedsSettings(true);
        setVoiceErrorText(
          ev.message ||
            'Izin mikrofon ditolak permanen. Buka Pengaturan Izin untuk mengaktifkan mikrofon Leo.'
        );
        setVoiceStatus('error');
      } else if (ev.phase === 'permission_denied') {
        setVoiceErrorNeedsSettings(true);
        setVoiceErrorText(
          ev.message || 'Izin mikrofon diperlukan agar Leo bisa mendengarmu.'
        );
        setVoiceStatus('error');
      } else if (ev.phase === 'fgs_blocked') {
        setVoiceErrorNeedsSettings(true);
        setVoiceErrorText(
          ev.message ||
            'Sistem Android membatasi layanan mikrofon latar belakang. Buka ReFourX lalu coba Mic lagi.'
        );
        setVoiceStatus('error');
      } else if (ev.phase === 'unavailable') {
        setVoiceErrorNeedsSettings(false);
        setVoiceErrorText(
          ev.message ||
            'Layanan pengenalan suara Android tidak tersedia di perangkat ini. Gunakan Chat Ketik Leo.'
        );
        setVoiceStatus('error');
      } else if (ev.phase === 'network_error') {
        setVoiceErrorNeedsSettings(false);
        setVoiceErrorText(
          ev.message ||
            'Koneksi pengenalan suara terganggu. Periksa jaringan lalu coba Mic lagi, atau pakai Chat Ketik.'
        );
        setVoiceStatus('error');
      } else if (ev.phase === 'audio_error') {
        setVoiceErrorNeedsSettings(false);
        setVoiceErrorText(
          ev.message ||
            'Mikrofon sedang sibuk atau dipakai aplikasi lain. Coba ketuk Mic lagi.'
        );
        setVoiceStatus('error');
      } else if (ev.phase === 'battery_paused') {
        setVoiceErrorNeedsSettings(false);
        setVoiceErrorText(
          ev.message ||
            'Siaga suara dijeda sementara karena baterai lemah atau Mode Hemat Daya aktif.'
        );
        setVoiceStatus('idle');
      } else if (ev.phase === 'error') {
        setVoiceErrorNeedsSettings(false);
        setVoiceErrorText(
          ev.message ||
            'Pengenalan suara sempat terganggu. Coba ketuk Mic lagi atau pakai Chat Ketik Leo.'
        );
        setVoiceStatus('error');
      } else if (ev.phase === 'no_match') {
        setVoiceErrorNeedsSettings(false);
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
      setVoiceErrorNeedsSettings(false);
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
        const nativeMsg =
          (ev.commandType === 'play_song' || ev.commandType === 'play_mood') && ev.query?.trim()
            ? ev.language === 'en-US'
              ? `Playing ${ev.query.trim()}.`
              : `Siap, memutar ${ev.query.trim()}.`
            : ev.language === 'en-US'
              ? `Executed natively: ${ev.commandType}`
              : `Perintah dijalankan: ${ev.rawTranscript}`;
        setVoiceFeedbackText(nativeMsg);
        if (ev.rawTranscript?.trim()) {
          setVoiceChatTurns((prev) => {
            const withUser = appendCurhatTurn(prev, {
              role: 'user',
              text: ev.rawTranscript.trim(),
              timestamp: Date.now(),
            });
            const withLeo = appendCurhatTurn(withUser, {
              role: 'assistant',
              text: nativeMsg,
              timestamp: Date.now(),
            });
            voiceChatTurnsRef.current = withLeo;
            return withLeo;
          });
        }
        return;
      }
      // Online search / play_song / playlist / mood / curhat / free-chat / smart intents forwarded from native service
      let parsed = parseVoiceIntent(ev.rawTranscript);
      if (
        (ev.commandType === 'play_song' || ev.commandType === 'play_mood') &&
        ev.query?.trim() &&
        parsed.type !== 'play_song' &&
        parsed.type !== 'play_mood'
      ) {
        const cleanQ = cleanColloquialMusicQuery(ev.query);
        parsed = {
          type: ev.commandType === 'play_mood' ? 'play_mood' : 'play_song',
          language: ev.language,
          rawTranscript: ev.rawTranscript,
          cleanedCommand: cleanQ || ev.query.trim(),
          hadWakeWord: true,
          query: cleanQ || ev.query.trim(),
          moodQuery: ev.commandType === 'play_mood' ? cleanQ || ev.query.trim() : undefined,
          isOfflineCapable: false,
        };
      }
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
    cancelOnDeviceSlmGeneration();
    setVoiceStreamingText('');
    stopVoiceFeedback();
    voiceControllerRef.current?.notifyTtsSpeaking(false);
    void startVoiceListeningForSource('orb_tap');
  }, [startVoiceListeningForSource]);

  const setVoiceAudioDuckingRef = useRef(player.setVoiceAudioDucking);
  setVoiceAudioDuckingRef.current = player.setVoiceAudioDucking;

  // 15s JS safety timeout: guarantees UI never gets stuck forever in 'listening' dead-state
  useEffect(() => {
    if (voiceStatus !== 'listening') return;
    const timer = window.setTimeout(() => {
      if (isAndroidScreenOffVoiceSupported()) {
        void cancelNativeVoiceListening();
      } else {
        voiceControllerRef.current?.cancelListening();
      }
      setVoiceAudioDuckingRef.current(false);
      setVoiceStatus('error');
      setVoiceErrorNeedsSettings(false);
      setVoiceErrorText(
        'Mikrofon belum menangkap suara dalam 15 detik. Coba ketuk Mic lagi atau pakai Chat Ketik Leo.'
      );
    }, 15_000);
    return () => window.clearTimeout(timer);
  }, [voiceStatus, voiceTranscript]);

  // 30s safety watchdog: guarantees Leo never freezes in 'processing' or 'speaking' on slow/quirky devices
  useEffect(() => {
    if (voiceStatus !== 'processing' && voiceStatus !== 'speaking') return;
    const timer = window.setTimeout(() => {
      cancelOnDeviceSlmGeneration();
      stopVoiceFeedback();
      voiceControllerRef.current?.notifyTtsSpeaking(false);
      setVoiceAudioDuckingRef.current(false);
      setVoiceStreamingText('');
      setVoiceStatus((prev) => (prev === 'processing' || prev === 'speaking' ? 'idle' : prev));
    }, 30_000);
    return () => window.clearTimeout(timer);
  }, [voiceStatus]);

  const handleCancelVoiceX = useCallback(() => {
    cancelAutoListenCountdown();
    cancelOnDeviceSlmGeneration();
    setVoiceStreamingText('');
    stopVoiceFeedback();
    voiceControllerRef.current?.notifyTtsSpeaking(false);
    voiceControllerRef.current?.cancelListening();
    if (isAndroidScreenOffVoiceSupported()) {
      void cancelNativeVoiceListening();
    }
    setVoiceAudioDuckingRef.current(false);
    setVoiceStatus((prev) => (prev === 'standby' ? 'standby' : 'idle'));
    setVoiceErrorText(null);
    setVoiceErrorNeedsSettings(false);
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
            showToast('Izinkan mikrofon & notifikasi Android agar "Halo Leo" / "Hey Leo" siaga saat layar mati.');
          } else if (res.started) {
            setScreenOffVoiceActive(true);
            if (res.ignoringBatteryOptimizations === false) {
              showToast('Siaga Layar Mati aktif! Izinkan bebas optimasi baterai agar "Leo" tetap responsif saat sleep.');
              void requestAndroidBatteryOptimizationExemption();
            } else {
              showToast('Siaga Layar Mati "Leo" / "Halo Leo" aktif di latar belakang Android.');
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
          showToast('Siaga Layar Mati "Leo" dimatikan.');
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
          showToast('Mode chat interaktif Leo terbuka — mikrofon latar tidak didukung di browser ini.');
          return false;
        }
        voiceControllerRef.current?.startStandby();
        showToast('Siaga Hands-Free "Leo" / "Halo Leo" aktif (tetap jalan saat jendela diminimize).');
      } else {
        voiceControllerRef.current?.stopStandby();
        showToast('Siaga Hands-Free "Leo" dimatikan.');
      }
      return next;
    });
  }, [handsFreeVoice, preferences.language, screenOffVoiceActive, showToast]);

  const applyLeoNoSleepState = useCallback(
    (next: boolean, showFeedbackToast: boolean) => {
      setLeoNoSleep(next);
      voiceControllerRef.current?.setNoSleep(next);
      const lang = preferences.language === 'en' ? 'en-US' : 'id-ID';
      if (isAndroidScreenOffVoiceSupported()) {
        void setNativeAndroidVoiceNoSleep(next);
        if (next && !handsFreeVoice && !screenOffVoiceActive) {
          saveHandsFreeVoiceEnabled(true);
          setHandsFreeVoice(true);
          void startNativeScreenOffVoiceStandby(lang).then((res) => {
            if (res.started) {
              setScreenOffVoiceActive(true);
              if (res.ignoringBatteryOptimizations === false) {
                void requestAndroidBatteryOptimizationExemption();
              }
            }
          });
        }
      } else if (next && !handsFreeVoice && isVoiceRecognitionSupported()) {
        saveHandsFreeVoiceEnabled(true);
        setHandsFreeVoice(true);
        voiceControllerRef.current?.startStandby();
      }
      if (showFeedbackToast) {
        showToast(
          next
            ? 'Leo No Sleep aktif — cukup panggil "Leo" kapan saja tanpa mode tidur.'
            : 'Leo No Sleep dimatikan — mode hemat daya siaga kembali normal.'
        );
      }
    },
    [handsFreeVoice, preferences.language, screenOffVoiceActive, showToast]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onNoSleepChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<boolean>).detail;
      const next = typeof detail === 'boolean' ? detail : loadLeoNoSleepEnabled();
      setLeoNoSleep((prev) => {
        if (prev === next) return prev;
        return next;
      });
      voiceControllerRef.current?.setNoSleep(next);
      if (next && !handsFreeVoice && !screenOffVoiceActive) {
        const lang = preferences.language === 'en' ? 'en-US' : 'id-ID';
        if (isAndroidScreenOffVoiceSupported()) {
          saveHandsFreeVoiceEnabled(true);
          setHandsFreeVoice(true);
          void startNativeScreenOffVoiceStandby(lang).then((res) => {
            if (res.started) setScreenOffVoiceActive(true);
          });
        } else if (isVoiceRecognitionSupported()) {
          saveHandsFreeVoiceEnabled(true);
          setHandsFreeVoice(true);
          voiceControllerRef.current?.startStandby();
        }
      }
    };
    window.addEventListener(LEO_NO_SLEEP_CHANGED_EVENT, onNoSleepChanged);
    return () => window.removeEventListener(LEO_NO_SLEEP_CHANGED_EVENT, onNoSleepChanged);
  }, [handsFreeVoice, preferences.language, screenOffVoiceActive]);

  const handleToggleLeoNoSleep = useCallback(() => {
    const next = saveLeoNoSleepEnabled(!leoNoSleep);
    applyLeoNoSleepState(next, true);
  }, [applyLeoNoSleepState, leoNoSleep]);

  const handleToggleUltraBatterySaver = useCallback(
    (enable: boolean) => {
      const currentlyHandsFree = handsFreeVoice || screenOffVoiceActive;
      const { nextPrefs, nextHandsFreeVoiceEnabled } = toggleUltraBatterySaverPreferences(
        preferencesRef.current,
        enable,
        currentlyHandsFree
      );
      setPreferences(nextPrefs);
      saveAppPreferences(nextPrefs);

      // Sync always-on voice assistant state cleanly (disable when Ultra Saver ON, restore snapshot when OFF)
      if (!nextHandsFreeVoiceEnabled && currentlyHandsFree) {
        saveHandsFreeVoiceEnabled(false);
        setHandsFreeVoice(false);
        if (isAndroidScreenOffVoiceSupported()) {
          void stopNativeScreenOffVoiceStandby().then(() => setScreenOffVoiceActive(false));
        } else {
          voiceControllerRef.current?.stopStandby();
        }
      } else if (nextHandsFreeVoiceEnabled && !currentlyHandsFree) {
        saveHandsFreeVoiceEnabled(true);
        setHandsFreeVoice(true);
        const lang = nextPrefs.language === 'en' ? 'en-US' : 'id-ID';
        if (isAndroidScreenOffVoiceSupported()) {
          void startNativeScreenOffVoiceStandby(lang).then((res) => {
            if (res.started) setScreenOffVoiceActive(true);
          });
        } else if (isVoiceRecognitionSupported()) {
          voiceControllerRef.current?.startStandby();
        }
      }

      showToast(
        enable
          ? 'Mode Ultra Hemat Baterai aktif — visualizer, animasi tema & wake-word dinonaktifkan sementara.'
          : 'Mode Ultra Hemat Baterai dimatikan — setelan sebelumnya dipulihkan otomatis.'
      );
    },
    [handsFreeVoice, screenOffVoiceActive, showToast]
  );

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
  const currentTrackTitle = player.currentTrack
    ? cleanMediaDisplayTitle(player.currentTrack.title)
    : 'ReFourX Music';
  const currentTrackArtist = player.currentTrack
    ? cleanMediaDisplayArtist(player.currentTrack.artist)
    : 'Ketuk Putar atau panggil Leo';
  const currentTrackLiked = Boolean(currentTrackId && likedIds.has(currentTrackId));
  const widgetAccentHex = activeFestival?.accentHex || '#38BDF8';
  const widgetAuraRgb = player.ambientColor || '196, 241, 53';
  const widgetVoiceListening = voiceStatus === 'listening';
  const widgetThumbReady =
    widgetArtworkThumb.url === currentTrackArtwork ? widgetArtworkThumb.base64 : null;
  const lockscreenLyricsEnabled = preferences.lockscreenLyricsEnabled !== false;
  const androidLockscreenOverlayEnabled = Boolean(preferences.androidLockscreenOverlayEnabled);
  const widgetActiveLyric =
    widgetPrefs.syncLyricsToNativeWidgets && lockscreenLyricsEnabled
      ? widgetLyricWindow.activeLine
      : '';
  const widgetPrevLyric =
    widgetPrefs.syncLyricsToNativeWidgets && lockscreenLyricsEnabled
      ? widgetLyricWindow.prevLine
      : '';
  const widgetNextLyric =
    widgetPrefs.syncLyricsToNativeWidgets && lockscreenLyricsEnabled
      ? widgetLyricWindow.nextLine
      : '';

  // Event-driven sync of Android lockscreen lyrics preferences
  useEffect(() => {
    void setLockscreenLyricsConfigNative({
      lockscreenLyricsEnabled,
      androidLockscreenOverlayEnabled,
    });
  }, [lockscreenLyricsEnabled, androidLockscreenOverlayEnabled]);

  // Push full timestamped synced lyrics to Android native TaktPlaybackService so lockscreen
  // keeps ticking 5-line lyrics independently even when WebView is asleep/backgrounded.
  useEffect(() => {
    if (!currentTrackId || !player.lyrics?.synced?.length) return;
    const offsetMs = player.lyricOffsetMs || 0;
    const payload = player.lyrics.synced
      .filter((line) => line && typeof line.text === 'string' && line.text.trim().length > 0)
      .map((line) => ({
        timeMs: Math.max(0, Math.round(line.time * 1000) - offsetMs),
        text: line.text.trim(),
      }));
    if (payload.length === 0) return;
    void pushSyncedLyricsNative({
      trackId: currentTrackId,
      lrcLinesJson: JSON.stringify(payload),
    });
  }, [currentTrackId, player.lyrics?.synced, player.lyricOffsetMs]);

  // Event-driven sync of active synced lyric line to OS lockscreens (Web/PWA/SMTC, Android Media3, iOS MPNowPlayingInfoCenter, Linux MPRIS2)
  const lastDesktopMprisSigRef = useRef<string>('');
  useEffect(() => {
    const activeLine = lockscreenLyricsEnabled ? widgetLyricWindow.activeLine : '';
    const prevLine = lockscreenLyricsEnabled ? widgetLyricWindow.prevLine : '';
    const nextLine = lockscreenLyricsEnabled ? widgetLyricWindow.nextLine : '';

    // Prevent duplicate Android media notifications: native Media3 owns lockscreen metadata when activeEngineKind === 'native-android'
    if (player.activeEngineKind !== 'native-android') {
      updateMediaSessionLyricLine(
        player.currentTrack,
        activeLine,
        currentTrackArtwork || null,
        { enabled: lockscreenLyricsEnabled }
      );
      if (player.currentTrack) {
        updateMediaSessionPositionState(
          player.currentTime || 0,
          player.duration || player.currentTrack.duration || 0,
          player.isPlaying ? 1 : 0
        );
      }
    }

    void updateLockscreenLyricNative({
      activeLine,
      prevLine,
      nextLine,
      enabled: lockscreenLyricsEnabled,
    });

    void updateIosLockscreenLyric({
      activeLine,
      prevLine,
      nextLine,
      enabled: lockscreenLyricsEnabled,
    });

    // Event-driven Electron/Linux MPRIS2 sync via window.taktDesktop bridge
    const desktopBridge = (
      window as unknown as {
        taktDesktop?: {
          pushWidgetState?: (snapshot: Record<string, unknown>) => Promise<boolean> | void;
        };
      }
    ).taktDesktop;
    if (desktopBridge?.pushWidgetState) {
      const cleanTrackAlbum = (player.currentTrack?.album || '').trim();
      const fallbackAlbum =
        cleanTrackAlbum && !/^(takt|klyx)$/i.test(cleanTrackAlbum)
          ? cleanTrackAlbum
          : 'ReFourX Music';
      const desktopAlbum = lockscreenLyricsEnabled && activeLine ? `♪ ${activeLine}` : fallbackAlbum;
      const mprisSig = [
        currentTrackId || '',
        currentTrackTitle,
        currentTrackArtist,
        desktopAlbum,
        activeLine,
        player.isPlaying ? '1' : '0',
      ].join('|');
      if (mprisSig !== lastDesktopMprisSigRef.current) {
        lastDesktopMprisSigRef.current = mprisSig;
        void Promise.resolve(
          desktopBridge.pushWidgetState({
            trackId: currentTrackId,
            title: currentTrackTitle,
            artist: currentTrackArtist,
            album: desktopAlbum,
            artworkUrl: currentTrackArtwork || null,
            artworkThumbnailBase64: widgetThumbReady,
            isPlaying: player.isPlaying,
            isLiked: currentTrackLiked,
            activeLyricLine: activeLine,
            prevLyricLine: prevLine,
            nextLyricLine: nextLine,
            accentHex: widgetAccentHex,
            auraRgb: widgetAuraRgb,
            moodPresets: DEFAULT_WIDGET_MOODS,
            voiceListening: widgetVoiceListening,
            durationSec: player.duration || player.currentTrack?.duration || 0,
            positionSec: player.currentTime || 0,
          })
        ).catch(() => {});
      }
    }
  }, [
    currentTrackArtist,
    currentTrackArtwork,
    currentTrackId,
    currentTrackLiked,
    currentTrackTitle,
    lockscreenLyricsEnabled,
    player.activeEngineKind,
    player.currentTrack,
    player.duration,
    player.isPlaying,
    widgetAccentHex,
    widgetAuraRgb,
    widgetLyricWindow.activeLine,
    widgetLyricWindow.nextLine,
    widgetLyricWindow.prevLine,
    widgetThumbReady,
    widgetVoiceListening,
  ]);

  useEffect(() => {
    const cleanTrackAlbum = (player.currentTrack?.album || '').trim();
    const fallbackAlbum =
      cleanTrackAlbum && !/^(takt|klyx)$/i.test(cleanTrackAlbum)
        ? cleanTrackAlbum
        : 'ReFourX Music';
    void syncWidgetSnapshotEventDriven({
      trackId: currentTrackId,
      title: currentTrackTitle,
      artist: currentTrackArtist,
      album: lockscreenLyricsEnabled && widgetActiveLyric ? `♪ ${widgetActiveLyric}` : fallbackAlbum,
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
    lockscreenLyricsEnabled,
    player.currentTrack?.album,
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

  // ReFourX v13.2: Sync Smart Volume Leveling (-14 LUFS + Android LoudnessEnhancer) preference to player engine
  useEffect(() => {
    player.setSmartLevelingEnabled(preferences.smartVolumeLeveling !== false);
  }, [player, preferences.smartVolumeLeveling]);

  // ReFourX v13.2: Opt-in Leo Mode Radio DJ announcer (default OFF, 15% audio ducking)
  const radioDjPrevTrackRef = useRef<Track | null>(null);
  const radioDjTrackCountRef = useRef(0);
  const radioDjLastSpokenRef = useRef(0);
  useEffect(() => {
    const activeTrack = player.currentTrack;
    if (!activeTrack || !player.isPlaying) return;
    const prev = radioDjPrevTrackRef.current;
    if (prev?.id === activeTrack.id) return;
    radioDjPrevTrackRef.current = activeTrack;
    radioDjTrackCountRef.current += 1;

    const djTurn = evaluateLeoRadioDjTurn({
      enabled: loadLeoRadioDjEnabled(),
      track: activeTrack,
      prevTrack: prev,
      tracksSinceLastIntro: radioDjTrackCountRef.current,
      lastSpokenAtMs: radioDjLastSpokenRef.current,
      listenerName: preferences.listenerName,
      language: preferences.language === 'en' ? 'en-US' : 'id-ID',
    });
    if (djTurn.shouldSpeak) {
      radioDjTrackCountRef.current = 0;
      radioDjLastSpokenRef.current = Date.now();
      void speakLeoRadioDjIntro(djTurn.script, preferences.language === 'en' ? 'en-US' : 'id-ID', {
        onDuckAudio: (ducked) => player.setVoiceAudioDucking(ducked),
      });
    }
  }, [player, preferences.language, preferences.listenerName]);

  if (sourceStatusFullPage) {
    return (
      <Suspense fallback={<XKilatLoader variant="fullscreen" label="Memuat Status Sumber..." />}>
        <SourceStatusView
          open
          fullPage
          onClose={() => {
            setSourceStatusFullPage(false);
            if (typeof window !== 'undefined' && window.location.pathname.replace(/\/+$/, '') === '/status') {
              window.history.replaceState({}, '', '/');
            }
          }}
        />
      </Suspense>
    );
  }

  return (
    <>
      {/* Single Persistent Top-Level Intro Overlay: never unmounts or restarts when authState transitions */}
      {showSplash && !demoShowcaseMode && (
        <SplashIntro
          key={splashKey}
          visible={showSplash}
          mode={introModeResolved}
          onComplete={handleSplashComplete}
        />
      )}

      {/* First-Time Liquid Swipe Onboarding: renders right after Intro completes, before Login / Front Door */}
      {!showSplash && showLiquidOnboarding && !demoShowcaseMode && (
        <LiquidOnboarding
          key={liquidOnboardingKey}
          visible
          onComplete={handleLiquidOnboardingComplete}
        />
      )}

      {/* Sonic Horizon Split Curtain: Login sits cleanly at z-[105] directly above pre-rendered Beranda so 0 blank frames ever appear */}
      {entryView === 'front_door' && (
        <div
          data-testid="entry-gate-curtain"
          className={`fixed inset-0 z-[105] min-h-[100dvh] text-[#F5F7FA] ${
            horizonSplitActive
              ? 'bg-transparent pointer-events-none overflow-hidden'
              : 'bg-[#050608] overflow-y-auto'
          }`}
        >
          <EntryGateScreen
            authReason={authState.reason}
            oauthError={oauthCallbackError}
            onDismissOAuthError={() => setOauthCallbackError(null)}
            onOpenOnboarding={handleReplayOnboarding}
            entranceEpoch={loginEntranceEpoch}
            onHorizonSplitStart={() => setHorizonSplitActive(true)}
            onContinueGuest={() => {
              setOauthCallbackError(null);
              saveEntryChoice('guest');
              prevEntryChoiceRef.current = 'guest';
              setEntryChoice('guest');
              showToast('Masuk sebagai Tamu — semua fitur lokal siap dipakai.');
            }}
            onAuthenticated={(profile) => {
              setOauthCallbackError(null);
              if (profile) setUserProfile(profile);
              saveEntryChoice('account');
              prevEntryChoiceRef.current = 'account';
              setEntryChoice('account');
            }}
          />
        </div>
      )}

      {entryView === 'splash_skeleton' ? (
        <div className="min-h-screen bg-[#080D18] text-[#F4F7F4] flex flex-col items-center justify-center">
          {!showSplash && (
            <XKilatLoader variant="fullscreen" label="Memulihkan sesi ReFourX..." />
          )}
        </div>
      ) : (
        <div
          aria-hidden={entryView === 'front_door' && !horizonSplitActive}
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget && horizonSplitActive && entryView !== 'front_door') {
              setHorizonSplitActive(false);
            }
          }}
          style={{
            willChange: horizonSplitActive ? 'transform' : 'auto',
          }}
          className={`relative min-h-[100dvh] w-full max-w-[100vw] bg-[var(--klyx-bg-base,#080D18)] text-[var(--takt-text,#F4F7F4)] flex flex-col overflow-x-clip ${
            horizonSplitActive ? 'rfx-horizon-workspace-land' : ''
          } ${
            entryView === 'front_door'
              ? 'pointer-events-none select-none overflow-hidden max-h-[100dvh]'
              : ''
          }`}
        >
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
          setSelectedArtistName(null);
          setActiveTab(tab);
          if (tab !== 'playlists') setSelectedPlaylistId(null);
        }}
        searchInput={searchInput}
        onQuickSearchFocus={() => {
          setSelectedArtistName(null);
          setActiveTab('search');
        }}
        onQuickSearchChange={(val) => {
          setSelectedArtistName(null);
          setSearchInput(val);
          if (activeTab !== 'search') setActiveTab('search');
        }}
        onSubmitSearch={() => {
          setSelectedArtistName(null);
          if (activeTab !== 'search') setActiveTab('search');
          if (searchLyricMode) {
            setLyricSubmitNonce((n) => n + 1);
          }
        }}
        lyricMode={searchLyricMode}
        onToggleLyricMode={() => {
          setSelectedArtistName(null);
          setSearchLyricMode((v) => !v);
          if (activeTab !== 'search') setActiveTab('search');
        }}
        activeCategory={activeTopCategory}
        onSelectCategory={(cat) => {
          setSelectedArtistName(null);
          setActiveTopCategory(cat);
          if (cat === 'indie' || cat === 'podcast' || cat === 'radio') {
            setActiveTab('search');
          } else if (activeTab !== 'search' && activeTab !== 'home') {
            setActiveTab('home');
          }
        }}
        sidebarCollapsed={sidebarCollapsed}
        onToggleSidebarCollapse={() => setSidebarCollapsed((c) => !c)}
        isOnline={isOnline}
        offlineCount={offlineTracks.length}
        sessionBytes={totalSessionBytes}
        extraDataSaver={extraDataSaver}
        batterySaver={Boolean(preferences.ultraBatterySaver || safeModeActive)}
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
        onOpenSocial={() => {
          setSelectedArtistName(null);
          setActiveTab('social');
        }}
        onOpenStudio={() => setStudioOpen(true)}
        onOpenCam={() => setCamOpen(true)}
        onOpenDriving={() => setDrivingOpen(true)}
        onReplayIntro={handleReplayIntro}
      />

      {/* Main Content Workspace */}
      <div
        className={`relative z-10 lg:pt-14 flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ${
          sidebarCollapsed ? 'lg:pl-[68px]' : 'lg:pl-[230px]'
        } ${desktopRightDockOpen && hasCurrentTrack ? 'lg:pr-[344px]' : ''}`}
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

        {/* Main Canvas: full-width edge-to-edge on all devices, relative z-10 above FestivalLiveBackdrop aura */}
        <main
          className={`relative z-10 flex-1 w-full max-w-none px-4 sm:px-6 lg:px-8 pt-3 lg:pt-6 ${
            hasCurrentTrack ? 'pb-[220px] lg:pb-[124px]' : 'pb-[136px] lg:pb-16'
          }`}
        >
          {selectedArtistName && (
            <DetailCurtainContainer key={`artist:${selectedArtistName}`} exiting={artistExiting}>
              <ErrorBoundary
                variant="modal"
                featureName="Profil Artis"
                onClose={() => closeArtistWithTransition(() => setSelectedAlbumId(null))}
              >
                <Suspense
                  fallback={<XKilatLoader variant="inline" label="Memuat Profil Artis..." />}
                >
                  <ArtistProfileView
                    artistName={selectedArtistName}
                    initialAlbumId={selectedAlbumId}
                    localCatalog={[
                      ...recentlyPlayed,
                      ...playlists.flatMap((pl) => pl.tracks),
                      ...shelves.flatMap((sh) => sh.tracks),
                    ]}
                    currentTrack={player.currentTrack}
                    isPlaying={player.isPlaying}
                    likedIds={likedIds}
                    offlineIds={offlineIds}
                    downloads={downloads}
                    onClose={() => {
                      closeArtistWithTransition(() => {
                        setSelectedAlbumId(null);
                      });
                    }}
                    onPlayTrack={(t, list) => {
                      void player.playTrack(t, list);
                    }}
                    onTogglePlayPause={player.togglePlayPause}
                    onToggleLike={handleToggleLike}
                    onDownloadTrack={(t) => handleDownloadTrack(t)}
                    onSelectArtist={handleOpenArtist}
                    onSearchAlbum={(q) => {
                      setSelectedArtistName(null);
                      setSearchInput(q);
                      setDebouncedQuery(q);
                      setActiveTab('search');
                    }}
                    onToast={showToast}
                  />
                </Suspense>
              </ErrorBoundary>
            </DetailCurtainContainer>
          )}

          {/* Keep HomeView mounted (hidden when inactive) so returning to Beranda is 0ms instant with 3D Prism Deck Glide */}
          {(() => {
            const isHomeExiting = !selectedArtistName && isTabTransitioning && exitingTab === 'home';
            const homeBaseClass =
              !selectedArtistName && activeTab === 'home' ? 'block rfx-tab-enter' : 'hidden';
            const homePhase: 'entering' | 'exiting' | 'idle' =
              !selectedArtistName && activeTab === 'home'
                ? isTabTransitioning
                  ? 'entering'
                  : 'idle'
                : isHomeExiting
                  ? 'exiting'
                  : 'idle';
            return (
              <div
                aria-hidden={Boolean(selectedArtistName) || activeTab !== 'home'}
                className={
                  isHomeExiting
                    ? 'block pointer-events-none absolute inset-x-4 sm:inset-x-6 lg:inset-x-8 top-3 lg:top-6 z-0'
                    : homeBaseClass
                }
              >
                <PrismDeckPanel
                  phase={homePhase}
                  direction={tabDirection}
                  transitionEpoch={tabTransitionEpoch}
                  accentRgb={player.ambientColor}
                  className={homePhase === 'entering' ? tabGlideClass : ''}
                  onTransitionComplete={homePhase === 'entering' ? finishTabTransition : undefined}
                >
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
                    onOpenArtist={handleOpenArtist}
                  />
                </PrismDeckPanel>
              </div>
            );
          })()}

          {/* Keep SearchView mounted after first visit (lazy-loaded on demand) so startup is fast & re-entry is 0ms */}
          {(() => {
            const isSearchExiting =
              !selectedArtistName && isTabTransitioning && exitingTab === 'search';
            const searchBaseClass =
              !selectedArtistName && activeTab === 'search' ? 'block rfx-tab-enter' : 'hidden';
            const searchPhase: 'entering' | 'exiting' | 'idle' =
              !selectedArtistName && activeTab === 'search'
                ? isTabTransitioning
                  ? 'entering'
                  : 'idle'
                : isSearchExiting
                  ? 'exiting'
                  : 'idle';
            return (
              <div
                aria-hidden={Boolean(selectedArtistName) || activeTab !== 'search'}
                className={
                  isSearchExiting
                    ? 'block pointer-events-none absolute inset-x-4 sm:inset-x-6 lg:inset-x-8 top-3 lg:top-6 z-0'
                    : searchBaseClass
                }
              >
                <PrismDeckPanel
                  phase={searchPhase}
                  direction={tabDirection}
                  transitionEpoch={tabTransitionEpoch}
                  accentRgb={player.ambientColor}
                  className={searchPhase === 'entering' ? tabGlideClass : ''}
                  onTransitionComplete={searchPhase === 'entering' ? finishTabTransition : undefined}
                >
                  {(hasVisitedSearch || activeTab === 'search') && (
                    <Suspense fallback={<XKilatLoader variant="inline" label="Memuat Eksplorasi..." />}>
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
                        onOpenArtist={handleOpenArtist}
                        sourceTab={activeTopCategory}
                        onSourceTabChange={setActiveTopCategory}
                        lyricMode={searchLyricMode}
                        onLyricModeChange={setSearchLyricMode}
                        lyricSearchNonce={lyricSubmitNonce}
                      />
                    </Suspense>
                  )}
                </PrismDeckPanel>
              </div>
            );
          })()}

          {!selectedArtistName &&
            (activeTab === 'playlists' || (isTabTransitioning && exitingTab === 'playlists')) && (
              <div
                aria-hidden={activeTab !== 'playlists'}
                className={
                  activeTab !== 'playlists'
                    ? 'pointer-events-none absolute inset-x-4 sm:inset-x-6 lg:inset-x-8 top-3 lg:top-6 z-0'
                    : ''
                }
              >
                <PrismDeckPanel
                  phase={
                    activeTab === 'playlists'
                      ? isTabTransitioning
                        ? 'entering'
                        : 'idle'
                      : 'exiting'
                  }
                  direction={tabDirection}
                  transitionEpoch={tabTransitionEpoch}
                  accentRgb={player.ambientColor}
                  onTransitionComplete={activeTab === 'playlists' ? finishTabTransition : undefined}
                >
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
                      onUpdatePlaylistMixTransition={handleUpdatePlaylistMixTransition}
                      onExportPlaylists={handleExportPlaylists}
                      onImportPlaylistsJson={handleImportPlaylistsJson}
                      onImportBundles={handleImportBundles}
                      onImportPublicUrl={handleImportPublicUrl}
                      onResyncPlaylist={handleResyncPlaylist}
                      onPlayTrack={(track, contextList) => {
                        const activePl = selectedPlaylistId
                          ? playlists.find((p) => p.id === selectedPlaylistId)
                          : null;
                        player.setActivePlaylistMixTransition(activePl?.mixTransition ?? null);
                        void player.playTrack(track, contextList);
                      }}
                      onTogglePlayPause={player.togglePlayPause}
                      onDownloadTrack={(t) => handleDownloadTrack(t)}
                      onBatchDownloadPlaylist={handleDownloadAllPlaylist}
                      onOpenContextMenu={setContextTrack}
                      showCreateModal={showCreatePlaylistModal}
                      onSetShowCreateModal={setShowCreatePlaylistModal}
                      onRestoreTrashedPlaylist={handleRestoreTrashedPlaylist}
                      onOpenArtist={handleOpenArtist}
                    />
                  </Suspense>
                </PrismDeckPanel>
              </div>
            )}

          {!selectedArtistName &&
            (activeTab === 'social' || (isTabTransitioning && exitingTab === 'social')) && (
              <div
                aria-hidden={activeTab !== 'social'}
                className={
                  activeTab !== 'social'
                    ? 'pointer-events-none absolute inset-x-4 sm:inset-x-6 lg:inset-x-8 top-3 lg:top-6 z-0'
                    : ''
                }
              >
                <PrismDeckPanel
                  phase={
                    activeTab === 'social' ? (isTabTransitioning ? 'entering' : 'idle') : 'exiting'
                  }
                  direction={tabDirection}
                  transitionEpoch={tabTransitionEpoch}
                  accentRgb={player.ambientColor}
                  onTransitionComplete={activeTab === 'social' ? finishTabTransition : undefined}
                >
                  <ErrorBoundary
                    variant="modal"
                    featureName="ReFourX Sosial"
                    onClose={() => setActiveTab('home')}
                  >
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
                  </ErrorBoundary>
                </PrismDeckPanel>
              </div>
            )}

          {!selectedArtistName &&
            (activeTab === 'offline' || (isTabTransitioning && exitingTab === 'offline')) && (
              <div
                aria-hidden={activeTab !== 'offline'}
                className={
                  activeTab !== 'offline'
                    ? 'pointer-events-none absolute inset-x-4 sm:inset-x-6 lg:inset-x-8 top-3 lg:top-6 z-0'
                    : ''
                }
              >
                <PrismDeckPanel
                  phase={
                    activeTab === 'offline'
                      ? isTabTransitioning
                        ? 'entering'
                        : 'idle'
                      : 'exiting'
                  }
                  direction={tabDirection}
                  transitionEpoch={tabTransitionEpoch}
                  accentRgb={player.ambientColor}
                  onTransitionComplete={activeTab === 'offline' ? finishTabTransition : undefined}
                >
                  <Suspense
                    fallback={<XKilatLoader variant="inline" label="Memuat Offline Deck..." />}
                  >
                    <OfflineDeckView
                      offlineTracks={offlineTracks}
                      isOnline={isOnline}
                      extraDataSaver={extraDataSaver}
                      dataStats={dataStats}
                      offlineLimitMb={preferences.offlineLimitMb}
                      onChangeOfflineLimitMb={(mb) =>
                        handleUpdatePreferences({ offlineLimitMb: mb })
                      }
                      currentTrack={player.currentTrack}
                      isPlaying={player.isPlaying}
                      isSavingStarter={isSavingStarter}
                      downloads={downloads}
                      downloadTracks={downloadTracks}
                      downloadsPaused={downloadsPaused}
                      onTogglePauseDownloads={handleTogglePauseDownloads}
                      onCancelAllDownloads={handleCancelAllDownloads}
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
                      onAddToQueue={player.addToQueue}
                      cacheClearedMsg={cacheClearedMsg}
                    />
                  </Suspense>
                </PrismDeckPanel>
              </div>
            )}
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
        onOpenArtist={handleOpenArtist}
        onBlockTrack={handleBlockTrack}
        sidebarCollapsed={sidebarCollapsed}
        rightDockOpen={desktopRightDockOpen}
        onToggleRightDock={() => {
          setDesktopRightDockOpen((prev) => {
            const next = !prev;
            saveDesktopRightDockPrefs({ open: next, activeTab: desktopRightDockTab });
            return next;
          });
        }}
        batterySaver={Boolean(preferences.ultraBatterySaver || safeModeActive)}
      />

      {/* Desktop Collapsible Right Dock (Lirik & Antrean, lg+ viewports) */}
      <DesktopRightDock
        open={desktopRightDockOpen}
        activeTab={desktopRightDockTab}
        onChangeTab={(tab) => {
          setDesktopRightDockTab(tab);
          saveDesktopRightDockPrefs({ open: desktopRightDockOpen, activeTab: tab });
        }}
        onClose={() => {
          setDesktopRightDockOpen(false);
          saveDesktopRightDockPrefs({ open: false, activeTab: desktopRightDockTab });
        }}
        player={player}
        extraDataSaver={extraDataSaver}
        isLiked={Boolean(player.currentTrack && likedIds.has(player.currentTrack.id))}
        isOfflineSaved={Boolean(player.currentTrack && offlineIds.has(player.currentTrack.id))}
        onToggleLike={handleToggleLike}
        onOpenFullscreenLyrics={() => setDockLyricsFullscreenOpen(true)}
        onToast={showToast}
      />

      {/* Direct Fullscreen Lyrics triggered from Desktop Right Dock */}
      <AnimatePresence>
        {dockLyricsFullscreenOpen && (
          <Suspense fallback={null}>
            <LyricsFullscreenView
              open={dockLyricsFullscreenOpen}
              player={player}
              batterySaver={Boolean(preferences.ultraBatterySaver || safeModeActive || extraDataSaver)}
              isOfflineSaved={Boolean(player.currentTrack && offlineIds.has(player.currentTrack.id))}
              onDownloadTrack={(t) => handleDownloadTrack(t)}
              onClose={() => setDockLyricsFullscreenOpen(false)}
              onCreateLyricCard={(lines) => {
                setDockLyricsFullscreenOpen(false);
                setStudioCustomLyrics(lines && lines.length > 0 ? lines : null);
                setStudioOpen(true);
              }}
              onShareMomentToDm={(moment) => {
                setDockLyricsFullscreenOpen(false);
                setPendingDmMomentText(
                  `Momen "${moment.note}" di ${moment.title} — ${moment.artist}`
                );
                setActiveTab('social');
              }}
            />
          </Suspense>
        )}
      </AnimatePresence>

      {/* Mobile Floating Dark-Green Glass Pill Bottom Nav */}
      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setSelectedArtistName(null);
          setActiveTab(tab);
          if (tab !== 'playlists') setSelectedPlaylistId(null);
        }}
        onOpenListen={() => setListenOpen(true)}
        offlineCount={offlineTracks.length}
        language={preferences.language}
        eqEnabled={player.eqEnabled}
        extraDataSaver={extraDataSaver}
        batterySaver={Boolean(preferences.ultraBatterySaver || safeModeActive)}
        onOpenStudio={() => setStudioOpen(true)}
        onOpenCam={() => setCamOpen(true)}
        onOpenEq={() => setEqOpen(true)}
        onOpenDriving={() => setDrivingOpen(true)}
        onToggleExtraDataSaver={handleToggleExtraDataSaver}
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
        onShareTrackToStory={(t) =>
          setStoryComposerState({ open: true, track: t, wrappedBadge: null })
        }
        onBlockTrack={handleBlockTrack}
      />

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

      {/* Global Subtle Live Holiday Backdrop (GPU-composited, auto-paused on hidden tab / low battery / data saver / safe mode) */}
      <FestivalLiveBackdrop
        themeId={activeFestival?.id ?? 'none'}
        liveAnimationsEnabled={
          preferences.festivalLiveAnimationsEnabled !== false &&
          !preferences.ultraBatterySaver &&
          !safeModeActive
        }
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
            className="h-7 px-3 rounded-full bg-[var(--klyx-accent-primary,#38BDF8)] text-[var(--takt-accent-fg,#080D18)] text-[11px] font-extrabold shrink-0 cursor-pointer"
          >
            Urungkan
          </button>
        </div>
      )}

      {!showLiquidOnboarding && (
        <>
          {!showSplash && entryView === 'app' && onboardingOpen && (
            <Suspense fallback={null}>
              <OnboardingMiniModal
                open={onboardingOpen}
                onDismiss={() => setOnboardingOpen(false)}
              />
            </Suspense>
          )}

          {!showSplash && !onboardingOpen && !demoShowcaseMode && entryView === 'app' && whatsNewOpen && (
            <Suspense fallback={null}>
              <WhatsNewV13Modal
                open={whatsNewOpen}
                onClose={() => setWhatsNewOpen(false)}
                onOpenSourceStatus={() => setSourceStatusOpen(true)}
              />
            </Suspense>
          )}
        </>
      )}

      {sourceStatusOpen && (
        <Suspense fallback={null}>
          <SourceStatusView open={sourceStatusOpen} onClose={() => setSourceStatusOpen(false)} />
        </Suspense>
      )}

      {demoShowcaseMode && !demoBannerDismissed && entryView === 'app' && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-[88] max-w-[92vw] rounded-2xl bg-[#0F172A]/95 backdrop-blur-xl border border-[#38BDF8]/40 px-3.5 py-2 shadow-[0_12px_36px_rgba(0,0,0,0.7)] flex items-center gap-2.5 text-xs text-white"
        >
          <span className="w-2 h-2 rounded-full bg-[#2563EB] shrink-0" aria-hidden="true" />
          <span className="truncate font-medium">
            Mode Demo Showcase · Katalog Studio Bebas Royalti
          </span>
          <button
            type="button"
            onClick={() => {
              const catalog = getDemoShowcaseCatalog();
              if (catalog.length > 0) {
                void player.playTrack(catalog[0], catalog);
                showToast(`Memutar katalog demo (${catalog.length} trek bebas royalti).`);
              }
            }}
            className="min-h-[32px] px-2.5 rounded-lg bg-[#2563EB] text-white text-[11px] font-extrabold shrink-0 cursor-pointer"
          >
            Putar Demo
          </button>
          <button
            type="button"
            onClick={() => setDemoBannerDismissed(true)}
            aria-label="Tutup banner mode demo"
            className="min-h-[32px] px-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white/75 text-[11px] cursor-pointer shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* K16: One-time opt-in Guest -> Account local backup dialog (default "Nanti", never auto-uploads) */}
      {guestBackupDialogOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="klyx-guest-backup-title"
          className="fixed inset-0 z-[92] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-3xl bg-[#141E33] border border-[#38BDF8]/30 p-5 space-y-4">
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
                className="flex-1 min-h-[44px] rounded-full bg-[#2563EB] text-white text-xs font-bold cursor-pointer"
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

      {/* Centralized Lazy-Loaded Secondary Modal Registry with Isolated ErrorBoundaries */}
      <AppModalRegistry
        StudioModalLazy={KlyxStudioModal}
        CamModalLazy={KlyxCamModal}
        WrappedModalLazy={WrappedStoryModal}
        player={player}
        preferences={preferences}
        onUpdatePreferences={handleUpdatePreferences}
        userProfile={userProfile}
        onUserProfileChange={setUserProfile}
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
        extraDataSaver={extraDataSaver}
        onToggleExtraDataSaver={handleToggleExtraDataSaver}
        dataStats={dataStats}
        offlineIds={offlineIds}
        likedIds={likedIds}
        downloads={downloads}
        offlineUsedBytes={offlineUsedBytes}
        totalSessionBytes={totalSessionBytes}
        cacheClearedMsg={cacheClearedMsg}
        playlists={playlists}
        recentlyPlayed={recentlyPlayed}
        shelves={shelves}
        klyxStories={klyxStories}
        onRefreshStories={() => setKlyxStories(loadKlyxStories())}
        onReactStory={(storyId, emoji) => setKlyxStories(reactToKlyxStory(storyId, emoji))}
        onReplyStory={(storyId, sender, text) =>
          setKlyxStories(replyToKlyxStory(storyId, sender, text))
        }
        storyComposerState={storyComposerState}
        onSetStoryComposerState={setStoryComposerState}
        storyViewerState={storyViewerState}
        onSetStoryViewerState={setStoryViewerState}
        listenOpen={listenOpen}
        onCloseListen={() => setListenOpen(false)}
        eqOpen={eqOpen}
        onCloseEq={() => setEqOpen(false)}
        wrappedStoryOpen={wrappedStoryOpen}
        onCloseWrappedStory={() => setWrappedStoryOpen(false)}
        birthdayOpen={birthdayOpen}
        onCloseBirthday={() => setBirthdayOpen(false)}
        moodCompassOpen={moodCompassOpen}
        onCloseMoodCompass={() => setMoodCompassOpen(false)}
        timeCapsuleOpen={timeCapsuleOpen}
        onCloseTimeCapsule={() => setTimeCapsuleOpen(false)}
        soundcheckOpen={soundcheckOpen}
        onCloseSoundcheck={() => setSoundcheckOpen(false)}
        commandPaletteOpen={commandPaletteOpen}
        onCloseCommandPalette={() => setCommandPaletteOpen(false)}
        commandActions={commandActions}
        drivingOpen={drivingOpen}
        onCloseDriving={() => setDrivingOpen(false)}
        studioOpen={studioOpen}
        studioCustomLyrics={studioCustomLyrics}
        onCloseStudio={() => {
          setStudioOpen(false);
          setStudioCustomLyrics(null);
        }}
        boosterOpen={boosterOpen}
        onCloseBooster={() => setBoosterOpen(false)}
        highBoostConfirmed={highBoostConfirmed}
        onConfirmHighBoost={() => setHighBoostConfirmed(true)}
        camOpen={camOpen}
        onOpenCam={() => setCamOpen(true)}
        onCloseCam={() => setCamOpen(false)}
        profileOpen={profileOpen}
        onCloseProfile={() => setProfileOpen(false)}
        settingsOpen={settingsOpen}
        settingsFocusSection={settingsFocusSection}
        onCloseSettings={() => {
          setSettingsOpen(false);
          setSettingsFocusSection(null);
        }}
        onOpenEq={() => setEqOpen(true)}
        onOpenBooster={() => setBoosterOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenWrappedStory={() => setWrappedStoryOpen(true)}
        onOpenTimeCapsule={() => setTimeCapsuleOpen(true)}
        onSimulateBirthday={() => {
          setSimulateBirthdayActive(true);
          setBirthdayOpen(true);
        }}
        onDownloadTrack={(t) => handleDownloadTrack(t)}
        onClearApiCache={handleClearApiCache}
        onResetSessionData={handleResetSessionData}
        onClearSearchHistory={handleClearSearchHistory}
        onReplayIntro={handleReplayIntro}
        onReplayOnboarding={handleReplayOnboarding}
        onOpenWhatsNew={() => setWhatsNewOpen(true)}
        onOpenSourceStatus={() => setSourceStatusOpen(true)}
        onSetPendingDmMomentText={setPendingDmMomentText}
        onSelectTab={(tab) => {
          setSelectedArtistName(null);
          setActiveTab(tab);
        }}
        onSearchCatalog={(q) => {
          setSelectedArtistName(null);
          setSearchInput(q);
          setDebouncedQuery(q);
          setActiveTab('search');
        }}
        onShowToast={showToast}
        onToggleLike={handleToggleLike}
        voiceStatus={voiceStatus}
        handsFreeVoice={handsFreeVoice}
        voiceFeedbackText={voiceFeedbackText}
        voiceTranscript={voiceTranscript}
        voiceErrorText={voiceErrorText}
        onTriggerVoiceX={handleActivateVoiceX}
        onToggleHandsFreeX={handleToggleHandsFreeVoiceX}
        onToggleUltraBatterySaver={handleToggleUltraBatterySaver}
      />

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

      {/* ReFourX v13: Global Hands-Free Mini-AI Voice Assistant "Leo" & Interactive Companion Drawer */}
      <ErrorBoundary
        variant="modal"
        featureName="Asisten AI Leo"
        onClose={() => setVoiceDrawerOpen(false)}
        onRecover={() => setVoiceDrawerOpen(false)}
      >
        <VoiceOrbOverlay
          status={voiceStatus}
          drawerOpen={voiceDrawerOpen}
          hideFloatingTrigger={islandExpanded || dockLyricsFullscreenOpen}
          handsFreeEnabled={handsFreeVoice}
          screenOffStandbyActive={screenOffVoiceActive}
          noSleepEnabled={leoNoSleep}
          ttsEnabled={voiceTtsEnabled}
          autoListenEnabled={autoListenFollowUp}
          autoListenCountdownSec={autoListenCountdownSec}
          transcript={voiceTranscript}
          feedbackText={voiceFeedbackText}
          errorText={voiceErrorText}
          errorNeedsPermissionSettings={voiceErrorNeedsSettings}
          audioRoute={voiceAudioRoute}
          duckingActive={player.voiceDuckingActive}
          recognitionSupported={voiceRecognitionSupported}
          curhatCompanion={curhatCompanion}
          turns={voiceChatTurns}
          currentTrack={player.currentTrack}
          isPlaying={player.isPlaying}
          likedIds={likedIds}
          brainMode={leoBrainMode}
          personaStyle={leoMemory.personaStyle}
          leoMemory={leoMemory}
          hasSyncedLyrics={Boolean(player.lyrics?.synced?.length || player.lyrics?.plain)}
          activeQuizActive={Boolean(leoMemory.activeGame)}
          batterySaver={Boolean(preferences.ultraBatterySaver || safeModeActive)}
          extraDataSaver={Boolean(extraDataSaver)}
          streamingText={voiceStreamingText}
          streamingSourceLabel={voiceStreamingSourceLabel}
          canUndoLastAction={leoCanUndo}
          onUndoLastAction={() => {
            void executeVoiceIntentRef.current(
              parseVoiceIntent(preferences.language === 'en' ? 'undo leo' : 'urungkan')
            );
          }}
          onChangePersonaStyle={handleChangeLeoPersonaStyle}
          onResetMemory={handleResetLeoMemory}
          onStopGenerating={handleCancelVoiceX}
          onOpenDrawer={() => setVoiceDrawerOpen(true)}
          onCloseDrawer={() => setVoiceDrawerOpen(false)}
          onActivateListening={handleActivateVoiceX}
          onCancelListening={handleCancelVoiceX}
          onOpenPermissionSettings={() => {
            void openNativeAppSettings();
          }}
          onToggleHandsFree={handleToggleHandsFreeVoiceX}
          onToggleNoSleep={handleToggleLeoNoSleep}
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
      </ErrorBoundary>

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
