import React, { useEffect, useState } from 'react';
import { ChevronRight, Clock, FastForward, Film, Headphones, Radio, Sliders, Volume2 } from 'lucide-react';
import type {
  AppPreferences,
  AudioQuality,
  VideoModePreference,
} from '../../utils/appPreferences';
import {
  detectActiveAudioOutputDevice,
  getAudioOutputDeviceBadge,
  loadUsbDacBitPerfectPref,
  setUsbDacBitPerfectPref,
  type AudioOutputDeviceInfo,
} from '../../services/nativeFloatingIsland';
import { SettingsToggleSwitch } from './SettingsToggleSwitch';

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

export interface AudioDspTabProps {
  preferences: AppPreferences;
  onUpdatePreferences: (patch: Partial<AppPreferences>) => void;
  onClose: () => void;
  onOpenEq?: () => void;
  onOpenBooster?: () => void;
  boostPercent: number;
}

export const AudioDspTab: React.FC<AudioDspTabProps> = ({
  preferences,
  onUpdatePreferences,
  onClose,
  onOpenEq,
  onOpenBooster,
  boostPercent,
}) => {
  const [usbDacBitPerfect, setUsbDacBitPerfect] = useState<boolean>(() => loadUsbDacBitPerfectPref());
  const [outputDevice, setOutputDevice] = useState<AudioOutputDeviceInfo | null>(null);

  useEffect(() => {
    let active = true;
    void detectActiveAudioOutputDevice().then((dev) => {
      if (active) setOutputDevice(dev);
    });
    return () => {
      active = false;
    };
  }, [usbDacBitPerfect]);

  const handleToggleUsbDacBitPerfect = async () => {
    const next = !usbDacBitPerfect;
    setUsbDacBitPerfect(next);
    await setUsbDacBitPerfectPref(next);
  };

  const qualityHint =
    preferences.audioQuality === 'auto'
      ? 'Optimal untuk koneksi Anda'
      : preferences.audioQuality === 'low'
        ? 'Hemat kuota hingga 50% untuk sinyal lemah'
        : preferences.audioQuality === 'normal'
          ? 'Seimbang untuk pemutaran harian'
          : 'Bitrate maksimum dengan detail stereo penuh';

  const MINI_EQ_KNOB_POSITIONS = [52, 68, 44, 72, 58, 40, 62, 54, 66, 48];

  return (
    <section className="space-y-5">
      <div className="space-y-1">
        <h3 className="font-display text-base sm:text-lg font-bold text-[#F4F7F4]">
          Mesin Audio &amp; Kualitas
        </h3>
        <p className="text-xs text-[#8E9690]">
          Kualitas Audio, Crossfade, Mode Audio / Video Bawaan, Equalizer &amp; Booster
        </p>
      </div>

      {/* 2-Column Wide Desktop Studio Grid (matching Desktop Pengaturan mockup) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* LEFT COLUMN */}
        <div className="space-y-4">
          {/* Kualitas Audio Card */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] p-5 space-y-4">
            <div className="flex items-start gap-3 min-w-0">
              <Volume2 className="w-4 h-4 text-[#C4F135] mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-[#F4F7F4]">Kualitas Audio</p>
                <p className="text-xs text-[#8E9690] mt-0.5">
                  Sesuaikan kejernihan streaming dengan kecepatan internet
                </p>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#0B0F0C] border border-white/[0.07]">
              {QUALITY_OPTIONS.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => onUpdatePreferences({ audioQuality: q.id })}
                  className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    preferences.audioQuality === q.id
                      ? 'bg-[#C4F135] text-[#0B0F0C]'
                      : 'text-[#A1A8A3] hover:text-[#F4F7F4]'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
            <div>
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.06] text-[11px] text-[#A1A8A3]">
                {qualityHint}
              </span>
            </div>
          </div>

          {/* Equalizer & DSP Pro Card with Mini 10-Band Fader Graphic */}
          {onOpenEq && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenEq();
              }}
              className="w-full rounded-2xl bg-[#121613] hover:bg-[#171C18] border border-white/[0.08] hover:border-white/[0.14] px-5 py-4 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <Sliders className="w-4 h-4 text-[#A1A8A3] shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#F4F7F4]">Equalizer &amp; DSP Pro</p>
                  <p className="text-xs text-[#8E9690] truncate mt-0.5">
                    Preset 10-band, profil headphone, Slowed+Reverb &amp; efek ruang 8D
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <div className="hidden sm:flex items-center gap-[5px] h-9 px-1" aria-hidden="true">
                  {MINI_EQ_KNOB_POSITIONS.map((pos, i) => (
                    <div key={i} className="relative w-[3px] h-8 rounded-full bg-white/15">
                      <span
                        className="absolute left-1/2 -translate-x-1/2 w-[7px] h-[4px] rounded-[2px] bg-[#C8D0CA]"
                        style={{ bottom: `${pos}%` }}
                      />
                    </div>
                  ))}
                </div>
                <ChevronRight className="w-4 h-4 text-[#636C66] shrink-0" />
              </div>
            </button>
          )}

          {/* Penguat Volume Card with Mini Slider Indicator */}
          {onOpenBooster && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBooster();
              }}
              className="w-full rounded-2xl bg-[#121613] hover:bg-[#171C18] border border-white/[0.08] hover:border-white/[0.14] px-5 py-4 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <Volume2 className="w-4 h-4 text-[#A1A8A3] shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#F4F7F4]">Penguat Volume</p>
                  <p className="text-xs text-[#8E9690] truncate mt-0.5">
                    Penguatan audio 100%–400% dengan limiter anti-distorsi
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="font-mono tabular-nums text-xs font-bold text-[#F4F7F4]">
                  {boostPercent}%
                </span>
                <div className="hidden sm:flex items-center w-20 h-1.5 rounded-full bg-white/15 relative" aria-hidden="true">
                  <div
                    className="h-full rounded-full bg-[#C8D0CA]"
                    style={{ width: `${Math.min(100, Math.max(20, ((boostPercent - 100) / 300) * 100 + 25))}%` }}
                  />
                  <span
                    className="absolute w-3 h-3 rounded-full bg-[#F4F7F4] shadow"
                    style={{ left: `calc(${Math.min(100, Math.max(20, ((boostPercent - 100) / 300) * 100 + 25))}% - 6px)` }}
                  />
                </div>
                <ChevronRight className="w-4 h-4 text-[#636C66] shrink-0" />
              </div>
            </button>
          )}

          {/* Crossfade Card */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] px-5 py-4 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <Clock className="w-4 h-4 text-[#A1A8A3] shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#F4F7F4]">Crossfade</p>
                  <p className="text-xs text-[#8E9690] mt-0.5">
                    Transisi halus antar lagu ({preferences.crossfadeSec} dtk)
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <SettingsToggleSwitch
                  checked={preferences.crossfadeSec > 0}
                  onChange={() =>
                    onUpdatePreferences({
                      crossfadeSec: preferences.crossfadeSec > 0 ? 0 : 4,
                    })
                  }
                  label="Aktifkan Crossfade"
                />
                <span className="hidden sm:inline font-mono tabular-nums text-xs text-[#F4F7F4] w-10 text-right">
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
                  className="hidden sm:block w-16 accent-[#C4F135] cursor-pointer"
                />
              </div>
            </div>
            {preferences.crossfadeSec > 0 && (
              <div className="flex sm:hidden items-center gap-3 pl-7">
                <input
                  type="range"
                  min={1}
                  max={12}
                  step={1}
                  value={preferences.crossfadeSec}
                  onChange={(e) =>
                    onUpdatePreferences({ crossfadeSec: Number(e.target.value) })
                  }
                  aria-label="Durasi Crossfade Mobile"
                  className="flex-1 accent-[#C4F135]"
                />
                <span className="font-mono tabular-nums text-xs text-white/65 w-11 text-right">
                  {preferences.crossfadeSec} dtk
                </span>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN */}
        <div className="space-y-4">
          {/* Mode Audio / Video Bawaan Card */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] p-5 space-y-4">
            <div className="flex items-start gap-3 min-w-0">
              <Film className="w-4 h-4 text-[#A1A8A3] mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-[#F4F7F4]">Mode Audio / Video Bawaan</p>
                <p className="text-xs text-[#8E9690] mt-0.5">
                  Atur tampilan video musik saat pemutaran berlangsung
                </p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0B0F0C] border border-white/[0.07]">
              {VIDEO_MODE_OPTIONS.map((vm) => (
                <button
                  key={vm.id}
                  type="button"
                  onClick={() => onUpdatePreferences({ videoMode: vm.id })}
                  className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    preferences.videoMode === vm.id
                      ? 'bg-[#C4F135] text-[#0B0F0C]'
                      : 'text-[#A1A8A3] hover:text-[#F4F7F4]'
                  }`}
                >
                  {vm.label}
                </button>
              ))}
            </div>
          </div>

          {/* Putar Otomatis Card */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] px-5 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <Radio className="w-4 h-4 text-[#A1A8A3] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7F4]">Putar Otomatis</p>
                <p className="text-xs text-[#8E9690] mt-0.5">
                  Lanjutkan dengan lagu serupa yang sesuai mood saat antrean habis
                </p>
              </div>
            </div>
            <SettingsToggleSwitch
              checked={preferences.autoRadioEnabled}
              onChange={() =>
                onUpdatePreferences({ autoRadioEnabled: !preferences.autoRadioEnabled })
              }
              label="Putar Otomatis"
            />
          </div>

          {/* Normalisasi Volume Cerdas Card */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] px-5 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <Volume2 className="w-4 h-4 text-[#C4F135] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7F4]">
                  Normalisasi Volume Cerdas (Smart Leveling -14 LUFS)
                </p>
                <p className="text-xs text-[#8E9690] mt-0.5">
                  Seimbangkan keras-pelannya lagu antar sumber secara otomatis tanpa clipping
                </p>
              </div>
            </div>
            <SettingsToggleSwitch
              checked={preferences.smartVolumeLeveling !== false}
              onChange={() =>
                onUpdatePreferences({
                  smartVolumeLeveling: preferences.smartVolumeLeveling === false,
                })
              }
              label="Normalisasi Volume Cerdas"
            />
          </div>

          {/* Lewati Bagian Senyap Card */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] px-5 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <FastForward className="w-4 h-4 text-[#A1A8A3] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7F4]">Lewati Bagian Senyap</p>
                <p className="text-xs text-[#8E9690] mt-0.5">
                  Pangkas jeda hening panjang di awal atau akhir lagu
                </p>
              </div>
            </div>
            <SettingsToggleSwitch
              checked={preferences.skipSilenceEnabled}
              onChange={() =>
                onUpdatePreferences({ skipSilenceEnabled: !preferences.skipSilenceEnabled })
              }
              label="Lewati Bagian Senyap"
            />
          </div>

          {/* USB-DAC Direct Output Card */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] px-5 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <Headphones className="w-4 h-4 text-[#A1A8A3] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7F4]">
                  USB-DAC Direct Output (Bit-Perfect)
                </p>
                <p className="text-xs text-[#8E9690] mt-0.5">
                  Lewati resampling &amp; efek DSP saat terhubung ke USB-DAC eksternal
                  {outputDevice ? ` · Output: ${getAudioOutputDeviceBadge(outputDevice)}` : ''}
                </p>
              </div>
            </div>
            <SettingsToggleSwitch
              checked={usbDacBitPerfect}
              onChange={() => void handleToggleUsbDacBitPerfect()}
              label="USB-DAC Direct Output"
            />
          </div>
        </div>
      </div>
    </section>
  );
};
