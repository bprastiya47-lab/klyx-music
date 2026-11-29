import React from 'react';
import {
  ArrowUpRight,
  AudioLines,
  Check,
  Compass,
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

const MOOD_MESH_GRADIENTS: Record<ExploreVisualStyle, string> = {
  charts:
    'radial-gradient(circle at 85% 15%, rgba(229,185,128,0.20) 0%, rgba(19,22,30,0.0) 58%), radial-gradient(circle at 12% 90%, rgba(148,163,184,0.10) 0%, transparent 55%)',
  electronic:
    'radial-gradient(circle at 82% 18%, rgba(99,179,237,0.18) 0%, rgba(19,22,30,0.0) 58%), radial-gradient(circle at 15% 88%, rgba(229,185,128,0.10) 0%, transparent 55%)',
  indie:
    'radial-gradient(circle at 86% 16%, rgba(196,181,253,0.17) 0%, rgba(19,22,30,0.0) 58%), radial-gradient(circle at 10% 85%, rgba(229,185,128,0.08) 0%, transparent 55%)',
  ambient:
    'radial-gradient(circle at 84% 18%, rgba(94,234,212,0.15) 0%, rgba(19,22,30,0.0) 58%), radial-gradient(circle at 15% 92%, rgba(148,163,184,0.12) 0%, transparent 55%)',
  acoustic:
    'radial-gradient(circle at 86% 16%, rgba(244,178,136,0.19) 0%, rgba(19,22,30,0.0) 58%), radial-gradient(circle at 12% 88%, rgba(229,185,128,0.09) 0%, transparent 55%)',
  focus:
    'radial-gradient(circle at 84% 18%, rgba(148,163,184,0.20) 0%, rgba(19,22,30,0.0) 58%), radial-gradient(circle at 18% 90%, rgba(229,185,128,0.11) 0%, transparent 55%)',
};

const MoodCornerIllustration: React.FC<{ style: ExploreVisualStyle }> = ({ style }) => {
  switch (style) {
    case 'charts':
      return (
        <svg viewBox="0 0 120 84" className="w-28 h-20" aria-hidden="true">
          <circle cx="92" cy="24" r="30" fill="none" stroke="#E5B980" strokeWidth="1" strokeOpacity="0.45" />
          <circle cx="92" cy="24" r="19" fill="none" stroke="#E5B980" strokeWidth="1" strokeOpacity="0.65" />
          <path d="M 18 66 Q 54 32, 92 24" fill="none" stroke="#E5B980" strokeWidth="1.4" />
          <circle cx="92" cy="24" r="3" fill="#F0CCA0" />
        </svg>
      );
    case 'electronic':
      return (
        <svg viewBox="0 0 120 84" className="w-28 h-20" aria-hidden="true">
          <path
            d="M 12 58 L 32 58 L 42 26 L 56 64 L 72 18 L 86 48 L 108 48"
            fill="none"
            stroke="#93C5FD"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line x1="12" y1="70" x2="108" y2="70" stroke="#94A3B8" strokeWidth="0.8" strokeDasharray="3 4" />
        </svg>
      );
    case 'indie':
      return (
        <svg viewBox="0 0 120 84" className="w-28 h-20" aria-hidden="true">
          <path d="M 14 64 C 34 16, 74 72, 108 20" fill="none" stroke="#C4B5FD" strokeWidth="1.4" />
          <path d="M 22 72 C 48 34, 82 54, 110 34" fill="none" stroke="#E5B980" strokeWidth="1" strokeOpacity="0.6" />
          <circle cx="76" cy="44" r="2.5" fill="#C4B5FD" />
        </svg>
      );
    case 'ambient':
      return (
        <svg viewBox="0 0 120 84" className="w-28 h-20" aria-hidden="true">
          <ellipse cx="76" cy="36" rx="34" ry="14" fill="none" stroke="#5EEAD4" strokeWidth="1.1" strokeOpacity="0.55" />
          <ellipse cx="76" cy="36" rx="22" ry="9" fill="none" stroke="#E5B980" strokeWidth="1" strokeOpacity="0.5" />
          <ellipse cx="76" cy="36" rx="10" ry="4" fill="none" stroke="#F1F5F9" strokeWidth="1" strokeOpacity="0.5" />
        </svg>
      );
    case 'acoustic':
      return (
        <svg viewBox="0 0 120 84" className="w-28 h-20" aria-hidden="true">
          <line x1="20" y1="22" x2="108" y2="22" stroke="#E5B980" strokeWidth="0.9" strokeOpacity="0.4" />
          <line x1="20" y1="36" x2="108" y2="36" stroke="#E5B980" strokeWidth="0.9" strokeOpacity="0.55" />
          <line x1="20" y1="50" x2="108" y2="50" stroke="#E5B980" strokeWidth="0.9" strokeOpacity="0.4" />
          <circle cx="82" cy="36" r="14" fill="none" stroke="#F0CCA0" strokeWidth="1.3" />
        </svg>
      );
    case 'focus':
      return (
        <svg viewBox="0 0 120 84" className="w-28 h-20" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <rect
              key={i}
              x={30 + i * 13}
              y={58 - [16, 28, 38, 22, 32, 18][i]}
              width="6"
              height={[16, 28, 38, 22, 32, 18][i]}
              rx="3"
              fill={i === 2 ? '#E5B980' : '#94A3B8'}
              fillOpacity={i === 2 ? '0.75' : '0.35'}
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
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-9">
      {/* Header + Search Input with Integrated TAKT Listen Recognizer Trigger */}
      <div className="space-y-5">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#E5B980]">
            Katalog Global · Mood, Tempo &amp; Spektrum
          </p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#F1F5F9]">
            Eksplorasi Musik
          </h1>
          <p className="mt-1.5 text-sm text-[#94A3B8] max-w-2xl">
            Cari lagu rilis resmi, remix, sesi akustik, hingga instrumental dari seluruh dunia — atau
            deteksi lagu yang sedang terdengar di sekitar Anda.
          </p>
        </div>

        {/* Search Input + Right-Side TAKT Listen (Audio & Hum Recognizer) Button */}
        <div className="flex items-center gap-2.5 max-w-2xl">
          <div className="relative flex-1">
            <Search className="w-5 h-5 text-[#94A3B8] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari judul lagu, artis, genre, BPM, remix, atau akustik..."
              aria-label="Cari katalog musik global berdurasi penuh"
              className="w-full h-13 pl-12 pr-24 rounded-2xl bg-[#13161E] border border-white/[0.08] focus:border-[#E5B980]/60 text-sm text-[#F1F5F9] placeholder-[#94A3B8]/70 focus:outline-none shadow-[0_12px_32px_rgba(0,0,0,0.34)] transition-colors"
            />

            {/* Right controls inside search bar: Clear + TAKT Listen Soundwave Button */}
            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {searchInput && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Hapus pencarian"
                  className="w-8 h-8 rounded-xl hover:bg-white/[0.08] text-[#94A3B8] hover:text-[#F1F5F9] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={onOpenListenModal}
                title="Deteksi lagu lewat mikrofon atau senandung lirik (TAKT Listen)"
                aria-label="Buka TAKT Listen — Pendeteksi Lagu"
                className="h-9 px-3 rounded-xl bg-[#E5B980]/14 hover:bg-[#E5B980] border border-[#E5B980]/35 text-[#E5B980] hover:text-[#0A0C10] inline-flex items-center gap-1.5 text-xs font-semibold transition-all cursor-pointer"
              >
                <AudioLines className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Deteksi</span>
              </button>
            </div>
          </div>
        </div>

        {/* 6 Globally Neutral Category Filter Chips */}
        <div
          role="group"
          aria-label="Filter kategori pencarian global"
          className="flex flex-wrap items-center gap-2"
        >
          {SEARCH_FILTER_OPTIONS.map((opt) => {
            const active = filterMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onFilterModeChange(opt.id)}
                className={`h-9 px-4 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-[#E5B980] text-[#0A0C10] shadow-[0_4px_16px_rgba(229,185,128,0.28)]'
                    : 'bg-[#13161E] border border-white/[0.06] text-[#94A3B8] hover:text-[#F1F5F9] hover:border-white/[0.15]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Empty Search State -> 6 Universal Neutral Exploration Cards with Gradient Mesh & Hover Lift */}
      {!debouncedQuery ? (
        <section aria-label="Kategori Eksplorasi Universal" className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.16em] text-[#94A3B8]">
              <Compass className="w-4 h-4 text-[#E5B980]" />
              <span>Spektrum Suasana &amp; Tempo Global</span>
            </div>
            <button
              type="button"
              onClick={onOpenListenModal}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E5B980] hover:underline cursor-pointer"
            >
              <AudioLines className="w-3.5 h-3.5" />
              <span>Sedang mendengar lagu? Deteksi sekarang</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {EXPLORE_MOODS.map((mood) => (
              <button
                key={mood.id}
                type="button"
                onClick={() => onQuickExploreMood(mood.query, mood.mode)}
                style={{ backgroundImage: MOOD_MESH_GRADIENTS[mood.visualStyle] }}
                className="group relative text-left rounded-2xl p-5 sm:p-6 bg-[#13161E] border border-white/[0.06] hover:border-[#E5B980]/45 hover:-translate-y-1 hover:shadow-[0_18px_42px_rgba(229,185,128,0.11)] transition-all duration-300 overflow-hidden cursor-pointer flex flex-col justify-between min-h-[154px]"
              >
                {/* Distinct Fine-Line Geometric Illustration in Top-Right Corner */}
                <div className="absolute right-1 top-1 opacity-45 group-hover:opacity-85 group-hover:scale-105 transition-all duration-500 pointer-events-none">
                  <MoodCornerIllustration style={mood.visualStyle} />
                </div>

                {/* Top Meta: Index Code + BPM Spectrum */}
                <div className="relative z-10 flex items-center justify-between gap-3">
                  <span className="font-mono text-[11px] tracking-[0.16em] text-[#E5B980] font-semibold">
                    {mood.indexCode} · {mood.bpmRange}
                  </span>
                  <span className="w-8 h-8 rounded-full bg-white/[0.04] border border-white/[0.06] group-hover:border-[#E5B980]/40 group-hover:bg-[#E5B980]/15 flex items-center justify-center transition-colors">
                    <ArrowUpRight className="w-4 h-4 text-[#94A3B8] group-hover:text-[#E5B980] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                  </span>
                </div>

                {/* Card Copy */}
                <div className="relative z-10 mt-6">
                  <h2 className="font-display text-lg sm:text-xl font-bold text-[#F1F5F9] group-hover:text-[#E5B980] transition-colors">
                    {mood.label}
                  </h2>
                  <p className="mt-1.5 text-xs text-[#94A3B8] leading-relaxed line-clamp-2 max-w-[90%]">
                    {mood.subtitle}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      ) : (
        /* Search Results Section */
        <section aria-label="Hasil Pencarian" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-[#94A3B8]">
              {isLoading ? (
                <span className="inline-flex items-center gap-2 text-[#F1F5F9]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#E5B980]" />
                  <span>Mencari audio penuh untuk &ldquo;{debouncedQuery}&rdquo;...</span>
                </span>
              ) : (
                <span>
                  Menampilkan{' '}
                  <strong className="text-[#F1F5F9] font-semibold">{results.length}</strong> lagu
                  penuh untuk &ldquo;<span className="text-[#E5B980]">{debouncedQuery}</span>&rdquo;
                </span>
              )}
            </div>

            {!isLoading && results.length > 0 && (
              <span className="font-mono text-[11px] text-[#94A3B8]">
                {fromCache ? 'CACHE 30M · 0 KB' : 'FULL STREAM · KATALOG GLOBAL'}
              </span>
            )}
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="h-28 rounded-2xl bg-[#13161E] border border-white/[0.06] animate-pulse"
                />
              ))}
            </div>
          ) : results.length === 0 ? (
            <div className="rounded-3xl bg-[#13161E] border border-white/[0.06] p-10 text-center space-y-2">
              <p className="font-display text-lg font-bold text-[#F1F5F9]">
                Belum ditemukan trek yang cocok
              </p>
              <p className="text-xs text-[#94A3B8] max-w-md mx-auto">
                Coba ganti filter ke <strong className="text-[#E5B980]">Semua</strong>, ubah kata
                kunci, atau gunakan <strong className="text-[#E5B980]">TAKT Listen</strong> untuk
                mencocokkan audio maupun lirik.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {results.map((track) => {
                const active = currentTrack?.id === track.id;
                const saved = offlineIds.has(track.id);
                const dl = downloads[track.id];

                return (
                  <article
                    key={track.id}
                    className={`group rounded-2xl p-3.5 bg-[#13161E] border transition-all duration-200 flex flex-col justify-between gap-3 ${
                      active
                        ? 'border-[#E5B980]/55 shadow-[0_12px_32px_rgba(229,185,128,0.12)]'
                        : 'border-white/[0.06] hover:border-[#E5B980]/30 hover:-translate-y-0.5 hover:bg-[#171B26]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          active ? onTogglePlayPause() : onPlayTrack(track, results)
                        }
                        className="relative w-16 h-16 rounded-xl overflow-hidden shrink-0 bg-[#0A0C10] cursor-pointer"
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
                          <span className="w-9 h-9 rounded-full bg-[#E5B980] text-[#0A0C10] flex items-center justify-center shadow-lg">
                            {active && isPlaying ? (
                              <Pause className="w-4 h-4 fill-[#0A0C10]" />
                            ) : (
                              <Play className="w-4 h-4 fill-[#0A0C10] ml-0.5" />
                            )}
                          </span>
                        </div>
                      </button>

                      <div className="min-w-0 flex-1">
                        <h3
                          onClick={() =>
                            active ? onTogglePlayPause() : onPlayTrack(track, results)
                          }
                          className={`text-sm font-semibold line-clamp-1 cursor-pointer ${
                            active ? 'text-[#E5B980]' : 'text-[#F1F5F9]'
                          }`}
                        >
                          {track.title}
                        </h3>
                        <p className="text-xs text-[#94A3B8] truncate mt-0.5">{track.artist}</p>
                        <div className="mt-1.5 flex items-center gap-2 font-mono text-[10px] text-[#94A3B8]">
                          <span className="tabular-nums text-[#F1F5F9]/80">
                            {formatDuration(track.duration)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">
                            {track.source === 'audius'
                              ? 'Audius Full'
                              : track.source === 'studio'
                                ? 'TAKT Studio'
                                : 'Full Stream'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.05]">
                      {saved ? (
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-[#E5B980]">
                          <Check className="w-3.5 h-3.5" />
                          <span>OFFLINE DECK</span>
                        </span>
                      ) : dl?.status === 'downloading' ? (
                        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] tabular-nums text-[#F1F5F9]">
                          <Loader2 className="w-3 h-3 animate-spin text-[#E5B980]" />
                          <span>Mengunduh {dl.progress}%</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onDownloadTrack(track)}
                          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#94A3B8] hover:text-[#E5B980] transition-colors cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Simpan Offline</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onOpenContextMenu(track)}
                        aria-label={`Opsi untuk ${track.title}`}
                        className="w-7 h-7 rounded-full hover:bg-white/[0.08] text-[#94A3B8] hover:text-[#F1F5F9] flex items-center justify-center transition-colors cursor-pointer"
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
