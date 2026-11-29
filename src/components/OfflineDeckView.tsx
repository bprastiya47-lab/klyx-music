import React from 'react';
import {
  Compass,
  Download,
  HardDrive,
  Mic2,
  MoreHorizontal,
  Pause,
  Play,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { offlineMetaToTrack } from '../db/offlineStore';
import type { OfflineTrackMeta, Track } from '../types/music';
import { formatBytes, formatDuration } from '../utils/dataTracker';
import { TrackArtwork } from './TrackArtwork';

interface OfflineDeckViewProps {
  offlineTracks: OfflineTrackMeta[];
  extraDataSaver: boolean;
  isOnline: boolean;
  currentTrack: Track | null;
  isPlaying: boolean;
  onPlayTrack: (track: Track, list: Track[]) => void;
  onTogglePlayPause: () => void;
  onOpenContextMenu: (track: Track) => void;
  onDeleteOffline: (id: string) => void;
  onClearAllOffline: () => void;
  onGoExplore: () => void;
  onSaveStarterPack: () => void;
  isSavingStarter: boolean;
}

export const OfflineDeckView: React.FC<OfflineDeckViewProps> = ({
  offlineTracks,
  extraDataSaver,
  isOnline,
  currentTrack,
  isPlaying,
  onPlayTrack,
  onTogglePlayPause,
  onOpenContextMenu,
  onDeleteOffline,
  onClearAllOffline,
  onGoExplore,
  onSaveStarterPack,
  isSavingStarter,
}) => {
  const totalBytes = offlineTracks.reduce((acc, t) => acc + t.byteSize, 0);
  const trackList = offlineTracks.map(offlineMetaToTrack);

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-8 pt-7 sm:pt-10 pb-8 space-y-8">
      {/* Studio Offline Deck Header */}
      <header className="pb-6 border-b border-white/[0.07] flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div className="space-y-2">
          <p className="font-mono text-[11px] text-[#FF4D2D]">
            {isOnline
              ? 'IndexedDB Local Vault · Prioritas 0 KB Kuota'
              : 'Mode Offline Aktif · Memutar Memori Perangkat'}
          </p>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-[#F4F3EF] leading-[1.05]">
            Offline Deck
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#8E8D8A]">
            <span className="font-mono tabular-nums text-[#F4F3EF]">
              {offlineTracks.length} trek tersimpan
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Memori terpakai: <strong className="text-[#F4F3EF]">{formatBytes(totalBytes)}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>Audio, Lirik &amp; Sampul Lokal</span>
          </div>
        </div>

        {offlineTracks.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onPlayTrack(trackList[0], trackList)}
              className="min-h-[44px] px-5 rounded-[4px] bg-[#FF4D2D] hover:bg-[#FF6245] text-[#0D0D0F] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Putar Semua</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const shuffled = [...trackList].sort(() => Math.random() - 0.5);
                onPlayTrack(shuffled[0], shuffled);
              }}
              className="min-h-[44px] px-4 rounded-[4px] bg-[#141417] hover:bg-[#1A1A1E] border border-white/[0.08] text-[#F4F3EF] text-xs font-medium inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Shuffle className="w-4 h-4 text-[#8E8D8A]" />
              <span>Acak</span>
            </button>
            <button
              type="button"
              onClick={onClearAllOffline}
              className="min-h-[44px] px-4 rounded-[4px] border border-white/[0.07] hover:border-red-500/40 hover:text-red-400 text-[#8E8D8A] text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Bersihkan</span>
            </button>
          </div>
        )}
      </header>

      {offlineTracks.length === 0 ? (
        <div className="rounded-[4px] bg-[#141417] border border-white/[0.07] p-8 sm:p-12 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-[4px] bg-[#09090B] border border-white/[0.08] flex items-center justify-center text-[#FF4D2D]">
            <HardDrive className="w-5 h-5" />
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F3EF]">
            Belum Ada Rekaman di Offline Deck
          </h2>
          <p className="text-xs sm:text-sm text-[#8E8D8A] max-w-md mx-auto leading-relaxed">
            Simpan lagu atau playlist favorit ke IndexedDB. Trek yang tersimpan diputar langsung
            dari penyimpanan lokal dengan <strong className="text-[#F4F3EF]">0 KB kuota</strong>.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onGoExplore}
              className="min-h-[44px] px-5 rounded-[4px] bg-[#FF4D2D] hover:bg-[#FF6245] text-[#0D0D0F] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Compass className="w-4 h-4" />
              <span>Jelajahi Katalog</span>
            </button>
            <button
              type="button"
              onClick={onSaveStarterPack}
              disabled={isSavingStarter}
              className="min-h-[44px] px-5 rounded-[4px] border border-white/[0.1] hover:border-white/[0.24] text-[#F4F3EF] text-xs font-medium inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-[#FF4D2D]" />
              <span>
                {isSavingStarter
                  ? 'Menyimpan 3 Trek Studio...'
                  : 'Simpan 3 Trek Studio Bawaan (0 KB)'}
              </span>
            </button>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-white/[0.07] border-b border-white/[0.07]">
          {offlineTracks.map((meta, idx) => {
            const track = trackList[idx];
            const isCurrent = currentTrack?.id === meta.id;
            const isTrackPlaying = isCurrent && isPlaying;
            const hasLyrics = Boolean(meta.syncedLyricsRaw || meta.plainLyrics);

            return (
              <article
                key={meta.id}
                className={`group py-3 px-2 -mx-2 rounded-[4px] flex items-center gap-3 sm:gap-4 transition-colors ${
                  isCurrent ? 'bg-[#141417]' : 'hover:bg-[#141417]/60'
                }`}
              >
                <span
                  className={`hidden sm:inline-block font-mono text-xs tabular-nums w-6 text-right shrink-0 ${
                    isCurrent ? 'text-[#FF4D2D]' : 'text-[#5E5D5A]'
                  }`}
                >
                  {String(idx + 1).padStart(2, '0')}
                </span>

                <button
                  type="button"
                  onClick={() =>
                    isCurrent ? onTogglePlayPause() : onPlayTrack(track, trackList)
                  }
                  className="relative w-12 h-12 rounded-[3px] overflow-hidden border border-white/[0.08] shrink-0 cursor-pointer"
                >
                  <TrackArtwork
                    track={track}
                    extraDataSaver={extraDataSaver}
                    isOfflineSaved
                    isActive={isCurrent}
                    className="w-full h-full rounded-none"
                  />
                  <div
                    className={`absolute inset-0 bg-black/55 flex items-center justify-center transition-opacity ${
                      isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    {isTrackPlaying ? (
                      <Pause className="w-4 h-4 text-[#FF4D2D] fill-[#FF4D2D]" />
                    ) : (
                      <Play className="w-4 h-4 text-[#F4F3EF] fill-[#F4F3EF] ml-0.5" />
                    )}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    isCurrent ? onTogglePlayPause() : onPlayTrack(track, trackList)
                  }
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <p
                    className={`text-sm font-medium truncate ${
                      isCurrent ? 'text-[#FF4D2D]' : 'text-[#F4F3EF]'
                    }`}
                  >
                    {meta.title}
                  </p>
                  <div className="flex items-center gap-1.5 text-xs text-[#8E8D8A] truncate mt-0.5">
                    <span className="truncate">{meta.artist}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[11px] tabular-nums shrink-0">
                      {formatBytes(meta.byteSize)}
                    </span>
                    {hasLyrics && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#F4F3EF]/75 shrink-0">
                          <Mic2 className="w-3 h-3 text-[#FF4D2D]" />
                          Lirik
                        </span>
                      </>
                    )}
                  </div>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-xs tabular-nums text-[#8E8D8A]">
                    {formatDuration(meta.duration)}
                  </span>

                  <button
                    type="button"
                    onClick={() => onOpenContextMenu(track)}
                    aria-label={`Opsi ${meta.title}`}
                    className="w-9 h-9 rounded-[4px] hover:bg-white/[0.06] flex items-center justify-center text-[#8E8D8A] hover:text-[#F4F3EF] cursor-pointer"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteOffline(meta.id)}
                    aria-label={`Hapus ${meta.title} dari offline`}
                    className="w-9 h-9 rounded-[4px] hover:bg-red-500/10 flex items-center justify-center text-[#8E8D8A] hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
