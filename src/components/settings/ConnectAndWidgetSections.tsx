import React, { useEffect, useState } from 'react';
import {
  Headphones,
  Heart,
  LayoutGrid,
  Mic,
  Monitor,
  Music2,
  Pause,
  Play,
  QrCode,
  SkipBack,
  SkipForward,
  Smartphone,
} from 'lucide-react';
import { triggerHaptic } from '../../utils/appPreferences';
import {
  buildQrVisualMatrix,
  createQrLoginSession,
  getDefaultConnectDeviceName,
  type QrLoginSession,
} from '../../services/auth/klyxConnect';
import {
  dispatchWidgetAction,
  useWidgetPrefs,
  useWidgetSnapshot,
  type WidgetQuickMoodId,
} from '../../features/v10/widgets/widgetBridge';
import {
  applyFloatingIslandConfig,
  checkFloatingIslandPermission,
  loadFloatingIslandConfig,
  requestFloatingIslandPermission,
  type FloatingIslandConfig,
  type FloatingIslandSize,
} from '../../services/nativeFloatingIsland';
import { SettingsToggleSwitch } from './SettingsToggleSwitch';

export const KlyxConnectSettingsSection: React.FC = () => {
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
      <div className="rounded-2xl bg-[#121713] border border-white/[0.08] divide-y divide-white/[0.08]">
        <div className="px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Smartphone className="w-4 h-4 text-[#C4F135] shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">
                Perangkat Aktif: {getDefaultConnectDeviceName()}
              </p>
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
          <div className="px-5 py-4 flex flex-col sm:flex-row items-center gap-4 bg-[#0F1410]">
            <div
              className="p-2.5 rounded-xl bg-white shrink-0"
              aria-label={`Kode QR ReFourX Connect ${session.pairingCode}`}
            >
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

export const WidgetEcosystemSettingsSection: React.FC<{ isDesktop: boolean }> = ({ isDesktop }) => {
  const snapshot = useWidgetSnapshot();
  const [widgetPrefs, updateWidgetPrefs] = useWidgetPrefs();
  const [electronMiniOpen, setElectronMiniOpen] = useState(false);
  const [islandCfg, setIslandCfg] = useState<FloatingIslandConfig>(() => loadFloatingIslandConfig());
  const [islandPerm, setIslandPerm] = useState<{ supported: boolean; granted: boolean; running: boolean }>({
    supported: false,
    granted: false,
    running: false,
  });
  const [islandNotice, setIslandNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void checkFloatingIslandPermission().then((perm) => {
      if (active) setIslandPerm(perm);
    });
    return () => {
      active = false;
    };
  }, []);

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

  const handleToggleFloatingIsland = async () => {
    triggerHaptic(6);
    setIslandNotice(null);
    const nextEnabled = !islandCfg.enabled;
    const res = await applyFloatingIslandConfig({ enabled: nextEnabled });
    setIslandCfg(res.config);
    if (res.requiresPermission) {
      setIslandNotice('Izin "Tampilkan di atas aplikasi lain" diperlukan sebelum mengaktifkan overlay.');
    } else {
      const perm = await checkFloatingIslandPermission();
      setIslandPerm(perm);
    }
  };

  const handleFloatingIslandSize = async (size: FloatingIslandSize) => {
    triggerHaptic(4);
    const res = await applyFloatingIslandConfig({ size });
    setIslandCfg(res.config);
  };

  const handleRequestOverlayPermission = async () => {
    triggerHaptic(6);
    const res = await requestFloatingIslandPermission();
    if (res.granted) {
      setIslandPerm((prev) => ({ ...prev, granted: true }));
      setIslandNotice('Izin overlay aktif. Kini kamu bisa menyalakan Floating Dynamic Island.');
    } else if (res.openedSettings) {
      setIslandNotice('Aktifkan izin overlay ReFourX di setelan Android lalu kembali ke sini.');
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

      <div className="rounded-2xl bg-[#121713] border border-white/[0.08] divide-y divide-white/[0.08]">
        <div className="px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Monitor className="w-4 h-4 text-[#C4F135] shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">
                {isDesktop
                  ? 'Mini-Widget Desktop Melayang (Always-on-Top)'
                  : 'Pratinjau Mini-Widget Melayang'}
              </p>
              <p className="text-xs text-white/50">
                {isDesktop
                  ? 'Jendela transparan tanpa bingkai di atas aplikasi lain, sinkron real-time dengan ReFourX'
                  : 'Tampilkan mini-player melayang yang dapat digeser langsung di layar browser'}
              </p>
            </div>
          </div>
          <SettingsToggleSwitch
            checked={miniWidgetActive}
            onChange={handleToggleMiniWidget}
            label="Mini-Widget Melayang"
          />
        </div>

        <div className="px-5 py-4 space-y-3.5">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-medium text-white">Tampilkan Lirik Aktif di Mini-Widget</p>
              <p className="text-[11px] text-white/45">
                Menampilkan baris lirik sinkron yang sedang berjalan di bawah kontrol pemutar
              </p>
            </div>
            <SettingsToggleSwitch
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
            <SettingsToggleSwitch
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

        <div className="px-5 py-4 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <Smartphone className="w-4 h-4 text-[#C4F135] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">
                  Floating Dynamic Island Overlay (Android)
                </p>
                <p className="text-xs text-white/50">
                  Kapsul mini melayang di atas aplikasi lain, bisa digeser dan tidur otomatis saat layar mati
                </p>
              </div>
            </div>
            <SettingsToggleSwitch
              checked={islandCfg.enabled}
              onChange={() => void handleToggleFloatingIsland()}
              label="Floating Dynamic Island Overlay"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pl-7">
            <div className="inline-flex rounded-lg bg-[#0B0F0C] p-0.5 border border-white/[0.08]">
              {(['compact', 'standard'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => void handleFloatingIslandSize(sz)}
                  className={`px-3 py-1.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                    islandCfg.size === sz
                      ? 'bg-[#C4F135] text-[#0B0F0C]'
                      : 'text-[#8E9690] hover:text-[#F4F7F4]'
                  }`}
                >
                  {sz === 'compact' ? 'Compact' : 'Standard'}
                </button>
              ))}
            </div>
            {islandPerm.supported && !islandPerm.granted && (
              <button
                type="button"
                onClick={() => void handleRequestOverlayPermission()}
                className="h-8 px-3 rounded-lg bg-[#C4F135]/15 border border-[#C4F135]/35 text-[11px] font-semibold text-[#C4F135] hover:bg-[#C4F135]/25 cursor-pointer"
              >
                Berikan Izin Overlay
              </button>
            )}
          </div>
          {islandNotice && (
            <p className="pl-7 text-[11px] text-[#C4F135]/90">{islandNotice}</p>
          )}
        </div>

        <div className="px-5 py-4 space-y-4 bg-[#0F1410]">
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
              <span>Uji Mic Leo</span>
            </button>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-white/50">
              1. Widget Pemutar + Panggil Leo (4×1 &amp; 4×2)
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
                  {snapshot.voiceListening ? 'Asisten Leo mendengarkan...' : snapshot.artist}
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
                  aria-label="Preview Panggil Mic Leo"
                >
                  <Mic className="w-4 h-4 stroke-[2.4]" />
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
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
                      aria-label="Panggil Mic Leo dari Widget Lirik"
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
                  <span className="text-[11px] font-bold">Panggil Leo</span>
                </button>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-white/45 leading-relaxed">
            Android &amp; iOS: tahan layar beranda lalu pilih{' '}
            <strong className="text-white/75">Widget → ReFourX</strong>. Di Desktop, tekan{' '}
            <strong className="text-white/75">Ctrl + Shift + X</strong> kapan saja untuk memanggil Asisten Leo langsung dari latar belakang.
          </p>
        </div>
      </div>
    </section>
  );
};
