import { beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BRAND, isAcceptedNativeScheme } from '../../brand/brand';
import { INTRO_DURATION_MS } from '../../brand/introState';
import {
  blockTrack,
  clearAllBlockedEntries,
  computeFingerprintSimilarity,
  DUPLICATE_MAX_DURATION_DELTA_SEC,
  DUPLICATE_SIMILARITY_THRESHOLD,
  evaluateTrackBlocked,
  filterBlockedTracks,
  findNextUnblockedIndex,
  getBlockedEntries,
  importBlockedEntriesFromSync,
  isTrackBlocked,
  normalizeArtistForBlocker,
  normalizeTitleForBlocker,
  resetBlockerCacheForTests,
  unblockEntry,
} from '../../features/v10/songBlocker/blockerEngine';
import {
  appendSmartQueueTracks,
  purgeBlockedTracksFromQueue,
  resolveNextPlayableQueueIndex,
} from '../../player/queueController';
import {
  isBlockedInFallbackChain,
  runTieredFallbackChain,
  StaleRequestGuard,
} from '../../player/fallbackChain';
import {
  CLOUD_SYNC_SCHEMA_VERSION,
  mergeCloudSnapshots,
  type CloudSyncSnapshot,
} from '../cloudSync';
import {
  detectCommandLanguage,
  hasWakeWord,
  parseVoiceIntent,
  stripWakeWord,
} from '../../features/v10/voiceBot/intentParser';
import { buildVoiceConfirmationText } from '../../features/v10/voiceBot/voiceFeedback';
import {
  computeVoiceDuckingParams,
  VOICE_DUCK_GAIN,
  VOICE_DUCK_RAMP_SEC,
  VOICE_RESTORE_RAMP_SEC,
} from '../../hooks/player/useAudioGraph';
import type { Track } from '../../types/music';

function makeTrack(overrides: Partial<Track> & { id: string; title: string; artist: string }): Track {
  return {
    genre: 'Pop',
    duration: 210,
    artworkUrl: null,
    streamUrl: '',
    source: 'youtube',
    ...overrides,
  };
}

describe('ReFourX v10 — Rebranding, Minimal Geometric X & Continuity Invariants', () => {
  it('sets ReFourX display identity while freezing OAuth/AppId technical invariants', () => {
    expect(BRAND.name).toBe('ReFourX');
    expect(BRAND.features.studio).toBe('ReFourX Studio');
    expect(BRAND.features.cam).toBe('ReFourX Cam');
    expect(BRAND.features.connect).toBe('ReFourX Connect');
    expect(BRAND.features.wrapped).toBe('ReFourX Wrapped');
    expect(BRAND.features.voice).toBe('Leo');
    expect(BRAND.colors.accent).toBe('#C4F135');
    expect(BRAND.colors.background).toBe('#0B0F0C');

    // Technical invariants MUST remain frozen
    expect(BRAND.internal.appId).toBe('id.my.ohternyatapedia.takt');
    expect(BRAND.schemes.defaultOAuthScheme).toBe('takt');
    expect(BRAND.internal.storagePrefix).toBe('refourx_');
    expect(isAcceptedNativeScheme('takt')).toBe(true);
    expect(isAcceptedNativeScheme('klyx')).toBe(true);
    expect(isAcceptedNativeScheme('refourx')).toBe(true);

    // 2.4s cinematic vertical Folded-Ribbon X -> ReFourX splash duration
    expect(INTRO_DURATION_MS.full).toBe(2400);
  });

  it('generates minimal geometric X brand SVGs with crisp electric lime and zero blurry glow', () => {
    const markSvg = fs.readFileSync(path.resolve(process.cwd(), 'public/brand/mark.svg'), 'utf8');
    const lockupSvg = fs.readFileSync(path.resolve(process.cwd(), 'public/brand/lockup.svg'), 'utf8');
    expect(markSvg).toContain('#C4F135');
    expect(markSvg).toContain('#0B0F0C');
    expect(markSvg).not.toMatch(/feGaussianBlur|drop-shadow/i);
    expect(lockupSvg).toContain('ReFour');
    expect(lockupSvg).not.toMatch(/feGaussianBlur|drop-shadow/i);
  });
});

describe('ReFourX v10 — Song Blocker & Auto-Duplicate Detection', () => {
  beforeEach(() => {
    resetBlockerCacheForTests();
    clearAllBlockedEntries();
  });

  it('strips Official Video, Lyrics, Audio, Remastered, Live, and feat. tags cleanly', () => {
    expect(
      normalizeTitleForBlocker('Hati-Hati di Jalan (Official Music Video) [HD]', 'Tulus')
    ).toBe('hati hati di jalan');
    expect(
      normalizeTitleForBlocker('Tulus - Hati-Hati di Jalan (Lyrics) [Audio]', 'Tulus - Topic')
    ).toBe('hati hati di jalan');
    expect(
      normalizeTitleForBlocker('Sial (Live Acoustic) feat. Guest (2024 Remastered)', 'Mahalini')
    ).toBe('sial');
    expect(normalizeArtistForBlocker('Tulus - Topic Official')).toBe('tulus');
    expect(computeFingerprintSimilarity('hati hati di jalan', 'hati hati di jalan')).toBe(1);
    expect(DUPLICATE_SIMILARITY_THRESHOLD).toBe(0.88);
    expect(DUPLICATE_MAX_DURATION_DELTA_SEC).toBe(4);
  });

  it('auto-blocks duplicate uploads (>= 88% similarity, duration delta <= 4s) and ignores unrelated or >4s tracks', () => {
    const original = makeTrack({
      id: 'yt_orig_1',
      title: 'Hati-Hati di Jalan',
      artist: 'Tulus',
      duration: 242,
    });
    const dupVideo = makeTrack({
      id: 'yt_dup_mv',
      title: 'Tulus - Hati-Hati di Jalan (Official Video)',
      artist: 'Tulus - Topic',
      duration: 244, // +2s within 4s
    });
    const dupLyrics = makeTrack({
      id: 'yt_dup_lyrics',
      title: 'Hati-Hati di Jalan (Lyrics) [Audio]',
      artist: 'Tulus',
      duration: 240, // -2s within 4s
    });
    const tooLongRemix = makeTrack({
      id: 'yt_long_remix',
      title: 'Hati-Hati di Jalan',
      artist: 'Tulus',
      duration: 270, // +28s outside 4s
    });
    const otherSongSameArtist = makeTrack({
      id: 'yt_other_tulus',
      title: 'Monokrom',
      artist: 'Tulus',
      duration: 242,
    });

    const entry = blockTrack(original, 'track_and_duplicates', [dupVideo]);
    expect(entry.matchedDuplicateCount).toBe(1);

    expect(isTrackBlocked(original)).toBe(true);
    expect(evaluateTrackBlocked(dupVideo).reason).toBe('duplicate');
    expect(evaluateTrackBlocked(dupLyrics).reason).toBe('duplicate');
    expect(isTrackBlocked(tooLongRemix)).toBe(false);
    expect(isTrackBlocked(otherSongSameArtist)).toBe(false);

    const filtered = filterBlockedTracks([
      original,
      dupVideo,
      dupLyrics,
      tooLongRemix,
      otherSongSameArtist,
    ]);
    expect(filtered.map((t) => t.id)).toEqual(['yt_long_remix', 'yt_other_tulus']);

    // Verify duplicate hit counter incremented for newly seen dupLyrics
    const stored = getBlockedEntries().find((e) => e.id === entry.id);
    expect(stored?.matchedDuplicateCount).toBeGreaterThanOrEqual(2);

    // Unblock restores playback
    expect(unblockEntry(entry.id)).toBe(true);
    expect(isTrackBlocked(dupVideo)).toBe(false);
  });

  it('supports exact_only and artist blocking modes plus ISRC matching', () => {
    const exactTrack = makeTrack({
      id: 'trk_exact_1',
      title: 'Sempurna',
      artist: 'Andra and The Backbone',
      duration: 265,
    });
    (exactTrack as Track & { isrc?: string }).isrc = 'IDABC2400001';

    const sameIsrc = makeTrack({
      id: 'trk_exact_isrc_copy',
      title: 'Sempurna (Remastered)',
      artist: 'Andra and The Backbone',
      duration: 266,
    });
    (sameIsrc as Track & { isrc?: string }).isrc = 'IDABC2400001';

    const otherUploadNoIsrc = makeTrack({
      id: 'trk_exact_other',
      title: 'Sempurna (Lyrics)',
      artist: 'Andra and The Backbone',
      duration: 265,
    });

    blockTrack(exactTrack, 'exact_only');
    expect(isTrackBlocked(exactTrack)).toBe(true);
    expect(evaluateTrackBlocked(sameIsrc).reason).toBe('isrc');
    expect(isTrackBlocked(otherUploadNoIsrc)).toBe(false);

    const artistSeed = makeTrack({
      id: 'trk_artist_1',
      title: 'Lagu A',
      artist: 'Artis Terlarang',
      duration: 180,
    });
    const artistOther = makeTrack({
      id: 'trk_artist_2',
      title: 'Lagu Berbeda Total',
      artist: 'Artis Terlarang - Topic',
      duration: 310,
    });
    blockTrack(artistSeed, 'artist');
    expect(evaluateTrackBlocked(artistOther).reason).toBe('artist');
  });

  it('auto-skips blocked tracks in queueController, fallbackChain, and merges blockedTracks in cloudSync', async () => {
    const t1 = makeTrack({ id: 'q1', title: 'Aman 1', artist: 'Band A', duration: 200 });
    const t2 = makeTrack({ id: 'q2', title: 'Lagu Blok', artist: 'Band B', duration: 200 });
    const t2Dup = makeTrack({
      id: 'q2_dup',
      title: 'Lagu Blok (Official Video)',
      artist: 'Band B',
      duration: 201,
    });
    const t3 = makeTrack({ id: 'q3', title: 'Aman 2', artist: 'Band C', duration: 200 });

    blockTrack(t2, 'track_and_duplicates');

    // Queue next playable index skips q2 and q2_dup -> lands on q3 (index 3)
    expect(findNextUnblockedIndex([t1, t2, t2Dup, t3], 1, 1)).toBe(3);
    expect(resolveNextPlayableQueueIndex([t1, t2, t2Dup, t3], 0, { direction: 1, repeatAll: false })).toBe(3);

    // Smart queue refuses to append blocked tracks or their duplicates
    const appended = appendSmartQueueTracks({ items: [t1], currentIndex: 0 }, [t2, t2Dup, t3]);
    expect(appended.items.map((t) => t.id)).toEqual(['q1', 'q3']);

    // Purge blocked tracks keeps active index safe
    const purged = purgeBlockedTracksFromQueue({ items: [t1, t2, t2Dup, t3], currentIndex: 1 });
    expect(purged.next.items.map((t) => t.id)).toEqual(['q1', 'q3']);
    expect(purged.next.currentIndex).toBe(1);
    expect(purged.currentWasBlocked).toBe(true);

    // Fallback chain immediately short-circuits on blocked track
    expect(isBlockedInFallbackChain(t2Dup)).toBe(true);
    const guard = new StaleRequestGuard();
    const fb = await runTieredFallbackChain(
      [
        {
          id: 'mock-tier',
          label: 'Mock',
          resolve: async () => 'https://example.com/audio.mp3',
        },
      ],
      guard,
      undefined,
      t2Dup
    );
    expect(fb.blocked).toBe(true);
    expect(fb.url).toBeNull();

    // Cloud Sync merges blockedTracks cleanly while keeping schemaVersion === 8
    expect(CLOUD_SYNC_SCHEMA_VERSION).toBe(8);
    const localBlocked = getBlockedEntries();
    const baseSnap = (updatedAt: number, blocked: typeof localBlocked): CloudSyncSnapshot => ({
      schemaVersion: CLOUD_SYNC_SCHEMA_VERSION,
      updatedAt,
      playlists: [],
      likedTrackIds: [],
      blockedTracks: blocked,
    });
    const remoteEntry = {
      ...localBlocked[0],
      id: 'remote:blocked:1',
      title: 'Remote Blocked',
      artist: 'Remote Artist',
      blockedAt: Date.now() + 1000,
    };
    const merged = mergeCloudSnapshots(
      baseSnap(1000, localBlocked),
      baseSnap(2000, [remoteEntry])
    );
    expect(merged.blockedTracks?.some((b) => b.id === 'remote:blocked:1')).toBe(true);
    expect(merged.blockedTracks?.some((b) => b.id === localBlocked[0].id)).toBe(true);

    const imported = importBlockedEntriesFromSync([remoteEntry]);
    expect(imported.some((e) => e.id === 'remote:blocked:1')).toBe(true);
  });
});

describe('ReFourX v10 — Global Hands-Free Voice Assistant "X" & Audio Ducking', () => {
  it('detects and strips wake-words ("Halo X" / "Hey X") and classifies ID vs EN language', () => {
    expect(hasWakeWord('Halo X')).toBe(true);
    expect(hasWakeWord('Hey X, play Blinding Lights')).toBe(true);
    expect(hasWakeWord('putar lagu')).toBe(false);

    expect(stripWakeWord('Halo X, lanjut')).toEqual({ hadWakeWord: true, rest: 'lanjut' });
    expect(stripWakeWord('Hey X')).toEqual({ hadWakeWord: true, rest: '' });

    expect(detectCommandLanguage('Halo X carikan lagu berjudul Hati-Hati di Jalan')).toBe('id-ID');
    expect(detectCommandLanguage('Hey X find song titled Blinding Lights')).toBe('en-US');
  });

  it('parses all offline controls & bilingual natural search/playlist/mood commands accurately', () => {
    // Offline playback & transport controls
    expect(parseVoiceIntent('next').type).toBe('next');
    expect(parseVoiceIntent('lanjut').type).toBe('next');
    expect(parseVoiceIntent('berikutnya').type).toBe('next');
    expect(parseVoiceIntent('lewati').type).toBe('next');
    expect(parseVoiceIntent('prev').type).toBe('prev');
    expect(parseVoiceIntent('previous').type).toBe('prev');
    expect(parseVoiceIntent('sebelumnya').type).toBe('prev');
    expect(parseVoiceIntent('lagu sebelumnya').type).toBe('prev');
    expect(parseVoiceIntent('ulang').type).toBe('repeat_track');
    expect(parseVoiceIntent('pause').type).toBe('pause');
    expect(parseVoiceIntent('berhenti').type).toBe('pause');
    expect(parseVoiceIntent('play').type).toBe('play');
    expect(parseVoiceIntent('putar').type).toBe('play');
    expect(parseVoiceIntent('volume naik').type).toBe('volume_up');
    expect(parseVoiceIntent('volume turun').type).toBe('volume_down');
    expect(parseVoiceIntent('mute').type).toBe('volume_mute');
    expect(parseVoiceIntent('favoritkan lagu ini').type).toBe('like');
    expect(parseVoiceIntent('blokir lagu ini').type).toBe('block');
    expect(parseVoiceIntent('ini lagu apa?').type).toBe('identify_current');

    // Bilingual natural song search & auto-play
    const idSearch1 = parseVoiceIntent('Halo X carikan lagu berjudul Hati-Hati di Jalan');
    expect(idSearch1.type).toBe('play_song');
    expect(idSearch1.query).toBe('Hati-Hati di Jalan');
    expect(idSearch1.language).toBe('id-ID');

    const idSearch2 = parseVoiceIntent('cari lagu Komang');
    expect(idSearch2.type).toBe('play_song');
    expect(idSearch2.query).toBe('Komang');

    const idSearch3 = parseVoiceIntent('putar lagu Sial Mahalini');
    expect(idSearch3.type).toBe('play_song');
    expect(idSearch3.query).toBe('Sial Mahalini');

    const enSearch1 = parseVoiceIntent('Hey X find song titled Starboy');
    expect(enSearch1.type).toBe('play_song');
    expect(enSearch1.query).toBe('Starboy');
    expect(enSearch1.language).toBe('en-US');

    const enSearch2 = parseVoiceIntent('play Blinding Lights');
    expect(enSearch2.type).toBe('play_song');
    expect(enSearch2.query).toBe('Blinding Lights');

    // Playlist & mood commands
    const pl = parseVoiceIntent('putar playlist Santai Malam');
    expect(pl.type).toBe('play_playlist');
    expect(pl.playlistName).toBe('Santai Malam');

    const mood = parseVoiceIntent('putar lagu mood fokus');
    expect(mood.type).toBe('play_mood');
    expect(mood.moodKey).toBe('fokus');
  });

  it('builds language-matched TTS confirmations and computes 15% / 150ms smart audio ducking params', () => {
    const idConfirm = buildVoiceConfirmationText('play_song', 'id-ID', {
      found: true,
      trackTitle: 'Komang',
      trackArtist: 'Raim Laode',
    });
    expect(idConfirm).toContain('Memutar Komang');

    const enConfirm = buildVoiceConfirmationText('play_song', 'en-US', {
      found: true,
      trackTitle: 'Starboy',
      trackArtist: 'The Weeknd',
    });
    expect(enConfirm).toContain('Playing Starboy');

    const duckOn = computeVoiceDuckingParams(true);
    expect(duckOn.targetGain).toBe(VOICE_DUCK_GAIN);
    expect(duckOn.targetGain).toBe(0.15);
    expect(duckOn.rampSec).toBe(VOICE_DUCK_RAMP_SEC);
    expect(duckOn.rampSec).toBe(0.15);

    const duckOff = computeVoiceDuckingParams(false);
    expect(duckOff.targetGain).toBe(1.0);
    expect(duckOff.rampSec).toBe(VOICE_RESTORE_RAMP_SEC);
  });
});
