import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanupLegacyCachesOnStartup,
  isLegacyOrOutdatedCacheKey,
  startVersionAutoCheck,
} from '../autoUpdater';

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => false,
  },
}));

describe('Service Worker & Auto-Updater Stability', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('classifies legacy takt and outdated workbox precache keys while protecting user offline caches', () => {
    const origin = 'https://klyxmusic.vercel.app';

    expect(isLegacyOrOutdatedCacheKey('takt-catalog-api-v2', origin)).toBe(true);
    expect(isLegacyOrOutdatedCacheKey('takt-suggest-api-v2', origin)).toBe(true);
    expect(isLegacyOrOutdatedCacheKey('workbox-precache-v2-https://takt-music.vercel.app/', origin)).toBe(true);
    expect(isLegacyOrOutdatedCacheKey('workbox-precache-v1-https://klyxmusic.vercel.app/', origin)).toBe(true);
    expect(isLegacyOrOutdatedCacheKey('precache-legacy-v0', origin)).toBe(true);

    // Must preserve active KLYX caches and user-owned offline caches
    expect(isLegacyOrOutdatedCacheKey('klyx-offline-audio-v1', origin)).toBe(false);
    expect(isLegacyOrOutdatedCacheKey('klyx-whisper-weights-v1', origin)).toBe(false);
    expect(isLegacyOrOutdatedCacheKey('klyx-catalog-api-v1', origin)).toBe(false);
    expect(isLegacyOrOutdatedCacheKey('workbox-precache-v2-https://klyxmusic.vercel.app/', origin)).toBe(false);
  });

  it('cleanupLegacyCachesOnStartup deletes only legacy/outdated cache buckets without reloading', async () => {
    const deleted: string[] = [];
    const mockCaches = {
      keys: vi.fn(async () => [
        'takt-catalog-api-v2',
        'workbox-precache-v2-https://takt-music.vercel.app/',
        'workbox-precache-v1-https://klyxmusic.vercel.app/',
        'klyx-offline-audio-v1',
        'klyx-whisper-weights-v1',
        'klyx-catalog-api-v1',
      ]),
      delete: vi.fn(async (key: string) => {
        deleted.push(key);
        return true;
      }),
    };

    const origWindow = globalThis.window;
    vi.stubGlobal('window', {
      caches: mockCaches,
      location: { origin: 'https://klyxmusic.vercel.app', reload: vi.fn() },
    });

    try {
      const removed = await cleanupLegacyCachesOnStartup();
      expect(removed).toEqual([
        'takt-catalog-api-v2',
        'workbox-precache-v2-https://takt-music.vercel.app/',
        'workbox-precache-v1-https://klyxmusic.vercel.app/',
      ]);
      expect(deleted).toEqual(removed);
      expect((globalThis.window.location.reload as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
    } finally {
      vi.stubGlobal('window', origWindow);
    }
  });

  it('startVersionAutoCheck never triggers an automatic window.location.reload() loop on web', async () => {
    const reloadSpy = vi.fn();
    const dispatchSpy = vi.fn();
    const onUpdateAvailable = vi.fn();
    const storage = new Map<string, string>([['klyx_active_build_id_v1', '7.2.0-old']]);

    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, v);
      },
    });
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          version: '7.2.1',
          buildTime: '2026-12-06T00:00:00.000Z',
          buildId: '7.2.1-new',
        }),
      }))
    );
    vi.stubGlobal('window', {
      caches: {
        keys: vi.fn(async () => ['takt-catalog-api-v2']),
        delete: vi.fn(async () => true),
      },
      location: {
        origin: 'https://klyxmusic.vercel.app',
        reload: reloadSpy,
      },
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      setInterval: globalThis.setInterval.bind(globalThis),
      clearInterval: globalThis.clearInterval.bind(globalThis),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: dispatchSpy,
    });

    const stop = startVersionAutoCheck(onUpdateAvailable);
    await vi.advanceTimersByTimeAsync(10_000);
    stop();

    expect(onUpdateAvailable).toHaveBeenCalledTimes(1);
    expect(onUpdateAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ buildId: '7.2.1-new' })
    );
    expect(dispatchSpy).toHaveBeenCalledTimes(1);
    expect(reloadSpy).not.toHaveBeenCalled();
  });

  it('vite.config.ts configures autoUpdate, cleanupOutdatedCaches, skipWaiting, clientsClaim, and NetworkFirst HTML', () => {
    const viteConfig = fs.readFileSync(
      path.resolve(process.cwd(), 'vite.config.ts'),
      'utf8'
    );
    expect(viteConfig).toContain("registerType: 'autoUpdate'");
    expect(viteConfig).toContain('cleanupOutdatedCaches: true');
    expect(viteConfig).toContain('skipWaiting: true');
    expect(viteConfig).toContain('clientsClaim: true');
    expect(viteConfig).toContain("handler: 'NetworkFirst'");
    expect(viteConfig).not.toContain('takt-music.vercel.app');
  });
});
