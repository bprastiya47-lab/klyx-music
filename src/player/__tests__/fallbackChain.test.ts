import { describe, expect, it } from 'vitest';
import {
  classifyResolveError,
  hasProofOfSound,
  runTieredFallbackChain,
  StaleRequestGuard,
  userMessageForErrorCode,
} from '../fallbackChain';

describe('fallbackChain — tiered resolution, timeouts, abort & stale guard', () => {
  it('tries tiers in strict order and returns first non-empty URL', async () => {
    const guard = new StaleRequestGuard();
    const order: string[] = [];

    const result = await runTieredFallbackChain(
      [
        {
          id: 'cache',
          label: 'Cache',
          resolve: async () => {
            order.push('cache');
            return null;
          },
        },
        {
          id: 'extractor',
          label: 'On-device',
          resolve: async () => {
            order.push('extractor');
            throw new Error('HTTP 403 forbidden');
          },
        },
        {
          id: 'piped',
          label: 'Piped',
          resolve: async () => {
            order.push('piped');
            return 'https://stream.example.com/audio.m4a';
          },
        },
        {
          id: 'cloud',
          label: 'Cloud',
          resolve: async () => {
            order.push('cloud');
            return 'https://cloud.example.com/audio.m4a';
          },
        },
      ],
      guard
    );

    expect(order).toEqual(['cache', 'extractor', 'piped']);
    expect(result.stale).toBe(false);
    expect(result.tierId).toBe('piped');
    expect(result.url).toBe('https://stream.example.com/audio.m4a');
    expect(result.attempts).toHaveLength(3);
    expect(result.attempts[1].reason).toBe('PROXY_403');
  });

  it('enforces per-tier timeout and advances to the next tier', async () => {
    const guard = new StaleRequestGuard();

    const result = await runTieredFallbackChain(
      [
        {
          id: 'slow',
          label: 'Slow tier',
          timeoutMs: 40,
          resolve: (signal) =>
            new Promise<string | null>((_resolve, reject) => {
              signal.addEventListener('abort', () => reject(new Error('AbortError')), { once: true });
            }),
        },
        {
          id: 'fast',
          label: 'Fast tier',
          timeoutMs: 200,
          resolve: async () => 'https://fast.example.com/audio.opus',
        },
      ],
      guard
    );

    expect(result.tierId).toBe('fast');
    expect(result.attempts[0].reason).toBe('TIMEOUT');
    expect(result.attempts[1].ok).toBe(true);
  });

  it('discards stale results when a newer request starts', async () => {
    const guard = new StaleRequestGuard();

    const slowPromise = runTieredFallbackChain(
      [
        {
          id: 'slow',
          label: 'Slow',
          timeoutMs: 500,
          resolve: async () => {
            await new Promise((r) => setTimeout(r, 60));
            return 'https://old.example.com/a.m4a';
          },
        },
      ],
      guard
    );

    const newerPromise = runTieredFallbackChain(
      [
        {
          id: 'fast',
          label: 'Fast',
          resolve: async () => 'https://new.example.com/b.m4a',
        },
      ],
      guard
    );

    const [oldRes, newRes] = await Promise.all([slowPromise, newerPromise]);
    expect(newRes.stale).toBe(false);
    expect(newRes.url).toBe('https://new.example.com/b.m4a');
    expect(oldRes.stale).toBe(true);
    expect(oldRes.url).toBeNull();
  });

  it('classifies error codes and maps them to concrete Indonesian UI messages', () => {
    expect(classifyResolveError(new Error('Video is geo-blocked in your country'))).toBe('GEO_BLOCKED');
    expect(classifyResolveError(new Error('Sign in to confirm your age'))).toBe('AGE_RESTRICTED');
    expect(classifyResolveError(new Error('HTTP 404 removed'))).toBe('REMOVED');
    expect(classifyResolveError(new Error('PROXY_403 upstream'))).toBe('PROXY_403');
    expect(userMessageForErrorCode('GEO_BLOCKED')).toContain('wilayah');
    expect(userMessageForErrorCode('GEO_BLOCKED')).not.toContain('Oops');
  });

  it('requires playing=true and >=0.5s advancement for proof-of-sound', () => {
    expect(hasProofOfSound(0, 0.2, true)).toBe(false);
    expect(hasProofOfSound(0, 0.6, false)).toBe(false);
    expect(hasProofOfSound(10, 10.5, true)).toBe(true);
  });
});
