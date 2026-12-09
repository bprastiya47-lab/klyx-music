import { searchNativeAndroidCatalog } from '../../../features/v10/voiceBot/nativeVoiceBridge';
import type { Track } from '../../../types/music';
import type { SearchOpts, SearchResult, SourceProvider } from '../types';

/**
 * ReFourX v11 Standalone Android On-Device Catalog Provider.
 * Executes YouTube search directly on-device via TaktPlayerPlugin.searchNativeCatalog
 * (NewPipeExtractor + Piped fallback inside the Android APK) with zero Vercel dependency.
 */
export const nativeAndroidCatalogProvider: SourceProvider = {
  id: 'native-android-newpipe',
  label: 'ReFourX On-Device (NewPipe)',
  priority: 0,
  isBrowserDirect: true,

  async search(query: string, opts: SearchOpts): Promise<SearchResult> {
    const clean = query.trim();
    if (!clean) {
      return { tracks: [], providerId: 'native-android-newpipe' };
    }

    const limit = Math.max(1, Math.min(25, opts.limit ?? 18));
    const items = await searchNativeAndroidCatalog(clean, limit);
    if (!items || items.length === 0) {
      return { tracks: [], providerId: 'native-android-newpipe' };
    }

    const tracks: Track[] = items
      .filter((item) => Boolean(item.videoId))
      .map((item) => {
        const hdThumb = `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`;
        return {
          id: `yt-${item.videoId}`,
          videoId: item.videoId,
          title: item.title || clean,
          artist: item.artist || 'Unknown Artist',
          genre: 'Music',
          channelName: item.artist || undefined,
          duration: typeof item.duration === 'number' && item.duration > 0 ? item.duration : 0,
          artworkUrl: item.artworkUrl || hdThumb,
          artworkHdUrl: hdThumb,
          streamUrl: null,
          source: 'youtube',
          providerId: 'native-android-newpipe',
        };
      });

    return {
      tracks,
      providerId: 'native-android-newpipe',
    };
  },
};
