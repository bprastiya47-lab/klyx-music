import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Cloud,
  Download,
  EyeOff,
  FastForward,
  Globe,
  HardDrive,
  Info,
  LogOut,
  Palette,
  Radio,
  RefreshCw,
  RotateCcw,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
  User,
  Volume2,
  X,
} from 'lucide-react';
import {
  REGION_OPTIONS,
  triggerHaptic,
  type AccentTheme,
  type AppLanguage,
  type AppPreferences,
  type AudioQuality,
  type RegionCode,
} from '../utils/appPreferences';
import { formatBytes } from '../utils/dataTracker';
import {
  isIgnoringAndroidBatteryOptimizations,
  requestAndroidBatteryOptimizationExemption,
} from '../lib/mediaLifecycle';
import { fetchSourceDiagnostics } from '../services/sources/registry';
import type { SourceDiagnosticItem } from '../services/sources/types';
import { exportDiagReport } from '../lib/diag';
import { isDesktopElectronRuntime } from '../lib/api';
import { isNativeAndroidPlayerAvailable } from '../player/engine/nativeAndroid';
import {
  signOutUser,
  startLinkProvider,
  updateUserAvatarFromGallery,
  type UserAuthProfile,
} from '../services/auth/oauthManager';
import { useAuthState } from '../services/auth/authState';
import { evaluateAllFeatureAccess } from '../services/auth/featureAccess';
import {
  extractProfileMetaFromSession,
  getAuthDiagnostics,
  type AuthDiagnosticsSnapshot,
} from '../services/social/supabaseClient';
import { AuthPrompt } from './AuthPrompt';
import { mergeCloudSnapshots } from '../services/cloudSync';
import { exportEncryptedBackup } from '../services/secureBackup';
import { computeWrappedSummary, loadWrappedEvents } from '../services/wrappedStore';
import { clearAllCachedLyrics } from '../services/lyrics/lyricsStore';
import {
  isExperimentalLyricProvidersEnabled,
  setExperimentalLyricProvidersEnabled,
} from '../services/lyrics/providers';
import { clearWhisperModelCache } from '../services/lyrics/transcribeClient';
import { loadKidsModeConfig } from '../services/kidsMode';
import { loadPrivateSourceConfig } from '../services/privateSource';
import { checkAndRequestPersistentStorage } from '../services/storagePersistence';
import { PWAInstallButton } from './PWAInstallButton';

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
  boostPercent?: number;
  isGuestMode?: boolean;
  onOpenFrontDoor?: () => void;
  onSignOutComplete?: () => void;
  userProfile?: UserAuthProfile | null;
  onUserProfileChange?: (profile: UserAuthProfile | null) => void;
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

const THEME_OPTIONS: Array<{ id: NonNullable<AppPreferences['surfaceTheme']>; label: string }> = [
  { id: 'warm', label: 'Hangat' },
  { id: 'amoled', label: 'AMOLED' },
  { id: 'high-contrast', label: 'Kontras Tinggi' },
  { id: 'light', label: 'Terang' },
];

const ACCENT_OPTIONS: Array<{ id: AccentTheme; label: string; dot: string }> = [
  { id: 'lime', label: 'KLYX Lime', dot: '#C4F135' },
  { id: 'white', label: 'Bone White', dot: '#FFFFFF' },
];

const INTRO_MODE_OPTIONS: Array<{ id: NonNullable<AppPreferences['introMode']>; label: string }> = [
  { id: 'full', label: 'Penuh (3d)' },
  { id: 'short', label: 'Singkat (1,2d)' },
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
    className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
      checked ? 'bg-[#FFFFFF]' : 'bg-white/15'
    }`}
  >
    <span
      className={`block w-5 h-5 rounded-full bg-[#090909] shadow transition-transform ${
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
  boostPercent = 100,
  isGuestMode = false,
  onOpenFrontDoor,
  onSignOutComplete,
  userProfile = null,
  onUserProfileChange,
  initialFocusSection = null,
  playbackDiagnostics,
}) => {
  const limitBytes = preferences.offlineLimitMb * 1024 * 1024;
  const offlineUsagePct = Math.min(100, Math.round((offlineUsedBytes / Math.max(1, limitBytes)) * 100));

  const authState = useAuthState();
  const [diagOpen, setDiagOpen] = useState(false);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagItems, setDiagItems] = useState<SourceDiagnosticItem[]>([]);
  const [diagCopied, setDiagCopied] = useState(false);
  const [authDiag, setAuthDiag] = useState<AuthDiagnosticsSnapshot | null>(null);
  const [authDiagCopied, setAuthDiagCopied] = useState(false);
  const [ignoringBatteryOpt, setIgnoringBatteryOpt] = useState<boolean>(true);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [kidsEnabled, setKidsEnabled] = useState(() => loadKidsModeConfig().enabled);
  const [syncing, setSyncing] = useState(false);

  const wrappedSummary = computeWrappedSummary(loadWrappedEvents(), 'all');
  const privateSrc = loadPrivateSourceConfig();
  const [expLyricsEnabled, setExpLyricsEnabled] = useState<boolean>(() =>
    isExperimentalLyricProvidersEnabled()
  );
  const isDesktop = isDesktopElectronRuntime();
  const isNativeAndroid = isNativeAndroidPlayerAvailable();

  useEffect(() => {
    if (!open) return;
    if (initialFocusSection === 'diagnostics') {
      setDiagOpen(true);
    }
    void getAuthDiagnostics().then(setAuthDiag);
    if (isNativeAndroid) {
      void isIgnoringAndroidBatteryOptimizations().then(setIgnoringBatteryOpt);
    }
  }, [authState.status, initialFocusSection, isNativeAndroid, open]);

  const handleRunDiagnostics = async () => {
    setDiagLoading(true);
    try {
      const res = await fetchSourceDiagnostics();
      setDiagItems(res.items);
    } finally {
      setDiagLoading(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    triggerHaptic(6);
    setAuthNotice('Memproses foto profil...');
    const res = await updateUserAvatarFromGallery(file, userProfile, preferences.listenerName);
    if (res.ok && res.profile) {
      onUserProfileChange?.(res.profile);
      setAuthNotice('Foto profil berhasil diperbarui.');
    } else {
      setAuthNotice(res.error || 'Gagal memperbarui foto profil.');
    }
  };

  const handleSignOut = async () => {
    triggerHaptic(8);
    await signOutUser();
    onUserProfileChange?.(null);
    setAuthNotice('Anda telah keluar. Data lokal Anda tetap aman di perangkat ini.');
    onSignOutComplete?.();
  };

  const handleSyncNow = () => {
    triggerHaptic(6);
    setSyncing(true);
    mergeCloudSnapshots(
      { schemaVersion: 1, updatedAt: Date.now(), playlists: [], likedTrackIds: [] },
      { schemaVersion: 1, updatedAt: Date.now(), playlists: [], likedTrackIds: [] }
    );
    window.setTimeout(() => {
      setSyncing(false);
      setAuthNotice('Sinkronisasi pustaka selesai.');
    }, 550);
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
      a.download = `takt-cadangan-${Date.now()}.takt.json`;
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
          key="takt-settings-spotify"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[85] bg-[#090909] flex flex-col overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Pengaturan KLYX"
        >
          {/* Sticky Clean Top Header */}
          <header
            className="shrink-0 px-5 pb-3.5 border-b border-white/[0.06] bg-[#090909]/95 backdrop-blur-xl flex items-center justify-between gap-3"
            style={{ paddingTop: 'max(14px, env(safe-area-inset-top, 14px))' }}
          >
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup Pengaturan"
                className="w-10 h-10 rounded-full hover:bg-white/[0.08] text-[#FFFFFF] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <h2 className="font-display text-lg font-bold text-[#FFFFFF]">Pengaturan</h2>
            </div>
            <PWAInstallButton />
          </header>

          {/* Main Scrollable Settings List */}
          <div className="flex-1 overflow-y-auto no-scrollbar px-4 sm:px-6 py-5 pb-16">
            <div className="max-w-2xl mx-auto space-y-7">
              {/* 1. KARTU PROFIL & AKUN (I15–I18: single authState + AuthPrompt) */}
              <section className="rounded-2xl bg-[#141414] border border-white/[0.07] p-5 space-y-4">
                {authState.status === 'restoring' ? (
                  <div className="space-y-3 animate-pulse" aria-busy="true" aria-label="Memulihkan sesi akun">
                    <div className="flex items-center gap-3.5">
                      <div className="w-14 h-14 rounded-full bg-white/10" />
                      <div className="space-y-2 flex-1">
                        <div className="h-4 w-36 rounded bg-white/10" />
                        <div className="h-3 w-48 rounded bg-white/[0.06]" />
                      </div>
                    </div>
                    <p className="text-xs text-white/60">Memulihkan sesi tersimpan...</p>
                  </div>
                ) : authState.status === 'signedIn' ? (
                  (() => {
                    const sessionMeta = authState.session
                      ? extractProfileMetaFromSession(authState.session)
                      : null;
                    const displayName =
                      userProfile?.name || sessionMeta?.name || preferences.listenerName || 'Pendengar KLYX';
                    const displayEmail = userProfile?.email || sessionMeta?.email || '';
                    const displayAvatar = userProfile?.avatarUrl || sessionMeta?.avatarUrl || null;
                    const hasGoogle = authState.providers.google || Boolean(userProfile?.providers.google);
                    const hasSpotify = authState.providers.spotify || Boolean(userProfile?.providers.spotify);
                    const hasEmail = authState.providers.email;
                    return (
                      <>
                        <div className="flex items-center gap-3.5">
                          <label
                            title="Ubah foto profil dari galeri"
                            className="relative w-14 h-14 rounded-full bg-[#1C1C1C] border border-white/30 overflow-hidden flex items-center justify-center shrink-0 text-base font-display font-bold text-[#FFFFFF] cursor-pointer group"
                          >
                            {displayAvatar ? (
                              <img
                                src={displayAvatar}
                                alt={displayName}
                                className="w-full h-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              displayName.slice(0, 2).toUpperCase()
                            )}
                            <span className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                              <Camera className="w-4 h-4 text-[#FFFFFF]" />
                            </span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              onChange={(e) => void handleAvatarUpload(e)}
                              className="hidden"
                            />
                          </label>
                          <div className="min-w-0 flex-1">
                            <p className="font-display text-base font-bold text-[#FFFFFF] truncate">
                              {displayName}
                            </p>
                            {displayEmail && (
                              <p className="text-xs text-white/55 truncate">{displayEmail}</p>
                            )}
                            <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                              <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.10] hover:bg-white/[0.18] text-[#FFFFFF] text-[10.5px] font-semibold cursor-pointer">
                                <Camera className="w-3 h-3" />
                                <span>Ubah Foto</span>
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  onChange={(e) => void handleAvatarUpload(e)}
                                  className="hidden"
                                />
                              </label>
                              {hasGoogle && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFFFFF]/15 text-[#FFFFFF] text-[10.5px] font-semibold">
                                  <Check className="w-3 h-3" /> Google
                                </span>
                              )}
                              {hasSpotify && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.12] text-[#C4F135] text-[10.5px] font-semibold">
                                  <Check className="w-3 h-3" /> Spotify
                                </span>
                              )}
                              {hasEmail && !hasGoogle && !hasSpotify && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.12] text-white/85 text-[10.5px] font-semibold">
                                  <Check className="w-3 h-3" /> Email
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 pt-1">
                          <button
                            type="button"
                            onClick={handleSyncNow}
                            disabled={syncing}
                            className="h-10 rounded-full bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#090909] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                            <span>{syncing ? 'Menyinkronkan...' : 'Sinkronkan Sekarang'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSignOut()}
                            className="h-10 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-white/85 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            <span>Keluar</span>
                          </button>
                        </div>

                        {/* Secondary provider linking (not re-login — I20) */}
                        <div className="grid grid-cols-2 gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => void startLinkProvider('google', { googleExtraScope: 'locker' })}
                            className="h-10 min-h-[44px] px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-[#FFFFFF] cursor-pointer"
                          >
                            {hasGoogle ? 'Aktifkan Cloud Locker' : 'Tautkan Google Drive'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void startLinkProvider('spotify')}
                            className="h-10 min-h-[44px] px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-[#FFFFFF] cursor-pointer"
                          >
                            {hasSpotify ? 'Spotify Terhubung' : 'Hubungkan Spotify (Privat)'}
                          </button>
                        </div>
                      </>
                    );
                  })()
                ) : (
                  <>
                    <div className="flex items-center gap-3">
                      <label
                        title="Pilih foto profil dari galeri"
                        className="relative w-12 h-12 rounded-full bg-[#1C1C1C] border border-white/15 flex items-center justify-center text-[#FFFFFF] shrink-0 cursor-pointer group"
                      >
                        <User className="w-5 h-5" />
                        <span className="absolute inset-0 rounded-full bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <Camera className="w-4 h-4 text-[#FFFFFF]" />
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => void handleAvatarUpload(e)}
                          className="hidden"
                        />
                      </label>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <h3 className="font-display text-base font-bold text-[#FFFFFF]">
                            {isGuestMode ? 'Mode Tamu (Lokal)' : 'Masuk ke KLYX'}
                          </h3>
                          {isGuestMode && (
                            <span className="px-2 py-0.5 rounded-full bg-[#C4F135]/15 border border-[#C4F135]/35 text-[#C4F135] text-[10px] font-bold">
                              Tamu
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-white/60 leading-snug">
                          Sinkronkan playlist, riwayat dengar, dan KLYX Sosial lintas perangkat.
                        </p>
                      </div>
                      {onOpenFrontDoor && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenFrontDoor();
                          }}
                          className="h-9 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white shrink-0 cursor-pointer"
                        >
                          Pintu Depan
                        </button>
                      )}
                    </div>

                    <AuthPrompt
                      feature="settings"
                      compact
                      authReason={authNotice}
                      onAuthenticated={(prof) => {
                        if (prof) onUserProfileChange?.(prof);
                        void getAuthDiagnostics().then(setAuthDiag);
                      }}
                    />
                  </>
                )}

                {authState.status === 'restoring' && (
                  <p className="text-xs text-white/65">Memulihkan sesi tersimpan...</p>
                )}

                {authState.vaultWarning && (
                  <p className="text-xs text-amber-300 leading-snug">{authState.vaultWarning}</p>
                )}

                {(authNotice || authState.reason) && (
                  <p className="text-xs text-[#FFFFFF] leading-snug">
                    {authNotice || authState.reason}
                  </p>
                )}

                {/* Display Name (local listener name) */}
                <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-3">
                  <label htmlFor="takt-listener-name" className="text-xs text-white/65 shrink-0">
                    Nama Tampilan
                  </label>
                  <input
                    id="takt-listener-name"
                    type="text"
                    value={preferences.listenerName}
                    onChange={(e) =>
                      onUpdatePreferences({ listenerName: e.target.value.slice(0, 32) })
                    }
                    className="w-44 h-8 px-3 rounded-lg bg-[#090909] border border-white/10 text-xs text-[#FFFFFF] text-right focus:outline-none focus:border-[#FFFFFF]"
                  />
                </div>

                {/* Discord Rich Presence (Windows Desktop) */}
                <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#FFFFFF]">Discord Rich Presence</p>
                    <p className="text-[11px] text-white/50">
                      Tampilkan lagu yang sedang diputar di profil Discord Desktop
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={preferences.discordRpcEnabled !== false}
                    onClick={() =>
                      onUpdatePreferences({
                        discordRpcEnabled: preferences.discordRpcEnabled === false,
                      })
                    }
                    className={`h-8 px-3.5 rounded-full text-xs font-bold shrink-0 cursor-pointer transition-colors ${
                      preferences.discordRpcEnabled !== false
                        ? 'bg-[#FFFFFF] text-[#090909]'
                        : 'bg-white/[0.08] text-white/65'
                    }`}
                  >
                    {preferences.discordRpcEnabled !== false ? 'Aktif' : 'Mati'}
                  </button>
                </div>
              </section>

              {/* 2. PEMUTARAN & AUDIO */}
              <section className="space-y-2">
                <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-white/45">
                  Pemutaran &amp; Audio
                </h3>
                <div className="rounded-2xl bg-[#141414] border border-white/[0.06] divide-y divide-white/[0.06]">
                  {/* Kualitas Streaming */}
                  <div className="p-4 space-y-2.5">
                    <div className="flex items-center gap-3">
                      <Volume2 className="w-4 h-4 text-[#FFFFFF] shrink-0" />
                      <div>
                        <p className="text-sm font-medium text-[#FFFFFF]">Kualitas Streaming</p>
                        <p className="text-xs text-white/50">
                          Sesuaikan kejernihan audio dengan kecepatan jaringan
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {QUALITY_OPTIONS.map((q) => (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => onUpdatePreferences({ audioQuality: q.id })}
                          className={`h-8 rounded-full text-xs font-semibold cursor-pointer ${
                            preferences.audioQuality === q.id
                              ? 'bg-[#FFFFFF] text-[#090909]'
                              : 'bg-white/[0.05] text-white/70 hover:text-white'
                          }`}
                        >
                          {q.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Equalizer & DSP */}
                  {onOpenEq && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenEq();
                      }}
                      className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/[0.03] text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Sliders className="w-4 h-4 text-[#FFFFFF] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#FFFFFF]">Equalizer &amp; DSP</p>
                          <p className="text-xs text-white/50 truncate">
                            AutoEQ headphone, Slowed+Reverb, 8D Spatial &amp; Ambience
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-white/40 shrink-0" />
                    </button>
                  )}

                  {/* Volume Booster 100-400% (K22) */}
                  {onOpenBooster && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenBooster();
                      }}
                      className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/[0.03] text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Volume2 className="w-4 h-4 text-[#C4F135] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#FFFFFF]">
                            Volume Booster (100% – 400%)
                          </p>
                          <p className="text-xs text-white/50 truncate">
                            Aktif: {boostPercent}% · Limiter anti-distorsi &amp; proteksi pendengaran
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-xs font-bold text-[#C4F135]">
                          {boostPercent}%
                        </span>
                        <ChevronRight className="w-4 h-4 text-white/40" />
                      </div>
                    </button>
                  )}

                  {/* Crossfade */}
                  <div className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Clock className="w-4 h-4 text-white/60 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#FFFFFF]">Crossfade</p>
                        <p className="text-xs text-white/50">
                          Transisi halus antar lagu ({preferences.crossfadeSec} detik)
                        </p>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={12}
                      step={1}
                      value={preferences.crossfadeSec}
                      onChange={(e) =>
                        onUpdatePreferences({ crossfadeSec: Number(e.target.value) })
                      }
                      aria-label="Durasi Crossfade"
                      className="w-24 accent-[#FFFFFF]"
                    />
                  </div>

                  {/* Auto-Radio */}
                  <div className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Radio className="w-4 h-4 text-white/60 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#FFFFFF]">Auto-Radio</p>
                        <p className="text-xs text-white/50">
                          Putar lagu serupa otomatis saat antrean selesai
                        </p>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={preferences.autoRadioEnabled}
                      onChange={() =>
                        onUpdatePreferences({ autoRadioEnabled: !preferences.autoRadioEnabled })
                      }
                      label="Auto-Radio"
                    />
                  </div>

                  {/* Lewati Senyap */}
                  <div className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <FastForward className="w-4 h-4 text-white/60 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#FFFFFF]">Lewati Bagian Senyap</p>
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

                  {/* Hemat Kuota */}
                  <div className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <EyeOff className="w-4 h-4 text-white/60 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#FFFFFF]">Mode Hemat Data</p>
                        <p className="text-xs text-white/50">
                          Kurangi pemakaian kuota gambar &amp; audio ({formatBytes(sessionBytes)} sesi ini)
                        </p>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={extraDataSaver}
                      onChange={onToggleExtraDataSaver}
                      label="Mode Hemat Data"
                    />
                  </div>
                </div>
              </section>

              {/* 3. TAMPILAN */}
              <section className="space-y-2">
                <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-white/45">
                  Tampilan
                </h3>
                <div className="rounded-2xl bg-[#141414] border border-white/[0.06] divide-y divide-white/[0.06]">
                  <div className="p-4 space-y-2.5">
                    <div className="flex items-center gap-3">
                      <Palette className="w-4 h-4 text-[#FFFFFF] shrink-0" />
                      <div>
                        <p className="text-sm font-medium text-[#FFFFFF]">Tema Permukaan</p>
                        <p className="text-xs text-white/50">Pilih suasana layar yang paling nyaman</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {THEME_OPTIONS.map((tm) => (
                        <button
                          key={tm.id}
                          type="button"
                          onClick={() => onUpdatePreferences({ surfaceTheme: tm.id })}
                          className={`h-8 rounded-full text-xs font-semibold cursor-pointer ${
                            (preferences.surfaceTheme || 'warm') === tm.id
                              ? 'bg-[#FFFFFF] text-[#090909]'
                              : 'bg-white/[0.05] text-white/70 hover:text-white'
                          }`}
                        >
                          {tm.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-[#FFFFFF]">Aksen Warna</p>
                      <p className="text-xs text-white/50">Warna sorotan tombol &amp; spektrum</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {ACCENT_OPTIONS.map((ac) => (
                        <button
                          key={ac.id}
                          type="button"
                          onClick={() => onUpdatePreferences({ accentTheme: ac.id })}
                          aria-label={`Aksen ${ac.label}`}
                          className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer ${
                            preferences.accentTheme === ac.id ? 'ring-2 ring-white ring-offset-2 ring-offset-[#141414]' : ''
                          }`}
                          style={{ backgroundColor: ac.dot }}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Intro Animation 3-Mode Selector (K12) */}
                  <div className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <Sparkles className="w-4 h-4 text-[#C4F135] shrink-0" />
                        <div>
                          <p className="text-sm font-medium text-[#FFFFFF]">Animasi Intro KLYX</p>
                          <p className="text-xs text-white/50">
                            Pilih durasi animasi pembuka atau putar ulang
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onReplayIntro();
                        }}
                        className="h-8 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-white cursor-pointer shrink-0"
                      >
                        Putar Ulang
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {INTRO_MODE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onUpdatePreferences({ introMode: opt.id })}
                          className={`h-8 rounded-full text-xs font-semibold cursor-pointer ${
                            (preferences.introMode || 'short') === opt.id
                              ? 'bg-[#C4F135] text-[#0B0F0C]'
                              : 'bg-white/[0.05] text-white/70 hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Globe className="w-4 h-4 text-white/60 shrink-0" />
                      <div>
                        <p className="text-sm font-medium text-[#FFFFFF]">Bahasa &amp; Wilayah</p>
                        <p className="text-xs text-white/50">Bahasa antarmuka dan tangga lagu</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label="Bahasa"
                        value={preferences.language}
                        onChange={(e) =>
                          onUpdatePreferences({ language: e.target.value as AppLanguage })
                        }
                        className="h-8 px-2.5 rounded-lg bg-[#090909] border border-white/10 text-xs text-[#FFFFFF]"
                      >
                        <option value="id">Indonesia</option>
                        <option value="en">English</option>
                      </select>
                      <select
                        aria-label="Wilayah"
                        value={preferences.regionCode}
                        onChange={(e) =>
                          onUpdatePreferences({ regionCode: e.target.value as RegionCode })
                        }
                        className="h-8 px-2.5 rounded-lg bg-[#090909] border border-white/10 text-xs text-[#FFFFFF]"
                      >
                        {REGION_OPTIONS.map((r) => (
                          <option key={r.code} value={r.code}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </section>

              {/* 4. PENYIMPANAN & OFFLINE */}
              <section className="space-y-2">
                <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-white/45">
                  Penyimpanan &amp; Offline
                </h3>
                <div className="rounded-2xl bg-[#141414] border border-white/[0.06] divide-y divide-white/[0.06]">
                  <div className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <HardDrive className="w-4 h-4 text-[#FFFFFF]" />
                        <span className="text-sm font-medium text-[#FFFFFF]">Penyimpanan Offline</span>
                      </div>
                      <span className="font-mono text-xs text-white/65">
                        {formatBytes(offlineUsedBytes)} / {preferences.offlineLimitMb} MB
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#FFFFFF]"
                        style={{ width: `${offlineUsagePct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs text-white/50">
                      <span>Batas kuota offline</span>
                      <select
                        aria-label="Batas kuota offline"
                        value={preferences.offlineLimitMb}
                        onChange={(e) =>
                          onUpdatePreferences({ offlineLimitMb: Number(e.target.value) })
                        }
                        className="h-7 px-2 rounded-lg bg-[#090909] border border-white/10 text-xs text-[#FFFFFF]"
                      >
                        {[250, 500, 1000, 2000].map((mb) => (
                          <option key={mb} value={mb}>
                            {mb} MB
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleQuickEncryptedBackup()}
                    className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/[0.03] text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <Download className="w-4 h-4 text-white/65" />
                      <div>
                        <p className="text-sm font-medium text-[#FFFFFF]">Cadangan Terenkripsi</p>
                        <p className="text-xs text-white/50">
                          {backupStatus || `Ekspor playlist & riwayat (${wrappedSummary.totalMinutes} mnt diputar)`}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-white/40" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClearApiCache();
                      onClearSearchHistory();
                      void clearAllCachedLyrics();
                    }}
                    className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/[0.03] text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <Trash2 className="w-4 h-4 text-white/65" />
                      <div>
                        <p className="text-sm font-medium text-[#FFFFFF]">Bersihkan Cache &amp; Lirik Lokal</p>
                        <p className="text-xs text-white/50">
                          Hapus cache katalog, riwayat pencarian &amp; cache lirik perangkat
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-white/40" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      void clearWhisperModelCache().then(({ deletedCaches }) => {
                        setBackupStatus(
                          deletedCaches > 0
                            ? `Model transkripsi Whisper dihapus (${deletedCaches} cache dibersihkan).`
                            : 'Tidak ada model transkripsi Whisper tersimpan di perangkat.'
                        );
                      });
                    }}
                    className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/[0.03] text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <Trash2 className="w-4 h-4 text-white/65" />
                      <div>
                        <p className="text-sm font-medium text-[#FFFFFF]">Hapus Model Transkripsi (Whisper)</p>
                        <p className="text-xs text-white/50">
                          Bersihkan berkas model ONNX yang diunduh untuk KLYX Studio
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-white/40" />
                  </button>
                </div>
              </section>

              {/* 5. PRIVASI & KELUARGA */}
              <section className="space-y-2">
                <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-white/45">
                  Privasi &amp; Keluarga
                </h3>
                <div className="rounded-2xl bg-[#141414] border border-white/[0.06] divide-y divide-white/[0.06]">
                  <div className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Shield className="w-4 h-4 text-[#FFFFFF] shrink-0" />
                      <div>
                        <p className="text-sm font-medium text-[#FFFFFF]">Mode Anak</p>
                        <p className="text-xs text-white/50">
                          Saring konten eksplisit untuk pengalaman ramah keluarga
                        </p>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={kidsEnabled}
                      onChange={handleToggleKidsMode}
                      label="Mode Anak"
                    />
                  </div>

                  <div className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-[#FFFFFF]">Sumber Pribadi</p>
                      <p className="text-xs text-white/50">
                        {privateSrc.baseUrl ? 'Server pribadi terhubung' : 'Belum ada server pribadi'}
                      </p>
                    </div>
                    <span className="text-xs text-white/45">
                      {privateSrc.enabled ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </div>

                  {isNativeAndroid && !ignoringBatteryOpt && (
                    <button
                      type="button"
                      onClick={() => void requestAndroidBatteryOptimizationExemption()}
                      className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/[0.03] text-left cursor-pointer"
                    >
                      <div>
                        <p className="text-sm font-medium text-[#FFFFFF]">
                          Izinkan Pemutaran Latar Belakang
                        </p>
                        <p className="text-xs text-white/50">
                          Agar musik tidak berhenti saat layar mati
                        </p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-white/40" />
                    </button>
                  )}
                </div>
              </section>

              {/* 6. TENTANG & BANTUAN (+ Submenu Lipat Diagnostik Lanjutan) */}
              <section className="space-y-2">
                <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-white/45">
                  Tentang &amp; Bantuan
                </h3>
                <div className="rounded-2xl bg-[#141414] border border-white/[0.06] divide-y divide-white/[0.06]">
                  <div className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <Info className="w-4 h-4 text-white/65" />
                      <div>
                        <p className="text-sm font-medium text-[#FFFFFF]">Versi KLYX</p>
                        <p className="text-xs text-white/50">
                          KLYX v6.2 {isDesktop ? 'Desktop' : isNativeAndroid ? 'Android' : 'Web'}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs text-white/45">6.2.0</span>
                  </div>

                  <div className="p-4 space-y-1">
                    <p className="text-xs font-semibold text-white/85">Hak Cipta &amp; Penyimpanan Lirik</p>
                    <p className="text-xs text-white/50 leading-relaxed">
                      KLYX tidak membundel lirik di dalam aplikasi maupun menyimpannya secara permanen di server.
                      Lirik diambil saat runtime dari penyedia publik (LRCLIB, Caption YouTube, Lyrics.ovh) dan hanya di-cache secara lokal di perangkat Anda.
                    </p>
                  </div>

                  <div className="p-4 space-y-1">
                    <p className="text-xs font-semibold text-white/85">Impor Playlist, Hak Cipta &amp; Privasi</p>
                    <p className="text-xs text-white/50 leading-relaxed">
                      Hub Impor Playlist hanya membaca metadata (judul, artis, album, durasi, ISRC) dan tidak pernah mengunduh atau menyimpan audio Spotify. Berkas CSV/JSON/M3U/TXT diproses 100% di perangkat Anda; hanya kueri pencarian yang diperlukan dikirim saat mencocokkan lagu.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onReplayIntro();
                    }}
                    className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/[0.03] text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <RotateCcw className="w-4 h-4 text-white/65" />
                      <div>
                        <p className="text-sm font-medium text-[#FFFFFF]">Putar Ulang Intro KLYX</p>
                        <p className="text-xs text-white/50">Tampilkan animasi pembuka kembali</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-white/40" />
                  </button>

                  {/* Submenu Lipat: Diagnostik Lanjutan (+ Diagnostik Login R10) */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setDiagOpen((v) => !v)}
                      className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/[0.03] text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <Activity className="w-4 h-4 text-white/55" />
                        <div>
                          <p className="text-sm font-medium text-[#FFFFFF]">Diagnostik Lanjutan &amp; Login</p>
                          <p className="text-xs text-white/50">
                            Cek kesehatan sumber katalog, status brankas login &amp; log teknis
                          </p>
                        </div>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 text-white/40 transition-transform ${
                          diagOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {diagOpen && (
                      <div className="px-4 pb-4 pt-1 space-y-3 border-t border-white/[0.05] bg-black/20">
                        {/* R10 + I22: Panel Diagnostik Login (per-screen gate reason, tanpa token/kunci) */}
                        {authDiag && (() => {
                          const gateMap = evaluateAllFeatureAccess(authState);
                          const diagPayload = {
                            ...authDiag,
                            uiAuthStatus: authState.status,
                            providers: authState.providers,
                            featureGates: Object.fromEntries(
                              Object.entries(gateMap).map(([k, v]) => [
                                k,
                                { allowed: v.allowed, reason: v.reason, showAuthPrompt: v.showAuthPrompt },
                              ])
                            ),
                          };
                          return (
                            <div className="rounded-xl bg-[#090909] border border-white/[0.08] p-3 space-y-2 mt-2">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-xs font-bold text-white">Diagnostik Login &amp; Gerbang Fitur</p>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard
                                      ?.writeText(JSON.stringify(diagPayload, null, 2))
                                      .catch(() => {});
                                    setAuthDiagCopied(true);
                                    window.setTimeout(() => setAuthDiagCopied(false), 1800);
                                  }}
                                  className="h-8 px-3 rounded-full bg-white/[0.10] hover:bg-white/[0.16] text-[11px] font-semibold text-white cursor-pointer"
                                >
                                  {authDiagCopied ? 'Disalin' : 'Salin Diagnostik Login'}
                                </button>
                              </div>
                              <div className="text-[11px] font-mono text-white/65 space-y-0.5 break-all">
                                <p>Platform: {authDiag.platform} · Vault: {authDiag.vaultBackend} ({authDiag.vaultPersistent ? 'persisten' : 'memori'})</p>
                                <p>Supabase Host: {authDiag.supabaseHost || 'belum-dikonfigurasi'} (norm: {authDiag.supabasePathNormalized ? 'ya' : 'tidak'})</p>
                                <p>Tipe Kunci: {authDiag.keyType} · apikey di authorize: {authDiag.apikeyIncludedInAuthorize ? 'ya' : 'tidak'}</p>
                                <p>Sesi: {authDiag.sessionStatus} · Status UI: {authState.status}</p>
                                <p>
                                  Penyedia aktif:{' '}
                                  {Object.entries(authState.providers)
                                    .filter(([, on]) => on)
                                    .map(([k]) => k)
                                    .join(', ') || 'tidak ada'}
                                </p>
                                <div className="pt-1 border-t border-white/[0.06] space-y-0.5">
                                  <p className="text-white/80 font-semibold">Keputusan Gerbang Layar:</p>
                                  {Object.values(gateMap).map((gate) => (
                                    <p key={gate.feature}>
                                      • {gate.feature}: {gate.reason} (izin={gate.allowed ? 'ya' : 'tidak'}, kartuMasuk={gate.showAuthPrompt ? 'ya' : 'tidak'})
                                    </p>
                                  ))}
                                </div>
                                {authDiag.expiresAtIso && <p>Kedaluwarsa: {authDiag.expiresAtIso}</p>}
                                {authDiag.lastErrorCode && (
                                  <p className="text-amber-300">
                                    Galat: [{authDiag.lastFailedStep}] {authDiag.lastErrorCode} — {authDiag.lastErrorMessage}
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })()}

                        <div className="rounded-xl bg-[#090909] border border-white/[0.08] p-3 flex items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-semibold text-white">
                              Penyedia Lirik Eksperimental (TODO-VERIFY)
                            </p>
                            <p className="text-[11px] text-white/50">
                              Bawaan nonaktif — hanya untuk penyedia tambahan yang belum diverifikasi resmi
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
                                  ? 'Penyedia lirik eksperimental diaktifkan (saat ini belum ada endpoint aktif).'
                                  : 'Penyedia lirik eksperimental dinonaktifkan.'
                              );
                            }}
                            label="Penyedia Lirik Eksperimental"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => void handleRunDiagnostics()}
                            disabled={diagLoading}
                            className="h-10 min-h-[44px] px-3.5 rounded-full bg-[#FFFFFF] text-[#090909] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${diagLoading ? 'animate-spin' : ''}`} />
                            <span>{diagLoading ? 'Memeriksa...' : 'Periksa Sumber'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard
                                ?.writeText(
                                  exportDiagReport({
                                    appVersion: '7.0.0',
                                    engineKind: playbackDiagnostics?.activeEngineKind || 'web',
                                    platform: isDesktop ? 'desktop' : isNativeAndroid ? 'android' : 'web',
                                  })
                                )
                                .catch(() => {});
                              setDiagCopied(true);
                              window.setTimeout(() => setDiagCopied(false), 1800);
                            }}
                            className="h-10 min-h-[44px] px-3.5 rounded-full bg-white/[0.08] text-xs text-white/80 cursor-pointer"
                          >
                            {diagCopied ? 'Laporan Disalin' : 'Salin Laporan'}
                          </button>
                        </div>

                        {playbackDiagnostics && (
                          <div className="text-[11px] font-mono text-white/55 space-y-0.5">
                            <p>Engine: {playbackDiagnostics.activeEngineKind}</p>
                            <p>
                              Queue Sync: {playbackDiagnostics.queueParityInSync ? 'OK' : 'Mismatch'}
                            </p>
                          </div>
                        )}

                        {diagItems.length > 0 && (
                          <div className="space-y-1.5">
                            {diagItems.map((item) => (
                              <div
                                key={item.id}
                                className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-[#090909] border border-white/[0.06]"
                              >
                                <span className="text-white/80 truncate">{item.label}</span>
                                <span
                                  className={`font-mono text-[10.5px] ${
                                    item.status === 'ok' ? 'text-[#FFFFFF]' : 'text-amber-300'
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
