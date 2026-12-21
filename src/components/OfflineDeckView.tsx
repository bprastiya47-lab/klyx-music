import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudUpload,
  Database,
  Download,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  ListPlus,
  Loader2,
  MoreHorizontal,
  Pause,
  Pencil,
  Pin,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  deleteOfflineTrack,
  getOfflineBlob,
  offlineMetaToTrack,
  toggleOfflineTrackPinned,
  updateOfflineTrackMetadata,
} from '../db/offlineStore';
import {
  DYNAMIC_CACHE_LIMIT_BYTES,
  DYNAMIC_CACHE_LIMIT_MB,
  loadSmartOfflineSettings,
  pruneOfflineCacheLru,
  saveSmartOfflineSettings,
  verifyOfflineTrackIntegrity,
  type DynamicCacheLimitPreset,
} from '../services/offlineCache';
import {
  fetchDriveLockerStreamUrl,
  listDriveLockerFiles,
  uploadAudioToDriveLocker,
  type CloudLockerFile,
} from '../services/cloudSync';
import {
  applyAllLocalMetadataOverrides,
  createHybridTrackFromLocalFile,
  groupLocalTracksByFolder,
  loadSavedHybridLocalIndex,
  saveHybridLocalIndex,
  saveLocalTrackMetadataOverride,
  type HybridTrackItem,
} from '../services/hybridLibrary';
import { getDetailedStorageEstimate } from '../services/storagePersistence';
import { sanitizeMetadataText } from '../services/security/mediaFileGuard';
import type { DataUsageStats, DownloadState, OfflineTrackMeta, Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
import { formatBytes, formatDuration } from '../utils/dataTracker';
import { TrackArtwork } from './TrackArtwork';
import { VirtualTrackList } from './VirtualTrackList';

interface OfflineDeckViewProps {
  offlineTracks: OfflineTrackMeta[];
  isOnline: boolean;
  extraDataSaver: boolean;
  dataStats: DataUsageStats;
  offlineLimitMb?: number;
  onChangeOfflineLimitMb?: (mb: number) => void;
  currentTrack: Track | null;
  isPlaying: boolean;
  isSavingStarter: boolean;
  downloads?: Record<string, DownloadState>;
  downloadTracks?: Record<string, Track>;
  downloadsPaused?: boolean;
  onTogglePauseDownloads?: () => void;
  onCancelAllDownloads?: () => void;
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
  onAddToQueue?: (track: Track) => void;
  cacheClearedMsg: string | null;
}

export const OfflineDeckView: React.FC<OfflineDeckViewProps> = ({
  offlineTracks,
  isOnline,
  extraDataSaver,
  dataStats,
  offlineLimitMb = 512,
  onChangeOfflineLimitMb,
  currentTrack,
  isPlaying,
  isSavingStarter,
  downloads = {},
  downloadTracks = {},
  downloadsPaused = false,
  onTogglePauseDownloads,
  onCancelAllDownloads,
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
  onAddToQueue,
  cacheClearedMsg,
}) => {
  const [deviceEstimate, setDeviceEstimate] = useState<{ usage: number; quota: number } | null>(
    null
  );
  const [storagePersisted, setStoragePersisted] = useState<boolean | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [smartOffline, setSmartOffline] = useState(() => loadSmartOfflineSettings());
  const [smartActionNotice, setSmartActionNotice] = useState<string | null>(null);
  const [checkingIntegrity, setCheckingIntegrity] = useState(false);
  const [hybridLocalTracks, setHybridLocalTracks] = useState<HybridTrackItem[]>(() =>
    loadSavedHybridLocalIndex()
  );
  const [selectedFolderPath, setSelectedFolderPath] = useState<string | null>(null);
  const [editingLocalTrack, setEditingLocalTrack] = useState<HybridTrackItem | null>(null);

  // Tag Editor & Cover Art Replacer state
  const [editingMeta, setEditingMeta] = useState<OfflineTrackMeta | null>(null);
  const [tagTitle, setTagTitle] = useState('');
  const [tagArtist, setTagArtist] = useState('');
  const [tagAlbum, setTagAlbum] = useState('');
  const [tagGenre, setTagGenre] = useState('');
  const [tagLyrics, setTagLyrics] = useState('');
  const [tagCoverUrl, setTagCoverUrl] = useState<string | null>(null);

  // TAKT Cloud Locker (5TB Google Drive) state
  const [lockerFiles, setLockerFiles] = useState<CloudLockerFile[]>([]);
  const [lockerLoading, setLockerLoading] = useState(false);
  const [lockerMsg, setLockerMsg] = useState<string | null>(null);

  const openTagEditor = (meta: OfflineTrackMeta) => {
    setEditingLocalTrack(null);
    setEditingMeta(meta);
    setTagTitle(meta.title);
    setTagArtist(meta.artist);
    setTagAlbum(meta.album || '');
    setTagGenre(meta.genre || '');
    setTagLyrics(meta.plainLyrics || '');
    setTagCoverUrl(meta.artworkUrl);
  };

  const openLocalTagEditor = (item: HybridTrackItem) => {
    setEditingMeta(null);
    setEditingLocalTrack(item);
    setTagTitle(item.title);
    setTagArtist(item.artist);
    setTagAlbum(item.album || '');
    setTagGenre(item.genre || '');
    setTagLyrics('');
    setTagCoverUrl(item.artworkUrl);
  };

  const handleSaveTagEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingLocalTrack) {
      saveLocalTrackMetadataOverride(editingLocalTrack.id, {
        title: tagTitle,
        artist: tagArtist,
        album: tagAlbum,
        genre: tagGenre,
      });
      setHybridLocalTracks((prev) => {
        const updated = applyAllLocalMetadataOverrides(prev);
        saveHybridLocalIndex(updated);
        return updated;
      });
      setEditingLocalTrack(null);
      setImportFeedback('Tag metadata lokal berhasil diperbarui.');
      return;
    }
    if (!editingMeta) return;
    await updateOfflineTrackMetadata(editingMeta.id, {
      title: sanitizeMetadataText(tagTitle, 120) || editingMeta.title,
      artist: sanitizeMetadataText(tagArtist, 100) || editingMeta.artist,
      album: sanitizeMetadataText(tagAlbum, 100),
      genre: sanitizeMetadataText(tagGenre, 60) || editingMeta.genre,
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
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (fileList.length === 0) return;

    const imported: HybridTrackItem[] = [];
    let skipped = 0;
    for (const file of fileList) {
      const res = await createHybridTrackFromLocalFile(
        file as File & { webkitRelativePath?: string }
      );
      if (res.ok) imported.push(res.track);
      else skipped += 1;
    }

    if (imported.length === 0) {
      setImportFeedback('Format berkas audio lokal tidak didukung atau rusak.');
      return;
    }

    setHybridLocalTracks((prev) => {
      const byId = new Map<string, HybridTrackItem>();
      for (const item of [...imported, ...prev]) {
        if (!byId.has(item.id)) byId.set(item.id, item);
      }
      const merged = Array.from(byId.values());
      saveHybridLocalIndex(merged);
      return merged;
    });

    if (imported.length === 1) {
      setImportFeedback(`Audio lokal terverifikasi · Memutar "${imported[0].title}"`);
      onPlayTrack(imported[0], imported);
    } else {
      setImportFeedback(
        `${imported.length} lagu lokal dimuat ke Browser Folder${skipped > 0 ? ` (${skipped} dilewati)` : ''}.`
      );
    }
  };
  const isIOSDevice =
    typeof navigator !== 'undefined' &&
    (/iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' &&
        typeof navigator.maxTouchPoints === 'number' &&
        navigator.maxTouchPoints > 1));

  const refreshStorageEstimate = async (requestPersist = false) => {
    const details = await getDetailedStorageEstimate(requestPersist);
    if (details.supported) {
      setStoragePersisted(details.persisted);
      if (details.quotaBytes > 0) {
        setDeviceEstimate({ usage: details.usageBytes, quota: details.quotaBytes });
      }
    }
  };

  useEffect(() => {
    let active = true;
    void getDetailedStorageEstimate(true).then((details) => {
      if (!active || !details.supported) return;
      setStoragePersisted(details.persisted);
      if (details.quotaBytes > 0) {
        setDeviceEstimate({ usage: details.usageBytes, quota: details.quotaBytes });
      }
    });
    return () => {
      active = false;
    };
  }, [offlineTracks.length]);

  const totalBytes = offlineTracks.reduce((acc, t) => acc + (t.byteSize || 0), 0);
  const isUnlimitedQuota = offlineLimitMb <= 0;
  const limitBytes = isUnlimitedQuota ? 0 : Math.max(64, offlineLimitMb) * 1024 * 1024;
  const usagePercent = isUnlimitedQuota
    ? offlineTracks.length > 0
      ? 16
      : 0
    : Math.min(100, Math.round((totalBytes / limitBytes) * 100));
  const playableList = offlineTracks.map(offlineMetaToTrack);
  const activeDownloads = Object.values(downloads).filter(
    (d) => d.status === 'downloading' || d.status === 'queued'
  );

  const handleSelectCachePreset = (preset: DynamicCacheLimitPreset) => {
    triggerHaptic(5);
    const next = saveSmartOfflineSettings({ cacheLimitPreset: preset });
    setSmartOffline(next);
    onChangeOfflineLimitMb?.(DYNAMIC_CACHE_LIMIT_MB[preset]);
    setSmartActionNotice(
      preset === 'unlimited'
        ? 'Batas cache dinamis diatur ke Tak Terbatas.'
        : `Batas cache dinamis diatur ke ${preset.toUpperCase()}.`
    );
  };

  const handleRunLruCleanup = async () => {
    triggerHaptic(8);
    const maxBytes = DYNAMIC_CACHE_LIMIT_BYTES[smartOffline.cacheLimitPreset];
    const plan = await pruneOfflineCacheLru({
      tracks: offlineTracks,
      maxBytes,
      maxAgeDays: smartOffline.lruMaxAgeDays,
      deleteTrack: deleteOfflineTrack,
    });
    if (plan.evictedIds.length > 0) {
      onRefreshOffline?.();
      setSmartActionNotice(
        `LRU membersihkan ${plan.evictedIds.length} lagu tidak dipin (${formatBytes(plan.freedBytes)} dibebaskan).`
      );
    } else {
      setSmartActionNotice('Semua lagu tersimpan masih aktif atau dipin — tidak ada yang dibersihkan.');
    }
  };

  const handleVerifyIntegrity = async () => {
    if (checkingIntegrity) return;
    triggerHaptic(8);
    setCheckingIntegrity(true);
    try {
      let okCount = 0;
      let corruptCount = 0;
      for (const meta of offlineTracks) {
        const blobRecord = await getOfflineBlob(meta.id);
        const check = await verifyOfflineTrackIntegrity(meta, blobRecord?.audioBlob);
        if (check.ok) okCount += 1;
        else corruptCount += 1;
      }
      setSmartActionNotice(
        corruptCount === 0
          ? `Cek integritas selesai: ${okCount} lagu sehat dan siap putar offline.`
          : `Cek integritas: ${okCount} sehat, ${corruptCount} berkas terdeteksi korup — coba unduh ulang.`
      );
    } finally {
      setCheckingIntegrity(false);
    }
  };

  return (
    <div className="w-full min-w-0 space-y-6 pb-44 md:pb-24">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#C4F135]">
            INDEXEDDB VAULT · 0 KB STREAM
          </p>
          <h1 className="font-display text-[26px] md:text-[32px] font-bold tracking-[-0.025em] text-[#F4F7F4] leading-tight mt-0.5">
            Offline Deck Pro
          </h1>
        </div>

        <span
          className={`h-8 px-3.5 rounded-full text-[11px] font-mono inline-flex items-center gap-1.5 border ${
            isOnline
              ? 'bg-[#C4F135]/10 border-[#C4F135]/35 text-[#C4F135]'
              : 'bg-[#F59E0B]/12 border-[#F59E0B]/35 text-[#F59E0B]'
          }`}
        >
          {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
          <span>{isOnline ? 'ONLINE SIAP' : 'MODE OFFLINE'}</span>
        </span>
      </div>

      {/* Storage & Quota Card — Dark Editorial Industrial */}
      <section className="rounded-2xl bg-[#121713] border border-white/[0.08] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#0F1410] border border-[#C4F135]/30 flex items-center justify-center text-[#C4F135]">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display text-[17px] font-semibold text-[#F4F7F4]">
                {offlineTracks.length} Lagu Tersimpan
              </p>
              <p className="font-mono tabular-nums text-[11.5px] text-[#8E9690]">
                {formatBytes(totalBytes)} /{' '}
                {isUnlimitedQuota ? 'Tak Terbatas' : `${offlineLimitMb} MB (${usagePercent}%)`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {playableList.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onPlayTrack(playableList[0], playableList);
                }}
                className="min-h-[40px] py-2 px-4 rounded-full whitespace-nowrap shrink-0 bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] font-bold text-[12.5px] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Putar Semua</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSaveStarterPack}
              disabled={isSavingStarter}
              className="min-h-[40px] py-2 px-3.5 rounded-full whitespace-nowrap shrink-0 bg-[#0F1410] hover:bg-[#171D19] border border-white/[0.08] text-[12.5px] font-medium text-[#F4F7F4] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer transition-colors"
            >
              {isSavingStarter ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C4F135]" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-[#C4F135]" />
              )}
              <span>Paket Studio 0 KB</span>
            </button>
            <label className="min-h-[40px] py-2 px-3.5 rounded-full whitespace-nowrap shrink-0 bg-[#0F1410] hover:bg-[#171D19] border border-white/[0.08] text-[12.5px] font-medium text-[#F4F7F4] inline-flex items-center gap-1.5 cursor-pointer transition-colors">
              <HardDrive className="w-3.5 h-3.5 text-[#C4F135]" />
              <span>Impor Audio</span>
              <input
                type="file"
                multiple
                accept="audio/*,.flac,.mp3,.wav,.ogg,.m4a,.opus"
                onChange={(e) => void handleImportLocalAudio(e)}
                className="hidden"
              />
            </label>
            <label className="min-h-[40px] py-2 px-3.5 rounded-full whitespace-nowrap shrink-0 bg-[#0F1410] hover:bg-[#171D19] border border-white/[0.08] text-[12.5px] font-medium text-[#F4F7F4] inline-flex items-center gap-1.5 cursor-pointer transition-colors">
              <FolderOpen className="w-3.5 h-3.5 text-[#C4F135]" />
              <span>Buka Folder Lokal</span>
              <input
                type="file"
                multiple
                webkitdirectory=""
                accept="audio/*,.flac,.mp3,.wav,.ogg,.m4a,.opus"
                onChange={(e) => void handleImportLocalAudio(e)}
                className="hidden"
              />
            </label>
          </div>
        </div>
        {importFeedback && (
          <p className="font-mono text-[11px] text-[#C4F135]">{importFeedback}</p>
        )}

        {/* Electric Lime Storage Bar */}
        <div className="space-y-1.5">
          <div className="h-2 w-full rounded-full bg-[#0B0F0C] border border-white/[0.06] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#C4F135] transition-all duration-300"
              style={{ width: `${Math.max(usagePercent, offlineTracks.length > 0 ? 3 : 0)}%` }}
            />
          </div>
          {deviceEstimate && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <p className="font-mono tabular-nums text-[10.5px] text-[#8E9690]">
                Penyimpanan perangkat: {formatBytes(deviceEstimate.usage)} terpakai dari{' '}
                {formatBytes(deviceEstimate.quota)} tersedia
              </p>
              <div className="flex items-center gap-2">
                <span
                  className={`font-mono text-[10px] px-2 py-0.5 rounded-md border ${
                    storagePersisted
                      ? 'border-[#C4F135]/35 bg-[#C4F135]/10 text-[#C4F135]'
                      : 'border-[#F59E0B]/35 bg-[#F59E0B]/10 text-[#F59E0B]'
                  }`}
                >
                  {storagePersisted ? 'Persisten Aktif' : 'Belum Persisten'}
                </span>
                {storagePersisted === false && (
                  <button
                    type="button"
                    onClick={() => void refreshStorageEstimate(true)}
                    className="font-mono text-[10px] underline text-[#8E9690] hover:text-[#F4F7F4] cursor-pointer"
                  >
                    Lindungi Cache
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Compact Data Breakdown */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
          <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.08] px-3 py-2.5">
            <p className="text-[10.5px] text-[#8E9690]">API Katalog</p>
            <p className="font-mono tabular-nums text-[13px] font-semibold text-[#F4F7F4] mt-0.5">
              {formatBytes(dataStats.apiBytes)}
            </p>
          </div>
          <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.08] px-3 py-2.5">
            <p className="text-[10.5px] text-[#8E9690]">Sampul</p>
            <p className="font-mono tabular-nums text-[13px] font-semibold text-[#F4F7F4] mt-0.5">
              {formatBytes(dataStats.artworkBytes)}
            </p>
          </div>
          <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.08] px-3 py-2.5">
            <p className="text-[10.5px] text-[#8E9690]">Streaming</p>
            <p className="font-mono tabular-nums text-[13px] font-semibold text-[#F4F7F4] mt-0.5">
              {formatBytes(dataStats.streamBytes)}
            </p>
          </div>
          <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.08] px-3 py-2.5">
            <p className="text-[10.5px] text-[#8E9690]">Unduhan Offline</p>
            <p className="font-mono tabular-nums text-[13px] font-semibold text-[#C4F135] mt-0.5">
              {formatBytes(dataStats.offlineDownloadBytes)}
            </p>
          </div>
        </div>

        {/* Sprint 5B: Manajemen Offline Pintar */}
        <div className="rounded-2xl bg-[#0B0F0C]/70 border border-white/[0.06] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--takt-accent)]">
              Offline Pintar · LRU {smartOffline.lruMaxAgeDays} Hari
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['1gb', '1 GB'],
                  ['2gb', '2 GB'],
                  ['5gb', '5 GB'],
                  ['unlimited', 'Tak Terbatas'],
                ] as const
              ).map(([preset, label]) => {
                const active = smartOffline.cacheLimitPreset === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleSelectCachePreset(preset)}
                    className={`h-7 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                      active
                        ? 'bg-[var(--takt-accent)] text-[#0B0F0C]'
                        : 'bg-white/[0.06] text-white/75 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setSmartOffline(
                  saveSmartOfflineSettings({
                    autoOfflineSwitch: !smartOffline.autoOfflineSwitch,
                  })
                )
              }
              className={`h-8 px-3 rounded-full border text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                smartOffline.autoOfflineSwitch
                  ? 'bg-[var(--takt-accent-soft)] border-[var(--takt-accent)]/35 text-[var(--takt-accent)]'
                  : 'bg-white/[0.04] border-white/[0.08] text-white/65'
              }`}
            >
              <WifiOff className="w-3.5 h-3.5" />
              <span>
                Auto Online/Offline: {smartOffline.autoOfflineSwitch ? 'Aktif' : 'Mati'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setSmartOffline(
                  saveSmartOfflineSettings({
                    wifiOnlyDownloads: !smartOffline.wifiOnlyDownloads,
                  })
                )
              }
              className={`h-8 px-3 rounded-full border text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                smartOffline.wifiOnlyDownloads
                  ? 'bg-[var(--takt-accent-soft)] border-[var(--takt-accent)]/35 text-[var(--takt-accent)]'
                  : 'bg-white/[0.04] border-white/[0.08] text-white/65'
              }`}
            >
              <Wifi className="w-3.5 h-3.5" />
              <span>
                Hanya Wi-Fi: {smartOffline.wifiOnlyDownloads ? 'Aktif' : 'Bebas'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleRunLruCleanup()}
              disabled={offlineTracks.length === 0}
              className="h-8 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[11.5px] text-white/85 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Sparkles className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
              <span>Bersihkan LRU (&gt;60 hr)</span>
            </button>

            <button
              type="button"
              onClick={() => void handleVerifyIntegrity()}
              disabled={checkingIntegrity || offlineTracks.length === 0}
              className="h-8 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[11.5px] text-white/85 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              {checkingIntegrity ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--takt-accent)]" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
              )}
              <span>{checkingIntegrity ? 'Memeriksa...' : 'Cek Integritas'}</span>
            </button>
          </div>

          {smartActionNotice && (
            <p className="text-[11.5px] text-[var(--takt-accent)]">{smartActionNotice}</p>
          )}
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
        <section className="rounded-[24px] bg-[#121713] border border-[var(--takt-accent)]/25 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12px] font-semibold text-[var(--takt-accent)] inline-flex items-center gap-2">
              <Loader2 className={`w-3.5 h-3.5 ${downloadsPaused ? '' : 'animate-spin'}`} />
              <span>
                Antrean Unduhan ({activeDownloads.length} · Maks 2 Paralel
                {downloadsPaused ? ' · Dijeda' : ''})
              </span>
            </p>
            <div className="flex items-center gap-1.5">
              {onTogglePauseDownloads && (
                <button
                  type="button"
                  onClick={onTogglePauseDownloads}
                  className="h-7 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-[11px] font-semibold text-white cursor-pointer"
                >
                  {downloadsPaused ? 'Lanjutkan' : 'Jeda Antrean'}
                </button>
              )}
              {onCancelAllDownloads && (
                <button
                  type="button"
                  onClick={onCancelAllDownloads}
                  className="h-7 px-3 rounded-full bg-red-500/15 hover:bg-red-500/25 text-[11px] font-semibold text-red-200 cursor-pointer"
                >
                  Batalkan Semua
                </button>
              )}
            </div>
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
        <div className="rounded-[24px] bg-[#121713] border border-white/[0.06] p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-[var(--takt-accent-soft)] text-[var(--takt-accent)] mx-auto flex items-center justify-center">
            <Download className="w-5 h-5" />
          </div>
          <p className="font-display text-[18px] font-semibold text-[#FFFFFF]">
            Belum ada lagu di Offline Deck
          </p>
          <p className="text-[12.5px] text-[#8E9690] max-w-sm mx-auto">
            Tekan ikon unduh pada lagu mana pun atau simpan Paket Studio 0 KB untuk pemutaran tanpa internet.
          </p>
        </div>
      ) : (
        <VirtualTrackList
          items={offlineTracks}
          itemHeight={74}
          gap={8}
          ariaLabel="Daftar lagu tersimpan offline"
          getKey={(meta) => meta.id}
          renderItem={(meta) => {
            const track = offlineMetaToTrack(meta);
            const isActive = currentTrack?.id === meta.id;

            return (
              <div
                onClick={() => {
                  triggerHaptic(6);
                  if (isActive) onTogglePlayPause();
                  else onPlayTrack(track, playableList);
                }}
                className={`h-full rounded-[20px] px-3 py-2.5 border flex items-center gap-3 transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[var(--takt-accent-soft)] border-[var(--takt-accent)]/35'
                    : 'bg-[#121713] border-white/[0.06] hover:border-white/[0.14]'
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
                  <p className="text-[12px] text-[#8E9690] truncate mt-0.5">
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
                        className="h-8 px-2.5 rounded-full bg-[#C4F135]/15 hover:bg-[#C4F135]/25 border border-[#C4F135]/35 text-[#C4F135] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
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
                    onClick={() => {
                      triggerHaptic(5);
                      void toggleOfflineTrackPinned(meta.id).then(() => onRefreshOffline?.());
                    }}
                    aria-label={meta.pinned ? 'Lepas pin lagu offline' : 'Pin lagu agar tidak dibersihkan LRU'}
                    title={meta.pinned ? 'Dipin (terlindungi dari LRU 60 hari)' : 'Pin agar tidak dibersihkan LRU'}
                    className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer ${
                      meta.pinned
                        ? 'text-[var(--takt-accent)] bg-[var(--takt-accent-soft)]'
                        : 'text-white/45 hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    <Pin className="w-4 h-4" />
                  </button>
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
          }}
        />
      )}

      {/* Hybrid Local Library & Folder Browser */}
      {hybridLocalTracks.length > 0 && (
        <section className="rounded-3xl bg-[#121713] border border-white/[0.08] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <FolderOpen className="w-5 h-5 text-[var(--takt-accent)]" />
              <div>
                <h3 className="font-display text-base font-bold text-[#FFFFFF]">
                  Browser Folder Lokal (Pustaka Hibrida)
                </h3>
                <p className="text-xs text-white/55">
                  Campur lagu lokal berdampingan dengan stream online dalam satu antrean &amp; playlist
                </p>
              </div>
            </div>
            {selectedFolderPath && (
              <button
                type="button"
                onClick={() => setSelectedFolderPath(null)}
                className="h-8 px-3 rounded-full bg-white/[0.08] text-xs font-semibold text-white cursor-pointer"
              >
                Semua Folder
              </button>
            )}
          </div>

          {(() => {
            const folders = groupLocalTracksByFolder(hybridLocalTracks);
            const activeFolder = selectedFolderPath
              ? folders.find((f) => f.folderPath === selectedFolderPath) ?? null
              : null;

            return (
              <>
                <div className="flex flex-wrap gap-2">
                  {folders.map((folder) => {
                    const isSelected = selectedFolderPath === folder.folderPath;
                    return (
                      <button
                        key={folder.folderPath}
                        type="button"
                        onClick={() =>
                          setSelectedFolderPath(isSelected ? null : folder.folderPath)
                        }
                        className={`h-9 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                          isSelected
                            ? 'bg-[var(--takt-accent)] text-[#0B0F0C] border-transparent font-bold'
                            : 'bg-[#0B0F0C] border-white/[0.08] text-white/80 hover:border-white/20'
                        }`}
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>{folder.folderName}</span>
                        <span className="font-mono text-[10px] opacity-70">{folder.trackCount}</span>
                      </button>
                    );
                  })}
                </div>

                <VirtualTrackList
                  items={activeFolder ? activeFolder.tracks : hybridLocalTracks}
                  itemHeight={62}
                  gap={8}
                  ariaLabel="Daftar berkas audio lokal"
                  getKey={(item) => item.id}
                  renderItem={(item) => (
                    <div className="h-full rounded-2xl bg-[#0B0F0C] border border-white/[0.06] px-3.5 py-2 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#FFFFFF] truncate">{item.title}</p>
                        <p className="text-[11px] text-white/55 truncate">
                          {item.artist}
                          {item.album ? ` · ${item.album}` : ''}
                          {item.folderPath ? ` · ${item.folderPath}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openLocalTagEditor(item)}
                          aria-label={`Edit tag ${item.title}`}
                          className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white/75 flex items-center justify-center cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {onAddToQueue && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(5);
                              onAddToQueue(item);
                              setImportFeedback(`"${item.title}" ditambahkan ke antrean aktif.`);
                            }}
                            aria-label={`Tambah ${item.title} ke antrean`}
                            className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white/75 flex items-center justify-center cursor-pointer"
                          >
                            <ListPlus className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onPlayTrack(
                              item,
                              activeFolder ? activeFolder.tracks : hybridLocalTracks
                            )
                          }
                          className="h-8 px-3 rounded-full bg-[#FFFFFF] text-[#0B0F0C] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>Putar</span>
                        </button>
                      </div>
                    </div>
                  )}
                />
              </>
            );
          })()}
        </section>
      )}

      {/* TAKT Cloud Locker (5TB Personal Google Drive Audio Storage) */}
      <section className="rounded-3xl bg-[#121713] border border-white/[0.08] p-5 space-y-4">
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
            <label className="h-9 px-3.5 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors">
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
                className="rounded-2xl bg-[#0B0F0C] border border-white/[0.06] px-3.5 py-2.5 flex items-center justify-between gap-3"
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
                  className="h-8 px-3.5 rounded-full bg-[#FFFFFF] text-[#0B0F0C] text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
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
      {(editingMeta || editingLocalTrack) && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Tag dan Sampul Lagu"
          onClick={() => {
            setEditingMeta(null);
            setEditingLocalTrack(null);
          }}
          className="fixed inset-0 z-[85] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => void handleSaveTagEditor(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[#121713] border border-white/10 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#FFFFFF]">
                Edit Tag &amp; Sampul Lagu
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingMeta(null);
                  setEditingLocalTrack(null);
                }}
                className="w-8 h-8 rounded-full bg-white/[0.08] text-white/75 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editingMeta && (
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
            )}

            <div className="space-y-2.5">
              <input
                type="text"
                value={tagTitle}
                onChange={(e) => setTagTitle(e.target.value)}
                placeholder="Judul Lagu"
                className="w-full h-10 px-3.5 rounded-xl bg-[#0B0F0C] border border-white/10 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
              />
              <input
                type="text"
                value={tagArtist}
                onChange={(e) => setTagArtist(e.target.value)}
                placeholder="Nama Artis"
                className="w-full h-10 px-3.5 rounded-xl bg-[#0B0F0C] border border-white/10 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
              />
              <input
                type="text"
                value={tagAlbum}
                onChange={(e) => setTagAlbum(e.target.value)}
                placeholder="Nama Album"
                className="w-full h-10 px-3.5 rounded-xl bg-[#0B0F0C] border border-white/10 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
              />
              <input
                type="text"
                value={tagGenre}
                onChange={(e) => setTagGenre(e.target.value)}
                placeholder="Genre (mis. Pop, Akustik, Lo-Fi)"
                className="w-full h-10 px-3.5 rounded-xl bg-[#0B0F0C] border border-white/10 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
              />
              {editingMeta && (
                <textarea
                  rows={3}
                  value={tagLyrics}
                  onChange={(e) => setTagLyrics(e.target.value)}
                  placeholder="Lirik lagu (opsional)..."
                  className="w-full rounded-xl bg-[#0B0F0C] border border-white/10 p-3 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
                />
              )}
            </div>

            <button
              type="submit"
              className="w-full h-10 rounded-full bg-[#FFFFFF] text-[#0B0F0C] text-xs font-bold cursor-pointer"
            >
              Simpan Perubahan
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
