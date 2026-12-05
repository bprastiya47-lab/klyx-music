import type { SearchFilterMode, Track } from '../../types/music';
import type { StreamQuality } from '../../lib/proxySecurity';

export interface SearchOpts {
  mode?: SearchFilterMode;
  limit?: number;
  pageToken?: string;
  regionCode?: string;
  language?: string;
  expandUnofficial?: boolean;
  excludeArchive?: boolean;
  signal?: AbortSignal;
}

export interface SearchResult {
  tracks: Track[];
  nextPageToken?: string;
  providerId: string;
}

export interface ResolvedStream {
  engine: 'html-audio' | 'youtube-iframe';
  playableUrl?: string;
  directBrowserUrl?: string;
  videoId?: string;
  providerId: string;
  providerLabel: string;
  resolvedDuration?: number;
  requiresDirectNoCors?: boolean;
  isPreviewOnly?: boolean;
  resolvedAt?: number;
}

export interface SourceProvider {
  id: string;
  label: string;
  priority: number;
  isBrowserDirect: boolean;
  search: (query: string, opts: SearchOpts) => Promise<SearchResult>;
  resolve?: (
    track: Track,
    quality: StreamQuality,
    signal?: AbortSignal
  ) => Promise<ResolvedStream | null>;
}

export type SourceHealthStatus = 'ok' | 'degraded' | 'unconfigured' | 'down';

export interface SourceDiagnosticItem {
  id: string;
  label: string;
  scope: 'server' | 'browser';
  status: SourceHealthStatus;
  latencyMs: number;
  detail?: string;
}
