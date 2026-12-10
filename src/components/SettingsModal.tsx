import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  BatteryCharging,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Cpu,
  Download,
  Eye,
  EyeOff,
  FastForward,
  Film,
  Globe,
  HardDrive,
  Headphones,
  Heart,
  Info,
  LayoutGrid,
  Mic,
  Monitor,
  Music2,
  Palette,
  Pause,
  Play,
  QrCode,
  Radio,
  RefreshCw,
  RotateCcw,
  Server,
  Shield,
  SkipBack,
  SkipForward,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  APP_LANGUAGE_OPTIONS,
  applyDocumentLanguage,
  REGION_OPTIONS,
  triggerHaptic,
  type AccentTheme,
  type AppLanguage,
  type AppPreferences,
  type AudioQuality,
  type RegionCode,
  type VideoModePreference,
} from '../utils/appPreferences';
import { formatBytes } from '../utils/dataTracker';
import {
  isIgnoringAndroidBatteryOptimizations,
  requestAndroidBatteryOptimizationExemption,
} from '../lib/mediaLifecycle';
import { fetchSourceDiagnostics } from '../services/sources/registry';
import type { SourceDiagnosticItem } from '../services/sources/types';
import { exportDiagReport } from '../lib/diag';
import { isDesktopElectronRuntime, isStandaloneNativeApk } from '../lib/api';
import { isNativeAndroidPlayerAvailable } from '../player/engine/nativeAndroid';
import { useAuthState } from '../services/auth/authState';
import { evaluateAllFeatureAccess } from '../services/auth/featureAccess';
import {
  buildQrVisualMatrix,
  createQrLoginSession,
  getDefaultConnectDeviceName,
  type QrLoginSession,
} from '../services/auth/klyxConnect';
import {
  getAuthDiagnostics,
  type AuthDiagnosticsSnapshot,
} from '../services/social/supabaseClient';
import { mergeCloudSnapshots } from '../services/cloudSync';
import { exportEncryptedBackup } from '../services/secureBackup';
import { computeWrappedSummary, loadWrappedEvents } from '../services/wrappedStore';
import { clearAllCachedLyrics } from '../services/lyrics/lyricsStore';
import {
  isExperimentalLyricProvidersEnabled,
  setExperimentalLyricProvidersEnabled,
} from '../services/lyrics/providers';
import {
  clearWhisperModelCache,
  hasWhisperDownloadConsent,
  loadSavedWhisperModel,
} from '../services/lyrics/transcribeClient';
import { loadKidsModeConfig } from '../services/kidsMode';
import { loadPrivateSourceConfig } from '../services/privateSource';
import {
  dispatchWidgetAction,
  useWidgetPrefs,
  useWidgetSnapshot,
  type WidgetQuickMoodId,
} from '../features/v10/widgets/widgetBridge';
import { BlockedTracksSettingsSection } from '../features/v10/songBlocker/BlockedTracksSettingsSection';
import { VoiceScreenOffSettingsSection } from '../features/v10/voiceBot/VoiceScreenOffSettingsSection';
import { APP_VERSION } from '../brand/brand';
import {
  checkForAppUpdateNow,
  clearTemporarySafeCaches,
  estimateAppStorage,
  getInstalledAppVersion,
  reloadWithFreshBundle,
  type AppVersionManifest,
  type StorageUsageEstimate,
} from '../services/autoUpdater';
import { checkAndRequestPersistentStorage } from '../services/storagePersistence';
import { PWAInstallButton } from './PWAInstallButton';
import type { FestivalPreviewMode } from '../utils/festivalThemes';
import { SecurityAndBackupSection } from '../features/v9/core/SecurityAndBackupSection';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  preferences: AppPreferences;
  onUpdatePreferences: (patch: Partial<AppPreferences>) => void;
  extraDataSaver: boolean;
  onToggleExtraDataSaver: () => void;
  offlineUsedBytes: number;
  sessionBytes: number;
  onClearApiCache: () => void;
  onClearSearchHistory: () => void;
  onReplayIntro: () => void;
  onOpenEq?: () => void;
  onOpenBooster?: () => void;
  onOpenProfile?: () => void;
  onSimulateBirthday?: () => void;
  onShowToast?: (message: string) => void;
  boostPercent?: number;
  initialFocusSection?: 'diagnostics' | null;
  playbackDiagnostics?: {
    activeEngineKind: 'native-android' | 'web';
    queueParityInSync: boolean;
    consecutiveNativeFailures: number;
    lastStateGuard: { from: string; to: string; reason: string } | null;
    failedTracks: Record<string, { kind: string; message: string }>;
  };
}

const QUALITY_OPTIONS: { id: AudioQuality; label: string }[] = [
  { id: 'auto', label: 'Otomatis' },
  { id: 'low', label: 'Hemat' },
  { id: 'normal', label: 'Normal' },
  { id: 'high', label: 'Tinggi' },
];

const VIDEO_MODE_OPTIONS: Array<{ id: VideoModePreference; label: string }> = [
  { id: 'auto', label: 'Otomatis' },
  { id: 'now-playing', label: 'Now Playing' },
  { id: 'hidden', label: 'Audio Saja' },
];

const THEME_OPTIONS: Array<{ id: NonNullable<AppPreferences['surfaceTheme']>; label: string }> = [
  { id: 'warm', label: 'Hangat' },
  { id: 'amoled', label: 'AMOLED' },
  { id: 'high-contrast', label: 'Kontras' },
  { id: 'light', label: 'Terang' },
];

const ACCENT_OPTIONS: Array<{ id: AccentTheme; label: string; dot: string }> = [
  { id: 'lime', label: 'ReFourX Lime', dot: '#C4F135' },
  { id: 'white', label: 'Bone White', dot: '#FFFFFF' },
];

const INTRO_MODE_OPTIONS: Array<{ id: NonNullable<AppPreferences['introMode']>; label: string }> = [
  { id: 'full', label: 'Penuh' },
  { id: 'short', label: 'Singkat' },
  { id: 'off', label: 'Mati' },
];

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: () => void;
  label: string;
}> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => {
      triggerHaptic(6);
      onChange();
    }}
    className={`w-11 h-6 rounded-full p-0.5 transition-colors duration-150 shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
      checked ? 'bg-[#1DB954]' : 'bg-white/15'
    }`}
  >
    <span
      className={`block w-5 h-5 rounded-full bg-white shadow transition-transform duration-150 ${
        checked ? 'translate-x-5' : 'translate-x-0'
      }`}
    />
  </button>
);

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  preferences,
  onUpdatePreferences,
  extraDataSaver,
  onToggleExtraDataSaver,
  offlineUsedBytes,
  sessionBytes,
  onClearApiCache,
  onClearSearchHistory,
  onReplayIntro,
  onOpenEq,
  onOpenBooster,
  onOpenProfile,
  onSimulateBirthday,
  onShowToast,
  boostPercent = 100,
  initialFocusSection = null,
  playbackDiagnostics,
}) => {
  const limitBytes = preferences.offlineLimitMb * 1024 * 1024;
  const offlineUsagePct = Math.min(100, Math.round((offlineUsedBytes / Math.max(1, limitBytes)) * 100));

  const authState = useAuthState();
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagItems, setDiagItems] = useState<SourceDiagnosticItem[]>([]);
  const [diagCopied, setDiagCopied] = useState(false);
  const [authDiag, setAuthDiag] = useState<AuthDiagnosticsSnapshot | null>(null);
  const [authDiagCopied, setAuthDiagCopied] = useState(false);
  const [ignoringBatteryOpt, setIgnoringBatteryOpt] = useState<boolean>(true);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [storageEstimate, setStorageEstimate] = useState<StorageUsageEstimate | null>(null);
  const [installedVersion, setInstalledVersion] = useState<string>(APP_VERSION);
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateCheckStatus, setUpdateCheckStatus] = useState<'idle' | 'available' | 'up-to-date' | 'offline' | 'error'>('idle');
  const [latestUpdateManifest, setLatestUpdateManifest] = useState<AppVersionManifest | null>(null);
  const [whisperNotice, setWhisperNotice] = useState<string | null>(null);
  const [kidsEnabled, setKidsEnabled] = useState(() => loadKidsModeConfig().enabled);

  const wrappedSummary = computeWrappedSummary(loadWrappedEvents(), 'all');
  const privateSrc = loadPrivateSourceConfig();
  const savedWhisperModel = loadSavedWhisperModel();
  const whisperDownloaded = hasWhisperDownloadConsent(savedWhisperModel);

  const [expLyricsEnabled, setExpLyricsEnabled] = useState<boolean>(() =>
    isExperimentalLyricProvidersEnabled()
  );
  const isDesktop = isDesktopElectronRuntime();
  const isNativeAndroid = isNativeAndroidPlayerAvailable();

  useEffect(() => {
    if (!open) return;
    if (initialFocusSection === 'diagnostics') {
      setAdvancedOpen(true);
    }
    void getAuthDiagnostics().then(setAuthDiag);
    void estimateAppStorage().then(setStorageEstimate);
    void getInstalledAppVersion().then(setInstalledVersion);
    if (isNativeAndroid) {
      void isIgnoringAndroidBatteryOptimizations().then(setIgnoringBatteryOpt);
    }
  }, [authState.status, initialFocusSection, isNativeAndroid, open]);

  const handleCheckUpdateNow = async () => {
    triggerHaptic(6);
    setUpdateChecking(true);
    try {
      const result = await checkForAppUpdateNow();
      setInstalledVersion(result.installedVersion);
      setLatestUpdateManifest(result.latest);
      setUpdateCheckStatus(result.status);
    } finally {
      setUpdateChecking(false);
    }
  };

  const handleClearTempCacheNow = async () => {
    if (clearingCache) return;
    triggerHaptic(6);
    setClearingCache(true);
    try {
      onClearApiCache();
      onClearSearchHistory();
      await clearAllCachedLyrics();
      const { estimatedFreedBytes } = await clearTemporarySafeCaches();
      const updatedEstimate = await estimateAppStorage();
      setStorageEstimate(updatedEstimate);

      const freedLabel =
        estimatedFreedBytes >= 1024 * 1024
          ? `${(estimatedFreedBytes / (1024 * 1024)).toFixed(1)} MB`
          : estimatedFreedBytes > 0
            ? formatBytes(estimatedFreedBytes)
            : null;
      const msg = freedLabel
        ? `Cache sementara dibersihkan (${freedLabel} dibebaskan) · Lagu offline, playlist, & akun tetap aman.`
        : 'Cache sementara dibersihkan · Lagu offline, playlist, & akun tetap aman.';
      setCacheNotice(msg);
      onShowToast?.(msg);
    } finally {
      setClearingCache(false);
    }
  };

  const handleRunDiagnostics = async () => {
    setDiagLoading(true);
    try {
      const res = await fetchSourceDiagnostics();
      setDiagItems(res.items);
    } finally {
      setDiagLoading(false);
    }
  };

  const handleQuickEncryptedBackup = async () => {
    try {
      await checkAndRequestPersistentStorage();
      const merged = mergeCloudSnapshots(
        { schemaVersion: 1, updatedAt: Date.now(), playlists: [], likedTrackIds: [] },
        { schemaVersion: 1, updatedAt: Date.now(), playlists: [], likedTrackIds: [] }
      );
      const enc = await exportEncryptedBackup(
        {
          schemaVersion: merged.schemaVersion,
          exportedAt: Date.now(),
          playlists: merged.playlists as unknown as Record<string, unknown>[],
          wrappedEvents: loadWrappedEvents() as unknown as Record<string, unknown>[],
        },
        'takt-local-backup-pass'
      );
      const blob = new Blob([JSON.stringify(enc, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.download = `klyx-cadangan-${Date.now()}.takt.json`;
      a.href = url;
      a.click();
      URL.revokeObjectURL(url);
      setBackupStatus('Cadangan terenkripsi berhasil diunduh.');
    } catch {
      setBackupStatus('Gagal membuat cadangan.');
    }
  };

  const handleToggleKidsMode = () => {
    const next = !kidsEnabled;
    setKidsEnabled(next);
    const prev = loadKidsModeConfig();
    try {
      localStorage.setItem('takt_kids_mode_v1', JSON.stringify({ ...prev, enabled: next }));
    } catch {
      // Ignore storage restriction
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="klyx-settings-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-[85] bg-[#121212] flex flex-col overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Pengaturan Aplikasi & Audio ReFourX"
        >
          {/* Sticky Header */}
          <header
            className="shrink-0 px-5 pb-4 border-b border-white/[0.08] bg-[#121212]/95 backdrop-blur-xl flex items-center justify-between gap-3"
            style={{ paddingTop: 'max(14px, env(safe-area-inset-top, 14px))' }}
          >
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup Pengaturan"
                className="w-10 h-10 rounded-full hover:bg-white/[0.08] text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <h2 className="font-display text-xl font-bold tracking-tight text-white">
                Pengaturan
              </h2>
            </div>

            <div className="flex items-center gap-2">
              {onOpenProfile && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenProfile();
                  }}
                  className="h-9 px-3.5 rounded-full border border-white/15 hover:bg-white/[0.08] text-xs font-medium text-white/85 whitespace-nowrap cursor-pointer"
                >
                  Profil &amp; Akun
                </button>
              )}
              <PWAInstallButton />
            </div>
          </header>

          {/* Main Scrollable App & Audio Preferences */}
          <div className="flex-1 overflow-y-auto no-scrollbar px-4 sm:px-6 py-6 pb-20">
            <div className="max-w-2xl mx-auto space-y-8">
              {/* 1. MESIN AUDIO & KUALITAS */}
              <section className="space-y-3">
                <h3 className="px-1 text-sm font-semibold text-white/90">
                  Mesin Audio &amp; Kualitas
                </h3>
                <div className="rounded-xl bg-[#181818] border border-white/[0.06] divide-y divide-white/[0.06]">
                  {/* Kualitas Audio */}
                  <div className="px-5 py-4 space-y-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Volume2 className="w-4 h-4 text-white/70 shrink-0" />
                      <div>
                        <p className="text-sm font-medium text-white">Kualitas Audio</p>
                        <p className="text-xs text-white/50">
                          Sesuaikan kejernihan streaming dengan kecepatan internet
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#121212]">
                      {QUALITY_OPTIONS.map((q) => (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => onUpdatePreferences({ audioQuality: q.id })}
                          className={`h-8 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                            preferences.audioQuality === q.id
                              ? 'bg-[#2A2A2A] text-white shadow-xs'
                              : 'text-white/55 hover:text-white'
                          }`}
                        >
                          {q.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Equalizer & DSP Pro */}
                  {onOpenEq && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenEq();
                      }}
                      className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-white/[0.03] text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Sliders className="w-4 h-4 text-white/70 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white">Equalizer &amp; DSP Pro</p>
                          <p className="text-xs text-white/50 truncate">
                            Preset 10-band, profil headphone, Slowed+Reverb &amp; efek ruang 8D
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-white/40 shrink-0" />
                    </button>
                  )}

                  {/* Volume Booster */}
                  {onOpenBooster && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenBooster();
                      }}
                      className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-white/[0.03] text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Volume2 className="w-4 h-4 text-white/70 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white">Penguat Volume</p>
                          <p className="text-xs text-white/50 truncate">
                            Penguatan audio 100%–400% dengan limiter anti-distorsi
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono tabular-nums text-xs font-semibold text-white/75">
                          {boostPercent}%
                        </span>
                        <ChevronRight className="w-4 h-4 text-white/40" />
                      </div>
                    </button>
                  )}

                  {/* Crossfade Toggle & Duration */}
                  <div className="px-5 py-4 space-y-3">
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <Clock className="w-4 h-4 text-white/70 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white">Crossfade</p>
                          <p className="text-xs text-white/50">
                            Transisi halus antar lagu ({preferences.crossfadeSec} dtk)
                          </p>
                        </div>
                      </div>
                      <ToggleSwitch
                        checked={preferences.crossfadeSec > 0}
                        onChange={() =>
                          onUpdatePreferences({
                            crossfadeSec: preferences.crossfadeSec > 0 ? 0 : 4,
                          })
                        }
                        label="Aktifkan Crossfade"
                      />
                    </div>
                    {preferences.crossfadeSec > 0 && (
                      <div className="flex items-center gap-3 pl-7">
                        <input
                          type="range"
                          min={1}
                          max={12}
                          step={1}
                          value={preferences.crossfadeSec}
                          onChange={(e) =>
                            onUpdatePreferences({ crossfadeSec: Number(e.target.value) })
                          }
                          aria-label="Durasi Crossfade"
                          className="flex-1 accent-[#1DB954]"
                        />
                        <span className="font-mono tabular-nums text-xs text-white/65 w-11 text-right">
                          {preferences.crossfadeSec} dtk
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Mode Audio / Video Bawaan */}
                  <div className="px-5 py-4 space-y-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Film className="w-4 h-4 text-white/70 shrink-0" />
                      <div>
                        <p className="text-sm font-medium text-white">Mode Audio / Video Bawaan</p>
                        <p className="text-xs text-white/50">
                          Atur tampilan video musik saat pemutaran berlangsung
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#121212]">
                      {VIDEO_MODE_OPTIONS.map((vm) => (
                        <button
                          key={vm.id}
                          type="button"
                          onClick={() => onUpdatePreferences({ videoMode: vm.id })}
                          className={`h-8 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                            preferences.videoMode === vm.id
                              ? 'bg-[#2A2A2A] text-white shadow-xs'
                              : 'text-white/55 hover:text-white'
                          }`}
                        >
                          {vm.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Autoplay / Radio Lagu */}
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <Radio className="w-4 h-4 text-white/70 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">Putar Otomatis</p>
                        <p className="text-xs text-white/50">
                          Lanjutkan dengan lagu serupa yang sesuai mood saat antrean habis
                        </p>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={preferences.autoRadioEnabled}
                      onChange={() =>
                        onUpdatePreferences({ autoRadioEnabled: !preferences.autoRadioEnabled })
                      }
                      label="Putar Otomatis"
                    />
                  </div>

                  {/* Lewati Bagian Senyap */}
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <FastForward className="w-4 h-4 text-white/70 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">Lewati Bagian Senyap</p>
                        <p className="text-xs text-white/50">
                          Pangkas jeda hening panjang di awal atau akhir lagu
                        </p>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={preferences.skipSilenceEnabled}
                      onChange={() =>
                        onUpdatePreferences({ skipSilenceEnabled: !preferences.skipSilenceEnabled })
                      }
                      label="Lewati Bagian Senyap"
                    />
                  </div>
                </div>
              </section>

              {/* 2. SUMBER STREAMING & PRIORITAS FALLBACK */}
              <section className="space-y-3">
                <h3 className="px-1 text-sm font-semibold text-white/90">
                  Sumber Streaming &amp; Prioritas Fallback
                </h3>
                <div className="rounded-xl bg-[#181818] border border-white/[0.06] divide-y divide-white/[0.06]">
                  {/* Wilayah & Bahasa */}
                  <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Globe className="w-4 h-4 text-white/70 shrink-0" />
                      <div>
                        <p className="text-sm font-medium text-white">Wilayah &amp; Bahasa</p>
                        <p className="text-xs text-white/50">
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
                        className="h-9 px-3 rounded-lg bg-[#121212] border border-white/12 text-xs text-white"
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
                        className="h-9 px-3 rounded-lg bg-[#121212] border border-white/12 text-xs text-white"
                      >
                        {REGION_OPTIONS.map((r) => (
                          <option key={r.code} value={r.code}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Ekstraktor Lokal & Prioritas Fallback */}
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <Cpu className="w-4 h-4 text-white/70 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">Ekstraktor di Perangkat</p>
                        <p className="text-xs text-white/50">
                          Prioritaskan resolusi stream langsung sebelum fallback server
                        </p>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={preferences.enableOnDeviceExtractor}
                      onChange={() =>
                        onUpdatePreferences({
                          enableOnDeviceExtractor: !preferences.enableOnDeviceExtractor,
                        })
                      }
                      label="Ekstraktor di Perangkat"
                    />
                  </div>

                  {/* Sumber Pribadi */}
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <Server className="w-4 h-4 text-white/70 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">Sumber Pribadi (HTTPS)</p>
                        <p className="text-xs text-white/50 truncate">
                          {privateSrc.baseUrl
                            ? `Terhubung: ${privateSrc.baseUrl}`
                            : 'Belum ada server pribadi — memakai tangga multi-sumber bawaan'}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium shrink-0 ${
                        privateSrc.enabled
                          ? 'bg-[#1DB954]/15 text-[#1DB954]'
                          : 'bg-white/[0.06] text-white/55'
                      }`}
                    >
                      {privateSrc.enabled ? 'Aktif' : 'Bawaan'}
                    </span>
                  </div>
                </div>
              </section>

              {/* 3. PENYIMPANAN OFFLINE & CACHE */}
              <section className="space-y-3">
                <h3 className="px-1 text-sm font-semibold text-white/90">
                  Penyimpanan Offline &amp; Cache
                </h3>
                <div className="rounded-xl bg-[#181818] border border-white/[0.06] divide-y divide-white/[0.06]">
                  <div className="px-5 py-4 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <HardDrive className="w-4 h-4 text-white/70 shrink-0" />
                        <span className="text-sm font-medium text-white">Unduhan Offline</span>
                      </div>
                      <span className="font-mono tabular-nums text-xs text-white/65">
                        {formatBytes(offlineUsedBytes)} / {preferences.offlineLimitMb} MB
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#1DB954] transition-[width] duration-200"
                        style={{ width: `${offlineUsagePct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs text-white/50">
                      <span>Batas penyimpanan offline</span>
                      <select
                        aria-label="Batas kuota offline"
                        value={preferences.offlineLimitMb}
                        onChange={(e) =>
                          onUpdatePreferences({ offlineLimitMb: Number(e.target.value) })
                        }
                        className="h-8 px-2.5 rounded-lg bg-[#121212] border border-white/12 text-xs text-white"
                      >
                        {[250, 500, 1000, 2000].map((mb) => (
                          <option key={mb} value={mb}>
                            {mb} MB
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Penghemat Data */}
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <EyeOff className="w-4 h-4 text-white/70 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">Penghemat Data</p>
                        <p className="text-xs text-white/50">
                          Kurangi pemakaian kuota sampul &amp; audio ·{' '}
                          <span className="font-mono tabular-nums">{formatBytes(sessionBytes)}</span>{' '}
                          sesi ini
                        </p>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={extraDataSaver}
                      onChange={onToggleExtraDataSaver}
                      label="Penghemat Data"
                    />
                    {/* Penghemat Baterai & Jaringan Pintar (v9 Feature 3) */}
                    <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">Hemat Baterai &amp; Jaringan Pintar</p>
                        <p className="text-xs text-white/50">
                          Otomatis turunkan bitrate streaming &amp; matikan partikel saat baterai &lt;20% atau sinyal lambat
                        </p>
                      </div>
                      <ToggleSwitch
                        checked={preferences.smartBatteryNetworkSaver !== false}
                        onChange={() =>
                          onUpdatePreferences({
                            smartBatteryNetworkSaver: !(preferences.smartBatteryNetworkSaver !== false),
                          })
                        }
                        label="Hemat Baterai & Jaringan Pintar"
                      />
                    </div>
                  </div>

                  {/* Status Model Whisper */}
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white">Model Transkripsi Whisper</p>
                      <p className="text-xs text-white/50">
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
                          setWhisperNotice(
                            deletedCaches > 0
                              ? `Model transkripsi dihapus (${deletedCaches} cache).`
                              : 'Tidak ada model transkripsi tersimpan.'
                          );
                        });
                      }}
                      className="h-8 px-3.5 rounded-full border border-white/15 hover:bg-white/[0.08] text-xs font-medium text-white shrink-0 cursor-pointer"
                    >
                      Hapus Model
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleQuickEncryptedBackup()}
                    className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-white/[0.03] text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Download className="w-4 h-4 text-white/70 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">Cadangkan Pustaka Lokal</p>
                        <p className="text-xs text-white/50 truncate">
                          {backupStatus ||
                            `Ekspor berkas terenkripsi (${wrappedSummary.totalMinutes} mnt diputar)`}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-white/40 shrink-0" />
                  </button>

                  {/* Kartu Ringkas Penyimpanan & Cache Aman */}
                  <div className="px-5 py-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <Trash2 className="w-4 h-4 text-[#C4F135] mt-0.5 shrink-0" />
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-medium text-white">Penyimpanan &amp; Cache</p>
                          <p className="text-xs text-white/55">
                            {storageEstimate?.supported ? (
                              <>
                                Terpakai{' '}
                                <span className="font-mono tabular-nums text-white/85">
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
                                <span className="font-mono tabular-nums text-white/85">
                                  {formatBytes(Math.max(0, storageEstimate.totalUsageBytes - offlineUsedBytes))}
                                </span>
                              </>
                            ) : (
                              <>
                                Lagu offline terlindungi:{' '}
                                <span className="font-mono tabular-nums text-white/85">
                                  {formatBytes(offlineUsedBytes)}
                                </span>
                              </>
                            )}
                          </p>
                          <p className="text-[11px] text-white/45">
                            {cacheNotice || 'Aman — tidak menyentuh lagu offline, playlist, atau akun.'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={clearingCache}
                        onClick={() => void handleClearTempCacheNow()}
                        className="min-h-[44px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/12 text-xs font-semibold text-white whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{clearingCache ? 'Membersihkan...' : 'Bersihkan Cache Sementara'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {/* 3B. BRANKAS PRIVASI (PIN / BIOMETRIK), SESI PERANGKAT & CADANGAN .KLYX */}
              <section className="space-y-3">
                <h3 className="px-1 text-sm font-semibold text-white/90">
                  Keamanan Privasi, Sesi Perangkat &amp; Cadangan .klyx
                </h3>
                <SecurityAndBackupSection />
              </section>

              {/* 3C. DAFTAR LAGU & ARTIS DIBLOKIR (v10 SONG BLOCKER & AUTO-DUPLICATE) */}
              <section className="space-y-3">
                <BlockedTracksSettingsSection onNotify={(msg) => setCacheNotice(msg)} />
              </section>

              {/* 4. TAMPILAN, AKSESIBILITAS & MODE ANAK */}
              <section className="space-y-3">
                <h3 className="px-1 text-sm font-semibold text-white/90">
                  Tampilan, Aksesibilitas &amp; Mode Anak
                </h3>
                <div className="rounded-xl bg-[#181818] border border-white/[0.06] divide-y divide-white/[0.06]">
                  {/* Tema Permukaan & Aksen */}
                  <div className="px-5 py-4 space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Palette className="w-4 h-4 text-[#C4F135] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white tracking-tight">Permukaan &amp; Aksen</p>
                          <p className="text-xs text-white/50">Dasar gelap obsidian dan sorotan kontrol aktif</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {ACCENT_OPTIONS.map((ac) => (
                          <button
                            key={ac.id}
                            type="button"
                            onClick={() => {
                              triggerHaptic(5);
                              onUpdatePreferences({ accentTheme: ac.id });
                            }}
                            aria-label={`Aksen ${ac.label}`}
                            className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer transition-transform ${
                              preferences.accentTheme === ac.id
                                ? 'ring-2 ring-white ring-offset-2 ring-offset-[#141715] scale-105'
                                : 'opacity-70 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: ac.dot }}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {THEME_OPTIONS.map((tm) => {
                        const isSelected = (preferences.surfaceTheme || 'warm') === tm.id;
                        const swatchBg =
                          tm.id === 'warm'
                            ? '#0B0F0C'
                            : tm.id === 'amoled'
                              ? '#000000'
                              : tm.id === 'light'
                                ? '#E8ECE9'
                                : '#050505';
                        return (
                          <button
                            key={tm.id}
                            type="button"
                            onClick={() => {
                              triggerHaptic(5);
                              onUpdatePreferences({ surfaceTheme: tm.id });
                            }}
                            className={`group flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-[#171C19] border-[#C4F135]/70 text-white'
                                : 'bg-[#0F1210] border-white/[0.07] text-white/65 hover:text-white hover:border-white/20'
                            }`}
                          >
                            <span
                              className="w-4 h-4 rounded-md border border-white/20 shrink-0"
                              style={{ backgroundColor: swatchBg }}
                            />
                            <span className="text-xs font-medium truncate">{tm.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Studio Tema Perayaan & Figuran Hidup (Anti-AI-Slop Swatch Atelier) */}
                  <div className="px-5 py-4 space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white tracking-tight">
                          Tema Perayaan &amp; Figuran Hidup
                        </p>
                        <p className="text-xs text-white/50 mt-0.5">
                          Pilih tema musiman dengan palet obsidian terkurasi dan figuran hidup di seluruh layar
                        </p>
                      </div>
                      <ToggleSwitch
                        checked={preferences.festivalLiveAnimationsEnabled !== false}
                        onChange={() =>
                          onUpdatePreferences({
                            festivalLiveAnimationsEnabled: !(
                              preferences.festivalLiveAnimationsEnabled !== false
                            ),
                          })
                        }
                        label="Animasi Tema Hidup"
                      />
                    </div>

                    {/* Clean 3-Mode Bar */}
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0C0F0D] border border-white/[0.06]">
                      {(
                        [
                          {
                            id: 'auto',
                            label: 'Otomatis',
                            active:
                              preferences.autoFestivalTheme !== false &&
                              (preferences.festivalThemePreview || 'auto') === 'auto',
                            onClick: () =>
                              onUpdatePreferences({
                                autoFestivalTheme: true,
                                festivalThemePreview: 'auto',
                              }),
                          },
                          {
                            id: 'album',
                            label: 'Sampul Album',
                            active: preferences.festivalThemePreview === 'album-dynamic',
                            onClick: () =>
                              onUpdatePreferences({
                                autoFestivalTheme: true,
                                festivalThemePreview: 'album-dynamic',
                              }),
                          },
                          {
                            id: 'obsidian',
                            label: 'Obsidian Polos',
                            active:
                              preferences.festivalThemePreview === 'none' ||
                              preferences.autoFestivalTheme === false,
                            onClick: () =>
                              onUpdatePreferences({
                                autoFestivalTheme: false,
                                festivalThemePreview: 'none',
                              }),
                          },
                        ] as const
                      ).map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => {
                            triggerHaptic(5);
                            mode.onClick();
                          }}
                          className={`h-8 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                            mode.active
                              ? 'bg-[#1D241F] text-white border border-white/12'
                              : 'text-white/55 hover:text-white'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>

                    {/* Architectural Visual Swatch Grid with Miniature Holiday Figures */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {(
                        [
                          {
                            id: 'christmas' as FestivalPreviewMode,
                            name: 'Natal',
                            figure: 'Kereta Santa',
                            bg: '#100B0B',
                            surface: '#1D1412',
                            accent: '#F5C451',
                            secondary: '#EF4444',
                          },
                          {
                            id: 'new-year' as FestivalPreviewMode,
                            name: 'Tahun Baru',
                            figure: 'Kembang Api',
                            bg: '#0A0D12',
                            surface: '#141B24',
                            accent: '#F5C451',
                            secondary: '#C4F135',
                          },
                          {
                            id: 'islamic' as FestivalPreviewMode,
                            name: 'Ramadan',
                            figure: 'Lentera Fanoos',
                            bg: '#08120E',
                            surface: '#11221B',
                            accent: '#F5C451',
                            secondary: '#34D399',
                          },
                          {
                            id: 'imlek' as FestivalPreviewMode,
                            name: 'Imlek',
                            figure: 'Lampion Emas',
                            bg: '#14090A',
                            surface: '#241112',
                            accent: '#F5C451',
                            secondary: '#DC2626',
                          },
                          {
                            id: 'independence-id' as FestivalPreviewMode,
                            name: '17 Agustus',
                            figure: 'Umbul-Umbul',
                            bg: '#120A0B',
                            surface: '#201314',
                            accent: '#EF4444',
                            secondary: '#F8FAFC',
                          },
                          {
                            id: 'nyepi-waisak' as FestivalPreviewMode,
                            name: 'Nyepi & Waisak',
                            figure: 'Lentera Teratai',
                            bg: '#0E0B14',
                            surface: '#1A1424',
                            accent: '#FBBF24',
                            secondary: '#C4B5FD',
                          },
                          {
                            id: 'birthday' as FestivalPreviewMode,
                            name: 'Ulang Tahun',
                            figure: 'Balon & Konfeti',
                            bg: '#0C100B',
                            surface: '#171E15',
                            accent: '#C4F135',
                            secondary: '#F5C451',
                          },
                          {
                            id: 'auto' as FestivalPreviewMode,
                            name: 'Kalender Auto',
                            figure: 'Ikuti Tanggal',
                            bg: '#0B0F0C',
                            surface: '#151C17',
                            accent: '#C4F135',
                            secondary: '#9BA89E',
                          },
                        ]
                      ).map((swatch) => {
                        const isSelected =
                          preferences.autoFestivalTheme !== false &&
                          (preferences.festivalThemePreview || 'auto') === swatch.id;
                        return (
                          <button
                            key={swatch.id}
                            type="button"
                            onClick={() => {
                              triggerHaptic(6);
                              onUpdatePreferences({
                                festivalThemePreview: swatch.id,
                                autoFestivalTheme: true,
                                festivalLiveAnimationsEnabled: true,
                              });
                              if (swatch.id === 'birthday' && onSimulateBirthday) {
                                onClose();
                                onSimulateBirthday();
                              }
                            }}
                            className={`group rounded-xl overflow-hidden border text-left transition-all cursor-pointer ${
                              isSelected
                                ? 'border-[#C4F135] ring-1 ring-[#C4F135]/40 bg-[#141A16]'
                                : 'border-white/[0.08] hover:border-white/25 bg-[#0F1310]'
                            }`}
                          >
                            {/* Miniature Live Palette + Vector Figure Canvas */}
                            <div
                              className="relative h-14 w-full overflow-hidden border-b border-white/[0.06]"
                              style={{
                                background: `linear-gradient(135deg, ${swatch.bg} 0%, ${swatch.surface} 100%)`,
                              }}
                            >
                              {/* Subtle horizon accent bar */}
                              <div
                                className="absolute bottom-2 left-2.5 h-1 w-8 rounded-full opacity-85"
                                style={{ backgroundColor: swatch.accent }}
                              />
                              <div
                                className="absolute bottom-2 left-12 h-1 w-3.5 rounded-full opacity-55"
                                style={{ backgroundColor: swatch.secondary }}
                              />

                              {/* Bespoke Architectural Miniature Silhouette */}
                              <svg
                                viewBox="0 0 64 36"
                                className="absolute right-1.5 top-1.5 w-14 h-9 opacity-90"
                                aria-hidden="true"
                              >
                                {swatch.id === 'christmas' && (
                                  <g>
                                    <path d="M6,26 L26,26 Q30,26 31,22" fill="none" stroke="#F5C451" strokeWidth="1.6" strokeLinecap="round" />
                                    <path d="M9,23 L12,16 L24,18 L27,23 Z" fill="#F5C451" />
                                    <circle cx="19" cy="14" r="2.2" fill="#FFF7DB" />
                                    <path d="M17,12 L20,8 L22,12 Z" fill="#EF4444" />
                                    <ellipse cx="44" cy="17" rx="5.5" ry="2.4" fill="#FFF4D6" transform="rotate(-8 44 17)" />
                                    <circle cx="51" cy="13" r="1.4" fill="#EF4444" />
                                    <circle cx="8" cy="10" r="1.1" fill="#FFF" opacity="0.7" />
                                    <circle cx="32" cy="8" r="1.2" fill="#FFF" opacity="0.5" />
                                  </g>
                                )}
                                {swatch.id === 'new-year' && (
                                  <g stroke={swatch.accent} strokeWidth="1.4" strokeLinecap="round">
                                    <line x1="38" y1="18" x2="38" y2="7" />
                                    <line x1="38" y1="18" x2="48" y2="11" stroke={swatch.secondary} />
                                    <line x1="38" y1="18" x2="49" y2="21" />
                                    <line x1="38" y1="18" x2="38" y2="29" stroke={swatch.secondary} />
                                    <line x1="38" y1="18" x2="28" y2="24" />
                                    <line x1="38" y1="18" x2="27" y2="12" stroke={swatch.secondary} />
                                    <circle cx="38" cy="18" r="2.2" fill="#FFF7DB" stroke="none" />
                                  </g>
                                )}
                                {swatch.id === 'islamic' && (
                                  <g>
                                    <line x1="46" y1="0" x2="46" y2="9" stroke="#F5C451" strokeWidth="1.2" />
                                    <path d="M46,9 L51,14 L50,24 L46,28 L42,24 L41,14 Z" fill="rgba(245,196,81,0.28)" stroke="#F5C451" strokeWidth="1.2" />
                                    <path d="M26,8 A7,7 0 1,0 31,19 A5.5,5.5 0 1,1 26,8 Z" fill="#F5C451" />
                                  </g>
                                )}
                                {swatch.id === 'imlek' && (
                                  <g>
                                    <line x1="44" y1="0" x2="44" y2="7" stroke="#F5C451" strokeWidth="1.3" />
                                    <ellipse cx="44" cy="17" rx="8.5" ry="9.5" fill="rgba(220,38,38,0.75)" stroke="#F5C451" strokeWidth="1.2" />
                                    <line x1="44" y1="26.5" x2="44" y2="33" stroke="#F5C451" strokeWidth="1.4" />
                                  </g>
                                )}
                                {swatch.id === 'independence-id' && (
                                  <g>
                                    <path d="M8,6 Q34,15 58,7" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.1" />
                                    <polygon points="14,9 24,11 19,21" fill="#EF4444" />
                                    <polygon points="28,11 38,11 33,22" fill="#F8FAFC" />
                                    <polygon points="42,10 52,8 47,20" fill="#EF4444" />
                                  </g>
                                )}
                                {swatch.id === 'nyepi-waisak' && (
                                  <g>
                                    <path d="M42,8 Q46,16 42,25 Q38,16 42,8 Z" fill="#FBBF24" />
                                    <path d="M42,25 Q33,19 30,13 Q37,17 42,25 Z M42,25 Q51,19 54,13 Q47,17 42,25 Z" fill="#C4B5FD" opacity="0.85" />
                                  </g>
                                )}
                                {swatch.id === 'birthday' && (
                                  <g>
                                    <ellipse cx="36" cy="14" rx="5.5" ry="7" fill="rgba(196,241,53,0.45)" stroke="#C4F135" strokeWidth="1.1" />
                                    <ellipse cx="47" cy="17" rx="5" ry="6.5" fill="rgba(245,196,81,0.45)" stroke="#F5C451" strokeWidth="1.1" />
                                    <path d="M36,21 L35,31 M47,23.5 L48,32" stroke="rgba(255,255,255,0.45)" strokeWidth="1" />
                                  </g>
                                )}
                                {swatch.id === 'auto' && (
                                  <g stroke="#C4F135" strokeWidth="1.3" fill="none">
                                    <rect x="33" y="8" width="18" height="18" rx="4" opacity="0.85" />
                                    <line x1="33" y1="14" x2="51" y2="14" opacity="0.55" />
                                    <circle cx="42" cy="20" r="2" fill="#C4F135" stroke="none" />
                                  </g>
                                )}
                              </svg>

                              {isSelected && (
                                <span className="absolute top-1.5 left-1.5 w-4 h-4 rounded-full bg-[#C4F135] text-[#0B0F0C] flex items-center justify-center">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </span>
                              )}
                            </div>

                            {/* Clean 2-Line Typography Footer (Zero Pills) */}
                            <div className="px-2.5 py-2">
                              <p className="text-xs font-semibold text-white truncate">{swatch.name}</p>
                              <p className="text-[10px] text-white/48 truncate">{swatch.figure}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Penjaga Kontras / Kurangi Silau */}
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <Eye className="w-4 h-4 text-white/70 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">Kurangi Silau &amp; Jaga Kontras</p>
                        <p className="text-xs text-white/50">
                          Redam cahaya latar dan pertahankan keterbacaan teks di ruang redup
                        </p>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={preferences.reduceGlare}
                      onChange={() =>
                        onUpdatePreferences({ reduceGlare: !preferences.reduceGlare })
                      }
                      label="Kurangi Silau"
                    />
                  </div>

                  {/* Mode Anak / Filter Konten Eksplisit */}
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <Shield className="w-4 h-4 text-white/70 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">
                          Mode Anak &amp; Filter Konten Eksplisit
                        </p>
                        <p className="text-xs text-white/50">
                          Saring lagu eksplisit untuk pengalaman dengar ramah keluarga
                        </p>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={kidsEnabled}
                      onChange={handleToggleKidsMode}
                      label="Mode Anak dan Filter Konten Eksplisit"
                    />
                  </div>

                  {/* Panduan Optimasi Baterai */}
                  {isNativeAndroid && !ignoringBatteryOpt ? (
                    <button
                      type="button"
                      onClick={() => void requestAndroidBatteryOptimizationExemption()}
                      className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-white/[0.03] text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <BatteryCharging className="w-4 h-4 text-[var(--takt-accent)] shrink-0" />
                        <div>
                          <p className="text-sm font-medium text-white">
                            Izinkan Pemutaran Latar Belakang
                          </p>
                          <p className="text-xs text-white/50">
                            Kecualikan ReFourX dari penghemat baterai agar audio tidak berhenti saat layar mati
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-white/40 shrink-0" />
                    </button>
                  ) : (
                    <div className="px-5 py-4 flex items-start gap-3">
                      <BatteryCharging className="w-4 h-4 text-white/65 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">Panduan Optimasi Baterai</p>
                        <p className="text-xs text-white/50 leading-relaxed mt-0.5">
                          {isNativeAndroid
                            ? 'Optimasi baterai Android sudah dinonaktifkan untuk ReFourX — pemutaran latar belakang siap.'
                            : 'Untuk pemutaran stabil saat layar terkunci di ponsel, nonaktifkan pembatasan baterai untuk browser/PWA atau pasang aplikasi ReFourX.'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* 4B. REFOURX CONNECT & QR QUICK LOGIN */}
              <KlyxConnectSettingsSection />

              {/* 4C. ASISTEN SUARA X — LAYAR MATI & BEBAS GENGGAM */}
              <VoiceScreenOffSettingsSection onNotify={(msg) => setCacheNotice(msg)} />

              {/* 4D. EKOSISTEM WIDGET LINTAS PLATFORM & MINI-PLAYER */}
              <WidgetEcosystemSettingsSection isDesktop={isDesktop} />

              {/* 4E. MODE MANDIRI APK (ON-DEVICE) */}
              <section className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-sm font-semibold text-white/90">
                    Mode Mandiri APK (On-Device)
                  </h3>
                  <span
                    className={`font-mono text-[11px] font-semibold ${
                      isStandaloneNativeApk() || isNativeAndroid
                        ? 'text-[#C4F135]'
                        : 'text-white/50'
                    }`}
                  >
                    {isStandaloneNativeApk() || isNativeAndroid
                      ? 'Aktif · Independen'
                      : 'Siap di APK Android'}
                  </span>
                </div>
                <div className="rounded-xl bg-[#181818] border border-white/[0.06] px-5 py-4 space-y-2.5">
                  <div className="flex items-start gap-3">
                    <Cpu className="w-4 h-4 text-[#C4F135] mt-0.5 shrink-0" />
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-medium text-white">
                        {isStandaloneNativeApk() || isNativeAndroid
                          ? 'APK berjalan mandiri langsung dari perangkat'
                          : 'Arsitektur Decoupled On-Device untuk APK Android'}
                      </p>
                      <p className="text-xs text-white/55 leading-relaxed">
                        Pencarian katalog (NewPipeExtractor + Piped), pemutaran audio (ExoPlayer/Media3),
                        lirik tersinkron (LRCLIB langsung), sampul album HTTPS, dan cek pembaruan
                        (GitHub Releases) bekerja langsung di HP tanpa bergantung pada server web Vercel.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] text-white/65">
                    <div className="rounded-lg bg-white/[0.03] border border-white/[0.05] px-3 py-2">
                      <span className="block font-semibold text-white/90">Pencarian &amp; Stream</span>
                      <span>NewPipe + Piped On-Device</span>
                    </div>
                    <div className="rounded-lg bg-white/[0.03] border border-white/[0.05] px-3 py-2">
                      <span className="block font-semibold text-white/90">Lirik &amp; Update</span>
                      <span>LRCLIB Native · GitHub Releases</span>
                    </div>
                  </div>
                </div>
              </section>

              {/* 5. TENTANG & LANJUTAN */}
              <section className="space-y-3">
                <h3 className="px-1 text-sm font-semibold text-white/90">Tentang</h3>
                <div className="rounded-xl bg-[#181818] border border-white/[0.06] divide-y divide-white/[0.06]">
                  <div className="px-5 py-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Info className="w-4 h-4 text-white/60 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white">Versi ReFourX</p>
                          <p className="text-xs text-white/50">
                            ReFourX {isDesktop ? 'Desktop' : isNativeAndroid ? 'Android Mandiri' : 'Web'}{' '}
                            <span aria-hidden="true">·</span>{' '}
                            <span className="font-mono tabular-nums text-white/80">v{installedVersion}</span>
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={updateChecking}
                        onClick={() => void handleCheckUpdateNow()}
                        className="min-h-[44px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/12 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-55"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${updateChecking ? 'animate-spin' : ''}`} />
                        <span>{updateChecking ? 'Memeriksa...' : 'Cek Pembaruan Sekarang'}</span>
                      </button>
                    </div>

                    {updateCheckStatus === 'available' && latestUpdateManifest && (
                      <div className="rounded-xl bg-[#111612] border border-[#C4F135]/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-semibold text-white">
                            Pembaruan Tersedia{' '}
                            <span className="font-mono tabular-nums text-[#C4F135]">
                              v{latestUpdateManifest.version}
                            </span>
                          </p>
                          <p className="text-xs text-white/55">
                            {latestUpdateManifest.source === 'github-releases'
                              ? 'Rilis resmi APK Android dari GitHub Releases'
                              : 'Versi web terbaru siap dimuat ulang'}
                            {latestUpdateManifest.buildTime ? (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>{new Date(latestUpdateManifest.buildTime).toLocaleDateString('id-ID')}</span>
                              </>
                            ) : null}
                          </p>
                        </div>
                        {latestUpdateManifest.downloadUrl ? (
                          <a
                            href={latestUpdateManifest.downloadUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[44px] px-4 rounded-xl bg-[#C4F135] hover:bg-[#D5FA62] text-[#0B0F0C] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Unduh Pembaruan</span>
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void reloadWithFreshBundle()}
                            className="min-h-[44px] px-4 rounded-xl bg-[#C4F135] hover:bg-[#D5FA62] text-[#0B0F0C] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Muat Ulang Versi Baru</span>
                          </button>
                        )}
                      </div>
                    )}

                    {updateCheckStatus === 'up-to-date' && (
                      <p className="text-xs text-[#C4F135] flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          ReFourX sudah versi terbaru (
                          <span className="font-mono tabular-nums">v{installedVersion}</span>).
                        </span>
                      </p>
                    )}

                    {updateCheckStatus === 'offline' && (
                      <p className="text-xs text-amber-300">
                        Perangkat sedang offline. Sambungkan internet untuk memeriksa pembaruan.
                      </p>
                    )}

                    {updateCheckStatus === 'error' && (
                      <p className="text-xs text-rose-300">
                        Gagal menghubungi server rilis. Coba periksa kembali beberapa saat lagi.
                      </p>
                    )}
                  </div>

                  {/* Collapsible Advanced & Diagnostics Section */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setAdvancedOpen((v) => !v)}
                      className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-white/[0.03] text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <Activity className="w-4 h-4 text-white/60 shrink-0" />
                        <div>
                          <p className="text-sm font-medium text-white">Lanjutan &amp; Diagnostik</p>
                          <p className="text-xs text-white/50">
                            Intro, Discord Desktop, penyedia lirik, dan diagnostik sumber
                          </p>
                        </div>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 text-white/45 transition-transform duration-150 ${
                          advancedOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {advancedOpen && (
                      <div className="px-5 pb-5 pt-2 space-y-4 border-t border-white/[0.06] bg-[#141414]">
                        {/* Animasi Intro */}
                        <div className="space-y-2.5 pt-2">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                              <Sparkles className="w-4 h-4 text-white/65 shrink-0" />
                              <div>
                                <p className="text-xs font-medium text-white">Animasi Intro ReFourX</p>
                                <p className="text-[11px] text-white/50">
                                  Durasi animasi pembuka aplikasi
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onReplayIntro();
                              }}
                              className="h-8 px-3 rounded-full border border-white/15 hover:bg-white/[0.08] text-[11px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Putar Ulang</span>
                            </button>
                          </div>
                          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#121212]">
                            {INTRO_MODE_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => onUpdatePreferences({ introMode: opt.id })}
                                className={`h-8 rounded-md text-xs font-medium cursor-pointer ${
                                  (preferences.introMode || 'short') === opt.id
                                    ? 'bg-[#2A2A2A] text-white'
                                    : 'text-white/55 hover:text-white'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Discord Rich Presence */}
                        <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-medium text-white">Discord Rich Presence</p>
                            <p className="text-[11px] text-white/50">
                              Tampilkan lagu yang diputar di profil Discord Desktop
                            </p>
                          </div>
                          <ToggleSwitch
                            checked={preferences.discordRpcEnabled !== false}
                            onChange={() =>
                              onUpdatePreferences({
                                discordRpcEnabled: preferences.discordRpcEnabled === false,
                              })
                            }
                            label="Discord Rich Presence"
                          />
                        </div>

                        {/* Penyedia Lirik Eksperimental */}
                        <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-medium text-white">
                              Penyedia Lirik Eksperimental
                            </p>
                            <p className="text-[11px] text-white/50">
                              Bawaan nonaktif — hanya untuk pengujian penyedia lirik tambahan
                            </p>
                          </div>
                          <ToggleSwitch
                            checked={expLyricsEnabled}
                            onChange={() => {
                              const next = !expLyricsEnabled;
                              setExperimentalLyricProvidersEnabled(next);
                              setExpLyricsEnabled(next);
                              setBackupStatus(
                                next
                                  ? 'Penyedia lirik eksperimental diaktifkan.'
                                  : 'Penyedia lirik eksperimental dinonaktifkan.'
                              );
                            }}
                            label="Penyedia Lirik Eksperimental"
                          />
                        </div>

                        {/* Diagnostik Sumber & Login */}
                        <div className="pt-3 border-t border-white/[0.06] space-y-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleRunDiagnostics()}
                              disabled={diagLoading}
                              className="h-9 px-3.5 rounded-full bg-white text-[#121212] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${diagLoading ? 'animate-spin' : ''}`}
                              />
                              <span>{diagLoading ? 'Memeriksa...' : 'Periksa Sumber'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard
                                  ?.writeText(
                                    exportDiagReport({
                                      appVersion: installedVersion || APP_VERSION,
                                      engineKind: playbackDiagnostics?.activeEngineKind || 'web',
                                      platform: isDesktop
                                        ? 'desktop'
                                        : isNativeAndroid
                                          ? 'android'
                                          : 'web',
                                    })
                                  )
                                  .catch(() => {});
                                setDiagCopied(true);
                                window.setTimeout(() => setDiagCopied(false), 1800);
                              }}
                              className="h-9 px-3.5 rounded-full border border-white/15 hover:bg-white/[0.08] text-xs text-white/85 cursor-pointer"
                            >
                              {diagCopied ? 'Laporan Disalin' : 'Salin Laporan'}
                            </button>
                            {authDiag && (
                              <button
                                type="button"
                                onClick={() => {
                                  const gateMap = evaluateAllFeatureAccess(authState);
                                  const diagPayload = {
                                    ...authDiag,
                                    uiAuthStatus: authState.status,
                                    providers: authState.providers,
                                    featureGates: Object.fromEntries(
                                      Object.entries(gateMap).map(([k, v]) => [
                                        k,
                                        {
                                          allowed: v.allowed,
                                          reason: v.reason,
                                          showAuthPrompt: v.showAuthPrompt,
                                        },
                                      ])
                                    ),
                                  };
                                  navigator.clipboard
                                    ?.writeText(JSON.stringify(diagPayload, null, 2))
                                    .catch(() => {});
                                  setAuthDiagCopied(true);
                                  window.setTimeout(() => setAuthDiagCopied(false), 1800);
                                }}
                                className="h-9 px-3.5 rounded-full border border-white/15 hover:bg-white/[0.08] text-xs text-white/85 cursor-pointer"
                              >
                                {authDiagCopied
                                  ? 'Diagnostik Login Disalin'
                                  : 'Salin Diagnostik Login'}
                              </button>
                            )}
                          </div>

                          {playbackDiagnostics && (
                            <p className="text-[11px] font-mono text-white/50">
                              Engine: {playbackDiagnostics.activeEngineKind} · Queue:{' '}
                              {playbackDiagnostics.queueParityInSync ? 'OK' : 'Mismatch'}
                            </p>
                          )}

                          {diagItems.length > 0 && (
                            <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.06] bg-[#121212]">
                              {diagItems.map((item) => (
                                <div
                                  key={item.id}
                                  className="flex items-center justify-between text-xs px-3.5 py-2.5"
                                >
                                  <span className="text-white/80 truncate">{item.label}</span>
                                  <span
                                    className={`font-mono tabular-nums text-[11px] ${
                                      item.status === 'ok' ? 'text-[#1DB954]' : 'text-amber-300'
                                    }`}
                                  >
                                    {item.status === 'ok'
                                      ? `${item.latencyMs ?? 0} ms`
                                      : item.detail || 'Gangguan'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Hak Cipta & Privasi */}
                        <div className="pt-3 border-t border-white/[0.06] space-y-2 text-[11px] text-white/45 leading-relaxed">
                          <p>
                            Katalog Spotify Web API menyediakan metadata lagu, artis, album, dan
                            sampul resmi; pemutaran audio penuh diproses melalui mesin audio ReFourX.
                          </p>
                          <p>
                            Lirik diambil saat runtime dari penyedia publik (LRCLIB, Caption YouTube,
                            Lyrics.ovh) dan hanya disimpan sementara di perangkat Anda. Impor berkas
                            CSV/JSON/M3U/TXT diproses 100% secara lokal.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

const KlyxConnectSettingsSection: React.FC = () => {
  const [qrOpen, setQrOpen] = useState(false);
  const [session, setSession] = useState<QrLoginSession | null>(null);
  const [copiedPairCode, setCopiedPairCode] = useState(false);

  const handleOpenOrRefreshQr = () => {
    triggerHaptic(6);
    setSession(createQrLoginSession());
    setQrOpen(true);
    setCopiedPairCode(false);
  };

  const matrix = session ? buildQrVisualMatrix(session.deepLinkUrl, 21) : null;

  return (
    <section className="space-y-3">
      <h3 className="px-1 text-sm font-semibold text-white/90">
        ReFourX Connect &amp; QR Quick Login
      </h3>
      <div className="rounded-xl bg-[#181818] border border-white/[0.06] divide-y divide-white/[0.06]">
        <div className="px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Smartphone className="w-4 h-4 text-[#C4F135] shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">Perangkat Aktif: {getDefaultConnectDeviceName()}</p>
              <p className="text-xs text-white/50">
                Hubungkan pemutaran lintas perangkat atau pindai QR untuk masuk cepat di TV / Desktop
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleOpenOrRefreshQr}
            className="h-9 px-3.5 rounded-lg bg-[#242424] hover:bg-[#2E2E2E] border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5 text-[#C4F135]" />
            <span>{qrOpen ? 'Perbarui QR' : 'Tampilkan QR'}</span>
          </button>
        </div>

        {qrOpen && session && matrix && (
          <div className="px-5 py-4 flex flex-col sm:flex-row items-center gap-4 bg-[#131313]">
            <div className="p-2.5 rounded-xl bg-white shrink-0" aria-label={`Kode QR ReFourX Connect ${session.pairingCode}`}>
              <svg
                viewBox={`0 0 ${matrix.length} ${matrix.length}`}
                className="w-28 h-28 block"
                role="img"
                aria-label={`QR Pairing ${session.pairingCode}`}
              >
                <rect width={matrix.length} height={matrix.length} fill="#FFFFFF" />
                {matrix.map((row, r) =>
                  row.map((on, c) =>
                    on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#090909" /> : null
                  )
                )}
              </svg>
            </div>

            <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
              <p className="text-[11px] uppercase tracking-wider font-semibold text-white/50">
                Kode Pemasangan Cepat (3 menit)
              </p>
              <p className="font-mono text-2xl font-extrabold tracking-[0.22em] text-[#C4F135]">
                {session.pairingCode}
              </p>
              <p className="text-xs text-white/55 leading-relaxed">
                Buka aplikasi ReFourX di ponsel lalu pindai kode QR atau masukkan kode pemasangan ini untuk meneruskan sesi tanpa mengetik kata sandi.
              </p>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(session.pairingCode).catch(() => {});
                    setCopiedPairCode(true);
                    window.setTimeout(() => setCopiedPairCode(false), 1800);
                  }}
                  className="h-8 px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-white cursor-pointer"
                >
                  {copiedPairCode ? 'Kode Disalin' : 'Salin Kode'}
                </button>
                <button
                  type="button"
                  onClick={() => setQrOpen(false)}
                  className="h-8 px-3 rounded-lg text-xs text-white/55 hover:text-white cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

const WidgetEcosystemSettingsSection: React.FC<{ isDesktop: boolean }> = ({ isDesktop }) => {
  const snapshot = useWidgetSnapshot();
  const [widgetPrefs, updateWidgetPrefs] = useWidgetPrefs();
  const [electronMiniOpen, setElectronMiniOpen] = useState(false);

  useEffect(() => {
    if (!isDesktop || !window.taktDesktop?.getMiniWidgetOpen) return;
    let active = true;
    void window.taktDesktop
      .getMiniWidgetOpen()
      .then((open) => {
        if (active) setElectronMiniOpen(Boolean(open));
      })
      .catch(() => {});
    const unsub = window.taktDesktop.onMiniWidgetVisibilityChange?.((open) => {
      setElectronMiniOpen(Boolean(open));
    });
    return () => {
      active = false;
      unsub?.();
    };
  }, [isDesktop]);

  const miniWidgetActive = isDesktop ? electronMiniOpen : widgetPrefs.desktopMiniWidgetEnabled;

  const handleToggleMiniWidget = () => {
    triggerHaptic(6);
    const next = !miniWidgetActive;
    updateWidgetPrefs({ desktopMiniWidgetEnabled: next });
    if (isDesktop && window.taktDesktop?.setMiniWidgetOpen) {
      void window.taktDesktop
        .setMiniWidgetOpen(next)
        .then((ok) => setElectronMiniOpen(Boolean(ok && next)))
        .catch(() => {});
    }
  };

  const handleOpacityChange = (val: number) => {
    const clamped = Math.max(0.65, Math.min(1, val));
    updateWidgetPrefs({ desktopMiniWidgetOpacity: clamped });
    if (isDesktop && window.taktDesktop?.setMiniWidgetOpacity) {
      void window.taktDesktop.setMiniWidgetOpacity(clamped).catch(() => {});
    }
  };

  const triggerPreviewAction = (
    action: 'ACTION_PREV' | 'ACTION_PLAY_PAUSE' | 'ACTION_NEXT' | 'ACTION_SUMMON_X' | 'ACTION_PLAY_MOOD',
    moodId?: WidgetQuickMoodId
  ) => {
    triggerHaptic(5);
    dispatchWidgetAction({
      action,
      moodId,
      source: 'web_preview',
      timestamp: Date.now(),
    });
  };

  const coverSrc = snapshot.artworkThumbnailBase64
    ? snapshot.artworkThumbnailBase64.startsWith('data:')
      ? snapshot.artworkThumbnailBase64
      : `data:image/jpeg;base64,${snapshot.artworkThumbnailBase64}`
    : snapshot.artworkUrl || '';

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <h3 className="text-sm font-semibold text-white/90">
          Ekosistem Widget &amp; Mini-Player
        </h3>
        <span className="font-mono text-[11px] text-white/45">
          Event-Driven · Ctrl+Shift+X
        </span>
      </div>

      <div className="rounded-xl bg-[#181818] border border-white/[0.06] divide-y divide-white/[0.06]">
        {/* Desktop Floating Mini-Widget toggle */}
        <div className="px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Monitor className="w-4 h-4 text-[#C4F135] shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">
                {isDesktop ? 'Mini-Widget Desktop Melayang (Always-on-Top)' : 'Pratinjau Mini-Widget Melayang'}
              </p>
              <p className="text-xs text-white/50">
                {isDesktop
                  ? 'Jendela transparan tanpa bingkai di atas aplikasi lain, sinkron real-time dengan ReFourX'
                  : 'Tampilkan mini-player melayang yang dapat digeser langsung di layar browser'}
              </p>
            </div>
          </div>
          <ToggleSwitch
            checked={miniWidgetActive}
            onChange={handleToggleMiniWidget}
            label="Mini-Widget Melayang"
          />
        </div>

        {/* Mini-Widget Lyrics & Native Sync toggles */}
        <div className="px-5 py-4 space-y-3.5">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-medium text-white">Tampilkan Lirik Aktif di Mini-Widget</p>
              <p className="text-[11px] text-white/45">
                Menampilkan baris lirik sinkron yang sedang berjalan di bawah kontrol pemutar
              </p>
            </div>
            <ToggleSwitch
              checked={widgetPrefs.desktopMiniWidgetShowLyrics}
              onChange={() =>
                updateWidgetPrefs({
                  desktopMiniWidgetShowLyrics: !widgetPrefs.desktopMiniWidgetShowLyrics,
                })
              }
              label="Lirik di Mini-Widget"
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-medium text-white">Sinkronkan Lirik &amp; Aura ke Widget Native</p>
              <p className="text-[11px] text-white/45">
                Hemat baterai: hanya mendorong pembaruan saat lagu, play/pause, atau bait lirik berpindah
              </p>
            </div>
            <ToggleSwitch
              checked={widgetPrefs.syncLyricsToNativeWidgets}
              onChange={() =>
                updateWidgetPrefs({
                  syncLyricsToNativeWidgets: !widgetPrefs.syncLyricsToNativeWidgets,
                })
              }
              label="Sinkronisasi Widget Native"
            />
          </div>

          <div className="pt-1 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-white/75">Opasitas Mini-Widget</span>
              <span className="font-mono tabular-nums text-[#C4F135]">
                {Math.round(widgetPrefs.desktopMiniWidgetOpacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={65}
              max={100}
              step={1}
              value={Math.round(widgetPrefs.desktopMiniWidgetOpacity * 100)}
              onChange={(e) => handleOpacityChange(Number(e.target.value) / 100)}
              aria-label="Opasitas Mini-Widget"
              className="w-full accent-[#C4F135] cursor-pointer"
            />
          </div>
        </div>

        {/* Live Interactive Previews of all 3 Home Screen Widget Variants */}
        <div className="px-5 py-4 space-y-4 bg-[#131513]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <LayoutGrid className="w-4 h-4 text-[#C4F135]" />
              <p className="text-xs font-semibold uppercase tracking-wider text-white/80">
                Pratinjau Langsung 3 Widget Layar Beranda
              </p>
            </div>
            <button
              type="button"
              onClick={() => triggerPreviewAction('ACTION_SUMMON_X')}
              className="h-8 px-3 rounded-lg bg-[#C4F135] text-[#0B0F0C] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:brightness-105"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>Uji Mic X</span>
            </button>
          </div>

          {/* Widget 1: Pemutar + Mic X (4x1 / 4x2) */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-white/50">
              1. Widget Pemutar + Panggil X (4×1 &amp; 4×2)
            </p>
            <div className="rounded-2xl border border-white/10 bg-[#0B0F0C] p-3 flex items-center gap-3">
              {coverSrc ? (
                <img
                  src={coverSrc}
                  alt={snapshot.title}
                  className="w-12 h-12 rounded-xl object-cover border border-white/10 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-[#151C17] border border-white/10 flex items-center justify-center shrink-0">
                  <Music2 className="w-5 h-5 text-[#C4F135]" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-white truncate">{snapshot.title}</p>
                <p className="text-xs text-white/55 truncate">
                  {snapshot.voiceListening ? 'Asisten X mendengarkan...' : snapshot.artist}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => triggerPreviewAction('ACTION_PREV')}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-white/80 hover:bg-white/10 cursor-pointer"
                  aria-label="Preview Lagu Sebelumnya"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => triggerPreviewAction('ACTION_PLAY_PAUSE')}
                  className="w-10 h-10 rounded-xl bg-[#171F1A] border border-white/10 flex items-center justify-center text-white hover:bg-[#222D26] cursor-pointer"
                  aria-label="Preview Putar atau Jeda"
                >
                  {snapshot.isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current translate-x-[1px]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => triggerPreviewAction('ACTION_NEXT')}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-white/80 hover:bg-white/10 cursor-pointer"
                  aria-label="Preview Lagu Berikutnya"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => triggerPreviewAction('ACTION_SUMMON_X')}
                  className="w-10 h-10 ml-1 rounded-xl bg-[#C4F135] text-[#0B0F0C] flex items-center justify-center font-bold cursor-pointer hover:brightness-105"
                  aria-label="Preview Panggil Mic X"
                >
                  <Mic className="w-4 h-4 stroke-[2.4]" />
                </button>
              </div>
            </div>
          </div>

          {/* Grid for Widget 2 (Lyrics & Aura 4x2) + Widget 3 (Quick Mood 2x2) */}
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            {/* Widget 2: Lirik & Aura Live (4x2) */}
            <div className="md:col-span-3 space-y-1.5">
              <p className="text-[11px] font-medium text-white/50">
                2. Widget Lirik &amp; Aura Live (4×2)
              </p>
              <div
                className="rounded-2xl border border-white/10 p-3.5 min-h-[144px] flex flex-col justify-between"
                style={{
                  background: `linear-gradient(145deg, rgba(${snapshot.auraRgb || '196, 241, 53'}, 0.22), #0B0F0C 72%)`,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold text-white/75 truncate">
                    {snapshot.title} · {snapshot.artist}
                  </p>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => triggerPreviewAction('ACTION_PLAY_PAUSE')}
                      className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center text-white cursor-pointer"
                      aria-label="Putar Jeda Lirik Widget"
                    >
                      {snapshot.isPlaying ? (
                        <Pause className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerPreviewAction('ACTION_SUMMON_X')}
                      className="w-7 h-7 rounded-lg bg-[#C4F135] text-[#0B0F0C] flex items-center justify-center cursor-pointer"
                      aria-label="Panggil Mic X dari Widget Lirik"
                    >
                      <Mic className="w-3.5 h-3.5 stroke-[2.4]" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1 py-2">
                  {snapshot.prevLyricLine && (
                    <p className="text-xs text-white/45 truncate">{snapshot.prevLyricLine}</p>
                  )}
                  <p
                    className="text-sm font-bold leading-snug line-clamp-2"
                    style={{ color: snapshot.accentHex || '#C4F135' }}
                  >
                    {snapshot.activeLyricLine || 'Lirik sinkron tampil otomatis saat tersedia'}
                  </p>
                  {snapshot.nextLyricLine && (
                    <p className="text-xs text-white/55 truncate">{snapshot.nextLyricLine}</p>
                  )}
                </div>
              </div>
            </div>

            {/* Widget 3: Quick Mood 2x2 */}
            <div className="md:col-span-2 space-y-1.5">
              <p className="text-[11px] font-medium text-white/50">
                3. Widget Quick Mood (2×2)
              </p>
              <div className="rounded-2xl border border-white/10 bg-[#0B0F0C] p-2.5 min-h-[144px] grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => triggerPreviewAction('ACTION_PLAY_MOOD', 'favorites')}
                  className="rounded-xl bg-[#151C17] border border-white/[0.08] p-2.5 flex flex-col items-center justify-center gap-1 hover:bg-[#1D2720] cursor-pointer"
                >
                  <Heart className="w-4 h-4 text-[#C4F135]" />
                  <span className="text-[11px] font-semibold text-white">Favorit</span>
                </button>
                <button
                  type="button"
                  onClick={() => triggerPreviewAction('ACTION_PLAY_MOOD', 'santai')}
                  className="rounded-xl bg-[#151C17] border border-white/[0.08] p-2.5 flex flex-col items-center justify-center gap-1 hover:bg-[#1D2720] cursor-pointer"
                >
                  <Music2 className="w-4 h-4 text-white" />
                  <span className="text-[11px] font-semibold text-white">Mix Santai</span>
                </button>
                <button
                  type="button"
                  onClick={() => triggerPreviewAction('ACTION_PLAY_MOOD', 'fokus')}
                  className="rounded-xl bg-[#151C17] border border-white/[0.08] p-2.5 flex flex-col items-center justify-center gap-1 hover:bg-[#1D2720] cursor-pointer"
                >
                  <Headphones className="w-4 h-4 text-white" />
                  <span className="text-[11px] font-semibold text-white">Mode Fokus</span>
                </button>
                <button
                  type="button"
                  onClick={() => triggerPreviewAction('ACTION_SUMMON_X')}
                  className="rounded-xl bg-[#C4F135] p-2.5 flex flex-col items-center justify-center gap-1 text-[#0B0F0C] hover:brightness-105 cursor-pointer"
                >
                  <Mic className="w-4 h-4 stroke-[2.4]" />
                  <span className="text-[11px] font-bold">Panggil X</span>
                </button>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-white/45 leading-relaxed">
            Android &amp; iOS: tahan layar beranda lalu pilih <strong className="text-white/75">Widget → ReFourX</strong>.
            Di Windows Desktop, tekan <strong className="text-white/75">Ctrl + Shift + X</strong> kapan saja untuk memanggil Asisten X langsung dari latar belakang.
          </p>
        </div>
      </div>
    </section>
  );
};
