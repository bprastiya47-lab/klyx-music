import type { Track } from '../types/music';
import { cleanTrackTitleAndArtist } from './metadataEnricher';
import { sanitizeMetadataText, scanAudioFileMagicBytes } from './security/mediaFileGuard';
import { readSafeStorage, writeSafeStorage } from '../utils/safeStorage';

const HYBRID_TRACKS_META_KEY = 'refourx_hybrid_local_tracks_v1';
const LOCAL_TAG_OVERRIDES_KEY = 'refourx_local_tag_overrides_v1';

export type HybridTrackOrigin = 'local' | 'online';

export interface HybridTrackItem extends Track {
  origin: HybridTrackOrigin;
  folderPath?: string;
  localFileName?: string;
  mimeType?: string;
  localBlobKey?: string;
  metadataEditedAt?: number;
}

export interface LocalFolderGroup {
  folderPath: string;
  folderName: string;
  tracks: HybridTrackItem[];
  trackCount: number;
  totalDurationSec: number;
}

export interface LocalTrackMetadataOverride {
  trackId: string;
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  updatedAt: number;
}

export function isLocalHybridTrack(track: Pick<Track, 'source' | 'localBlobKey' | 'folderPath'>): boolean {
  return track.source === 'local' || Boolean(track.localBlobKey) || Boolean(track.folderPath);
}

export function toHybridTrackItem(track: Track): HybridTrackItem {
  const origin: HybridTrackOrigin = isLocalHybridTrack(track) ? 'local' : 'online';
  return {
    ...track,
    origin,
    folderPath: track.folderPath ?? (origin === 'local' ? 'Audio Lokal' : undefined),
  };
}

/**
 * Normalizes a File's relative directory path (`webkitRelativePath`) into a clean folder path.
 */
export function extractFolderPathFromFile(file: Pick<File, 'name'> & { webkitRelativePath?: string }): string {
  const rel = typeof file.webkitRelativePath === 'string' ? file.webkitRelativePath.trim() : '';
  if (!rel || !rel.includes('/')) return 'Audio Lokal';
  const parts = rel.split('/').filter(Boolean);
  if (parts.length <= 1) return 'Audio Lokal';
  return parts.slice(0, -1).join('/');
}

/**
 * Validates and wraps a local audio File into a HybridTrackItem ready to mix alongside online streams.
 */
export async function createHybridTrackFromLocalFile(
  file: File & { webkitRelativePath?: string },
  options?: { objectUrl?: string; durationSec?: number }
): Promise<{ ok: true; track: HybridTrackItem } | { ok: false; reason: string }> {
  try {
    const head = new Uint8Array(await file.slice(0, 512).arrayBuffer());
    const scan = scanAudioFileMagicBytes(head);
    if (!scan.safe) {
      return {
        ok: false,
        reason: scan.reason || 'Format berkas audio lokal tidak didukung atau rusak.',
      };
    }

    const folderPath = extractFolderPathFromFile(file);
    const rawName = sanitizeMetadataText(file.name.replace(/\.[^.]+$/, ''), 120);
    const { cleanTitle, cleanArtist } = cleanTrackTitleAndArtist(rawName, 'Audio Lokal');
    const folderSegments = folderPath.split('/').filter(Boolean);
    const inferredAlbum =
      folderSegments.length > 0 && folderSegments[folderSegments.length - 1] !== 'Audio Lokal'
        ? folderSegments[folderSegments.length - 1]
        : 'Koleksi Lokal';
    const trackId = `local-${folderPath.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 24)}-${file.name
      .replace(/[^a-zA-Z0-9]/g, '_')
      .slice(0, 32)}-${file.size}`;
    const streamUrl =
      options?.objectUrl ?? (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null);

    const track: HybridTrackItem = {
      id: trackId,
      title: cleanTitle || rawName || 'Audio Lokal',
      artist: cleanArtist || 'Audio Lokal',
      album: inferredAlbum,
      genre: `Lokal (${scan.format?.toUpperCase() || 'AUDIO'})`,
      duration: options?.durationSec ?? 210,
      artworkUrl: null,
      streamUrl,
      source: 'local',
      origin: 'local',
      folderPath,
      localFileName: file.name,
      mimeType: file.type || `audio/${scan.format || 'mpeg'}`,
      localBlobKey: trackId,
      savedAt: Date.now(),
    };

    const overrides = loadLocalTrackMetadataOverrides();
    const merged = applyLocalMetadataOverrideToTrack(track, overrides[track.id]);
    return { ok: true, track: merged };
  } catch {
    return { ok: false, reason: 'Gagal membaca berkas audio lokal.' };
  }
}

/**
 * Merges local and online tracks cleanly into a single deduplicated hybrid queue or playlist.
 */
export function mergeHybridTracks(
  primaryTracks: readonly Track[],
  secondaryTracks: readonly Track[]
): HybridTrackItem[] {
  const seen = new Set<string>();
  const result: HybridTrackItem[] = [];
  for (const track of [...primaryTracks, ...secondaryTracks]) {
    if (!track || !track.id || seen.has(track.id)) continue;
    seen.add(track.id);
    result.push(toHybridTrackItem(track));
  }
  return result;
}

/**
 * Groups local hybrid tracks by folder structure for the Folder Browser view.
 */
export function groupLocalTracksByFolder(tracks: readonly Track[]): LocalFolderGroup[] {
  const buckets = new Map<string, HybridTrackItem[]>();
  for (const raw of tracks) {
    const item = toHybridTrackItem(raw);
    const folder = (item.folderPath || 'Audio Lokal').trim() || 'Audio Lokal';
    const existing = buckets.get(folder) ?? [];
    existing.push(item);
    buckets.set(folder, existing);
  }

  const groups: LocalFolderGroup[] = [];
  for (const [folderPath, items] of buckets.entries()) {
    const segments = folderPath.split('/').filter(Boolean);
    const folderName = segments[segments.length - 1] || folderPath;
    const totalDurationSec = items.reduce((acc, t) => acc + (Number.isFinite(t.duration) ? t.duration : 0), 0);
    groups.push({
      folderPath,
      folderName,
      tracks: items,
      trackCount: items.length,
      totalDurationSec,
    });
  }

  return groups.sort((a, b) => a.folderPath.localeCompare(b.folderPath));
}

// ─── Local Metadata Tag Overrides (Title, Artist, Album, Genre) persisted via safeStorage ───

export function loadLocalTrackMetadataOverrides(): Record<string, LocalTrackMetadataOverride> {
  try {
    const raw = readSafeStorage(LOCAL_TAG_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, LocalTrackMetadataOverride>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLocalTrackMetadataOverride(
  trackId: string,
  patch: { title?: string; artist?: string; album?: string; genre?: string }
): LocalTrackMetadataOverride {
  const overrides = loadLocalTrackMetadataOverrides();
  const prev = overrides[trackId];
  const entry: LocalTrackMetadataOverride = {
    trackId,
    title:
      typeof patch.title === 'string'
        ? sanitizeMetadataText(patch.title, 120) || prev?.title
        : prev?.title,
    artist:
      typeof patch.artist === 'string'
        ? sanitizeMetadataText(patch.artist, 100) || prev?.artist
        : prev?.artist,
    album:
      typeof patch.album === 'string' ? sanitizeMetadataText(patch.album, 100) : prev?.album,
    genre:
      typeof patch.genre === 'string' ? sanitizeMetadataText(patch.genre, 60) : prev?.genre,
    updatedAt: Date.now(),
  };
  overrides[trackId] = entry;
  writeSafeStorage(LOCAL_TAG_OVERRIDES_KEY, JSON.stringify(overrides));
  return entry;
}

export function applyLocalMetadataOverrideToTrack<T extends Track>(
  track: T,
  override?: LocalTrackMetadataOverride | null
): T & { metadataEditedAt?: number } {
  if (!override) return track;
  return {
    ...track,
    title: override.title || track.title,
    artist: override.artist || track.artist,
    album: override.album !== undefined ? override.album : track.album,
    genre: override.genre || track.genre,
    metadataEditedAt: override.updatedAt,
  };
}

export function applyAllLocalMetadataOverrides<T extends Track>(tracks: readonly T[]): T[] {
  const overrides = loadLocalTrackMetadataOverrides();
  if (Object.keys(overrides).length === 0) return [...tracks];
  return tracks.map((track) => applyLocalMetadataOverrideToTrack(track, overrides[track.id]));
}

export function loadSavedHybridLocalIndex(): HybridTrackItem[] {
  try {
    const raw = readSafeStorage(HYBRID_TRACKS_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as HybridTrackItem[];
    if (!Array.isArray(parsed)) return [];
    return applyAllLocalMetadataOverrides(
      parsed.filter((t) => t && typeof t.id === 'string' && typeof t.title === 'string')
    );
  } catch {
    return [];
  }
}

export function saveHybridLocalIndex(tracks: readonly HybridTrackItem[]): HybridTrackItem[] {
  const sanitized = tracks.slice(0, 400).map((t) => ({
    ...t,
    origin: 'local' as const,
    source: 'local' as const,
    // Do not persist ephemeral blob: URLs across sessions; keep streamUrl null if blob:
    streamUrl: t.streamUrl && t.streamUrl.startsWith('blob:') ? null : t.streamUrl,
  }));
  writeSafeStorage(HYBRID_TRACKS_META_KEY, JSON.stringify(sanitized));
  return sanitized;
}
