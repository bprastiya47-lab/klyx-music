/**
 * Standalone leaf module for Beat-Sync Auto-Cut Planning (Feature 31).
 *
 * Intentionally has ZERO imports from `studioVideoEngine.ts` or `studioUltraHdEngine.ts`
 * so the Studio module graph remains a strict acyclic DAG (preventing Temporal Dead Zone
 * `Cannot access 'MOTION_LYRIC_STYLES' before initialization` crashes in production bundles).
 */

export interface BeatSyncAutoCutPlan {
  bpm: number;
  clipDurationSec: number;
  sceneCount: number;
  /** Monotonically increasing cut timestamps in seconds starting at 0. */
  cutTimesSec: number[];
  /** Beats per cut interval (e.g., 2 or 4 beats depending on tempo). */
  beatsPerCut: number;
  /** Source of cut detection ('audio-peaks' when PCM/envelope peaks provided, else 'bpm-grid'). */
  detectionSource: 'audio-peaks' | 'bpm-grid';
}

export type BeatIntensityLevel = 'subtle' | 'medium' | 'bold';

export interface SpectralFluxPeak {
  timeSec: number;
  strength: number;
}

const INTENSITY_THRESHOLD_MAP: Record<BeatIntensityLevel, number> = {
  subtle: 0.74,
  medium: 0.58,
  bold: 0.42,
};

/**
 * Lightweight spectral-flux / energy-derivative onset detector over mono PCM audio samples.
 * Detects percussive beat peaks cleanly without external FFT dependencies.
 */
export function detectSpectralFluxPeaks(
  pcmSamples: Float32Array,
  sampleRate: number,
  clipDurationSec: number,
  intensity: BeatIntensityLevel = 'medium'
): SpectralFluxPeak[] {
  if (!pcmSamples || pcmSamples.length < 1024 || sampleRate <= 0) return [];
  const hopSize = Math.max(256, Math.round(sampleRate * 0.025)); // 25ms frames
  const frameCount = Math.floor(pcmSamples.length / hopSize);
  if (frameCount < 4) return [];

  // Compute low/mid band energy flux per hop using first-order high-pass + low-pass split
  const energies = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    const start = f * hopSize;
    let sumSq = 0;
    let prev = 0;
    for (let i = 0; i < hopSize; i++) {
      const s = pcmSamples[start + i];
      const diff = s - prev;
      prev = s;
      // Weight punchy transient + low-end kick energy
      const weighted = s * 0.75 + diff * 0.5;
      sumSq += weighted * weighted;
    }
    energies[f] = Math.sqrt(sumSq / hopSize);
  }

  const flux = new Float32Array(frameCount);
  let maxFlux = 0.0001;
  for (let f = 1; f < frameCount; f++) {
    const delta = Math.max(0, energies[f] - energies[f - 1]);
    flux[f] = delta;
    if (delta > maxFlux) maxFlux = delta;
  }

  const threshold = INTENSITY_THRESHOLD_MAP[intensity] ?? 0.58;
  const minPeakSpacingFrames = Math.max(4, Math.round(0.24 / (hopSize / sampleRate)));
  const peaks: SpectralFluxPeak[] = [];
  let lastPeakFrame = -minPeakSpacingFrames;

  for (let f = 2; f < frameCount - 2; f++) {
    const norm = flux[f] / maxFlux;
    if (
      norm >= threshold &&
      flux[f] >= flux[f - 1] &&
      flux[f] >= flux[f + 1] &&
      f - lastPeakFrame >= minPeakSpacingFrames
    ) {
      const timeSec = (f * hopSize) / sampleRate;
      if (timeSec <= clipDurationSec) {
        peaks.push({
          timeSec: Number(timeSec.toFixed(3)),
          strength: Number(Math.min(1, norm).toFixed(3)),
        });
        lastPeakFrame = f;
      }
    }
  }

  return peaks;
}

/**
 * Generates automatic scene cut points locked to drum/sub-bass peaks (when PCM envelope peaks
 * are provided) or to a musical bar/half-bar BPM grid so Reels clips cut cleanly on every beat drop.
 */
export function buildBeatSyncAutoCutPlan(options: {
  bpm?: number;
  clipDurationSec: number;
  sceneCount: number;
  audioEnvelopePeaks?: ReadonlyArray<{ timeSec: number; strength: number }>;
  pcmSamples?: Float32Array;
  sampleRate?: number;
  intensity?: BeatIntensityLevel;
  minCutGapSec?: number;
}): BeatSyncAutoCutPlan {
  const safeBpm = Math.max(60, Math.min(190, Math.round(options.bpm || 120)));
  const clipDurationSec = Math.max(3, Math.min(60, options.clipDurationSec || 15));
  const sceneCount = Math.max(1, Math.floor(options.sceneCount || 1));
  const intensity: BeatIntensityLevel = options.intensity ?? 'medium';
  const beatDurSec = 60 / safeBpm;
  const beatsPerCut =
    intensity === 'bold' ? (safeBpm >= 145 ? 2 : 1) : intensity === 'subtle' ? 4 : safeBpm >= 132 ? 4 : 2;
  const minCutGapSec = Math.max(
    beatDurSec * (intensity === 'bold' ? 0.8 : 1),
    options.minCutGapSec ?? beatDurSec * (intensity === 'bold' ? 1.1 : intensity === 'subtle' ? 2.5 : 1.75)
  );

  if (sceneCount <= 1) {
    return {
      bpm: safeBpm,
      clipDurationSec,
      sceneCount: 1,
      cutTimesSec: [0],
      beatsPerCut,
      detectionSource: 'bpm-grid',
    };
  }

  const resolvedPeaks =
    options.audioEnvelopePeaks && options.audioEnvelopePeaks.length > 0
      ? options.audioEnvelopePeaks
      : options.pcmSamples && options.sampleRate
        ? detectSpectralFluxPeaks(options.pcmSamples, options.sampleRate, clipDurationSec, intensity)
        : [];

  const minStrength = INTENSITY_THRESHOLD_MAP[intensity];

  // Prefer real audio drum-onset peaks if supplied with sufficient energy
  const strongPeaks = resolvedPeaks
    .filter(
      (p) =>
        Number.isFinite(p.timeSec) &&
        p.timeSec > 0.35 &&
        p.timeSec < clipDurationSec - 0.35 &&
        p.strength >= minStrength
    )
    .sort((a, b) => a.timeSec - b.timeSec);

  if (strongPeaks.length >= 2) {
    const cutTimesSec: number[] = [0];
    let lastCut = 0;
    for (const peak of strongPeaks) {
      if (peak.timeSec - lastCut >= minCutGapSec) {
        cutTimesSec.push(Number(peak.timeSec.toFixed(3)));
        lastCut = peak.timeSec;
      }
    }
    if (cutTimesSec.length >= 2) {
      return {
        bpm: safeBpm,
        clipDurationSec,
        sceneCount,
        cutTimesSec,
        beatsPerCut,
        detectionSource: 'audio-peaks',
      };
    }
  }

  // Deterministic BPM grid fallback aligned to bar/half-bar accents
  const intervalSec = beatDurSec * beatsPerCut;
  const cutTimesSec: number[] = [0];
  let cursor = intervalSec;
  while (cursor < clipDurationSec - 0.35) {
    cutTimesSec.push(Number(cursor.toFixed(3)));
    cursor += intervalSec;
  }

  return {
    bpm: safeBpm,
    clipDurationSec,
    sceneCount,
    cutTimesSec,
    beatsPerCut,
    detectionSource: 'bpm-grid',
  };
}

/**
 * Resolves the active scene index and transition progress (0..1) at `elapsedSec`
 * using a precomputed Beat-Sync Auto-Cut plan.
 */
export function resolveBeatSyncSceneAtTime(
  plan: BeatSyncAutoCutPlan,
  elapsedSec: number,
  transitionWindowSec = 0.28
): {
  sceneIndex: number;
  prevSceneIndex: number;
  cutIndex: number;
  transitionProgress: number;
  isOnCutEdge: boolean;
} {
  const t = Math.max(0, elapsedSec);
  const cuts = plan.cutTimesSec.length > 0 ? plan.cutTimesSec : [0];
  let cutIndex = 0;
  for (let i = 0; i < cuts.length; i++) {
    if (cuts[i] <= t + 0.001) cutIndex = i;
    else break;
  }
  const sceneCount = Math.max(1, plan.sceneCount);
  const sceneIndex = cutIndex % sceneCount;
  const prevSceneIndex = cutIndex > 0 ? (cutIndex - 1) % sceneCount : sceneIndex;
  const timeSinceCut = Math.max(0, t - cuts[cutIndex]);
  const inTransition = cutIndex > 0 && timeSinceCut < transitionWindowSec;
  const transitionProgress = inTransition
    ? Math.max(0, Math.min(1, timeSinceCut / Math.max(0.05, transitionWindowSec)))
    : 1;

  return {
    sceneIndex,
    prevSceneIndex,
    cutIndex,
    transitionProgress,
    isOnCutEdge: inTransition,
  };
}
