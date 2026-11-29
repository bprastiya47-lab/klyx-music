import React from 'react';
import type { Track } from '../types/music';
import { GeometricCover } from './GeometricCover';
import { TrackArtwork } from './TrackArtwork';

interface PlaylistCollageProps {
  playlistId: string;
  name: string;
  tracks: Track[];
  extraDataSaver: boolean;
  offlineIds: Set<string>;
  className?: string;
}

/**
 * Automatic 2x2 mosaic cover art for custom playlists using up to 4 unique track artworks.
 * Falls back cleanly to single artwork or 0-byte geometric cover.
 */
export const PlaylistCollage: React.FC<PlaylistCollageProps> = ({
  playlistId,
  name,
  tracks,
  extraDataSaver,
  offlineIds,
  className = 'w-full aspect-square rounded-xl',
}) => {
  if (tracks.length === 0) {
    return (
      <GeometricCover
        seed={playlistId}
        label={name}
        size="md"
        className={className}
      />
    );
  }

  if (tracks.length < 4) {
    return (
      <TrackArtwork
        track={tracks[0]}
        extraDataSaver={extraDataSaver}
        isOfflineSaved={offlineIds.has(tracks[0].id)}
        preferHd
        size="md"
        className={className}
      />
    );
  }

  const four = tracks.slice(0, 4);

  return (
    <div
      className={`grid grid-cols-2 grid-rows-2 overflow-hidden bg-[#14161B] border border-white/10 ${className}`}
      aria-label={`Kolase sampul playlist ${name}`}
    >
      {four.map((t) => (
        <TrackArtwork
          key={t.id}
          track={t}
          extraDataSaver={extraDataSaver}
          isOfflineSaved={offlineIds.has(t.id)}
          className="w-full h-full rounded-none border-0"
        />
      ))}
    </div>
  );
};
