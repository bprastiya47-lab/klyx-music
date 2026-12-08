import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILTIN_STUDIO_TRACKS } from '../../audio/builtinCatalog';
import {
  buildBeatSyncAutoCutPlan,
  detectTransparentAlphaExportCapability,
  getVerifiedStudioSafeGeometry,
  LOCKED_1080P_EXPORT_BUFFERS,
  LOCKED_SHARP_PREVIEW_BUFFERS,
  resolveBeatSyncSceneAtTime,
  sanitizeStudioLyricLines,
  StudioResourceLifecycleGuard,
  V9_KINETIC_MOTION_STYLES,
} from '../../features/v9/studio/studioUltraHdEngine';
import {
  computeFaceTrackedArTransform,
  computeFrameAccurateLipSyncPlan,
  computeTapCalibrationLatencyMs,
  disposeKlyxCamSession,
  getViralIphoneLutPresets,
  loadCalibratedBluetoothLatencyMs,
  saveCalibratedBluetoothLatencyMs,
  VIRAL_IPHONE_LUT_IDS,
  V9LivePhotoController,
} from '../../features/v9/cam/klyxCamProEngine';
import {
  areCamelotKeysCompatible,
  buildInfiniteAcousticSeedRadio,
  deleteSongMemoryPin,
  exportSongMemoryPinsForCloudSync,
  extractTrackAcousticSignature,
  getSongMemoryPin,
  loadPredictiveWifiCacheEnabled,
  MOOD_WEATHER_GREETINGS,
  orchestrateOptInPredictiveWifiCache,
  resolveActiveMoodWeatherGreeting,
  runSpotifyFullSync100,
  savePredictiveWifiCacheEnabled,
  saveSongMemoryPin,
} from '../../features/v9/discovery/smartDiscoveryEngine';
import {
  assertFileOnlySharePayload,
  buildKlyxBlendPlaylist,
  computeVoiceWaveformPeaks,
  createKlyxConnectBridge,
  resolveSwipeReplyGesture,
  validateAndApproveQrPairing,
} from '../../features/v9/social/socialV9Engine';
import {
  buildQrVisualMatrix,
  createQrLoginSession,
  isQrSessionExpired,
  parseQrLoginPayload,
} from '../auth/klyxConnect';
import {
  applyCloudSyncSnapshotV9,
  buildLocalCloudSyncSnapshotV9,
  CLOUD_SYNC_SCHEMA_VERSION,
  mergeCloudSnapshots,
} from '../cloudSync';
import { buildId3v2Tag, encodePcmToWavWithMetadata } from '../social/audioShareExporter';
import { trackToLingkarQueueItem, upvoteQueueItem } from '../social/lingkarRealtime';

describe('KLYX v9 Sesi 2 — Pillar A: Studio Ultra-HD, Presets, 8 Motion Lyrics, Beat-Sync & Alpha (Fitur 26-33)', () => {
  it('locks sharp preview buffers & 1080p @ 60fps export dims across 9:16, 1:1, and 16:9 with zero safeArea overlap', () => {
    expect(LOCKED_SHARP_PREVIEW_BUFFERS['9:16']).toEqual({ width: 720, height: 1280 });
    expect(LOCKED_SHARP_PREVIEW_BUFFERS['1:1']).toEqual({ width: 1080, height: 1080 });
    expect(LOCKED_SHARP_PREVIEW_BUFFERS['16:9']).toEqual({ width: 1280, height: 720 });

    expect(LOCKED_1080P_EXPORT_BUFFERS['9:16']).toEqual({ width: 1080, height: 1920, fps: 60 });
    expect(LOCKED_1080P_EXPORT_BUFFERS['1:1']).toEqual({ width: 1080, height: 1080, fps: 60 });
    expect(LOCKED_1080P_EXPORT_BUFFERS['16:9']).toEqual({ width: 1920, height: 1080, fps: 60 });

    for (const ratio of ['9:16', '1:1', '16:9'] as const) {
      const geo = getVerifiedStudioSafeGeometry(ratio);
      expect(geo.hasCardLyricCollision).toBe(false);
      expect(geo.hasLockscreenOverlap).toBe(false);
    }
  });

  it('strips hardcoded Mandarin/dummy placeholders completely & defines all 8 kinetic motion lyric styles', () => {
    const cleaned = sanitizeStudioLyricLines(
      ['I WILL BE FINE', '虽然我知道你会离开', 'Langit senja di atas Jakarta'],
      'Senja di Kota',
      'KLYX'
    );
    expect(cleaned.some((l) => /I WILL BE FINE/i.test(l))).toBe(false);
    expect(cleaned.some((l) => /虽然/.test(l))).toBe(false);
    expect(cleaned.some((l) => l.includes('Langit senja'))).toBe(true);

    expect(V9_KINETIC_MOTION_STYLES).toHaveLength(8);
    expect(V9_KINETIC_MOTION_STYLES.map((s) => s.id)).toEqual([
      'blur-focus',
      'kinetic-typewriter',
      'spring-bounce',
      'karaoke-sweep',
      'flip-3d-line',
      'neon-wave',
      'split-word-pop',
      'glitch-beat',
    ]);
  });

  it('builds Beat-Sync Auto-Cut schedules on drum peaks & detects transparent alpha fallback cleanly', () => {
    const plan = buildBeatSyncAutoCutPlan({
      bpm: 120,
      clipDurationSec: 16,
      sceneCount: 4,
    });
    expect(plan.cutTimesSec.length).toBeGreaterThanOrEqual(4);
    expect(resolveBeatSyncSceneAtTime(plan, 0.1).sceneIndex).toBe(0);
    expect(resolveBeatSyncSceneAtTime(plan, plan.cutTimesSec[1] + 0.05).sceneIndex).toBe(1);
    expect(resolveBeatSyncSceneAtTime(plan, plan.cutTimesSec[2] + 0.05).sceneIndex).toBe(2);

    const alphaCap = detectTransparentAlphaExportCapability();
    expect(['webm-alpha', 'png-sequence', 'png']).toContain(alphaCap.recommendedMode);
    expect(alphaCap.reason.length).toBeGreaterThan(10);

    const guard = new StudioResourceLifecycleGuard();
    guard.trackRaf(42);
    expect(() => guard.release()).not.toThrow();
  });
});

describe('KLYX v9 Sesi 2 — Pillar B: KLYX Cam Pro 1080p LUTs, 3D AR Face Track, Live Photo & Calibrator (Fitur 34-37)', () => {
  it('provides all 5 viral iPhone LUT presets and computes smooth 3D face-tracked AR lyrics + mouth lip-sync pulse', () => {
    expect(VIRAL_IPHONE_LUT_IDS).toEqual([
      'iphone-vivid-warm',
      'rich-contrast',
      'silvertone-film',
      'golden-hour-halation',
      'night-flash',
    ]);
    expect(getViralIphoneLutPresets()).toHaveLength(5);

    const rest = computeFaceTrackedArTransform(
      {
        x: 0.5,
        y: 0.45,
        scale: 0.3,
        mouthX: 0.5,
        mouthY: 0.56,
        mouthOpen: 0.05,
        yawDeg: 14,
        pitchDeg: 5,
        rollDeg: 10,
        distanceNorm: 0.5,
      },
      'head-tilt-3d',
      0.2,
      1000
    );

    const singing = computeFaceTrackedArTransform(
      {
        x: 0.5,
        y: 0.45,
        scale: 0.3,
        mouthX: 0.5,
        mouthY: 0.56,
        mouthOpen: 0.85,
        yawDeg: 14,
        pitchDeg: 5,
        rollDeg: 10,
        distanceNorm: 0.5,
      },
      'mouth-beat-pulse',
      0.8,
      1000
    );

    expect(singing.scale).toBeGreaterThan(rest.scale);
    expect(singing.mouthPulseScale).toBeGreaterThan(rest.mouthPulseScale);
    expect(Math.abs(rest.tiltRad)).toBeGreaterThan(0);
  });

  it('supports HD Live Photo 1.5s pre+post capture, Bluetooth tap-beat calibration & 0.5x/1x/1.5x muxing', () => {
    const controller = new V9LivePhotoController('video/webm');
    const chunkA = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'video/webm' });
    const chunkB = new Blob([new Uint8Array([5, 6, 7, 8])], { type: 'video/webm' });
    controller.pushChunk(chunkA, 1000);
    controller.pushChunk(chunkB, 2200);
    controller.markShutter(2000);
    const bundle = controller.assembleBundle(null, 'video/webm', true, 2500);
    expect(bundle.motionVideoBlob.size).toBeGreaterThanOrEqual(4);
    expect(bundle.hasBackgroundAudio).toBe(true);
    controller.dispose();

    const calibrated = computeTapCalibrationLatencyMs([500, 1000, 1500, 2000], [640, 1150, 1660, 2150]);
    expect(calibrated.latencyMs).toBeGreaterThanOrEqual(140);
    expect(calibrated.latencyMs).toBeLessThanOrEqual(160);
    expect(calibrated.confidence).toBe('high');
    saveCalibratedBluetoothLatencyMs(calibrated.latencyMs);
    expect(loadCalibratedBluetoothLatencyMs()).toBe(calibrated.latencyMs);

    const planSlow = computeFrameAccurateLipSyncPlan({
      clipStartSec: 10,
      clipDurationSec: 15,
      wallElapsedMs: 2000,
      speedRate: 0.5,
      latencyOffsetMs: 120,
    });
    const planFast = computeFrameAccurateLipSyncPlan({
      clipStartSec: 10,
      clipDurationSec: 15,
      wallElapsedMs: 2000,
      speedRate: 1.5,
      latencyOffsetMs: 120,
    });
    expect(planFast.lyricClockMs).toBeGreaterThan(planSlow.lyricClockMs);
    expect(planSlow.wallRecordDurationSec).toBeGreaterThan(planFast.wallRecordDurationSec);

    expect(() => disposeKlyxCamSession({ rafIds: [1], mediaStream: null, canvas: null })).not.toThrow();
  });
});

describe('KLYX v9 Sesi 2 — Pillar C: Smart Discovery, Spotify 100% Sync, Social, Blend & Connect QR (Fitur 38-50)', () => {
  it('resolves 1-tap Mood & Weather greetings, opt-in Predictive Wi-Fi top-10 cache, Acoustic Seed Radio & Song Memory Pins', async () => {
    expect(MOOD_WEATHER_GREETINGS.length).toBeGreaterThanOrEqual(4);
    const nightGreeting = resolveActiveMoodWeatherGreeting(23);
    expect(nightGreeting.id).toBe('tengah-malam');

    // Opt-in Wi-Fi Predictive Cache
    savePredictiveWifiCacheEnabled(false);
    expect(loadPredictiveWifiCacheEnabled()).toBe(false);
    const disabledRes = await orchestrateOptInPredictiveWifiCache({
      recentTracks: BUILTIN_STUDIO_TRACKS,
      offlineIds: new Set<string>(),
      downloadTrack: async () => true,
      networkOverride: { onLine: true, connection: { type: 'wifi', saveData: false } },
    });
    expect(disabledRes.optInEnabled).toBe(false);
    expect(disabledRes.started).toBe(false);

    savePredictiveWifiCacheEnabled(true);
    const cachedIds: string[] = [];
    const enabledRes = await orchestrateOptInPredictiveWifiCache({
      recentTracks: BUILTIN_STUDIO_TRACKS.slice(0, 14),
      offlineIds: new Set<string>(),
      maxTracks: 10,
      networkOverride: { onLine: true, connection: { type: 'wifi', saveData: false } },
      downloadTrack: async (t) => {
        cachedIds.push(t.id);
        return true;
      },
    });
    expect(enabledRes.started).toBe(true);
    expect(enabledRes.cachedTrackIds).toHaveLength(10);
    expect(cachedIds).toHaveLength(10);

    // Infinite Acoustic Seed Radio (BPM + Camelot harmonic key compatibility)
    const seed = BUILTIN_STUDIO_TRACKS[0];
    const sig = extractTrackAcousticSignature(seed);
    expect(sig.bpm).toBeGreaterThanOrEqual(66);
    expect(areCamelotKeysCompatible('8A', '8B')).toBe(true);
    expect(areCamelotKeysCompatible('8A', '9A')).toBe(true);
    const radio = buildInfiniteAcousticSeedRadio(seed, BUILTIN_STUDIO_TRACKS, 8);
    expect(radio.matches.length).toBeGreaterThan(0);
    expect(radio.tracks.every((tr) => tr.id !== seed.id)).toBe(true);

    // Song Memory Pins
    saveSongMemoryPin('v9-pin-track', 'Dengar saat hujan di Bandung');
    expect(getSongMemoryPin('v9-pin-track')?.note).toBe('Dengar saat hujan di Bandung');
    expect(exportSongMemoryPinsForCloudSync()['v9-pin-track']?.note).toBe(
      'Dengar saat hujan di Bandung'
    );
    deleteSongMemoryPin('v9-pin-track');
    expect(getSongMemoryPin('v9-pin-track')).toBeNull();
  });

  it('paginates >500 Spotify tracks completely with ISRC matching & Re-Sync diff summary', async () => {
    const totalTracks = 540;
    const mockFetch = async (url: string) => {
      const parsed = new URL(url);
      const offset = Number(parsed.searchParams.get('offset') || 0);
      const limit = Number(parsed.searchParams.get('limit') || 100);
      const end = Math.min(totalTracks, offset + limit);
      const items = [];
      for (let j = offset; j < end; j++) {
        items.push({
          is_local: false,
          track: {
            id: `sp-${j}`,
            name: `Track ${j}`,
            duration_ms: 205000,
            uri: `spotify:track:sp-${j}`,
            artists: [{ name: `Artist ${j % 20}` }],
            album: { name: 'KLYX Vol 9', images: [] },
            external_ids: { isrc: `IDKLY26${String(j).padStart(5, '0')}` },
          },
        });
      }
      const next =
        end < totalTracks
          ? `https://api.spotify.com/v1/playlists/pl540/tracks?offset=${end}&limit=${limit}`
          : null;
      return new Response(JSON.stringify({ total: totalTracks, items, next }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const res = await runSpotifyFullSync100({
      playlistId: 'pl540',
      playlistName: 'Koleksi 540 Lagu',
      accessToken: 'mock-spotify-token',
      existingTracks: [
        {
          id: 'loc-0',
          title: 'Track 0',
          artist: 'Artist 0',
          duration: 205,
          importMeta: { isrc: 'IDKLY2600000' },
        },
        {
          id: 'loc-1',
          title: 'Track 1',
          artist: 'Artist 1',
          duration: 205,
          importMeta: { isrc: 'IDKLY2600001' },
        },
      ],
      fetchFn: mockFetch,
    });

    expect(res.ok).toBe(true);
    expect(res.fetchedCount).toBe(540);
    expect(res.totalReported).toBe(540);
    expect(res.isrcMatchedCount).toBe(540);
    expect(res.coveragePct).toBe(100);
    expect(res.resyncDiff?.unchangedCount).toBe(2);
    expect(res.resyncDiff?.addedEntries.length).toBe(538);
  });

  it('enforces strict file-only media share (ZERO URL/links), ID3/RIFF audio tags, WA waveform & swipe-reply', () => {
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'wrapped.png', {
      type: 'image/png',
    });
    expect(assertFileOnlySharePayload({ file: pngFile }).ok).toBe(true);
    expect(assertFileOnlySharePayload({ file: pngFile, url: 'https://klyx.app' }).ok).toBe(false);
    expect(
      assertFileOnlySharePayload({ file: pngFile, text: 'Cek https://evil.link' }).ok
    ).toBe(false);

    const id3 = buildId3v2Tag({ title: 'Senja', artist: 'KLYX', album: 'V9' });
    expect(String.fromCharCode(id3[0], id3[1], id3[2])).toBe('ID3');
    const wav = encodePcmToWavWithMetadata([new Float32Array([0.1, -0.1, 0.2, -0.2])], 44100, {
      title: 'Senja',
      artist: 'KLYX',
    });
    expect(String.fromCharCode(wav[0], wav[1], wav[2], wav[3])).toBe('RIFF');

    const peaks = computeVoiceWaveformPeaks(new Float32Array([0.1, 0.8, -0.5, 0.2, 0.9, 0.1]), 12);
    expect(peaks).toHaveLength(12);
    expect(peaks.every((p) => p >= 0.15 && p <= 1)).toBe(true);

    expect(resolveSwipeReplyGesture(64, 10)).toBe(true);
    expect(resolveSwipeReplyGesture(20, 10)).toBe(false);
    expect(resolveSwipeReplyGesture(70, 55)).toBe(false);
  });

  it('builds KLYX Blend Taste Match %, Discord Lingkar upvote queue, KLYX Connect QR login/remote & Cloud Sync v9 round-trip', async () => {
    const aTracks = BUILTIN_STUDIO_TRACKS.slice(0, 6);
    const bTracks = [
      BUILTIN_STUDIO_TRACKS[0],
      BUILTIN_STUDIO_TRACKS[1],
      ...BUILTIN_STUDIO_TRACKS.slice(6, 10),
    ];
    const blend = buildKlyxBlendPlaylist({
      userAName: 'Dina',
      userBName: 'Raka',
      userATracks: aTracks,
      userBTracks: bTracks,
      maxTracks: 10,
    });
    expect(blend.tasteMatchPct).toBeGreaterThanOrEqual(25);
    expect(blend.tasteMatchPct).toBeLessThanOrEqual(99);
    expect(blend.sharedArtists.length).toBeGreaterThan(0);
    expect(blend.tracks.length).toBeGreaterThan(0);

    // Lingkar collaborative upvote ranking
    const q0 = [
      trackToLingkarQueueItem(BUILTIN_STUDIO_TRACKS[0], 'Host'),
      trackToLingkarQueueItem(BUILTIN_STUDIO_TRACKS[1], 'Guest'),
    ];
    const q1 = upvoteQueueItem(q0, q0[1].id, 'user-2');
    expect(q1[0].id).toBe(q0[1].id);

    // KLYX Connect QR instant desktop login & remote control
    const session = createQrLoginSession({ deviceLabel: 'KLYX Desktop' });
    expect(isQrSessionExpired(session, session.createdAtMs + 1000)).toBe(false);
    expect(isQrSessionExpired(session, session.expiresAtMs + 1000)).toBe(true);
    const parsedQr = parseQrLoginPayload(session.deepLinkUrl, session.createdAtMs + 1000);
    expect(parsedQr.valid).toBe(true);
    expect(buildQrVisualMatrix(session.deepLinkUrl, 21)).toHaveLength(21);

    const approved = validateAndApproveQrPairing({
      rawInput: session.pairingCode,
      approverName: 'Raka',
      expectedSession: session,
      nowMs: session.createdAtMs + 2000,
    });
    expect(approved.ok).toBe(true);
    expect(approved.approval?.pairingCode).toBe(session.pairingCode);

    const bridge = createKlyxConnectBridge({ channelKey: 'test-connect' });
    const cmd = bridge.sendRemoteCommand('handoff', { trackId: 't-1', positionSec: 42 });
    expect(cmd.action).toBe('handoff');
    bridge.close();

    // Cloud Sync v9 round-trip (preserving schemaVersion === 8 invariant)
    saveSongMemoryPin('sync-track-1', 'Kenangan di pantai');
    const snap = await buildLocalCloudSyncSnapshotV9({
      playlists: [{ id: 'pl-1', name: 'Malam', updatedAt: 1000, trackIds: ['t1'] }],
      likedTrackIds: ['t1'],
      festivalThemePrefs: { autoFestivalTheme: true, festivalThemePreview: 'auto' },
    });
    expect(snap.schemaVersion).toBe(CLOUD_SYNC_SCHEMA_VERSION);
    expect(snap.songMemoryPins?.['sync-track-1']?.note).toBe('Kenangan di pantai');
    const merged = mergeCloudSnapshots(snap, {
      schemaVersion: CLOUD_SYNC_SCHEMA_VERSION,
      updatedAt: Date.now() + 500,
      playlists: [],
      likedTrackIds: ['t2'],
      songMemoryPins: { 'sync-track-2': { note: 'Kopi pagi', updatedAt: Date.now() + 500 } },
    });
    const applied = await applyCloudSyncSnapshotV9(merged);
    expect(applied.syncedPins).toBeGreaterThanOrEqual(2);
    expect(getSongMemoryPin('sync-track-2')?.note).toBe('Kopi pagi');
    deleteSongMemoryPin('sync-track-1');
    deleteSongMemoryPin('sync-track-2');

    // Verify Android FileProvider stays wired in MainActivity.java
    const javaSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'native/android/MainActivity.java'),
      'utf8'
    );
    expect(javaSrc).toContain('FileProvider.getUriForFile');
  });
});
