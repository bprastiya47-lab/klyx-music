import { describe, expect, it } from 'vitest';
import { BUILTIN_STUDIO_TRACKS } from '../../audio/builtinCatalog';
import { buildFlowSessionQueue } from '../../components/MoodCompassModal';
import { blendSonicAuras, computeSonicAura } from '../sonicAura';
import {
  createTimeCapsule,
  deleteTimeCapsule,
  formatCapsuleCountdown,
  isTimeCapsuleUnlocked,
  loadTimeCapsules,
  markTimeCapsuleOpened,
} from '../timeCapsule';

describe('Sprint 5 — TAKT v5.0 SIGNATURE Original Features', () => {
  it('computes unique TAKT Sonic Aura from Wrapped events and blends two mutual Auras cleanly', () => {
    const nightAura = computeSonicAura([
      {
        id: 'e1',
        trackId: 't1',
        title: 'Midnight Ambient Drift',
        artist: 'Nocturne',
        genre: 'Ambient',
        mood: 'Nocturnal',
        playedMs: 180_000,
        durationMs: 210_000,
        timestamp: new Date(2026, 11, 2, 23, 30).getTime(),
      },
      {
        id: 'e2',
        trackId: 't2',
        title: 'Slowed Rain',
        artist: 'LoFi Lab',
        genre: 'Lo-Fi',
        mood: 'Tenang',
        playedMs: 150_000,
        durationMs: 180_000,
        timestamp: new Date(2026, 11, 3, 1, 15).getTime(),
      },
    ]);

    const dayAura = computeSonicAura([
      {
        id: 'e3',
        trackId: 't3',
        title: 'Electric Summer Dance',
        artist: 'Pulse',
        genre: 'Electronic',
        mood: 'Energik',
        playedMs: 200_000,
        durationMs: 210_000,
        timestamp: new Date(2026, 11, 3, 13, 0).getTime(),
      },
    ]);

    expect(nightAura.harmonics.length).toBe(12);
    expect(nightAura.primaryHex).toMatch(/^#[0-9a-f]{6}$/i);
    expect(nightAura.nightRatio).toBe(1);
    expect(dayAura.nightRatio).toBe(0);

    const blended = blendSonicAuras(nightAura, dayAura);
    expect(blended.harmonics.length).toBe(12);
    expect(blended.primaryHex).toMatch(/^#[0-9a-f]{6}$/i);
    expect(blended.dominantMood).toContain('×');
    expect(blended.label).toContain('Blend');
  });

  it('builds structured Flow Session queues (Focus 25m, Workout 45m, Sleep 30m)', () => {
    const focus = buildFlowSessionQueue(BUILTIN_STUDIO_TRACKS, 'focus-25');
    const workout = buildFlowSessionQueue(BUILTIN_STUDIO_TRACKS, 'workout-45');
    const sleep = buildFlowSessionQueue(BUILTIN_STUDIO_TRACKS, 'sleep-30');

    expect(focus.length).toBeGreaterThan(0);
    expect(workout.length).toBeGreaterThan(0);
    expect(sleep.length).toBeGreaterThan(0);
  });

  it('locks, counts down, unlocks, and opens TAKT Time Capsules safely', () => {
    const now = Date.now();
    const futureCap = createTimeCapsule({
      track: BUILTIN_STUDIO_TRACKS[0],
      note: '<b>Ingat momen ini!</b>',
      recipient: '@sahabat',
      unlockAtMs: now + 3 * 86_400_000,
    });

    expect(futureCap.note).not.toContain('<');
    expect(isTimeCapsuleUnlocked(futureCap, now)).toBe(false);
    expect(formatCapsuleCountdown(futureCap.unlockAtMs, now)).toContain('hari');

    // Simulate future unlock date reached
    const afterUnlock = futureCap.unlockAtMs + 1000;
    expect(isTimeCapsuleUnlocked(futureCap, afterUnlock)).toBe(true);
    expect(formatCapsuleCountdown(futureCap.unlockAtMs, afterUnlock)).toBe('Siap Dibuka!');

    const opened = markTimeCapsuleOpened(futureCap.id);
    expect(opened.find((c) => c.id === futureCap.id)?.openedAtMs).toBeGreaterThan(0);

    deleteTimeCapsule(futureCap.id);
    expect(loadTimeCapsules().some((c) => c.id === futureCap.id)).toBe(false);
  });
});
