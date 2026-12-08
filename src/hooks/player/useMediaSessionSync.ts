import { useCallback, useEffect, type MutableRefObject } from 'react';
import {
  getBestDuration,
  registerMediaSessionHandlers,
  setMediaSessionMetadata,
  setMediaSessionPlaybackState,
  subscribeAudioLifecycle,
  updateMediaSessionPositionState,
} from '../../lib/mediaLifecycle';
import type { NativeAndroidPlayerEngine } from '../../player/engine/nativeAndroid';
import type { Track } from '../../types/music';

export interface UseMediaSessionSyncParams {
  currentTrack: Track | null;
  isPlaying: boolean;
  duration: number;
  activeTrackRef: MutableRefObject<Track | null>;
  activeChannelRef: MutableRefObject<'dsp' | 'direct' | 'youtube' | 'native'>;
  resolvedDurationRef: MutableRefObject<number>;
  durationRef: MutableRefObject<number>;
  isPlayingRef: MutableRefObject<boolean>;
  currentArtworkUrlRef: MutableRefObject<string | null>;
  audioCtxRef: MutableRefObject<AudioContext | null>;
  nativeEngineRef: MutableRefObject<NativeAndroidPlayerEngine | null>;
  ytPlayerRef: MutableRefObject<{ getPlayerState: () => number } | null>;
  ytReadyRef: MutableRefObject<boolean>;
  playPlaybackFnRef: MutableRefObject<() => void>;
  pausePlaybackFnRef: MutableRefObject<() => void>;
  stopPlaybackFnRef: MutableRefObject<() => void>;
  prevTrackFnRef: MutableRefObject<() => void>;
  nextTrackFnRef: MutableRefObject<() => void>;
  seekToFnRef: MutableRefObject<(sec: number) => void>;
  getActiveHtmlAudio: () => HTMLAudioElement | null;
  readLiveTiming: () => { position: number; duration: number };
  reconcileWithNative: () => Promise<void>;
  destroyWebEngine: () => void;
  setIsPlaying: (playing: boolean) => void;
  setCurrentTime: (pos: number) => void;
  setDuration: (dur: number) => void;
  onVoiceAssistantTriggerRef?: MutableRefObject<(() => void) | null>;
}

export interface MediaSessionSyncControls {
  syncMediaSessionPosition: (overridePos?: number, overrideDur?: number) => void;
  updateMediaSessionMetadata: (track: Track, localArtworkSrc: string | null) => void;
}

/**
 * Manages OS Media Session API synchronization (lock screen / SMTC / notification timeline),
 * hardware media key listeners, and cross-platform background/foreground audio lifecycle.
 */
export function useMediaSessionSync({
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
  onVoiceAssistantTriggerRef,
}: UseMediaSessionSyncParams): MediaSessionSyncControls {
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
    [activeTrackRef, readLiveTiming, resolvedDurationRef]
  );

  const updateMediaSessionMetadata = useCallback((track: Track, localArtworkSrc: string | null) => {
    setMediaSessionMetadata(track, localArtworkSrc);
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
  }, [
    durationRef,
    nextTrackFnRef,
    pausePlaybackFnRef,
    playPlaybackFnRef,
    prevTrackFnRef,
    readLiveTiming,
    seekToFnRef,
    stopPlaybackFnRef,
  ]);

  // Hardware media key & TWS / wired headset assistant trigger listeners
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let lastPlayPauseTapAt = 0;

    const onHardwareMediaKey = (e: KeyboardEvent) => {
      // Dedicated Bluetooth TWS / wired headset assistant button keys
      if (
        e.key === 'HeadsetHook' ||
        e.key === 'LaunchAssistant' ||
        e.key === 'VoiceDial' ||
        e.key === 'MicrophoneToggle'
      ) {
        if (onVoiceAssistantTriggerRef?.current) {
          e.preventDefault();
          onVoiceAssistantTriggerRef.current();
        }
        return;
      }

      // Keyboard quick-summon Alt+X or Ctrl+Shift+X / Cmd+Shift+X (skip when typing inside an input/textarea)
      const isAltX = e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'x';
      const isCtrlShiftX = (e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'x';
      if (isAltX || isCtrlShiftX) {
        const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
        const isEditable =
          tag === 'input' ||
          tag === 'textarea' ||
          (e.target as HTMLElement | null)?.isContentEditable;
        if (!isEditable && onVoiceAssistantTriggerRef?.current) {
          e.preventDefault();
          onVoiceAssistantTriggerRef.current();
          return;
        }
      }

      if (
        e.key !== 'MediaPlayPause' &&
        e.key !== 'MediaTrackNext' &&
        e.key !== 'MediaTrackPrevious' &&
        e.key !== 'MediaStop'
      ) {
        return;
      }

      if (e.key === 'MediaPlayPause') {
        const now = Date.now();
        // Rapid double-tap (<=360ms) on single-button TWS / wired earphone invokes Assistant X
        if (now - lastPlayPauseTapAt <= 360 && onVoiceAssistantTriggerRef?.current) {
          lastPlayPauseTapAt = 0;
          e.preventDefault();
          // Restore playback state that first tap toggled, then open Voice X (which ducks to 15%)
          if (activeTrackRef.current && !isPlayingRef.current) {
            playPlaybackFnRef.current();
          }
          onVoiceAssistantTriggerRef.current();
          return;
        }
        lastPlayPauseTapAt = now;
      }

      if (!activeTrackRef.current) return;
      e.preventDefault();
      if (e.key === 'MediaPlayPause') {
        if (isPlayingRef.current) pausePlaybackFnRef.current();
        else playPlaybackFnRef.current();
      } else if (e.key === 'MediaTrackNext') {
        nextTrackFnRef.current();
      } else if (e.key === 'MediaTrackPrevious') {
        prevTrackFnRef.current();
      } else if (e.key === 'MediaStop') {
        stopPlaybackFnRef.current();
      }
    };
    window.addEventListener('keydown', onHardwareMediaKey);
    return () => window.removeEventListener('keydown', onHardwareMediaKey);
  }, [
    activeTrackRef,
    isPlayingRef,
    nextTrackFnRef,
    onVoiceAssistantTriggerRef,
    pausePlaybackFnRef,
    playPlaybackFnRef,
    prevTrackFnRef,
    stopPlaybackFnRef,
  ]);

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
  }, [activeChannelRef, currentTrack, duration, isPlaying, syncMediaSessionPosition]);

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
  }, [
    activeChannelRef,
    activeTrackRef,
    audioCtxRef,
    currentArtworkUrlRef,
    destroyWebEngine,
    getActiveHtmlAudio,
    isPlayingRef,
    nativeEngineRef,
    readLiveTiming,
    reconcileWithNative,
    setCurrentTime,
    setDuration,
    setIsPlaying,
    syncMediaSessionPosition,
    ytPlayerRef,
    ytReadyRef,
  ]);

  return {
    syncMediaSessionPosition,
    updateMediaSessionMetadata,
  };
}
