import { BRAND } from '../../../brand/brand';
import { apiUrl, mediaProxyUrl } from '../../../lib/api';
import type { StreamQuality } from '../../../lib/proxySecurity';
import type { Track } from '../../../types/music';
import { getTrackFallbackColor } from '../../../utils/colorAndLyrics';
import { dataTracker } from '../../../utils/dataTracker';
import { classifyTrackBadge } from '../normalize';
import { fetchWithTimeout } from '../timeout';
import type { ResolvedStream, SearchOpts, SearchResult, SourceProvider } from '../types';

export const serverCatalogProvider: SourceProvider = {
  id: 'server-catalog',
  label: `Katalog Server ${BRAND.name}`,
  priority: 95,
  isBrowserDirect: false,

  async search(query: string, opts: SearchOpts): Promise<SearchResult> {
    const params = new URLSearchParams({
      q: query,
      mode: opts.mode || 'all',
      limit: String(opts.limit || 18),
    });
    if (opts.regionCode && opts.regionCode !== 'GLOBAL') {
      params.set('regionCode', opts.regionCode);
    }
    if (opts.language) {
      params.set('lang', opts.language);
    }
    if (opts.pageToken) {
      params.set('pageToken', opts.pageToken);
    }

    try {
      const res = await fetchWithTimeout(
        apiUrl(`/api/catalog/search?${params.toString()}`),
        { signal: opts.signal },
        5000
      );
      if (!res.ok) return { tracks: [], providerId: this.id };

      const text = await res.text();
      dataTracker.addApiBytes(new Blob([text]).size);
      const parsed = JSON.parse(text) as {
        tracks?: Track[];
        nextPageToken?: string;
        source?: string;
      };

      const tracks = (parsed.tracks || []).map((t) => ({
        ...t,
        badge: t.badge || classifyTrackBadge(t.title, t.artist, t.channelName),
        providerId: t.providerId || parsed.source || 'server-catalog',
        dominantColor: t.dominantColor || getTrackFallbackColor(t.id),
      }));

      return {
        tracks,
        nextPageToken: parsed.nextPageToken,
        providerId: parsed.source || this.id,
      };
    } catch {
      return { tracks: [], providerId: this.id };
    }
  },

  async resolve(
    track: Track,
    quality: StreamQuality,
    signal?: AbortSignal
  ): Promise<ResolvedStream | null> {
    const params = new URLSearchParams({
      title: track.title,
      artist: track.artist,
      quality,
    });
    if (track.videoId) params.set('videoId', track.videoId);

    try {
      const res = await fetchWithTimeout(
        apiUrl(`/api/resolve-full-stream?${params.toString()}`),
        { signal },
        3500
      );
      if (!res.ok) return null;

      const data = (await res.json()) as {
        mode?: 'direct-audio' | 'youtube-iframe';
        streamUrl?: string;
        videoId?: string;
        duration?: number;
        providerLabel?: string;
      };

      if (data.mode === 'direct-audio' && data.streamUrl) {
        return {
          engine: 'html-audio',
          playableUrl: mediaProxyUrl(data.streamUrl),
          directBrowserUrl: data.streamUrl,
          videoId: track.videoId,
          providerId: 'server-resolve',
          providerLabel: data.providerLabel || `Stream Server ${BRAND.name}`,
          resolvedDuration: data.duration || track.duration,
        };
      }

      return null;
    } catch {
      return null;
    }
  },
};

export const metadataEnrichmentProvider: SourceProvider = {
  id: 'metadata-catalog',
  label: 'Deezer / iTunes Metadata',
  priority: 40,
  isBrowserDirect: false,

  async search(query: string, opts: SearchOpts): Promise<SearchResult> {
    try {
      const res = await fetchWithTimeout(
        apiUrl(`/api/catalog/metadata?q=${encodeURIComponent(query)}&limit=${Math.min(12, opts.limit || 10)}`),
        { signal: opts.signal },
        3800
      );
      if (!res.ok) return { tracks: [], providerId: this.id };

      const text = await res.text();
      dataTracker.addApiBytes(new Blob([text]).size);
      const parsed = JSON.parse(text) as { tracks?: Track[] };

      const tracks = (parsed.tracks || []).map((t) => ({
        ...t,
        isPreviewOnly: true,
        badge: t.badge || classifyTrackBadge(t.title, t.artist),
        providerId: t.providerId || t.source,
        dominantColor: t.dominantColor || getTrackFallbackColor(t.id),
      }));

      return { tracks, providerId: this.id };
    } catch {
      return { tracks: [], providerId: this.id };
    }
  },
};
