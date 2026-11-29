import { useCallback, useEffect, useRef, useState } from 'react';
import { synthesizeStudioTrackBlob } from '../audio/builtinCatalog';
import { getOfflineBlob } from '../db/offlineStore';
import { apiUrl } from '../lib/api';
import {
  clearMediaSession,
  getBestDuration,
  registerAndroidMediaCommandBridge,
  registerMediaSessionHandlers,
  setMediaSessionMetadata,
  setMediaSessionPlaybackState,
  subscribeAudioLifecycle,
  syncAndroidNativeMedia,
  updateMediaSessionPositionState,
} from '../lib/mediaLifecycle';
import { fetchTrackLyrics, resolveFullPlayback } from '../services/musicEngine';
import {
  EQ_BANDS,
  EQ_PRESETS,
  type EqPresetId,
  type LyricsData,
  type RepeatMode,
  type SleepTimerMinutes,
  type Track,
} from '../types/music';
import type { AudioQuality } from '../utils/appPreferences';
import { extractDominantColor, getTrackFallbackColor } from '../utils/colorAndLyrics';
import { dataTracker } from '../utils/dataTracker';

const EQ_STORAGE_KEY = 'takt_eq_settings_v1';

interface StoredEq {
  enabled: boolean;
  preset: EqPresetId;
  gains: [number, number, number, number, number];
}

function loadStoredEq(): StoredEq {
  try {
    const raw = localStorage.getItem(EQ_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredEq;
      if (Array.isArray(parsed.gains) && parsed.gains.length === 5) {
        return parsed;
      }
    }
  } catch {
    // Default flat
  }
  return {
    enabled: true,
    preset: 'flat',
    gains: [0, 0, 0, 0, 0],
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
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<void> | null = null;

function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve, reject) => {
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
  return ytApiPromise;
}

export type PlaybackOrigin = 'offline' | 'studio' | 'stream' | null;
export type DspMode = 'live' | 'direct';

export interface AudioPlayerController {
  currentTrack: Track | null;
  queue: Track[];
  queueIndex: number;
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
  // EQ
  eqEnabled: boolean;
  eqPreset: EqPresetId;
  eqGains: [number, number, number, number, number];
  // Sleep timer
  sleepTimerMinutes: SleepTimerMinutes;
  sleepRemainingSec: number | null;
  getAnalyserNode: () => AnalyserNode | null;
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
  jumpToQueueIndex: (index: number) => Promise<void>;
  // EQ
  setEqEnabled: (enabled: boolean) => void;
  setEqBandGain: (bandIndex: number, gainDb: number) => void;
  applyEqPreset: (presetId: Exclude<EqPresetId, 'custom'>) => void;
  // Sleep Timer
  setSleepTimer: (minutes: SleepTimerMinutes) => void;
  clearError: () => void;
}

interface UseAudioPlayerOptions {
  extraDataSaver: boolean;
  audioQuality?: AudioQuality;
  crossfadeSec?: number;
  onTrackStarted?: (track: Track) => void;
}

export function useAudioPlayer(options: UseAudioPlayerOptions): AudioPlayerController {
  const { extraDataSaver, audioQuality = 'normal', crossfadeSec = 0, onTrackStarted } = options;
  const initialEq = loadStoredEq();

  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [queueIndex, setQueueIndex] = useState<number>(-1);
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
  const [ambientColor, setAmbientColor] = useState<string>('198, 244, 50');
  const [lyrics, setLyrics] = useState<LyricsData | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [eqEnabled, setEqEnabledState] = useState<boolean>(initialEq.enabled);
  const [eqPreset, setEqPreset] = useState<EqPresetId>(initialEq.preset);
  const [eqGains, setEqGains] = useState<[number, number, number, number, number]>(initialEq.gains);

  const [sleepTimerMinutes, setSleepTimerMinutes] = useState<SleepTimerMinutes>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);

  const audioQualityRef = useRef<AudioQuality>(audioQuality);
  audioQualityRef.current = audioQuality;
  const crossfadeSecRef = useRef<number>(crossfadeSec);
  crossfadeSecRef.current = crossfadeSec;
  const playbackRateRef = useRef<number>(playbackRate);
  playbackRateRef.current = playbackRate;

  // Playback Engines:
  // 1) dspAudioRef (<audio preload="none" crossOrigin="anonymous">) -> Web Audio 5-Band EQ + AnalyserNode
  // 2) directAudioRef (<audio preload="none">) -> Non-CORS direct stream fallback
  // 3) ytPlayerRef (Hidden YouTube Full-Length Audio Engine) -> Complete 3-60+ min YouTube/Remix/DJ/Cover playback
  const dspAudioRef = useRef<HTMLAudioElement | null>(null);
  const directAudioRef = useRef<HTMLAudioElement | null>(null);
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef<boolean>(false);
  const activeChannelRef = useRef<'dsp' | 'direct' | 'youtube'>('dsp');

  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const filterNodesRef = useRef<BiquadFilterNode[]>([]);
  const analyserRef = useRef<AnalyserNode | null>(null);

  const currentObjectUrlRef = useRef<string | null>(null);
  const currentArtworkUrlRef = useRef<string | null>(null);
  const activeTrackRef = useRef<Track | null>(null);
  const activeOriginRef = useRef<PlaybackOrigin>(null);
  const pausedOnlineSrcRef = useRef<{ url: string; time: number } | null>(null);
  const pausePurgeTimerRef = useRef<number | null>(null);
  const autoResumeTimerRef = useRef<number | null>(null);
  const lastTimingSyncRef = useRef<number>(0);
  const resolvedDurationRef = useRef<number>(0);
  const userPausedRef = useRef<boolean>(false);
  const playRequestIdRef = useRef<number>(0);

  const queueRef = useRef<Track[]>(queue);
  const queueIndexRef = useRef<number>(queueIndex);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const currentTimeRef = useRef<number>(currentTime);
  const durationRef = useRef<number>(duration);
  const shuffleRef = useRef<boolean>(shuffle);
  const repeatRef = useRef<RepeatMode>(repeat);
  const eqEnabledRef = useRef<boolean>(eqEnabled);
  const eqGainsRef = useRef<[number, number, number, number, number]>(eqGains);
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
  volumeRef.current = volume;
  extraDataSaverRef.current = extraDataSaver;
  onTrackStartedRef.current = onTrackStarted;

  const getActiveHtmlAudio = useCallback((): HTMLAudioElement | null => {
    if (activeChannelRef.current === 'dsp') return dspAudioRef.current;
    if (activeChannelRef.current === 'direct') return directAudioRef.current;
    return null;
  }, []);

  const syncEqFilters = useCallback(
    (enabled: boolean, gains: [number, number, number, number, number]) => {
      const ctx = audioCtxRef.current;
      const filters = filterNodesRef.current;
      if (!ctx || filters.length !== 5) return;
      const now = ctx.currentTime;
      filters.forEach((filter, idx) => {
        filter.gain.setTargetAtTime(enabled ? gains[idx] : 0, now, 0.015);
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
      const filters = EQ_BANDS.map((band, idx) => {
        const node = ctx.createBiquadFilter();
        node.type = band.type;
        node.frequency.value = band.frequency;
        node.Q.value = band.q;
        node.gain.value = eqEnabledRef.current ? eqGainsRef.current[idx] : 0;
        return node;
      });

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;

      let prevNode: AudioNode = source;
      for (const f of filters) {
        prevNode.connect(f);
        prevNode = f;
      }
      prevNode.connect(analyser);
      analyser.connect(ctx.destination);

      audioCtxRef.current = ctx;
      sourceNodeRef.current = source;
      filterNodesRef.current = filters;
      analyserRef.current = analyser;
    }

    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
  }, []);

  const stopAndPurgeAudioElement = useCallback((el: HTMLAudioElement | null) => {
    if (!el) return;
    el.pause();
    el.removeAttribute('src');
    el.load();
  }, []);

  const stopYouTubeEngine = useCallback(() => {
    try {
      if (ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.stopVideo();
      }
    } catch {
      // Ignore
    }
  }, []);

  const ensureYouTubePlayer = useCallback(async (videoId: string): Promise<YTPlayerInstance> => {
    await loadYouTubeIframeApi();

    if (ytPlayerRef.current && ytReadyRef.current) {
      ytPlayerRef.current.setVolume(Math.round(volumeRef.current * 100));
      ytPlayerRef.current.loadVideoById({ videoId, suggestedQuality: 'small' });
      return ytPlayerRef.current;
    }

    if (!ytContainerRef.current) {
      const wrapper = document.createElement('div');
      wrapper.style.position = 'fixed';
      wrapper.style.width = '1px';
      wrapper.style.height = '1px';
      wrapper.style.bottom = '0';
      wrapper.style.right = '0';
      wrapper.style.opacity = '0.001';
      wrapper.style.pointerEvents = 'none';
      wrapper.style.overflow = 'hidden';
      wrapper.setAttribute('aria-hidden', 'true');
      const mount = document.createElement('div');
      wrapper.appendChild(mount);
      document.body.appendChild(wrapper);
      ytContainerRef.current = wrapper;
    }

    const mountEl = ytContainerRef.current.firstElementChild as HTMLElement;

    return new Promise<YTPlayerInstance>((resolve, reject) => {
      if (!window.YT?.Player) {
        reject(new Error('YouTube Player API belum siap.'));
        return;
      }

      const player = new window.YT.Player(mountEl, {
        width: 200,
        height: 200,
        videoId,
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: (e) => {
            ytPlayerRef.current = e.target;
            ytReadyRef.current = true;
            e.target.setVolume(Math.round(volumeRef.current * 100));
            e.target.playVideo();
            resolve(e.target);
          },
          onStateChange: (e) => {
            if (activeChannelRef.current !== 'youtube') return;
            const PS = window.YT?.PlayerState;
            if (!PS) return;
            if (e.data === PS.PLAYING) {
              setIsPlaying(true);
              setIsLoading(false);
              const rawDur = e.target.getDuration();
              const pos = e.target.getCurrentTime();
              const bestDur = getBestDuration(activeTrackRef.current, {
                youtubeDuration: rawDur,
                resolvedDuration: resolvedDurationRef.current,
              });
              if (bestDur > 0) setDuration(bestDur);
              if (activeTrackRef.current) {
                setMediaSessionMetadata(activeTrackRef.current, currentArtworkUrlRef.current);
                syncAndroidNativeMedia(activeTrackRef.current, true);
              }
              setMediaSessionPlaybackState('playing');
              lastTimingSyncRef.current = Date.now();
              updateMediaSessionPositionState(
                Number.isFinite(pos) ? pos : currentTimeRef.current,
                bestDur,
                1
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
                }, 100);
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
              if (activeTrackRef.current) {
                syncAndroidNativeMedia(activeTrackRef.current, false);
              }
              updateMediaSessionPositionState(
                Number.isFinite(pos) ? pos : currentTimeRef.current,
                bestDur,
                1
              );
            } else if (e.data === PS.BUFFERING) {
              setIsLoading(true);
            } else if (e.data === PS.ENDED) {
              nextTrackFnRef.current();
            }
          },
          onError: () => {
            if (activeChannelRef.current !== 'youtube') return;
            setIsLoading(false);
            setIsPlaying(false);
            setMediaSessionPlaybackState('paused');
            setError('Video ini membatasi pemutaran embed. Silakan pilih versi audio / remix lain.');
          },
        },
      });

      ytPlayerRef.current = player;
    });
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

  const destroyAudioSession = useCallback(() => {
    userPausedRef.current = true;
    playRequestIdRef.current += 1;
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

    syncAndroidNativeMedia(activeTrackRef.current, false);
    clearMediaSession();
  }, [
    cleanupObjectUrls,
    clearAutoResumeTimer,
    clearPausePurgeTimer,
    stopAndPurgeAudioElement,
    stopYouTubeEngine,
  ]);

  const loadAndPlayInternal = useCallback(
    async (track: Track) => {
      const reqId = ++playRequestIdRef.current;
      userPausedRef.current = false;
      clearPausePurgeTimer();
      clearAutoResumeTimer();
      pausedOnlineSrcRef.current = null;
      resolvedDurationRef.current = 0;
      setError(null);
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

        // Strict order: metadata -> timing (reset position=0 + estimated track.duration)
        updateMediaSessionMetadata(track, localArtUrl);
        setMediaSessionPlaybackState('playing');
        syncAndroidNativeMedia(track, true);
        updateMediaSessionPositionState(0, initialDuration, 1);

        if (offlineRecord) {
          const mediaUrl = URL.createObjectURL(offlineRecord.audioBlob);
          currentObjectUrlRef.current = mediaUrl;
          setPlaybackOrigin('offline');
          activeOriginRef.current = 'offline';
          setProviderLabel('Memori Lokal (0 KB)');
          dataTracker.addSavedByLocalBytes(offlineRecord.audioBlob.size);

          const dspEl = dspAudioRef.current;
          if (!dspEl) return;
          ensureWebAudioGraph();
          activeChannelRef.current = 'dsp';
          setDspMode('live');
          dspEl.volume = volumeRef.current;
          dspEl.src = mediaUrl;
          await dspEl.play();
          if (reqId !== playRequestIdRef.current) return;
          setIsPlaying(true);
          setIsLoading(false);
          setMediaSessionPlaybackState('playing');
          syncMediaSessionPosition(0, dspEl.duration || track.duration || 0);
          return;
        }

        // 2. Built-in TAKT Studio Track (0 KB external data)
        if (track.source === 'studio') {
          const wavBlob = synthesizeStudioTrackBlob(track.id);
          if (reqId !== playRequestIdRef.current) return;
          const mediaUrl = URL.createObjectURL(wavBlob);
          currentObjectUrlRef.current = mediaUrl;
          setPlaybackOrigin('studio');
          activeOriginRef.current = 'studio';
          setProviderLabel('TAKT Studio (0 KB)');

          const dspEl = dspAudioRef.current;
          if (!dspEl) return;
          ensureWebAudioGraph();
          activeChannelRef.current = 'dsp';
          setDspMode('live');
          dspEl.volume = volumeRef.current;
          dspEl.src = mediaUrl;
          await dspEl.play();
          if (reqId !== playRequestIdRef.current) return;
          setIsPlaying(true);
          setIsLoading(false);
          setMediaSessionPlaybackState('playing');
          syncMediaSessionPosition(0, dspEl.duration || track.duration || 0);
          return;
        }

        // 3. Online Full-Length Resolution (Piped -> Invidious -> Audius -> Full YouTube Audio Engine)
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setIsLoading(false);
          setIsPlaying(false);
          setMediaSessionPlaybackState('paused');
          setError('Mode offline aktif. Putar lagu yang sudah disimpan di Offline Deck.');
          return;
        }

        const resolved = await resolveFullPlayback(track, audioQualityRef.current);
        if (reqId !== playRequestIdRef.current) return;

        setPlaybackOrigin('stream');
        activeOriginRef.current = 'stream';
        setProviderLabel(resolved.providerLabel);
        if (resolved.resolvedDuration && resolved.resolvedDuration > 0) {
          resolvedDurationRef.current = resolved.resolvedDuration;
          setDuration(resolved.resolvedDuration);
          syncMediaSessionPosition(0, resolved.resolvedDuration);
        }

        // Case A: Direct HTML5 Full Audio Stream (Audius MP3 / Piped / Invidious) with Web Audio 5-Band EQ!
        if (resolved.engine === 'html-audio' && resolved.playableUrl) {
          const finalAudioUrl = apiUrl(resolved.playableUrl);
          const dspEl = dspAudioRef.current;
          if (!dspEl) return;
          ensureWebAudioGraph();
          activeChannelRef.current = 'dsp';
          setDspMode('live');
          dspEl.volume = crossfadeSecRef.current > 0 ? Math.max(0.15, volumeRef.current * 0.3) : volumeRef.current;
          dspEl.playbackRate = playbackRateRef.current;
          dspEl.src = finalAudioUrl;

          try {
            await dspEl.play();
            if (reqId !== playRequestIdRef.current) return;
            setIsPlaying(true);
            setIsLoading(false);
            setMediaSessionPlaybackState('playing');
            syncMediaSessionPosition(
              0,
              dspEl.duration || resolved.resolvedDuration || track.duration || 0
            );
            return;
          } catch {
            // Try direct non-CORS element before falling back to YouTube Full Engine
            if (directAudioRef.current) {
              stopAndPurgeAudioElement(dspEl);
              activeChannelRef.current = 'direct';
              setDspMode('direct');
              directAudioRef.current.volume = volumeRef.current;
              directAudioRef.current.src = finalAudioUrl;
              try {
                await directAudioRef.current.play();
                if (reqId !== playRequestIdRef.current) return;
                setIsPlaying(true);
                setIsLoading(false);
                setMediaSessionPlaybackState('playing');
                syncMediaSessionPosition(
                  0,
                  directAudioRef.current.duration || resolved.resolvedDuration || track.duration || 0
                );
                return;
              } catch {
                // Fall through to YouTube Full Engine if videoId exists
              }
            }
          }
        }

        // Case B: Full-Length YouTube Audio Engine (3-60+ min, zero 30s limit!)
        const ytId = resolved.videoId || track.videoId;
        if (ytId) {
          activeChannelRef.current = 'youtube';
          setDspMode('direct');
          setProviderLabel('YouTube Full Audio');
          await ensureYouTubePlayer(ytId);
          return;
        }

        throw new Error('Tidak dapat memulai audio penuh untuk trek ini.');
      } catch (err) {
        if (reqId !== playRequestIdRef.current) return;
        userPausedRef.current = true;
        setIsLoading(false);
        setIsPlaying(false);
        setMediaSessionPlaybackState('paused');
        setError(
          err instanceof Error
            ? err.message
            : 'Audio tidak dapat diputar saat ini. Coba trek lain.'
        );
      }
    },
    [
      clearAutoResumeTimer,
      clearPausePurgeTimer,
      cleanupObjectUrls,
      ensureWebAudioGraph,
      ensureYouTubePlayer,
      stopAndPurgeAudioElement,
      stopYouTubeEngine,
      syncMediaSessionPosition,
      updateMediaSessionMetadata,
    ]
  );

  const playTrack = useCallback(
    async (track: Track, contextList?: Track[]) => {
      if (contextList && contextList.length > 0) {
        const idx = contextList.findIndex((t) => t.id === track.id);
        if (idx >= 0) {
          setQueue(contextList);
          setQueueIndex(idx);
        } else {
          setQueue([track, ...contextList]);
          setQueueIndex(0);
        }
      } else {
        const existingIdx = queueRef.current.findIndex((t) => t.id === track.id);
        if (existingIdx >= 0) {
          setQueueIndex(existingIdx);
        } else {
          const nextQueue = [...queueRef.current, track];
          setQueue(nextQueue);
          setQueueIndex(nextQueue.length - 1);
        }
      }
      await loadAndPlayInternal(track);
    },
    [loadAndPlayInternal]
  );

  const nextTrack = useCallback(async () => {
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

    if (activeChannelRef.current === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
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
    const clamped = Math.max(0.5, Math.min(2, Number(rate) || 1));
    setPlaybackRateState(clamped);
    playbackRateRef.current = clamped;
    if (dspAudioRef.current) dspAudioRef.current.playbackRate = clamped;
    if (directAudioRef.current) directAudioRef.current.playbackRate = clamped;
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

  const toggleShuffle = useCallback(() => setShuffle((prev) => !prev), []);
  const cycleRepeat = useCallback(() => {
    setRepeat((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  }, []);

  const addToQueue = useCallback((track: Track) => {
    setQueue((prev) => (prev.some((t) => t.id === track.id) ? prev : [...prev, track]));
  }, []);

  const playNextInQueue = useCallback((track: Track) => {
    setQueue((prev) => {
      const filtered = prev.filter((t) => t.id !== track.id);
      const insertAt = Math.min(filtered.length, Math.max(0, queueIndexRef.current + 1));
      return [...filtered.slice(0, insertAt), track, ...filtered.slice(insertAt)];
    });
  }, []);

  const removeFromQueue = useCallback((index: number) => {
    setQueue((prev) => {
      if (index < 0 || index >= prev.length) return prev;
      const next = prev.filter((_, i) => i !== index);
      if (index < queueIndexRef.current) {
        setQueueIndex((qi) => Math.max(0, qi - 1));
      } else if (index === queueIndexRef.current && next.length === 0) {
        setQueueIndex(-1);
      }
      return next;
    });
  }, []);

  const moveQueueItem = useCallback((fromIndex: number, toIndex: number) => {
    setQueue((prev) => {
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.length ||
        toIndex >= prev.length ||
        fromIndex === toIndex
      ) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);

      setQueueIndex((currentIdx) => {
        if (currentIdx === fromIndex) return toIndex;
        if (fromIndex < currentIdx && toIndex >= currentIdx) return currentIdx - 1;
        if (fromIndex > currentIdx && toIndex <= currentIdx) return currentIdx + 1;
        return currentIdx;
      });
      return next;
    });
  }, []);

  const clearQueue = useCallback(() => {
    if (activeTrackRef.current) {
      setQueue([activeTrackRef.current]);
      setQueueIndex(0);
    } else {
      setQueue([]);
      setQueueIndex(-1);
    }
  }, []);

  const jumpToQueueIndex = useCallback(
    async (index: number) => {
      const list = queueRef.current;
      if (index < 0 || index >= list.length) return;
      setQueueIndex(index);
      await loadAndPlayInternal(list[index]);
    },
    [loadAndPlayInternal]
  );

  const persistEq = useCallback(
    (enabled: boolean, preset: EqPresetId, gains: [number, number, number, number, number]) => {
      try {
        localStorage.setItem(EQ_STORAGE_KEY, JSON.stringify({ enabled, preset, gains }));
      } catch {
        // Ignore
      }
      syncEqFilters(enabled, gains);
    },
    [syncEqFilters]
  );

  const setEqEnabled = useCallback(
    (enabled: boolean) => {
      setEqEnabledState(enabled);
      persistEq(enabled, eqPreset, eqGains);
    },
    [eqGains, eqPreset, persistEq]
  );

  const setEqBandGain = useCallback(
    (bandIndex: number, gainDb: number) => {
      const clamped = Math.max(-12, Math.min(12, Math.round(gainDb * 2) / 2));
      setEqGains((prev) => {
        const next = [...prev] as [number, number, number, number, number];
        next[bandIndex] = clamped;
        persistEq(eqEnabledRef.current, 'custom', next);
        return next;
      });
      setEqPreset('custom');
    },
    [persistEq]
  );

  const applyEqPreset = useCallback(
    (presetId: Exclude<EqPresetId, 'custom'>) => {
      const found = EQ_PRESETS.find((p) => p.id === presetId);
      if (!found) return;
      const nextGains = [...found.gains] as [number, number, number, number, number];
      setEqPreset(presetId);
      setEqGains(nextGains);
      setEqEnabledState(true);
      persistEq(true, presetId, nextGains);
    },
    [persistEq]
  );

  const setSleepTimer = useCallback((minutes: SleepTimerMinutes) => {
    setSleepTimerMinutes(minutes);
    setSleepRemainingSec(minutes ? minutes * 60 : null);
  }, []);

  const clearError = useCallback(() => setError(null), []);
  const getAnalyserNode = useCallback(() => analyserRef.current, []);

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
          if (Number.isFinite(t) && t >= 0) setCurrentTime(t);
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

        // If Android/WebView unilaterally paused audio on screen lock or app switch
        // (user did NOT press Pause/Stop), keep isPlaying=true and resume after 100ms
        if (!userPausedRef.current && !el.ended) {
          setIsPlaying(true);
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
              el.play().catch(() => {});
            }
          }, 100);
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
      destroyAudioSession();
    };
  }, [destroyAudioSession]);

  // Live online stream usage counter (~16 KB/s online, 0 KB for IndexedDB Offline / Studio)
  useEffect(() => {
    if (!isPlaying || playbackOrigin !== 'stream') return;
    const interval = window.setInterval(() => {
      dataTracker.addStreamBytes(16000);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isPlaying, playbackOrigin]);

  // Sleep Timer countdown
  useEffect(() => {
    if (sleepRemainingSec === null) return;
    if (sleepRemainingSec <= 0) {
      pausePlayback();
      setSleepTimerMinutes(null);
      setSleepRemainingSec(null);
      return;
    }

    const timer = window.setTimeout(() => {
      setSleepRemainingSec((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [pausePlayback, sleepRemainingSec]);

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

  // Sync metadata & playback status to native Android TaktAudioService FIRST,
  // then immediately push timing (strict order: metadata -> timing)
  useEffect(() => {
    if (!currentTrack) return;
    syncAndroidNativeMedia(currentTrack, isPlaying);
    syncMediaSessionPosition();
  }, [currentTrack, isPlaying, syncMediaSessionPosition]);

  // Keep MediaSession & Android native position state synchronized every 1s while playing
  // (when paused, sends one final position snapshot without starting an interval)
  useEffect(() => {
    if (!currentTrack) return;
    syncMediaSessionPosition();
    if (!isPlaying) return;
    const interval = window.setInterval(() => {
      syncMediaSessionPosition();
    }, 1000);
    return () => window.clearInterval(interval);
  }, [currentTrack, duration, isPlaying, syncMediaSessionPosition]);

  // Receive media button commands ('prev', 'next', 'toggle', 'play', 'pause', 'stop') from Android notification
  useEffect(() => {
    return registerAndroidMediaCommandBridge({
      onPrev: () => {
        prevTrackFnRef.current();
      },
      onNext: () => {
        nextTrackFnRef.current();
      },
      onToggle: () => {
        togglePlayPauseFnRef.current();
      },
      onPlay: () => {
        playPlaybackFnRef.current();
      },
      onPause: () => {
        pausePlaybackFnRef.current();
      },
      onStop: () => {
        stopPlaybackFnRef.current();
      },
      onSeekTo: (seconds) => {
        seekToFnRef.current(seconds);
      },
    });
  }, []);

  // Cross-platform Audio Lifecycle:
  // - Background (visibilitychange, pagehide, blur, Capacitor appStateChange isActive: false):
  //   NEVER pauses audio — keeps playback alive in background & reinforces OS MediaSession notification
  // - Foreground return: reconcile UI & AudioContext with any lock-screen/notification controls
  // - App destruction (beforeunload ONLY): cleanly stop & purge audio + clear MediaSession
  useEffect(() => {
    return subscribeAudioLifecycle({
      onBackground: () => {
        const track = activeTrackRef.current;
        if (!track) return;

        // Keep Web Audio DSP graph active when leaving to Home Screen / switching apps
        if (
          isPlayingRef.current &&
          activeChannelRef.current === 'dsp' &&
          audioCtxRef.current?.state === 'suspended'
        ) {
          audioCtxRef.current.resume().catch(() => {});
        }

        // Reinforce persistent Android/iOS/Desktop MediaSession notification without pausing audio
        setMediaSessionMetadata(track, currentArtworkUrlRef.current);
        setMediaSessionPlaybackState(isPlayingRef.current ? 'playing' : 'paused');
        syncAndroidNativeMedia(track, isPlayingRef.current);
        syncMediaSessionPosition();
      },
      onForeground: () => {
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
        destroyAudioSession();
      },
    });
  }, [destroyAudioSession, getActiveHtmlAudio, readLiveTiming, syncMediaSessionPosition]);

  return {
    currentTrack,
    queue,
    queueIndex,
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
    eqEnabled,
    eqPreset,
    eqGains,
    sleepTimerMinutes,
    sleepRemainingSec,
    getAnalyserNode,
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
    jumpToQueueIndex,
    setEqEnabled,
    setEqBandGain,
    applyEqPreset,
    setSleepTimer,
    clearError,
  };
}
