import React from 'react';
import {
  Check,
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
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-8 space-y-6">
      {/* Lounge Offline Vault Hero */}
      <div className="rounded-3xl bg-[#13161E] border border-white/[0.06] p-5 sm:p-7 flex flex-col lg:flex-row lg:items-end justify-between gap-5 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute -top-24 -right-16 w-72 h-72 rounded-full blur-[90px] opacity-20 pointer-events-none"
          style={{
            background: 'radial-gradient(circle, rgba(229,185,128,0.85), transparent 70%)',
          }}
        />

        <div className="relative space-y-1.5">
          <p className="font-mono text-[10px] tracking-[0.18em] text-[#E5B980] font-semibold">
            {isOnline
              ? 'INDEXEDDB LOCAL VAULT · PRIORITAS 0 KB KUOTA'
              : 'MODE PESAWAT / OFFLINE DECK AKTIF'}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#F1F5F9]">
            Offline Deck
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[#94A3B8]">
            <span className="font-mono tabular-nums text-[#F1F5F9] font-semibold">
              {offlineTracks.length} lagu siap putar
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Penyimpanan: <strong className="text-[#F1F5F9]">{formatBytes(totalBytes)}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-[#E5B980] font-medium">Audio + Lirik + Cover Lokal</span>
          </div>
        </div>

        {offlineTracks.length > 0 && (
          <div className="relative flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onPlayTrack(trackList[0], trackList)}
              className="min-h-[44px] px-5 rounded-full bg-[#E5B980] hover:bg-[#F0CCA0] text-[#0A0C10] text-xs font-bold inline-flex items-center gap-2 shadow-lg cursor-pointer"
            >
              <Play className="w-4 h-4 fill-[#0A0C10]" />
              <span>Putar Semua Offline</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const shuffled = [...trackList].sort(() => Math.random() - 0.5);
                onPlayTrack(shuffled[0], shuffled);
              }}
              className="min-h-[44px] px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.06] text-[#F1F5F9] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Shuffle className="w-4 h-4 text-[#E5B980]" />
              <span>Acak</span>
            </button>
            <button
              type="button"
              onClick={onClearAllOffline}
              className="min-h-[44px] px-4 rounded-full bg-white/[0.04] hover:bg-red-500/15 hover:text-red-400 text-[#94A3B8] text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Bersihkan</span>
            </button>
          </div>
        )}
      </div>

      {offlineTracks.length === 0 ? (
        <div className="rounded-3xl bg-[#13161E] border border-white/[0.06] p-8 sm:p-12 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#E5B980]/12 border border-[#E5B980]/30 flex items-center justify-center text-[#E5B980]">
            <HardDrive className="w-6 h-6" />
          </div>
          <h2 className="font-display text-xl font-bold text-[#F1F5F9]">
            Belum Ada Lagu Tersimpan Offline
          </h2>
          <p className="text-sm text-[#94A3B8] max-w-md mx-auto leading-relaxed">
            Simpan rilis resmi, remix, sesi akustik, atau playlist favorit Anda ke IndexedDB. Lagu
            yang tersimpan selalu diputar dari memori perangkat dengan{' '}
            <strong className="text-[#F1F5F9]">0 KB kuota</strong>.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onGoExplore}
              className="min-h-[44px] px-5 rounded-full bg-[#E5B980] hover:bg-[#F0CCA0] text-[#0A0C10] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Compass className="w-4 h-4" />
              <span>Jelajahi Katalog</span>
            </button>
            <button
              type="button"
              onClick={onSaveStarterPack}
              disabled={isSavingStarter}
              className="min-h-[44px] px-5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.06] text-[#F1F5F9] text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#E5B980]" />
              <span>
                {isSavingStarter
                  ? 'Menyimpan 3 Trek Studio...'
                  : 'Simpan 3 Trek Lo-Fi Studio (0 KB Internet)'}
              </span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {offlineTracks.map((meta, idx) => {
            const track = trackList[idx];
            const isCurrent = currentTrack?.id === meta.id;
            const isTrackPlaying = isCurrent && isPlaying;
            const hasLyrics = Boolean(meta.syncedLyricsRaw || meta.plainLyrics);

            return (
              <article
                key={meta.id}
                className={`group rounded-2xl p-3 flex items-center gap-3.5 border transition-all ${
                  isCurrent
                    ? 'bg-[#E5B980]/12 border-[#E5B980]/45'
                    : 'bg-[#13161E] hover:bg-[#191D28] border-white/[0.06]'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    isCurrent ? onTogglePlayPause() : onPlayTrack(track, trackList)
                  }
                  className="relative w-16 h-16 rounded-xl overflow-hidden shrink-0 cursor-pointer"
                >
                  <TrackArtwork
                    track={track}
                    extraDataSaver={extraDataSaver}
                    isOfflineSaved
                    isActive={isCurrent}
                    className="w-full h-full rounded-xl"
                  />
                  <div
                    className={`absolute inset-0 bg-[#0A0C10]/55 flex items-center justify-center transition-opacity ${
                      isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    {isTrackPlaying ? (
                      <Pause className="w-6 h-6 text-[#E5B980] fill-[#E5B980]" />
                    ) : (
                      <Play className="w-6 h-6 text-[#E5B980] fill-[#E5B980] ml-0.5" />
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
                    className={`text-sm font-semibold truncate ${
                      isCurrent ? 'text-[#E5B980]' : 'text-[#F1F5F9]'
                    }`}
                  >
                    {meta.title}
                  </p>
                  <p className="text-xs text-[#94A3B8] truncate mt-0.5">{meta.artist}</p>
                  <div className="mt-1.5 flex items-center gap-2 font-mono text-[10px] tabular-nums text-[#94A3B8]">
                    <span className="inline-flex items-center gap-0.5 text-[#E5B980] font-semibold">
                      <Check className="w-3 h-3" />
                      OFFLINE
                    </span>
                    <span>·</span>
                    <span>{formatBytes(meta.byteSize)}</span>
                    <span>·</span>
                    <span>{formatDuration(meta.duration)}</span>
                    {hasLyrics && <Mic2 className="w-3 h-3 text-[#E5B980]" />}
                  </div>
                </button>

                <div className="flex flex-col gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenContextMenu(track)}
                    aria-label={`Opsi ${meta.title}`}
                    className="w-8 h-8 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteOffline(meta.id)}
                    aria-label={`Hapus ${meta.title} dari offline`}
                    className="w-8 h-8 rounded-full hover:bg-red-500/15 flex items-center justify-center text-[#94A3B8] hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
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
