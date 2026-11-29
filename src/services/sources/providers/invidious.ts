import { selectAudioStreamByQuality, type StreamQuality } from '../../../lib/proxySecurity';
import type { Track } from '../../../types/music';
import { getTrackFallbackColor } from '../../../utils/colorAndLyrics';
import {
  getRankedInvidiousInstances,
  recordInstanceFailure,
  recordInstanceSuccess,
} from '../instanceHealth';
import { classifyTrackBadge } from '../normalize';
import { fetchJsonWithTimeout } from '../timeout';
import type { ResolvedStream, SearchOpts, SearchResult, SourceProvider } from '../types';

export const invidiousProvider: SourceProvider = {
  id: 'invidious-browser',
  label: 'Invidious Langsung',
  priority: 92,
  isBrowserDirect: true,

  async search(query: string, opts: SearchOpts): Promise<SearchResult> {
    const limit = opts.limit || 16;
    const instances = getRankedInvidiousInstances().slice(0, 3);
    if (instances.length === 0) return { tracks: [], providerId: this.id };

    try {
      const tracks = await Promise.any(
        instances.map(async (base) => {
          const started = Date.now();
          try {
            const list = await fetchJsonWithTimeout<
              Array<{
                videoId?: string;
                title?: string;
                author?: string;
                lengthSeconds?: number;
              }>
            >(`${base}/api/v1/search?q=${encodeURIComponent(query)}&type=video`, 3000, opts.signal);

            const valid = (Array.isArray(list) ? list : [])
              .filter((v) => v.videoId && v.title && (v.lengthSeconds ?? 0) >= 45 && (v.lengthSeconds ?? 0) <= 5400)
              .slice(0, limit);

            if (valid.length === 0) throw new Error('empty');
            recordInstanceSuccess(base, Date.now() - started);

            return valid.map<Track>((v) => {
              const rawChannel = v.author || 'YouTube Audio';
              const artist = rawChannel.replace(/\s*-\s*Topic$/i, '').trim();
              const title = (v.title || 'Untitled').trim();
              const id = `yt-${v.videoId}`;
              return {
                id,
                videoId: v.videoId,
                title,
                artist,
                channelName: rawChannel,
                genre: 'YouTube Audio',
                duration: v.lengthSeconds || 210,
                artworkUrl: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
                artworkHdUrl: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
                streamUrl: null,
                source: 'youtube',
                badge: classifyTrackBadge(title, artist, rawChannel),
                providerId: 'invidious-browser',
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
    const instances = getRankedInvidiousInstances().slice(0, 3);
    if (instances.length === 0) return null;

    try {
      return await Promise.any(
        instances.map(async (base) => {
          const started = Date.now();
          try {
            const data = await fetchJsonWithTimeout<{
              lengthSeconds?: number;
              adaptiveFormats?: Array<{ url?: string; type?: string; bitrate?: string }>;
            }>(`${base}/api/v1/videos/${encodeURIComponent(track.videoId!)}`, 3000, signal);

            const audio = (data.adaptiveFormats || [])
              .filter((f) => f.url && f.type?.startsWith('audio/'))
              .map((f) => ({
                url: f.url,
                mimeType: f.type,
                bitrate: Number(f.bitrate || 0),
              }));
            const chosen = selectAudioStreamByQuality(audio, quality);
            if (!chosen?.url) throw new Error('no audio stream');

            recordInstanceSuccess(base, Date.now() - started);
            return {
              engine: 'html-audio' as const,
              playableUrl: chosen.url,
              directBrowserUrl: chosen.url,
              videoId: track.videoId,
              providerId: 'invidious-browser',
              providerLabel: 'Invidious Langsung',
              resolvedDuration: data.lengthSeconds || track.duration,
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
