import React, { useEffect, useState } from 'react';
import { Disc3, Loader2, Play, Shuffle, Users, X } from 'lucide-react';
import {
  fetchArtistUniverse,
  type ArtistUniverseData,
} from '../services/metadataEnricher';
import type { Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
import { formatDuration } from '../utils/dataTracker';

interface ArtistProfileViewProps {
  artistName: string | null;
  localCatalog: Track[];
  onClose: () => void;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onSelectArtist: (name: string) => void;
  onSearchAlbum?: (query: string) => void;
}

export const ArtistProfileView: React.FC<ArtistProfileViewProps> = ({
  artistName,
  localCatalog,
  onClose,
  onPlayTrack,
  onSelectArtist,
  onSearchAlbum,
}) => {
  const [data, setData] = useState<ArtistUniverseData | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!artistName) return;
    let cancelled = false;
    setLoading(true);
    void fetchArtistUniverse(artistName, localCatalog).then((res) => {
      if (!cancelled) {
        setData(res);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [artistName, localCatalog]);

  if (!artistName) return null;

  const handleShufflePlay = () => {
    if (!data || data.popularTracks.length === 0) return;
    triggerHaptic(8);
    const shuffled = [...data.popularTracks].sort(() => Math.random() - 0.5);
    onPlayTrack(shuffled[0], shuffled);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Profil Artis ${artistName}`}
      className="fixed inset-0 z-[88] bg-[#090909]/95 backdrop-blur-xl overflow-y-auto pt-safe pb-safe"
    >
      <div className="max-w-4xl mx-auto pb-20">
        {/* Hero HD Banner */}
        <div className="relative h-64 sm:h-80 w-full overflow-hidden rounded-b-[32px] bg-[#141414]">
          {data?.bannerUrl && (
            <img
              src={data.bannerUrl}
              alt={data.name}
              className="w-full h-full object-cover opacity-55 scale-105 blur-[1px]"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#090909] via-[#090909]/50 to-transparent" />

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup halaman artis"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-black/55 hover:bg-black/75 border border-white/15 text-[#FFFFFF] flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="absolute bottom-6 left-5 right-5 sm:left-8 sm:right-8 space-y-2">
            <span className="px-3 py-1 rounded-full bg-[#FFFFFF]/20 border border-[#FFFFFF]/40 text-[11px] font-bold text-[#FFFFFF]">
              {data?.genre || 'Artis'}
            </span>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-[#FFFFFF] tracking-tight truncate">
              {data?.name || artistName}
            </h1>
            {data?.bio && (
              <p className="text-xs sm:text-sm text-white/70 max-w-2xl line-clamp-2">{data.bio}</p>
            )}
          </div>
        </div>

        {/* Main Content */}
        <div className="px-5 sm:px-8 pt-6 space-y-8">
          {loading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-sm text-white/65">
              <Loader2 className="w-5 h-5 animate-spin text-[#FFFFFF]" />
              <span>Memuat semesta artis...</span>
            </div>
          ) : data ? (
            <>
              {/* Action Row */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleShufflePlay}
                  disabled={data.popularTracks.length === 0}
                  className="h-11 px-6 rounded-full bg-[#FFFFFF] hover:bg-[#E4E4E7] disabled:opacity-50 text-[#090909] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Shuffle className="w-4 h-4" />
                  <span>Putar Acak</span>
                </button>
                {data.popularTracks[0] && (
                  <button
                    type="button"
                    onClick={() => onPlayTrack(data.popularTracks[0], data.popularTracks)}
                    className="h-11 px-5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[#FFFFFF] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current text-[#FFFFFF]" />
                    <span>Putar Populer</span>
                  </button>
                )}
              </div>

              {/* Lagu Populer */}
              <section className="space-y-3">
                <h2 className="font-display text-lg font-bold text-[#FFFFFF]">Lagu Populer</h2>
                {data.popularTracks.length === 0 ? (
                  <p className="text-xs text-white/55">Belum ada lagu ditemukan untuk artis ini.</p>
                ) : (
                  <div className="space-y-1.5">
                    {data.popularTracks.map((tr, idx) => (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => onPlayTrack(tr, data.popularTracks)}
                        className="w-full rounded-2xl bg-[#141414]/80 hover:bg-[#1D1D1D] border border-white/[0.06] px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <span className="font-mono text-xs text-white/40 w-5 text-right shrink-0">
                            {idx + 1}
                          </span>
                          {tr.artworkUrl ? (
                            <img
                              src={tr.artworkUrl}
                              alt={tr.title}
                              className="w-10 h-10 rounded-lg object-cover shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-white/[0.06] flex items-center justify-center shrink-0">
                              <Disc3 className="w-4 h-4 text-[#FFFFFF]" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#FFFFFF] truncate">
                              {tr.title}
                            </p>
                            <p className="text-xs text-white/55 truncate">
                              {tr.album || tr.artist}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono text-xs text-white/45 shrink-0">
                          {formatDuration(tr.duration)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              {/* Album & Single */}
              {data.albums.length > 0 && (
                <section className="space-y-3">
                  <h2 className="font-display text-lg font-bold text-[#FFFFFF]">
                    Album &amp; Single
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {data.albums.map((alb) => (
                      <button
                        key={alb.id}
                        type="button"
                        onClick={() => {
                          if (onSearchAlbum) {
                            onClose();
                            onSearchAlbum(`${data.name} ${alb.title}`);
                          }
                        }}
                        className="rounded-2xl bg-[#141414] hover:bg-[#1D1D1D] border border-white/[0.07] p-3 text-left space-y-2 transition-colors cursor-pointer"
                      >
                        <div className="aspect-square rounded-xl overflow-hidden bg-black/40">
                          {alb.artworkUrl ? (
                            <img
                              src={alb.artworkUrl}
                              alt={alb.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <Disc3 className="w-8 h-8 text-white/25" />
                            </div>
                          )}
                        </div>
                        <p className="text-xs font-bold text-[#FFFFFF] line-clamp-1">{alb.title}</p>
                        <p className="text-[11px] text-white/50">
                          {alb.year} · {alb.trackCount} lagu
                        </p>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Artis Serupa */}
              {data.similarArtists.length > 0 && (
                <section className="space-y-3">
                  <h2 className="font-display text-lg font-bold text-[#FFFFFF] inline-flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#FFFFFF]" />
                    <span>Artis Serupa</span>
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {data.similarArtists.map((sim) => (
                      <button
                        key={sim}
                        type="button"
                        onClick={() => onSelectArtist(sim)}
                        className="h-9 px-4 rounded-full bg-[#141414] hover:bg-[#FFFFFF] border border-white/[0.08] text-xs font-semibold text-[#FFFFFF] hover:text-[#090909] transition-colors cursor-pointer"
                      >
                        {sim}
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
