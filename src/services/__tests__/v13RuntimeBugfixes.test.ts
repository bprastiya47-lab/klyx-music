import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BRAND } from '../../brand/brand';
import { prepareStudioExportAudio } from '../studioAudioSource';

const ROOT = process.cwd();
const require = createRequire(import.meta.url);
const mprisLinux = require('../../../electron/modules/mprisLinux.cjs') as {
  buildMprisNowPlayingPayload: (snapshot?: Record<string, unknown>) => {
    title: string;
    artist: string;
    album: string;
    activeLyricLine: string;
    mprisMetadata: Record<string, unknown>;
  };
};

function readFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('ReFourX v13 — 6 Cross-Platform Runtime Bugfixes', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('1. studioAudioSource.ts replaces dead /api/play with /api/resolve-full-stream and safely guards non-JSON responses', async () => {
    const src = readFile('src/services/studioAudioSource.ts');
    expect(src).not.toContain('/api/play?videoId=');
    expect(src).toContain('/api/resolve-full-stream?videoId=');
    expect(src).toContain('application/json');

    // Functional check: if server returns HTML error instead of JSON, never throw SyntaxError
    const fetchMock = vi.fn(async () => {
      return new Response('<html>502 Bad Gateway</html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const ac = new AbortController();
    const result = await prepareStudioExportAudio({
      videoId: 'dQw4w9WgXcQ',
      audioUrl: null,
      startSec: 0,
      lenSec: 5,
      signal: ac.signal,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = String((fetchMock.mock.calls as unknown[][])[0]?.[0] ?? '');
    expect(calledUrl).toContain('/api/resolve-full-stream?videoId=dQw4w9WgXcQ');
    expect(result.ok).toBe(false);
  });

  it('2. vercel.json preserves strict CSP while allowing HTTPS radio/podcast media and metadata APIs', () => {
    const cfg = JSON.parse(readFile('vercel.json')) as {
      headers?: Array<{ headers?: Array<{ key: string; value: string }> }>;
    };
    const csp =
      cfg.headers
        ?.flatMap((h) => h.headers || [])
        .find((h) => h.key === 'Content-Security-Policy')?.value || '';

    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).toContain("media-src 'self' blob: data: https:;");
    expect(csp).toContain("img-src 'self' data: blob: https:;");

    const connectSrc =
      csp
        .split(';')
        .map((d) => d.trim())
        .find((d) => d.startsWith('connect-src ')) || '';
    const connectTokens = connectSrc.split(/\s+/);
    expect(connectTokens).not.toContain('wss:');
    expect(connectTokens).toContain('wss://*.supabase.co');

    for (const origin of [
      'https://itunes.apple.com',
      'https://api.invidious.io',
      'https://piped-instances.kavin.rocks',
      'https://yewtu.be',
      'https://inv.tux.pizza',
      'https://invidious.jing.rocks',
      'https://invidious.perennialte.ch',
      'https://api.piped.projectsegfau.lt',
      'https://pipedapi.leptons.xyz',
      'https://pipedapi.smnz.de',
      'https://pipedapi.tokhmi.xyz',
      'https://yt.chocolatemoo53.com',
    ]) {
      expect(connectTokens).toContain(origin);
    }
  });

  it('3. TaktPlaybackService.java guards onMediaItemTransition against metadata-only lockscreen lyric loops', () => {
    const javaSrc = readFile('native/android/TaktPlaybackService.java');
    expect(javaSrc).toMatch(
      /onMediaItemTransition\(@Nullable MediaItem mediaItem, int reason\)[\s\S]*?boolean isMetadataOnlyUpdate[\s\S]*?mediaItem\.mediaId\.equals\(lastActiveMediaId\)[\s\S]*?Player\.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED;[\s\S]*?if \(isMetadataOnlyUpdate\)\s*\{\s*return;\s*\}/
    );
  });

  it('4. App.tsx skips WebView MediaSession lyric mutation on native-android and forwards desktop lyrics to Linux MPRIS2', () => {
    const appSrc = readFile('src/App.tsx');
    expect(appSrc).toMatch(
      /if \(player\.activeEngineKind !== 'native-android'\)\s*\{\s*updateMediaSessionLyricLine\(/
    );
    expect(appSrc).toContain('desktopBridge?.pushWidgetState');

    const withLyric = mprisLinux.buildMprisNowPlayingPayload({
      trackId: 'yt-1',
      title: 'Monokrom',
      artist: 'Tulus',
      album: 'Monokrom',
      isPlaying: true,
      activeLyricLine: 'Lembaran foto hitam putih',
    });
    expect(withLyric.album).toBe('♪ Lembaran foto hitam putih');

    const fallbackAlbum = mprisLinux.buildMprisNowPlayingPayload({
      trackId: 'yt-1',
      title: 'Monokrom',
      artist: 'Tulus',
      album: '',
      isPlaying: true,
      activeLyricLine: '',
    });
    expect(fallbackAlbum.album).toBe('ReFourX Music');
  });

  it('5. VirtualTrackList.tsx enforces fixed box-sized hidden-overflow row slots to prevent card overlap', () => {
    const vtlSrc = readFile('src/components/VirtualTrackList.tsx');
    expect(vtlSrc).toContain('height: `${itemHeight}px`');
    expect(vtlSrc).toContain('minHeight: `${itemHeight}px`');
    expect(vtlSrc).toContain("overflow: 'hidden'");
    expect(vtlSrc).toContain("boxSizing: 'border-box'");
  });

  it('6. brand.json aligns YouTube and TikTok handles to @ohternyataohternyata', () => {
    expect(BRAND.socialLinks.youtube.handle).toBe('@ohternyataohternyata');
    expect(BRAND.socialLinks.youtube.url).toBe('https://www.youtube.com/@ohternyataohternyata');
    expect(BRAND.socialLinks.tiktok.handle).toBe('@ohternyataohternyata');
    expect(BRAND.socialLinks.tiktok.url).toBe('https://www.tiktok.com/@ohternyataohternyata');
  });

  it('7. guards CI installers: ReFourXQuickTileService uses WidgetState and package.json uses electron-builder v26 linux.desktop.entry', () => {
    const tileSrc = readFile('native/android/ReFourXQuickTileService.java');
    expect(tileSrc).toContain('TaktPlaybackStore.WidgetState meta = TaktPlaybackStore.loadWidgetState(this);');
    expect(tileSrc).not.toContain('JSONObject meta = TaktPlaybackStore.loadWidgetState');

    const pkg = JSON.parse(readFile('package.json')) as {
      build?: { linux?: { desktop?: { entry?: Record<string, string>; Name?: string } } };
    };
    expect(pkg.build?.linux?.desktop?.entry?.Name).toBe('ReFourX Music');
    expect(pkg.build?.linux?.desktop?.Name).toBeUndefined();
  });
});
