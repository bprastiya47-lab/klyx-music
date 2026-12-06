import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { setMediaSessionPlaybackState } from '../../lib/mediaLifecycle';
import { findAlternateVersions } from '../../services/musicEngine';
import {
  invalidateCachedResolvedStream,
  markTrackResolveFailed,
} from '../../services/sources/resolveCache';
import { computeAdaptiveTimeouts, withTimeout } from '../../services/sources/timeout';
import type { Track } from '../../types/music';

/**
 * Strips noisy YouTube title tokens into 3-4 clean core words for alternate-version fallback search.
 */
export function cleanTitleForAlternateSearch(title: string): string {
  const coreWords = title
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
  return coreWords || title;
}

export interface UseStreamResolverParams {
  activeTrackRef: MutableRefObject<Track | null>;
  playRequestIdRef: MutableRefObject<number>;
  userPausedRef: MutableRefObject<boolean>;
  resolveAbortRef: MutableRefObject<AbortController | null>;
  triedVideoIdsRef: MutableRefObject<string[]>;
  youtubeLockedTrackIdRef: MutableRefObject<string | null>;
  loadTimeoutSecRef: MutableRefObject<number>;
  queueIndexRef: MutableRefObject<number>;
  clearWatchdog: () => void;
  clearYtAutoplayTimer: () => void;
  loadAndPlayInternal: (
    track: Track,
    allowAutoAlternate?: boolean,
    timeoutOverrideSec?: number
  ) => Promise<void>;
  setQueue: Dispatch<SetStateAction<Track[]>>;
  setIsLoading: (loading: boolean) => void;
  setLoadingTimedOut: (timedOut: boolean) => void;
  setPlaybackStatusText: (text: string) => void;
  setError: (err: string | null) => void;
}

/**
 * Manages stream resolution retry, loading cancellation, timeout extension,
 * alternate version fallback search, and boostable-source switching.
 */
export function useStreamResolver({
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
}: UseStreamResolverParams) {
  const retryCurrentTrack = useCallback(async () => {
    const track = activeTrackRef.current;
    if (!track) return;
    await invalidateCachedResolvedStream(track.id);
    await loadAndPlayInternal(track, false, 0);
  }, [activeTrackRef, loadAndPlayInternal]);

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
  }, [
    clearWatchdog,
    clearYtAutoplayTimer,
    playRequestIdRef,
    resolveAbortRef,
    setIsLoading,
    setLoadingTimedOut,
    setPlaybackStatusText,
    userPausedRef,
  ]);

  const extendLoadingTimeout = useCallback(
    async (extraSec = 30) => {
      const track = activeTrackRef.current;
      if (!track) return;
      await invalidateCachedResolvedStream(track.id);
      await loadAndPlayInternal(track, false, Math.max(10, extraSec));
    },
    [activeTrackRef, loadAndPlayInternal]
  );

  const playAlternateVersion = useCallback(async () => {
    const track = activeTrackRef.current;
    if (!track) return;
    setError(null);
    setLoadingTimedOut(false);
    setIsLoading(true);
    setPlaybackStatusText('Mencari versi lain lagu ini...');
    const altBudget = computeAdaptiveTimeouts(loadTimeoutSecRef.current);

    const cleanedTrack: Track = {
      ...track,
      title: cleanTitleForAlternateSearch(track.title),
    };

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
  }, [
    activeTrackRef,
    loadAndPlayInternal,
    loadTimeoutSecRef,
    queueIndexRef,
    setError,
    setIsLoading,
    setLoadingTimedOut,
    setPlaybackStatusText,
    setQueue,
    triedVideoIdsRef,
    youtubeLockedTrackIdRef,
  ]);

  const switchToBoostableSource = useCallback(async () => {
    youtubeLockedTrackIdRef.current = null;
    await playAlternateVersion();
  }, [playAlternateVersion, youtubeLockedTrackIdRef]);

  return {
    retryCurrentTrack,
    cancelPlaybackLoading,
    extendLoadingTimeout,
    playAlternateVersion,
    switchToBoostableSource,
  };
}
