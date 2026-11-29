import React, { useEffect, useState } from 'react';
import { getOfflineBlob } from '../db/offlineStore';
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
  className = 'w-12 h-12 rounded-lg',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [localArtUrl, setLocalArtUrl] = useState<string | null>(null);

  const remoteUrl = preferHd
    ? track.artworkHdUrl || track.artworkUrl
    : track.artworkUrl || track.artworkHdUrl;

  useEffect(() => {
    setImgFailed(false);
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

  if (extraDataSaver || imgFailed || (!localArtUrl && !remoteUrl)) {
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

  const src = localArtUrl || remoteUrl!;

  return (
    <div
      className={`relative overflow-hidden bg-[#14161B] shrink-0 ${className}`}
    >
      <img
        src={src}
        alt={`${track.title} — ${track.artist}`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={() => {
          if (!localArtUrl && remoteUrl) {
            dataTracker.addArtworkLoad(remoteUrl, preferHd ? 24000 : 12000);
          }
        }}
        onError={() => setImgFailed(true)}
        className="w-full h-full object-cover block"
      />
    </div>
  );
};
