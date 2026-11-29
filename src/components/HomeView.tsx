import React, { useMemo } from 'react';
import {
  Activity,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  MoreHorizontal,
  Pause,
  Play,
  RefreshCw,
  Sparkles,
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
    scrollRef.current.scrollBy({ left: dir * 440, behavior: 'smooth' });
  };

  return (
    <section aria-labelledby={`shelf-title-${id}`} className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h2
            id={`shelf-title-${id}`}
            className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#F1F5F9]"
          >
            {title}
          </h2>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-1 truncate">{subtitle}</p>
        </div>

        <div className="hidden sm:flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => scrollShelf(-1)}
            aria-label={`Geser kiri ${title}`}
            className="w-9 h-9 rounded-full bg-[#13161E] border border-white/[0.06] hover:border-[#E5B980]/40 text-[#94A3B8] hover:text-[#F1F5F9] flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollShelf(1)}
            aria-label={`Geser kanan ${title}`}
            className="w-9 h-9 rounded-full bg-[#13161E] border border-white/[0.06] hover:border-[#E5B980]/40 text-[#94A3B8] hover:text-[#F1F5F9] flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Modern Vertical Vinyl / Cassette Sleeve Cards */}
      <div
        ref={scrollRef}
        className="flex gap-4 overflow-x-auto pb-2 no-scrollbar snap-x snap-mandatory"
      >
        {tracks.map((track) => {
          const isCurrent = currentTrack?.id === track.id;
          const isSaved = offlineIds.has(track.id);

          return (
            <article
              key={`${id}-${track.id}`}
              className={`group snap-start shrink-0 w-[168px] sm:w-[198px] rounded-2xl p-3 bg-[#13161E] border transition-all duration-300 flex flex-col ${
                isCurrent
                  ? 'border-[#E5B980]/55 shadow-[0_14px_36px_rgba(229,185,128,0.13)]'
                  : 'border-white/[0.06] hover:border-[#E5B980]/30 hover:-translate-y-0.5 hover:bg-[#171B26]'
              }`}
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
                className="relative aspect-square w-full rounded-xl overflow-hidden cursor-pointer bg-[#0A0C10]"
              >
                <TrackArtwork
                  track={track}
                  extraDataSaver={extraDataSaver}
                  isOfflineSaved={isSaved}
                  isActive={isCurrent}
                  size="md"
                  className="w-full h-full rounded-xl group-hover:scale-[1.04] transition-transform duration-500"
                />

                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#0A0C10]/85 via-[#0A0C10]/30 to-transparent pointer-events-none"
                />

                <span className="absolute bottom-2 left-2 font-mono text-[10px] tabular-nums px-1.5 py-0.5 rounded-md bg-[#0A0C10]/80 backdrop-blur-md text-[#F1F5F9] border border-white/[0.08]">
                  {formatDuration(track.duration)}
                </span>

                {isSaved && (
                  <span
                    title="Tersimpan di Offline Deck (0 KB)"
                    className="absolute top-2 left-2 w-6 h-6 rounded-full bg-[#0A0C10]/85 backdrop-blur-md border border-[#E5B980]/45 flex items-center justify-center text-[#E5B980]"
                  >
                    <Check className="w-3 h-3" />
                  </span>
                )}

                <div
                  className={`absolute bottom-2 right-2 w-10 h-10 rounded-full bg-[#E5B980] text-[#0A0C10] shadow-xl flex items-center justify-center transition-all duration-200 ${
                    isCurrent
                      ? 'opacity-100 translate-y-0'
                      : 'opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0'
                  }`}
                >
                  {isCurrent && isPlaying ? (
                    <Pause className="w-4 h-4 fill-[#0A0C10]" />
                  ) : (
                    <Play className="w-4 h-4 fill-[#0A0C10] ml-0.5" />
                  )}
                </div>
              </div>

              <div className="mt-3 flex items-start justify-between gap-1.5 flex-1">
                <div className="min-w-0 flex-1">
                  <h3
                    onClick={() =>
                      isCurrent ? onTogglePlayPause() : onPlayTrack(track, tracks)
                    }
                    className={`text-[13px] font-semibold tracking-tight line-clamp-1 cursor-pointer ${
                      isCurrent ? 'text-[#E5B980]' : 'text-[#F1F5F9]'
                    }`}
                  >
                    {track.title}
                  </h3>
                  <p className="text-[11px] text-[#94A3B8] line-clamp-1 mt-0.5">
                    {track.artist}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenContextMenu(track)}
                  aria-label={`Opsi untuk ${track.title}`}
                  className="w-7 h-7 -mr-1 rounded-full hover:bg-white/[0.08] text-[#94A3B8] hover:text-[#F1F5F9] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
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

  // Globally Neutral Music Psychology Engine (Circumplex Model x Circadian Adaptation)
  const psychState = useMemo(
    () => computeListenerCircumplexState(recentlyPlayed),
    [recentlyPlayed]
  );

  // Rank global pool purely by listener's behavioral Circumplex centroid + Circadian phase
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

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 pt-7 space-y-12">
      {/* Editorial Greeting + Circadian Phase Indicator */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#E5B980]">
            {psychState.phase.label}
          </p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#F1F5F9]">
            {greeting}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#94A3B8] max-w-xl">
            {psychState.phase.subtitle} · Target tempo{' '}
            <span className="font-mono text-[#F1F5F9]/85">{psychState.phase.targetBpmRange}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-[#94A3B8] px-3 py-1.5 rounded-xl bg-[#13161E] border border-white/[0.06]">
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
            className="h-9 px-3.5 rounded-xl bg-[#13161E] hover:bg-[#191D28] border border-white/[0.06] text-xs font-medium text-[#F1F5F9] inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#E5B980] ${isLoading ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>
        </div>
      </div>

      {/* HERO SPOTLIGHT BANNER + CIRCUMPLEX X CIRCADIAN BENTO STACK */}
      {isLoading && shelves.length === 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 h-[290px] rounded-3xl bg-[#13161E] border border-white/[0.06] animate-pulse" />
          <div className="lg:col-span-5 h-[290px] rounded-3xl bg-[#13161E] border border-white/[0.06] animate-pulse" />
        </div>
      ) : heroTrack ? (
        <section
          aria-label="Sorotan Utama & Rekomendasi Psikologi Musik"
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
        >
          {/* Horizontal Editorial Featured Track Hero Banner */}
          <div className="lg:col-span-7 relative rounded-3xl bg-[#13161E] border border-white/[0.06] p-6 sm:p-7 overflow-hidden flex flex-col sm:flex-row items-center gap-6 justify-between">
            <div
              aria-hidden="true"
              className="absolute -top-24 -right-24 w-80 h-80 rounded-full blur-[95px] opacity-30 pointer-events-none"
              style={{
                background: `radial-gradient(circle, rgba(${heroTrack.dominantColor || '229, 185, 128'}, 0.9), transparent 70%)`,
              }}
            />

            {/* Vinyl Sleeve Visual */}
            <div className="relative shrink-0 w-44 h-44 sm:w-52 sm:h-52 flex items-center">
              <div
                aria-hidden="true"
                className={`hidden sm:block absolute -right-6 w-44 h-44 rounded-full bg-[#090B0F] border border-white/[0.08] shadow-2xl ${
                  heroIsCurrent && isPlaying ? 'animate-takt-spin' : ''
                }`}
              >
                <div className="absolute inset-5 rounded-full border border-white/[0.05]" />
                <div className="absolute inset-11 rounded-full border border-white/[0.05]" />
                <div className="absolute inset-0 m-auto w-11 h-11 rounded-full bg-[#E5B980]/25 border border-[#E5B980]/50" />
              </div>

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
                className="relative z-10 w-44 h-44 sm:w-48 sm:h-48 rounded-2xl overflow-hidden shadow-[0_18px_45px_rgba(0,0,0,0.65)] border border-white/[0.1] cursor-pointer group"
              >
                <TrackArtwork
                  track={heroTrack}
                  extraDataSaver={extraDataSaver}
                  isOfflineSaved={heroIsSaved}
                  isActive={heroIsCurrent}
                  preferHd
                  size="lg"
                  className="w-full h-full rounded-2xl group-hover:scale-[1.03] transition-transform duration-500"
                />
              </div>
            </div>

            {/* Editorial Copy & Primary Actions */}
            <div className="relative z-10 flex-1 min-w-0 text-center sm:text-left sm:pl-4 space-y-3">
              <div className="inline-flex items-center gap-2 font-mono text-[10px] tracking-[0.16em] uppercase text-[#E5B980]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {heroProfile
                    ? `${heroProfile.quadrantLabel} · ~${heroProfile.estimatedBpm} BPM · ${formatDuration(heroTrack.duration)}`
                    : `Sorotan Global · ${formatDuration(heroTrack.duration)}`}
                </span>
              </div>

              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F1F5F9] line-clamp-2 leading-tight">
                  {heroTrack.title}
                </h2>
                <p className="mt-1.5 text-sm text-[#94A3B8] truncate">{heroTrack.artist}</p>
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    heroIsCurrent ? onTogglePlayPause() : onPlayTrack(heroTrack, heroContext)
                  }
                  className="h-11 px-5 rounded-full bg-[#E5B980] hover:bg-[#F0CCA0] text-[#0A0C10] font-semibold text-xs sm:text-sm inline-flex items-center gap-2 shadow-[0_8px_24px_rgba(229,185,128,0.28)] transition-all active:scale-95 cursor-pointer"
                >
                  {heroIsCurrent && isPlaying ? (
                    <>
                      <Pause className="w-4 h-4 fill-[#0A0C10]" />
                      <span>Jeda Lagu</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-[#0A0C10]" />
                      <span>Putar Penuh</span>
                    </>
                  )}
                </button>

                {heroIsSaved ? (
                  <span className="h-11 px-4 rounded-full bg-[#E5B980]/12 border border-[#E5B980]/35 text-[#E5B980] font-mono text-[11px] font-semibold inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5" />
                    <span>OFFLINE DECK</span>
                  </span>
                ) : heroDownload?.status === 'downloading' ? (
                  <span className="h-11 px-4 rounded-full bg-white/[0.06] border border-white/[0.08] text-[#F1F5F9] font-mono text-[11px] tabular-nums inline-flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E5B980]" />
                    <span>{heroDownload.progress}%</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onDownloadTrack(heroTrack)}
                    className="h-11 px-4 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[#F1F5F9] text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#E5B980]" />
                    <span>Simpan Offline</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onOpenContextMenu(heroTrack)}
                  aria-label="Opsi lagu sorotan"
                  className="w-11 h-11 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-[#94A3B8] hover:text-[#F1F5F9] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Right Bento Stack: Circumplex x Circadian Adaptive Selection */}
          <div className="lg:col-span-5 rounded-3xl bg-[#13161E]/90 border border-white/[0.06] p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-white/[0.06]">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-[#E5B980] shrink-0" />
                  <h2 className="font-display text-base font-bold text-[#F1F5F9] truncate">
                    Selaras Ritme Anda
                  </h2>
                </div>
                <p className="text-[11px] text-[#94A3B8] truncate mt-0.5">
                  {psychState.adaptationLabel} · ~{psychState.preferredBpm} BPM
                </p>
              </div>
              <button
                type="button"
                onClick={onGoExplore}
                className="font-mono text-[11px] text-[#E5B980] hover:underline cursor-pointer shrink-0"
              >
                Eksplorasi →
              </button>
            </div>

            <div className="mt-3 space-y-1.5 flex-1 flex flex-col justify-center">
              {curatorTracks.map((track) => {
                const active = currentTrack?.id === track.id;
                const saved = offlineIds.has(track.id);
                const prof = analyzeTrackPsychology(track);
                return (
                  <div
                    key={`bento-${track.id}`}
                    className={`group flex items-center gap-3 p-2 rounded-2xl transition-colors ${
                      active ? 'bg-[#E5B980]/10' : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        active ? onTogglePlayPause() : onPlayTrack(track, heroContext)
                      }
                      className="relative w-11 h-11 rounded-xl overflow-hidden shrink-0 cursor-pointer"
                    >
                      <TrackArtwork
                        track={track}
                        extraDataSaver={extraDataSaver}
                        isOfflineSaved={saved}
                        isActive={active}
                        className="w-full h-full rounded-xl"
                      />
                      <div
                        className={`absolute inset-0 bg-[#0A0C10]/55 flex items-center justify-center transition-opacity ${
                          active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                        }`}
                      >
                        {active && isPlaying ? (
                          <Pause className="w-4 h-4 text-[#E5B980] fill-[#E5B980]" />
                        ) : (
                          <Play className="w-4 h-4 text-[#E5B980] fill-[#E5B980] ml-0.5" />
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
                        className={`text-[13px] font-semibold truncate ${
                          active ? 'text-[#E5B980]' : 'text-[#F1F5F9]'
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="text-[11px] text-[#94A3B8] truncate">
                        {track.artist} · {prof.quadrantLabel}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {saved && (
                        <Check
                          className="w-3.5 h-3.5 text-[#E5B980]"
                          aria-label="Tersimpan Offline"
                        />
                      )}
                      <span className="font-mono text-[11px] tabular-nums text-[#94A3B8]">
                        {formatDuration(track.duration)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenContextMenu(track)}
                        aria-label={`Opsi untuk ${track.title}`}
                        className="w-7 h-7 rounded-full hover:bg-white/[0.08] text-[#94A3B8] hover:text-[#F1F5F9] flex items-center justify-center cursor-pointer"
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
          title="Baru Diputar"
          subtitle="Riwayat pribadi yang membentuk profil psikologi musik Anda"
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
        <div className="space-y-8">
          {[0, 1].map((row) => (
            <div key={row} className="space-y-4">
              <div className="h-6 w-52 rounded-lg bg-[#13161E] animate-pulse" />
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="aspect-[4/5] rounded-2xl bg-[#13161E] border border-white/[0.06] animate-pulse"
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
