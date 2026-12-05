import { useCallback, useEffect, useRef, useState } from 'react';
import { synthesizeStudioTrackBlob } from '../audio/builtinCatalog';
import { getOfflineBlob } from '../db/offlineStore';
import { apiUrl } from '../lib/api';
import {
  clearMediaSession,
  getBestDuration,
  registerMediaSessionHandlers,
  setMediaSessionMetadata,
  setMediaSessionPlaybackState,
  subscribeAudioLifecycle,
  updateMediaSessionPositionState,
} from '../lib/mediaLifecycle';
import {
  isNativeAndroidPlayerAvailable,
  NativeAndroidPlayerEngine,
} from '../player/engine/nativeAndroid';
import {
  applyBoosterGainRamp,
  attachBoosterChain,
  clampBoostPercent,
  clearTrackBoostPercent,
  getTrackBoostPercent,
  isLimiterActivelyReducing,
  loadLastSavedBoostPercent,
  resolveStartupBoostPercent,
  saveLastBoostPercent,
  saveTrackBoostPercent,
  type BoosterCompressorNodeLike,
  type BoosterGainNodeLike,
} from '../player/volumeBooster';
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
  addTrackToEnd,
  checkQueueParity,
  clearQueueKeepCurrent,
  deduplicateQueue as deduplicateQueueState,
  insertTrackAfterCurrent,
  moveTrack,
  removeTrackByIndex,
  replaceUpcomingQueue as replaceUpcomingQueueState,
  resolveTrackByMediaId,
} from '../player/queueController';
import { diagLog } from '../lib/diag';
import {
  fetchTrackLyrics,
  findAlternateVersions,
  prefetchResolve,
  resolveFullPlayback,
} from '../services/musicEngine';
import {
  cachePlayedAudioInBackground,
  getCachedAudioBlobUrl,
  invalidateCachedResolvedStream,
  markTrackResolveFailed,
} from '../services/sources/resolveCache';
import {
  MAX_MULTI_CANDIDATE_ATTEMPTS,
  type TrackDiagnosticReport,
  type TrackDiagnosticStep,
} from '../services/sources/registry';
import {
  computeAdaptiveTimeouts,
  isInIframePreview,
  withTimeout,
} from '../services/sources/timeout';
import {
  applyFxPreset,
  DEFAULT_DSP_PRO_STATE,
  EQ_10_BAND_FREQUENCIES,
  generateImpulseResponseSamples,
  mapTenBandToFiveBandEq,
  normalizeABLoop,
  shouldTriggerABLoop,
  type ABLoopState,
  type DspProState,
  type FxPresetId,
  type ReverbRoomType,
} from '../player/dspPro';
import {
  EQ_PRESETS,
  type EqPresetId,
  type LyricsData,
  type RepeatMode,
  type SleepTimerMinutes,
  type Track,
} from '../types/music';
import { resolveEffectiveQuality, type AudioQuality } from '../utils/appPreferences';
import { extractDominantColor, getTrackFallbackColor, parseLrc } from '../utils/colorAndLyrics';
import { dataTracker } from '../utils/dataTracker';

const LAST_SESSION_STORAGE_KEY = 'takt_last_session_v1';

const EQ_STORAGE_KEY = 'takt_eq_settings_v1';

interface StoredEq {
  enabled: boolean;
  preset: EqPresetId;
  gains: [number, number, number, number, number];
  gains10?: number[];
}

function expandFiveToTenBand(g5: [number, number, number, number, number]): number[] {
  return [g5[0], g5[0], g5[1], g5[1], g5[2], g5[2], g5[3], g5[3], g5[4], g5[4]];
}

function loadStoredEq(): StoredEq {
  try {
    const raw = localStorage.getItem(EQ_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredEq;
      if (Array.isArray(parsed.gains10) && parsed.gains10.length === 10) {
        return {
          ...parsed,
          gains: mapTenBandToFiveBandEq(parsed.gains10),
          gains10: parsed.gains10,
        };
      }
      if (Array.isArray(parsed.gains) && parsed.gains.length === 5) {
        return {
          ...parsed,
          gains10: expandFiveToTenBand(parsed.gains),
        };
      }
    }
  } catch {
    // Default flat
  }
  return {
    enabled: true,
    preset: 'flat',
    gains: [0, 0, 0, 0, 0],
    gains10: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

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

// 44-byte silent WAV data URI used once on first user gesture to unlock HTMLAudioElement across Safari/iOS/mobile
const SILENT_PRIME_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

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
  playNextInQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (fromIndex: number, toIndex: number) => void;
  clearQueue: () => void;
  replaceUpcomingQueue: (tracks: Track[]) => void;
  deduplicateQueue: () => number;
  selectLyricsCandidate: (index: number) => void;
  jumpToQueueIndex: (index: number) => Promise<void>;
  // EQ & DSP Pro
  setEqEnabled: (enabled: boolean) => void;
  setEqBandGain: (bandIndex: number, gainDb: number) => void;
  setEq10BandGain: (bandIndex: number, gainDb: number) => void;
  applyEq10Gains: (gains10: readonly number[], presetId?: EqPresetId) => void;
  applyEqPreset: (presetId: Exclude<EqPresetId, 'custom'>) => void;
  updateDspPro: (patch: Partial<DspProState>) => void;
  applyDspFxPreset: (preset: FxPresetId) => void;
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
  const initialEq = loadStoredEq();
  const initialBoostPercent = resolveStartupBoostPercent(
    loadLastSavedBoostPercent(),
    boostRemember
  );

  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [queueIndex, setQueueIndex] = useState<number>(-1);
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
  const [dspMode, setDspMode] = useState<DspMode>('live');
  const [ambientColor, setAmbientColor] = useState<string>('255, 255, 255');
  const [lyrics, setLyrics] = useState<LyricsData | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastTrackDiagnostic, setLastTrackDiagnostic] = useState<TrackDiagnosticReport | null>(null);
  const [playbackStatusText, setPlaybackStatusText] = useState<string>('');
  const [loadingRemainingSec, setLoadingRemainingSec] = useState<number | null>(null);
  const [loadingTimedOut, setLoadingTimedOut] = useState<boolean>(false);
  const [youtubeVideoActive, setYoutubeVideoActive] = useState<boolean>(false);
  const [youtubeAutoplayBlocked, setYoutubeAutoplayBlocked] = useState<boolean>(false);

  const [eqEnabled, setEqEnabledState] = useState<boolean>(initialEq.enabled);
  const [eqPreset, setEqPreset] = useState<EqPresetId>(initialEq.preset);
  const [eqGains, setEqGains] = useState<[number, number, number, number, number]>(initialEq.gains);
  const [eq10Gains, setEq10Gains] = useState<number[]>(
    initialEq.gains10 || expandFiveToTenBand(initialEq.gains)
  );
  const [dspPro, setDspPro] = useState<DspProState>(() => ({
    ...DEFAULT_DSP_PRO_STATE,
    gains10: initialEq.gains10 || expandFiveToTenBand(initialEq.gains),
  }));
  const [abPointA, setAbPointAState] = useState<number | null>(null);
  const [abPointB, setAbPointBState] = useState<number | null>(null);

  const [sleepTimerMinutes, setSleepTimerMinutes] = useState<SleepTimerMinutes>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);

  // KLYX v6 Volume Booster state (K19-K22)
  const [boostPercent, setBoostPercentState] = useState<number>(initialBoostPercent);
  const [boostLimiterActive, setBoostLimiterActive] = useState<boolean>(false);
  const [nativeBoostUnsupported, setNativeBoostUnsupported] = useState<boolean>(false);
  const [perTrackBoostPercent, setPerTrackBoostPercent] = useState<number | null>(null);
  const boostPercentRef = useRef<number>(initialBoostPercent);
  boostPercentRef.current = boostPercent;
  const preferBoostableSourceRef = useRef<boolean>(preferBoostableSource);
  preferBoostableSourceRef.current = preferBoostableSource;
  const boostGainNodeRef = useRef<BoosterGainNodeLike | null>(null);
  const boostLimiterNodeRef = useRef<BoosterCompressorNodeLike | null>(null);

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
  const activeChannelRef = useRef<'dsp' | 'direct' | 'youtube' | 'native'>('dsp');
  const nativeEngineRef = useRef<NativeAndroidPlayerEngine | null>(null);
  const nativeEndedHandledRef = useRef<boolean>(false);
  const nativeRadioFetchingRef = useRef<boolean>(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const filterNodesRef = useRef<BiquadFilterNode[]>([]);
  const bassBoostNodeRef = useRef<BiquadFilterNode | null>(null);
  const lofiFilterNodeRef = useRef<BiquadFilterNode | null>(null);
  const vocalNotchNodeRef = useRef<BiquadFilterNode | null>(null);
  const karaokeCrossGainLRef = useRef<GainNode | null>(null);
  const karaokeCrossGainRRef = useRef<GainNode | null>(null);
  const convolverNodeRef = useRef<ConvolverNode | null>(null);
  const convolverRoomRef = useRef<ReverbRoomType>('studio');
  const reverbDryGainRef = useRef<GainNode | null>(null);
  const reverbWetGainRef = useRef<GainNode | null>(null);
  const eightDPannerRef = useRef<StereoPannerNode | null>(null);
  const eightDLfoDepthRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const captureDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const captureDestCtxRef = useRef<AudioContext | null>(null);

  const currentObjectUrlRef = useRef<string | null>(null);
  const currentArtworkUrlRef = useRef<string | null>(null);
  const activeTrackRef = useRef<Track | null>(null);
  const activeOriginRef = useRef<PlaybackOrigin>(null);
  const activeStreamUrlForCacheRef = useRef<string | null>(null);
  const cachedAudioForTrackRef = useRef<string | null>(null);
  const pausedOnlineSrcRef = useRef<{ url: string; time: number } | null>(null);
  const pausePurgeTimerRef = useRef<number | null>(null);
  const autoResumeTimerRef = useRef<number | null>(null);
  const watchdogTimerRef = useRef<number | null>(null);
  const watchdogCountdownRef = useRef<number | null>(null);
  const audioPrimedRef = useRef<boolean>(false);
  const resolveAbortRef = useRef<AbortController | null>(null);
  const triedVideoIdsRef = useRef<string[]>([]);
  const lastTimingSyncRef = useRef<number>(0);
  const lastSessionSaveRef = useRef<number>(0);
  const resolvedDurationRef = useRef<number>(0);
  const userPausedRef = useRef<boolean>(false);
  const playRequestIdRef = useRef<number>(0);
  const playAlternateFnRef = useRef<() => Promise<void>>(async () => {});

  const queueRef = useRef<Track[]>(queue);
  const queueIndexRef = useRef<number>(queueIndex);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const currentTimeRef = useRef<number>(currentTime);
  const durationRef = useRef<number>(duration);
  const shuffleRef = useRef<boolean>(shuffle);
  const repeatRef = useRef<RepeatMode>(repeat);
  const eqEnabledRef = useRef<boolean>(eqEnabled);
  const eqGainsRef = useRef<[number, number, number, number, number]>(eqGains);
  const eq10GainsRef = useRef<number[]>(eq10Gains);
  const dspProRef = useRef<DspProState>(dspPro);
  const abLoopRef = useRef<ABLoopState>({ enabled: false, pointASec: null, pointBSec: null });
  const sleepTimerModeRef = useRef<SleepTimerMinutes>(sleepTimerMinutes);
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

  queueRef.current = queue;
  queueIndexRef.current = queueIndex;
  isPlayingRef.current = isPlaying;
  currentTimeRef.current = currentTime;
  durationRef.current = duration;
  shuffleRef.current = shuffle;
  repeatRef.current = repeat;
  eqEnabledRef.current = eqEnabled;
  eqGainsRef.current = eqGains;
  eq10GainsRef.current = eq10Gains;
  dspProRef.current = dspPro;
  sleepTimerModeRef.current = sleepTimerMinutes;
  const abLoop = normalizeABLoop(abPointA, abPointB, duration);
  abLoopRef.current = abLoop;
  volumeRef.current = volume;
  extraDataSaverRef.current = extraDataSaver;
  onTrackStartedRef.current = onTrackStarted;

  const getActiveHtmlAudio = useCallback((): HTMLAudioElement | null => {
    if (activeChannelRef.current === 'dsp') return dspAudioRef.current;
    if (activeChannelRef.current === 'direct') return directAudioRef.current;
    return null;
  }, []);

  const syncDspProNodes = useCallback((state: DspProState) => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Bass Boost (lowshelf 80 Hz)
    if (bassBoostNodeRef.current) {
      bassBoostNodeRef.current.gain.setTargetAtTime(
        Math.max(0, Math.min(12, state.bassBoostDb)),
        now,
        0.02
      );
    }

    // 2. Lo-Fi Radio filter
    if (lofiFilterNodeRef.current) {
      if (state.lofiRadioEnabled) {
        lofiFilterNodeRef.current.type = 'lowpass';
        lofiFilterNodeRef.current.frequency.setTargetAtTime(2600, now, 0.03);
        lofiFilterNodeRef.current.Q.setTargetAtTime(1.4, now, 0.03);
      } else {
        lofiFilterNodeRef.current.type = 'lowpass';
        lofiFilterNodeRef.current.frequency.setTargetAtTime(20000, now, 0.03);
        lofiFilterNodeRef.current.Q.setTargetAtTime(0.7, now, 0.03);
      }
    }

    // 3. Karaoke Vocal Remover (stereo center-channel phase cancellation + mid vocal dip)
    const duckNorm = Math.max(0, Math.min(1, state.vocalDucking / 100));
    if (karaokeCrossGainLRef.current && karaokeCrossGainRRef.current) {
      const cancelAmt = -duckNorm * 0.85;
      karaokeCrossGainLRef.current.gain.setTargetAtTime(cancelAmt, now, 0.025);
      karaokeCrossGainRRef.current.gain.setTargetAtTime(cancelAmt, now, 0.025);
    }
    if (vocalNotchNodeRef.current) {
      vocalNotchNodeRef.current.gain.setTargetAtTime(-duckNorm * 7.5, now, 0.025);
    }

    // 4. Reverb (ConvolverNode with procedural IR + wet/dry mix)
    if (convolverNodeRef.current && convolverRoomRef.current !== state.reverbRoom) {
      convolverRoomRef.current = state.reverbRoom;
      const ir = generateImpulseResponseSamples(ctx.sampleRate, state.reverbRoom);
      const buf = ctx.createBuffer(2, ir.length, ctx.sampleRate);
      buf.getChannelData(0).set(ir.left);
      buf.getChannelData(1).set(ir.right);
      convolverNodeRef.current.buffer = buf;
    }
    if (reverbDryGainRef.current && reverbWetGainRef.current) {
      const wet = Math.max(0, Math.min(1, state.reverbMix / 100)) * 0.72;
      reverbDryGainRef.current.gain.setTargetAtTime(1 - wet * 0.35, now, 0.03);
      reverbWetGainRef.current.gain.setTargetAtTime(wet, now, 0.03);
    }

    // 5. 8D Audio Spatial Panning LFO
    if (eightDLfoDepthRef.current) {
      const depth = state.eightDEnabled ? Math.max(0.55, Math.min(0.92, (state.spatialWidth || 85) / 100)) : 0;
      eightDLfoDepthRef.current.gain.setTargetAtTime(depth, now, 0.08);
    }
    if (!state.eightDEnabled && eightDPannerRef.current) {
      eightDPannerRef.current.pan.setTargetAtTime(0, now, 0.08);
    }
  }, []);

  const syncEqFilters = useCallback(
    (enabled: boolean, gains10: readonly number[]) => {
      const gains5 = mapTenBandToFiveBandEq(gains10);
      if (nativeEngineRef.current) {
        nativeEngineRef.current.applyEq(enabled ? gains5 : [0, 0, 0, 0, 0]);
      }
      const ctx = audioCtxRef.current;
      const filters = filterNodesRef.current;
      if (!ctx || filters.length !== 10) return;
      const now = ctx.currentTime;
      filters.forEach((filter, idx) => {
        filter.gain.setTargetAtTime(enabled ? (gains10[idx] ?? 0) : 0, now, 0.015);
      });
    },
    []
  );

  const ensureWebAudioGraph = useCallback(() => {
    const audio = dspAudioRef.current;
    if (!audio) return;

    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audio);

      // Real 10-Band Equalizer (32, 64, 125, 250, 500, 1k, 2k, 4k, 8k, 16k Hz)
      const filters = EQ_10_BAND_FREQUENCIES.map((freq, idx) => {
        const node = ctx.createBiquadFilter();
        node.type = idx === 0 ? 'lowshelf' : idx === 9 ? 'highshelf' : 'peaking';
        node.frequency.value = freq;
        node.Q.value = idx === 0 || idx === 9 ? 0.7 : 1.4;
        node.gain.value = eqEnabledRef.current ? (eq10GainsRef.current[idx] ?? 0) : 0;
        return node;
      });

      // Bass Boost (80Hz lowshelf)
      const bassBoost = ctx.createBiquadFilter();
      bassBoost.type = 'lowshelf';
      bassBoost.frequency.value = 80;
      bassBoost.gain.value = dspProRef.current.bassBoostDb;

      // Lo-Fi Radio filter
      const lofiFilter = ctx.createBiquadFilter();
      lofiFilter.type = 'lowpass';
      lofiFilter.frequency.value = dspProRef.current.lofiRadioEnabled ? 2600 : 20000;

      // Karaoke Vocal Remover: center-channel phase cancellation + 1.2kHz vocal dip
      const vocalNotch = ctx.createBiquadFilter();
      vocalNotch.type = 'peaking';
      vocalNotch.frequency.value = 1200;
      vocalNotch.Q.value = 1.1;
      vocalNotch.gain.value = 0;

      const splitter = ctx.createChannelSplitter(2);
      const merger = ctx.createChannelMerger(2);
      const crossL = ctx.createGain();
      const crossR = ctx.createGain();
      crossL.gain.value = 0;
      crossR.gain.value = 0;

      // Parallel Reverb Convolver (Room / Hall / Studio)
      const convolver = ctx.createConvolver();
      const ir = generateImpulseResponseSamples(ctx.sampleRate, dspProRef.current.reverbRoom);
      const irBuf = ctx.createBuffer(2, ir.length, ctx.sampleRate);
      irBuf.getChannelData(0).set(ir.left);
      irBuf.getChannelData(1).set(ir.right);
      convolver.buffer = irBuf;
      convolverRoomRef.current = dspProRef.current.reverbRoom;

      const dryGain = ctx.createGain();
      const wetGain = ctx.createGain();
      dryGain.gain.value = 1;
      wetGain.gain.value = 0;

      const reverbSum = ctx.createGain();

      // 8D Audio Spatial Panner + Smooth Sine LFO
      const panner =
        typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.18;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 0;
      if (panner) {
        lfo.connect(lfoDepth);
        lfoDepth.connect(panner.pan);
        lfo.start();
      }

      // Wire chain: source -> 10-band EQ -> bassBoost -> lofiFilter -> vocalNotch -> karaoke matrix -> dry/wet reverb -> 8D panner -> GainNode (boost) -> DynamicsCompressorNode (limiter) -> AnalyserNode -> destination
      let prevNode: AudioNode = source;
      for (const f of filters) {
        prevNode.connect(f);
        prevNode = f;
      }
      prevNode.connect(bassBoost);
      bassBoost.connect(lofiFilter);
      lofiFilter.connect(vocalNotch);

      vocalNotch.connect(splitter);
      splitter.connect(merger, 0, 0);
      splitter.connect(merger, 1, 1);
      splitter.connect(crossL, 1);
      crossL.connect(merger, 0, 0);
      splitter.connect(crossR, 0);
      crossR.connect(merger, 0, 1);

      merger.connect(dryGain);
      dryGain.connect(reverbSum);
      merger.connect(convolver);
      convolver.connect(wetGain);
      wetGain.connect(reverbSum);

      const tailInput: AudioNode = panner ? (reverbSum.connect(panner), panner) : reverbSum;
      const boosterChain = attachBoosterChain(
        ctx,
        tailInput,
        ctx.destination,
        boostPercentRef.current
      );
      boostGainNodeRef.current = boosterChain.gainNode;
      boostLimiterNodeRef.current = boosterChain.limiterNode;
      const meterAnalyser = boosterChain.meterAnalyser as unknown as AnalyserNode;

      audioCtxRef.current = ctx;
      sourceNodeRef.current = source;
      filterNodesRef.current = filters;
      bassBoostNodeRef.current = bassBoost;
      lofiFilterNodeRef.current = lofiFilter;
      vocalNotchNodeRef.current = vocalNotch;
      karaokeCrossGainLRef.current = crossL;
      karaokeCrossGainRRef.current = crossR;
      convolverNodeRef.current = convolver;
      reverbDryGainRef.current = dryGain;
      reverbWetGainRef.current = wetGain;
      eightDPannerRef.current = panner;
      eightDLfoDepthRef.current = lfoDepth;
      analyserRef.current = meterAnalyser;

      syncDspProNodes(dspProRef.current);
    }

    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
  }, [syncDspProNodes]);

  const stopAndPurgeAudioElement = useCallback((el: HTMLAudioElement | null) => {
    if (!el) return;
    el.pause();
    el.removeAttribute('src');
    el.load();
  }, []);

  const clearWatchdog = useCallback(() => {
    if (watchdogTimerRef.current !== null) {
      window.clearTimeout(watchdogTimerRef.current);
      watchdogTimerRef.current = null;
    }
    if (watchdogCountdownRef.current !== null) {
      window.clearInterval(watchdogCountdownRef.current);
      watchdogCountdownRef.current = null;
    }
    setLoadingRemainingSec(null);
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
      ytContainerRef.current.style.left = '-9999px';
      ytContainerRef.current.style.top = '0px';
      ytContainerRef.current.style.width = '200px';
      ytContainerRef.current.style.height = '200px';
      ytContainerRef.current.style.zIndex = '-1';
      ytContainerRef.current.style.pointerEvents = 'none';
      ytContainerRef.current.style.display = 'none';
    }
    try {
      if (ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.stopVideo();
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
        container.style.borderRadius = '0';
        container.style.overflow = 'hidden';
        container.style.boxShadow = 'none';
        container.style.border = 'none';
        container.style.background = '#090909';
        container.style.pointerEvents = 'none';
        container.style.display = activeChannelRef.current === 'youtube' ? 'block' : 'none';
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
        container.style.borderRadius = style.borderRadius || '0px';
        container.style.overflow = 'hidden';
        container.style.boxShadow = 'none';
        container.style.border = 'none';
        container.style.background = '#090909';
        container.style.pointerEvents = 'auto';
        container.style.display = activeChannelRef.current === 'youtube' ? 'block' : 'none';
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
    (reqId: number) => {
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
          // -1 = UNSTARTED, 5 = CUED -> Browser/iframe blocked autoplay (treat as normal state!)
          if (state === -1 || state === 5 || state === undefined) {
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
      }, 2000);
    },
    [clearWatchdog, clearYtAutoplayTimer]
  );

  const ensureYouTubePlayer = useCallback(
    async (
      videoId: string,
      reqId: number,
      ytApiTimeoutMs = 10_000,
      ytInitTimeoutMs = 12_000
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
        applyIframeAllowAttr(ytPlayerRef.current);
        try {
          // Universal autoplay flow: mute -> playVideo -> unMute immediately on PLAYING
          ytPlayerRef.current.mute?.();
        } catch {
          // Ignore
        }
        ytPlayerRef.current.loadVideoById({ videoId, suggestedQuality: 'small' });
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
                nextTrackFnRef.current();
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

  const syncMediaSessionPosition = useCallback(
    (overridePos?: number, overrideDur?: number) => {
      const live = readLiveTiming();
      const pos = overridePos !== undefined ? overridePos : live.position;
      const dur =
        overrideDur !== undefined
          ? getBestDuration(activeTrackRef.current, {
              audioDuration: overrideDur,
              resolvedDuration: resolvedDurationRef.current,
            })
          : live.duration;
      updateMediaSessionPositionState(pos, dur, 1);
    },
    [readLiveTiming]
  );

  const updateMediaSessionMetadata = useCallback((track: Track, localArtworkSrc: string | null) => {
    setMediaSessionMetadata(track, localArtworkSrc);
  }, []);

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

    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.close().catch(() => {});
      } catch {
        // Ignore
      }
      audioCtxRef.current = null;
      sourceNodeRef.current = null;
      filterNodesRef.current = [];
      analyserRef.current = null;
    }

    if (activeChannelRef.current !== 'native') {
      clearMediaSession();
    }
  }, [
    cleanupObjectUrls,
    clearAutoResumeTimer,
    clearPausePurgeTimer,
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
      if (t.streamUrl && /^https?:\/\//i.test(t.streamUrl)) item.streamUrl = t.streamUrl;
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
      setCurrentTime(Math.max(0, snap.positionMs / 1000));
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
          let dismissed = false;
          try {
            dismissed = localStorage.getItem('takt_battery_prompt_dismissed_v1') === '1';
          } catch {
            dismissed = false;
          }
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
      setIsLoading(true);
      setCurrentTrack(track);
      activeTrackRef.current = track;
      setCurrentTime(0);
      const initialDuration = getBestDuration(track);
      setDuration(initialDuration);
      setAmbientColor(track.dominantColor || getTrackFallbackColor(track.id));
      setLyrics(null);
      setLyricsLoading(true);

      onTrackStartedRef.current?.(track);

      // Configurable adaptive watchdog with smooth countdown (or unlimited with manual Cancel button)
      if (totalWatchdogMs !== null && totalWatchdogSec !== null) {
        const deadlineAt = Date.now() + totalWatchdogMs;
        setLoadingRemainingSec(totalWatchdogSec);
        watchdogCountdownRef.current = window.setInterval(() => {
          if (reqId !== playRequestIdRef.current) return;
          const rem = Math.max(0, Math.ceil((deadlineAt - Date.now()) / 1000));
          setLoadingRemainingSec(rem);
        }, 500);

        watchdogTimerRef.current = window.setTimeout(() => {
          if (reqId !== playRequestIdRef.current) return;
          abortController.abort();
          clearWatchdog();
          setIsLoading(false);
          setIsPlaying(false);
          setLoadingTimedOut(true);
          setPlaybackStatusText('');
          setMediaSessionPlaybackState('paused');
          setError(
            `Waktu tunggu habis (${totalWatchdogSec} dtk). Sumber audio sedang lambat — coba lagi, tambah waktu, atau putar versi lain.`
          );
        }, totalWatchdogMs);
      } else {
        setLoadingRemainingSec(null);
      }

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
        activeChannelRef.current = channel;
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
            activeChannelRef.current = 'native';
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
            activeChannelRef.current = 'dsp';
            setActiveEngineKind('web');
          }
        }

        // Before entering Web playback, ensure native Android engine is paused so two engines never overlap
        if (activeChannelRef.current === 'native' && nativeEngineRef.current) {
          await nativeEngineRef.current.pauseAndRelease().catch((e) => {
            diagLog('native-android', 'warn', 'NATIVE_PAUSE_ON_SWITCH_FAIL', String(e));
          });
          activeChannelRef.current = 'dsp';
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
          setProviderLabel('Web · TAKT Studio');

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
        let serverPlayableUrl: string | null = null;
        let serverResolvedDuration = track.duration;
        let serverProviderLabel = 'TAKT Server';

        if (!alreadyLockedToYouTube) {
          // If track already has a direct non-YouTube stream URL (Audius/Jamendo/Archive/Radio), use it directly
          if (track.streamUrl && track.source !== 'youtube' && /^https?:\/\//i.test(track.streamUrl)) {
            serverPlayableUrl = track.streamUrl;
            serverProviderLabel = track.providerId || 'Direct Stream';
          } else if (track.videoId) {
            setPlaybackStatusText('Menghubungkan stream server...');
            const serverAbort = new AbortController();
            const onOuterAbort = () => serverAbort.abort();
            abortController.signal.addEventListener('abort', onOuterAbort, { once: true });
            const serverTimer = window.setTimeout(() => serverAbort.abort(), 6000);
            try {
              const params = new URLSearchParams({
                videoId: track.videoId,
                quality: audioQualityRef.current === 'high' ? 'high' : audioQualityRef.current === 'low' ? 'low' : 'normal',
                title: track.title,
                artist: track.artist,
              });
              const res = await fetch(apiUrl(`/api/resolve-full-stream?${params.toString()}`), {
                signal: serverAbort.signal,
              });
              if (res.ok) {
                const json = (await res.json()) as {
                  engine?: string;
                  playableUrl?: string | null;
                  streamUrl?: string | null;
                  directBrowserUrl?: string | null;
                  duration?: number;
                  providerLabel?: string;
                };
                const candidateUrl = json.playableUrl || json.streamUrl || json.directBrowserUrl || null;
                if (candidateUrl && json.engine !== 'youtube-iframe') {
                  serverPlayableUrl = candidateUrl.startsWith('/api/')
                    ? apiUrl(candidateUrl)
                    : candidateUrl;
                  if (typeof json.duration === 'number' && json.duration > 0) {
                    serverResolvedDuration = json.duration;
                  }
                  serverProviderLabel = json.providerLabel || 'TAKT Server';
                }
              }
            } catch {
              // 6s timeout or server unavailable -> lock cleanly to official YouTube IFrame below
            } finally {
              window.clearTimeout(serverTimer);
              abortController.signal.removeEventListener('abort', onOuterAbort);
            }
          } else {
            // Non-YouTube track without videoId -> resolve once with 6s cap
            try {
              const resolved = await resolveFullPlayback(
                track,
                audioQualityRef.current,
                abortController.signal,
                { providerMs: 5500, raceMs: 6000 }
              );
              if (resolved.engine === 'html-audio' && (resolved.playableUrl || resolved.directBrowserUrl)) {
                const rawUrl = resolved.playableUrl || resolved.directBrowserUrl!;
                serverPlayableUrl = rawUrl.startsWith('/api/') ? apiUrl(rawUrl) : rawUrl;
                serverResolvedDuration = resolved.resolvedDuration || track.duration;
                serverProviderLabel = resolved.providerLabel;
              }
            } catch {
              // Fall through cleanly
            }
          }
        }

        if (reqId !== playRequestIdRef.current) return;

        setPlaybackOrigin('stream');
        activeOriginRef.current = 'stream';
        if (serverResolvedDuration && serverResolvedDuration > 0) {
          resolvedDurationRef.current = serverResolvedDuration;
          setDuration(serverResolvedDuration);
          syncMediaSessionPosition(0, serverResolvedDuration);
        }

        // Attempt HTML5 Audio ONCE when server stream succeeded
        if (serverPlayableUrl) {
          setProviderLabel(serverProviderLabel);
          activeStreamUrlForCacheRef.current = serverPlayableUrl;
          const targetEl = dspAudioRef.current || directAudioRef.current;
          const targetChan: 'dsp' | 'direct' = dspAudioRef.current ? 'dsp' : 'direct';
          if (targetEl) {
            setPlaybackStatusText(`Memutar via ${serverProviderLabel}...`);
            const ok = await playHtmlAudio(targetEl, targetChan, serverPlayableUrl, serverResolvedDuration);
            if (ok) return;
          }
          void invalidateCachedResolvedStream(track.id);
        }

        // Permanent Lock to Official YouTube IFrame (ytPlayerRef) until track ends
        const ytId = track.videoId;
        if (ytId) {
          youtubeLockedTrackIdRef.current = track.id;
          activeChannelRef.current = 'youtube';
          setDspMode('direct');
          setProviderLabel('YouTube Audio');
          setPlaybackStatusText('Memuat YouTube...');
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
      stopAndPurgeAudioElement,
      stopYouTubeEngine,
      syncMediaSessionPosition,
      toNativeQueueItem,
      updateMediaSessionMetadata,
    ]
  );

  const retryCurrentTrack = useCallback(async () => {
    const track = activeTrackRef.current;
    if (!track) return;
    await invalidateCachedResolvedStream(track.id);
    await loadAndPlayInternal(track, false, 0);
  }, [loadAndPlayInternal]);

  const cancelPlaybackLoading = useCallback(() => {
    playRequestIdRef.current += 1;
    userPausedRef.current = true;
    clearWatchdog();
    clearYtAutoplayTimer();
    if (resolveAbortRef.current) {
      resolveAbortRef.current.abort();
      resolveAbortRef.current = null;
    }
    setIsLoading(false);
    setLoadingTimedOut(false);
    setPlaybackStatusText('');
    setMediaSessionPlaybackState('paused');
  }, [clearWatchdog, clearYtAutoplayTimer]);

  const extendLoadingTimeout = useCallback(
    async (extraSec = 30) => {
      const track = activeTrackRef.current;
      if (!track) return;
      await invalidateCachedResolvedStream(track.id);
      await loadAndPlayInternal(track, false, Math.max(10, extraSec));
    },
    [loadAndPlayInternal]
  );

  const playAlternateVersion = useCallback(async () => {
    const track = activeTrackRef.current;
    if (!track) return;
    setError(null);
    setLoadingTimedOut(false);
    setIsLoading(true);
    setPlaybackStatusText('Mencari versi lain lagu ini...');
    const altBudget = computeAdaptiveTimeouts(loadTimeoutSecRef.current);

    // Clean noisy YouTube title tokens into 3-4 core words for accurate alternate search
    const coreWords = track.title
      .replace(/[\(\[][^\)\]]*[\)\]]/g, ' ')
      .replace(
        /\b(full\s*song|viral|tiktok|tik\s*tok|202\d|official|video|music|audio|lyrics?|lirik|hd|4k|mv|slowed|slow\s*bass|full\s*bass|terbaru|remix|jedag\s*jedug)\b/gi,
        ' '
      )
      .replace(/[^a-zA-Z0-9\u00c0-\u024f\s]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter((w) => w.length >= 2)
      .slice(0, 4)
      .join(' ');

    const cleanedTrack: Track = {
      ...track,
      title: coreWords || track.title,
    };

    // Record failed current ID & videoId so "Putar versi lain" NEVER repeats failed candidates in session
    if (!triedVideoIdsRef.current.includes(track.id)) {
      triedVideoIdsRef.current.push(track.id);
    }
    if (track.videoId && !triedVideoIdsRef.current.includes(track.videoId)) {
      triedVideoIdsRef.current.push(track.videoId);
    }
    markTrackResolveFailed(track.id, 'USER_REQUESTED_ALTERNATE');

    try {
      const alts = await withTimeout(
        findAlternateVersions(cleanedTrack, triedVideoIdsRef.current),
        altBudget.alternateSearchMs,
        'find-alternate'
      );
      const fresh = alts.filter(
        (t) =>
          !triedVideoIdsRef.current.includes(t.id) &&
          (!t.videoId || !triedVideoIdsRef.current.includes(t.videoId))
      );
      if (fresh.length > 0) {
        const chosen = fresh[0];
        triedVideoIdsRef.current.push(chosen.id);
        if (chosen.videoId) triedVideoIdsRef.current.push(chosen.videoId);
        youtubeLockedTrackIdRef.current = null;
        setQueue((prev) =>
          prev.map((item, idx) => (idx === queueIndexRef.current ? chosen : item))
        );
        await loadAndPlayInternal(chosen, true);
        return;
      }
      setIsLoading(false);
      setPlaybackStatusText('');
      setError('Versi alternatif baru tidak ditemukan. Coba cari judul lain di menu Eksplorasi.');
    } catch {
      setIsLoading(false);
      setPlaybackStatusText('');
      setError('Gagal mencari versi alternatif. Periksa koneksi jaringan.');
    }
  }, [loadAndPlayInternal]);

  playAlternateFnRef.current = playAlternateVersion;

  const playTrack = useCallback(
    async (track: Track, contextList?: Track[]) => {
      const sameContext =
        !contextList ||
        (contextList.length === queueRef.current.length &&
          contextList.every((t, i) => t.id === queueRef.current[i]?.id));

      if (contextList && contextList.length > 0) {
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
      do {
        nextIdx = Math.floor(Math.random() * list.length);
      } while (nextIdx === queueIndexRef.current);
    } else {
      nextIdx = queueIndexRef.current + 1;
      if (nextIdx >= list.length) {
        if (repeatRef.current === 'all') {
          nextIdx = 0;
        } else if (onQueueEndedRef.current && activeTrackRef.current) {
          // K1 Auto-Radio: seamlessly fetch & append similar tracks when queue ends!
          setPlaybackStatusText('Auto-Radio mencari lagu serupa...');
          try {
            const radioTracks = await withTimeout(
              onQueueEndedRef.current(activeTrackRef.current),
              5500,
              'auto-radio'
            );
            const existingIds = new Set(list.map((t) => t.id));
            const fresh = radioTracks.filter((t) => !existingIds.has(t.id));
            if (fresh.length > 0) {
              const merged = [...list, ...fresh];
              setQueue(merged);
              const targetIdx = list.length;
              setQueueIndex(targetIdx);
              await loadAndPlayInternal(merged[targetIdx]);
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
        } else {
          userPausedRef.current = true;
          setIsPlaying(false);
          setMediaSessionPlaybackState('paused');
          syncMediaSessionPosition();
          return;
        }
      }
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

    let prevIdx = queueIndexRef.current - 1;
    if (prevIdx < 0) {
      prevIdx = repeatRef.current === 'all' ? list.length - 1 : 0;
    }
    setQueueIndex(prevIdx);
    await loadAndPlayInternal(list[prevIdx]);
  }, [getActiveHtmlAudio, loadAndPlayInternal, syncMediaSessionPosition]);

  prevTrackFnRef.current = prevTrack;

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
    setCurrentTime(0);
    setMediaSessionPlaybackState('none');
    updateMediaSessionPositionState(0, durationRef.current || 0, 1);
  }, [clearAutoResumeTimer, clearPausePurgeTimer, getActiveHtmlAudio, stopAndPurgeAudioElement]);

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
      setCurrentTime(clamped);

      if (activeChannelRef.current === 'native' && nativeEngineRef.current) {
        nativeEngineRef.current.seekTo(clamped * 1000);
        return;
      }

      if (activeChannelRef.current === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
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
    const clamped = Math.max(0.75, Math.min(2.5, Number(rate) || 1));
    setPlaybackRateState(clamped);
    playbackRateRef.current = clamped;
    if (nativeEngineRef.current) nativeEngineRef.current.setRate(clamped);
    if (dspAudioRef.current) {
      dspAudioRef.current.playbackRate = clamped;
      try {
        (dspAudioRef.current as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
      } catch {
        // Ignore
      }
    }
    if (directAudioRef.current) {
      directAudioRef.current.playbackRate = clamped;
      try {
        (directAudioRef.current as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
      } catch {
        // Ignore
      }
    }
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

  const addToQueue = useCallback(
    (track: Track) => {
      const next = addTrackToEnd({ items: queueRef.current, currentIndex: queueIndexRef.current }, track);
      if (next.items === queueRef.current) return;
      setQueue(next.items);
      queueRef.current = next.items;
      if (activeChannelRef.current === 'native' && nativeEngineRef.current) {
        const quality =
          audioQualityRef.current === 'low' || audioQualityRef.current === 'high'
            ? audioQualityRef.current
            : 'normal';
        void nativeEngineRef.current.addToEnd([toNativeQueueItem(track, quality)]);
      }
    },
    [toNativeQueueItem]
  );

  const playNextInQueue = useCallback(
    (track: Track) => {
      const next = insertTrackAfterCurrent(
        { items: queueRef.current, currentIndex: queueIndexRef.current },
        track
      );
      setQueue(next.items);
      queueRef.current = next.items;
      setQueueIndex(next.currentIndex);
      if (activeChannelRef.current === 'native' && nativeEngineRef.current) {
        const quality =
          audioQualityRef.current === 'low' || audioQualityRef.current === 'high'
            ? audioQualityRef.current
            : 'normal';
        void nativeEngineRef.current.insertAfterCurrent(toNativeQueueItem(track, quality));
      }
    },
    [toNativeQueueItem]
  );

  const removeFromQueue = useCallback((index: number) => {
    const res = removeTrackByIndex(
      { items: queueRef.current, currentIndex: queueIndexRef.current },
      index
    );
    if (!res.removed) return;
    setQueue(res.next.items);
    queueRef.current = res.next.items;
    setQueueIndex(res.next.currentIndex);
    if (activeChannelRef.current === 'native' && nativeEngineRef.current) {
      void nativeEngineRef.current.removeByMediaId(res.removed.id);
    }
  }, []);

  const moveQueueItem = useCallback((fromIndex: number, toIndex: number) => {
    const movedTrack = queueRef.current[fromIndex];
    const next = moveTrack(
      { items: queueRef.current, currentIndex: queueIndexRef.current },
      fromIndex,
      toIndex
    );
    if (next.items === queueRef.current) return;
    setQueue(next.items);
    queueRef.current = next.items;
    setQueueIndex(next.currentIndex);
    if (movedTrack && activeChannelRef.current === 'native' && nativeEngineRef.current) {
      void nativeEngineRef.current.moveByMediaId(movedTrack.id, toIndex);
    }
  }, []);

  const clearQueue = useCallback(() => {
    const next = clearQueueKeepCurrent({
      items: queueRef.current,
      currentIndex: queueIndexRef.current,
    });
    setQueue(next.items);
    queueRef.current = next.items;
    setQueueIndex(next.currentIndex);
    if (activeChannelRef.current === 'native' && nativeEngineRef.current) {
      void nativeEngineRef.current.clearKeepCurrent();
    }
  }, []);

  const replaceUpcomingQueue = useCallback((tracks: Track[]) => {
    const next = replaceUpcomingQueueState(
      { items: queueRef.current, currentIndex: queueIndexRef.current },
      tracks
    );
    setQueue(next.items);
    queueRef.current = next.items;
    setQueueIndex(next.currentIndex);
  }, []);

  const deduplicateQueue = useCallback((): number => {
    const { next, removedCount } = deduplicateQueueState({
      items: queueRef.current,
      currentIndex: queueIndexRef.current,
    });
    if (removedCount > 0) {
      setQueue(next.items);
      queueRef.current = next.items;
      setQueueIndex(next.currentIndex);
    }
    return removedCount;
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
        instrumental: chosen.instrumental,
        activeCandidateIndex: index,
      };
    });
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

  const persistEq = useCallback(
    (enabled: boolean, preset: EqPresetId, gains10: number[]) => {
      const gains5 = mapTenBandToFiveBandEq(gains10);
      try {
        localStorage.setItem(
          EQ_STORAGE_KEY,
          JSON.stringify({ enabled, preset, gains: gains5, gains10 })
        );
      } catch {
        // Ignore
      }
      syncEqFilters(enabled, gains10);
    },
    [syncEqFilters]
  );

  const setEqEnabled = useCallback(
    (enabled: boolean) => {
      setEqEnabledState(enabled);
      persistEq(enabled, eqPreset, eq10GainsRef.current);
    },
    [eqPreset, persistEq]
  );

  const setEqBandGain = useCallback(
    (bandIndex: number, gainDb: number) => {
      const clamped = Math.max(-12, Math.min(12, Math.round(gainDb * 2) / 2));
      setEq10Gains((prev) => {
        const next10 = [...prev];
        if (bandIndex >= 0 && bandIndex < 5) {
          next10[bandIndex * 2] = clamped;
          next10[bandIndex * 2 + 1] = clamped;
        }
        const next5 = mapTenBandToFiveBandEq(next10);
        setEqGains(next5);
        setDspPro((d) => ({ ...d, gains10: next10 }));
        persistEq(eqEnabledRef.current, 'custom', next10);
        return next10;
      });
      setEqPreset('custom');
    },
    [persistEq]
  );

  const setEq10BandGain = useCallback(
    (bandIndex: number, gainDb: number) => {
      if (bandIndex < 0 || bandIndex >= 10) return;
      const clamped = Math.max(-12, Math.min(12, Math.round(gainDb * 2) / 2));
      setEq10Gains((prev) => {
        const next10 = [...prev];
        next10[bandIndex] = clamped;
        const next5 = mapTenBandToFiveBandEq(next10);
        setEqGains(next5);
        setDspPro((d) => ({ ...d, gains10: next10 }));
        persistEq(eqEnabledRef.current, 'custom', next10);
        return next10;
      });
      setEqPreset('custom');
    },
    [persistEq]
  );

  const applyEq10Gains = useCallback(
    (gains10: readonly number[], presetId: EqPresetId = 'custom') => {
      const next10 = EQ_10_BAND_FREQUENCIES.map((_, i) => {
        const v = gains10[i] ?? 0;
        return Math.max(-12, Math.min(12, Math.round(v * 2) / 2));
      });
      const next5 = mapTenBandToFiveBandEq(next10);
      setEq10Gains(next10);
      setEqGains(next5);
      setEqPreset(presetId);
      setEqEnabledState(true);
      setDspPro((d) => ({ ...d, gains10: next10 }));
      persistEq(true, presetId, next10);
    },
    [persistEq]
  );

  const applyEqPreset = useCallback(
    (presetId: Exclude<EqPresetId, 'custom'>) => {
      const found = EQ_PRESETS.find((p) => p.id === presetId);
      if (!found) return;
      const next10 = expandFiveToTenBand(found.gains);
      applyEq10Gains(next10, presetId);
    },
    [applyEq10Gains]
  );

  const updateDspPro = useCallback(
    (patch: Partial<DspProState>) => {
      setDspPro((prev) => {
        const next: DspProState = { ...prev, ...patch };
        dspProRef.current = next;
        syncDspProNodes(next);
        if (typeof patch.playbackRate === 'number') {
          setPlaybackRate(patch.playbackRate);
        }
        if (typeof patch.preservePitch === 'boolean') {
          for (const el of [dspAudioRef.current, directAudioRef.current]) {
            if (!el) continue;
            try {
              (el as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch =
                patch.preservePitch;
            } catch {
              // Ignore
            }
          }
        }
        if (patch.gains10 && patch.gains10.length === 10) {
          applyEq10Gains(patch.gains10, 'custom');
        }
        return next;
      });
    },
    [applyEq10Gains, setPlaybackRate, syncDspProNodes]
  );

  const applyDspFxPreset = useCallback(
    (preset: FxPresetId) => {
      const next = applyFxPreset(dspProRef.current, preset);
      dspProRef.current = next;
      setDspPro(next);
      syncDspProNodes(next);
      setPlaybackRate(next.playbackRate);
      for (const el of [dspAudioRef.current, directAudioRef.current]) {
        if (!el) continue;
        try {
          (el as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch =
            next.preservePitch;
        } catch {
          // Ignore
        }
      }
      if (next.gains10.length === 10) {
        applyEq10Gains(next.gains10, 'custom');
      }
    },
    [applyEq10Gains, setPlaybackRate, syncDspProNodes]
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

  const setSleepTimer = useCallback((minutes: SleepTimerMinutes) => {
    setSleepTimerMinutes(minutes);
    if (typeof minutes === 'number') {
      setSleepRemainingSec(minutes * 60);
    } else {
      setSleepRemainingSec(null);
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);
  const getAnalyserNode = useCallback(() => analyserRef.current, []);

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

  /** Live audio MediaStream tapped from the Web Audio graph (null for YouTube/native channels). */
  const getAudioCaptureStream = useCallback((): MediaStream | null => {
    const ctx = audioCtxRef.current;
    const analyser = analyserRef.current;
    if (!ctx || !analyser || typeof ctx.createMediaStreamDestination !== 'function') return null;
    if (activeChannelRef.current !== 'dsp') return null;
    if (!captureDestRef.current || captureDestCtxRef.current !== ctx) {
      try {
        const dest = ctx.createMediaStreamDestination();
        analyser.connect(dest);
        captureDestRef.current = dest;
        captureDestCtxRef.current = ctx;
      } catch {
        return null;
      }
    }
    return captureDestRef.current.stream;
  }, []);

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

  // Poll YouTube Full-Length Engine time & duration cleanly while playing and sync to native/MediaSession
  useEffect(() => {
    if (!isPlaying || activeChannelRef.current !== 'youtube') return;
    let lastYtDuration = durationRef.current;
    const interval = window.setInterval(() => {
      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          const t = ytPlayerRef.current.getCurrentTime();
          const d = ytPlayerRef.current.getDuration();
          const bestDur = getBestDuration(activeTrackRef.current, {
            youtubeDuration: d,
            resolvedDuration: resolvedDurationRef.current,
          });
          if (Number.isFinite(t) && t >= 0) {
            if (shouldTriggerABLoop(t, abLoopRef.current) && abLoopRef.current.pointASec !== null) {
              ytPlayerRef.current.seekTo(abLoopRef.current.pointASec, true);
              setCurrentTime(abLoopRef.current.pointASec);
            } else {
              setCurrentTime(t);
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
    }, 300);
    return () => window.clearInterval(interval);
  }, [isPlaying, syncMediaSessionPosition]);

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
        // Real A-B Loop enforcement
        if (
          shouldTriggerABLoop(el.currentTime, abLoopRef.current) &&
          abLoopRef.current.pointASec !== null
        ) {
          el.currentTime = abLoopRef.current.pointASec;
          setCurrentTime(abLoopRef.current.pointASec);
          return;
        }
        setCurrentTime(el.currentTime);
        const bestDur = getBestDuration(activeTrackRef.current, {
          audioDuration: el.duration,
          resolvedDuration: resolvedDurationRef.current,
        });
        if (bestDur > 0) {
          setDuration(bestDur);
        }

        // Smooth crossfade volume envelope when enabled (> 0s)
        const cf = crossfadeSecRef.current;
        const baseVol = volumeRef.current;
        if (cf > 0 && bestDur > cf * 2 + 2) {
          const fadeInWindow = Math.min(2.5, cf);
          const remaining = bestDur - el.currentTime;
          if (el.currentTime < fadeInWindow) {
            const ratio = Math.max(0.2, Math.min(1, el.currentTime / fadeInWindow));
            el.volume = baseVol * ratio;
          } else if (remaining <= cf && remaining >= 0) {
            const ratio = Math.max(0.08, Math.min(1, remaining / cf));
            el.volume = baseVol * ratio;
          } else if (Math.abs(el.volume - baseVol) > 0.02) {
            el.volume = baseVol;
          }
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
        updateMediaSessionPositionState(el.currentTime, bestDur, 1);
      };
      const onSeeked = () => {
        if (activeChannelRef.current !== channel) return;
        const bestDur = getBestDuration(activeTrackRef.current, {
          audioDuration: el.duration,
          resolvedDuration: resolvedDurationRef.current,
        });
        setCurrentTime(el.currentTime);
        lastTimingSyncRef.current = Date.now();
        updateMediaSessionPositionState(el.currentTime, bestDur, 1);
      };
      const onEnded = () => {
        if (activeChannelRef.current !== channel) return;
        if (sleepTimerModeRef.current === 'end-of-track') {
          pausePlaybackFnRef.current();
          setSleepTimerMinutes(null);
          setSleepRemainingSec(null);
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
        setIsLoading(false);
        setIsPlaying(true);
        setMediaSessionPlaybackState('playing');
        const bestDur = getBestDuration(activeTrackRef.current, {
          audioDuration: el.duration,
          resolvedDuration: resolvedDurationRef.current,
        });
        if (bestDur > 0) setDuration(bestDur);
        lastTimingSyncRef.current = Date.now();
        updateMediaSessionPositionState(el.currentTime, bestDur, 1);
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
        try {
          localStorage.setItem(
            LAST_SESSION_STORAGE_KEY,
            JSON.stringify({
              track: currentTrack,
              positionSec: Math.floor(currentTimeRef.current),
              queue: queueRef.current.slice(0, 30),
              savedAt: now,
            })
          );
        } catch {
          // Ignore quota errors
        }
      }

      // Optional K6 Skip Long Silence on intro (< 20s) when DSP analyser is live
      if (
        skipSilenceRef.current &&
        activeChannelRef.current === 'dsp' &&
        analyserRef.current &&
        currentTimeRef.current > 2 &&
        currentTimeRef.current < 20
      ) {
        const buf = new Uint8Array(analyserRef.current.fftSize);
        analyserRef.current.getByteTimeDomainData(buf);
        let sumSq = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / buf.length);
        if (rms < 0.004 && dspAudioRef.current) {
          dspAudioRef.current.currentTime = Math.min(
            dspAudioRef.current.duration || currentTimeRef.current + 1.5,
            dspAudioRef.current.currentTime + 1.5
          );
        }
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [currentTrack, isPlaying, playbackOrigin]);

  // F1: Automatically prefetch resolve for the next 2 tracks in queue while playing!
  useEffect(() => {
    if (!isPlaying || extraDataSaverRef.current || queue.length === 0) return;
    const effQuality = resolveEffectiveQuality(audioQualityRef.current);
    const next1 = queue[queueIndex + 1];
    const next2 = queue[queueIndex + 2];
    if (next1) prefetchResolve(next1, effQuality, extraDataSaverRef.current);
    if (next2) prefetchResolve(next2, effQuality, extraDataSaverRef.current);
  }, [isPlaying, queue, queueIndex]);

  // Sleep Timer countdown with smooth 5-second volume fade-out before pausing
  useEffect(() => {
    if (sleepRemainingSec === null) return;
    const baseVol = volumeRef.current;

    if (sleepRemainingSec <= 0) {
      pausePlayback();
      // Restore base volume on underlying elements so next play is at normal volume
      if (dspAudioRef.current) dspAudioRef.current.volume = baseVol;
      if (directAudioRef.current) directAudioRef.current.volume = baseVol;
      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          ytPlayerRef.current.setVolume(Math.round(baseVol * 100));
        } catch {
          // Ignore
        }
      }
      setSleepTimerMinutes(null);
      setSleepRemainingSec(null);
      return;
    }

    // Smooth 5-second volume fade-out
    if (sleepRemainingSec <= 5) {
      const fadedVol = Math.max(0.02, baseVol * (sleepRemainingSec / 5));
      if (dspAudioRef.current) dspAudioRef.current.volume = fadedVol;
      if (directAudioRef.current) directAudioRef.current.volume = fadedVol;
      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          ytPlayerRef.current.setVolume(Math.round(fadedVol * 100));
        } catch {
          // Ignore
        }
      }
    }

    const timer = window.setTimeout(() => {
      setSleepRemainingSec((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [pausePlayback, sleepRemainingSec]);

  // Prime HTML5 audio elements & AudioContext silently on the first user gesture of the session
  // so Safari/iOS/mobile browsers unlock playback cleanly without rejecting autoplay.
  useEffect(() => {
    if (typeof window === 'undefined' || audioPrimedRef.current) return;
    const primeOnce = () => {
      if (audioPrimedRef.current) return;
      audioPrimedRef.current = true;
      for (const el of [dspAudioRef.current, directAudioRef.current]) {
        if (!el || el.src) continue;
        try {
          el.muted = true;
          el.src = SILENT_PRIME_WAV;
          const p = el.play();
          if (p && typeof p.then === 'function') {
            p.then(() => {
              el.pause();
              el.removeAttribute('src');
              el.muted = false;
            }).catch(() => {
              el.removeAttribute('src');
              el.muted = false;
            });
          } else {
            el.pause();
            el.removeAttribute('src');
            el.muted = false;
          }
        } catch {
          el.muted = false;
        }
      }
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', primeOnce, { once: true, passive: true });
    window.addEventListener('keydown', primeOnce, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', primeOnce);
      window.removeEventListener('keydown', primeOnce);
    };
  }, []);

  // Register OS MediaSession Action Handlers once (Android/iOS Lock Screen & Windows SMTC)
  useEffect(() => {
    return registerMediaSessionHandlers({
      onPlay: () => {
        playPlaybackFnRef.current();
      },
      onPause: () => {
        pausePlaybackFnRef.current();
      },
      onStop: () => {
        stopPlaybackFnRef.current();
      },
      onPreviousTrack: () => {
        prevTrackFnRef.current();
      },
      onNextTrack: () => {
        nextTrackFnRef.current();
      },
      onSeekTo: (seconds) => {
        seekToFnRef.current(seconds);
      },
      onSeekOffset: (deltaSeconds) => {
        const live = readLiveTiming();
        const maxDur = live.duration > 0 ? live.duration : durationRef.current;
        const nextPos = Math.max(
          0,
          maxDur > 0 ? Math.min(maxDur, live.position + deltaSeconds) : live.position + deltaSeconds
        );
        seekToFnRef.current(nextPos);
      },
    });
  }, [readLiveTiming]);

  // Keep Web MediaSession position state synchronized every 1s while playing on Web engines ONLY
  // (Android native Media3 owns its own lock-screen/notification timeline)
  useEffect(() => {
    if (!currentTrack || activeChannelRef.current === 'native') return;
    syncMediaSessionPosition();
    if (!isPlaying) return;
    const interval = window.setInterval(() => {
      if (activeChannelRef.current !== 'native') {
        syncMediaSessionPosition();
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [currentTrack, duration, isPlaying, syncMediaSessionPosition]);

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

  // Cross-platform Audio Lifecycle:
  // - Background: notify native engine (`setForegroundActive(false)`) without pausing audio
  // - Foreground: notify native engine (`setForegroundActive(true)`) & reconcile queue/playback state
  // - App destruction (`beforeunload`): destroy Web engine only; never kill active Media3 native session
  useEffect(() => {
    return subscribeAudioLifecycle({
      onBackground: () => {
        if (nativeEngineRef.current) {
          nativeEngineRef.current.setForegroundActive(false);
        }
        const track = activeTrackRef.current;
        if (!track || activeChannelRef.current === 'native') return;

        if (
          isPlayingRef.current &&
          activeChannelRef.current === 'dsp' &&
          audioCtxRef.current?.state === 'suspended'
        ) {
          audioCtxRef.current.resume().catch(() => {});
        }

        setMediaSessionMetadata(track, currentArtworkUrlRef.current);
        setMediaSessionPlaybackState(isPlayingRef.current ? 'playing' : 'paused');
        syncMediaSessionPosition();
      },
      onForeground: () => {
        if (nativeEngineRef.current) {
          nativeEngineRef.current.setForegroundActive(true);
          if (activeChannelRef.current === 'native') {
            void reconcileWithNative();
            return;
          }
        }
        const track = activeTrackRef.current;
        if (!track) return;

        let enginePlaying = isPlayingRef.current;
        if (activeChannelRef.current === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
          try {
            const PS = window.YT?.PlayerState;
            const state = ytPlayerRef.current.getPlayerState();
            if (PS) {
              enginePlaying = state === PS.PLAYING || state === PS.BUFFERING;
            }
          } catch {
            // Keep ref state
          }
        } else {
          const audio = getActiveHtmlAudio();
          if (audio && audio.src) {
            enginePlaying = !audio.paused && !audio.ended;
          }
        }

        const live = readLiveTiming();
        setIsPlaying(enginePlaying);
        setCurrentTime(live.position);
        if (live.duration > 0) setDuration(live.duration);

        if (
          enginePlaying &&
          activeChannelRef.current === 'dsp' &&
          audioCtxRef.current?.state === 'suspended'
        ) {
          audioCtxRef.current.resume().catch(() => {});
        }

        setMediaSessionMetadata(track, currentArtworkUrlRef.current);
        setMediaSessionPlaybackState(enginePlaying ? 'playing' : 'paused');
        updateMediaSessionPositionState(live.position, live.duration, 1);
      },
      onTerminate: () => {
        destroyWebEngine();
      },
    });
  }, [destroyWebEngine, getActiveHtmlAudio, readLiveTiming, reconcileWithNative, syncMediaSessionPosition]);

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
    try {
      localStorage.setItem('takt_battery_prompt_dismissed_v1', '1');
    } catch {
      // Ignore storage error
    }
  }, [ensureNativeEngine]);

  const dismissBatteryBanner = useCallback(() => {
    setBatteryOptimizationBannerVisible(false);
    try {
      localStorage.setItem('takt_battery_prompt_dismissed_v1', '1');
    } catch {
      // Ignore storage error
    }
  }, []);

  const setBoostPercent = useCallback(
    (rawPercent: number) => {
      const clamped = clampBoostPercent(rawPercent);
      setBoostPercentState(clamped);
      boostPercentRef.current = clamped;
      saveLastBoostPercent(clamped);

      if (nativeEngineRef.current) {
        void nativeEngineRef.current
          .setBoostPercent(clamped)
          .then((res) => {
            if (!res.supported && clamped > 100) {
              setNativeBoostUnsupported(true);
            } else {
              setNativeBoostUnsupported(false);
            }
          })
          .catch(() => {
            if (clamped > 100) {
              setNativeBoostUnsupported(true);
            }
          });
        return;
      }

      if (activeChannelRef.current === 'youtube') {
        return;
      }
      if (!audioCtxRef.current && dspAudioRef.current) {
        ensureWebAudioGraph();
      }
      if (boostGainNodeRef.current && audioCtxRef.current) {
        applyBoosterGainRamp(boostGainNodeRef.current, audioCtxRef.current.currentTime, clamped);
      }
    },
    [ensureWebAudioGraph]
  );

  // Monitor WebAudio DynamicsCompressorNode limiter activity while playing boosted audio
  useEffect(() => {
    if (!isPlaying || boostPercent <= 100 || activeChannelRef.current !== 'dsp') {
      setBoostLimiterActive(false);
      return;
    }
    const timer = window.setInterval(() => {
      setBoostLimiterActive(isLimiterActivelyReducing(boostLimiterNodeRef.current));
    }, 220);
    return () => window.clearInterval(timer);
  }, [boostPercent, isPlaying]);

  // Load optional per-track boost memory from IndexedDB on track change (K22)
  useEffect(() => {
    const trackId = currentTrack?.id;
    if (!trackId) {
      setPerTrackBoostPercent(null);
      return;
    }
    let cancelled = false;
    void getTrackBoostPercent(trackId).then((saved) => {
      if (cancelled) return;
      setPerTrackBoostPercent(saved);
      if (saved !== null) {
        setBoostPercent(saved);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id, setBoostPercent]);

  const toggleSavePerTrackBoost = useCallback(
    async (save: boolean) => {
      const trackId = currentTrack?.id;
      if (!trackId) return;
      if (save) {
        await saveTrackBoostPercent(trackId, boostPercentRef.current);
        setPerTrackBoostPercent(boostPercentRef.current);
      } else {
        await clearTrackBoostPercent(trackId);
        setPerTrackBoostPercent(null);
      }
    },
    [currentTrack?.id]
  );

  const switchToBoostableSource = useCallback(async () => {
    youtubeLockedTrackIdRef.current = null;
    await playAlternateVersion();
  }, [playAlternateVersion]);

  const boostUnsupportedReason = youtubeVideoActive
    ? 'Sumber YouTube IFrame dibatasi keamanan browser sehingga Volume Booster tidak bisa memproses audionya.'
    : nativeBoostUnsupported
      ? 'Perangkat Android ini tidak mendukung efek LoudnessEnhancer (BOOST_UNSUPPORTED).'
      : null;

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
    playNextInQueue,
    removeFromQueue,
    moveQueueItem,
    clearQueue,
    replaceUpcomingQueue,
    deduplicateQueue,
    selectLyricsCandidate,
    jumpToQueueIndex,
    setEqEnabled,
    setEqBandGain,
    setEq10BandGain,
    applyEq10Gains,
    applyEqPreset,
    updateDspPro,
    applyDspFxPreset,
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
  };
}
