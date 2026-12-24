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
  applySmartFilterToTracks,
  buildFestivalShelfSpec,
  buildHomeCuratedSections,
  cleanDisplayTitle,
  dedupeHomeTracks,
  isCleanHomeTrack,
} from '../utils/homeCuration';
import { FollowedArtistsSection } from './home/FollowedArtistsSection';
import { SmartStudyPomodoroBar } from './player/SmartStudyPomodoroBar';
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
import {
  filterBlockedTracks,
  useBlockedTracks,
} from '../features/v10/songBlocker/blockerEngine';
import { extractPrimaryArtistName } from '../services/metadataEnricher';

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
  activeTopCategory?: 'all' | 'music' | 'indie' | 'podcast' | 'radio';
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
  onOpenArtist?: (artistName: string, albumId?: string | null) => void;
}

const MOOD_ACTIVITIES: {
  id: string;
  label: string;
  tagline: string;
  accent: string;
  keywords: string[];
  query: string;
  mode: SearchFilterMode;
}[] = [
  {
    id: 'focus',
    label: 'Fokus',
    tagline: 'Deep flow',
    accent: '#C4F135',
    keywords: ['focus', 'chill', 'lo-fi', 'lofi', 'piano', 'acoustic', 'instrumental'],
    query: 'chill pop rnb instrumental focus',
    mode: 'all',
  },
  {
    id: 'chill',
    label: 'Santai',
    tagline: 'Indie & R&B',
    accent: '#C4F135',
    keywords: ['chill', 'indie', 'r&b', 'rnb', 'santai', 'pop', 'soul'],
    query: 'chill pop indie rnb vibes',
    mode: 'all',
  },
  {
    id: 'galau',
    label: 'Galau',
    tagline: 'Healing sendu',
    accent: '#C4F135',
    keywords: ['galau', 'sedih', 'rindu', 'cinta', 'hati', 'ballad', 'indonesia', 'sad'],
    query: 'lagu galau sedih pop indonesia populer',
    mode: 'all',
  },
  {
    id: 'workout',
    label: 'Semangat',
    tagline: 'High BPM',
    accent: '#C4F135',
    keywords: ['remix', 'gym', 'workout', 'hip', 'rap', 'dance', 'party', 'club', 'dj'],
    query: 'workout gym high energy electronic hip hop mix',
    mode: 'remix',
  },
  {
    id: 'drive',
    label: 'Perjalanan',
    tagline: 'Night drive',
    accent: '#C4F135',
    keywords: ['night', 'drive', 'synth', 'road', 'malam', 'pop', 'rock'],
    query: 'road trip night drive synthwave pop hits',
    mode: 'all',
  },
  {
    id: 'sleep',
    label: 'Tidur',
    tagline: 'Tenang malam',
    accent: '#C4F135',
    keywords: ['sleep', 'calm', 'ballad', 'soft', 'malam', 'acoustic', 'slow'],
    query: 'soft calm pop ballad relaxing night music',
    mode: 'all',
  },
  {
    id: 'party',
    label: 'Pesta',
    tagline: 'Drop & vibe',
    accent: '#C4F135',
    keywords: ['party', 'dance', 'remix', 'club', 'hits', 'electronic', 'house'],
    query: 'dance club party remix hits 2025',
    mode: 'remix',
  },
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
  onOpenArtist?: (artistName: string) => void;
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
  onOpenArtist,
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
        className={`relative aspect-square w-full rounded-xl overflow-hidden cursor-pointer bg-[#121713] border transition-colors ${
          isCurrent ? 'border-[#C4F135] ring-1 ring-[#C4F135]/60' : 'border-white/[0.08] group-hover:border-white/[0.14]'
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
          className={`absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-[#C4F135] text-[#0B0F0C] flex items-center justify-center transition-all duration-150 shadow-lg ${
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
              isCurrent ? 'text-[var(--takt-accent)]' : 'text-[#F4F7F4]'
            }`}
          >
            {track.title}
          </h3>
          {onOpenArtist ? (
            <div className="flex items-center gap-1 mt-0.5 min-w-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  triggerHaptic(6);
                  onOpenArtist(extractPrimaryArtistName(track.artist));
                }}
                title={`Buka profil artis ${extractPrimaryArtistName(track.artist)}`}
                className="text-xs text-white/60 hover:text-[#C4F135] hover:underline truncate text-left cursor-pointer transition-colors"
              >
                {track.artist}
              </button>
              {isSaved && <span className="text-xs text-white/45 shrink-0">· Offline</span>}
            </div>
          ) : (
            <p className="text-xs text-white/60 truncate mt-0.5">
              {track.artist}
              {isSaved ? ' · Offline' : ''}
            </p>
          )}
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
  onOpenArtist?: (artistName: string) => void;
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
  onOpenArtist,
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
              <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.09] font-mono text-[10px] text-[#8E9690] shrink-0">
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
              className="w-9 h-9 rounded-full bg-[#121713] border border-white/[0.06] hover:border-white/20 text-white/60 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollShelf(1)}
              aria-label={`Geser kanan ${title}`}
              className="w-9 h-9 rounded-full bg-[#121713] border border-white/[0.06] hover:border-white/20 text-white/60 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex gap-3.5 overflow-x-auto py-1.5 no-scrollbar snap-x snap-mandatory -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 scroll-px-4 sm:scroll-px-6 lg:scroll-px-8"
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
            onOpenArtist={onOpenArtist}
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
  onOpenArtist?: (artistName: string) => void;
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
  onOpenArtist,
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

  const cleanTracks = filterBlockedTracks(dedupeHomeTracks(shelf.tracks));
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
      onOpenArtist={onOpenArtist}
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
  onOpenArtist,
}) => {
  const t = getTranslations(language);
  const homeFilter = activeTopCategory;
  const [dismissedFestivalId, setDismissedFestivalId] = useState<string | null>(null);
  const [albumAccentRgb, setAlbumAccentRgb] = useState<string>('196, 241, 53');
  const [selectedQuickMood, setSelectedQuickMood] = useState<string | null>(null);
  const [activeSmartFilter, setActiveSmartFilter] = useState<string>('all');

  const festivalShelfSpec = useMemo<LazyShelfSpec | null>(
    () => (activeFestival ? buildFestivalShelfSpec(activeFestival) : null),
    [activeFestival]
  );

  const { entries: blockedEntries } = useBlockedTracks();

  const {
    cleanRecent,
    psychState,
    onlineShelves,
    studioShelves,
    quickPicks,
    recommendedTracks,
  } = useMemo(() => {
    const filteredShelves = shelves.map((sh) => ({
      ...sh,
      tracks: filterBlockedTracks(sh.tracks, { entriesOverride: blockedEntries }),
    }));
    const filteredRecent = filterBlockedTracks(recentlyPlayed, { entriesOverride: blockedEntries });
    return buildHomeCuratedSections(filteredShelves, filteredRecent);
  }, [shelves, recentlyPlayed, blockedEntries]);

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

  // Pool of real unique tracks with artwork for Visual Mood Cards 3-album mini-collages
  const visualMoodCollages = useMemo(() => {
    const pool = dedupeHomeTracks([
      ...recommendedTracks,
      ...quickPicks,
      ...cleanRecent,
      ...onlineShelves.flatMap((s) => s.tracks),
      ...studioShelves.flatMap((s) => s.tracks),
    ]);
    const withArt = pool.filter((tr) => Boolean(tr.artworkHdUrl || tr.artworkUrl));
    const sourcePool = withArt.length >= 3 ? withArt : pool;

    return MOOD_ACTIVITIES.map((mood, mIdx) => {
      const matched = sourcePool.filter((tr) => {
        const hay = `${tr.title} ${tr.artist} ${tr.genre || ''} ${tr.album || ''}`.toLowerCase();
        return mood.keywords.some((kw) => hay.includes(kw));
      });
      const picked: Track[] = [];
      for (const tr of matched) {
        if (!picked.some((p) => p.id === tr.id)) picked.push(tr);
        if (picked.length >= 3) break;
      }
      if (picked.length < 3 && sourcePool.length > 0) {
        const startOffset = (mIdx * 3) % sourcePool.length;
        for (let i = 0; i < sourcePool.length && picked.length < 3; i++) {
          const candidate = sourcePool[(startOffset + i) % sourcePool.length];
          if (candidate && !picked.some((p) => p.id === candidate.id)) {
            picked.push(candidate);
          }
        }
      }
      return { mood, tracks: picked.slice(0, 3) };
    });
  }, [cleanRecent, onlineShelves, quickPicks, recommendedTracks, studioShelves]);

  const heroArtUrl = !extraDataSaver
    ? spotlightTrack?.artworkHdUrl || spotlightTrack?.artworkUrl || null
    : null;
  const editorialGridTracks = recommendedTracks.length > 0 ? recommendedTracks : quickPicks;

  const timeGreeting = useMemo(() => {
    const h = new Date().getHours();
    if (language === 'id') {
      if (h >= 4 && h < 11) return 'Selamat Pagi';
      if (h >= 11 && h < 15) return 'Selamat Siang';
      if (h >= 15 && h < 18) return 'Selamat Sore';
      return 'Selamat Malam';
    }
    if (language === 'en') {
      if (h >= 4 && h < 12) return 'Good Morning';
      if (h >= 12 && h < 18) return 'Good Afternoon';
      return 'Good Evening';
    }
    return t.greetingPrefix;
  }, [language, t.greetingPrefix]);

  const suggestedArtistSeeds = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ name: string; avatarUrl: string | null }> = [];
    const pool = dedupeHomeTracks([
      ...editorialGridTracks,
      ...cleanRecent,
      ...onlineShelves.flatMap((s) => s.tracks),
    ]);
    for (const tr of pool) {
      const name = extractPrimaryArtistName(tr.artist || '').trim();
      if (!name || name.length < 2 || /radio|various|official|studio ensemble/i.test(name)) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        name,
        avatarUrl: extraDataSaver ? null : tr.artworkHdUrl || tr.artworkUrl || null,
      });
      if (list.length >= 8) break;
    }
    return list;
  }, [cleanRecent, editorialGridTracks, extraDataSaver, onlineShelves]);

  return (
    <div className="relative w-full min-w-0 pt-2 sm:pt-3 pb-12 lg:pb-10 space-y-7">
      {/* Subtle dark editorial scrim behind top greeting so header stays razor-sharp against live festival ornaments */}
      {activeFestival && activeFestival.id !== 'none' && (
        <div
          aria-hidden="true"
          className="pointer-events-none -mx-4 sm:-mx-6 lg:-mx-8 -mt-3 px-4 sm:px-6 lg:px-8 h-24 absolute inset-x-0 top-0 z-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(11, 15, 12, 0.72) 0%, rgba(11, 15, 12, 0.36) 58%, transparent 100%)',
          }}
        />
      )}

      {/* 1. BARIS SAPAAN + POMODORO + 1 BARIS PIL MOOD (Layar Pertama Bersih Editorial) */}
      {homeFilter !== 'radio' && (
        <header className="relative z-10 space-y-3.5" aria-label="Sapaan Beranda ReFourX">
          <div className="flex items-center justify-between gap-2.5 min-w-0">
            <h1 className="font-display text-2xl sm:text-[32px] font-bold tracking-tight text-[#F4F7F4] leading-tight truncate drop-shadow-[0_1px_10px_rgba(0,0,0,0.55)]">
              {timeGreeting}
            </h1>

            <div className="flex items-center gap-2 shrink-0">
              <SmartStudyPomodoroBar
                onEnsureChillPlayback={() => {
                  if (!isPlaying && spotlightTrack) {
                    onPlayTrack(spotlightTrack, recommendedTracks);
                  }
                }}
              />
            </div>
          </div>

          {/* 2. HANYA 1 BARIS PIL MOOD: Solid #C4F135 active, Matte #121713 hairline inactive */}
          {onSelectMoodActivity && (
            <div
              role="tablist"
              aria-label="Filter suasana cepat"
              className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 scroll-px-4 sm:scroll-px-6 lg:scroll-px-8"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedQuickMood === null}
                onClick={() => {
                  triggerHaptic(5);
                  setSelectedQuickMood(null);
                  setActiveSmartFilter('all');
                }}
                className={`h-8 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                  selectedQuickMood === null
                    ? 'bg-[#C4F135] text-[#0B0F0C] border-transparent font-bold'
                    : 'bg-[#121713] text-[#8E9690] border-white/[0.08] hover:bg-[#171D19] hover:text-[#F4F7F4]'
                }`}
              >
                Semua
              </button>
              {MOOD_ACTIVITIES.slice(0, 4).map((mood) => {
                const isSelected = selectedQuickMood === mood.query;
                return (
                  <button
                    key={mood.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => {
                      triggerHaptic(6);
                      setSelectedQuickMood(mood.query);
                      onSelectMoodActivity(mood.query, mood.mode);
                    }}
                    className={`h-8 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#C4F135] text-[#0B0F0C] border-transparent font-bold'
                        : 'bg-[#121713] text-[#8E9690] border-white/[0.08] hover:bg-[#171D19] hover:text-[#F4F7F4]'
                    }`}
                  >
                    {mood.label}
                  </button>
                );
              })}
            </div>
          )}
        </header>
      )}

      {/* 3. ARTIS YANG KAMU IKUTI — LANGSUNG DI BAWAH PIL MOOD */}
      {homeFilter !== 'radio' && (
        <FollowedArtistsSection
          isOnline={isOnline}
          extraDataSaver={extraDataSaver}
          suggestedArtists={suggestedArtistSeeds}
          onGoExplore={onGoExplore}
          onOpenArtist={onOpenArtist}
        />
      )}

      {/* 4. GRID ALBUM EDITORIAL — 2 Kolom Mobile / 4 Kolom Desktop (Cover Bersih Tanpa Teks Menumpuk) */}
      {homeFilter !== 'radio' && (editorialGridTracks.length > 0 || isLoading) && (
        <section aria-label="Pilihan Editorial" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold tracking-tight text-[#F4F7F4]">
              Pilihan Editorial
            </h2>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(5);
                onGoExplore();
              }}
              className="text-xs font-medium text-[#8E9690] hover:text-[#C4F135] transition-colors cursor-pointer"
            >
              {t.seeAll}
            </button>
          </div>

          {editorialGridTracks.length === 0 ? (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 sm:gap-5" aria-busy="true">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={`editorial-skeleton-${idx}`}
                  className="space-y-3 animate-pulse"
                >
                  <div className="aspect-square w-full rounded-2xl bg-[#121713]" />
                  <div className="h-3.5 w-3/4 rounded bg-[#121713]" />
                  <div className="h-2.5 w-1/2 rounded bg-[#121713]" />
                </div>
              ))}
            </div>
          ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 sm:gap-5">
            {editorialGridTracks.slice(0, 4).map((track) => {
              const active = currentTrack?.id === track.id;
              return (
                <article
                  key={`editorial-grid-${track.id}`}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    onOpenContextMenu(track);
                  }}
                  className="group flex flex-col"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      triggerHaptic(8);
                      if (active) onTogglePlayPause();
                      else onPlayTrack(track, editorialGridTracks);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (active) onTogglePlayPause();
                        else onPlayTrack(track, editorialGridTracks);
                      }
                    }}
                    className={`relative aspect-square w-full rounded-2xl overflow-hidden bg-[#121713] cursor-pointer transition-all duration-200 ${
                      active
                        ? 'ring-2 ring-[#C4F135]'
                        : 'ring-1 ring-white/[0.08] group-hover:ring-white/[0.20]'
                    }`}
                  >
                    <TrackArtwork
                      track={track}
                      extraDataSaver={extraDataSaver}
                      isOfflineSaved={offlineIds.has(track.id)}
                      isActive={active}
                      size="md"
                      className="w-full h-full rounded-none group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <span
                      aria-hidden="true"
                      className={`absolute bottom-3 right-3 w-10 h-10 rounded-full bg-[#C4F135] text-[#0B0F0C] flex items-center justify-center shadow-xl transition-all duration-150 ${
                        active
                          ? 'opacity-100 scale-100'
                          : 'opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0'
                      }`}
                    >
                      {active && isPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </span>
                  </div>

                  <div className="mt-3 min-w-0 space-y-0.5 px-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(7);
                        if (active) onTogglePlayPause();
                        else onPlayTrack(track, editorialGridTracks);
                      }}
                      className={`block w-full text-left text-[14px] font-semibold tracking-tight truncate cursor-pointer ${
                        active ? 'text-[#C4F135]' : 'text-[#F4F7F4]'
                      }`}
                    >
                      {cleanDisplayTitle(track.title)}
                    </button>
                    <div className="flex items-center gap-1.5 text-xs text-[#8E9690] min-w-0">
                      {onOpenArtist ? (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(5);
                            onOpenArtist(extractPrimaryArtistName(track.artist));
                          }}
                          className="hover:text-[#C4F135] hover:underline truncate text-left cursor-pointer transition-colors"
                        >
                          {track.artist}
                        </button>
                      ) : (
                        <span className="truncate">{track.artist}</span>
                      )}
                      <span className="text-[#636C66] shrink-0" aria-hidden="true">·</span>
                      <span className="font-mono text-[11px] tabular-nums text-[#636C66] shrink-0">
                        {formatDuration(track.duration)}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          )}
        </section>
      )}

      {/* 5. SEKUNDER DI BAWAH GRID EDITORIAL (Lanjutkan, Status Online, Strip Musiman Minimalis, Cuaca & Kenangan, Speed Dial + Radio Tuner) */}
      <div className="space-y-2.5">
        {savedSession && !currentTrack && onResumeSavedSession && (
          <div className="rounded-2xl bg-[#121713] border border-[#C4F135]/30 px-3.5 py-2.5 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <TrackArtwork
                track={savedSession.track}
                extraDataSaver={extraDataSaver}
                size="sm"
                className="w-9 h-9 rounded-lg shrink-0"
              />
              <div className="min-w-0">
                <p className="text-[10px] font-mono tabular-nums text-[#C4F135] uppercase tracking-wider leading-tight">
                  Lanjutkan · {formatDuration(savedSession.positionSec)}
                </p>
                <p className="text-xs font-semibold text-[#F4F7F4] truncate leading-tight mt-0.5">
                  {cleanDisplayTitle(savedSession.track.title)}{' '}
                  <span className="font-normal text-[#8E9690]">— {savedSession.track.artist}</span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onResumeSavedSession();
                }}
                className="h-8 px-3.5 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>Lanjutkan</span>
              </button>
              {onDismissSavedSession && (
                <button
                  type="button"
                  onClick={onDismissSavedSession}
                  aria-label="Tutup banner lanjutkan"
                  className="w-7 h-7 rounded-full hover:bg-white/[0.06] text-[#8E9690] hover:text-[#F4F7F4] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* HONEST ONLINE CATALOG FAILURE STATE */}
        {onlineFailed && onlineShelves.length === 0 && !isLoading && (
          <div className="rounded-2xl bg-amber-500/10 border border-amber-400/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-display text-sm font-bold text-white">
                  Katalog dunia belum bisa dijangkau
                </h2>
                <p className="text-xs text-amber-100/80 mt-0.5 leading-relaxed">
                  {isOnline
                    ? 'Semua sumber katalog online sedang tidak merespons atau dibatasi jaringan. Coba segarkan lagi, atau buka Diagnostik.'
                    : 'Perangkat sedang offline. Sambungkan internet untuk memuat katalog dunia, atau putar koleksi Offline dan ReFourX Studio di bawah.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  window.dispatchEvent(new Event('refourx:recheck-online'));
                  onRefresh();
                }}
                className="h-9 px-3.5 rounded-full bg-[#C4F135] text-[#0B0F0C] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Coba lagi</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenSettings?.('diagnostics')}
                className="h-9 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5 text-[#C4F135]" />
                <span>Diagnostik</span>
              </button>
            </div>
          </div>
        )}

        {/* STRIP MUSIMAN MINIMALIS (Glass Obsidian beraksen tema aktif, full-width di bawah Grid Editorial) */}
        {activeFestival && dismissedFestivalId !== activeFestival.id && (
          <div
            className="w-full rounded-2xl bg-[#121713]/85 backdrop-blur-md border px-3.5 py-2.5 flex items-center justify-between gap-2.5"
            style={{
              borderColor: `${activeFestival.accentHex}44`,
              boxShadow: `0 0 24px ${activeFestival.accentHex}14`,
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: activeFestival.accentHex }}
              />
              <span
                className="font-mono text-[10px] font-bold uppercase tracking-wider shrink-0"
                style={{ color: activeFestival.accentHex }}
              >
                {activeFestival.badgeLabel}
              </span>
              <span className="text-white/25 text-[10px]" aria-hidden="true">·</span>
              <p className="text-xs font-medium text-[#F4F7F4] truncate">{activeFestival.greeting}</p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {activeFestival.id === 'birthday' && onOpenBirthdayCard && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    onOpenBirthdayCard();
                  }}
                  className="h-7 px-2.5 rounded-full bg-[#C4F135] text-[#0B0F0C] text-[10.5px] font-bold cursor-pointer whitespace-nowrap"
                >
                  Kartu Ultah
                </button>
              )}
              {onSelectMoodActivity && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    onSelectMoodActivity(activeFestival.shelfSeeds[0] || activeFestival.shelfTitle, 'all');
                  }}
                  className="h-7 px-2.5 rounded-full bg-[#0F1410] hover:bg-[#171D19] border border-white/[0.08] text-[10.5px] font-semibold text-[#F4F7F4] cursor-pointer whitespace-nowrap"
                >
                  Jelajahi
                </button>
              )}
              <button
                type="button"
                onClick={() => setDismissedFestivalId(activeFestival.id)}
                aria-label="Tutup banner perayaan"
                className="w-7 h-7 rounded-full hover:bg-white/[0.06] flex items-center justify-center text-[#8E9690] hover:text-[#F4F7F4] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

      </div>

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
          onOpenArtist={onOpenArtist}
        />
      )}

      {/* COMPACT X KILAT LOADER (Only when truly loading first time) */}
      {isLoading && shelves.length === 0 && (
        <XKilatLoader variant="inline" label="Menyiapkan Beranda ReFourX..." />
      )}

      {/* DIREKOMENDASIKAN */}
      {(() => {
        const filteredRecommended =
          activeSmartFilter === 'all'
            ? recommendedTracks
            : applySmartFilterToTracks(
                [...recommendedTracks, ...onlineShelves.flatMap((s) => s.tracks), ...radioTracks],
                activeSmartFilter,
                offlineIds
              ).slice(0, 14);
        return filteredRecommended.length > 0 ? (
          <ShelfRow
            id="recommended-psych"
            title={activeSmartFilter === 'all' ? t.recommendedTitle : 'Hasil Smart Filter'}
            subtitle={`${psychState.adaptationLabel} • Target ${psychState.preferredBpm} BPM`}
            tracks={filteredRecommended}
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
            onOpenArtist={onOpenArtist}
          />
        ) : null;
      })()}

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
          onOpenArtist={onOpenArtist}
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
          onOpenArtist={onOpenArtist}
        />
      )}

      {/* PRIMARY ONLINE SHELVES */}
      {isLoading && shelves.length === 0 ? (
        <div className="space-y-6">
          {[0, 1].map((row) => (
            <div key={row} className="space-y-3">
              <div className="h-6 w-44 rounded-full bg-[#121713] animate-pulse" />
              <div className="flex gap-3.5 overflow-hidden">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="w-[166px] h-[220px] shrink-0 rounded-[24px] bg-[#121713] border border-white/[0.06] animate-pulse"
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
            onOpenArtist={onOpenArtist}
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
              onOpenArtist={onOpenArtist}
            />
          ))}
        </div>
      )}

      {/* EXPLICITLY LABELED STUDIO (BAWAAN) SHELF */}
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
          onOpenArtist={onOpenArtist}
        />
      ))}
    </div>
  );
};
