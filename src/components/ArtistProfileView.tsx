import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  ChevronDown,
  ChevronUp,
  Disc3,
  Download,
  Heart,
  Pause,
  Play,
  Share2,
  Shuffle,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  fetchAlbumDetails,
  fetchArtistUniverse,
  isArtistFollowed,
  toggleFollowArtist,
  type AlbumDetailData,
  type ArtistAlbumRecordType,
  type ArtistAlbumSummary,
  type ArtistUniverseData,
} from '../services/metadataEnricher';
import { prefetchResolve, prefetchTopTracks } from '../services/sources/registry';
import { sanitizeRealArtistName } from '../player/previewStreamGuard';
import type { DownloadState, Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
import { formatDuration } from '../utils/dataTracker';
import { buildArtistShareUrl } from '../services/followedArtistsFeed';
import { XKilatLoader } from './XKilatLoader';

export interface ArtistProfileViewProps {
  artistName: string | null;
  initialAlbumId?: string | null;
  localCatalog: Track[];
  currentTrack?: Track | null;
  isPlaying?: boolean;
  likedIds?: Set<string>;
  offlineIds?: Set<string>;
  downloads?: Record<string, DownloadState>;
  onClose: () => void;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onTogglePlayPause?: () => void;
  onToggleLike?: (track: Track) => void;
  onDownloadTrack?: (track: Track) => void;
  onSelectArtist: (name: string) => void;
  onSearchAlbum?: (query: string) => void;
  onToast?: (message: string) => void;
}

type DiscographyFilter = 'all' | 'album' | 'single-ep';

function formatRecordTypeLabel(type: ArtistAlbumRecordType): string {
  if (type === 'single') return 'Single';
  if (type === 'ep') return 'EP';
  return 'Album';
}

function formatTotalAlbumDuration(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return '—';
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = Math.floor(totalSec % 60);
  if (hrs > 0) return `${hrs} jam ${mins} mnt`;
  if (mins > 0) return `${mins} mnt ${secs} dtk`;
  return `${secs} dtk`;
}

function formatCompactFans(fans?: number): string | null {
  if (typeof fans !== 'number' || !Number.isFinite(fans) || fans <= 0) return null;
  return `${fans.toLocaleString('id-ID')} penggemar`;
}

function getArtistInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'A';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

const ResilientArtwork: React.FC<{
  src: string | null | undefined;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  circular?: boolean;
}> = ({ src, alt, className = 'w-full h-full', fallbackLabel, circular = false }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`${className} ${
          circular ? 'rounded-full' : ''
        } bg-gradient-to-br from-[#1C241E] to-[#0F1410] flex items-center justify-center text-white/35 select-none`}
        aria-hidden="true"
      >
        {fallbackLabel ? (
          <span className="font-display font-bold text-lg tracking-tight text-white/55">
            {getArtistInitials(fallbackLabel)}
          </span>
        ) : (
          <Disc3 className="w-6 h-6 text-white/25" />
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className={`${className} ${circular ? 'rounded-full object-top' : ''} object-cover`}
    />
  );
};

export const ArtistProfileView: React.FC<ArtistProfileViewProps> = ({
  artistName,
  initialAlbumId = null,
  localCatalog,
  currentTrack = null,
  isPlaying = false,
  likedIds = new Set<string>(),
  offlineIds = new Set<string>(),
  downloads = {},
  onClose,
  onPlayTrack,
  onTogglePlayPause,
  onToggleLike,
  onDownloadTrack,
  onSelectArtist,
  onSearchAlbum,
  onToast,
}) => {
  const [data, setData] = useState<ArtistUniverseData | null>(null);
  const [loading, setLoading] = useState(false);
  const [bannerFailed, setBannerFailed] = useState(false);
  const [showAllPopular, setShowAllPopular] = useState(false);
  const [discographyFilter, setDiscographyFilter] = useState<DiscographyFilter>('all');
  const [followed, setFollowed] = useState(false);

  const [selectedAlbumSummary, setSelectedAlbumSummary] = useState<ArtistAlbumSummary | null>(null);
  const [albumDetail, setAlbumDetail] = useState<AlbumDetailData | null>(null);
  const [albumLoading, setAlbumLoading] = useState(false);

  // Keep latest localCatalog in a ref so clicking a track (which updates recentlyPlayed in App)
  // NEVER re-triggers full ArtistProfileView skeleton reload!
  const localCatalogRef = useRef<Track[]>(localCatalog);
  localCatalogRef.current = localCatalog;
  const hoverPrefetchTimerRef = useRef<number | null>(null);

  const scheduleHoverPrefetch = (tr: Track) => {
    if (hoverPrefetchTimerRef.current !== null) {
      window.clearTimeout(hoverPrefetchTimerRef.current);
    }
    hoverPrefetchTimerRef.current = window.setTimeout(() => {
      hoverPrefetchTimerRef.current = null;
      prefetchResolve(tr, 'normal', false);
    }, 150);
  };

  const cancelHoverPrefetch = () => {
    if (hoverPrefetchTimerRef.current !== null) {
      window.clearTimeout(hoverPrefetchTimerRef.current);
      hoverPrefetchTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => cancelHoverPrefetch();
  }, []);

  useEffect(() => {
    if (!artistName) return;
    const controller = new AbortController();
    let cancelled = false;

    setLoading(true);
    setBannerFailed(false);
    setShowAllPopular(false);
    setDiscographyFilter('all');
    setSelectedAlbumSummary(null);
    setAlbumDetail(null);
    setFollowed(isArtistFollowed(artistName));

    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    void fetchArtistUniverse(artistName, localCatalogRef.current, controller.signal).then((res) => {
      if (!cancelled) {
        const canonicalName = res.name || artistName;
        const sanitizedPopular = (res.popularTracks || []).map((tr) => ({
          ...tr,
          artist: sanitizeRealArtistName(tr.artist, tr.album, canonicalName),
        }));
        setData({ ...res, popularTracks: sanitizedPopular });
        setFollowed(isArtistFollowed(canonicalName));
        if (sanitizedPopular.length > 0) {
          // Smart background prefetch for top 3 popular tracks (concurrency capped at 2)
          prefetchTopTracks(sanitizedPopular, 'normal', false, 3);
        }
        if (initialAlbumId) {
          const matchedAlbum = res.albums?.find((alb) => alb.id === initialAlbumId);
          setSelectedAlbumSummary(
            matchedAlbum ?? {
              id: initialAlbumId,
              title: 'Memuat Album...',
              year: '',
              recordType: 'album',
              artworkUrl: res.bannerUrl || null,
              trackCount: 0,
            }
          );
        }
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [artistName, initialAlbumId]);

  useEffect(() => {
    if (!selectedAlbumSummary) {
      setAlbumDetail(null);
      setAlbumLoading(false);
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    setAlbumLoading(true);
    setAlbumDetail(null);

    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    void fetchAlbumDetails(selectedAlbumSummary.id, controller.signal).then((detail) => {
      if (!cancelled) {
        setAlbumDetail(detail);
        setAlbumLoading(false);
      }
    });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedAlbumSummary]);

  const albumCounts = useMemo(() => {
    const all = data?.albums ?? [];
    const albumsOnly = all.filter((a) => a.recordType === 'album');
    const singlesAndEps = all.filter((a) => a.recordType === 'single' || a.recordType === 'ep');
    return {
      all: all.length,
      album: albumsOnly.length,
      singleEp: singlesAndEps.length,
    };
  }, [data?.albums]);

  const filteredAlbums = useMemo(() => {
    const all = data?.albums ?? [];
    if (discographyFilter === 'album') {
      return all.filter((a) => a.recordType === 'album');
    }
    if (discographyFilter === 'single-ep') {
      return all.filter((a) => a.recordType === 'single' || a.recordType === 'ep');
    }
    return all;
  }, [data?.albums, discographyFilter]);

  if (!artistName) return null;

  const displayName = data?.name || artistName;
  const visiblePopularTracks = showAllPopular
    ? (data?.popularTracks ?? []).slice(0, 20)
    : (data?.popularTracks ?? []).slice(0, 5);

  const isPlayingCurrentArtist = Boolean(
    currentTrack &&
      isPlaying &&
      data?.popularTracks.some((tr) => tr.id === currentTrack.id)
  );

  const handlePrimaryPlayArtist = () => {
    if (!data || data.popularTracks.length === 0) return;
    triggerHaptic(8);
    if (isPlayingCurrentArtist && onTogglePlayPause) {
      onTogglePlayPause();
      return;
    }
    onPlayTrack(data.popularTracks[0], data.popularTracks);
  };

  const handleShuffleArtist = () => {
    if (!data || data.popularTracks.length === 0) return;
    triggerHaptic(8);
    const shuffled = [...data.popularTracks].sort(() => Math.random() - 0.5);
    onPlayTrack(shuffled[0], shuffled);
  };

  const handleToggleFollow = () => {
    triggerHaptic(6);
    const next = toggleFollowArtist(displayName);
    setFollowed(next);
    onToast?.(
      next
        ? `Mengikuti ${displayName}.`
        : `Berhenti mengikuti ${displayName}.`
    );
  };

  const handleShare = async (title: string, text: string, targetArtist: string, targetAlbumId?: string | null) => {
    triggerHaptic(5);
    const shareUrl = buildArtistShareUrl(targetArtist, targetAlbumId);
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title, text, url: shareUrl });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        onToast?.('Tautan berhasil disalin ke papan klip.');
        return;
      }
      onToast?.(shareUrl);
    } catch {
      // User dismissed share sheet
    }
  };

  // =========================================================================
  // INLINE ALBUM DETAIL VIEW
  // =========================================================================
  if (selectedAlbumSummary) {
    const detailTracks = albumDetail?.tracks ?? [];
    const activeAlbumTitle = albumDetail?.title || selectedAlbumSummary.title;
    const activeAlbumArtist = albumDetail?.artist || displayName;
    const activeAlbumArt = albumDetail?.artworkUrl || selectedAlbumSummary.artworkUrl;
    const activeAlbumYear = albumDetail?.year || selectedAlbumSummary.year;
    const activeRecordType = albumDetail?.recordType || selectedAlbumSummary.recordType;
    const activeTotalTracks = albumDetail?.totalTracks || selectedAlbumSummary.trackCount;
    const activeTotalDur = albumDetail?.totalDurationSec || 0;

    const isPlayingThisAlbum = Boolean(
      currentTrack && isPlaying && detailTracks.some((tr) => tr.id === currentTrack.id)
    );

    const handlePlayAlbum = () => {
      if (detailTracks.length === 0) return;
      triggerHaptic(8);
      if (isPlayingThisAlbum && onTogglePlayPause) {
        onTogglePlayPause();
        return;
      }
      onPlayTrack(detailTracks[0], detailTracks);
    };

    const handleShuffleAlbum = () => {
      if (detailTracks.length === 0) return;
      triggerHaptic(8);
      const shuffled = [...detailTracks].sort(() => Math.random() - 0.5);
      onPlayTrack(shuffled[0], shuffled);
    };

    return (
      <div
        aria-label={`Detail Album ${activeAlbumTitle}`}
        className="w-full space-y-8 pb-10"
      >
        {/* Back to Artist Profile */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(5);
              setSelectedAlbumSummary(null);
            }}
            className="h-10 px-4 rounded-full bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] text-xs font-semibold text-[#F4F7F4] inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-[#C4F135]" />
            <span>Kembali ke Profil Artis</span>
          </button>
        </div>

        {/* Album Editorial Header */}
        <section className="rounded-3xl bg-[#121713] border border-white/[0.08] p-5 sm:p-8">
          <div className="flex flex-col sm:flex-row items-start sm:items-end gap-6">
            <div className="w-44 h-44 sm:w-52 sm:h-52 rounded-2xl overflow-hidden bg-[#0B0F0C] border border-white/[0.08] shadow-2xl shrink-0">
              <ResilientArtwork
                src={activeAlbumArt}
                alt={activeAlbumTitle}
                className="w-full h-full"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-3">
              <p className="text-xs font-semibold text-[#C4F135]">
                {formatRecordTypeLabel(activeRecordType)}
              </p>
              <h1 className="font-display text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-[#F4F7F4] leading-tight [text-wrap:balance]">
                {activeAlbumTitle}
              </h1>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-[#8E9690]">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(5);
                    setSelectedAlbumSummary(null);
                  }}
                  className="font-semibold text-[#F4F7F4] hover:text-[#C4F135] hover:underline transition-colors cursor-pointer"
                >
                  {activeAlbumArtist}
                </button>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{activeAlbumYear || '—'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{activeTotalTracks} lagu</span>
                {activeTotalDur > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatTotalAlbumDuration(activeTotalDur)}
                    </span>
                  </>
                )}
              </div>

              {/* Album Action Bar */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handlePlayAlbum}
                  disabled={detailTracks.length === 0}
                  className="h-12 px-6 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] disabled:opacity-45 text-[#0B0F0C] text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors active:scale-95 cursor-pointer shrink-0"
                >
                  {isPlayingThisAlbum ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                  <span>{isPlayingThisAlbum ? 'Jeda Album' : 'Putar Album'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleShuffleAlbum}
                  disabled={detailTracks.length === 0}
                  className="h-11 px-4 rounded-full bg-[#121713] hover:bg-[#171D19] disabled:opacity-45 border border-white/[0.09] text-[#F4F7F4] text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0"
                >
                  <Shuffle className="w-4 h-4 text-[#C4F135]" />
                  <span>Acak</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    void handleShare(
                      `${activeAlbumTitle} — ${activeAlbumArtist}`,
                      `Dengarkan album "${activeAlbumTitle}" oleh ${activeAlbumArtist} di ReFourX`,
                      activeAlbumArtist,
                      selectedAlbumSummary.id
                    )
                  }
                  aria-label="Bagikan album"
                  className="h-11 px-4 rounded-full bg-[#121713] hover:bg-[#171D19] border border-white/[0.09] text-[#F4F7F4] text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Bagikan</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Ordered Album Tracklist */}
        <section className="space-y-3" aria-label="Daftar lagu album">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-display text-lg font-bold text-[#F4F7F4]">Daftar Trek</h2>
            {detailTracks.length > 0 && (
              <span className="font-mono text-xs tabular-nums text-[#8E9690]">
                {detailTracks.length} trek berurutan
              </span>
            )}
          </div>

          {albumLoading ? (
            <div className="space-y-2">
              {Array.from({ length: Math.min(8, Math.max(4, activeTotalTracks)) }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-16 rounded-2xl bg-[#121713] border border-white/[0.05] px-4 flex items-center gap-3.5 animate-pulse"
                >
                  <div className="w-5 h-3 rounded bg-white/[0.08]" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-2/5 rounded bg-white/[0.08]" />
                    <div className="h-2.5 w-1/4 rounded bg-white/[0.05]" />
                  </div>
                  <div className="w-10 h-3 rounded bg-white/[0.06]" />
                </div>
              ))}
            </div>
          ) : detailTracks.length === 0 ? (
            <div className="rounded-2xl bg-[#121713] border border-white/[0.06] p-6 text-center space-y-3">
              <p className="text-sm text-[#8E9690]">
                Daftar lagu untuk album ini belum dapat dimuat dari katalog saat ini.
              </p>
              {onSearchAlbum && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSearchAlbum(`${activeAlbumArtist} ${activeAlbumTitle}`);
                  }}
                  className="h-10 px-5 rounded-full bg-[#C4F135] text-[#0B0F0C] text-xs font-bold cursor-pointer"
                >
                  Cari lagu album di Pencarian
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-white/[0.05] rounded-2xl bg-[#121713] border border-white/[0.06] overflow-hidden">
              {detailTracks.map((tr) => {
                const isActive = currentTrack?.id === tr.id;
                const isLiked = likedIds.has(tr.id);
                const isSaved = offlineIds.has(tr.id);
                const dl = downloads[tr.id];
                const isDownloading = dl?.status === 'downloading' || dl?.status === 'queued';

                return (
                  <div
                    key={tr.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      triggerHaptic(6);
                      if (isActive && onTogglePlayPause) {
                        onTogglePlayPause();
                      } else {
                        onPlayTrack(tr, detailTracks);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (isActive && onTogglePlayPause) onTogglePlayPause();
                        else onPlayTrack(tr, detailTracks);
                      }
                    }}
                    className={`group px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isActive ? 'bg-[#C4F135]/[0.08]' : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <span
                        className={`font-mono text-xs tabular-nums w-6 text-right shrink-0 ${
                          isActive ? 'text-[#C4F135] font-bold' : 'text-[#8E9690]'
                        }`}
                      >
                        {isActive && isPlaying ? (
                          <Pause className="w-3.5 h-3.5 fill-current inline-block" />
                        ) : (
                          tr.trackNumber
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm font-semibold truncate ${
                            isActive ? 'text-[#C4F135]' : 'text-[#F4F7F4]'
                          }`}
                        >
                          {tr.title}
                        </p>
                        <p className="text-xs text-[#8E9690] truncate">{tr.artist}</p>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {onToggleLike && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(5);
                            onToggleLike(tr);
                          }}
                          aria-label={isLiked ? 'Hapus dari Disukai' : 'Sukai lagu'}
                          className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                            isLiked
                              ? 'text-[#C4F135]'
                              : 'text-white/45 hover:text-white hover:bg-white/[0.06]'
                          }`}
                        >
                          <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                        </button>
                      )}

                      {onDownloadTrack && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(5);
                            onDownloadTrack(tr);
                          }}
                          disabled={isSaved || isDownloading}
                          aria-label={isSaved ? 'Tersimpan offline' : 'Simpan offline'}
                          className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer disabled:opacity-45 ${
                            isSaved
                              ? 'text-[#C4F135] bg-[#C4F135]/10'
                              : 'text-white/55 hover:text-white hover:bg-white/[0.06]'
                          }`}
                        >
                          {isDownloading ? (
                            <XKilatLoader variant="mini" size={14} />
                          ) : isSaved ? (
                            <Check className="w-4 h-4" />
                          ) : (
                            <Download className="w-4 h-4" />
                          )}
                        </button>
                      )}

                      <span className="font-mono text-xs tabular-nums text-[#8E9690] w-11 text-right">
                        {formatDuration(tr.duration)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  // =========================================================================
  // MAIN ARTIST PROFILE VIEW (INTEGRATED IN WORKSPACE)
  // =========================================================================
  const fansLabel = formatCompactFans(data?.fans);
  const hasRealBio = Boolean(
    data?.bio && !/Dengarkan lagu populer,\s*koleksi album/i.test(data.bio)
  );

  return (
    <div
      aria-label={`Profil Artis ${displayName}`}
      className="rfx-elevation-push w-full min-w-0 space-y-7 pb-12 lg:pb-10"
    >
      {/* Editorial Hero Header: Curtain Elevation Reveal (clip-path inset 300ms) + Ambient Backdrop */}
      <section className="rfx-artist-curtain-hero relative w-full overflow-hidden rounded-3xl bg-[#0F1410] px-5 pt-4 pb-7 sm:px-8 sm:pt-6 sm:pb-8">
        {data?.bannerUrl && !bannerFailed ? (
          <img
            src={data.bannerUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            onError={() => setBannerFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-[50%_20%] blur-2xl scale-110 opacity-35 pointer-events-none select-none"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 w-full h-full bg-[#0F1410]"
          />
        )}

        {/* Smooth obsidian gradient melting cleanly into #0B0F0C */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-[#0B0F0C]/35 via-[#0B0F0C]/75 to-[#0B0F0C]"
        />

        {/* Top Header Row (Never clipped!) */}
        <div className="relative z-10 flex items-center justify-between gap-2 pb-5 sm:pb-6">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(5);
              onClose();
            }}
            aria-label="Kembali"
            className="h-9 px-3 rounded-full bg-[#0B0F0C]/70 hover:bg-[#171D19] border border-white/[0.10] text-xs font-semibold text-[#F4F7F4] inline-flex items-center gap-1.5 backdrop-blur-md transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-[#C4F135]" />
            <span>Kembali</span>
          </button>

          <button
            type="button"
            onClick={() =>
              void handleShare(
                `${displayName} — ReFourX`,
                `Jelajahi lagu populer dan diskografi ${displayName} di ReFourX`,
                displayName
              )
            }
            aria-label="Bagikan profil artis"
            className="w-9 h-9 rounded-full bg-[#0B0F0C]/70 hover:bg-[#171D19] border border-white/[0.10] text-[#F4F7F4] hover:text-[#C4F135] inline-flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
          </button>
        </div>

        {/* Foreground: Centered Mobile Portrait / Editorial Desktop Split + Integrated Actions */}
        <div className="relative z-10 flex flex-col sm:flex-row items-center sm:items-end text-center sm:text-left gap-4 sm:gap-7">
          {data?.bannerUrl && !bannerFailed ? (
            <img
              src={data.bannerUrl}
              alt={displayName}
              referrerPolicy="no-referrer"
              onError={() => setBannerFailed(true)}
              className="w-28 h-28 sm:w-40 sm:h-40 rounded-full object-cover object-top ring-2 ring-[#C4F135] shadow-[0_18px_48px_rgba(0,0,0,0.72)] shrink-0 bg-[#0B0F0C]"
            />
          ) : (
            <div
              aria-hidden="true"
              className="w-28 h-28 sm:w-40 sm:h-40 rounded-full ring-2 ring-[#C4F135] shadow-[0_18px_48px_rgba(0,0,0,0.72)] shrink-0 bg-[#121713] flex items-center justify-center select-none"
            >
              <span className="font-display text-3xl sm:text-4xl font-extrabold text-[#C4F135]">
                {getArtistInitials(displayName)}
              </span>
            </div>
          )}

          <div className="min-w-0 flex-1 space-y-2.5 flex flex-col items-center sm:items-start">
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-[#F4F7F4] tracking-tight leading-tight capitalize [text-wrap:balance]">
              {displayName}
            </h1>

            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2 gap-y-1 text-xs sm:text-sm text-[#8E9690]">
              <span className="inline-flex items-center gap-1 text-[#C4F135] font-medium">
                <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{data?.verified ? 'Artis Terverifikasi' : 'Profil Katalog'}</span>
              </span>
              {fansLabel && (
                <>
                  <span aria-hidden="true" className="text-[#636C66]">·</span>
                  <span className="font-mono tabular-nums">{fansLabel}</span>
                </>
              )}
              {data && data.albums.length > 0 && (
                <>
                  <span aria-hidden="true" className="text-[#636C66]">·</span>
                  <span className="font-mono tabular-nums">{data.albums.length} rilisan</span>
                </>
              )}
            </div>

            {hasRealBio && (
              <p className="text-xs sm:text-sm text-[#8E9690] max-w-2xl line-clamp-2">{data?.bio}</p>
            )}

            {/* Integrated Hero Action Pills: Ikuti + #C4F135 Putar + Acak (matches 04-profil-artis mockup) */}
            {!loading && data && (
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleToggleFollow}
                  aria-pressed={followed}
                  className={`h-11 px-5 rounded-full border text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0 ${
                    followed
                      ? 'border-[#C4F135]/55 bg-[#C4F135]/15 text-[#C4F135]'
                      : 'border-white/[0.14] bg-[#121713]/90 hover:bg-[#171D19] text-[#F4F7F4]'
                  }`}
                >
                  {followed ? (
                    <>
                      <UserCheck className="w-4 h-4" />
                      <span>Mengikuti</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4" />
                      <span>Ikuti</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handlePrimaryPlayArtist}
                  disabled={data.popularTracks.length === 0}
                  aria-label={isPlayingCurrentArtist ? 'Jeda lagu artis' : 'Putar lagu populer artis'}
                  className="h-11 px-6 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] disabled:opacity-45 text-[#0B0F0C] text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 transition-all active:scale-95 cursor-pointer shrink-0"
                >
                  {isPlayingCurrentArtist ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                  <span>{isPlayingCurrentArtist ? 'Jeda' : 'Putar'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleShuffleArtist}
                  disabled={data.popularTracks.length === 0}
                  aria-label="Acak lagu artis"
                  className="h-11 px-4 rounded-full bg-[#121713]/90 hover:bg-[#171D19] disabled:opacity-45 border border-white/[0.12] text-[#F4F7F4] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  <Shuffle className="w-4 h-4 text-[#C4F135]" />
                  <span>Acak</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div
              key={idx}
              className="h-16 rounded-2xl bg-[#121713] border border-white/[0.05] px-4 flex items-center gap-3.5 animate-pulse"
            >
              <div className="w-5 h-3 rounded bg-white/[0.08]" />
              <div className="w-10 h-10 rounded-lg bg-white/[0.08]" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-2/5 rounded bg-white/[0.08]" />
                <div className="h-2.5 w-1/4 rounded bg-white/[0.05]" />
              </div>
            </div>
          ))}
        </div>
      ) : data ? (
        <>

          {/* Lagu Populer (Top 5 -> Expand up to 20, full-length playback) */}
          <section className="space-y-3" aria-label="Lagu Populer">
            <div className="flex items-center justify-between px-1">
              <h2 className="font-display text-xl font-bold text-[#F4F7F4]">Lagu Populer</h2>
              {data.popularTracks.length > 0 && (
                <span className="font-mono text-xs tabular-nums text-[#8E9690]">
                  Top {Math.min(20, data.popularTracks.length)}
                </span>
              )}
            </div>

            {data.popularTracks.length === 0 ? (
              <div className="rounded-2xl bg-[#121713] border border-white/[0.06] p-6 text-sm text-[#8E9690]">
                Belum ada lagu ditemukan untuk artis ini.
              </div>
            ) : (
              <div className="space-y-1.5">
                {visiblePopularTracks.map((tr, idx) => {
                  const isActive = currentTrack?.id === tr.id;
                  const isLiked = likedIds.has(tr.id);
                  const isSaved = offlineIds.has(tr.id);
                  const dl = downloads[tr.id];
                  const isDownloading = dl?.status === 'downloading' || dl?.status === 'queued';

                  return (
                    <div
                      key={tr.id}
                      role="button"
                      tabIndex={0}
                      onMouseEnter={() => scheduleHoverPrefetch(tr)}
                      onMouseLeave={cancelHoverPrefetch}
                      onClick={() => {
                        triggerHaptic(6);
                        if (isActive && onTogglePlayPause) {
                          onTogglePlayPause();
                        } else {
                          onPlayTrack(tr, data.popularTracks);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          if (isActive && onTogglePlayPause) onTogglePlayPause();
                          else onPlayTrack(tr, data.popularTracks);
                        }
                      }}
                      style={idx < 6 ? ({ '--stagger-i': idx } as React.CSSProperties) : undefined}
                      className={`${idx < 6 ? 'rfx-stagger-item ' : ''}group rounded-2xl border px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#C4F135]/[0.09] border-[#C4F135]/35'
                          : 'bg-[#121713] hover:bg-[#171D19] border-white/[0.05]'
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        <span
                          className={`font-mono text-xs tabular-nums w-5 text-right shrink-0 ${
                            isActive ? 'text-[#C4F135] font-bold' : 'text-[#8E9690]'
                          }`}
                        >
                          {isActive && isPlaying ? (
                            <Pause className="w-3.5 h-3.5 fill-current inline-block" />
                          ) : (
                            idx + 1
                          )}
                        </span>

                        <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#0B0F0C] shrink-0">
                          <ResilientArtwork
                            src={tr.artworkUrl || tr.artworkHdUrl}
                            alt={tr.title}
                            className="w-full h-full"
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm font-semibold truncate ${
                              isActive ? 'text-[#C4F135]' : 'text-[#F4F7F4]'
                            }`}
                          >
                            {tr.title}
                          </p>
                          <p className="text-xs text-[#8E9690] truncate">
                            <span>{sanitizeRealArtistName(tr.artist, tr.album, displayName)}</span>
                            {tr.album &&
                              tr.album.toLowerCase() !==
                                sanitizeRealArtistName(tr.artist, tr.album, displayName).toLowerCase() && (
                                <span className="text-[#636C66]"> · {tr.album}</span>
                              )}
                          </p>
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {onToggleLike && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(5);
                              onToggleLike(tr);
                            }}
                            aria-label={isLiked ? 'Hapus dari Disukai' : 'Sukai lagu'}
                            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                              isLiked
                                ? 'text-[#C4F135]'
                                : 'text-white/45 hover:text-white hover:bg-white/[0.06]'
                            }`}
                          >
                            <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                          </button>
                        )}

                        {onDownloadTrack && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(5);
                              onDownloadTrack(tr);
                            }}
                            disabled={isSaved || isDownloading}
                            aria-label={isSaved ? 'Tersimpan offline' : 'Simpan offline'}
                            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer disabled:opacity-45 ${
                              isSaved
                                ? 'text-[#C4F135] bg-[#C4F135]/10'
                                : 'text-white/55 hover:text-white hover:bg-white/[0.06]'
                            }`}
                          >
                            {isDownloading ? (
                              <XKilatLoader variant="mini" size={14} />
                            ) : isSaved ? (
                              <Check className="w-4 h-4" />
                            ) : (
                              <Download className="w-4 h-4" />
                            )}
                          </button>
                        )}

                        <span className="font-mono text-xs tabular-nums text-[#8E9690] w-11 text-right">
                          {formatDuration(tr.duration)}
                        </span>
                      </div>
                    </div>
                  );
                })}

                {data.popularTracks.length > 5 && (
                  <div className="pt-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(5);
                        setShowAllPopular((prev) => !prev);
                      }}
                      className="h-9 px-4 rounded-full text-xs font-semibold text-[#8E9690] hover:text-[#F4F7F4] hover:bg-white/[0.06] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {showAllPopular ? (
                        <>
                          <ChevronUp className="w-4 h-4" />
                          <span>Tampilkan lebih ringkas</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-4 h-4" />
                          <span>
                            Lihat lebih banyak ({Math.min(20, data.popularTracks.length)} lagu)
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Diskografi Interaktif (Semua · Album · Single & EP) */}
          {data.albums.length > 0 && (
            <section className="space-y-4" aria-label="Diskografi">
              <div className="flex flex-wrap items-center justify-between gap-3 px-1">
                <h2 className="font-display text-xl font-bold text-[#F4F7F4]">Diskografi</h2>

                <div
                  role="tablist"
                  aria-label="Filter diskografi"
                  className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#121713] border border-white/[0.06]"
                >
                  {(
                    [
                      { id: 'all' as const, label: `Semua (${albumCounts.all})` },
                      { id: 'album' as const, label: `Album (${albumCounts.album})` },
                      { id: 'single-ep' as const, label: `Single & EP (${albumCounts.singleEp})` },
                    ] as const
                  ).map((tab) => {
                    const active = discographyFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          triggerHaptic(5);
                          setDiscographyFilter(tab.id);
                        }}
                        className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#C4F135] text-[#0B0F0C]'
                            : 'text-[#8E9690] hover:text-[#F4F7F4]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {filteredAlbums.length === 0 ? (
                <p className="text-xs text-[#8E9690] px-1">
                  Tidak ada rilisan pada kategori ini.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
                  {filteredAlbums.map((alb) => (
                    <button
                      key={alb.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        setSelectedAlbumSummary(alb);
                      }}
                      className="group rounded-2xl bg-[#121713] hover:bg-[#171D19] border border-white/[0.06] p-3 text-left space-y-2.5 transition-colors cursor-pointer"
                    >
                      <div className="relative aspect-square rounded-xl overflow-hidden bg-[#0B0F0C]">
                        <ResilientArtwork
                          src={alb.artworkUrl}
                          alt={alb.title}
                          className="w-full h-full group-hover:scale-[1.03] transition-transform duration-200"
                        />
                        <div className="absolute bottom-2 right-2 w-9 h-9 rounded-full bg-[#C4F135] text-[#0B0F0C] flex items-center justify-center opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all shadow-lg">
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        </div>
                      </div>
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-[#F4F7F4] line-clamp-1 group-hover:text-[#C4F135] transition-colors">
                          {alb.title}
                        </p>
                        <p className="text-xs text-[#8E9690] font-mono tabular-nums">
                          {alb.year} · {formatRecordTypeLabel(alb.recordType)}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Penggemar Juga Menyukai (Artis Serupa dengan Foto Bulat) */}
          {data.similarArtists.length > 0 && (
            <section className="space-y-4" aria-label="Penggemar Juga Menyukai">
              <div className="flex items-center gap-2 px-1">
                <Users className="w-4 h-4 text-[#C4F135]" />
                <h2 className="font-display text-xl font-bold text-[#F4F7F4]">
                  Penggemar Juga Menyukai
                </h2>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-4">
                {data.similarArtists.map((sim) => (
                  <button
                    key={sim.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      onSelectArtist(sim.name);
                    }}
                    className="group rounded-2xl bg-[#121713] hover:bg-[#171D19] border border-white/[0.06] p-3.5 text-center space-y-3 transition-colors cursor-pointer"
                  >
                    <div className="aspect-square w-full max-w-[132px] mx-auto rounded-full overflow-hidden bg-[#0B0F0C] border border-white/[0.08] shadow-md">
                      <ResilientArtwork
                        src={sim.imageUrl}
                        alt={sim.name}
                        fallbackLabel={sim.name}
                        circular
                        className="w-full h-full group-hover:scale-105 transition-transform duration-200"
                      />
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-sm font-semibold text-[#F4F7F4] truncate group-hover:text-[#C4F135] transition-colors">
                        {sim.name}
                      </p>
                      <p className="text-[11px] text-[#8E9690] truncate font-mono tabular-nums">
                        {formatCompactFans(sim.fans) || 'Artis'}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
};
