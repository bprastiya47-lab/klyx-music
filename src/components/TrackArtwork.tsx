import React, { useEffect, useRef, useState } from 'react';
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
  'i1.sndcdn.com',
]);

function isDirectSafePublicThumbnail(urlStr: string | null | undefined): boolean {
  if (!urlStr || !urlStr.startsWith('https://')) return false;
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    return (
      DIRECT_PUBLIC_THUMB_HOSTS.has(host) ||
      host.endsWith('.ytimg.com') ||
      host.endsWith('.mzstatic.com') ||
      host.endsWith('.googleusercontent.com')
    );
  } catch {
    return false;
  }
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
  // ALL React Hooks MUST stay unconditionally at the top (Rules of Hooks — fixes React Error #300)
  // Stage 0 = primary (direct for public CDN thumbnails, proxied otherwise), Stage 1 = alternate, Stage 2 = SVG fallback
  const [fallbackStage, setFallbackStage] = useState<0 | 1 | 2>(0);
  const [localArtUrl, setLocalArtUrl] = useState<string | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const remoteUrl = preferHd
    ? track.artworkHdUrl || track.artworkUrl
    : track.artworkUrl || track.artworkHdUrl;

  const preferDirectFirst = isDirectSafePublicThumbnail(remoteUrl);

  let src: string | null = null;
  if (!extraDataSaver && fallbackStage < 2) {
    if (localArtUrl) {
      src = localArtUrl;
    } else if (remoteUrl) {
      if (remoteUrl.startsWith('/api/')) {
        src = apiUrl(remoteUrl);
      } else if (remoteUrl.startsWith('data:image/') || remoteUrl.startsWith('blob:')) {
        src = remoteUrl;
      } else if (preferDirectFirst) {
        src = fallbackStage === 0 ? remoteUrl : mediaProxyUrl(remoteUrl);
      } else {
        src = fallbackStage === 0 ? mediaProxyUrl(remoteUrl) : remoteUrl;
      }
    }
  }

  useEffect(() => {
    setFallbackStage(0);
  }, [track.id, remoteUrl]);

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

  // Immediately recognize browser-cached images so thumbnails never get stuck invisible
  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setImgLoaded(true);
    } else {
      setImgLoaded(false);
    }
  }, [src]);

  if (!src) {
    return (
      <GeometricCover
        seed={track.id}
        label={track.title}
        size={size}
        isActive={isActive}
        className={className}
      />
    );
  }

  return (
    <div
      className={`relative overflow-hidden shrink-0 ${className}`}
      style={{ backgroundColor: track.dominantColor || '#141414' }}
    >
      {!imgLoaded && (
        <GeometricCover
          seed={track.id}
          label={track.title}
          size={size}
          isActive={isActive}
          className="absolute inset-0 w-full h-full rounded-none"
        />
      )}
      <img
        ref={imgRef}
        src={src}
        alt={`${track.title} — ${track.artist}`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={() => {
          setImgLoaded(true);
          if (!localArtUrl && remoteUrl) {
            dataTracker.addArtworkLoad(remoteUrl, preferHd ? 24000 : 12000);
          }
        }}
        onError={() => {
          if (
            !localArtUrl &&
            fallbackStage === 0 &&
            remoteUrl &&
            !remoteUrl.startsWith('/api/') &&
            !remoteUrl.startsWith('data:') &&
            !remoteUrl.startsWith('blob:')
          ) {
            setFallbackStage(1);
          } else {
            setFallbackStage(2);
          }
        }}
        className="relative z-10 w-full h-full object-cover block opacity-100"
      />
    </div>
  );
};
