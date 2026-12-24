import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getOfflineBlob } from '../db/offlineStore';
import { apiUrl, mediaProxyUrl } from '../lib/api';
import type { Track } from '../types/music';
import { dataTracker } from '../utils/dataTracker';
import { GeometricCover } from './GeometricCover';

interface TrackArtworkProps {
  track: Track;
  extraDataSaver: boolean;
  isOfflineSaved?: boolean;
  isActive?: boolean;
  preferHd?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const DIRECT_PUBLIC_THUMB_HOSTS = new Set([
  'i.scdn.co',
  'i.ytimg.com',
  'img.youtube.com',
  'lh3.googleusercontent.com',
  'is1-ssl.mzstatic.com',
  'is2-ssl.mzstatic.com',
  'is3-ssl.mzstatic.com',
  'is4-ssl.mzstatic.com',
  'is5-ssl.mzstatic.com',
  'e-cdns-images.dzcdn.net',
  'cdns-images.dzcdn.net',
  'cdn-images.dzcdn.net',
  'i1.sndcdn.com',
]);

function isDirectSafePublicThumbnail(urlStr: string | null | undefined): boolean {
  if (!urlStr || !urlStr.startsWith('https://')) return false;
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    return (
      DIRECT_PUBLIC_THUMB_HOSTS.has(host) ||
      host.endsWith('.scdn.co') ||
      host.endsWith('.ytimg.com') ||
      host.endsWith('.mzstatic.com') ||
      host.endsWith('.dzcdn.net') ||
      host.endsWith('.googleusercontent.com') ||
      host.endsWith('.audius.co') ||
      host.endsWith('.audiuscontent.com')
    );
  } catch {
    return false;
  }
}

function imageProxyUrl(targetUrl: string): string {
  const proxied = mediaProxyUrl(targetUrl);
  if (proxied.includes('/api/media-proxy') && !proxied.includes('kind=')) {
    return `${proxied}${proxied.includes('?') ? '&' : '?'}kind=image`;
  }
  return proxied;
}

/**
 * Builds an ordered list of real cover-photo URLs for a track so that if an enriched
 * metadata URL fails or is blocked, YouTube's direct `i.ytimg.com` thumbnail still rescues
 * the cover art cleanly before ever falling back to a generated cover.
 */
export function buildTrackArtworkCandidates(
  track: Pick<Track, 'id' | 'videoId' | 'artworkUrl' | 'artworkHdUrl' | 'source'>,
  preferHd = false
): string[] {
  const candidates: string[] = [];
  const pushUnique = (u?: string | null) => {
    if (!u) return;
    const trimmed = u.trim();
    if (!trimmed || candidates.includes(trimmed)) return;
    candidates.push(trimmed);
  };

  const primary = preferHd
    ? track.artworkHdUrl || track.artworkUrl
    : track.artworkUrl || track.artworkHdUrl;
  const secondary = preferHd ? track.artworkUrl : track.artworkHdUrl;

  const extractProxiedInnerUrl = (url: string): string | null => {
    try {
      const parsed = new URL(url, 'https://refourx.local');
      if (!parsed.pathname.includes('/api/media-proxy')) return null;
      const inner = parsed.searchParams.get('url');
      if (inner && /^https:\/\//i.test(inner)) return inner;
    } catch {
      // Ignore malformed URLs
    }
    return null;
  };

  const upgradeArtworkResolution = (url: string): string => {
    if (!preferHd) return url;
    if (/mzstatic\.com/i.test(url)) {
      return url.replace(/\b\d{2,3}x\d{2,3}bb\b/i, '600x600bb');
    }
    if (/dzcdn\.net/i.test(url)) {
      return url.replace(/\b(?:56x56|120x120|250x250|500x500)\b/i, '1000x1000');
    }
    return url;
  };

  const addRemoteWithOrder = (url?: string | null) => {
    if (!url) return;
    if (url.startsWith('/api/')) {
      const inner = extractProxiedInnerUrl(url);
      if (inner && isDirectSafePublicThumbnail(inner)) {
        const hdInner = upgradeArtworkResolution(inner);
        pushUnique(hdInner);
        if (hdInner !== inner) pushUnique(inner);
      }
      pushUnique(apiUrl(url));
      return;
    }
    if (url.startsWith('data:image/') || url.startsWith('blob:')) {
      pushUnique(url);
      return;
    }
    if (isDirectSafePublicThumbnail(url)) {
      const hd = upgradeArtworkResolution(url);
      pushUnique(hd);
      if (hd !== url) pushUnique(url);
    } else {
      pushUnique(imageProxyUrl(url));
      pushUnique(url);
    }
  };

  addRemoteWithOrder(primary);
  if (secondary && secondary !== primary) {
    addRemoteWithOrder(secondary);
  }

  // Always include direct YouTube thumbnail fallbacks when videoId is available.
  // Extract 11-char videoId from track.videoId, track.id (yt-/yt_), or embedded ytimg URLs.
  const extractYtId = (): string | undefined => {
    if (track.videoId && /^[A-Za-z0-9_-]{11}$/.test(track.videoId)) return track.videoId;
    const idMatch = track.id?.match(/^(?:yt[-_:])?([A-Za-z0-9_-]{11})$/);
    if (idMatch) return idMatch[1];
    for (const u of [track.artworkHdUrl, track.artworkUrl]) {
      const urlMatch = u?.match(/(?:ytimg\.com|youtube\.com)\/vi(?:_webp)?\/([A-Za-z0-9_-]{11})\//i);
      if (urlMatch) return urlMatch[1];
    }
    return undefined;
  };
  const vid = extractYtId();
  if (vid) {
    if (preferHd) {
      pushUnique(`https://i.ytimg.com/vi/${vid}/maxresdefault.jpg`);
      pushUnique(`https://i.ytimg.com/vi/${vid}/mqdefault.jpg`);
      pushUnique(`https://i.ytimg.com/vi/${vid}/hqdefault.jpg`);
      pushUnique(`https://i.ytimg.com/vi/${vid}/sddefault.jpg`);
    } else {
      pushUnique(`https://i.ytimg.com/vi/${vid}/mqdefault.jpg`);
      pushUnique(`https://i.ytimg.com/vi/${vid}/hqdefault.jpg`);
    }
  }

  // Last-resort proxy attempt for primary direct CDN URL
  if (primary && isDirectSafePublicThumbnail(primary)) {
    pushUnique(imageProxyUrl(primary));
  }

  return candidates;
}

export const TrackArtwork: React.FC<TrackArtworkProps> = ({
  track,
  extraDataSaver,
  isOfflineSaved = false,
  isActive = false,
  preferHd = false,
  size = 'sm',
  className = 'w-12 h-12 rounded-sm',
}) => {
  const trackArtSignature = `${track.id}|${track.videoId || ''}|${track.artworkUrl || ''}|${track.artworkHdUrl || ''}|${preferHd ? '1' : '0'}`;
  const [candidateState, setCandidateState] = useState<{ sig: string; idx: number }>({
    sig: trackArtSignature,
    idx: 0,
  });
  const candidateIdx = candidateState.sig === trackArtSignature ? candidateState.idx : 0;
  const advanceCandidate = () =>
    setCandidateState((prev) => ({
      sig: trackArtSignature,
      idx: (prev.sig === trackArtSignature ? prev.idx : 0) + 1,
    }));
  const [localArtUrl, setLocalArtUrl] = useState<string | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [isNonSquareImg, setIsNonSquareImg] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const remoteCandidates = useMemo(
    () => buildTrackArtworkCandidates(track, preferHd),
    [track.id, track.videoId, track.artworkUrl, track.artworkHdUrl, track.source, preferHd]
  );

  const src: string | null = useMemo(() => {
    if (extraDataSaver) return null;
    if (localArtUrl) return localArtUrl;
    if (candidateIdx < remoteCandidates.length) {
      return remoteCandidates[candidateIdx];
    }
    return null;
  }, [extraDataSaver, localArtUrl, candidateIdx, remoteCandidates]);

  useEffect(() => {
    setCandidateState({ sig: trackArtSignature, idx: 0 });
  }, [trackArtSignature]);

  // Prioritize local IndexedDB thumbnail when saved offline (0 KB network!)
  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    if (!extraDataSaver && isOfflineSaved) {
      getOfflineBlob(track.id).then((rec) => {
        if (!active) return;
        if (rec?.artworkBlob) {
          createdUrl = URL.createObjectURL(rec.artworkBlob);
          setLocalArtUrl(createdUrl);
        }
      });
    } else {
      setLocalArtUrl(null);
    }

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [extraDataSaver, isOfflineSaved, track.id]);

  const isLikelyYouTube16x9 = Boolean(
    src && /(?:i\.ytimg\.com|img\.youtube\.com)\/vi\//i.test(src)
  );

  // Immediately recognize browser-cached images so thumbnails never stay in loading shimmer
  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setImgLoaded(true);
      setIsNonSquareImg(el.naturalHeight > 0 && el.naturalWidth / el.naturalHeight > 1.2);
    } else {
      setImgLoaded(false);
      setIsNonSquareImg(false);
    }
  }, [src]);

  if (!src) {
    return (
      <GeometricCover
        seed={track.id}
        label={track.title}
        artist={track.artist}
        accentColor={track.dominantColor}
        size={size}
        isActive={isActive}
        className={className}
      />
    );
  }

  const intrinsicPx = size === 'lg' ? 320 : size === 'md' ? 160 : 48;

  return (
    <div
      className={`relative aspect-square overflow-hidden shrink-0 ${className}`}
      style={{
        backgroundColor: track.dominantColor || '#161B17',
        contain: 'layout paint',
      }}
    >
      {!imgLoaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[#181D1A] transition-opacity duration-200"
        />
      )}
      <img
        ref={imgRef}
        src={src}
        width={intrinsicPx}
        height={intrinsicPx}
        alt={`${track.title} — ${track.artist}`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={(e) => {
          const el = e.currentTarget;
          // YouTube returns a 120x90 grey stub image when maxresdefault/sddefault does not exist -> skip to next!
          if (
            !localArtUrl &&
            el.naturalWidth <= 120 &&
            el.naturalHeight <= 90 &&
            /(?:maxresdefault|sddefault)\.jpg/i.test(src)
          ) {
            advanceCandidate();
            return;
          }
          setImgLoaded(true);
          setIsNonSquareImg(el.naturalHeight > 0 && el.naturalWidth / el.naturalHeight > 1.2);
          if (!localArtUrl) {
            dataTracker.addArtworkLoad(src, preferHd ? 24000 : 12000);
          }
        }}
        onError={() => {
          if (localArtUrl) {
            setLocalArtUrl(null);
          } else {
            advanceCandidate();
          }
        }}
        className={`relative z-10 w-full h-full object-cover block transition-opacity duration-200 ${
          isLikelyYouTube16x9 || isNonSquareImg ? 'scale-[1.35]' : ''
        } ${imgLoaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </div>
  );
};
