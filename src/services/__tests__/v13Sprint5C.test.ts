import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  decryptVaultPayloadAesGcm,
  encryptVaultPayloadAesGcm,
  generateVaultAesGcmKey,
} from '../auth/tokenVault';
import {
  migrateGuestDataToAccount,
  verifyOAuthCallbackState,
} from '../auth/oauthManager';
import {
  assessClockSkewFromDateHeader,
  detectDeviceClockSkew,
} from '../auth/securityResilience';
import {
  LingkarPeerRateLimiter,
  signLingkarControlMessage,
  verifyLingkarControlMessage,
  type LingkarMessage,
} from '../lingkarProtocol';
import {
  exportBackupPlaylistsOpenFormat,
  exportEncryptedBackup,
  isStrongBackupKdf,
  PBKDF2_ITERATIONS,
  PBKDF2_MIN_ITERATIONS,
  previewEncryptedBackup,
  resolveBackupRestore,
  type BackupPayload,
} from '../secureBackup';
import { stripImageExifBytes } from '../security/mediaFileGuard';
import {
  isPlaylistPinLocked,
  lockPlaylistWithPin,
  PLAYLIST_PIN_PBKDF2_ITERATIONS,
  removePlaylistPinLock,
  verifyPlaylistPin,
} from '../security/playlistVault';
import {
  blockSocialUser,
  formatRichPresenceLabel,
  isDmThreadMuted,
  isIncognitoListeningEnabled,
  isUserBlocked,
  muteDmThread,
  paginateDmMessagesCursor,
  sanitizeDmText,
  setIncognitoListeningEnabled,
  unblockSocialUser,
  unmuteDmThread,
  updateMutualStreakWithGrace,
  type MutualStreak,
} from '../social/dmAndStreak';
import {
  canControlLingkarPlayback,
  computeRealtimeBackoffMs,
  deduplicateQueueVotes,
  hashLingkarPin,
  LingkarClockSyncEstimator,
  toggleVoteSkip,
  upvoteQueueItem,
  verifyLingkarPin,
  type LingkarQueueItem,
} from '../social/lingkarRealtime';
import { createProfilesApi } from '../social/modules/profilesApi';
import * as supabaseClient from '../social/supabaseClient';
import { clearWrappedEvents, loadWrappedEvents, recordWrappedEvent } from '../wrappedStore';

afterEach(() => {
  setIncognitoListeningEnabled(false);
  unblockSocialUser('bad-user-1');
  unmuteDmThread('thread-1');
  clearWrappedEvents();
});

describe('ReFourX v13 Sprint 5C — Social, Lingkar, Auth Vault & Security Hardening', () => {
  it('1. Modular Supabase client keeps 100% export compatibility and migration 003 enforces indexes, CHECK limits & RLS', () => {
    expect(typeof supabaseClient.upsertOwnProfile).toBe('function');
    expect(typeof supabaseClient.updateListeningPresence).toBe('function');
    expect(typeof supabaseClient.getOrCreateDirectThread).toBe('function');
    expect(typeof supabaseClient.sendDirectMessage).toBe('function');
    expect(typeof supabaseClient.touchMutualStreak).toBe('function');
    expect(typeof supabaseClient.createLingkarRoomDb).toBe('function');
    expect(typeof supabaseClient.castLingkarQueueVoteDb).toBe('function');
    expect(typeof supabaseClient.listActiveMusicNotes).toBe('function');
    expect(typeof supabaseClient.publishMusicNote).toBe('function');
    expect(typeof supabaseClient.deleteOwnCloudProfileData).toBe('function');

    const sqlPath = path.resolve(process.cwd(), 'supabase/migrations/003_refourx_hardening.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    expect(sql).toContain('idx_dm_messages_thread_created');
    expect(sql).toContain('idx_music_notes_expires_at');
    expect(sql).toContain('idx_follows_follower_following');
    expect(sql).toContain('dm_messages_body_len');
    expect(sql).toContain('profiles_bio_len');
    expect(sql).toContain('music_notes_text_len');
    expect(sql).toContain('create policy "profiles_read_scoped"');
    expect(sql).toContain('create policy "dm_messages_insert_member_unblocked"');
    expect(sql).toContain('create table if not exists public.lingkar_queue_votes');
  });

  it('2. Lingkar realtime enforces exponential backoff, NTP clock offset (<250ms), Host/Listener roles, 6-digit PIN & 1-vote-per-user', async () => {
    const b0 = computeRealtimeBackoffMs(0, { baseMs: 1000, maxMs: 30_000, jitterRatio: 0 });
    const b1 = computeRealtimeBackoffMs(1, { baseMs: 1000, maxMs: 30_000, jitterRatio: 0 });
    const b2 = computeRealtimeBackoffMs(2, { baseMs: 1000, maxMs: 30_000, jitterRatio: 0 });
    expect(b0).toBe(1000);
    expect(b1).toBe(2000);
    expect(b2).toBe(4000);

    const estimator = new LingkarClockSyncEstimator();
    // Simulate host clock +120ms ahead of listener clock across samples (with 1 noisy spike)
    estimator.recordSample(1000, 1130, 1020); // rtt 20, offset +120
    estimator.recordSample(2000, 2135, 2030); // rtt 30, offset +120
    estimator.recordSample(3000, 3500, 3400); // rtt 400 (spike)
    expect(estimator.getOffsetMs()).toBe(120);
    expect(estimator.needsDriftCorrection(10.0, 10.12)).toBe(false);
    expect(estimator.needsDriftCorrection(10.0, 10.35)).toBe(true);

    expect(canControlLingkarPlayback('host')).toBe(true);
    expect(canControlLingkarPlayback('listener')).toBe(false);

    const pinHash = await hashLingkarPin('ROOM-99', '482910');
    expect(pinHash).toBeTruthy();
    expect(await verifyLingkarPin('ROOM-99', '482910', pinHash!)).toBe(true);
    expect(await verifyLingkarPin('ROOM-99', '000000', pinHash!)).toBe(false);
    expect(await hashLingkarPin('ROOM-99', '1234')).toBeNull();

    // Strict 1-vote-per-user dedupe on queue & vote-skip
    const noisyQueue: LingkarQueueItem[] = [
      {
        id: 'item-1',
        track: { id: 't1', title: 'Lagu A', artist: 'Artis A', duration: 200, artworkUrl: null },
        addedBy: 'u1',
        votes: ['u2', 'u2', 'u2'],
        addedAtMs: 1000,
      },
    ];
    const deduped = deduplicateQueueVotes(noisyQueue);
    expect(deduped[0].votes).toEqual(['u2']);
    const afterUpvote = upvoteQueueItem(deduped, 'item-1', 'u3');
    expect(afterUpvote[0].votes).toEqual(['u2', 'u3']);

    const skip1 = toggleVoteSkip({ trackId: 't1', voterIds: ['u1', 'u1'], requiredVotes: 2, triggered: false }, 't1', 'u2', 4);
    expect(skip1.voterIds).toEqual(['u1', 'u2']);
    expect(skip1.triggered).toBe(true);
  });

  it('3. Lingkar protocol verifies HMAC-SHA256 control signatures and applies per-peer rate limiting', async () => {
    const secret = 'refourx-room-hmac-secret-256bit';
    const now = Date.now();
    const msg: LingkarMessage = {
      type: 'playback-sync',
      track: { id: 'yt:abc123', title: 'Senja Teduh', artist: 'Nadia', duration: 210 },
      positionSec: 42,
      playing: true,
      sentAtMs: now,
    };

    const signed = await signLingkarControlMessage(msg, secret, now);
    const verified = await verifyLingkarControlMessage(signed, secret, 'admin', { nowMs: now + 500 });
    expect(verified.ok).toBe(true);

    const tampered = await verifyLingkarControlMessage(
      { ...signed, payload: signed.payload.replace('42', '99') },
      secret,
      'admin',
      { nowMs: now + 500 }
    );
    expect(tampered.ok).toBe(false);

    const expired = await verifyLingkarControlMessage(signed, secret, 'admin', {
      nowMs: now + 60_000,
      maxAgeMs: 15_000,
    });
    expect(expired.ok).toBe(false);

    const limiter = new LingkarPeerRateLimiter(3, 5000);
    expect(limiter.allow('peer-a', 1000).allowed).toBe(true);
    expect(limiter.allow('peer-a', 1200).allowed).toBe(true);
    expect(limiter.allow('peer-a', 1400).allowed).toBe(true);
    expect(limiter.allow('peer-a', 1600).allowed).toBe(false);
    expect(limiter.allow('peer-b', 1600).allowed).toBe(true);
    expect(limiter.allow('peer-a', 6500).allowed).toBe(true);
  });

  it('4. DM sanitizer strips Unicode BiDi/control/zero-width spoofing, supports cursor pagination, UTC Streak 6h grace, block/mute & Incognito Listening', async () => {
    // BiDi override & zero-width characters stripped cleanly
    const clean = sanitizeDmText('Halo\u202E \u200BDunia\u0007 Musik\uFEFF!');
    expect(clean.ok).toBe(true);
    expect(clean.text).toBe('Halo Dunia Musik!');

    // BiDi obfuscated HTML still rejected
    const sneakHtml = sanitizeDmText('<\u200Bscript>alert(1)</script>');
    expect(sneakHtml.ok).toBe(false);

    // Cursor pagination
    const messages = Array.from({ length: 7 }, (_, i) => ({
      id: `m${i + 1}`,
      created_at: `2026-06-0${i + 1}T10:00:00.000Z`,
    }));
    const page1 = paginateDmMessagesCursor(messages, { limit: 3 });
    expect(page1.items.map((m) => m.id)).toEqual(['m5', 'm6', 'm7']);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).toBe('2026-06-05T10:00:00.000Z');

    const page2 = paginateDmMessagesCursor(messages, { cursor: page1.nextCursor, limit: 3 });
    expect(page2.items.map((m) => m.id)).toEqual(['m2', 'm3', 'm4']);
    expect(page2.hasMore).toBe(true);

    // UTC Streak + 6-hour grace period
    const baseStreak: MutualStreak = {
      pairId: 'a:b',
      currentCount: 5,
      longestCount: 5,
      lastInteractionDay: '2026-06-01',
      freezeRemaining: 1,
      tier: 'flame',
      atRisk: false,
    };
    const withinGrace = updateMutualStreakWithGrace(baseStreak, '2026-06-03T04:30:00Z', 6);
    expect(withinGrace.graceApplied).toBe(true);
    expect(withinGrace.currentCount).toBe(6);
    expect(withinGrace.freezeRemaining).toBe(1); // Did NOT burn freeze

    const afterGraceNoFreeze = updateMutualStreakWithGrace(
      { ...baseStreak, freezeRemaining: 0 },
      '2026-06-03T07:00:00Z',
      6
    );
    expect(afterGraceNoFreeze.graceApplied).toBe(false);
    expect(afterGraceNoFreeze.currentCount).toBe(1);

    // Block & Mute
    blockSocialUser('bad-user-1');
    expect(isUserBlocked('bad-user-1')).toBe(true);
    muteDmThread('thread-1', 60_000);
    expect(isDmThreadMuted('thread-1')).toBe(true);

    // Incognito Listening suppresses Wrapped recording, Rich Presence label, & Supabase presence payload
    setIncognitoListeningEnabled(true);
    expect(isIncognitoListeningEnabled()).toBe(true);
    expect(formatRichPresenceLabel('Sempurna', 60, true)).toBeNull();
    const recorded = recordWrappedEvent({
      trackId: 'incog-1',
      title: 'Rahasia',
      artist: 'Anonim',
      genre: 'Indie',
      mood: 'Tenang',
      playedMs: 60_000,
      durationMs: 180_000,
      timestamp: Date.now(),
    });
    expect(recorded).toBe(false);
    expect(loadWrappedEvents()).toHaveLength(0);

    const patchedBodies: Array<Record<string, unknown>> = [];
    const profiles = createProfilesApi({
      isSupabaseConfigured: () => true,
      supabaseFetch: async (_path, opts) => {
        if (opts?.body && typeof opts.body === 'object') {
          patchedBodies.push(opts.body as Record<string, unknown>);
        }
        return { data: null, error: null };
      },
    });
    await profiles.updateListeningPresence('user-1', {
      id: 't1',
      title: 'Private Song',
      artist: 'Artist',
      genre: 'Pop',
      duration: 200,
      artworkUrl: null,
      streamUrl: null,
      source: 'youtube',
    });
    expect(patchedBodies[0]?.current_track_json).toBeNull();
  });

  it('5. Token Vault AES-256-GCM encrypts/decrypts tokens, OAuth state rejects missing/mismatch, guest migration & clock skew work', async () => {
    const key = await generateVaultAesGcmKey(false);
    const secretJson = JSON.stringify({ accessToken: 'tok_secret_123', refreshToken: 'ref_456' });
    const env = await encryptVaultPayloadAesGcm(secretJson, key);
    expect(env.alg).toBe('AES-256-GCM');
    expect(env.ciphertextBase64).not.toContain('tok_secret_123');
    const plain = await decryptVaultPayloadAesGcm(env, key);
    expect(plain).toBe(secretJson);

    const wrongKey = await generateVaultAesGcmKey(false);
    await expect(decryptVaultPayloadAesGcm(env, wrongKey)).rejects.toThrow();

    expect(verifyOAuthCallbackState('csrf-state-xyz', 'csrf-state-xyz').ok).toBe(true);
    expect(verifyOAuthCallbackState('csrf-state-xyz', '').ok).toBe(false);
    expect(verifyOAuthCallbackState('csrf-state-xyz', 'wrong-state').ok).toBe(false);

    const migration = migrateGuestDataToAccount('uid-demo-1');
    expect(migration.migratedToUserId).toBe('uid-demo-1');

    // Clock skew detection
    const serverTime = Date.parse('2026-06-15T12:00:00Z');
    const skewedReport = assessClockSkewFromDateHeader(
      'Mon, 15 Jun 2026 12:00:00 GMT',
      serverTime + 180_000 // client 3 minutes ahead
    );
    expect(skewedReport.skewed).toBe(true);
    expect(skewedReport.warning).toContain('3 menit');

    const okReport = await detectDeviceClockSkew('', async () => {
      return new Response(JSON.stringify({ ok: true, timestamp: new Date().toISOString() }), {
        status: 200,
        headers: { 'content-type': 'application/json', date: new Date().toUTCString() },
      });
    });
    expect(okReport.skewed).toBe(false);
  });

  it('6. Encrypted Backup supports >=310k PBKDF2, preview, Merge vs Replace, open-format exports, EXIF stripping, Playlist Vault & tight CSP', async () => {
    expect(PBKDF2_MIN_ITERATIONS).toBe(310_000);
    expect(PBKDF2_ITERATIONS).toBeGreaterThanOrEqual(310_000);
    expect(isStrongBackupKdf(310_000)).toBe(true);
    expect(isStrongBackupKdf(100_000)).toBe(false);

    const incoming: BackupPayload = {
      schemaVersion: 1,
      exportedAt: Date.now(),
      playlists: [
        { id: 'pl-1', name: 'Senja Santai' },
        { id: 'pl-2', name: 'Kerja Fokus' },
      ],
      preferences: { eqPreset: 'warm' },
      wrappedEvents: [{ id: 'ev-2', trackId: 't2', timestamp: 2000 }],
    };
    const current: BackupPayload = {
      schemaVersion: 1,
      exportedAt: Date.now() - 10_000,
      playlists: [{ id: 'pl-0', name: 'Lokal Lama' }],
      preferences: { theme: 'amoled' },
      wrappedEvents: [{ id: 'ev-1', trackId: 't1', timestamp: 1000 }],
    };

    const encrypted = await exportEncryptedBackup(incoming, 'SandiKuat#2026', 310_000);
    const preview = await previewEncryptedBackup(encrypted, 'SandiKuat#2026');
    expect(preview.kdfStrong).toBe(true);
    expect(preview.playlistCount).toBe(2);
    expect(preview.playlistNames).toEqual(['Senja Santai', 'Kerja Fokus']);

    const merged = resolveBackupRestore(current, incoming, 'merge');
    expect(merged.playlists).toHaveLength(3);
    expect(merged.wrappedEvents).toHaveLength(2);
    expect(merged.preferences).toEqual({ theme: 'amoled', eqPreset: 'warm' });

    const replaced = resolveBackupRestore(current, incoming, 'replace');
    expect(replaced.playlists).toHaveLength(2);
    expect(replaced.wrappedEvents).toHaveLength(1);

    const m3u8 = exportBackupPlaylistsOpenFormat(
      [{ id: 't1', title: 'Hati-Hati di Jalan', artist: 'Tulus', durationSec: 242 }],
      'm3u8'
    );
    expect(m3u8).toContain('#EXTM3U');
    expect(m3u8).toContain('Tulus - Hati-Hati di Jalan');

    const csv = exportBackupPlaylistsOpenFormat(
      [{ id: 't1', title: '=CMD()', artist: 'Artis', durationSec: 180 }],
      'csv'
    );
    expect(csv).toContain(`"'=CMD()"`); // CSV formula injection neutralized

    // EXIF stripping on synthetic JPEG containing APP1 EXIF segment
    const exifPayload = new TextEncoder().encode('Exif\0\0GPS:6.2S,106.8E');
    const app1Len = exifPayload.length + 2;
    const jpegWithExif = new Uint8Array([
      0xff, 0xd8, // SOI
      0xff, 0xe1, (app1Len >> 8) & 0xff, app1Len & 0xff, ...exifPayload, // APP1 EXIF
      0xff, 0xda, 0x00, 0x08, 0x01, 0x02, 0x03, 0x04, // SOS + data
      0xff, 0xd9, // EOI
    ]);
    const strippedJpeg = stripImageExifBytes(jpegWithExif);
    expect(strippedJpeg.safe).toBe(true);
    expect(strippedJpeg.removedMetadata).toBe(true);
    expect(strippedJpeg.strippedBytes).toBeGreaterThan(0);
    expect(new TextDecoder().decode(strippedJpeg.bytes)).not.toContain('GPS:6.2S');

    // EXIF / tEXt stripping on synthetic PNG
    const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const makePngChunk = (type: string, data: number[]) => {
      const len = data.length;
      return [
        (len >>> 24) & 0xff, (len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff,
        type.charCodeAt(0), type.charCodeAt(1), type.charCodeAt(2), type.charCodeAt(3),
        ...data,
        0x00, 0x00, 0x00, 0x00, // dummy CRC
      ];
    };
    const pngWithText = new Uint8Array([
      ...pngSig,
      ...makePngChunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]),
      ...makePngChunk('tEXt', Array.from(new TextEncoder().encode('Author\0SecretGPS'))),
      ...makePngChunk('IEND', []),
    ]);
    const strippedPng = stripImageExifBytes(pngWithText);
    expect(strippedPng.safe).toBe(true);
    expect(strippedPng.removedMetadata).toBe(true);
    expect(new TextDecoder().decode(strippedPng.bytes)).not.toContain('SecretGPS');

    // Playlist Vault PIN lock uses >= 310,000 PBKDF2 iterations
    expect(PLAYLIST_PIN_PBKDF2_ITERATIONS).toBe(310_000);
    expect(await lockPlaylistWithPin('pl-secret-5c', '246810')).toBe(true);
    expect(isPlaylistPinLocked('pl-secret-5c')).toBe(true);
    expect(await verifyPlaylistPin('pl-secret-5c', '246810')).toBe(true);
    expect(await verifyPlaylistPin('pl-secret-5c', '111111')).toBe(false);
    expect(await removePlaylistPinLock('pl-secret-5c', '246810')).toBe(true);

    // vercel.json CSP has no bare wildcard wss:
    const vercelJson = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8')
    ) as { headers?: Array<{ headers?: Array<{ key: string; value: string }> }> };
    const csp =
      vercelJson.headers
        ?.flatMap((h) => h.headers || [])
        .find((h) => h.key === 'Content-Security-Policy')?.value || '';
    const connectDirective =
      csp
        .split(';')
        .map((s) => s.trim())
        .find((s) => s.startsWith('connect-src ')) || '';
    expect(connectDirective.split(/\s+/)).not.toContain('wss:');
    expect(connectDirective.split(/\s+/)).toContain('wss://*.supabase.co');
  });
});
