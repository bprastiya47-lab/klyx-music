import { mediaProxyUrl } from '../../../lib/api';
import type { StreamQuality } from '../../../lib/proxySecurity';
import type { Track } from '../../../types/music';
import { getTrackFallbackColor } from '../../../utils/colorAndLyrics';
import { classifyTrackBadge } from '../normalize';
import { fetchJsonWithTimeout } from '../timeout';
import type { ResolvedStream, SearchOpts, SearchResult, SourceProvider } from '../types';

export const archiveProvider: SourceProvider = {
  id: 'archive',
  label: 'Internet Archive Audio',
  priority: 62,
  isBrowserDirect: true,

  async search(query: string, opts: SearchOpts): Promise<SearchResult> {
    const limit = Math.min(8, opts.limit || 6);
    try {
      const q = `(${query}) AND mediatype:(audio)`;
      const url = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
        q
      )}&fl[]=identifier&fl[]=title&fl[]=creator&rows=${limit}&page=1&output=json`;

      const data = await fetchJsonWithTimeout<{
        response?: {
          docs?: Array<{
            identifier?: string;
            title?: string | string[];
            creator?: string | string[];
          }>;
        };
      }>(url, 3200, opts.signal);

      const docs = (data.response?.docs || []).filter((d) => d.identifier && d.title);
      const tracks = docs.map<Track>((d) => {
        const identifier = d.identifier!;
        const title = (Array.isArray(d.title) ? d.title[0] : d.title || 'Archive Audio').trim();
        const artist = (
          Array.isArray(d.creator) ? d.creator[0] : d.creator || 'Internet Archive'
        ).trim();
        const id = `archive-${identifier}`;
        return {
          id,
          title,
          artist,
          genre: 'Archive Audio',
          duration: 210,
          artworkUrl: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
          artworkHdUrl: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
          streamUrl: null,
          source: 'archive',
          badge: classifyTrackBadge(title, artist),
          providerId: 'archive',
          dominantColor: getTrackFallbackColor(id),
        };
      });

      return { tracks, providerId: this.id };
    } catch {
      return { tracks: [], providerId: this.id };
    }
  },

  async resolve(
    track: Track,
    _quality: StreamQuality,
    signal?: AbortSignal
  ): Promise<ResolvedStream | null> {
    if (track.source !== 'archive') return null;
    const identifier = track.id.replace(/^archive-/, '');
    if (!identifier) return null;

    try {
      const meta = await fetchJsonWithTimeout<{
        files?: Array<{ name?: string; format?: string; length?: string }>;
      }>(`https://archive.org/metadata/${encodeURIComponent(identifier)}/files`, 3200, signal);

      const audioFile = (meta.files || []).find(
        (f) => f.name && /\.(mp3|m4a|ogg)$/i.test(f.name) && !f.name.includes('_64kb')
      ) || (meta.files || []).find((f) => f.name && /\.(mp3|m4a|ogg)$/i.test(f.name));

      if (!audioFile?.name) return null;

      const rawStream = `https://archive.org/download/${encodeURIComponent(identifier)}/${encodeURIComponent(audioFile.name).replace(/%2F/g, '/')}`;
      const duration = audioFile.length ? Math.round(Number(audioFile.length)) || track.duration : track.duration;

      return {
        engine: 'html-audio',
        playableUrl: mediaProxyUrl(rawStream),
        directBrowserUrl: rawStream,
        providerId: 'archive',
        providerLabel: 'Internet Archive MP3',
        resolvedDuration: duration,
      };
    } catch {
      return null;
    }
  },
};
