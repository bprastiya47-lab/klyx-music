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

  const addRemoteWithOrder = (url?: string | null) => {
    if (!url) return;
    if (url.startsWith('/api/')) {
      pushUnique(apiUrl(url));
      return;
    }
    if (url.startsWith('data:image/') || url.startsWith('blob:')) {
      pushUnique(url);
      return;
    }
    if (isDirectSafePublicThumbnail(url)) {
      pushUnique(url);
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
  // Prefer maxresdefault/mqdefault (clean 16:9 without baked-in black bars) before hqdefault (4:3 letterboxed).
  const vid =
    track.videoId ||
    (track.id?.startsWith('yt-') && track.id.length === 14 ? track.id.slice(3) : undefined);
  if (vid && /^[A-Za-z0-9_-]{11}$/.test(vid)) {
    if (preferHd) {
      pushUnique(`https://i.ytimg.com/vi/${vid}/maxresdefault.jpg`);
      pushUnique(`https://i.ytimg.com/vi/${vid}/mqdefault.jpg`);
      pushUnique(`https://i.ytimg.com/vi/${vid}/hqdefault.jpg`);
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
  const [candidateIdx, setCandidateIdx] = useState(0);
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
    setCandidateIdx(0);
  }, [track.id, track.artworkUrl, track.artworkHdUrl, track.videoId, preferHd]);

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

  return (
    <div
      className={`relative overflow-hidden shrink-0 ${className}`}
      style={{ backgroundColor: track.dominantColor || '#18181B' }}
    >
      {!imgLoaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[#1B1B1F] animate-pulse"
        />
      )}
      <img
        ref={imgRef}
        src={src}
        alt={`${track.title} — ${track.artist}`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={(e) => {
          const el = e.currentTarget;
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
            setCandidateIdx((prev) => prev + 1);
          }
        }}
        className={`relative z-10 w-full h-full object-cover block transition-opacity duration-200 ${
          isLikelyYouTube16x9 || isNonSquareImg ? 'scale-[1.35]' : ''
        } ${imgLoaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </div>
  );
};
