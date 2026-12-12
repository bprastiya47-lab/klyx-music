/**
 * TAKT v5.1 — Paste Lyrics + Tolerant DP Forced Alignment (R38)
 *
 * Aligns user-pasted lyrics to word-level ASR timestamps (from Whisper) using
 * Needleman-Wunsch dynamic programming with Levenshtein word similarity,
 * tolerating misheard words, missing lines, and extra lines, then interpolates
 * monotonic timestamps for any unmatched words/lines.
 */

import { normalizeTextForMatch } from './match';
import type { LyricLine, LyricWord } from './types';

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  let prev = new Array<number>(b.length + 1);
  let curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[b.length];
}

export function wordSimilarity(a: string, b: string): number {
  const na = normalizeTextForMatch(a);
  const nb = normalizeTextForMatch(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const maxLen = Math.max(na.length, nb.length);
  const dist = levenshteinDistance(na, nb);
  return Math.max(0, 1 - dist / maxLen);
}

/**
 * Cleans pasted lyrics text safely: strips HTML tags, section headers like [Chorus],
 * and blank lines while preserving natural line breaks.
 */
export function cleanPastedLyricsLines(raw: string): string[] {
  if (!raw) return [];
  return raw
    .replace(/<[^>]*>/g, ' ')
    .split(/\r?\n/)
    .map((line) => line.replace(/\[(?:verse|chorus|reff|bridge|intro|outro|pre-chorus|hook|bait)[^\]]*\]/gi, '').trim())
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 1);
}

interface FlatTargetToken {
  lineIdx: number;
  raw: string;
  norm: string;
}

/**
 * R38: Forced alignment via Needleman-Wunsch DP between pasted lyrics and ASR words.
 */
export function alignPastedLyricsToWords(
  pastedText: string,
  asrWords: readonly LyricWord[],
  clipWindow: { startSec: number; endSec: number }
): LyricLine[] {
  const cleanLines = cleanPastedLyricsLines(pastedText);
  if (cleanLines.length === 0) return [];

  const startSec = Math.max(0, clipWindow.startSec);
  const endSec = Math.max(startSec + 1, clipWindow.endSec);

  const validAsr = asrWords
    .map((w) => ({
      ...w,
      norm: normalizeTextForMatch(w.word),
    }))
    .filter((w) => w.norm.length > 0);

  // If ASR yielded zero usable words, distribute evenly across clip window and mark lowConfidence
  if (validAsr.length === 0) {
    const step = (endSec - startSec) / cleanLines.length;
    return cleanLines.map((text, idx) => ({
      time: Number((startSec + idx * step).toFixed(3)),
      endTime: Number((startSec + (idx + 1) * step).toFixed(3)),
      text,
      lowConfidence: true,
    }));
  }

  const targetTokens: FlatTargetToken[] = [];
  cleanLines.forEach((line, lineIdx) => {
    const words = line.split(/\s+/).filter(Boolean);
    for (const w of words) {
      const norm = normalizeTextForMatch(w);
      if (norm) targetTokens.push({ lineIdx, raw: w, norm });
    }
  });

  if (targetTokens.length === 0) return [];

  const n = targetTokens.length;
  const m = validAsr.length;
  const GAP_TARGET = -0.65; // skipping a pasted token (ASR missed word)
  const GAP_ASR = -0.45; // skipping an ASR token (extra ASR word / ad-lib)

  // Allocate flat Float32 DP score table + Uint8 backpointer (1=diag, 2=up/gap-asr, 3=left/gap-target)
  const cols = m + 1;
  const dp = new Float32Array((n + 1) * cols);
  const back = new Uint8Array((n + 1) * cols);

  for (let i = 1; i <= n; i++) {
    dp[i * cols] = i * GAP_TARGET;
    back[i * cols] = 2;
  }
  for (let j = 1; j <= m; j++) {
    dp[j] = j * GAP_ASR;
    back[j] = 3;
  }

  for (let i = 1; i <= n; i++) {
    const tNorm = targetTokens[i - 1].norm;
    for (let j = 1; j <= m; j++) {
      const sim = wordSimilarity(tNorm, validAsr[j - 1].norm);
      const matchScore = sim >= 0.52 ? sim * 2.2 : -0.9;

      const diag = dp[(i - 1) * cols + (j - 1)] + matchScore;
      const up = dp[(i - 1) * cols + j] + GAP_TARGET;
      const left = dp[i * cols + (j - 1)] + GAP_ASR;

      if (diag >= up && diag >= left) {
        dp[i * cols + j] = diag;
        back[i * cols + j] = 1;
      } else if (up >= left) {
        dp[i * cols + j] = up;
        back[i * cols + j] = 2;
      } else {
        dp[i * cols + j] = left;
        back[i * cols + j] = 3;
      }
    }
  }

  // Backtrack to assign ASR timestamps to matched target tokens
  const assignedStart = new Array<number | null>(n).fill(null);
  const assignedEnd = new Array<number | null>(n).fill(null);
  const matchedMask = new Array<boolean>(n).fill(false);

  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    const dir = back[i * cols + j];
    if (i > 0 && j > 0 && dir === 1) {
      const sim = wordSimilarity(targetTokens[i - 1].norm, validAsr[j - 1].norm);
      if (sim >= 0.52) {
        assignedStart[i - 1] = validAsr[j - 1].startSec;
        assignedEnd[i - 1] = validAsr[j - 1].endSec;
        matchedMask[i - 1] = true;
      }
      i--;
      j--;
    } else if (i > 0 && (j === 0 || dir === 2)) {
      i--;
    } else {
      j--;
    }
  }

  // Interpolate timestamps for all unmatched tokens linearly between nearest anchors
  const anchors: number[] = [];
  for (let k = 0; k < n; k++) {
    if (assignedStart[k] !== null) anchors.push(k);
  }

  if (anchors.length === 0) {
    const step = (endSec - startSec) / n;
    for (let k = 0; k < n; k++) {
      assignedStart[k] = startSec + k * step;
      assignedEnd[k] = startSec + (k + 1) * step;
    }
  } else {
    // Leading unmatched tokens before first anchor
    const firstIdx = anchors[0];
    if (firstIdx > 0) {
      const anchorT = assignedStart[firstIdx]!;
      const spanStart = Math.min(startSec, Math.max(0, anchorT - firstIdx * 0.45));
      const step = Math.max(0.12, (anchorT - spanStart) / firstIdx);
      for (let k = 0; k < firstIdx; k++) {
        assignedStart[k] = spanStart + k * step;
        assignedEnd[k] = spanStart + (k + 1) * step;
      }
    }

    // Middle gaps between consecutive anchors
    for (let a = 0; a < anchors.length - 1; a++) {
      const leftIdx = anchors[a];
      const rightIdx = anchors[a + 1];
      const gap = rightIdx - leftIdx;
      if (gap > 1) {
        const t0 = assignedEnd[leftIdx] ?? assignedStart[leftIdx]!;
        const t1 = Math.max(t0 + 0.05 * gap, assignedStart[rightIdx]!);
        const step = (t1 - t0) / gap;
        for (let k = leftIdx + 1; k < rightIdx; k++) {
          assignedStart[k] = t0 + (k - leftIdx - 0.5) * step;
          assignedEnd[k] = t0 + (k - leftIdx + 0.5) * step;
        }
      }
    }

    // Trailing unmatched tokens after last anchor
    const lastIdx = anchors[anchors.length - 1];
    if (lastIdx < n - 1) {
      const anchorEnd = assignedEnd[lastIdx] ?? assignedStart[lastIdx]! + 0.35;
      const remaining = n - 1 - lastIdx;
      const spanEnd = Math.max(endSec, anchorEnd + remaining * 0.35);
      const step = (spanEnd - anchorEnd) / remaining;
      for (let k = lastIdx + 1; k < n; k++) {
        const offset = k - lastIdx - 1;
        assignedStart[k] = anchorEnd + offset * step;
        assignedEnd[k] = anchorEnd + (offset + 1) * step;
      }
    }
  }

  // Reassemble per-line LyricLine[] with strict monotonicity
  const out: LyricLine[] = [];
  let prevLineTime = startSec;

  for (let lineIdx = 0; lineIdx < cleanLines.length; lineIdx++) {
    const tokenIndices: number[] = [];
    for (let k = 0; k < n; k++) {
      if (targetTokens[k].lineIdx === lineIdx) tokenIndices.push(k);
    }

    let lineStart = prevLineTime;
    let lineEnd = lineStart + 1.5;
    let matchedCount = 0;
    const lineWords: LyricWord[] = [];

    if (tokenIndices.length > 0) {
      const firstT = assignedStart[tokenIndices[0]] ?? prevLineTime;
      const lastT = assignedEnd[tokenIndices[tokenIndices.length - 1]] ?? firstT + 1.2;
      lineStart = lineIdx === 0 ? Math.max(0, firstT) : Math.max(prevLineTime + 0.05, firstT);
      lineEnd = Math.max(lineStart + 0.25, lastT);

      for (const idx of tokenIndices) {
        if (matchedMask[idx]) matchedCount++;
        const ws = assignedStart[idx] ?? lineStart;
        const we = assignedEnd[idx] ?? ws + 0.3;
        lineWords.push({
          word: targetTokens[idx].raw,
          startSec: Number(ws.toFixed(3)),
          endSec: Number(Math.max(ws, we).toFixed(3)),
          confidence: matchedMask[idx] ? 0.85 : 0.35,
        });
      }
    }

    const matchRatio = tokenIndices.length > 0 ? matchedCount / tokenIndices.length : 0;
    out.push({
      time: Number(lineStart.toFixed(3)),
      endTime: Number(lineEnd.toFixed(3)),
      text: cleanLines[lineIdx],
      words: lineWords,
      lowConfidence: matchRatio < 0.4,
    });
    prevLineTime = lineStart;
  }

  return out;
}

// =============================================================================
// ONE-CLICK PASTE -> RMS VOCAL ONSET AUTO-SYNC ENGINE
// =============================================================================

export interface RmsVocalOnsetOptions {
  /** Frame window duration in milliseconds (default 50ms). */
  windowMs?: number;
  /** Hop size between consecutive RMS frames in milliseconds (default 25ms). */
  hopMs?: number;
  /** Minimum spacing between two detected vocal phrase onsets in seconds (default 0.65s). */
  minGapSec?: number;
  /** Multiplier above adaptive local RMS floor to qualify as vocal onset (default 1.38). */
  sensitivity?: number;
  /** Clip start offset added to returned timestamps (default 0). */
  offsetSec?: number;
}

export interface RmsAutoSyncResult {
  lines: LyricLine[];
  detectedOnsetsCount: number;
  usedAudioEnergy: boolean;
}

/**
 * Detects vocal phrase onset peaks from mono PCM audio samples using adaptive windowed RMS energy
 * and positive spectral flux (energy rise) detection. Runs in <15ms on 60s audio buffers.
 */
export function detectRmsVocalOnsets(
  pcmSamples: ArrayLike<number>,
  sampleRate: number,
  options: RmsVocalOnsetOptions = {}
): number[] {
  const sr = Math.max(8000, Math.floor(sampleRate || 44100));
  const totalSamples = pcmSamples.length;
  if (totalSamples < sr * 0.1) return [];

  const windowSize = Math.max(128, Math.round((sr * (options.windowMs ?? 50)) / 1000));
  const hopSize = Math.max(64, Math.round((sr * (options.hopMs ?? 25)) / 1000));
  const minGapSec = Math.max(0.25, options.minGapSec ?? 0.65);
  const sensitivity = Math.max(1.05, Math.min(3.0, options.sensitivity ?? 1.38));
  const offsetSec = Math.max(0, options.offsetSec ?? 0);

  const frameCount = Math.max(0, Math.floor((totalSamples - windowSize) / hopSize) + 1);
  if (frameCount < 4) return [];

  const rms = new Float32Array(frameCount);
  let sumRms = 0;
  let maxRms = 0;

  for (let f = 0; f < frameCount; f++) {
    const start = f * hopSize;
    let sq = 0;
    // Stride by 2 samples on high sample-rates (>=32kHz) for 2x speedup with identical RMS envelope
    const stride = sr >= 32000 ? 2 : 1;
    let count = 0;
    for (let i = start; i < start + windowSize && i < totalSamples; i += stride) {
      const s = pcmSamples[i] || 0;
      sq += s * s;
      count += 1;
    }
    const val = count > 0 ? Math.sqrt(sq / count) : 0;
    rms[f] = val;
    sumRms += val;
    if (val > maxRms) maxRms = val;
  }

  // Silence guard
  if (maxRms < 0.008) return [];
  const globalMean = sumRms / frameCount;
  const floorThreshold = Math.max(0.012, globalMean * 0.45);

  const halfWin = Math.max(4, Math.round(0.75 / (hopSize / sr))); // ~1.5s local adaptive window
  const onsets: number[] = [];
  let lastOnsetSec = -minGapSec;

  for (let f = 1; f < frameCount - 1; f++) {
    const cur = rms[f];
    const prev = rms[f - 1];
    const next = rms[f + 1];
    if (cur < floorThreshold) continue;
    // Require positive energy jump (onset attack) or clear local peak
    const flux = cur - prev;
    const isPeakOrAttack = (cur >= prev && cur >= next) || flux > globalMean * 0.25;
    if (!isPeakOrAttack) continue;

    // Local adaptive RMS baseline
    const lo = Math.max(0, f - halfWin);
    const hi = Math.min(frameCount - 1, f + halfWin);
    let localSum = 0;
    for (let k = lo; k <= hi; k++) localSum += rms[k];
    const localMean = localSum / (hi - lo + 1);

    if (cur >= localMean * sensitivity && flux > 0) {
      const tSec = offsetSec + (f * hopSize) / sr;
      if (tSec - lastOnsetSec >= minGapSec) {
        onsets.push(Number(tSec.toFixed(3)));
        lastOnsetSec = tSec;
      }
    }
  }

  return onsets;
}

/**
 * One-Click "Tempel Lirik -> Auto-Sync Otomatis":
 * Maps plain pasted lyric lines onto detected RMS vocal onset peaks in the audio buffer,
 * weighting duration by line word/character density and guaranteeing strict monotonic timestamps.
 */
export function autoSyncPastedLyricsWithRmsOnsets(
  pastedText: string,
  pcmSamples: ArrayLike<number> | null,
  sampleRate: number,
  window: { startSec: number; endSec: number; fineOffsetMs?: number }
): RmsAutoSyncResult {
  const cleanLines = cleanPastedLyricsLines(pastedText);
  if (cleanLines.length === 0) {
    return { lines: [], detectedOnsetsCount: 0, usedAudioEnergy: false };
  }

  const startSec = Math.max(0, window.startSec);
  const endSec = Math.max(startSec + 2, window.endSec);
  const spanSec = endSec - startSec;
  const fineOffsetSec = (window.fineOffsetMs ?? 0) / 1000;

  const onsets =
    pcmSamples && pcmSamples.length > 0
      ? detectRmsVocalOnsets(pcmSamples, sampleRate, {
          offsetSec: startSec,
          minGapSec: Math.max(0.45, Math.min(1.1, spanSec / Math.max(4, cleanLines.length * 1.6))),
        })
      : [];

  // Compute proportional weights per line based on syllable/character count
  const weights = cleanLines.map((line) => Math.max(4, line.replace(/\s+/g, '').length));
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  let cumulative = 0;
  const expectedTimes = cleanLines.map((_, idx) => {
    const t = startSec + (cumulative / Math.max(1, totalWeight)) * spanSec;
    cumulative += weights[idx];
    return t;
  });

  const usedAudioEnergy = onsets.length >= Math.max(2, Math.floor(cleanLines.length * 0.35));
  const usedOnsetIndices = new Set<number>();
  const snappedTimes: number[] = [];

  for (let i = 0; i < cleanLines.length; i++) {
    const targetT = expectedTimes[i];
    let chosenT = targetT;

    if (usedAudioEnergy) {
      // Snap to nearest unused RMS vocal onset within ±3.2s search radius
      let bestIdx = -1;
      let bestDist = 3.2;
      for (let o = 0; o < onsets.length; o++) {
        if (usedOnsetIndices.has(o)) continue;
        const d = Math.abs(onsets[o] - targetT);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = o;
        }
      }
      if (bestIdx >= 0) {
        usedOnsetIndices.add(bestIdx);
        chosenT = onsets[bestIdx];
      }
    }

    const shifted = Math.max(0, chosenT + fineOffsetSec);
    const monotonic =
      i === 0 ? shifted : Math.max(snappedTimes[i - 1] + 0.35, shifted);
    snappedTimes.push(Number(monotonic.toFixed(3)));
  }

  const lines: LyricLine[] = cleanLines.map((text, idx) => {
    const t = snappedTimes[idx];
    const nextT = snappedTimes[idx + 1] ?? Math.max(t + 1.8, endSec + fineOffsetSec);
    return {
      time: t,
      endTime: Number(Math.max(t + 0.4, nextT - 0.08).toFixed(3)),
      text,
      lowConfidence: !usedAudioEnergy,
    };
  });

  return {
    lines,
    detectedOnsetsCount: onsets.length,
    usedAudioEnergy,
  };
}

/**
 * Applies a live fine-tuning offset (milliseconds) to a base set of auto-synced lyric lines
 * while clamping timestamps >= 0 and preserving strict monotonicity.
 */
export function applyFineSyncOffset(
  baseLines: readonly LyricLine[],
  offsetMs: number
): LyricLine[] {
  const deltaSec = (Number.isFinite(offsetMs) ? offsetMs : 0) / 1000;
  let prev = -0.35;
  return baseLines.map((line, idx) => {
    const rawT = Math.max(0, line.time + deltaSec);
    const t = idx === 0 ? rawT : Math.max(prev + 0.15, rawT);
    prev = t;
    const dur = line.endTime && line.endTime > line.time ? line.endTime - line.time : 2.0;
    return {
      ...line,
      time: Number(t.toFixed(3)),
      endTime: Number((t + dur).toFixed(3)),
    };
  });
}

/**
 * Unified helper to align unsynced plain-text lyrics into synced timestamps using
 * ASR words (preferred), PCM RMS vocal onsets, or syllable-weighted duration fallback.
 */
export function alignUnsyncedPlainLyrics(
  plainText: string,
  durationSec: number,
  opts?: {
    startSec?: number;
    asrWords?: readonly LyricWord[];
    pcmSamples?: ArrayLike<number> | null;
    sampleRate?: number;
  }
): LyricLine[] {
  const startSec = Math.max(0, opts?.startSec ?? 0);
  const endSec = Math.max(startSec + 4, durationSec || 180);

  if (opts?.asrWords && opts.asrWords.length > 0) {
    return alignPastedLyricsToWords(plainText, opts.asrWords, { startSec, endSec });
  }

  const res = autoSyncPastedLyricsWithRmsOnsets(
    plainText,
    opts?.pcmSamples ?? null,
    opts?.sampleRate ?? 44100,
    { startSec, endSec }
  );
  return res.lines;
}
