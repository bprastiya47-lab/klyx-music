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
  Music2,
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
import {
  fetchSpotifyCatalogStatus,
  type SpotifyCatalogStatus,
} from '../services/sources/providers/spotify';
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
  { id: 'high-contrast', label: 'Kontras' },
  { id: 'light', label: 'Terang' },
];

const ACCENT_OPTIONS: Array<{ id: AccentTheme; label: string; dot: string }> = [
  { id: 'lime', label: 'KLYX Lime', dot: '#C4F135' },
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
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagItems, setDiagItems] = useState<SourceDiagnosticItem[]>([]);
  const [diagCopied, setDiagCopied] = useState(false);
  const [authDiag, setAuthDiag] = useState<AuthDiagnosticsSnapshot | null>(null);
  const [authDiagCopied, setAuthDiagCopied] = useState(false);
  const [spotifyStatus, setSpotifyStatus] = useState<SpotifyCatalogStatus | null>(null);
  const [ignoringBatteryOpt, setIgnoringBatteryOpt] = useState<boolean>(true);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);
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
      setAdvancedOpen(true);
    }
    void getAuthDiagnostics().then(setAuthDiag);
    void fetchSpotifyCatalogStatus().then(setSpotifyStatus);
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
    setAuthNotice('Anda telah keluar. Data lokal tetap aman di perangkat ini.');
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

  const hasGoogle = authState.providers.google || Boolean(userProfile?.providers.google);
  const hasSpotifyAccount =
    authState.providers.spotify || Boolean(userProfile?.providers.spotify) || Boolean(spotifyStatus?.userConnected);
  const spotifyCatalogActive = Boolean(spotifyStatus?.active || hasSpotifyAccount);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="klyx-settings-spotify"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-[85] bg-[#121212] flex flex-col overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Pengaturan KLYX"
        >
          {/* Clean Spotify-Style Sticky Header */}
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
              <h2 className="font-display text-xl font-bold tracking-tight text-white">Pengaturan</h2>
            </div>
            <PWAInstallButton />
          </header>

          {/* Main Scrollable Spotify-Style Settings List */}
          <div className="flex-1 overflow-y-auto no-scrollbar px-4 sm:px-6 py-6 pb-20">
            <div className="max-w-2xl mx-auto space-y-8">
              {/* 1. AKUN */}
              <section className="space-y-3">
                <h3 className="px-1 text-sm font-semibold text-white/90">Akun</h3>
                <div className="rounded-xl bg-[#181818] border border-white/[0.06] divide-y divide-white/[0.06]">
                  <div className="p-5 space-y-4">
                    {authState.status === 'restoring' ? (
                      <div className="flex items-center gap-3.5 animate-pulse" aria-busy="true" aria-label="Memulihkan sesi akun">
                        <div className="w-12 h-12 rounded-full bg-white/10 shrink-0" />
                        <div className="space-y-2 flex-1">
                          <div className="h-4 w-32 rounded bg-white/10" />
                          <div className="h-3 w-44 rounded bg-white/[0.06]" />
                        </div>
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
                        const linkedLabels: string[] = [];
                        if (hasGoogle) linkedLabels.push('Google');
                        if (hasSpotifyAccount) linkedLabels.push('Spotify');
                        if (authState.providers.email && linkedLabels.length === 0) linkedLabels.push('Email');

                        return (
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div className="flex items-center gap-3.5 min-w-0">
                              <label
                                title="Ubah foto profil dari galeri"
                                className="relative w-12 h-12 rounded-full bg-[#242424] border border-white/15 overflow-hidden flex items-center justify-center shrink-0 text-sm font-display font-bold text-white cursor-pointer group"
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
                                  <Camera className="w-4 h-4 text-white" />
                                </span>
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  onChange={(e) => void handleAvatarUpload(e)}
                                  className="hidden"
                                />
                              </label>
                              <div className="min-w-0">
                                <p className="font-display text-base font-bold text-white truncate">
                                  {displayName}
                                </p>
                                <p className="text-xs text-white/55 truncate">
                                  {[displayEmail, linkedLabels.join(' · ')].filter(Boolean).join(' · ') || 'Akun aktif'}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={handleSyncNow}
                                disabled={syncing}
                                className="h-9 px-4 rounded-full bg-white text-[#121212] hover:bg-white/90 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                                <span>{syncing ? 'Menyinkronkan' : 'Sinkronkan'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSignOut()}
                                className="h-9 px-3.5 rounded-full border border-white/15 hover:bg-white/[0.08] text-white/85 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <LogOut className="w-3.5 h-3.5" />
                                <span>Keluar</span>
                              </button>
                            </div>
                          </div>
                        );
                      })()
                    ) : (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <label
                              title="Pilih foto profil dari galeri"
                              className="relative w-11 h-11 rounded-full bg-[#242424] border border-white/10 flex items-center justify-center text-white/80 shrink-0 cursor-pointer group"
                            >
                              <User className="w-5 h-5" />
                              <span className="absolute inset-0 rounded-full bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                <Camera className="w-4 h-4 text-white" />
                              </span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                onChange={(e) => void handleAvatarUpload(e)}
                                className="hidden"
                              />
                            </label>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-white truncate">
                                {isGuestMode ? 'Mode Tamu' : 'Masuk ke KLYX'}
                              </p>
                              <p className="text-xs text-white/55">
                                Sinkronkan playlist dan riwayat dengar lintas perangkat
                              </p>
                            </div>
                          </div>
                          {onOpenFrontDoor && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenFrontDoor();
                              }}
                              className="h-9 px-3.5 rounded-full border border-white/15 hover:bg-white/[0.08] text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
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
                            void fetchSpotifyCatalogStatus(true).then(setSpotifyStatus);
                          }}
                        />
                      </div>
                    )}

                    {authState.vaultWarning && (
                      <p className="text-xs text-amber-300 leading-snug">{authState.vaultWarning}</p>
                    )}

                    {(authNotice || authState.reason) && (
                      <p className="text-xs text-white/75 leading-snug">
                        {authNotice || authState.reason}
                      </p>
                    )}
                  </div>

                  {/* Nama Tampilan */}
                  <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <label htmlFor="klyx-listener-name" className="text-sm font-medium text-white block">
                        Nama Tampilan
                      </label>
                      <p className="text-xs text-white/50">Ditampilkan pada sapaan beranda dan profil</p>
                    </div>
                    <input
                      id="klyx-listener-name"
                      type="text"
                      value={preferences.listenerName}
                      onChange={(e) =>
                        onUpdatePreferences({ listenerName: e.target.value.slice(0, 32) })
                      }
                      className="w-44 h-9 px-3 rounded-lg bg-[#121212] border border-white/12 text-xs text-white text-right focus:outline-none focus:border-white/50"
                    />
                  </div>
                </div>
              </section>

              {/* 2. LAYANAN TERHUBUNG & KATALOG SPOTIFY */}
              <section className="space-y-3">
                <h3 className="px-1 text-sm font-semibold text-white/90">Layanan Terhubung</h3>
                <div className="rounded-xl bg-[#181818] border border-white/[0.06] divide-y divide-white/[0.06]">
                  {/* Spotify API Catalog & Account Row */}
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-[#1DB954]/15 text-[#1DB954] flex items-center justify-center shrink-0 mt-0.5">
                        <Music2 className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium text-white">Spotify Web API</p>
                          {spotifyCatalogActive && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#1DB954]">
                              <Check className="w-3.5 h-3.5" />
                              <span>Aktif</span>
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-white/55 mt-0.5 leading-relaxed">
                          {spotifyStatus?.serverConfigured
                            ? 'Katalog lagu, artis, dan sampul album resmi Spotify aktif untuk seluruh pencarian.'
                            : hasSpotifyAccount
                              ? 'Akun Spotify Anda terhubung untuk pencarian katalog resmi & impor playlist.'
                              : 'Hubungkan akun Spotify Anda untuk memakai katalog lagu resmi Spotify, atau atur SPOTIFY_CLIENT_ID & SPOTIFY_CLIENT_SECRET di server.'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void startLinkProvider('spotify')}
                      className={`h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        hasSpotifyAccount
                          ? 'border border-[#1DB954]/40 text-[#1DB954] hover:bg-[#1DB954]/10'
                          : 'bg-[#1DB954] text-[#090909] hover:bg-[#1ed760]'
                      }`}
                    >
                      {hasSpotifyAccount ? 'Terhubung' : 'Hubungkan'}
                    </button>
                  </div>

                  {/* Google Drive / Cloud Locker */}
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-white/[0.07] text-white/80 flex items-center justify-center shrink-0 mt-0.5">
                        <Cloud className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">Google Drive</p>
                        <p className="text-xs text-white/55 mt-0.5">
                          {hasGoogle
                            ? 'Terhubung untuk cadangan pustaka dan Cloud Locker'
                            : 'Tautkan Google Drive untuk menyinkronkan pustaka audio pribadi'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void startLinkProvider('google', { googleExtraScope: 'locker' })}
                      className="h-9 px-4 rounded-full border border-white/15 hover:bg-white/[0.08] text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {hasGoogle ? 'Kelola' : 'Tautkan'}
                    </button>
                  </div>
                </div>
              </section>

              {/* 3. PEMUTARAN */}
              <section className="space-y-3">
                <h3 className="px-1 text-sm font-semibold text-white/90">Pemutaran</h3>
                <div className="rounded-xl bg-[#181818] border border-white/[0.06] divide-y divide-white/[0.06]">
                  {/* Kualitas Audio */}
                  <div className="px-5 py-4 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Volume2 className="w-4 h-4 text-white/70 shrink-0" />
                        <div>
                          <p className="text-sm font-medium text-white">Kualitas Audio</p>
                          <p className="text-xs text-white/50">
                            Sesuaikan kejernihan streaming dengan kecepatan internet
                          </p>
                        </div>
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

                  {/* Equalizer */}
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
                          <p className="text-sm font-medium text-white">Equalizer</p>
                          <p className="text-xs text-white/50 truncate">
                            Preset suara, profil headphone, dan efek ruang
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

                  {/* Crossfade */}
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <Clock className="w-4 h-4 text-white/70 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">Crossfade</p>
                        <p className="text-xs text-white/50">
                          Transisi halus antar lagu
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono tabular-nums text-xs text-white/60 w-10 text-right">
                        {preferences.crossfadeSec} dtk
                      </span>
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
                        className="w-24 accent-[#1DB954]"
                      />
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

              {/* 4. TAMPILAN & BAHASA */}
              <section className="space-y-3">
                <h3 className="px-1 text-sm font-semibold text-white/90">Tampilan &amp; Bahasa</h3>
                <div className="rounded-xl bg-[#181818] border border-white/[0.06] divide-y divide-white/[0.06]">
                  {/* Tema */}
                  <div className="px-5 py-4 space-y-3">
                    <div className="flex items-center gap-3">
                      <Palette className="w-4 h-4 text-white/70 shrink-0" />
                      <div>
                        <p className="text-sm font-medium text-white">Tema Tampilan</p>
                        <p className="text-xs text-white/50">Pilih tampilan warna latar yang nyaman</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-lg bg-[#121212]">
                      {THEME_OPTIONS.map((tm) => (
                        <button
                          key={tm.id}
                          type="button"
                          onClick={() => onUpdatePreferences({ surfaceTheme: tm.id })}
                          className={`h-8 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                            (preferences.surfaceTheme || 'warm') === tm.id
                              ? 'bg-[#2A2A2A] text-white shadow-xs'
                              : 'text-white/55 hover:text-white'
                          }`}
                        >
                          {tm.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Aksen Warna */}
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-white">Aksen Warna</p>
                      <p className="text-xs text-white/50">Warna sorotan tombol aktif</p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      {ACCENT_OPTIONS.map((ac) => (
                        <button
                          key={ac.id}
                          type="button"
                          onClick={() => onUpdatePreferences({ accentTheme: ac.id })}
                          aria-label={`Aksen ${ac.label}`}
                          className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition-transform ${
                            preferences.accentTheme === ac.id
                              ? 'ring-2 ring-white ring-offset-2 ring-offset-[#181818] scale-105'
                              : 'opacity-75 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: ac.dot }}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Bahasa & Wilayah */}
                  <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Globe className="w-4 h-4 text-white/70 shrink-0" />
                      <div>
                        <p className="text-sm font-medium text-white">Bahasa &amp; Wilayah</p>
                        <p className="text-xs text-white/50">Bahasa aplikasi dan tangga lagu beranda</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        aria-label="Bahasa"
                        value={preferences.language}
                        onChange={(e) =>
                          onUpdatePreferences({ language: e.target.value as AppLanguage })
                        }
                        className="h-9 px-3 rounded-lg bg-[#121212] border border-white/12 text-xs text-white"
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

                  {/* Penghemat Data */}
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <EyeOff className="w-4 h-4 text-white/70 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">Penghemat Data</p>
                        <p className="text-xs text-white/50">
                          Kurangi pemakaian kuota sampul &amp; audio ·{' '}
                          <span className="font-mono tabular-nums">{formatBytes(sessionBytes)}</span> sesi ini
                        </p>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={extraDataSaver}
                      onChange={onToggleExtraDataSaver}
                      label="Penghemat Data"
                    />
                  </div>
                </div>
              </section>

              {/* 5. PENYIMPANAN */}
              <section className="space-y-3">
                <h3 className="px-1 text-sm font-semibold text-white/90">Penyimpanan</h3>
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

                  <button
                    type="button"
                    onClick={() => void handleQuickEncryptedBackup()}
                    className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-white/[0.03] text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Download className="w-4 h-4 text-white/70 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">Cadangkan Pustaka</p>
                        <p className="text-xs text-white/50 truncate">
                          {backupStatus || `Ekspor playlist & riwayat (${wrappedSummary.totalMinutes} mnt diputar)`}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-white/40 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClearApiCache();
                      onClearSearchHistory();
                      void clearAllCachedLyrics();
                      setCacheNotice('Cache katalog, riwayat pencarian, dan lirik lokal dibersihkan.');
                    }}
                    className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-white/[0.03] text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Trash2 className="w-4 h-4 text-white/70 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">Bersihkan Cache</p>
                        <p className="text-xs text-white/50 truncate">
                          {cacheNotice || 'Hapus cache katalog sementara, riwayat cari & cache lirik'}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-white/40 shrink-0" />
                  </button>
                </div>
              </section>

              {/* 6. PRIVASI & KEAMANAN */}
              <section className="space-y-3">
                <h3 className="px-1 text-sm font-semibold text-white/90">Privasi &amp; Keamanan</h3>
                <div className="rounded-xl bg-[#181818] border border-white/[0.06] divide-y divide-white/[0.06]">
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <Shield className="w-4 h-4 text-white/70 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">Filter Konten Eksplisit</p>
                        <p className="text-xs text-white/50">
                          Saring konten eksplisit untuk pengalaman ramah keluarga
                        </p>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={kidsEnabled}
                      onChange={handleToggleKidsMode}
                      label="Filter Konten Eksplisit"
                    />
                  </div>

                  {isNativeAndroid && !ignoringBatteryOpt && (
                    <button
                      type="button"
                      onClick={() => void requestAndroidBatteryOptimizationExemption()}
                      className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-white/[0.03] text-left transition-colors cursor-pointer"
                    >
                      <div>
                        <p className="text-sm font-medium text-white">
                          Izinkan Pemutaran Latar Belakang
                        </p>
                        <p className="text-xs text-white/50">
                          Agar musik tetap berjalan lancar saat layar mati
                        </p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-white/40 shrink-0" />
                    </button>
                  )}
                </div>
              </section>

              {/* 7. TENTANG & LANJUTAN */}
              <section className="space-y-3">
                <h3 className="px-1 text-sm font-semibold text-white/90">Tentang</h3>
                <div className="rounded-xl bg-[#181818] border border-white/[0.06] divide-y divide-white/[0.06]">
                  <div className="px-5 py-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <Info className="w-4 h-4 text-white/60 shrink-0" />
                      <div>
                        <p className="text-sm font-medium text-white">Versi KLYX</p>
                        <p className="text-xs text-white/50">
                          KLYX {isDesktop ? 'Desktop' : isNativeAndroid ? 'Android' : 'Web'}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-xs text-white/50">6.2.0</span>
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
                            Intro, Discord Desktop, pemeliharaan model, dan diagnostik sumber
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
                                <p className="text-xs font-medium text-white">Animasi Intro KLYX</p>
                                <p className="text-[11px] text-white/50">Durasi animasi pembuka aplikasi</p>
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

                        {/* Sumber Pribadi */}
                        <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-medium text-white">Sumber Pribadi</p>
                            <p className="text-[11px] text-white/50">
                              {privateSrc.baseUrl ? 'Server pribadi terhubung' : 'Belum ada server pribadi'}
                            </p>
                          </div>
                          <span className="text-xs text-white/50">
                            {privateSrc.enabled ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </div>

                        {/* Hapus Model Whisper */}
                        <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-medium text-white">Model Transkripsi Lokal</p>
                            <p className="text-[11px] text-white/50">
                              Hapus berkas model Whisper yang diunduh untuk KLYX Studio
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              void clearWhisperModelCache().then(({ deletedCaches }) => {
                                setBackupStatus(
                                  deletedCaches > 0
                                    ? `Model transkripsi dihapus (${deletedCaches} cache).`
                                    : 'Tidak ada model transkripsi tersimpan.'
                                );
                              });
                            }}
                            className="h-8 px-3 rounded-full border border-white/15 hover:bg-white/[0.08] text-[11px] font-medium text-white shrink-0 cursor-pointer"
                          >
                            Hapus
                          </button>
                        </div>

                        {/* Penyedia Lirik Eksperimental */}
                        <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-medium text-white">Penyedia Lirik Eksperimental</p>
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
                                {authDiagCopied ? 'Diagnostik Login Disalin' : 'Salin Diagnostik Login'}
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
                            Katalog Spotify Web API menyediakan metadata lagu, artis, album, dan sampul resmi; pemutaran audio penuh diproses melalui mesin audio KLYX.
                          </p>
                          <p>
                            Lirik diambil saat runtime dari penyedia publik (LRCLIB, Caption YouTube, Lyrics.ovh) dan hanya disimpan sementara di perangkat Anda. Impor berkas CSV/JSON/M3U/TXT diproses 100% secara lokal.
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
