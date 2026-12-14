import React, { useEffect, useState } from 'react';
import { BatteryCharging, Bluetooth, Headphones, Mic, Smartphone } from 'lucide-react';
import {
  getNativeScreenOffVoiceStatus,
  isAndroidScreenOffVoiceSupported,
  mapNativeRouteToVoiceAudioRoute,
  requestAndroidBatteryOptimizationExemption,
  startNativeScreenOffVoiceStandby,
  stopNativeScreenOffVoiceStandby,
  subscribeNativeVoiceStatus,
  triggerNativeScreenOffVoiceListening,
  type NativeScreenOffVoiceStatus,
} from './nativeVoiceBridge';
import { dispatchWidgetAction } from '../widgets/widgetBridge';
import { LeoBrainSettingsCard } from './LeoBrainSettingsCard';
import type { LeoBrainMode } from './leoMiddleBrain';

interface VoiceScreenOffSettingsSectionProps {
  onNotify?: (message: string) => void;
  onBrainModeChange?: (mode: LeoBrainMode) => void;
}

export const VoiceScreenOffSettingsSection: React.FC<VoiceScreenOffSettingsSectionProps> = ({
  onNotify,
  onBrainModeChange,
}) => {
  const androidNative = isAndroidScreenOffVoiceSupported();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<NativeScreenOffVoiceStatus>({
    supported: androidNative,
    standbyEnabled: false,
    standbyRunning: false,
    listening: false,
    hasMicPermission: false,
    audioRoute: 'speaker',
  });

  useEffect(() => {
    if (!androidNative) return;
    let active = true;
    void getNativeScreenOffVoiceStatus().then((st) => {
      if (active) setStatus(st);
    });
    const unsub = subscribeNativeVoiceStatus((ev) => {
      if (!active) return;
      setStatus((prev) => ({
        ...prev,
        standbyEnabled: ev.standbyRunning,
        standbyRunning: ev.standbyRunning,
        listening: ev.listening,
        audioRoute: ev.audioRoute,
        phase: ev.phase,
      }));
      if (ev.phase === 'permission_denied') {
        onNotify?.('Izin mikrofon ditolak — aktifkan izin Mikrofon di Pengaturan Android untuk Siaga Layar Mati.');
      } else if (ev.phase === 'standby') {
        onNotify?.('Siaga Layar Mati aktif: ucapkan "Halo Leo" atau "Hey Leo" kapan saja.');
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [androidNative, onNotify]);

  const handleToggleScreenOff = async () => {
    if (!androidNative) {
      onNotify?.(
        'Mode layar mati membutuhkan aplikasi Android ReFourX (APK). Di browser web, gunakan tombol Leo atau mode siaga saat layar menyala.'
      );
      return;
    }
    setBusy(true);
    try {
      if (status.standbyRunning || status.standbyEnabled) {
        await stopNativeScreenOffVoiceStandby();
        setStatus((prev) => ({ ...prev, standbyEnabled: false, standbyRunning: false, listening: false }));
        onNotify?.('Siaga Suara Layar Mati ("Halo Leo") dimatikan.');
      } else {
        const res = await startNativeScreenOffVoiceStandby('id-ID');
        if (res.permissionRequested) {
          onNotify?.('Izinkan akses Mikrofon & Notifikasi Android agar "Halo Leo" / "Hey Leo" aktif saat layar mati.');
        } else if (res.started) {
          setStatus((prev) => ({
            ...prev,
            standbyEnabled: true,
            standbyRunning: true,
            hasMicPermission: true,
            ignoringBatteryOptimizations:
              res.ignoringBatteryOptimizations ?? prev.ignoringBatteryOptimizations,
          }));
          if (res.ignoringBatteryOptimizations === false) {
            onNotify?.(
              'Siaga Layar Mati aktif! Izinkan Pengecualian Optimasi Baterai di bawah agar "Halo Leo" tetap responsif saat mode sleep/Doze.'
            );
            void requestAndroidBatteryOptimizationExemption();
          } else {
            onNotify?.('Siaga Layar Mati aktif — cukup ucapkan "Halo Leo" atau "Hey Leo" tanpa sentuh HP.');
          }
        } else {
          onNotify?.(res.error || 'Gagal menyalakan layanan mikrofon latar belakang Android.');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRequestBatteryExemption = async () => {
    const res = await requestAndroidBatteryOptimizationExemption();
    if (res.ignoring) {
      setStatus((prev) => ({ ...prev, ignoringBatteryOptimizations: true }));
      onNotify?.('Pengecualian Optimasi Baterai sudah aktif — "Halo Leo" tetap responsif saat HP sleep/Doze.');
      return;
    }
    if (res.requested) {
      onNotify?.('Pilih "Izinkan" / "Tidak Dibatasi" agar Asisten Leo tidak tertidur saat layar mati.');
      window.setTimeout(() => {
        void getNativeScreenOffVoiceStatus().then((st) => setStatus(st));
      }, 2500);
    }
  };

  const handleTestSummon = async () => {
    if (androidNative) {
      const res = await triggerNativeScreenOffVoiceListening('settings_test', 'id-ID');
      if (res.permissionRequested) {
        onNotify?.('Izinkan akses Mikrofon Android agar Asisten Leo dapat mendengar.');
        return;
      }
      if (res.triggered) {
        onNotify?.('Asisten Leo mendengarkan via mikrofon perangkat/TWS...');
        return;
      }
    }
    dispatchWidgetAction({
      action: 'ACTION_SUMMON_X',
      source: 'web_preview',
      timestamp: Date.now(),
    });
  };

  const routeInfo = mapNativeRouteToVoiceAudioRoute(status.audioRoute);
  const RouteIcon =
    status.audioRoute === 'bluetooth_tws'
      ? Bluetooth
      : status.audioRoute === 'wired_headset'
        ? Headphones
        : Smartphone;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <h3 className="text-sm font-semibold text-white/90">
          Asisten Suara Leo · Layar Mati &amp; Bebas Genggam
        </h3>
        <span className="font-mono text-[11px] text-[#C4F135]">
          &ldquo;Halo Leo&rdquo; / &ldquo;Hey Leo&rdquo;
        </span>
      </div>

      <div className="rounded-xl bg-[#181818] border border-white/[0.06] divide-y divide-white/[0.06]">
        {/* Toggle: Android Native Screen-Off Zero-Touch "Halo Leo" Standby */}
        <div className="px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <Mic className="w-4 h-4 text-[#C4F135] mt-0.5 shrink-0" />
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-medium text-white">
                Siaga Tanpa Sentuh Saat Layar Mati (Android Native)
              </p>
              <p className="text-xs text-white/55 leading-relaxed">
                {androidNative
                  ? 'Cukup ucapkan "Halo Leo" atau "Hey Leo" (contoh: "Halo Leo, next", "Halo Leo, putar lagu...") tanpa menyentuh HP atau menekan tombol TWS. Alias lama "Halo X" tetap didukung.'
                  : 'Fitur layar terkunci berjalan melalui Android Native Foreground Service pada APK ReFourX. Di browser web/iOS, sistem operasi menghentikan mikrofon saat layar dikunci.'}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-white/50">
                <span className="inline-flex items-center gap-1 text-[#C4F135]">
                  <RouteIcon className="w-3.5 h-3.5" />
                  <span>{androidNative ? routeInfo.label : 'Mode Browser / Desktop'}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {androidNative
                    ? status.standbyRunning
                      ? 'Layanan Siaga Aktif di Notifikasi'
                      : 'Layanan Siaga Nonaktif'
                    : 'Gunakan Orb Leo / Ctrl+Shift+X saat aktif'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={androidNative ? Boolean(status.standbyRunning || status.standbyEnabled) : false}
            aria-label="Aktifkan Siaga Suara Layar Mati Halo Leo"
            disabled={busy}
            onClick={() => void handleToggleScreenOff()}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50 ${
              androidNative && (status.standbyRunning || status.standbyEnabled)
                ? 'bg-[#C4F135] border-[#C4F135]'
                : 'bg-white/10 border-white/15'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                androidNative && (status.standbyRunning || status.standbyEnabled)
                  ? 'translate-x-6 bg-[#0B0F0C]'
                  : 'translate-x-1 bg-white/80'
              }`}
            />
          </button>
        </div>

        {/* Android Sleep / Doze Battery Optimization Exemption */}
        {androidNative && (
          <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <BatteryCharging className="w-4 h-4 text-[#C4F135] mt-0.5 shrink-0" />
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-medium text-white">
                  Izin Bebas Optimasi Baterai (Mode Sleep / Doze)
                </p>
                <p className="text-[11px] text-white/55 leading-relaxed">
                  {status.ignoringBatteryOptimizations
                    ? 'Aktif — Android tidak akan menidurkan pendeteksi "Halo Leo" saat layar terkunci.'
                    : 'Disarankan aktifkan agar Android tidak memutus wake-word "Halo Leo" saat HP masuk mode sleep/Doze.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleRequestBatteryExemption()}
              className={`h-8 px-3 rounded-lg text-[11px] font-semibold shrink-0 cursor-pointer border transition-colors ${
                status.ignoringBatteryOptimizations
                  ? 'bg-[#C4F135]/15 text-[#C4F135] border-[#C4F135]/35'
                  : 'bg-white/[0.08] text-white border-white/15 hover:bg-white/15'
              }`}
            >
              {status.ignoringBatteryOptimizations ? 'Bebas Doze Aktif' : 'Izinkan Tanpa Batas'}
            </button>
          </div>
        )}

        {/* Parallel Hardware Trigger Info + Quick Test */}
        <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#131513]">
          <p className="text-[11px] text-white/55 leading-relaxed">
            <strong className="text-white/85">Pemicu Ganda TWS &amp; Headset:</strong> Selain ucapan langsung{' '}
            <strong className="text-[#C4F135]">&ldquo;Halo Leo&rdquo; / &ldquo;Hey Leo&rdquo;</strong>, tombol Voice/Assistant pada TWS atau tahan tombol headset kabel juga langsung membangunkan Leo meski layar mati.
          </p>
          <button
            type="button"
            onClick={() => void handleTestSummon()}
            className="h-9 px-3.5 rounded-lg bg-[#C4F135] text-[#0B0F0C] text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer hover:brightness-105"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Uji Asisten Leo</span>
          </button>
        </div>

        {/* ReFourX v13 — Kecerdasan Leo (100% Tanpa API) */}
        <div className="px-5 pb-4">
          <LeoBrainSettingsCard onBrainModeChange={onBrainModeChange} onNotify={onNotify} />
        </div>
      </div>
    </section>
  );
};
