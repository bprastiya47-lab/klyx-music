import React from 'react';
import {
  AudioLines,
  Check,
  Clock,
  Compass,
  Download,
  History,
  Loader2,
  MoreHorizontal,
  Pause,
  Play,
  Search,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import {
  SEARCH_FILTER_OPTIONS,
  type DownloadState,
  type SearchFilterMode,
  type Track,
} from '../types/music';
import { getTranslations, triggerHaptic, type AppLanguage } from '../utils/appPreferences';
import { formatDuration } from '../utils/dataTracker';
import { TrackArtwork } from './TrackArtwork';

interface SearchViewProps {
  query: string;
  onQueryChange: (val: string) => void;
  filterMode: SearchFilterMode;
  onFilterModeChange: (mode: SearchFilterMode) => void;
  results: Track[];
  isLoading: boolean;
  fromCache: boolean;
  isOnline: boolean;
  extraDataSaver: boolean;
  currentTrack: Track | null;
  isPlaying: boolean;
  offlineIds: Set<string>;
  downloads: Record<string, DownloadState>;
  searchHistory?: string[];
  language?: AppLanguage;
  onSelectHistory?: (term: string) => void;
  onRemoveHistory?: (term: string) => void;
  onClearHistory?: () => void;
  onOpenListen?: () => void;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onTogglePlayPause: () => void;
  onDownloadTrack: (track: Track) => void;
  onOpenContextMenu: (track: Track) => void;
  onQuickExploreMood: (query: string, mode: SearchFilterMode) => void;
}

const EXPLORE_CURATIONS: {
  title: string;
  subtitle: string;
  query: string;
  mode: SearchFilterMode;
  tag: string;
}[] = [
  {
    title: 'Global Pop & Mainstream',
    subtitle: 'Rilis resmi paling sering diputar secara internasional',
    query: 'global pop hits official audio',
    mode: 'official',
    tag: 'GLOBAL',
  },
  {
    title: 'Electronic, House & Club',
    subtitle: 'Synthwave, melodic techno, dan remix penuh energi',
    query: 'electronic house club remix full',
    mode: 'remix',
    tag: 'CLUB',
  },
  {
    title: 'Indie & Acoustic Sessions',
    subtitle: 'Rekaman studio live, gitar akustik, dan vokal intim',
    query: 'indie acoustic live unplugged session',
    mode: 'acoustic',
    tag: 'LIVE',
  },
  {
    title: 'Slowed, Reverb & Late Night',
    subtitle: 'Atmosfer santai malam hari dengan ruang suara lebar',
    query: 'slowed reverb midnight chill full',
    mode: 'remix',
    tag: 'NIGHT',
  },
  {
    title: 'Deep Focus & Lo-Fi Study',
    subtitle: 'Instrumental jernih untuk kerja dan membaca tanpa distraksi',
    query: 'lofi hip hop instrumental study focus beats',
    mode: 'instrumental',
    tag: 'FOCUS',
  },
  {
    title: 'Jazz, Soul & Classical',
    subtitle: 'Komposisi organik hangat untuk istirahat sore',
    query: 'smooth jazz soul instrumental full album',
    mode: 'instrumental',
    tag: 'JAZZ',
  },
];

export const SearchView: React.FC<SearchViewProps> = ({
  query,
  onQueryChange,
  filterMode,
  onFilterModeChange,
  results,
  isLoading,
  fromCache,
  isOnline,
  extraDataSaver,
  currentTrack,
  isPlaying,
  offlineIds,
  downloads,
  searchHistory = [],
  language = 'id',
  onSelectHistory,
  onRemoveHistory,
  onClearHistory,
  onOpenListen,
  onPlayTrack,
  onTogglePlayPause,
  onDownloadTrack,
  onOpenContextMenu,
  onQuickExploreMood,
}) => {
  const t = getTranslations(language);

  return (
    <div className="space-y-6 pb-8">
      {/* Header + Pill Search Input */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[var(--takt-accent)]">
              TAKT EXPLORE
            </p>
            <h1 className="font-display text-[26px] md:text-[32px] font-bold tracking-[-0.025em] text-[#F5F7F5] leading-tight mt-0.5">
              {language === 'en' ? 'Global Catalog' : 'Eksplorasi Global'}
            </h1>
          </div>
          {fromCache && results.length > 0 && (
            <span className="h-7 px-3 rounded-full bg-white/[0.05] border border-white/[0.08] font-mono text-[10px] text-[#9EA89F] inline-flex items-center">
              CACHE 0 KB
            </span>
          )}
        </div>

        {/* Glass Pill Search Bar */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-white/45 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label="Cari lagu global"
              className="w-full h-12 pl-11 pr-11 rounded-full bg-white/[0.06] border border-white/[0.10] focus:border-[var(--takt-accent)]/55 focus:bg-white/[0.08] focus:outline-none text-[14px] text-[#F5F7F5] placeholder:text-white/40 transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => onQueryChange('')}
                aria-label="Hapus kata kunci"
                className="w-8 h-8 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-white/55 hover:text-white absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          {onOpenListen && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                onOpenListen();
              }}
              aria-label="Cari lewat suara TAKT Listen"
              title="TAKT Listen — Deteksi Lagu"
              className="w-12 h-12 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] takt-lime-glow flex items-center justify-center shrink-0 active:scale-95 transition-transform cursor-pointer"
            >
              <AudioLines className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Horizontal Filter Chips */}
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
                className={`h-9 px-4 rounded-full text-[12.5px] font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  active
                    ? 'bg-[var(--takt-accent)] text-[#0B0F0C] font-semibold'
                    : 'bg-[#141B16] text-white/75 border border-white/[0.08] hover:border-white/20 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Search History Chips (when idle or browsing) */}
        {!query.trim() && searchHistory.length > 0 && (
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#9EA89F]">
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
                  className="inline-flex items-center rounded-full bg-[#141B16] border border-white/[0.08] overflow-hidden"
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
      </section>

      {/* Offline Banner inside Search */}
      {!isOnline && (
        <div className="rounded-[20px] bg-amber-500/10 border border-amber-400/25 px-4 py-3 flex items-center gap-3 text-[12.5px] text-amber-200">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Mode offline aktif — pencarian hanya menampilkan katalog Studio bawaan.</span>
        </div>
      )}

      {/* Loading Skeleton */}
      {isLoading && (
        <div className="space-y-2.5">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-[68px] rounded-[20px] bg-[#141B16] border border-white/[0.05] px-3 flex items-center gap-3 animate-pulse"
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

      {/* Results List */}
      {!isLoading && query.trim() && results.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[12px] font-medium text-[#9EA89F]">
              {results.length} hasil penuh ditemukan
            </span>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                onPlayTrack(results[0], results);
              }}
              className="h-8 px-3.5 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Putar Semua</span>
            </button>
          </div>

          <div className="space-y-2">
            {results.map((track) => {
              const isActive = currentTrack?.id === track.id;
              const isSaved = offlineIds.has(track.id);
              const dl = downloads[track.id];
              const isDownloading = dl?.status === 'downloading';

              return (
                <div
                  key={track.id}
                  onClick={() => {
                    triggerHaptic(6);
                    if (isActive) onTogglePlayPause();
                    else onPlayTrack(track, results);
                  }}
                  className={`group rounded-[20px] px-3 py-2.5 border flex items-center gap-3 transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[var(--takt-accent-soft)] border-[var(--takt-accent)]/35'
                      : 'bg-[#141B16] border-white/[0.06] hover:border-white/[0.14]'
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
                    <p
                      className={`text-[14px] font-semibold truncate ${
                        isActive ? 'text-[var(--takt-accent)]' : 'text-[#F5F7F5]'
                      }`}
                    >
                      {track.title}
                    </p>
                    <p className="text-[12px] text-[#9EA89F] truncate mt-0.5">
                      {track.artist}
                      <span className="mx-1.5 text-white/25">·</span>
                      <span className="font-mono text-[11px]">{formatDuration(track.duration)}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => onDownloadTrack(track)}
                      disabled={isSaved || isDownloading}
                      aria-label={isSaved ? 'Tersimpan offline' : 'Simpan offline'}
                      className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                        isSaved
                          ? 'text-[var(--takt-accent)] bg-[var(--takt-accent-soft)]'
                          : 'text-white/60 hover:text-white hover:bg-white/[0.06]'
                      }`}
                    >
                      {isDownloading ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[var(--takt-accent)]" />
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
                      className="w-10 h-10 rounded-full text-white/55 hover:text-white hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Empty Search Result */}
      {!isLoading && query.trim() && results.length === 0 && (
        <div className="rounded-[24px] bg-[#141B16] border border-white/[0.06] p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-white/[0.05] mx-auto flex items-center justify-center text-[#9EA89F]">
            <Compass className="w-5 h-5" />
          </div>
          <p className="font-display text-[17px] font-semibold text-[#F5F7F5]">
            Tidak ada hasil untuk &ldquo;{query}&rdquo;
          </p>
          <p className="text-[12.5px] text-[#9EA89F] max-w-sm mx-auto">
            Coba kata kunci artis, judul asli, atau ganti filter ke &ldquo;Semua&rdquo;.
          </p>
        </div>
      )}

      {/* Discovery Mood Grid (when search input is empty) */}
      {!query.trim() && (
        <section className="space-y-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--takt-accent)]" />
            <h2 className="font-display text-[17px] font-semibold text-[#F5F7F5]">
              {language === 'en' ? 'Curated Moods & Genres' : 'Kurasi Mood & Genre'}
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {EXPLORE_CURATIONS.map((item) => (
              <button
                key={item.title}
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  onQuickExploreMood(item.query, item.mode);
                }}
                className="group text-left rounded-[22px] bg-[#141B16] hover:bg-[#19231C] border border-white/[0.07] hover:border-[var(--takt-accent)]/35 p-4 transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between mb-3">
                  <span className="h-6 px-2.5 rounded-full bg-[var(--takt-accent-soft)] text-[var(--takt-accent)] font-mono text-[10px] font-semibold inline-flex items-center tracking-[0.08em]">
                    {item.tag}
                  </span>
                  <Clock className="w-3.5 h-3.5 text-white/30 group-hover:text-[var(--takt-accent)] transition-colors" />
                </div>
                <p className="font-display text-[16px] font-semibold text-[#F5F7F5] leading-snug">
                  {item.title}
                </p>
                <p className="text-[12px] text-[#9EA89F] mt-1 leading-relaxed">
                  {item.subtitle}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
