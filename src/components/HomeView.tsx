import React, { useMemo } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  MoreHorizontal,
  Pause,
  Play,
  RefreshCw,
} from 'lucide-react';
import type { DownloadState, HomeShelf, Track } from '../types/music';
import { formatDuration } from '../utils/dataTracker';
import {
  analyzeTrackPsychology,
  computeListenerCircumplexState,
  rankTracksByPsychology,
} from '../utils/musicPsychology';
import { TrackArtwork } from './TrackArtwork';

interface HomeViewProps {
  shelves: HomeShelf[];
  recentlyPlayed: Track[];
  isLoading: boolean;
  fromCache: boolean;
  isOnline: boolean;
  extraDataSaver: boolean;
  currentTrack: Track | null;
  isPlaying: boolean;
  offlineIds: Set<string>;
  downloads: Record<string, DownloadState>;
  onRefresh: () => void;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onTogglePlayPause: () => void;
  onDownloadTrack: (track: Track) => void;
  onOpenContextMenu: (track: Track) => void;
  onGoExplore: () => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 11) return 'Selamat Pagi';
  if (hour < 15) return 'Selamat Siang';
  if (hour < 18) return 'Selamat Sore';
  return 'Selamat Malam';
}

const ShelfRow: React.FC<{
  id: string;
  indexLabel: string;
  title: string;
  subtitle: string;
  tracks: Track[];
  extraDataSaver: boolean;
  currentTrack: Track | null;
  isPlaying: boolean;
  offlineIds: Set<string>;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onTogglePlayPause: () => void;
  onOpenContextMenu: (track: Track) => void;
}> = ({
  id,
  indexLabel,
  title,
  subtitle,
  tracks,
  extraDataSaver,
  currentTrack,
  isPlaying,
  offlineIds,
  onPlayTrack,
  onTogglePlayPause,
  onOpenContextMenu,
}) => {
  const scrollRef = React.useRef<HTMLDivElement | null>(null);

  if (tracks.length === 0) return null;

  const scrollShelf = (dir: -1 | 1) => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollBy({ left: dir * 460, behavior: 'smooth' });
  };

  return (
    <section aria-labelledby={`shelf-title-${id}`} className="space-y-5 pt-8 border-t border-white/[0.07]">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-xs tabular-nums text-[#FF4D2D] shrink-0">
              {indexLabel}
            </span>
            <h2
              id={`shelf-title-${id}`}
              className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#F4F3EF]"
            >
              {title}
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-[#8E8D8A] mt-1 truncate">{subtitle}</p>
        </div>

        <div className="hidden sm:flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => scrollShelf(-1)}
            aria-label={`Geser kiri ${title}`}
            className="w-9 h-9 rounded-[4px] bg-[#141417] border border-white/[0.07] hover:border-white/[0.2] text-[#8E8D8A] hover:text-[#F4F3EF] flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollShelf(1)}
            aria-label={`Geser kanan ${title}`}
            className="w-9 h-9 rounded-[4px] bg-[#141417] border border-white/[0.07] hover:border-white/[0.2] text-[#8E8D8A] hover:text-[#F4F3EF] flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Archival Record Sleeves Strip */}
      <div
        ref={scrollRef}
        className="flex gap-5 overflow-x-auto pb-2 no-scrollbar snap-x snap-mandatory"
      >
        {tracks.map((track) => {
          const isCurrent = currentTrack?.id === track.id;
          const isSaved = offlineIds.has(track.id);

          return (
            <article
              key={`${id}-${track.id}`}
              className="group snap-start shrink-0 w-[164px] sm:w-[192px] flex flex-col"
            >
              <div
                onClick={() =>
                  isCurrent ? onTogglePlayPause() : onPlayTrack(track, tracks)
                }
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (isCurrent) onTogglePlayPause();
                    else onPlayTrack(track, tracks);
                  }
                }}
                className={`relative aspect-square w-full rounded-[4px] overflow-hidden cursor-pointer bg-[#141417] border transition-colors duration-200 ${
                  isCurrent
                    ? 'border-[#FF4D2D]'
                    : 'border-white/[0.08] group-hover:border-white/[0.22]'
                }`}
              >
                <TrackArtwork
                  track={track}
                  extraDataSaver={extraDataSaver}
                  isOfflineSaved={isSaved}
                  isActive={isCurrent}
                  size="md"
                  className="w-full h-full rounded-none"
                />

                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/75 via-black/25 to-transparent pointer-events-none"
                />

                <span className="absolute bottom-2 left-2.5 font-mono text-[10px] tabular-nums text-[#F4F3EF]">
                  {formatDuration(track.duration)}
                </span>

                <div
                  className={`absolute bottom-2 right-2 w-9 h-9 rounded-full bg-[#FF4D2D] text-[#0D0D0F] flex items-center justify-center transition-all duration-150 ${
                    isCurrent
                      ? 'opacity-100 translate-y-0'
                      : 'opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0'
                  }`}
                >
                  {isCurrent && isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </div>
              </div>

              <div className="mt-2.5 flex items-start justify-between gap-1.5">
                <div className="min-w-0 flex-1">
                  <h3
                    onClick={() =>
                      isCurrent ? onTogglePlayPause() : onPlayTrack(track, tracks)
                    }
                    className={`text-[13px] font-medium tracking-tight line-clamp-1 cursor-pointer transition-colors ${
                      isCurrent ? 'text-[#FF4D2D]' : 'text-[#F4F3EF] group-hover:text-white'
                    }`}
                  >
                    {track.title}
                  </h3>
                  <div className="flex items-center gap-1.5 text-[11px] text-[#8E8D8A] mt-0.5 truncate">
                    <span className="truncate">{track.artist}</span>
                    {isSaved && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[10px] text-[#FF4D2D] shrink-0">
                          Offline
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenContextMenu(track)}
                  aria-label={`Opsi untuk ${track.title}`}
                  className="w-7 h-7 -mr-1 rounded-[4px] hover:bg-white/[0.06] text-[#5E5D5A] hover:text-[#F4F3EF] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};

export const HomeView: React.FC<HomeViewProps> = ({
  shelves,
  recentlyPlayed,
  isLoading,
  fromCache,
  isOnline,
  extraDataSaver,
  currentTrack,
  isPlaying,
  offlineIds,
  downloads,
  onRefresh,
  onPlayTrack,
  onTogglePlayPause,
  onDownloadTrack,
  onOpenContextMenu,
  onGoExplore,
}) => {
  const greeting = useMemo(() => getGreeting(), []);

  const psychState = useMemo(
    () => computeListenerCircumplexState(recentlyPlayed),
    [recentlyPlayed]
  );

  const { heroTrack, heroProfile, heroContext, curatorTracks } = useMemo(() => {
    const pool: Track[] = [];
    const seen = new Set<string>();
    for (const shelf of shelves) {
      for (const t of shelf.tracks) {
        if (!seen.has(t.id)) {
          seen.add(t.id);
          pool.push(t);
        }
      }
    }
    const ranked = rankTracksByPsychology(pool, recentlyPlayed);
    const featured = ranked[0] || null;
    return {
      heroTrack: featured,
      heroProfile: featured ? analyzeTrackPsychology(featured) : null,
      heroContext: ranked.slice(0, 12),
      curatorTracks: ranked.slice(1, 5),
    };
  }, [recentlyPlayed, shelves]);

  const heroIsCurrent = Boolean(heroTrack && currentTrack?.id === heroTrack.id);
  const heroIsSaved = Boolean(heroTrack && offlineIds.has(heroTrack.id));
  const heroDownload = heroTrack ? downloads[heroTrack.id] : undefined;

  let shelfCounter = 1;

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-8 pt-7 sm:pt-10 pb-8 space-y-10">
      {/* Editorial Masthead */}
      <header className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-white/[0.07]">
        <div>
          <p className="font-mono text-[11px] text-[#8E8D8A]">
            {psychState.phase.label} · Target tempo{' '}
            <span className="tabular-nums text-[#F4F3EF]">{psychState.phase.targetBpmRange}</span>
          </p>
          <h1 className="mt-1.5 font-display text-4xl sm:text-5xl font-semibold tracking-tight text-[#F4F3EF] leading-[1.05]">
            {greeting}
          </h1>
          <p className="mt-2 text-xs sm:text-sm text-[#8E8D8A] max-w-xl">
            {psychState.phase.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-4">
          <span className="font-mono text-[11px] tabular-nums text-[#8E8D8A]">
            {!isOnline
              ? 'Offline Deck'
              : fromCache
                ? 'Cache 30m · 0 KB'
                : 'Global Full Audio'}
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading || !isOnline}
            className="h-9 px-3.5 rounded-[4px] bg-[#141417] hover:bg-[#1A1A1E] border border-white/[0.08] text-xs font-medium text-[#F4F3EF] inline-flex items-center gap-2 transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#FF4D2D] ${isLoading ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>
        </div>
      </header>

      {/* ASYMMETRIC EDITORIAL SPOTLIGHT + TABULAR RHYTHM INDEX */}
      {isLoading && shelves.length === 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 h-[270px] rounded-[4px] bg-[#141417] border border-white/[0.07] animate-pulse" />
          <div className="lg:col-span-5 h-[270px] rounded-[4px] bg-[#141417] border border-white/[0.07] animate-pulse" />
        </div>
      ) : heroTrack ? (
        <section
          aria-label="Pilihan Utama dan Rekomendasi Ritme"
          className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch"
        >
          {/* Left 7-Col Featured Master Plate */}
          <div className="lg:col-span-7 rounded-[4px] bg-[#141417] border border-white/[0.07] p-6 sm:p-7 flex flex-col sm:flex-row items-center sm:items-stretch gap-6">
            <div
              onClick={() =>
                heroIsCurrent ? onTogglePlayPause() : onPlayTrack(heroTrack, heroContext)
              }
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (heroIsCurrent) onTogglePlayPause();
                  else onPlayTrack(heroTrack, heroContext);
                }
              }}
              className="w-44 h-44 sm:w-52 sm:h-52 shrink-0 rounded-[3px] overflow-hidden border border-white/[0.1] bg-[#09090B] cursor-pointer group"
            >
              <TrackArtwork
                track={heroTrack}
                extraDataSaver={extraDataSaver}
                isOfflineSaved={heroIsSaved}
                isActive={heroIsCurrent}
                preferHd
                size="lg"
                className="w-full h-full rounded-none"
              />
            </div>

            <div className="flex-1 min-w-0 flex flex-col justify-between text-center sm:text-left space-y-4">
              <div className="space-y-2">
                <p className="font-mono text-[11px] tabular-nums text-[#FF4D2D]">
                  {heroProfile
                    ? `${heroProfile.quadrantLabel} · ${heroProfile.estimatedBpm} BPM · ${formatDuration(heroTrack.duration)}`
                    : `Pilihan Global · ${formatDuration(heroTrack.duration)}`}
                </p>

                <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#F4F3EF] line-clamp-2 leading-[1.08]">
                  {heroTrack.title}
                </h2>
                <p className="text-sm text-[#8E8D8A] truncate">{heroTrack.artist}</p>
              </div>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    heroIsCurrent ? onTogglePlayPause() : onPlayTrack(heroTrack, heroContext)
                  }
                  className="min-h-[44px] px-5 rounded-[4px] bg-[#FF4D2D] hover:bg-[#FF6245] text-[#0D0D0F] font-semibold text-xs sm:text-sm inline-flex items-center gap-2 transition-colors active:scale-[0.98] cursor-pointer whitespace-nowrap"
                >
                  {heroIsCurrent && isPlaying ? (
                    <>
                      <Pause className="w-4 h-4 fill-current" />
                      <span>Jeda Lagu</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      <span>Putar Penuh</span>
                    </>
                  )}
                </button>

                {heroIsSaved ? (
                  <span className="min-h-[44px] px-3.5 font-mono text-[11px] text-[#FF4D2D] inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5" />
                    <span>Tersimpan Offline</span>
                  </span>
                ) : heroDownload?.status === 'downloading' ? (
                  <span className="min-h-[44px] px-3.5 font-mono text-[11px] tabular-nums text-[#F4F3EF] inline-flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF4D2D]" />
                    <span>{heroDownload.progress}%</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onDownloadTrack(heroTrack)}
                    className="min-h-[44px] px-4 rounded-[4px] border border-white/[0.1] hover:border-white/[0.24] text-[#F4F3EF] text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-[#8E8D8A]" />
                    <span>Simpan Offline</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onOpenContextMenu(heroTrack)}
                  aria-label="Opsi lagu pilihan"
                  className="w-11 h-11 rounded-[4px] border border-white/[0.08] hover:border-white/[0.22] text-[#8E8D8A] hover:text-[#F4F3EF] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Right 5-Col Open Hairline Track Index (Zero Nested Boxes) */}
          <div className="lg:col-span-5 flex flex-col justify-between">
            <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-white/[0.07]">
              <div className="min-w-0">
                <h2 className="font-display text-2xl font-semibold text-[#F4F3EF] truncate">
                  Selaras Ritme Anda
                </h2>
                <p className="font-mono text-[11px] tabular-nums text-[#8E8D8A] truncate mt-0.5">
                  {psychState.adaptationLabel} · {psychState.preferredBpm} BPM
                </p>
              </div>
              <button
                type="button"
                onClick={onGoExplore}
                className="text-xs font-medium text-[#FF4D2D] hover:underline cursor-pointer shrink-0 whitespace-nowrap"
              >
                Eksplorasi →
              </button>
            </div>

            <div className="divide-y divide-white/[0.07] flex-1 flex flex-col justify-center">
              {curatorTracks.map((track, idx) => {
                const active = currentTrack?.id === track.id;
                const saved = offlineIds.has(track.id);
                const prof = analyzeTrackPsychology(track);
                return (
                  <div
                    key={`index-${track.id}`}
                    className="group flex items-center gap-3 py-3 transition-colors"
                  >
                    <span
                      className={`font-mono text-[11px] tabular-nums w-5 shrink-0 ${
                        active ? 'text-[#FF4D2D]' : 'text-[#5E5D5A]'
                      }`}
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        active ? onTogglePlayPause() : onPlayTrack(track, heroContext)
                      }
                      className="relative w-10 h-10 rounded-[3px] overflow-hidden border border-white/[0.08] shrink-0 cursor-pointer"
                    >
                      <TrackArtwork
                        track={track}
                        extraDataSaver={extraDataSaver}
                        isOfflineSaved={saved}
                        isActive={active}
                        className="w-full h-full rounded-none"
                      />
                      <div
                        className={`absolute inset-0 bg-black/55 flex items-center justify-center transition-opacity ${
                          active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                        }`}
                      >
                        {active && isPlaying ? (
                          <Pause className="w-3.5 h-3.5 text-[#FF4D2D] fill-[#FF4D2D]" />
                        ) : (
                          <Play className="w-3.5 h-3.5 text-[#F4F3EF] fill-[#F4F3EF] ml-0.5" />
                        )}
                      </div>
                    </button>

                    <div
                      onClick={() =>
                        active ? onTogglePlayPause() : onPlayTrack(track, heroContext)
                      }
                      className="min-w-0 flex-1 cursor-pointer"
                    >
                      <p
                        className={`text-[13px] font-medium truncate transition-colors ${
                          active ? 'text-[#FF4D2D]' : 'text-[#F4F3EF] group-hover:text-white'
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="text-[11px] text-[#8E8D8A] truncate">
                        {track.artist} · {prof.quadrantLabel}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {saved && (
                        <Check
                          className="w-3.5 h-3.5 text-[#FF4D2D]"
                          aria-label="Tersimpan Offline"
                        />
                      )}
                      <span className="font-mono text-[11px] tabular-nums text-[#8E8D8A]">
                        {formatDuration(track.duration)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenContextMenu(track)}
                        aria-label={`Opsi untuk ${track.title}`}
                        className="w-7 h-7 rounded-[4px] hover:bg-white/[0.06] text-[#5E5D5A] hover:text-[#F4F3EF] flex items-center justify-center cursor-pointer"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      ) : null}

      {/* Recently Played Shelf */}
      {recentlyPlayed.length > 0 && (
        <ShelfRow
          id="recently-played"
          indexLabel={String(shelfCounter++).padStart(2, '0')}
          title="Baru Diputar"
          subtitle="Riwayat pemutaran terbaru yang menyesuaikan profil ritme Anda"
          tracks={recentlyPlayed}
          extraDataSaver={extraDataSaver}
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          offlineIds={offlineIds}
          onPlayTrack={onPlayTrack}
          onTogglePlayPause={onTogglePlayPause}
          onOpenContextMenu={onOpenContextMenu}
        />
      )}

      {/* Globally Neutral Full-Length Shelves */}
      {isLoading && shelves.length === 0 ? (
        <div className="space-y-8 pt-6 border-t border-white/[0.07]">
          {[0, 1].map((row) => (
            <div key={row} className="space-y-4">
              <div className="h-7 w-48 rounded-[3px] bg-[#141417] animate-pulse" />
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-5">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="aspect-square rounded-[4px] bg-[#141417] border border-white/[0.07] animate-pulse"
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        shelves.map((shelf) => (
          <ShelfRow
            key={shelf.id}
            id={shelf.id}
            indexLabel={String(shelfCounter++).padStart(2, '0')}
            title={shelf.title}
            subtitle={shelf.subtitle}
            tracks={shelf.tracks}
            extraDataSaver={extraDataSaver}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            offlineIds={offlineIds}
            onPlayTrack={onPlayTrack}
            onTogglePlayPause={onTogglePlayPause}
            onOpenContextMenu={onOpenContextMenu}
          />
        ))
      )}
    </div>
  );
};
