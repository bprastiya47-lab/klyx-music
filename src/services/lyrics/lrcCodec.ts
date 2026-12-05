/**
 * TAKT v5.1 — Safe LRC Parser/Serializer, Tap-to-Sync & Line Editor Operations (R39)
 *
 * Security guarantees:
 * - Strict size limit: MAX_LRC_IMPORT_BYTES = 256 KB
 * - Strips HTML tags & control characters safely (never renders raw HTML)
 * - Supports `[offset:+/-ms]`, multi-timestamp lines, and 2- or 3-digit fractional seconds
 */

import { BRAND } from '../../brand/brand';
import type { LyricLine } from './types';

export const MAX_LRC_IMPORT_BYTES = 256 * 1024;

export interface SafeLrcParseResult {
  lines: LyricLine[];
  offsetMs: number;
  error?: string;
}

export function sanitizeLyricLineText(text: string): string {
  return (text || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatLrcTimestamp(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.min(99, Math.round((safe - Math.floor(safe)) * 100));
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function parseLrcTimestamp(input: string): number | null {
  const m = (input || '').trim().match(/^(\d{1,3}):(\d{2})(?:[.,](\d{1,3}))?$/);
  if (!m) return null;
  const mins = parseInt(m[1], 10);
  const secs = parseInt(m[2], 10);
  if (secs >= 60) return null;
  const fracRaw = m[3] || '0';
  const frac = parseInt(fracRaw.padEnd(3, '0').slice(0, 3), 10) / 1000;
  return Number((mins * 60 + secs + frac).toFixed(3));
}

export function parseSafeLrc(raw: string): SafeLrcParseResult {
  if (typeof raw !== 'string') {
    return { lines: [], offsetMs: 0, error: 'Isi berkas LRC tidak valid.' };
  }
  const byteLen = new TextEncoder().encode(raw).length;
  if (byteLen > MAX_LRC_IMPORT_BYTES) {
    return {
      lines: [],
      offsetMs: 0,
      error: 'Berkas .lrc terlalu besar (maksimum 256 KB).',
    };
  }

  let offsetMs = 0;
  const offsetMatch = raw.match(/\[offset:\s*([+-]?\d{1,7})\s*\]/i);
  if (offsetMatch) {
    const parsedOffset = parseInt(offsetMatch[1], 10);
    if (Number.isFinite(parsedOffset)) offsetMs = parsedOffset;
  }

  const timeTagRe = /\[(\d{1,3}):(\d{2})(?:[.,](\d{1,3}))?\]/g;
  const inlineWordTagRe = /<\d{1,3}:\d{2}(?:[.,]\d{1,3})?>/g;
  const lines: LyricLine[] = [];

  for (const rawRow of raw.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const matches = [...rawRow.matchAll(timeTagRe)];
    if (matches.length === 0) continue;

    const cleanText = sanitizeLyricLineText(
      rawRow.replace(timeTagRe, '').replace(inlineWordTagRe, ' ')
    );
    if (!cleanText) continue;

    for (const m of matches) {
      const mins = parseInt(m[1], 10);
      const secs = parseInt(m[2], 10);
      if (secs >= 60) continue;
      const fracRaw = m[3] || '0';
      const frac = parseInt(fracRaw.padEnd(3, '0').slice(0, 3), 10) / 1000;
      // LRC spec: positive [offset:] shifts lyric timestamps earlier (-offsetMs) or standard player adjustment:
      // Standard LRC offset: positive offset means lyrics appear earlier (subtract offsetMs/1000), clamped >= 0
      const adjusted = Math.max(0, mins * 60 + secs + frac - offsetMs / 1000);
      lines.push({
        time: Number(adjusted.toFixed(3)),
        text: cleanText,
      });
    }
  }

  lines.sort((a, b) => a.time - b.time);
  return { lines, offsetMs };
}

export function serializeLrc(
  lines: readonly LyricLine[],
  meta?: { title?: string; artist?: string; originLabel?: string }
): string {
  const header: string[] = [];
  if (meta?.title) header.push(`[ti:${sanitizeLyricLineText(meta.title)}]`);
  if (meta?.artist) header.push(`[ar:${sanitizeLyricLineText(meta.artist)}]`);
  header.push(`[by:${BRAND.features.studio}${meta?.originLabel ? ` · ${sanitizeLyricLineText(meta.originLabel)}` : ''}]`);

  const sorted = [...lines]
    .map((l) => ({ ...l, text: sanitizeLyricLineText(l.text) }))
    .filter((l) => l.text.length > 0)
    .sort((a, b) => a.time - b.time);

  const body = sorted.map((l) => `[${formatLrcTimestamp(l.time)}] ${l.text}`);
  return [...header, ...body].join('\n');
}

export function shiftAllLyrics(lines: readonly LyricLine[], deltaSec: number): LyricLine[] {
  return lines.map((l) => ({
    ...l,
    time: Number(Math.max(0, l.time + deltaSec).toFixed(3)),
    endTime:
      typeof l.endTime === 'number'
        ? Number(Math.max(0, l.endTime + deltaSec).toFixed(3))
        : undefined,
  }));
}

export function shiftLineTime(
  lines: readonly LyricLine[],
  index: number,
  deltaSec: number
): LyricLine[] {
  if (index < 0 || index >= lines.length) return [...lines];
  const next = lines.map((l, idx) =>
    idx === index
      ? {
          ...l,
          time: Number(Math.max(0, l.time + deltaSec).toFixed(3)),
          endTime:
            typeof l.endTime === 'number'
              ? Number(Math.max(0, l.endTime + deltaSec).toFixed(3))
              : undefined,
        }
      : l
  );
  return next.sort((a, b) => a.time - b.time);
}

export function splitLyricLine(lines: readonly LyricLine[], index: number): LyricLine[] {
  if (index < 0 || index >= lines.length) return [...lines];
  const target = lines[index];
  const words = target.text.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return [...lines];

  const mid = Math.ceil(words.length / 2);
  const firstText = words.slice(0, mid).join(' ');
  const secondText = words.slice(mid).join(' ');
  const nextTime = lines[index + 1]?.time ?? (target.endTime ?? target.time + 2.4);
  const midTime = Number((target.time + Math.max(0.25, (nextTime - target.time) * 0.5)).toFixed(3));

  return [
    ...lines.slice(0, index),
    { ...target, text: firstText, endTime: midTime },
    { time: midTime, endTime: target.endTime, text: secondText },
    ...lines.slice(index + 1),
  ];
}

export function mergeLyricLines(lines: readonly LyricLine[], index: number): LyricLine[] {
  if (index < 0 || index >= lines.length - 1) return [...lines];
  const first = lines[index];
  const second = lines[index + 1];
  const merged: LyricLine = {
    time: first.time,
    endTime: second.endTime ?? first.endTime,
    text: `${first.text} ${second.text}`.replace(/\s+/g, ' ').trim(),
    lowConfidence: Boolean(first.lowConfidence || second.lowConfidence),
  };
  return [...lines.slice(0, index), merged, ...lines.slice(index + 2)];
}

/**
 * Tap-to-sync helper: records timestamp for `index`, enforcing strict monotonicity
 * and clamping inside clip bounds `[minSec, maxSec]`.
 */
export function recordTapTimestamp(
  lines: readonly LyricLine[],
  index: number,
  rawTimeSec: number,
  bounds: { minSec: number; maxSec: number }
): LyricLine[] {
  if (index < 0 || index >= lines.length) return [...lines];
  const minBound = Math.max(0, bounds.minSec);
  const maxBound = Math.max(minBound + 0.5, bounds.maxSec);
  const prevTime = index > 0 ? lines[index - 1].time + 0.05 : minBound;
  const clamped = Math.min(maxBound, Math.max(minBound, prevTime, rawTimeSec));

  return lines.map((l, idx) => {
    if (idx === index) {
      return { ...l, time: Number(clamped.toFixed(3)), lowConfidence: false };
    }
    if (idx > index && l.time < clamped + 0.05 * (idx - index)) {
      return {
        ...l,
        time: Number(Math.min(maxBound, clamped + 0.05 * (idx - index)).toFixed(3)),
      };
    }
    return l;
  });
}
