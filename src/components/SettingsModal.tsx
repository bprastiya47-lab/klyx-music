import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BatteryCharging,
  HardDrive,
  Info,
  Palette,
  Sliders,
  User,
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
  onReplayOnboarding?: () => void;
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
  onReplayOnboarding,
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
  const tabBtnRefs = useRef<Partial<Record<SettingsTabId, HTMLButtonElement | null>>>({});

  useEffect(() => {
    if (!open) return;
    const btn = tabBtnRefs.current[activeSettingsTab];
    if (btn && typeof btn.scrollIntoView === 'function') {
      btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [open, activeSettingsTab]);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagItems, setDiagItems] = useState<SourceDiagnosticItem[]>([]);
  const [diagCopied, setDiagCopied] = useState(false);
  const [authDiag, setAuthDiag] = useState<AuthDiagnosticsSnapshot | null>(null);
  const [authDiagCopied, setAuthDiagCopied] = useState(false);
  const [ignoringBatteryOpt, setIgnoringBatteryOpt] = useState<boolean>(true);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [backupPromptOpen, setBackupPromptOpen] = useState(false);
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupPassError, setBackupPassError] = useState<string | null>(null);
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
    setBackupPassphrase('');
    setBackupPassError(null);
    setBackupPromptOpen(true);
  };

  const handleConfirmEncryptedBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPass = backupPassphrase.trim();
    if (cleanPass.length < 10) {
      setBackupPassError('Gunakan kata sandi pribadi minimal 10 karakter agar cadangan aman.');
      return;
    }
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
        cleanPass
      );
      const blob = new Blob([JSON.stringify(enc, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.download = `refourx-cadangan-${Date.now()}.takt.json`;
      a.href = url;
      a.click();
      URL.revokeObjectURL(url);
      setBackupPassphrase('');
      setBackupPassError(null);
      setBackupPromptOpen(false);
      setBackupStatus('Cadangan terenkripsi dengan sandi pribadimu berhasil diunduh.');
    } catch {
      setBackupPassError('Gagal membuat cadangan terenkripsi.');
    }
  };

  const handleToggleKidsMode = () => {
    const next = !kidsEnabled;
    setKidsEnabled(next);
    const prev = loadKidsModeConfig();
    writeSafeStorage('takt_kids_mode_v1', JSON.stringify({ ...prev, enabled: next }));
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
          className="fixed inset-0 z-[85] bg-[var(--klyx-bg-base,#0B0F0C)] transition-colors duration-300 flex flex-col overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Pengaturan Aplikasi & Audio ReFourX"
        >
          {/* Sticky Header — Full-Width Edge-to-Edge Canvas */}
          <header
            className="shrink-0 border-b border-white/[0.08] bg-[var(--klyx-bg-base,#0B0F0C)]/95 backdrop-blur-xl transition-colors duration-300"
            style={{ paddingTop: 'max(14px, env(safe-area-inset-top, 14px))' }}
          >
            <div className="w-full px-4 sm:px-6 lg:px-8 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Tutup Pengaturan"
                    className="w-9 h-9 rounded-full hover:bg-white/[0.08] text-[#F4F7F4] flex items-center justify-center transition-colors cursor-pointer"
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
                      className="h-9 px-4 rounded-full bg-[#121713] border border-white/[0.12] hover:bg-[#171D19] text-xs font-semibold text-[#F4F7F4] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      <User className="w-3.5 h-3.5 text-[#A1A8A3]" />
                      <span>Profil &amp; Akun</span>
                    </button>
                  )}
                  <PWAInstallButton />
                </div>
              </div>

              {/* 5-Tab Strip with Precision 2px #C4F135 Bottom Underline */}
              <nav
                aria-label="Kategori Pengaturan"
                className="flex items-center gap-2 overflow-x-auto no-scrollbar"
              >
                {SETTINGS_TABS.map((tab) => {
                  const isSelected = activeSettingsTab === tab.id;
                  const TabIcon = tab.Icon;
                  return (
                    <button
                      key={tab.id}
                      ref={(el) => {
                        tabBtnRefs.current[tab.id] = el;
                      }}
                      type="button"
                      onClick={() => {
                        triggerHaptic(5);
                        setActiveSettingsTab(tab.id);
                      }}
                      className={`relative min-h-[44px] px-3.5 text-xs font-semibold whitespace-nowrap inline-flex items-center gap-2 shrink-0 transition-colors cursor-pointer border-b-2 ${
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
            </div>
          </header>

          {/* Main Scrollable Active Category — Full-Width Edge-to-Edge */}
          <div className="flex-1 overflow-y-auto no-scrollbar px-4 sm:px-6 lg:px-8 py-6 pb-20">
            <div className="w-full space-y-6">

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
                  onReplayOnboarding={onReplayOnboarding}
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

          {/* Secure User-Passphrase Dialog for Encrypted Local Backup (Zero Hardcoded Secret) */}
          {backupPromptOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Sandi Enkripsi Cadangan Pustaka"
              className="fixed inset-0 z-[95] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
              onClick={() => {
                setBackupPromptOpen(false);
                setBackupPassphrase('');
                setBackupPassError(null);
              }}
            >
              <form
                onSubmit={(e) => void handleConfirmEncryptedBackup(e)}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md rounded-2xl bg-[#121613] border border-white/[0.12] p-5 space-y-4 shadow-2xl"
              >
                <div className="space-y-1">
                  <h3 className="font-display text-base font-bold text-[#F4F7F4]">
                    Buat Sandi Cadangan Terenkripsi
                  </h3>
                  <p className="text-xs text-[#8E9690] leading-relaxed">
                    Cadangan dienkripsi AES-256-GCM (PBKDF2 310.000 iterasi) menggunakan sandi pribadimu sendiri. Simpan sandi ini baik-baik untuk memulihkan cadangan.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="rfx-backup-passphrase" className="text-xs font-semibold text-[#C8D0CA] block">
                    Kata Sandi Pribadi (min. 10 karakter)
                  </label>
                  <input
                    id="rfx-backup-passphrase"
                    type="password"
                    autoFocus
                    autoComplete="new-password"
                    value={backupPassphrase}
                    onChange={(e) => {
                      setBackupPassphrase(e.target.value);
                      if (backupPassError) setBackupPassError(null);
                    }}
                    placeholder="Masukkan sandi kuat minimal 10 karakter..."
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F0C] border border-white/[0.12] text-xs text-[#F4F7F4] placeholder:text-[#636C66] focus:outline-none focus:border-[#C4F135]"
                  />
                  {backupPassError && (
                    <p className="text-[11px] font-medium text-[#F59E0B]">{backupPassError}</p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setBackupPromptOpen(false);
                      setBackupPassphrase('');
                      setBackupPassError(null);
                    }}
                    className="h-9 px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-[#C8D0CA] cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="h-9 px-4 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold cursor-pointer"
                  >
                    Enkripsi &amp; Unduh
                  </button>
                </div>
              </form>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
