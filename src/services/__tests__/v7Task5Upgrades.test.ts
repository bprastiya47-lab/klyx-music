import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CIRCUIT_COOLDOWN_MS,
  CIRCUIT_FAILURE_THRESHOLD,
  getInstanceCircuitState,
  isInstanceAllowed,
  recordInstanceFailure,
  recordInstanceSuccess,
  resetInstanceHealthForTest,
} from '../sources/instanceHealth';
import {
  runTieredFallbackChain,
  StaleRequestGuard,
} from '../../player/fallbackChain';
import {
  buildSignedProxyPath,
  deriveSessionBinding,
  verifyProxyToken,
} from '../../../server/proxyToken';
import { MemoryRateLimitStore } from '../../../server/limits';
import {
  clearAllCachedLyrics,
  getEffectiveTrackLyrics,
  saveOfflineBundledLyrics,
} from '../lyrics/lyricsStore';
import { detectWebCodecsExportCapability } from '../studioVideoEngine';

describe('Task 5 — Circuit Breaker, Proxy Security, Offline Lyrics & WebCodecs', () => {
  beforeEach(async () => {
    resetInstanceHealthForTest();
    await clearAllCachedLyrics();
  });

  it('transitions instance circuit breaker CLOSED -> OPEN -> HALF_OPEN -> CLOSED and fast-skips OPEN tiers', async () => {
    const deadEndpoint = 'https://dead.piped.example';
    const healthyEndpoint = 'https://healthy.piped.example';
    const t0 = 1_000_000;

    expect(getInstanceCircuitState(deadEndpoint, t0)).toBe('CLOSED');
    expect(isInstanceAllowed(deadEndpoint, t0)).toBe(true);

    for (let i = 0; i < CIRCUIT_FAILURE_THRESHOLD; i++) {
      recordInstanceFailure(deadEndpoint, t0 + i * 100);
    }

    expect(getInstanceCircuitState(deadEndpoint, t0 + 1000)).toBe('OPEN');
    expect(isInstanceAllowed(deadEndpoint, t0 + 1000)).toBe(false);

    // After cooldown expires, circuit moves to HALF_OPEN for a single probe
    const afterCooldown = t0 + CIRCUIT_COOLDOWN_MS + 500;
    expect(getInstanceCircuitState(deadEndpoint, afterCooldown)).toBe('HALF_OPEN');
    expect(isInstanceAllowed(deadEndpoint, afterCooldown)).toBe(true);

    // Success during HALF_OPEN heals back to CLOSED
    recordInstanceSuccess(deadEndpoint, 120, afterCooldown + 50);
    expect(getInstanceCircuitState(deadEndpoint, afterCooldown + 100)).toBe('CLOSED');

    // Trip deadEndpoint OPEN at real Date.now() and verify runTieredFallbackChain skips it immediately
    for (let i = 0; i < CIRCUIT_FAILURE_THRESHOLD; i++) {
      recordInstanceFailure(deadEndpoint);
    }
    const deadResolver = vi.fn(async () => 'https://should-never-be-called.example/audio.mp3');
    const guard = new StaleRequestGuard();
    const res = await runTieredFallbackChain(
      [
        {
          id: 'dead-piped',
          label: 'Dead Piped',
          endpointUrl: deadEndpoint,
          resolve: deadResolver,
        },
        {
          id: 'healthy-piped',
          label: 'Healthy Piped',
          endpointUrl: healthyEndpoint,
          resolve: async () => 'https://healthy.piped.example/stream.m4a',
        },
      ],
      guard
    );

    expect(deadResolver).not.toHaveBeenCalled();
    expect(res.url).toBe('https://healthy.piped.example/stream.m4a');
    expect(res.attempts[0].skipped).toBe(true);
    expect(res.attempts[0].durationMs).toBe(0);
    expect(res.attempts[1].ok).toBe(true);
  });

  it('binds proxy tokens to session fingerprint (sid) and rejects cross-session replay', () => {
    const sidA = deriveSessionBinding('203.0.113.10', 'KLYX-Desktop/7.0');
    const sidB = deriveSessionBinding('198.51.100.42', 'OtherBrowser/1.0');
    expect(sidA).not.toBe(sidB);

    const signedPath = buildSignedProxyPath('https://rr1---sn.googlevideo.com/videoplayback?id=1', {
      videoId: 'dQw4w9WgXcQ',
      kind: 'audio',
      ttlSec: 900,
      sid: sidA,
    });
    expect(signedPath).toBeTruthy();

    const parsed = new URL(`http://127.0.0.1${signedPath}`);
    const token = parsed.searchParams.get('t') || '';
    const exp = Number(parsed.searchParams.get('exp') || 0);
    const sid = parsed.searchParams.get('sid') || '';

    const ok = verifyProxyToken(
      token,
      { videoId: 'dQw4w9WgXcQ', host: 'rr1---sn.googlevideo.com', exp, kind: 'audio', sid },
      Math.floor(Date.now() / 1000),
      sidA
    );
    expect(ok.valid).toBe(true);

    const mismatch = verifyProxyToken(
      token,
      { videoId: 'dQw4w9WgXcQ', host: 'rr1---sn.googlevideo.com', exp, kind: 'audio', sid },
      Math.floor(Date.now() / 1000),
      sidB
    );
    expect(mismatch.valid).toBe(false);
    expect(mismatch.reason).toBe('SESSION_MISMATCH');
  });

  it('applies escalating penalty backoff on repeated rate-limit violations', async () => {
    const store = new MemoryRateLimitStore();
    const r1 = await store.consume('test-ip', 2, 10_000);
    const r2 = await store.consume('test-ip', 2, 10_000);
    const blocked1 = await store.consume('test-ip', 2, 10_000);
    const blocked2 = await store.consume('test-ip', 2, 10_000);
    const blocked3 = await store.consume('test-ip', 2, 10_000);

    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(blocked1.allowed).toBe(false);
    expect(blocked2.allowed).toBe(false);
    expect(blocked3.allowed).toBe(false);
    // On 3rd violation, penalty backoff extends retryAfterSec beyond base 10s window
    expect(blocked3.retryAfterSec).toBeGreaterThanOrEqual(20);
  });

  it('bundles synced .lrc lyrics into local IndexedDB store for 100% offline playback', async () => {
    const lrc = '[00:05.00]Malam ini tenang\n[00:12.50]Musik mengalir tanpa henti';
    await saveOfflineBundledLyrics('yt-offline1234', 180, lrc, null);

    const effective = await getEffectiveTrackLyrics('yt-offline1234', 180);
    expect(effective).not.toBeNull();
    expect(effective?.snapshot.isSynced).toBe(true);
    expect(effective?.snapshot.syncedRaw).toBe(lrc);
    expect(effective?.snapshot.lines).toHaveLength(2);
    expect(effective?.snapshot.lines[0].text).toBe('Malam ini tenang');
  });

  it('detects WebCodecs capability gracefully without throwing in non-WebCodecs environments', async () => {
    const cap = await detectWebCodecsExportCapability(1080, 1920, 30);
    expect(typeof cap.supported).toBe('boolean');
    expect(cap).toHaveProperty('videoCodec');
    expect(cap).toHaveProperty('audioCodec');
    expect(cap).toHaveProperty('hardwareAccelerated');
  });
});
