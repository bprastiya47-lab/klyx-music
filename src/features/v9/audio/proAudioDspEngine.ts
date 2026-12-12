import { AUTO_EQ_HEADPHONE_PRESETS } from '../../../player/dspPro';

/**
 * KLYX v9 Audio — Pro Audio DSP Engine (Features 11, 12, 13, 14, 15, 17):
 * - Feature 11: K-Weighted LUFS Loudness Estimator & Smooth -14 LUFS Normalizer
 * - Feature 12: Per-Device Bluetooth Auto-EQ + Bass Boost Matcher & Profile Store
 * - Feature 13: Real-Time Karaoke Vocal Remover (Mid-Side Phase Cancellation + Bass Preservation <140Hz)
 * - Feature 14: S-Curve Equal-Power Crossfade & Gapless Next-Track Pre-Buffer
 * - Feature 15: Adaptive Night Comfort (>22:00 High-Frequency Softening + Screen Warmth)
 * - Feature 17: 10-Band Spatial Acoustic Room Simulator (Studio, Concert Hall, Car Cabin)
 */

export type AcousticRoomPreset = 'studio' | 'hall' | 'car-cabin' | 'room';

export const ACOUSTIC_ROOM_OPTIONS: ReadonlyArray<{
  id: AcousticRoomPreset;
  label: string;
  subtitle: string;
}> = [
  { id: 'studio', label: 'Studio', subtitle: 'Akustik ruang rekaman kedap & presisi' },
  { id: 'hall', label: 'Concert Hall', subtitle: 'Gema panggung orkestra luas & megah' },
  { id: 'car-cabin', label: 'Car Cabin', subtitle: 'Pantulan kabin mobil rapat & bass hangat' },
];

// ============================================================================
// FEATURE 11: SMART LOUDNESS NORMALIZATION (LUFS)
// ============================================================================

/**
 * Estimates perceptual integrated loudness in LUFS from time-domain PCM samples.
 * Approximates ITU-R BS.1770 K-weighting (high-pass + high-shelf presence emphasis).
 */
export function estimateBufferLufs(samples: Float32Array): number {
  if (!samples || samples.length === 0) return -14;
  let sumWeightedSq = 0;
  let prev = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    // First-difference high-frequency shelf boost (~+3.5 dB above 1.5kHz) + DC rejection
    const hf = x - prev;
    prev = x;
    const kWeighted = x * 0.88 + hf * 0.42;
    sumWeightedSq += kWeighted * kWeighted;
  }
  const meanSq = sumWeightedSq / samples.length;
  if (meanSq <= 1e-9) return -60;
  const lufs = -0.691 + 10 * Math.log10(meanSq);
  return Number(Math.max(-60, Math.min(0, lufs)).toFixed(2));
}

export const TARGET_LOUDNESS_LUFS = -14;

/**
 * Computes linear gain multiplier to normalize track loudness toward `targetLufs` (default -14 LUFS)
 * with smooth slew-rate limiting so gain never pumps audibly.
 */
export function computeAdaptiveLufsGain(
  measuredLufs: number,
  targetLufs = TARGET_LOUDNESS_LUFS,
  previousLinearGain = 1
): { targetGain: number; smoothedGain: number; deltaDb: number } {
  if (!Number.isFinite(measuredLufs) || measuredLufs <= -48) {
    return { targetGain: 1, smoothedGain: previousLinearGain, deltaDb: 0 };
  }
  const clampedDeltaDb = Math.max(-10, Math.min(6, targetLufs - measuredLufs));
  const targetGain = Number(Math.pow(10, clampedDeltaDb / 20).toFixed(4));
  const smoothedGain = Number((previousLinearGain * 0.82 + targetGain * 0.18).toFixed(4));
  return {
    targetGain,
    smoothedGain,
    deltaDb: Number(clampedDeltaDb.toFixed(2)),
  };
}

/**
 * Computes consistent LUFS loudness normalization gain with headroom ceiling so switching
 * between quiet acoustic/local files and loud mastered streams never startles the listener.
 */
export function computeTrackLufsNormalizationGain(
  measuredLufs: number,
  options?: { targetLufs?: number; maxBoostDb?: number; maxCutDb?: number }
): { gainLinear: number; adjustmentDb: number; targetLufs: number } {
  const targetLufs = options?.targetLufs ?? TARGET_LOUDNESS_LUFS;
  const maxBoostDb = options?.maxBoostDb ?? 6;
  const maxCutDb = options?.maxCutDb ?? 12;
  if (!Number.isFinite(measuredLufs) || measuredLufs <= -50) {
    return { gainLinear: 1, adjustmentDb: 0, targetLufs };
  }
  const rawDelta = targetLufs - measuredLufs;
  const adjustmentDb = Math.max(-Math.abs(maxCutDb), Math.min(Math.abs(maxBoostDb), rawDelta));
  const gainLinear = Number(Math.pow(10, adjustmentDb / 20).toFixed(4));
  return {
    gainLinear,
    adjustmentDb: Number(adjustmentDb.toFixed(2)),
    targetLufs,
  };
}

/**
 * Stateful rolling integrated LUFS normalizer per track for smooth source-to-source leveling.
 */
export class TrackLoudnessNormalizer {
  private trackId = '';
  private samplesCount = 0;
  private runningLufs = TARGET_LOUDNESS_LUFS;
  private currentGain = 1;

  reset(trackId: string): void {
    this.trackId = trackId;
    this.samplesCount = 0;
    this.runningLufs = TARGET_LOUDNESS_LUFS;
    this.currentGain = 1;
  }

  ingestBuffer(
    trackId: string,
    samples: Float32Array,
    targetLufs = TARGET_LOUDNESS_LUFS
  ): { measuredLufs: number; integratedLufs: number; gainLinear: number; deltaDb: number } {
    if (trackId !== this.trackId) {
      this.reset(trackId);
    }
    const measuredLufs = estimateBufferLufs(samples);
    if (measuredLufs > -48) {
      this.samplesCount += 1;
      const weight = this.samplesCount === 1 ? 1 : Math.max(0.12, 1 / this.samplesCount);
      this.runningLufs = Number(
        (this.runningLufs * (1 - weight) + measuredLufs * weight).toFixed(2)
      );
      const step = computeAdaptiveLufsGain(this.runningLufs, targetLufs, this.currentGain);
      this.currentGain = step.smoothedGain;
      return {
        measuredLufs,
        integratedLufs: this.runningLufs,
        gainLinear: this.currentGain,
        deltaDb: step.deltaDb,
      };
    }
    return {
      measuredLufs,
      integratedLufs: this.runningLufs,
      gainLinear: this.currentGain,
      deltaDb: 0,
    };
  }

  getState(): { trackId: string; integratedLufs: number; gainLinear: number } {
    return {
      trackId: this.trackId,
      integratedLufs: this.runningLufs,
      gainLinear: this.currentGain,
    };
  }
}


// ============================================================================
// FEATURE 12 & 17: BLUETOOTH AUTO-EQ + ACOUSTIC ROOM IMPULSE GENERATOR
// ============================================================================

export interface BluetoothAutoEqSuggestion {
  matchedPresetId: string;
  label: string;
  gains10: number[];
  recommendedBassBoostDb: number;
  recommendedRoom: AcousticRoomPreset;
}

export function matchAutoEqForBluetoothDevice(deviceLabel: string): BluetoothAutoEqSuggestion | null {
  const lower = (deviceLabel || '').toLowerCase();
  if (!lower || lower === 'speaker perangkat' || lower === 'default output') return null;

  const findGains = (id: string) =>
    [...(AUTO_EQ_HEADPHONE_PRESETS.find((p) => p.id === id)?.gains ?? [0, 0, 0, 0, 0, 0, 0, 0, 0, 0])];

  if (/sony|xm4|xm5|wf-1000|wh-1000/.test(lower)) {
    return {
      matchedPresetId: 'sony-xm5',
      label: 'Sony Auto-EQ',
      gains10: findGains('sony-xm5'),
      recommendedBassBoostDb: 1.5,
      recommendedRoom: 'studio',
    };
  }
  if (/airpods|beats|earpods/.test(lower)) {
    return {
      matchedPresetId: 'airpods-pro-2',
      label: 'AirPods Auto-EQ',
      gains10: findGains('airpods-pro-2'),
      recommendedBassBoostDb: 2,
      recommendedRoom: 'studio',
    };
  }
  if (/car|mobil|headunit|android auto|carplay|pioneer|kenwood/.test(lower)) {
    return {
      matchedPresetId: 'jbl-bass',
      label: 'Car Cabin Auto-EQ',
      gains10: [3.5, 2.5, 1.0, -1.0, -0.5, 0.5, 1.5, 2.0, 1.5, 1.0],
      recommendedBassBoostDb: 3.5,
      recommendedRoom: 'car-cabin',
    };
  }
  if (/jbl|anker|soundcore|marshall|partybox|flip|charge/.test(lower)) {
    return {
      matchedPresetId: 'jbl-bass',
      label: 'JBL / Speaker Bass',
      gains10: findGains('jbl-bass'),
      recommendedBassBoostDb: 3,
      recommendedRoom: 'hall',
    };
  }
  if (/moondrop|chu|aria|blessing/.test(lower)) {
    return {
      matchedPresetId: 'moondrop-chu-2',
      label: 'Moondrop IEM Auto-EQ',
      gains10: findGains('moondrop-chu-2'),
      recommendedBassBoostDb: 1,
      recommendedRoom: 'studio',
    };
  }
  if (/kz|cca|trn/.test(lower)) {
    return {
      matchedPresetId: 'kz-zsn-pro',
      label: 'KZ IEM Auto-EQ',
      gains10: findGains('kz-zsn-pro'),
      recommendedBassBoostDb: 0,
      recommendedRoom: 'studio',
    };
  }
  if (/sennheiser|hd600|hd650|momentum/.test(lower)) {
    return {
      matchedPresetId: 'sennheiser-hd600',
      label: 'Sennheiser Reference',
      gains10: findGains('sennheiser-hd600'),
      recommendedBassBoostDb: 2,
      recommendedRoom: 'hall',
    };
  }
  return null;
}

/**
 * Generates deterministic stereo acoustic room Impulse Response samples for:
 * - `studio`: tight nearfield control room (0.65s, crisp early damping)
 * - `hall`: wide symphonic concert hall (2.6s, spacious stereo decorrelation + pre-delay)
 * - `car-cabin`: automotive cabin acoustics (0.42s, strong 4ms/9ms/15ms early reflections + warm low-mid body)
 * - `room`: legacy warm living room (1.25s)
 */
export function generateAcousticRoomImpulse(
  sampleRate: number,
  room: AcousticRoomPreset
): { left: Float32Array; right: Float32Array; length: number } {
  const safeSr = Math.max(8000, Math.floor(sampleRate || 48000));
  const cfg =
    room === 'hall'
      ? { durationSec: 2.6, decay: 2.35, preDelayMs: 22, damping: 0.25, seed: 1337 }
      : room === 'car-cabin'
        ? { durationSec: 0.44, decay: 5.2, preDelayMs: 4, damping: 0.62, seed: 9091 }
        : room === 'room'
          ? { durationSec: 1.3, decay: 3.2, preDelayMs: 10, damping: 0.38, seed: 4242 }
          : { durationSec: 0.68, decay: 4.4, preDelayMs: 7, damping: 0.45, seed: 7777 };

  const length = Math.max(1024, Math.floor(safeSr * cfg.durationSec));
  const preDelaySamples = Math.min(length - 1, Math.floor((cfg.preDelayMs / 1000) * safeSr));
  const left = new Float32Array(length);
  const right = new Float32Array(length);

  let seedL = cfg.seed;
  let seedR = cfg.seed + 9973;
  const nextRand = (s: number) => (Math.imul(1664525, s) + 1013904223) >>> 0;

  let lpL = 0;
  let lpR = 0;
  const alpha = 1 - cfg.damping;

  for (let i = preDelaySamples; i < length; i++) {
    const t = (i - preDelaySamples) / Math.max(1, length - preDelaySamples);
    const env = Math.pow(1 - t, cfg.decay);
    seedL = nextRand(seedL);
    seedR = nextRand(seedR);
    const rawL = (seedL / 0xffffffff) * 2 - 1;
    const rawR = (seedR / 0xffffffff) * 2 - 1;
    lpL = lpL * cfg.damping + rawL * alpha;
    lpR = lpR * cfg.damping + rawR * alpha;
    left[i] = lpL * env;
    right[i] = lpR * env;
  }

  // Car Cabin signature discrete early glass/dashboard reflections (4ms, 9ms, 15ms)
  if (room === 'car-cabin') {
    const taps: ReadonlyArray<[number, number, number]> = [
      [0.004, 0.52, 0.46],
      [0.009, -0.34, 0.38],
      [0.015, 0.24, -0.26],
    ];
    for (const [sec, gainL, gainR] of taps) {
      const idx = Math.floor(sec * safeSr);
      if (idx < length) {
        left[idx] += gainL;
        right[idx] += gainR;
      }
    }
  }

  return { left, right, length };
}

// ============================================================================
// FEATURE 13: REAL-TIME VOCAL REMOVER (KARAOKE MID-SIDE + BASS PRESERVATION)
// ============================================================================

export interface KaraokeMatrixParams {
  crossCancelGain: number; // negative cross-feed gain (-0.98..0) applied to opposite stereo channel
  centerNotchDb: number; // vocal formant dip around 1.1 kHz
  lowBassMakeUpDb: number; // < 140 Hz mono bass recovery so kick & bass stay full
  makeupGain: number;
}

export function computeKaraokeVocalRemoverParams(vocalDuckingPercent: number): KaraokeMatrixParams {
  const norm = Math.max(0, Math.min(100, vocalDuckingPercent)) / 100;
  return {
    crossCancelGain: Number((-norm * 0.94).toFixed(4)),
    centerNotchDb: Number((-norm * 8.5).toFixed(2)),
    lowBassMakeUpDb: Number((norm * 4.5).toFixed(2)),
    makeupGain: Number((1 + norm * 0.24).toFixed(3)),
  };
}

// ============================================================================
// SING MODE (SMOOTH VOCAL REDUCER SLIDER) & ENHANCE DIALOGUE (PODCAST CLARITY)
// ============================================================================

export interface SingModeDspParams extends KaraokeMatrixParams {
  /** Normalized sing-mode level 0 (original vocals) .. 1 (maximum vocal suppression) */
  level: number;
  /** Center-channel vocal formant band-stop frequency in Hz */
  vocalBandStopHz: number;
  /** Q factor for vocal band-stop filter */
  vocalBandStopQ: number;
  /** Dry/wet mix ratio for smooth glitch-free slider sweeps */
  wetMix: number;
}

/**
 * Computes smooth Sing Mode vocal reduction parameters from a 0..1 slider (or 0..100%).
 * Uses mid-side phase cancellation + centered vocal band-stop (1.15 kHz) while preserving < 140 Hz bass.
 */
export function computeSingModeVocalReducerParams(rawLevel: number): SingModeDspParams {
  const normalized = rawLevel > 1 ? Math.max(0, Math.min(100, rawLevel)) / 100 : Math.max(0, Math.min(1, rawLevel));
  // Smooth ease-in-out curve so low slider positions gently lower lead vocals for sing-along
  const curved = normalized * normalized * (3 - 2 * normalized);
  const karaoke = computeKaraokeVocalRemoverParams(curved * 100);
  return {
    ...karaoke,
    level: Number(normalized.toFixed(3)),
    vocalBandStopHz: 1150,
    vocalBandStopQ: Number((0.9 + curved * 0.65).toFixed(2)),
    wetMix: Number(curved.toFixed(3)),
  };
}

export interface EnhanceDialogueParams {
  enabled: boolean;
  highPassHz: number;
  mudCutHz: number;
  mudCutDb: number;
  presenceHz: number;
  presenceBoostDb: number;
  compressorThresholdDb: number;
  compressorRatio: number;
  gains10: number[];
}

export const ENHANCE_DIALOGUE_EQ_10_GAINS: readonly number[] = [
  -4.0, -3.0, -2.0, -1.5, 1.0, 2.5, 4.0, 3.5, 1.5, -1.0,
];

/**
 * Returns WebAudio filter & dynamics settings for Enhance Dialogue (Podcast / Audiobook Voice Clarity).
 */
export function computeEnhanceDialogueParams(enabled: boolean): EnhanceDialogueParams {
  if (!enabled) {
    return {
      enabled: false,
      highPassHz: 20,
      mudCutHz: 240,
      mudCutDb: 0,
      presenceHz: 2800,
      presenceBoostDb: 0,
      compressorThresholdDb: -12,
      compressorRatio: 1,
      gains10: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    };
  }
  return {
    enabled: true,
    highPassHz: 85,
    mudCutHz: 240,
    mudCutDb: -2.5,
    presenceHz: 2800,
    presenceBoostDb: 4.2,
    compressorThresholdDb: -22,
    compressorRatio: 3.2,
    gains10: [...ENHANCE_DIALOGUE_EQ_10_GAINS],
  };
}

// ============================================================================
// FEATURE 14: S-CURVE CROSSFADE & GAPLESS PLAYBACK PRE-WARM
// ============================================================================

/**
 * Smooth S-curve (`smoothstep` blended with equal-power sine/cosine) crossfade pair.
 * Prevents the mid-transition loudness dip of linear fades.
 */
export function computeSCurveCrossfadePair(progress01: number): {
  fadeOutGain: number;
  fadeInGain: number;
} {
  const t = Math.max(0, Math.min(1, progress01));
  // Hermite S-curve
  const s = t * t * (3 - 2 * t);
  // Equal-power law over S-curve mapped angle
  const angle = s * (Math.PI / 2);
  return {
    fadeOutGain: Number(Math.cos(angle).toFixed(4)),
    fadeInGain: Number(Math.sin(angle).toFixed(4)),
  };
}

/**
 * Computes single-element S-curve crossfade envelope value for HTMLAudioElement transitions.
 */
export function computeSCurveEnvelopeVolume(
  currentTimeSec: number,
  durationSec: number,
  crossfadeSec: number,
  baseVolume: number
): number {
  const safeBase = Math.max(0, Math.min(1, baseVolume));
  if (crossfadeSec <= 0 || durationSec <= crossfadeSec * 2 + 2) return safeBase;

  const fadeInWindow = Math.min(3, crossfadeSec);
  const remaining = durationSec - currentTimeSec;

  if (currentTimeSec >= 0 && currentTimeSec < fadeInWindow) {
    const { fadeInGain } = computeSCurveCrossfadePair(currentTimeSec / fadeInWindow);
    return Number((safeBase * Math.max(0.15, fadeInGain)).toFixed(4));
  }
  if (remaining >= 0 && remaining <= crossfadeSec) {
    const { fadeOutGain } = computeSCurveCrossfadePair(1 - remaining / crossfadeSec);
    return Number((safeBase * Math.max(0.06, fadeOutGain)).toFixed(4));
  }
  return safeBase;
}

export function shouldPrewarmGaplessNextTrack(
  currentTimeSec: number,
  durationSec: number,
  leadWindowSec = 14
): boolean {
  if (!Number.isFinite(durationSec) || durationSec <= 15) return false;
  const remaining = durationSec - currentTimeSec;
  return remaining > 0.2 && remaining <= leadWindowSec;
}
