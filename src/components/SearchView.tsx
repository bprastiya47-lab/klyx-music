import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AudioLines,
  BadgeCheck,
  Check,
  ChevronRight,
  Clock,
  Compass,
  Download,
  FileText,
  Flame,
  Heart,
  History,
  ListPlus,
  Loader2,
  MoreHorizontal,
  Pause,
  Play,
  RefreshCw,
  Search,
  Shuffle,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import {
  SEARCH_FILTER_OPTIONS,
  type DownloadState,
  type SearchFilterMode,
  type Track,
  type TrackBadge,
} from '../types/music';
import {
  getTranslations,
  resolveEffectiveQuality,
  triggerHaptic,
  type AppLanguage,
  type AudioQuality,
} from '../utils/appPreferences';
import { formatDuration } from '../utils/dataTracker';
import { fetchSearchSuggestions } from '../services/sources/registry';
import {
  CURATED_RADIO_STATIONS,
  fetchPodcastEpisodes,
  getPodcastResumePosition,
  loadFavoriteRadioIds,
  searchPodcasts,
  searchRadioStations,
  searchSoundCloudAndBandcamp,
  toggleFavoriteRadioId,
  type PodcastEpisode,
  type PodcastShow,
  type RadioStation,
} from '../services/sources/providers/radioAndPodcast';
import { prefetchResolve, recognizeByLyrics } from '../services/musicEngine';
import { TrackArtwork } from './TrackArtwork';
import { VirtualTrackList } from './VirtualTrackList';
import { XKilatLoader } from './XKilatLoader';
import { AcousticSeedRadioPanel } from '../features/v9/discovery/EditorialDiscoveryWidgets';
import {
  filterBlockedTracks,
  useBlockedTracks,
} from '../features/v10/songBlocker/blockerEngine';
import { isTrackAllowedInKidsMode, loadKidsModeConfig } from '../services/kidsMode';
import {
  extractPrimaryArtistName,
  fetchArtistUniverse,
  type ArtistUniverseData,
} from '../services/metadataEnricher';

interface SearchViewProps {
  query: string;
  onQueryChange: (val: string) => void;
  filterMode: SearchFilterMode;
  onFilterModeChange: (mode: SearchFilterMode) => void;
  results: Track[];
  isLoading: boolean;
  isLoadingMore?: boolean;
  hasMore?: boolean;
  allSourcesFailed?: boolean;
  fromCache: boolean;
  isOnline: boolean;
  extraDataSaver: boolean;
  audioQuality?: AudioQuality;
  currentTrack: Track | null;
  isPlaying: boolean;
  offlineIds: Set<string>;
  likedIds?: Set<string>;
  downloads: Record<string, DownloadState>;
  searchHistory?: string[];
  language?: AppLanguage;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  onSelectHistory?: (term: string) => void;
  onRemoveHistory?: (term: string) => void;
  onClearHistory?: () => void;
  onLoadMore?: () => void;
  onRetrySearch?: () => void;
  onOpenDiagnostics?: () => void;
  onOpenListen?: () => void;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onShufflePlay?: (tracks: Track[]) => void;
  onAddToQueue?: (track: Track) => void;
  onToggleLike?: (track: Track) => void;
  onTogglePlayPause: () => void;
  onDownloadTrack: (track: Track) => void;
  onOpenContextMenu: (track: Track) => void;
  onQuickExploreMood: (query: string, mode: SearchFilterMode) => void;
  onOpenArtist?: (artistName: string) => void;
  sourceTab?: 'all' | 'music' | 'indie' | 'podcast' | 'radio';
  onSourceTabChange?: (tab: 'all' | 'music' | 'indie' | 'podcast' | 'radio') => void;
  lyricMode?: boolean;
  onLyricModeChange?: (enabled: boolean) => void;
  lyricSearchNonce?: number;
}

const TRENDING_SEARCH_CHIPS = [
  'Pesan Terakhir Lyodra',
  'Bernadya Satu Bulan',
  'YOASOBI Idol',
  'Die With A Smile',
  'The Weeknd Blinding Lights',
  'Billie Eilish Birds Of A Feather',
  'SZA Kill Bill',
  'Bruno Mars',
];

const EXPLORE_CURATIONS: {
  title: string;
  subtitle: string;
  query: string;
  mode: SearchFilterMode;
  tag: string;
}[] = [
  {
    title: 'Pop Global & Viral',
    subtitle: 'Lagu paling banyak diputar dari seluruh dunia',
    query: 'global pop hits music 2025',
    mode: 'all',
    tag: 'GLOBAL',
  },
  {
    title: 'Hip-Hop & R&B Global',
    subtitle: 'Hits rap internasional, R&B kontemporer, dan kolaborasi populer',
    query: 'hip hop rnb top hits',
    mode: 'official',
    tag: 'R&B',
  },
  {
    title: 'Remix, Slowed & Electronic',
    subtitle: 'Club edit, slowed + reverb, dan musik elektronik penuh energi',
    query: 'electronic dance remix hits',
    mode: 'remix',
    tag: 'REMIX',
  },
  {
    title: 'Live Concert & Stage',
    subtitle: 'Rekaman konser langsung dan penampilan panggung populer',
    query: 'live concert performance music',
    mode: 'live',
    tag: 'LIVE',
  },
  {
    title: 'Lirik & Sing-Along',
    subtitle: 'Lagu populer lengkap dengan lirik untuk bernyanyi bersama',
    query: 'lagu populer lirik lyrics',
    mode: 'lyrics',
    tag: 'LIRIK',
  },
  {
    title: 'Indie & Alternative',
    subtitle: 'Musik independen, dream pop, dan alternative lintas negara',
    query: 'indie pop alternative hits',
    mode: 'all',
    tag: 'INDIE',
  },
];

function getBadgeStyle(badge?: TrackBadge): { label: string; className: string } | null {
  switch (badge) {
    case 'resmi':
      return {
        label: 'Resmi',
        className: 'bg-[var(--takt-accent-soft)] text-[var(--takt-accent)] border-[var(--takt-accent)]/30',
      };
    case 'cover':
      return {
        label: 'Cover',
        className: 'bg-sky-500/15 text-sky-300 border-sky-400/25',
      };
    case 'remix':
      return {
        label: 'Remix',
        className: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-400/25',
      };
    case 'live':
      return {
        label: 'Live',
        className: 'bg-rose-500/15 text-rose-300 border-rose-400/25',
      };
    case 'lirik':
      return {
        label: 'Lirik',
        className: 'bg-white/[0.12] text-[#FFFFFF] border-white/25',
      };
    case 'fans':
      return {
        label: 'Fans',
        className: 'bg-white/[0.06] text-white/70 border-white/[0.10]',
      };
    default:
      return null;
  }
}

export const SearchView: React.FC<SearchViewProps> = ({
  query,
  onQueryChange,
  filterMode,
  onFilterModeChange,
  results,
  isLoading,
  isLoadingMore = false,
  hasMore = false,
  allSourcesFailed = false,
  fromCache,
  isOnline,
  extraDataSaver,
  audioQuality = 'auto',
  currentTrack,
  isPlaying,
  offlineIds,
  likedIds = new Set<string>(),
  downloads,
  searchHistory = [],
  language = 'id',
  inputRef,
  onSelectHistory,
  onRemoveHistory,
  onClearHistory,
  onLoadMore,
  onRetrySearch,
  onOpenDiagnostics,
  onOpenListen,
  onPlayTrack,
  onShufflePlay,
  onAddToQueue,
  onToggleLike,
  onTogglePlayPause,
  onDownloadTrack,
  onOpenContextMenu,
  onQuickExploreMood,
  onOpenArtist,
  sourceTab: controlledSourceTab,
  onSourceTabChange,
  lyricMode: controlledLyricMode,
  onLyricModeChange,
  lyricSearchNonce = 0,
}) => {
  const [internalSourceTab, setInternalSourceTab] = useState<'all' | 'music' | 'indie' | 'podcast' | 'radio'>('all');
  const sourceTab = controlledSourceTab ?? internalSourceTab;
  const setSourceTab = (next: 'all' | 'music' | 'indie' | 'podcast' | 'radio') => {
    setInternalSourceTab(next);
    onSourceTabChange?.(next);
  };
  const [radioCountry, setRadioCountry] = useState<string>('ID');
  const [radioStations, setRadioStations] = useState<RadioStation[]>([...CURATED_RADIO_STATIONS]);
  const [radioLoading, setRadioLoading] = useState(false);
  const [favRadioIds, setFavRadioIds] = useState<string[]>(() => loadFavoriteRadioIds());

  const [podcastShows, setPodcastShows] = useState<PodcastShow[]>([]);
  const [selectedShow, setSelectedShow] = useState<PodcastShow | null>(null);
  const [podcastEpisodes, setPodcastEpisodes] = useState<PodcastEpisode[]>([]);
  const [podcastLoading, setPodcastLoading] = useState(false);

  const [indieTracks, setIndieTracks] = useState<Track[]>([]);
  const [indieLoading, setIndieLoading] = useState(false);

  useEffect(() => {
    if (sourceTab !== 'radio') return;
    let cancelled = false;
    setRadioLoading(true);
    void searchRadioStations(query, radioCountry === 'ALL' ? undefined : radioCountry).then((list) => {
      if (!cancelled) {
        setRadioStations(list);
        setRadioLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [query, radioCountry, sourceTab]);

  useEffect(() => {
    if (sourceTab !== 'podcast') return;
    let cancelled = false;
    setPodcastLoading(true);
    const term = query.trim() || 'indonesia teknologi musik';
    void searchPodcasts(term, 'ID').then((list) => {
      if (!cancelled) {
        setPodcastShows(list);
        setPodcastLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [query, sourceTab]);

  useEffect(() => {
    if (sourceTab !== 'indie') return;
    let cancelled = false;
    setIndieLoading(true);
    const term = query.trim() || 'chill electronic indie';
    void searchSoundCloudAndBandcamp(term).then((list) => {
      if (!cancelled) {
        setIndieTracks(list);
        setIndieLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [query, sourceTab]);

  const handleOpenPodcastShow = async (show: PodcastShow) => {
    setSelectedShow(show);
    setPodcastLoading(true);
    const eps = await fetchPodcastEpisodes(show);
    setPodcastEpisodes(eps);
    setPodcastLoading(false);
  };
  const t = getTranslations(language);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [internalLyricMode, setInternalLyricMode] = useState(false);
  const lyricMode = controlledLyricMode ?? internalLyricMode;
  const setLyricMode = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === 'function' ? next(lyricMode) : next;
    setInternalLyricMode(resolved);
    onLyricModeChange?.(resolved);
  };
  const [lyricSearching, setLyricSearching] = useState(false);
  const [lyricMatchBanner, setLyricMatchBanner] = useState<{
    title: string;
    artist: string;
    snippet?: string;
    tracks: Track[];
  } | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [topArtistMatch, setTopArtistMatch] = useState<ArtistUniverseData | null>(null);
  const [topArtistImgFailed, setTopArtistImgFailed] = useState(false);

  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const swipeRowStartRef = useRef<{ x: number; y: number; trackId: string } | null>(null);
  const swipeConsumedRef = useRef<boolean>(false);
  const effQuality = resolveEffectiveQuality(audioQuality);

  // Reset window slice when query changes
  useEffect(() => {
    setVisibleLimit(60);
    setLyricMatchBanner(null);
  }, [query, filterMode]);

  // Top Artist Profile Card lookup (debounced & abortable)
  useEffect(() => {
    const clean = query.trim();
    if (
      !isOnline ||
      clean.length < 2 ||
      lyricMode ||
      sourceTab === 'radio' ||
      sourceTab === 'podcast' ||
      !onOpenArtist
    ) {
      setTopArtistMatch(null);
      setTopArtistImgFailed(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetchArtistUniverse(clean, [], controller.signal)
        .then((data) => {
          if (controller.signal.aborted) return;
          const hasRichCatalog =
            data.popularTracks.length > 0 || data.albums.length > 0 || Boolean(data.bannerUrl);
          if (!hasRichCatalog || !data.name) {
            setTopArtistMatch(null);
            return;
          }
          const qNorm = clean.toLowerCase();
          const aNorm = data.name.toLowerCase();
          const qWords = qNorm.split(/\s+/).filter((w) => w.length >= 2);
          const nameMatches =
            aNorm.includes(qNorm) ||
            qNorm.includes(aNorm) ||
            qWords.some((w) => aNorm.includes(w));
          if (!nameMatches && !data.fans) {
            setTopArtistMatch(null);
            return;
          }
          setTopArtistImgFailed(false);
          setTopArtistMatch(data);
        })
        .catch(() => {
          if (!controller.signal.aborted) setTopArtistMatch(null);
        });
    }, 260);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isOnline, lyricMode, onOpenArtist, query, sourceTab]);

  // Autocomplete suggestions (180ms debounce via /api/suggest)
  useEffect(() => {
    const clean = query.trim();
    if (!isOnline || clean.length < 2 || lyricMode) {
      setSuggestions([]);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetchSearchSuggestions(clean, controller.signal).then((list) => {
        if (!controller.signal.aborted) {
          setSuggestions(list);
        }
      });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isOnline, lyricMode, query]);

  // Infinite scroll sentinel
  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || !hasMore || isLoading || isLoadingMore || !onLoadMore) return;
    if (typeof IntersectionObserver === 'undefined') return;

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          onLoadMore();
        }
      },
      { rootMargin: '200px 0px' }
    );
    io.observe(node);
    return () => io.disconnect();
  }, [hasMore, isLoading, isLoadingMore, onLoadMore]);

  const runLyricSearch = async () => {
    const clean = query.trim();
    if (!lyricMode || clean.length < 3) return;
    setLyricSearching(true);
    try {
      const res = await recognizeByLyrics(clean);
      if (res.matched && res.title) {
        setLyricMatchBanner({
          title: res.title,
          artist: res.artist || 'Unknown Artist',
          snippet: res.matchedSnippet,
          tracks: res.tracks,
        });
      } else {
        setLyricMatchBanner(null);
      }
    } finally {
      setLyricSearching(false);
    }
  };

  useEffect(() => {
    if (lyricSearchNonce > 0 && lyricMode && query.trim().length >= 3) {
      void runLyricSearch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lyricSearchNonce]);

  const handleLyricSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runLyricSearch();
  };

  const { entries: blockedEntries } = useBlockedTracks();

  const displayedResults = useMemo(() => {
    const raw =
      lyricMode && lyricMatchBanner && lyricMatchBanner.tracks.length > 0
        ? lyricMatchBanner.tracks
        : results;
    const unblocked = filterBlockedTracks(raw, { entriesOverride: blockedEntries });
    const kidsCfg = loadKidsModeConfig();
    const safe = kidsCfg.enabled
      ? unblocked.filter((tr) => isTrackAllowedInKidsMode(tr, kidsCfg).allowed)
      : unblocked;
    return safe.length > 60 ? safe.slice(0, visibleLimit) : safe;
  }, [blockedEntries, lyricMatchBanner, lyricMode, results, visibleLimit]);

  const spellingSuggestion = useMemo(() => {
    if (suggestions.length === 0) return null;
    const first = suggestions[0];
    if (first.toLowerCase() === query.trim().toLowerCase()) return suggestions[1] || null;
    return first;
  }, [query, suggestions]);

  return (
    <div className="space-y-6 pb-36 md:pb-24">
      {/* Header + Mobile-only Search Input & Category Tabs (Desktop unified in FloatingTopBar) */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[var(--takt-accent)]">
              ReFourX EXPLORE · MULTI-SUMBER
            </p>
            <h1 className="font-display text-[26px] md:text-[32px] font-bold tracking-[-0.025em] text-[#FFFFFF] leading-tight mt-0.5 truncate">
              {query.trim()
                ? language === 'en'
                  ? `Results for "${query.trim()}"`
                  : `Hasil untuk "${query.trim()}"`
                : language === 'en'
                  ? 'All Songs Worldwide'
                  : 'Semua Lagu Dunia'}
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isLoading && results.length > 0 && (
              <span className="h-7 px-3 rounded-full bg-[var(--takt-accent-soft)] border border-[var(--takt-accent)]/30 font-mono text-[10px] text-[var(--takt-accent)] inline-flex items-center gap-1.5">
                <XKilatLoader variant="mini" size={13} />
                <span>Mencari sumber lain...</span>
              </span>
            )}
            {fromCache && results.length > 0 && !isLoading && (
              <span className="h-7 px-3 rounded-full bg-white/[0.05] border border-white/[0.08] font-mono text-[10px] text-[#A1A1AA] inline-flex items-center">
                CACHE 0 KB
              </span>
            )}
          </div>
        </div>

        {/* Multi-Source Universal Tabs (Mobile only — Desktop synchronized in FloatingTopBar) */}
        <div className="md:hidden flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {(
            [
              ['all', 'Semua'],
              ['music', 'Musik'],
              ['indie', 'SoundCloud / Bandcamp'],
              ['podcast', 'Podcast'],
              ['radio', 'Radio Live'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                triggerHaptic(5);
                setSourceTab(id);
              }}
              className={`h-9 px-4 rounded-full text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
                sourceTab === id
                  ? 'bg-[#FFFFFF] text-[#090909]'
                  : 'bg-[#141414] border border-white/[0.08] text-white/75 hover:text-[#FFFFFF]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Dedicated SoundCloud / Bandcamp Panel */}
        {sourceTab === 'indie' && (
          <div className="space-y-3 pt-1">
            {indieLoading ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-white/60">
                <Loader2 className="w-4 h-4 animate-spin text-[#FFFFFF]" />
                <span>Mencari trek SoundCloud &amp; Bandcamp...</span>
              </div>
            ) : indieTracks.length === 0 ? (
              <p className="text-xs text-white/55 py-6 text-center">
                Ketik kata kunci untuk menemukan lagu independen &amp; remix.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {indieTracks.map((tr) => (
                  <div
                    key={tr.id}
                    className="rounded-2xl bg-[#141414] border border-white/[0.07] p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#FFFFFF] truncate">{tr.title}</p>
                      <button
                        type="button"
                        onClick={() => onOpenArtist?.(tr.artist)}
                        className="text-[11px] text-white/55 hover:text-[#FFFFFF] truncate block cursor-pointer"
                      >
                        {tr.artist} · {formatDuration(tr.duration)}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onPlayTrack(tr, indieTracks)}
                      className="h-9 px-3.5 rounded-full bg-[#FFFFFF] text-[#090909] text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Putar</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Dedicated Podcast Panel (Shows + Full Episodes + Resume Timestamp) */}
        {sourceTab === 'podcast' && (
          <div className="space-y-4 pt-1">
            {selectedShow ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-[#FFFFFF]">
                      {selectedShow.title}
                    </h3>
                    <p className="text-xs text-white/55">{selectedShow.author}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedShow(null);
                      setPodcastEpisodes([]);
                    }}
                    className="h-8 px-3 rounded-full bg-white/[0.08] text-xs text-white/80 cursor-pointer"
                  >
                    Kembali
                  </button>
                </div>
                {podcastLoading ? (
                  <div className="py-8 flex items-center justify-center gap-2 text-xs text-white/60">
                    <Loader2 className="w-4 h-4 animate-spin text-[#FFFFFF]" />
                    <span>Memuat episode podcast...</span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {podcastEpisodes.map((ep) => {
                      const resumeSec = getPodcastResumePosition(ep.id);
                      return (
                        <div
                          key={ep.id}
                          className="rounded-2xl bg-[#141414] border border-white/[0.07] p-3.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#FFFFFF] line-clamp-1">{ep.title}</p>
                            <p className="text-[11px] text-white/55 mt-0.5">
                              {formatDuration(ep.durationSec)}
                              {resumeSec > 10 ? ` · Lanjut dari ${formatDuration(resumeSec)}` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onPlayTrack({
                                id: ep.id,
                                title: ep.title,
                                artist: ep.author,
                                genre: 'Podcast',
                                duration: ep.durationSec,
                                artworkUrl: ep.artworkUrl,
                                streamUrl: ep.audioUrl,
                                source: 'radio',
                              })
                            }
                            className="h-9 px-3.5 rounded-full bg-[#FFFFFF] text-[#090909] text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>Putar</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : podcastLoading ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-white/60">
                <Loader2 className="w-4 h-4 animate-spin text-[#FFFFFF]" />
                <span>Mencari acara podcast...</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {podcastShows.map((show) => (
                  <button
                    key={show.id}
                    type="button"
                    onClick={() => void handleOpenPodcastShow(show)}
                    className="rounded-2xl bg-[#141414] hover:bg-[#1D1D1D] border border-white/[0.08] p-3.5 flex items-center gap-3 text-left cursor-pointer transition-colors"
                  >
                    {show.artworkUrl ? (
                      <img
                        src={show.artworkUrl}
                        alt={show.title}
                        className="w-14 h-14 rounded-xl object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-white/[0.06] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#FFFFFF] line-clamp-2">{show.title}</p>
                      <p className="text-[11px] text-white/55 truncate mt-0.5">{show.author}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Dedicated Radio Live Panel (Indonesia & Global + Favorites) */}
        {sourceTab === 'radio' && (
          <div className="space-y-3 pt-1">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['ID', 'Indonesia'],
                  ['ALL', 'Global'],
                  ['US', 'Amerika'],
                  ['JP', 'Jepang'],
                  ['KR', 'Korea'],
                  ['GB', 'Inggris'],
                ] as const
              ).map(([code, lbl]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setRadioCountry(code)}
                  className={`h-8 px-3 rounded-full text-xs font-semibold cursor-pointer ${
                    radioCountry === code
                      ? 'bg-[#FFFFFF] text-[#090909]'
                      : 'bg-white/[0.06] text-white/75 hover:text-white'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {radioLoading ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-white/60">
                <Loader2 className="w-4 h-4 animate-spin text-[#FFFFFF]" />
                <span>Memuat stasiun radio langsung...</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {radioStations.map((st) => {
                  const isFav = favRadioIds.includes(st.id);
                  return (
                    <div
                      key={st.id}
                      className="rounded-2xl bg-[#141414] border border-white/[0.07] p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#FFFFFF] truncate">{st.name}</p>
                        <p className="text-[11px] text-white/55 truncate">
                          {st.country} · {st.bitrateKbps} kbps · {st.tags.slice(0, 2).join(', ') || 'Live'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setFavRadioIds(toggleFavoriteRadioId(st.id))}
                          aria-label="Favoritkan stasiun radio"
                          className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                            isFav ? 'text-[#FFFFFF]' : 'text-white/45 hover:text-white'
                          }`}
                        >
                          <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onPlayTrack({
                              id: st.id,
                              title: st.name,
                              artist: `Radio ${st.country}`,
                              genre: st.tags[0] || 'Radio Live',
                              duration: 3600,
                              artworkUrl: st.favicon || null,
                              streamUrl: st.streamUrl,
                              source: 'radio',
                            })
                          }
                          className="h-8 px-3 rounded-full bg-[#FFFFFF] text-[#090909] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>Dengar</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Glass Pill Search Bar + Autocomplete Dropdown + Lyric Mode Toggle (Mobile only — Desktop unified in FloatingTopBar) */}
        <form onSubmit={handleLyricSearchSubmit} className="space-y-2.5">
          <div className="md:hidden flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-white/45 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onFocus={() => setSuggestOpen(true)}
                onBlur={() => window.setTimeout(() => setSuggestOpen(false), 180)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setSuggestOpen(false);
                }}
                onChange={(e) => {
                  onQueryChange(e.target.value);
                  setSuggestOpen(true);
                }}
                placeholder={
                  lyricMode
                    ? 'Ketik penggalan lirik lagu yang Anda ingat lalu tekan Enter...'
                    : t.searchPlaceholder
                }
                aria-label="Cari lagu global"
                className="w-full h-12 pl-11 pr-11 rounded-full bg-white/[0.06] border border-white/[0.10] focus:border-[var(--takt-accent)]/55 focus:bg-white/[0.08] focus:outline-none text-[14px] text-[#FFFFFF] placeholder:text-white/40 transition-colors"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    onQueryChange('');
                    setSuggestions([]);
                    setLyricMatchBanner(null);
                  }}
                  aria-label="Hapus kata kunci"
                  className="w-8 h-8 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-white/55 hover:text-white absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              {/* Autocomplete Suggestions Popover */}
              {suggestOpen && !lyricMode && suggestions.length > 0 && query.trim().length >= 2 && (
                <div className="absolute left-0 right-0 top-[54px] z-30 rounded-[22px] bg-[#141414]/95 backdrop-blur-xl border border-white/[0.10] shadow-[0_20px_50px_rgba(0,0,0,0.75)] overflow-hidden py-1.5">
                  {suggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        triggerHaptic(5);
                        onQueryChange(s);
                        setSuggestOpen(false);
                      }}
                      className="w-full px-4 py-2.5 text-left text-[13.5px] text-white/85 hover:bg-white/[0.07] hover:text-[var(--takt-accent)] flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <Search className="w-3.5 h-3.5 text-white/35 shrink-0" />
                      <span className="truncate">{s}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Cari Lewat Lirik Toggle (K5) */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                setLyricMode((v) => !v);
                setLyricMatchBanner(null);
              }}
              aria-pressed={lyricMode}
              title="Cari lagu lewat penggalan lirik (LRCLIB)"
              className={`h-12 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-all cursor-pointer ${
                lyricMode
                  ? 'bg-[var(--takt-accent)] text-[#090909] border-transparent'
                  : 'bg-[#141414] border-white/[0.09] text-white/75 hover:border-white/25'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span className="hidden sm:inline">Cari Lirik</span>
            </button>

            {onOpenListen && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onOpenListen();
                }}
                aria-label="Cari lewat suara ReFourX Listen"
                title="ReFourX Listen — Deteksi Lagu"
                className="w-12 h-12 rounded-full bg-[var(--takt-accent)] text-[#090909]  flex items-center justify-center shrink-0 active:scale-95 transition-transform cursor-pointer"
              >
                <AudioLines className="w-5 h-5" />
              </button>
            )}
          </div>

          {lyricMode && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl bg-[var(--takt-accent-soft)] border border-[var(--takt-accent)]/30 text-xs text-white/90">
              <span>Mode Cari Lewat Lirik aktif — masukkan potongan lirik lalu klik Cocokkan.</span>
              <button
                type="submit"
                disabled={lyricSearching || query.trim().length < 3}
                className="h-8 px-3.5 rounded-full bg-[var(--takt-accent)] text-[#090909] font-semibold text-xs shrink-0 disabled:opacity-50 cursor-pointer"
              >
                {lyricSearching ? 'Mencari...' : 'Cocokkan'}
              </button>
            </div>
          )}
        </form>

        {/* Horizontal Version Filter Chips: Semua · Resmi · Cover · Remix · Live · Akustik · Lirik · Instrumental (only for All/Music) */}
        {(sourceTab === 'all' || sourceTab === 'music') && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 md:mx-0 md:px-0">
            {SEARCH_FILTER_OPTIONS.map((opt) => {
              const active = filterMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    onFilterModeChange(opt.id);
                  }}
                  className={`h-8 md:h-8 px-3.5 rounded-full text-[12px] font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    active
                      ? 'bg-[var(--takt-accent)] text-[#090909] font-semibold'
                      : 'bg-[#141414] text-white/75 border border-white/[0.08] hover:border-white/20 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Search History + Trending Chips (when search input is empty) */}
        {!query.trim() && (
          <div className="space-y-4 pt-1">
            {searchHistory.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#A1A1AA]">
                    <History className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                    <span>{language === 'en' ? 'Recent Searches' : 'Pencarian Terakhir'}</span>
                  </div>
                  {onClearHistory && (
                    <button
                      type="button"
                      onClick={onClearHistory}
                      className="text-[11.5px] text-white/50 hover:text-[var(--takt-accent)] transition-colors cursor-pointer"
                    >
                      {language === 'en' ? 'Clear all' : 'Hapus semua'}
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {searchHistory.map((term) => (
                    <div
                      key={term}
                      className="inline-flex items-center rounded-full bg-[#141414] border border-white/[0.08] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectHistory?.(term)}
                        className="h-8 pl-3.5 pr-2 text-[12px] text-white/80 hover:text-white cursor-pointer"
                      >
                        {term}
                      </button>
                      {onRemoveHistory && (
                        <button
                          type="button"
                          onClick={() => onRemoveHistory(term)}
                          aria-label={`Hapus riwayat ${term}`}
                          className="h-8 pr-2.5 pl-1 text-white/40 hover:text-white cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#A1A1AA]">
                <Flame className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                <span>Trending Pencarian</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {TRENDING_SEARCH_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      onQueryChange(chip);
                    }}
                    className="h-8 px-3.5 rounded-full bg-[#141414] hover:bg-[#1D1D1D] border border-white/[0.07] hover:border-[var(--takt-accent)]/40 text-[12px] text-white/80 hover:text-white transition-colors cursor-pointer"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Lyric Match Result Banner (K5) */}
      {lyricMatchBanner && (
        <div className="rounded-[22px] bg-[#141414] border border-[var(--takt-accent)]/35 p-4 space-y-1">
          <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--takt-accent)]">
            Cocok lewat lirik · LRCLIB
          </span>
          <h2 className="font-display text-lg font-bold text-white">
            {lyricMatchBanner.title} — {lyricMatchBanner.artist}
          </h2>
          {lyricMatchBanner.snippet && (
            <p className="text-xs italic text-white/75">&ldquo;{lyricMatchBanner.snippet}&rdquo;</p>
          )}
        </div>
      )}

      {/* Offline Banner inside Search */}
      {!isOnline && (
        <div className="rounded-[20px] bg-amber-500/10 border border-amber-400/25 px-4 py-3 flex items-center gap-3 text-[12.5px] text-amber-200">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Mode offline aktif — pencarian hanya menampilkan katalog Studio bawaan.</span>
        </div>
      )}

      {/* Loading Skeleton (ONLY while results are still empty!) */}
      {isLoading && displayedResults.length === 0 && (
        <div className="space-y-2.5">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-[68px] rounded-[20px] bg-[#141414] border border-white/[0.05] px-3 flex items-center gap-3 animate-pulse"
            >
              <div className="w-12 h-12 rounded-2xl bg-white/[0.06]" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-2/5 rounded-full bg-white/[0.08]" />
                <div className="h-2.5 w-1/4 rounded-full bg-white/[0.05]" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Top Artist Profile Match Card (Spotify-style) */}
      {query.trim().length >= 2 &&
        topArtistMatch &&
        onOpenArtist &&
        !lyricMode &&
        sourceTab !== 'radio' &&
        sourceTab !== 'podcast' && (
          <section aria-label="Hasil Teratas Profil Artis">
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                triggerHaptic(8);
                onOpenArtist(topArtistMatch.name);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpenArtist(topArtistMatch.name);
                }
              }}
              className="group rounded-[24px] bg-gradient-to-r from-[#141A15] via-[#121513] to-[#111211] border border-white/[0.09] hover:border-[#C4F135]/45 p-4 sm:p-5 flex items-center justify-between gap-4 transition-all cursor-pointer shadow-[0_14px_34px_rgba(0,0,0,0.45)]"
            >
              <div className="flex items-center gap-3.5 sm:gap-4 min-w-0 flex-1">
                <div className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-full overflow-hidden bg-[#1D241E] border border-white/15 shrink-0 flex items-center justify-center shadow-lg">
                  {topArtistMatch.bannerUrl && !topArtistImgFailed ? (
                    <img
                      src={topArtistMatch.bannerUrl}
                      alt={topArtistMatch.name}
                      loading="eager"
                      referrerPolicy="no-referrer"
                      onError={() => setTopArtistImgFailed(true)}
                      className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <span className="font-display text-lg font-extrabold text-[#C4F135]">
                      {topArtistMatch.name
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((w) => w[0]?.toUpperCase() || '')
                        .join('') || 'AR'}
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#C4F135]">
                    <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Hasil Teratas · Profil Artis</span>
                  </div>
                  <h2 className="font-display text-lg sm:text-2xl font-extrabold tracking-tight text-white truncate mt-0.5">
                    {topArtistMatch.name}
                  </h2>
                  <p className="text-[12px] text-white/60 truncate mt-0.5">
                    Artis
                    {topArtistMatch.fans && topArtistMatch.fans > 0
                      ? ` · ${
                          topArtistMatch.fans >= 1_000_000
                            ? `${(topArtistMatch.fans / 1_000_000).toFixed(1).replace(/\.0$/, '')} jt`
                            : topArtistMatch.fans >= 1_000
                              ? `${(topArtistMatch.fans / 1_000).toFixed(1).replace(/\.0$/, '')} rb`
                              : topArtistMatch.fans
                        } penggemar`
                      : ''}
                    {topArtistMatch.albums.length > 0
                      ? ` · ${topArtistMatch.albums.length} rilisan`
                      : ''}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  triggerHaptic(8);
                  onOpenArtist(topArtistMatch.name);
                }}
                className="h-9 sm:h-10 px-4 rounded-full bg-[#C4F135] hover:bg-[#d3fa52] text-[#090909] text-[12px] sm:text-[13px] font-extrabold inline-flex items-center gap-1.5 shrink-0 transition-transform active:scale-95 cursor-pointer shadow-[0_8px_22px_rgba(196,241,53,0.28)]"
              >
                <span>Buka Profil</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </section>
        )}

      {/* Progressive Results List */}
      {query.trim() && displayedResults.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <span className="text-[12px] font-medium text-[#A1A1AA]">
              {results.length} hasil ditemukan
              {isLoading ? ' (melengkapi...)' : ''}
            </span>
            <div className="flex items-center gap-2">
              {onShufflePlay && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    onShufflePlay(displayedResults);
                  }}
                  className="h-8 px-3 rounded-full bg-[#141414] border border-white/[0.09] hover:border-white/25 text-white/85 text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Shuffle className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                  <span>Acak</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onPlayTrack(displayedResults[0], displayedResults);
                }}
                className="h-8 px-3.5 rounded-full bg-[var(--takt-accent)] text-[#090909] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Putar Semua</span>
              </button>
            </div>
          </div>

          <VirtualTrackList
            items={displayedResults}
            itemHeight={74}
            gap={8}
            ariaLabel="Daftar hasil pencarian lagu"
            getKey={(track) => track.id}
            renderItem={(track) => {
              const isActive = currentTrack?.id === track.id;
              const isSaved = offlineIds.has(track.id);
              const isLiked = likedIds.has(track.id);
              const dl = downloads[track.id];
              const isDownloading = dl?.status === 'downloading';
              const badgeInfo = getBadgeStyle(track.badge);

              return (
                <div
                  onMouseEnter={() => prefetchResolve(track, effQuality, extraDataSaver)}
                  onTouchStart={(e) => {
                    prefetchResolve(track, effQuality, extraDataSaver);
                    const touch = e.touches[0];
                    if (touch) {
                      swipeConsumedRef.current = false;
                      swipeRowStartRef.current = {
                        x: touch.clientX,
                        y: touch.clientY,
                        trackId: track.id,
                      };
                    }
                  }}
                  onTouchEnd={(e) => {
                    const start = swipeRowStartRef.current;
                    swipeRowStartRef.current = null;
                    const touch = e.changedTouches[0];
                    if (!start || !touch || start.trackId !== track.id) return;
                    const dx = touch.clientX - start.x;
                    const dy = touch.clientY - start.y;
                    // K4: Swipe right on a result row -> quick add to queue
                    if (dx > 64 && Math.abs(dy) < 36 && onAddToQueue) {
                      swipeConsumedRef.current = true;
                      triggerHaptic(10);
                      onAddToQueue(track);
                    }
                  }}
                  onClick={() => {
                    if (swipeConsumedRef.current) {
                      swipeConsumedRef.current = false;
                      return;
                    }
                    triggerHaptic(6);
                    if (isActive) onTogglePlayPause();
                    else onPlayTrack(track);
                  }}
                  className={`group h-full rounded-[20px] px-3 py-2.5 border flex items-center gap-3 transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[var(--takt-accent-soft)] border-[var(--takt-accent)]/35'
                      : 'bg-[#141414] border-white/[0.06] hover:border-white/[0.14]'
                  }`}
                >
                  <div className="relative shrink-0">
                    <TrackArtwork
                      track={track}
                      extraDataSaver={extraDataSaver}
                      className="w-12 h-12 rounded-2xl"
                    />
                    <div
                      className={`absolute inset-0 rounded-2xl bg-black/45 flex items-center justify-center transition-opacity ${
                        isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      {isActive && isPlaying ? (
                        <Pause className="w-4 h-4 text-[var(--takt-accent)] fill-current" />
                      ) : (
                        <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                      )}
                    </div>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p
                        className={`text-[14px] font-semibold truncate ${
                          isActive ? 'text-[var(--takt-accent)]' : 'text-[#FFFFFF]'
                        }`}
                      >
                        {track.title}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                      {onOpenArtist ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            triggerHaptic(6);
                            onOpenArtist(extractPrimaryArtistName(track.artist));
                          }}
                          title={`Buka profil artis ${extractPrimaryArtistName(track.artist)}`}
                          className="text-[12px] text-[#A1A1AA] hover:text-[#C4F135] hover:underline truncate max-w-[160px] sm:max-w-[260px] text-left cursor-pointer transition-colors"
                        >
                          {track.artist}
                        </button>
                      ) : (
                        <span className="text-[12px] text-[#A1A1AA] truncate max-w-[160px] sm:max-w-[260px]">
                          {track.artist}
                        </span>
                      )}
                      <span className="text-white/25">·</span>
                      <span className="font-mono text-[11px] text-[#A1A1AA]">
                        {formatDuration(track.duration)}
                      </span>
                      {track.isPreviewOnly ? (
                        <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-[10px] font-medium text-amber-200">
                          Pratinjau 30 dtk
                        </span>
                      ) : (
                        badgeInfo && (
                          <span
                            className={`px-1.5 py-0.5 rounded-full border text-[10px] font-medium ${badgeInfo.className}`}
                          >
                            {badgeInfo.label}
                          </span>
                        )
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 sm:gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                    {onToggleLike && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          onToggleLike(track);
                        }}
                        aria-label={isLiked ? 'Hapus dari Disukai' : 'Sukai lagu'}
                        className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                          isLiked
                            ? 'text-[var(--takt-accent)]'
                            : 'text-white/45 hover:text-white hover:bg-white/[0.06]'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                      </button>
                    )}

                    {onAddToQueue && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          onAddToQueue(track);
                        }}
                        aria-label="Tambah ke antrean"
                        title="Tambah ke antrean"
                        className="hidden sm:flex w-9 h-9 rounded-full text-white/55 hover:text-white hover:bg-white/[0.06] items-center justify-center cursor-pointer"
                      >
                        <ListPlus className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onDownloadTrack(track)}
                      disabled={isSaved || isDownloading || Boolean(track.isPreviewOnly)}
                      aria-label={isSaved ? 'Tersimpan offline' : 'Simpan offline'}
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer disabled:opacity-35 ${
                        isSaved
                          ? 'text-[var(--takt-accent)] bg-[var(--takt-accent-soft)]'
                          : 'text-white/60 hover:text-white hover:bg-white/[0.06]'
                      }`}
                    >
                      {isDownloading ? (
                        <XKilatLoader variant="mini" size={15} />
                      ) : isSaved ? (
                        <Check className="w-4 h-4" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenContextMenu(track)}
                      aria-label="Menu opsi lagu"
                      className="w-9 h-9 rounded-full text-white/55 hover:text-white hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            }}
          />

          {/* Windowing "Tampilkan lebih banyak" for >60 results */}
          {results.length > visibleLimit && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleLimit((v) => v + 60)}
                className="h-10 px-5 rounded-full bg-[#141414] border border-white/[0.08] hover:border-[var(--takt-accent)]/40 text-xs font-semibold text-white cursor-pointer"
              >
                Tampilkan lebih banyak ({results.length - visibleLimit} tersisa)
              </button>
            </div>
          )}

          {/* Infinite Scroll / Pagination Trigger */}
          {hasMore && onLoadMore && (
            <div ref={loadMoreRef} className="pt-3 flex justify-center">
              <button
                type="button"
                disabled={isLoadingMore}
                onClick={onLoadMore}
                className="h-10 px-5 rounded-full bg-[#141414] border border-white/[0.08] hover:border-[var(--takt-accent)]/40 text-xs font-semibold text-white/90 inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isLoadingMore ? (
                  <>
                    <XKilatLoader variant="mini" size={14} />
                    <span>Memuat halaman berikutnya...</span>
                  </>
                ) : (
                  <span>Muat lebih banyak</span>
                )}
              </button>
            </div>
          )}
        </section>
      )}

      {/* Honest Empty / All-Sources-Failed Result (ONLY shown after ALL providers finish!) */}
      {!isLoading && !lyricSearching && query.trim() && displayedResults.length === 0 && (
        <div className="rounded-[24px] bg-[#141414] border border-white/[0.06] p-7 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-white/[0.05] mx-auto flex items-center justify-center text-[#A1A1AA]">
            <Compass className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <p className="font-display text-[17px] font-semibold text-[#FFFFFF]">
              {allSourcesFailed
                ? 'Sumber katalog belum merespons'
                : `Tidak ada hasil untuk "${query}"`}
            </p>
            <p className="text-[12.5px] text-[#A1A1AA] max-w-md mx-auto leading-relaxed">
              {allSourcesFailed
                ? 'Semua sumber pencarian sedang sibuk atau dibatasi jaringan saat ini. Coba ulangi atau periksa Diagnostik Sumber.'
                : 'Coba cari tanpa filter, periksa ejaan judul/artis, atau gunakan pencarian lirik.'}
            </p>
          </div>

          {spellingSuggestion && (
            <div className="text-xs text-white/75">
              Maksud Anda{' '}
              <button
                type="button"
                onClick={() => onQueryChange(spellingSuggestion)}
                className="text-[var(--takt-accent)] font-semibold hover:underline cursor-pointer"
              >
                &ldquo;{spellingSuggestion}&rdquo;
              </button>
              ?
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {filterMode !== 'all' && (
              <button
                type="button"
                onClick={() => onFilterModeChange('all')}
                className="h-9 px-4 rounded-full bg-[var(--takt-accent)] text-[#090909] text-xs font-semibold cursor-pointer"
              >
                Coba tanpa filter
              </button>
            )}
            {onRetrySearch && (
              <button
                type="button"
                onClick={onRetrySearch}
                className="h-9 px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                <span>Cari di sumber lain</span>
              </button>
            )}
            {onOpenDiagnostics && (
              <button
                type="button"
                onClick={onOpenDiagnostics}
                className="h-9 px-4 rounded-full bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.08] text-white/80 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                <span>Diagnostik</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Asymmetric Editorial Discovery Grid (Anti-AI Slop · OLED Obsidian + Warm Charcoal) */}
      {(currentTrack || results.length > 0) && (
        <AcousticSeedRadioPanel
          seedTrack={currentTrack || results[0] || null}
          candidatePool={results}
          onPlayRadio={(tracks) => {
            if (tracks.length > 0) {
              triggerHaptic(8);
              onPlayTrack(tracks[0], tracks);
            }
          }}
        />
      )}

      {!query.trim() && (
        <section className="space-y-4">
          <div className="flex items-end justify-between border-b border-white/[0.08] pb-2.5">
            <div>
              <span className="text-xs text-[#A1A8A3] block">
                Indeks Editorial ReFourX
              </span>
              <h2 className="font-display text-xl font-semibold tracking-tight text-[#F4F7F4] mt-0.5 [text-wrap:balance]">
                {language === 'en' ? 'Curated Moods & Genres' : 'Kurasi Mood & Genre'}
              </h2>
            </div>
            <span className="font-mono text-xs text-[#A1A8A3] tabular-nums">
              0{EXPLORE_CURATIONS.length} Koleksi
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            {EXPLORE_CURATIONS.map((item, idx) => {
              const spanClass =
                idx === 0
                  ? 'md:col-span-7 bg-[#151B16]'
                  : idx === 1
                    ? 'md:col-span-5 bg-[#111612]'
                    : 'md:col-span-4 bg-[#151B16]';
              return (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    onQuickExploreMood(item.query, item.mode);
                  }}
                  className={`group text-left rounded-xl ${spanClass} hover:bg-[#1E2620] border border-white/[0.09] hover:border-[#C4F135]/40 p-5 flex flex-col justify-between min-h-[144px] transition-colors cursor-pointer`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-[#A1A8A3]">
                    <span className="font-medium text-[#C4F135]">{item.tag}</span>
                    <span className="font-mono tabular-nums text-[#717A74] group-hover:text-[#F4F7F4] transition-colors">
                      0{idx + 1}
                    </span>
                  </div>
                  <div className="pt-4">
                    <p
                      className={`font-display font-semibold text-[#F4F7F4] leading-snug tracking-tight ${
                        idx === 0 ? 'text-xl sm:text-2xl' : 'text-base'
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="text-xs text-[#A1A8A3] mt-1.5 leading-relaxed">
                      {item.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
