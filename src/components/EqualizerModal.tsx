import React, { useEffect, useRef, useState } from 'react';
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
  const btNoticeTimerRef = useRef<number | null>(null);
  const [chapterLabelDraft, setChapterLabelDraft] = useState('');
  const [chapterBookmarks, setChapterBookmarks] = useState<LongTrackChapterBookmark[]>(() =>
    player.currentTrack ? getLongTrackBookmarks(player.currentTrack.id) : []
  );

  // Clean up transient notice timer & Escape key listener on close/unmount
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (btNoticeTimerRef.current !== null) {
        window.clearTimeout(btNoticeTimerRef.current);
        btNoticeTimerRef.current = null;
      }
    };
  }, [open, onClose]);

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
      className="fixed inset-0 z-[72] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4 lg:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Equalizer & Audio Pro"
      onClick={onClose}
    >
      <div
        className="w-full max-w-none max-h-[94vh] overflow-y-auto overflow-x-hidden rounded-t-[28px] sm:rounded-[28px] bg-[#0F1410] border-t sm:border border-white/[0.08] shadow-[0_30px_90px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Sticky Header */}
        <div className="sticky top-0 z-10 px-4 sm:px-6 pt-4 pb-3 bg-[#0F1410]/95 backdrop-blur-xl border-b border-white/[0.08] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-2xl font-bold text-[#F4F7F4] truncate">
                Studio Suara ReFourX
              </h2>
              <p className="text-[11px] sm:text-xs text-[#8E9690] mt-0.5 truncate">
                Equalizer 10-Band, Smart Loudness -14 LUFS, Ambience &amp; Timer Tidur
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  setSignalInspectorOpen(true);
                }}
                aria-label="Buka Inspektur Jalur Sinyal Audio"
                className="h-9 px-3 rounded-full bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] text-xs font-semibold text-[#F4F7F4] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5 text-[#C4F135]" />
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
                    ? 'bg-[#F59E0B]/15 border-[#F59E0B]/45 text-[#F59E0B]'
                    : 'bg-[#121713] border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4]'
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
                className={`h-9 px-3.5 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer border ${
                  player.eqEnabled
                    ? 'bg-[#C4F135] border-[#C4F135] text-[#0B0F0C]'
                    : 'bg-[#121713] border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4]'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                <span>{player.eqEnabled ? 'Aktif' : 'Nonaktif'}</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup Studio Suara"
                className="w-9 h-9 rounded-full bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] flex items-center justify-center text-[#F4F7F4] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 4 Clean Tabs (scrollable on narrow mobile, 4-col grid on sm+) */}
          <div className="flex sm:grid sm:grid-cols-4 gap-1.5 bg-[#0B0F0C] p-1 rounded-2xl border border-white/[0.08] overflow-x-auto no-scrollbar">
            {(
              [
                ['eq', 'Equalizer 10-Band', 'EQ 10-Band', Sliders],
                ['fx', 'FX & Karaoke', 'FX & Karaoke', Sparkles],
                ['ambience', 'Ambience Mixer', 'Ambience', Waves],
                ['timer', 'A-B Loop & Timer', 'Timer & A-B', Clock],
              ] as const
            ).map(([id, label, shortLabel, Icon]) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(5);
                    setActiveTab(id);
                  }}
                  className={`h-9 px-3 sm:px-2 rounded-xl text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#C4F135] text-[#0B0F0C]'
                      : 'text-[#8E9690] hover:text-[#F4F7F4]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="sm:hidden">{shortLabel}</span>
                  <span className="hidden sm:inline truncate">{label}</span>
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
            <div className="space-y-4">
              {/* 10-Band Graphic vs Parametric EQ Mode Switch + Curve FIRST (matches mockup) */}
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-xl bg-[#0B0F0C] border border-white/[0.08] p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(5);
                      player.setParametricEnabled(false);
                    }}
                    className={`h-8 px-3 rounded-lg text-xs font-bold cursor-pointer ${
                      !dspPro.parametricEnabled
                        ? 'bg-[#C4F135] text-[#0B0F0C]'
                        : 'text-[#8E9690] hover:text-[#F4F7F4]'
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
                    className={`h-8 px-3 rounded-lg text-xs font-bold cursor-pointer ${
                      dspPro.parametricEnabled
                        ? 'bg-[#C4F135] text-[#0B0F0C]'
                        : 'text-[#8E9690] hover:text-[#F4F7F4]'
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
                    className="h-8 px-3 rounded-full bg-[#121713] border border-white/[0.08] hover:bg-[#171D19] text-[11px] font-semibold text-[#8E9690] hover:text-[#F4F7F4] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset Band</span>
                  </button>
                )}
              </div>

              {/* 10-Point Responsive Frequency Curve & Vertical Stem Visualizer (#C4F135 — matches 07-equalizer mockup 1:1) */}
              <div className="rounded-2xl bg-[#0B0F0C] border border-white/[0.08] p-3.5 space-y-1.5">
                <svg viewBox="0 0 560 128" className="w-full h-32 sm:h-36 block">
                  <defs>
                    <linearGradient id="rfx-eq-stem" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={player.eqEnabled ? '#C4F135' : '#636C66'} stopOpacity="0.95" />
                      <stop offset="100%" stopColor={player.eqEnabled ? '#C4F135' : '#636C66'} stopOpacity="0.18" />
                    </linearGradient>
                  </defs>
                  <line x1="0" y1="26" x2="560" y2="26" stroke="rgba(255,255,255,0.05)" />
                  <line
                    x1="0"
                    y1="52"
                    x2="560"
                    y2="52"
                    stroke="rgba(255,255,255,0.12)"
                    strokeDasharray="3 3"
                  />
                  <line x1="0" y1="78" x2="560" y2="78" stroke="rgba(255,255,255,0.05)" />
                  {gains10.map((g, i) => {
                    const cx = 28 + i * ((560 - 56) / 9);
                    const cy = 52 - ((player.eqEnabled ? g : 0) / 12) * 38;
                    return (
                      <g key={`stem-${EQ_10_BAND_LABELS[i]}`}>
                        <line x1={cx} y1="10" x2={cx} y2="106" stroke="rgba(255,255,255,0.07)" strokeWidth="2" />
                        <line x1={cx} y1={cy} x2={cx} y2="106" stroke="url(#rfx-eq-stem)" strokeWidth="4" strokeLinecap="round" />
                      </g>
                    );
                  })}
                  <path
                    d={curvePath}
                    fill="none"
                    stroke={player.eqEnabled ? '#C4F135' : '#636C66'}
                    strokeWidth="2.6"
                  />
                  {gains10.map((g, i) => {
                    const cx = 28 + i * ((560 - 56) / 9);
                    const cy = 52 - ((player.eqEnabled ? g : 0) / 12) * 38;
                    return (
                      <g key={`pt-${EQ_10_BAND_LABELS[i]}`}>
                        <circle
                          cx={cx}
                          cy={cy}
                          r="5"
                          fill={player.eqEnabled ? '#C4F135' : '#636C66'}
                          stroke="#0B0F0C"
                          strokeWidth="1.8"
                        />
                        <text
                          x={cx}
                          y="123"
                          textAnchor="middle"
                          fill="#8E9690"
                          fontSize="10"
                          fontFamily="ui-monospace, SFMono-Regular, monospace"
                        >
                          {EQ_10_BAND_LABELS[i]}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Mockup 2-Column Hardware Dashboard Cards: Smart Loudness (-14 LUFS) + Volume Booster Dial */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 flex flex-col justify-between gap-3">
                  <div>
                    <p className="font-display text-sm font-bold text-[#F4F7F4]">Smart Loudness</p>
                    <p className="font-mono text-lg sm:text-xl font-extrabold text-[#C4F135] tabular-nums mt-0.5">
                      -14 LUFS
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={player.smartLevelingEnabled}
                    aria-label="Toggle Smart Loudness -14 LUFS"
                    onClick={() => {
                      triggerHaptic(6);
                      player.setSmartLevelingEnabled(!player.smartLevelingEnabled);
                    }}
                    className={`w-14 h-8 rounded-full p-1 transition-colors flex items-center cursor-pointer ${
                      player.smartLevelingEnabled ? 'bg-[#C4F135] justify-end' : 'bg-[#0B0F0C] border border-white/[0.12] justify-start'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full shadow transition-colors ${
                        player.smartLevelingEnabled ? 'bg-[#0B0F0C]' : 'bg-[#8E9690]'
                      }`}
                    />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    const steps = [100, 150, 200, 300];
                    const next = steps.find((s) => s > (player.boostPercent ?? 100)) ?? 100;
                    player.setBoostPercent(next);
                  }}
                  aria-label="Atur Volume Booster"
                  className="rounded-2xl bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] p-4 flex flex-col items-center justify-between gap-2 text-center cursor-pointer transition-colors"
                >
                  <p className="font-display text-sm font-bold text-[#F4F7F4] self-start">Volume Booster</p>
                  <div className="relative w-16 h-14 flex items-center justify-center">
                    <svg viewBox="0 0 64 56" className="w-full h-full">
                      <path
                        d="M 12 46 A 24 24 0 1 1 52 46"
                        fill="none"
                        stroke="rgba(255,255,255,0.12)"
                        strokeWidth="5"
                        strokeLinecap="round"
                      />
                      <path
                        d="M 12 46 A 24 24 0 1 1 52 46"
                        fill="none"
                        stroke={(player.boostPercent ?? 100) > 200 ? '#F59E0B' : '#C4F135'}
                        strokeWidth="5"
                        strokeLinecap="round"
                        strokeDasharray="113"
                        strokeDashoffset={Math.max(
                          0,
                          113 - Math.min(1, ((player.boostPercent ?? 100) - 100) / 300) * 113
                        )}
                      />
                      <circle cx="32" cy="30" r="14" fill="#171D19" stroke="rgba(255,255,255,0.12)" strokeWidth="1.5" />
                      <line x1="32" y1="30" x2="38" y2="21" stroke="#F4F7F4" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                  </div>
                  <p className="font-mono text-xs font-bold tabular-nums text-[#F59E0B]">
                    {player.boostPercent ?? 100}% {(player.boostPercent ?? 100) > 200 ? '· >200% MAX' : '· Ketuk +'}
                  </p>
                </button>
              </div>

              {/* Compact Ambience Sounds Inline Row (Matches 07-equalizer mockup 1:1) */}
              <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="font-display text-sm font-bold text-[#F4F7F4]">Ambience Sounds</p>
                  {activeAmbienceCount > 0 && (
                    <button
                      type="button"
                      onClick={handleStopAllAmbience}
                      className="text-[11px] font-mono text-[#C4F135] hover:underline cursor-pointer"
                    >
                      Matikan ({activeAmbienceCount})
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {AMBIENCE_CHANNELS.slice(0, 4).map((ch) => {
                    const vol = ambienceVolumes[ch.id] ?? 0;
                    const active = vol > 0;
                    return (
                      <button
                        key={`quick-amb-${ch.id}`}
                        type="button"
                        onClick={() => {
                          triggerHaptic(5);
                          handleAmbienceChange(ch.id, active ? 0 : 0.45);
                        }}
                        className={`h-9 px-2 rounded-full text-xs font-semibold border truncate transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#C4F135]/15 border-[#C4F135] text-[#C4F135]'
                            : 'bg-[#0B0F0C] border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4]'
                        }`}
                      >
                        {ch.label === 'Ombak Laut' ? 'Pantai' : ch.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Parametric EQ Controls OR 10-Band Vertical Sliders */}
              {dspPro.parametricEnabled ? (
                <div className="space-y-2.5">
                  {(dspPro.parametricBands ?? DEFAULT_PARAMETRIC_EQ_BANDS).map((band, idx) => (
                    <div
                      key={band.id}
                      className="rounded-2xl bg-[#121713] border border-white/[0.08] p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#F4F7F4]">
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
                            className="h-7 px-2 rounded-lg bg-[#0B0F0C] border border-white/[0.08] text-[11px] text-[#F4F7F4]"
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
                              ? 'bg-[#C4F135] text-[#0B0F0C]'
                              : 'bg-[#0F1410] border border-white/[0.08] text-[#8E9690]'
                          }`}
                        >
                          {band.enabled ? 'Aktif' : 'Bypass'}
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[#8E9690]">Frekuensi</span>
                            <span className="font-mono text-[#F4F7F4] tabular-nums">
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
                            <span className="text-[#8E9690]">Q-Factor</span>
                            <span className="font-mono text-[#F4F7F4] tabular-nums">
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
                            <span className="text-[#8E9690]">Gain</span>
                            <span className="font-mono text-[#C4F135] tabular-nums">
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
                        className="rounded-xl bg-[#121713] border border-white/[0.08] py-2.5 px-1 flex flex-col items-center"
                      >
                        <span
                          className={`font-mono text-[10px] tabular-nums font-bold ${
                            gain !== 0 && player.eqEnabled ? 'text-[#C4F135]' : 'text-[#8E9690]'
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
                        <span className="font-mono text-[10px] text-[#8E9690]">{label}</span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Compact AutoEQ Headphone Presets Strip (1 scrollable row instead of 3-row wall) */}
              <div className="space-y-2">
                <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] font-semibold text-[#8E9690] inline-flex items-center gap-1.5">
                  <Headphones className="w-3.5 h-3.5 text-[#C4F135]" />
                  <span>Profil Headphone &amp; Earphone</span>
                </p>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {AUTO_EQ_HEADPHONE_PRESETS.map((hp) => {
                    const selected = activeHeadphone === hp.id;
                    return (
                      <button
                        key={hp.id}
                        type="button"
                        onClick={() => handleSelectHeadphone(hp.id)}
                        className={`h-8 px-3 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                          selected
                            ? 'bg-[#C4F135] border-[#C4F135] text-[#0B0F0C] font-bold'
                            : 'bg-[#121713] border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4]'
                        }`}
                      >
                        {hp.brand === 'Flat' ? 'Flat' : `${hp.brand} ${hp.model}`}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Per-Device Output Auto-EQ + Smart LUFS & Night Comfort Bar */}
              <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-3.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-xs font-bold text-[#F4F7F4] truncate">
                      Output: {player.activeAudioDeviceLabel}
                    </p>
                    <span className="px-2 py-0.5 rounded-md bg-[#0B0F0C] border border-white/[0.08] text-[10px] font-mono text-[#C4F135]">
                      {AUDIO_OUTPUT_CATEGORY_LABELS[player.activeAudioDeviceCategory]}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#8E9690] mt-0.5">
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
                        ? 'bg-[#C4F135]/15 border-[#C4F135]/40 text-[#C4F135]'
                        : 'bg-[#0F1410] border-white/[0.08] text-[#8E9690]'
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
                    className={`h-8 px-3 rounded-full font-mono text-[11px] font-semibold border cursor-pointer ${
                      player.smartLevelingEnabled
                        ? 'bg-[#C4F135]/15 border-[#C4F135]/40 text-[#C4F135]'
                        : 'bg-[#0F1410] border-white/[0.08] text-[#8E9690]'
                    }`}
                  >
                    Smart Loudness -14 LUFS: {player.smartLevelingEnabled ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      player.setNightComfortActive(!player.nightComfortActive);
                    }}
                    className={`h-8 px-3 rounded-full text-[11px] font-semibold border cursor-pointer ${
                      player.nightComfortActive
                        ? 'bg-[#F59E0B]/15 border-[#F59E0B]/40 text-[#F59E0B]'
                        : 'bg-[#0F1410] border-white/[0.08] text-[#8E9690]'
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
                      if (btNoticeTimerRef.current !== null) {
                        window.clearTimeout(btNoticeTimerRef.current);
                      }
                      btNoticeTimerRef.current = window.setTimeout(() => {
                        btNoticeTimerRef.current = null;
                        setBtSavedNotice(null);
                      }, 3500);
                    }}
                    className="h-8 px-3 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-[11px] font-extrabold cursor-pointer"
                  >
                    Simpan Profil Output
                  </button>
                </div>
              </div>

              {/* Compact Monospace Signal Path Chain */}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(5);
                  setSignalInspectorOpen(true);
                }}
                className="w-full rounded-xl bg-[#0B0F0C] border border-white/[0.08] hover:border-[#C4F135]/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-left transition-colors cursor-pointer"
              >
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8E9690] inline-flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-[#C4F135]" />
                  <span>SIGNAL PATH</span>
                </span>
                <span className="font-mono text-[10.5px] tabular-nums text-[#F4F7F4]">
                  SOURCE → {player.eqEnabled ? (dspPro.parametricEnabled ? 'PARAMETRIC EQ' : 'EQ 10-BAND') : 'BYPASS'} → {player.smartLevelingEnabled ? 'LUFS -14' : 'UNITY'} → {AUDIO_OUTPUT_CATEGORY_LABELS[player.activeAudioDeviceCategory].toUpperCase()}
                </span>
              </button>

              {/* Live Spectrum */}
              <div className="rounded-2xl overflow-hidden border border-white/[0.08]">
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
              <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[#F4F7F4]">Audio Vibe Lab</p>
                    <p className="text-[11px] text-[#8E9690]">
                      Ubah karakter lagu secara real-time dalam satu ketukan
                    </p>
                  </div>
                  <span className="font-mono text-xs text-[#C4F135] tabular-nums font-bold">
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
                            ? 'bg-[#C4F135] text-[#0B0F0C] border-[#C4F135]'
                            : 'bg-[#0F1410] border-white/[0.08] text-[#F4F7F4] hover:border-white/[0.16]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold whitespace-nowrap">{vibe.label}</span>
                          <span
                            className={`font-mono text-[10px] tabular-nums ${
                              isSelected ? 'text-[#0B0F0C]/80 font-bold' : 'text-[#8E9690]'
                            }`}
                          >
                            {vibe.playbackRate.toFixed(2)}×
                          </span>
                        </div>
                        <p
                          className={`text-[11px] mt-0.5 truncate ${
                            isSelected ? 'text-[#0B0F0C]/80' : 'text-[#8E9690]'
                          }`}
                        >
                          {vibe.shortDesc}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {isNativeAndroid && (
                  <p className="text-[11px] text-[#8E9690] pt-1 border-t border-white/[0.08]">
                    Mode Android Native: {mapVibePresetToAndroidNative(player.audioVibePreset).nativeNote}
                  </p>
                )}
              </div>

              {/* Additional Studio FX Shortcuts */}
              <div className="space-y-2">
                <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] font-semibold text-[#8E9690]">Preset Tambahan</p>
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
                      className={`min-h-[40px] px-4 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap border ${
                        activeFx === id
                          ? 'bg-[#C4F135] border-[#C4F135] text-[#0B0F0C]'
                          : 'bg-[#121713] border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4]'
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
                <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#F4F7F4]">Bass Boost</span>
                    <span className="font-mono tabular-nums text-[#C4F135]">+{dspPro.bassBoostDb.toFixed(1)} dB</span>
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
                <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#F4F7F4]">Kecepatan Putar</span>
                    <span className="font-mono tabular-nums text-[#C4F135]">{dspPro.playbackRate.toFixed(2)}×</span>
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
                <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#F4F7F4]">Gema Ruang (Reverb)</span>
                    <span className="font-mono tabular-nums text-[#C4F135]">{dspPro.reverbMix}%</span>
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
                        className={`flex-1 h-7 rounded-full text-[11px] font-bold cursor-pointer ${
                          dspPro.reverbRoom === rm
                            ? 'bg-[#C4F135] text-[#0B0F0C]'
                            : 'bg-[#0F1410] border border-white/[0.08] text-[#8E9690]'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 8D Spatial Audio */}
                <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-[#F4F7F4]">8D Audio Spasial</p>
                      <p className="text-[11px] text-[#8E9690] mt-0.5">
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
                      className={`h-8 px-4 rounded-full text-xs font-extrabold shrink-0 cursor-pointer transition-colors ${
                        dspPro.eightDEnabled
                          ? 'bg-[#C4F135] text-[#0B0F0C]'
                          : 'bg-[#0F1410] border border-white/[0.08] text-[#8E9690]'
                      }`}
                    >
                      {dspPro.eightDEnabled ? 'Aktif' : 'Mati'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Karaoke Vocal Remover */}
              <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MicOff className="w-4 h-4 text-[#C4F135]" />
                    <div>
                      <p className="text-xs font-bold text-[#F4F7F4]">Mode Karaoke (Kurangi Vokal)</p>
                      <p className="text-[11px] text-[#8E9690]">
                        Mengecilkan suara penyanyi asli agar kamu bisa bernyanyi langsung
                      </p>
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-sm font-bold text-[#C4F135]">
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
                  <p className="text-sm font-bold text-[#F4F7F4]">Suara Latar &amp; Fokus</p>
                  <p className="text-xs text-[#8E9690]">
                    Berjalan halus di belakang musik Anda. Naikkan slider untuk langsung mendengar.
                  </p>
                </div>
                {activeAmbienceCount > 0 && (
                  <button
                    type="button"
                    onClick={handleStopAllAmbience}
                    className="h-8 px-3 rounded-full bg-[#121713] border border-white/[0.08] hover:bg-[#171D19] text-xs font-semibold text-[#F4F7F4] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <VolumeX className="w-3.5 h-3.5 text-[#C4F135]" />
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
                          ? 'bg-[#171D19] border-[#C4F135]/45'
                          : 'bg-[#121713] border-white/[0.08]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs font-bold text-[#F4F7F4]">{ch.label}</p>
                          <p className="text-[11px] text-[#8E9690]">{ch.desc}</p>
                        </div>
                        <span
                          className={`font-mono tabular-nums text-xs font-bold ${
                            active ? 'text-[#C4F135]' : 'text-[#636C66]'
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
              <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Repeat className="w-4 h-4 text-[#C4F135]" />
                    <div>
                      <p className="text-sm font-bold text-[#F4F7F4]">Ulang Bagian Lagu (A–B Loop)</p>
                      <p className="text-[11px] text-[#8E9690]">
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
                    className="h-9 px-4 rounded-full bg-[#0F1410] border border-white/[0.08] hover:border-[#C4F135]/40 text-xs font-semibold text-[#F4F7F4] cursor-pointer"
                  >
                    Tandai A {abLoop.pointASec !== null ? `(${formatDuration(abLoop.pointASec)})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      player.setAbPointB(Math.floor(player.currentTime));
                    }}
                    className="h-9 px-4 rounded-full bg-[#0F1410] border border-white/[0.08] hover:border-[#C4F135]/40 text-xs font-semibold text-[#F4F7F4] cursor-pointer"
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
                      className="h-9 px-3.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-300 cursor-pointer"
                    >
                      Hapus Loop
                    </button>
                  )}
                </div>

                {abLoop.enabled && abLoop.pointASec !== null && abLoop.pointBSec !== null && (
                  <p className="text-xs font-mono font-semibold text-[#C4F135]">
                    Aktif: mengulang {formatDuration(abLoop.pointASec)} – {formatDuration(abLoop.pointBSec)}
                  </p>
                )}
              </div>

              {/* AutoMix Pro (Adaptive Equal-Power Crossfade + BPM/Energy Matching) */}
              <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#C4F135]" />
                    <div>
                      <p className="text-sm font-bold text-[#F4F7F4]">AutoMix Adaptif Pro</p>
                      <p className="text-[11px] text-[#8E9690]">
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
                    className={`h-8 px-3.5 rounded-full text-xs font-extrabold shrink-0 cursor-pointer ${
                      player.autoMixConfig.enabled
                        ? 'bg-[#C4F135] text-[#0B0F0C]'
                        : 'bg-[#0F1410] border border-white/[0.08] text-[#8E9690]'
                    }`}
                  >
                    {player.autoMixConfig.enabled ? 'Aktif' : 'Mati'}
                  </button>
                </div>

                {player.autoMixConfig.enabled && (
                  <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#8E9690]">Durasi Transisi AutoMix</span>
                      <span className="font-mono font-bold text-[#C4F135] tabular-nums">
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
                            ? 'bg-[#C4F135]/15 border-[#C4F135]/40 text-[#C4F135]'
                            : 'bg-[#0F1410] border-white/[0.08] text-[#8E9690]'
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
                            ? 'bg-[#C4F135]/15 border-[#C4F135]/40 text-[#C4F135]'
                            : 'bg-[#0F1410] border-white/[0.08] text-[#8E9690]'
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
                <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Waves className="w-4 h-4 text-[#C4F135]" />
                      <div>
                        <p className="text-sm font-bold text-[#F4F7F4]">Smart Crossfade</p>
                        <p className="text-[11px] text-[#8E9690]">
                          Transisi mulus antar lagu tanpa jeda sunyi (0–12 detik)
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-sm font-bold text-[#C4F135] tabular-nums">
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
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#636C66] tabular-nums">
                    <span>0s (Mati)</span>
                    <span>4s</span>
                    <span>8s</span>
                    <span>12s</span>
                  </div>
                </div>
              )}

              {/* Real Smart Sleep Timer with 15s Gentle Fade-Out + Accelerometer Motion Wake */}
              <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Moon className="w-4 h-4 text-[#C4F135]" />
                    <div>
                      <p className="text-sm font-bold text-[#F4F7F4]">Smart Sleep Timer</p>
                      <p className="text-[11px] text-[#8E9690]">
                        Fade-out lembut 15 detik sebelum berhenti + perpanjang saat ponsel digerakkan
                      </p>
                    </div>
                  </div>
                  {player.sleepRemainingSec !== null && (
                    <span className="font-mono text-sm font-bold text-[#C4F135] tabular-nums">
                      {formatDuration(player.sleepRemainingSec)}
                    </span>
                  )}
                  {player.sleepTimerMinutes === 'end-of-track' && (
                    <span className="text-xs font-semibold text-[#C4F135]">Akhir Lagu</span>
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
                        className={`h-9 px-3.5 rounded-full text-xs font-bold transition-colors cursor-pointer border ${
                          selected
                            ? 'bg-[#C4F135] border-[#C4F135] text-[#0B0F0C]'
                            : 'bg-[#0F1410] border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <div className="pt-1 flex items-center justify-between gap-2 border-t border-white/[0.08]">
                  <span className="text-[11px] text-[#8E9690]">
                    Deteksi Gerak (Accelerometer Reset saat fade-out)
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={player.sleepMotionExtendEnabled}
                    onClick={() =>
                      player.setSleepMotionExtendEnabled(!player.sleepMotionExtendEnabled)
                    }
                    className={`h-7 px-3 rounded-full text-[11px] font-extrabold cursor-pointer ${
                      player.sleepMotionExtendEnabled
                        ? 'bg-[#C4F135] text-[#0B0F0C]'
                        : 'bg-[#0F1410] border border-white/[0.08] text-[#8E9690]'
                    }`}
                  >
                    {player.sleepMotionExtendEnabled ? 'Aktif' : 'Mati'}
                  </button>
                </div>
              </div>

              {/* Long-Track (>15m) Auto-Resume & Chapter Bookmarks */}
              {player.currentTrack && (
                <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Bookmark className="w-4 h-4 text-[#C4F135]" />
                      <div>
                        <p className="text-sm font-bold text-[#F4F7F4]">
                          Chapter Bookmark {isLongFormTrack(player.duration) ? '(Trek Panjang >15m · Auto-Resume Aktif)' : ''}
                        </p>
                        <p className="text-[11px] text-[#8E9690]">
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
                      className="flex-1 h-9 px-3 rounded-xl bg-[#0B0F0C] border border-white/[0.08] text-xs text-[#F4F7F4] placeholder:text-[#636C66] focus:outline-none focus:border-[#C4F135]"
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
                      className="h-9 px-3.5 rounded-xl bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold cursor-pointer shrink-0"
                    >
                      + Bab
                    </button>
                  </div>
                  {chapterBookmarks.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {chapterBookmarks.map((bm) => (
                        <div
                          key={bm.id}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1410] border border-white/[0.08] pl-3 pr-2 py-1 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => player.seekTo(bm.positionSec)}
                            className="text-[#F4F7F4] hover:text-[#C4F135] font-medium cursor-pointer"
                          >
                            <span className="font-mono font-bold mr-1 text-[#C4F135]">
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
                            className="text-[#636C66] hover:text-rose-300 cursor-pointer"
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
              <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#F4F7F4]">Pemakaian Data Sesi Ini</span>
                  <span className="font-mono tabular-nums text-xs font-bold text-[#C4F135]">
                    {formatBytes(totalSession)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={extraDataSaver}
                    onClick={onToggleExtraDataSaver}
                    className={`h-9 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer border ${
                      extraDataSaver
                        ? 'bg-[#C4F135] border-[#C4F135] text-[#0B0F0C]'
                        : 'bg-[#0F1410] border-white/[0.08] text-[#8E9690]'
                    }`}
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Hemat Data Ekstra: {extraDataSaver ? 'Aktif' : 'Mati'}</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onClearApiCache}
                      className="h-8 px-3 rounded-full bg-[#0F1410] border border-white/[0.08] text-xs text-[#8E9690] hover:text-[#F4F7F4] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Bersihkan Cache</span>
                    </button>
                    <button
                      type="button"
                      onClick={onResetSessionData}
                      className="h-8 px-3 rounded-full bg-[#0F1410] border border-white/[0.08] text-xs text-[#8E9690] hover:text-[#F4F7F4] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>
                {cacheClearedMsg && (
                  <p className="text-[11px] text-[#C4F135]">{cacheClearedMsg}</p>
                )}
                <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between">
                  <span className="text-xs text-[#8E9690]">Pasang aplikasi ke HP / Desktop</span>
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
