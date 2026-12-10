import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  hasWakeWord,
  stripWakeWord,
  parseVoiceIntent,
  selectBestVoiceAlternative,
  MAX_VOICE_STT_ALTERNATIVES,
} from '../../features/v10/voiceBot/intentParser';
import {
  compareSemver,
  isManifestNewerThanVersion,
  checkForAppUpdateNow,
  startVersionAutoCheck,
  clearTemporarySafeCaches,
} from '../autoUpdater';

const ROOT = process.cwd();

describe('v12.1 Voice Bot X — Fuzzy Wake-Word & 5-Alternative STT Selection', () => {
  it('recognizes Indonesian & English phonetic X variants, merged glitches, and 0-2 leading fillers', () => {
    const validWakePhrases = [
      'hai eks',
      'hayek',
      'haiek',
      'haiex',
      'halox',
      'hellox',
      'heyx',
      'heix',
      'okx',
      'okex',
      'hai axe',
      'halo ax',
      'hello iks',
      'hey ix',
      'hai exs',
      'halo ek',
      'hai es',
      'halo 10',
      'eh hai x',
      'nah halo x',
      'uh bro hai eks',
      'tolong halo x',
      'yo hey x',
      'hellox next',
      'hayek putar lagu tulus',
      'eh hai x putar lagu tulus',
    ];

    for (const phrase of validWakePhrases) {
      expect(hasWakeWord(phrase), `expected wake-word match for "${phrase}"`).toBe(true);
    }
  });

  it('rejects false positives that do not address X', () => {
    const falsePositives = [
      'hello',
      'halo apa kabar',
      '10 menit lagi ya',
      'es teh manis satu',
      'ex boyfriend song',
      'axe body spray',
      'ekonomi Indonesia hari ini',
      'eh nah bro apa kabar',
      'putar lagu tulus',
      'next song please',
    ];

    for (const phrase of falsePositives) {
      expect(hasWakeWord(phrase), `expected NO wake-word match for "${phrase}"`).toBe(false);
    }
  });

  it('strips fuzzy wake-word prefixes cleanly while preserving the trailing command', () => {
    expect(stripWakeWord('eh hai x putar lagu tulus')).toEqual({
      hadWakeWord: true,
      rest: 'putar lagu tulus',
    });
    expect(stripWakeWord('hayek next')).toEqual({
      hadWakeWord: true,
      rest: 'next',
    });
    expect(stripWakeWord('nah halo 10')).toEqual({
      hadWakeWord: true,
      rest: '',
    });

    const parsed = parseVoiceIntent('hellox putar lagu hati hati di jalan');
    expect(parsed.hadWakeWord).toBe(true);
    expect(parsed.type).toBe('play_song');
    expect(parsed.query).toBe('hati hati di jalan');
  });

  it('scans up to 5 STT alternatives in standby mode and picks the candidate with wake-word', () => {
    expect(MAX_VOICE_STT_ALTERNATIVES).toBe(5);
    const chosen = selectBestVoiceAlternative(
      ['hai eksa', 'air', 'hai ex', 'hai', 'halo'],
      'standby'
    );
    expect(chosen).not.toBeNull();
    expect(chosen?.transcript).toBe('hai ex');
    expect(chosen?.intent.hadWakeWord).toBe(true);
    expect(chosen?.intent.type).toBe('wake_only');

    // Beyond 5 alternatives should not be considered
    const beyondFive = selectBestVoiceAlternative(
      ['satu', 'dua', 'tiga', 'empat', 'lima', 'hai x'],
      'standby'
    );
    expect(beyondFive).toBeNull();
  });

  it('scans up to 5 STT alternatives in active mode and prefers concrete intent over unknown/casual_chat', () => {
    const chosen = selectBestVoiceAlternative(
      ['nek', 'next song', 'neks'],
      'active'
    );
    expect(chosen).not.toBeNull();
    expect(chosen?.transcript).toBe('next song');
    expect(chosen?.intent.type).toBe('next');

    const playChosen = selectBestVoiceAlternative(
      ['bubar aja', 'putar lagu monokrom', 'punya lagu'],
      'active'
    );
    expect(playChosen?.transcript).toBe('putar lagu monokrom');
    expect(playChosen?.intent.type).toBe('play_song');
    expect(playChosen?.intent.query).toBe('monokrom');
  });
});

describe('v12.1 Semver Comparator, Standalone APK Updater, & Safe Cache Cleanup', () => {
  const originalWindow = globalThis.window;
  const originalNavigator = globalThis.navigator;

  beforeEach(() => {
    vi.useFakeTimers();
    const store = new Map<string, string>();
    const mockCaches = {
      _keys: [
        'refourx-offline-audio-v1',
        'refourx-whisper-weights-v1',
        'klyx-offline-audio-v1',
        'refourx-html-navigation-v1',
        'workbox-precache-v2-https://example.com/',
        'api-temp-cache-v1',
      ],
      keys: vi.fn(async () => [...mockCaches._keys]),
      delete: vi.fn(async (key: string) => {
        const idx = mockCaches._keys.indexOf(key);
        if (idx >= 0) {
          mockCaches._keys.splice(idx, 1);
          return true;
        }
        return false;
      }),
    };

    const listeners = new Map<string, Set<EventListener>>();
    const mockWin = {
      location: { origin: 'https://refourx.vercel.app', reload: vi.fn() },
      caches: mockCaches,
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      setInterval: globalThis.setInterval.bind(globalThis),
      clearInterval: globalThis.clearInterval.bind(globalThis),
      dispatchEvent: vi.fn(),
      addEventListener: vi.fn((ev: string, fn: EventListener) => {
        if (!listeners.has(ev)) listeners.set(ev, new Set());
        listeners.get(ev)!.add(fn);
      }),
      removeEventListener: vi.fn((ev: string, fn: EventListener) => {
        listeners.get(ev)?.delete(fn);
      }),
    };

    Object.defineProperty(globalThis, 'window', {
      value: mockWin,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'document', {
      value: {
        visibilityState: 'visible',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'sessionStorage', {
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        onLine: true,
        storage: {
          estimate: vi
            .fn()
            .mockResolvedValueOnce({ usage: 25 * 1024 * 1024, quota: 500 * 1024 * 1024 })
            .mockResolvedValueOnce({ usage: 18 * 1024 * 1024, quota: 500 * 1024 * 1024 }),
        },
      },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(globalThis, 'window', {
      value: originalWindow,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'navigator', {
      value: originalNavigator,
      configurable: true,
      writable: true,
    });
  });

  it('compares semantic versions accurately across tags, numeric widths, and prereleases', () => {
    expect(compareSemver('12.1.0', '12.0.99')).toBe(1);
    expect(compareSemver('v12.1.42', '12.1.0')).toBe(1);
    expect(compareSemver('12.1.10', '12.1.2')).toBe(1);
    expect(compareSemver('12.1.0', 'v12.1.0')).toBe(0);
    expect(compareSemver('12.1.0-beta.1', '12.1.0')).toBe(-1);
    expect(compareSemver('12.0.5', '12.1.0')).toBe(-1);

    expect(isManifestNewerThanVersion({ version: '12.1.5' }, '12.1.0')).toBe(true);
    expect(isManifestNewerThanVersion({ version: '12.1.0' }, '12.1.0')).toBe(false);
    expect(isManifestNewerThanVersion({ version: '12.0.99' }, '12.1.0')).toBe(false);
  });

  it('detects newer GitHub Releases APK accurately in checkForAppUpdateNow and startVersionAutoCheck', async () => {
    const mockFetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        id: 99121,
        tag_name: 'v12.1.5',
        published_at: '2026-12-10T10:00:00Z',
        html_url: 'https://github.com/bprastiya47-lab/klyx-music/releases/tag/v12.1.5',
        assets: [
          {
            name: 'ReFourX-v12.1.5.apk',
            browser_download_url:
              'https://github.com/bprastiya47-lab/klyx-music/releases/download/v12.1.5/ReFourX-v12.1.5.apk',
          },
        ],
      }),
    })) as unknown as typeof fetch;

    const available = await checkForAppUpdateNow({
      fetchFn: mockFetch,
      standaloneApk: true,
      installedVersion: '12.1.0',
    });
    expect(available.status).toBe('available');
    expect(available.latest?.version).toBe('12.1.5');
    expect(available.latest?.downloadUrl).toContain('ReFourX-v12.1.5.apk');

    const upToDate = await checkForAppUpdateNow({
      fetchFn: mockFetch,
      standaloneApk: true,
      installedVersion: '12.1.5',
    });
    expect(upToDate.status).toBe('up-to-date');

    const onUpdate = vi.fn();
    const stop = startVersionAutoCheck(onUpdate, 60_000, {
      fetchFn: mockFetch,
      standaloneApk: true,
      installedVersion: '12.1.0',
    });
    await vi.advanceTimersByTimeAsync(4100);
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate.mock.calls[0][0].version).toBe('12.1.5');
    stop();
  });

  it('clears temporary caches while strictly protecting offline audio & Whisper weights', async () => {
    const result = await clearTemporarySafeCaches();
    expect(result.deletedCacheKeys).toEqual([
      'refourx-html-navigation-v1',
      'workbox-precache-v2-https://example.com/',
      'api-temp-cache-v1',
    ]);
    expect(result.estimatedFreedBytes).toBe(7 * 1024 * 1024);

    const remaining = await window.caches.keys();
    expect(remaining).toEqual([
      'refourx-offline-audio-v1',
      'refourx-whisper-weights-v1',
      'klyx-offline-audio-v1',
    ]);
  });
});

describe('v12.1 Structural Checks — Media Cleanup, Native Ear, ProGuard, & CI Config', () => {
  it('removed public/assets/aistudio junk folder', () => {
    expect(fs.existsSync(path.join(ROOT, 'public/assets/aistudio'))).toBe(false);
  });

  it('configures Vite Workbox globIgnores and vendor manualChunks', () => {
    const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
    expect(viteCfg).toContain('assets/aistudio/**');
    expect(viteCfg).toContain('manualChunks');
    expect(viteCfg).toContain('vendor-react');
    expect(viteCfg).toContain('vendor-motion');
    expect(viteCfg).toContain('vendor-icons');
  });

  it('configures Android native ear VAD sensitivity, 5 alternatives, foreground standby, and cancel bridge', () => {
    const serviceJava = fs.readFileSync(
      path.join(ROOT, 'native/android/ReFourXVoiceService.java'),
      'utf8'
    );
    expect(serviceJava).toContain('VAD_MIN_VOICE_RMS = 420.0');
    expect(serviceJava).toContain('VAD_NOISE_MULTIPLIER = 1.65');
    expect(serviceJava).toContain('VAD_TRIGGER_CONSECUTIVE_FRAMES = 3');
    expect(serviceJava).toContain('STANDBY_POST_CAPTURE_COOLDOWN_MS = 450L');
    expect(serviceJava).toContain('EXTRA_MAX_RESULTS, 5');
    expect(serviceJava).toContain('2600L');
    expect(serviceJava).toContain('2000L');
    expect(serviceJava).toContain('1500L');
    expect(serviceJava).toContain('shouldUseDirectForegroundStandby');
    expect(serviceJava).toContain('dispatchNativeVoicePartial');
    expect(serviceJava).toContain('cancelActiveListening');

    const pluginJava = fs.readFileSync(
      path.join(ROOT, 'native/android/TaktPlayerPlugin.java'),
      'utf8'
    );
    expect(pluginJava).toContain('cancelNativeVoiceListening');
    expect(pluginJava).toContain('dispatchNativeVoicePartial');
    expect(pluginJava).toContain('ReFourXVoiceService.setAppForeground');
  });

  it('keeps required Android classes in proguard-takt.pro and allows GitHub Releases in vercel.json CSP', () => {
    const proguard = fs.readFileSync(
      path.join(ROOT, 'native/android/proguard-takt.pro'),
      'utf8'
    );
    expect(proguard).toContain('ReFourXVoiceService');
    expect(proguard).toContain('TaktVaultPlugin');
    expect(proguard).toContain('TaktVaultValidator');
    expect(proguard).toContain('widgets.**');
    expect(proguard).toContain('androidx.credentials.**');
    expect(proguard).toContain('com.google.android.libraries.identity.googleid.**');

    const vercel = fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8');
    expect(vercel).toContain('https://api.github.com');
  });

  it('configures CI build-installers.yml with aistudio cleanup, v12.1 APK naming, and public/Spotify env forwarding', () => {
    const ci = fs.readFileSync(
      path.join(ROOT, '.github/workflows/build-installers.yml'),
      'utf8'
    );
    expect(ci).toContain('rm -rf public/assets/aistudio .aistudio');
    expect(ci).toContain('VITE_PUBLIC_SITE_URL');
    expect(ci).toContain('VITE_SPOTIFY_REDIRECT_URI');
    expect(ci).toContain('ReFourX-v12.1');
  });
});
