export type NavTab = 'home' | 'search' | 'playlists' | 'offline' | 'social';

export type SearchFilterMode =
  | 'all'
  | 'trending'
  | 'official'
  | 'cover'
  | 'remix'
  | 'live'
  | 'acoustic'
  | 'lyrics'
  | 'instrumental';

export type TrackBadge = 'resmi' | 'cover' | 'remix' | 'live' | 'lirik' | 'fans';

export type TrackSource =
  | 'spotify'
  | 'youtube'
  | 'audius'
  | 'jamendo'
  | 'archive'
  | 'deezer'
  | 'itunes'
  | 'studio'
  | 'radio'
  | 'local';

export interface SearchFilterOption {
  id: SearchFilterMode;
  label: string;
  querySuffix: string;
  defaultQuery: string;
}

export const SEARCH_FILTER_OPTIONS: SearchFilterOption[] = [
  {
    id: 'all',
    label: 'Semua',
    querySuffix: '',
    defaultQuery: 'global top hits music',
  },
  {
    id: 'official',
    label: 'Resmi',
    querySuffix: 'official audio',
    defaultQuery: 'new music release official audio',
  },
  {
    id: 'cover',
    label: 'Cover',
    querySuffix: 'cover',
    defaultQuery: 'popular vocal cover song',
  },
  {
    id: 'remix',
    label: 'Remix',
    querySuffix: 'remix',
    defaultQuery: 'electronic house remix edit slowed reverb',
  },
  {
    id: 'live',
    label: 'Live',
    querySuffix: 'live performance',
    defaultQuery: 'live concert session performance music',
  },
  {
    id: 'lyrics',
    label: 'Lirik',
    querySuffix: 'lirik lyrics',
    defaultQuery: 'lagu populer lirik video',
  },
  {
    id: 'instrumental',
    label: 'Instrumental',
    querySuffix: 'instrumental karaoke',
    defaultQuery: 'instrumental karaoke popular hits',
  },
];

export type TrackImportStatus = 'pending' | 'ready' | 'review' | 'unmatched';

export interface TrackImportReviewCandidate {
  id: string;
  videoId?: string;
  title: string;
  artist: string;
  duration: number;
  artworkUrl: string | null;
  artworkHdUrl?: string | null;
  streamUrl: string | null;
  source: TrackSource;
  providerId?: string;
  score: number;
}

export interface TrackImportMeta {
  status: TrackImportStatus;
  originLabel?: string;
  isrc?: string;
  externalUri?: string;
  matchScore?: number;
  matchedBy?: 'client' | 'server' | 'manual' | 'direct';
  reviewCandidates?: TrackImportReviewCandidate[];
}

export interface Track {
  id: string;
  videoId?: string;
  title: string;
  artist: string;
  album?: string;
  genre: string;
  duration: number; // full track duration in seconds (3-60+ min)
  artworkUrl: string | null; // Compressed thumbnail
  artworkHdUrl?: string | null; // Medium HD for Now Playing
  streamUrl: string | null;
  source: TrackSource;
  badge?: TrackBadge;
  isPreviewOnly?: boolean;
  providerId?: string;
  channelName?: string;
  dominantColor?: string;
  bpm?: number;
  offlineSizeBytes?: number;
  savedAt?: number;
  importMeta?: TrackImportMeta;
  folderPath?: string;
  localFileName?: string;
  localBlobKey?: string;
  releaseYear?: number;
}

export interface OfflineTrackMeta {
  id: string;
  videoId?: string;
  title: string;
  artist: string;
  album?: string;
  genre: string;
  duration: number;
  source: TrackSource;
  badge?: TrackBadge;
  artworkUrl: string | null;
  artworkHdUrl?: string | null;
  streamUrl: string | null;
  dominantColor?: string;
  syncedLyricsRaw?: string | null;
  plainLyrics?: string | null;
  byteSize: number;
  hasArtworkBlob: boolean;
  cacheMode?: 'full-audio' | 'metadata-only';
  savedAt: number;
  lastPlayedAt?: number;
  pinned?: boolean;
}

export interface SyncedLyricLine {
  time: number;
  text: string;
}

export interface LyricsCandidate {
  id: number;
  trackName: string;
  artistName: string;
  albumName?: string;
  duration?: number;
  syncedLyrics: string | null;
  plainLyrics: string | null;
  instrumental?: boolean;
  sourceLayer: 1 | 2 | 3;
}

export interface LyricsData {
  synced: SyncedLyricLine[];
  plain: string | null;
  syncedRaw?: string | null;
  lrcDurationSec?: number | null;
  instrumental?: boolean;
  fromOffline?: boolean;
  candidates?: LyricsCandidate[];
  activeCandidateIndex?: number;
}

export type PlaylistMixTransitionMode = 'crossfade' | 'fade' | 'instant-cut';

export interface PlaylistMixTransitionConfig {
  mode: PlaylistMixTransitionMode;
  durationSec: number; // 0 to 12 seconds
  autoMixTempoMatch?: boolean;
}

export interface CustomPlaylist {
  id: string;
  name: string;
  description: string;
  tracks: Track[];
  createdAt: number;
  updatedAt: number;
  isSystemLiked?: boolean;
  importOrigin?: string;
  importNote?: string;
  sourceUrl?: string;
  lastSyncedAt?: number;
  mixTransition?: PlaylistMixTransitionConfig;
  excludeFromTaste?: boolean;
}

export interface HomeShelf {
  id: string;
  title: string;
  subtitle: string;
  tracks: Track[];
  query?: string;
  mode?: SearchFilterMode;
  regionCode?: string;
  isStudioShelf?: boolean;
  isError?: boolean;
  errorMessage?: string;
  lazyLoaded?: boolean;
}

export type ExploreVisualStyle =
  | 'charts'
  | 'electronic'
  | 'indie'
  | 'ambient'
  | 'acoustic'
  | 'focus';

export interface CuratedPromptCard {
  id: string;
  indexCode: string;
  label: string;
  subtitle: string;
  query: string;
  mode: SearchFilterMode;
  bpmRange: string;
  visualStyle: ExploreVisualStyle;
}

/**
 * 100% Globally Neutral & Universal 6 Exploration Categories
 * Focused purely on Mood, Tempo (BPM), and Global Genre Spectrum.
 */
export const EXPLORE_MOODS: CuratedPromptCard[] = [
  {
    id: 'mood-global-charts',
    indexCode: '01',
    label: 'Global Charts',
    subtitle: 'Tangga lagu paling banyak diputar di seluruh dunia',
    query: 'global top hits chart official audio',
    mode: 'trending',
    bpmRange: '98–124 BPM',
    visualStyle: 'charts',
  },
  {
    id: 'mood-electronic-club',
    indexCode: '02',
    label: 'Electronic & Club',
    subtitle: 'House, Synthwave, Remix, dan ritme energik',
    query: 'deep house synthwave electronic remix full',
    mode: 'remix',
    bpmRange: '118–136 BPM',
    visualStyle: 'electronic',
  },
  {
    id: 'mood-indie-alt',
    indexCode: '03',
    label: 'Indie & Alternative',
    subtitle: 'Eksplorasi musik independen lintas negara',
    query: 'indie alternative dream pop official audio',
    mode: 'official',
    bpmRange: '92–116 BPM',
    visualStyle: 'indie',
  },
  {
    id: 'mood-slowed-ambient',
    indexCode: '04',
    label: 'Slowed & Ambient',
    subtitle: 'Atmosfer malam santai, reverb, dan ruang sunyi',
    query: 'ambient slowed reverb atmospheric chill full',
    mode: 'remix',
    bpmRange: '64–86 BPM',
    visualStyle: 'ambient',
  },
  {
    id: 'mood-rnb-soul',
    indexCode: '05',
    label: 'Hip-Hop & R&B',
    subtitle: 'Groove modern, rap global, dan R&B populer',
    query: 'hip hop rnb top hits official audio',
    mode: 'official',
    bpmRange: '84–110 BPM',
    visualStyle: 'indie',
  },
  {
    id: 'mood-deep-focus',
    indexCode: '06',
    label: 'Pop & Viral',
    subtitle: 'Hits pop terbaru yang sedang ramai diputar',
    query: 'pop hits viral global official audio',
    mode: 'official',
    bpmRange: '96–124 BPM',
    visualStyle: 'focus',
  },
];

export type RepeatMode = 'off' | 'all' | 'one';

export type EqPresetId =
  | 'flat'
  | 'bass-boost'
  | 'vocal-clarity'
  | 'late-night'
  | 'custom';

export interface EqBandConfig {
  frequency: number;
  label: string;
  type: BiquadFilterType;
  q: number;
}

export const EQ_BANDS: EqBandConfig[] = [
  { frequency: 60, label: '60Hz', type: 'lowshelf', q: 0.7 },
  { frequency: 230, label: '230Hz', type: 'peaking', q: 1.1 },
  { frequency: 910, label: '910Hz', type: 'peaking', q: 1.1 },
  { frequency: 3600, label: '3.6kHz', type: 'peaking', q: 1.1 },
  { frequency: 14000, label: '14kHz', type: 'highshelf', q: 0.7 },
];

export interface EqPreset {
  id: Exclude<EqPresetId, 'custom'>;
  name: string;
  description: string;
  gains: [number, number, number, number, number];
}

export const EQ_PRESETS: EqPreset[] = [
  {
    id: 'flat',
    name: 'Flat',
    description: 'Respon referensi akustik netral (0 dB)',
    gains: [0, 0, 0, 0, 0],
  },
  {
    id: 'bass-boost',
    name: 'Bass Boost',
    description: 'Sub-bass dalam untuk electronic, remix & club',
    gains: [6, 3.5, 0, 1, 1.5],
  },
  {
    id: 'vocal-clarity',
    name: 'Vocal Clarity',
    description: 'Kejernihan vokal akustik & live session',
    gains: [-2, 1, 4.5, 3.5, 1],
  },
  {
    id: 'late-night',
    name: 'Late Night Lounge',
    description: 'Treble sejuk & bass lembut untuk relaksasi malam',
    gains: [2.5, 1.5, -1, -2.5, -4],
  },
];

export interface DataUsageStats {
  apiBytes: number;
  artworkBytes: number;
  streamBytes: number;
  offlineDownloadBytes: number;
  savedByLocalBytes: number;
}

export interface DownloadState {
  trackId: string;
  progress: number;
  status: 'queued' | 'downloading' | 'error';
  errorMessage?: string;
}

export type SleepTimerMinutes = null | 15 | 30 | 45 | 60 | 'end-of-track';

export interface RecognitionMatch {
  title: string;
  artist: string;
  album?: string;
  method: 'audd' | 'lrclib' | 'catalog';
  confidenceLabel: string;
  matchedSnippet?: string;
  tracks: Track[];
}
