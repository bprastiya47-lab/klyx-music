import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Disc3,
  Download,
  FileText,
  Flame,
  Globe2,
  Headphones,
  Heart,
  LayoutGrid,
  Loader2,
  Mic2,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  SEARCH_FILTER_OPTIONS,
  type DownloadState,
  type HomeShelf,
  type SearchFilterMode,
  type Track,
  type TrackBadge,
} from '../types/music';
import {
  getTranslations,
  REGION_OPTIONS,
  resolveEffectiveQuality,
  triggerHaptic,
  type AppLanguage,
  type AudioQuality,
  type RegionCode,
} from '../utils/appPreferences';
import { formatDuration } from '../utils/dataTracker';
import { extractDominantColor } from '../utils/colorAndLyrics';
import { analyzeTrackPsychology } from '../utils/musicPsychology';
import {
  buildFestivalShelfSpec,
  buildHomeCuratedSections,
  dedupeHomeTracks,
  isCleanHomeTrack,
} from '../utils/homeCuration';
import type { FestivalThemeSpec } from '../utils/festivalThemes';
import {
  fetchLazyHomeShelf,
  LAZY_GLOBAL_SHELF_SPECS,
  prefetchResolve,
  type LazyShelfSpec,
} from '../services/musicEngine';
import { cancelPrefetch } from '../services/sources/registry';
import { CURATED_RADIO_STATIONS } from '../services/sources/providers/radioAndPodcast';
import { TrackArtwork } from './TrackArtwork';
import { XKilatLoader } from './XKilatLoader';

export { isCleanHomeTrack };

export interface SavedSessionResume {
  track: Track;
  positionSec: number;
  queue: Track[];
  savedAt: number;
}

interface HomeViewProps {
  shelves: HomeShelf[];
  recentlyPlayed: Track[];
  isLoading: boolean;
  fromCache: boolean;
  updatedAt?: number;
  onlineFailed?: boolean;
  isOnline: boolean;
  extraDataSaver: boolean;
  audioQuality?: AudioQuality;
  currentTrack: Track | null;
  isPlaying: boolean;
  offlineIds: Set<string>;
  likedIds?: Set<string>;
  downloads: Record<string, DownloadState>;
  listenerName?: string;
  userAvatarUrl?: string | null;
  isLoggedIn?: boolean;
  language?: AppLanguage;
  regionCode?: RegionCode;
  activeCategoryMode?: SearchFilterMode;
  activeTopCategory?: 'all' | 'music' | 'podcast' | 'radio';
  savedSession?: SavedSessionResume | null;
  onResumeSavedSession?: () => void;
  onDismissSavedSession?: () => void;
  onRegionChange?: (code: RegionCode) => void;
  onRefresh: () => void;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onTogglePlayPause: () => void;
  onToggleLike?: (track: Track) => void;
  onDownloadTrack: (track: Track) => void;
  onOpenContextMenu: (track: Track) => void;
  onGoExplore: () => void;
  onSelectCategory?: (mode: SearchFilterMode) => void;
  onSelectMoodActivity?: (query: string, mode: SearchFilterMode) => void;
  onOpenQueue?: () => void;
  onOpenEq?: () => void;
  onOpenProfile?: () => void;
  onOpenSettings?: (focus?: 'diagnostics' | null) => void;
  activeFestival?: FestivalThemeSpec | null;
  onOpenBirthdayCard?: () => void;
}

const MOOD_ACTIVITIES: { id: string; label: string; query: string; mode: SearchFilterMode }[] = [
  { id: 'focus', label: 'Fokus', query: 'chill pop rnb instrumental focus', mode: 'all' },
  { id: 'workout', label: 'Olahraga', query: 'workout gym high energy electronic hip hop mix', mode: 'remix' },
  { id: 'chill', label: 'Santai', query: 'chill pop indie rnb vibes', mode: 'all' },
  { id: 'drive', label: 'Perjalanan', query: 'road trip night drive synthwave pop hits', mode: 'all' },
  { id: 'sleep', label: 'Tidur', query: 'soft calm pop ballad relaxing night music', mode: 'all' },
  { id: 'party', label: 'Pesta', query: 'dance club party remix hits 2025', mode: 'remix' },
  { id: 'galau', label: 'Galau', query: 'lagu galau sedih pop indonesia populer', mode: 'all' },
];

function getCategoryIcon(mode: SearchFilterMode): React.ReactNode {
  switch (mode) {
    case 'all':
      return <LayoutGrid className="w-3.5 h-3.5" />;
    case 'trending':
      return <Flame className="w-3.5 h-3.5" />;
    case 'official':
      return <Disc3 className="w-3.5 h-3.5" />;
    case 'cover':
      return <Mic2 className="w-3.5 h-3.5" />;
    case 'remix':
      return <Sparkles className="w-3.5 h-3.5" />;
    case 'live':
      return <Radio className="w-3.5 h-3.5" />;
    case 'acoustic':
      return <Music2 className="w-3.5 h-3.5" />;
    case 'lyrics':
      return <FileText className="w-3.5 h-3.5" />;
    case 'instrumental':
      return <Headphones className="w-3.5 h-3.5" />;
  }
}

function getBadgeLabel(badge?: TrackBadge): string | null {
  switch (badge) {
    case 'resmi':
      return 'Resmi';
    case 'cover':
      return 'Cover';
    case 'remix':
      return 'Remix';
    case 'live':
      return 'Live';
    case 'lirik':
      return 'Lirik';
    case 'fans':
      return 'Fans';
    default:
      return null;
  }
}

function getTimePhaseShort(): string {
  const h = new Date().getHours();
  if (h < 11) return 'Pagi';
  if (h < 15) return 'Siang';
  if (h < 18) return 'Sore';
  return 'Malam';
}

function formatUpdatedAgo(updatedAt?: number): string {
  if (!updatedAt) return '';
  const mins = Math.max(0, Math.round((Date.now() - updatedAt) / 60_000));
  if (mins <= 1) return 'Baru diperbarui';
  if (mins < 60) return `Diperbarui ${mins} mnt lalu`;
  const hrs = Math.round(mins / 60);
  return `Diperbarui ${hrs} jam lalu`;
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
  contextList?: Track[];
  extraDataSaver: boolean;
  audioQuality: AudioQuality;
  isCurrent: boolean;
  isPlaying: boolean;
  isSaved: boolean;
  isLiked: boolean;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onTogglePlayPause: () => void;
  onToggleLike?: (track: Track) => void;
  onOpenContextMenu: (track: Track) => void;
}> = ({
  track,
  contextList,
  extraDataSaver,
  audioQuality,
  isCurrent,
  isPlaying,
  isSaved,
  isLiked,
  onPlayTrack,
  onTogglePlayPause,
  onToggleLike,
  onOpenContextMenu,
}) => {
  const longPress = useLongPressHandlers(() => onOpenContextMenu(track));
  const prof = useMemo(() => analyzeTrackPsychology(track), [track]);
  const badgeText = getBadgeLabel(track.badge);
  const cardRef = useRef<HTMLElement | null>(null);

  const handlePrefetch = () => {
    prefetchResolve(track, resolveEffectiveQuality(audioQuality), extraDataSaver);
  };

  // F1: Speculative pre-resolve when card stays visible >= 400ms, cancel on exit
  useEffect(() => {
    const el = cardRef.current;
    if (!el || extraDataSaver || track.source === 'studio' || track.isPreviewOnly) return;
    if (typeof IntersectionObserver === 'undefined') return;

    let timer: number | null = null;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        if (visible) {
          if (timer === null) {
            timer = window.setTimeout(() => {
              timer = null;
              prefetchResolve(track, resolveEffectiveQuality(audioQuality), extraDataSaver);
            }, 420);
          }
        } else {
          if (timer !== null) {
            window.clearTimeout(timer);
            timer = null;
          }
          cancelPrefetch(track.id);
        }
      },
      { threshold: 0.6 }
    );
    observer.observe(el);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [audioQuality, extraDataSaver, track]);

  return (
    <article
      ref={cardRef}
      onMouseEnter={handlePrefetch}
      onTouchStart={() => {
        handlePrefetch();
        longPress.onTouchStart();
      }}
      onTouchEnd={longPress.onTouchEnd}
      onTouchMove={longPress.onTouchMove}
      onContextMenu={longPress.onContextMenu}
      className="group snap-start shrink-0 w-[152px] sm:w-[174px] flex flex-col transition-transform duration-150 active:scale-[0.98]"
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
        className={`relative aspect-square w-full rounded-xl overflow-hidden cursor-pointer bg-[#141414] shadow-lg ${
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
          className={`absolute bottom-2 right-2 w-10 h-10 rounded-full bg-[var(--takt-accent)] text-[#090909] flex items-center justify-center transition-all duration-150 shadow-xl ${
            isCurrent
              ? 'opacity-100 scale-100'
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

      <div className="mt-2 flex items-start justify-between gap-1">
        <div
          onClick={() => {
            if (isCurrent) onTogglePlayPause();
            else onPlayTrack(track, contextList);
          }}
          className="min-w-0 flex-1 cursor-pointer"
        >
          <h3
            className={`text-sm font-semibold tracking-tight line-clamp-2 leading-snug transition-colors ${
              isCurrent ? 'text-[var(--takt-accent)]' : 'text-[#F5F5F2]'
            }`}
          >
            {track.title}
          </h3>
          <p className="text-xs text-white/60 truncate mt-0.5">
            {track.artist}
            {isSaved ? ' · Offline' : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenContextMenu(track)}
          aria-label={`Opsi untuk ${track.title}`}
          className="w-7 h-7 -mr-1 rounded-full hover:bg-white/[0.06] text-white/45 hover:text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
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
  isStudioShelf?: boolean;
  extraDataSaver: boolean;
  audioQuality: AudioQuality;
  currentTrack: Track | null;
  isPlaying: boolean;
  offlineIds: Set<string>;
  likedIds: Set<string>;
  seeAllLabel?: string;
  onSeeAll?: () => void;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onTogglePlayPause: () => void;
  onToggleLike?: (track: Track) => void;
  onOpenContextMenu: (track: Track) => void;
}> = ({
  id,
  title,
  subtitle,
  tracks,
  isStudioShelf,
  extraDataSaver,
  audioQuality,
  currentTrack,
  isPlaying,
  offlineIds,
  likedIds,
  seeAllLabel,
  onSeeAll,
  onPlayTrack,
  onTogglePlayPause,
  onToggleLike,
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
          <div className="flex items-center gap-2">
            <h2
              id={`shelf-title-${id}`}
              className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-white truncate"
            >
              {title}
            </h2>
            {isStudioShelf && (
              <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.09] font-mono text-[10px] text-[#A1A1AA] shrink-0">
                0 KB · Bawaan
              </span>
            )}
          </div>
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
              className="w-9 h-9 rounded-full bg-[#141414] border border-white/[0.06] hover:border-white/20 text-white/60 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollShelf(1)}
              aria-label={`Geser kanan ${title}`}
              className="w-9 h-9 rounded-full bg-[#141414] border border-white/[0.06] hover:border-white/20 text-white/60 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex gap-3.5 overflow-x-auto pb-1 no-scrollbar snap-x snap-mandatory -mx-4 px-4 md:mx-0 md:px-0"
      >
        {tracks.map((track) => (
          <ShelfTrackCard
            key={`${id}-${track.id}`}
            track={track}
            contextList={isStudioShelf || id === 'curated-radio' ? tracks : undefined}
            extraDataSaver={extraDataSaver}
            audioQuality={audioQuality}
            isCurrent={currentTrack?.id === track.id}
            isPlaying={isPlaying}
            isSaved={offlineIds.has(track.id)}
            isLiked={likedIds.has(track.id)}
            onPlayTrack={onPlayTrack}
            onTogglePlayPause={onTogglePlayPause}
            onToggleLike={onToggleLike}
            onOpenContextMenu={onOpenContextMenu}
          />
        ))}
      </div>
    </section>
  );
};

const LazyGlobalShelfRow: React.FC<{
  spec: LazyShelfSpec;
  regionCode: RegionCode;
  isOnline: boolean;
  extraDataSaver: boolean;
  audioQuality: AudioQuality;
  currentTrack: Track | null;
  isPlaying: boolean;
  offlineIds: Set<string>;
  likedIds: Set<string>;
  onSeeAll: (query: string, mode: SearchFilterMode) => void;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onTogglePlayPause: () => void;
  onToggleLike?: (track: Track) => void;
  onOpenContextMenu: (track: Track) => void;
}> = ({
  spec,
  regionCode,
  isOnline,
  extraDataSaver,
  audioQuality,
  currentTrack,
  isPlaying,
  offlineIds,
  likedIds,
  onSeeAll,
  onPlayTrack,
  onTogglePlayPause,
  onToggleLike,
  onOpenContextMenu,
}) => {
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const [shelf, setShelf] = useState<HomeShelf | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'empty'>('idle');

  useEffect(() => {
    if (!isOnline || status !== 'idle') return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          setStatus('loading');
          void fetchLazyHomeShelf(spec, regionCode)
            .then((loaded) => {
              if (loaded && loaded.tracks.length > 0) {
                setShelf(loaded);
                setStatus('done');
              } else {
                setStatus('empty');
              }
            })
            .catch(() => setStatus('empty'));
        }
      },
      { rootMargin: '240px 0px' }
    );
    io.observe(node);
    return () => io.disconnect();
  }, [isOnline, regionCode, spec, status]);

  if (!isOnline || status === 'empty') return null;

  if (status === 'idle' || status === 'loading') {
    return <div ref={sentinelRef} className="h-1 w-full" aria-hidden="true" />;
  }

  if (!shelf) return null;

  const cleanTracks = dedupeHomeTracks(shelf.tracks);
  if (cleanTracks.length === 0) return null;

  return (
    <ShelfRow
      id={shelf.id}
      title={shelf.title}
      subtitle={shelf.subtitle}
      tracks={cleanTracks}
      extraDataSaver={extraDataSaver}
      audioQuality={audioQuality}
      currentTrack={currentTrack}
      isPlaying={isPlaying}
      offlineIds={offlineIds}
      likedIds={likedIds}
      seeAllLabel="Lihat semua"
      onSeeAll={() => onSeeAll(spec.query, spec.mode)}
      onPlayTrack={onPlayTrack}
      onTogglePlayPause={onTogglePlayPause}
      onToggleLike={onToggleLike}
      onOpenContextMenu={onOpenContextMenu}
    />
  );
};

export const HomeView: React.FC<HomeViewProps> = ({
  shelves,
  recentlyPlayed,
  isLoading,
  fromCache,
  updatedAt,
  onlineFailed = false,
  isOnline,
  extraDataSaver,
  audioQuality = 'auto',
  currentTrack,
  isPlaying,
  offlineIds,
  likedIds = new Set<string>(),
  downloads,
  listenerName = 'Pendengar',
  userAvatarUrl = null,
  isLoggedIn = false,
  language = 'id',
  regionCode = 'ID',
  activeCategoryMode = 'all',
  activeTopCategory = 'all',
  savedSession = null,
  onResumeSavedSession,
  onDismissSavedSession,
  onRegionChange,
  onRefresh,
  onPlayTrack,
  onTogglePlayPause,
  onToggleLike,
  onDownloadTrack: _onDownloadTrack,
  onOpenContextMenu,
  onGoExplore,
  onSelectCategory: _onSelectCategory,
  onSelectMoodActivity,
  onOpenQueue: _onOpenQueue,
  onOpenEq: _onOpenEq,
  onOpenProfile,
  onOpenSettings,
  activeFestival = null,
  onOpenBirthdayCard,
}) => {
  const t = getTranslations(language);
  const homeFilter = activeTopCategory;
  const [dismissedFestivalId, setDismissedFestivalId] = useState<string | null>(null);
  const [albumAccentRgb, setAlbumAccentRgb] = useState<string>('196, 241, 53');
  const [selectedQuickMood, setSelectedQuickMood] = useState<string | null>(null);

  const festivalShelfSpec = useMemo<LazyShelfSpec | null>(
    () => (activeFestival ? buildFestivalShelfSpec(activeFestival) : null),
    [activeFestival]
  );

  const {
    cleanRecent,
    psychState,
    onlineShelves,
    studioShelves,
    quickPicks,
    recommendedTracks,
  } = useMemo(
    () => buildHomeCuratedSections(shelves, recentlyPlayed),
    [shelves, recentlyPlayed]
  );

  const spotlightTrack = currentTrack || cleanRecent[0] || recommendedTracks[0] || quickPicks[0] || null;
  const activeRegionMeta =
    REGION_OPTIONS.find((r) => r.code === regionCode) || REGION_OPTIONS[0];

  // Extract editorial accent color directly from the active album cover
  useEffect(() => {
    let active = true;
    if (!spotlightTrack) return;
    void extractDominantColor(spotlightTrack.artworkUrl, spotlightTrack.id).then((rgb) => {
      if (active && rgb) setAlbumAccentRgb(rgb);
    });
    return () => {
      active = false;
    };
  }, [spotlightTrack?.artworkUrl, spotlightTrack?.id]);

  const radioTracks = useMemo<Track[]>(
    () =>
      CURATED_RADIO_STATIONS.map((st) => ({
        id: st.id,
        title: st.name,
        artist: `Radio ${st.country} · ${st.bitrateKbps} kbps`,
        genre: st.tags[0] || 'Radio',
        duration: 3600,
        artworkUrl: null,
        streamUrl: st.streamUrl,
        source: 'radio' as const,
      })),
    []
  );

  return (
    <div className="w-full pt-1 sm:pt-2 pb-36 md:pb-24 space-y-6">
      {/* Session Resume Banner (F9) */}
      {activeFestival && dismissedFestivalId !== activeFestival.id && (
        <div
          style={{
            background: activeFestival.bannerGradient,
            borderColor: `${activeFestival.accentHex}55`,
          }}
          className="relative rounded-[24px] border p-4 sm:p-5 overflow-hidden shadow-lg"
        >
          {/* Subtle seasonal particle shimmer */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {[10, 26, 44, 62, 78, 91].map((leftPct, i) => (
              <span
                key={i}
                className="klyx-festival-particle absolute top-0 rounded-full"
                style={{
                  left: `${leftPct}%`,
                  width: i % 2 === 0 ? '5px' : '4px',
                  height: i % 2 === 0 ? '5px' : '4px',
                  backgroundColor: i % 2 === 0 ? activeFestival.accentHex : activeFestival.secondaryHex,
                  ['--fp-delay' as string]: `${i * 0.6}s`,
                  ['--fp-dur' as string]: `${3.8 + (i % 3) * 0.8}s`,
                }}
              />
            ))}
          </div>

          <div className="relative z-10 flex items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0">
              <span
                style={{
                  backgroundColor: `${activeFestival.accentHex}22`,
                  color: activeFestival.accentHex,
                  borderColor: `${activeFestival.accentHex}44`,
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-extrabold uppercase tracking-widest"
              >
                <Sparkles className="w-3 h-3" />
                <span>{activeFestival.badgeLabel}</span>
              </span>
              <h2 className="font-display text-lg sm:text-xl font-extrabold text-white leading-snug">
                {activeFestival.greeting}
              </h2>
              <p className="text-xs text-white/75 leading-relaxed max-w-xl">
                {activeFestival.subtitle}
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {activeFestival.id === 'birthday' && onOpenBirthdayCard && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      onOpenBirthdayCard();
                    }}
                    className="h-8 px-3.5 rounded-full bg-[#B8F21D] text-[#060606] text-xs font-extrabold cursor-pointer"
                  >
                    Buka Kartu &amp; Soundtrack Ulang Tahun
                  </button>
                )}
                {onSelectMoodActivity && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      onSelectMoodActivity(activeFestival.shelfSeeds[0] || activeFestival.shelfTitle, 'all');
                    }}
                    className="h-8 px-3.5 rounded-full bg-white/10 hover:bg-white/16 border border-white/15 text-xs font-semibold text-white cursor-pointer"
                  >
                    Jelajahi {activeFestival.shelfTitle}
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setDismissedFestivalId(activeFestival.id)}
              aria-label="Tutup banner perayaan"
              className="w-8 h-8 rounded-full bg-black/30 hover:bg-black/50 flex items-center justify-center text-white/75 hover:text-white shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {savedSession && !currentTrack && onResumeSavedSession && (
        <div className="rounded-[22px] bg-[#141414] border border-[var(--takt-accent)]/30 p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <TrackArtwork
              track={savedSession.track}
              extraDataSaver={extraDataSaver}
              className="w-11 h-11 rounded-2xl shrink-0"
            />
            <div className="min-w-0">
              <p className="text-[11px] font-mono text-[var(--takt-accent)] uppercase tracking-wider">
                Lanjutkan dari {formatDuration(savedSession.positionSec)}
              </p>
              <p className="text-[13.5px] font-semibold text-white truncate">
                {savedSession.track.title}
              </p>
              <p className="text-[11.5px] text-[#A1A1AA] truncate">{savedSession.track.artist}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                onResumeSavedSession();
              }}
              className="h-9 px-4 rounded-full bg-[var(--takt-accent)] text-[#090909] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Lanjutkan</span>
            </button>
            {onDismissSavedSession && (
              <button
                type="button"
                onClick={onDismissSavedSession}
                aria-label="Tutup banner lanjutkan"
                className="w-9 h-9 rounded-full hover:bg-white/[0.06] text-white/50 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* HONEST ONLINE CATALOG FAILURE STATE (D1 fix — NEVER masks failure with synthetic Studio tracks!) */}
      {onlineFailed && onlineShelves.length === 0 && !isLoading && (
        <div className="rounded-[24px] bg-amber-500/10 border border-amber-400/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white">
                Katalog dunia belum bisa dijangkau
              </h2>
              <p className="text-xs text-amber-100/80 mt-0.5 leading-relaxed">
                {isOnline
                  ? 'Semua sumber katalog online sedang tidak merespons atau dibatasi jaringan. Coba segarkan lagi, atau buka Diagnostik untuk melihat status tiap sumber. Katalog KLYX Studio (Bawaan) tetap tersedia di bawah.'
                  : 'Perangkat sedang offline. Sambungkan internet untuk memuat katalog dunia, atau putar koleksi Offline dan KLYX Studio di bawah.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              className="h-10 px-4 rounded-full bg-[var(--takt-accent)] text-[#090909] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Coba lagi</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenSettings?.('diagnostics')}
              className="h-10 px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Activity className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
              <span>Diagnostik</span>
            </button>
          </div>
        </div>
      )}

      {/* QUICK MOOD CHECK-IN — 1-Tap Personal Mood Selector at Top of HomeView */}
      {onSelectMoodActivity && homeFilter !== 'radio' && (
        <section
          aria-label="Quick Mood Check-In"
          className="rounded-2xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors"
          style={{
            backgroundColor: 'var(--klyx-surface-card, #141514)',
            borderColor: 'var(--klyx-border-subtle, rgba(255,255,255,0.08))',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: 'var(--klyx-accent-primary, #C4F135)' }}
            />
            <p className="text-xs font-semibold text-white/90 truncate">
              {selectedQuickMood
                ? `Suasana aktif: ${selectedQuickMood}`
                : 'Quick Mood Check-In · Bagaimana suasanamu sekarang?'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {[
              { id: 'focus', label: 'Fokus', query: 'chill pop rnb instrumental focus', mode: 'all' as SearchFilterMode },
              { id: 'chill', label: 'Santai', query: 'chill pop indie rnb vibes', mode: 'all' as SearchFilterMode },
              { id: 'energy', label: 'Berenergi', query: 'upbeat pop electronic dance hits', mode: 'remix' as SearchFilterMode },
              { id: 'night', label: 'Malam Tenang', query: 'soft calm acoustic night ballad', mode: 'acoustic' as SearchFilterMode },
              { id: 'galau', label: 'Galau', query: 'lagu galau sedih pop indonesia populer', mode: 'all' as SearchFilterMode },
            ].map((mood) => {
              const active = selectedQuickMood === mood.label;
              return (
                <button
                  key={mood.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    setSelectedQuickMood(mood.label);
                    onSelectMoodActivity(mood.query, mood.mode);
                  }}
                  className={`shrink-0 h-7 px-3 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--klyx-accent-primary,#C4F135)] text-[var(--takt-accent-fg,#0B0F0C)] border-transparent'
                      : 'bg-white/[0.05] hover:bg-white/[0.12] text-white/80 border-white/[0.08]'
                  }`}
                >
                  {mood.label}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* EDITORIAL ASYMMETRIC KLYX HUB MASTHEAD & FEATURED STAGE (Anti-AI Slop · OLED Obsidian + Album Accent) */}
      {spotlightTrack && homeFilter !== 'radio' && (
        <section
          aria-label="KLYX Editorial Hub"
          className="grid grid-cols-1 lg:grid-cols-12 gap-3"
        >
          {/* Left 7 cols: Asymmetric Editorial Lead Feature */}
          <div
            className="lg:col-span-7 relative rounded-[24px] bg-[#101110] border p-5 sm:p-6 flex flex-col justify-between gap-5 overflow-hidden transition-colors"
            style={{
              borderColor: `rgba(${albumAccentRgb}, 0.26)`,
              backgroundImage: `radial-gradient(circle at 92% 12%, rgba(${albumAccentRgb}, 0.14), transparent 52%)`,
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-mono uppercase tracking-[0.16em] text-white/55">
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: `rgb(${albumAccentRgb})` }}
                  />
                  <span>{getTimePhaseShort()}</span>
                  <span>·</span>
                  <span>{activeRegionMeta.label}</span>
                  <span>·</span>
                  <span>{psychState.preferredBpm} BPM</span>
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#F6F6F3] leading-[1.08] truncate">
                  {t.greetingPrefix}, {listenerName}
                </h1>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    onGoExplore();
                  }}
                  aria-label="Eksplorasi cepat"
                  className="h-9 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-[11.5px] font-semibold text-white/85 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.navSearch}</span>
                </button>
                {onOpenProfile && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(5);
                      onOpenProfile();
                    }}
                    aria-label="Buka profil"
                    className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] overflow-hidden flex items-center justify-center text-xs font-bold text-white cursor-pointer"
                  >
                    {userAvatarUrl ? (
                      <img
                        src={userAvatarUrl}
                        alt={listenerName}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span>{listenerName.slice(0, 1).toUpperCase()}</span>
                    )}
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-4 pt-1">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden bg-[#090909] border border-white/10 shrink-0 shadow-xl">
                <TrackArtwork
                  track={spotlightTrack}
                  extraDataSaver={extraDataSaver}
                  isOfflineSaved={offlineIds.has(spotlightTrack.id)}
                  isActive={currentTrack?.id === spotlightTrack.id}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/50 block">
                  {currentTrack?.id === spotlightTrack.id
                    ? t.nowPlayingTitle
                    : t.featuredTitle}
                </span>
                <p className="font-display text-lg sm:text-xl font-bold text-white truncate leading-tight">
                  {spotlightTrack.title}
                </p>
                <p className="text-xs text-white/60 truncate">{spotlightTrack.artist}</p>
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      if (currentTrack?.id === spotlightTrack.id) onTogglePlayPause();
                      else onPlayTrack(spotlightTrack, recommendedTracks);
                    }}
                    className="h-9 px-4 rounded-full bg-[#F6F6F3] hover:bg-white text-[#0B0C0B] text-xs font-extrabold inline-flex items-center gap-1.5 transition-transform active:scale-95 cursor-pointer"
                  >
                    {currentTrack?.id === spotlightTrack.id && isPlaying ? (
                      <Pause className="w-3.5 h-3.5 fill-current" />
                    ) : (
                      <Play className="w-3.5 h-3.5 fill-current" />
                    )}
                    <span>
                      {currentTrack?.id === spotlightTrack.id && isPlaying ? 'Jeda' : 'Putar Sekarang'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenContextMenu(spotlightTrack)}
                    aria-label="Opsi lagu unggulan"
                    className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-white/75 flex items-center justify-center cursor-pointer"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right 5 cols: Tactile Quick-Play Stack & Mood Strip */}
          <div className="lg:col-span-5 rounded-[24px] bg-[#101110] border border-white/[0.08] p-4 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between px-1">
              <span className="font-mono text-[10.5px] uppercase tracking-[0.15em] text-white/50">
                Putar Cepat · Editorial
              </span>
              <span className="font-mono text-[10.5px] text-white/40">
                {formatUpdatedAgo(updatedAt) || (fromCache ? 'Cache' : 'Langsung')}
              </span>
            </div>

            <div className="divide-y divide-white/[0.06]">
              {quickPicks.slice(0, 4).map((track, idx) => {
                const active = currentTrack?.id === track.id;
                return (
                  <button
                    key={`ed-qp-${track.id}`}
                    type="button"
                    onClick={() => {
                      triggerHaptic(7);
                      if (active) onTogglePlayPause();
                      else onPlayTrack(track, quickPicks);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onOpenContextMenu(track);
                    }}
                    className="w-full py-2 px-1 flex items-center gap-3 text-left hover:bg-white/[0.04] rounded-lg transition-colors cursor-pointer group"
                  >
                    <span className="font-mono text-[11px] text-white/35 w-5 text-center shrink-0">
                      0{idx + 1}
                    </span>
                    <div className="w-10 h-10 rounded-lg overflow-hidden bg-[#090909] shrink-0">
                      <TrackArtwork
                        track={track}
                        extraDataSaver={extraDataSaver}
                        isOfflineSaved={offlineIds.has(track.id)}
                        isActive={active}
                        size="sm"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-[13px] font-semibold truncate ${
                          active ? 'text-[#C4F135]' : 'text-[#F5F5F2]'
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="text-[11px] text-white/50 truncate">{track.artist}</p>
                    </div>
                    <span className="font-mono text-[10.5px] text-white/40 tabular-nums shrink-0">
                      {formatDuration(track.duration)}
                    </span>
                  </button>
                );
              })}
            </div>

            {onSelectMoodActivity && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
                {MOOD_ACTIVITIES.slice(0, 5).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(5);
                      onSelectMoodActivity(m.query, m.mode);
                    }}
                    className="shrink-0 h-7 px-2.5 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] text-[11px] font-medium text-white/75 hover:text-white cursor-pointer"
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* SPOTIFY-STYLE 2-COLUMN QUICK PICKS GRID ("Putar Cepat") — shown when spotlight isn't rendered */}
      {quickPicks.length > 0 && homeFilter === 'music' && !currentTrack && cleanRecent.length === 0 && false && (
        <section aria-label="Putar Cepat" className="grid grid-cols-2 lg:grid-cols-3 gap-2.5">
          {quickPicks.map((track) => {
            const active = currentTrack?.id === track.id;
            const saved = offlineIds.has(track.id);
            return (
              <button
                key={`qp-${track.id}`}
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  if (active) onTogglePlayPause();
                  else onPlayTrack(track);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onOpenContextMenu(track);
                }}
                className={`group flex items-center gap-2.5 pr-2.5 rounded-lg overflow-hidden bg-[#181818] hover:bg-[#222222] transition-colors text-left cursor-pointer ${
                  active ? 'ring-1 ring-[#FFFFFF]/60' : ''
                }`}
              >
                <div className="w-14 h-14 shrink-0 bg-[#090909] overflow-hidden rounded-l-lg">
                  <TrackArtwork
                    track={track}
                    extraDataSaver={extraDataSaver}
                    isOfflineSaved={saved}
                    isActive={active}
                    size="sm"
                    className="w-full h-full object-cover rounded-none"
                  />
                </div>
                <span
                  className={`text-[13px] font-semibold line-clamp-2 leading-tight flex-1 ${
                    active ? 'text-[#FFFFFF]' : 'text-[#F5F5F2]'
                  }`}
                >
                  {track.title}
                </span>
              </button>
            );
          })}
        </section>
      )}

      {/* RADIO LIVE SHELF WHEN RADIO CHIP IS SELECTED */}
      {homeFilter === 'radio' && (
        <ShelfRow
          id="curated-radio"
          title="Radio Langsung 24/7"
          subtitle="Stasiun radio bebas iklan siap putar"
          tracks={radioTracks}
          extraDataSaver={extraDataSaver}
          audioQuality={audioQuality}
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          offlineIds={offlineIds}
          likedIds={likedIds}
          onPlayTrack={onPlayTrack}
          onTogglePlayPause={onTogglePlayPause}
          onToggleLike={onToggleLike}
          onOpenContextMenu={onOpenContextMenu}
        />
      )}

      {/* COMPACT X KILAT LOADER (Only when truly loading first time) */}
      {isLoading && shelves.length === 0 && (
        <XKilatLoader variant="inline" label="Menyiapkan Beranda KLYX..." />
      )}

      {/* DIREKOMENDASIKAN */}
      {recommendedTracks.length > 0 && (
        <ShelfRow
          id="recommended-psych"
          title={t.recommendedTitle}
          subtitle={`${psychState.adaptationLabel} • Target ${psychState.preferredBpm} BPM`}
          tracks={recommendedTracks}
          extraDataSaver={extraDataSaver}
          audioQuality={audioQuality}
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          offlineIds={offlineIds}
          likedIds={likedIds}
          seeAllLabel={t.seeAll}
          onSeeAll={onGoExplore}
          onPlayTrack={onPlayTrack}
          onTogglePlayPause={onTogglePlayPause}
          onToggleLike={onToggleLike}
          onOpenContextMenu={onOpenContextMenu}
        />
      )}

      {/* RECENTLY PLAYED SHELF */}
      {cleanRecent.length > 0 && (
        <ShelfRow
          id="recently-played"
          title={t.recentlyPlayedTitle}
          subtitle="Riwayat pemutaran terbaru yang menyesuaikan profil ritme Anda"
          tracks={cleanRecent}
          extraDataSaver={extraDataSaver}
          audioQuality={audioQuality}
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          offlineIds={offlineIds}
          likedIds={likedIds}
          onPlayTrack={onPlayTrack}
          onTogglePlayPause={onTogglePlayPause}
          onToggleLike={onToggleLike}
          onOpenContextMenu={onOpenContextMenu}
        />
      )}

      {/* CURATED SEASONAL / BIRTHDAY SHELF (Injected automatically on active celebration dates) */}
      {isOnline && festivalShelfSpec && (
        <LazyGlobalShelfRow
          key={festivalShelfSpec.id}
          spec={festivalShelfSpec}
          regionCode={regionCode}
          isOnline={isOnline}
          extraDataSaver={extraDataSaver}
          audioQuality={audioQuality}
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          offlineIds={offlineIds}
          likedIds={likedIds}
          onSeeAll={(q, m) => onSelectMoodActivity?.(q, m)}
          onPlayTrack={onPlayTrack}
          onTogglePlayPause={onTogglePlayPause}
          onToggleLike={onToggleLike}
          onOpenContextMenu={onOpenContextMenu}
        />
      )}

      {/* PRIMARY ONLINE SHELVES */}
      {isLoading && shelves.length === 0 ? (
        <div className="space-y-6">
          {[0, 1].map((row) => (
            <div key={row} className="space-y-3">
              <div className="h-6 w-44 rounded-full bg-[#141414] animate-pulse" />
              <div className="flex gap-3.5 overflow-hidden">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="w-[166px] h-[220px] shrink-0 rounded-[24px] bg-[#141414] border border-white/[0.06] animate-pulse"
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        onlineShelves.map((shelf) => (
          <ShelfRow
            key={shelf.id}
            id={shelf.id}
            title={shelf.title}
            subtitle={shelf.subtitle}
            tracks={shelf.tracks}
            extraDataSaver={extraDataSaver}
            audioQuality={audioQuality}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            offlineIds={offlineIds}
            likedIds={likedIds}
            seeAllLabel={shelf.query ? t.seeAll : undefined}
            onSeeAll={
              shelf.query && onSelectMoodActivity
                ? () => onSelectMoodActivity(shelf.query!, shelf.mode || 'all')
                : undefined
            }
            onPlayTrack={onPlayTrack}
            onTogglePlayPause={onTogglePlayPause}
            onToggleLike={onToggleLike}
            onOpenContextMenu={onOpenContextMenu}
          />
        ))
      )}

      {/* LAZY GLOBAL GENRE & REGIONAL SHELVES (K-Pop, J-Pop, Latin, Afrobeats, Bollywood, Arab, Rock, Hip-Hop, Jazz) */}
      {isOnline && onlineShelves.length > 0 && (
        <div className="space-y-7">
          {LAZY_GLOBAL_SHELF_SPECS.map((spec) => (
            <LazyGlobalShelfRow
              key={spec.id}
              spec={spec}
              regionCode={regionCode}
              isOnline={isOnline}
              extraDataSaver={extraDataSaver}
              audioQuality={audioQuality}
              currentTrack={currentTrack}
              isPlaying={isPlaying}
              offlineIds={offlineIds}
              likedIds={likedIds}
              onSeeAll={(q, m) => onSelectMoodActivity?.(q, m)}
              onPlayTrack={onPlayTrack}
              onTogglePlayPause={onTogglePlayPause}
              onToggleLike={onToggleLike}
              onOpenContextMenu={onOpenContextMenu}
            />
          ))}
        </div>
      )}

      {/* EXPLICITLY LABELED TAKT STUDIO (BAWAAN) SHELF */}
      {studioShelves.map((shelf) => (
        <ShelfRow
          key={shelf.id}
          id={shelf.id}
          title={shelf.title}
          subtitle={shelf.subtitle}
          tracks={shelf.tracks}
          isStudioShelf
          extraDataSaver={extraDataSaver}
          audioQuality={audioQuality}
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          offlineIds={offlineIds}
          likedIds={likedIds}
          onPlayTrack={onPlayTrack}
          onTogglePlayPause={onTogglePlayPause}
          onToggleLike={onToggleLike}
          onOpenContextMenu={onOpenContextMenu}
        />
      ))}
    </div>
  );
};
