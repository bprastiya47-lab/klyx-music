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

  return (
    <section className="space-y-3">
      <h3 className="px-1 text-sm font-semibold text-white/90">
        Mesin Audio &amp; Kualitas
      </h3>
      <div className="rounded-2xl bg-[#121713] border border-white/[0.08] divide-y divide-white/[0.08]">
        {/* Kualitas Audio */}
        <div className="px-5 py-4 space-y-3">
          <div className="flex items-center gap-3 min-w-0">
            <Volume2 className="w-4 h-4 text-[#C4F135] shrink-0" />
            <div>
              <p className="text-sm font-medium text-[#F4F7F4]">Kualitas Audio</p>
              <p className="text-xs text-[#8E9690]">
                Sesuaikan kejernihan streaming dengan kecepatan internet
              </p>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#0B0F0C] border border-white/[0.06]">
            {QUALITY_OPTIONS.map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => onUpdatePreferences({ audioQuality: q.id })}
                className={`min-h-[36px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  preferences.audioQuality === q.id
                    ? 'bg-[#C4F135] text-[#0B0F0C]'
                    : 'text-[#8E9690] hover:text-[#F4F7F4]'
                }`}
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>

        {/* Equalizer & DSP Pro */}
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
                <p className="text-sm font-medium text-white">Equalizer &amp; DSP Pro</p>
                <p className="text-xs text-white/50 truncate">
                  Preset 10-band, profil headphone, Slowed+Reverb &amp; efek ruang 8D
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

        {/* Crossfade Toggle & Duration */}
        <div className="px-5 py-4 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <Clock className="w-4 h-4 text-white/70 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">Crossfade</p>
                <p className="text-xs text-white/50">
                  Transisi halus antar lagu ({preferences.crossfadeSec} dtk)
                </p>
              </div>
            </div>
            <SettingsToggleSwitch
              checked={preferences.crossfadeSec > 0}
              onChange={() =>
                onUpdatePreferences({
                  crossfadeSec: preferences.crossfadeSec > 0 ? 0 : 4,
                })
              }
              label="Aktifkan Crossfade"
            />
          </div>
          {preferences.crossfadeSec > 0 && (
            <div className="flex items-center gap-3 pl-7">
              <input
                type="range"
                min={1}
                max={12}
                step={1}
                value={preferences.crossfadeSec}
                onChange={(e) =>
                  onUpdatePreferences({ crossfadeSec: Number(e.target.value) })
                }
                aria-label="Durasi Crossfade"
                className="flex-1 accent-[#C4F135]"
              />
              <span className="font-mono tabular-nums text-xs text-white/65 w-11 text-right">
                {preferences.crossfadeSec} dtk
              </span>
            </div>
          )}
        </div>

        {/* Mode Audio / Video Bawaan */}
        <div className="px-5 py-4 space-y-3">
          <div className="flex items-center gap-3 min-w-0">
            <Film className="w-4 h-4 text-white/70 shrink-0" />
            <div>
              <p className="text-sm font-medium text-white">Mode Audio / Video Bawaan</p>
              <p className="text-xs text-white/50">
                Atur tampilan video musik saat pemutaran berlangsung
              </p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0B0F0C] border border-white/[0.06]">
            {VIDEO_MODE_OPTIONS.map((vm) => (
              <button
                key={vm.id}
                type="button"
                onClick={() => onUpdatePreferences({ videoMode: vm.id })}
                className={`min-h-[36px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  preferences.videoMode === vm.id
                    ? 'bg-[#C4F135] text-[#0B0F0C]'
                    : 'text-[#8E9690] hover:text-[#F4F7F4]'
                }`}
              >
                {vm.label}
              </button>
            ))}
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
          <SettingsToggleSwitch
            checked={preferences.autoRadioEnabled}
            onChange={() =>
              onUpdatePreferences({ autoRadioEnabled: !preferences.autoRadioEnabled })
            }
            label="Putar Otomatis"
          />
        </div>

        {/* Normalisasi Volume Cerdas (Smart Leveling -14 LUFS) */}
        <div className="px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Volume2 className="w-4 h-4 text-[#C4F135] shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">
                Normalisasi Volume Cerdas (Smart Leveling -14 LUFS)
              </p>
              <p className="text-xs text-white/50">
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
          <SettingsToggleSwitch
            checked={preferences.skipSilenceEnabled}
            onChange={() =>
              onUpdatePreferences({ skipSilenceEnabled: !preferences.skipSilenceEnabled })
            }
            label="Lewati Bagian Senyap"
          />
        </div>

        {/* USB-DAC High-Res / Direct Output (Bit-Perfect) */}
        <div className="px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Headphones className="w-4 h-4 text-[#C4F135] shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">USB-DAC Direct Output (Bit-Perfect)</p>
              <p className="text-xs text-white/50">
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
    </section>
  );
};
