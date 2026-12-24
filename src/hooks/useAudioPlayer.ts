import { useCallback, useEffect, useRef, useState } from 'react';
import { synthesizeStudioTrackBlob } from '../audio/builtinCatalog';
import { getOfflineBlob } from '../db/offlineStore';
import { apiUrl } from '../lib/api';
import {
  clearMediaSession,
  getBestDuration,
  setMediaSessionMetadata,
  setMediaSessionPlaybackState,
  updateMediaSessionPositionState,
} from '../lib/mediaLifecycle';
import {
  isNativeAndroidPlayerAvailable,
  NativeAndroidPlayerEngine,
} from '../player/engine/nativeAndroid';
import { useAudioGraph } from './player/useAudioGraph';
import {
  buildAudiophileSignalPath,
  type AudiophileSignalPathReport,
} from '../features/v9/audio/comfortAndSignalEngine';
import { shouldPrewarmGaplessNextTrack } from '../features/v9/audio/proAudioDspEngine';
import { type AudioVibePresetId } from '../player/audioVibeLab';
import {
  computeAdaptiveTransitionPlan,
  computePcmRms,
  computeTransitionEnvelopeVolume,
  loadAutoMixConfig,
  saveAutoMixConfig,
  shouldSkipLeadingSilence,
  shouldSkipTrailingSilence,
  type AutoMixConfig,
} from '../player/autoMixEngine';
import {
  createQueueSlot,
  deleteQueueSlot,
  loadMultiQueueState,
  renameQueueSlot,
  saveMultiQueueState,
  switchQueueSlot,
  syncActiveSlotSnapshot,
  type MultiQueueState,
  type PlayQueueSlot,
} from '../player/multiQueueManager';
import { useMediaSessionSync } from './player/useMediaSessionSync';
import { useStreamResolver } from './player/useStreamResolver';
import { useSleepTimer } from './player/useSleepTimer';
import {
  isBatteryPromptDismissed,
  markBatteryPromptDismissed,
  saveLastSessionSnapshot,
  usePlaybackRecovery,
} from './player/usePlaybackRecovery';
import { useQueueActions } from './player/useQueueActions';
import type {
  ItemFailedEvent,
  QueueItem,
  StateGuardEvent,
} from '../player/engine/types';
import {
  resolveTargetEngine,
  shouldUseWebSmartCache,
} from '../player/engineRouter';
import {
  appendSmartQueueTracks,
  checkQueueParity,
  purgeBlockedTracksFromQueue,
  resolveNextPlayableQueueIndex,
  resolveTrackByMediaId,
} from '../player/queueController';
import { isTrackBlocked } from '../features/v10/songBlocker/blockerEngine';
import { diagLog } from '../lib/diag';
import {
  fetchTrackLyrics,
  findAlternateVersions,
  prefetchResolve,
  resolveFullPlayback,
} from '../services/musicEngine';
import {
  estimateSmartMvIntroOffsetMs,
  hasSavedTrackLyricOffset,
  loadTrackLyricOffsetMs,
  saveTrackLyricOffsetMs,
  searchManualLrclibLyrics,
} from '../services/lyricsEngine';
import {
  cachePlayedAudioInBackground,
  getCachedAudioBlobUrl,
  getFastMemoryResolvedStream,
  invalidateCachedResolvedStream,
  markTrackResolveFailed,
  setCachedResolvedStream,
} from '../services/sources/resolveCache';
import {
  MAX_MULTI_CANDIDATE_ATTEMPTS,
  type TrackDiagnosticReport,
  type TrackDiagnosticStep,
} from '../services/sources/registry';
import { isTrackPreviewOnly } from '../player/previewStreamGuard';
import { publishPlaybackClock, resetPlaybackClock } from '../player/playbackClockStore';
import {
  computeAdaptiveTimeouts,
  isInIframePreview,
  withTimeout,
} from '../services/sources/timeout';
import {
  normalizeABLoop,
  shouldTriggerABLoop,
  type ABLoopState,
  type BluetoothDeviceEqProfile,
  type DspProState,
  type FxPresetId,
} from '../player/dspPro';
import {
  type EqPresetId,
  type LyricsData,
  type RepeatMode,
  type SleepTimerMinutes,
  type Track,
} from '../types/music';
import { resolveEffectiveQuality, type AudioQuality } from '../utils/appPreferences';
import { extractDominantColor, getTrackFallbackColor, parseLrc } from '../utils/colorAndLyrics';
import { dataTracker } from '../utils/dataTracker';

// Minimal YouTube IFrame API typings
interface YTPlayerInstance {
  loadVideoById: (args: { videoId: string; suggestedQuality?: string }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (vol: number) => void;
  mute?: () => void;
  unMute?: () => void;
  isMuted?: () => boolean;
  getIframe?: () => HTMLIFrameElement;
  setPlaybackRate?: (rate: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement,
        options: {
          height: string | number;
          width: string | number;
          host?: string;
          videoId?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
            onError?: (e: { data: number }) => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState?: {
        UNSTARTED: number;
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
        CUED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<void> | null = null;

function loadYouTubeIframeApi(timeoutMs = 10_000): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  const loader = new Promise<void>((resolve, reject) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      resolve();
    };
    const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error('Gagal memuat YouTube Audio API.'));
      };
      document.head.appendChild(script);
    }
  });

  ytApiPromise = withTimeout(loader, Math.max(5000, timeoutMs), 'youtube-iframe-api').catch((err) => {
    ytApiPromise = null;
    throw err;
  });
  return ytApiPromise;
}

export type PlaybackOrigin = 'offline' | 'studio' | 'stream' | null;
export type DspMode = 'live' | 'direct';

export interface AudioPlayerController {
  currentTrack: Track | null;
  queue: Track[];
  queueIndex: number;
  isPlaylistContext: boolean;
  isPlaying: boolean;
  isLoading: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  playbackRate: number;
  shuffle: boolean;
  repeat: RepeatMode;
  playbackOrigin: PlaybackOrigin;
  providerLabel: string;
  isPreviewFallback: boolean;
  dspMode: DspMode;
  ambientColor: string;
  lyrics: LyricsData | null;
  lyricsLoading: boolean;
  error: string | null;
  lastTrackDiagnostic: TrackDiagnosticReport | null;
  // EQ & DSP Pro (10-Band + FX + Karaoke + A-B Loop)
  eqEnabled: boolean;
  eqPreset: EqPresetId;
  eqGains: [number, number, number, number, number];
  eq10Gains: number[];
  dspPro: DspProState;
  abLoop: ABLoopState;
  // Sleep timer
  sleepTimerMinutes: SleepTimerMinutes;
  sleepRemainingSec: number | null;
  getAnalyserNode: () => AnalyserNode | null;
  getPlaybackTime: () => number;
  getAudioCaptureStream: () => MediaStream | null;
  getActiveAudioUrl: () => string | null;
  getActiveChannel: () => 'dsp' | 'direct' | 'youtube' | 'native';
  // Transport
  playTrack: (track: Track, contextList?: Track[]) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  nextTrack: () => Promise<void>;
  prevTrack: () => Promise<void>;
  seekTo: (seconds: number) => void;
  setVolume: (vol: number) => void;
  setPlaybackRate: (rate: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  // Queue
  addToQueue: (track: Track) => void;
  appendToQueueBatch: (tracks: Track[]) => void;
  playNextInQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (fromIndex: number, toIndex: number) => void;
  clearQueue: () => void;
  replaceUpcomingQueue: (tracks: Track[]) => void;
  deduplicateQueue: () => number;
  selectLyricsCandidate: (index: number) => void;
  lyricOffsetMs: number;
  adjustLyricOffset: (deltaMs: number) => void;
  resetLyricOffset: () => void;
  searchLyricsManual: (query: string) => Promise<boolean>;
  jumpToQueueIndex: (index: number) => Promise<void>;
  // EQ & DSP Pro
  setEqEnabled: (enabled: boolean) => void;
  setEqBandGain: (bandIndex: number, gainDb: number) => void;
  setEq10BandGain: (bandIndex: number, gainDb: number) => void;
  applyEq10Gains: (gains10: readonly number[], presetId?: EqPresetId) => void;
  applyEqPreset: (presetId: Exclude<EqPresetId, 'custom'>) => void;
  updateDspPro: (patch: Partial<DspProState>) => void;
  applyDspFxPreset: (preset: FxPresetId) => void;
  audioVibePreset: AudioVibePresetId;
  applyAudioVibePreset: (preset: AudioVibePresetId) => void;
  setAbPointA: (sec: number | null) => void;
  setAbPointB: (sec: number | null) => void;
  clearAbLoop: () => void;
  // Sleep Timer
  setSleepTimer: (minutes: SleepTimerMinutes) => void;
  clearError: () => void;
  // Resilient Playback & Video Mode (TAKT v2 — strictly additive)
  playbackStatusText: string;
  loadingRemainingSec: number | null;
  loadingTimedOut: boolean;
  youtubeVideoActive: boolean;
  youtubeAutoplayBlocked: boolean;
  attachYouTubeHost: (el: HTMLDivElement | null) => void;
  switchAudioVideoMode: (targetMode: 'audio' | 'video') => Promise<boolean>;
  triggerManualYouTubePlay: () => void;
  retryCurrentTrack: () => Promise<void>;
  playAlternateVersion: () => Promise<void>;
  cancelPlaybackLoading: () => void;
  extendLoadingTimeout: (extraSec?: number) => Promise<void>;
  skipIntro: (seconds?: number) => void;
  // Native v4 Diagnostics & Permission Banner
  failedTracks: Record<string, { kind: string; message: string }>;
  queueParityInSync: boolean;
  lastStateGuard: StateGuardEvent | null;
  consecutiveNativeFailures: number;
  activeEngineKind: 'native-android' | 'web';
  notificationPermissionBanner: { visible: boolean; permanentlyDenied: boolean };
  requestNotificationPermission: () => Promise<void>;
  dismissNotificationBanner: () => void;
  openNativeAppSettings: () => void;
  batteryOptimizationBannerVisible: boolean;
  requestBatteryExemptionFromBanner: () => Promise<void>;
  dismissBatteryBanner: () => void;
  // Volume Booster (KLYX v6: K19-K22)
  boostPercent: number;
  boostLimiterActive: boolean;
  boostUnsupportedReason: string | null;
  perTrackBoostPercent: number | null;
  setBoostPercent: (percent: number) => void;
  toggleSavePerTrackBoost: (save: boolean) => Promise<void>;
  switchToBoostableSource: () => Promise<void>;
  // KLYX v9 Pro Audio, LUFS, Night Comfort, Bluetooth Auto-EQ, Motion Sleep & Signal Path
  smartLevelingEnabled: boolean;
  setSmartLevelingEnabled: (enabled: boolean) => void;
  nightComfortActive: boolean;
  setNightComfortActive: (active: boolean) => void;
  activeAudioDeviceLabel: string;
  activeAudioDeviceCategory: 'speaker' | 'wired' | 'bluetooth';
  autoDeviceEqEnabled: boolean;
  setAutoDeviceEqEnabled: (enabled: boolean) => void;
  saveCurrentDeviceEqProfile: () => BluetoothDeviceEqProfile;
  setParametricEnabled: (enabled: boolean) => void;
  updateParametricBand: (
    bandIndex: number,
    patch: Partial<{
      frequency: number;
      q: number;
      gainDb: number;
      type: 'peaking' | 'lowshelf' | 'highshelf';
      enabled: boolean;
    }>
  ) => void;
  resetParametricEq: () => void;
  toggleAbBypass: () => void;
  sleepMotionExtendEnabled: boolean;
  setSleepMotionExtendEnabled: (enabled: boolean) => void;
  getSignalPathReport: () => AudiophileSignalPathReport;
  // ReFourX v10: Song Blocker auto-skip & Voice Assistant "X" audio ducking + TWS triggers
  voiceDuckingActive: boolean;
  setVoiceAudioDucking: (ducked: boolean) => void;
  registerVoiceAssistantTrigger: (fn: (() => void) | null) => void;
  purgeBlockedFromQueueAndSkip: () => Promise<number>;
  // ReFourX v13 Sprint 2A: AutoMix, Custom Playlist Mix Transitions, Multiple Concurrent Queues & Queue Undo
  autoMixConfig: AutoMixConfig;
  setAutoMixConfig: (patch: Partial<AutoMixConfig>) => void;
  activePlaylistMixTransition: import('../types/music').PlaylistMixTransitionConfig | null;
  setActivePlaylistMixTransition: (
    config: import('../types/music').PlaylistMixTransitionConfig | null
  ) => void;
  queueSlots: PlayQueueSlot[];
  activeQueueSlotId: string;
  switchPlayQueueSlot: (slotId: string) => Promise<void>;
  createPlayQueueSlot: (name: string) => PlayQueueSlot | null;
  renamePlayQueueSlot: (slotId: string, newName: string) => void;
  deletePlayQueueSlot: (slotId: string) => void;
  canUndoQueue: boolean;
  undoQueueChange: () => boolean;
}

interface UseAudioPlayerOptions {
  extraDataSaver: boolean;
  audioQuality?: AudioQuality;
  crossfadeSec?: number;
  skipSilenceEnabled?: boolean;
  loadTimeoutSec?: number;
  boostRemember?: boolean;
  preferBoostableSource?: boolean;
  onTrackStarted?: (track: Track) => void;
  onQueueEnded?: (lastTrack: Track) => Promise<Track[]>;
}

export function useAudioPlayer(options: UseAudioPlayerOptions): AudioPlayerController {
  const {
    extraDataSaver,
    audioQuality = 'normal',
    crossfadeSec = 0,
    skipSilenceEnabled = false,
    loadTimeoutSec = 30,
    boostRemember = false,
    preferBoostableSource = false,
    onTrackStarted,
    onQueueEnded,
  } = options;

  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [queueIndex, setQueueIndex] = useState<number>(-1);
  const [autoMixConfig, setAutoMixConfigState] = useState<AutoMixConfig>(() => loadAutoMixConfig());
  const autoMixConfigRef = useRef<AutoMixConfig>(autoMixConfig);
  autoMixConfigRef.current = autoMixConfig;
  const [activePlaylistMixTransition, setActivePlaylistMixTransitionState] =
    useState<import('../types/music').PlaylistMixTransitionConfig | null>(null);
  const activePlaylistMixTransitionRef =
    useRef<import('../types/music').PlaylistMixTransitionConfig | null>(null);
  activePlaylistMixTransitionRef.current = activePlaylistMixTransition;
  const [multiQueueState, setMultiQueueState] = useState<MultiQueueState>(() =>
    loadMultiQueueState()
  );
  const multiQueueStateRef = useRef<MultiQueueState>(multiQueueState);
  multiQueueStateRef.current = multiQueueState;
  const queueUndoStackRef = useRef<Array<{ items: Track[]; currentIndex: number }>>([]);
  const [canUndoQueue, setCanUndoQueue] = useState<boolean>(false);
  const trailingSilenceSecRef = useRef<number>(0);
  const [isPlaylistContext, setIsPlaylistContext] = useState<boolean>(false);
  const isPlaylistContextRef = useRef<boolean>(false);
  isPlaylistContextRef.current = isPlaylistContext;
  const youtubeLockedTrackIdRef = useRef<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [volume, setVolumeState] = useState<number>(0.9);
  const [playbackRate, setPlaybackRateState] = useState<number>(1);
  const [shuffle, setShuffle] = useState<boolean>(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [playbackOrigin, setPlaybackOrigin] = useState<PlaybackOrigin>(null);
  const [providerLabel, setProviderLabel] = useState<string>('');
  const [isPreviewFallback, setIsPreviewFallback] = useState<boolean>(false);
  const [dspMode, setDspMode] = useState<DspMode>('live');
  const [ambientColor, setAmbientColor] = useState<string>('255, 255, 255');
  const [lyrics, setLyrics] = useState<LyricsData | null>(null);
  const [lyricOffsetMs, setLyricOffsetMs] = useState(0);
  const [lyricsLoading, setLyricsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastTrackDiagnostic, setLastTrackDiagnostic] = useState<TrackDiagnosticReport | null>(null);
  const [playbackStatusText, setPlaybackStatusText] = useState<string>('');
  const [youtubeVideoActive, setYoutubeVideoActive] = useState<boolean>(false);
  const [youtubeAutoplayBlocked, setYoutubeAutoplayBlocked] = useState<boolean>(false);

  const [abPointA, setAbPointAState] = useState<number | null>(null);
  const [abPointB, setAbPointBState] = useState<number | null>(null);

  const preferBoostableSourceRef = useRef<boolean>(preferBoostableSource);
  preferBoostableSourceRef.current = preferBoostableSource;

  const [failedTracks, setFailedTracks] = useState<Record<string, { kind: string; message: string }>>({});
  const [queueParityInSync, setQueueParityInSync] = useState<boolean>(true);
  const [lastStateGuard, setLastStateGuard] = useState<StateGuardEvent | null>(null);
  const [consecutiveNativeFailures, setConsecutiveNativeFailures] = useState<number>(0);
  const [activeEngineKind, setActiveEngineKind] = useState<'native-android' | 'web'>(
    isNativeAndroidPlayerAvailable() ? 'native-android' : 'web'
  );
  const [notificationPermissionBanner, setNotificationPermissionBanner] = useState<{
    visible: boolean;
    permanentlyDenied: boolean;
  }>({ visible: false, permanentlyDenied: false });
  const [batteryOptimizationBannerVisible, setBatteryOptimizationBannerVisible] = useState<boolean>(false);
  const notifPromptCheckedRef = useRef<boolean>(false);
  const notifBannerDismissedRef = useRef<boolean>(false);
  const batteryPromptCheckedRef = useRef<boolean>(false);
  const nativeFileUriCacheRef = useRef<Map<string, string>>(new Map());

  const audioQualityRef = useRef<AudioQuality>(audioQuality);
  audioQualityRef.current = audioQuality;
  const crossfadeSecRef = useRef<number>(crossfadeSec);
  crossfadeSecRef.current = crossfadeSec;
  const skipSilenceRef = useRef<boolean>(skipSilenceEnabled);
  skipSilenceRef.current = skipSilenceEnabled;
  const loadTimeoutSecRef = useRef<number>(loadTimeoutSec);
  loadTimeoutSecRef.current = loadTimeoutSec;
  const playbackRateRef = useRef<number>(playbackRate);
  playbackRateRef.current = playbackRate;
  const onQueueEndedRef = useRef(onQueueEnded);
  onQueueEndedRef.current = onQueueEnded;

  // Playback Engines:
  // 1) dspAudioRef (<audio preload="none" crossOrigin="anonymous">) -> Web Audio 5-Band EQ + AnalyserNode
  // 2) directAudioRef (<audio preload="none">) -> Non-CORS direct stream fallback
  // 3) ytPlayerRef (Hidden YouTube Full-Length Audio Engine) -> Complete 3-60+ min YouTube/Remix/DJ/Cover playback
  const dspAudioRef = useRef<HTMLAudioElement | null>(null);
  const directAudioRef = useRef<HTMLAudioElement | null>(null);
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const ytExternalHostRef = useRef<HTMLDivElement | null>(null);
  const ytHostSyncCleanupRef = useRef<(() => void) | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef<boolean>(false);
  const ytAutoplayTimerRef = useRef<number | null>(null);
  const [activeChannel, setActiveChannel] = useState<'dsp' | 'direct' | 'youtube' | 'native'>('dsp');
  const activeChannelRef = useRef<'dsp' | 'direct' | 'youtube' | 'native'>('dsp');
  const setActiveChannelBoth = useCallback((channel: 'dsp' | 'direct' | 'youtube' | 'native') => {
    activeChannelRef.current = channel;
    setActiveChannel(channel);
  }, []);
  const nativeEngineRef = useRef<NativeAndroidPlayerEngine | null>(null);
  const nativeEndedHandledRef = useRef<boolean>(false);
  const nativeRadioFetchingRef = useRef<boolean>(false);

  const currentObjectUrlRef = useRef<string | null>(null);
  const currentArtworkUrlRef = useRef<string | null>(null);
  const activeTrackRef = useRef<Track | null>(null);
  const activeOriginRef = useRef<PlaybackOrigin>(null);
  const activeStreamUrlForCacheRef = useRef<string | null>(null);
  const cachedAudioForTrackRef = useRef<string | null>(null);
  const pausedOnlineSrcRef = useRef<{ url: string; time: number } | null>(null);
  const pausePurgeTimerRef = useRef<number | null>(null);
  const autoResumeTimerRef = useRef<number | null>(null);
  const resolveAbortRef = useRef<AbortController | null>(null);
  const triedVideoIdsRef = useRef<string[]>([]);
  const lastTimingSyncRef = useRef<number>(0);
  const lastReactTimeSyncRef = useRef<number>(0);
  const lastSessionSaveRef = useRef<number>(0);
  const resolvedDurationRef = useRef<number>(0);
  const userPausedRef = useRef<boolean>(false);
  const playRequestIdRef = useRef<number>(0);
  const endedHandledForReqIdRef = useRef<number>(-1);
  const serverDirectStreamMissCountRef = useRef<number>(0);
  const serverDirectStreamCooldownUntilRef = useRef<number>(0);
  const playAlternateFnRef = useRef<() => Promise<void>>(async () => {});

  const queueRef = useRef<Track[]>(queue);
  const queueIndexRef = useRef<number>(queueIndex);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const currentTimeRef = useRef<number>(currentTime);
  const durationRef = useRef<number>(duration);
  const shuffleRef = useRef<boolean>(shuffle);
  const repeatRef = useRef<RepeatMode>(repeat);

  // Isolate high-frequency playback time updates (4Hz-10Hz) in the external playbackClockStore
  // so seekbars & lyrics stay fluid while App.tsx / HomeView / MobileBottomNav avoid 4-10x/sec re-renders.
  const reportLiveTime = useCallback((sec: number, forceReactSync = false) => {
    const safeSec = Number.isFinite(sec) && sec >= 0 ? sec : 0;
    currentTimeRef.current = safeSec;
    publishPlaybackClock(safeSec, durationRef.current, activeTrackRef.current?.id ?? null);
    const now = Date.now();
    if (forceReactSync || now - lastReactTimeSyncRef.current >= 4000) {
      lastReactTimeSyncRef.current = now;
      setCurrentTime(safeSec);
    }
  }, []);
  const abLoopRef = useRef<ABLoopState>({ enabled: false, pointASec: null, pointBSec: null });
  const volumeRef = useRef<number>(volume);
  const extraDataSaverRef = useRef<boolean>(extraDataSaver);
  const onTrackStartedRef = useRef(onTrackStarted);
  const nextTrackFnRef = useRef<() => Promise<void>>(async () => {});
  const prevTrackFnRef = useRef<() => Promise<void>>(async () => {});
  const playPlaybackFnRef = useRef<() => Promise<void>>(async () => {});
  const pausePlaybackFnRef = useRef<() => void>(() => {});
  const togglePlayPauseFnRef = useRef<() => Promise<void>>(async () => {});
  const stopPlaybackFnRef = useRef<() => void>(() => {});
  const seekToFnRef = useRef<(seconds: number) => void>(() => {});
  const setPlaybackRateFnRef = useRef<(rate: number) => void>(() => {});

  queueRef.current = queue;
  queueIndexRef.current = queueIndex;
  isPlayingRef.current = isPlaying;
  currentTimeRef.current = currentTime;
  durationRef.current = duration;
  shuffleRef.current = shuffle;
  repeatRef.current = repeat;
  const abLoop = normalizeABLoop(abPointA, abPointB, duration);
  abLoopRef.current = abLoop;
  volumeRef.current = volume;
  extraDataSaverRef.current = extraDataSaver;
  onTrackStartedRef.current = onTrackStarted;

  const {
    loadingTimedOut,
    setLoadingTimedOut,
    loadingRemainingSec,
    clearWatchdog,
    startWatchdog,
  } = usePlaybackRecovery();

  const {
    sleepTimerMinutes,
    sleepRemainingSec,
    sleepMotionExtendEnabled,
    setSleepMotionExtendEnabled,
    sleepTimerModeRef,
    setSleepTimer,
    clearSleepTimerMode,
  } = useSleepTimer({
    volumeRef,
    dspAudioRef,
    directAudioRef,
    nativeEngineRef,
    ytPlayerRef,
    ytReadyRef,
    pausePlaybackFnRef,
  });

  const {
    audioCtxRef,
    analyserRef,
    eqEnabled,
    eqPreset,
    eqGains,
    eq10Gains,
    eqEnabledRef,
    eqGainsRef,
    dspPro,
    boostPercent,
    boostPercentRef,
    boostLimiterActive,
    boostUnsupportedReason,
    perTrackBoostPercent,
    smartLevelingEnabled,
    setSmartLevelingEnabled,
    nightComfortActive,
    setNightComfortActive,
    activeAudioDeviceLabel,
    activeAudioDeviceCategory,
    autoDeviceEqEnabled,
    setAutoDeviceEqEnabled,
    saveCurrentDeviceEqProfile,
    setParametricEnabled,
    updateParametricBand,
    resetParametricEq,
    toggleAbBypass,
    voiceDuckingActive,
    setVoiceAudioDucking,
    ensureWebAudioGraph,
    closeAudioContext,
    setEqEnabled,
    setEqBandGain,
    setEq10BandGain,
    applyEq10Gains,
    applyEqPreset,
    updateDspPro,
    applyDspFxPreset,
    audioVibePreset,
    applyAudioVibePreset,
    setBoostPercent,
    toggleSavePerTrackBoost,
    getAnalyserNode,
    getAudioCaptureStream,
  } = useAudioGraph({
    currentTrack,
    isPlaying,
    queue,
    queueIndex,
    boostRemember,
    youtubeVideoActive,
    dspAudioRef,
    directAudioRef,
    activeChannelRef,
    nativeEngineRef,
    extraDataSaverRef,
    audioQualityRef,
    setPlaybackRateRef: setPlaybackRateFnRef,
  });

  const getActiveHtmlAudio = useCallback((): HTMLAudioElement | null => {
    if (activeChannelRef.current === 'dsp') return dspAudioRef.current;
    if (activeChannelRef.current === 'direct') return directAudioRef.current;
    return null;
  }, []);

  const stopAndPurgeAudioElement = useCallback((el: HTMLAudioElement | null) => {
    if (!el) return;
    el.pause();
    el.removeAttribute('src');
    el.load();
  }, []);

  const clearYtAutoplayTimer = useCallback(() => {
    if (ytAutoplayTimerRef.current !== null) {
      window.clearTimeout(ytAutoplayTimerRef.current);
      ytAutoplayTimerRef.current = null;
    }
  }, []);

  const clearYtHostSync = useCallback(() => {
    if (ytHostSyncCleanupRef.current) {
      ytHostSyncCleanupRef.current();
      ytHostSyncCleanupRef.current = null;
    }
  }, []);

  const stopYouTubeEngine = useCallback(() => {
    clearYtAutoplayTimer();
    clearYtHostSync();
    setYoutubeVideoActive(false);
    setYoutubeAutoplayBlocked(false);
    if (ytContainerRef.current) {
      // Keep iframe mounted & rendered offscreen (never display:none) so Firefox never kills YT.Player postMessage/decoder!
      ytContainerRef.current.style.position = 'fixed';
      ytContainerRef.current.style.left = '-9999px';
      ytContainerRef.current.style.top = '0px';
      ytContainerRef.current.style.width = '200px';
      ytContainerRef.current.style.height = '200px';
      ytContainerRef.current.style.zIndex = '-1';
      ytContainerRef.current.style.opacity = '0';
      ytContainerRef.current.style.pointerEvents = 'none';
      ytContainerRef.current.style.display = 'block';
    }
    try {
      if (ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.pauseVideo();
      }
    } catch {
      // Ignore
    }
  }, [clearYtAutoplayTimer, clearYtHostSync]);

  const attachYouTubeHost = useCallback(
    (hostEl: HTMLDivElement | null) => {
      ytExternalHostRef.current = hostEl;
      clearYtHostSync();
      const container = ytContainerRef.current;
      if (!container || typeof window === 'undefined' || !document.body) return;

      const parkOffscreen = () => {
        container.style.position = 'fixed';
        container.style.left = '-9999px';
        container.style.top = '0px';
        container.style.width = '200px';
        container.style.height = '200px';
        container.style.bottom = '';
        container.style.right = '';
        container.style.zIndex = '-1';
        container.style.opacity = '0';
        container.style.borderRadius = '0';
        container.style.overflow = 'hidden';
        container.style.boxShadow = 'none';
        container.style.border = 'none';
        container.style.background = '#090909';
        container.style.pointerEvents = 'none';
        container.style.display = 'block';
      };

      // Handle cross-document PiP window explicitly; for same-document hosts NEVER reparent
      // the iframe container because reparenting an <iframe> reloads it and kills YT.Player!
      if (hostEl && hostEl.ownerDocument !== document) {
        container.style.position = 'relative';
        container.style.left = '';
        container.style.top = '';
        container.style.width = '100%';
        container.style.height = '100%';
        container.style.zIndex = '';
        container.style.borderRadius = 'inherit';
        container.style.overflow = 'hidden';
        container.style.display = 'block';
        container.style.pointerEvents = 'auto';
        if (container.parentElement !== hostEl) {
          hostEl.appendChild(container);
        }
        return;
      }

      if (container.parentElement !== document.body) {
        document.body.appendChild(container);
      }

      if (!hostEl) {
        parkOffscreen();
        return;
      }

      const resolveOverlayZIndex = (el: HTMLElement): string => {
        let cur: HTMLElement | null = el;
        let maxZ = 20;
        while (cur && cur !== document.body) {
          const z = parseInt(window.getComputedStyle(cur).zIndex || '', 10);
          if (Number.isFinite(z) && z > maxZ) maxZ = z;
          cur = cur.parentElement;
        }
        return String(Math.min(54, maxZ + 1));
      };

      const syncRect = () => {
        if (!hostEl.isConnected) {
          parkOffscreen();
          return;
        }
        const rect = hostEl.getBoundingClientRect();
        if (rect.width < 16 || rect.height < 16) {
          parkOffscreen();
          return;
        }
        const style = window.getComputedStyle(hostEl);
        container.style.position = 'fixed';
        container.style.left = `${Math.round(rect.left)}px`;
        container.style.top = `${Math.round(rect.top)}px`;
        container.style.width = `${Math.round(rect.width)}px`;
        container.style.height = `${Math.round(rect.height)}px`;
        container.style.bottom = '';
        container.style.right = '';
        container.style.zIndex = resolveOverlayZIndex(hostEl);
        container.style.opacity = '1';
        container.style.borderRadius = style.borderRadius || '0px';
        container.style.overflow = 'hidden';
        container.style.boxShadow = 'none';
        container.style.border = 'none';
        container.style.background = '#090909';
        container.style.pointerEvents = 'auto';
        container.style.display = 'block';
      };

      syncRect();

      let ro: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(syncRect);
        ro.observe(hostEl);
      }
      window.addEventListener('resize', syncRect, { passive: true });
      window.addEventListener('scroll', syncRect, { passive: true, capture: true });

      // Follow modal open/close transitions smoothly for ~450ms
      let rafId: number | null = null;
      const animEnd = performance.now() + 450;
      const tick = () => {
        syncRect();
        if (performance.now() < animEnd) {
          rafId = window.requestAnimationFrame(tick);
        }
      };
      rafId = window.requestAnimationFrame(tick);

      ytHostSyncCleanupRef.current = () => {
        ro?.disconnect();
        window.removeEventListener('resize', syncRect);
        window.removeEventListener('scroll', syncRect, true);
        if (rafId !== null) window.cancelAnimationFrame(rafId);
      };
    },
    [clearYtHostSync]
  );

  const scheduleYtAutoplayCheck = useCallback(
    (reqId: number, attempt = 0) => {
      clearYtAutoplayTimer();
      ytAutoplayTimerRef.current = window.setTimeout(() => {
        if (reqId !== playRequestIdRef.current || activeChannelRef.current !== 'youtube') return;
        if (userPausedRef.current) return;
        try {
          const state = ytPlayerRef.current?.getPlayerState();
          // 1 = PLAYING -> ensure loading & watchdog are cleared even if onStateChange raced
          if (state === 1) {
            clearWatchdog();
            try {
              ytPlayerRef.current?.unMute?.();
              ytPlayerRef.current?.setVolume(Math.round(volumeRef.current * 100));
            } catch {
              // Ignore
            }
            setIsLoading(false);
            setIsPlaying(true);
            setYoutubeAutoplayBlocked(false);
            setPlaybackStatusText('');
            setLoadingTimedOut(false);
            return;
          }
          // 3 = BUFFERING -> give YouTube one more check window instead of leaving spinner frozen
          if (state === 3 && attempt < 2) {
            scheduleYtAutoplayCheck(reqId, attempt + 1);
            return;
          }
          // -1 = UNSTARTED, 5 = CUED -> Browser/iframe blocked autoplay (treat as normal state!)
          if (state === -1 || state === 5 || state === undefined) {
            if (attempt === 0) {
              try {
                ytPlayerRef.current?.playVideo();
              } catch {
                // Ignore
              }
              scheduleYtAutoplayCheck(reqId, 1);
              return;
            }
            clearWatchdog();
            setIsLoading(false);
            setIsPlaying(false);
            setYoutubeAutoplayBlocked(true);
            setPlaybackStatusText('Autoplay dibatasi — ketuk/klik pemutar untuk mulai');
          }
        } catch {
          clearWatchdog();
          setIsLoading(false);
          setYoutubeAutoplayBlocked(true);
        }
      }, attempt === 0 ? 1800 : 2200);
    },
    [clearWatchdog, clearYtAutoplayTimer]
  );

  const ensureYouTubePlayer = useCallback(
    async (
      videoId: string,
      reqId: number,
      ytApiTimeoutMs = 10_000,
      ytInitTimeoutMs = 12_000,
      startSeconds = 0
    ): Promise<YTPlayerInstance> => {
      await loadYouTubeIframeApi(ytApiTimeoutMs);
      if (reqId !== playRequestIdRef.current) {
        throw new Error('Permintaan dibatalkan.');
      }

      setYoutubeVideoActive(true);
      setYoutubeAutoplayBlocked(false);

      if (ytContainerRef.current) {
        ytContainerRef.current.style.display = 'block';
      }

      const applyIframeAllowAttr = (playerInst?: YTPlayerInstance | null) => {
        try {
          const iframe =
            playerInst?.getIframe?.() ||
            (ytContainerRef.current?.querySelector('iframe') as HTMLIFrameElement | null);
          if (iframe) {
            iframe.setAttribute(
              'allow',
              'autoplay; encrypted-media; picture-in-picture; fullscreen'
            );
            iframe.setAttribute('playsinline', '1');
          }
        } catch {
          // Ignore
        }
      };

      if (ytPlayerRef.current && ytReadyRef.current) {
        attachYouTubeHost(ytExternalHostRef.current);
        applyIframeAllowAttr(ytPlayerRef.current);
        try {
          // Universal autoplay flow: mute -> loadVideoById -> playVideo -> unMute immediately on PLAYING
          ytPlayerRef.current.mute?.();
        } catch {
          // Ignore
        }
        ytPlayerRef.current.loadVideoById({
          videoId,
          ...(startSeconds > 0 ? { startSeconds: Math.floor(startSeconds) } : {}),
          suggestedQuality: 'small',
        });
        if (ytPlayerRef.current.setPlaybackRate) {
          try {
            ytPlayerRef.current.setPlaybackRate(playbackRateRef.current);
          } catch {
            // Ignore
          }
        }
        try {
          ytPlayerRef.current.playVideo();
        } catch {
          // Handled by autoplay check
        }
        scheduleYtAutoplayCheck(reqId);
        return ytPlayerRef.current;
      }

      // Clean up any stale unready YT player before creating a fresh instance
      if (ytPlayerRef.current && !ytReadyRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // Ignore
        }
        ytPlayerRef.current = null;
      }

      if (!ytContainerRef.current) {
        const wrapper = document.createElement('div');
        wrapper.setAttribute('data-takt-yt-video', 'true');
        const mount = document.createElement('div');
        mount.style.width = '100%';
        mount.style.height = '100%';
        wrapper.appendChild(mount);
        ytContainerRef.current = wrapper;
        if (document.body) {
          document.body.appendChild(wrapper);
        }
      } else if (!ytContainerRef.current.firstElementChild) {
        const mount = document.createElement('div');
        mount.style.width = '100%';
        mount.style.height = '100%';
        ytContainerRef.current.appendChild(mount);
      }

      attachYouTubeHost(ytExternalHostRef.current);

      const mountEl = ytContainerRef.current.firstElementChild as HTMLElement;
      const inPreview = isInIframePreview();

      const createPromise = new Promise<YTPlayerInstance>((resolve, reject) => {
        if (!window.YT?.Player) {
          reject(new Error('YouTube Player API belum siap.'));
          return;
        }

        const playerVars: Record<string, string | number> = {
          autoplay: 1,
          mute: 1,
          controls: 1,
          disablekb: 0,
          fs: 0,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          ...(startSeconds > 0 ? { start: Math.floor(startSeconds) } : {}),
        };
        // Omit origin inside cross-origin iframe previews to avoid postMessage mismatch!
        if (!inPreview && typeof window !== 'undefined' && window.location.origin) {
          playerVars.origin = window.location.origin;
        }

        const player = new window.YT.Player(mountEl, {
          width: '100%',
          height: '100%',
          host: 'https://www.youtube-nocookie.com',
          videoId,
          playerVars,
          events: {
            onReady: (e) => {
              ytPlayerRef.current = e.target;
              ytReadyRef.current = true;
              applyIframeAllowAttr(e.target);
              if (e.target.setPlaybackRate) {
                try {
                  e.target.setPlaybackRate(playbackRateRef.current);
                } catch {
                  // Ignore
                }
              }
              // Universal autoplay: mute() -> playVideo() -> unMute on PLAYING
              try {
                e.target.mute?.();
              } catch {
                // Ignore
              }
              e.target.playVideo();
              scheduleYtAutoplayCheck(reqId);
              resolve(e.target);
            },
            onStateChange: (e) => {
              if (activeChannelRef.current !== 'youtube') return;
              const PS = window.YT?.PlayerState;
              if (!PS) return;
              if (e.data === PS.PLAYING) {
                clearWatchdog();
                clearYtAutoplayTimer();
                // Restore sound immediately once PLAYING begins
                try {
                  e.target.unMute?.();
                  e.target.setVolume(Math.round(volumeRef.current * 100));
                } catch {
                  // Ignore
                }
                setYoutubeAutoplayBlocked(false);
                setPlaybackStatusText('');
                setLoadingTimedOut(false);
                setIsPlaying(true);
                setIsLoading(false);
                setError(null);
                const rawDur = e.target.getDuration();
                const pos = e.target.getCurrentTime();
                const bestDur = getBestDuration(activeTrackRef.current, {
                  youtubeDuration: rawDur,
                  resolvedDuration: resolvedDurationRef.current,
                });
                if (bestDur > 0) setDuration(bestDur);
                if (activeTrackRef.current) {
                  setMediaSessionMetadata(activeTrackRef.current, currentArtworkUrlRef.current);
                }
                setMediaSessionPlaybackState('playing');
                lastTimingSyncRef.current = Date.now();
                updateMediaSessionPositionState(
                  Number.isFinite(pos) ? pos : currentTimeRef.current,
                  bestDur,
                  playbackRateRef.current
                );
              } else if (e.data === PS.PAUSED) {
                if (!userPausedRef.current) {
                  setIsPlaying(true);
                  if (autoResumeTimerRef.current !== null) {
                    window.clearTimeout(autoResumeTimerRef.current);
                  }
                  autoResumeTimerRef.current = window.setTimeout(() => {
                    autoResumeTimerRef.current = null;
                    if (
                      activeChannelRef.current === 'youtube' &&
                      !userPausedRef.current &&
                      ytPlayerRef.current &&
                      ytReadyRef.current
                    ) {
                      try {
                        ytPlayerRef.current.playVideo();
                      } catch {
                        // Ignore
                      }
                    }
                  }, 120);
                  return;
                }
                setIsPlaying(false);
                setMediaSessionPlaybackState('paused');
                const rawDur = e.target.getDuration();
                const pos = e.target.getCurrentTime();
                const bestDur = getBestDuration(activeTrackRef.current, {
                  youtubeDuration: rawDur,
                  resolvedDuration: resolvedDurationRef.current,
                });
                updateMediaSessionPositionState(
                  Number.isFinite(pos) ? pos : currentTimeRef.current,
                  bestDur,
                  playbackRateRef.current
                );
              } else if (e.data === PS.BUFFERING) {
                setIsLoading(true);
              } else if (e.data === PS.ENDED) {
                if (endedHandledForReqIdRef.current !== playRequestIdRef.current) {
                  endedHandledForReqIdRef.current = playRequestIdRef.current;
                  nextTrackFnRef.current();
                }
              }
            },
            onError: (ev) => {
              if (activeChannelRef.current !== 'youtube') return;
              clearYtAutoplayTimer();
              const code = ev?.data;
              // Policy/embed errors (2, 5, 100, 101, 150, 153): auto-try alternate version up to 2 times!
              if (triedVideoIdsRef.current.length < 3 && activeTrackRef.current) {
                setPlaybackStatusText(`Embed terbatas (kode ${code}) · Mencari versi lain...`);
                void playAlternateFnRef.current();
                return;
              }
              clearWatchdog();
              setIsLoading(false);
              setIsPlaying(false);
              setYoutubeAutoplayBlocked(false);
              setPlaybackStatusText('');
              setMediaSessionPlaybackState('paused');
              setError(
                'Video ini membatasi pemutaran embed. Ketuk "Putar versi lain" untuk mencari sumber alternatif.'
              );
            },
          },
        });

        applyIframeAllowAttr(player);
        ytPlayerRef.current = player;
      });

      return withTimeout(createPromise, Math.max(8000, ytInitTimeoutMs), 'youtube-player-init');
    },
    [attachYouTubeHost, clearWatchdog, clearYtAutoplayTimer, scheduleYtAutoplayCheck]
  );

  const triggerManualYouTubePlay = useCallback(() => {
    userPausedRef.current = false;
    setYoutubeAutoplayBlocked(false);
    setPlaybackStatusText('');
    setError(null);
    if (ytPlayerRef.current && ytReadyRef.current) {
      try {
        ytPlayerRef.current.unMute?.();
        ytPlayerRef.current.setVolume(Math.round(volumeRef.current * 100));
        ytPlayerRef.current.playVideo();
        setIsPlaying(true);
      } catch {
        setError('Gagal memulai YouTube Mode Video. Coba putar versi lain.');
      }
    }
  }, []);

  const cleanupObjectUrls = useCallback(() => {
    if (currentObjectUrlRef.current) {
      URL.revokeObjectURL(currentObjectUrlRef.current);
      currentObjectUrlRef.current = null;
    }
    if (currentArtworkUrlRef.current) {
      URL.revokeObjectURL(currentArtworkUrlRef.current);
      currentArtworkUrlRef.current = null;
    }
  }, []);

  const clearPausePurgeTimer = useCallback(() => {
    if (pausePurgeTimerRef.current !== null) {
      window.clearTimeout(pausePurgeTimerRef.current);
      pausePurgeTimerRef.current = null;
    }
  }, []);

  const clearAutoResumeTimer = useCallback(() => {
    if (autoResumeTimerRef.current !== null) {
      window.clearTimeout(autoResumeTimerRef.current);
      autoResumeTimerRef.current = null;
    }
  }, []);

  const readLiveTiming = useCallback((): { position: number; duration: number } => {
    let audioDuration: number | null = null;
    let youtubeDuration: number | null = null;
    let position = currentTimeRef.current;

    if (activeChannelRef.current === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
      try {
        const pos = ytPlayerRef.current.getCurrentTime();
        const dur = ytPlayerRef.current.getDuration();
        if (Number.isFinite(pos) && pos >= 0) position = pos;
        youtubeDuration = dur;
      } catch {
        // Fallback to refs
      }
    } else {
      const audio = getActiveHtmlAudio();
      if (audio && audio.src) {
        if (Number.isFinite(audio.currentTime) && audio.currentTime >= 0) {
          position = audio.currentTime;
        }
        audioDuration = audio.duration;
      }
    }

    const bestDur = getBestDuration(activeTrackRef.current, {
      audioDuration,
      youtubeDuration,
      resolvedDuration: resolvedDurationRef.current,
    });

    return {
      position,
      duration: bestDur > 0 ? bestDur : durationRef.current,
    };
  }, [getActiveHtmlAudio]);

  const destroyWebEngine = useCallback(() => {
    clearPausePurgeTimer();
    clearAutoResumeTimer();
    pausedOnlineSrcRef.current = null;
    stopAndPurgeAudioElement(dspAudioRef.current);
    stopAndPurgeAudioElement(directAudioRef.current);
    stopYouTubeEngine();

    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.destroy();
      } catch {
        // Ignore
      }
      ytPlayerRef.current = null;
      ytReadyRef.current = false;
    }

    if (ytContainerRef.current) {
      ytContainerRef.current.remove();
      ytContainerRef.current = null;
    }

    cleanupObjectUrls();
    closeAudioContext();

    if (activeChannelRef.current !== 'native') {
      clearMediaSession();
    }
  }, [
    cleanupObjectUrls,
    clearAutoResumeTimer,
    clearPausePurgeTimer,
    closeAudioContext,
    stopAndPurgeAudioElement,
    stopYouTubeEngine,
  ]);

  const toNativeQueueItem = useCallback(
    (t: Track, quality: 'low' | 'normal' | 'high', localFileUriOverride?: string | null): QueueItem => {
      const item: QueueItem = {
        id: t.id,
        title: t.title,
        artist: t.artist,
        durationSec: t.duration || undefined,
        quality,
      };
      const art = t.artworkHdUrl || t.artworkUrl;
      if (art) item.artworkUrl = art;
      if (t.videoId) item.videoId = t.videoId;
      if (t.streamUrl && !isTrackPreviewOnly(t) && /^https?:\/\//i.test(t.streamUrl)) {
        item.streamUrl = t.streamUrl;
      }
      const localUri = localFileUriOverride || nativeFileUriCacheRef.current.get(t.id);
      if (localUri && /^(file|content):\/\//i.test(localUri)) {
        item.localFileUri = localUri;
      }
      return item;
    },
    []
  );

  const reconcileWithNative = useCallback(async () => {
    const engine = nativeEngineRef.current;
    if (!engine || activeChannelRef.current !== 'native') return;
    try {
      const state = await engine.getQueueState();
      if (!state) return;

      const jsIds = queueRef.current.map((t) => t.id);
      const jsCurrentId = activeTrackRef.current?.id || null;
      const parity = checkQueueParity(jsIds, state.ids, jsCurrentId, state.currentMediaId);
      setQueueParityInSync(parity.inSync);
      setConsecutiveNativeFailures(state.consecutiveFailures || 0);

      if (!parity.inSync) {
        diagLog(
          'queue',
          'warn',
          'QUEUE_DESYNC',
          JSON.stringify({
            missingInNative: parity.missingInNative,
            extraInNative: parity.extraInNative,
            orderMismatch: parity.orderMismatch,
            currentMismatch: parity.currentMismatch,
          })
        );
      }

      // Reconcile JS queue from native authoritative order & radio additions
      if (state.items.length > 0 && (!parity.inSync || parity.extraInNative.length > 0)) {
        const knownById = new Map(queueRef.current.map((t) => [t.id, t]));
        const reconciled: Track[] = state.items.map((ni) => {
          const existing = knownById.get(ni.id);
          if (existing) return existing;
          return {
            id: ni.id,
            title: ni.title,
            artist: ni.artist,
            artworkUrl: ni.artworkUrl || '',
            videoId: ni.videoId || undefined,
            streamUrl: ni.streamUrl || undefined,
            duration: ni.durationSec || 0,
            source: ni.localFileUri ? 'offline' : 'youtube',
          } as Track;
        });
        setQueue(reconciled);
        queueRef.current = reconciled;
        const resolvedCur = resolveTrackByMediaId(reconciled, state.currentMediaId);
        if (resolvedCur.track) {
          setQueueIndex(resolvedCur.index);
          setCurrentTrack(resolvedCur.track);
          activeTrackRef.current = resolvedCur.track;
        }
        setQueueParityInSync(true);
      }

      if (state.snapshot) {
        setIsPlaying(state.snapshot.status === 'playing');
        setIsLoading(state.snapshot.status === 'loading' || state.snapshot.status === 'buffering');
        setCurrentTime(Math.max(0, state.snapshot.positionMs / 1000));
        if (state.snapshot.durationMs && state.snapshot.durationMs > 0) {
          setDuration(state.snapshot.durationMs / 1000);
        }
      }
    } catch (err) {
      diagLog(
        'queue',
        'warn',
        'RECONCILE_FAILED',
        err instanceof Error ? err.message : String(err)
      );
    }
  }, []);

  const voiceAssistantTriggerRef = useRef<(() => void) | null>(null);
  const registerVoiceAssistantTrigger = useCallback((fn: (() => void) | null) => {
    voiceAssistantTriggerRef.current = fn;
  }, []);

  const { syncMediaSessionPosition, updateMediaSessionMetadata } = useMediaSessionSync({
    currentTrack,
    isPlaying,
    duration,
    activeTrackRef,
    activeChannelRef,
    resolvedDurationRef,
    durationRef,
    isPlayingRef,
    currentArtworkUrlRef,
    audioCtxRef,
    nativeEngineRef,
    ytPlayerRef,
    ytReadyRef,
    playPlaybackFnRef,
    pausePlaybackFnRef,
    stopPlaybackFnRef,
    prevTrackFnRef,
    nextTrackFnRef,
    seekToFnRef,
    getActiveHtmlAudio,
    readLiveTiming,
    reconcileWithNative,
    destroyWebEngine,
    setIsPlaying,
    setCurrentTime,
    setDuration,
    onVoiceAssistantTriggerRef: voiceAssistantTriggerRef,
  });

  const maybePrefillNativeRadio = useCallback(
    (seedTrack: Track, currentIdx: number) => {
      if (
        nativeRadioFetchingRef.current ||
        repeatRef.current !== 'off' ||
        !onQueueEndedRef.current
      ) {
        return;
      }
      const list = queueRef.current;
      const remaining = list.length - 1 - currentIdx;
      // Pure Playlist Rule on Android: NEVER inject Auto-Radio while Playlist tracks remain
      if (isPlaylistContextRef.current && remaining > 0) return;
      // Prefill immediately until at least 8 upcoming tracks exist in native queue
      if (remaining >= 8) return;

      nativeRadioFetchingRef.current = true;
      const quality =
        audioQualityRef.current === 'low' || audioQualityRef.current === 'high'
          ? audioQualityRef.current
          : 'normal';

      void withTimeout(onQueueEndedRef.current(seedTrack), 6500, 'native-auto-radio')
        .then((radioTracks) => {
          const latest = queueRef.current;
          const existingIds = new Set(latest.map((t) => t.id));
          const fresh = radioTracks.filter(
            (t) =>
              !existingIds.has(t.id) &&
              (Boolean(t.videoId) || (Boolean(t.streamUrl) && /^https?:\/\//i.test(t.streamUrl || '')))
          );
          if (fresh.length > 0) {
            const merged = [...latest, ...fresh];
            setQueue(merged);
            queueRef.current = merged;
            const nativeFresh = fresh.map((t) => toNativeQueueItem(t, quality));
            void nativeEngineRef.current?.addToEnd(nativeFresh);
          }
        })
        .catch((err) => {
          diagLog(
            'native-android',
            'warn',
            'RADIO_PREFILL_FAIL',
            err instanceof Error ? err.message : String(err)
          );
        })
        .finally(() => {
          nativeRadioFetchingRef.current = false;
        });
    },
    [toNativeQueueItem]
  );

  const ensureNativeEngine = useCallback((): NativeAndroidPlayerEngine => {
    if (nativeEngineRef.current) return nativeEngineRef.current;
    const engine = new NativeAndroidPlayerEngine();
    engine.on('snapshot', (snap) => {
      if (activeChannelRef.current !== 'native') return;
      setIsPlaying(snap.status === 'playing');
      setIsLoading(snap.status === 'loading' || snap.status === 'buffering');
      const nativePosSec = Math.max(0, snap.positionMs / 1000);
      if (
        snap.status === 'playing' &&
        shouldTriggerABLoop(nativePosSec, abLoopRef.current) &&
        abLoopRef.current.pointASec !== null
      ) {
        engine.seekTo(abLoopRef.current.pointASec * 1000);
        setCurrentTime(abLoopRef.current.pointASec);
      } else {
        setCurrentTime(nativePosSec);
      }
      if (snap.durationMs && snap.durationMs > 0) {
        setDuration(snap.durationMs / 1000);
      }
      if (snap.status === 'playing') {
        nativeEndedHandledRef.current = false;
        setConsecutiveNativeFailures(0);
        if (snap.mediaId) {
          setFailedTracks((prev) => {
            if (!prev[snap.mediaId!]) return prev;
            const copy = { ...prev };
            delete copy[snap.mediaId!];
            return copy;
          });
        }
        if (!notifPromptCheckedRef.current && !notifBannerDismissedRef.current) {
          notifPromptCheckedRef.current = true;
          void engine.hasNotificationPermission().then((granted) => {
            if (!granted && !notifBannerDismissedRef.current) {
              setNotificationPermissionBanner({ visible: true, permanentlyDenied: false });
            }
          });
        }
        if (!batteryPromptCheckedRef.current) {
          batteryPromptCheckedRef.current = true;
          const dismissed = isBatteryPromptDismissed();
          if (!dismissed) {
            void engine.isIgnoringBatteryOptimizations().then((ignoring) => {
              if (!ignoring) {
                setBatteryOptimizationBannerVisible(true);
              }
            });
          }
        }
      }
    });

    engine.on('trackChanged', (_idx, _item, mediaId) => {
      if (activeChannelRef.current !== 'native') return;
      nativeEndedHandledRef.current = false;
      const list = queueRef.current;
      const resolved = resolveTrackByMediaId(list, mediaId);
      if (resolved.track) {
        setQueueIndex(resolved.index);
        setCurrentTrack(resolved.track);
        activeTrackRef.current = resolved.track;
        const atPlaylistEnd = !isPlaylistContextRef.current || resolved.index >= list.length - 1;
        engine.setAutoRadio(Boolean(onQueueEndedRef.current) && atPlaylistEnd);
        maybePrefillNativeRadio(resolved.track, resolved.index);
      } else if (mediaId) {
        diagLog('queue', 'warn', 'QUEUE_DESYNC', `trackChanged mediaId=${mediaId} not in JS queue`);
        setQueueParityInSync(false);
        void reconcileWithNative();
      }
    });

    engine.on('itemFailed', (ev: ItemFailedEvent) => {
      if (activeChannelRef.current !== 'native') return;
      diagLog('native-android', 'warn', `ITEM_FAILED:${ev.kind}`, `${ev.mediaId}: ${ev.message}`);
      setFailedTracks((prev) => ({
        ...prev,
        [ev.mediaId]: { kind: ev.kind, message: ev.message },
      }));
      setConsecutiveNativeFailures((c) => c + 1);
    });

    engine.on('queueExtended', (ev) => {
      if (activeChannelRef.current !== 'native') return;
      if (!ev.addedItems || ev.addedItems.length === 0) return;
      setQueue((prev) => {
        const existingIds = new Set(prev.map((t) => t.id));
        const additions: Track[] = ev.addedItems!
          .filter((ni) => !existingIds.has(ni.id))
          .map(
            (ni) =>
              ({
                id: ni.id,
                title: ni.title,
                artist: ni.artist,
                artworkUrl: ni.artworkUrl || '',
                videoId: ni.videoId || undefined,
                streamUrl: ni.streamUrl || undefined,
                duration: ni.durationSec || 0,
                source: 'youtube',
              }) as Track
          );
        if (additions.length === 0) return prev;
        const next = [...prev, ...additions];
        queueRef.current = next;
        return next;
      });
    });

    engine.on('stateGuard', (ev: StateGuardEvent) => {
      setLastStateGuard(ev);
      diagLog('native-android', 'warn', 'STATE_GUARD', `${ev.from}->${ev.to} (${ev.reason})`);
    });

    engine.on('resumed', () => {
      void reconcileWithNative();
    });

    engine.on('permission', (ev) => {
      if (ev.kind === 'notifications') {
        if (ev.granted) {
          setNotificationPermissionBanner({ visible: false, permanentlyDenied: false });
        } else {
          setNotificationPermissionBanner({
            visible: true,
            permanentlyDenied: Boolean(ev.permanentlyDenied),
          });
        }
      }
    });

    engine.on('error', (err) => {
      if (activeChannelRef.current !== 'native') return;
      diagLog('native-android', 'error', err.code, err.message);
      setIsLoading(false);
      setIsPlaying(false);
      setError(err.message || 'Gagal memutar lagu di pemutar native.');
    });

    nativeEngineRef.current = engine;
    return engine;
  }, [maybePrefillNativeRadio, reconcileWithNative]);

  const loadAndPlayInternal = useCallback(
    async (track: Track, isAlternateAttempt = false, extraTimeoutSec = 0) => {
      const reqId = ++playRequestIdRef.current;
      endedHandledForReqIdRef.current = -1;
      userPausedRef.current = false;
      clearPausePurgeTimer();
      clearAutoResumeTimer();
      clearWatchdog();
      clearYtAutoplayTimer();
      if (resolveAbortRef.current) {
        resolveAbortRef.current.abort();
        resolveAbortRef.current = null;
      }

      const abortController = new AbortController();
      resolveAbortRef.current = abortController;

      if (!isAlternateAttempt) {
        triedVideoIdsRef.current = track.videoId ? [track.videoId] : [];
      } else if (track.videoId && !triedVideoIdsRef.current.includes(track.videoId)) {
        triedVideoIdsRef.current.push(track.videoId);
      }

      const timeoutBudget = computeAdaptiveTimeouts(loadTimeoutSecRef.current);
      const totalWatchdogMs =
        !timeoutBudget.unlimited && timeoutBudget.watchdogMs !== null
          ? timeoutBudget.watchdogMs + Math.max(0, extraTimeoutSec) * 1000
          : null;
      const totalWatchdogSec =
        totalWatchdogMs !== null ? Math.round(totalWatchdogMs / 1000) : null;

      pausedOnlineSrcRef.current = null;
      activeStreamUrlForCacheRef.current = null;
      cachedAudioForTrackRef.current = null;
      resolvedDurationRef.current = 0;
      setError(null);
      setLoadingTimedOut(false);
      setYoutubeAutoplayBlocked(false);
      setPlaybackStatusText(
        isAlternateAttempt
          ? 'Mencoba versi alternatif...'
          : isNativeAndroidPlayerAvailable()
            ? ''
            : 'Menyiapkan audio...'
      );
      setIsPlaying(false);
      setIsLoading(true);
      setIsPreviewFallback(false);
      setCurrentTrack(track);
      activeTrackRef.current = track;
      const initialDuration = getBestDuration(track);
      durationRef.current = initialDuration;
      resetPlaybackClock(track.id, initialDuration);
      reportLiveTime(0, true);
      setDuration(initialDuration);
      setAmbientColor(track.dominantColor || getTrackFallbackColor(track.id));
      setLyrics(null);
      setLyricsLoading(true);

      onTrackStartedRef.current?.(track);

      // Configurable adaptive watchdog with smooth countdown (managed by usePlaybackRecovery)
      startWatchdog({
        reqId,
        totalWatchdogMs,
        totalWatchdogSec,
        playRequestIdRef,
        onTimeout: (sec) => {
          abortController.abort();
          setIsLoading(false);
          setIsPlaying(false);
          setLoadingTimedOut(true);
          setPlaybackStatusText('');
          setMediaSessionPlaybackState('paused');
          setError(
            `Waktu tunggu habis (${sec} dtk). Sumber audio sedang lambat — coba lagi, tambah waktu, atau putar versi lain.`
          );
        },
      });

      // Immediately stop & release previous streams across all channels
      stopAndPurgeAudioElement(dspAudioRef.current);
      stopAndPurgeAudioElement(directAudioRef.current);
      stopYouTubeEngine();
      cleanupObjectUrls();

      // Load lyrics asynchronously (IndexedDB offline-first -> LRCLIB)
      fetchTrackLyrics(track)
        .then((lrc) => {
          if (reqId === playRequestIdRef.current) {
            setLyrics(lrc);
            setLyricsLoading(false);
          }
        })
        .catch(() => {
          if (reqId === playRequestIdRef.current) setLyricsLoading(false);
        });

      const applyPlaybackRateWithPitch = (el: HTMLAudioElement) => {
        el.playbackRate = playbackRateRef.current;
        try {
          (el as HTMLAudioElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean }).preservesPitch = true;
          (el as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;
        } catch {
          // Ignore
        }
      };

      const playHtmlAudio = async (
        el: HTMLAudioElement,
        channel: 'dsp' | 'direct',
        url: string,
        durationFallback: number
      ): Promise<boolean> => {
        if (reqId !== playRequestIdRef.current) return false;
        if (channel === 'dsp') ensureWebAudioGraph();
        setActiveChannelBoth(channel);
        setDspMode(channel === 'dsp' ? 'live' : 'direct');
        el.volume =
          crossfadeSecRef.current > 0 ? Math.max(0.18, volumeRef.current * 0.35) : volumeRef.current;
        applyPlaybackRateWithPitch(el);
        el.src = url;
        try {
          await withTimeout(el.play(), timeoutBudget.htmlPlayMs, `${channel}-play`);
          if (reqId !== playRequestIdRef.current) return false;
          clearWatchdog();
          setLoadingTimedOut(false);
          setPlaybackStatusText('');
          setIsPlaying(true);
          setIsLoading(false);
          setMediaSessionPlaybackState('playing');
          syncMediaSessionPosition(0, el.duration || durationFallback || track.duration || 0);
          return true;
        } catch {
          stopAndPurgeAudioElement(el);
          return false;
        }
      };

      try {
        // 1. LOCAL-FIRST INDEXEDDB RULE (0 KB quota even when online!)
        const offlineRecord = await getOfflineBlob(track.id);
        if (reqId !== playRequestIdRef.current) return;

        let localArtUrl: string | null = null;
        if (offlineRecord?.artworkBlob) {
          localArtUrl = URL.createObjectURL(offlineRecord.artworkBlob);
          currentArtworkUrlRef.current = localArtUrl;
        }

        if (!extraDataSaverRef.current) {
          extractDominantColor(localArtUrl || track.artworkUrl, track.id).then((rgb) => {
            if (reqId === playRequestIdRef.current) setAmbientColor(rgb);
          });
        }

        const androidNativeAvailable = isNativeAndroidPlayerAvailable();
        const sourceKind = offlineRecord
          ? 'offline'
          : track.source === 'studio'
            ? 'studio'
            : 'online';
        const targetEngine = resolveTargetEngine({
          isAndroidNativeAvailable: androidNativeAvailable,
          sourceKind,
        });

        // Only update Web MediaSession when using Web engine; Media3 owns Android lock-screen metadata
        if (targetEngine === 'web') {
          updateMediaSessionMetadata(track, localArtUrl);
          setMediaSessionPlaybackState('playing');
          updateMediaSessionPositionState(0, initialDuration, playbackRateRef.current);
        }

        // SINGLE-ENGINE ANDROID PATH (Invariant I2): online, offline, studio, and cache all play via ExoPlayer
        if (targetEngine === 'native-android') {
          try {
            const engine = ensureNativeEngine();
            const nativeQuality =
              audioQualityRef.current === 'low' || audioQualityRef.current === 'high'
                ? audioQualityRef.current
                : 'normal';

            let resolvedLocalFileUri: string | null = null;
            let origin: PlaybackOrigin = 'stream';
            let badge = 'Native · NewPipe';

            if (offlineRecord) {
              origin = 'offline';
              badge = 'Native · Offline';
              const existingFile = await engine.getOfflineFileUri(track.id, 'audio');
              if (existingFile?.exists && existingFile.uri) {
                resolvedLocalFileUri = existingFile.uri;
                dataTracker.addSavedByLocalBytes(existingFile.sizeBytes || offlineRecord.audioBlob.size);
              } else if (offlineRecord.audioBlob.size > 0) {
                dataTracker.addSavedByLocalBytes(offlineRecord.audioBlob.size);
                const saved = await engine.saveAudioFile(track.id, offlineRecord.audioBlob, 'offline', 'audio');
                if (saved && saved.sizeBytes === offlineRecord.audioBlob.size) {
                  resolvedLocalFileUri = saved.uri;
                } else {
                  throw new Error('Gagal memverifikasi berkas offline native.');
                }
              }
              if (resolvedLocalFileUri) {
                nativeFileUriCacheRef.current.set(track.id, resolvedLocalFileUri);
              }
            } else if (track.source === 'studio') {
              origin = 'studio';
              badge = 'Native · Studio';
              const cachedStudioUri = nativeFileUriCacheRef.current.get(track.id);
              if (cachedStudioUri) {
                resolvedLocalFileUri = cachedStudioUri;
              } else {
                const wavBlob = synthesizeStudioTrackBlob(track.id);
                if (reqId !== playRequestIdRef.current) return;
                const saved = await engine.saveAudioFile(track.id, wavBlob, 'studio', 'wav');
                if (!saved?.uri) {
                  throw new Error('Gagal menyiapkan berkas studio native.');
                }
                resolvedLocalFileUri = saved.uri;
                nativeFileUriCacheRef.current.set(track.id, resolvedLocalFileUri);
              }
            }

            if (reqId !== playRequestIdRef.current) return;

            const qList = queueRef.current.length > 0 ? queueRef.current : [track];
            const startIdx = Math.max(0, qList.findIndex((t) => t.id === track.id));
            const queueItems: QueueItem[] = qList.map((t) =>
              toNativeQueueItem(t, nativeQuality, t.id === track.id ? resolvedLocalFileUri : null)
            );

            nativeEndedHandledRef.current = false;
            setActiveChannelBoth('native');
            setActiveEngineKind('native-android');
            setPlaybackOrigin(origin);
            activeOriginRef.current = origin;
            setProviderLabel(badge);
            setPlaybackStatusText('');

            const loadRes = await engine.load(queueItems, startIdx, 0, track.id);
            if (reqId !== playRequestIdRef.current) return;
            if (loadRes && Array.isArray(loadRes.rejected) && loadRes.rejected.length > 0) {
              setFailedTracks((prev) => {
                const next = { ...prev };
                for (const rej of loadRes.rejected) {
                  next[rej.mediaId] = { kind: rej.reason, message: 'Sumber audio tidak tersedia' };
                }
                return next;
              });
            }

            engine.setRepeat(repeatRef.current);
            engine.setShuffle(shuffleRef.current);
            engine.setVolume(volumeRef.current);
            engine.setRate(playbackRateRef.current);
            const allowNativeRadioNow =
              Boolean(onQueueEndedRef.current) &&
              (!isPlaylistContextRef.current || startIdx >= qList.length - 1);
            engine.setAutoRadio(allowNativeRadioNow);
            engine.applyEq(eqEnabledRef.current ? eqGainsRef.current : [0, 0, 0, 0, 0]);
            await engine.play();
            clearWatchdog();
            setLoadingTimedOut(false);
            setPlaybackStatusText('');
            setIsLoading(false);
            maybePrefillNativeRadio(track, startIdx);
            return;
          } catch (nativeErr) {
            diagLog(
              'native-android',
              'warn',
              'NATIVE_FALLBACK',
              nativeErr instanceof Error ? nativeErr.message : String(nativeErr)
            );
            // Explicitly stop & release native engine before any Web fallback (Invariant I2)
            await nativeEngineRef.current?.pauseAndRelease().catch((e) => {
              diagLog('native-android', 'warn', 'NATIVE_RELEASE_FAIL', String(e));
            });
            setActiveChannelBoth('dsp');
            setActiveEngineKind('web');
          }
        }

        // Before entering Web playback, ensure native Android engine is paused so two engines never overlap
        if (activeChannelRef.current === 'native' && nativeEngineRef.current) {
          await nativeEngineRef.current.pauseAndRelease().catch((e) => {
            diagLog('native-android', 'warn', 'NATIVE_PAUSE_ON_SWITCH_FAIL', String(e));
          });
          setActiveChannelBoth('dsp');
          setActiveEngineKind('web');
        }

        if (offlineRecord) {
          const mediaUrl = URL.createObjectURL(offlineRecord.audioBlob);
          currentObjectUrlRef.current = mediaUrl;
          setPlaybackOrigin('offline');
          activeOriginRef.current = 'offline';
          setProviderLabel('Web · Memori Lokal');
          dataTracker.addSavedByLocalBytes(offlineRecord.audioBlob.size);

          const dspEl = dspAudioRef.current;
          if (!dspEl) return;
          const ok = await playHtmlAudio(dspEl, 'dsp', mediaUrl, track.duration);
          if (ok) return;
        }

        // 1b. Smart Cache Storage hit (Web only — disabled on Android where Media3 SimpleCache handles caching)
        if (shouldUseWebSmartCache(androidNativeAvailable)) {
          const cachedBlobUrl = await getCachedAudioBlobUrl(track.id);
          if (reqId !== playRequestIdRef.current) {
            if (cachedBlobUrl) URL.revokeObjectURL(cachedBlobUrl);
            return;
          }
          if (cachedBlobUrl && dspAudioRef.current) {
            currentObjectUrlRef.current = cachedBlobUrl;
            setPlaybackOrigin('offline');
            activeOriginRef.current = 'offline';
            setProviderLabel('Web · Cache Cepat');
            const ok = await playHtmlAudio(dspAudioRef.current, 'dsp', cachedBlobUrl, track.duration);
            if (ok) return;
          }
        }

        // 2. Built-in TAKT Studio Track (Web path)
        if (track.source === 'studio') {
          const wavBlob = synthesizeStudioTrackBlob(track.id);
          if (reqId !== playRequestIdRef.current) return;
          const mediaUrl = URL.createObjectURL(wavBlob);
          currentObjectUrlRef.current = mediaUrl;
          setPlaybackOrigin('studio');
          activeOriginRef.current = 'studio';
          setProviderLabel('Web · ReFourX Studio');

          const dspEl = dspAudioRef.current;
          if (!dspEl) return;
          const ok = await playHtmlAudio(dspEl, 'dsp', mediaUrl, track.duration);
          if (ok) return;
        }

        // 3. Stable Web Playback Pipeline (Zero Engine Bouncing):
        //    1) Offline IndexedDB / Cache (handled above)
        //    2) Single 6-second server call to /api/resolve-full-stream (no dead Piped/Invidious mirror loops)
        //    3) Permanent lock to official YouTube IFrame (ytPlayerRef) until track ends
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          clearWatchdog();
          setIsLoading(false);
          setIsPlaying(false);
          setPlaybackStatusText('');
          setMediaSessionPlaybackState('paused');
          setError('Mode offline aktif. Putar lagu yang sudah disimpan di Offline Deck.');
          return;
        }

        const alreadyLockedToYouTube = youtubeLockedTrackIdRef.current === track.id;
        const trackIsPreviewOnly = isTrackPreviewOnly(track);
        const effectiveQuality = resolveEffectiveQuality(audioQualityRef.current);
        const serverDirectInCooldown =
          Boolean(track.videoId) && Date.now() < serverDirectStreamCooldownUntilRef.current;
        let serverPlayableUrl: string | null = null;
        let serverResolvedDuration = track.duration;
        let serverProviderLabel = 'ReFourX Server';
        let resolvedFullVideoId: string | undefined = track.videoId;
        const previewFallbackUrl =
          trackIsPreviewOnly && track.streamUrl && /^https?:\/\//i.test(track.streamUrl)
            ? track.streamUrl
            : null;

        // 2b. Fast synchronous in-memory LRU hit (< 1ms) for recently resolved / prefetched full tracks
        const fastMemHit = getFastMemoryResolvedStream(track.id, effectiveQuality);
        if (fastMemHit && !fastMemHit.isPreviewOnly) {
          if (fastMemHit.engine === 'html-audio' && (fastMemHit.playableUrl || fastMemHit.directBrowserUrl)) {
            const rawUrl = fastMemHit.playableUrl || fastMemHit.directBrowserUrl!;
            serverPlayableUrl = rawUrl.startsWith('/api/') ? apiUrl(rawUrl) : rawUrl;
            serverResolvedDuration = fastMemHit.resolvedDuration || track.duration;
            serverProviderLabel = fastMemHit.providerLabel || 'Full Audio (Cache)';
          } else if (fastMemHit.engine === 'youtube-iframe' && fastMemHit.videoId) {
            resolvedFullVideoId = fastMemHit.videoId;
          }
        }

        if (!serverPlayableUrl && !alreadyLockedToYouTube && !serverDirectInCooldown) {
          // Only use track.streamUrl directly for TRUE full-length streams (Audius/Jamendo/Archive/Radio),
          // NEVER for 29-30s Deezer/iTunes preview stubs from Artist Profile!
          if (
            track.streamUrl &&
            track.source !== 'youtube' &&
            !trackIsPreviewOnly &&
            /^https?:\/\//i.test(track.streamUrl)
          ) {
            serverPlayableUrl = track.streamUrl;
            serverProviderLabel = track.providerId || 'Full Audio';
          } else if (resolvedFullVideoId) {
            setPlaybackStatusText('Menghubungkan stream penuh...');
            const serverAbort = new AbortController();
            const onOuterAbort = () => serverAbort.abort();
            abortController.signal.addEventListener('abort', onOuterAbort, { once: true });
            const serverTimer = window.setTimeout(() => serverAbort.abort(), 3500);
            try {
              const params = new URLSearchParams({
                videoId: resolvedFullVideoId,
                quality: audioQualityRef.current === 'high' ? 'high' : audioQualityRef.current === 'low' ? 'low' : 'normal',
                title: track.title,
                artist: track.artist,
              });
              const res = await fetch(apiUrl(`/api/resolve-full-stream?${params.toString()}`), {
                signal: serverAbort.signal,
              });
              if (res.ok) {
                const json = (await res.json()) as {
                  mode?: string;
                  engine?: string;
                  playableUrl?: string | null;
                  streamUrl?: string | null;
                  directBrowserUrl?: string | null;
                  duration?: number;
                  providerLabel?: string;
                };
                const candidateUrl = json.playableUrl || json.streamUrl || json.directBrowserUrl || null;
                if (candidateUrl && json.engine !== 'youtube-iframe' && json.mode !== 'youtube-iframe') {
                  serverDirectStreamMissCountRef.current = 0;
                  serverPlayableUrl = candidateUrl.startsWith('/api/')
                    ? apiUrl(candidateUrl)
                    : candidateUrl;
                  if (typeof json.duration === 'number' && json.duration > 0) {
                    serverResolvedDuration = json.duration;
                  }
                  serverProviderLabel = json.providerLabel || 'Full Audio';
                  void setCachedResolvedStream(track.id, effectiveQuality, {
                    engine: 'html-audio',
                    playableUrl: serverPlayableUrl,
                    providerId: 'server-resolve',
                    providerLabel: serverProviderLabel,
                    resolvedDuration: serverResolvedDuration,
                  });
                } else {
                  serverDirectStreamMissCountRef.current += 1;
                  if (serverDirectStreamMissCountRef.current >= 2) {
                    serverDirectStreamCooldownUntilRef.current = Date.now() + 180_000;
                  }
                }
              } else {
                serverDirectStreamMissCountRef.current += 1;
                if (serverDirectStreamMissCountRef.current >= 2) {
                  serverDirectStreamCooldownUntilRef.current = Date.now() + 180_000;
                }
              }
            } catch {
              serverDirectStreamMissCountRef.current += 1;
              if (serverDirectStreamMissCountRef.current >= 2) {
                serverDirectStreamCooldownUntilRef.current = Date.now() + 180_000;
              }
              // Fast timeout or server unavailable -> lock cleanly to official YouTube IFrame below
            } finally {
              window.clearTimeout(serverTimer);
              abortController.signal.removeEventListener('abort', onOuterAbort);
            }
          } else {
            // Artist Profile / Deezer / iTunes / Spotify track without videoId ->
            // ALWAYS resolve full-length stream first via staggered parallel race!
            setPlaybackStatusText('Mencari audio penuh...');
            try {
              const resolved = await resolveFullPlayback(
                track,
                audioQualityRef.current,
                abortController.signal,
                { providerMs: 3200, raceMs: 5500 }
              );
              if (
                resolved.engine === 'html-audio' &&
                !resolved.isPreviewOnly &&
                (resolved.playableUrl || resolved.directBrowserUrl)
              ) {
                const rawUrl = resolved.playableUrl || resolved.directBrowserUrl!;
                serverPlayableUrl = rawUrl.startsWith('/api/') ? apiUrl(rawUrl) : rawUrl;
                serverResolvedDuration = resolved.resolvedDuration || track.duration;
                serverProviderLabel = resolved.providerLabel || 'Full Audio';
              } else if (resolved.engine === 'youtube-iframe' && resolved.videoId) {
                // Full-length YouTube stream resolved cleanly for Artist Profile track!
                resolvedFullVideoId = resolved.videoId;
                if (resolved.resolvedDuration && resolved.resolvedDuration > 0) {
                  serverResolvedDuration = resolved.resolvedDuration;
                }
              }
            } catch {
              // Continue to alternate candidates before ever falling back to 30s preview
            }
          }
        }

        if (reqId !== playRequestIdRef.current) return;

        setPlaybackOrigin('stream');
        activeOriginRef.current = 'stream';
        if (serverResolvedDuration && serverResolvedDuration > 0) {
          resolvedDurationRef.current = serverResolvedDuration;
          durationRef.current = serverResolvedDuration;
          setDuration(serverResolvedDuration);
          syncMediaSessionPosition(0, serverResolvedDuration);
        }

        // Attempt HTML5 Audio (DSP first, then direct non-CORS fallback) when full stream succeeded
        if (serverPlayableUrl) {
          setIsPreviewFallback(false);
          setProviderLabel(serverProviderLabel);
          activeStreamUrlForCacheRef.current = serverPlayableUrl;
          if (dspAudioRef.current) {
            setPlaybackStatusText(`Memutar via ${serverProviderLabel}...`);
            const okDsp = await playHtmlAudio(
              dspAudioRef.current,
              'dsp',
              serverPlayableUrl,
              serverResolvedDuration
            );
            if (okDsp) return;
          }
          if (reqId !== playRequestIdRef.current) return;
          if (directAudioRef.current) {
            const okDirect = await playHtmlAudio(
              directAudioRef.current,
              'direct',
              serverPlayableUrl,
              serverResolvedDuration
            );
            if (okDirect) return;
          }
          void invalidateCachedResolvedStream(track.id);
        }

        // Permanent Lock to Official YouTube IFrame (ytPlayerRef) for full-length playback
        const ytId = resolvedFullVideoId;
        if (ytId) {
          setIsPreviewFallback(false);
          youtubeLockedTrackIdRef.current = track.id;
          setActiveChannelBoth('youtube');
          setDspMode('direct');
          setProviderLabel('Full Audio · YouTube');
          setPlaybackStatusText('Memuat audio penuh...');
          await ensureYouTubePlayer(ytId, reqId, timeoutBudget.ytApiMs, timeoutBudget.ytInitMs);
          return;
        }

        // Case C: Auto-try alternate candidates (up to 8 candidates before giving up — R21)
        const diagSteps: TrackDiagnosticStep[] = [
          {
            candidateIndex: 0,
            candidateId: track.id,
            title: track.title,
            provider: track.providerId || track.source,
            status: 'fail',
            reason: 'Sumber utama tidak menghasilkan aliran audio penuh',
            durationMs: 0,
          },
        ];
        markTrackResolveFailed(track.id, 'PRIMARY_UNPLAYABLE');
        if (!triedVideoIdsRef.current.includes(track.id)) {
          triedVideoIdsRef.current.push(track.id);
        }
        if (track.videoId && !triedVideoIdsRef.current.includes(track.videoId)) {
          triedVideoIdsRef.current.push(track.videoId);
        }

        if (!isAlternateAttempt) {
          setPlaybackStatusText('Mencari sumber alternatif (hingga 8 kandidat)...');
          const alts = await findAlternateVersions(
            track,
            triedVideoIdsRef.current,
            abortController.signal
          );
          if (reqId !== playRequestIdRef.current) return;
          const boundedAlts = alts.slice(0, MAX_MULTI_CANDIDATE_ATTEMPTS - 1);
          for (let ai = 0; ai < boundedAlts.length; ai++) {
            const alt = boundedAlts[ai];
            if (reqId !== playRequestIdRef.current) return;
            if (
              triedVideoIdsRef.current.includes(alt.id) ||
              (alt.videoId && triedVideoIdsRef.current.includes(alt.videoId))
            ) {
              continue;
            }
            const altStart = Date.now();
            try {
              setPlaybackStatusText(`Mencoba kandidat ${ai + 2}/${boundedAlts.length + 1}...`);
              await loadAndPlayInternal(alt, true);
              return;
            } catch (altErr) {
              const reason = altErr instanceof Error ? altErr.message : 'CANDIDATE_FAILED';
              markTrackResolveFailed(alt.id, reason);
              triedVideoIdsRef.current.push(alt.id);
              if (alt.videoId) triedVideoIdsRef.current.push(alt.videoId);
              diagSteps.push({
                candidateIndex: ai + 1,
                candidateId: alt.id,
                title: alt.title,
                provider: alt.providerId || alt.source,
                status: 'fail',
                reason,
                durationMs: Date.now() - altStart,
              });
            }
          }
        }

        // Absolute last-resort fallback: ONLY play 30s catalog preview if ALL full-length sources failed!
        if (!isAlternateAttempt && previewFallbackUrl && reqId === playRequestIdRef.current) {
          setIsPreviewFallback(true);
          setProviderLabel('Preview 30s');
          setPlaybackStatusText('Memutar pratinjau 30 detik (audio penuh tidak tersedia)...');
          if (dspAudioRef.current) {
            const okPrev = await playHtmlAudio(dspAudioRef.current, 'dsp', previewFallbackUrl, 30);
            if (okPrev) return;
          }
          if (directAudioRef.current && reqId === playRequestIdRef.current) {
            const okPrevDirect = await playHtmlAudio(directAudioRef.current, 'direct', previewFallbackUrl, 30);
            if (okPrevDirect) return;
          }
        }

        setLastTrackDiagnostic({
          query: `${track.title} ${track.artist}`.trim(),
          primaryTrackId: track.id,
          createdAt: new Date().toISOString(),
          totalMs: 0,
          succeeded: false,
          winningCandidateId: null,
          winningProvider: null,
          steps: diagSteps,
        });

        throw new Error('Tidak dapat memulai audio penuh untuk trek ini. Ketuk "Detail" untuk diagnostik.');
      } catch (err) {
        if (reqId !== playRequestIdRef.current) return;
        clearWatchdog();
        userPausedRef.current = true;
        setIsLoading(false);
        setIsPlaying(false);
        setPlaybackStatusText('');
        setMediaSessionPlaybackState('paused');
        const message =
          err instanceof Error
            ? err.message
            : 'Audio tidak dapat diputar saat ini. Coba lagi atau putar versi lain.';
        markTrackResolveFailed(track.id, message);
        setLastTrackDiagnostic((prev) =>
          prev && prev.primaryTrackId === track.id
            ? prev
            : {
                query: `${track.title} ${track.artist}`.trim(),
                primaryTrackId: track.id,
                createdAt: new Date().toISOString(),
                totalMs: 0,
                succeeded: false,
                winningCandidateId: null,
                winningProvider: null,
                steps: [
                  {
                    candidateIndex: 0,
                    candidateId: track.id,
                    title: track.title,
                    provider: track.providerId || track.source,
                    status: 'fail',
                    reason: message,
                    durationMs: 0,
                  },
                ],
              }
        );
        setError(message);
      }
    },
    [
      clearAutoResumeTimer,
      clearPausePurgeTimer,
      clearWatchdog,
      clearYtAutoplayTimer,
      cleanupObjectUrls,
      ensureNativeEngine,
      ensureWebAudioGraph,
      ensureYouTubePlayer,
      maybePrefillNativeRadio,
      setActiveChannelBoth,
      stopAndPurgeAudioElement,
      stopYouTubeEngine,
      syncMediaSessionPosition,
      toNativeQueueItem,
      updateMediaSessionMetadata,
    ]
  );

  const {
    retryCurrentTrack,
    cancelPlaybackLoading,
    extendLoadingTimeout,
    playAlternateVersion,
    switchToBoostableSource,
    prebufferNextTrack,
  } = useStreamResolver({
    activeTrackRef,
    playRequestIdRef,
    userPausedRef,
    resolveAbortRef,
    triedVideoIdsRef,
    youtubeLockedTrackIdRef,
    loadTimeoutSecRef,
    queueIndexRef,
    clearWatchdog,
    clearYtAutoplayTimer,
    loadAndPlayInternal,
    setQueue,
    setIsLoading,
    setLoadingTimedOut,
    setPlaybackStatusText,
    setError,
  });

  const prebufferNextTrackRef = useRef(prebufferNextTrack);
  prebufferNextTrackRef.current = prebufferNextTrack;

  playAlternateFnRef.current = playAlternateVersion;

  const playTrack = useCallback(
    async (track: Track, contextList?: Track[]) => {
      const sameContext =
        !contextList ||
        (contextList.length === queueRef.current.length &&
          contextList.every((t, i) => t.id === queueRef.current[i]?.id));

      if (contextList && contextList.length > 1) {
        isPlaylistContextRef.current = true;
        setIsPlaylistContext(true);
        const idx = contextList.findIndex((t) => t.id === track.id);
        if (idx >= 0) {
          setQueue(contextList);
          queueRef.current = contextList;
          setQueueIndex(idx);
        } else {
          const nextQueue = [track, ...contextList];
          setQueue(nextQueue);
          queueRef.current = nextQueue;
          setQueueIndex(0);
        }
      } else {
        isPlaylistContextRef.current = false;
        setIsPlaylistContext(false);
        const nextQueue = [track];
        setQueue(nextQueue);
        queueRef.current = nextQueue;
        setQueueIndex(0);
      }

      // Fast path on native Android: if track is already in the loaded native queue, jump without rebuilding ExoPlayer playlist
      if (
        sameContext &&
        activeChannelRef.current === 'native' &&
        nativeEngineRef.current &&
        queueRef.current.some((t) => t.id === track.id)
      ) {
        try {
          await nativeEngineRef.current.jumpToMediaId(track.id);
          setCurrentTrack(track);
          activeTrackRef.current = track;
          setError(null);
          setPlaybackStatusText('');
          return;
        } catch {
          // Fall through to full loadAndPlayInternal if not yet in native timeline
        }
      }

      await loadAndPlayInternal(track);
    },
    [loadAndPlayInternal]
  );

  const nextTrack = useCallback(async () => {
    if (activeChannelRef.current === 'native' && nativeEngineRef.current) {
      nativeEngineRef.current.next();
      return;
    }

    const list = queueRef.current;
    if (list.length === 0) return;

    if (repeatRef.current === 'one' && activeTrackRef.current) {
      userPausedRef.current = false;
      clearAutoResumeTimer();
      if (activeChannelRef.current === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.seekTo(0, true);
        ytPlayerRef.current.playVideo();
        setIsPlaying(true);
        setMediaSessionPlaybackState('playing');
        syncMediaSessionPosition(0);
        return;
      }
      const audio = getActiveHtmlAudio();
      if (audio) {
        audio.currentTime = 0;
        await audio.play().catch(() => {});
        setIsPlaying(true);
        setMediaSessionPlaybackState('playing');
        syncMediaSessionPosition(0, audio.duration);
      }
      return;
    }

    let nextIdx: number;
    if (shuffleRef.current && list.length > 1) {
      const candidateIndices = list
        .map((t, i) => ({ t, i }))
        .filter(
          ({ t, i }) =>
            i !== queueIndexRef.current && !isTrackBlocked(t, { recordDuplicateHit: false })
        )
        .map(({ i }) => i);
      nextIdx =
        candidateIndices.length > 0
          ? candidateIndices[Math.floor(Math.random() * candidateIndices.length)]
          : -1;
    } else {
      nextIdx = resolveNextPlayableQueueIndex(list, queueIndexRef.current, {
        direction: 1,
        repeatAll: repeatRef.current === 'all',
      });
    }

    if (nextIdx < 0 || nextIdx >= list.length) {
      if (onQueueEndedRef.current && activeTrackRef.current) {
        // Infinite Personalized Auto-Radio: seamlessly fetch & append 8-10 similar tracks when queue ends!
        setPlaybackStatusText('Antrean Pintar mencari lagu selaras...');
        try {
          const radioTracks = await withTimeout(
            onQueueEndedRef.current(activeTrackRef.current),
            8500,
            'auto-radio'
          );
          const appended = appendSmartQueueTracks(
            { items: list, currentIndex: queueIndexRef.current },
            radioTracks
          );
          if (appended.items.length > list.length) {
            setQueue(appended.items);
            queueRef.current = appended.items;
            const targetIdx = list.length;
            setQueueIndex(targetIdx);
            queueIndexRef.current = targetIdx;
            const afterNext = appended.items[targetIdx + 1];
            if (afterNext && !extraDataSaverRef.current) {
              prefetchResolve(afterNext, resolveEffectiveQuality(audioQualityRef.current), false);
            }
            await loadAndPlayInternal(appended.items[targetIdx]);
            return;
          }
        } catch {
          // Fall through to clean pause
        }
        setPlaybackStatusText('');
        userPausedRef.current = true;
        setIsPlaying(false);
        setMediaSessionPlaybackState('paused');
        syncMediaSessionPosition();
        return;
      }
      userPausedRef.current = true;
      setIsPlaying(false);
      setMediaSessionPlaybackState('paused');
      syncMediaSessionPosition();
      return;
    }

    setQueueIndex(nextIdx);
    await loadAndPlayInternal(list[nextIdx]);
  }, [clearAutoResumeTimer, getActiveHtmlAudio, loadAndPlayInternal, syncMediaSessionPosition]);

  nextTrackFnRef.current = nextTrack;

  const prevTrack = useCallback(async () => {
    if (activeChannelRef.current === 'native' && nativeEngineRef.current) {
      nativeEngineRef.current.previous();
      return;
    }

    if (currentTimeRef.current > 3) {
      if (activeChannelRef.current === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.seekTo(0, true);
      } else {
        const audio = getActiveHtmlAudio();
        if (audio) audio.currentTime = 0;
      }
      setCurrentTime(0);
      syncMediaSessionPosition(0);
      return;
    }

    const list = queueRef.current;
    if (list.length === 0) return;

    const prevIdx = resolveNextPlayableQueueIndex(list, queueIndexRef.current, {
      direction: -1,
      repeatAll: repeatRef.current === 'all',
    });
    if (prevIdx < 0) return;
    setQueueIndex(prevIdx);
    await loadAndPlayInternal(list[prevIdx]);
  }, [getActiveHtmlAudio, loadAndPlayInternal, syncMediaSessionPosition]);

  prevTrackFnRef.current = prevTrack;

  const purgeBlockedFromQueueAndSkip = useCallback(async (): Promise<number> => {
    const prevList = queueRef.current;
    const prevIdx = queueIndexRef.current;
    const activeTrack = activeTrackRef.current;
    const activeBlocked = Boolean(
      activeTrack && isTrackBlocked(activeTrack, { recordDuplicateHit: false })
    );

    const { next: purged, removedCount, currentWasBlocked } = purgeBlockedTracksFromQueue({
      items: prevList,
      currentIndex: prevIdx,
    });

    if (removedCount > 0) {
      setQueue(purged.items);
      queueRef.current = purged.items;
      setQueueIndex(purged.currentIndex);
      queueIndexRef.current = purged.currentIndex;
    }

    if (activeBlocked || currentWasBlocked) {
      if (purged.items.length > 0) {
        const safeIdx = Math.max(0, Math.min(purged.currentIndex, purged.items.length - 1));
        setQueueIndex(safeIdx);
        queueIndexRef.current = safeIdx;
        await loadAndPlayInternal(purged.items[safeIdx]);
      } else {
        userPausedRef.current = true;
        setIsPlaying(false);
        const audio = getActiveHtmlAudio();
        if (audio) audio.pause();
        if (activeChannelRef.current === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
          try {
            ytPlayerRef.current.pauseVideo();
          } catch {
            // Ignore
          }
        }
        if (activeChannelRef.current === 'native' && nativeEngineRef.current) {
          nativeEngineRef.current.pause();
        }
        setMediaSessionPlaybackState('paused');
      }
    }
    return removedCount;
  }, [getActiveHtmlAudio, loadAndPlayInternal]);

  const pausePlayback = useCallback(() => {
    const track = activeTrackRef.current;
    if (!track) return;

    userPausedRef.current = true;
    clearAutoResumeTimer();

    if (activeChannelRef.current === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
      try {
        ytPlayerRef.current.pauseVideo();
      } catch {
        // Ignore
      }
      setIsPlaying(false);
      setMediaSessionPlaybackState('paused');
      syncMediaSessionPosition();
      return;
    }

    if (activeChannelRef.current === 'native' && nativeEngineRef.current) {
      nativeEngineRef.current.pause();
      setIsPlaying(false);
      return;
    }

    const audio = getActiveHtmlAudio();
    if (!audio) return;

    audio.pause();
    setIsPlaying(false);
    setMediaSessionPlaybackState('paused');
    syncMediaSessionPosition(audio.currentTime, audio.duration);

    // DATA SAVER: Release open online stream buffer shortly after manual pause
    if (activeOriginRef.current === 'stream' && audio.src) {
      const resumeUrl = audio.src;
      const resumeTime = audio.currentTime;
      clearPausePurgeTimer();
      pausePurgeTimerRef.current = window.setTimeout(() => {
        if (userPausedRef.current && audio.paused && activeOriginRef.current === 'stream') {
          pausedOnlineSrcRef.current = { url: resumeUrl, time: resumeTime };
          stopAndPurgeAudioElement(audio);
        }
      }, 2500);
    }
  }, [
    clearAutoResumeTimer,
    clearPausePurgeTimer,
    getActiveHtmlAudio,
    stopAndPurgeAudioElement,
    syncMediaSessionPosition,
  ]);

  const playPlayback = useCallback(async () => {
    const track = activeTrackRef.current;
    if (!track) return;

    userPausedRef.current = false;
    clearAutoResumeTimer();

    if (activeChannelRef.current === 'native' && nativeEngineRef.current) {
      try {
        await nativeEngineRef.current.play();
      } catch (err) {
        setIsPlaying(false);
        setIsLoading(false);
        setError(err instanceof Error ? err.message : 'Gagal melanjutkan pemutaran native.');
      }
      return;
    }

    if (activeChannelRef.current === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
      try {
        ytPlayerRef.current.playVideo();
      } catch {
        // Ignore
      }
      setIsPlaying(true);
      setMediaSessionMetadata(track, currentArtworkUrlRef.current);
      setMediaSessionPlaybackState('playing');
      syncMediaSessionPosition();
      return;
    }

    const audio = getActiveHtmlAudio();
    if (!audio) return;

    clearPausePurgeTimer();
    if (activeChannelRef.current === 'dsp') ensureWebAudioGraph();
    if (pausedOnlineSrcRef.current) {
      const { url, time } = pausedOnlineSrcRef.current;
      pausedOnlineSrcRef.current = null;
      setIsLoading(true);
      audio.src = url;
      const onLoaded = () => {
        audio.removeEventListener('loadedmetadata', onLoaded);
        if (Number.isFinite(time) && time > 0) audio.currentTime = time;
      };
      audio.addEventListener('loadedmetadata', onLoaded);
    }

    try {
      await audio.play();
      setIsPlaying(true);
      setIsLoading(false);
      setError(null);
      setMediaSessionMetadata(track, currentArtworkUrlRef.current);
      setMediaSessionPlaybackState('playing');
      syncMediaSessionPosition(audio.currentTime, audio.duration);
    } catch {
      setIsLoading(false);
      setMediaSessionPlaybackState('paused');
      setError('Tidak dapat melanjutkan pemutaran.');
    }
  }, [
    clearAutoResumeTimer,
    clearPausePurgeTimer,
    ensureWebAudioGraph,
    getActiveHtmlAudio,
    syncMediaSessionPosition,
  ]);

  const stopPlayback = useCallback(() => {
    userPausedRef.current = true;
    clearPausePurgeTimer();
    clearAutoResumeTimer();

    if (activeChannelRef.current === 'native' && nativeEngineRef.current) {
      void nativeEngineRef.current.stopExplicit();
    } else if (activeChannelRef.current === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
      try {
        ytPlayerRef.current.pauseVideo();
        ytPlayerRef.current.seekTo(0, true);
      } catch {
        // Ignore
      }
    } else {
      const audio = getActiveHtmlAudio();
      if (audio) {
        audio.pause();
        try {
          audio.currentTime = 0;
        } catch {
          // Ignore
        }
        if (activeOriginRef.current === 'stream' && audio.src) {
          pausedOnlineSrcRef.current = { url: audio.src, time: 0 };
          stopAndPurgeAudioElement(audio);
        } else if (pausedOnlineSrcRef.current) {
          pausedOnlineSrcRef.current = { ...pausedOnlineSrcRef.current, time: 0 };
        }
      }
    }

    setIsPlaying(false);
    setIsLoading(false);
    reportLiveTime(0, true);
    setMediaSessionPlaybackState('none');
    updateMediaSessionPositionState(0, durationRef.current || 0, 1);
  }, [clearAutoResumeTimer, clearPausePurgeTimer, getActiveHtmlAudio, reportLiveTime, stopAndPurgeAudioElement]);

  const togglePlayPause = useCallback(async () => {
    if (!activeTrackRef.current) return;
    if (isPlayingRef.current) {
      pausePlayback();
    } else {
      await playPlayback();
    }
  }, [pausePlayback, playPlayback]);

  playPlaybackFnRef.current = playPlayback;
  pausePlaybackFnRef.current = pausePlayback;
  togglePlayPauseFnRef.current = togglePlayPause;
  stopPlaybackFnRef.current = stopPlayback;

  const seekTo = useCallback(
    (seconds: number) => {
      const totalDur = durationRef.current || seconds;
      const clamped = Math.max(0, Math.min(seconds, totalDur));
      reportLiveTime(clamped, true);

      if (activeChannelRef.current === 'native' && nativeEngineRef.current) {
        nativeEngineRef.current.seekTo(clamped * 1000);
        return;
      }

      if (activeChannelRef.current === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
        // When user seeks right to the final 0.5s, let track advance cleanly instead of stalling YT iframe at EOF
        if (totalDur > 3 && clamped >= totalDur - 0.5 && !userPausedRef.current) {
          if (endedHandledForReqIdRef.current !== playRequestIdRef.current) {
            endedHandledForReqIdRef.current = playRequestIdRef.current;
            void nextTrackFnRef.current();
          }
          return;
        }
        ytPlayerRef.current.seekTo(clamped, true);
        syncMediaSessionPosition(clamped, totalDur);
        return;
      }

      if (pausedOnlineSrcRef.current) {
        pausedOnlineSrcRef.current.time = clamped;
        syncMediaSessionPosition(clamped, totalDur);
        return;
      }

      const audio = getActiveHtmlAudio();
      if (audio && Number.isFinite(clamped)) {
        try {
          audio.currentTime = clamped;
        } catch {
          // Ignore
        }
      }
      syncMediaSessionPosition(clamped, totalDur);
    },
    [getActiveHtmlAudio, syncMediaSessionPosition]
  );

  seekToFnRef.current = seekTo;

  const switchAudioVideoMode = useCallback(
    async (targetMode: 'audio' | 'video'): Promise<boolean> => {
      const track = currentTrack;
      if (!track) return false;
      const live = readLiveTiming();
      const resumeSec = Math.max(0, live.position || 0);

      if (targetMode === 'video') {
        if (!track.videoId) return false;
        // Already playing on YouTube iframe — keep current second with zero reload
        if (activeChannelRef.current === 'youtube' && youtubeVideoActive) {
          return true;
        }
        try {
          const activeAudio = getActiveHtmlAudio();
          if (activeAudio) {
            activeAudio.pause();
          }
          if (activeChannelRef.current === 'native' && nativeEngineRef.current) {
            await nativeEngineRef.current.pauseAndRelease().catch(() => {});
          }
          activeChannelRef.current = 'youtube';
          const reqId = ++playRequestIdRef.current;
          await ensureYouTubePlayer(track.videoId, reqId, 10_000, 12_000, resumeSec);
          if (resumeSec > 1 && ytPlayerRef.current) {
            try {
              ytPlayerRef.current.seekTo(resumeSec, true);
            } catch {
              // Ignore seek timing race; startSeconds already set
            }
          }
          return true;
        } catch {
          return false;
        }
      }

      // Switching to Audio Mode: never restart playback at 0s — preserve exact position
      if (activeChannelRef.current === 'youtube' && ytPlayerRef.current) {
        try {
          const ytPos = ytPlayerRef.current.getCurrentTime();
          if (Number.isFinite(ytPos) && ytPos > 0) {
            setCurrentTime(ytPos);
          }
        } catch {
          // Ignore
        }
      }
      return true;
    },
    [currentTrack, ensureYouTubePlayer, getActiveHtmlAudio, readLiveTiming, youtubeVideoActive]
  );

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    if (nativeEngineRef.current) nativeEngineRef.current.setVolume(clamped);
    if (dspAudioRef.current) dspAudioRef.current.volume = clamped;
    if (directAudioRef.current) directAudioRef.current.volume = clamped;
    if (ytPlayerRef.current && ytReadyRef.current) {
      try {
        ytPlayerRef.current.setVolume(Math.round(clamped * 100));
      } catch {
        // Ignore
      }
    }
  }, []);

  const setPlaybackRate = useCallback((rate: number) => {
    const clamped = Math.max(0.5, Math.min(2.5, Number(rate) || 1));
    setPlaybackRateState(clamped);
    playbackRateRef.current = clamped;
    const lockPitch = dspPro.preservePitch !== false;
    if (nativeEngineRef.current) nativeEngineRef.current.setRate(clamped);
    const applyPitchFlag = (el: HTMLAudioElement | null) => {
      if (!el) return;
      el.playbackRate = clamped;
      try {
        const pitchEl = el as HTMLAudioElement & {
          preservesPitch?: boolean;
          mozPreservesPitch?: boolean;
          webkitPreservesPitch?: boolean;
        };
        pitchEl.preservesPitch = lockPitch;
        pitchEl.mozPreservesPitch = lockPitch;
        pitchEl.webkitPreservesPitch = lockPitch;
      } catch {
        // Ignore
      }
    };
    applyPitchFlag(dspAudioRef.current);
    applyPitchFlag(directAudioRef.current);
    if (ytPlayerRef.current && ytReadyRef.current && ytPlayerRef.current.setPlaybackRate) {
      try {
        ytPlayerRef.current.setPlaybackRate(clamped);
      } catch {
        // Ignore
      }
    }
    const live = readLiveTiming();
    updateMediaSessionPositionState(live.position, live.duration, clamped);
  }, [readLiveTiming]);

  setPlaybackRateFnRef.current = setPlaybackRate;

  const skipIntro = useCallback(
    (seconds = 15) => {
      const live = readLiveTiming();
      seekTo(live.position + seconds);
    },
    [readLiveTiming, seekTo]
  );

  const toggleShuffle = useCallback(() => {
    setShuffle((prev) => {
      const next = !prev;
      nativeEngineRef.current?.setShuffle(next);
      return next;
    });
  }, []);
  const cycleRepeat = useCallback(() => {
    setRepeat((prev) => {
      const next = prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off';
      nativeEngineRef.current?.setRepeat(next);
      return next;
    });
  }, []);

  const {
    addToQueue,
    playNextInQueue,
    removeFromQueue: rawRemoveFromQueue,
    moveQueueItem,
    clearQueue: rawClearQueue,
    replaceUpcomingQueue,
    appendToQueueBatch,
    deduplicateQueue,
  } = useQueueActions({
    queueRef,
    queueIndexRef,
    setQueue,
    setQueueIndex,
    activeChannelRef,
    nativeEngineRef,
    audioQualityRef,
    extraDataSaverRef,
    toNativeQueueItem,
  });

  const pushQueueUndoSnapshot = useCallback(() => {
    queueUndoStackRef.current.push({
      items: [...queueRef.current],
      currentIndex: queueIndexRef.current,
    });
    if (queueUndoStackRef.current.length > 20) {
      queueUndoStackRef.current.shift();
    }
    setCanUndoQueue(queueUndoStackRef.current.length > 0);
  }, []);

  const removeFromQueue = useCallback(
    (index: number) => {
      pushQueueUndoSnapshot();
      rawRemoveFromQueue(index);
    },
    [pushQueueUndoSnapshot, rawRemoveFromQueue]
  );

  const clearQueue = useCallback(() => {
    pushQueueUndoSnapshot();
    rawClearQueue();
  }, [pushQueueUndoSnapshot, rawClearQueue]);

  const undoQueueChange = useCallback((): boolean => {
    const snap = queueUndoStackRef.current.pop();
    setCanUndoQueue(queueUndoStackRef.current.length > 0);
    if (!snap) return false;
    setQueue(snap.items);
    queueRef.current = snap.items;
    setQueueIndex(snap.currentIndex);
    queueIndexRef.current = snap.currentIndex;
    return true;
  }, []);

  const setAutoMixConfig = useCallback((patch: Partial<AutoMixConfig>) => {
    setAutoMixConfigState((prev) => {
      const next = saveAutoMixConfig({ ...prev, ...patch });
      autoMixConfigRef.current = next;
      return next;
    });
  }, []);

  const setActivePlaylistMixTransition = useCallback(
    (config: import('../types/music').PlaylistMixTransitionConfig | null) => {
      setActivePlaylistMixTransitionState(config);
      activePlaylistMixTransitionRef.current = config;
    },
    []
  );

  // Sync active multi-queue slot periodically when queue changes
  useEffect(() => {
    const synced = syncActiveSlotSnapshot(multiQueueStateRef.current, {
      items: queue,
      currentIndex: queueIndex,
      positionSec: currentTimeRef.current,
    });
    multiQueueStateRef.current = synced;
    setMultiQueueState(synced);
    saveMultiQueueState(synced);
  }, [queue, queueIndex]);

  const switchPlayQueueSlot = useCallback(
    async (targetSlotId: string) => {
      const liveTiming = readLiveTiming();
      const { nextState, targetSlot } = switchQueueSlot(multiQueueStateRef.current, targetSlotId, {
        items: queueRef.current,
        currentIndex: queueIndexRef.current,
        positionSec: liveTiming.position,
      });
      multiQueueStateRef.current = nextState;
      setMultiQueueState(nextState);
      saveMultiQueueState(nextState);

      setQueue(targetSlot.items);
      queueRef.current = targetSlot.items;
      setQueueIndex(targetSlot.currentIndex);
      queueIndexRef.current = targetSlot.currentIndex;

      const targetTrack =
        targetSlot.currentIndex >= 0 && targetSlot.currentIndex < targetSlot.items.length
          ? targetSlot.items[targetSlot.currentIndex]
          : null;
      if (targetTrack) {
        await loadAndPlayInternal(targetTrack, true);
        if (targetSlot.positionSec > 2) {
          window.setTimeout(() => {
            seekTo(targetSlot.positionSec);
          }, 350);
        }
      }
    },
    [loadAndPlayInternal, readLiveTiming, seekTo]
  );

  const createPlayQueueSlot = useCallback((name: string): PlayQueueSlot | null => {
    const { nextState, createdSlot } = createQueueSlot(multiQueueStateRef.current, name);
    if (!createdSlot) return null;
    multiQueueStateRef.current = nextState;
    setMultiQueueState(nextState);
    saveMultiQueueState(nextState);
    return createdSlot;
  }, []);

  const renamePlayQueueSlot = useCallback((slotId: string, newName: string) => {
    const nextState = renameQueueSlot(multiQueueStateRef.current, slotId, newName);
    multiQueueStateRef.current = nextState;
    setMultiQueueState(nextState);
    saveMultiQueueState(nextState);
  }, []);

  const deletePlayQueueSlot = useCallback((slotId: string) => {
    const nextState = deleteQueueSlot(multiQueueStateRef.current, slotId);
    multiQueueStateRef.current = nextState;
    setMultiQueueState(nextState);
    saveMultiQueueState(nextState);
  }, []);

  const selectLyricsCandidate = useCallback((index: number) => {
    setLyrics((prev) => {
      if (!prev?.candidates || index < 0 || index >= prev.candidates.length) return prev;
      const chosen = prev.candidates[index];
      return {
        ...prev,
        synced: parseLrc(chosen.syncedLyrics),
        plain: chosen.plainLyrics || null,
        syncedRaw: chosen.syncedLyrics || null,
        lrcDurationSec: typeof chosen.duration === 'number' && chosen.duration > 0 ? chosen.duration : null,
        instrumental: chosen.instrumental,
        activeCandidateIndex: index,
      };
    });
  }, []);

  useEffect(() => {
    if (!currentTrack) {
      setLyricOffsetMs(0);
      return;
    }
    if (hasSavedTrackLyricOffset(currentTrack.id)) {
      setLyricOffsetMs(loadTrackLyricOffsetMs(currentTrack.id));
      return;
    }
    const smartOffset = estimateSmartMvIntroOffsetMs({
      trackTitle: currentTrack.title,
      trackDurationSec: duration > 0 ? duration : currentTrack.duration,
      lrcDurationSec: lyrics?.lrcDurationSec ?? null,
    });
    setLyricOffsetMs(smartOffset);
  }, [currentTrack, duration, lyrics?.lrcDurationSec]);

  const adjustLyricOffset = useCallback((deltaMs: number) => {
    const trackId = activeTrackRef.current?.id;
    setLyricOffsetMs((prev) => saveTrackLyricOffsetMs(trackId, prev + deltaMs));
  }, []);

  const resetLyricOffset = useCallback(() => {
    const trackId = activeTrackRef.current?.id;
    setLyricOffsetMs(saveTrackLyricOffsetMs(trackId, 0));
  }, []);

  const searchLyricsManual = useCallback(async (query: string): Promise<boolean> => {
    const cleaned = query.trim();
    if (cleaned.length < 2) return false;
    setLyricsLoading(true);
    try {
      const result = await searchManualLrclibLyrics(cleaned, parseLrc);
      if (result.synced.length > 0 || result.plain) {
        setLyrics(result);
        return true;
      }
      return false;
    } finally {
      setLyricsLoading(false);
    }
  }, []);

  const jumpToQueueIndex = useCallback(
    async (index: number) => {
      const list = queueRef.current;
      if (index < 0 || index >= list.length) return;
      const target = list[index];
      setQueueIndex(index);
      if (activeChannelRef.current === 'native' && nativeEngineRef.current) {
        try {
          await nativeEngineRef.current.jumpToMediaId(target.id);
          setCurrentTrack(target);
          activeTrackRef.current = target;
          return;
        } catch {
          // Fall through to full loadAndPlayInternal if item was missing in native
        }
      }
      await loadAndPlayInternal(target);
    },
    [loadAndPlayInternal]
  );

  const setAbPointA = useCallback((sec: number | null) => {
    setAbPointAState(sec !== null ? Math.max(0, sec) : null);
  }, []);

  const setAbPointB = useCallback((sec: number | null) => {
    setAbPointBState(sec !== null ? Math.max(0, sec) : null);
  }, []);

  const clearAbLoop = useCallback(() => {
    setAbPointAState(null);
    setAbPointBState(null);
  }, []);

  // Automatically release A-B Loop whenever the active track changes
  useEffect(() => {
    setAbPointAState(null);
    setAbPointBState(null);
  }, [currentTrack?.id]);

  const clearError = useCallback(() => setError(null), []);

  /** High-resolution playback position (seconds) for 60fps visual sync. */
  const getPlaybackTime = useCallback((): number => {
    const html = getActiveHtmlAudio();
    if (html) return html.currentTime;
    if (activeChannelRef.current === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
      const t = ytPlayerRef.current.getCurrentTime();
      if (Number.isFinite(t)) return t;
    }
    return currentTimeRef.current;
  }, [getActiveHtmlAudio]);

  /** Returns the currently loaded direct/proxied audio URL when available for Studio offline decode. */
  const getActiveAudioUrl = useCallback((): string | null => {
    const html = getActiveHtmlAudio();
    const src = html?.currentSrc || html?.src || '';
    if (src && !src.startsWith('about:')) return src;
    const trackStream = activeTrackRef.current?.streamUrl;
    if (trackStream && /^https?:\/\//i.test(trackStream)) return trackStream;
    return null;
  }, [getActiveHtmlAudio]);

  const getActiveChannel = useCallback(() => activeChannelRef.current, []);

  // Poll YouTube Full-Length Engine time, duration & state self-healing across track switches
  useEffect(() => {
    if (activeChannel !== 'youtube' || (!isPlaying && !isLoading)) return;
    let lastYtDuration = durationRef.current;
    const interval = window.setInterval(() => {
      if (activeChannelRef.current !== 'youtube') return;
      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          const ytState = ytPlayerRef.current.getPlayerState();
          const t = ytPlayerRef.current.getCurrentTime();
          const d = ytPlayerRef.current.getDuration();
          const bestDur = getBestDuration(activeTrackRef.current, {
            youtubeDuration: d,
            resolvedDuration: resolvedDurationRef.current,
          });

          // Self-heal stuck "Menyiapkan audio..." / timer if onStateChange(PLAYING) raced
          if (ytState === 1 || (Number.isFinite(t) && t > 0.15 && !userPausedRef.current && ytState !== 2 && ytState !== 0)) {
            if (!isPlayingRef.current || isLoading) {
              clearWatchdog();
              clearYtAutoplayTimer();
              try {
                ytPlayerRef.current.unMute?.();
                ytPlayerRef.current.setVolume(Math.round(volumeRef.current * 100));
              } catch {
                // Ignore
              }
              setYoutubeAutoplayBlocked(false);
              setPlaybackStatusText('');
              setLoadingTimedOut(false);
              setIsLoading(false);
              setIsPlaying(true);
              setMediaSessionPlaybackState('playing');
            }
          } else if (ytState === 0 && !userPausedRef.current) {
            // Catch dropped Firefox/YouTube ENDED transitions cleanly (once per request)
            if (endedHandledForReqIdRef.current !== playRequestIdRef.current) {
              endedHandledForReqIdRef.current = playRequestIdRef.current;
              nextTrackFnRef.current();
              return;
            }
          }

          if (Number.isFinite(t) && t >= 0) {
            if (shouldTriggerABLoop(t, abLoopRef.current) && abLoopRef.current.pointASec !== null) {
              ytPlayerRef.current.seekTo(abLoopRef.current.pointASec, true);
              reportLiveTime(abLoopRef.current.pointASec, true);
            } else {
              reportLiveTime(t, false);
            }
          }
          if (bestDur > 0 && bestDur !== lastYtDuration) {
            lastYtDuration = bestDur;
            setDuration(bestDur);
            lastTimingSyncRef.current = Date.now();
            syncMediaSessionPosition(Number.isFinite(t) && t >= 0 ? t : currentTimeRef.current, bestDur);
          } else {
            const now = Date.now();
            if (now - lastTimingSyncRef.current >= 950) {
              lastTimingSyncRef.current = now;
              syncMediaSessionPosition(
                Number.isFinite(t) && t >= 0 ? t : currentTimeRef.current,
                bestDur
              );
            }
          }
        } catch {
          // Ignore
        }
      }
    }, 100);
    return () => window.clearInterval(interval);
  }, [
    activeChannel,
    clearWatchdog,
    clearYtAutoplayTimer,
    currentTrack?.id,
    isLoading,
    isPlaying,
    syncMediaSessionPosition,
  ]);

  // Mount hidden <audio preload="none"> elements
  useEffect(() => {
    const dsp = document.createElement('audio');
    dsp.preload = 'none';
    dsp.crossOrigin = 'anonymous';
    dsp.setAttribute('playsinline', 'true');

    const direct = document.createElement('audio');
    direct.preload = 'none';
    direct.setAttribute('playsinline', 'true');

    dspAudioRef.current = dsp;
    directAudioRef.current = direct;

    const attach = (el: HTMLAudioElement, channel: 'dsp' | 'direct') => {
      const onTimeUpdate = () => {
        if (activeChannelRef.current !== channel) return;
        // Self-heal stuck loading state once audio clock advances
        if (!el.paused && el.currentTime > 0.05) {
          setIsLoading((prev) => (prev ? false : prev));
          setPlaybackStatusText((prev) => (prev ? '' : prev));
        }
        // Real A-B Loop enforcement
        if (
          shouldTriggerABLoop(el.currentTime, abLoopRef.current) &&
          abLoopRef.current.pointASec !== null
        ) {
          el.currentTime = abLoopRef.current.pointASec;
          reportLiveTime(abLoopRef.current.pointASec, true);
          return;
        }
        reportLiveTime(el.currentTime, false);
        const bestDur = getBestDuration(activeTrackRef.current, {
          audioDuration: el.duration,
          resolvedDuration: resolvedDurationRef.current,
        });
        if (bestDur > 0) {
          setDuration(bestDur);
        }

        // AutoMix / Custom Playlist Mix Transition / Smart Crossfade volume envelope + Gapless pre-buffer
        const upcomingTrack =
          queueIndexRef.current >= 0 ? queueRef.current[queueIndexRef.current + 1] : undefined;
        const transitionPlan = computeAdaptiveTransitionPlan(
          activeTrackRef.current,
          upcomingTrack,
          autoMixConfigRef.current,
          isPlaylistContextRef.current ? activePlaylistMixTransitionRef.current : null,
          crossfadeSecRef.current
        );
        if (transitionPlan.durationSec > 0 && bestDur > transitionPlan.durationSec * 2 + 2) {
          const targetVol = computeTransitionEnvelopeVolume(
            el.currentTime,
            bestDur,
            transitionPlan,
            volumeRef.current
          );
          if (Math.abs(el.volume - targetVol) > 0.015) {
            el.volume = targetVol;
          }
          // Subtle AutoMix tempo bridge during final crossfade window
          const remaining = bestDur - el.currentTime;
          if (
            transitionPlan.tempoBridgeRate !== 1 &&
            remaining > 0 &&
            remaining <= transitionPlan.durationSec &&
            playbackRateRef.current === 1
          ) {
            const blend = 1 - remaining / transitionPlan.durationSec;
            const bridgedRate = 1 + (transitionPlan.tempoBridgeRate - 1) * blend;
            if (Math.abs(el.playbackRate - bridgedRate) > 0.005) {
              el.playbackRate = Number(bridgedRate.toFixed(3));
            }
          }
        }

        // True Gapless Pre-Buffering: pre-warm next track stream & audio buffer when <= 15s remaining
        if (
          upcomingTrack &&
          !extraDataSaverRef.current &&
          shouldPrewarmGaplessNextTrack(el.currentTime, bestDur, 15)
        ) {
          void prebufferNextTrackRef.current(
            upcomingTrack,
            resolveEffectiveQuality(audioQualityRef.current),
            extraDataSaverRef.current
          );
        }

        const now = Date.now();
        if (now - lastTimingSyncRef.current >= 950) {
          lastTimingSyncRef.current = now;
          updateMediaSessionPositionState(el.currentTime, bestDur, playbackRateRef.current);
        }
      };
      const syncRealDuration = () => {
        if (activeChannelRef.current !== channel) return;
        const bestDur = getBestDuration(activeTrackRef.current, {
          audioDuration: el.duration,
          resolvedDuration: resolvedDurationRef.current,
        });
        if (bestDur > 0) {
          setDuration(bestDur);
        }
        lastTimingSyncRef.current = Date.now();
        updateMediaSessionPositionState(el.currentTime, bestDur, playbackRateRef.current);
      };
      const onSeeked = () => {
        if (activeChannelRef.current !== channel) return;
        const bestDur = getBestDuration(activeTrackRef.current, {
          audioDuration: el.duration,
          resolvedDuration: resolvedDurationRef.current,
        });
        reportLiveTime(el.currentTime, true);
        lastTimingSyncRef.current = Date.now();
        updateMediaSessionPositionState(el.currentTime, bestDur, playbackRateRef.current);
      };
      const onEnded = () => {
        if (activeChannelRef.current !== channel) return;
        if (endedHandledForReqIdRef.current === playRequestIdRef.current) return;
        endedHandledForReqIdRef.current = playRequestIdRef.current;
        if (sleepTimerModeRef.current === 'end-of-track') {
          pausePlaybackFnRef.current();
          clearSleepTimerMode();
          return;
        }
        nextTrackFnRef.current();
      };
      const onWaiting = () => {
        if (activeChannelRef.current !== channel) return;
        setIsLoading(true);
      };
      const onPlaying = () => {
        if (activeChannelRef.current !== channel) return;
        clearWatchdog();
        setLoadingTimedOut(false);
        setPlaybackStatusText('');
        setIsLoading(false);
        setIsPlaying(true);
        setMediaSessionPlaybackState('playing');
        const bestDur = getBestDuration(activeTrackRef.current, {
          audioDuration: el.duration,
          resolvedDuration: resolvedDurationRef.current,
        });
        if (bestDur > 0) setDuration(bestDur);
        lastTimingSyncRef.current = Date.now();
        updateMediaSessionPositionState(el.currentTime, bestDur, playbackRateRef.current);
      };
      const onPause = () => {
        if (activeChannelRef.current !== channel) return;
        // Ignore purge/source-reset pauses when switching tracks or ending
        if (!el.src || el.ended || !activeTrackRef.current) return;

        // Only attempt gentle auto-resume on pure Web engines during background visibility transitions
        // so we never fight OS audio focus interrupts (calls, other apps) or Android native Media3.
        if (
          !isNativeAndroidPlayerAvailable() &&
          document.visibilityState === 'hidden' &&
          !userPausedRef.current &&
          !el.ended
        ) {
          if (autoResumeTimerRef.current !== null) {
            window.clearTimeout(autoResumeTimerRef.current);
          }
          autoResumeTimerRef.current = window.setTimeout(() => {
            autoResumeTimerRef.current = null;
            if (
              activeChannelRef.current === channel &&
              !userPausedRef.current &&
              !el.ended &&
              el.paused &&
              el.src
            ) {
              if (channel === 'dsp' && audioCtxRef.current?.state === 'suspended') {
                audioCtxRef.current.resume().catch(() => {});
              }
              el.play().catch(() => {
                setIsPlaying(false);
                setMediaSessionPlaybackState('paused');
              });
            }
          }, 150);
          return;
        }

        setIsPlaying(false);
        setMediaSessionPlaybackState('paused');
        const bestDur = getBestDuration(activeTrackRef.current, {
          audioDuration: el.duration,
          resolvedDuration: resolvedDurationRef.current,
        });
        lastTimingSyncRef.current = Date.now();
        updateMediaSessionPositionState(el.currentTime, bestDur, 1);
      };

      el.addEventListener('timeupdate', onTimeUpdate);
      el.addEventListener('loadedmetadata', syncRealDuration);
      el.addEventListener('durationchange', syncRealDuration);
      el.addEventListener('seeked', onSeeked);
      el.addEventListener('ended', onEnded);
      el.addEventListener('waiting', onWaiting);
      el.addEventListener('playing', onPlaying);
      el.addEventListener('pause', onPause);

      return () => {
        el.removeEventListener('timeupdate', onTimeUpdate);
        el.removeEventListener('loadedmetadata', syncRealDuration);
        el.removeEventListener('durationchange', syncRealDuration);
        el.removeEventListener('seeked', onSeeked);
        el.removeEventListener('ended', onEnded);
        el.removeEventListener('waiting', onWaiting);
        el.removeEventListener('playing', onPlaying);
        el.removeEventListener('pause', onPause);
      };
    };

    const detachDsp = attach(dsp, 'dsp');
    const detachDirect = attach(direct, 'direct');

    return () => {
      detachDsp();
      detachDirect();
      destroyWebEngine();
    };
  }, [destroyWebEngine]);

  // Live online stream usage counter + 30s Cache Storage background cache + session persistence
  useEffect(() => {
    if (!isPlaying || !currentTrack) return;
    const interval = window.setInterval(() => {
      if (playbackOrigin === 'stream') {
        dataTracker.addStreamBytes(16000);
        // Smart 30s Cache Storage (F7): cache played audio once >= 30s elapsed
        if (
          currentTimeRef.current >= 30 &&
          activeStreamUrlForCacheRef.current &&
          cachedAudioForTrackRef.current !== currentTrack.id &&
          !extraDataSaverRef.current
        ) {
          cachedAudioForTrackRef.current = currentTrack.id;
          void cachePlayedAudioInBackground(
            currentTrack.id,
            activeStreamUrlForCacheRef.current,
            extraDataSaverRef.current
          );
        }
      }

      // Persist session every ~5 seconds for F9 "Lanjutkan dari MM:SS" resume banner
      const now = Date.now();
      if (now - lastSessionSaveRef.current >= 5000 && currentTimeRef.current > 3) {
        lastSessionSaveRef.current = now;
        saveLastSessionSnapshot(currentTrack, currentTimeRef.current, queueRef.current);
      }

      // Optional K6 + Sprint 2A Skip Long Silence on both intro and outro (live recordings / dead air)
      if (
        skipSilenceRef.current &&
        activeChannelRef.current === 'dsp' &&
        analyserRef.current &&
        dspAudioRef.current
      ) {
        const buf = new Uint8Array(analyserRef.current.fftSize);
        analyserRef.current.getByteTimeDomainData(buf);
        const rms = computePcmRms(buf);
        const trackDur = dspAudioRef.current.duration || durationRef.current || 0;
        if (shouldSkipLeadingSilence(currentTimeRef.current, trackDur, rms)) {
          dspAudioRef.current.currentTime = Math.min(
            trackDur || currentTimeRef.current + 1.5,
            dspAudioRef.current.currentTime + 1.5
          );
          trailingSilenceSecRef.current = 0;
        } else if (trackDur >= 30 && trackDur - currentTimeRef.current <= 18 && rms < 0.0045) {
          trailingSilenceSecRef.current += 1;
          if (
            shouldSkipTrailingSilence(
              currentTimeRef.current,
              trackDur,
              rms,
              trailingSilenceSecRef.current
            )
          ) {
            trailingSilenceSecRef.current = 0;
            void nextTrackFnRef.current();
          }
        } else {
          trailingSilenceSecRef.current = 0;
        }
      } else {
        trailingSilenceSecRef.current = 0;
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [currentTrack, isPlaying, playbackOrigin]);

  // Smart Sleep Timer lifecycle is managed by useSleepTimer above.

  const getSignalPathReport = useCallback((): AudiophileSignalPathReport => {
    return buildAudiophileSignalPath({
      streamUrl: activeStreamUrlForCacheRef.current || getActiveHtmlAudio()?.src || null,
      activeChannel: activeChannelRef.current,
      sampleRateHz: audioCtxRef.current?.sampleRate ?? 48000,
      eqEnabled,
      gains10: eq10Gains,
      bassBoostDb: dspPro.bassBoostDb,
      vocalDucking: dspPro.vocalDucking,
      reverbMix: dspPro.reverbMix,
      reverbRoom: dspPro.reverbRoom,
      smartLevelingEnabled,
      nightComfortActive,
      boostPercent,
      limiterActive: boostLimiterActive,
      outputDeviceLabel: activeAudioDeviceLabel,
      playbackRate,
      preservePitch: dspPro.preservePitch,
    });
  }, [
    activeAudioDeviceLabel,
    audioCtxRef,
    boostLimiterActive,
    boostPercent,
    dspPro.bassBoostDb,
    dspPro.preservePitch,
    dspPro.reverbMix,
    dspPro.reverbRoom,
    dspPro.vocalDucking,
    eq10Gains,
    eqEnabled,
    getActiveHtmlAudio,
    nightComfortActive,
    playbackRate,
    smartLevelingEnabled,
  ]);

  // Periodic Queue Parity Checker (every 20s in foreground for native Android engine)
  useEffect(() => {
    if (activeEngineKind !== 'native-android') return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible' && activeChannelRef.current === 'native') {
        void reconcileWithNative();
      }
    }, 20_000);
    return () => window.clearInterval(interval);
  }, [activeEngineKind, reconcileWithNative]);

  const requestNotificationPermission = useCallback(async () => {
    const engine = nativeEngineRef.current || (isNativeAndroidPlayerAvailable() ? ensureNativeEngine() : null);
    if (!engine) return;
    const res = await engine.requestNotificationPermission();
    if (res.granted) {
      setNotificationPermissionBanner({ visible: false, permanentlyDenied: false });
    }
  }, [ensureNativeEngine]);

  const dismissNotificationBanner = useCallback(() => {
    notifBannerDismissedRef.current = true;
    setNotificationPermissionBanner({ visible: false, permanentlyDenied: false });
  }, []);

  const openNativeAppSettings = useCallback(() => {
    void nativeEngineRef.current?.openAppSettings();
  }, []);

  const requestBatteryExemptionFromBanner = useCallback(async () => {
    const engine = nativeEngineRef.current || (isNativeAndroidPlayerAvailable() ? ensureNativeEngine() : null);
    if (!engine) return;
    await engine.requestBatteryOptimizationExemption();
    setBatteryOptimizationBannerVisible(false);
    markBatteryPromptDismissed();
  }, [ensureNativeEngine]);

  const dismissBatteryBanner = useCallback(() => {
    setBatteryOptimizationBannerVisible(false);
    markBatteryPromptDismissed();
  }, []);

  return {
    currentTrack,
    queue,
    queueIndex,
    isPlaylistContext,
    isPlaying,
    isLoading,
    currentTime,
    duration,
    volume,
    playbackRate,
    shuffle,
    repeat,
    playbackOrigin,
    providerLabel,
    isPreviewFallback,
    dspMode,
    ambientColor,
    lyrics,
    lyricsLoading,
    error,
    lastTrackDiagnostic,
    eqEnabled,
    eqPreset,
    eqGains,
    eq10Gains,
    dspPro,
    abLoop,
    sleepTimerMinutes,
    sleepRemainingSec,
    getAnalyserNode,
    getPlaybackTime,
    getAudioCaptureStream,
    getActiveAudioUrl,
    getActiveChannel,
    playTrack,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    setPlaybackRate,
    toggleShuffle,
    cycleRepeat,
    addToQueue,
    appendToQueueBatch,
    playNextInQueue,
    removeFromQueue,
    moveQueueItem,
    clearQueue,
    replaceUpcomingQueue,
    deduplicateQueue,
    selectLyricsCandidate,
    lyricOffsetMs,
    adjustLyricOffset,
    resetLyricOffset,
    searchLyricsManual,
    jumpToQueueIndex,
    setEqEnabled,
    setEqBandGain,
    setEq10BandGain,
    applyEq10Gains,
    applyEqPreset,
    updateDspPro,
    applyDspFxPreset,
    audioVibePreset,
    applyAudioVibePreset,
    setAbPointA,
    setAbPointB,
    clearAbLoop,
    setSleepTimer,
    clearError,
    playbackStatusText,
    loadingRemainingSec,
    loadingTimedOut,
    youtubeVideoActive,
    youtubeAutoplayBlocked,
    attachYouTubeHost,
    switchAudioVideoMode,
    triggerManualYouTubePlay,
    retryCurrentTrack,
    playAlternateVersion,
    cancelPlaybackLoading,
    extendLoadingTimeout,
    skipIntro,
    failedTracks,
    queueParityInSync,
    lastStateGuard,
    consecutiveNativeFailures,
    activeEngineKind,
    notificationPermissionBanner,
    requestNotificationPermission,
    dismissNotificationBanner,
    openNativeAppSettings,
    batteryOptimizationBannerVisible,
    requestBatteryExemptionFromBanner,
    dismissBatteryBanner,
    boostPercent,
    boostLimiterActive,
    boostUnsupportedReason,
    perTrackBoostPercent,
    setBoostPercent,
    toggleSavePerTrackBoost,
    switchToBoostableSource,
    smartLevelingEnabled,
    setSmartLevelingEnabled,
    nightComfortActive,
    setNightComfortActive,
    activeAudioDeviceLabel,
    activeAudioDeviceCategory,
    autoDeviceEqEnabled,
    setAutoDeviceEqEnabled,
    saveCurrentDeviceEqProfile,
    setParametricEnabled,
    updateParametricBand,
    resetParametricEq,
    toggleAbBypass,
    sleepMotionExtendEnabled,
    setSleepMotionExtendEnabled,
    getSignalPathReport,
    voiceDuckingActive,
    setVoiceAudioDucking,
    registerVoiceAssistantTrigger,
    purgeBlockedFromQueueAndSkip,
    autoMixConfig,
    setAutoMixConfig,
    activePlaylistMixTransition,
    setActivePlaylistMixTransition,
    queueSlots: multiQueueState.slots,
    activeQueueSlotId: multiQueueState.activeSlotId,
    switchPlayQueueSlot,
    createPlayQueueSlot,
    renamePlayQueueSlot,
    deletePlayQueueSlot,
    canUndoQueue,
    undoQueueChange,
  };
}
