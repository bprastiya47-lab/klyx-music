import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Clock,
  Compass,
  EyeOff,
  FastForward,
  Globe,
  HardDrive,
  Image as ImageIcon,
  Info,
  Palette,
  Radio,
  RefreshCw,
  RotateCcw,
  Settings,
  Sliders,
  Sparkles,
  Trash2,
  Tv,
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
import { isDesktopElectronRuntime } from '../lib/api';
import { IOS_SAFARI_BACKGROUND_NOTE, OEM_BATTERY_GUIDES } from '../data/batteryGuides';
import { isNativeAndroidPlayerAvailable } from '../player/engine/nativeAndroid';
import {
  buildGoogleOAuthUrl,
  buildSpotifyOAuthUrl,
  generatePkcePair,
  getAuthProviderStatus,
} from '../services/auth/oauthManager';
import { getOAuthToken } from '../services/auth/tokenVault';
import { mergeCloudSnapshots } from '../services/cloudSync';
import { exportEncryptedBackup } from '../services/secureBackup';
import { computeWrappedSummary, loadWrappedEvents } from '../services/wrappedStore';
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
  initialFocusSection?: 'diagnostics' | null;
  playbackDiagnostics?: {
    activeEngineKind: 'native-android' | 'web';
    queueParityInSync: boolean;
    consecutiveNativeFailures: number;
    lastStateGuard: { from: string; to: string; reason: string } | null;
    failedTracks: Record<string, { kind: string; message: string }>;
  };
}

const QUALITY_OPTIONS: { id: AudioQuality; label: string; desc: string }[] = [
  { id: 'auto', label: 'Otomatis', desc: 'Sesuai sinyal' },
  { id: 'low', label: 'Hemat', desc: '~64 kbps' },
  { id: 'normal', label: 'Normal', desc: '~128 kbps' },
  { id: 'high', label: 'Tinggi', desc: 'Terbaik' },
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
  initialFocusSection = null,
  playbackDiagnostics,
}) => {
  const isEn = preferences.language === 'en';
  const limitBytes = preferences.offlineLimitMb * 1024 * 1024;
  const offlineUsagePct = Math.min(100, Math.round((offlineUsedBytes / Math.max(1, limitBytes)) * 100));

  const [diagOpen, setDiagOpen] = useState(false);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagItems, setDiagItems] = useState<SourceDiagnosticItem[]>([]);
  const [diagCheckedAt, setDiagCheckedAt] = useState<number | null>(null);
  const [diagCopied, setDiagCopied] = useState(false);
  const [batteryGuideOpen, setBatteryGuideOpen] = useState(false);
  const [ignoringBatteryOpt, setIgnoringBatteryOpt] = useState<boolean>(true);
  const [trayOnClose, setTrayOnClose] = useState<boolean>(true);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const authCaps = getAuthProviderStatus();
  const wrappedSummary = computeWrappedSummary(loadWrappedEvents(), 'all');
  const kidsCfg = loadKidsModeConfig();
  const privateSrc = loadPrivateSourceConfig();
  const isDesktop = isDesktopElectronRuntime();
  const isNativeAndroid = isNativeAndroidPlayerAvailable();

  const handleStartOAuth = async (provider: 'google' | 'spotify') => {
    const existing = await getOAuthToken(provider);
    if (existing) {
      setAuthNotice(`Sesi ${provider} sudah aktif di Token Vault (S15).`);
      return;
    }
    const env = import.meta.env as Record<string, string | undefined>;
    const clientId =
      provider === 'google' ? env.VITE_GOOGLE_CLIENT_ID?.trim() : env.VITE_SPOTIFY_CLIENT_ID?.trim();
    if (!clientId) {
      setAuthNotice(
        `Mode Tamu Lokal aktif — isi ${provider === 'google' ? 'VITE_GOOGLE_CLIENT_ID' : 'VITE_SPOTIFY_CLIENT_ID'} di .env/Vercel untuk mengaktifkan login OAuth PKCE.`
      );
      return;
    }
    const pkce = await generatePkcePair();
    const redirectUri = `${window.location.origin}/auth/callback`;
    const url =
      provider === 'google'
        ? buildGoogleOAuthUrl({ clientId, redirectUri, pkce, includeLockerScope: true, includeYouTubeScope: true })
        : buildSpotifyOAuthUrl({ clientId, redirectUri, pkce });
    window.open(url, '_blank', 'noopener,noreferrer');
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
          playlists: [],
          wrappedEvents: loadWrappedEvents() as unknown as Record<string, unknown>[],
        },
        'takt-local-backup-2026',
        100_000
      );
      const blob = new Blob([enc], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `takt-backup-encrypted-${Date.now()}.json`;
      link.click();
      setBackupStatus('Cadangan terenkripsi AES-256-GCM berhasil diunduh.');
    } catch {
      setBackupStatus('Gagal membuat cadangan terenkripsi.');
    }
  };

  useEffect(() => {
    if (!open || !isNativeAndroid) return;
    void isIgnoringAndroidBatteryOptimizations().then(setIgnoringBatteryOpt);
  }, [open, isNativeAndroid]);

  useEffect(() => {
    if (!open || !isDesktop) return;
    window.taktDesktop?.getTrayOnClose?.().then((val) => {
      if (typeof val === 'boolean') setTrayOnClose(val);
    }).catch(() => {});
  }, [open, isDesktop]);

  const handleCopyDiagReport = async () => {
    const report = exportDiagReport({
      appVersion: window.taktDesktop?.version || '1.0.32',
      engineKind: isNativeAndroid ? 'native-android-media3' : 'web-audio',
      platform: window.taktDesktop?.platform || (isNativeAndroid ? 'android' : 'web'),
      sources: diagItems.map((item) => ({ name: item.label, status: item.status })),
    });
    try {
      await navigator.clipboard.writeText(report);
      setDiagCopied(true);
      setTimeout(() => setDiagCopied(false), 2500);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  };

  const runDiagnostics = async (fresh = true) => {
    setDiagLoading(true);
    try {
      const res = await fetchSourceDiagnostics(fresh);
      setDiagItems(res.items);
      setDiagCheckedAt(res.checkedAt);
    } finally {
      setDiagLoading(false);
    }
  };

  useEffect(() => {
    if (open && initialFocusSection === 'diagnostics') {
      setDiagOpen(true);
      void runDiagnostics(true);
    }
  }, [open, initialFocusSection]);

  const statusDotClass = (status: SourceDiagnosticItem['status']) => {
    if (status === 'ok') return 'bg-[#C6F432] shadow-[0_0_8px_rgba(198,244,50,0.7)]';
    if (status === 'degraded' || status === 'unconfigured') return 'bg-amber-400';
    return 'bg-rose-500';
  };

  const statusText = (status: SourceDiagnosticItem['status']) => {
    if (status === 'ok') return isEn ? 'Healthy' : 'Aktif';
    if (status === 'degraded') return isEn ? 'Slow' : 'Lambat';
    if (status === 'unconfigured') return isEn ? 'Optional' : 'Opsional';
    return isEn ? 'Unreachable' : 'Gangguan';
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[72] flex items-end md:items-center justify-center md:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
          />

          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 40, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            role="dialog"
            aria-modal="true"
            aria-label={isEn ? 'Settings' : 'Pengaturan'}
            className="relative w-full md:max-w-[560px] max-h-[88vh] flex flex-col bg-[#101612] border-t md:border border-white/[0.10] rounded-t-[28px] md:rounded-[28px] shadow-[0_30px_90px_rgba(0,0,0,0.8)] overflow-hidden"
          >
            {/* Mobile Drag Handle */}
            <div className="md:hidden pt-2.5 pb-1 flex justify-center">
              <div className="w-10 h-1 rounded-full bg-white/20" />
            </div>

            {/* Header */}
            <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[var(--takt-accent-soft)] border border-[var(--takt-accent)]/30 flex items-center justify-center text-[var(--takt-accent)]">
                  <Settings className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-display text-[19px] font-bold text-[#F5F7F5] leading-tight">
                    {isEn ? 'Settings' : 'Pengaturan TAKT'}
                  </h2>
                  <p className="text-[12px] text-[#9EA89F]">
                    {isEn ? 'Audio, sources, offline storage & personalization' : 'Audio, sumber katalog, offline & personalisasi'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup pengaturan"
                className="w-10 h-10 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] flex items-center justify-center text-white/75 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Settings Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 pb-8">
              {/* 0. TAKT v4.1 Account, Cloud Sync (Google Drive + Spotify + YT Music) & Local Wrapped */}
              <section className="rounded-[22px] bg-[#141B16] border border-[#B8E04A]/25 p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#B8E04A]">
                      Akun, Cloud Sync &amp; Vault (S15)
                    </p>
                    <p className="text-[11px] text-white/55 mt-0.5">
                      Mode Tamu 100% penuh tanpa login · Wrapped Lokal: {wrappedSummary.totalPlays} putaran ({wrappedSummary.totalMinutes} mnt)
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleStartOAuth('google')}
                    className="h-9 px-3.5 rounded-full bg-[#B8E04A] text-[#0C100D] text-xs font-bold cursor-pointer"
                  >
                    Google Drive &amp; YT Music {authCaps.googleConfigured ? '· Siap' : '· Lokal'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleStartOAuth('spotify')}
                    className="h-9 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-semibold cursor-pointer"
                  >
                    Spotify PKCE {authCaps.spotifyConfigured ? '· Siap' : '· Lokal'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleQuickEncryptedBackup()}
                    className="h-9 px-3.5 rounded-full bg-white/[0.06] border border-white/[0.10] text-white/80 text-xs font-medium cursor-pointer"
                  >
                    Cadangan AES-GCM
                  </button>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {(['warm', 'amoled', 'high-contrast', 'light'] as const).map((themeId) => (
                    <button
                      key={themeId}
                      type="button"
                      onClick={() => {
                        onUpdatePreferences({ surfaceTheme: themeId });
                        document.documentElement.setAttribute('data-theme', themeId);
                      }}
                      className={`h-7 px-3 rounded-full text-[11px] font-medium cursor-pointer ${
                        preferences.surfaceTheme === themeId
                          ? 'bg-[#B8E04A]/20 border border-[#B8E04A] text-[#B8E04A]'
                          : 'bg-white/[0.05] text-white/65'
                      }`}
                    >
                      Tema: {themeId}
                    </button>
                  ))}
                </div>
                <p className="text-[10.5px] font-mono text-white/45">
                  Mode Anak: {kidsCfg.enabled ? 'Aktif' : 'Nonaktif'} · Sumber Pribadi: {privateSrc.enabled ? 'Aktif' : 'Nonaktif'}
                </p>
                {authNotice && <p className="text-xs text-[#B8E04A]">{authNotice}</p>}
                {backupStatus && <p className="text-xs text-[#6BCB77]">{backupStatus}</p>}
              </section>

              {/* 1. Listener Profile & Region */}
              <section className="rounded-[22px] bg-[#141B16] border border-white/[0.06] p-4 space-y-4">
                <div>
                  <div className="flex items-center gap-2 mb-2.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-[#9EA89F]">
                    <User className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                    <span>{isEn ? 'Listener Name' : 'Nama Sapaan'}</span>
                  </div>
                  <input
                    type="text"
                    maxLength={32}
                    value={preferences.listenerName}
                    onChange={(e) => onUpdatePreferences({ listenerName: e.target.value })}
                    placeholder={isEn ? 'Your name...' : 'Nama panggilanmu...'}
                    className="w-full h-11 px-4 rounded-full bg-[#0B0F0C] border border-white/[0.08] focus:border-[var(--takt-accent)]/50 focus:outline-none text-[14px] text-[#F5F7F5] placeholder:text-white/35"
                  />
                </div>

                <div className="pt-3 border-t border-white/[0.06]">
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-[#9EA89F]">
                      <Compass className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                      <span>{isEn ? 'Catalog Region' : 'Negara / Wilayah Katalog'}</span>
                    </div>
                    <span className="font-mono text-[11px] text-[var(--takt-accent)]">
                      {preferences.regionCode}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {REGION_OPTIONS.map((reg) => {
                      const active = preferences.regionCode === reg.code;
                      return (
                        <button
                          key={reg.code}
                          type="button"
                          onClick={() => {
                            triggerHaptic(6);
                            onUpdatePreferences({ regionCode: reg.code as RegionCode });
                          }}
                          className={`h-8 px-3 rounded-full text-[12px] font-medium transition-all cursor-pointer ${
                            active
                              ? 'bg-[var(--takt-accent)] text-[#0B0F0C] font-semibold'
                              : 'bg-[#0B0F0C]/70 border border-white/[0.08] text-white/75 hover:border-white/20'
                          }`}
                        >
                          {reg.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* 2. Audio Quality, Crossfade, Auto-Radio, Skip Silence */}
              <section className="rounded-[22px] bg-[#141B16] border border-white/[0.06] p-4 space-y-4">
                <div>
                  <div className="flex items-center gap-2 mb-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-[#9EA89F]">
                    <Volume2 className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                    <span>{isEn ? 'Streaming Quality' : 'Kualitas Streaming'}</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {QUALITY_OPTIONS.map((opt) => {
                      const active = preferences.audioQuality === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            triggerHaptic(6);
                            onUpdatePreferences({ audioQuality: opt.id });
                          }}
                          className={`py-2.5 px-2 rounded-2xl border text-center transition-all cursor-pointer ${
                            active
                              ? 'bg-[var(--takt-accent)] text-[#0B0F0C] border-transparent font-semibold'
                              : 'bg-[#0B0F0C]/70 border-white/[0.08] text-white/80 hover:border-white/20'
                          }`}
                        >
                          <div className="text-[12.5px] leading-tight">{opt.label}</div>
                          <div className={`text-[10px] font-mono mt-0.5 ${active ? 'text-[#0B0F0C]/75' : 'text-[#9EA89F]'}`}>
                            {opt.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Crossfade Slider (0-8s) */}
                <div className="pt-3 border-t border-white/[0.06]">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2 text-[13px] font-medium text-[#F5F7F5]">
                      <Sliders className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                      <span>Crossfade &amp; Gapless</span>
                    </div>
                    <span className="font-mono text-[12px] text-[var(--takt-accent)]">
                      {preferences.crossfadeSec === 0
                        ? isEn
                          ? 'Off'
                          : 'Mati'
                        : `${preferences.crossfadeSec}s`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={8}
                    step={1}
                    value={Math.min(8, preferences.crossfadeSec)}
                    onChange={(e) => onUpdatePreferences({ crossfadeSec: Number(e.target.value) })}
                    className="takt-range w-full"
                    style={{
                      background: `linear-gradient(to right, var(--takt-accent) ${(Math.min(8, preferences.crossfadeSec) / 8) * 100}%, rgba(255,255,255,0.12) ${(Math.min(8, preferences.crossfadeSec) / 8) * 100}%)`,
                    }}
                  />
                  <div className="flex justify-between font-mono text-[10px] text-[#9EA89F] mt-1">
                    <span>0s</span>
                    <span>4s</span>
                    <span>8s</span>
                  </div>
                </div>

                {/* Auto-Radio Toggle */}
                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[13.5px] font-medium text-[#F5F7F5] flex items-center gap-1.5">
                      <Radio className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                      <span>{isEn ? 'Auto-Radio' : 'Auto-Radio Tanpa Henti'}</span>
                    </p>
                    <p className="text-[11.5px] text-[#9EA89F]">
                      {isEn
                        ? 'Find similar tracks automatically when queue ends'
                        : 'Cari & putar lagu serupa otomatis saat antrean habis'}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={preferences.autoRadioEnabled}
                    onClick={() => {
                      triggerHaptic(6);
                      onUpdatePreferences({ autoRadioEnabled: !preferences.autoRadioEnabled });
                    }}
                    className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                      preferences.autoRadioEnabled ? 'bg-[var(--takt-accent)]' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-[#0B0F0C] transition-transform ${
                        preferences.autoRadioEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Smart Auto-Mix Toggle */}
                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[13.5px] font-medium text-[#F5F7F5] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                      <span>Auto-Mix Psikologi</span>
                    </p>
                    <p className="text-[11.5px] text-[#9EA89F]">
                      {isEn
                        ? 'Queue similar mood tracks from local catalog'
                        : 'Tambahkan lagu bermood selaras berdasarkan psikologi musik'}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={preferences.autoMixEnabled}
                    onClick={() => {
                      triggerHaptic(6);
                      onUpdatePreferences({ autoMixEnabled: !preferences.autoMixEnabled });
                    }}
                    className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                      preferences.autoMixEnabled ? 'bg-[var(--takt-accent)]' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-[#0B0F0C] transition-transform ${
                        preferences.autoMixEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Skip Silence Toggle */}
                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[13.5px] font-medium text-[#F5F7F5] flex items-center gap-1.5">
                      <FastForward className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                      <span>{isEn ? 'Skip Long Silence' : 'Lewati Senyap Panjang'}</span>
                    </p>
                    <p className="text-[11.5px] text-[#9EA89F]">
                      {isEn
                        ? 'Automatically advance past quiet intros/outros'
                        : 'Lewati otomatis jeda senyap panjang pada intro/outro lagu'}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={preferences.skipSilenceEnabled}
                    onClick={() => {
                      triggerHaptic(6);
                      onUpdatePreferences({ skipSilenceEnabled: !preferences.skipSilenceEnabled });
                    }}
                    className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                      preferences.skipSilenceEnabled ? 'bg-[var(--takt-accent)]' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-[#0B0F0C] transition-transform ${
                        preferences.skipSilenceEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* A. Configurable Track Load Timeout (10-60s, default 30s, or Unlimited) */}
                <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[13px] font-medium text-[#F5F7F5]">
                      <Clock className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                      <span>
                        {isEn ? 'Track preparation timeout' : 'Batas waktu menyiapkan lagu'}
                      </span>
                    </div>
                    <span className="font-mono text-[12px] text-[var(--takt-accent)]">
                      {preferences.loadTimeoutSec === 0
                        ? isEn
                          ? 'Unlimited'
                          : 'Tanpa batas'
                        : `${preferences.loadTimeoutSec} dtk`}
                    </span>
                  </div>

                  {preferences.loadTimeoutSec > 0 && (
                    <>
                      <input
                        type="range"
                        min={10}
                        max={60}
                        step={5}
                        value={Math.max(10, Math.min(60, preferences.loadTimeoutSec))}
                        onChange={(e) =>
                          onUpdatePreferences({ loadTimeoutSec: Number(e.target.value) })
                        }
                        aria-label="Batas waktu menyiapkan lagu"
                        className="takt-range w-full"
                        style={{
                          background: `linear-gradient(to right, var(--takt-accent) ${((Math.max(10, Math.min(60, preferences.loadTimeoutSec)) - 10) / 50) * 100}%, rgba(255,255,255,0.12) ${((Math.max(10, Math.min(60, preferences.loadTimeoutSec)) - 10) / 50) * 100}%)`,
                        }}
                      />
                      <div className="flex justify-between font-mono text-[10px] text-[#9EA89F]">
                        <span>10 dtk</span>
                        <span>30 dtk</span>
                        <span>60 dtk</span>
                      </div>
                    </>
                  )}

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-[11.5px] text-[#9EA89F]">
                      {isEn
                        ? 'Unlimited (manual Cancel button only)'
                        : 'Tanpa batas (hanya tombol Batal)'}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={preferences.loadTimeoutSec === 0}
                      onClick={() => {
                        triggerHaptic(6);
                        onUpdatePreferences({
                          loadTimeoutSec: preferences.loadTimeoutSec === 0 ? 30 : 0,
                        });
                      }}
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                        preferences.loadTimeoutSec === 0
                          ? 'bg-[var(--takt-accent)]'
                          : 'bg-white/15'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-[#0B0F0C] transition-transform ${
                          preferences.loadTimeoutSec === 0 ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* C. Video Mode Preference (Auto / Now Playing Only / Hidden) */}
                <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
                  <div className="flex items-center gap-2 text-[13px] font-medium text-[#F5F7F5]">
                    <Tv className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                    <span>{isEn ? 'Video Mode' : 'Mode Video'}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'auto', label: isEn ? 'Auto' : 'Otomatis' },
                        {
                          id: 'now-playing',
                          label: isEn ? 'Now Playing Only' : 'Hanya di Now Playing',
                        },
                        { id: 'hidden', label: isEn ? 'Hide' : 'Sembunyikan' },
                      ] as { id: VideoModePreference; label: string }[]
                    ).map((opt) => {
                      const active = preferences.videoMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            triggerHaptic(6);
                            onUpdatePreferences({ videoMode: opt.id });
                          }}
                          className={`py-2 px-2 rounded-2xl border text-[11.5px] leading-tight text-center transition-all cursor-pointer ${
                            active
                              ? 'bg-[var(--takt-accent)] text-[#0B0F0C] border-transparent font-semibold'
                              : 'bg-[#0B0F0C]/70 border-white/[0.08] text-white/80 hover:border-white/20'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  {preferences.videoMode === 'hidden' && (
                    <p className="text-[11px] text-amber-200/85 bg-amber-500/10 border border-amber-400/25 rounded-xl px-3 py-2 leading-relaxed">
                      Kebijakan YouTube meminta pemutar tetap terlihat; sebagian lagu bisa berhenti
                      bila disembunyikan.
                    </p>
                  )}
                </div>

                {/* Android APK Optional Battery Optimization Exemption (user-triggered only) */}
                {isNativeAndroid && (
                    <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[13.5px] font-medium text-[#F5F7F5]">
                          {isEn
                            ? 'Stable background playback'
                            : 'Putar stabil di latar belakang'}
                        </p>
                        <p className="text-[11.5px] text-[#9EA89F]">
                          {ignoringBatteryOpt
                            ? isEn
                              ? 'Battery optimization exemption is active'
                              : 'Pengecualian optimasi baterai sudah aktif'
                            : isEn
                              ? 'Prevent Android from stopping audio when screen is off'
                              : 'Minta pengecualian optimasi baterai agar audio tidak terhenti saat layar mati'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(8);
                          requestAndroidBatteryOptimizationExemption();
                        }}
                        className="h-9 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-[11.5px] font-semibold text-[var(--takt-accent)] shrink-0 cursor-pointer"
                      >
                        {ignoringBatteryOpt ? 'Aktif' : 'Atur'}
                      </button>
                    </div>
                  )}
              </section>

              {/* 3. Diagnostik Sumber (Multi-Source Health) */}
              <section className="rounded-[22px] bg-[#141B16] border border-white/[0.06] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-[#F5F7F5]">
                      <Activity className="w-4 h-4 text-[var(--takt-accent)]" />
                      <span>{isEn ? 'Source Diagnostics' : 'Diagnostik Sumber'}</span>
                    </div>
                    <p className="text-[11.5px] text-[#9EA89F] mt-0.5">
                      {isEn
                        ? 'Live status of browser & server catalog sources'
                        : 'Status langsung sumber katalog dari browser & server'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={diagLoading}
                    onClick={() => {
                      triggerHaptic(6);
                      setDiagOpen(true);
                      void runDiagnostics(true);
                    }}
                    className="h-9 px-3.5 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] text-[12px] font-semibold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${diagLoading ? 'animate-spin' : ''}`} />
                    <span>{diagLoading ? 'Menguji...' : 'Uji sekarang'}</span>
                  </button>
                </div>

                {playbackDiagnostics && (
                  <div className="pt-2 border-t border-white/[0.06] grid grid-cols-2 gap-2 text-[11.5px]">
                    <div className="px-3 py-2 rounded-xl bg-[#0B0F0C]/80 border border-white/[0.05]">
                      <div className="text-[#9EA89F]">Mesin aktif</div>
                      <div className="font-mono font-semibold text-[#F5F7F5] mt-0.5">
                        {playbackDiagnostics.activeEngineKind === 'native-android'
                          ? 'Native · Media3'
                          : 'Web · Audio'}
                      </div>
                    </div>
                    <div className="px-3 py-2 rounded-xl bg-[#0B0F0C]/80 border border-white/[0.05]">
                      <div className="text-[#9EA89F]">Antrean sinkron</div>
                      <div
                        className={`font-semibold mt-0.5 ${
                          playbackDiagnostics.queueParityInSync ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {playbackDiagnostics.queueParityInSync ? 'Ya' : 'Tidak (rekonsiliasi)'}
                      </div>
                    </div>
                    <div className="px-3 py-2 rounded-xl bg-[#0B0F0C]/80 border border-white/[0.05]">
                      <div className="text-[#9EA89F]">Gagal beruntun</div>
                      <div className="font-mono font-semibold text-[#F5F7F5] mt-0.5">
                        {playbackDiagnostics.consecutiveNativeFailures} / 3
                      </div>
                    </div>
                    <div className="px-3 py-2 rounded-xl bg-[#0B0F0C]/80 border border-white/[0.05]">
                      <div className="text-[#9EA89F]">STATE_GUARD terakhir</div>
                      <div className="font-mono text-[10.5px] text-[#F5F7F5] truncate mt-0.5">
                        {playbackDiagnostics.lastStateGuard
                          ? `${playbackDiagnostics.lastStateGuard.from}→${playbackDiagnostics.lastStateGuard.to}`
                          : 'Belum ada'}
                      </div>
                    </div>
                    {Object.keys(playbackDiagnostics.failedTracks).length > 0 && (
                      <div className="col-span-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-400/20">
                        <div className="text-amber-300 font-semibold mb-1">
                          Lagu gagal ({Object.keys(playbackDiagnostics.failedTracks).length})
                        </div>
                        <div className="space-y-0.5 max-h-20 overflow-y-auto font-mono text-[10.5px] text-amber-100/80">
                          {Object.entries(playbackDiagnostics.failedTracks).map(([id, info]) => (
                            <div key={id} className="truncate">
                              {id}: {info.kind} — {info.message}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {(diagOpen || diagItems.length > 0) && (
                  <div className="pt-2 border-t border-white/[0.06] space-y-2">
                    {diagItems.length === 0 && diagLoading ? (
                      <div className="py-3 text-center text-[12px] text-[#9EA89F]">
                        Menguji jalur Piped, Invidious, Audius, Archive, dan server TAKT...
                      </div>
                    ) : (
                      diagItems.map((item) => (
                        <div
                          key={`${item.scope}-${item.id}`}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#0B0F0C]/80 border border-white/[0.05]"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass(item.status)}`} />
                              <span className="text-[12.5px] font-medium text-[#F5F7F5] truncate">
                                {item.label}
                              </span>
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-[#9EA89F]">
                                {item.scope === 'browser' ? 'Browser' : 'Server'}
                              </span>
                            </div>
                            {item.detail && (
                              <p className="text-[11px] text-[#9EA89F] truncate pl-4 mt-0.5">
                                {item.detail}
                              </p>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-[11px] font-semibold text-white/85">
                              {statusText(item.status)}
                            </div>
                            {item.latencyMs > 0 && (
                              <div className="font-mono text-[10px] text-[#9EA89F]">
                                {item.latencyMs} ms
                              </div>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                    {diagCheckedAt && (
                      <p className="text-[10.5px] font-mono text-[#9EA89F] text-right">
                        Diperiksa pukul {new Date(diagCheckedAt).toLocaleTimeString('id-ID')}
                      </p>
                    )}
                  </div>
                )}
              </section>

              {/* 4. Appearance & Language */}
              <section className="rounded-[22px] bg-[#141B16] border border-white/[0.06] p-4 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[13px] font-medium text-[#F5F7F5]">
                    <Palette className="w-4 h-4 text-[var(--takt-accent)]" />
                    <span>{isEn ? 'Accent Color' : 'Aksen Warna'}</span>
                  </div>
                  <div className="flex items-center gap-1.5 p-1 rounded-full bg-[#0B0F0C] border border-white/[0.08]">
                    {(['lime', 'white'] as AccentTheme[]).map((theme) => (
                      <button
                        key={theme}
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          onUpdatePreferences({ accentTheme: theme });
                        }}
                        className={`h-8 px-3.5 rounded-full text-[12px] font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                          preferences.accentTheme === theme
                            ? 'bg-white/[0.14] text-[#F5F7F5]'
                            : 'text-[#9EA89F] hover:text-white'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ background: theme === 'lime' ? '#C6F432' : '#F5F7F5' }}
                        />
                        <span>{theme === 'lime' ? 'Lime' : 'Clean White'}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[13px] font-medium text-[#F5F7F5]">
                    <Globe className="w-4 h-4 text-[var(--takt-accent)]" />
                    <span>{isEn ? 'Language' : 'Bahasa'}</span>
                  </div>
                  <div className="flex items-center gap-1.5 p-1 rounded-full bg-[#0B0F0C] border border-white/[0.08]">
                    {(['id', 'en'] as AppLanguage[]).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          onUpdatePreferences({ language: lang });
                        }}
                        className={`h-8 px-3.5 rounded-full text-[12px] font-medium transition-all cursor-pointer ${
                          preferences.language === lang
                            ? 'bg-[var(--takt-accent)] text-[#0B0F0C] font-semibold'
                            : 'text-[#9EA89F] hover:text-white'
                        }`}
                      >
                        {lang === 'id' ? 'Indonesia' : 'English'}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              {/* 5. Data Saver & Offline Storage Limit */}
              <section className="rounded-[22px] bg-[#141B16] border border-white/[0.06] p-4 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[13.5px] font-medium text-[#F5F7F5] flex items-center gap-1.5">
                      {extraDataSaver ? (
                        <EyeOff className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                      ) : (
                        <ImageIcon className="w-3.5 h-3.5 text-[#9EA89F]" />
                      )}
                      <span>{isEn ? 'Extra Data Saver' : 'Mode Hemat Ekstra'}</span>
                    </p>
                    <p className="text-[11.5px] text-[#9EA89F]">
                      {isEn
                        ? 'Replace album covers with 0-byte geometric art & pause audio prefetch'
                        : 'Ganti sampul lagu dengan pola geometris 0-byte & hentikan prefetch audio'}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={extraDataSaver}
                    onClick={() => {
                      triggerHaptic(6);
                      onToggleExtraDataSaver();
                    }}
                    className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                      extraDataSaver ? 'bg-[var(--takt-accent)]' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-[#0B0F0C] transition-transform ${
                        extraDataSaver ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="pt-3 border-t border-white/[0.06]">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[13px] font-medium text-[#F5F7F5] flex items-center gap-1.5">
                      <HardDrive className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                      <span>{isEn ? 'Offline Quota Limit' : 'Batas Kuota Offline'}</span>
                    </span>
                    <span className="font-mono text-[12px] text-[var(--takt-accent)]">
                      {preferences.offlineLimitMb} MB
                    </span>
                  </div>
                  <input
                    type="range"
                    min={128}
                    max={2048}
                    step={64}
                    value={preferences.offlineLimitMb}
                    onChange={(e) => onUpdatePreferences({ offlineLimitMb: Number(e.target.value) })}
                    className="takt-range w-full"
                    style={{
                      background: `linear-gradient(to right, var(--takt-accent) ${((preferences.offlineLimitMb - 128) / (2048 - 128)) * 100}%, rgba(255,255,255,0.12) ${((preferences.offlineLimitMb - 128) / (2048 - 128)) * 100}%)`,
                    }}
                  />
                  <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-[#9EA89F]">
                    <span>
                      Terpakai: {formatBytes(offlineUsedBytes)} ({offlineUsagePct}%)
                    </span>
                    <span>Sesi: {formatBytes(sessionBytes)}</span>
                  </div>
                </div>

                {/* Quick Maintenance Actions */}
                <div className="pt-3 border-t border-white/[0.06] flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      onClearApiCache();
                    }}
                    className="h-9 px-3.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[12px] text-white/80 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Clear API Cache' : 'Bersihkan Cache API'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      onClearSearchHistory();
                    }}
                    className="h-9 px-3.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[12px] text-white/80 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Clear Search History' : 'Hapus Riwayat Cari'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onReplayIntro();
                    }}
                    className="h-9 px-3.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[12px] text-white/80 flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Replay Intro' : 'Putar Intro'}</span>
                  </button>
                </div>

                {/* PWA Install */}
                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                  <span className="text-[12.5px] text-[#9EA89F]">
                    {isEn ? 'Install App (PWA)' : 'Pasang Aplikasi (PWA)'}
                  </span>
                  <PWAInstallButton variant="panel" />
                </div>
              </section>

              {/* 6. Pemutaran Latar Belakang, Tray Desktop & Laporan Diagnostik */}
              <section className="rounded-[22px] bg-[#141B16] border border-white/[0.06] p-4 space-y-3">
                {isDesktop && (
                  <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/[0.06]">
                    <div>
                      <p className="text-[13px] font-medium text-[#F5F7F5]">
                        {isEn ? 'Minimize to Tray on Close' : 'Sembunyikan ke Tray saat Ditutup'}
                      </p>
                      <p className="text-[11px] text-[#9EA89F]">
                        {isEn
                          ? 'Keep music playing in background when closing the window.'
                          : 'Musik tetap menyala saat jendela utama ditutup.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={trayOnClose}
                      aria-label="Sembunyikan ke Tray saat Ditutup"
                      onClick={() => {
                        const next = !trayOnClose;
                        setTrayOnClose(next);
                        void window.taktDesktop?.setTrayOnClose?.(next);
                      }}
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                        trayOnClose ? 'bg-[var(--takt-accent)]' : 'bg-white/15'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-[#0B0F0C] transition-transform ${
                          trayOnClose ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyDiagReport}
                    className="min-h-[44px] px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[12px] font-medium text-[#F5F7F5] cursor-pointer"
                  >
                    {diagCopied
                      ? isEn ? 'Diagnostic Report Copied' : 'Laporan Diagnostik Tersalin'
                      : isEn ? 'Copy Diagnostic Report' : 'Salin Laporan Diagnostik'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBatteryGuideOpen((v) => !v)}
                    className="min-h-[44px] px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[12px] font-medium text-[#F5F7F5] cursor-pointer"
                  >
                    {batteryGuideOpen
                      ? isEn ? 'Hide Battery Guide' : 'Tutup Panduan Baterai'
                      : isEn ? 'Background Battery Guide' : 'Panduan Baterai Latar Belakang'}
                  </button>
                </div>

                {batteryGuideOpen && (
                  <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
                    {OEM_BATTERY_GUIDES.map((g) => (
                      <div key={g.brand} className="rounded-xl bg-black/25 p-3 space-y-1">
                        <p className="text-[12px] font-semibold text-[var(--takt-accent)]">
                          {g.brand} <span className="text-[#9EA89F] font-normal">({g.osName})</span>
                        </p>
                        <ol className="list-decimal list-inside space-y-0.5 text-[11px] text-[#C8D1CA]">
                          {g.steps.map((step) => (
                            <li key={step}>{step}</li>
                          ))}
                        </ol>
                      </div>
                    ))}
                    <p className="text-[11px] text-[#9EA89F] leading-relaxed">
                      {IOS_SAFARI_BACKGROUND_NOTE}
                    </p>
                  </div>
                )}
              </section>

              {/* 7. Tentang TAKT, Lisensi & Ketentuan Layanan */}
              <section className="rounded-[22px] bg-[#141B16] border border-white/[0.06] p-4 space-y-2">
                <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#F5F7F5]">
                  <Info className="w-4 h-4 text-[var(--takt-accent)]" />
                  <span>{isEn ? 'About TAKT & Licenses' : 'Tentang TAKT & Lisensi'}</span>
                </div>
                <p className="text-[11.5px] text-[#9EA89F] leading-relaxed">
                  {isEn
                    ? 'TAKT streams audio from multiple open third-party catalogs (YouTube/Piped/Invidious, Audius, Jamendo, Internet Archive, and LRCLIB). Availability of individual songs depends on those external services and your network. TAKT Studio tracks are built-in offline instrumentals.'
                    : 'TAKT memutar musik melalui beberapa katalog pihak ketiga (YouTube/Piped/Invidious, Audius, Jamendo, Internet Archive, serta LRCLIB untuk lirik). Ketersediaan tiap lagu bergantung pada layanan eksternal tersebut dan kondisi jaringan Anda. Katalog TAKT Studio adalah instrumental bawaan untuk mode offline.'}
                </p>
                <p className="text-[11px] text-[#8A948C] leading-relaxed">
                  {isEn
                    ? 'Third-party extractors (NewPipeExtractor — GPLv3 on Android; yt-dlp — Unlicense on Windows) may be affected by upstream platform changes or Terms of Service restrictions. Official/open fallbacks (Audius, Jamendo, Archive, IFrame) remain available.'
                    : 'Ekstraktor pihak ketiga (NewPipeExtractor — GPLv3 di Android; yt-dlp — Unlicense di Windows) tunduk pada perubahan sistem dan Ketentuan Layanan platform sumber. Jalur cadangan terbuka (Audius, Jamendo, Archive, IFrame resmi) tetap dipertahankan.'}
                </p>
              </section>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

