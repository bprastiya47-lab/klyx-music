import { describe, expect, it } from 'vitest';
import {
  buildMusicCalendar,
  computeStreakTier,
  decryptDmPayload,
  encryptDmPayload,
  generateQuizRound,
  isMusicNoteActive,
  sanitizeDmText,
  updateMutualStreak,
} from '../social/dmAndStreak';

describe('Milestone 5: S17 Zero-Trust DM, E2EE, Music Notes 24h, Streak Api & Quiz', () => {
  it('S17: blocks HTML XSS and untrusted phishing links in DM while allowing clean text & TAKT links', () => {
    expect(sanitizeDmText('<script>alert(1)</script>').ok).toBe(false);
    expect(sanitizeDmText('Cek hadiah gratis https://evil-phish.example/claim').ok).toBe(false);
    expect(sanitizeDmText('javascript:alert(1)').ok).toBe(false);

    const safe = sanitizeDmText('Dengerin ini deh https://takt-music.vercel.app/?v=dQw4w9WgXcQ');
    expect(safe.ok).toBe(true);
    expect(safe.text).toContain('takt-music.vercel.app');
  });

  it('S17: supports optional AES-GCM E2EE round-trip for DM payloads', async () => {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    const cipher = await encryptDmPayload('Lagu kita malam ini 🎶', key);
    expect(cipher).not.toContain('Lagu kita');
    const plain = await decryptDmPayload(cipher, key);
    expect(plain).toBe('Lagu kita malam ini 🎶');
  });

  it('enforces 24h Music Notes expiry and Streak Api tiers + weekly Streak Freeze', () => {
    const now = 1_750_000_000_000;
    expect(isMusicNoteActive({ id: '1', authorHandle: 'bayu', text: 'Chill', createdAtMs: now - 1000, expiresAtMs: now + 3600_000 }, now)).toBe(true);
    expect(isMusicNoteActive({ id: '2', authorHandle: 'bayu', text: 'Old', createdAtMs: now - 90_000_000, expiresAtMs: now - 1000 }, now)).toBe(false);

    expect(computeStreakTier(1)).toBe('flame');
    expect(computeStreakTier(7)).toBe('blue-flame');
    expect(computeStreakTier(30)).toBe('plasma-flame');
    expect(computeStreakTier(100)).toBe('gold-crown');

    // Consecutive day increments
    const s1 = updateMutualStreak(
      { pairId: 'p1', currentCount: 6, longestCount: 6, lastInteractionDay: '2026-12-01', freezeRemaining: 1, tier: 'flame', atRisk: false },
      '2026-12-02'
    );
    expect(s1.currentCount).toBe(7);
    expect(s1.tier).toBe('blue-flame');

    // 1 missed day uses Streak Freeze cleanly
    const sFrozen = updateMutualStreak(s1, '2026-12-04');
    expect(sFrozen.currentCount).toBe(8);
    expect(sFrozen.freezeRemaining).toBe(0);

    // 2+ missed days with 0 freeze resets to 1
    const sReset = updateMutualStreak(sFrozen, '2026-12-07');
    expect(sReset.currentCount).toBe(1);
  });

  it('generates TAKT Quiz rounds and Music Calendar entries', () => {
    const q = generateQuizRound([
      { id: '1', title: 'A', artist: 'X' },
      { id: '2', title: 'B', artist: 'Y' },
      { id: '3', title: 'C', artist: 'Z' },
      { id: '4', title: 'D', artist: 'W' },
    ]);
    expect(q).not.toBeNull();
    expect(q!.options.length).toBe(4);

    const cal = buildMusicCalendar([
      { id: 'e1', trackId: '1', title: 'Evaluasi', artist: 'Hindia', genre: 'Indie', mood: 'Reflektif', playedMs: 180_000, durationMs: 200_000, timestamp: Date.parse('2026-12-04T10:00:00Z') },
    ]);
    expect(cal.length).toBe(1);
    expect(cal[0].topTrackTitle).toBe('Evaluasi');
  });
});
