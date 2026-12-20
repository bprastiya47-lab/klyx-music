import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bug,
  Check,
  ChevronDown,
  Cpu,
  Download,
  ExternalLink,
  HardDrive,
  Heart,
  Info,
  Layers,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Wifi,
} from 'lucide-react';
import { APP_VERSION } from '../../brand/brand';
import { getAppLocale } from '../../i18n';
import {
  FOLLOW_SUBSCRIBE_CHANNELS,
  OHTERNYATA_ECOSYSTEM_APPS,
  buildNonPersonalBugReport,
} from '../../utils/demoAndRelease';
import type { DesktopDiagnosticsSnapshot } from '../../lib/api';
import { exportDiagReport } from '../../lib/diag';
import {
  reloadWithFreshBundle,
  type AppVersionManifest,
} from '../../services/autoUpdater';
import {
  flushOfflineScrobbleQueue,
  loadOfflineScrobbleQueue,
  loadScrobblerConfig,
  saveScrobblerConfig,
  type ScrobblerConfig,
} from '../../services/integrations/scrobbler';
import { saveDiscordRpcConfig } from '../../services/integrations/discordRpc';
import {
  getDetailedStorageEstimate,
  type DetailedStorageEstimate,
} from '../../services/storagePersistence';
import { checkNetworkHealthPing } from '../../hooks/useOnlineStatus';
import type { AuthDiagnosticsSnapshot } from '../../services/social/supabaseClient';
import type { SourceDiagnosticItem } from '../../services/sources/types';
import type { AppPreferences } from '../../utils/appPreferences';
import { SettingsToggleSwitch } from './SettingsToggleSwitch';

const INTRO_MODE_OPTIONS: Array<{ id: NonNullable<AppPreferences['introMode']>; label: string }> = [
  { id: 'full', label: 'Penuh' },
  { id: 'short', label: 'Singkat' },
  { id: 'off', label: 'Mati' },
];

export interface AboutDiagnosticsTabProps {
  preferences: AppPreferences;
  onUpdatePreferences: (patch: Partial<AppPreferences>) => void;
  onClose: () => void;
  onReplayIntro: () => void;
  onOpenWhatsNew?: () => void;
  onOpenSourceStatus?: () => void;
  onNotify?: (msg: string) => void;
  isDesktop: boolean;
  isNativeAndroid: boolean;
  installedVersion: string;
  updateChecking: boolean;
  updateCheckStatus: 'idle' | 'available' | 'up-to-date' | 'offline' | 'error';
  latestUpdateManifest: AppVersionManifest | null;
  onCheckUpdateNow: () => Promise<void>;
  advancedOpen: boolean;
  onToggleAdvancedOpen: () => void;
  expLyricsEnabled: boolean;
  onToggleExpLyrics: () => void;
  diagLoading: boolean;
  diagItems: SourceDiagnosticItem[];
  onRunDiagnostics: () => Promise<void>;
  diagCopied: boolean;
  onSetDiagCopied: (copied: boolean) => void;
  authDiag: AuthDiagnosticsSnapshot | null;
  authDiagCopied: boolean;
  onCopyAuthDiagnostics: () => void;
  playbackDiagnostics?: {
    activeEngineKind: 'native-android' | 'web';
    queueParityInSync: boolean;
    consecutiveNativeFailures: number;
    lastStateGuard: { from: string; to: string; reason: string } | null;
    failedTracks: Record<string, { kind: string; message: string }>;
  };
}

export const AboutDiagnosticsTab: React.FC<AboutDiagnosticsTabProps> = ({
  preferences,
  onUpdatePreferences,
  onClose,
  onReplayIntro,
  onOpenWhatsNew,
  onOpenSourceStatus,
  onNotify,
  isDesktop,
  isNativeAndroid,
  installedVersion,
  updateChecking,
  updateCheckStatus,
  latestUpdateManifest,
  onCheckUpdateNow,
  advancedOpen,
  onToggleAdvancedOpen,
  expLyricsEnabled,
  onToggleExpLyrics,
  diagLoading,
  diagItems,
  onRunDiagnostics,
  diagCopied,
  onSetDiagCopied,
  authDiag,
  authDiagCopied,
  onCopyAuthDiagnostics,
  playbackDiagnostics,
}) => {
  const [scrobbler, setScrobbler] = useState<ScrobblerConfig>(() => loadScrobblerConfig());
  const [queueCount, setQueueCount] = useState<number>(() => loadOfflineScrobbleQueue().length);
  const [scrobbleMsg, setScrobbleMsg] = useState<string | null>(null);
  const [flushingQueue, setFlushingQueue] = useState(false);
  const [bugReportCopied, setBugReportCopied] = useState(false);

  // One-screen Cross-Platform Diagnostics snapshot
  const [storageDiag, setStorageDiag] = useState<DetailedStorageEstimate | null>(null);
  const [desktopDiag, setDesktopDiag] = useState<DesktopDiagnosticsSnapshot | null>(null);
  const [swStatus, setSwStatus] = useState<'active' | 'registered' | 'unsupported' | 'none'>('none');
  const [netHealthy, setNetHealthy] = useState<boolean | null>(null);

  const webAudioSupported =
    typeof window !== 'undefined' &&
    Boolean(
      window.AudioContext ||
        (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext
    );

  const refreshCrossPlatformDiag = async () => {
    const [storage, healthy] = await Promise.all([
      getDetailedStorageEstimate(false),
      checkNetworkHealthPing(),
    ]);
    setStorageDiag(storage);
    setNetHealthy(healthy);

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg?.active) setSwStatus('active');
        else if (reg) setSwStatus('registered');
        else setSwStatus('none');
      } catch {
        setSwStatus('none');
      }
    } else {
      setSwStatus('unsupported');
    }

    if (typeof window !== 'undefined' && window.taktDesktop?.getDesktopDiagnostics) {
      try {
        const snap = await window.taktDesktop.getDesktopDiagnostics();
        setDesktopDiag(snap);
      } catch {
        setDesktopDiag(null);
      }
    }
  };

  useEffect(() => {
    void refreshCrossPlatformDiag();
  }, []);

  const updateScrobbler = (patch: Partial<ScrobblerConfig>) => {
    const saved = saveScrobblerConfig(patch);
    setScrobbler(saved);
  };

  const handleFlushQueue = async () => {
    setFlushingQueue(true);
    setScrobbleMsg(null);
    const res = await flushOfflineScrobbleQueue({ config: scrobbler });
    setFlushingQueue(false);
    setQueueCount(res.remaining);
    setScrobbleMsg(
      res.flushed > 0
        ? `${res.flushed} scrobble berhasil dikirim (tersisa ${res.remaining}).`
        : res.remaining > 0
          ? `Belum terkirim (${res.remaining} antrean). Pastikan online & token benar.`
          : 'Antrean scrobble sudah kosong.'
    );
  };

  return (
    <section className="space-y-5">
      <div className="space-y-1">
        <h3 className="font-display text-base sm:text-lg font-bold text-[#F4F7F4]">
          Tentang, Pembaruan &amp; Diagnostik
        </h3>
        <p className="text-xs text-[#8E9690]">
          Versi aplikasi, cek pembaruan otomatis, diagnostik lintas platform, scrobbling &amp; ekosistem OHTERNYATA
        </p>
      </div>

      {/* Top 2-Column Wide Studio Grid matching Audio & DSP */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* LEFT COLUMN: Version + Updates + Advanced/Scrobbling */}
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] p-5 space-y-3.5">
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
              onClick={() => void onCheckUpdateNow()}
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
                    ? 'Rilis resmi dari GitHub Releases (dengan verifikasi SHA-256)'
                    : 'Versi web terbaru siap dimuat ulang'}
                  {latestUpdateManifest.buildTime ? (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span>
                        {new Date(latestUpdateManifest.buildTime).toLocaleDateString('id-ID')}
                      </span>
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

          {/* Quick Actions: What's New v13, /status, Non-Personal Bug Report */}
          <div className="pt-2 flex flex-wrap items-center gap-2 border-t border-white/[0.06]">
            {onOpenWhatsNew && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenWhatsNew();
                }}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#C4F135]/14 hover:bg-[#C4F135]/22 border border-[#C4F135]/35 text-xs font-semibold text-[#C4F135] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Apa yang Baru (v13)</span>
              </button>
            )}
            {onOpenSourceStatus && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSourceStatus();
                }}
                className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Activity className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span>Status Sumber (/status)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const report = buildNonPersonalBugReport({
                  appVersion: installedVersion || APP_VERSION,
                  platform: isDesktop ? 'desktop' : isNativeAndroid ? 'android' : 'web',
                  locale: getAppLocale(),
                  theme: preferences.surfaceTheme || 'warm',
                });
                navigator.clipboard?.writeText(report).catch(() => {});
                setBugReportCopied(true);
                onNotify?.('Laporan bug non-personal disalin ke papan klip.');
                window.setTimeout(() => setBugReportCopied(false), 2400);
              }}
              className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-white/90 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Bug className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
              <span>{bugReportCopied ? 'Laporan Bug Disalin' : 'Lapor Bug / Masukan'}</span>
            </button>
          </div>
        </div>

        {/* Lanjutan & Diagnostik Card */}
        <div className="rounded-2xl bg-[#121613] border border-white/[0.08] overflow-hidden">
          <button
            type="button"
            onClick={onToggleAdvancedOpen}
            className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-white/[0.03] text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <Activity className="w-4 h-4 text-[#A1A8A3] shrink-0" />
              <div>
                <p className="text-sm font-semibold text-[#F4F7F4]">Lanjutan, Scrobbling &amp; Sumber</p>
                <p className="text-xs text-[#8E9690] mt-0.5">
                  Intro, Discord Desktop, Last.fm / ListenBrainz, penyedia lirik &amp; log sumber
                </p>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-[#636C66] transition-transform duration-150 ${
                advancedOpen ? 'rotate-180 text-[#C4F135]' : ''
              }`}
            />
          </button>

          {advancedOpen && (
            <div className="px-5 pb-5 pt-2 space-y-4 border-t border-white/[0.08] bg-[#0F1410]">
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

              <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-white">Discord Rich Presence (Opt-in)</p>
                  <p className="text-[11px] text-white/50">
                    Tampilkan judul &amp; artis di Discord Desktop tanpa mengirim data akun pribadi
                  </p>
                </div>
                <SettingsToggleSwitch
                  checked={preferences.discordRpcEnabled !== false}
                  onChange={() => {
                    const nextEnabled = preferences.discordRpcEnabled === false;
                    onUpdatePreferences({ discordRpcEnabled: nextEnabled });
                    saveDiscordRpcConfig({ enabled: nextEnabled });
                  }}
                  label="Discord Rich Presence"
                />
              </div>

              {/* Last.fm & ListenBrainz Scrobbling */}
              <div className="pt-3 border-t border-white/[0.06] space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-white">
                      Scrobbling (Last.fm &amp; ListenBrainz)
                    </p>
                    <p className="text-[11px] text-white/50">
                      Opsional · Catat riwayat putar secara otomatis dengan antrean offline
                    </p>
                  </div>
                  <SettingsToggleSwitch
                    checked={scrobbler.enabled}
                    onChange={() => updateScrobbler({ enabled: !scrobbler.enabled })}
                    label="Aktifkan Scrobbling"
                  />
                </div>

                {scrobbler.enabled && (
                  <div className="rounded-xl bg-[#111111] border border-white/[0.07] p-3.5 space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-medium text-white/80">
                          ListenBrainz User Token
                        </label>
                        <SettingsToggleSwitch
                          checked={scrobbler.listenBrainzEnabled}
                          onChange={() =>
                            updateScrobbler({ listenBrainzEnabled: !scrobbler.listenBrainzEnabled })
                          }
                          label="Aktifkan ListenBrainz"
                        />
                      </div>
                      <input
                        type="password"
                        value={scrobbler.listenBrainzToken}
                        onChange={(e) => updateScrobbler({ listenBrainzToken: e.target.value })}
                        placeholder="Masukkan token ListenBrainz (disimpan lokal)"
                        className="w-full h-9 rounded-lg bg-[#1A1A1A] border border-white/10 px-3 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[var(--takt-accent)]"
                      />
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-medium text-white/80">
                          Last.fm API Key &amp; Session Key
                        </label>
                        <SettingsToggleSwitch
                          checked={scrobbler.lastFmEnabled}
                          onChange={() =>
                            updateScrobbler({ lastFmEnabled: !scrobbler.lastFmEnabled })
                          }
                          label="Aktifkan Last.fm"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="password"
                          value={scrobbler.lastFmApiKey}
                          onChange={(e) => updateScrobbler({ lastFmApiKey: e.target.value })}
                          placeholder="Last.fm API Key"
                          className="h-9 rounded-lg bg-[#1A1A1A] border border-white/10 px-3 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[var(--takt-accent)]"
                        />
                        <input
                          type="password"
                          value={scrobbler.lastFmSessionKey}
                          onChange={(e) => updateScrobbler({ lastFmSessionKey: e.target.value })}
                          placeholder="Last.fm Session Key (sk)"
                          className="h-9 rounded-lg bg-[#1A1A1A] border border-white/10 px-3 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[var(--takt-accent)]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                      <span className="font-mono text-[11px] text-white/55">
                        Antrean offline: {queueCount} lagu
                      </span>
                      <button
                        type="button"
                        disabled={flushingQueue}
                        onClick={() => void handleFlushQueue()}
                        className="h-8 px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-[11px] font-medium text-white cursor-pointer disabled:opacity-50"
                      >
                        {flushingQueue ? 'Mengirim...' : 'Kirim Antrean Sekarang'}
                      </button>
                    </div>
                    {scrobbleMsg && (
                      <p className="text-[11px] text-[var(--takt-accent)]">{scrobbleMsg}</p>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-white">
                    Penyedia Lirik Eksperimental
                  </p>
                  <p className="text-[11px] text-white/50">
                    Bawaan nonaktif — hanya untuk pengujian penyedia lirik tambahan
                  </p>
                </div>
                <SettingsToggleSwitch
                  checked={expLyricsEnabled}
                  onChange={onToggleExpLyrics}
                  label="Penyedia Lirik Eksperimental"
                />
              </div>

              <div className="pt-3 border-t border-white/[0.06] space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void onRunDiagnostics()}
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
                      onSetDiagCopied(true);
                      window.setTimeout(() => onSetDiagCopied(false), 1800);
                    }}
                    className="h-9 px-3.5 rounded-full border border-white/15 hover:bg-white/[0.08] text-xs text-white/85 cursor-pointer"
                  >
                    {diagCopied ? 'Laporan Disalin' : 'Salin Laporan'}
                  </button>
                  {authDiag && (
                    <button
                      type="button"
                      onClick={onCopyAuthDiagnostics}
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
                            item.status === 'ok' ? 'text-[#C4F135]' : 'text-[#F59E0B]'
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

        {/* RIGHT COLUMN: One-Screen Cross-Platform Diagnostics Panel */}
        <div
          className="rounded-2xl bg-[#121613] border border-white/[0.08] p-5 space-y-4"
          data-testid="cross-platform-diagnostics"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-[#F4F7F4]">Diagnostik Lintas Platform</p>
              <p className="text-xs text-[#8E9690] mt-0.5">
                Status langsung WebAudio, Bridge Native/Desktop, Service Worker, Storage &amp; Jaringan
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refreshCrossPlatformDiag()}
              className="h-8 px-3 rounded-xl border border-white/[0.10] bg-white/[0.05] hover:bg-white/[0.10] text-xs font-semibold text-[#F4F7F4] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3 h-3 text-[#C4F135]" />
              <span>Segarkan</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.07] p-3.5 flex items-start gap-2.5">
              <Radio className="w-4 h-4 text-[#C4F135] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-[11px] text-[#8E9690]">WebAudio DSP</p>
                <p className="text-xs font-semibold text-[#F4F7F4] mt-0.5">
                  {webAudioSupported ? 'Siap (Aktif)' : 'Tidak Didukung'}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.07] p-3.5 flex items-start gap-2.5">
              <Cpu className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-[11px] text-[#8E9690]">Bridge Native / Desktop</p>
                <p className="text-xs font-semibold text-[#F4F7F4] truncate mt-0.5">
                  {isDesktop
                    ? `Electron (${desktopDiag?.platform || window.taktDesktop?.platform || 'desktop'}${
                        desktopDiag?.wayland ? ' · Wayland' : ''
                      })`
                    : isNativeAndroid
                      ? 'Capacitor Android ExoPlayer'
                      : 'Web / PWA Sandbox'}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.07] p-3.5 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-[11px] text-[#8E9690]">Service Worker</p>
                <p className="text-xs font-semibold text-[#F4F7F4] mt-0.5">
                  {swStatus === 'active'
                    ? 'Aktif (Offline Siap)'
                    : swStatus === 'registered'
                      ? 'Terdaftar'
                      : swStatus === 'unsupported'
                        ? 'Mode Native'
                        : 'Siaga'}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.07] p-3.5 flex items-start gap-2.5">
              <HardDrive className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-[11px] text-[#8E9690]">Penyimpanan &amp; Kuota</p>
                <p className="text-xs font-semibold text-[#F4F7F4] truncate mt-0.5">
                  {storageDiag?.supported
                    ? `${storageDiag.persisted ? 'Persisten' : 'Sementara'} · ${storageDiag.usageMb} / ${storageDiag.quotaMb} MB`
                    : 'Tidak tersedia'}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.07] p-3.5 flex items-start gap-2.5">
              <Wifi className="w-4 h-4 text-[#C4F135] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-[11px] text-[#8E9690]">Jaringan &amp; Health-Ping</p>
                <p className="text-xs font-semibold text-[#F4F7F4] mt-0.5">
                  {netHealthy === null
                    ? 'Memeriksa...'
                    : netHealthy
                      ? 'Online Terverifikasi'
                      : 'Offline / Terbatas'}
                </p>
              </div>
            </div>

            {desktopDiag && (
              <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.07] p-3.5 flex items-start gap-2.5">
                <Activity className="w-4 h-4 text-violet-300 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-[11px] text-[#8E9690]">Integrasi Desktop</p>
                  <p className="text-xs font-semibold text-[#F4F7F4] truncate mt-0.5">
                    Tray {desktopDiag.trayActive ? 'OK' : 'Off'} ·{' '}
                    {desktopDiag.mpris?.dbusActive ? 'MPRIS2' : 'Waybar JSON'}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom 2-Column Community & Ecosystem Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
      {/* Ikuti & Subscribe (Non-Intrusif, 0 Iklan, Tanpa Pop-up) */}
      <div className="rounded-2xl bg-[#121613] border border-white/[0.08] p-5 space-y-3.5">
        <div className="flex items-start gap-3">
          <Heart className="w-4 h-4 text-[#C4F135] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0 space-y-0.5">
            <h4 className="text-sm font-semibold text-white">Ikuti &amp; Subscribe ReFourX</h4>
            <p className="text-xs text-white/55 leading-relaxed">
              ReFourX gratis tanpa iklan dan tanpa pop-up pengganggu. Ikuti kanal resmi kami untuk
              pembaruan versi, demo fitur audio terbaru, dan panduan ReFourX Studio.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {FOLLOW_SUBSCRIBE_CHANNELS.map((ch) => (
            <a
              key={ch.id}
              href={ch.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group rounded-xl bg-[#121513] hover:bg-[#161B17] border border-white/[0.07] hover:border-[#C4F135]/40 p-3.5 flex flex-col justify-between gap-2 transition-colors"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">{ch.label}</span>
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#C4F135]/15 text-[#C4F135]">
                    {ch.action}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-white/65">{ch.handle}</p>
                <p className="text-[11px] text-white/50 leading-snug">{ch.description}</p>
              </div>
              <span className="text-[11px] font-semibold text-[#C4F135] inline-flex items-center gap-1">
                <span>
                  {ch.action} {ch.label}
                </span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </span>
            </a>
          ))}
        </div>
      </div>

      {/* OHTERNYATA Ecosystem */}
      <div className="rounded-2xl bg-[#121613] border border-white/[0.08] p-5 space-y-3.5">
        <div className="flex items-start gap-3">
          <Layers className="w-4 h-4 text-white/75 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0 space-y-0.5">
            <h4 className="text-sm font-semibold text-white">Ekosistem OHTERNYATA</h4>
            <p className="text-xs text-white/55">
              Karya independen lain yang dibangun bersama ReFourX dengan prinsip ringan &amp; ramah
              privasi.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {OHTERNYATA_ECOSYSTEM_APPS.map((app) => (
            <a
              key={app.id}
              href={app.url}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl bg-[#121513] hover:bg-[#171B18] border border-white/[0.07] hover:border-white/20 p-3.5 flex flex-col justify-between gap-2.5 transition-colors"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: app.accentHex }}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-bold text-white">{app.name}</span>
                </div>
                <p className="text-[11px] font-medium text-white/70">{app.tagline}</p>
                <p className="text-[11px] text-white/48 leading-snug">{app.description}</p>
              </div>
              <span className="text-[10px] font-mono text-white/55 inline-flex items-center gap-1 truncate">
                <span className="truncate">{app.domain}</span>
                <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
              </span>
            </a>
          ))}
        </div>
      </div>
      </div>
    </section>
  );
};
