import React, { useEffect, useState } from 'react';
import { Disc3, Sparkles, UserCheck } from 'lucide-react';
import {
  fetchFollowedArtistsFeed,
  loadCachedFollowedArtistsFeed,
  type FollowedArtistsFeedSnapshot,
} from '../../services/followedArtistsFeed';
import { getFollowedArtists } from '../../services/metadataEnricher';

interface FollowedArtistsSectionProps {
  isOnline: boolean;
  extraDataSaver: boolean;
  onOpenArtist?: (artistName: string, albumId?: string | null) => void;
}

export const FollowedArtistsSection: React.FC<FollowedArtistsSectionProps> = ({
  isOnline,
  extraDataSaver,
  onOpenArtist,
}) => {
  const [followedNames, setFollowedNames] = useState<string[]>(() => getFollowedArtists());
  const [snapshot, setSnapshot] = useState<FollowedArtistsFeedSnapshot | null>(() =>
    loadCachedFollowedArtistsFeed()
  );

  useEffect(() => {
    const syncFollowed = () => {
      setFollowedNames(getFollowedArtists());
    };
    window.addEventListener('storage', syncFollowed);
    window.addEventListener('focus', syncFollowed);
    return () => {
      window.removeEventListener('storage', syncFollowed);
      window.removeEventListener('focus', syncFollowed);
    };
  }, []);

  useEffect(() => {
    if (followedNames.length === 0) {
      setSnapshot(null);
      return;
    }
    const controller = new AbortController();
    let active = true;
    void fetchFollowedArtistsFeed({
      isOnline,
      extraDataSaver,
      signal: controller.signal,
    }).then((res) => {
      if (active) setSnapshot(res);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [extraDataSaver, followedNames, isOnline]);

  if (followedNames.length === 0) return null;

  const artists =
    snapshot && snapshot.artists.length > 0
      ? snapshot.artists
      : followedNames.slice(0, 6).map((name) => ({ name, avatarUrl: null }));
  const releases = snapshot?.releases ?? [];

  return (
    <section
      className="space-y-4"
      aria-label="Artis yang Kamu Ikuti dan Radar Rilis"
      data-testid="followed-artists-section"
    >
      {/* Horizontal row: Artis yang Kamu Ikuti */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-0.5">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#C4F135]" />
            <h2 className="font-display text-base sm:text-lg font-bold text-[#F4F7F4]">
              Artis yang Kamu Ikuti
            </h2>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-[#8E9690]">
            {followedNames.length} artis
          </span>
        </div>

        <div className="flex items-center gap-3.5 overflow-x-auto pb-1 no-scrollbar">
          {artists.map((artist) => {
            const initials = artist.name
              .split(/\s+/)
              .slice(0, 2)
              .map((w) => w[0]?.toUpperCase() || '')
              .join('');
            return (
              <button
                key={artist.name}
                type="button"
                onClick={() => onOpenArtist?.(artist.name)}
                className="group flex flex-col items-center gap-2 w-[82px] shrink-0 cursor-pointer text-center"
              >
                <div className="relative w-16 h-16 rounded-full overflow-hidden bg-[#121713] border border-white/[0.08] group-hover:border-[#C4F135]/65 transition-colors flex items-center justify-center">
                  {artist.avatarUrl ? (
                    <img
                      src={artist.avatarUrl}
                      alt={artist.name}
                      loading="lazy"
                      className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <span className="font-display text-sm font-bold text-[#C4F135]">
                      {initials || '♪'}
                    </span>
                  )}
                </div>
                <span className="text-[11.5px] font-medium text-[#8E9690] group-hover:text-[#F4F7F4] line-clamp-1 w-full transition-colors">
                  {artist.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Compact card strip: Rilis Terbaru dari Artismu */}
      {releases.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 px-0.5">
            <Sparkles className="w-4 h-4 text-[#C4F135]" />
            <h3 className="font-display text-sm sm:text-base font-bold text-[#F4F7F4]">
              Rilis Terbaru dari Artismu
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {releases.slice(0, 4).map((rel) => (
              <button
                key={rel.id}
                type="button"
                onClick={() => onOpenArtist?.(rel.artist, rel.id)}
                className="group flex items-center gap-3 p-2.5 rounded-2xl bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] hover:border-white/[0.14] transition-colors text-left cursor-pointer"
              >
                <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#0B0F0C] border border-white/[0.08] shrink-0 flex items-center justify-center">
                  {rel.coverUrl ? (
                    <img
                      src={rel.coverUrl}
                      alt={rel.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <Disc3 className="w-5 h-5 text-[#C4F135]" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] font-semibold text-[#F4F7F4] truncate">{rel.title}</p>
                  <p className="text-[11px] text-[#8E9690] truncate">{rel.artist}</p>
                  <p className="text-[10px] font-mono tabular-nums text-[#C4F135] uppercase mt-0.5">
                    {rel.recordType}
                    {rel.year ? ` · ${rel.year}` : ''}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
