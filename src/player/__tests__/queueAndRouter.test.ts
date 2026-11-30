import { describe, expect, it, vi } from 'vitest';
import type { Track } from '../../types/music';
import {
  isDualEngineOverlap,
  resolveTargetEngine,
  shouldUseWebSmartCache,
} from '../engineRouter';
import {
  addTrackToEnd,
  checkQueueParity,
  clearQueueKeepCurrent,
  insertTrackAfterCurrent,
  moveTrack,
  removeTrackByIndex,
  resolveTrackByMediaId,
} from '../queueController';
import { NativeAndroidPlayerEngine } from '../engine/nativeAndroid';

function makeTrack(id: string, title = `Track ${id}`): Track {
  return {
    id,
    title,
    artist: 'TAKT Artist',
    genre: 'Pop',
    artworkUrl: '',
    streamUrl: '',
    duration: 200,
    videoId: `vid_${id}`,
    source: 'youtube',
  };
}

describe('engineRouter (Single Engine Per Platform — I2)', () => {
  it('routes ALL sources on Android native to native-android unless explicit fallback', () => {
    expect(resolveTargetEngine({ isAndroidNativeAvailable: true, sourceKind: 'online' })).toBe('native-android');
    expect(resolveTargetEngine({ isAndroidNativeAvailable: true, sourceKind: 'offline' })).toBe('native-android');
    expect(resolveTargetEngine({ isAndroidNativeAvailable: true, sourceKind: 'studio' })).toBe('native-android');
    expect(resolveTargetEngine({ isAndroidNativeAvailable: true, sourceKind: 'cache' })).toBe('native-android');
    expect(
      resolveTargetEngine({
        isAndroidNativeAvailable: true,
        sourceKind: 'online',
        forceWebFallback: true,
      })
    ).toBe('web');
  });

  it('never routes to native-android on Web/Desktop', () => {
    expect(resolveTargetEngine({ isAndroidNativeAvailable: false, sourceKind: 'online' })).toBe('web');
    expect(resolveTargetEngine({ isAndroidNativeAvailable: false, sourceKind: 'offline' })).toBe('web');
    expect(resolveTargetEngine({ isAndroidNativeAvailable: false, sourceKind: 'studio' })).toBe('web');
  });

  it('disables IndexedDB Smart Cache on Android native', () => {
    expect(shouldUseWebSmartCache(true)).toBe(false);
    expect(shouldUseWebSmartCache(false)).toBe(true);
  });

  it('detects dual-engine overlap when both native and web report playing', () => {
    expect(isDualEngineOverlap({ nativePlaying: true, webPlaying: true })).toBe(true);
    expect(isDualEngineOverlap({ nativePlaying: true, webPlaying: false })).toBe(false);
    expect(isDualEngineOverlap({ nativePlaying: false, webPlaying: true })).toBe(false);
    expect(isDualEngineOverlap({ nativePlaying: false, webPlaying: false })).toBe(false);
  });
});

describe('QueueController & Parity Checker (I3)', () => {
  const t1 = makeTrack('a');
  const t2 = makeTrack('b');
  const t3 = makeTrack('c');
  const t4 = makeTrack('d');

  it('adds unique tracks to end', () => {
    const s1 = addTrackToEnd({ items: [t1, t2], currentIndex: 0 }, t3);
    expect(s1.items.map((t) => t.id)).toEqual(['a', 'b', 'c']);
    const dup = addTrackToEnd(s1, t2);
    expect(dup.items.map((t) => t.id)).toEqual(['a', 'b', 'c']);
  });

  it('inserts track immediately after current and preserves currentIndex', () => {
    const s = insertTrackAfterCurrent({ items: [t1, t2, t3], currentIndex: 1 }, t4);
    expect(s.items.map((t) => t.id)).toEqual(['a', 'b', 'd', 'c']);
    expect(s.currentIndex).toBe(1);

    // Moving an earlier item to play next shifts currentIndex cleanly
    const moved = insertTrackAfterCurrent({ items: [t1, t2, t3], currentIndex: 1 }, t1);
    expect(moved.items.map((t) => t.id)).toEqual(['b', 'a', 'c']);
    expect(moved.currentIndex).toBe(0);
  });

  it('removes items before, at, and after currentIndex accurately', () => {
    const before = removeTrackByIndex({ items: [t1, t2, t3], currentIndex: 2 }, 0);
    expect(before.removed?.id).toBe('a');
    expect(before.removedCurrent).toBe(false);
    expect(before.next.items.map((t) => t.id)).toEqual(['b', 'c']);
    expect(before.next.currentIndex).toBe(1);

    const cur = removeTrackByIndex({ items: [t1, t2, t3], currentIndex: 2 }, 2);
    expect(cur.removedCurrent).toBe(true);
    expect(cur.next.items.map((t) => t.id)).toEqual(['a', 'b']);
    expect(cur.next.currentIndex).toBe(1);

    const last = removeTrackByIndex({ items: [t1], currentIndex: 0 }, 0);
    expect(last.next.items).toEqual([]);
    expect(last.next.currentIndex).toBe(-1);
  });

  it('moves items and tracks currentIndex across moves', () => {
    const m1 = moveTrack({ items: [t1, t2, t3, t4], currentIndex: 1 }, 0, 2);
    expect(m1.items.map((t) => t.id)).toEqual(['b', 'c', 'a', 'd']);
    expect(m1.currentIndex).toBe(0);

    const m2 = moveTrack({ items: [t1, t2, t3, t4], currentIndex: 1 }, 1, 3);
    expect(m2.items.map((t) => t.id)).toEqual(['a', 'c', 'd', 'b']);
    expect(m2.currentIndex).toBe(3);
  });

  it('clears queue keeping only currently playing track', () => {
    const c = clearQueueKeepCurrent({ items: [t1, t2, t3], currentIndex: 1 });
    expect(c.items.map((t) => t.id)).toEqual(['b']);
    expect(c.currentIndex).toBe(0);
  });

  it('resolves trackChanged by mediaId rather than raw index', () => {
    const res = resolveTrackByMediaId([t1, t2, t3], 'c');
    expect(res.index).toBe(2);
    expect(res.track?.id).toBe('c');
    expect(resolveTrackByMediaId([t1, t2], 'missing')).toEqual({ index: -1, track: null });
  });

  it('detects missing, extra, order, and current-track parity mismatches', () => {
    expect(checkQueueParity(['a', 'b'], ['a', 'b'], 'a', 'a').inSync).toBe(true);

    const desync = checkQueueParity(['a', 'b', 'c'], ['a', 'd'], 'a', 'd');
    expect(desync.inSync).toBe(false);
    expect(desync.missingInNative).toEqual(['b', 'c']);
    expect(desync.extraInNative).toEqual(['d']);
    expect(desync.currentMismatch).toBe(true);

    const reordered = checkQueueParity(['a', 'b'], ['b', 'a'], 'a', 'a');
    expect(reordered.inSync).toBe(false);
    expect(reordered.orderMismatch).toBe(true);
  });
});

describe('NativeAndroidPlayerEngine mediaId events', () => {
  it('resolves trackChanged by mediaId even if native index differs from JS index', async () => {
    const handlers: Record<string, (payload: unknown) => void> = {};
    const mockPlugin = {
      load: vi.fn(async () => ({ acceptedCount: 2, startIndex: 0, rejected: [] })),
      play: vi.fn(async () => {}),
      pause: vi.fn(async () => {}),
      seekTo: vi.fn(async () => {}),
      next: vi.fn(async () => {}),
      previous: vi.fn(async () => {}),
      setRepeat: vi.fn(async () => {}),
      setShuffle: vi.fn(async () => {}),
      setRate: vi.fn(async () => {}),
      setVolume: vi.fn(async () => {}),
      setEq: vi.fn(async () => {}),
      getSnapshot: vi.fn(async () => ({
        status: 'paused' as const,
        index: 0,
        mediaId: 't1',
        positionMs: 0,
        durationMs: 180000,
        bufferedMs: 0,
        rate: 1,
      })),
      addListener: vi.fn(async (eventName: string, cb: (payload: unknown) => void) => {
        handlers[eventName] = cb;
        return { remove: async () => {} };
      }),
    };

    const engine = new NativeAndroidPlayerEngine(mockPlugin);
    await engine.load(
      [
        { id: 't1', title: 'One', artist: 'A', videoId: 'v1' },
        { id: 't2', title: 'Two', artist: 'B', videoId: 'v2' },
      ],
      0
    );

    const onTrackChanged = vi.fn();
    const onItemFailed = vi.fn();
    engine.on('trackChanged', onTrackChanged);
    engine.on('itemFailed', onItemFailed);

    // Native sends index=0 (e.g. after a skipped item), but mediaId='t2'
    handlers.trackChanged?.({ index: 0, mediaId: 't2', reason: 'AUTO' });
    expect(onTrackChanged).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ id: 't2' }),
      't2',
      'AUTO'
    );

    handlers.itemFailed?.({ mediaId: 't1', kind: 'REMOVED', code: 'REMOVED', message: 'Gone' });
    expect(onItemFailed).toHaveBeenCalledWith({
      mediaId: 't1',
      kind: 'REMOVED',
      code: 'REMOVED',
      message: 'Gone',
    });
  });
});
