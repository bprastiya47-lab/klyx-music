import { selectAudioStreamByQuality, type StreamQuality } from '../../../lib/proxySecurity';
import type { Track } from '../../../types/music';
import { getTrackFallbackColor } from '../../../utils/colorAndLyrics';
import {
  getRankedPipedInstances,
  recordInstanceFailure,
  recordInstanceSuccess,
} from '../instanceHealth';
import { classifyTrackBadge } from '../normalize';
import { fetchJsonWithTimeout } from '../timeout';
import type { ResolvedStream, SearchOpts, SearchResult, SourceProvider } from '../types';

export const pipedProvider: SourceProvider = {
  id: 'piped-browser',
  label: 'Piped Langsung',
  priority: 90,
  isBrowserDirect: true,

  async search(query: string, opts: SearchOpts): Promise<SearchResult> {
    const limit = opts.limit || 16;
    const filter = opts.mode === 'official' ? 'music_songs' : 'all';
    const instances = getRankedPipedInstances().slice(0, 3);
    if (instances.length === 0) return { tracks: [], providerId: this.id };

    try {
      const tracks = await Promise.any(
        instances.map(async (base) => {
          const started = Date.now();
          try {
            const data = await fetchJsonWithTimeout<{
              items?: Array<{
                url?: string;
                title?: string;
                uploaderName?: string;
                duration?: number;
              }>;
            }>(
              `${base}/search?q=${encodeURIComponent(query)}&filter=${filter}`,
              3000,
              opts.signal
            );

            const valid = (data.items || [])
              .filter((it) => it.url && it.title && (it.duration ?? 0) >= 45 && (it.duration ?? 0) <= 5400)
              .slice(0, limit);

            if (valid.length === 0) throw new Error('empty');
            recordInstanceSuccess(base, Date.now() - started);

            return valid.map<Track>((it) => {
              const videoId = (it.url || '').replace(/^\/watch\?v=/, '').split('&')[0];
              const rawChannel = it.uploaderName || 'YouTube Audio';
              const artist = rawChannel.replace(/\s*-\s*Topic$/i, '').trim();
              const title = (it.title || 'Untitled').trim();
              const id = `yt-${videoId}`;
              return {
                id,
                videoId,
                title,
                artist,
                channelName: rawChannel,
                genre: filter === 'music_songs' ? 'Full Audio' : 'YouTube Audio',
                duration: it.duration || 210,
                artworkUrl: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
                artworkHdUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
                streamUrl: null,
                source: 'youtube',
                badge: classifyTrackBadge(title, artist, rawChannel),
                providerId: 'piped-browser',
                dominantColor: getTrackFallbackColor(id),
              };
            });
          } catch (err) {
            if (!opts.signal?.aborted) recordInstanceFailure(base);
            throw err;
          }
        })
      );

      return { tracks, providerId: this.id };
    } catch {
      return { tracks: [], providerId: this.id };
    }
  },

  async resolve(
    track: Track,
    quality: StreamQuality,
    signal?: AbortSignal
  ): Promise<ResolvedStream | null> {
    if (!track.videoId) return null;
    const instances = getRankedPipedInstances().slice(0, 3);
    if (instances.length === 0) return null;

    try {
      return await Promise.any(
        instances.map(async (base) => {
          const started = Date.now();
          try {
            const data = await fetchJsonWithTimeout<{
              duration?: number;
              audioStreams?: Array<{ url?: string; mimeType?: string; bitrate?: number }>;
            }>(`${base}/streams/${encodeURIComponent(track.videoId!)}`, 3000, signal);

            const chosen = selectAudioStreamByQuality(data.audioStreams || [], quality);
            if (!chosen?.url) throw new Error('no audio stream');

            recordInstanceSuccess(base, Date.now() - started);
            return {
              engine: 'html-audio' as const,
              playableUrl: chosen.url,
              directBrowserUrl: chosen.url,
              videoId: track.videoId,
              providerId: 'piped-browser',
              providerLabel: 'Piped Langsung',
              resolvedDuration: data.duration || track.duration,
              requiresDirectNoCors: true,
            };
          } catch (err) {
            if (!signal?.aborted) recordInstanceFailure(base);
            throw err;
          }
        })
      );
    } catch {
      return null;
    }
  },
};
