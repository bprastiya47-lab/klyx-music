import { describe, expect, it } from 'vitest';
import {
  computeStreakTier,
  getStreakTierBadge,
  isMusicNoteActive,
  sanitizeDmText,
  updateMutualStreak,
  type MutualStreak,
} from '../social/dmAndStreak';
import {
  computeAutoDuckedVolume,
  computeSyncedPositionSec,
  upvoteQueueItem,
  type LingkarQueueItem,
} from '../social/lingkarRealtime';
import {
  connectSupabaseRealtimeChannel,
  getSupabaseConfig,
  isSupabaseConfigured,
} from '../social/supabaseClient';

describe('Sprint 3 — Supabase Social, TAKT DM, Streak Api & Lingkar 2.0', () => {
  it('detects Supabase env config cleanly and degrades safely when unconfigured', () => {
    expect(isSupabaseConfigured({})).toBe(false);
    expect(getSupabaseConfig({ VITE_SUPABASE_URL: 'http://insecure.local', VITE_SUPABASE_ANON_KEY: 'abc' })).toBeNull();
    expect(
      isSupabaseConfigured({
        VITE_SUPABASE_URL: 'https://demo.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'anon-key-123',
      })
    ).toBe(true);

    let lastStatus = '';
    const ch = connectSupabaseRealtimeChannel({
      topic: 'lingkar:test',
      presenceKey: 'u1',
      env: {},
      onStatusChange: (s) => {
        lastStatus = s;
      },
    });
    expect(lastStatus).toBe('offline');
    ch.sendBroadcast('ping', {});
    ch.trackPresence({});
    ch.close();
  });

  it('enforces Streak Api tiers (flame / blue / plasma / gold crown) and 1x weekly Streak Freeze', () => {
    expect(computeStreakTier(3)).toBe('flame');
    expect(computeStreakTier(7)).toBe('blue-flame');
    expect(computeStreakTier(30)).toBe('plasma-flame');
    expect(computeStreakTier(100)).toBe('gold-crown');
    expect(getStreakTierBadge('gold-crown')).toContain('👑');

    const base: MutualStreak = {
      pairId: 'a-b',
      currentCount: 13,
      longestCount: 13,
      lastInteractionDay: '2026-12-01',
      freezeRemaining: 1,
      tier: 'blue-flame',
      atRisk: false,
    };

    // Missed 1 calendar day (diff = 2): auto-uses Streak Freeze!
    const preserved = updateMutualStreak(base, '2026-12-03');
    expect(preserved.currentCount).toBe(14);
    expect(preserved.freezeRemaining).toBe(0);

    // Missed again with 0 freeze left: resets to 1
    const reset = updateMutualStreak(preserved, '2026-12-05');
    expect(reset.currentCount).toBe(1);
    expect(reset.longestCount).toBe(14);
  });

  it('validates 24-hour Music Notes TTL expiry', () => {
    const now = Date.now();
    expect(
      isMusicNoteActive(
        {
          id: 'n1',
          authorHandle: '@user',
          text: 'Malam tenang',
          createdAtMs: now - 3600_000,
          expiresAtMs: now + 23 * 3600_000,
        },
        now
      )
    ).toBe(true);

    expect(
      isMusicNoteActive(
        {
          id: 'n2',
          authorHandle: '@user',
          text: 'Sudah lewat 24 jam',
          createdAtMs: now - 26 * 3600_000,
          expiresAtMs: now - 2 * 3600_000,
        },
        now
      )
    ).toBe(false);
  });

  it('computes Lingkar NTP-like playback sync offset, queue voting order & 35% voice auto-ducking', () => {
    // Playing: 2 seconds elapsed with 200ms clock offset -> 42.2s
    expect(computeSyncedPositionSec(40, 10_000, 12_000, 200, true)).toBe(42.2);
    // Paused: stays fixed at 40s
    expect(computeSyncedPositionSec(40, 10_000, 15_000, 200, false)).toBe(40);

    const q: LingkarQueueItem[] = [
      {
        id: 'q1',
        track: { id: 't1', title: 'Track A', artist: 'Artist A', duration: 200, artworkUrl: null },
        addedBy: 'User 1',
        votes: [],
        addedAtMs: 1000,
      },
      {
        id: 'q2',
        track: { id: 't2', title: 'Track B', artist: 'Artist B', duration: 210, artworkUrl: null },
        addedBy: 'User 2',
        votes: [],
        addedAtMs: 2000,
      },
    ];

    const afterVote = upvoteQueueItem(q, 'q2', 'u1');
    expect(afterVote[0].id).toBe('q2');
    expect(afterVote[0].votes).toEqual(['u1']);

    // Toggle vote off returns FIFO order
    const afterUnvote = upvoteQueueItem(afterVote, 'q2', 'u1');
    expect(afterUnvote[0].id).toBe('q1');

    // Voice auto-ducking reduces volume by 35%
    expect(computeAutoDuckedVolume(0.8, true)).toBe(0.52);
    expect(computeAutoDuckedVolume(0.8, false)).toBe(0.8);
  });

  it('S17: sanitizes TAKT DM text, blocks HTML/XSS & untrusted phishing links', () => {
    expect(sanitizeDmText('<img src=x onerror=alert(1)>').ok).toBe(false);
    expect(sanitizeDmText('Klik https://evil-phish.example/login').ok).toBe(false);
    expect(sanitizeDmText('javascript:alert(1)').ok).toBe(false);
    expect(sanitizeDmText('Dengar ini yuk https://takt-music.vercel.app/?v=abc').ok).toBe(true);
  });
});
