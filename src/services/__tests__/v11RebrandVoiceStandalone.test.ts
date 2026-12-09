import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BRAND } from '../../brand/brand';
import { DEFAULT_CLOUD_API_BASE, mediaProxyUrl } from '../../lib/api';
import { getOAuthRedirectUri } from '../auth/oauthManager';
import { createQrLoginSession } from '../auth/klyxConnect';
import { sanitizeDmText } from '../social/dmAndStreak';
import { resolveAllowedCorsOrigin } from '../../../server/routes/shared';
import { readSafeStorage } from '../../utils/safeStorage';
import { loadPlaylists } from '../../utils/playlistsStorage';
import {
  blockTrack,
  clearAllBlockedEntries,
  isTrackBlocked,
  resetBlockerCacheForTests,
  SONG_BLOCKER_STORAGE_KEY,
} from '../../features/v10/songBlocker/blockerEngine';
import { parseVoiceIntent } from '../../features/v10/voiceBot/intentParser';
import {
  appendCurhatTurn,
  generateContextualCurhatReply,
  generateCurhatReply,
  MAX_CURHAT_HISTORY_TURNS,
  pickWakeGreeting,
  type CurhatTurn,
} from '../../features/v10/voiceBot/curhatEngine';
import { buildVoiceConfirmationText } from '../../features/v10/voiceBot/voiceFeedback';
import { buildVoiceDeduplicatedQueue } from '../../player/queueController';
import { selectOrderedSearchProviders, STANDALONE_APK_SEARCH_PROVIDERS } from '../sources/registry';
import {
  checkLatestAppVersion,
  GITHUB_RELEASES_LATEST_URL,
  parseGitHubReleaseToManifest,
} from '../autoUpdater';
import type { Track } from '../../types/music';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

function makeTrack(overrides: Partial<Track> & { id: string; title: string; artist: string }): Track {
  return {
    genre: 'Pop',
    duration: 210,
    artworkUrl: 'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg',
    streamUrl: null,
    source: 'youtube',
    videoId: overrides.id.replace(/^yt-/, ''),
    ...overrides,
  };
}

describe('ReFourX v11 — Full Rebrand, Domain Migration, Voice Bot X, & Standalone APK', () => {
  beforeEach(() => {
    const memStorage = createMemoryStorage();
    vi.stubGlobal('localStorage', memStorage);
    vi.stubGlobal('window', {
      localStorage: memStorage,
      location: { origin: 'https://refourx.vercel.app', hostname: 'refourx.vercel.app', protocol: 'https:' },
    });
    vi.stubGlobal('navigator', { onLine: true });
    resetBlockerCacheForTests();
    clearAllBlockedEntries();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // =========================================================================
  // 1. Rebrand & Domain Migration to https://refourx.vercel.app
  // =========================================================================
  it('migrates production origin cleanly to https://refourx.vercel.app across brand, API, OAuth, Connect, DM, and CORS', () => {
    expect(BRAND.name).toBe('ReFourX');
    expect(BRAND.internal.storagePrefix).toBe('refourx_');
    expect(BRAND.internal.productionOrigin).toBe('https://refourx.vercel.app');
    expect(DEFAULT_CLOUD_API_BASE).toBe('https://refourx.vercel.app');
    expect(getOAuthRedirectUri(false, false)).toBe('https://refourx.vercel.app/auth/callback');

    const qr = createQrLoginSession();
    expect(qr.webConnectUrl).toContain('https://refourx.vercel.app/auth/callback');
    expect(qr.deepLinkUrl).toContain('com.klyx.music://auth/callback?');

    const dm = sanitizeDmText('Coba dengerin https://refourx.vercel.app/?v=dQw4w9WgXcQ');
    expect(dm.ok).toBe(true);
    expect(dm.text).toContain('refourx.vercel.app');

    expect(
      resolveAllowedCorsOrigin({ headers: { origin: 'https://refourx.vercel.app' } } as never)
    ).toBe('https://refourx.vercel.app');
    expect(
      resolveAllowedCorsOrigin({ headers: { origin: 'https://attacker--refourx.vercel.app' } } as never)
    ).toBeNull();
  });

  it('auto-migrates legacy takt_ and klyx_ localStorage keys into refourx_ without losing user playlists or blocklists', () => {
    localStorage.setItem('takt_custom_pref', 'hello-legacy');
    expect(readSafeStorage('refourx_custom_pref')).toBe('hello-legacy');
    expect(localStorage.getItem('refourx_custom_pref')).toBe('hello-legacy');

    const legacyPlaylists = [
      {
        id: 'pl-legacy-1',
        name: 'Malam Tenang',
        description: 'Legacy list',
        tracks: [makeTrack({ id: 'yt-11111111111', title: 'Senja', artist: 'Banda Neira' })],
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
      },
    ];
    localStorage.setItem('takt_custom_playlists_v1', JSON.stringify(legacyPlaylists));
    const loaded = loadPlaylists();
    expect(loaded.some((p) => p.name === 'Malam Tenang')).toBe(true);

    expect(SONG_BLOCKER_STORAGE_KEY).toBe('refourx_v10_song_blocker_v1');
  });

  // =========================================================================
  // 2. Super-Interactive Voice Bot "X": New Intents, 10-Turn Memory, Anti-Duplicate
  // =========================================================================
  it('parses all v11 smart voice intents (tempo, sleep timer, lyrics mode, add to playlist, play similar)', () => {
    expect(parseVoiceIntent('lagu yang lebih pelan dong').type).toBe('tempo_slower');
    expect(parseVoiceIntent('play something slower').type).toBe('tempo_slower');

    expect(parseVoiceIntent('lagu yang lebih semangat').type).toBe('tempo_faster');
    expect(parseVoiceIntent('something more upbeat').type).toBe('tempo_faster');

    const timer30 = parseVoiceIntent('matikan musik dalam 30 menit');
    expect(timer30.type).toBe('sleep_timer');
    expect(timer30.sleepMinutes).toBe(30);

    const timerCancel = parseVoiceIntent('batalkan sleep timer');
    expect(timerCancel.type).toBe('sleep_timer');
    expect(timerCancel.sleepMinutes).toBeNull();

    const openLyrics = parseVoiceIntent('buka lirik');
    expect(openLyrics.type).toBe('lyrics_mode');
    expect(openLyrics.lyricsAction).toBe('open');

    const closeLyrics = parseVoiceIntent('tutup lirik');
    expect(closeLyrics.type).toBe('lyrics_mode');
    expect(closeLyrics.lyricsAction).toBe('close');

    const addPl = parseVoiceIntent('masukkan ke playlist Santai Malam');
    expect(addPl.type).toBe('add_to_playlist');
    expect(addPl.targetPlaylistName).toBe('Santai Malam');

    expect(parseVoiceIntent('putar lagu mirip ini').type).toBe('play_similar');
    expect(parseVoiceIntent('play similar songs').type).toBe('play_similar');

    expect(buildVoiceConfirmationText('sleep_timer', 'id-ID', { sleepMinutes: 30 })).toContain('30 menit');
    expect(buildVoiceConfirmationText('lyrics_mode', 'id-ID', { lyricsOpened: true })).toContain('lirik');
    expect(
      buildVoiceConfirmationText('add_to_playlist', 'id-ID', {
        found: true,
        trackTitle: 'Hati-Hati di Jalan',
        playlistName: 'Santai Malam',
      })
    ).toContain('Santai Malam');
  });

  it('maintains bounded 10-turn multi-turn curhat memory and responds contextually to vibe shifts', () => {
    let turns: CurhatTurn[] = [];
    for (let i = 0; i < 14; i++) {
      turns = appendCurhatTurn(turns, {
        role: i % 2 === 0 ? 'user' : 'assistant',
        text: `Turn ${i}`,
        timestamp: 1000 + i,
      });
    }
    expect(turns).toHaveLength(MAX_CURHAT_HISTORY_TURNS);
    expect(turns[0].text).toBe('Turn 4');

    const firstTurnHistory: CurhatTurn[] = [
      { id: 't1', role: 'user', text: 'Aku lagi capek banget kerja hari ini', timestamp: 1, category: 'burnout' },
      { id: 't2', role: 'assistant', text: 'Istirahat dulu ya', timestamp: 2, category: 'burnout' },
    ];
    const followUp = generateContextualCurhatReply(
      'iya masih kerasa berat banget rasanya',
      firstTurnHistory,
      'id-ID',
      'burnout'
    );
    expect(followUp.replyText.length).toBeGreaterThan(20);
    expect(followUp.quickChips.length).toBeGreaterThanOrEqual(3);
  });

  it('deduplicates repeated covers/reuploads and removes blocked tracks in voice search queues', () => {
    const blocked = makeTrack({ id: 'yt-blocked00001', title: 'Blocked Song', artist: 'Bad Artist' });
    blockTrack(blocked, 'exact_only');
    expect(isTrackBlocked(blocked)).toBe(true);

    const candidates: Track[] = [
      blocked,
      makeTrack({ id: 'yt-orig0000001', title: 'Hati-Hati di Jalan (Official Audio)', artist: 'Tulus' }),
      makeTrack({ id: 'yt-dup00000002', title: 'Hati-Hati di Jalan (Lyrics)', artist: 'Tulus' }),
      makeTrack({ id: 'yt-dup00000003', title: 'Hati-Hati di Jalan - Acoustic Cover', artist: 'Tulus' }),
      makeTrack({ id: 'yt-next0000004', title: 'Monokrom (Official Audio)', artist: 'Tulus' }),
    ];

    const queue = buildVoiceDeduplicatedQueue(candidates, { query: 'Tulus', maxResults: 5 });
    expect(queue.some((t) => t.id === blocked.id)).toBe(false);
    // All 3 variants of "Hati-Hati di Jalan" by Tulus collapse to 1 canonical pick
    const hatiCount = queue.filter((t) => /hati-hati di jalan/i.test(t.title)).length;
    expect(hatiCount).toBe(1);
    expect(queue.some((t) => /monokrom/i.test(t.title))).toBe(true);
  });

  // =========================================================================
  // 3. Decoupled Standalone Android APK Routing & GitHub Releases Auto-Updater
  // =========================================================================
  it('orders native NewPipeExtractor first and cloud server last in standalone APK mode', () => {
    const standaloneOrder = selectOrderedSearchProviders('tulus monokrom', { standaloneApk: true });
    expect(standaloneOrder).toEqual(STANDALONE_APK_SEARCH_PROVIDERS);
    expect(standaloneOrder[0].id).toBe('native-android-newpipe');
    expect(standaloneOrder[standaloneOrder.length - 1].id).toBe('server-catalog');
  });

  it('parses GitHub Releases API latest manifest for standalone APK auto-updater without touching Vercel', async () => {
    const sampleRelease = {
      id: 99123,
      tag_name: 'v11.0.0',
      published_at: '2026-12-09T08:00:00Z',
      html_url: 'https://github.com/bprastiya47-lab/klyx-music/releases/tag/v11.0.0',
      assets: [
        {
          name: 'ReFourX-v11.0.0-Android.apk',
          browser_download_url:
            'https://github.com/bprastiya47-lab/klyx-music/releases/download/v11.0.0/ReFourX-v11.0.0-Android.apk',
        },
      ],
    };

    const parsed = parseGitHubReleaseToManifest(sampleRelease);
    expect(parsed).not.toBeNull();
    expect(parsed?.version).toBe('11.0.0');
    expect(parsed?.source).toBe('github-releases');
    expect(parsed?.downloadUrl).toContain('ReFourX-v11.0.0-Android.apk');

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toBe(GITHUB_RELEASES_LATEST_URL);
      return new Response(JSON.stringify(sampleRelease), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const manifest = await checkLatestAppVersion(mockFetch as unknown as typeof fetch, {
      standaloneApk: true,
    });
    expect(manifest?.version).toBe('11.0.0');
    expect(manifest?.source).toBe('github-releases');
  });

  it('never passes unsafe private/loopback URLs directly even when formatting artwork URLs', () => {
    const proxied = mediaProxyUrl('http://127.0.0.1:8080/internal.png');
    expect(proxied).toContain('/api/media-proxy?url=');
  });

  // =========================================================================
  // 4. Instant Wake-Up ("Hai X" / "Hello X"), Zero-Dead-End Free-Chat, & Android Sleep Lock
  // =========================================================================
  it('recognizes Hai X / Halo X / Hello X / Hey X as wake_only and rotates natural varied greetings', () => {
    expect(parseVoiceIntent('Hai X').type).toBe('wake_only');
    expect(parseVoiceIntent('Halo X').type).toBe('wake_only');
    expect(parseVoiceIntent('Hello X').type).toBe('wake_only');
    expect(parseVoiceIntent('Hey X').type).toBe('wake_only');

    const id1 = pickWakeGreeting('id-ID');
    const id2 = pickWakeGreeting('id-ID');
    expect(id1.length).toBeGreaterThan(15);
    expect(id1).not.toBe(id2);

    const en1 = pickWakeGreeting('en-US');
    const en2 = pickWakeGreeting('en-US');
    expect(en1.length).toBeGreaterThan(15);
    expect(en1).not.toBe(en2);

    expect(buildVoiceConfirmationText('wake_only', 'id-ID').length).toBeGreaterThan(15);
    expect(buildVoiceConfirmationText('wake_only', 'en-US').length).toBeGreaterThan(15);
  });

  it('routes all natural free-chat (greetings, identity, jokes, boredom, light advice, random chat) to local curhat with zero dead-end unknown', () => {
    const freeChatCases: Array<{ text: string; expectedCategory: string; expectedLang: 'id-ID' | 'en-US' }> = [
      { text: 'siapa kamu?', expectedCategory: 'greeting', expectedLang: 'id-ID' },
      { text: 'apa kabar hari ini?', expectedCategory: 'greeting', expectedLang: 'id-ID' },
      { text: 'who are you?', expectedCategory: 'greeting', expectedLang: 'en-US' },
      { text: 'good morning!', expectedCategory: 'greeting', expectedLang: 'en-US' },
      { text: 'ceritain jokes receh dong', expectedCategory: 'jokes', expectedLang: 'id-ID' },
      { text: 'tell me a joke', expectedCategory: 'jokes', expectedLang: 'en-US' },
      { text: 'bosen nih ngapain ya', expectedCategory: 'boredom', expectedLang: 'id-ID' },
      { text: 'I am so bored right now', expectedCategory: 'boredom', expectedLang: 'en-US' },
      { text: 'menurut kamu kopi atau teh?', expectedCategory: 'light_advice', expectedLang: 'id-ID' },
      { text: 'coffee or tea right now?', expectedCategory: 'light_advice', expectedLang: 'en-US' },
      { text: 'hari ini hujan deres banget di luar', expectedCategory: 'casual_chat', expectedLang: 'id-ID' },
      { text: 'the weather outside is wild today', expectedCategory: 'casual_chat', expectedLang: 'en-US' },
    ];

    for (const c of freeChatCases) {
      const intent = parseVoiceIntent(c.text);
      expect(intent.type).toBe('curhat');
      expect(intent.curhatCategory).toBe(c.expectedCategory);
      expect(intent.language).toBe(c.expectedLang);

      const reply = generateCurhatReply(c.text, intent.language, intent.curhatCategory);
      expect(reply.replyText.length).toBeGreaterThan(20);
      expect(reply.quickChips).toHaveLength(3);
    }

    // Identity & choice questions produce contextual friend-like replies
    const whoReply = generateCurhatReply('siapa kamu?', 'id-ID', 'greeting');
    expect(whoReply.replyText.toLowerCase()).toContain('refourx');
    const choiceReply = generateCurhatReply('menurut kamu kopi atau teh?', 'id-ID', 'light_advice');
    expect(choiceReply.replyText.toLowerCase()).toMatch(/kopi|teh/);

    // Only empty or punctuation-only transcripts return unknown
    expect(parseVoiceIntent('').type).toBe('unknown');
    expect(parseVoiceIntent('   ???  ').type).toBe('unknown');
  });

  it('maintains lightweight Android standby PARTIAL_WAKE_LOCK with immediate release and Battery Optimization Exemption', () => {
    const voiceSvc = fs.readFileSync(
      path.resolve(process.cwd(), 'native/android/ReFourXVoiceService.java'),
      'utf8'
    );
    expect(voiceSvc).toContain('ReFourX:VoiceStandbyLock');
    expect(voiceSvc).toContain('PowerManager.PARTIAL_WAKE_LOCK');
    expect(voiceSvc).toContain('acquireStandbyWakeLock()');
    expect(voiceSvc).toContain('releaseStandbyWakeLock()');
    expect(voiceSvc).toContain('isIgnoringBatteryOptimizations');
    expect(voiceSvc).toContain('"wake_only"');

    const pluginSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'native/android/TaktPlayerPlugin.java'),
      'utf8'
    );
    expect(pluginSrc).toContain('ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS');
    expect(pluginSrc).toContain('ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS');
    expect(pluginSrc).toContain('ignoringBatteryOptimizations');

    const patchSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'scripts/patch-android.mjs'),
      'utf8'
    );
    expect(patchSrc).toContain('android.permission.WAKE_LOCK');
    expect(patchSrc).toContain('android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS');
  });
});
