import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  addTrackToEnd,
  appendSmartQueueTracks,
  clearQueueKeepCurrent,
  deduplicateQueue as deduplicateQueueState,
  insertTrackAfterCurrent,
  moveTrack,
  removeTrackByIndex,
  replaceUpcomingQueue as replaceUpcomingQueueState,
} from '../../player/queueController';
import type { NativeAndroidPlayerEngine } from '../../player/engine/nativeAndroid';
import type { QueueItem } from '../../player/engine/types';
import { prefetchResolve } from '../../services/musicEngine';
import type { Track } from '../../types/music';
import { resolveEffectiveQuality, type AudioQuality } from '../../utils/appPreferences';

export interface UseQueueActionsOptions {
  queueRef: MutableRefObject<Track[]>;
  queueIndexRef: MutableRefObject<number>;
  setQueue: Dispatch<SetStateAction<Track[]>>;
  setQueueIndex: Dispatch<SetStateAction<number>>;
  activeChannelRef: MutableRefObject<'dsp' | 'direct' | 'youtube' | 'native'>;
  nativeEngineRef: MutableRefObject<NativeAndroidPlayerEngine | null>;
  audioQualityRef: MutableRefObject<AudioQuality>;
  extraDataSaverRef: MutableRefObject<boolean>;
  toNativeQueueItem: (track: Track, quality: 'low' | 'normal' | 'high') => QueueItem;
}

export interface UseQueueActionsResult {
  addToQueue: (track: Track) => void;
  playNextInQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (fromIndex: number, toIndex: number) => void;
  clearQueue: () => void;
  replaceUpcomingQueue: (tracks: Track[]) => void;
  appendToQueueBatch: (tracks: Track[]) => void;
  deduplicateQueue: () => number;
}

/**
 * Isolated queue manipulation actions synchronized across JS state and Native Android ExoPlayer.
 */
export function useQueueActions({
  queueRef,
  queueIndexRef,
  setQueue,
  setQueueIndex,
  activeChannelRef,
  nativeEngineRef,
  audioQualityRef,
  extraDataSaverRef,
  toNativeQueueItem,
}: UseQueueActionsOptions): UseQueueActionsResult {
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
    [activeChannelRef, audioQualityRef, nativeEngineRef, queueIndexRef, queueRef, setQueue, toNativeQueueItem]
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
    [
      activeChannelRef,
      audioQualityRef,
      nativeEngineRef,
      queueIndexRef,
      queueRef,
      setQueue,
      setQueueIndex,
      toNativeQueueItem,
    ]
  );

  const removeFromQueue = useCallback(
    (index: number) => {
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
    },
    [activeChannelRef, nativeEngineRef, queueIndexRef, queueRef, setQueue, setQueueIndex]
  );

  const moveQueueItem = useCallback(
    (fromIndex: number, toIndex: number) => {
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
    },
    [activeChannelRef, nativeEngineRef, queueIndexRef, queueRef, setQueue, setQueueIndex]
  );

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
  }, [activeChannelRef, nativeEngineRef, queueIndexRef, queueRef, setQueue, setQueueIndex]);

  const replaceUpcomingQueue = useCallback(
    (tracks: Track[]) => {
      const next = replaceUpcomingQueueState(
        { items: queueRef.current, currentIndex: queueIndexRef.current },
        tracks
      );
      setQueue(next.items);
      queueRef.current = next.items;
      setQueueIndex(next.currentIndex);
      const upcomingNext = next.items[next.currentIndex + 1];
      if (upcomingNext && !extraDataSaverRef.current) {
        prefetchResolve(upcomingNext, resolveEffectiveQuality(audioQualityRef.current), false);
      }
    },
    [audioQualityRef, extraDataSaverRef, queueIndexRef, queueRef, setQueue, setQueueIndex]
  );

  const appendToQueueBatch = useCallback(
    (tracks: Track[]) => {
      if (tracks.length === 0) return;
      const next = appendSmartQueueTracks(
        { items: queueRef.current, currentIndex: queueIndexRef.current },
        tracks
      );
      if (next.items.length === queueRef.current.length) return;
      setQueue(next.items);
      queueRef.current = next.items;
      setQueueIndex(next.currentIndex);
      const upcomingNext = next.items[next.currentIndex + 1];
      if (upcomingNext && !extraDataSaverRef.current) {
        prefetchResolve(upcomingNext, resolveEffectiveQuality(audioQualityRef.current), false);
      }
    },
    [audioQualityRef, extraDataSaverRef, queueIndexRef, queueRef, setQueue, setQueueIndex]
  );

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
  }, [queueIndexRef, queueRef, setQueue, setQueueIndex]);

  return {
    addToQueue,
    playNextInQueue,
    removeFromQueue,
    moveQueueItem,
    clearQueue,
    replaceUpcomingQueue,
    appendToQueueBatch,
    deduplicateQueue,
  };
}
