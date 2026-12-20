import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Cpu,
  Download,
  Globe,
  HardDrive,
  Loader2,
  Plug,
  Server,
  Trash2,
  Wifi,
} from 'lucide-react';
import {
  APP_LANGUAGE_OPTIONS,
  applyDocumentLanguage,
  REGION_OPTIONS,
  type AppLanguage,
  type AppPreferences,
  type RegionCode,
} from '../../utils/appPreferences';
import { formatBytes } from '../../utils/dataTracker';
import { isStandaloneNativeApk } from '../../lib/api';
import { clearWhisperModelCache } from '../../services/lyrics/transcribeClient';
import {
  DYNAMIC_CACHE_LIMIT_MB,
  loadSmartOfflineSettings,
  saveSmartOfflineSettings,
  type DynamicCacheLimitPreset,
} from '../../services/offlineCache';
import {
  loadPrivateSourceConfig,
  savePrivateSourceConfig,
  testPrivateSourceConnection,
  validatePrivateSourceUrl,
  type PrivateSourceConfig,
  type PrivateSourceConnectionTestResult,
  type SelfHostedProviderType,
} from '../../services/privateSource';
import type { StorageUsageEstimate } from '../../services/autoUpdater';
import { SettingsToggleSwitch } from './SettingsToggleSwitch';

export interface SourcesOfflineTabProps {
  preferences: AppPreferences;
  onUpdatePreferences: (patch: Partial<AppPreferences>) => void;
  offlineUsedBytes: number;
  offlineUsagePct: number;
  privateSrc: { enabled: boolean; baseUrl?: string };
  savedWhisperModel: string;
  whisperDownloaded: boolean;
  whisperNotice: string | null;
  onSetWhisperNotice: (msg: string) => void;
  backupStatus: string | null;
  wrappedTotalMinutes: number;
  onQuickEncryptedBackup: () => Promise<void>;
  storageEstimate: StorageUsageEstimate | null;
  cacheNotice: string | null;
  clearingCache: boolean;
  onClearTempCacheNow: () => Promise<void>;
  isNativeAndroid: boolean;
}

const SELF_HOSTED_PROVIDERS: Array<{ id: SelfHostedProviderType; label: string; hint: string }> = [
  { id: 'navidrome', label: 'Navidrome', hint: 'https://musik.domainmu.id' },
  { id: 'subsonic', label: 'Subsonic API', hint: 'https://subsonic.domainmu.id' },
  { id: 'jellyfin', label: 'Jellyfin', hint: 'https://jellyfin.domainmu.id' },
  { id: 'webdav', label: 'WebDAV', hint: 'https://dav.domainmu.id/music' },
];

export const SourcesOfflineTab: React.FC<SourcesOfflineTabProps> = ({
  preferences,
  onUpdatePreferences,
  offlineUsedBytes,
  offlineUsagePct,
  privateSrc,
  savedWhisperModel,
  whisperDownloaded,
  whisperNotice,
  onSetWhisperNotice,
  backupStatus,
  wrappedTotalMinutes,
  onQuickEncryptedBackup,
  storageEstimate,
  cacheNotice,
  clearingCache,
  onClearTempCacheNow,
  isNativeAndroid,
}) => {
  const [bridgeCfg, setBridgeCfg] = useState<PrivateSourceConfig>(() => loadPrivateSourceConfig());
  const [bridgeExpanded, setBridgeExpanded] = useState(false);
  const [bridgeTesting, setBridgeTesting] = useState(false);
  const [bridgeTestResult, setBridgeTestResult] = useState<PrivateSourceConnectionTestResult | null>(
    null
  );
  const [bridgeSavedNote, setBridgeSavedNote] = useState<string | null>(null);
  const [smartOffline, setSmartOffline] = useState(() => loadSmartOfflineSettings());

  const handleSaveBridge = () => {
    setBridgeTestResult(null);
    if (bridgeCfg.enabled || bridgeCfg.baseUrl.trim()) {
      const check = validatePrivateSourceUrl(bridgeCfg.baseUrl);
      if (!check.valid) {
        setBridgeSavedNote(check.reason || 'URL HTTPS tidak valid.');
        return;
      }
      const next: PrivateSourceConfig = {
        ...bridgeCfg,
        baseUrl: check.normalized || bridgeCfg.baseUrl.trim(),
      };
      savePrivateSourceConfig(next);
      setBridgeCfg(next);
      setBridgeSavedNote('Konfigurasi Self-Hosted Bridge tersimpan.');
      return;
    }
    savePrivateSourceConfig({ ...bridgeCfg, enabled: false });
    setBridgeSavedNote('Self-Hosted Bridge dinonaktifkan.');
  };

  const handleTestBridge = async () => {
    setBridgeTesting(true);
    setBridgeSavedNote(null);
    try {
      const result = await testPrivateSourceConnection(bridgeCfg);
      setBridgeTestResult(result);
    } finally {
      setBridgeTesting(false);
    }
  };

  const handleCacheLimitSelect = (mb: number) => {
    onUpdatePreferences({ offlineLimitMb: mb });
    const preset: DynamicCacheLimitPreset =
      mb <= 0 ? 'unlimited' : mb <= 1024 ? '1gb' : mb <= 2048 ? '2gb' : '5gb';
    setSmartOffline(saveSmartOfflineSettings({ cacheLimitPreset: preset }));
  };

  const activeProviderMeta =
    SELF_HOSTED_PROVIDERS.find((p) => p.id === bridgeCfg.provider) || SELF_HOSTED_PROVIDERS[0];

  return (
    <section className="space-y-5">
      <div className="space-y-1">
        <h3 className="font-display text-base sm:text-lg font-bold text-[#F4F7F4]">
          Sumber Streaming &amp; Penyimpanan Offline
        </h3>
        <p className="text-xs text-[#8E9690]">
          Wilayah katalog, ekstraktor lokal, Self-Hosted Bridge, kuota offline, model Whisper &amp; cache
        </p>
      </div>

      {/* 2-Column Wide Studio Grid matching Audio & DSP */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* LEFT COLUMN: Sources, Bridge & APK Standalone */}
        <div className="space-y-4">
          {/* Wilayah & Bahasa */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <Globe className="w-4 h-4 text-[#C4F135] shrink-0" />
              <div>
                <p className="text-sm font-semibold text-[#F4F7F4]">Wilayah &amp; Bahasa</p>
                <p className="text-xs text-[#8E9690] mt-0.5">
                  Preferensi tangga lagu lokal, katalog, dan bahasa aplikasi
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <select
                aria-label="Bahasa"
                value={preferences.language}
                onChange={(e) => {
                  const nextLang = e.target.value as AppLanguage;
                  applyDocumentLanguage(nextLang);
                  onUpdatePreferences({ language: nextLang });
                }}
                className="h-9 px-3 rounded-xl bg-[#0B0F0C] border border-white/[0.10] text-xs text-[#F4F7F4]"
              >
                {APP_LANGUAGE_OPTIONS.map((langOpt) => (
                  <option key={langOpt.code} value={langOpt.code}>
                    {langOpt.nativeLabel}
                  </option>
                ))}
              </select>
              <select
                aria-label="Wilayah"
                value={preferences.regionCode}
                onChange={(e) =>
                  onUpdatePreferences({ regionCode: e.target.value as RegionCode })
                }
                className="h-9 px-3 rounded-xl bg-[#0B0F0C] border border-white/[0.10] text-xs text-[#F4F7F4]"
              >
                {REGION_OPTIONS.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Ekstraktor di Perangkat */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] px-5 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <Cpu className="w-4 h-4 text-[#A1A8A3] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7F4]">Ekstraktor di Perangkat</p>
                <p className="text-xs text-[#8E9690] mt-0.5">
                  Prioritaskan resolusi stream langsung sebelum fallback server
                </p>
              </div>
            </div>
            <SettingsToggleSwitch
              checked={preferences.enableOnDeviceExtractor}
              onChange={() =>
                onUpdatePreferences({
                  enableOnDeviceExtractor: !preferences.enableOnDeviceExtractor,
                })
              }
              label="Ekstraktor di Perangkat"
            />
          </div>

          {/* Multi-Cloud & Self-Hosted Bridge (Navidrome / Subsonic / Jellyfin / WebDAV) */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] p-5 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <Server className="w-4 h-4 text-[#A1A8A3] shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#F4F7F4]">
                    Self-Hosted Bridge (Navidrome · Jellyfin · WebDAV)
                  </p>
                  <p className="text-xs text-[#8E9690] truncate mt-0.5">
                    {bridgeCfg.baseUrl || privateSrc.baseUrl
                      ? `${activeProviderMeta.label} · ${bridgeCfg.baseUrl || privateSrc.baseUrl}`
                      : 'Sambungkan server musik pribadimu via HTTPS aman'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`font-mono text-[11px] font-semibold ${
                    bridgeCfg.enabled || privateSrc.enabled ? 'text-[#C4F135]' : 'text-[#8E9690]'
                  }`}
                >
                  {bridgeCfg.enabled || privateSrc.enabled ? 'Aktif' : 'Bawaan'}
                </span>
                <button
                  type="button"
                  onClick={() => setBridgeExpanded((v) => !v)}
                  className="h-8 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-[#F4F7F4] cursor-pointer"
                >
                  {bridgeExpanded ? 'Tutup' : 'Konfigurasi'}
                </button>
              </div>
            </div>

            {bridgeExpanded && (
              <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.08] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-white/80">
                    Aktifkan Server Musik Pribadi
                  </span>
                  <SettingsToggleSwitch
                    checked={bridgeCfg.enabled}
                    onChange={() =>
                      setBridgeCfg((prev) => ({ ...prev, enabled: !prev.enabled }))
                    }
                    label="Aktifkan Self-Hosted Bridge"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="text-[11px] text-white/60">Protokol Server</span>
                    <select
                      aria-label="Protokol Self-Hosted"
                      value={bridgeCfg.provider}
                      onChange={(e) =>
                        setBridgeCfg((prev) => ({
                          ...prev,
                          provider: e.target.value as SelfHostedProviderType,
                        }))
                      }
                      className="w-full h-9 px-2.5 rounded-lg bg-[#141915] border border-white/12 text-xs text-white"
                    >
                      {SELF_HOSTED_PROVIDERS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-white/60">URL Server (Wajib HTTPS)</span>
                    <input
                      type="url"
                      value={bridgeCfg.baseUrl}
                      onChange={(e) =>
                        setBridgeCfg((prev) => ({ ...prev, baseUrl: e.target.value }))
                      }
                      placeholder={activeProviderMeta.hint}
                      className="w-full h-9 px-3 rounded-lg bg-[#141915] border border-white/12 text-xs text-white placeholder:text-white/30"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-white/60">
                      {bridgeCfg.provider === 'jellyfin' ? 'User ID (opsional)' : 'Nama Pengguna'}
                    </span>
                    <input
                      type="text"
                      value={
                        bridgeCfg.provider === 'jellyfin'
                          ? bridgeCfg.userId || ''
                          : bridgeCfg.username || ''
                      }
                      onChange={(e) =>
                        setBridgeCfg((prev) =>
                          prev.provider === 'jellyfin'
                            ? { ...prev, userId: e.target.value }
                            : { ...prev, username: e.target.value }
                        )
                      }
                      placeholder={bridgeCfg.provider === 'jellyfin' ? 'ID Pengguna Jellyfin' : 'username'}
                      className="w-full h-9 px-3 rounded-lg bg-[#141915] border border-white/12 text-xs text-white placeholder:text-white/30"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-white/60">
                      {bridgeCfg.provider === 'jellyfin'
                        ? 'API Key / Token'
                        : 'Token / Kata Sandi (Disimpan Lokal)'}
                    </span>
                    <input
                      type="password"
                      value={bridgeCfg.token}
                      onChange={(e) =>
                        setBridgeCfg((prev) => ({ ...prev, token: e.target.value }))
                      }
                      placeholder="••••••••"
                      className="w-full h-9 px-3 rounded-lg bg-[#141915] border border-white/12 text-xs text-white placeholder:text-white/30"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleSaveBridge}
                    className="h-9 px-3.5 rounded-lg bg-[#C4F135] text-[#090909] text-xs font-bold cursor-pointer"
                  >
                    Simpan Konfigurasi
                  </button>
                  <button
                    type="button"
                    disabled={bridgeTesting}
                    onClick={() => void handleTestBridge()}
                    className="h-9 px-3.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {bridgeTesting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plug className="w-3.5 h-3.5 text-[#C4F135]" />
                    )}
                    <span>{bridgeTesting ? 'Menguji...' : 'Tes Koneksi'}</span>
                  </button>
                </div>

                {bridgeSavedNote && (
                  <p className="text-[11.5px] text-white/75">{bridgeSavedNote}</p>
                )}
                {bridgeTestResult && (
                  <p
                    className={`text-[11.5px] flex items-center gap-1.5 ${
                      bridgeTestResult.ok ? 'text-[#C4F135]' : 'text-[#F59E0B]'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {bridgeTestResult.message}
                      {bridgeTestResult.latencyMs > 0 ? ` (${bridgeTestResult.latencyMs} ms)` : ''}
                    </span>
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Mode Mandiri APK (On-Device) */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3.5 min-w-0">
                <Cpu className="w-4 h-4 text-[#C4F135] mt-0.5 shrink-0" />
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold text-[#F4F7F4]">
                    Mode Mandiri APK (On-Device)
                  </p>
                  <p className="text-xs text-[#8E9690] leading-relaxed">
                    Pencarian katalog (NewPipeExtractor + Piped), pemutaran audio (ExoPlayer/Media3),
                    lirik tersinkron (LRCLIB langsung), sampul album HTTPS, dan cek pembaruan bekerja
                    langsung di HP tanpa bergantung pada server web.
                  </p>
                </div>
              </div>
              <span
                className={`font-mono text-[10.5px] font-bold shrink-0 px-2.5 py-1 rounded-full border ${
                  isStandaloneNativeApk() || isNativeAndroid
                    ? 'bg-[#172213] border-[#C4F135]/35 text-[#C4F135]'
                    : 'bg-white/[0.04] border-white/[0.08] text-[#8E9690]'
                }`}
              >
                {isStandaloneNativeApk() || isNativeAndroid ? 'Aktif' : 'Siap APK'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-[11px] text-[#8E9690]">
              <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.06] px-3.5 py-2.5">
                <span className="block font-semibold text-[#F4F7F4]">Pencarian &amp; Stream</span>
                <span>NewPipe + Piped On-Device</span>
              </div>
              <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.06] px-3.5 py-2.5">
                <span className="block font-semibold text-[#F4F7F4]">Lirik &amp; Update</span>
                <span>LRCLIB Native · GitHub Releases</span>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Offline Storage, Whisper & Cache */}
        <div className="space-y-4">
          {/* Unduhan Offline Quota */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <HardDrive className="w-4 h-4 text-[#C4F135] shrink-0" />
                <span className="text-sm font-semibold text-[#F4F7F4]">Unduhan Offline</span>
              </div>
              <span className="font-mono tabular-nums text-xs font-bold text-[#F4F7F4]">
                {formatBytes(offlineUsedBytes)} /{' '}
                {preferences.offlineLimitMb <= 0 ? 'Tak Terbatas' : `${preferences.offlineLimitMb} MB`}
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#0B0F0C] border border-white/[0.06] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#C4F135] transition-[width] duration-200"
                style={{
                  width: `${preferences.offlineLimitMb <= 0 ? 18 : offlineUsagePct}%`,
                }}
              />
            </div>
            <div className="flex items-center justify-between gap-3 text-xs text-[#8E9690]">
              <span>Batas cache dinamis (LRU 60 hari)</span>
              <select
                aria-label="Batas kuota offline"
                value={preferences.offlineLimitMb}
                onChange={(e) => handleCacheLimitSelect(Number(e.target.value))}
                className="h-8 px-2.5 rounded-lg bg-[#0B0F0C] border border-white/[0.10] text-xs text-[#F4F7F4]"
              >
                {![
                  DYNAMIC_CACHE_LIMIT_MB['1gb'],
                  DYNAMIC_CACHE_LIMIT_MB['2gb'],
                  DYNAMIC_CACHE_LIMIT_MB['5gb'],
                  DYNAMIC_CACHE_LIMIT_MB.unlimited,
                ].includes(preferences.offlineLimitMb) && (
                  <option value={preferences.offlineLimitMb}>
                    {preferences.offlineLimitMb} MB
                  </option>
                )}
                <option value={DYNAMIC_CACHE_LIMIT_MB['1gb']}>1 GB (1024 MB)</option>
                <option value={DYNAMIC_CACHE_LIMIT_MB['2gb']}>2 GB (2048 MB)</option>
                <option value={DYNAMIC_CACHE_LIMIT_MB['5gb']}>5 GB (5120 MB)</option>
                <option value={DYNAMIC_CACHE_LIMIT_MB.unlimited}>Tak Terbatas</option>
              </select>
            </div>
          </div>

          {/* Auto Online/Offline Switch */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] px-5 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <Wifi className="w-4 h-4 text-[#A1A8A3] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7F4]">Auto Online/Offline Switch</p>
                <p className="text-xs text-[#8E9690] mt-0.5">
                  Otomatis prioritaskan lagu tersimpan saat sinyal lemah atau seluler
                </p>
              </div>
            </div>
            <SettingsToggleSwitch
              checked={smartOffline.autoOfflineSwitch}
              onChange={() =>
                setSmartOffline(
                  saveSmartOfflineSettings({
                    autoOfflineSwitch: !smartOffline.autoOfflineSwitch,
                  })
                )
              }
              label="Auto Online/Offline Switch"
            />
          </div>

          {/* Hanya Unduh via Wi-Fi */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] px-5 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <Download className="w-4 h-4 text-[#A1A8A3] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7F4]">Hanya Unduh via Wi-Fi</p>
                <p className="text-xs text-[#8E9690] mt-0.5">
                  Tahan unduhan lagu baru saat memakai jaringan seluler
                </p>
              </div>
            </div>
            <SettingsToggleSwitch
              checked={smartOffline.wifiOnlyDownloads}
              onChange={() =>
                setSmartOffline(
                  saveSmartOfflineSettings({
                    wifiOnlyDownloads: !smartOffline.wifiOnlyDownloads,
                  })
                )
              }
              label="Hanya Unduh via Wi-Fi"
            />
          </div>

          {/* Model Transkripsi Whisper */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] px-5 py-4 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#F4F7F4]">Model Transkripsi Whisper</p>
              <p className="text-xs text-[#8E9690] mt-0.5">
                {whisperNotice ||
                  `Model pilihan: ${savedWhisperModel.toUpperCase()} · ${
                    whisperDownloaded ? 'Tersimpan di cache perangkat' : 'Belum diunduh'
                  }`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                void clearWhisperModelCache().then(({ deletedCaches }) => {
                  onSetWhisperNotice(
                    deletedCaches > 0
                      ? `Model transkripsi dihapus (${deletedCaches} cache).`
                      : 'Tidak ada model transkripsi tersimpan.'
                  );
                });
              }}
              className="min-h-[36px] px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.10] text-xs font-semibold text-[#F4F7F4] shrink-0 cursor-pointer transition-colors"
            >
              Hapus Model
            </button>
          </div>

          {/* Cadangkan Pustaka Lokal */}
          <button
            type="button"
            onClick={() => void onQuickEncryptedBackup()}
            className="w-full rounded-2xl bg-[#121613] hover:bg-[#171C18] border border-white/[0.08] hover:border-white/[0.14] px-5 py-4 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <Download className="w-4 h-4 text-[#A1A8A3] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7F4]">Cadangkan Pustaka Lokal</p>
                <p className="text-xs text-[#8E9690] truncate mt-0.5">
                  {backupStatus ||
                    `Ekspor berkas terenkripsi (${wrappedTotalMinutes} mnt diputar)`}
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#636C66] shrink-0" />
          </button>

          {/* Penyimpanan & Cache Aman */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
            <div className="flex items-start gap-3.5 min-w-0">
              <Trash2 className="w-4 h-4 text-[#C4F135] mt-0.5 shrink-0" />
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-semibold text-[#F4F7F4]">Penyimpanan &amp; Cache</p>
                <p className="text-xs text-[#8E9690]">
                  {storageEstimate?.supported ? (
                    <>
                      Terpakai{' '}
                      <span className="font-mono tabular-nums text-[#F4F7F4]">
                        {formatBytes(storageEstimate.totalUsageBytes)}
                      </span>
                      {storageEstimate.quotaBytes > 0 && (
                        <>
                          {' '}
                          / <span className="font-mono tabular-nums">{formatBytes(storageEstimate.quotaBytes)}</span>
                        </>
                      )}
                      <span aria-hidden="true"> · </span>
                      Cache sementara ~{' '}
                      <span className="font-mono tabular-nums text-[#F4F7F4]">
                        {formatBytes(Math.max(0, storageEstimate.totalUsageBytes - offlineUsedBytes))}
                      </span>
                    </>
                  ) : (
                    <>
                      Lagu offline terlindungi:{' '}
                      <span className="font-mono tabular-nums text-[#F4F7F4]">
                        {formatBytes(offlineUsedBytes)}
                      </span>
                    </>
                  )}
                </p>
                <p className="text-[11px] text-[#636C66]">
                  {cacheNotice || 'Aman — tidak menyentuh lagu offline, playlist, atau akun.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={clearingCache}
              onClick={() => void onClearTempCacheNow()}
              className="min-h-[40px] px-4 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.10] text-xs font-semibold text-[#F4F7F4] whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5 text-[#C4F135]" />
              <span>{clearingCache ? 'Membersihkan...' : 'Bersihkan Cache'}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
