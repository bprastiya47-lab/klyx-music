import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BatteryCharging,
  HardDrive,
  Info,
  Palette,
  Sliders,
  X,
} from 'lucide-react';
import {
  triggerHaptic,
  type AppPreferences,
} from '../utils/appPreferences';
import { formatBytes } from '../utils/dataTracker';
import { isIgnoringAndroidBatteryOptimizations } from '../lib/mediaLifecycle';
import { fetchSourceDiagnostics } from '../services/sources/registry';
import type { SourceDiagnosticItem } from '../services/sources/types';
import { isDesktopElectronRuntime } from '../lib/api';
import { isNativeAndroidPlayerAvailable } from '../player/engine/nativeAndroid';
import { useAuthState } from '../services/auth/authState';
import { evaluateAllFeatureAccess } from '../services/auth/featureAccess';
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
  hasWhisperDownloadConsent,
  loadSavedWhisperModel,
} from '../services/lyrics/transcribeClient';
import { loadKidsModeConfig } from '../services/kidsMode';
import { loadPrivateSourceConfig } from '../services/privateSource';
import { APP_VERSION } from '../brand/brand';
import {
  checkForAppUpdateNow,
  clearTemporarySafeCaches,
  estimateAppStorage,
  getInstalledAppVersion,
  type AppVersionManifest,
  type StorageUsageEstimate,
} from '../services/autoUpdater';
import { checkAndRequestPersistentStorage } from '../services/storagePersistence';
import { writeSafeStorage } from '../utils/safeStorage';
import { PWAInstallButton } from './PWAInstallButton';
import { AudioDspTab } from './settings/AudioDspTab';
import { BatteryPerfTab } from './settings/BatteryPerfTab';
import { SourcesOfflineTab } from './settings/SourcesOfflineTab';
import { AppearancePrivacyTab } from './settings/AppearancePrivacyTab';
import { AboutDiagnosticsTab } from './settings/AboutDiagnosticsTab';
import { useI18n } from '../i18n';

export type SettingsTabId = 'audio' | 'battery' | 'sources' | 'appearance' | 'about';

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
  onOpenWhatsNew?: () => void;
  onOpenSourceStatus?: () => void;
  onOpenEq?: () => void;
  onOpenBooster?: () => void;
  onOpenProfile?: () => void;
  onSimulateBirthday?: () => void;
  onShowToast?: (message: string) => void;
  onToggleUltraBatterySaver?: (enabled: boolean) => void;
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

const SETTINGS_TABS: ReadonlyArray<{
  id: SettingsTabId;
  label: string;
  summary: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'audio',
    label: 'Audio & DSP',
    summary: 'Kualitas Audio, Crossfade, Mode Audio / Video Bawaan, Equalizer & Booster',
    Icon: Sliders,
  },
  {
    id: 'battery',
    label: 'Baterai & Performa',
    summary: 'Mode Ultra Hemat Baterai & Panduan Optimasi Baterai OEM Android',
    Icon: BatteryCharging,
  },
  {
    id: 'sources',
    label: 'Sumber & Offline',
    summary: 'Sumber Pribadi, Model Transkripsi Whisper, Penyimpanan Offline & Cache',
    Icon: HardDrive,
  },
  {
    id: 'appearance',
    label: 'Tampilan & Privasi',
    summary: 'Animasi Tema Hidup (Miniature Live Palette + Vector Figure Canvas), Mode Anak & Privasi',
    Icon: Palette,
  },
  {
    id: 'about',
    label: 'Tentang',
    summary: 'Versi, Pembaruan, Diagnostik Sumber & Lanjutan',
    Icon: Info,
  },
];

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
  onOpenWhatsNew,
  onOpenSourceStatus,
  onOpenEq,
  onOpenBooster,
  onOpenProfile,
  onSimulateBirthday,
  onShowToast,
  onToggleUltraBatterySaver,
  boostPercent = 100,
  initialFocusSection = null,
  playbackDiagnostics,
}) => {
  const { t } = useI18n();
  const limitBytes = preferences.offlineLimitMb * 1024 * 1024;
  const offlineUsagePct = Math.min(100, Math.round((offlineUsedBytes / Math.max(1, limitBytes)) * 100));

  const authState = useAuthState();
  const [activeSettingsTab, setActiveSettingsTab] = useState<SettingsTabId>('audio');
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
  const [updateCheckStatus, setUpdateCheckStatus] = useState<
    'idle' | 'available' | 'up-to-date' | 'offline' | 'error'
  >('idle');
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
      setActiveSettingsTab('about');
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

  const handleCopyAuthDiagnostics = () => {
    if (!authDiag) return;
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
    navigator.clipboard?.writeText(JSON.stringify(diagPayload, null, 2)).catch(() => {});
    setAuthDiagCopied(true);
    window.setTimeout(() => setAuthDiagCopied(false), 1800);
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
    writeSafeStorage('takt_kids_mode_v1', JSON.stringify({ ...prev, enabled: next }));
  };

  const activeTabMeta = SETTINGS_TABS.find((t) => t.id === activeSettingsTab) ?? SETTINGS_TABS[0];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="klyx-settings-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-[85] bg-[#0B0F0C] flex flex-col overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Pengaturan Aplikasi & Audio ReFourX"
        >
          {/* Sticky Header */}
          <header
            className="shrink-0 px-5 pb-0 border-b border-white/[0.08] bg-[#0F1410]/95 backdrop-blur-xl space-y-3"
            style={{ paddingTop: 'max(14px, env(safe-area-inset-top, 14px))' }}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup Pengaturan"
                  className="w-10 h-10 rounded-full bg-[#121713] border border-white/[0.08] hover:bg-[#171D19] text-[#F4F7F4] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
                <h2 className="font-display text-xl font-bold tracking-tight text-[#F4F7F4]">
                  {t('settings.title')}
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
                    className="h-9 px-3.5 rounded-full bg-[#121713] border border-white/[0.08] hover:bg-[#171D19] text-xs font-semibold text-[#F4F7F4] whitespace-nowrap cursor-pointer"
                  >
                    Profil &amp; Akun
                  </button>
                )}
                <PWAInstallButton />
              </div>
            </div>

            {/* 5-Tab Strip with Precision 2px #C4F135 Bottom Underline */}
            <nav
              aria-label="Kategori Pengaturan"
              className="flex items-center gap-1 overflow-x-auto no-scrollbar"
            >
              {SETTINGS_TABS.map((tab) => {
                const isSelected = activeSettingsTab === tab.id;
                const TabIcon = tab.Icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(5);
                      setActiveSettingsTab(tab.id);
                    }}
                    className={`relative min-h-[44px] px-3.5 text-xs font-bold whitespace-nowrap inline-flex items-center gap-2 shrink-0 transition-colors cursor-pointer border-b-2 ${
                      isSelected
                        ? 'border-[#C4F135] text-[#F4F7F4]'
                        : 'border-transparent text-[#8E9690] hover:text-[#F4F7F4]'
                    }`}
                  >
                    <TabIcon className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-[#C4F135]' : ''}`} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>
          </header>

          {/* Main Scrollable Active Category */}
          <div className="flex-1 overflow-y-auto no-scrollbar px-4 sm:px-6 py-5 pb-20">
            <div className="max-w-2xl mx-auto space-y-6">
              <p className="px-1 font-mono text-[11px] text-[#8E9690]">{activeTabMeta.summary}</p>

              {activeSettingsTab === 'audio' && (
                <AudioDspTab
                  preferences={preferences}
                  onUpdatePreferences={onUpdatePreferences}
                  onClose={onClose}
                  onOpenEq={onOpenEq}
                  onOpenBooster={onOpenBooster}
                  boostPercent={boostPercent}
                />
              )}

              {activeSettingsTab === 'battery' && (
                <BatteryPerfTab
                  preferences={preferences}
                  onUpdatePreferences={onUpdatePreferences}
                  extraDataSaver={extraDataSaver}
                  onToggleExtraDataSaver={onToggleExtraDataSaver}
                  sessionBytes={sessionBytes}
                  isNativeAndroid={isNativeAndroid}
                  ignoringBatteryOpt={ignoringBatteryOpt}
                  onToggleUltraBatterySaver={onToggleUltraBatterySaver}
                />
              )}

              {activeSettingsTab === 'sources' && (
                <SourcesOfflineTab
                  preferences={preferences}
                  onUpdatePreferences={onUpdatePreferences}
                  offlineUsedBytes={offlineUsedBytes}
                  offlineUsagePct={offlineUsagePct}
                  privateSrc={privateSrc}
                  savedWhisperModel={savedWhisperModel}
                  whisperDownloaded={whisperDownloaded}
                  whisperNotice={whisperNotice}
                  onSetWhisperNotice={setWhisperNotice}
                  backupStatus={backupStatus}
                  wrappedTotalMinutes={wrappedSummary.totalMinutes}
                  onQuickEncryptedBackup={handleQuickEncryptedBackup}
                  storageEstimate={storageEstimate}
                  cacheNotice={cacheNotice}
                  clearingCache={clearingCache}
                  onClearTempCacheNow={handleClearTempCacheNow}
                  isNativeAndroid={isNativeAndroid}
                />
              )}

              {activeSettingsTab === 'appearance' && (
                <AppearancePrivacyTab
                  preferences={preferences}
                  onUpdatePreferences={onUpdatePreferences}
                  kidsEnabled={kidsEnabled}
                  onToggleKidsMode={handleToggleKidsMode}
                  onNotify={(msg) => setCacheNotice(msg)}
                  onClose={onClose}
                  onSimulateBirthday={onSimulateBirthday}
                  onReplayIntro={onReplayIntro}
                  isDesktop={isDesktop}
                />
              )}

              {activeSettingsTab === 'about' && (
                <AboutDiagnosticsTab
                  preferences={preferences}
                  onUpdatePreferences={onUpdatePreferences}
                  onClose={onClose}
                  onReplayIntro={onReplayIntro}
                  onOpenWhatsNew={onOpenWhatsNew}
                  onOpenSourceStatus={onOpenSourceStatus}
                  onNotify={(msg) => {
                    setCacheNotice(msg);
                    onShowToast?.(msg);
                  }}
                  isDesktop={isDesktop}
                  isNativeAndroid={isNativeAndroid}
                  installedVersion={installedVersion}
                  updateChecking={updateChecking}
                  updateCheckStatus={updateCheckStatus}
                  latestUpdateManifest={latestUpdateManifest}
                  onCheckUpdateNow={handleCheckUpdateNow}
                  advancedOpen={advancedOpen}
                  onToggleAdvancedOpen={() => setAdvancedOpen((v) => !v)}
                  expLyricsEnabled={expLyricsEnabled}
                  onToggleExpLyrics={() => {
                    const next = !expLyricsEnabled;
                    setExperimentalLyricProvidersEnabled(next);
                    setExpLyricsEnabled(next);
                    setBackupStatus(
                      next
                        ? 'Penyedia lirik eksperimental diaktifkan.'
                        : 'Penyedia lirik eksperimental dinonaktifkan.'
                    );
                  }}
                  diagLoading={diagLoading}
                  diagItems={diagItems}
                  onRunDiagnostics={handleRunDiagnostics}
                  diagCopied={diagCopied}
                  onSetDiagCopied={setDiagCopied}
                  authDiag={authDiag}
                  authDiagCopied={authDiagCopied}
                  onCopyAuthDiagnostics={handleCopyAuthDiagnostics}
                  playbackDiagnostics={playbackDiagnostics}
                />
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
