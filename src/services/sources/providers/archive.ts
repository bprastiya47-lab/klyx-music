import { mediaProxyUrl } from '../../../lib/api';
import type { StreamQuality } from '../../../lib/proxySecurity';
import type { Track } from '../../../types/music';
import { getTrackFallbackColor } from '../../../utils/colorAndLyrics';
import { classifyTrackBadge } from '../normalize';
import { fetchJsonWithTimeout } from '../timeout';
import type { ResolvedStream, SearchOpts, SearchResult, SourceProvider } from '../types';

import { isNonMusicBroadcastOrJunk } from '../../../utils/homeCuration';

const EXCLUDED_ARCHIVE_COLLECTIONS = new Set([
  'tvnews',
  'radio',
  'podcasts',
  'librivoxaudio',
  'voiceofamerica',
  'newsandpublicaffairs',
  'democracy_now',
  'spokenword',
  'audio_bookspoetry',
  'audio_religion',
  'audio_news',
  'audio_tech',
  'oldtimeradio',
  'etree_interviews',
]);

function parseArchiveDuration(raw?: string | number | string[]): number | null {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val);
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) return Math.round(Number(trimmed));
  const parts = trimmed.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 2) return Math.round(parts[0] * 60 + parts[1]);
  if (parts.length === 3) return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
  return null;
}

export const archiveProvider: SourceProvider = {
  id: 'archive',
  label: 'Internet Archive Audio',
  priority: 62,
  isBrowserDirect: true,

  async search(query: string, opts: SearchOpts): Promise<SearchResult> {
    const limit = Math.min(8, opts.limit || 6);
    try {
      const q = `(${query}) AND mediatype:(audio) AND NOT collection:(tvnews OR radio OR podcasts OR librivoxaudio OR voiceofamerica OR newsandpublicaffairs OR democracy_now OR spokenword OR audio_bookspoetry OR audio_religion OR audio_news OR oldtimeradio)`;
      const url = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
        q
      )}&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=collection&fl[]=length&rows=${Math.min(16, limit * 2)}&page=1&output=json`;

      const data = await fetchJsonWithTimeout<{
        response?: {
          docs?: Array<{
            identifier?: string;
            title?: string | string[];
            creator?: string | string[];
            collection?: string | string[];
            length?: string | number | string[];
          }>;
        };
      }>(url, 3200, opts.signal);

      const docs = (data.response?.docs || []).filter((d) => d.identifier && d.title);
      const tracks: Track[] = [];

      for (const d of docs) {
        if (tracks.length >= limit) break;
        const identifier = d.identifier!;
        const title = (Array.isArray(d.title) ? d.title[0] : d.title || 'Archive Audio').trim();
        const artist = (
          Array.isArray(d.creator) ? d.creator[0] : d.creator || 'Internet Archive'
        ).trim();

        const collections = (
          Array.isArray(d.collection) ? d.collection : d.collection ? [d.collection] : []
        ).map((c) => c.toLowerCase());
        if (collections.some((c) => EXCLUDED_ARCHIVE_COLLECTIONS.has(c))) {
          continue;
        }

        const parsedDuration = parseArchiveDuration(d.length);
        if (parsedDuration !== null && (parsedDuration > 600 || parsedDuration < 20)) {
          continue;
        }

        if (isNonMusicBroadcastOrJunk({ title, artist, genre: 'Archive Audio' })) {
          continue;
        }

        const id = `archive-${identifier}`;
        tracks.push({
          id,
          title,
          artist,
          genre: 'Archive Audio',
          duration: parsedDuration ?? 210,
          artworkUrl: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
          artworkHdUrl: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
          streamUrl: null,
          source: 'archive',
          badge: classifyTrackBadge(title, artist),
          providerId: 'archive',
          dominantColor: getTrackFallbackColor(id),
        });
      }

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
