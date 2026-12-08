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

/**
 * Generates automatic scene cut points locked to drum/sub-bass peaks (when PCM envelope peaks
 * are provided) or to a musical bar/half-bar BPM grid so Reels clips cut cleanly on every beat drop.
 */
export function buildBeatSyncAutoCutPlan(options: {
  bpm?: number;
  clipDurationSec: number;
  sceneCount: number;
  audioEnvelopePeaks?: ReadonlyArray<{ timeSec: number; strength: number }>;
  minCutGapSec?: number;
}): BeatSyncAutoCutPlan {
  const safeBpm = Math.max(60, Math.min(190, Math.round(options.bpm || 120)));
  const clipDurationSec = Math.max(3, Math.min(60, options.clipDurationSec || 15));
  const sceneCount = Math.max(1, Math.floor(options.sceneCount || 1));
  const beatDurSec = 60 / safeBpm;
  const beatsPerCut = safeBpm >= 132 ? 4 : 2;
  const minCutGapSec = Math.max(beatDurSec, options.minCutGapSec ?? beatDurSec * 1.75);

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

  // Prefer real audio drum-onset peaks if supplied with sufficient energy
  const strongPeaks = (options.audioEnvelopePeaks || [])
    .filter(
      (p) =>
        Number.isFinite(p.timeSec) &&
        p.timeSec > 0.35 &&
        p.timeSec < clipDurationSec - 0.35 &&
        p.strength >= 0.58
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
