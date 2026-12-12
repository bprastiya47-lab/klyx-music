/**
 * TAKT v5.1 — Safe LRC Parser/Serializer, Tap-to-Sync & Line Editor Operations (R39)
 *
 * Security guarantees:
 * - Strict size limit: MAX_LRC_IMPORT_BYTES = 256 KB
 * - Strips HTML tags & control characters safely (never renders raw HTML)
 * - Supports `[offset:+/-ms]`, multi-timestamp lines, and 2- or 3-digit fractional seconds
 */

import { BRAND } from '../../brand/brand';
import type { LyricLine, LyricSourceFormat, LyricWord } from './types';

export const MAX_LRC_IMPORT_BYTES = 256 * 1024;

export interface SafeLrcParseResult {
  lines: LyricLine[];
  offsetMs: number;
  format?: LyricSourceFormat;
  hasWordTiming?: boolean;
  error?: string;
}

export function sanitizeLyricLineText(text: string): string {
  return (text || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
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

function parseWordLevelTags(rawBody: string, offsetSec: number): LyricWord[] {
  const wordRe = /<(\d{1,3}):(\d{2})(?:[.,](\d{1,3}))?>\s*([^<]*)/g;
  const matches = [...rawBody.matchAll(wordRe)];
  if (matches.length === 0) return [];

  const parsed: LyricWord[] = [];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const mins = parseInt(m[1], 10);
    const secs = parseInt(m[2], 10);
    if (secs >= 60) continue;
    const fracRaw = m[3] || '0';
    const frac = parseInt(fracRaw.padEnd(3, '0').slice(0, 3), 10) / 1000;
    const startSec = Number(Math.max(0, mins * 60 + secs + frac - offsetSec).toFixed(3));
    const wordText = sanitizeLyricLineText(m[4] || '');
    if (!wordText) continue;

    let endSec = Number((startSec + 0.35).toFixed(3));
    if (i + 1 < matches.length) {
      const nm = matches[i + 1];
      const nMins = parseInt(nm[1], 10);
      const nSecs = parseInt(nm[2], 10);
      const nFrac = parseInt((nm[3] || '0').padEnd(3, '0').slice(0, 3), 10) / 1000;
      const nextStart = Math.max(0, nMins * 60 + nSecs + nFrac - offsetSec);
      endSec = Number(Math.max(startSec + 0.08, nextStart).toFixed(3));
    }

    parsed.push({ word: wordText, startSec, endSec });
  }
  return parsed;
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
  let hasWordTiming = false;

  for (const rawRow of raw.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const matches = [...rawRow.matchAll(timeTagRe)];
    if (matches.length === 0) continue;

    const bodyAfterTags = rawRow.replace(timeTagRe, '');
    const words = parseWordLevelTags(bodyAfterTags, offsetMs / 1000);
    if (words.length > 0) hasWordTiming = true;

    const cleanText =
      words.length > 0
        ? words.map((w) => w.word).join(' ').replace(/\s+/g, ' ').trim()
        : sanitizeLyricLineText(bodyAfterTags.replace(inlineWordTagRe, ' '));
    if (!cleanText) continue;

    for (const m of matches) {
      const mins = parseInt(m[1], 10);
      const secs = parseInt(m[2], 10);
      if (secs >= 60) continue;
      const fracRaw = m[3] || '0';
      const frac = parseInt(fracRaw.padEnd(3, '0').slice(0, 3), 10) / 1000;
      const adjusted = Math.max(0, mins * 60 + secs + frac - offsetMs / 1000);
      const line: LyricLine = {
        time: Number(adjusted.toFixed(3)),
        text: cleanText,
      };
      if (words.length > 0 && matches.length === 1) {
        line.words = words;
        line.endTime = words[words.length - 1].endSec;
      }
      lines.push(line);
    }
  }

  lines.sort((a, b) => a.time - b.time);
  return {
    lines,
    offsetMs,
    format: hasWordTiming ? 'elrc' : 'lrc',
    hasWordTiming,
  };
}

/**
 * Parses TTML time expressions: "hh:mm:ss.xxx", "mm:ss.xxx", "ss.xxxs", or "1234ms".
 */
export function parseTtmlTimestamp(expr: string | null | undefined): number | null {
  const s = (expr || '').trim();
  if (!s) return null;
  const msMatch = s.match(/^(\d+(?:\.\d+)?)ms$/i);
  if (msMatch) return Number((parseFloat(msMatch[1]) / 1000).toFixed(3));
  const secMatch = s.match(/^(\d+(?:\.\d+)?)s$/i);
  if (secMatch) return Number(parseFloat(secMatch[1]).toFixed(3));
  const hmsMatch = s.match(/^(\d{1,2}):(\d{2}):(\d{2})(?:[.,](\d{1,3}))?$/);
  if (hmsMatch) {
    const h = parseInt(hmsMatch[1], 10);
    const m = parseInt(hmsMatch[2], 10);
    const sec = parseInt(hmsMatch[3], 10);
    const frac = parseInt((hmsMatch[4] || '0').padEnd(3, '0').slice(0, 3), 10) / 1000;
    return Number((h * 3600 + m * 60 + sec + frac).toFixed(3));
  }
  const msShort = parseLrcTimestamp(s);
  return msShort;
}

/**
 * Safe Apple Music / W3C TTML (.ttml) parser supporting both line-level `<p begin="..." end="...">`
 * and word-level syllable `<span begin="..." end="...">` elements without unsafe HTML injection.
 */
export function parseTtmlLyrics(rawXml: string): SafeLrcParseResult {
  if (typeof rawXml !== 'string' || !rawXml.trim()) {
    return { lines: [], offsetMs: 0, format: 'ttml', error: 'Isi berkas TTML tidak valid.' };
  }
  const byteLen = new TextEncoder().encode(rawXml).length;
  if (byteLen > MAX_LRC_IMPORT_BYTES) {
    return {
      lines: [],
      offsetMs: 0,
      format: 'ttml',
      error: 'Berkas .ttml terlalu besar (maksimum 256 KB).',
    };
  }

  const lines: LyricLine[] = [];
  let hasWordTiming = false;
  const pTagRe = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
  const spanRe = /<span\b([^>]*)>([\s\S]*?)<\/span>/gi;

  const extractAttr = (attrs: string, name: string): string | null => {
    const m = attrs.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i'));
    return m ? m[1] : null;
  };

  let pMatch: RegExpExecArray | null;
  while ((pMatch = pTagRe.exec(rawXml)) !== null) {
    const pAttrs = pMatch[1] || '';
    const pBody = pMatch[2] || '';
    const pBegin = parseTtmlTimestamp(extractAttr(pAttrs, 'begin'));
    const pEnd = parseTtmlTimestamp(extractAttr(pAttrs, 'end'));

    const words: LyricWord[] = [];
    let spanMatch: RegExpExecArray | null;
    spanRe.lastIndex = 0;
    while ((spanMatch = spanRe.exec(pBody)) !== null) {
      const sAttrs = spanMatch[1] || '';
      const sBegin = parseTtmlTimestamp(extractAttr(sAttrs, 'begin'));
      const sEnd = parseTtmlTimestamp(extractAttr(sAttrs, 'end'));
      const wText = sanitizeLyricLineText(spanMatch[2] || '');
      if (sBegin !== null && wText) {
        words.push({
          word: wText,
          startSec: sBegin,
          endSec: sEnd !== null && sEnd >= sBegin ? sEnd : Number((sBegin + 0.35).toFixed(3)),
        });
      }
    }

    const lineStart = pBegin ?? (words.length > 0 ? words[0].startSec : null);
    if (lineStart === null) continue;
    const text =
      words.length > 0
        ? words.map((w) => w.word).join(' ').replace(/\s+/g, ' ').trim()
        : sanitizeLyricLineText(pBody);
    if (!text) continue;

    if (words.length > 0) hasWordTiming = true;
    const lineEnd =
      pEnd ?? (words.length > 0 ? words[words.length - 1].endSec : Number((lineStart + 3).toFixed(3)));

    lines.push({
      time: lineStart,
      endTime: Math.max(lineStart + 0.15, lineEnd),
      text,
      ...(words.length > 0 ? { words } : {}),
    });
  }

  lines.sort((a, b) => a.time - b.time);
  return {
    lines,
    offsetMs: 0,
    format: 'ttml',
    hasWordTiming,
  };
}

function formatSubtitleTimestamp(sec: number, separator: ',' | '.'): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.min(999, Math.round((safe - Math.floor(safe)) * 1000));
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}${separator}${String(ms).padStart(3, '0')}`;
}

export function parseSrtLyrics(raw: string): SafeLrcParseResult {
  if (typeof raw !== 'string') return { lines: [], offsetMs: 0, format: 'srt', error: 'Berkas SRT tidak valid.' };
  const byteLen = new TextEncoder().encode(raw).length;
  if (byteLen > MAX_LRC_IMPORT_BYTES) {
    return { lines: [], offsetMs: 0, format: 'srt', error: 'Berkas .srt terlalu besar (maksimum 256 KB).' };
  }
  const blocks = raw.replace(/^\uFEFF/, '').split(/\r?\n\r?\n+/);
  const lines: LyricLine[] = [];
  const timeRe = /(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3})/;
  for (const block of blocks) {
    const rows = block.split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
    const tIdx = rows.findIndex((r) => timeRe.test(r));
    if (tIdx < 0) continue;
    const tm = rows[tIdx].match(timeRe);
    if (!tm) continue;
    const start = parseTtmlTimestamp(tm[1]);
    const end = parseTtmlTimestamp(tm[2]);
    const text = sanitizeLyricLineText(rows.slice(tIdx + 1).join(' '));
    if (start !== null && text) {
      lines.push({ time: start, endTime: end ?? Number((start + 3).toFixed(3)), text });
    }
  }
  lines.sort((a, b) => a.time - b.time);
  return { lines, offsetMs: 0, format: 'srt', hasWordTiming: false };
}

export function parseVttLyrics(raw: string): SafeLrcParseResult {
  if (typeof raw !== 'string') return { lines: [], offsetMs: 0, format: 'vtt', error: 'Berkas VTT tidak valid.' };
  const byteLen = new TextEncoder().encode(raw).length;
  if (byteLen > MAX_LRC_IMPORT_BYTES) {
    return { lines: [], offsetMs: 0, format: 'vtt', error: 'Berkas .vtt terlalu besar (maksimum 256 KB).' };
  }
  const blocks = raw.replace(/^\uFEFF/, '').replace(/^WEBVTT[^\n]*\n+/i, '').split(/\r?\n\r?\n+/);
  const lines: LyricLine[] = [];
  const timeRe = /(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})/;
  for (const block of blocks) {
    const rows = block.split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
    const tIdx = rows.findIndex((r) => timeRe.test(r));
    if (tIdx < 0) continue;
    const tm = rows[tIdx].match(timeRe);
    if (!tm) continue;
    const start = parseTtmlTimestamp(tm[1]);
    const end = parseTtmlTimestamp(tm[2]);
    const text = sanitizeLyricLineText(rows.slice(tIdx + 1).join(' '));
    if (start !== null && text) {
      lines.push({ time: start, endTime: end ?? Number((start + 3).toFixed(3)), text });
    }
  }
  lines.sort((a, b) => a.time - b.time);
  return { lines, offsetMs: 0, format: 'vtt', hasWordTiming: false };
}

export function parseAutoLyricsFile(raw: string, filename = ''): SafeLrcParseResult {
  const lower = filename.toLowerCase();
  const trimmed = (raw || '').trim();
  if (lower.endsWith('.ttml') || lower.endsWith('.xml') || /<tt\b|<p\s+begin=/i.test(trimmed)) {
    return parseTtmlLyrics(raw);
  }
  if (lower.endsWith('.vtt') || /^WEBVTT/i.test(trimmed)) {
    return parseVttLyrics(raw);
  }
  if (lower.endsWith('.srt') || /\d{2}:\d{2}:\d{2},\d{3}\s*-->/.test(trimmed)) {
    return parseSrtLyrics(raw);
  }
  return parseSafeLrc(raw);
}

export function serializeLrc(
  lines: readonly LyricLine[],
  meta?: { title?: string; artist?: string; originLabel?: string; includeWordTags?: boolean }
): string {
  const header: string[] = [];
  if (meta?.title) header.push(`[ti:${sanitizeLyricLineText(meta.title)}]`);
  if (meta?.artist) header.push(`[ar:${sanitizeLyricLineText(meta.artist)}]`);
  header.push(`[by:${BRAND.features.studio}${meta?.originLabel ? ` · ${sanitizeLyricLineText(meta.originLabel)}` : ''}]`);

  const sorted = [...lines]
    .map((l) => ({ ...l, text: sanitizeLyricLineText(l.text) }))
    .filter((l) => l.text.length > 0)
    .sort((a, b) => a.time - b.time);

  const body = sorted.map((l) => {
    if (meta?.includeWordTags && l.words && l.words.length > 0) {
      const wordStr = l.words
        .map((w) => `<${formatLrcTimestamp(w.startSec)}> ${sanitizeLyricLineText(w.word)}`)
        .join(' ');
      return `[${formatLrcTimestamp(l.time)}] ${wordStr}`;
    }
    return `[${formatLrcTimestamp(l.time)}] ${l.text}`;
  });
  return [...header, ...body].join('\n');
}

export function serializeSrt(lines: readonly LyricLine[]): string {
  const sorted = [...lines]
    .map((l) => ({ ...l, text: sanitizeLyricLineText(l.text) }))
    .filter((l) => l.text.length > 0)
    .sort((a, b) => a.time - b.time);
  return sorted
    .map((l, idx) => {
      const nextTime = sorted[idx + 1]?.time;
      const end = l.endTime && l.endTime > l.time ? l.endTime : nextTime ? Math.max(l.time + 0.5, nextTime - 0.05) : l.time + 3.2;
      return `${idx + 1}\n${formatSubtitleTimestamp(l.time, ',')} --> ${formatSubtitleTimestamp(end, ',')}\n${l.text}`;
    })
    .join('\n\n');
}

export function serializeVtt(lines: readonly LyricLine[]): string {
  const sorted = [...lines]
    .map((l) => ({ ...l, text: sanitizeLyricLineText(l.text) }))
    .filter((l) => l.text.length > 0)
    .sort((a, b) => a.time - b.time);
  const cues = sorted.map((l, idx) => {
    const nextTime = sorted[idx + 1]?.time;
    const end = l.endTime && l.endTime > l.time ? l.endTime : nextTime ? Math.max(l.time + 0.5, nextTime - 0.05) : l.time + 3.2;
    return `${formatSubtitleTimestamp(l.time, '.')} --> ${formatSubtitleTimestamp(end, '.')}\n${l.text}`;
  });
  return `WEBVTT\n\n${cues.join('\n\n')}`;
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
