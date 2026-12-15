import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { subscribeSleepAccelerometerWake } from '../../features/v9/audio/comfortAndSignalEngine';
import { computeSleepFadeMultiplier, SLEEP_GENTLE_FADE_SEC } from '../../player/audioVibeLab';
import type { NativeAndroidPlayerEngine } from '../../player/engine/nativeAndroid';
import type { SleepTimerMinutes } from '../../types/music';

interface YouTubeVolumeLike {
  setVolume: (vol: number) => void;
}

export interface UseSleepTimerOptions {
  volumeRef: MutableRefObject<number>;
  dspAudioRef: MutableRefObject<HTMLAudioElement | null>;
  directAudioRef: MutableRefObject<HTMLAudioElement | null>;
  nativeEngineRef: MutableRefObject<NativeAndroidPlayerEngine | null>;
  ytPlayerRef: MutableRefObject<YouTubeVolumeLike | null>;
  ytReadyRef: MutableRefObject<boolean>;
  pausePlaybackFnRef: MutableRefObject<() => void>;
}

export interface UseSleepTimerResult {
  sleepTimerMinutes: SleepTimerMinutes;
  sleepRemainingSec: number | null;
  sleepTimerModeRef: MutableRefObject<SleepTimerMinutes>;
  sleepMotionExtendEnabled: boolean;
  setSleepMotionExtendEnabled: (enabled: boolean) => void;
  setSleepTimer: (minutes: SleepTimerMinutes) => void;
  clearSleepTimerMode: () => void;
}

/**
 * Isolated Smart Sleep Timer hook:
 * - Supports timed countdown (minutes) and `'end-of-track'` mode
 * - Performs a gentle 15-second cosine volume fade-out across Web, YouTube & Android ExoPlayer
 * - Restores base volume cleanly after pausing so the next playback starts at normal volume
 * - Extends sleep window gently if device motion is detected during the final 60 seconds
 */
export function useSleepTimer({
  volumeRef,
  dspAudioRef,
  directAudioRef,
  nativeEngineRef,
  ytPlayerRef,
  ytReadyRef,
  pausePlaybackFnRef,
}: UseSleepTimerOptions): UseSleepTimerResult {
  const [sleepTimerMinutes, setSleepTimerMinutes] = useState<SleepTimerMinutes>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [sleepMotionExtendEnabled, setSleepMotionExtendEnabled] = useState<boolean>(true);
  const sleepTimerModeRef = useRef<SleepTimerMinutes>(sleepTimerMinutes);
  sleepTimerModeRef.current = sleepTimerMinutes;

  const setSleepTimer = useCallback(
    (minutes: SleepTimerMinutes) => {
      setSleepTimerMinutes(minutes);
      if (typeof minutes === 'number') {
        const sec = minutes * 60;
        setSleepRemainingSec(sec);
        nativeEngineRef.current?.setSleepTimer(sec * 1000, true);
      } else {
        setSleepRemainingSec(null);
        nativeEngineRef.current?.cancelSleepTimer();
      }
    },
    [nativeEngineRef]
  );

  const clearSleepTimerMode = useCallback(() => {
    setSleepTimerMinutes(null);
    setSleepRemainingSec(null);
    nativeEngineRef.current?.cancelSleepTimer();
  }, [nativeEngineRef]);

  useEffect(() => {
    if (!sleepMotionExtendEnabled || sleepRemainingSec === null || sleepRemainingSec > 60) return;
    return subscribeSleepAccelerometerWake(() => {
      const mins = typeof sleepTimerModeRef.current === 'number' ? sleepTimerModeRef.current : 5;
      const restoredSec = Math.max(300, mins * 60);
      setSleepRemainingSec(restoredSec);
      const baseVol = volumeRef.current;
      if (dspAudioRef.current) dspAudioRef.current.volume = baseVol;
      if (directAudioRef.current) directAudioRef.current.volume = baseVol;
    });
  }, [directAudioRef, dspAudioRef, sleepMotionExtendEnabled, sleepRemainingSec, volumeRef]);

  useEffect(() => {
    if (sleepRemainingSec === null) return;
    const baseVol = volumeRef.current;

    if (sleepRemainingSec <= 0) {
      pausePlaybackFnRef.current();
      if (dspAudioRef.current) dspAudioRef.current.volume = baseVol;
      if (directAudioRef.current) directAudioRef.current.volume = baseVol;
      if (nativeEngineRef.current) nativeEngineRef.current.setVolume(baseVol);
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

    if (sleepRemainingSec <= SLEEP_GENTLE_FADE_SEC) {
      const fadeMul = computeSleepFadeMultiplier(sleepRemainingSec, SLEEP_GENTLE_FADE_SEC);
      const fadedVol = Math.max(0.015, baseVol * fadeMul);
      if (dspAudioRef.current) dspAudioRef.current.volume = fadedVol;
      if (directAudioRef.current) directAudioRef.current.volume = fadedVol;
      if (nativeEngineRef.current) nativeEngineRef.current.setVolume(fadedVol);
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
  }, [
    directAudioRef,
    dspAudioRef,
    nativeEngineRef,
    pausePlaybackFnRef,
    sleepRemainingSec,
    volumeRef,
    ytPlayerRef,
    ytReadyRef,
  ]);

  return {
    sleepTimerMinutes,
    sleepRemainingSec,
    sleepTimerModeRef,
    sleepMotionExtendEnabled,
    setSleepMotionExtendEnabled,
    setSleepTimer,
    clearSleepTimerMode,
  };
}
