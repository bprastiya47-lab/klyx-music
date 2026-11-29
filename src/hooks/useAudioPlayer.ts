import { useCallback, useEffect, useRef, useState } from 'react';
import { synthesizeStudioTrackBlob } from '../audio/builtinCatalog';
import { getOfflineBlob } from '../db/offlineStore';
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
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  // Queue
  addToQueue: (track: Track) => void;
  playNextInQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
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
  onTrackStarted?: (track: Track) => void;
}

export function useAudioPlayer(options: UseAudioPlayerOptions): AudioPlayerController {
  const { extraDataSaver, onTrackStarted } = options;
  const initialEq = loadStoredEq();

  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [queueIndex, setQueueIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [volume, setVolumeState] = useState<number>(0.9);
  const [shuffle, setShuffle] = useState<boolean>(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [playbackOrigin, setPlaybackOrigin] = useState<PlaybackOrigin>(null);
  const [providerLabel, setProviderLabel] = useState<string>('');
  const [dspMode, setDspMode] = useState<DspMode>('live');
  const [ambientColor, setAmbientColor] = useState<string>('229, 185, 128');
  const [lyrics, setLyrics] = useState<LyricsData | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [eqEnabled, setEqEnabledState] = useState<boolean>(initialEq.enabled);
  const [eqPreset, setEqPreset] = useState<EqPresetId>(initialEq.preset);
  const [eqGains, setEqGains] = useState<[number, number, number, number, number]>(initialEq.gains);

  const [sleepTimerMinutes, setSleepTimerMinutes] = useState<SleepTimerMinutes>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);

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
  const playRequestIdRef = useRef<number>(0);

  const queueRef = useRef<Track[]>(queue);
  const queueIndexRef = useRef<number>(queueIndex);
  const shuffleRef = useRef<boolean>(shuffle);
  const repeatRef = useRef<RepeatMode>(repeat);
  const eqEnabledRef = useRef<boolean>(eqEnabled);
  const eqGainsRef = useRef<[number, number, number, number, number]>(eqGains);
  const volumeRef = useRef<number>(volume);
  const extraDataSaverRef = useRef<boolean>(extraDataSaver);
  const onTrackStartedRef = useRef(onTrackStarted);
  const nextTrackFnRef = useRef<() => Promise<void>>(async () => {});

  queueRef.current = queue;
  queueIndexRef.current = queueIndex;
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
              const dur = e.target.getDuration();
              if (Number.isFinite(dur) && dur > 0) setDuration(dur);
              if ('mediaSession' in navigator) {
                navigator.mediaSession.playbackState = 'playing';
              }
            } else if (e.data === PS.PAUSED) {
              setIsPlaying(false);
              if ('mediaSession' in navigator) {
                navigator.mediaSession.playbackState = 'paused';
              }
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

  const updateMediaSessionMetadata = useCallback((track: Track, artworkSrc: string | null) => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      const artwork: MediaImage[] = [];
      if (artworkSrc) {
        artwork.push({ src: artworkSrc, sizes: '320x180', type: 'image/jpeg' });
      }
      artwork.push({ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' });
      artwork.push({ src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' });

      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album || `TAKT · ${track.genre}`,
        artwork,
      });
    } catch {
      // Ignore
    }
  }, []);

  const loadAndPlayInternal = useCallback(
    async (track: Track) => {
      const reqId = ++playRequestIdRef.current;
      clearPausePurgeTimer();
      pausedOnlineSrcRef.current = null;
      setError(null);
      setIsLoading(true);
      setCurrentTrack(track);
      activeTrackRef.current = track;
      setCurrentTime(0);
      setDuration(track.duration || 0);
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

        updateMediaSessionMetadata(track, localArtUrl || track.artworkHdUrl || track.artworkUrl);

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
          if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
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
          if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
          return;
        }

        // 3. Online Full-Length Resolution (Piped -> Invidious -> Audius -> Full YouTube Audio Engine)
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setIsLoading(false);
          setIsPlaying(false);
          setError('Mode offline aktif. Putar lagu yang sudah disimpan di Offline Deck.');
          return;
        }

        const resolved = await resolveFullPlayback(track);
        if (reqId !== playRequestIdRef.current) return;

        setPlaybackOrigin('stream');
        activeOriginRef.current = 'stream';
        setProviderLabel(resolved.providerLabel);
        if (resolved.resolvedDuration && resolved.resolvedDuration > 0) {
          setDuration(resolved.resolvedDuration);
        }

        // Case A: Direct HTML5 Full Audio Stream (Audius MP3 / Piped / Invidious) with Web Audio 5-Band EQ!
        if (resolved.engine === 'html-audio' && resolved.playableUrl) {
          const dspEl = dspAudioRef.current;
          if (!dspEl) return;
          ensureWebAudioGraph();
          activeChannelRef.current = 'dsp';
          setDspMode('live');
          dspEl.volume = volumeRef.current;
          dspEl.src = resolved.playableUrl;

          try {
            await dspEl.play();
            if (reqId !== playRequestIdRef.current) return;
            setIsPlaying(true);
            setIsLoading(false);
            if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
            return;
          } catch {
            // Try direct non-CORS element before falling back to YouTube Full Engine
            if (directAudioRef.current) {
              stopAndPurgeAudioElement(dspEl);
              activeChannelRef.current = 'direct';
              setDspMode('direct');
              directAudioRef.current.volume = volumeRef.current;
              directAudioRef.current.src = resolved.playableUrl;
              try {
                await directAudioRef.current.play();
                if (reqId !== playRequestIdRef.current) return;
                setIsPlaying(true);
                setIsLoading(false);
                if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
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
        setIsLoading(false);
        setIsPlaying(false);
        setError(
          err instanceof Error
            ? err.message
            : 'Audio tidak dapat diputar saat ini. Coba trek lain.'
        );
      }
    },
    [
      clearPausePurgeTimer,
      cleanupObjectUrls,
      ensureWebAudioGraph,
      ensureYouTubePlayer,
      stopAndPurgeAudioElement,
      stopYouTubeEngine,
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
      if (activeChannelRef.current === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.seekTo(0, true);
        ytPlayerRef.current.playVideo();
        setIsPlaying(true);
        return;
      }
      const audio = getActiveHtmlAudio();
      if (audio) {
        audio.currentTime = 0;
        await audio.play().catch(() => {});
        setIsPlaying(true);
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
          setIsPlaying(false);
          return;
        }
      }
    }

    setQueueIndex(nextIdx);
    await loadAndPlayInternal(list[nextIdx]);
  }, [getActiveHtmlAudio, loadAndPlayInternal]);

  nextTrackFnRef.current = nextTrack;

  const prevTrack = useCallback(async () => {
    if (currentTime > 3) {
      if (activeChannelRef.current === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.seekTo(0, true);
      } else {
        const audio = getActiveHtmlAudio();
        if (audio) audio.currentTime = 0;
      }
      setCurrentTime(0);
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
  }, [currentTime, getActiveHtmlAudio, loadAndPlayInternal]);

  const togglePlayPause = useCallback(async () => {
    const track = activeTrackRef.current;
    if (!track) return;

    if (activeChannelRef.current === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
      if (isPlaying) {
        ytPlayerRef.current.pauseVideo();
        setIsPlaying(false);
      } else {
        ytPlayerRef.current.playVideo();
        setIsPlaying(true);
      }
      return;
    }

    const audio = getActiveHtmlAudio();
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';

      // DATA SAVER: Release open online stream buffer shortly after pause
      if (activeOriginRef.current === 'stream' && audio.src) {
        const resumeUrl = audio.src;
        const resumeTime = audio.currentTime;
        clearPausePurgeTimer();
        pausePurgeTimerRef.current = window.setTimeout(() => {
          if (audio.paused && activeOriginRef.current === 'stream') {
            pausedOnlineSrcRef.current = { url: resumeUrl, time: resumeTime };
            stopAndPurgeAudioElement(audio);
          }
        }, 2500);
      }
    } else {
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
        if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
      } catch {
        setIsLoading(false);
        setError('Tidak dapat melanjutkan pemutaran.');
      }
    }
  }, [
    clearPausePurgeTimer,
    ensureWebAudioGraph,
    getActiveHtmlAudio,
    isPlaying,
    stopAndPurgeAudioElement,
  ]);

  const seekTo = useCallback(
    (seconds: number) => {
      const clamped = Math.max(0, Math.min(seconds, duration || seconds));
      setCurrentTime(clamped);

      if (activeChannelRef.current === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.seekTo(clamped, true);
        return;
      }

      if (pausedOnlineSrcRef.current) {
        pausedOnlineSrcRef.current.time = clamped;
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
    },
    [duration, getActiveHtmlAudio]
  );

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

  // Poll YouTube Full-Length Engine time & duration cleanly while playing
  useEffect(() => {
    if (!isPlaying || activeChannelRef.current !== 'youtube') return;
    const interval = window.setInterval(() => {
      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          const t = ytPlayerRef.current.getCurrentTime();
          const d = ytPlayerRef.current.getDuration();
          if (Number.isFinite(t) && t >= 0) setCurrentTime(t);
          if (Number.isFinite(d) && d > 0) setDuration(d);
        } catch {
          // Ignore
        }
      }
    }, 300);
    return () => window.clearInterval(interval);
  }, [isPlaying]);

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
        if (Number.isFinite(el.duration) && el.duration > 0) setDuration(el.duration);
      };
      const onLoadedMetadata = () => {
        if (activeChannelRef.current !== channel) return;
        if (Number.isFinite(el.duration) && el.duration > 0) setDuration(el.duration);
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
      };

      el.addEventListener('timeupdate', onTimeUpdate);
      el.addEventListener('loadedmetadata', onLoadedMetadata);
      el.addEventListener('ended', onEnded);
      el.addEventListener('waiting', onWaiting);
      el.addEventListener('playing', onPlaying);

      return () => {
        el.removeEventListener('timeupdate', onTimeUpdate);
        el.removeEventListener('loadedmetadata', onLoadedMetadata);
        el.removeEventListener('ended', onEnded);
        el.removeEventListener('waiting', onWaiting);
        el.removeEventListener('playing', onPlaying);
      };
    };

    const detachDsp = attach(dsp, 'dsp');
    const detachDirect = attach(direct, 'direct');

    return () => {
      detachDsp();
      detachDirect();
      clearPausePurgeTimer();
      stopAndPurgeAudioElement(dsp);
      stopAndPurgeAudioElement(direct);
      stopYouTubeEngine();
      if (ytContainerRef.current) {
        ytContainerRef.current.remove();
        ytContainerRef.current = null;
      }
      cleanupObjectUrls();
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [cleanupObjectUrls, clearPausePurgeTimer, stopAndPurgeAudioElement, stopYouTubeEngine]);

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
      if (activeChannelRef.current === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.pauseVideo();
      } else {
        const audio = getActiveHtmlAudio();
        if (audio) audio.pause();
      }
      setIsPlaying(false);
      setSleepTimerMinutes(null);
      setSleepRemainingSec(null);
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
      return;
    }

    const timer = window.setTimeout(() => {
      setSleepRemainingSec((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [getActiveHtmlAudio, sleepRemainingSec]);

  // Lock Screen & Keyboard Media Keys
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Unsupported
      }
    };

    safeSet('play', () => {
      if (!isPlaying) togglePlayPause();
    });
    safeSet('pause', () => {
      if (isPlaying) togglePlayPause();
    });
    safeSet('previoustrack', () => prevTrack());
    safeSet('nexttrack', () => nextTrack());
    safeSet('seekto', (details) => {
      if (typeof details.seekTime === 'number') seekTo(details.seekTime);
    });
    safeSet('seekbackward', (details) => {
      seekTo(Math.max(0, currentTime - (details.seekOffset || 10)));
    });
    safeSet('seekforward', (details) => {
      seekTo(Math.min(duration, currentTime + (details.seekOffset || 10)));
    });

    if (typeof ms.setPositionState === 'function' && duration > 0 && Number.isFinite(duration)) {
      try {
        ms.setPositionState({
          duration,
          playbackRate: 1,
          position: Math.min(currentTime, duration),
        });
      } catch {
        // Ignore
      }
    }
  }, [currentTime, duration, isPlaying, nextTrack, prevTrack, seekTo, togglePlayPause]);

  return {
    currentTrack,
    queue,
    queueIndex,
    isPlaying,
    isLoading,
    currentTime,
    duration,
    volume,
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
    toggleShuffle,
    cycleRepeat,
    addToQueue,
    playNextInQueue,
    removeFromQueue,
    clearQueue,
    jumpToQueueIndex,
    setEqEnabled,
    setEqBandGain,
    applyEqPreset,
    setSleepTimer,
    clearError,
  };
}
