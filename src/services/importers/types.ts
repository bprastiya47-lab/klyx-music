/**
 * Playlist Import Hub shared types & security limits (I1–I12).
 * Metadata-only: never stores or downloads Spotify audio streams.
 */

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB (I5)
export const MAX_IMPORT_LINES = 5_000; // 5,000 rows/lines (I5)
export const MAX_IMPORT_LINE_CHARS = 400; // 400 chars per line (I5)

export type ImportSourceKind =
  | 'csv'
  | 'json'
  | 'm3u'
  | 'txt'
  | 'public_link'
  | 'spotify_api';

export interface ImportedTrackEntry {
  /** Normalized metadata fields */
  title: string;
  artist: string;
  album?: string;
  /** Duration in seconds (optional) */
  durationSec?: number;
  /** International Standard Recording Code if available (e.g. Exportify CSV) */
  isrc?: string;
  /** Original URI/ID for deduplication/debugging (metadata only) */
  externalUri?: string;
  /** Optional cover art URL from public metadata */
  artworkUrl?: string;
  /** Original 0-based order index */
  sourceIndex: number;
}

export interface ParsedPlaylistBundle {
  name: string;
  description?: string;
  sourceKind: ImportSourceKind;
  originLabel: string;
  entries: ImportedTrackEntry[];
  warnings: string[];
  skippedCount: number;
  totalRowsSeen: number;
  truncatedByLimit: boolean;
}

export interface ParseImportFileResult {
  ok: boolean;
  playlists: ParsedPlaylistBundle[];
  warnings: string[];
  error?: string;
}
