import React, { useState } from 'react';
import {
  Activity,
  Bookmark,
  Clock,
  EyeOff,
  Headphones,
  MicOff,
  Moon,
  Power,
  Repeat,
  RotateCcw,
  Sliders,
  Sparkles,
  Trash2,
  VolumeX,
  Waves,
  X,
} from 'lucide-react';
import { ambienceSynth } from '../audio/ambienceSynth';
import {
  addLongTrackBookmark,
  deleteLongTrackBookmark,
  getLongTrackBookmarks,
  isLongFormTrack,
  type LongTrackChapterBookmark,
} from '../features/v9/audio/comfortAndSignalEngine';
import { SignalPathInspectorModal } from '../features/v9/audio/SignalPathInspectorModal';
import type { AudioPlayerController } from '../hooks/useAudioPlayer';
import { Capacitor } from '@capacitor/core';
import {
  AUDIO_VIBE_PRESETS,
  clampSmartCrossfadeSec,
  mapVibePresetToAndroidNative,
  type AudioVibePresetId,
} from '../player/audioVibeLab';
import {
  AUDIO_OUTPUT_CATEGORY_LABELS,
  AUTO_EQ_HEADPHONE_PRESETS,
  DEFAULT_PARAMETRIC_EQ_BANDS,
  EQ_10_BAND_LABELS,
  type AmbienceId,
  type FxPresetId,
  type ParametricFilterType,
  type ReverbRoomType,
} from '../player/dspPro';
import type { DataUsageStats, SleepTimerMinutes } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
import { formatBytes, formatDuration } from '../utils/dataTracker';
import { PWAInstallButton } from './PWAInstallButton';
import { SpectrumVisualizer } from './SpectrumVisualizer';

interface EqualizerModalProps {
  open: boolean;
  player: AudioPlayerController;
  dataStats: DataUsageStats;
  extraDataSaver: boolean;
  cacheClearedMsg: string | null;
  crossfadeSec?: number;
  onChangeCrossfade?: (seconds: number) => void;
  onClose: () => void;
  onToggleExtraDataSaver: () => void;
  onClearApiCache: () => void;
  onResetSessionData: () => void;
}

type ModalTab = 'eq' | 'fx' | 'ambience' | 'timer';

function build10BandCurvePath(gains10: readonly number[], enabled: boolean): string {
  const width = 560;
  const height = 104;
  const midY = height / 2;
  const padX = 28;
  const stepX = (width - padX * 2) / 9;

  const pts = Array.from({ length: 10 }, (_, i) => ({
    x: padX + i * stepX,
    y: midY - ((enabled ? (gains10[i] ?? 0) : 0) / 12) * 38,
  }));

  let d = `M 0 ${pts[0].y.toFixed(1)} L ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx.toFixed(1)} ${p0.y.toFixed(1)}, ${cx.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  d += ` L ${width} ${pts[pts.length - 1].y.toFixed(1)}`;
  return d;
}

const AMBIENCE_CHANNELS: ReadonlyArray<{ id: AmbienceId; label: string; desc: string }> = [
  { id: 'rain', label: 'Hujan', desc: 'Rintik lembut & menenangkan' },
  { id: 'cafe', label: 'Kafe', desc: 'Suasana hangat ruang kopi' },
  { id: 'fireplace', label: 'Api Unggun', desc: 'Gemericik kayu hangat' },
  { id: 'ocean', label: 'Ombak Laut', desc: 'Alunan ombak pantai pelan' },
  { id: 'brown-noise', label: 'Brown Noise', desc: 'Fokus dalam & tidur nyenyak' },
  { id: 'pink-noise', label: 'Pink Noise', desc: 'Keseimbangan ruang belajar' },
];

const SLEEP_OPTIONS: ReadonlyArray<{ value: SleepTimerMinutes; label: string }> = [
  { value: null, label: 'Mati' },
  { value: 15, label: '15 Menit' },
  { value: 30, label: '30 Menit' },
  { value: 45, label: '45 Menit' },
  { value: 60, label: '60 Menit' },
  { value: 'end-of-track', label: 'Akhir Lagu Ini' },
];

export const EqualizerModal: React.FC<EqualizerModalProps> = ({
  open,
  player,
  dataStats,
  extraDataSaver,
  cacheClearedMsg,
  crossfadeSec = 0,
  onChangeCrossfade,
  onClose,
  onToggleExtraDataSaver,
  onClearApiCache,
  onResetSessionData,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>('eq');
  const [activeHeadphone, setActiveHeadphone] = useState<string>('flat');
  const [activeFx, setActiveFx] = useState<FxPresetId>('normal');
  const isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  const [ambienceVolumes, setAmbienceVolumes] = useState<Record<AmbienceId, number>>(() =>
    ambienceSynth.getVolumes()
  );
  const [signalInspectorOpen, setSignalInspectorOpen] = useState(false);
  const [btSavedNotice, setBtSavedNotice] = useState<string | null>(null);
  const [chapterLabelDraft, setChapterLabelDraft] = useState('');
  const [chapterBookmarks, setChapterBookmarks] = useState<LongTrackChapterBookmark[]>(() =>
    player.currentTrack ? getLongTrackBookmarks(player.currentTrack.id) : []
  );

  if (!open) return null;

  const gains10 = player.eq10Gains;
  const dspPro = player.dspPro;
  const abLoop = player.abLoop;
  const curvePath = build10BandCurvePath(gains10, player.eqEnabled);

  const handleSelectHeadphone = (presetId: string) => {
    const found = AUTO_EQ_HEADPHONE_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    triggerHaptic(6);
    setActiveHeadphone(presetId);
    player.applyEq10Gains(found.gains, presetId === 'flat' ? 'flat' : 'custom');
  };

  const handleSelectFx = (fx: FxPresetId) => {
    triggerHaptic(8);
    setActiveFx(fx);
    player.applyDspFxPreset(fx);
  };

  const handleSelectVibe = (vibeId: AudioVibePresetId) => {
    triggerHaptic(8);
    player.applyAudioVibePreset(vibeId);
    if (vibeId === '8d-orbit') setActiveFx('8d-spatial');
    else setActiveFx(vibeId);
  };

  const handleAmbienceChange = (id: AmbienceId, value: number) => {
    ambienceSynth.setChannelVolume(id, value);
    setAmbienceVolumes(ambienceSynth.getVolumes());
  };

  const handleStopAllAmbience = () => {
    triggerHaptic(6);
    ambienceSynth.stopAll();
    setAmbienceVolumes(ambienceSynth.getVolumes());
  };

  const activeAmbienceCount = Object.values(ambienceVolumes).filter((v) => v > 0).length;

  const totalSession =
    dataStats.apiBytes +
    dataStats.artworkBytes +
    dataStats.streamBytes +
    dataStats.offlineDownloadBytes;

  return (
    <div
      className="fixed inset-0 z-[72] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Equalizer & Audio Pro"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-3xl max-h-[92vh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] bg-[#090909] border-t sm:border border-white/[0.10] shadow-[0_30px_90px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Sticky Header */}
        <div className="sticky top-0 z-10 px-5 sm:px-6 pt-4 pb-3 bg-[#090909]/95 backdrop-blur-xl border-b border-white/[0.07] space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#FFFFFF]">
                Studio Suara ReFourX
              </h2>
              <p className="text-xs text-white/55 mt-0.5">
                Equalizer 10-Band, Efek Ruang, Suasana &amp; Timer Tidur
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  setSignalInspectorOpen(true);
                }}
                aria-label="Buka Inspektur Jalur Sinyal Audio"
                className="h-9 px-3 rounded-full bg-[#141414] hover:bg-white/[0.10] border border-white/[0.10] text-xs font-semibold text-white/85 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5 text-[var(--klyx-accent-primary,#C4F135)]" />
                <span className="hidden sm:inline">Signal Path</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  player.toggleAbBypass();
                }}
                aria-pressed={Boolean(dspPro.abBypassEnabled)}
                aria-label="Bandingkan A/B Bypass DSP"
                className={`h-9 px-3 rounded-full text-xs font-bold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                  dspPro.abBypassEnabled
                    ? 'bg-amber-400/20 border-amber-300/50 text-amber-200'
                    : 'bg-[#141414] border-white/[0.10] text-white/80 hover:text-[#FFFFFF]'
                }`}
              >
                <span>{dspPro.abBypassEnabled ? 'A/B: Dry (Asli)' : 'A/B: Wet (DSP)'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  player.setEqEnabled(!player.eqEnabled);
                }}
                className={`h-9 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  player.eqEnabled
                    ? 'bg-[#FFFFFF] text-[#090909]'
                    : 'bg-[#141414] border border-white/[0.10] text-white/60 hover:text-[#FFFFFF]'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                <span>{player.eqEnabled ? 'Aktif' : 'Nonaktif'}</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup Studio Suara"
                className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] flex items-center justify-center text-white/80 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 4 Clean Tabs */}
          <div className="grid grid-cols-4 gap-1.5 bg-[#141414] p-1 rounded-2xl border border-white/[0.06]">
            {(
              [
                ['eq', 'Equalizer 10-Band', Sliders],
                ['fx', 'FX & Karaoke', Sparkles],
                ['ambience', 'Ambience Mixer', Waves],
                ['timer', 'A-B Loop & Timer', Clock],
              ] as const
            ).map(([id, label, Icon]) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(5);
                    setActiveTab(id);
                  }}
                  className={`h-9 px-2 rounded-xl text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#FFFFFF] text-[#090909]'
                      : 'text-white/65 hover:text-[#FFFFFF]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab Body */}
        <div className="p-5 sm:p-6 space-y-5 pb-8">
          {/* ===============================================================
              TAB 1: EQUALIZER 10-BAND & AUTOEQ HEADPHONE PRESETS
             =============================================================== */}
          {activeTab === 'eq' && (
            <div className="space-y-5">
              {/* Per-Device Output Auto-EQ + Smart LUFS & Night Comfort Bar */}
              <div className="rounded-2xl bg-[#141414] border border-white/[0.08] p-3.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-xs font-bold text-[#FFFFFF] truncate">
                      Output: {player.activeAudioDeviceLabel}
                    </p>
                    <span className="px-2 py-0.5 rounded-md bg-white/[0.08] text-[10px] font-mono text-[var(--klyx-accent-primary,#C4F135)]">
                      {AUDIO_OUTPUT_CATEGORY_LABELS[player.activeAudioDeviceCategory]}
                    </span>
                  </div>
                  <p className="text-[11px] text-white/55 mt-0.5">
                    {btSavedNotice || 'Profil EQ otomatis menyesuaikan Speaker, Headphone Kabel, atau Bluetooth TWS'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      player.setAutoDeviceEqEnabled(!player.autoDeviceEqEnabled);
                    }}
                    className={`h-8 px-3 rounded-full text-[11px] font-semibold border cursor-pointer ${
                      player.autoDeviceEqEnabled
                        ? 'bg-[var(--klyx-accent-primary,#C4F135)]/15 border-[var(--klyx-accent-primary,#C4F135)]/40 text-[var(--klyx-accent-primary,#C4F135)]'
                        : 'bg-white/[0.05] border-white/10 text-white/65'
                    }`}
                  >
                    Auto-EQ: {player.autoDeviceEqEnabled ? 'Aktif' : 'Mati'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      player.setSmartLevelingEnabled(!player.smartLevelingEnabled);
                    }}
                    className={`h-8 px-3 rounded-full text-[11px] font-semibold border cursor-pointer ${
                      player.smartLevelingEnabled
                        ? 'bg-[var(--klyx-accent-primary,#C4F135)]/15 border-[var(--klyx-accent-primary,#C4F135)]/40 text-[var(--klyx-accent-primary,#C4F135)]'
                        : 'bg-white/[0.05] border-white/10 text-white/65'
                    }`}
                  >
                    LUFS -14: {player.smartLevelingEnabled ? 'Aktif' : 'Mati'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      player.setNightComfortActive(!player.nightComfortActive);
                    }}
                    className={`h-8 px-3 rounded-full text-[11px] font-semibold border cursor-pointer ${
                      player.nightComfortActive
                        ? 'bg-amber-400/15 border-amber-300/40 text-amber-200'
                        : 'bg-white/[0.05] border-white/10 text-white/65'
                    }`}
                  >
                    Night Comfort: {player.nightComfortActive ? 'Aktif' : 'Mati'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      const saved = player.saveCurrentDeviceEqProfile();
                      setBtSavedNotice(`Profil "${saved.deviceLabel}" disimpan!`);
                    }}
                    className="h-8 px-3 rounded-full bg-[#FFFFFF] text-[#090909] text-[11px] font-bold cursor-pointer"
                  >
                    Simpan Profil Output
                  </button>
                </div>
              </div>

              {/* 10-Band Graphic vs Parametric EQ Mode Switch */}
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-xl bg-[#141414] border border-white/[0.08] p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(5);
                      player.setParametricEnabled(false);
                    }}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                      !dspPro.parametricEnabled
                        ? 'bg-[#FFFFFF] text-[#090909] font-bold'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    Grafis 10-Band
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(5);
                      player.setParametricEnabled(true);
                    }}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                      dspPro.parametricEnabled
                        ? 'bg-[var(--klyx-accent-primary,#C4F135)] text-[#090909] font-bold'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    Parametric EQ Pro
                  </button>
                </div>
                {dspPro.parametricEnabled && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      player.resetParametricEq();
                    }}
                    className="h-8 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-white/75 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset Band</span>
                  </button>
                )}
              </div>

              {/* AutoEQ Headphone Presets */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-white/75 inline-flex items-center gap-1.5">
                  <Headphones className="w-3.5 h-3.5 text-[#FFFFFF]" />
                  <span>Profil Headphone &amp; Earphone</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {AUTO_EQ_HEADPHONE_PRESETS.map((hp) => {
                    const selected = activeHeadphone === hp.id;
                    return (
                      <button
                        key={hp.id}
                        type="button"
                        onClick={() => handleSelectHeadphone(hp.id)}
                        className={`h-8 px-3 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#FFFFFF] text-[#090909] font-bold'
                            : 'bg-[#141414] border border-white/[0.08] text-white/75 hover:text-[#FFFFFF]'
                        }`}
                      >
                        {hp.brand === 'Flat' ? 'Flat' : `${hp.brand} ${hp.model}`}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 10-Point Responsive Frequency Curve SVG */}
              <div className="rounded-2xl bg-[#0D0D0D] border border-white/[0.07] p-3">
                <svg viewBox="0 0 560 104" className="w-full h-24 block">
                  <line x1="0" y1="26" x2="560" y2="26" stroke="rgba(237,235,227,0.06)" />
                  <line
                    x1="0"
                    y1="52"
                    x2="560"
                    y2="52"
                    stroke="rgba(237,235,227,0.16)"
                    strokeDasharray="3 3"
                  />
                  <line x1="0" y1="78" x2="560" y2="78" stroke="rgba(237,235,227,0.06)" />
                  <path
                    d={curvePath}
                    fill="none"
                    stroke={player.eqEnabled ? '#FFFFFF' : '#5E665F'}
                    strokeWidth="2.5"
                  />
                  {gains10.map((g, i) => {
                    const cx = 28 + i * ((560 - 56) / 9);
                    const cy = 52 - ((player.eqEnabled ? g : 0) / 12) * 38;
                    return (
                      <circle
                        key={`pt-${EQ_10_BAND_LABELS[i]}`}
                        cx={cx}
                        cy={cy}
                        r="4.2"
                        fill="#090909"
                        stroke={player.eqEnabled ? '#FFFFFF' : '#5E665F'}
                        strokeWidth="2.2"
                      />
                    );
                  })}
                </svg>
              </div>

              {/* Parametric EQ Controls OR 10-Band Vertical Sliders */}
              {dspPro.parametricEnabled ? (
                <div className="space-y-2.5">
                  {(dspPro.parametricBands ?? DEFAULT_PARAMETRIC_EQ_BANDS).map((band, idx) => (
                    <div
                      key={band.id}
                      className="rounded-2xl bg-[#141414] border border-white/[0.08] p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#FFFFFF]">
                            Band {idx + 1}
                          </span>
                          <select
                            aria-label={`Tipe filter band ${idx + 1}`}
                            value={band.type}
                            onChange={(e) =>
                              player.updateParametricBand(idx, {
                                type: e.target.value as ParametricFilterType,
                              })
                            }
                            className="h-7 px-2 rounded-lg bg-[#090909] border border-white/15 text-[11px] text-white"
                          >
                            <option value="lowshelf">Low Shelf</option>
                            <option value="peaking">Peaking</option>
                            <option value="highshelf">High Shelf</option>
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            player.updateParametricBand(idx, { enabled: !band.enabled })
                          }
                          className={`h-7 px-2.5 rounded-full text-[11px] font-bold cursor-pointer ${
                            band.enabled
                              ? 'bg-[var(--klyx-accent-primary,#C4F135)] text-[#090909]'
                              : 'bg-white/[0.07] text-white/55'
                          }`}
                        >
                          {band.enabled ? 'Aktif' : 'Bypass'}
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-white/60">Frekuensi</span>
                            <span className="font-mono text-white tabular-nums">
                              {band.frequency >= 1000
                                ? `${(band.frequency / 1000).toFixed(1)} kHz`
                                : `${band.frequency} Hz`}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={20}
                            max={16000}
                            step={10}
                            value={band.frequency}
                            aria-label={`Frekuensi Band ${idx + 1}`}
                            onChange={(e) =>
                              player.updateParametricBand(idx, {
                                frequency: Number(e.target.value),
                              })
                            }
                            className="w-full takt-range"
                          />
                        </div>
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-white/60">Q-Factor</span>
                            <span className="font-mono text-white tabular-nums">
                              Q {band.q.toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.3}
                            max={8}
                            step={0.1}
                            value={band.q}
                            aria-label={`Q-Factor Band ${idx + 1}`}
                            onChange={(e) =>
                              player.updateParametricBand(idx, {
                                q: parseFloat(e.target.value),
                              })
                            }
                            className="w-full takt-range"
                          />
                        </div>
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-white/60">Gain</span>
                            <span className="font-mono text-white tabular-nums">
                              {band.gainDb > 0 ? `+${band.gainDb.toFixed(1)}` : band.gainDb.toFixed(1)} dB
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-12}
                            max={12}
                            step={0.5}
                            value={band.gainDb}
                            aria-label={`Gain Band ${idx + 1}`}
                            onChange={(e) =>
                              player.updateParametricBand(idx, {
                                gainDb: parseFloat(e.target.value),
                              })
                            }
                            className="w-full takt-range"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
                  {EQ_10_BAND_LABELS.map((label, idx) => {
                    const gain = gains10[idx] ?? 0;
                    return (
                      <div
                        key={label}
                        className="rounded-2xl bg-[#141414] border border-white/[0.07] py-2.5 px-1 flex flex-col items-center"
                      >
                        <span
                          className={`font-mono text-[10px] tabular-nums font-semibold ${
                            gain !== 0 && player.eqEnabled ? 'text-[#FFFFFF]' : 'text-white/50'
                          }`}
                        >
                          {gain > 0 ? `+${gain.toFixed(0)}` : gain.toFixed(0)}
                        </span>
                        <div className="relative h-28 w-7 my-1.5 flex items-center justify-center">
                          <input
                            type="range"
                            min={-12}
                            max={12}
                            step={0.5}
                            value={gain}
                            aria-label={`Band ${label} Hz`}
                            onChange={(e) => {
                              setActiveHeadphone('custom');
                              player.setEq10BandGain(idx, parseFloat(e.target.value));
                            }}
                            className="takt-range w-24 -rotate-90 origin-center"
                          />
                        </div>
                        <span className="font-mono text-[10px] text-[#FFFFFF]/85">{label}</span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Live Spectrum */}
              <div className="rounded-2xl overflow-hidden border border-white/[0.07]">
                <SpectrumVisualizer
                  getAnalyserNode={player.getAnalyserNode}
                  isPlaying={player.isPlaying}
                  dspMode={player.dspMode}
                  eqGains={player.eqGains}
                  eqEnabled={player.eqEnabled}
                  height={64}
                  barCount={36}
                />
              </div>
            </div>
          )}

          {/* ===============================================================
              TAB 2: FX STUDIO & KARAOKE VOCAL REMOVER
             =============================================================== */}
          {activeTab === 'fx' && (
            <div className="space-y-5">
              {/* 1-Tap Audio Vibe Lab (Normal, Slowed+Reverb, Nightcore, 8D Orbit, Concert Hall) */}
              <div className="rounded-2xl bg-[#111512] border border-white/[0.08] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[#FFFFFF]">Audio Vibe Lab</p>
                    <p className="text-[11px] text-white/55">
                      Ubah karakter lagu secara real-time dalam satu ketukan
                    </p>
                  </div>
                  <span className="font-mono text-xs text-white/65 tabular-nums">
                    {dspPro.playbackRate.toFixed(2)}×
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {AUDIO_VIBE_PRESETS.map((vibe) => {
                    const isSelected = player.audioVibePreset === vibe.id;
                    return (
                      <button
                        key={vibe.id}
                        type="button"
                        onClick={() => handleSelectVibe(vibe.id)}
                        className={`min-h-[54px] px-3.5 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[var(--klyx-accent-primary,#C4F135)] text-[#0B0F0C] border-transparent'
                            : 'bg-[#151A16] border-white/[0.09] text-white/90 hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold whitespace-nowrap">{vibe.label}</span>
                          <span
                            className={`font-mono text-[10px] tabular-nums ${
                              isSelected ? 'text-[#0B0F0C]/80 font-bold' : 'text-white/50'
                            }`}
                          >
                            {vibe.playbackRate.toFixed(2)}×
                          </span>
                        </div>
                        <p
                          className={`text-[11px] mt-0.5 truncate ${
                            isSelected ? 'text-[#0B0F0C]/80' : 'text-white/55'
                          }`}
                        >
                          {vibe.shortDesc}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {isNativeAndroid && (
                  <p className="text-[11px] text-white/55 pt-1 border-t border-white/[0.06]">
                    Mode Android Native: {mapVibePresetToAndroidNative(player.audioVibePreset).nativeNote}
                  </p>
                )}
              </div>

              {/* Additional Studio FX Shortcuts */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-white/75">Preset Tambahan</p>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ['lofi-radio', 'Lo-Fi Radio'],
                      ['bass-head', 'Bass Head'],
                      ['karaoke', 'Mode Karaoke'],
                    ] as Array<[FxPresetId, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSelectFx(id)}
                      className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        activeFx === id
                          ? 'bg-[#FFFFFF] text-[#090909]'
                          : 'bg-[#141414] border border-white/[0.08] text-white/80 hover:text-[#FFFFFF]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Real-time FX Sliders */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Bass Boost */}
                <div className="rounded-2xl bg-[#141414] border border-white/[0.07] p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#FFFFFF]">Bass Boost</span>
                    <span className="font-mono text-[#FFFFFF]">+{dspPro.bassBoostDb.toFixed(1)} dB</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={12}
                    step={0.5}
                    value={dspPro.bassBoostDb}
                    onChange={(e) => player.updateDspPro({ bassBoostDb: parseFloat(e.target.value) })}
                    aria-label="Bass Boost"
                    className="w-full takt-range"
                  />
                </div>

                {/* Speed / Tempo */}
                <div className="rounded-2xl bg-[#141414] border border-white/[0.07] p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#FFFFFF]">Kecepatan Putar</span>
                    <span className="font-mono text-[#FFFFFF]">{dspPro.playbackRate.toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.75}
                    max={1.5}
                    step={0.01}
                    value={dspPro.playbackRate}
                    onChange={(e) => player.updateDspPro({ playbackRate: parseFloat(e.target.value) })}
                    aria-label="Kecepatan Putar"
                    className="w-full takt-range"
                  />
                </div>

                {/* Reverb */}
                <div className="rounded-2xl bg-[#141414] border border-white/[0.07] p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#FFFFFF]">Gema Ruang (Reverb)</span>
                    <span className="font-mono text-[#FFFFFF]">{dspPro.reverbMix}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={dspPro.reverbMix}
                    onChange={(e) => player.updateDspPro({ reverbMix: Number(e.target.value) })}
                    aria-label="Reverb"
                    className="w-full takt-range"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(
                      [
                        ['studio', 'Studio'],
                        ['hall', 'Concert Hall'],
                        ['car-cabin', 'Car Cabin'],
                        ['room', 'Room'],
                      ] as Array<[ReverbRoomType, string]>
                    ).map(([rm, lbl]) => (
                      <button
                        key={rm}
                        type="button"
                        onClick={() => player.updateDspPro({ reverbRoom: rm })}
                        className={`flex-1 h-7 rounded-full text-[11px] font-semibold cursor-pointer ${
                          dspPro.reverbRoom === rm
                            ? 'bg-[#FFFFFF] text-[#090909]'
                            : 'bg-white/[0.06] text-white/70'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 8D Spatial Audio */}
                <div className="rounded-2xl bg-[#141414] border border-white/[0.07] p-4 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-[#FFFFFF]">8D Audio Spasial</p>
                      <p className="text-[11px] text-white/55 mt-0.5">
                        Putaran stereo kiri–kanan halus (terbaik dengan earphone)
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={dspPro.eightDEnabled}
                      onClick={() =>
                        player.updateDspPro({
                          eightDEnabled: !dspPro.eightDEnabled,
                          spatialWidth: !dspPro.eightDEnabled ? 85 : 0,
                        })
                      }
                      className={`h-8 px-4 rounded-full text-xs font-bold shrink-0 cursor-pointer transition-colors ${
                        dspPro.eightDEnabled
                          ? 'bg-[#FFFFFF] text-[#090909]'
                          : 'bg-white/[0.08] text-white/70'
                      }`}
                    >
                      {dspPro.eightDEnabled ? 'Aktif' : 'Mati'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Karaoke Vocal Remover */}
              <div className="rounded-2xl bg-[#141414] border border-[#FFFFFF]/25 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MicOff className="w-4 h-4 text-[#FFFFFF]" />
                    <div>
                      <p className="text-xs font-bold text-[#FFFFFF]">Mode Karaoke (Kurangi Vokal)</p>
                      <p className="text-[11px] text-white/55">
                        Mengecilkan suara penyanyi asli agar kamu bisa bernyanyi langsung
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-bold text-[#FFFFFF]">
                    {dspPro.vocalDucking}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={dspPro.vocalDucking}
                  onChange={(e) => player.updateDspPro({ vocalDucking: Number(e.target.value) })}
                  aria-label="Karaoke Kurangi Vokal"
                  className="w-full takt-range"
                />
              </div>
            </div>
          )}

          {/* ===============================================================
              TAB 3: FOCUS & AMBIENCE SOUND MIXER (REAL SYNTHESIZED AUDIO)
             =============================================================== */}
          {activeTab === 'ambience' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-[#FFFFFF]">Suara Latar &amp; Fokus</p>
                  <p className="text-xs text-white/55">
                    Berjalan halus di belakang musik Anda. Naikkan slider untuk langsung mendengar.
                  </p>
                </div>
                {activeAmbienceCount > 0 && (
                  <button
                    type="button"
                    onClick={handleStopAllAmbience}
                    className="h-8 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-[#FFFFFF] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <VolumeX className="w-3.5 h-3.5 text-[#FFFFFF]" />
                    <span>Matikan Semua</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {AMBIENCE_CHANNELS.map((ch) => {
                  const val = ambienceVolumes[ch.id] ?? 0;
                  const active = val > 0;
                  return (
                    <div
                      key={ch.id}
                      className={`rounded-2xl p-4 space-y-2 border transition-colors ${
                        active
                          ? 'bg-[#1A1A1A] border-[#FFFFFF]/45'
                          : 'bg-[#141414] border-white/[0.07]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs font-bold text-[#FFFFFF]">{ch.label}</p>
                          <p className="text-[11px] text-white/50">{ch.desc}</p>
                        </div>
                        <span
                          className={`font-mono text-xs font-bold ${
                            active ? 'text-[#FFFFFF]' : 'text-white/40'
                          }`}
                        >
                          {val}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={val}
                        onChange={(e) => handleAmbienceChange(ch.id, Number(e.target.value))}
                        aria-label={`Volume suasana ${ch.label}`}
                        className="w-full takt-range"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ===============================================================
              TAB 4: A-B LOOP, SLEEP TIMER (WITH 5s FADE-OUT) & HEMAT DATA
             =============================================================== */}
          {activeTab === 'timer' && (
            <div className="space-y-5">
              {/* Real A-B Loop */}
              <div className="rounded-2xl bg-[#141414] border border-white/[0.08] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Repeat className="w-4 h-4 text-[#FFFFFF]" />
                    <div>
                      <p className="text-sm font-bold text-[#FFFFFF]">Ulang Bagian Lagu (A–B Loop)</p>
                      <p className="text-[11px] text-white/55">
                        Putar ulang otomatis dari titik A ke B — cocok untuk latihan nyanyi atau gitar
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      player.setAbPointA(Math.floor(player.currentTime));
                    }}
                    className="h-9 px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-[#FFFFFF] cursor-pointer"
                  >
                    Tandai A {abLoop.pointASec !== null ? `(${formatDuration(abLoop.pointASec)})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      player.setAbPointB(Math.floor(player.currentTime));
                    }}
                    className="h-9 px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-[#FFFFFF] cursor-pointer"
                  >
                    Tandai B {abLoop.pointBSec !== null ? `(${formatDuration(abLoop.pointBSec)})` : ''}
                  </button>
                  {(abLoop.pointASec !== null || abLoop.pointBSec !== null) && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        player.clearAbLoop();
                      }}
                      className="h-9 px-3.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-xs font-semibold text-rose-300 cursor-pointer"
                    >
                      Hapus Loop
                    </button>
                  )}
                </div>

                {abLoop.enabled && abLoop.pointASec !== null && abLoop.pointBSec !== null && (
                  <p className="text-xs font-semibold text-[#FFFFFF]">
                    Aktif: mengulang {formatDuration(abLoop.pointASec)} – {formatDuration(abLoop.pointBSec)}
                  </p>
                )}
              </div>

              {/* AutoMix Pro (Adaptive Equal-Power Crossfade + BPM/Energy Matching) */}
              <div className="rounded-2xl bg-[#141414] border border-white/[0.08] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[var(--klyx-accent-primary,#C4F135)]" />
                    <div>
                      <p className="text-sm font-bold text-[#FFFFFF]">AutoMix Adaptif Pro</p>
                      <p className="text-[11px] text-white/55">
                        Transisi equal-power adaptif + penyelarasan energi &amp; tempo/BPM halus antar lagu
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={player.autoMixConfig.enabled}
                    onClick={() => {
                      triggerHaptic(6);
                      player.setAutoMixConfig({ enabled: !player.autoMixConfig.enabled });
                    }}
                    className={`h-8 px-3.5 rounded-full text-xs font-bold shrink-0 cursor-pointer ${
                      player.autoMixConfig.enabled
                        ? 'bg-[var(--klyx-accent-primary,#C4F135)] text-[#090909]'
                        : 'bg-white/[0.08] text-white/65'
                    }`}
                  >
                    {player.autoMixConfig.enabled ? 'Aktif' : 'Mati'}
                  </button>
                </div>

                {player.autoMixConfig.enabled && (
                  <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-white/75">Durasi Transisi AutoMix</span>
                      <span className="font-mono font-bold text-white tabular-nums">
                        {player.autoMixConfig.durationSec} dtk
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={12}
                      step={1}
                      value={player.autoMixConfig.durationSec}
                      onChange={(e) =>
                        player.setAutoMixConfig({ durationSec: Number(e.target.value) })
                      }
                      aria-label="Durasi Transisi AutoMix"
                      className="w-full takt-range"
                    />
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          player.setAutoMixConfig({
                            tempoMatchEnabled: !player.autoMixConfig.tempoMatchEnabled,
                          })
                        }
                        className={`h-7 px-3 rounded-full text-[11px] font-semibold border cursor-pointer ${
                          player.autoMixConfig.tempoMatchEnabled
                            ? 'bg-white/[0.12] border-white/25 text-white'
                            : 'bg-white/[0.04] border-white/10 text-white/55'
                        }`}
                      >
                        Cocokkan BPM/Tempo: {player.autoMixConfig.tempoMatchEnabled ? 'Aktif' : 'Mati'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          player.setAutoMixConfig({
                            energyMatchEnabled: !player.autoMixConfig.energyMatchEnabled,
                          })
                        }
                        className={`h-7 px-3 rounded-full text-[11px] font-semibold border cursor-pointer ${
                          player.autoMixConfig.energyMatchEnabled
                            ? 'bg-white/[0.12] border-white/25 text-white'
                            : 'bg-white/[0.04] border-white/10 text-white/55'
                        }`}
                      >
                        Adaptasi Energi: {player.autoMixConfig.energyMatchEnabled ? 'Aktif' : 'Mati'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Smart Crossfade (0–12 detik) */}
              {onChangeCrossfade && (
                <div className="rounded-2xl bg-[#141414] border border-white/[0.08] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Waves className="w-4 h-4 text-[var(--klyx-accent-primary,#C4F135)]" />
                      <div>
                        <p className="text-sm font-bold text-[#FFFFFF]">Smart Crossfade</p>
                        <p className="text-[11px] text-white/55">
                          Transisi mulus antar lagu tanpa jeda sunyi (0–12 detik)
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-sm font-bold text-[#FFFFFF] tabular-nums">
                      {crossfadeSec === 0 ? 'Mati' : `${crossfadeSec} dtk`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={12}
                    step={1}
                    value={clampSmartCrossfadeSec(crossfadeSec)}
                    onChange={(e) => onChangeCrossfade(clampSmartCrossfadeSec(Number(e.target.value)))}
                    aria-label="Smart Crossfade detik"
                    className="w-full takt-range"
                  />
                  <div className="flex items-center justify-between text-[10px] font-mono text-white/45 tabular-nums">
                    <span>0s (Mati)</span>
                    <span>4s</span>
                    <span>8s</span>
                    <span>12s</span>
                  </div>
                </div>
              )}

              {/* Real Smart Sleep Timer with 15s Gentle Fade-Out + Accelerometer Motion Wake */}
              <div className="rounded-2xl bg-[#141414] border border-white/[0.08] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Moon className="w-4 h-4 text-[#FFFFFF]" />
                    <div>
                      <p className="text-sm font-bold text-[#FFFFFF]">Smart Sleep Timer</p>
                      <p className="text-[11px] text-white/55">
                        Fade-out lembut 15 detik sebelum berhenti + perpanjang saat ponsel digerakkan
                      </p>
                    </div>
                  </div>
                  {player.sleepRemainingSec !== null && (
                    <span className="font-mono text-sm font-bold text-[#FFFFFF] tabular-nums">
                      {formatDuration(player.sleepRemainingSec)}
                    </span>
                  )}
                  {player.sleepTimerMinutes === 'end-of-track' && (
                    <span className="text-xs font-semibold text-[#FFFFFF]">Akhir Lagu</span>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {SLEEP_OPTIONS.map((opt) => {
                    const selected = player.sleepTimerMinutes === opt.value;
                    return (
                      <button
                        key={String(opt.value)}
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          player.setSleepTimer(opt.value);
                        }}
                        className={`h-9 px-3.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#FFFFFF] text-[#090909]'
                            : 'bg-white/[0.07] text-white/80 hover:text-[#FFFFFF]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <div className="pt-1 flex items-center justify-between gap-2 border-t border-white/[0.06]">
                  <span className="text-[11px] text-white/65">
                    Deteksi Gerak (Accelerometer Reset saat fade-out)
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={player.sleepMotionExtendEnabled}
                    onClick={() =>
                      player.setSleepMotionExtendEnabled(!player.sleepMotionExtendEnabled)
                    }
                    className={`h-7 px-3 rounded-full text-[11px] font-bold cursor-pointer ${
                      player.sleepMotionExtendEnabled
                        ? 'bg-[var(--klyx-accent-primary,#C4F135)] text-[#0B0F0C]'
                        : 'bg-white/[0.08] text-white/65'
                    }`}
                  >
                    {player.sleepMotionExtendEnabled ? 'Aktif' : 'Mati'}
                  </button>
                </div>
              </div>

              {/* Long-Track (>15m) Auto-Resume & Chapter Bookmarks */}
              {player.currentTrack && (
                <div className="rounded-2xl bg-[#141414] border border-white/[0.08] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Bookmark className="w-4 h-4 text-[var(--klyx-accent-primary,#C4F135)]" />
                      <div>
                        <p className="text-sm font-bold text-[#FFFFFF]">
                          Chapter Bookmark {isLongFormTrack(player.duration) ? '(Trek Panjang >15m · Auto-Resume Aktif)' : ''}
                        </p>
                        <p className="text-[11px] text-white/55">
                          Simpan penanda bab untuk podcast, kajian, DJ mix, atau konser panjang
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={chapterLabelDraft}
                      onChange={(e) => setChapterLabelDraft(e.target.value)}
                      placeholder={`Nama bab di ${formatDuration(player.currentTime)}...`}
                      className="flex-1 h-9 px-3 rounded-xl bg-[#0B0F0C] border border-white/12 text-xs text-white placeholder:text-white/40 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!player.currentTrack) return;
                        triggerHaptic(6);
                        const updated = addLongTrackBookmark(
                          player.currentTrack.id,
                          player.currentTime,
                          chapterLabelDraft
                        );
                        setChapterBookmarks(updated);
                        setChapterLabelDraft('');
                      }}
                      className="h-9 px-3.5 rounded-xl bg-[#FFFFFF] text-[#090909] text-xs font-bold cursor-pointer shrink-0"
                    >
                      + Bab
                    </button>
                  </div>
                  {chapterBookmarks.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {chapterBookmarks.map((bm) => (
                        <div
                          key={bm.id}
                          className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.07] border border-white/10 pl-3 pr-2 py-1 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => player.seekTo(bm.positionSec)}
                            className="text-white hover:text-[var(--klyx-accent-primary,#C4F135)] font-medium cursor-pointer"
                          >
                            <span className="font-mono font-bold mr-1">
                              {formatDuration(bm.positionSec)}
                            </span>
                            {bm.label}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!player.currentTrack) return;
                              setChapterBookmarks(
                                deleteLongTrackBookmark(player.currentTrack.id, bm.id)
                              );
                            }}
                            aria-label="Hapus chapter bookmark"
                            className="text-white/45 hover:text-rose-300 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Compact Data Usage & PWA */}
              <div className="rounded-2xl bg-[#141414] border border-white/[0.06] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#FFFFFF]">Pemakaian Data Sesi Ini</span>
                  <span className="font-mono text-xs font-bold text-[#FFFFFF]">
                    {formatBytes(totalSession)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={extraDataSaver}
                    onClick={onToggleExtraDataSaver}
                    className={`h-9 px-3.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                      extraDataSaver
                        ? 'bg-[#FFFFFF] text-[#090909] font-bold'
                        : 'bg-white/[0.06] text-white/80'
                    }`}
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Hemat Data Ekstra: {extraDataSaver ? 'Aktif' : 'Mati'}</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onClearApiCache}
                      className="h-8 px-3 rounded-full bg-white/[0.06] text-xs text-white/80 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Bersihkan Cache</span>
                    </button>
                    <button
                      type="button"
                      onClick={onResetSessionData}
                      className="h-8 px-3 rounded-full bg-white/[0.06] text-xs text-white/80 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>
                {cacheClearedMsg && (
                  <p className="text-[11px] text-[#FFFFFF]">{cacheClearedMsg}</p>
                )}
                <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between">
                  <span className="text-xs text-white/60">Pasang aplikasi ke HP / Desktop</span>
                  <PWAInstallButton variant="panel" />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <SignalPathInspectorModal
        open={signalInspectorOpen}
        report={player.getSignalPathReport()}
        onClose={() => setSignalInspectorOpen(false)}
      />
    </div>
  );
};
