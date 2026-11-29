import React from 'react';
import {
  ArrowUpRight,
  AudioLines,
  Check,
  Download,
  Loader2,
  MoreHorizontal,
  Pause,
  Play,
  Search,
  X,
} from 'lucide-react';
import {
  EXPLORE_MOODS,
  SEARCH_FILTER_OPTIONS,
  type DownloadState,
  type ExploreVisualStyle,
  type SearchFilterMode,
  type Track,
} from '../types/music';
import { formatDuration } from '../utils/dataTracker';
import { TrackArtwork } from './TrackArtwork';

interface SearchViewProps {
  searchInput: string;
  debouncedQuery: string;
  filterMode: SearchFilterMode;
  results: Track[];
  isLoading: boolean;
  fromCache: boolean;
  extraDataSaver: boolean;
  currentTrack: Track | null;
  isPlaying: boolean;
  offlineIds: Set<string>;
  downloads: Record<string, DownloadState>;
  onSearchChange: (val: string) => void;
  onFilterModeChange: (mode: SearchFilterMode) => void;
  onQuickExploreMood: (query: string, mode: SearchFilterMode) => void;
  onOpenListenModal: () => void;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onTogglePlayPause: () => void;
  onDownloadTrack: (track: Track) => void;
  onOpenContextMenu: (track: Track) => void;
}

/**
 * Monochrome architectural acoustic schematics (Warm Ash hairlines + single Signal Vermilion node).
 * Zero purple/blue/teal neon gradients.
 */
const MoodSchematicGlyph: React.FC<{ style: ExploreVisualStyle }> = ({ style }) => {
  switch (style) {
    case 'charts':
      return (
        <svg viewBox="0 0 112 72" className="w-24 h-16" aria-hidden="true">
          <circle cx="84" cy="24" r="24" fill="none" stroke="#323237" strokeWidth="1" />
          <circle cx="84" cy="24" r="14" fill="none" stroke="#4A4A50" strokeWidth="1" />
          <path d="M 16 58 Q 48 30, 84 24" fill="none" stroke="#8E8D8A" strokeWidth="1.2" />
          <circle cx="84" cy="24" r="2.8" fill="#FF4D2D" />
        </svg>
      );
    case 'electronic':
      return (
        <svg viewBox="0 0 112 72" className="w-24 h-16" aria-hidden="true">
          <path
            d="M 10 48 L 28 48 L 38 20 L 52 54 L 68 14 L 82 40 L 102 40"
            fill="none"
            stroke="#8E8D8A"
            strokeWidth="1.2"
            strokeLinecap="square"
            strokeLinejoin="miter"
          />
          <circle cx="68" cy="14" r="2.5" fill="#FF4D2D" />
          <line x1="10" y1="62" x2="102" y2="62" stroke="#2D2D32" strokeWidth="0.8" strokeDasharray="3 3" />
        </svg>
      );
    case 'indie':
      return (
        <svg viewBox="0 0 112 72" className="w-24 h-16" aria-hidden="true">
          <path d="M 12 56 C 32 14, 70 62, 102 18" fill="none" stroke="#8E8D8A" strokeWidth="1.2" />
          <path d="M 20 64 C 46 30, 78 48, 104 30" fill="none" stroke="#3B3B40" strokeWidth="1" />
          <circle cx="72" cy="39" r="2.5" fill="#FF4D2D" />
        </svg>
      );
    case 'ambient':
      return (
        <svg viewBox="0 0 112 72" className="w-24 h-16" aria-hidden="true">
          <ellipse cx="70" cy="34" rx="32" ry="12" fill="none" stroke="#323237" strokeWidth="1" />
          <ellipse cx="70" cy="34" rx="20" ry="8" fill="none" stroke="#525258" strokeWidth="1" />
          <ellipse cx="70" cy="34" rx="8" ry="3.5" fill="none" stroke="#FF4D2D" strokeWidth="1.2" />
        </svg>
      );
    case 'acoustic':
      return (
        <svg viewBox="0 0 112 72" className="w-24 h-16" aria-hidden="true">
          <line x1="16" y1="20" x2="100" y2="20" stroke="#36363C" strokeWidth="0.9" />
          <line x1="16" y1="34" x2="100" y2="34" stroke="#5E5D5A" strokeWidth="0.9" />
          <line x1="16" y1="48" x2="100" y2="48" stroke="#36363C" strokeWidth="0.9" />
          <circle cx="76" cy="34" r="13" fill="none" stroke="#8E8D8A" strokeWidth="1.2" />
          <circle cx="76" cy="34" r="2.5" fill="#FF4D2D" />
        </svg>
      );
    case 'focus':
      return (
        <svg viewBox="0 0 112 72" className="w-24 h-16" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <rect
              key={i}
              x={24 + i * 12}
              y={54 - [14, 26, 36, 20, 30, 16][i]}
              width="5"
              height={[14, 26, 36, 20, 30, 16][i]}
              rx="1"
              fill={i === 2 ? '#FF4D2D' : '#3A3A40'}
            />
          ))}
        </svg>
      );
  }
};

export const SearchView: React.FC<SearchViewProps> = ({
  searchInput,
  debouncedQuery,
  filterMode,
  results,
  isLoading,
  fromCache,
  extraDataSaver,
  currentTrack,
  isPlaying,
  offlineIds,
  downloads,
  onSearchChange,
  onFilterModeChange,
  onQuickExploreMood,
  onOpenListenModal,
  onPlayTrack,
  onTogglePlayPause,
  onDownloadTrack,
  onOpenContextMenu,
}) => {
  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-8 pt-7 sm:pt-10 pb-8 space-y-9">
      {/* Editorial Header + Studio Search Bar */}
      <div className="space-y-6 pb-6 border-b border-white/[0.07]">
        <div>
          <p className="font-mono text-[11px] text-[#8E8D8A]">
            Katalog Global · Mood, Tempo &amp; Spektrum
          </p>
          <h1 className="mt-1.5 font-display text-4xl sm:text-5xl font-semibold tracking-tight text-[#F4F3EF] leading-[1.05]">
            Eksplorasi Musik
          </h1>
          <p className="mt-2 text-xs sm:text-sm text-[#8E8D8A] max-w-2xl">
            Cari rilis resmi, remix, sesi akustik, hingga instrumental dari seluruh dunia — atau
            deteksi audio di sekitar Anda lewat osiloskop TAKT Listen.
          </p>
        </div>

        {/* Search Input + Integrated TAKT Listen Button */}
        <div className="flex items-center gap-2.5 max-w-2xl">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#5E5D5A] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari judul lagu, artis, genre, BPM, remix, atau akustik..."
              aria-label="Cari katalog musik global berdurasi penuh"
              className="w-full h-12 pl-11 pr-28 rounded-[4px] bg-[#141417] border border-white/[0.09] focus:border-[#FF4D2D] text-sm text-[#F4F3EF] placeholder:text-[#5E5D5A] focus:outline-none transition-colors"
            />

            <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {searchInput && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Hapus pencarian"
                  className="w-8 h-8 rounded-[3px] hover:bg-white/[0.06] text-[#8E8D8A] hover:text-[#F4F3EF] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={onOpenListenModal}
                title="Deteksi lagu lewat mikrofon atau lirik (TAKT Listen)"
                aria-label="Buka TAKT Listen — Pendeteksi Lagu"
                className="group h-9 px-3 rounded-[3px] bg-[#0D0D0F] hover:bg-[#FF4D2D] border border-white/[0.09] hover:border-[#FF4D2D] text-[#F4F3EF] hover:text-[#0D0D0F] inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                <AudioLines className="w-3.5 h-3.5 text-[#FF4D2D] group-hover:text-current shrink-0 transition-colors" />
                <span className="hidden sm:inline">Listen</span>
              </button>
            </div>
          </div>
        </div>

        {/* Clean Segmented Filter Tabs */}
        <div
          role="group"
          aria-label="Filter kategori pencarian global"
          className="flex flex-wrap items-center gap-1.5"
        >
          {SEARCH_FILTER_OPTIONS.map((opt) => {
            const active = filterMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onFilterModeChange(opt.id)}
                className={`h-9 px-3.5 rounded-[4px] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#F4F3EF] text-[#0D0D0F]'
                    : 'bg-[#141417] border border-white/[0.07] text-[#8E8D8A] hover:text-[#F4F3EF] hover:border-white/[0.16]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Empty Search State -> 6 Swiss Architectural Catalog Plates */}
      {!debouncedQuery ? (
        <section aria-label="Kategori Eksplorasi Universal" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-semibold text-[#F4F3EF]">
              Spektrum Suasana &amp; Tempo
            </h2>
            <button
              type="button"
              onClick={onOpenListenModal}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FF4D2D] hover:underline cursor-pointer"
            >
              <AudioLines className="w-3.5 h-3.5" />
              <span>Sedang mendengar lagu? Buka TAKT Listen</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {EXPLORE_MOODS.map((mood) => (
              <button
                key={mood.id}
                type="button"
                onClick={() => onQuickExploreMood(mood.query, mood.mode)}
                className="group relative text-left rounded-[4px] p-5 bg-[#141417] border border-white/[0.07] hover:border-white/[0.2] transition-colors overflow-hidden cursor-pointer flex flex-col justify-between min-h-[156px]"
              >
                <div className="absolute right-2 top-2 opacity-70 group-hover:opacity-100 transition-opacity pointer-events-none">
                  <MoodSchematicGlyph style={mood.visualStyle} />
                </div>

                <div className="relative z-10 flex items-center justify-between gap-3">
                  <span className="font-mono text-[11px] tabular-nums text-[#8E8D8A]">
                    <span className="text-[#FF4D2D]">{mood.indexCode}</span> · {mood.bpmRange}
                  </span>
                  <ArrowUpRight className="w-4 h-4 text-[#5E5D5A] group-hover:text-[#FF4D2D] transition-colors shrink-0" />
                </div>

                <div className="relative z-10 mt-8">
                  <h3 className="font-display text-2xl font-semibold text-[#F4F3EF] group-hover:text-white transition-colors">
                    {mood.label}
                  </h3>
                  <p className="mt-1 text-xs text-[#8E8D8A] leading-relaxed line-clamp-2 max-w-[92%]">
                    {mood.subtitle}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      ) : (
        /* Search Results Section: Clean Architectural Track List */
        <section aria-label="Hasil Pencarian" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-[#8E8D8A]">
              {isLoading ? (
                <span className="inline-flex items-center gap-2 text-[#F4F3EF]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#FF4D2D]" />
                  <span>Mencari audio penuh untuk &ldquo;{debouncedQuery}&rdquo;...</span>
                </span>
              ) : (
                <span>
                  <strong className="font-mono tabular-nums text-[#F4F3EF]">
                    {results.length}
                  </strong>{' '}
                  hasil untuk &ldquo;<span className="text-[#F4F3EF]">{debouncedQuery}</span>&rdquo;
                </span>
              )}
            </div>

            {!isLoading && results.length > 0 && (
              <span className="font-mono text-[11px] text-[#8E8D8A]">
                {fromCache ? 'Cache 30m · 0 KB' : 'Full Stream · Katalog Global'}
              </span>
            )}
          </div>

          {isLoading ? (
            <div className="divide-y divide-white/[0.07] border-y border-white/[0.07]">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-16 bg-[#141417]/50 animate-pulse my-1 rounded-[3px]" />
              ))}
            </div>
          ) : results.length === 0 ? (
            <div className="rounded-[4px] bg-[#141417] border border-white/[0.07] p-10 text-center space-y-2">
              <p className="font-display text-2xl font-semibold text-[#F4F3EF]">
                Belum ditemukan trek yang cocok
              </p>
              <p className="text-xs text-[#8E8D8A] max-w-md mx-auto leading-relaxed">
                Ubah filter ke <strong className="text-[#F4F3EF]">Semua</strong>, periksa kata
                kunci, atau gunakan <strong className="text-[#FF4D2D]">TAKT Listen</strong> untuk
                mendeteksi audio maupun potongan lirik.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.07] border-y border-white/[0.07]">
              {results.map((track, idx) => {
                const active = currentTrack?.id === track.id;
                const saved = offlineIds.has(track.id);
                const dl = downloads[track.id];

                return (
                  <article
                    key={track.id}
                    className={`group py-3 px-2 -mx-2 rounded-[4px] flex items-center gap-3 sm:gap-4 transition-colors ${
                      active ? 'bg-[#141417]' : 'hover:bg-[#141417]/60'
                    }`}
                  >
                    <span
                      className={`hidden sm:inline-block font-mono text-[11px] tabular-nums w-6 text-right shrink-0 ${
                        active ? 'text-[#FF4D2D]' : 'text-[#5E5D5A]'
                      }`}
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        active ? onTogglePlayPause() : onPlayTrack(track, results)
                      }
                      className="relative w-12 h-12 rounded-[3px] overflow-hidden border border-white/[0.08] shrink-0 bg-[#09090B] cursor-pointer"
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
                          <Pause className="w-4 h-4 text-[#FF4D2D] fill-[#FF4D2D]" />
                        ) : (
                          <Play className="w-4 h-4 text-[#F4F3EF] fill-[#F4F3EF] ml-0.5" />
                        )}
                      </div>
                    </button>

                    <div
                      onClick={() =>
                        active ? onTogglePlayPause() : onPlayTrack(track, results)
                      }
                      className="min-w-0 flex-1 cursor-pointer"
                    >
                      <h3
                        className={`text-sm font-medium truncate ${
                          active ? 'text-[#FF4D2D]' : 'text-[#F4F3EF]'
                        }`}
                      >
                        {track.title}
                      </h3>
                      <div className="flex items-center gap-1.5 text-xs text-[#8E8D8A] truncate mt-0.5">
                        <span className="truncate">{track.artist}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px] shrink-0">
                          {track.source === 'audius'
                            ? 'Audius'
                            : track.source === 'studio'
                              ? 'Studio'
                              : 'Full Audio'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                      <span className="font-mono text-xs tabular-nums text-[#8E8D8A]">
                        {formatDuration(track.duration)}
                      </span>

                      {saved ? (
                        <span
                          title="Tersimpan di Offline Deck"
                          className="w-9 h-9 flex items-center justify-center text-[#FF4D2D]"
                        >
                          <Check className="w-4 h-4" />
                        </span>
                      ) : dl?.status === 'downloading' ? (
                        <span className="w-9 h-9 font-mono text-[10px] tabular-nums text-[#FF4D2D] flex items-center justify-center">
                          {dl.progress}%
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onDownloadTrack(track)}
                          aria-label={`Simpan offline ${track.title}`}
                          title="Simpan ke Offline Deck"
                          className="w-9 h-9 rounded-[4px] hover:bg-white/[0.06] text-[#8E8D8A] hover:text-[#F4F3EF] flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onOpenContextMenu(track)}
                        aria-label={`Opsi untuk ${track.title}`}
                        className="w-9 h-9 rounded-[4px] hover:bg-white/[0.06] text-[#8E8D8A] hover:text-[#F4F3EF] flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
