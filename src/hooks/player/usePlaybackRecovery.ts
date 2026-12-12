import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { Track } from '../../types/music';
import { readSafeStorage, writeSafeStorage } from '../../utils/safeStorage';

export const LAST_SESSION_STORAGE_KEY = 'takt_last_session_v1';
export const BATTERY_PROMPT_DISMISSED_KEY = 'takt_battery_prompt_dismissed_v1';

export function isBatteryPromptDismissed(): boolean {
  return readSafeStorage(BATTERY_PROMPT_DISMISSED_KEY) === '1';
}

export function markBatteryPromptDismissed(): void {
  writeSafeStorage(BATTERY_PROMPT_DISMISSED_KEY, '1');
}

export function saveLastSessionSnapshot(track: Track, positionSec: number, queue: Track[]): void {
  writeSafeStorage(
    LAST_SESSION_STORAGE_KEY,
    JSON.stringify({
      track,
      positionSec: Math.floor(positionSec),
      queue: queue.slice(0, 30),
      savedAt: Date.now(),
    })
  );
}

export interface StartWatchdogParams {
  reqId: number;
  totalWatchdogMs: number | null;
  totalWatchdogSec: number | null;
  playRequestIdRef: MutableRefObject<number>;
  onTimeout: (totalWatchdogSec: number) => void;
}

export interface UsePlaybackRecoveryResult {
  loadingTimedOut: boolean;
  setLoadingTimedOut: (val: boolean) => void;
  loadingRemainingSec: number | null;
  clearWatchdog: () => void;
  startWatchdog: (params: StartWatchdogParams) => void;
}

/**
 * Isolated playback watchdog & session recovery helper hook.
 * Manages adaptive loading timeout countdowns and safeStorage-backed session/battery state.
 */
export function usePlaybackRecovery(): UsePlaybackRecoveryResult {
  const [loadingTimedOut, setLoadingTimedOut] = useState(false);
  const [loadingRemainingSec, setLoadingRemainingSec] = useState<number | null>(null);
  const watchdogTimerRef = useRef<number | null>(null);
  const watchdogCountdownRef = useRef<number | null>(null);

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

  const startWatchdog = useCallback(
    ({
      reqId,
      totalWatchdogMs,
      totalWatchdogSec,
      playRequestIdRef,
      onTimeout,
    }: StartWatchdogParams) => {
      clearWatchdog();
      if (totalWatchdogMs === null || totalWatchdogSec === null) {
        setLoadingRemainingSec(null);
        return;
      }

      const deadlineAt = Date.now() + totalWatchdogMs;
      setLoadingRemainingSec(totalWatchdogSec);
      watchdogCountdownRef.current = window.setInterval(() => {
        if (reqId !== playRequestIdRef.current) return;
        const rem = Math.max(0, Math.ceil((deadlineAt - Date.now()) / 1000));
        setLoadingRemainingSec(rem);
      }, 500);

      watchdogTimerRef.current = window.setTimeout(() => {
        if (reqId !== playRequestIdRef.current) return;
        clearWatchdog();
        onTimeout(totalWatchdogSec);
      }, totalWatchdogMs);
    },
    [clearWatchdog]
  );

  useEffect(() => {
    return () => {
      clearWatchdog();
    };
  }, [clearWatchdog]);

  return {
    loadingTimedOut,
    setLoadingTimedOut,
    loadingRemainingSec,
    clearWatchdog,
    startWatchdog,
  };
}
