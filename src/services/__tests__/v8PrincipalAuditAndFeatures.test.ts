import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearAllVaultTokens,
  restoreAndRefreshSupabaseToken,
  saveOAuthToken,
} from '../auth/tokenVault';
import {
  isAcceptedOAuthDeepLink,
  NATIVE_OAUTH_DEEP_LINK_URI,
} from '../auth/oauthManager';
import {
  buildConnectDeviceSnapshot,
  buildQrVisualMatrix,
  createQrLoginSession,
  parseQrLoginPayload,
} from '../auth/klyxConnect';
import {
  getStudioDimensions,
  getStudioPreviewDimensions,
} from '../studioRenderer';
import {
  computeWaveformPeaksDownsampled,
  disposeStudioResources,
  getVideoCanvasDimensions,
  getVideoPreviewCanvasDimensions,
} from '../studioVideoEngine';
import {
  buildBilingualLyricLines,
  detectLyricScript,
  romanizeLyricLine,
} from '../lyrics/bilingualEngine';
import {
  isWifiOrUnmeteredConnection,
  runPredictiveWifiOfflineCache,
  selectTopFrequentTracks,
} from '../offlineCache';
import {
  addCollaborativeQueueItem,
  EXPANDED_LINGKAR_REACTIONS,
  removeCollaborativeQueueItem,
  reorderCollaborativeQueueItem,
  toggleVoteSkip,
} from '../social/lingkarRealtime';
import {
  buildStudioDraftId,
  deleteStudioDraft,
  loadStudioDraft,
  saveStudioDraft,
} from '../../db/offlineStore';
import type { Track } from '../../types/music';

function makeTrack(id: string, title = `Track ${id}`): Track {
  return {
    id,
    videoId: `vid_${id}`,
    title,
    artist: 'KLYX Artist',
    genre: 'Indie',
    duration: 210,
    artworkUrl: null,
    streamUrl: null,
    source: 'youtube',
  };
}

describe('Principal Audit — Tasks 1 to 4 Verification Suite', () => {
  beforeEach(async () => {
    await clearAllVaultTokens();
    vi.restoreAllMocks();
  });

  afterEach(async () => {
    await clearAllVaultTokens();
  });

  // =========================================================================
  // TASK 1: Native One-Tap Login, Deep Link Fallback & Silent Vault Refresh
  // =========================================================================
  it('Task 1: accepts com.klyx.music://auth/callback alongside backward-compatible takt://auth & klyx://auth', () => {
    expect(NATIVE_OAUTH_DEEP_LINK_URI).toBe('com.klyx.music://auth/callback');
    expect(isAcceptedOAuthDeepLink('com.klyx.music://auth/callback?code=abc123&state=xyz')).toBe(true);
    expect(isAcceptedOAuthDeepLink('refourx://auth?code=v11')).toBe(true);
    expect(isAcceptedOAuthDeepLink('klyx://auth#access_token=tok&refresh_token=ref')).toBe(true);
    expect(isAcceptedOAuthDeepLink('takt://auth?code=legacy')).toBe(true);
    expect(isAcceptedOAuthDeepLink('https://refourx.vercel.app/auth/callback?code=web')).toBe(true);
    expect(isAcceptedOAuthDeepLink('https://evil.example/steal?code=no')).toBe(false);

    const capConfig = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'capacitor.config.json'), 'utf8')
    );
    expect(capConfig.plugins?.App?.oauthRedirectUri).toBe('com.klyx.music://auth/callback');
    expect(capConfig.plugins?.App?.customUrlSchemes).toContain('com.klyx.music');

    const mainActivity = fs.readFileSync(
      path.resolve(process.cwd(), 'native/android/MainActivity.java'),
      'utf8'
    );
    expect(mainActivity).toContain('onNewIntent');
    expect(mainActivity).toContain('com.klyx.music');
  });

  it('Task 1: restoreAndRefreshSupabaseToken silently refreshes expired tokens before EntryGate renders', async () => {
    await saveOAuthToken('supabase', {
      accessToken: 'expired-access',
      refreshToken: 'valid-refresh',
      expiresAtMs: Date.now() - 10_000,
    });

    const refreshFn = vi.fn(async () => ({
      accessToken: 'fresh-access',
      refreshToken: 'fresh-refresh',
      expiresAtMs: Date.now() + 3600_000,
    }));

    const res = await restoreAndRefreshSupabaseToken(refreshFn);
    expect(refreshFn).toHaveBeenCalledTimes(1);
    expect(res.refreshed).toBe(true);
    expect(res.token?.accessToken).toBe('fresh-access');
  });

  // =========================================================================
  // TASK 2: KLYX Studio Performance (540x960 preview cap, disposal, peaks)
  // =========================================================================
  it('Task 2: locks Studio preview resolution to max 540x960 while preserving 1080x1920 export', () => {
    expect(getStudioPreviewDimensions('9:16')).toEqual({ width: 540, height: 960 });
    expect(getStudioPreviewDimensions('1:1')).toEqual({ width: 540, height: 540 });
    expect(getStudioDimensions('9:16')).toEqual({ width: 1080, height: 1920 });

    expect(getVideoPreviewCanvasDimensions('9:16')).toEqual({ width: 540, height: 960 });
    expect(getVideoPreviewCanvasDimensions('16:9').width).toBeLessThanOrEqual(540);
    expect(getVideoCanvasDimensions('9:16')).toEqual({ width: 1080, height: 1920 });
  });

  it('Task 2: disposeStudioResources cancels rAF, loses WebGL context, disconnects AudioNodes & zeroes canvas', () => {
    const cancelSpy = vi.fn();
    const loseContextSpy = vi.fn();
    const disconnectSpy = vi.fn();
    const origWindow = globalThis.window;
    vi.stubGlobal('window', { cancelAnimationFrame: cancelSpy });

    const fakeCanvas = {
      width: 540,
      height: 960,
      getContext: vi.fn(() => null),
    } as unknown as HTMLCanvasElement;
    const fakeGl = {
      getExtension: vi.fn((name: string) =>
        name === 'WEBGL_lose_context' ? { loseContext: loseContextSpy } : null
      ),
    } as unknown as WebGLRenderingContext;
    const fakeAudioNode = { disconnect: disconnectSpy } as unknown as AudioNode;

    try {
      disposeStudioResources({
        rafIds: [42, 99],
        canvas: fakeCanvas,
        gl: fakeGl,
        audioNodes: [fakeAudioNode],
      });
      expect(cancelSpy).toHaveBeenCalledWith(42);
      expect(cancelSpy).toHaveBeenCalledWith(99);
      expect(loseContextSpy).toHaveBeenCalledTimes(1);
      expect(disconnectSpy).toHaveBeenCalledTimes(1);
      expect(fakeCanvas.width).toBe(0);
      expect(fakeCanvas.height).toBe(0);
    } finally {
      vi.stubGlobal('window', origWindow);
    }
  });

  it('Task 2: computeWaveformPeaksDownsampled processes large PCM arrays into bounded peaks rapidly', () => {
    const samples = new Float32Array(200_000);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = Math.sin(i * 0.01) * ((i % 1000) / 1000);
    }
    const peaks = computeWaveformPeaksDownsampled(samples, 96);
    expect(peaks).toHaveLength(96);
    expect(peaks.every((p) => p >= 0.1 && p <= 1)).toBe(true);
  });

  // =========================================================================
  // TASK 3: Now Playing Horizontal Overflow Lock & 2-Row Lyrics Header
  // =========================================================================
  it('Task 3: locks viewport overflow-x in index.css & splits LIRIK & CHORD header into 2 rows with pan-x strip', () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    expect(css).toMatch(/overflow-x:\s*(?:clip|hidden)/);
    expect(css).toContain('max-width: 100vw');
    expect(css).toContain('overscroll-behavior-x: none');

    const playerTsx = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/DynamicIslandPlayer.tsx'),
      'utf8'
    );
    expect(playerTsx).toContain('max-w-[100vw]');
    expect(playerTsx).toContain('overscroll-x-none');
    expect(playerTsx).toContain('overflow-x-auto no-scrollbar overscroll-x-contain w-full min-w-0');
    expect(playerTsx).toContain("touchAction: 'pan-x'");
  });

  // =========================================================================
  // TASK 4: 5 Modular KLYX Features
  // =========================================================================
  it('Task 4.1: Bilingual & Romanized Lyrics Engine detects scripts and romanizes JP/KR/AR lines', async () => {
    expect(detectLyricScript('ありがとう')).toBe('ja');
    expect(detectLyricScript('사랑해')).toBe('ko');
    expect(detectLyricScript('سلام')).toBe('ar');
    expect(detectLyricScript('Hello world')).toBe('latin');

    expect(romanizeLyricLine('ありがとう')).toBe('arigatou');
    expect(romanizeLyricLine('사랑해')).toBe('saranghae');
    expect(romanizeLyricLine('Hello world')).toBeNull();

    const lines = await buildBilingualLyricLines(
      [{ time: 5, text: 'ありがとう' }],
      {
        targetLang: 'id',
        customTranslator: async () => 'Terima kasih',
      }
    );
    expect(lines[0]).toEqual({
      time: 5,
      original: 'ありがとう',
      romanized: 'arigatou',
      translation: 'Terima kasih',
      script: 'ja',
    });
  });

  it('Task 4.2: Predictive Smart Offline Cache selects top 10 most-played tracks and respects Wi-Fi guard', async () => {
    expect(isWifiOrUnmeteredConnection({ onLine: true, connection: { type: 'wifi', saveData: false } })).toBe(true);
    expect(isWifiOrUnmeteredConnection({ onLine: true, connection: { type: 'cellular', saveData: false } })).toBe(false);
    expect(isWifiOrUnmeteredConnection({ onLine: true, connection: { type: 'wifi', saveData: true } })).toBe(false);

    const history = Array.from({ length: 14 }, (_, idx) => ({
      track: makeTrack(`t${idx}`),
      playCount: idx + 1,
      lastPlayedAtMs: 1000 + idx,
    }));
    const top10 = selectTopFrequentTracks(history, 10);
    expect(top10).toHaveLength(10);
    expect(top10[0].id).toBe('t13');

    const persisted: string[] = [];
    const skippedCellular = await runPredictiveWifiOfflineCache({
      playHistory: history,
      isAlreadyCached: async () => false,
      persistTrack: async (tr) => {
        persisted.push(tr.id);
      },
      networkOverride: { onLine: true, connection: { type: 'cellular', saveData: false } },
    });
    expect(skippedCellular.started).toBe(false);
    expect(skippedCellular.skippedReason).toBe('not-wifi');
    expect(persisted).toHaveLength(0);

    const wifiRun = await runPredictiveWifiOfflineCache({
      playHistory: history.slice(0, 3),
      isAlreadyCached: async (id) => id === 't0',
      persistTrack: async (tr) => {
        persisted.push(tr.id);
      },
      downloader: async () => ({
        audioBlob: new Blob(['audio'], { type: 'audio/mp4' }),
        cacheMode: 'full-audio',
      }),
      networkOverride: { onLine: true, connection: { type: 'wifi', saveData: false } },
    });
    expect(wifiRun.started).toBe(true);
    expect(wifiRun.alreadyCachedIds).toEqual(['t0']);
    expect(wifiRun.cachedTrackIds).toEqual(['t2', 't1']);
  });

  it('Task 4.3: Collaborative Queue & Live Reactions support dedupe, reorder, remove, and majority vote-skip', () => {
    expect(EXPANDED_LINGKAR_REACTIONS.length).toBeGreaterThanOrEqual(6);
    const t1 = makeTrack('a');
    const t2 = makeTrack('b');

    let q = addCollaborativeQueueItem([], t1, 'Bayu');
    q = addCollaborativeQueueItem(q, t1, 'Bayu'); // dedupe
    q = addCollaborativeQueueItem(q, t2, 'Dina');
    expect(q).toHaveLength(2);

    const reordered = reorderCollaborativeQueueItem(q, 1, 0);
    expect(reordered[0].track.id).toBe('b');

    const removed = removeCollaborativeQueueItem(reordered, reordered[0].id);
    expect(removed).toHaveLength(1);
    expect(removed[0].track.id).toBe('a');

    const vote1 = toggleVoteSkip(null, 'a', 'u1', 3);
    expect(vote1.requiredVotes).toBe(2);
    expect(vote1.triggered).toBe(false);
    const vote2 = toggleVoteSkip(vote1, 'a', 'u2', 3);
    expect(vote2.triggered).toBe(true);
  });

  it('Task 4.4: KLYX Connect & QR Quick Login builds valid pairing sessions, parses payloads & generates 21x21 QR matrix', () => {
    const now = 1_700_000_000_000;
    const session = createQrLoginSession({ nowMs: now, ttlMs: 180_000, deviceLabel: 'KLYX Desktop' });
    expect(session.pairingCode).toMatch(/^[A-Z0-9]{6}$/);
    expect(session.deepLinkUrl).toContain('com.klyx.music://auth/callback');

    const parsedValid = parseQrLoginPayload(session.deepLinkUrl, now + 10_000);
    expect(parsedValid.valid).toBe(true);
    expect(parsedValid.pairingCode).toBe(session.pairingCode);

    const parsedExpired = parseQrLoginPayload(session.deepLinkUrl, now + 200_000);
    expect(parsedExpired.valid).toBe(false);
    expect(parsedExpired.expired).toBe(true);

    const matrix = buildQrVisualMatrix(session.deepLinkUrl, 21);
    expect(matrix).toHaveLength(21);
    expect(matrix[0]).toHaveLength(21);
    expect(matrix[0][0]).toBe(true); // top-left finder corner

    const snap = buildConnectDeviceSnapshot({
      deviceId: 'dev-1',
      trackId: 't-1',
      trackTitle: 'Midnight',
      positionSec: 42.34,
      isPlaying: true,
    });
    expect(snap.positionSec).toBe(42.3);
    expect(snap.isPlaying).toBe(true);
  });

  it('Task 4.5: Auto-Save Studio Drafts persists, restores, and deletes drafts cleanly', async () => {
    const trackId = 'track-draft-1';
    const saved = await saveStudioDraft({
      id: buildStudioDraftId(trackId),
      trackId,
      trackTitle: 'Lagu Uji',
      artist: 'Artis Uji',
      reelsTemplate: 'lockscreen-lyrics',
      aspect: '9:16',
      videoAspect: '9:16',
      cardFormat: 'glass',
      layoutPreset: 'hero-center',
      filmLut: 'warm-film',
      bgBlur: 20,
      vignette: 40,
      filmGrain: 15,
      beatEffect: 'zoom-punch',
      beatIntensity: 70,
      clipLength: 30,
      clipStartSec: 45,
      lyricsText: 'Baris 1\nBaris 2',
      updatedAt: Date.now(),
    });
    expect(saved).toBe(true);

    const loaded = await loadStudioDraft(trackId);
    expect(loaded).not.toBeNull();
    expect(loaded?.reelsTemplate).toBe('lockscreen-lyrics');
    expect(loaded?.clipStartSec).toBe(45);

    await deleteStudioDraft(trackId);
    const afterDelete = await loadStudioDraft(trackId);
    expect(afterDelete).toBeNull();
  });
});
