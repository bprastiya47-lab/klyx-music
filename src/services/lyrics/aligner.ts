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
