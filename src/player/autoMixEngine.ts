import type { PlaylistMixTransitionConfig, PlaylistMixTransitionMode, Track } from '../types/music';
import { readSafeStorage, writeSafeStorage } from '../utils/safeStorage';

const AUTOMIX_STORAGE_KEY = 'refourx_automix_config_v1';

export interface AutoMixConfig {
  enabled: boolean;
  durationSec: number; // 2..12 seconds
  tempoMatchEnabled: boolean;
  energyMatchEnabled: boolean;
  maxTempoShiftPct: number; // 0..8 (percent, default 6%)
}

export const DEFAULT_AUTOMIX_CONFIG: AutoMixConfig = {
  enabled: false,
  durationSec: 5,
  tempoMatchEnabled: true,
  energyMatchEnabled: true,
  maxTempoShiftPct: 6,
};

export interface AdaptiveTransitionPlan {
  mode: PlaylistMixTransitionMode;
  durationSec: number;
  equalPower: boolean;
  sourceBpm: number;
  targetBpm: number;
  sourceEnergy: number; // 0..1
  targetEnergy: number; // 0..1
  energyDelta: number; // 0..1
  tempoBridgeRate: number; // subtle playbackRate bridge e.g. 0.94..1.06
  reason: string;
}

export interface SilenceSkipConfig {
  thresholdRms: number;
  minSilenceDurationSec: number;
  leadingWindowSec: number;
  trailingWindowSec: number;
  stepSec: number;
}

export const DEFAULT_SILENCE_SKIP_CONFIG: SilenceSkipConfig = {
  thresholdRms: 0.0045,
  minSilenceDurationSec: 1.5,
  leadingWindowSec: 25,
  trailingWindowSec: 18,
  stepSec: 1.5,
};

export function clampAutoMixDurationSec(seconds: number): number {
  if (!Number.isFinite(seconds)) return DEFAULT_AUTOMIX_CONFIG.durationSec;
  return Math.max(0, Math.min(12, Math.round(seconds)));
}

export function clampPlaylistMixConfig(
  config: Partial<PlaylistMixTransitionConfig> | undefined
): PlaylistMixTransitionConfig {
  const mode: PlaylistMixTransitionMode =
    config?.mode === 'fade' || config?.mode === 'instant-cut' || config?.mode === 'crossfade'
      ? config.mode
      : 'crossfade';
  const durationSec =
    mode === 'instant-cut'
      ? 0
      : Math.max(1, Math.min(12, Math.round(config?.durationSec ?? 4)));
  return {
    mode,
    durationSec,
    autoMixTempoMatch: config?.autoMixTempoMatch !== false,
  };
}

export function loadAutoMixConfig(): AutoMixConfig {
  try {
    const raw = readSafeStorage(AUTOMIX_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUTOMIX_CONFIG };
    const parsed = JSON.parse(raw) as Partial<AutoMixConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      durationSec: Math.max(2, Math.min(12, Math.round(parsed.durationSec ?? DEFAULT_AUTOMIX_CONFIG.durationSec))),
      tempoMatchEnabled: parsed.tempoMatchEnabled !== false,
      energyMatchEnabled: parsed.energyMatchEnabled !== false,
      maxTempoShiftPct: Math.max(
        0,
        Math.min(8, Math.round(parsed.maxTempoShiftPct ?? DEFAULT_AUTOMIX_CONFIG.maxTempoShiftPct))
      ),
    };
  } catch {
    return { ...DEFAULT_AUTOMIX_CONFIG };
  }
}

export function saveAutoMixConfig(config: AutoMixConfig): AutoMixConfig {
  const normalized: AutoMixConfig = {
    enabled: Boolean(config.enabled),
    durationSec: Math.max(2, Math.min(12, Math.round(config.durationSec))),
    tempoMatchEnabled: Boolean(config.tempoMatchEnabled),
    energyMatchEnabled: Boolean(config.energyMatchEnabled),
    maxTempoShiftPct: Math.max(0, Math.min(8, Math.round(config.maxTempoShiftPct))),
  };
  writeSafeStorage(AUTOMIX_STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}

/**
 * Pure equal-power crossfade law: out(p) = cos(p * pi/2), in(p) = sin(p * pi/2).
 * Maintains constant acoustic power (out^2 + in^2 = 1) throughout the transition.
 */
export function computeEqualPowerCrossfadeGains(progress01: number): {
  fadeOutGain: number;
  fadeInGain: number;
  combinedPower: number;
} {
  const p = Math.max(0, Math.min(1, Number.isFinite(progress01) ? progress01 : 0));
  const angle = p * (Math.PI / 2);
  const fadeOutGain = Math.cos(angle);
  const fadeInGain = Math.sin(angle);
  return {
    fadeOutGain: Number(fadeOutGain.toFixed(4)),
    fadeInGain: Number(fadeInGain.toFixed(4)),
    combinedPower: Number((fadeOutGain * fadeOutGain + fadeInGain * fadeInGain).toFixed(4)),
  };
}

/**
 * Estimates track BPM from explicit metadata or genre/title heuristics.
 */
export function estimateTrackBpm(track: Pick<Track, 'bpm' | 'genre' | 'title'> | null | undefined): number {
  if (!track) return 110;
  if (typeof track.bpm === 'number' && Number.isFinite(track.bpm) && track.bpm >= 50 && track.bpm <= 210) {
    return Math.round(track.bpm);
  }
  const haystack = `${track.genre || ''} ${track.title || ''}`.toLowerCase();
  if (/drum\s*&?\s*bass|dnb|hardstyle|nightcore/.test(haystack)) return 160;
  if (/edm|house|techno|trance|club|electronic|remix|disco|dance|jedag/.test(haystack)) return 126;
  if (/rock|punk|metal|ska/.test(haystack)) return 132;
  if (/pop|k-?pop|j-?pop|funk|upbeat/.test(haystack)) return 116;
  if (/hip\s*-?hop|rap|r&b|rnb|trap|soul/.test(haystack)) return 94;
  if (/lofi|lo-fi|ambient|slowed|ballad|acoustic|akustik|jazz|chill|sleep|piano|klasik/.test(haystack)) {
    return 78;
  }
  return 108;
}

/**
 * Estimates normalized track energy (0.15..0.95) for adaptive AutoMix transitions.
 */
export function estimateTrackEnergy(track: Pick<Track, 'bpm' | 'genre' | 'title'> | null | undefined): number {
  if (!track) return 0.55;
  const bpm = estimateTrackBpm(track);
  const haystack = `${track.genre || ''} ${track.title || ''}`.toLowerCase();
  let energy = 0.52;
  if (bpm >= 135) energy = 0.88;
  else if (bpm >= 120) energy = 0.78;
  else if (bpm >= 105) energy = 0.64;
  else if (bpm >= 88) energy = 0.48;
  else energy = 0.32;

  if (/ambient|slowed|sleep|acoustic|akustik|ballad|lullaby|piano|chill/.test(haystack)) {
    energy -= 0.14;
  }
  if (/club|remix|bass|party|live|rock|metal|electronic|house|edm/.test(haystack)) {
    energy += 0.12;
  }
  return Number(Math.max(0.15, Math.min(0.95, energy)).toFixed(2));
}

/**
 * Computes an adaptive transition plan honoring per-playlist custom mix rules first,
 * then global AutoMix equal-power + tempo/energy matching, then fallback crossfade.
 */
export function computeAdaptiveTransitionPlan(
  currentTrack: Track | null | undefined,
  nextTrack: Track | null | undefined,
  autoMix: AutoMixConfig,
  playlistTransition?: PlaylistMixTransitionConfig | null,
  fallbackCrossfadeSec = 0
): AdaptiveTransitionPlan {
  const sourceBpm = estimateTrackBpm(currentTrack);
  const targetBpm = estimateTrackBpm(nextTrack);
  const sourceEnergy = estimateTrackEnergy(currentTrack);
  const targetEnergy = estimateTrackEnergy(nextTrack);
  const energyDelta = Number(Math.abs(sourceEnergy - targetEnergy).toFixed(2));

  // Compute subtle tempo bridge rate (clamped within ±maxTempoShiftPct, handling half/double time)
  const computeTempoBridge = (allowTempoMatch: boolean): number => {
    if (!allowTempoMatch || !currentTrack || !nextTrack || autoMix.maxTempoShiftPct <= 0) return 1;
    let effectiveTarget = targetBpm;
    if (effectiveTarget > sourceBpm * 1.5) effectiveTarget = effectiveTarget / 2;
    else if (effectiveTarget < sourceBpm * 0.65) effectiveTarget = effectiveTarget * 2;
    const rawRatio = effectiveTarget / Math.max(50, sourceBpm);
    const maxShift = Math.max(0, Math.min(0.08, autoMix.maxTempoShiftPct / 100));
    const clamped = Math.max(1 - maxShift, Math.min(1 + maxShift, rawRatio));
    return Number(clamped.toFixed(3));
  };

  // 1. Custom Playlist Mix Transition takes precedence when playing inside a playlist with mix config
  if (playlistTransition) {
    const normalized = clampPlaylistMixConfig(playlistTransition);
    if (normalized.mode === 'instant-cut') {
      return {
        mode: 'instant-cut',
        durationSec: 0,
        equalPower: false,
        sourceBpm,
        targetBpm,
        sourceEnergy,
        targetEnergy,
        energyDelta,
        tempoBridgeRate: 1,
        reason: 'Transisi playlist: Potong Instan (0 dtk)',
      };
    }
    if (normalized.mode === 'fade') {
      return {
        mode: 'fade',
        durationSec: normalized.durationSec,
        equalPower: false,
        sourceBpm,
        targetBpm,
        sourceEnergy,
        targetEnergy,
        energyDelta,
        tempoBridgeRate: 1,
        reason: `Transisi playlist: Fade-In/Out ${normalized.durationSec} dtk`,
      };
    }
    return {
      mode: 'crossfade',
      durationSec: normalized.durationSec,
      equalPower: true,
      sourceBpm,
      targetBpm,
      sourceEnergy,
      targetEnergy,
      energyDelta,
      tempoBridgeRate: computeTempoBridge(Boolean(normalized.autoMixTempoMatch)),
      reason: `Transisi playlist: Crossfade ${normalized.durationSec} dtk`,
    };
  }

  // 2. Global AutoMix enabled: adapt duration by energy/BPM similarity
  if (autoMix.enabled) {
    let adaptiveDuration = Math.max(2, Math.min(12, autoMix.durationSec));
    if (autoMix.energyMatchEnabled) {
      if (energyDelta <= 0.15) {
        // Similar energy: allow full smooth equal-power overlap
        adaptiveDuration = Math.min(12, adaptiveDuration + 1);
      } else if (energyDelta >= 0.4) {
        // Big energy shift (e.g. ambient -> EDM): tighten crossfade to avoid clashing transients
        adaptiveDuration = Math.max(2, Math.round(adaptiveDuration * 0.6));
      }
    }
    const tempoBridgeRate = computeTempoBridge(autoMix.tempoMatchEnabled);
    return {
      mode: 'crossfade',
      durationSec: adaptiveDuration,
      equalPower: true,
      sourceBpm,
      targetBpm,
      sourceEnergy,
      targetEnergy,
      energyDelta,
      tempoBridgeRate,
      reason: `AutoMix equal-power ${adaptiveDuration} dtk (${sourceBpm}→${targetBpm} BPM)`,
    };
  }

  // 3. Legacy Smart Crossfade slider fallback
  const safeFallback = clampAutoMixDurationSec(fallbackCrossfadeSec);
  return {
    mode: safeFallback > 0 ? 'crossfade' : 'instant-cut',
    durationSec: safeFallback,
    equalPower: safeFallback > 0,
    sourceBpm,
    targetBpm,
    sourceEnergy,
    targetEnergy,
    energyDelta,
    tempoBridgeRate: 1,
    reason: safeFallback > 0 ? `Smart Crossfade ${safeFallback} dtk` : 'Transisi langsung',
  };
}

/**
 * Computes playback volume envelope according to the active AdaptiveTransitionPlan.
 */
export function computeTransitionEnvelopeVolume(
  currentTimeSec: number,
  durationSec: number,
  plan: AdaptiveTransitionPlan,
  baseVolume: number
): number {
  const safeBase = Math.max(0, Math.min(1, baseVolume));
  if (plan.mode === 'instant-cut' || plan.durationSec <= 0 || durationSec <= plan.durationSec * 2 + 2) {
    return safeBase;
  }

  const fadeInWindow = Math.min(3.5, plan.durationSec);
  const remaining = durationSec - currentTimeSec;

  if (currentTimeSec >= 0 && currentTimeSec < fadeInWindow) {
    const progress = currentTimeSec / fadeInWindow;
    const gain = plan.equalPower
      ? computeEqualPowerCrossfadeGains(progress).fadeInGain
      : progress;
    return Number((safeBase * Math.max(0.12, gain)).toFixed(4));
  }

  if (remaining >= 0 && remaining <= plan.durationSec) {
    const progress = 1 - remaining / plan.durationSec;
    const gain = plan.equalPower
      ? computeEqualPowerCrossfadeGains(progress).fadeOutGain
      : 1 - progress;
    return Number((safeBase * Math.max(0.04, gain)).toFixed(4));
  }

  return safeBase;
}

/**
 * Computes RMS amplitude from either normalized Float32Array (-1..1) or Uint8Array (0..255) PCM data.
 */
export function computePcmRms(samples: Float32Array | Uint8Array): number {
  if (!samples || samples.length === 0) return 0;
  let sumSq = 0;
  if (samples instanceof Float32Array) {
    for (let i = 0; i < samples.length; i++) {
      const v = samples[i];
      sumSq += v * v;
    }
  } else {
    for (let i = 0; i < samples.length; i++) {
      const v = (samples[i] - 128) / 128;
      sumSq += v * v;
    }
  }
  return Number(Math.sqrt(sumSq / samples.length).toFixed(6));
}

export function shouldSkipLeadingSilence(
  currentTimeSec: number,
  durationSec: number,
  rms: number,
  config: SilenceSkipConfig = DEFAULT_SILENCE_SKIP_CONFIG
): boolean {
  if (!Number.isFinite(durationSec) || durationSec < 20) return false;
  return (
    currentTimeSec >= 1.2 &&
    currentTimeSec < config.leadingWindowSec &&
    rms < config.thresholdRms
  );
}

export function shouldSkipTrailingSilence(
  currentTimeSec: number,
  durationSec: number,
  rms: number,
  consecutiveSilentSec: number,
  config: SilenceSkipConfig = DEFAULT_SILENCE_SKIP_CONFIG
): boolean {
  if (!Number.isFinite(durationSec) || durationSec < 30) return false;
  const remaining = durationSec - currentTimeSec;
  return (
    remaining > 1.0 &&
    remaining <= config.trailingWindowSec &&
    rms < config.thresholdRms &&
    consecutiveSilentSec >= config.minSilenceDurationSec
  );
}

/**
 * Analyzes a decoded mono PCM buffer to find exact leading and trailing silence durations (seconds).
 */
export function detectLeadingTrailingSilenceBounds(
  samples: Float32Array,
  sampleRate: number,
  thresholdRms = DEFAULT_SILENCE_SKIP_CONFIG.thresholdRms
): { leadingSilenceSec: number; trailingSilenceSec: number; contentStartSec: number; contentEndSec: number } {
  const safeSr = Math.max(8000, Math.floor(sampleRate || 48000));
  if (!samples || samples.length === 0) {
    return { leadingSilenceSec: 0, trailingSilenceSec: 0, contentStartSec: 0, contentEndSec: 0 };
  }
  const frameSize = Math.max(128, Math.floor(safeSr * 0.05)); // 50ms windows
  const totalSec = samples.length / safeSr;
  let firstActiveFrame = -1;
  let lastActiveFrame = -1;
  const totalFrames = Math.ceil(samples.length / frameSize);

  for (let f = 0; f < totalFrames; f++) {
    const start = f * frameSize;
    const end = Math.min(samples.length, start + frameSize);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      sumSq += samples[i] * samples[i];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    if (rms >= thresholdRms) {
      if (firstActiveFrame === -1) firstActiveFrame = f;
      lastActiveFrame = f;
    }
  }

  if (firstActiveFrame === -1) {
    return {
      leadingSilenceSec: Number(totalSec.toFixed(2)),
      trailingSilenceSec: 0,
      contentStartSec: Number(totalSec.toFixed(2)),
      contentEndSec: Number(totalSec.toFixed(2)),
    };
  }

  const contentStartSec = (firstActiveFrame * frameSize) / safeSr;
  const contentEndSec = Math.min(totalSec, ((lastActiveFrame + 1) * frameSize) / safeSr);
  return {
    leadingSilenceSec: Number(contentStartSec.toFixed(2)),
    trailingSilenceSec: Number(Math.max(0, totalSec - contentEndSec).toFixed(2)),
    contentStartSec: Number(contentStartSec.toFixed(2)),
    contentEndSec: Number(contentEndSec.toFixed(2)),
  };
}
