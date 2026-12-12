/**
 * S16: Anti-Malware Local Audio & Playlist Import Guard.
 * Enforces strict magic bytes validation (rejects PE/EXE, ELF, Mach-O, scripts, HTML, SVG, polyglots)
 * and sanitizes all ID3/Vorbis/LRC/M3U/CSV metadata against XSS & path traversal.
 */

export type VerifiedAudioFormat = 'mp3' | 'flac' | 'wav' | 'ogg' | 'm4a' | 'webm';

export interface MagicByteScanResult {
  safe: boolean;
  format?: VerifiedAudioFormat;
  reason?: string;
}

const DANGEROUS_TEXT_SIGNATURES = [
  '<!doctype',
  '<html',
  '<script',
  '<svg',
  '<?xml',
  '#!/',
  'javascript:',
  'data:',
  'vbscript:',
  'eval(',
];

function asciiSlice(bytes: Uint8Array, start: number, end: number): string {
  let out = '';
  const limit = Math.min(bytes.length, end);
  for (let i = start; i < limit; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

/**
 * Inspects file header bytes to verify genuine audio format and block malware/polyglots.
 */
export function scanAudioFileMagicBytes(bytes: Uint8Array): MagicByteScanResult {
  if (!bytes || bytes.length < 12) {
    return { safe: false, reason: 'Berkas terlalu kecil atau rusak (< 12 byte).' };
  }

  // 1. Explicitly block executable binary signatures (PE/MZ, ELF, Mach-O, ZIP/APK/JAR)
  if (bytes[0] === 0x4d && bytes[1] === 0x5a) {
    return { safe: false, reason: 'Ditolak (S16): Berkas executable Windows (PE/MZ) terdeteksi.' };
  }
  if (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) {
    return { safe: false, reason: 'Ditolak (S16): Berkas executable ELF terdeteksi.' };
  }
  if (
    (bytes[0] === 0xcf && bytes[1] === 0xfa && bytes[2] === 0xed && bytes[3] === 0xfe) ||
    (bytes[0] === 0xfe && bytes[1] === 0xed && bytes[2] === 0xfa && bytes[3] === 0xcf)
  ) {
    return { safe: false, reason: 'Ditolak (S16): Berkas executable Mach-O terdeteksi.' };
  }

  // 2. Block HTML / SVG / Script polyglots in first 512 bytes
  const headText = asciiSlice(bytes, 0, 512).toLowerCase();
  for (const sig of DANGEROUS_TEXT_SIGNATURES) {
    if (headText.includes(sig)) {
      return { safe: false, reason: `Ditolak (S16): Pola aktif/polyglot "${sig}" terdeteksi.` };
    }
  }

  // 3. Verify positive audio container magic bytes
  if (asciiSlice(bytes, 0, 4) === 'fLaC') return { safe: true, format: 'flac' };
  if (asciiSlice(bytes, 0, 4) === 'RIFF' && asciiSlice(bytes, 8, 12) === 'WAVE') {
    return { safe: true, format: 'wav' };
  }
  if (asciiSlice(bytes, 0, 4) === 'OggS') return { safe: true, format: 'ogg' };
  if (asciiSlice(bytes, 4, 8) === 'ftyp') return { safe: true, format: 'm4a' };
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return { safe: true, format: 'webm' };
  }
  if (asciiSlice(bytes, 0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) {
    return { safe: true, format: 'mp3' };
  }

  return { safe: false, reason: 'Ditolak (S16): Header berkas tidak cocok dengan format audio yang didukung.' };
}

export type VerifiedImageFormat = 'jpeg' | 'png' | 'webp';

export interface ImageMagicScanResult {
  safe: boolean;
  format?: VerifiedImageFormat;
  reason?: string;
}

/**
 * S16: Validates uploaded avatar/media image magic bytes (JPG/PNG/WebP only).
 * Blocks executables (PE/ELF/Mach-O) and HTML/SVG/Script polyglots.
 */
export function scanImageFileMagicBytes(bytes: Uint8Array): ImageMagicScanResult {
  if (!bytes || bytes.length < 12) {
    return { safe: false, reason: 'Berkas gambar terlalu kecil atau rusak.' };
  }

  if (bytes[0] === 0x4d && bytes[1] === 0x5a) {
    return { safe: false, reason: 'Berkas executable tidak diizinkan.' };
  }
  if (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) {
    return { safe: false, reason: 'Berkas executable tidak diizinkan.' };
  }
  if (
    (bytes[0] === 0xcf && bytes[1] === 0xfa && bytes[2] === 0xed && bytes[3] === 0xfe) ||
    (bytes[0] === 0xfe && bytes[1] === 0xed && bytes[2] === 0xfa && bytes[3] === 0xcf)
  ) {
    return { safe: false, reason: 'Berkas executable tidak diizinkan.' };
  }

  const headText = asciiSlice(bytes, 0, 512).toLowerCase();
  for (const sig of DANGEROUS_TEXT_SIGNATURES) {
    if (headText.includes(sig)) {
      return { safe: false, reason: 'Format gambar tidak aman atau mengandung skrip aktif.' };
    }
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { safe: true, format: 'jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { safe: true, format: 'png' };
  }
  // WebP: RIFF....WEBP
  if (asciiSlice(bytes, 0, 4) === 'RIFF' && asciiSlice(bytes, 8, 12) === 'WEBP') {
    return { safe: true, format: 'webp' };
  }

  return { safe: false, reason: 'Hanya gambar JPG, PNG, atau WebP yang didukung.' };
}

/**
 * Sanitizes untrusted ID3/Vorbis/LRC/M3U metadata strings against XSS, control chars, and traversal.
 */
export function sanitizeMetadataText(raw: unknown, maxLen = 160): string {
  if (typeof raw !== 'string') return '';
  // Remove control chars and all angle brackets outright (zero HTML tag possibility)
  let out = raw.replace(/[\u0000-\u001f\u007f<>]/g, ' ');
  // Remove dangerous URI schemes (javascript:, data:, vbscript:) & path traversal iteratively
  const dangerousSchemes = ['javascript:', 'data:', 'vbscript:'];
  let changed = true;
  while (changed) {
    changed = false;
    const lower = out.toLowerCase();
    for (const scheme of dangerousSchemes) {
      const idx = lower.indexOf(scheme);
      if (idx >= 0) {
        out = out.slice(0, idx) + out.slice(idx + scheme.length);
        changed = true;
        break;
      }
    }
    if (!changed && (out.includes('../') || out.includes('..\\'))) {
      out = out.split('../').join('').split('..\\').join('');
      changed = true;
    }
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export interface ImportedPlaylistEntry {
  title: string;
  artist: string;
  durationSec: number;
}

/**
 * Safely parses M3U/M3U8 playlists (text metadata only — never trusts arbitrary local paths or http URLs).
 */
export function parseM3uPlaylistSafe(content: string): ImportedPlaylistEntry[] {
  if (!content || content.length > 2 * 1024 * 1024) return [];
  const lines = content.split(/\r?\n/);
  const entries: ImportedPlaylistEntry[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('#EXTINF:')) continue;
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx < 0) continue;
    const durRaw = Number(trimmed.slice('#EXTINF:'.length, commaIdx).split(' ')[0]);
    const label = sanitizeMetadataText(trimmed.slice(commaIdx + 1), 200);
    if (!label) continue;
    const parts = label.split(/\s+-\s+/);
    const artist = parts.length >= 2 ? sanitizeMetadataText(parts[0], 100) : 'Unknown Artist';
    const title = parts.length >= 2 ? sanitizeMetadataText(parts.slice(1).join(' - '), 140) : label;
    entries.push({
      title: title || 'Untitled',
      artist: artist || 'Unknown Artist',
      durationSec: Number.isFinite(durRaw) && durRaw > 0 ? Math.min(7200, Math.round(durRaw)) : 200,
    });
    if (entries.length >= 500) break;
  }
  return entries;
}

export function exportM3uPlaylist(
  tracks: Array<{ title: string; artist: string; duration: number; id: string }>
): string {
  const lines = ['#EXTM3U'];
  for (const t of tracks) {
    const safeArtist = sanitizeMetadataText(t.artist, 100);
    const safeTitle = sanitizeMetadataText(t.title, 140);
    const dur = Math.max(0, Math.round(t.duration || 0));
    lines.push(`#EXTINF:${dur},${safeArtist} - ${safeTitle}`);
    lines.push(`takt://track/${encodeURIComponent(t.id)}`);
  }
  return lines.join('\n');
}

export function exportCsvPlaylist(
  tracks: Array<{ title: string; artist: string; album?: string; duration: number }>
): string {
  const esc = (v: string) => {
    const clean = sanitizeMetadataText(v, 180).replace(/^[=+\-@]/, "'$&");
    return `"${clean.replace(/"/g, '""')}"`;
  };
  const rows = ['Title,Artist,Album,DurationSec'];
  for (const t of tracks) {
    rows.push(`${esc(t.title)},${esc(t.artist)},${esc(t.album || '')},${Math.round(t.duration || 0)}`);
  }
  return rows.join('\n');
}

// =============================================================================
// SPRINT 5C: CLIENT-SIDE EXIF & PRIVACY METADATA STRIPPER (JPEG / PNG)
// =============================================================================

export interface ExifStripResult {
  safe: boolean;
  format?: VerifiedImageFormat;
  bytes?: Uint8Array;
  strippedBytes: number;
  removedMetadata: boolean;
  reason?: string;
}

function concatChunks(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/**
 * Strips EXIF (APP1), IPTC (APP13), and Comment (COM) segments from a JPEG byte stream
 * so GPS coordinates, camera serial numbers, and timestamps never leave the device.
 */
export function stripJpegExifSegments(bytes: Uint8Array): { bytes: Uint8Array; strippedBytes: number } {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return { bytes, strippedBytes: 0 };
  }
  const kept: Uint8Array[] = [bytes.slice(0, 2)]; // SOI
  let pos = 2;
  let strippedBytes = 0;

  while (pos + 1 < bytes.length) {
    if (bytes[pos] !== 0xff) {
      kept.push(bytes.slice(pos));
      break;
    }
    // Skip fill bytes 0xFF
    let markerPos = pos + 1;
    while (markerPos < bytes.length && bytes[markerPos] === 0xff) {
      markerPos += 1;
    }
    if (markerPos >= bytes.length) break;
    const marker = bytes[markerPos];

    // EOI (0xD9) or SOS (0xDA): copy remainder verbatim
    if (marker === 0xd9) {
      kept.push(bytes.slice(pos, markerPos + 1));
      break;
    }
    if (marker === 0xda) {
      kept.push(bytes.slice(pos));
      break;
    }
    // Standalone markers (RST0..RST7, TEM) have no length field
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      kept.push(bytes.slice(pos, markerPos + 1));
      pos = markerPos + 1;
      continue;
    }

    if (markerPos + 2 >= bytes.length) {
      kept.push(bytes.slice(pos));
      break;
    }
    const segLen = (bytes[markerPos + 1] << 8) | bytes[markerPos + 2];
    const segEnd = markerPos + 1 + segLen;
    if (segLen < 2 || segEnd > bytes.length) {
      kept.push(bytes.slice(pos));
      break;
    }

    // Drop APP1 (EXIF/XMP: 0xE1), APP13 (IPTC: 0xED), COM (Comment: 0xFE)
    const shouldStrip = marker === 0xe1 || marker === 0xed || marker === 0xfe;
    if (shouldStrip) {
      strippedBytes += segEnd - pos;
    } else {
      kept.push(bytes.slice(pos, segEnd));
    }
    pos = segEnd;
  }

  return { bytes: concatChunks(kept), strippedBytes };
}

const STRIPPABLE_PNG_CHUNKS = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME']);

/**
 * Strips EXIF & textual metadata chunks (eXIf, tEXt, iTXt, zTXt, tIME) from PNG files.
 */
export function stripPngMetadataChunks(bytes: Uint8Array): { bytes: Uint8Array; strippedBytes: number } {
  if (bytes.length < 8) return { bytes, strippedBytes: 0 };
  const kept: Uint8Array[] = [bytes.slice(0, 8)];
  let pos = 8;
  let strippedBytes = 0;

  while (pos + 12 <= bytes.length) {
    const chunkLen =
      ((bytes[pos] << 24) >>> 0) +
      (bytes[pos + 1] << 16) +
      (bytes[pos + 2] << 8) +
      bytes[pos + 3];
    const chunkType = asciiSlice(bytes, pos + 4, pos + 8);
    const totalChunkLen = 12 + chunkLen;
    if (pos + totalChunkLen > bytes.length) {
      kept.push(bytes.slice(pos));
      break;
    }

    if (STRIPPABLE_PNG_CHUNKS.has(chunkType)) {
      strippedBytes += totalChunkLen;
    } else {
      kept.push(bytes.slice(pos, pos + totalChunkLen));
    }
    pos += totalChunkLen;
    if (chunkType === 'IEND') break;
  }

  return { bytes: concatChunks(kept), strippedBytes };
}

/**
 * Validates image magic bytes AND strips EXIF/GPS/text metadata client-side prior to upload.
 */
export function stripImageExifBytes(bytes: Uint8Array): ExifStripResult {
  const scan = scanImageFileMagicBytes(bytes);
  if (!scan.safe || !scan.format) {
    return {
      safe: false,
      strippedBytes: 0,
      removedMetadata: false,
      reason: scan.reason,
    };
  }

  if (scan.format === 'jpeg') {
    const res = stripJpegExifSegments(bytes);
    return {
      safe: true,
      format: 'jpeg',
      bytes: res.bytes,
      strippedBytes: res.strippedBytes,
      removedMetadata: res.strippedBytes > 0,
    };
  }

  if (scan.format === 'png') {
    const res = stripPngMetadataChunks(bytes);
    return {
      safe: true,
      format: 'png',
      bytes: res.bytes,
      strippedBytes: res.strippedBytes,
      removedMetadata: res.strippedBytes > 0,
    };
  }

  return {
    safe: true,
    format: scan.format,
    bytes,
    strippedBytes: 0,
    removedMetadata: false,
  };
}

