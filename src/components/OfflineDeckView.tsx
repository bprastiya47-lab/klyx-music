import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudUpload,
  Database,
  Download,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  Sparkles,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { offlineMetaToTrack, updateOfflineTrackMetadata } from '../db/offlineStore';
import {
  fetchDriveLockerStreamUrl,
  listDriveLockerFiles,
  uploadAudioToDriveLocker,
  type CloudLockerFile,
} from '../services/cloudSync';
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
  onRetryDownloadTrack?: (track: Track) => void;
  onRefreshOffline?: () => void;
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
  onRetryDownloadTrack,
  onRefreshOffline,
  cacheClearedMsg,
}) => {
  const [deviceEstimate, setDeviceEstimate] = useState<{ usage: number; quota: number } | null>(
    null
  );
  const [storagePersisted, setStoragePersisted] = useState<boolean | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  // Tag Editor & Cover Art Replacer state
  const [editingMeta, setEditingMeta] = useState<OfflineTrackMeta | null>(null);
  const [tagTitle, setTagTitle] = useState('');
  const [tagArtist, setTagArtist] = useState('');
  const [tagAlbum, setTagAlbum] = useState('');
  const [tagLyrics, setTagLyrics] = useState('');
  const [tagCoverUrl, setTagCoverUrl] = useState<string | null>(null);

  // TAKT Cloud Locker (5TB Google Drive) state
  const [lockerFiles, setLockerFiles] = useState<CloudLockerFile[]>([]);
  const [lockerLoading, setLockerLoading] = useState(false);
  const [lockerMsg, setLockerMsg] = useState<string | null>(null);

  const openTagEditor = (meta: OfflineTrackMeta) => {
    setEditingMeta(meta);
    setTagTitle(meta.title);
    setTagArtist(meta.artist);
    setTagAlbum(meta.album || '');
    setTagLyrics(meta.plainLyrics || '');
    setTagCoverUrl(meta.artworkUrl);
  };

  const handleSaveTagEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMeta) return;
    await updateOfflineTrackMetadata(editingMeta.id, {
      title: sanitizeMetadataText(tagTitle, 120) || editingMeta.title,
      artist: sanitizeMetadataText(tagArtist, 100) || editingMeta.artist,
      album: sanitizeMetadataText(tagAlbum, 100),
      plainLyrics: sanitizeMetadataText(tagLyrics, 4000),
      artworkUrl: tagCoverUrl,
    });
    setEditingMeta(null);
    setImportFeedback('Tag metadata & sampul berhasil diperbarui.');
    onRefreshOffline?.();
  };

  const handleCoverReplaceUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      if (res.startsWith('data:image/')) setTagCoverUrl(res);
    };
    reader.readAsDataURL(file);
  };

  const handleLoadCloudLocker = async () => {
    setLockerLoading(true);
    setLockerMsg(null);
    const res = await listDriveLockerFiles();
    setLockerLoading(false);
    if (!res.ok) {
      setLockerMsg(res.message || 'Belum terhubung ke Google Drive.');
      return;
    }
    setLockerFiles(res.files);
    if (res.files.length === 0) {
      setLockerMsg('Folder TAKT_Locker di Google Drive masih kosong. Unggah lagu pribadimu!');
    }
  };

  const handleUploadToLocker = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLockerLoading(true);
    setLockerMsg('Memeriksa keamanan file & mengunggah ke Google Drive...');
    const res = await uploadAudioToDriveLocker(file);
    setLockerLoading(false);
    setLockerMsg(res.message);
    if (res.ok && res.uploaded) {
      setLockerFiles((prev) => [res.uploaded!, ...prev]);
    }
  };

  const handlePlayLockerFile = async (f: CloudLockerFile) => {
    setLockerMsg(`Menyiapkan stream "${f.title}" dari Google Drive...`);
    const url = await fetchDriveLockerStreamUrl(f.id);
    if (!url) {
      setLockerMsg('Gagal memutar lagu dari Google Drive. Pastikan masih masuk Google.');
      return;
    }
    setLockerMsg(null);
    onPlayTrack({
      id: `locker-${f.id}`,
      title: f.title,
      artist: f.artist,
      genre: 'Cloud Locker',
      duration: 210,
      artworkUrl: null,
      streamUrl: url,
      source: 'local',
    });
  };

  const handleImportLocalAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const head = new Uint8Array(await file.slice(0, 512).arrayBuffer());
      const scan = scanAudioFileMagicBytes(head);
      if (!scan.safe) {
        setImportFeedback(scan.reason || 'Format berkas audio tidak didukung atau rusak.');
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
      setImportFeedback(`Audio terverifikasi (${scan.format?.toUpperCase()}) · Memutar "${cleanTitle}"`);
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
    <div className="space-y-6 pb-36 md:pb-24">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[var(--takt-accent)]">
            INDEXEDDB VAULT · 0 KB STREAM
          </p>
          <h1 className="font-display text-[26px] md:text-[32px] font-bold tracking-[-0.025em] text-[#FFFFFF] leading-tight mt-0.5">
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
      <section className="rounded-[26px] bg-[#141414] border border-white/[0.07] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[var(--takt-accent-soft)] border border-[var(--takt-accent)]/25 flex items-center justify-center text-[var(--takt-accent)]">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display text-[17px] font-semibold text-[#FFFFFF]">
                {offlineTracks.length} Lagu Tersimpan
              </p>
              <p className="font-mono text-[11.5px] text-[#A1A1AA]">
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
                className="h-10 px-4 rounded-full bg-[var(--takt-accent)] text-[#090909] font-semibold text-[12.5px] inline-flex items-center gap-1.5  cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Putar Semua</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSaveStarterPack}
              disabled={isSavingStarter}
              className="h-10 px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.09] text-[12.5px] font-medium text-[#FFFFFF] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {isSavingStarter ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--takt-accent)]" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
              )}
              <span>Paket Studio 0 KB</span>
            </button>
            <label className="h-10 px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-[#FFFFFF]/30 text-[12.5px] font-medium text-[#FFFFFF] inline-flex items-center gap-1.5 cursor-pointer">
              <HardDrive className="w-3.5 h-3.5" />
              <span>Impor Audio Lokal</span>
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
          <p className="font-mono text-[11px] text-[#FFFFFF]">{importFeedback}</p>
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
          <div className="rounded-2xl bg-[#090909]/60 border border-white/[0.05] px-3 py-2.5">
            <p className="text-[10.5px] text-[#A1A1AA]">API Katalog</p>
            <p className="font-mono text-[13px] font-semibold text-[#FFFFFF] mt-0.5">
              {formatBytes(dataStats.apiBytes)}
            </p>
          </div>
          <div className="rounded-2xl bg-[#090909]/60 border border-white/[0.05] px-3 py-2.5">
            <p className="text-[10.5px] text-[#A1A1AA]">Sampul</p>
            <p className="font-mono text-[13px] font-semibold text-[#FFFFFF] mt-0.5">
              {formatBytes(dataStats.artworkBytes)}
            </p>
          </div>
          <div className="rounded-2xl bg-[#090909]/60 border border-white/[0.05] px-3 py-2.5">
            <p className="text-[10.5px] text-[#A1A1AA]">Streaming</p>
            <p className="font-mono text-[13px] font-semibold text-[#FFFFFF] mt-0.5">
              {formatBytes(dataStats.streamBytes)}
            </p>
          </div>
          <div className="rounded-2xl bg-[#090909]/60 border border-white/[0.05] px-3 py-2.5">
            <p className="text-[10.5px] text-[#A1A1AA]">Unduhan Offline</p>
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
            luring bila ReFourX tidak dibuka selama ±7 hari. Pasang ReFourX ke Layar Utama (Bagikan →
            Tambah ke Layar Utama) dan buka berkala agar penyimpanan tetap terjaga
            {storagePersisted === true ? ' (penyimpanan persisten aktif).' : '.'}
          </div>
        )}
      </section>

      {/* Active & Queued Downloads (K9) */}
      {activeDownloads.length > 0 && (
        <section className="rounded-[24px] bg-[#141414] border border-[var(--takt-accent)]/25 p-4 space-y-3">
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
                  className="rounded-2xl bg-[#090909]/70 border border-white/[0.06] px-3.5 py-2.5 flex items-center gap-3"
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
        <div className="rounded-[24px] bg-[#141414] border border-white/[0.06] p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-[var(--takt-accent-soft)] text-[var(--takt-accent)] mx-auto flex items-center justify-center">
            <Download className="w-5 h-5" />
          </div>
          <p className="font-display text-[18px] font-semibold text-[#FFFFFF]">
            Belum ada lagu di Offline Deck
          </p>
          <p className="text-[12.5px] text-[#A1A1AA] max-w-sm mx-auto">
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
                    : 'bg-[#141414] border-white/[0.06] hover:border-white/[0.14]'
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
                      isActive ? 'text-[var(--takt-accent)]' : 'text-[#FFFFFF]'
                    }`}
                  >
                    {meta.title}
                  </p>
                  <p className="text-[12px] text-[#A1A1AA] truncate mt-0.5">
                    {meta.artist}
                    <span className="mx-1.5 text-white/25">·</span>
                    <span className="font-mono text-[11px]">{formatDuration(meta.duration)}</span>
                    <span className="mx-1.5 text-white/25">·</span>
                    {meta.cacheMode === 'metadata-only' || (meta.byteSize === 0 && meta.source !== 'studio') ? (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/25 text-[10px] font-semibold text-amber-200">
                        Siap Putar Cepat (Cached Metadata &amp; Lirik)
                      </span>
                    ) : (
                      <span className="font-mono text-[11px] text-[var(--takt-accent)]">
                        {formatBytes(meta.byteSize)}
                      </span>
                    )}
                    {(meta.syncedLyricsRaw || meta.plainLyrics) && (
                      <>
                        <span className="mx-1.5 text-white/25">·</span>
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-white/[0.08] text-[10px] font-mono text-white/80">
                          {meta.syncedLyricsRaw ? 'Lirik .LRC' : 'Lirik Offline'}
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                  {(meta.cacheMode === 'metadata-only' ||
                    (meta.byteSize === 0 && meta.source !== 'studio')) &&
                    onRetryDownloadTrack && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          onRetryDownloadTrack(track);
                        }}
                        disabled={
                          downloads[meta.id]?.status === 'downloading' ||
                          downloads[meta.id]?.status === 'queued'
                        }
                        title="Coba Unduh Audio Ulang"
                        className="h-8 px-2.5 rounded-full bg-[#B8F21D]/15 hover:bg-[#B8F21D]/25 border border-[#B8F21D]/35 text-[#B8F21D] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {downloads[meta.id]?.status === 'downloading' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        <span className="hidden sm:inline">
                          {downloads[meta.id]?.status === 'downloading'
                            ? `Menyiapkan ${downloads[meta.id]?.progress ?? 0}%`
                            : 'Coba Unduh Audio Ulang'}
                        </span>
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => openTagEditor(meta)}
                    aria-label="Edit tag dan sampul"
                    title="Edit Tag & Sampul"
                    className="w-10 h-10 rounded-full text-white/50 hover:text-[#FFFFFF] hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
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

      {/* TAKT Cloud Locker (5TB Personal Google Drive Audio Storage) */}
      <section className="rounded-3xl bg-[#141414] border border-white/[0.08] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-5 h-5 text-[#FFFFFF]" />
            <div>
              <h3 className="font-display text-base font-bold text-[#FFFFFF]">
                ReFourX Cloud Locker (Google Drive Pribadi)
              </h3>
              <p className="text-xs text-white/55">
                Simpan MP3, FLAC, WAV, atau M4A di folder TAKT_Locker milikmu &amp; putar di perangkat mana pun
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleLoadCloudLocker()}
              disabled={lockerLoading}
              className="h-9 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-[#FFFFFF] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#FFFFFF] ${lockerLoading ? 'animate-spin' : ''}`} />
              <span>Muat Locker</span>
            </button>
            <label className="h-9 px-3.5 rounded-full bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#090909] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
              <CloudUpload className="w-3.5 h-3.5" />
              <span>Unggah Audio</span>
              <input
                type="file"
                accept=".mp3,.flac,.wav,.m4a,.ogg,.opus,audio/*"
                onChange={(e) => void handleUploadToLocker(e)}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {lockerMsg && <p className="text-xs text-[#FFFFFF]">{lockerMsg}</p>}

        {lockerFiles.length > 0 && (
          <div className="space-y-2">
            {lockerFiles.map((f) => (
              <div
                key={f.id}
                className="rounded-2xl bg-[#090909] border border-white/[0.06] px-3.5 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#FFFFFF] truncate">{f.title}</p>
                  <p className="text-[11px] text-white/50 truncate">
                    {f.artist} · {formatBytes(f.sizeBytes)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handlePlayLockerFile(f)}
                  className="h-8 px-3.5 rounded-full bg-[#FFFFFF] text-[#090909] text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Putar</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Tag Editor & Cover Art Replacer Modal */}
      {editingMeta && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Tag dan Sampul Lagu"
          onClick={() => setEditingMeta(null)}
          className="fixed inset-0 z-[85] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => void handleSaveTagEditor(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[#141414] border border-white/10 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#FFFFFF]">
                Edit Tag &amp; Sampul Lagu
              </h3>
              <button
                type="button"
                onClick={() => setEditingMeta(null)}
                className="w-8 h-8 rounded-full bg-white/[0.08] text-white/75 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl overflow-hidden bg-black/40 border border-white/10 shrink-0">
                {tagCoverUrl ? (
                  <img src={tagCoverUrl} alt="Sampul" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-white/30">
                    <ImageIcon className="w-6 h-6" />
                  </div>
                )}
              </div>
              <label className="h-9 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-[#FFFFFF] inline-flex items-center gap-1.5 cursor-pointer">
                <ImageIcon className="w-3.5 h-3.5 text-[#FFFFFF]" />
                <span>Ganti Sampul</span>
                <input type="file" accept="image/*" onChange={handleCoverReplaceUpload} className="hidden" />
              </label>
            </div>

            <div className="space-y-2.5">
              <input
                type="text"
                value={tagTitle}
                onChange={(e) => setTagTitle(e.target.value)}
                placeholder="Judul Lagu"
                className="w-full h-10 px-3.5 rounded-xl bg-[#090909] border border-white/10 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
              />
              <input
                type="text"
                value={tagArtist}
                onChange={(e) => setTagArtist(e.target.value)}
                placeholder="Nama Artis"
                className="w-full h-10 px-3.5 rounded-xl bg-[#090909] border border-white/10 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
              />
              <input
                type="text"
                value={tagAlbum}
                onChange={(e) => setTagAlbum(e.target.value)}
                placeholder="Nama Album"
                className="w-full h-10 px-3.5 rounded-xl bg-[#090909] border border-white/10 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
              />
              <textarea
                rows={3}
                value={tagLyrics}
                onChange={(e) => setTagLyrics(e.target.value)}
                placeholder="Lirik lagu (opsional)..."
                className="w-full rounded-xl bg-[#090909] border border-white/10 p-3 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
              />
            </div>

            <button
              type="submit"
              className="w-full h-10 rounded-full bg-[#FFFFFF] text-[#090909] text-xs font-bold cursor-pointer"
            >
              Simpan Perubahan
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
