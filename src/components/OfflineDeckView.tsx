import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  HardDrive,
  Loader2,
  MoreHorizontal,
  Pause,
  Play,
  Sparkles,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { offlineMetaToTrack } from '../db/offlineStore';
import { cleanTrackTitleAndArtist } from '../services/metadataEnricher';
import { sanitizeMetadataText, scanAudioFileMagicBytes } from '../services/security/mediaFileGuard';
import type { DataUsageStats, DownloadState, OfflineTrackMeta, Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
import { formatBytes, formatDuration } from '../utils/dataTracker';
import { TrackArtwork } from './TrackArtwork';

interface OfflineDeckViewProps {
  offlineTracks: OfflineTrackMeta[];
  isOnline: boolean;
  extraDataSaver: boolean;
  dataStats: DataUsageStats;
  offlineLimitMb?: number;
  currentTrack: Track | null;
  isPlaying: boolean;
  isSavingStarter: boolean;
  downloads?: Record<string, DownloadState>;
  downloadTracks?: Record<string, Track>;
  onCancelDownload?: (trackId: string) => void;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onTogglePlayPause: () => void;
  onDeleteOfflineTrack: (id: string) => void;
  onClearAllOffline: () => void;
  onSaveStarterPack: () => void;
  onClearApiCache: () => void;
  onOpenContextMenu: (track: Track) => void;
  cacheClearedMsg: string | null;
}

export const OfflineDeckView: React.FC<OfflineDeckViewProps> = ({
  offlineTracks,
  isOnline,
  extraDataSaver,
  dataStats,
  offlineLimitMb = 512,
  currentTrack,
  isPlaying,
  isSavingStarter,
  downloads = {},
  downloadTracks = {},
  onCancelDownload,
  onPlayTrack,
  onTogglePlayPause,
  onDeleteOfflineTrack,
  onClearAllOffline,
  onSaveStarterPack,
  onClearApiCache,
  onOpenContextMenu,
  cacheClearedMsg,
}) => {
  const [deviceEstimate, setDeviceEstimate] = useState<{ usage: number; quota: number } | null>(
    null
  );
  const [storagePersisted, setStoragePersisted] = useState<boolean | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  const handleImportLocalAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const head = new Uint8Array(await file.slice(0, 512).arrayBuffer());
      const scan = scanAudioFileMagicBytes(head);
      if (!scan.safe) {
        setImportFeedback(scan.reason || 'Berkas ditolak oleh penjaga anti-malware S16.');
        return;
      }
      const rawName = sanitizeMetadataText(file.name.replace(/\.[^.]+$/, ''), 120);
      const { cleanTitle, cleanArtist } = cleanTrackTitleAndArtist(rawName, 'Audio Lokal');
      const localTrack: Track = {
        id: `local-${Date.now()}`,
        title: cleanTitle,
        artist: cleanArtist,
        genre: `Lokal (${scan.format?.toUpperCase() || 'AUDIO'})`,
        duration: 210,
        artworkUrl: null,
        streamUrl: URL.createObjectURL(file),
        source: 'local',
      };
      setImportFeedback(`Lolos verifikasi S16 (${scan.format?.toUpperCase()}) · Memutar "${cleanTitle}"`);
      onPlayTrack(localTrack, [localTrack]);
    } catch {
      setImportFeedback('Gagal membaca berkas audio lokal.');
    }
  };
  const isIOSDevice =
    typeof navigator !== 'undefined' &&
    (/iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' &&
        typeof navigator.maxTouchPoints === 'number' &&
        navigator.maxTouchPoints > 1));

  useEffect(() => {
    let active = true;
    if (typeof navigator !== 'undefined' && navigator.storage) {
      if (typeof navigator.storage.persist === 'function') {
        navigator.storage
          .persist()
          .then((granted) => {
            if (active) setStoragePersisted(granted);
          })
          .catch(() => {});
      }
      if (typeof navigator.storage.estimate === 'function') {
        navigator.storage
          .estimate()
          .then((est) => {
            if (!active) return;
            if (typeof est.usage === 'number' && typeof est.quota === 'number' && est.quota > 0) {
              setDeviceEstimate({ usage: est.usage, quota: est.quota });
            }
          })
          .catch(() => {});
      }
    }
    return () => {
      active = false;
    };
  }, [offlineTracks.length]);

  const totalBytes = offlineTracks.reduce((acc, t) => acc + (t.byteSize || 0), 0);
  const limitBytes = Math.max(64, offlineLimitMb) * 1024 * 1024;
  const usagePercent = Math.min(100, Math.round((totalBytes / limitBytes) * 100));
  const playableList = offlineTracks.map(offlineMetaToTrack);
  const activeDownloads = Object.values(downloads).filter(
    (d) => d.status === 'downloading' || d.status === 'queued'
  );

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[var(--takt-accent)]">
            INDEXEDDB VAULT · 0 KB STREAM
          </p>
          <h1 className="font-display text-[26px] md:text-[32px] font-bold tracking-[-0.025em] text-[#F5F7F5] leading-tight mt-0.5">
            Offline Deck
          </h1>
        </div>

        <span
          className={`h-8 px-3.5 rounded-full text-[11.5px] font-mono inline-flex items-center gap-1.5 border ${
            isOnline
              ? 'bg-[var(--takt-accent-soft)] border-[var(--takt-accent)]/30 text-[var(--takt-accent)]'
              : 'bg-amber-500/15 border-amber-400/30 text-amber-200'
          }`}
        >
          {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
          <span>{isOnline ? 'ONLINE SIAP' : 'MODE OFFLINE'}</span>
        </span>
      </div>

      {/* Storage & Quota Card */}
      <section className="rounded-[26px] bg-[#141B16] border border-white/[0.07] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[var(--takt-accent-soft)] border border-[var(--takt-accent)]/25 flex items-center justify-center text-[var(--takt-accent)]">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display text-[17px] font-semibold text-[#F5F7F5]">
                {offlineTracks.length} Lagu Tersimpan
              </p>
              <p className="font-mono text-[11.5px] text-[#9EA89F]">
                {formatBytes(totalBytes)} / {offlineLimitMb} MB ({usagePercent}%)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {playableList.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onPlayTrack(playableList[0], playableList);
                }}
                className="h-10 px-4 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] font-semibold text-[12.5px] inline-flex items-center gap-1.5 takt-lime-glow cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Putar Semua</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSaveStarterPack}
              disabled={isSavingStarter}
              className="h-10 px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.09] text-[12.5px] font-medium text-[#F5F7F5] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {isSavingStarter ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--takt-accent)]" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
              )}
              <span>Paket Studio 0 KB</span>
            </button>
            <label className="h-10 px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-[#B8E04A]/30 text-[12.5px] font-medium text-[#B8E04A] inline-flex items-center gap-1.5 cursor-pointer">
              <HardDrive className="w-3.5 h-3.5" />
              <span>Impor Audio Lokal (S16)</span>
              <input
                type="file"
                accept="audio/*,.flac,.mp3,.wav,.ogg,.m4a,.opus"
                onChange={handleImportLocalAudio}
                className="hidden"
              />
            </label>
          </div>
        </div>
        {importFeedback && (
          <p className="font-mono text-[11px] text-[#B8E04A]">{importFeedback}</p>
        )}

        {/* Lime Storage Bar */}
        <div className="space-y-1.5">
          <div className="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--takt-accent)] transition-all duration-300"
              style={{ width: `${Math.max(usagePercent, offlineTracks.length > 0 ? 3 : 0)}%` }}
            />
          </div>
          {deviceEstimate && (
            <p className="font-mono text-[10.5px] text-white/50">
              Penyimpanan perangkat: {formatBytes(deviceEstimate.usage)} terpakai dari{' '}
              {formatBytes(deviceEstimate.quota)} tersedia
            </p>
          )}
        </div>

        {/* Compact Data Breakdown */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
          <div className="rounded-2xl bg-[#0B0F0C]/60 border border-white/[0.05] px-3 py-2.5">
            <p className="text-[10.5px] text-[#9EA89F]">API Katalog</p>
            <p className="font-mono text-[13px] font-semibold text-[#F5F7F5] mt-0.5">
              {formatBytes(dataStats.apiBytes)}
            </p>
          </div>
          <div className="rounded-2xl bg-[#0B0F0C]/60 border border-white/[0.05] px-3 py-2.5">
            <p className="text-[10.5px] text-[#9EA89F]">Sampul</p>
            <p className="font-mono text-[13px] font-semibold text-[#F5F7F5] mt-0.5">
              {formatBytes(dataStats.artworkBytes)}
            </p>
          </div>
          <div className="rounded-2xl bg-[#0B0F0C]/60 border border-white/[0.05] px-3 py-2.5">
            <p className="text-[10.5px] text-[#9EA89F]">Streaming</p>
            <p className="font-mono text-[13px] font-semibold text-[#F5F7F5] mt-0.5">
              {formatBytes(dataStats.streamBytes)}
            </p>
          </div>
          <div className="rounded-2xl bg-[#0B0F0C]/60 border border-white/[0.05] px-3 py-2.5">
            <p className="text-[10.5px] text-[#9EA89F]">Unduhan Offline</p>
            <p className="font-mono text-[13px] font-semibold text-[var(--takt-accent)] mt-0.5">
              {formatBytes(dataStats.offlineDownloadBytes)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={onClearApiCache}
            className="h-8 px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.09] text-[11.5px] text-white/75 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Database className="w-3.5 h-3.5" />
            <span>Bersihkan Cache API</span>
          </button>

          {offlineTracks.length > 0 && (
            <button
              type="button"
              onClick={onClearAllOffline}
              className="h-8 px-3 rounded-full bg-red-500/10 hover:bg-red-500/20 border border-red-400/20 text-[11.5px] text-red-300 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus Semua Offline</span>
            </button>
          )}
        </div>

        {cacheClearedMsg && (
          <p className="text-[12px] text-[var(--takt-accent)] flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{cacheClearedMsg}</span>
          </p>
        )}

        {isIOSDevice && (
          <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 px-3.5 py-2.5 text-[11.5px] text-amber-100/90 leading-relaxed">
            <strong>Catatan iPhone/iPad:</strong> Sistem iOS dapat membersihkan data unduhan
            luring bila TAKT tidak dibuka selama ±7 hari. Pasang TAKT ke Layar Utama (Bagikan →
            Tambah ke Layar Utama) dan buka berkala agar penyimpanan tetap terjaga
            {storagePersisted === true ? ' (penyimpanan persisten aktif).' : '.'}
          </div>
        )}
      </section>

      {/* Active & Queued Downloads (K9) */}
      {activeDownloads.length > 0 && (
        <section className="rounded-[24px] bg-[#141B16] border border-[var(--takt-accent)]/25 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-semibold text-[var(--takt-accent)] inline-flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Antrean Unduhan ({activeDownloads.length})</span>
            </p>
          </div>
          <div className="space-y-2">
            {activeDownloads.map((dl) => {
              const dlTrack = downloadTracks[dl.trackId];
              return (
                <div
                  key={dl.trackId}
                  className="rounded-2xl bg-[#0B0F0C]/70 border border-white/[0.06] px-3.5 py-2.5 flex items-center gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[12.5px]">
                      <span className="font-medium text-white truncate">
                        {dlTrack?.title || 'Mengunduh trek...'}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--takt-accent)] shrink-0">
                        {dl.status === 'queued' ? 'Antre' : `${dl.progress}%`}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--takt-accent)] transition-all duration-200"
                        style={{ width: `${dl.status === 'queued' ? 4 : Math.max(5, dl.progress)}%` }}
                      />
                    </div>
                  </div>
                  {onCancelDownload && (
                    <button
                      type="button"
                      onClick={() => onCancelDownload(dl.trackId)}
                      aria-label="Batalkan unduhan"
                      className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-red-500/20 text-white/70 hover:text-red-300 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Saved Tracks List */}
      {offlineTracks.length === 0 ? (
        <div className="rounded-[24px] bg-[#141B16] border border-white/[0.06] p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-[var(--takt-accent-soft)] text-[var(--takt-accent)] mx-auto flex items-center justify-center">
            <Download className="w-5 h-5" />
          </div>
          <p className="font-display text-[18px] font-semibold text-[#F5F7F5]">
            Belum ada lagu di Offline Deck
          </p>
          <p className="text-[12.5px] text-[#9EA89F] max-w-sm mx-auto">
            Tekan ikon unduh pada lagu mana pun atau simpan Paket Studio 0 KB untuk pemutaran tanpa internet.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {offlineTracks.map((meta) => {
            const track = offlineMetaToTrack(meta);
            const isActive = currentTrack?.id === meta.id;

            return (
              <div
                key={meta.id}
                onClick={() => {
                  triggerHaptic(6);
                  if (isActive) onTogglePlayPause();
                  else onPlayTrack(track, playableList);
                }}
                className={`rounded-[20px] px-3 py-2.5 border flex items-center gap-3 transition-all cursor-pointer ${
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
                  {isActive && (
                    <div className="absolute inset-0 rounded-2xl bg-black/50 flex items-center justify-center">
                      {isPlaying ? (
                        <Pause className="w-4 h-4 text-[var(--takt-accent)] fill-current" />
                      ) : (
                        <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                      )}
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p
                    className={`text-[14px] font-semibold truncate ${
                      isActive ? 'text-[var(--takt-accent)]' : 'text-[#F5F7F5]'
                    }`}
                  >
                    {meta.title}
                  </p>
                  <p className="text-[12px] text-[#9EA89F] truncate mt-0.5">
                    {meta.artist}
                    <span className="mx-1.5 text-white/25">·</span>
                    <span className="font-mono text-[11px]">{formatDuration(meta.duration)}</span>
                    <span className="mx-1.5 text-white/25">·</span>
                    <span className="font-mono text-[11px] text-[var(--takt-accent)]">
                      {formatBytes(meta.byteSize)}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => onDeleteOfflineTrack(meta.id)}
                    aria-label="Hapus dari offline"
                    className="w-10 h-10 rounded-full text-white/45 hover:text-red-300 hover:bg-red-500/10 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenContextMenu(track)}
                    aria-label="Opsi lagu"
                    className="w-10 h-10 rounded-full text-white/50 hover:text-white hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
