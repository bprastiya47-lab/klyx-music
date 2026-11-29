export type NavTab = 'home' | 'search' | 'playlists' | 'offline';

export type SearchFilterMode =
  | 'all'
  | 'trending'
  | 'official'
  | 'remix'
  | 'acoustic'
  | 'instrumental';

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
    defaultQuery: 'global top music full audio',
  },
  {
    id: 'trending',
    label: 'Trending Global',
    querySuffix: 'global hits top chart',
    defaultQuery: 'global top 50 hits official audio',
  },
  {
    id: 'official',
    label: 'Rilis Resmi',
    querySuffix: 'official audio',
    defaultQuery: 'new music release official audio',
  },
  {
    id: 'remix',
    label: 'Remix & Edit',
    querySuffix: 'remix edit club mix',
    defaultQuery: 'electronic house remix club edit full',
  },
  {
    id: 'acoustic',
    label: 'Akustik & Live',
    querySuffix: 'acoustic unplugged live session',
    defaultQuery: 'acoustic unplugged live studio session',
  },
  {
    id: 'instrumental',
    label: 'Instrumental & Lo-Fi',
    querySuffix: 'instrumental lofi beats ambient',
    defaultQuery: 'lofi beats deep focus instrumental study',
  },
];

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
  source: 'youtube' | 'audius' | 'studio';
  dominantColor?: string;
  bpm?: number;
  offlineSizeBytes?: number;
  savedAt?: number;
}

export interface OfflineTrackMeta {
  id: string;
  videoId?: string;
  title: string;
  artist: string;
  album?: string;
  genre: string;
  duration: number;
  source: 'youtube' | 'audius' | 'studio';
  artworkUrl: string | null;
  artworkHdUrl?: string | null;
  streamUrl: string | null;
  dominantColor?: string;
  syncedLyricsRaw?: string | null;
  plainLyrics?: string | null;
  byteSize: number;
  hasArtworkBlob: boolean;
  savedAt: number;
}

export interface SyncedLyricLine {
  time: number;
  text: string;
}

export interface LyricsData {
  synced: SyncedLyricLine[];
  plain: string | null;
  syncedRaw?: string | null;
  instrumental?: boolean;
  fromOffline?: boolean;
}

export interface CustomPlaylist {
  id: string;
  name: string;
  description: string;
  tracks: Track[];
  createdAt: number;
  updatedAt: number;
}

export interface HomeShelf {
  id: string;
  title: string;
  subtitle: string;
  tracks: Track[];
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
    id: 'mood-acoustic-unplugged',
    indexCode: '05',
    label: 'Acoustic & Unplugged',
    subtitle: 'Rekaman intim, vokal murni, dan sesi live',
    query: 'acoustic unplugged live studio session',
    mode: 'acoustic',
    bpmRange: '74–102 BPM',
    visualStyle: 'acoustic',
  },
  {
    id: 'mood-deep-focus',
    indexCode: '06',
    label: 'Deep Focus & Beats',
    subtitle: 'Instrumental presisi, Lo-Fi, dan ritme kerja',
    query: 'deep focus lofi chill beats instrumental',
    mode: 'instrumental',
    bpmRange: '70–92 BPM',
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
  status: 'downloading' | 'error';
  errorMessage?: string;
}

export type SleepTimerMinutes = null | 15 | 30 | 60;

export interface RecognitionMatch {
  title: string;
  artist: string;
  album?: string;
  method: 'audd' | 'lrclib' | 'catalog';
  confidenceLabel: string;
  matchedSnippet?: string;
  tracks: Track[];
}
