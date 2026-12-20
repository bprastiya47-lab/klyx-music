import React, { useState } from 'react';
import {
  Activity,
  BatteryCharging,
  ChevronDown,
  ChevronRight,
  EyeOff,
  Zap,
} from 'lucide-react';
import { OEM_BATTERY_GUIDES } from '../../data/batteryGuides';
import { requestAndroidBatteryOptimizationExemption } from '../../lib/mediaLifecycle';
import type { AppPreferences } from '../../utils/appPreferences';
import { formatBytes } from '../../utils/dataTracker';
import { SettingsToggleSwitch } from './SettingsToggleSwitch';

export interface BatteryPerfTabProps {
  preferences: AppPreferences;
  onUpdatePreferences: (patch: Partial<AppPreferences>) => void;
  extraDataSaver: boolean;
  onToggleExtraDataSaver: () => void;
  sessionBytes: number;
  isNativeAndroid: boolean;
  ignoringBatteryOpt: boolean;
  onToggleUltraBatterySaver?: (enabled: boolean) => void;
}

export const BatteryPerfTab: React.FC<BatteryPerfTabProps> = ({
  preferences,
  onUpdatePreferences,
  extraDataSaver,
  onToggleExtraDataSaver,
  sessionBytes,
  isNativeAndroid,
  ignoringBatteryOpt,
  onToggleUltraBatterySaver,
}) => {
  const [expandedOemId, setExpandedOemId] = useState<string | null>('hyperos');
  const ultraEnabled = Boolean(preferences.ultraBatterySaver);

  const handleToggleUltra = () => {
    const next = !ultraEnabled;
    if (onToggleUltraBatterySaver) {
      onToggleUltraBatterySaver(next);
      return;
    }
    onUpdatePreferences({
      ultraBatterySaver: next,
      visualizerEnabled: next ? false : true,
      autoRadioEnabled: next ? false : true,
      festivalLiveAnimationsEnabled: next ? false : true,
    });
  };

  return (
    <section className="space-y-5">
      <div className="space-y-1">
        <h3 className="font-display text-base sm:text-lg font-bold text-[#F4F7F4]">
          Mode Ultra Hemat Baterai &amp; Performa
        </h3>
        <p className="text-xs text-[#8E9690]">
          Penghematan daya 1-klik, visualizer adaptif, penghemat data, dan panduan optimasi OEM Android
        </p>
      </div>

      {/* 2-Column Wide Studio Grid matching Audio & DSP */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* LEFT COLUMN: Power & Performance Controls */}
        <div className="space-y-4">
          {/* Mode Ultra Hemat Baterai (1-Klik) */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] px-5 py-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <Zap className="w-4 h-4 text-[#C4F135] mt-0.5 shrink-0" />
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-semibold text-[#F4F7F4]">
                  Mode Ultra Hemat Baterai
                </p>
                <p className="text-xs text-[#8E9690] leading-relaxed">
                  Matikan visualizer spektrum, animasi tema hidup, pra-muat latar belakang, dan
                  wake-word always-on dalam 1 klik. Saat dimatikan kembali, setelan sebelumnya
                  dipulihkan otomatis.
                </p>
              </div>
            </div>
            <SettingsToggleSwitch
              checked={ultraEnabled}
              onChange={handleToggleUltra}
              label="Mode Ultra Hemat Baterai"
            />
          </div>

          {/* Toggle Visualizer manual */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] px-5 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <Activity className="w-4 h-4 text-[#A1A8A3] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7F4]">Visualizer Spektrum Audio</p>
                <p className="text-xs text-[#8E9690] mt-0.5">
                  Otomatis dijeda saat tab tidak aktif atau layar Android mati untuk menghemat baterai
                </p>
              </div>
            </div>
            <SettingsToggleSwitch
              checked={preferences.visualizerEnabled !== false && !ultraEnabled}
              onChange={() =>
                onUpdatePreferences({
                  visualizerEnabled: !(preferences.visualizerEnabled !== false),
                })
              }
              label="Visualizer Spektrum Audio"
            />
          </div>

          {/* Hemat Baterai & Jaringan Pintar */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] px-5 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <BatteryCharging className="w-4 h-4 text-[#C4F135] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7F4]">Hemat Baterai &amp; Jaringan Pintar</p>
                <p className="text-xs text-[#8E9690] mt-0.5">
                  Otomatis turunkan bitrate streaming &amp; matikan partikel saat baterai &lt;20% atau sinyal lambat
                </p>
              </div>
            </div>
            <SettingsToggleSwitch
              checked={preferences.smartBatteryNetworkSaver !== false}
              onChange={() =>
                onUpdatePreferences({
                  smartBatteryNetworkSaver: !(preferences.smartBatteryNetworkSaver !== false),
                })
              }
              label="Hemat Baterai & Jaringan Pintar"
            />
          </div>

          {/* Penghemat Data */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] px-5 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <EyeOff className="w-4 h-4 text-[#A1A8A3] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7F4]">Penghemat Data Ekstra</p>
                <p className="text-xs text-[#8E9690] mt-0.5">
                  Kurangi pemakaian kuota sampul &amp; audio ·{' '}
                  <span className="font-mono tabular-nums text-[#C4F135]">{formatBytes(sessionBytes)}</span>{' '}
                  sesi ini
                </p>
              </div>
            </div>
            <SettingsToggleSwitch
              checked={extraDataSaver}
              onChange={onToggleExtraDataSaver}
              label="Penghemat Data Ekstra"
            />
          </div>
        </div>

        {/* RIGHT COLUMN: Android OEM Battery Optimization Guides */}
        <div className="space-y-4">
          {isNativeAndroid && !ignoringBatteryOpt ? (
            <button
              type="button"
              onClick={() => void requestAndroidBatteryOptimizationExemption()}
              className="w-full rounded-2xl bg-[#121613] hover:bg-[#171C18] border border-[#C4F135]/35 px-5 py-4 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <BatteryCharging className="w-4 h-4 text-[#C4F135] shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-[#F4F7F4]">
                    Izinkan Pemutaran Latar Belakang
                  </p>
                  <p className="text-xs text-[#8E9690] mt-0.5">
                    Kecualikan ReFourX dari penghemat baterai agar audio tidak berhenti saat layar mati
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#636C66] shrink-0" />
            </button>
          ) : (
            <div className="rounded-2xl bg-[#121613] border border-white/[0.08] px-5 py-4 flex items-start gap-3.5">
              <BatteryCharging className="w-4 h-4 text-[#C4F135] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7F4]">Status Optimasi Baterai (Android OEM)</p>
                <p className="text-xs text-[#8E9690] leading-relaxed mt-0.5">
                  {isNativeAndroid
                    ? 'Optimasi baterai Android sudah dinonaktifkan untuk ReFourX — pemutaran latar belakang siap.'
                    : 'Ikuti panduan khusus merek HP di bawah agar pemutaran layar mati di APK Android selalu lancar.'}
                </p>
              </div>
            </div>
          )}

          <div className="space-y-3">
            {OEM_BATTERY_GUIDES.map((guide) => {
              const isOpen = expandedOemId === guide.id;
              return (
                <div
                  key={guide.id}
                  className="rounded-2xl bg-[#121613] border border-white/[0.08] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedOemId(isOpen ? null : guide.id)}
                    className="w-full min-h-[48px] px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.03] text-left transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#F4F7F4]">{guide.osName}</p>
                      <p className="text-xs text-[#8E9690]">{guide.brand}</p>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-[#636C66] shrink-0 transition-transform duration-150 ${
                        isOpen ? 'rotate-180 text-[#C4F135]' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <ol className="px-5 pb-4 pt-2 space-y-1.5 list-decimal list-inside text-xs text-[#A1A8A3] leading-relaxed border-t border-white/[0.06] bg-[#0F1310]">
                      {guide.steps.map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ol>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
