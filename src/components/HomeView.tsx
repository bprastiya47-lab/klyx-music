import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Download,
  Flame,
  Headphones,
  LayoutGrid,
  Loader2,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  SEARCH_FILTER_OPTIONS,
  type DownloadState,
  type HomeShelf,
  type SearchFilterMode,
  type Track,
} from '../types/music';
import {
  getTranslations,
  triggerHaptic,
  type AppLanguage,
} from '../utils/appPreferences';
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
  listenerName?: string;
  language?: AppLanguage;
  activeCategoryMode?: SearchFilterMode;
  onRefresh: () => void;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onTogglePlayPause: () => void;
  onDownloadTrack: (track: Track) => void;
  onOpenContextMenu: (track: Track) => void;
  onGoExplore: () => void;
  onSelectCategory?: (mode: SearchFilterMode) => void;
  onOpenQueue?: () => void;
  onOpenEq?: () => void;
  onOpenSettings?: () => void;
}

function getCategoryIcon(mode: SearchFilterMode): React.ReactNode {
  switch (mode) {
    case 'all':
      return <LayoutGrid className="w-3.5 h-3.5" />;
    case 'trending':
      return <Flame className="w-3.5 h-3.5" />;
    case 'official':
      return <Disc3 className="w-3.5 h-3.5" />;
    case 'remix':
      return <Sparkles className="w-3.5 h-3.5" />;
    case 'acoustic':
      return <Music2 className="w-3.5 h-3.5" />;
    case 'instrumental':
      return <Headphones className="w-3.5 h-3.5" />;
  }
}

function getTimePhaseShort(): string {
  const h = new Date().getHours();
  if (h < 11) return 'Pagi';
  if (h < 15) return 'Siang';
  if (h < 18) return 'Sore';
  return 'Malam';
}

function useLongPressHandlers(onLongPress: () => void) {
  const timerRef = useRef<number | null>(null);
  const firedRef = useRef(false);

  const start = () => {
    firedRef.current = false;
    timerRef.current = window.setTimeout(() => {
      firedRef.current = true;
      triggerHaptic(14);
      onLongPress();
    }, 520);
  };

  const cancel = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  return {
    onTouchStart: start,
    onTouchEnd: cancel,
    onTouchMove: cancel,
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      onLongPress();
    },
    wasLongPress: () => firedRef.current,
  };
}

const ShelfTrackCard: React.FC<{
  track: Track;
  contextList: Track[];
  extraDataSaver: boolean;
  isCurrent: boolean;
  isPlaying: boolean;
  isSaved: boolean;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onTogglePlayPause: () => void;
  onOpenContextMenu: (track: Track) => void;
}> = ({
  track,
  contextList,
  extraDataSaver,
  isCurrent,
  isPlaying,
  isSaved,
  onPlayTrack,
  onTogglePlayPause,
  onOpenContextMenu,
}) => {
  const longPress = useLongPressHandlers(() => onOpenContextMenu(track));
  const prof = useMemo(() => analyzeTrackPsychology(track), [track]);

  return (
    <article
      onTouchStart={longPress.onTouchStart}
      onTouchEnd={longPress.onTouchEnd}
      onTouchMove={longPress.onTouchMove}
      onContextMenu={longPress.onContextMenu}
      className="group snap-start shrink-0 w-[166px] sm:w-[196px] rounded-[24px] bg-[#141B16] border border-white/[0.06] p-2.5 flex flex-col transition-all duration-200 hover:border-white/[0.14] active:scale-[0.98]"
    >
      <div
        onClick={() => {
          if (longPress.wasLongPress()) return;
          triggerHaptic(8);
          if (isCurrent) onTogglePlayPause();
          else onPlayTrack(track, contextList);
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (isCurrent) onTogglePlayPause();
            else onPlayTrack(track, contextList);
          }
        }}
        className={`relative aspect-square w-full rounded-[18px] overflow-hidden cursor-pointer bg-[#0B0F0C] ${
          isCurrent ? 'ring-2 ring-[var(--takt-accent)]' : ''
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
          className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#0B0F0C]/90 via-[#0B0F0C]/35 to-transparent pointer-events-none"
        />

        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-[#0B0F0C]/70 backdrop-blur-md border border-white/10 text-[10px] font-medium text-white/90">
          {prof.estimatedBpm} BPM
        </span>

        <span className="absolute bottom-2 left-2.5 font-mono text-[11px] font-semibold takt-tabular text-[var(--takt-accent)]">
          {formatDuration(track.duration)}
        </span>

        <div
          className={`absolute bottom-2 right-2 w-9 h-9 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] flex items-center justify-center transition-all duration-150 shadow-lg ${
            isCurrent
              ? 'opacity-100 scale-100'
              : 'opacity-90 sm:opacity-0 sm:translate-y-1 group-hover:opacity-100 group-hover:translate-y-0'
          }`}
        >
          {isCurrent && isPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </div>
      </div>

      <div className="mt-2.5 px-1 flex items-start justify-between gap-1.5">
        <div
          onClick={() => {
            if (isCurrent) onTogglePlayPause();
            else onPlayTrack(track, contextList);
          }}
          className="min-w-0 flex-1 cursor-pointer"
        >
          <h3
            className={`text-[13px] font-semibold tracking-tight line-clamp-1 transition-colors ${
              isCurrent ? 'text-[var(--takt-accent)]' : 'text-white'
            }`}
          >
            {track.title}
          </h3>
          <p className="text-[11px] text-white/60 truncate mt-0.5">
            {track.artist}
            {isSaved ? ' · Offline' : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenContextMenu(track)}
          aria-label={`Opsi untuk ${track.title}`}
          className="w-8 h-8 -mr-1 rounded-full hover:bg-white/[0.06] text-white/50 hover:text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
        >
          <MoreHorizontal className="w-4 h-4" />
        </button>
      </div>
    </article>
  );
};

const ShelfRow: React.FC<{
  id: string;
  title: string;
  subtitle: string;
  tracks: Track[];
  extraDataSaver: boolean;
  currentTrack: Track | null;
  isPlaying: boolean;
  offlineIds: Set<string>;
  seeAllLabel?: string;
  onSeeAll?: () => void;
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
  seeAllLabel,
  onSeeAll,
  onPlayTrack,
  onTogglePlayPause,
  onOpenContextMenu,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  if (tracks.length === 0) return null;

  const scrollShelf = (dir: -1 | 1) => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollBy({ left: dir * 420, behavior: 'smooth' });
  };

  return (
    <section aria-labelledby={`shelf-title-${id}`} className="space-y-3.5">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2
            id={`shelf-title-${id}`}
            className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-white"
          >
            {title}
          </h2>
          <p className="text-xs text-white/55 mt-0.5 truncate">{subtitle}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onSeeAll && seeAllLabel && (
            <button
              type="button"
              onClick={onSeeAll}
              className="text-xs font-medium text-[var(--takt-accent)] hover:underline whitespace-nowrap cursor-pointer px-1 py-1"
            >
              {seeAllLabel}
            </button>
          )}

          <div className="hidden sm:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollShelf(-1)}
              aria-label={`Geser kiri ${title}`}
              className="w-9 h-9 rounded-full bg-[#141B16] border border-white/[0.06] hover:border-white/20 text-white/60 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollShelf(1)}
              aria-label={`Geser kanan ${title}`}
              className="w-9 h-9 rounded-full bg-[#141B16] border border-white/[0.06] hover:border-white/20 text-white/60 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex gap-3.5 overflow-x-auto pb-1 no-scrollbar snap-x snap-mandatory"
      >
        {tracks.map((track) => (
          <ShelfTrackCard
            key={`${id}-${track.id}`}
            track={track}
            contextList={tracks}
            extraDataSaver={extraDataSaver}
            isCurrent={currentTrack?.id === track.id}
            isPlaying={isPlaying}
            isSaved={offlineIds.has(track.id)}
            onPlayTrack={onPlayTrack}
            onTogglePlayPause={onTogglePlayPause}
            onOpenContextMenu={onOpenContextMenu}
          />
        ))}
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
  listenerName = 'Pendengar',
  language = 'id',
  activeCategoryMode = 'all',
  onRefresh,
  onPlayTrack,
  onTogglePlayPause,
  onDownloadTrack,
  onOpenContextMenu,
  onGoExplore,
  onSelectCategory,
  onOpenQueue,
  onOpenEq,
  onOpenSettings,
}) => {
  const t = getTranslations(language);
  const [selectedChip, setSelectedChip] = useState<SearchFilterMode>(activeCategoryMode);

  const psychState = useMemo(
    () => computeListenerCircumplexState(recentlyPlayed),
    [recentlyPlayed]
  );

  const { heroTrack, heroProfile, heroContext, recommendedTracks } = useMemo(() => {
    const pool: Track[] = [];
    const seen = new Set<string>();
    for (const shelf of shelves) {
      for (const tr of shelf.tracks) {
        if (!seen.has(tr.id)) {
          seen.add(tr.id);
          pool.push(tr);
        }
      }
    }
    const ranked = rankTracksByPsychology(pool, recentlyPlayed);
    const featured = ranked[0] || null;
    return {
      heroTrack: featured,
      heroProfile: featured ? analyzeTrackPsychology(featured) : null,
      heroContext: ranked.slice(0, 14),
      recommendedTracks: ranked.slice(1, 9),
    };
  }, [recentlyPlayed, shelves]);

  const heroIsCurrent = Boolean(heroTrack && currentTrack?.id === heroTrack.id);
  const heroIsSaved = Boolean(heroTrack && offlineIds.has(heroTrack.id));
  const heroDownload = heroTrack ? downloads[heroTrack.id] : undefined;
  const heroLongPress = useLongPressHandlers(() => {
    if (heroTrack) onOpenContextMenu(heroTrack);
  });

  const initials = listenerName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || 'TK';

  const phaseShort = getTimePhaseShort();

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-8 pt-4 sm:pt-8 pb-8 space-y-6 sm:space-y-8">
      {/* B2. HEADER: Avatar + Greeting + Circadian Mood Subtext + Circular Bell & Filter */}
      <header className="flex items-center justify-between gap-3 pt-safe">
        <button
          type="button"
          onClick={() => {
            triggerHaptic(6);
            onOpenSettings?.();
          }}
          aria-label="Buka Pengaturan Profil"
          className="flex items-center gap-3 min-w-0 text-left group cursor-pointer"
        >
          <div className="w-11 h-11 rounded-full bg-[#141B16] border border-[var(--takt-accent)]/40 flex items-center justify-center shrink-0 text-sm font-display font-bold text-[var(--takt-accent)] group-hover:border-[var(--takt-accent)] transition-colors">
            {initials}
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-2xl font-semibold tracking-tight text-white truncate leading-tight">
              {t.greetingPrefix}, {listenerName}
            </h1>
            <p className="text-xs text-white/60 truncate mt-0.5">
              {phaseShort} • {psychState.phase.label}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              onOpenQueue?.();
            }}
            aria-label="Buka antrean dan aktivitas"
            className="w-11 h-11 rounded-full bg-[#141B16] border border-white/[0.06] hover:border-white/20 text-white/80 hover:text-white flex items-center justify-center active:scale-95 transition-all cursor-pointer"
          >
            <Bell className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              onOpenEq?.();
            }}
            aria-label="Buka Equalizer dan Filter Audio"
            className="w-11 h-11 rounded-full bg-[#141B16] border border-white/[0.06] hover:border-[var(--takt-accent)]/50 text-white/80 hover:text-[var(--takt-accent)] flex items-center justify-center active:scale-95 transition-all cursor-pointer"
          >
            <SlidersHorizontal className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading || !isOnline}
            aria-label="Segarkan katalog"
            className="hidden sm:inline-flex h-11 px-4 rounded-full bg-[#141B16] hover:bg-[#1B241E] border border-white/[0.06] text-xs font-medium text-white items-center gap-2 transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[var(--takt-accent)] ${isLoading ? 'animate-spin' : ''}`}
            />
            <span>{fromCache ? 'Cache 0 KB' : 'Segarkan'}</span>
          </button>
        </div>
      </header>

      {/* B2. FULL-WIDTH PILL SEARCH BAR (tapping opens Search tab) */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => {
            triggerHaptic(6);
            onGoExplore();
          }}
          aria-label="Buka pencarian katalog musik"
          className="flex-1 h-12 px-4 rounded-full bg-[#141B16] border border-white/[0.06] hover:border-white/15 flex items-center gap-3 text-left transition-colors active:scale-[0.99] cursor-pointer"
        >
          <Search className="w-4 h-4 text-white/50 shrink-0" />
          <span className="text-sm text-white/50 truncate flex-1">{t.searchPlaceholder}</span>
          <span className="w-8 h-8 rounded-full bg-white/[0.05] flex items-center justify-center text-white/70 shrink-0">
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </span>
        </button>
      </div>

      {/* B2. HORIZONTAL CATEGORY CHIPS (Scroll, Snap, Active = Lime) */}
      <div
        role="group"
        aria-label="Kategori musik"
        className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar snap-x snap-mandatory -mx-4 px-4 sm:mx-0 sm:px-0"
      >
        {SEARCH_FILTER_OPTIONS.map((opt) => {
          const active = selectedChip === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                triggerHaptic(6);
                setSelectedChip(opt.id);
                if (opt.id !== 'all') {
                  onSelectCategory?.(opt.id);
                }
              }}
              className={`snap-start min-h-[40px] px-4 rounded-full text-xs font-semibold inline-flex items-center gap-2 transition-all duration-200 active:scale-[0.97] whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[var(--takt-accent)] text-[#0B0F0C] takt-lime-glow'
                  : 'bg-[#141B16] border border-white/[0.06] text-white/70 hover:text-white hover:border-white/15'
              }`}
            >
              {getCategoryIcon(opt.id)}
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {/* B2. FEATURED ("Pilihan Untukmu" + "Lihat semua") — Large Listing-Style Card */}
      <section aria-label={t.featuredTitle} className="space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-white">
            {t.featuredTitle}
          </h2>
          <button
            type="button"
            onClick={onGoExplore}
            className="text-xs font-medium text-[var(--takt-accent)] hover:underline cursor-pointer px-1 py-1"
          >
            {t.seeAll}
          </button>
        </div>

        {isLoading && shelves.length === 0 ? (
          <div className="h-[340px] rounded-[26px] bg-[#141B16] border border-white/[0.06] animate-pulse" />
        ) : heroTrack ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Main Listing-Style Featured Card */}
            <article
              onTouchStart={heroLongPress.onTouchStart}
              onTouchEnd={heroLongPress.onTouchEnd}
              onTouchMove={heroLongPress.onTouchMove}
              onContextMenu={heroLongPress.onContextMenu}
              className="lg:col-span-7 rounded-[26px] bg-[#141B16] border border-white/[0.06] overflow-hidden shadow-[0_18px_40px_rgba(0,0,0,0.45)] flex flex-col"
            >
              {/* Full-bleed Cover with Scrim + Top Badges + Play Circle */}
              <div
                onClick={() => {
                  if (heroLongPress.wasLongPress()) return;
                  triggerHaptic(10);
                  if (heroIsCurrent) onTogglePlayPause();
                  else onPlayTrack(heroTrack, heroContext);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (heroIsCurrent) onTogglePlayPause();
                    else onPlayTrack(heroTrack, heroContext);
                  }
                }}
                className="relative w-full aspect-[16/10] sm:aspect-[16/9] bg-[#0B0F0C] overflow-hidden cursor-pointer group"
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
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#141B16] via-[#0B0F0C]/25 to-[#0B0F0C]/30 pointer-events-none"
                />

                {/* Top-Left Mood Badge & Top-Right BPM Badge */}
                <div className="absolute top-3.5 left-3.5 right-3.5 flex items-center justify-between gap-2">
                  <span className="px-3 py-1.5 rounded-full takt-glass text-[11px] font-medium text-white truncate max-w-[65%]">
                    Mood: {heroProfile ? heroProfile.quadrantLabel : 'Pilihan Global'}
                  </span>
                  <span className="px-3 py-1.5 rounded-full takt-glass font-mono text-[11px] font-semibold takt-tabular text-[var(--takt-accent)] inline-flex items-center gap-1 shrink-0">
                    <Activity className="w-3 h-3" />
                    {heroProfile ? `${heroProfile.estimatedBpm} BPM` : 'Hi-Fi'}
                  </span>
                </div>

                {/* Bottom-Right Play CTA */}
                <div className="absolute bottom-3.5 right-3.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenContextMenu(heroTrack);
                    }}
                    aria-label="Opsi lagu pilihan"
                    className="w-11 h-11 rounded-full takt-glass text-white flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                  <span className="w-12 h-12 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] takt-lime-glow flex items-center justify-center group-hover:scale-105 active:scale-95 transition-transform">
                    {heroIsCurrent && isPlaying ? (
                      <Pause className="w-5 h-5 fill-current" />
                    ) : (
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    )}
                  </span>
                </div>
              </div>

              {/* Card Body: Title + Artist + Lime Duration + 3 Spec Pills */}
              <div className="p-4 sm:p-5 space-y-3.5 flex-1 flex flex-col justify-between">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white line-clamp-1">
                      {heroTrack.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-white/60 truncate mt-0.5">
                      {heroTrack.artist}
                    </p>
                  </div>
                  <span className="font-display text-lg sm:text-xl font-bold takt-tabular text-[var(--takt-accent)] shrink-0">
                    {formatDuration(heroTrack.duration)}
                  </span>
                </div>

                {/* Spec Row (BPM, Genre, Offline/Duration) */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-3 py-1 rounded-full bg-white/[0.05] text-[11px] font-medium text-white/80 takt-tabular">
                      {heroProfile ? `${heroProfile.estimatedBpm} BPM` : 'Full'}
                    </span>
                    <span className="px-3 py-1 rounded-full bg-white/[0.05] text-[11px] font-medium text-white/80 truncate max-w-[130px]">
                      {heroTrack.genre || 'Global'}
                    </span>
                    <span className="px-3 py-1 rounded-full bg-white/[0.05] text-[11px] font-medium text-white/80 takt-tabular">
                      {formatDuration(heroTrack.duration)}
                    </span>
                  </div>

                  {heroIsSaved ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--takt-accent)]">
                      <Check className="w-3.5 h-3.5" />
                      <span>Offline</span>
                    </span>
                  ) : heroDownload?.status === 'downloading' ? (
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] takt-tabular text-[var(--takt-accent)]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{heroDownload.progress}%</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(8);
                        onDownloadTrack(heroTrack);
                      }}
                      className="min-h-[36px] px-3.5 rounded-full bg-white/[0.06] hover:bg-[var(--takt-accent)] hover:text-[#0B0F0C] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Simpan</span>
                    </button>
                  )}
                </div>
              </div>
            </article>

            {/* Desktop Side Index (Quick Psychology Queue) */}
            <div className="hidden lg:flex lg:col-span-5 rounded-[26px] bg-[#141B16] border border-white/[0.06] p-5 flex-col justify-between">
              <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-white/[0.06]">
                <div className="min-w-0">
                  <h3 className="font-display text-xl font-semibold text-white truncate">
                    Selaras Ritme Anda
                  </h3>
                  <p className="font-mono text-[11px] takt-tabular text-white/55 truncate mt-0.5">
                    {psychState.adaptationLabel} · {psychState.preferredBpm} BPM
                  </p>
                </div>
              </div>

              <div className="divide-y divide-white/[0.06] flex-1 flex flex-col justify-center">
                {recommendedTracks.slice(0, 4).map((track, idx) => {
                  const active = currentTrack?.id === track.id;
                  const saved = offlineIds.has(track.id);
                  const prof = analyzeTrackPsychology(track);
                  return (
                    <div
                      key={`desk-idx-${track.id}`}
                      className="group flex items-center gap-3 py-3"
                    >
                      <span
                        className={`font-mono text-[11px] takt-tabular w-5 shrink-0 ${
                          active ? 'text-[var(--takt-accent)]' : 'text-white/40'
                        }`}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>

                      <button
                        type="button"
                        onClick={() =>
                          active ? onTogglePlayPause() : onPlayTrack(track, heroContext)
                        }
                        className="relative w-11 h-11 rounded-2xl overflow-hidden shrink-0 cursor-pointer"
                      >
                        <TrackArtwork
                          track={track}
                          extraDataSaver={extraDataSaver}
                          isOfflineSaved={saved}
                          isActive={active}
                          className="w-full h-full rounded-none"
                        />
                        <div
                          className={`absolute inset-0 bg-black/50 flex items-center justify-center transition-opacity ${
                            active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                          }`}
                        >
                          {active && isPlaying ? (
                            <Pause className="w-3.5 h-3.5 text-[var(--takt-accent)] fill-current" />
                          ) : (
                            <Play className="w-3.5 h-3.5 text-white fill-current ml-0.5" />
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
                          className={`text-sm font-medium truncate ${
                            active ? 'text-[var(--takt-accent)]' : 'text-white'
                          }`}
                        >
                          {track.title}
                        </p>
                        <p className="text-[11px] text-white/55 truncate">
                          {track.artist} · {prof.quadrantLabel}
                        </p>
                      </div>

                      <span className="font-mono text-[11px] takt-tabular text-white/60 shrink-0">
                        {formatDuration(track.duration)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* B2. DIREKOMENDASIKAN (Psychology Engine Carousel) */}
      {recommendedTracks.length > 0 && (
        <ShelfRow
          id="recommended-psych"
          title={t.recommendedTitle}
          subtitle={`${psychState.adaptationLabel} • Target ${psychState.preferredBpm} BPM`}
          tracks={recommendedTracks}
          extraDataSaver={extraDataSaver}
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          offlineIds={offlineIds}
          seeAllLabel={t.seeAll}
          onSeeAll={onGoExplore}
          onPlayTrack={onPlayTrack}
          onTogglePlayPause={onTogglePlayPause}
          onOpenContextMenu={onOpenContextMenu}
        />
      )}

      {/* RECENTLY PLAYED SHELF */}
      {recentlyPlayed.length > 0 && (
        <ShelfRow
          id="recently-played"
          title={t.recentlyPlayedTitle}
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

      {/* GLOBAL SHELVES */}
      {isLoading && shelves.length === 0 ? (
        <div className="space-y-6">
          {[0, 1].map((row) => (
            <div key={row} className="space-y-3">
              <div className="h-6 w-44 rounded-full bg-[#141B16] animate-pulse" />
              <div className="flex gap-3.5 overflow-hidden">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="w-[166px] h-[220px] shrink-0 rounded-[24px] bg-[#141B16] border border-white/[0.06] animate-pulse"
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
