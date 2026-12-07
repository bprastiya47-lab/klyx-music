import crypto from 'node:crypto';
import express from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  IdempotencyKeyGuard,
  TokenBucketRateLimiter,
  validateBearerJwt,
} from '../../../server/limits';
import { MAX_JSON_PAYLOAD_BYTES, registerApiRoutes } from '../../../server/core';
import {
  advanceStudyPomodoroTick,
  generateWhiteNoiseSamples,
  getStudyModeStatus,
  isSocialNotificationsBlockedByStudyMode,
  POMODORO_BREAK_SEC,
  POMODORO_FOCUS_SEC,
  updateStudyModeStatus,
} from '../../audio/ambienceSynth';
import {
  APP_LANGUAGE_OPTIONS,
  getTranslations,
  I18N_DICTIONARY,
} from '../../utils/appPreferences';
import {
  computeVerseLoopBounds,
  deleteVocabFlashcard,
  LANGUAGE_PRACTICE_SPEEDS,
  loadVocabDeck,
  lookupLyricWordMeaning,
  markVocabReviewed,
  romanizeLyricLine,
  romanizeMandarinPinyin,
  saveVocabFlashcard,
} from '../lyrics/bilingualEngine';
import {
  fetchSpotifyPlaylistItems,
  resyncSpotifyPlaylist,
} from '../importers/spotifyApi';
import { buildCanonicalImportKey } from '../importers/parsers';
import {
  buildIdempotentHeaders,
  checkServerHealth,
  DebouncedDiskWriter,
  retryWithBackoffJitter,
  TrackSwitchRaceGuard,
  validateClientJwt,
} from '../auth/securityResilience';
import {
  loadConnectedDevices,
  registerPairedDevice,
  revokeConnectedDevice,
} from '../auth/klyxConnect';

function signTestHs256Jwt(
  payload: Record<string, unknown>,
  secret: string,
  header: Record<string, unknown> = { alg: 'HS256', typ: 'JWT' }
): string {
  const b64url = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
  const h = b64url(header);
  const p = b64url(payload);
  const sig = crypto.createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url');
  return `${h}.${p}.${sig}`;
}

describe('v8 — Spotify Full Pagination (>500 Tracks), ISRC Matching & Re-Sync', () => {
  it('fetches 100% of a 550-track Spotify playlist across 6 pages without truncation', async () => {
    const TOTAL = 550;
    const mockFetch = vi.fn(async (url: string) => {
      const parsed = new URL(url);
      const offset = Number(parsed.searchParams.get('offset') || '0');
      const limit = Number(parsed.searchParams.get('limit') || '100');
      const end = Math.min(TOTAL, offset + limit);
      const items = [];
      for (let i = offset; i < end; i++) {
        items.push({
          is_local: false,
          item: {
            type: 'track',
            name: `Track #${i + 1}`,
            artists: [{ name: `Artist ${i % 20}` }],
            album: { name: 'Mega Album', images: [{ url: 'https://i.scdn.co/image/cover1' }] },
            duration_ms: 195_000,
            external_ids: { isrc: `USRC176${String(i).padStart(5, '0')}` },
            uri: `spotify:track:trk_${i}`,
          },
        });
      }
      // Deliberately omit `next` on page 3 to verify offset-based fallback pagination works too!
      const next =
        end < TOTAL && offset !== 200
          ? `https://api.spotify.com/v1/playlists/pl550/items?limit=100&offset=${end}`
          : null;
      return new Response(JSON.stringify({ total: TOTAL, next, items }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const progressCalls: number[] = [];
    const res = await fetchSpotifyPlaylistItems('pl550', 'Mega Mix 550', {
      accessToken: 'tok_spotify_valid',
      fetchFn: mockFetch,
      onProgress: (fetched) => progressCalls.push(fetched),
    });

    expect(res.ok).toBe(true);
    expect(res.fetchedCount).toBe(550);
    expect(res.totalReported).toBe(550);
    expect(res.bundle?.entries.length).toBe(550);
    expect(res.bundle?.entries[0].isrc).toBe('USRC17600000');
    expect(res.bundle?.entries[549].title).toBe('Track #550');
    expect(progressCalls.at(-1)).toBe(550);
  });

  it('re-syncs Spotify playlist changes accurately via ISRC + normalized metadata + duration', async () => {
    const mockFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          total: 2,
          next: null,
          items: [
            {
              item: {
                type: 'track',
                name: 'Existing Song (Remastered 2026)',
                artists: [{ name: 'Tulus' }],
                duration_ms: 210_000,
                external_ids: { isrc: 'IDKLY2600001' },
                uri: 'spotify:track:1',
              },
            },
            {
              item: {
                type: 'track',
                name: 'Brand New Track',
                artists: [{ name: 'Bernadya' }],
                duration_ms: 204_000,
                external_ids: { isrc: 'IDKLY2600002' },
                uri: 'spotify:track:2',
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    });

    const diff = await resyncSpotifyPlaylist(
      'pl_sync',
      'Favorit ID',
      [
        {
          id: 'local-1',
          title: 'Existing Song',
          artist: 'Tulus',
          duration: 210,
          importMeta: { isrc: 'IDKLY2600001' },
        },
        {
          id: 'local-removed',
          title: 'Old Removed Track',
          artist: 'Someone',
          duration: 180,
          importMeta: { isrc: 'IDKLY2699999' },
        },
      ],
      { accessToken: 'tok_spotify_valid', fetchFn: mockFetch }
    );

    expect(diff.ok).toBe(true);
    expect(diff.unchangedCount).toBe(1);
    expect(diff.addedEntries.map((e) => e.title)).toEqual(['Brand New Track']);
    expect(diff.removedTrackIds).toEqual(['local-removed']);

    expect(
      buildCanonicalImportKey({
        title: 'Hati-Hati di Jalan (Official Audio)',
        artist: 'Tulus',
        durationSec: 242,
      })
    ).toBe(
      buildCanonicalImportKey({
        title: 'Hati-Hati di Jalan',
        artist: 'Tulus',
        durationSec: 241,
      })
    );
  });
});

describe('v8 — Language Learning, Study Mode (Pomodoro + Ambience) & 7-Language i18n', () => {
  beforeEach(() => {
    if (typeof localStorage !== 'undefined' && typeof localStorage.clear === 'function') {
      try {
        localStorage.clear();
      } catch {
        // Ignore Node experimental localStorage
      }
    }
  });

  it('supports Mandarin Pinyin, word dictionary lookup, vocab flashcards, A-B loop & 0.75x/0.85x tempo', () => {
    expect(LANGUAGE_PRACTICE_SPEEDS).toEqual([0.75, 0.85, 1]);
    expect(romanizeMandarinPinyin('我爱你')).toContain('wǒ');
    expect(romanizeLyricLine('我爱你')).toContain('ài');

    const meaning = lookupLyricWordMeaning('사랑해', 'id');
    expect(meaning.meaning.toLowerCase()).toContain('mencintaimu');
    expect(meaning.phonetic).toBe('saranghae');

    const saved = saveVocabFlashcard({
      word: '사랑해',
      phonetic: 'saranghae',
      meaning: 'aku mencintaimu',
      exampleLine: '사랑해 영원히',
      trackTitle: 'Seoul Night',
    });
    expect(saved.length).toBe(1);
    expect(loadVocabDeck().length).toBe(1);

    const reviewed = markVocabReviewed(saved[0].id);
    expect(reviewed[0].reviewCount).toBe(1);

    const afterDel = deleteVocabFlashcard(saved[0].id);
    expect(afterDel.length).toBe(0);

    const bounds = computeVerseLoopBounds(
      [{ time: 10 }, { time: 13 }, { time: 17.5 }],
      0,
      200
    );
    expect(bounds).toEqual({ startSec: 10, endSec: 17.5 });
  });

  it('runs Pomodoro 25/5 Study Mode, blocks social notifications, and synthesizes white noise', () => {
    updateStudyModeStatus({
      active: true,
      phase: 'focus',
      remainingSec: 1,
      completedSessions: 0,
      blockSocialNotifications: true,
      ambiencePreset: 'white-noise',
    });
    expect(isSocialNotificationsBlockedByStudyMode()).toBe(true);

    const next = advanceStudyPomodoroTick();
    expect(next.phase).toBe('break');
    expect(next.remainingSec).toBe(POMODORO_BREAK_SEC);
    expect(next.completedSessions).toBe(1);

    updateStudyModeStatus({ active: false, phase: 'focus', remainingSec: POMODORO_FOCUS_SEC });
    expect(isSocialNotificationsBlockedByStudyMode()).toBe(false);
    expect(getStudyModeStatus().remainingSec).toBe(POMODORO_FOCUS_SEC);

    const white = generateWhiteNoiseSamples(1024);
    expect(white.length).toBe(1024);
    expect(Math.max(...Array.from(white).map(Math.abs))).toBeLessThanOrEqual(0.3);
  });

  it('provides full 7-language i18n dictionary (ID, EN, JA, KO, ZH, AR RTL, ES)', () => {
    const codes = APP_LANGUAGE_OPTIONS.map((l) => l.code);
    expect(codes).toEqual(['id', 'en', 'ja', 'ko', 'zh', 'ar', 'es']);
    expect(APP_LANGUAGE_OPTIONS.find((l) => l.code === 'ar')?.dir).toBe('rtl');
    for (const code of codes) {
      expect(I18N_DICTIONARY[code].settingsTitle.length).toBeGreaterThan(0);
      expect(getTranslations(code).navHome.length).toBeGreaterThan(0);
    }
  });
});

describe('v8 — Security Hardening, Resilience, KLYX Connect & /api/health', () => {
  let server: http.Server | null = null;
  let baseUrl = '';

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
  });

  it('enforces dual per-IP & per-user token-bucket rate limiter, strict JWT validation & idempotency guard', () => {
    const limiter = new TokenBucketRateLimiter();
    const r1 = limiter.consumePerIpAndUser('10.0.0.1', 'user-1', { capacity: 2, refillPerSec: 0.5 }, { capacity: 2, refillPerSec: 0.5 }, 1000);
    const r2 = limiter.consumePerIpAndUser('10.0.0.1', 'user-1', { capacity: 2, refillPerSec: 0.5 }, { capacity: 2, refillPerSec: 0.5 }, 1000);
    const r3 = limiter.consumePerIpAndUser('10.0.0.1', 'user-1', { capacity: 2, refillPerSec: 0.5 }, { capacity: 2, refillPerSec: 0.5 }, 1000);
    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);
    // After refill window passes, token recovers
    const r4 = limiter.consumePerIpAndUser('10.0.0.1', 'user-1', { capacity: 2, refillPerSec: 0.5 }, { capacity: 2, refillPerSec: 0.5 }, 5000);
    expect(r4.allowed).toBe(true);

    const secret = 'klyx-test-jwt-secret-key-2026!';
    const nowSec = Math.floor(Date.now() / 1000);
    const validJwt = signTestHs256Jwt({ sub: 'user-abc-123', exp: nowSec + 300 }, secret);
    const expiredJwt = signTestHs256Jwt({ sub: 'user-abc-123', exp: nowSec - 10 }, secret);
    const algNoneJwt = signTestHs256Jwt({ sub: 'user-abc-123', exp: nowSec + 300 }, secret, {
      alg: 'none',
      typ: 'JWT',
    });

    expect(validateBearerJwt(`Bearer ${validJwt}`, { secret, nowSec }).valid).toBe(true);
    expect(validateBearerJwt(`Bearer ${validJwt}`, { secret: 'wrong-secret', nowSec }).valid).toBe(false);
    expect(validateBearerJwt(`Bearer ${expiredJwt}`, { secret, nowSec }).reason).toBe('TOKEN_EXPIRED');
    expect(validateBearerJwt(`Bearer ${algNoneJwt}`, { secret, nowSec }).reason).toBe('DISALLOWED_ALG_NONE');
    expect(validateClientJwt(validJwt, nowSec).valid).toBe(true);
    expect(validateClientJwt(algNoneJwt, nowSec).valid).toBe(false);

    const idem = new IdempotencyKeyGuard();
    const hdr = buildIdempotentHeaders('chat')['X-Idempotency-Key'];
    expect(idem.claim('chat', hdr).accepted).toBe(true);
    expect(idem.claim('chat', hdr).reason).toBe('DUPLICATE_IDEMPOTENCY_KEY');
    expect(idem.claim('chat', 'bad key!').reason).toBe('INVALID_IDEMPOTENCY_KEY');
  });

  it('serves /api/health with latency, blocks >50KB JSON payloads with 413, & enforces CORS + Idempotency on live Express', async () => {
    const app = express();
    registerApiRoutes(app);
    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // 1. /api/health check
    const health = await checkServerHealth(baseUrl);
    expect(health.ok).toBe(true);
    expect(health.status).toBe('healthy');
    expect(typeof health.serverLatencyMs).toBe('number');

    // 2. JSON payload > 50KB -> HTTP 413
    const hugeBody = JSON.stringify({ url: 'https://open.spotify.com/playlist/abc', pad: 'x'.repeat(MAX_JSON_PAYLOAD_BYTES + 1024) });
    const res413 = await fetch(`${baseUrl}/api/import-playlist`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://klyx.app',
      },
      body: hugeBody,
    });
    expect(res413.status).toBe(413);
    expect(res413.headers.get('access-control-allow-origin')).toBe('https://klyx.app');

    // 3. Untrusted CORS origin on POST -> HTTP 403
    const resCors = await fetch(`${baseUrl}/api/import-playlist`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil-phishing-klyx.example',
      },
      body: JSON.stringify({ url: 'https://open.spotify.com/playlist/abc' }),
    });
    expect(resCors.status).toBe(403);

    // 4. Duplicate X-Idempotency-Key -> HTTP 409
    const idemKey = 'klyx_playlist_test_idem_0001';
    const first = await fetch(`${baseUrl}/api/import-playlist`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Idempotency-Key': idemKey,
      },
      body: JSON.stringify({ url: 'invalid' }),
    });
    expect(first.status).not.toBe(409);

    const replay = await fetch(`${baseUrl}/api/import-playlist`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Idempotency-Key': idemKey,
      },
      body: JSON.stringify({ url: 'invalid' }),
    });
    expect(replay.status).toBe(409);
  });

  it('guards rapid track switches with AbortController, retries with jitter, debounces disk writes & manages KLYX Connect devices', async () => {
    const race = new TrackSwitchRaceGuard();
    const first = race.begin('track-1');
    const second = race.begin('track-2');
    expect(first.signal.aborted).toBe(true);
    expect(second.signal.aborted).toBe(false);
    expect(race.isLatest(first.seq)).toBe(false);
    expect(race.isLatest(second.seq, 'track-2')).toBe(true);

    let attempts = 0;
    const retried = await retryWithBackoffJitter(
      async () => {
        attempts++;
        if (attempts < 3) throw new Error('503 temporary');
        return 'ok';
      },
      { maxAttempts: 3, baseDelayMs: 10, maxDelayMs: 30, randomFn: () => 0.5 }
    );
    expect(retried).toBe('ok');
    expect(attempts).toBe(3);

    const writes: Array<{ key: string; value: number }> = [];
    const writer = new DebouncedDiskWriter<number>(
      (key, value) => {
        writes.push({ key, value });
      },
      25
    );
    writer.schedule('pl-1', 1);
    writer.schedule('pl-1', 2);
    writer.schedule('pl-1', 3);
    await writer.flush();
    expect(writes).toEqual([{ key: 'pl-1', value: 3 }]);

    // KLYX Connect device manager
    const initial = loadConnectedDevices();
    expect(initial.length).toBeGreaterThanOrEqual(1);
    const added = registerPairedDevice('Studio Desktop', 'desktop');
    const paired = added.find((d) => d.deviceName === 'Studio Desktop');
    expect(paired).toBeDefined();
    const revoked = revokeConnectedDevice(paired!.deviceId);
    expect(revoked.some((d) => d.deviceId === paired!.deviceId)).toBe(false);
  });
});
