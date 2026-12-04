import { describe, expect, it } from 'vitest';
import { acquireMicStreamWithFallback, createMicMetricsTracker } from '../micCapture';
import { addListenHistoryEntry, clearListenHistory, loadListenHistory } from '../listenHistory';

describe('Milestone 1: TAKT Listen Mic Metrics, Constraint Fallback & History', () => {
  it('tracks peak dB and real elapsed duration without stale -60 dB closure bug', () => {
    const tracker = createMicMetricsTracker();
    tracker.start(1000);
    tracker.recordSampleDb(-48);
    tracker.recordSampleDb(-18.4);
    tracker.recordSampleDb(-32);
    const snap = tracker.snapshot(5200);
    expect(snap.peakDb).toBe(-18.4);
    expect(snap.durationSec).toBe(4.2);
  });

  it('falls back cleanly to { audio: true } when getUserMedia throws OverconstrainedError', async () => {
    let attempts = 0;
    const fakeStream = { getTracks: () => [] } as unknown as MediaStream;
    const result = await acquireMicStreamWithFallback('bad-device-id', {
      getUserMedia: async (constraints) => {
        attempts += 1;
        if (attempts === 1 && typeof constraints?.audio === 'object') {
          throw new DOMException('Overconstrained', 'OverconstrainedError');
        }
        return fakeStream;
      },
    });
    expect(attempts).toBe(2);
    expect(result.usedFallback).toBe(true);
    expect(result.stream).toBe(fakeStream);
  });

  it('stores and deduplicates TAKT Listen history locally', () => {
    clearListenHistory();
    addListenHistoryEntry({ title: 'Evaluasi', artist: 'Hindia', method: 'lrclib' });
    addListenHistoryEntry({ title: 'Evaluasi', artist: 'Hindia', method: 'lrclib' });
    const list = loadListenHistory();
    expect(list.length).toBe(1);
    expect(list[0].title).toBe('Evaluasi');
  });
});
