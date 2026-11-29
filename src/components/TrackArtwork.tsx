import React, { useEffect, useState } from 'react';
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

export const TrackArtwork: React.FC<TrackArtworkProps> = ({
  track,
  extraDataSaver,
  isOfflineSaved = false,
  isActive = false,
  preferHd = false,
  size = 'sm',
  className = 'w-12 h-12 rounded-sm',
}) => {
  // 0 = proxied via apiUrl('/api/media-proxy?...'), 1 = direct remoteUrl fallback, 2 = failed (SVG fallback)
  const [fallbackStage, setFallbackStage] = useState<0 | 1 | 2>(0);
  const [localArtUrl, setLocalArtUrl] = useState<string | null>(null);

  const remoteUrl = preferHd
    ? track.artworkHdUrl || track.artworkUrl
    : track.artworkUrl || track.artworkHdUrl;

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

  if (extraDataSaver || fallbackStage === 2 || (!localArtUrl && !remoteUrl)) {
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

  let src: string;
  if (localArtUrl) {
    src = localArtUrl;
  } else if (remoteUrl!.startsWith('/api/')) {
    src = apiUrl(remoteUrl!);
  } else if (fallbackStage === 0) {
    src = mediaProxyUrl(remoteUrl!);
  } else {
    src = remoteUrl!;
  }

  const [imgLoaded, setImgLoaded] = useState(false);

  useEffect(() => {
    setImgLoaded(false);
  }, [src]);

  return (
    <div
      className={`relative overflow-hidden shrink-0 ${className}`}
      style={{ backgroundColor: track.dominantColor || '#141B16' }}
    >
      <img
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
          if (!localArtUrl && fallbackStage === 0 && remoteUrl && !remoteUrl.startsWith('/api/')) {
            setFallbackStage(1);
          } else {
            setFallbackStage(2);
          }
        }}
        className={`w-full h-full object-cover block transition-opacity duration-300 ${
          imgLoaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
};
