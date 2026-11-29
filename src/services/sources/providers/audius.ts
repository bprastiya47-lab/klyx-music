import { mediaProxyUrl } from '../../../lib/api';
import type { StreamQuality } from '../../../lib/proxySecurity';
import type { Track } from '../../../types/music';
import { getTrackFallbackColor } from '../../../utils/colorAndLyrics';
import { dataTracker } from '../../../utils/dataTracker';
import { classifyTrackBadge } from '../normalize';
import { fetchWithTimeout } from '../timeout';
import type { ResolvedStream, SearchOpts, SearchResult, SourceProvider } from '../types';

export const audiusProvider: SourceProvider = {
  id: 'audius',
  label: 'Audius Open Catalog',
  priority: 72,
  isBrowserDirect: true,

  async search(query: string, opts: SearchOpts): Promise<SearchResult> {
    const limit = Math.min(16, opts.limit || 10);
    try {
      const res = await fetchWithTimeout(
        `https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(
          query
        )}&limit=${limit}&app_name=TAKT_AUDIO_LOUNGE`,
        { signal: opts.signal },
        3500
      );
      if (!res.ok) return { tracks: [], providerId: this.id };

      const text = await res.text();
      dataTracker.addApiBytes(new Blob([text]).size);
      const parsed = JSON.parse(text) as {
        data?: Array<{
          id?: string;
          title?: string;
          genre?: string;
          duration?: number;
          user?: { name?: string; handle?: string };
          artwork?: { '150x150'?: string; '480x480'?: string } | null;
        }>;
      };

      const tracks = (parsed.data || [])
        .filter((t) => t.id && t.title && (t.duration ?? 0) >= 45)
        .map<Track>((t) => {
          const id = `audius-${t.id}`;
          const title = (t.title || 'Untitled').trim();
          const artist = (t.user?.name || t.user?.handle || 'Audius Artist').trim();
          return {
            id,
            title,
            artist,
            genre: t.genre || 'Audius Indie',
            duration: t.duration || 180,
            artworkUrl: t.artwork?.['150x150'] || t.artwork?.['480x480'] || null,
            artworkHdUrl: t.artwork?.['480x480'] || t.artwork?.['150x150'] || null,
            streamUrl: `https://api.audius.co/v1/tracks/${encodeURIComponent(
              t.id!
            )}/stream?app_name=TAKT_AUDIO_LOUNGE`,
            source: 'audius',
            badge: classifyTrackBadge(title, artist),
            providerId: 'audius',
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
    if (track.source === 'audius' && track.streamUrl) {
      return {
        engine: 'html-audio',
        playableUrl: mediaProxyUrl(track.streamUrl),
        directBrowserUrl: track.streamUrl,
        providerId: 'audius',
        providerLabel: 'Audius Full MP3',
        resolvedDuration: track.duration,
      };
    }

    // Cross-source fallback: try matching title+artist on Audius
    const searchRes = await this.search(`${track.title} ${track.artist}`, {
      limit: 5,
      signal,
    });
    const normTitle = track.title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const exact = searchRes.tracks.find((cand) => {
      const cTitle = cand.title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      return (
        cTitle &&
        normTitle &&
        (cTitle.includes(normTitle.slice(0, 10)) || normTitle.includes(cTitle.slice(0, 10)))
      );
    });

    if (exact?.streamUrl) {
      return {
        engine: 'html-audio',
        playableUrl: mediaProxyUrl(exact.streamUrl),
        directBrowserUrl: exact.streamUrl,
        providerId: 'audius',
        providerLabel: 'Audius Full MP3',
        resolvedDuration: exact.duration,
      };
    }
    return null;
  },
};
