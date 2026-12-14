import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  computeAdaptiveTransitionPlan,
  computeEqualPowerCrossfadeGains,
  computePcmRms,
  computeTransitionEnvelopeVolume,
  DEFAULT_AUTOMIX_CONFIG,
  detectLeadingTrailingSilenceBounds,
  loadAutoMixConfig,
  saveAutoMixConfig,
  shouldSkipLeadingSilence,
  shouldSkipTrailingSilence,
} from '../../player/autoMixEngine';
import {
  computeTrackLufsNormalizationGain,
  shouldPrewarmGaplessNextTrack,
  TARGET_LOUDNESS_LUFS,
  TrackLoudnessNormalizer,
} from '../../features/v9/audio/proAudioDspEngine';
import {
  createDefaultMultiQueueState,
  createQueueSlot,
  deleteQueueSlot,
  loadMultiQueueState,
  renameQueueSlot,
  saveMultiQueueState,
  switchQueueSlot,
} from '../../player/multiQueueManager';
import { QueueEditorController } from '../../player/queueEditor';
import {
  applyAllLocalMetadataOverrides,
  extractFolderPathFromFile,
  groupLocalTracksByFolder,
  isLocalHybridTrack,
  mergeHybridTracks,
  saveLocalTrackMetadataOverride,
  type HybridTrackItem,
} from '../hybridLibrary';
import {
  AUTO_EQ_HEADPHONE_PRESETS,
  classifyAudioOutputCategory,
  DEFAULT_DSP_PRO_STATE,
  DEFAULT_PARAMETRIC_EQ_BANDS,
  recommendAutoEqForOutput,
  sanitizeParametricEqBand,
  saveDeviceEqProfile,
  getDeviceEqProfile,
} from '../../player/dspPro';
import {
  applyBoosterLimiterSafety,
  computeSafeBoosterLimiterConfig,
  createAntiClipSoftLimiterCurve,
} from '../../player/volumeBooster';
import {
  exportPlaylistsToJson,
  loadPlaylists,
  parseImportedPlaylistsJson,
  updatePlaylistMixTransition,
} from '../../utils/playlistsStorage';
import type { CustomPlaylist, Track } from '../../types/music';

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: overrides.id ?? 'trk-1',
    title: overrides.title ?? 'Midnight Synth',
    artist: overrides.artist ?? 'ReFourX Artist',
    genre: overrides.genre ?? 'Pop',
    duration: overrides.duration ?? 210,
    artworkUrl: null,
    streamUrl: overrides.streamUrl ?? 'https://cdn.example.com/audio.mp3',
    source: overrides.source ?? 'audius',
    ...overrides,
  };
}

describe('ReFourX v13 Sprint 2A — Audio Engine Pro, AutoMix, Multi-Queue, Hybrid Library & AutoEQ', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    const mockStorage: Storage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
      key: (index: number) => Array.from(store.keys())[index] ?? null,
      removeItem: (key: string) => {
        store.delete(key);
      },
      setItem: (key: string, value: string) => {
        store.set(key, String(value));
      },
    };
    Object.defineProperty(globalThis, 'localStorage', {
      value: mockStorage,
      configurable: true,
      writable: true,
    });
  });

  describe('1. True Gapless, LUFS Normalization, AutoMix, Playlist Mix Transitions & Silence Skipping', () => {
    it('triggers gapless pre-buffer inside the trailing 15s lead window', () => {
      expect(shouldPrewarmGaplessNextTrack(180, 210, 15)).toBe(false);
      expect(shouldPrewarmGaplessNextTrack(198, 210, 15)).toBe(true);
      expect(shouldPrewarmGaplessNextTrack(209.9, 210, 15)).toBe(false);
    });

    it('normalizes quiet and loud PCM buffers consistently toward -14 LUFS', () => {
      const quiet = computeTrackLufsNormalizationGain(-22);
      const loud = computeTrackLufsNormalizationGain(-7);
      expect(quiet.targetLufs).toBe(TARGET_LOUDNESS_LUFS);
      expect(quiet.gainLinear).toBeGreaterThan(1);
      expect(quiet.adjustmentDb).toBeLessThanOrEqual(6);
      expect(loud.gainLinear).toBeLessThan(1);
      expect(loud.adjustmentDb).toBeLessThan(0);

      const normalizer = new TrackLoudnessNormalizer();
      const loudSine = new Float32Array(2048);
      for (let i = 0; i < loudSine.length; i++) {
        loudSine[i] = 0.85 * Math.sin((2 * Math.PI * 440 * i) / 48000);
      }
      const step = normalizer.ingestBuffer('trk-loud', loudSine, -14);
      expect(step.measuredLufs).toBeGreaterThan(-14);
      expect(step.gainLinear).toBeLessThan(1);
    });

    it('maintains constant acoustic power during equal-power crossfade', () => {
      for (const p of [0, 0.25, 0.5, 0.75, 1]) {
        const { fadeOutGain, fadeInGain, combinedPower } = computeEqualPowerCrossfadeGains(p);
        expect(fadeOutGain).toBeGreaterThanOrEqual(0);
        expect(fadeInGain).toBeGreaterThanOrEqual(0);
        expect(combinedPower).toBeCloseTo(1, 2);
      }
    });

    it('adapts AutoMix transition duration and tempo bridge across track energy/BPM', () => {
      const saved = saveAutoMixConfig({
        ...DEFAULT_AUTOMIX_CONFIG,
        enabled: true,
        durationSec: 6,
        tempoMatchEnabled: true,
        energyMatchEnabled: true,
        maxTempoShiftPct: 6,
      });
      expect(loadAutoMixConfig()).toEqual(saved);

      const houseA = makeTrack({ id: 'h1', genre: 'House', bpm: 124 });
      const houseB = makeTrack({ id: 'h2', genre: 'Electronic', bpm: 128 });
      const chillC = makeTrack({ id: 'c1', genre: 'Ambient Slowed', bpm: 74 });

      const matchedPlan = computeAdaptiveTransitionPlan(houseA, houseB, saved);
      expect(matchedPlan.equalPower).toBe(true);
      expect(matchedPlan.durationSec).toBe(7);
      expect(matchedPlan.tempoBridgeRate).toBeGreaterThan(1);
      expect(matchedPlan.tempoBridgeRate).toBeLessThanOrEqual(1.06);

      const contrastPlan = computeAdaptiveTransitionPlan(houseA, chillC, saved);
      expect(contrastPlan.durationSec).toBeLessThan(matchedPlan.durationSec);

      // Playlist instant-cut overrides global AutoMix
      const instantPlan = computeAdaptiveTransitionPlan(houseA, houseB, saved, {
        mode: 'instant-cut',
        durationSec: 0,
      });
      expect(instantPlan.mode).toBe('instant-cut');
      expect(instantPlan.durationSec).toBe(0);
      expect(computeTransitionEnvelopeVolume(208, 210, instantPlan, 0.9)).toBe(0.9);
    });

    it('persists custom playlist mix transitions and preserves them through JSON export/import', () => {
      const pl: CustomPlaylist = {
        id: 'pl-mix',
        name: 'DJ Warmup',
        description: 'Transisi khusus',
        tracks: [makeTrack({ id: 't-local', source: 'local', streamUrl: null })],
        createdAt: 1000,
        updatedAt: 1000,
      };
      const updated = updatePlaylistMixTransition([pl], 'pl-mix', {
        mode: 'fade',
        durationSec: 5,
        autoMixTempoMatch: false,
      });
      expect(updated[0].mixTransition?.mode).toBe('fade');
      expect(loadPlaylists().find((p) => p.id === 'pl-mix')?.mixTransition?.durationSec).toBe(5);

      const exported = exportPlaylistsToJson(updated);
      const imported = parseImportedPlaylistsJson(exported);
      expect(imported[0].mixTransition?.mode).toBe('fade');
      expect(imported[0].tracks[0].source).toBe('local');
    });

    it('detects leading and trailing silence accurately for Silence Skipping', () => {
      const sr = 8000;
      const totalSamples = sr * 6; // 6 seconds: 2s silent, 2s tone, 2s silent
      const pcm = new Float32Array(totalSamples);
      for (let i = sr * 2; i < sr * 4; i++) {
        pcm[i] = 0.4 * Math.sin((2 * Math.PI * 440 * i) / sr);
      }
      const bounds = detectLeadingTrailingSilenceBounds(pcm, sr);
      expect(bounds.leadingSilenceSec).toBeGreaterThanOrEqual(1.9);
      expect(bounds.trailingSilenceSec).toBeGreaterThanOrEqual(1.9);

      const silentBytes = new Uint8Array(256).fill(128);
      const rms = computePcmRms(silentBytes);
      expect(rms).toBe(0);
      expect(shouldSkipLeadingSilence(4, 180, rms)).toBe(true);
      expect(shouldSkipTrailingSilence(170, 180, rms, 2)).toBe(true);
      expect(shouldSkipTrailingSilence(170, 180, 0.25, 2)).toBe(false);
    });
  });

  describe('2. Multiple Concurrent Play Queues & Queue Undo', () => {
    it('switches between independent queue slots without losing previous track list or playback second', () => {
      const initial = createDefaultMultiQueueState();
      const workTrack1 = makeTrack({ id: 'w-1', title: 'Deep Focus' });
      const workTrack2 = makeTrack({ id: 'w-2', title: 'Ambient Rain' });
      const mainTrack = makeTrack({ id: 'm-1', title: 'Morning Pop' });

      // Put tracks in main slot, switch to work slot
      const switchToWork = switchQueueSlot(initial, 'slot-work', {
        items: [mainTrack],
        currentIndex: 0,
        positionSec: 83.5,
      });
      expect(switchToWork.nextState.activeSlotId).toBe('slot-work');

      // Populate work slot and switch back to main slot
      const switchBackMain = switchQueueSlot(switchToWork.nextState, 'slot-main', {
        items: [workTrack1, workTrack2],
        currentIndex: 1,
        positionSec: 142.2,
      });
      expect(switchBackMain.targetSlot.items.map((t) => t.id)).toEqual(['m-1']);
      expect(switchBackMain.targetSlot.currentIndex).toBe(0);
      expect(switchBackMain.targetSlot.positionSec).toBe(83.5);

      // Persist & reload verifies both slots preserved independently
      saveMultiQueueState(switchBackMain.nextState);
      const reloaded = loadMultiQueueState();
      const workSlot = reloaded.slots.find((s) => s.id === 'slot-work');
      expect(workSlot?.items.map((t) => t.id)).toEqual(['w-1', 'w-2']);
      expect(workSlot?.currentIndex).toBe(1);
      expect(workSlot?.positionSec).toBe(142.2);

      // Custom slot create, rename, and delete
      const { nextState: withGym, createdSlot } = createQueueSlot(reloaded, 'Gym Mix');
      expect(createdSlot).not.toBeNull();
      const renamed = renameQueueSlot(withGym, createdSlot!.id, 'Lari Pagi');
      expect(renamed.slots.find((s) => s.id === createdSlot!.id)?.name).toBe('Lari Pagi');
      const afterDelete = deleteQueueSlot(renamed, createdSlot!.id);
      expect(afterDelete.slots.some((s) => s.id === createdSlot!.id)).toBe(false);
      // Default slot cannot be deleted
      expect(deleteQueueSlot(afterDelete, 'slot-main').slots.some((s) => s.id === 'slot-main')).toBe(
        true
      );
    });

    it('supports Undo/Redo on remove and clear operations in QueueEditorController', () => {
      const editor = new QueueEditorController(
        [makeTrack({ id: 'q1' }), makeTrack({ id: 'q2' }), makeTrack({ id: 'q3' })],
        0
      );
      expect(editor.clearKeepCurrent()).toBe(2);
      expect(editor.getSnapshot().items.map((t) => t.id)).toEqual(['q1']);
      expect(editor.undo()).toBe(true);
      expect(editor.getSnapshot().items.map((t) => t.id)).toEqual(['q1', 'q2', 'q3']);

      expect(editor.removeMany(['q2'])).toBe(1);
      expect(editor.getSnapshot().items.map((t) => t.id)).toEqual(['q1', 'q3']);
      expect(editor.undo()).toBe(true);
      expect(editor.getSnapshot().items.map((t) => t.id)).toEqual(['q1', 'q2', 'q3']);
    });
  });

  describe('3. Hybrid Local + Online Library, Folder Browser & Local Metadata Tag Editor', () => {
    it('coexists local and online tracks in one hybrid queue, groups folders, and persists tag edits', () => {
      const localA: HybridTrackItem = {
        ...makeTrack({
          id: 'local-1',
          title: 'track01_demo',
          artist: 'Audio Lokal',
          source: 'local',
          streamUrl: 'blob:local-1',
        }),
        origin: 'local',
        folderPath: 'Musik/Akustik',
      };
      const localB: HybridTrackItem = {
        ...makeTrack({
          id: 'local-2',
          title: 'live_set',
          artist: 'Audio Lokal',
          source: 'local',
          streamUrl: 'blob:local-2',
        }),
        origin: 'local',
        folderPath: 'Musik/Live',
      };
      const onlineA = makeTrack({ id: 'yt-1', title: 'Online Hit', source: 'youtube' });

      const hybridQueue = mergeHybridTracks([localA, onlineA], [localB, onlineA]);
      expect(hybridQueue.length).toBe(3);
      expect(isLocalHybridTrack(hybridQueue[0])).toBe(true);
      expect(isLocalHybridTrack(hybridQueue[1])).toBe(false);

      expect(
        extractFolderPathFromFile({
          name: 'song.mp3',
          webkitRelativePath: 'Koleksi/Indie/song.mp3',
        })
      ).toBe('Koleksi/Indie');

      const folders = groupLocalTracksByFolder([localA, localB]);
      expect(folders.map((f) => f.folderPath)).toEqual(['Musik/Akustik', 'Musik/Live']);
      expect(folders[0].trackCount).toBe(1);

      saveLocalTrackMetadataOverride('local-1', {
        title: 'Senja Akustik',
        artist: 'Bintang Timur',
        album: 'Unplugged 2026',
        genre: 'Akustik',
      });
      const patched = applyAllLocalMetadataOverrides([localA, localB]);
      expect(patched[0].title).toBe('Senja Akustik');
      expect(patched[0].artist).toBe('Bintang Timur');
      expect(patched[0].album).toBe('Unplugged 2026');
      expect(patched[0].genre).toBe('Akustik');
    });
  });

  describe('4. AutoEQ, Per-Device Output Profile, Parametric EQ, A/B Bypass & Safe 400% Booster', () => {
    it('classifies output device types and recommends curated AutoEQ presets', () => {
      expect(AUTO_EQ_HEADPHONE_PRESETS.length).toBeGreaterThanOrEqual(14);
      expect(classifyAudioOutputCategory('Speaker Perangkat')).toBe('speaker');
      expect(classifyAudioOutputCategory('USB DAC Wired Headphones')).toBe('wired');
      expect(classifyAudioOutputCategory('Sony WH-1000XM5 Bluetooth')).toBe('bluetooth');

      expect(recommendAutoEqForOutput('Sony WH-1000XM5 Bluetooth').id).toBe('sony-xm5');
      expect(recommendAutoEqForOutput('Moondrop Chu II Wired').id).toBe('moondrop-chu-2');
      expect(recommendAutoEqForOutput('Phone Speaker', 'speaker').id).toBe('phone-speaker-clarity');

      saveDeviceEqProfile('AirPods Pro 2', [1, 1, 0, 0, 1, 1, 2, 1, 0, 0], 120);
      expect(getDeviceEqProfile('AirPods Pro 2')?.boostPercent).toBe(120);
    });

    it('sanitizes Parametric EQ bands, initializes A/B Bypass, and keeps 400% booster free of hard clipping', () => {
      expect(DEFAULT_DSP_PRO_STATE.abBypassEnabled).toBe(false);
      expect(DEFAULT_DSP_PRO_STATE.parametricEnabled).toBe(false);
      expect(DEFAULT_PARAMETRIC_EQ_BANDS.length).toBe(5);

      const clamped = sanitizeParametricEqBand({
        id: 'peq-x',
        frequency: 99999,
        q: 25,
        gainDb: 18.4,
        type: 'peaking',
        enabled: true,
      });
      expect(clamped.frequency).toBe(20000);
      expect(clamped.q).toBe(10);
      expect(clamped.gainDb).toBe(12);

      const safe400 = computeSafeBoosterLimiterConfig(400);
      expect(safe400.threshold).toBeLessThanOrEqual(-6);
      expect(safe400.attack).toBeLessThanOrEqual(0.001);

      const mockLimiter = {
        threshold: { value: -3 },
        knee: { value: 0 },
        ratio: { value: 20 },
        attack: { value: 0.003 },
        release: { value: 0.1 },
        connect: () => ({}),
      };
      applyBoosterLimiterSafety(mockLimiter, 400);
      expect(mockLimiter.threshold.value).toBe(-6);

      const curve = createAntiClipSoftLimiterCurve(400, 256);
      const maxAbs = Math.max(...Array.from(curve, (v) => Math.abs(v)));
      expect(maxAbs).toBeLessThanOrEqual(0.95);
    });
  });

  describe('5. Frozen UI & App Identity Invariants', () => {
    it('preserves appId, STUDIO & AUDIO sidebar, X Siaga pill, and Beranda seasonal ornaments', () => {
      const capConfig = readFileSync(resolve(process.cwd(), 'capacitor.config.json'), 'utf8');
      const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
      const sidebarSrc = readFileSync(
        resolve(process.cwd(), 'src/components/FloatingTopBar.tsx'),
        'utf8'
      );
      const voiceOrbSrc = readFileSync(
        resolve(process.cwd(), 'src/features/v10/voiceBot/VoiceOrbOverlay.tsx'),
        'utf8'
      );

      expect(capConfig).toContain('id.my.ohternyatapedia.takt');
      expect(appSrc).toContain('<FloatingTopBar');
      expect(appSrc).toContain('<VoiceOrbOverlay');
      expect(appSrc).toContain('FestivalLiveBackdrop');
      expect(sidebarSrc).toContain('Studio & Audio');
      expect(sidebarSrc).toContain('Beranda');
      expect(voiceOrbSrc).toContain('Leo Siaga');
    });
  });
});
