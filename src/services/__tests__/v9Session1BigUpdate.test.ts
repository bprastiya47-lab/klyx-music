import { beforeEach, describe, expect, it } from 'vitest';
import { contrastRatio } from '../../utils/contrastGuard';
import { clearSafeMemoryStorage } from '../../features/v9/core/safeStorage';
import {
  classifyDeviceViewport,
  computeDynamicAlbumThemeTokens,
  evaluateSmartPowerAndNetworkState,
} from '../../features/v9/core/themeAndPowerEngine';
import {
  clearPrivacyVault,
  exportEncryptedKlyxArchive,
  importEncryptedKlyxArchive,
  isPlaylistProtectedAndLocked,
  isPrivacyVaultUnlocked,
  lockPrivacyVaultNow,
  registerOrHeartbeatDeviceSession,
  revokeDeviceSession,
  setupPrivacyVaultPin,
  togglePlaylistVaultLock,
  unlockPrivacyVaultWithPin,
} from '../../features/v9/core/securityVaultAndBackup';
import {
  loadCrashRecoverySnapshot,
  loadTrashedPlaylists,
  markCleanSessionExit,
  movePlaylistToTrash,
  parseCommandPaletteQuery,
  restorePlaylistFromTrash,
  saveCrashRecoverySnapshot,
  scoreFuzzyCommandMatch,
  triggerHapticPattern,
} from '../../features/v9/core/ergonomicsEngine';
import {
  computeAdaptiveLufsGain,
  computeKaraokeVocalRemoverParams,
  computeSCurveCrossfadePair,
  computeSCurveEnvelopeVolume,
  estimateBufferLufs,
  generateAcousticRoomImpulse,
  matchAutoEqForBluetoothDevice,
  shouldPrewarmGaplessNextTrack,
} from '../../features/v9/audio/proAudioDspEngine';
import {
  addLongTrackBookmark,
  buildAudiophileSignalPath,
  computeSleepTimerFadeMultiplier,
  deleteLongTrackBookmark,
  detectSignificantDeviceMotion,
  getLongTrackBookmarks,
  isLongFormTrack,
  parseDrivingVoiceCommand,
} from '../../features/v9/audio/comfortAndSignalEngine';
import {
  buildSideBySideBilingualLines,
  computeBpmAutoScrollPxPerSec,
  getPianoChordDiagram,
  syncPastedLyricsFromPcmOrCadence,
  V9_SPEED_TRAINER_PRESETS,
} from '../../features/v9/learning/chordAndLanguageTrainer';
import type { CustomPlaylist, Track } from '../../types/music';

const SAMPLE_TRACK: Track = {
  id: 'v9-track-1',
  title: 'Monokrom Malam',
  artist: 'Tulus',
  genre: 'Pop',
  duration: 245,
  artworkUrl: null,
  streamUrl: null,
  source: 'youtube',
};

describe('KLYX v9 Big Update — Session 1 (Features 1–25)', () => {
  beforeEach(() => {
    clearSafeMemoryStorage();
    clearPrivacyVault();
  });

  it('Group A (Features 1–3): Adaptive viewport tiers, WCAG-safe Dynamic Album Theme & Smart Battery/Network Saver', () => {
    expect(classifyDeviceViewport(360)).toBe('compact-360');
    expect(classifyDeviceViewport(412)).toBe('mobile');
    expect(classifyDeviceViewport(820)).toBe('tablet');
    expect(classifyDeviceViewport(1440)).toBe('desktop');

    // Accepts both hex and "R, G, B" ambientColor strings and enforces >= 4.5:1 accent & >= 7:1 text contrast
    const hexTokens = computeDynamicAlbumThemeTokens('#D97706');
    expect(contrastRatio(hexTokens.accentPrimary, hexTokens.bgBase)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(hexTokens.textOnBg, hexTokens.bgBase)).toBeGreaterThanOrEqual(7.0);

    const rgbTokens = computeDynamicAlbumThemeTokens('30, 40, 50');
    expect(contrastRatio(rgbTokens.accentPrimary, rgbTokens.bgBase)).toBeGreaterThanOrEqual(4.5);

    // Battery < 20% unplugged -> downgrades bitrate to 'low' and turns off ambient particles
    const lowBat = evaluateSmartPowerAndNetworkState({
      batteryLevel: 0.14,
      batteryCharging: false,
      effectiveConnectionType: '4g',
      userPreferredQuality: 'high',
    });
    expect(lowBat.saverActive).toBe(true);
    expect(lowBat.lowBatteryTriggered).toBe(true);
    expect(lowBat.recommendedQuality).toBe('low');
    expect(lowBat.particlesAllowed).toBe(false);

    // Slow cellular network (2g) -> downgrades to 64kbps low
    const slowNet = evaluateSmartPowerAndNetworkState({
      batteryLevel: 0.85,
      batteryCharging: true,
      effectiveConnectionType: '2g',
      userPreferredQuality: 'auto',
    });
    expect(slowNet.saverActive).toBe(true);
    expect(slowNet.slowNetworkTriggered).toBe(true);
    expect(slowNet.recommendedMaxKbps).toBe(64);
    expect(slowNet.particlesAllowed).toBe(false);
  });

  it('Group A (Features 5–6): PIN Privacy Vault Lock, Active Device Session Manager & Encrypted .klyx Single-File Backup', async () => {
    await setupPrivacyVaultPin('2486', { lockPrivateChats: true, iterations: 1000 });
    togglePlaylistVaultLock('pl-secret');
    expect(isPrivacyVaultUnlocked()).toBe(true);

    lockPrivacyVaultNow();
    expect(isPrivacyVaultUnlocked()).toBe(false);
    expect(isPlaylistProtectedAndLocked('pl-secret')).toBe(true);

    expect(await unlockPrivacyVaultWithPin('0000')).toBe(false);
    expect(await unlockPrivacyVaultWithPin('2486')).toBe(true);
    expect(isPlaylistProtectedAndLocked('pl-secret')).toBe(false);

    // Active device sessions
    const sessions = registerOrHeartbeatDeviceSession('KLYX Android Utama');
    expect(sessions.length).toBeGreaterThanOrEqual(1);
    expect(sessions[0].deviceName).toBe('KLYX Android Utama');
    const afterRevoke = revokeDeviceSession('non-existent-id');
    expect(afterRevoke.length).toBe(sessions.length);

    // Encrypted .klyx single-file full backup & restore (fast PBKDF2 iterations in unit test)
    const rawKlyx = await exportEncryptedKlyxArchive(
      {
        playlists: [{ id: 'pl-1', name: 'Malam Fokus' }],
        customLyrics: { 'track-1': '[00:05.00] Baris lirik tersinkron' },
        eqSettings: { preset: 'custom', gains10: [2, 1, 0, 0, 0, 0, 1, 2, 2, 1] },
        listenHistory: [{ trackId: 'track-1', playedAt: 1700000000 }],
      },
      'SandiRahasiaKlyx99!',
      100_000
    );
    expect(rawKlyx).toContain('klyx-encrypted-archive-v9');

    const restored = await importEncryptedKlyxArchive(rawKlyx, 'SandiRahasiaKlyx99!');
    expect(restored.playlists).toHaveLength(1);
    expect(restored.customLyrics['track-1']).toContain('Baris lirik');
    expect((restored.eqSettings.gains10 as number[])[0]).toBe(2);
    expect(restored.listenHistory).toHaveLength(1);

    await expect(importEncryptedKlyxArchive(rawKlyx, 'SandiSalah123!')).rejects.toThrow();
  });

  it('Group A (Features 7–10): Crash Auto-Recovery, Command Palette Fuzzy Scorer, 7-Day Playlist Trash & Haptic Engine', async () => {
    saveCrashRecoverySnapshot({
      currentTrack: SAMPLE_TRACK,
      queue: [SAMPLE_TRACK],
      queueIndex: 0,
      positionSec: 94,
      wasPlaying: true,
      cleanExit: false,
    });
    const crashSnap = loadCrashRecoverySnapshot();
    expect(crashSnap?.positionSec).toBe(94);
    expect(crashSnap?.cleanExit).toBe(false);
    markCleanSessionExit();
    expect(loadCrashRecoverySnapshot()?.cleanExit).toBe(true);

    // Command palette prefix & fuzzy matching
    expect(parseCommandPaletteQuery('> Signal Path')).toEqual({
      mode: 'commands',
      cleanQuery: 'Signal Path',
    });
    expect(scoreFuzzyCommandMatch('eq bass', ['Equalizer 10-Band', 'Bass Boost & Spatial'])).toBeGreaterThan(0);

    // 7-Day Playlist Trash Bin
    const samplePlaylist: CustomPlaylist = {
      id: 'pl-trash-1',
      name: 'Koleksi Indie',
      description: 'Tes trash 7 hari',
      tracks: [SAMPLE_TRACK],
      createdAt: 1000,
      updatedAt: 1000,
    };
    const now = Date.now();
    movePlaylistToTrash(samplePlaylist, now);
    expect(loadTrashedPlaylists(now)).toHaveLength(1);
    // Expired after > 7 days
    expect(loadTrashedPlaylists(now + 8 * 24 * 60 * 60 * 1000)).toHaveLength(0);

    movePlaylistToTrash(samplePlaylist, now);
    const restored = restorePlaylistFromTrash('pl-trash-1', now);
    expect(restored.restored?.name).toBe('Koleksi Indie');
    expect(restored.remaining).toHaveLength(0);

    // Haptic feedback engine degrades gracefully in headless test environment
    expect(await triggerHapticPattern('tap', { enabled: false })).toBe(false);
  });

  it('Group B (Features 11–15 & 17): LUFS Normalizer, Bluetooth Auto-EQ, Acoustic Rooms (Studio/Hall/Car Cabin), Karaoke Mid-Side & S-Curve Crossfade', () => {
    const sine = new Float32Array(4096);
    for (let i = 0; i < sine.length; i++) {
      sine[i] = 0.25 * Math.sin((2 * Math.PI * 440 * i) / 48000);
    }
    const lufs = estimateBufferLufs(sine);
    expect(lufs).toBeGreaterThan(-30);
    expect(lufs).toBeLessThan(0);
    const gain = computeAdaptiveLufsGain(lufs, -14, 1);
    expect(gain.targetGain).toBeGreaterThan(0.3);

    // Bluetooth Auto-EQ device matching (Sony, AirPods, Car Audio)
    expect(matchAutoEqForBluetoothDevice('Sony WH-1000XM5')?.matchedPresetId).toBe('sony-xm5');
    expect(matchAutoEqForBluetoothDevice('Car Multimedia Bluetooth')?.recommendedRoom).toBe('car-cabin');

    // Acoustic room impulse responses: Studio, Concert Hall, Car Cabin
    const irStudio = generateAcousticRoomImpulse(48000, 'studio');
    const irHall = generateAcousticRoomImpulse(48000, 'hall');
    const irCar = generateAcousticRoomImpulse(48000, 'car-cabin');
    expect(irHall.length).toBeGreaterThan(irStudio.length);
    expect(irStudio.length).toBeGreaterThan(irCar.length);

    // Karaoke vocal remover with bass preservation
    const karaoke = computeKaraokeVocalRemoverParams(100);
    expect(karaoke.crossCancelGain).toBeLessThan(-0.9);
    expect(karaoke.lowBassMakeUpDb).toBeGreaterThan(3);

    // S-curve equal-power crossfade & gapless pre-warm
    const mid = computeSCurveCrossfadePair(0.5);
    expect(mid.fadeInGain).toBeCloseTo(0.7071, 2);
    expect(mid.fadeOutGain).toBeCloseTo(0.7071, 2);
    expect(computeSCurveEnvelopeVolume(2, 200, 6, 1)).toBeLessThan(1);
    expect(shouldPrewarmGaplessNextTrack(192, 200, 12)).toBe(true);
  });

  it('Group B (Features 16, 18, 19, 20): Smart Accelerometer Sleep Timer, Long-Track Bookmarks, Driving Voice & Signal Path Inspector', () => {
    expect(computeSleepTimerFadeMultiplier(45, 30)).toBe(1);
    expect(computeSleepTimerFadeMultiplier(15, 30)).toBeCloseTo(0.5, 2);
    expect(computeSleepTimerFadeMultiplier(0, 30)).toBe(0);
    expect(
      detectSignificantDeviceMotion({ x: 0, y: 0, z: 9.8 }, { x: 3.2, y: 1.5, z: 9.8 })
    ).toBe(true);

    // Long-track (>15m) chapter bookmarks
    expect(isLongFormTrack(1200)).toBe(true);
    addLongTrackBookmark('podcast-1', 420, 'Pembahasan Inti');
    addLongTrackBookmark('podcast-1', 95, 'Pembuka');
    const bms = getLongTrackBookmarks('podcast-1');
    expect(bms).toHaveLength(2);
    expect(bms[0].label).toBe('Pembuka');
    expect(deleteLongTrackBookmark('podcast-1', bms[0].id)).toHaveLength(1);

    // Driving voice intents (ID & EN)
    expect(parseDrivingVoiceCommand('tolong lanjut lagu berikutnya')).toBe('next');
    expect(parseDrivingVoiceCommand('jeda dulu')).toBe('pause');
    expect(parseDrivingVoiceCommand('putar musik')).toBe('play');
    expect(parseDrivingVoiceCommand('sukai lagu ini')).toBe('like');

    // Audiophile Signal Path Inspector
    const report = buildAudiophileSignalPath({
      streamUrl: 'https://cdn.klyx.example/audio/track.flac',
      activeChannel: 'dsp',
      sampleRateHz: 48000,
      eqEnabled: true,
      gains10: [2, 1, 0, 0, 0, 0, 0, 1, 2, 2],
      bassBoostDb: 3,
      vocalDucking: 0,
      reverbMix: 20,
      reverbRoom: 'car-cabin',
      smartLevelingEnabled: true,
      nightComfortActive: true,
      boostPercent: 120,
      limiterActive: false,
      outputDeviceLabel: 'AirPods Pro',
      playbackRate: 0.85,
      preservePitch: true,
    });
    expect(report.codecLabel).toContain('FLAC');
    expect(report.stages).toHaveLength(6);
    expect(report.qualityTier).toBe('Lossless / Hi-Res Ready');
  });

  it('Group C (Features 21–25): 1-Click Paste-to-Auto-Sync RMS Onsets, Side-by-Side Bilingual, 0.6x–1.25x Speed Trainer & Piano Chord Diagrams', () => {
    expect(V9_SPEED_TRAINER_PRESETS).toEqual([0.6, 0.75, 0.85, 1, 1.1, 1.25]);

    // 1-Click Paste-to-Auto-Sync with synthetic vocal bursts at 1.0s & 4.0s
    const sr = 16000;
    const pcm = new Float32Array(sr * 7);
    for (const burstSec of [1.0, 4.0]) {
      const i0 = Math.floor(burstSec * sr);
      for (let i = i0; i < i0 + sr * 0.7; i++) {
        pcm[i] = 0.6 * Math.sin((2 * Math.PI * 300 * i) / sr);
      }
    }
    const syncRes = syncPastedLyricsFromPcmOrCadence('Baris vokal pertama\nBaris vokal kedua', {
      pcmMono: pcm,
      sampleRate: sr,
      durationSec: 7,
    });
    expect(syncRes.usedAudioEnergy).toBe(true);
    expect(syncRes.lines).toHaveLength(2);
    expect(syncRes.lrcText).toContain('[00:');

    // Side-by-side bilingual + Hangul/Mandarin phonetic romanization
    const bilingual = buildSideBySideBilingualLines(
      [{ time: 5, text: '사랑해' }, { time: 9, text: '我爱你' }],
      'id'
    );
    expect(bilingual[0].romanized).toContain('saranghae');
    expect(bilingual[1].romanized).toContain('wǒ');

    // Interactive Piano Chord Fingering Diagram (Am7, Fmaj7, G/B) + BPM Auto-Scroll
    const am7 = getPianoChordDiagram('Am7');
    expect(am7.rootNote).toBe('A');
    expect(am7.noteLabels).toEqual(expect.arrayContaining(['A', 'C', 'E', 'G']));

    const scrollSpeed = computeBpmAutoScrollPxPerSec(128, 1800, 180);
    expect(scrollSpeed).toBeGreaterThan(10);
  });
});
