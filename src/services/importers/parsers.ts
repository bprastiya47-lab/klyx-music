import {
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_LINE_CHARS,
  MAX_IMPORT_LINES,
  type ImportedTrackEntry,
  type ParseImportFileResult,
  type ParsedPlaylistBundle,
} from './types';

/**
 * Pure on-device playlist parsers (I2, I3, I4, I5).
 *
 * Security invariants:
 * - Zero `eval`, zero HTML rendering, strips control chars and HTML tags.
 * - Prototype-pollution guard (`__proto__`, `constructor`, `prototype`) on JSON parse.
 * - Hard limits: <= 5 MB file size, <= 5,000 rows/lines, <= 400 chars per cell/line.
 * - 100% client-side; never uploads user files to any server.
 */

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function sanitizeImportField(raw: unknown, maxLen = MAX_IMPORT_LINE_CHARS): string {
  if (typeof raw !== 'string') {
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return String(raw);
    }
    return '';
  }
  // Remove HTML tags, control characters (except spaces), and collapse whitespace
  const withoutTags = raw.replace(/<[^>]*>/g, ' ');
  // eslint-disable-next-line no-control-regex
  const withoutControl = withoutTags.replace(/[\u0000-\u001F\u007F\uFEFF]/g, ' ');
  return withoutControl.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function sanitizeIsrc(raw: unknown): string | undefined {
  const cleaned = sanitizeImportField(raw, 32)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  // Standard ISRC is 12 alphanumeric characters (CCXXXYYNNNNN)
  if (/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(cleaned)) {
    return cleaned;
  }
  return undefined;
}

/**
 * Builds a canonical deduplication & re-sync key combining ISRC (highest priority),
 * normalized title + primary artist, and ±4s duration bucket.
 */
export function buildCanonicalImportKey(entry: {
  title: string;
  artist: string;
  durationSec?: number;
  isrc?: string;
}): string {
  const isrc = sanitizeIsrc(entry.isrc);
  if (isrc) return `isrc:${isrc}`;
  const normTitle = sanitizeImportField(entry.title, 180)
    .toLowerCase()
    .replace(/\s*\([^)]*(remaster|feat|ft\.|official|video|audio|lyric|edit)[^)]*\)/gi, '')
    .replace(/\s*-\s*(remaster|radio edit|acoustic|live).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const normArtist = sanitizeImportField(entry.artist, 140)
    .toLowerCase()
    .split(/,|&|feat\.|ft\./i)[0]
    .replace(/\s+/g, ' ')
    .trim();
  const durBucket =
    typeof entry.durationSec === 'number' && entry.durationSec > 0
      ? Math.round(entry.durationSec / 5)
      : 0;
  return `norm:${normTitle}::${normArtist}::${durBucket}`;
}

export function stripUtf8Bom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function checkImportByteSize(rawText: string, byteLength?: number): string | null {
  const bytes =
    typeof byteLength === 'number'
      ? byteLength
      : typeof TextEncoder !== 'undefined'
        ? new TextEncoder().encode(rawText).byteLength
        : rawText.length * 2;
  if (bytes > MAX_IMPORT_FILE_BYTES) {
    const mb = (bytes / (1024 * 1024)).toFixed(1);
    return `Ukuran berkas (${mb} MB) melebihi batas aman 5 MB. Bagi playlist menjadi beberapa berkas lebih kecil.`;
  }
  return null;
}

function safeJsonParse(rawText: string): unknown {
  return JSON.parse(rawText, (key, value) => {
    if (DANGEROUS_KEYS.has(key)) return undefined;
    return value;
  });
}

function defaultNameFromFile(fileName: string | undefined, fallback: string): string {
  if (!fileName) return fallback;
  const base = fileName.replace(/^.*[/\\]/, '').replace(/\.[^.]+$/, '');
  const clean = sanitizeImportField(base, 80);
  return clean || fallback;
}

/**
 * RFC-4180 compliant CSV tokenizer supporting:
 * - UTF-8 BOM
 * - Double-quoted cells with escaped `""`
 * - Embedded commas, semicolons, tabs, and newlines inside quotes
 * - Auto-detected delimiter (`,`, `;`, or `\t`)
 */
export function detectCsvDelimiter(sample: string): ',' | ';' | '\t' {
  const firstLine = sample.split(/\r?\n/, 1)[0] || '';
  let inQuotes = false;
  let commas = 0;
  let semis = 0;
  let tabs = 0;
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') commas++;
      else if (ch === ';') semis++;
      else if (ch === '\t') tabs++;
    }
  }
  if (tabs >= commas && tabs >= semis && tabs > 0) return '\t';
  if (semis > commas && semis > 0) return ';';
  return ',';
}

export function tokenizeCsv(
  rawText: string,
  delimiter: ',' | ';' | '\t',
  maxRows = MAX_IMPORT_LINES + 1
): { rows: string[][]; truncated: boolean } {
  const text = stripUtf8Bom(rawText);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  let truncated = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (cell.length < MAX_IMPORT_LINE_CHARS * 2) {
          cell += ch;
        }
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') {
        i++;
      }
      row.push(cell);
      cell = '';
      if (row.some((c) => c.trim().length > 0)) {
        rows.push(row);
        if (rows.length >= maxRows) {
          truncated = i < text.length - 1;
          break;
        }
      }
      row = [];
    } else {
      if (cell.length < MAX_IMPORT_LINE_CHARS * 2) {
        cell += ch;
      }
    }
  }

  if (!truncated && (cell.length > 0 || row.length > 0)) {
    row.push(cell);
    if (row.some((c) => c.trim().length > 0)) {
      rows.push(row);
    }
  }

  return { rows, truncated };
}

function normalizeHeaderName(h: string): string {
  return sanitizeImportField(h, 80)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseDurationCell(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  // MM:SS format
  const colonMatch = trimmed.match(/^(\d{1,3}):(\d{2})$/);
  if (colonMatch) {
    const sec = Number(colonMatch[1]) * 60 + Number(colonMatch[2]);
    return sec > 0 && sec < 14_400 ? sec : undefined;
  }
  const num = Number(trimmed.replace(/[^\d.]/g, ''));
  if (!Number.isFinite(num) || num <= 0) return undefined;
  // Exportify uses milliseconds (e.g., 214560)
  if (num > 3_600) {
    return Math.round(num / 1000);
  }
  return Math.round(num);
}

/**
 * I2: Exportify & generic CSV playlist parser.
 * Recognizes official Exportify columns:
 * `Track Name`, `Artist Name(s)`, `Album Name`, `Duration (ms)`, `ISRC`, `Track URI`
 * plus common aliases (`Title`, `Track`, `Artist`, `Artists`, `Album`, `Duration`, `URI`).
 */
export function parseExportifyCsv(
  rawText: string,
  fileName?: string,
  byteLength?: number
): ParseImportFileResult {
  const sizeErr = checkImportByteSize(rawText, byteLength);
  if (sizeErr) {
    return { ok: false, playlists: [], warnings: [], error: sizeErr };
  }

  const cleanRaw = stripUtf8Bom(rawText);
  if (!cleanRaw.trim()) {
    return { ok: false, playlists: [], warnings: [], error: 'Berkas CSV kosong.' };
  }

  const delimiter = detectCsvDelimiter(cleanRaw);
  const { rows, truncated } = tokenizeCsv(cleanRaw, delimiter, MAX_IMPORT_LINES + 1);
  if (rows.length < 2) {
    return {
      ok: false,
      playlists: [],
      warnings: [],
      error: 'CSV tidak berisi baris lagu (minimal 1 baris header + 1 baris data).',
    };
  }

  const headers = rows[0].map(normalizeHeaderName);
  const findCol = (aliases: string[]): number =>
    headers.findIndex((h) => aliases.includes(h));

  const titleCol = findCol(['track name', 'track', 'title', 'song', 'song name', 'name', 'judul']);
  const artistCol = findCol([
    'artist name s',
    'artist name',
    'artist',
    'artists',
    'artis',
    'penyanyi',
  ]);
  const albumCol = findCol(['album name', 'album']);
  const durationCol = findCol([
    'duration ms',
    'track duration ms',
    'duration',
    'duration sec',
    'durasi',
    'length',
  ]);
  const isrcCol = findCol(['isrc', 'track isrc']);
  const uriCol = findCol(['track uri', 'spotify uri', 'uri', 'track id']);

  if (titleCol < 0) {
    return {
      ok: false,
      playlists: [],
      warnings: [],
      error:
        'Kolom judul lagu ("Track Name" / "Title") tidak ditemukan pada header CSV. Pastikan berkas berasal dari Exportify atau memiliki kolom judul.',
    };
  }

  const warnings: string[] = [];
  if (truncated) {
    warnings.push(`Berkas melebihi ${MAX_IMPORT_LINES} baris; hanya ${MAX_IMPORT_LINES} lagu pertama yang diambil.`);
  }

  const entries: ImportedTrackEntry[] = [];
  let skippedCount = 0;

  for (let i = 1; i < rows.length && entries.length < MAX_IMPORT_LINES; i++) {
    const r = rows[i];
    const title = sanitizeImportField(r[titleCol]);
    if (!title) {
      skippedCount++;
      continue;
    }
    const rawArtist = artistCol >= 0 ? sanitizeImportField(r[artistCol]) : '';
    // Exportify joins multiple artists with `;` or `,` — normalize `; ` to `, `
    const artist = rawArtist ? rawArtist.replace(/\s*;\s*/g, ', ') : 'Unknown Artist';
    const album = albumCol >= 0 ? sanitizeImportField(r[albumCol]) || undefined : undefined;
    const durationSec = durationCol >= 0 ? parseDurationCell(r[durationCol]) : undefined;
    const isrc = isrcCol >= 0 ? sanitizeIsrc(r[isrcCol]) : undefined;
    const externalUri = uriCol >= 0 ? sanitizeImportField(r[uriCol], 160) || undefined : undefined;

    entries.push({
      title,
      artist,
      album,
      durationSec,
      isrc,
      externalUri,
      sourceIndex: entries.length,
    });
  }

  if (entries.length === 0) {
    return {
      ok: false,
      playlists: [],
      warnings,
      error: 'Tidak ada baris lagu yang valid di berkas CSV ini.',
    };
  }

  const isExportify =
    headers.includes('track name') &&
    (headers.includes('artist name s') || headers.includes('track uri'));

  return {
    ok: true,
    playlists: [
      {
        name: defaultNameFromFile(fileName, 'Impor CSV'),
        sourceKind: 'csv',
        originLabel: isExportify
          ? 'Diimpor dari Spotify (berkas CSV Exportify)'
          : 'Diimpor dari berkas CSV',
        entries,
        warnings,
        skippedCount,
        totalRowsSeen: rows.length - 1,
        truncatedByLimit: truncated,
      },
    ],
    warnings,
  };
}

/**
 * I3: Spotify "Download your data" JSON parser (`Playlist1.json` / single playlist JSON).
 * Official GDPR export shape:
 * `{ playlists: [{ name, lastModifiedDate, description, items: [{ track: { trackName, artistName, albumName, trackUri }, episode, localTrack }] }] }`
 */
export function parseSpotifyDataJson(
  rawText: string,
  fileName?: string,
  byteLength?: number
): ParseImportFileResult {
  const sizeErr = checkImportByteSize(rawText, byteLength);
  if (sizeErr) {
    return { ok: false, playlists: [], warnings: [], error: sizeErr };
  }

  let parsed: unknown;
  try {
    parsed = safeJsonParse(stripUtf8Bom(rawText));
  } catch {
    return {
      ok: false,
      playlists: [],
      warnings: [],
      error: 'Format JSON tidak valid. Pastikan berkas tidak rusak dan berekstensi .json.',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      ok: false,
      playlists: [],
      warnings: [],
      error: 'Struktur JSON tidak dikenali sebagai daftar playlist.',
    };
  }

  const root = parsed as Record<string, unknown>;
  const rawPlaylists: Array<Record<string, unknown>> = [];

  if (Array.isArray(root.playlists)) {
    for (const item of root.playlists) {
      if (item && typeof item === 'object') {
        rawPlaylists.push(item as Record<string, unknown>);
      }
    }
  } else if (Array.isArray(root.items) || Array.isArray(root.tracks)) {
    rawPlaylists.push(root);
  } else if (Array.isArray(parsed)) {
    // Array of track objects directly
    rawPlaylists.push({
      name: defaultNameFromFile(fileName, 'Impor JSON'),
      items: parsed,
    });
  } else {
    return {
      ok: false,
      playlists: [],
      warnings: [],
      error:
        'JSON tidak memuat properti "playlists", "items", atau "tracks". Unggah berkas Playlist1.json dari unduhan data Spotify.',
    };
  }

  const playlists: ParsedPlaylistBundle[] = [];
  const globalWarnings: string[] = [];
  let totalImportedAcrossFile = 0;

  for (let pIdx = 0; pIdx < rawPlaylists.length; pIdx++) {
    const pl = rawPlaylists[pIdx];
    const plName =
      sanitizeImportField(pl.name, 90) ||
      defaultNameFromFile(fileName, `Playlist JSON ${pIdx + 1}`);
    const plDesc = sanitizeImportField(pl.description, 200) || undefined;
    const rawItems = Array.isArray(pl.items)
      ? pl.items
      : Array.isArray(pl.tracks)
        ? pl.tracks
        : [];

    const entries: ImportedTrackEntry[] = [];
    const warnings: string[] = [];
    let skippedCount = 0;
    let skippedEpisodes = 0;
    let skippedLocal = 0;
    let truncatedByLimit = false;

    for (const rawItem of rawItems) {
      if (totalImportedAcrossFile >= MAX_IMPORT_LINES) {
        truncatedByLimit = true;
        warnings.push(`Batas aman ${MAX_IMPORT_LINES} lagu per impor tercapai.`);
        break;
      }
      if (!rawItem || typeof rawItem !== 'object') {
        skippedCount++;
        continue;
      }
      const itemObj = rawItem as Record<string, unknown>;

      // Spotify GDPR export puts tracks inside `item.track`, episodes inside `item.episode`, local files in `item.localTrack`
      const trackObj =
        itemObj.track && typeof itemObj.track === 'object'
          ? (itemObj.track as Record<string, unknown>)
          : itemObj.item && typeof itemObj.item === 'object'
            ? (itemObj.item as Record<string, unknown>)
            : itemObj;

      if (!itemObj.track && itemObj.episode) {
        skippedEpisodes++;
        skippedCount++;
        continue;
      }
      if (!itemObj.track && itemObj.localTrack) {
        skippedLocal++;
        skippedCount++;
        continue;
      }

      const title = sanitizeImportField(
        trackObj.trackName ?? trackObj.name ?? trackObj.title
      );
      if (!title) {
        skippedCount++;
        continue;
      }

      let artist = '';
      if (typeof trackObj.artistName === 'string') {
        artist = sanitizeImportField(trackObj.artistName);
      } else if (typeof trackObj.artist === 'string') {
        artist = sanitizeImportField(trackObj.artist);
      } else if (Array.isArray(trackObj.artists)) {
        artist = trackObj.artists
          .map((a) =>
            typeof a === 'string'
              ? sanitizeImportField(a, 120)
              : a && typeof a === 'object'
                ? sanitizeImportField((a as Record<string, unknown>).name, 120)
                : ''
          )
          .filter(Boolean)
          .join(', ');
      }

      const album =
        sanitizeImportField(
          typeof trackObj.albumName === 'string'
            ? trackObj.albumName
            : typeof trackObj.album === 'string'
              ? trackObj.album
              : trackObj.album && typeof trackObj.album === 'object'
                ? (trackObj.album as Record<string, unknown>).name
                : ''
        ) || undefined;

      const durationMs =
        typeof trackObj.duration_ms === 'number'
          ? trackObj.duration_ms
          : typeof trackObj.durationMs === 'number'
            ? trackObj.durationMs
            : undefined;
      const durationSec =
        typeof durationMs === 'number' && durationMs > 0
          ? Math.round(durationMs / 1000)
          : typeof trackObj.duration === 'number' && trackObj.duration > 0
            ? Math.round(trackObj.duration)
            : undefined;

      const externalIds =
        trackObj.external_ids && typeof trackObj.external_ids === 'object'
          ? (trackObj.external_ids as Record<string, unknown>)
          : null;
      const isrc = sanitizeIsrc(trackObj.isrc ?? externalIds?.isrc);
      const externalUri =
        sanitizeImportField(trackObj.trackUri ?? trackObj.uri, 160) || undefined;

      entries.push({
        title,
        artist: artist || 'Unknown Artist',
        album,
        durationSec,
        isrc,
        externalUri,
        sourceIndex: entries.length,
      });
      totalImportedAcrossFile++;
    }

    if (skippedEpisodes > 0) {
      warnings.push(`${skippedEpisodes} episode podcast dilewati (hanya lagu musik).`);
    }
    if (skippedLocal > 0) {
      warnings.push(`${skippedLocal} berkas lokal perangkat lain dilewati.`);
    }

    if (entries.length > 0) {
      playlists.push({
        name: plName,
        description: plDesc,
        sourceKind: 'json',
        originLabel: 'Diimpor dari Spotify (berkas JSON)',
        entries,
        warnings,
        skippedCount,
        totalRowsSeen: rawItems.length,
        truncatedByLimit,
      });
    } else if (warnings.length > 0) {
      globalWarnings.push(`${plName}: ${warnings.join(' ')}`);
    }
  }

  if (playlists.length === 0) {
    return {
      ok: false,
      playlists: [],
      warnings: globalWarnings,
      error: 'Tidak ada lagu musik yang dapat dibaca dari berkas JSON ini.',
    };
  }

  return { ok: true, playlists, warnings: globalWarnings };
}

/**
 * Splits a single `"Artist - Title"` or `"Title — Artist"` line safely.
 * Defaults to `Artist - Title` (standard M3U / playlist convention) unless clearly numbered.
 */
function splitArtistAndTitle(rawLine: string): { title: string; artist: string } | null {
  // Strip leading numbering like "1. ", "02) ", "- ", "• "
  const cleaned = sanitizeImportField(rawLine)
    .replace(/^\s*(?:\d{1,4}[.)]\s+|[-•*]\s+)/, '')
    .trim();
  if (!cleaned) return null;

  // Match spaced separators: " - ", " — ", " – ", " | "
  const sepMatch = cleaned.match(/^(.+?)\s+(?:—|–|-|\|)\s+(.+)$/);
  if (sepMatch) {
    const left = sepMatch[1].trim();
    const right = sepMatch[2].trim();
    if (left && right) {
      return { artist: left, title: right };
    }
  }

  // Match "Title by Artist"
  const byMatch = cleaned.match(/^(.+?)\s+by\s+(.+)$/i);
  if (byMatch) {
    const left = byMatch[1].trim();
    const right = byMatch[2].trim();
    if (left && right) {
      return { title: left, artist: right };
    }
  }

  // Fallback: treat entire line as title
  return { title: cleaned, artist: 'Unknown Artist' };
}

/**
 * I4: M3U / M3U8 parser (`#EXTINF:<sec>,<Artist> - <Title>` + path fallback).
 */
export function parseM3uPlaylist(
  rawText: string,
  fileName?: string,
  byteLength?: number
): ParseImportFileResult {
  const sizeErr = checkImportByteSize(rawText, byteLength);
  if (sizeErr) {
    return { ok: false, playlists: [], warnings: [], error: sizeErr };
  }

  const lines = stripUtf8Bom(rawText).split(/\r?\n/);
  const entries: ImportedTrackEntry[] = [];
  const warnings: string[] = [];
  let skippedCount = 0;
  let truncatedByLimit = false;
  let pendingExtInf: { durationSec?: number; label: string } | null = null;
  let playlistName = defaultNameFromFile(fileName, 'Impor M3U');

  for (let i = 0; i < lines.length; i++) {
    if (entries.length >= MAX_IMPORT_LINES) {
      truncatedByLimit = true;
      warnings.push(`Batas aman ${MAX_IMPORT_LINES} baris tercapai.`);
      break;
    }
    const rawLine = lines[i].trim();
    if (!rawLine) continue;
    if (rawLine.length > MAX_IMPORT_LINE_CHARS * 4) {
      skippedCount++;
      continue;
    }

    if (rawLine.startsWith('#PLAYLIST:')) {
      const custom = sanitizeImportField(rawLine.slice('#PLAYLIST:'.length), 90);
      if (custom) playlistName = custom;
      continue;
    }

    if (rawLine.startsWith('#EXTINF:')) {
      const body = rawLine.slice('#EXTINF:'.length);
      const commaIdx = body.indexOf(',');
      if (commaIdx >= 0) {
        const durToken = body.slice(0, commaIdx).trim().split(/\s+/)[0];
        const durNum = Number(durToken);
        const durationSec =
          Number.isFinite(durNum) && durNum > 0 && durNum < 14_400
            ? Math.round(durNum)
            : undefined;
        const label = sanitizeImportField(body.slice(commaIdx + 1));
        if (label) {
          pendingExtInf = { durationSec, label };
        }
      }
      continue;
    }

    if (rawLine.startsWith('#')) {
      continue;
    }

    // Non-comment path/URL line
    if (pendingExtInf) {
      const split = splitArtistAndTitle(pendingExtInf.label);
      if (split) {
        entries.push({
          title: split.title,
          artist: split.artist,
          durationSec: pendingExtInf.durationSec,
          sourceIndex: entries.length,
        });
      } else {
        skippedCount++;
      }
      pendingExtInf = null;
      continue;
    }

    // Bare filename fallback (strip directory and audio extension)
    const fileStem = rawLine
      .replace(/^.*[/\\]/, '')
      .replace(/\.(mp3|m4a|flac|wav|ogg|opus|aac)$/i, '')
      .replace(/_/g, ' ');
    const split = splitArtistAndTitle(fileStem);
    if (split) {
      entries.push({
        title: split.title,
        artist: split.artist,
        sourceIndex: entries.length,
      });
    } else {
      skippedCount++;
    }
  }

  // Flush trailing #EXTINF without path line (common in partial exports)
  if (pendingExtInf && entries.length < MAX_IMPORT_LINES) {
    const split = splitArtistAndTitle(pendingExtInf.label);
    if (split) {
      entries.push({
        title: split.title,
        artist: split.artist,
        durationSec: pendingExtInf.durationSec,
        sourceIndex: entries.length,
      });
    }
  }

  if (entries.length === 0) {
    return {
      ok: false,
      playlists: [],
      warnings,
      error: 'Tidak ditemukan entri lagu pada berkas M3U/M3U8 ini.',
    };
  }

  return {
    ok: true,
    playlists: [
      {
        name: playlistName,
        sourceKind: 'm3u',
        originLabel: 'Diimpor dari berkas M3U',
        entries,
        warnings,
        skippedCount,
        totalRowsSeen: lines.length,
        truncatedByLimit,
      },
    ],
    warnings,
  };
}

/**
 * I4: Free-text playlist parser (one track per line: `Artist - Title`, `1. Artist - Title`, `Title — Artist`).
 * Ignores empty lines, `#` / `//` comments, and enforces line/char caps.
 */
export function parseFreeTextPlaylist(
  rawText: string,
  playlistName = 'Playlist Tempel Teks',
  byteLength?: number
): ParseImportFileResult {
  const sizeErr = checkImportByteSize(rawText, byteLength);
  if (sizeErr) {
    return { ok: false, playlists: [], warnings: [], error: sizeErr };
  }

  const lines = stripUtf8Bom(rawText).split(/\r?\n/);
  const entries: ImportedTrackEntry[] = [];
  const warnings: string[] = [];
  let skippedCount = 0;
  let truncatedByLimit = false;
  let longLineTruncated = 0;

  for (let i = 0; i < lines.length; i++) {
    if (entries.length >= MAX_IMPORT_LINES) {
      truncatedByLimit = true;
      warnings.push(`Batas aman ${MAX_IMPORT_LINES} baris tercapai; sisa baris diabaikan.`);
      break;
    }
    const raw = lines[i].trim();
    if (!raw || raw.startsWith('#') || raw.startsWith('//')) {
      continue;
    }
    if (raw.length > MAX_IMPORT_LINE_CHARS) {
      longLineTruncated++;
    }
    const split = splitArtistAndTitle(raw.slice(0, MAX_IMPORT_LINE_CHARS));
    if (!split || !split.title) {
      skippedCount++;
      continue;
    }
    entries.push({
      title: split.title,
      artist: split.artist,
      sourceIndex: entries.length,
    });
  }

  if (longLineTruncated > 0) {
    warnings.push(`${longLineTruncated} baris melebihi ${MAX_IMPORT_LINE_CHARS} karakter dan dipangkas aman.`);
  }

  if (entries.length === 0) {
    return {
      ok: false,
      playlists: [],
      warnings,
      error: 'Masukkan minimal satu baris lagu (contoh: "Tulus - Hati-Hati di Jalan").',
    };
  }

  return {
    ok: true,
    playlists: [
      {
        name: sanitizeImportField(playlistName, 90) || 'Playlist Tempel Teks',
        sourceKind: 'txt',
        originLabel: 'Diimpor dari teks tempel',
        entries,
        warnings,
        skippedCount,
        totalRowsSeen: lines.length,
        truncatedByLimit,
      },
    ],
    warnings,
  };
}

/**
 * Auto-detects format from file extension or content sniffing.
 */
export function parseImportFile(
  fileName: string,
  rawText: string,
  byteLength?: number
): ParseImportFileResult {
  const lower = fileName.toLowerCase().trim();
  if (lower.endsWith('.csv') || lower.endsWith('.tsv')) {
    return parseExportifyCsv(rawText, fileName, byteLength);
  }
  if (lower.endsWith('.json')) {
    return parseSpotifyDataJson(rawText, fileName, byteLength);
  }
  if (lower.endsWith('.m3u') || lower.endsWith('.m3u8')) {
    return parseM3uPlaylist(rawText, fileName, byteLength);
  }
  if (lower.endsWith('.txt')) {
    return parseFreeTextPlaylist(rawText, defaultNameFromFile(fileName, 'Impor Teks'), byteLength);
  }

  // Content sniff fallback
  const trimmed = stripUtf8Bom(rawText).trimStart();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return parseSpotifyDataJson(rawText, fileName, byteLength);
  }
  if (trimmed.startsWith('#EXTM3U') || trimmed.includes('#EXTINF:')) {
    return parseM3uPlaylist(rawText, fileName, byteLength);
  }
  const firstLine = trimmed.split(/\r?\n/, 1)[0] || '';
  if (/track\s*name|artist\s*name|song\s*name|title\s*[,;\t]/i.test(firstLine)) {
    return parseExportifyCsv(rawText, fileName, byteLength);
  }
  return parseFreeTextPlaylist(rawText, defaultNameFromFile(fileName, 'Impor Berkas'), byteLength);
}

/**
 * Explicit alias for `.m3u8` / `.m3u` playlist imports (UTF-8 extended M3U8).
 */
export function parseM3u8Playlist(
  rawText: string,
  fileName = 'playlist.m3u8',
  byteLength?: number
): ParseImportFileResult {
  const res = parseM3uPlaylist(rawText, fileName, byteLength);
  if (res.ok && res.playlists.length > 0 && fileName.toLowerCase().endsWith('.m3u8')) {
    res.playlists[0].originLabel = 'Diimpor dari berkas M3U8';
  }
  return res;
}

/**
 * Explicit alias for generic `.csv` playlist imports (Exportify, Apple Music, Deezer, YouTube Music).
 */
export const parseCsvPlaylist = parseExportifyCsv;

export type PublicPlaylistPlatform = 'apple_music' | 'youtube_music' | 'deezer' | 'spotify';

export interface ParsedPublicPlaylistLink {
  platform: PublicPlaylistPlatform;
  resourceType: 'playlist' | 'album' | 'track' | 'station';
  id: string;
  country?: string;
  slug?: string;
  canonicalUrl: string;
  label: string;
}

/**
 * Parses public share links from Apple Music, YouTube Music, Deezer, and Spotify
 * safely without network calls or unsafe regexes.
 */
export function parsePublicPlaylistUrl(rawUrl: string): ParsedPublicPlaylistLink | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;

    const host = parsed.hostname.toLowerCase();
    const segments = parsed.pathname.split('/').filter(Boolean);

    // 1. Apple Music (https://music.apple.com/{country}/playlist/{slug}/{pl.xxx} | /album/{slug}/{id})
    if (host === 'music.apple.com' || host === 'itunes.apple.com') {
      const country = segments[0] && /^[a-z]{2}$/i.test(segments[0]) ? segments[0].toLowerCase() : 'id';
      const offset = /^[a-z]{2}$/i.test(segments[0] || '') ? 1 : 0;
      const typeSeg = (segments[offset] || '').toLowerCase();
      if (typeSeg === 'playlist' || typeSeg === 'album' || typeSeg === 'station') {
        const lastSeg = segments[segments.length - 1] || '';
        const slug = segments.length > offset + 2 ? decodeURIComponent(segments[offset + 1]) : undefined;
        if (/^(pl\.[A-Za-z0-9._-]+|ra\.[A-Za-z0-9._-]+|\d{4,20})$/.test(lastSeg)) {
          return {
            platform: 'apple_music',
            resourceType: typeSeg,
            id: lastSeg,
            country,
            slug,
            canonicalUrl: `https://music.apple.com/${country}/${typeSeg}/${slug ? `${encodeURIComponent(slug)}/` : ''}${lastSeg}`,
            label: `Apple Music (${typeSeg})`,
          };
        }
      }
      return null;
    }

    // 2. YouTube Music & YouTube (https://music.youtube.com/playlist?list=... | watch?v=...)
    if (
      host === 'music.youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtu.be'
    ) {
      const listId = parsed.searchParams.get('list')?.trim() || '';
      if (listId && /^[A-Za-z0-9_-]{10,120}$/.test(listId)) {
        return {
          platform: 'youtube_music',
          resourceType: 'playlist',
          id: listId,
          canonicalUrl: `https://music.youtube.com/playlist?list=${encodeURIComponent(listId)}`,
          label: host === 'music.youtube.com' ? 'YouTube Music (playlist)' : 'YouTube (playlist)',
        };
      }
      const vid =
        host === 'youtu.be'
          ? (segments[0] || '').trim()
          : (parsed.searchParams.get('v') || '').trim();
      if (vid && /^[A-Za-z0-9_-]{11}$/.test(vid)) {
        return {
          platform: 'youtube_music',
          resourceType: 'track',
          id: vid,
          canonicalUrl: `https://music.youtube.com/watch?v=${vid}`,
          label: host === 'music.youtube.com' ? 'YouTube Music (track)' : 'YouTube (track)',
        };
      }
      return null;
    }

    // 3. Deezer (https://www.deezer.com/{lang?}/playlist/{id} | /album/{id} | /track/{id})
    if (host === 'deezer.com' || host === 'www.deezer.com') {
      const offset = /^[a-z]{2}$/i.test(segments[0] || '') ? 1 : 0;
      const typeSeg = (segments[offset] || '').toLowerCase();
      const idSeg = (segments[offset + 1] || '').trim();
      if (
        (typeSeg === 'playlist' || typeSeg === 'album' || typeSeg === 'track') &&
        /^\d{3,20}$/.test(idSeg)
      ) {
        return {
          platform: 'deezer',
          resourceType: typeSeg,
          id: idSeg,
          canonicalUrl: `https://www.deezer.com/${typeSeg}/${idSeg}`,
          label: `Deezer (${typeSeg})`,
        };
      }
      return null;
    }

    // 4. Spotify (https://open.spotify.com/playlist|album|track/{id})
    if (host === 'open.spotify.com') {
      const offset = segments[0]?.startsWith('intl-') ? 1 : 0;
      const typeSeg = (segments[offset] || '').toLowerCase();
      const idSeg = (segments[offset + 1] || '').trim();
      if (
        (typeSeg === 'playlist' || typeSeg === 'album' || typeSeg === 'track') &&
        /^[A-Za-z0-9]{15,32}$/.test(idSeg)
      ) {
        return {
          platform: 'spotify',
          resourceType: typeSeg,
          id: idSeg,
          canonicalUrl: `https://open.spotify.com/${typeSeg}/${idSeg}`,
          label: `Spotify (${typeSeg})`,
        };
      }
      return null;
    }

    return null;
  } catch {
    return null;
  }
}
