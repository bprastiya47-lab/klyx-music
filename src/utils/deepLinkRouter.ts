export type DeepLinkRoute =
  | { kind: 'track'; id: string }
  | { kind: 'playlist'; id: string }
  | { kind: 'artist'; id: string }
  | { kind: 'share-target'; query: string; url?: string }
  | { kind: 'offline' }
  | { kind: 'none' };

function cleanSegment(raw: string | undefined): string {
  if (!raw) return '';
  try {
    return decodeURIComponent(raw).replace(/[\r\n\t]+/g, ' ').trim().slice(0, 140);
  } catch {
    return raw.trim().slice(0, 140);
  }
}

/**
 * Parses clean SPA deep links (`/track/:id`, `/playlist/:id`, `/artist/:id`),
 * offline launch flags (`?offline=1` / `?tab=offline`), and PWA Web Share Target
 * query parameters (`?title=...&text=...&url=...`).
 */
export function parseAppDeepLink(urlOrPath: string): DeepLinkRoute {
  if (!urlOrPath || typeof urlOrPath !== 'string') return { kind: 'none' };
  let pathname = '';
  let searchParams: URLSearchParams;

  try {
    const parsed = urlOrPath.startsWith('http://') || urlOrPath.startsWith('https://')
      ? new URL(urlOrPath)
      : new URL(urlOrPath.startsWith('/') ? urlOrPath : `/${urlOrPath}`, 'https://refourx.vercel.app');
    pathname = parsed.pathname.replace(/\/+$/, '');
    searchParams = parsed.searchParams;
  } catch {
    return { kind: 'none' };
  }

  const trackMatch = pathname.match(/^\/track\/([^/]+)$/i);
  if (trackMatch) {
    const id = cleanSegment(trackMatch[1]);
    if (id) return { kind: 'track', id };
  }

  const playlistMatch = pathname.match(/^\/playlist\/([^/]+)$/i);
  if (playlistMatch) {
    const id = cleanSegment(playlistMatch[1]);
    if (id) return { kind: 'playlist', id };
  }

  const artistMatch = pathname.match(/^\/artist\/([^/]+)$/i);
  if (artistMatch) {
    const id = cleanSegment(artistMatch[1]);
    if (id) return { kind: 'artist', id };
  }

  if (searchParams.get('offline') === '1' || searchParams.get('tab') === 'offline') {
    return { kind: 'offline' };
  }

  const sharedTitle = cleanSegment(searchParams.get('title') || undefined);
  const sharedText = cleanSegment(searchParams.get('text') || undefined);
  const sharedUrl = cleanSegment(searchParams.get('url') || undefined);
  if (sharedTitle || sharedText || sharedUrl) {
    const combined = [sharedTitle, sharedText].filter(Boolean).join(' ').trim() || sharedUrl;
    return {
      kind: 'share-target',
      query: combined.slice(0, 140),
      url: sharedUrl || undefined,
    };
  }

  return { kind: 'none' };
}
