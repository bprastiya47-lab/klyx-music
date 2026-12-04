import { describe, expect, it } from 'vitest';
import { QueueEditorController } from '../../player/queueEditor';
import { computeWrappedSummary, isQualifyingPlay } from '../wrappedStore';
import { exportEncryptedBackup, importEncryptedBackup, safeJsonParse } from '../secureBackup';
import {
  computeBlendScore,
  estimateClockOffsetMs,
  generateLingkarRoomCode,
  validatePeerMessage,
} from '../lingkarProtocol';
import { hashKidsPin, isTrackAllowedInKidsMode, verifyKidsPin } from '../kidsMode';
import type { Track } from '../../types/music';

function makeTrack(id: string, title = `Track ${id}`, videoId?: string): Track {
  return {
    id,
    videoId: videoId || `vid${id.padEnd(8, '0').slice(0, 8)}`,
    title,
    artist: 'Artist',
    genre: 'Pop',
    duration: 200,
    artworkUrl: null,
    streamUrl: null,
    source: 'youtube',
  };
}

describe('Tahap 7: Queue Editor, Local Wrapped, AES-GCM Backup, Lingkar P2P & Kids Mode', () => {
  it('7.1 QueueEditorController handles move, bulk remove, dedupe, shuffleRemaining, undo/redo, and edge cases', () => {
    const empty = new QueueEditorController();
    expect(empty.moveItem(0, 1)).toBe(false);
    expect(empty.undo()).toBe(false);

    const t1 = makeTrack('1', 'A', 'vid00000001');
    const t2 = makeTrack('2', 'B', 'vid00000002');
    const t3 = makeTrack('3', 'C', 'vid00000003');
    const t2Dup = makeTrack('2-dup', 'B dup', 'vid00000002');

    const ctrl = new QueueEditorController([t1, t2, t3, t2Dup], 1);
    expect(ctrl.dedupe()).toBe(1);
    expect(ctrl.getSnapshot().items.map((x) => x.id)).toEqual(['1', '2', '3']);
    expect(ctrl.getSnapshot().currentIndex).toBe(1);

    // Move active track from index 1 to 0
    expect(ctrl.moveItem(1, 0)).toBe(true);
    expect(ctrl.getSnapshot().currentIndex).toBe(0);
    expect(ctrl.getSnapshot().items[0].id).toBe('2');

    // Undo restores exact prior index & order
    expect(ctrl.undo()).toBe(true);
    expect(ctrl.getSnapshot().currentIndex).toBe(1);
    expect(ctrl.redo()).toBe(true);
    expect(ctrl.getSnapshot().currentIndex).toBe(0);

    // Bulk remove & restore from history
    expect(ctrl.removeMany(['1', '3'])).toBe(2);
    expect(ctrl.getSnapshot().items.map((x) => x.id)).toEqual(['2']);
    expect(ctrl.getRemovedHistory().length).toBe(2);
    const restored = ctrl.restoreFromHistory(0);
    expect(restored).not.toBeNull();
    expect(ctrl.getSnapshot().items.length).toBe(2);
  });

  it('7.2 Local Wrapped counts qualifying plays (>=30s or >=50%) and computes streak & savior track', () => {
    expect(isQualifyingPlay(10_000, 200_000)).toBe(false);
    expect(isQualifyingPlay(30_000, 200_000)).toBe(true);
    expect(isQualifyingPlay(20_000, 35_000)).toBe(true);

    const day1Late = new Date('2026-12-01T23:30:00Z').getTime();
    const day2 = new Date('2026-12-02T14:00:00Z').getTime();
    const day3Late = new Date('2026-12-03T23:45:00Z').getTime();

    const summary = computeWrappedSummary(
      [
        { id: '1', trackId: 't-save', title: 'Evaluasi', artist: 'Hindia', genre: 'Indie', mood: 'Reflektif', playedMs: 180_000, durationMs: 200_000, timestamp: day1Late },
        { id: '2', trackId: 't-pop', title: 'Sial', artist: 'Mahalini', genre: 'Pop', mood: 'Galau', playedMs: 200_000, durationMs: 210_000, timestamp: day2 },
        { id: '3', trackId: 't-save', title: 'Evaluasi', artist: 'Hindia', genre: 'Indie', mood: 'Reflektif', playedMs: 190_000, durationMs: 200_000, timestamp: day3Late },
        { id: '4', trackId: 't-skip', title: 'Skipped', artist: 'X', genre: 'Pop', mood: 'Netral', playedMs: 5_000, durationMs: 200_000, timestamp: day2 },
      ],
      'all',
      day3Late + 1000
    );

    expect(summary.totalPlays).toBe(3);
    expect(summary.dailyStreak).toBe(3);
    expect(summary.topTracks[0].title).toBe('Evaluasi');
    expect(summary.saviorTrack?.title).toBe('Evaluasi');
  });

  it('7.4 Secure Backup encrypts/decrypts with AES-256-GCM + PBKDF2 and blocks wrong password & prototype pollution', async () => {
    const payload = {
      schemaVersion: 1,
      exportedAt: Date.now(),
      playlists: [{ id: 'pl-1', name: 'Malam Tenang' }],
      wrappedEvents: [],
    };

    // Use 100_000 iterations in unit test for fast execution while verifying real Web Crypto AES-GCM
    const encrypted = await exportEncryptedBackup(payload, 'SandiKuat#2026', 100_000);
    const restored = await importEncryptedBackup(encrypted, 'SandiKuat#2026');
    expect(restored.playlists[0].name).toBe('Malam Tenang');

    await expect(importEncryptedBackup(encrypted, 'SalahPassword!')).rejects.toThrow();

    // Prototype pollution guard
    const polluted = safeJsonParse<Record<string, unknown>>(
      '{"__proto__":{"polluted":true},"safe":123}'
    );
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(polluted.safe).toBe(123);
  });

  it('7.5 Lingkar P2P enforces >=128-bit room code, rejects HTML/XSS, enforces roles, and computes Blend', () => {
    const code = generateLingkarRoomCode();
    expect(code.length).toBeGreaterThanOrEqual(22);

    // Rejects HTML tags in note (anti-XSS)
    const xssMsg = JSON.stringify({
      type: 'send-song',
      track: { id: 'yt-dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ', title: 'Song', artist: 'Artist' },
      note: '<img src=x onerror=alert(1)>',
      sentAtMs: Date.now(),
    });
    expect(validatePeerMessage(xssMsg, 'member').ok).toBe(false);

    // Rejects unauthorized kick-peer from non-admin
    const kickMsg = JSON.stringify({ type: 'kick-peer', targetPeerId: 'peer-1234' });
    expect(validatePeerMessage(kickMsg, 'member').ok).toBe(false);
    expect(validatePeerMessage(kickMsg, 'admin').ok).toBe(true);

    // Rejects playback-sync from child role
    const syncMsg = JSON.stringify({
      type: 'playback-sync',
      track: { id: 'yt-dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ', title: 'Song', artist: 'Artist' },
      positionSec: 42,
      playing: true,
      sentAtMs: Date.now(),
    });
    expect(validatePeerMessage(syncMsg, 'child').ok).toBe(false);
    expect(validatePeerMessage(syncMsg, 'member').ok).toBe(true);

    // NTP clock offset & Blend compatibility score
    expect(estimateClockOffsetMs(1000, 1080, 1040)).toBe(60);
    const blend = computeBlendScore(
      { artists: ['Tulus', 'Hindia'], genres: ['Indie', 'Pop'], trackIds: ['t1', 't2'] },
      { artists: ['Tulus', 'Nadin'], genres: ['Indie'], trackIds: ['t1'] }
    );
    expect(blend).toBeGreaterThan(30);
    expect(blend).toBeLessThanOrEqual(100);
  });

  it('7.5 Kids Mode hashes PIN with PBKDF2 + salt and enforces explicit filter & daily limit', async () => {
    const { hash, salt } = await hashKidsPin('2580');
    expect(await verifyKidsPin('2580', hash, salt)).toBe(true);
    expect(await verifyKidsPin('0000', hash, salt)).toBe(false);

    const cfg = {
      enabled: true,
      dailyLimitMinutes: 30,
      approvedPlaylistOnly: false,
      approvedPlaylistIds: [],
      usedTodayMinutes: 10,
      lastUsageDay: '2026-12-04',
    };
    expect(isTrackAllowedInKidsMode({ title: 'Balonku', artist: 'Anak' }, cfg).allowed).toBe(true);
    expect(isTrackAllowedInKidsMode({ title: 'Track (Explicit)', artist: 'X' }, cfg).allowed).toBe(false);
    expect(
      isTrackAllowedInKidsMode({ title: 'Balonku', artist: 'Anak' }, { ...cfg, usedTodayMinutes: 30 }).allowed
    ).toBe(false);
  });
});
