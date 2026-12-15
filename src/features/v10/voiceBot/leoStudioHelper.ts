/**
 * ReFourX v13.2 — Leo Copilot Klip Studio (100% Local — Zero External API)
 *
 * Analyzes synced lyrics & song duration to automatically pinpoint the strongest
 * 15s–30s chorus/emotional hook segment (typically 30%–55% of duration) and crafts
 * 3 short, copy-ready social captions with zero cloud API calls.
 */

export interface StudioLyricLineLike {
  time: number;
  text: string;
}

export interface LeoStudioClipInput {
  trackTitle: string;
  artist: string;
  durationSec: number;
  preferredLengthSec?: 15 | 30;
  syncedLyrics?: readonly StudioLyricLineLike[];
  plainLyrics?: string;
}

export interface LeoStudioClipSuggestion {
  startSec: number;
  endSec: number;
  clipLength: 15 | 30;
  highlightLyric: string;
  reason: string;
  captions: [string, string, string];
}

const EMOTIONAL_HOOK_RE =
  /\b(cinta|rindu|hati|malam|pulang|sendiri|kenangan|langit|senja|bintang|bahagia|luka|janji|selamanya|kamu|kita|love|heart|night|dream|forever|remember|home|alone|feel|stay|miss|baby|never)\b/i;

function cleanStudioText(raw: string): string {
  return (raw || '')
    .replace(/\s*[\(\[][^)\]]*[\)\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function suggestLeoStudioClip(input: LeoStudioClipInput): LeoStudioClipSuggestion {
  const safeDuration = Math.max(20, Math.round(Number(input.durationSec) || 180));
  const clipLength: 15 | 30 =
    input.preferredLengthSec === 30 && safeDuration >= 45
      ? 30
      : safeDuration >= 90 && (input.syncedLyrics?.length ?? 0) >= 10
        ? 30
        : 15;

  const maxStart = Math.max(0, safeDuration - clipLength);
  const chorusZoneStart = Math.round(safeDuration * 0.3);
  const chorusZoneEnd = Math.round(safeDuration * 0.55);

  const validLyrics = (input.syncedLyrics ?? [])
    .filter((l) => Number.isFinite(l.time) && l.time >= 0 && l.text && l.text.trim().length > 2)
    .sort((a, b) => a.time - b.time);

  // Count repeated normalized lines to detect chorus hooks automatically
  const lineFreq = new Map<string, number>();
  for (const line of validLyrics) {
    const key = line.text.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
    if (key.length >= 6) {
      lineFreq.set(key, (lineFreq.get(key) || 0) + 1);
    }
  }

  let bestStart = Math.min(maxStart, Math.round(safeDuration * 0.34));
  let bestScore = -1;
  let highlightLyric = '';
  let usedSyncedLyrics = false;

  if (validLyrics.length >= 3) {
    for (const anchor of validLyrics) {
      if (anchor.time > maxStart) continue;
      const winEnd = anchor.time + clipLength;
      const inWindow = validLyrics.filter((l) => l.time >= anchor.time && l.time <= winEnd);
      if (inWindow.length === 0) continue;

      let score = inWindow.length * 4;
      if (anchor.time >= chorusZoneStart && anchor.time <= chorusZoneEnd) {
        score += 18;
      } else if (anchor.time >= safeDuration * 0.22 && anchor.time <= safeDuration * 0.68) {
        score += 7;
      }

      let bestLineInWin = inWindow[0].text.trim();
      let bestLineWeight = -1;

      for (const l of inWindow) {
        const norm = l.text.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
        const freq = lineFreq.get(norm) || 1;
        let lineWeight = 0;
        if (freq >= 2) {
          score += 6;
          lineWeight += 8;
        }
        if (EMOTIONAL_HOOK_RE.test(l.text)) {
          score += 5;
          lineWeight += 6;
        }
        if (l.text.trim().length >= 16 && l.text.trim().length <= 68) {
          lineWeight += 4;
        }
        if (lineWeight > bestLineWeight) {
          bestLineWeight = lineWeight;
          bestLineInWin = l.text.trim();
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestStart = Math.max(0, Math.min(maxStart, Math.floor(anchor.time)));
        highlightLyric = bestLineInWin;
        usedSyncedLyrics = true;
      }
    }
  }

  if (!highlightLyric && input.plainLyrics) {
    const plainLines = input.plainLyrics
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length >= 12 && l.length <= 72 && !/^\[/.test(l));
    highlightLyric =
      plainLines.find((l) => EMOTIONAL_HOOK_RE.test(l)) || plainLines[Math.floor(plainLines.length * 0.35)] || '';
  }

  const endSec = Math.min(safeDuration, bestStart + clipLength);
  const title = cleanStudioText(input.trackTitle || 'Lagu Pilihan');
  const artist = cleanStudioText(input.artist || 'ReFourX');
  const quoteLine = highlightLyric ? `"${highlightLyric}"` : `${title} — ${artist}`;

  const captions: [string, string, string] = [
    `${quoteLine} — ${title} (${artist}) #ReFourX`,
    `Bagian paling ngena dari ${title} oleh ${artist}. Lagi muter terus di ReFourX.`,
    `POV: lagi butuh jeda sebentar sambil dengerin ${title} — ${artist}.`,
  ];

  const reason = usedSyncedLyrics
    ? `Leo mendeteksi puncak chorus & lirik terpadat di ${bestStart}–${endSec} dtk.`
    : `Leo memilih zona chorus optimal (34% durasi) di ${bestStart}–${endSec} dtk.`;

  return {
    startSec: bestStart,
    endSec,
    clipLength,
    highlightLyric,
    reason,
    captions,
  };
}
