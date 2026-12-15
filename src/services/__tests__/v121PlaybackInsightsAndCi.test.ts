import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalizeABLoop } from '../../player/dspPro';
import {
  PRECISION_SPEED_STEPS,
  clampMiniSwipeOffset,
  computeAbLoopBarPercentages,
  computeMiniSwipeOutcome,
  computeNextAbLoopStep,
  formatSpeedLabel,
} from '../../player/playbackControls';
import {
  buildInsightsPngFilename,
  buildLiveListeningInsights,
} from '../listeningInsights';
import type { ListenEvent } from '../wrappedStore';
import type { Track } from '../../types/music';

function makeTrack(id: string, title: string, artist: string, duration = 200): Track {
  return {
    id,
    title,
    artist,
    genre: 'Indo Pop',
    duration,
    artworkUrl: null,
    streamUrl: null,
    source: 'youtube',
  };
}

function makeEvent(
  id: string,
  trackId: string,
  title: string,
  artist: string,
  playedMs: number,
  timestamp: number
): ListenEvent {
  return {
    id,
    trackId,
    title,
    artist,
    genre: 'Indo Pop',
    mood: 'Tenang',
    playedMs,
    durationMs: 210_000,
    timestamp,
  };
}

describe('ReFourX v12.1 — A-B Loop & Precision Speed Controls', () => {
  it('exposes the exact 6 precision speed steps (0.75x to 1.5x) with clean labels', () => {
    expect([...PRECISION_SPEED_STEPS]).toEqual([0.75, 0.85, 1.0, 1.15, 1.25, 1.5]);
    expect(formatSpeedLabel(0.75)).toBe('0.75x');
    expect(formatSpeedLabel(0.85)).toBe('0.85x');
    expect(formatSpeedLabel(1)).toBe('1.0x');
    expect(formatSpeedLabel(1.15)).toBe('1.15x');
    expect(formatSpeedLabel(1.25)).toBe('1.25x');
    expect(formatSpeedLabel(1.5)).toBe('1.5x');
  });

  it('cycles cleanly through 3-tap A-B Loop (idle -> Point A -> Point B -> clear)', () => {
    const duration = 240;
    const idle = normalizeABLoop(null, null, duration);

    // Tap 1: mark Point A at 42.3s
    const tap1 = computeNextAbLoopStep(idle, 42.34, duration);
    expect(tap1).toEqual({ action: 'set-a', pointASec: 42.3, pointBSec: null });

    // Tap 2: mark Point B at 78.6s
    const afterA = normalizeABLoop(tap1.pointASec, tap1.pointBSec, duration);
    expect(afterA.enabled).toBe(false);
    const tap2 = computeNextAbLoopStep(afterA, 78.62, duration);
    expect(tap2).toEqual({ action: 'set-b', pointASec: 42.3, pointBSec: 78.6 });

    // Tap 3: active loop -> release
    const active = normalizeABLoop(tap2.pointASec, tap2.pointBSec, duration);
    expect(active.enabled).toBe(true);
    const tap3 = computeNextAbLoopStep(active, 55, duration);
    expect(tap3).toEqual({ action: 'clear', pointASec: null, pointBSec: null });
  });

  it('swaps reversed B < A timestamps and guarantees at least a 1s span on rapid double-tap', () => {
    const afterA = normalizeABLoop(90, null, 200);
    const reversed = computeNextAbLoopStep(afterA, 30, 200);
    expect(reversed).toEqual({ action: 'set-b', pointASec: 30, pointBSec: 90 });

    const rapid = computeNextAbLoopStep(afterA, 90.2, 200);
    expect(rapid.action).toBe('set-b');
    expect((rapid.pointBSec ?? 0) - (rapid.pointASec ?? 0)).toBeGreaterThanOrEqual(1);
  });

  it('computes normalized progress bar highlight geometry for A-B Loop', () => {
    const loop = normalizeABLoop(50, 100, 200);
    const geom = computeAbLoopBarPercentages(loop, 200);
    expect(geom.aPct).toBeCloseTo(25, 2);
    expect(geom.bPct).toBeCloseTo(50, 2);
    expect(geom.spanWidthPct).toBeCloseTo(25, 2);
  });
});

describe('ReFourX v12.1 — Mini-Player Swipe Gesture Physics', () => {
  it('resolves horizontal next/prev swipes while preserving vertical expand/dismiss', () => {
    expect(computeMiniSwipeOutcome(-68, 8)).toBe('next');
    expect(computeMiniSwipeOutcome(70, -6)).toBe('prev');
    expect(computeMiniSwipeOutcome(10, -54)).toBe('expand');
    expect(computeMiniSwipeOutcome(-8, 60)).toBe('dismiss');
    expect(computeMiniSwipeOutcome(18, 6)).toBe('none');
  });

  it('clamps horizontal drag offset smoothly with elastic edge resistance', () => {
    expect(clampMiniSwipeOffset(0)).toBe(0);
    expect(clampMiniSwipeOffset(30, 76)).toBe(30);
    expect(clampMiniSwipeOffset(-30, 76)).toBe(-30);
    expect(Math.abs(clampMiniSwipeOffset(220, 76))).toBeLessThanOrEqual(76);
    expect(clampMiniSwipeOffset(-220, 76)).toBeGreaterThanOrEqual(-76);
  });
});

describe('ReFourX v12.1 — On-Device Live Listening Insights', () => {
  it('computes Total Menit Dengar, Top 5 Lagu, Top 5 Artis, and 24-hour peak listening bar', () => {
    const now = new Date(2026, 5, 15, 22, 30, 0).getTime();
    const hour22 = new Date(2026, 5, 15, 22, 10, 0).getTime();
    const hour9 = new Date(2026, 5, 14, 9, 15, 0).getTime();

    const events: ListenEvent[] = [
      makeEvent('e1', 't1', 'Lagu Satu', 'Artis A', 180_000, hour22),
      makeEvent('e2', 't1', 'Lagu Satu', 'Artis A', 240_000, hour22 - 60_000),
      makeEvent('e3', 't2', 'Lagu Dua', 'Artis B', 180_000, hour22 - 120_000),
      makeEvent('e4', 't3', 'Lagu Tiga', 'Artis A', 120_000, hour22 - 180_000),
      makeEvent('e5', 't4', 'Lagu Empat', 'Artis C', 120_000, hour9),
      makeEvent('e6', 't5', 'Lagu Lima', 'Artis D', 120_000, hour9 - 60_000),
      makeEvent('e7', 't6', 'Lagu Enam', 'Artis E', 120_000, hour9 - 120_000),
    ];

    const recentTracks = [
      makeTrack('t1', 'Lagu Satu', 'Artis A'),
      makeTrack('t2', 'Lagu Dua', 'Artis B'),
    ];

    const insights = buildLiveListeningInsights(events, recentTracks, 'month', now);
    expect(insights.hasRecordedEvents).toBe(true);
    expect(insights.totalMinutes).toBe(18);
    expect(insights.totalPlays).toBe(7);
    expect(insights.topTracks).toHaveLength(5);
    expect(insights.topTracks[0].title).toBe('Lagu Satu');
    expect(insights.topTracks[0].plays).toBe(2);
    expect(insights.topTracks[0].track?.id).toBe('t1');
    expect(insights.topArtists).toHaveLength(5);
    expect(insights.topArtists[0].artist).toBe('Artis A');
    expect(insights.topArtists[0].plays).toBe(3);

    expect(insights.hourlyBars).toHaveLength(24);
    expect(insights.peakHour).toBe(22);
    expect(insights.peakHourLabel).toBe('22:00');
    expect(insights.hourlyBars[22].isPeak).toBe(true);
    expect(insights.hourlyBars[22].ratioPct).toBe(100);
  });

  it('falls back gracefully to recentTracks when local store has no recorded events yet', () => {
    const recentTracks = [
      makeTrack('r1', 'Senja Tenang', 'Nadin', 240),
      makeTrack('r2', 'Malam Sunyi', 'Nadin', 180),
      makeTrack('r3', 'Fajar', 'Hindia', 210),
    ];

    const insights = buildLiveListeningInsights([], recentTracks, 'all');
    expect(insights.hasRecordedEvents).toBe(false);
    expect(insights.topTracks).toHaveLength(3);
    expect(insights.topArtists[0].artist).toBe('Nadin');
    expect(insights.topArtists[0].plays).toBe(2);
    expect(insights.totalMinutes).toBeGreaterThan(0);
    expect(buildInsightsPngFilename('Raka Pratama!')).toBe('refourx-statistik-raka-pratama.png');
  });
});

describe('ReFourX v12.1 — GitHub Actions build-installers.yml Integrity', () => {
  const workflowPath = path.resolve(process.cwd(), '.github/workflows/build-installers.yml');
  const raw = fs.readFileSync(workflowPath, 'utf8');
  const lines = raw.split(/\r?\n/);

  it('has valid YAML formatting (zero tabs, balanced indentation outside block scalars)', () => {
    expect(raw.includes('\t')).toBe(false);

    let inBlockScalar = false;
    let blockIndent = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim() || line.trim().startsWith('#')) continue;
      const indent = line.length - line.trimStart().length;

      if (inBlockScalar) {
        if (indent > blockIndent) continue;
        inBlockScalar = false;
      }

      // Standard YAML mapping/list indentation must be even (2-space steps)
      expect(
        indent % 2,
        `Unexpected odd YAML indentation on line ${i + 1}: "${line}"`
      ).toBe(0);

      if (/:\s*[|>][-+]?\s*(#.*)?$/.test(line)) {
        inBlockScalar = true;
        blockIndent = indent;
      }
    }
  });

  it('triggers on push to main and workflow_dispatch without paths-ignore blockers', () => {
    expect(raw).toMatch(/^on:\s*$/m);
    expect(raw).toMatch(/^\s{2}push:\s*$/m);
    expect(raw).toMatch(/^\s{4}branches:\s*\[\s*main\b/m);
    expect(raw).toMatch(/^\s{4}tags:\s*\[\s*'v\*'\s*\]/m);
    expect(raw).toMatch(/^\s{2}workflow_dispatch:\s*$/m);
    expect(raw).not.toMatch(/\bpaths-ignore\s*:/);
    expect(raw).not.toMatch(/\bbranches-ignore\s*:/);
  });

  it('wires build-windows-exe, build-android-apk, and automatic create-release with frozen WinGet ID', () => {
    expect(raw).toMatch(/^\s{2}build-windows-exe:\s*$/m);
    expect(raw).toMatch(/^\s{2}build-android-apk:\s*$/m);
    expect(raw).toMatch(/^\s{2}create-release:\s*$/m);
    expect(raw).toMatch(/needs:\s*\[build-windows-exe,\s*build-android-apk\]/);
    expect(raw).toContain('PackageIdentifier: Ohternyatapedia.TAKT');
    expect(raw).toContain('export TAKT_VERSION_NAME="${MAJOR_MINOR}.${GITHUB_RUN_NUMBER}"');
  });

  it('guards TaktPlayerPlugin.java against Kotlin-interop checked catch(GoogleIdTokenParsingException)', () => {
    const pluginPath = path.resolve(process.cwd(), 'native/android/TaktPlayerPlugin.java');
    const pluginSrc = fs.readFileSync(pluginPath, 'utf8');
    expect(pluginSrc).not.toMatch(/catch\s*\(\s*GoogleIdTokenParsingException\b/);
    expect(pluginSrc).toMatch(/instanceof\s+GoogleIdTokenParsingException\b/);
  });
});
