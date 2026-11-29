import React from 'react';
import { EyeOff, Power, RotateCcw, Sliders, Trash2, X } from 'lucide-react';
import type { AudioPlayerController } from '../hooks/useAudioPlayer';
import { EQ_BANDS, EQ_PRESETS, type DataUsageStats } from '../types/music';
import { formatBytes } from '../utils/dataTracker';
import { PWAInstallButton } from './PWAInstallButton';
import { SpectrumVisualizer } from './SpectrumVisualizer';

interface EqualizerModalProps {
  open: boolean;
  player: AudioPlayerController;
  dataStats: DataUsageStats;
  extraDataSaver: boolean;
  cacheClearedMsg: string | null;
  onClose: () => void;
  onToggleExtraDataSaver: () => void;
  onClearApiCache: () => void;
  onResetSessionData: () => void;
}

function buildEqCurvePath(gains: [number, number, number, number, number], enabled: boolean): string {
  const width = 500;
  const height = 100;
  const midY = height / 2;
  const xs = [35, 145, 250, 355, 465];
  const pts = gains.map((g, i) => ({
    x: xs[i],
    y: midY - ((enabled ? g : 0) / 12) * 38,
  }));

  let d = `M 0 ${pts[0].y.toFixed(1)} L ${pts[0].x} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx.toFixed(1)} ${p0.y.toFixed(1)}, ${cx.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x} ${p1.y.toFixed(1)}`;
  }
  d += ` L ${width} ${pts[pts.length - 1].y.toFixed(1)}`;
  return d;
}

export const EqualizerModal: React.FC<EqualizerModalProps> = ({
  open,
  player,
  dataStats,
  extraDataSaver,
  cacheClearedMsg,
  onClose,
  onToggleExtraDataSaver,
  onClearApiCache,
  onResetSessionData,
}) => {
  if (!open) return null;

  const totalSession =
    dataStats.apiBytes +
    dataStats.artworkBytes +
    dataStats.streamBytes +
    dataStats.offlineDownloadBytes;

  const curvePath = buildEqCurvePath(player.eqGains, player.eqEnabled);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0A0C10]/82 backdrop-blur-md p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Equalizer 5-Band & Data Saver Engine"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-3xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#13161E] border border-white/[0.08] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 px-5 sm:px-6 py-4 bg-[#13161E]/95 backdrop-blur-md border-b border-white/[0.06] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-5 h-5 text-[#E5B980]" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#F1F5F9]">
                Equalizer 5-Band &amp; Data Saver
              </h2>
              <p className="text-[11px] text-[#94A3B8]">
                {player.dspMode === 'live'
                  ? 'Web Audio DSP Aktif (60Hz – 14kHz)'
                  : 'Mode Full Audio Stream aktif'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => player.setEqEnabled(!player.eqEnabled)}
              className={`h-9 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                player.eqEnabled
                  ? 'bg-[#E5B980] text-[#0A0C10]'
                  : 'bg-white/[0.06] text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span>{player.eqEnabled ? 'AKTIF' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Equalizer"
              className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-6">
          {/* Presets */}
          <div className="flex flex-wrap items-center gap-2">
            {EQ_PRESETS.map((preset) => {
              const active = player.eqEnabled && player.eqPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => player.applyEqPreset(preset.id)}
                  className={`min-h-[38px] px-4 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#E5B980] text-[#0A0C10]'
                      : 'bg-white/[0.05] text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/[0.1]'
                  }`}
                >
                  {preset.name}
                </button>
              );
            })}
          </div>

          {/* Frequency Curve SVG */}
          <div className="rounded-2xl bg-[#0A0C10] border border-white/[0.06] p-3">
            <svg viewBox="0 0 500 100" className="w-full h-20 block">
              <line
                x1="0"
                y1="50"
                x2="500"
                y2="50"
                stroke="rgba(148,163,184,0.18)"
                strokeDasharray="3 3"
              />
              <path
                d={curvePath}
                fill="none"
                stroke={player.eqEnabled ? '#E5B980' : '#475569'}
                strokeWidth="2.5"
              />
              {player.eqGains.map((g, i) => {
                const xs = [35, 145, 250, 355, 465];
                const cy = 50 - ((player.eqEnabled ? g : 0) / 12) * 38;
                return (
                  <circle
                    key={EQ_BANDS[i].label}
                    cx={xs[i]}
                    cy={cy}
                    r="4.5"
                    fill="#F1F5F9"
                    stroke={player.eqEnabled ? '#E5B980' : '#475569'}
                    strokeWidth="2"
                  />
                );
              })}
            </svg>
          </div>

          {/* 5 Vertical Sliders */}
          <div className="grid grid-cols-5 gap-2 sm:gap-3">
            {EQ_BANDS.map((band, idx) => {
              const gain = player.eqGains[idx];
              return (
                <div
                  key={band.label}
                  className="rounded-2xl bg-[#0A0C10] border border-white/[0.06] py-3 px-1 flex flex-col items-center"
                >
                  <span
                    className={`font-mono text-[11px] tabular-nums font-semibold ${
                      gain !== 0 && player.eqEnabled ? 'text-[#E5B980]' : 'text-[#94A3B8]'
                    }`}
                  >
                    {gain > 0 ? `+${gain.toFixed(1)}` : gain.toFixed(1)}
                  </span>
                  <div className="relative h-32 w-8 my-2 flex items-center justify-center">
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={gain}
                      aria-label={`Band ${band.label}`}
                      onChange={(e) => player.setEqBandGain(idx, parseFloat(e.target.value))}
                      className="takt-range w-28 -rotate-90 origin-center"
                    />
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-[#F1F5F9]">
                    {band.label}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Live 60 FPS Spectrum */}
          <SpectrumVisualizer
            getAnalyserNode={player.getAnalyserNode}
            isPlaying={player.isPlaying}
            dspMode={player.dspMode}
            eqGains={player.eqGains}
            eqEnabled={player.eqEnabled}
            height={72}
            barCount={32}
          />

          {/* Data Saver Telemetry & Controls */}
          <div className="rounded-2xl bg-[#0A0C10] border border-white/[0.06] p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#F1F5F9]">Data Saver Engine</h3>
                <p className="text-xs text-[#94A3B8]">
                  preload=&quot;none&quot; · Cache API 30 mnt · Thumbnail terkompresi
                </p>
              </div>
              <span className="font-mono text-base font-bold tabular-nums text-[#E5B980]">
                {formatBytes(totalSession)}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-xl bg-white/[0.03] p-2.5">
                <p className="text-[10px] text-[#94A3B8]">API &amp; Lirik</p>
                <p className="font-mono font-semibold tabular-nums mt-0.5 text-[#F1F5F9]">
                  {formatBytes(dataStats.apiBytes)}
                </p>
              </div>
              <div className="rounded-xl bg-white/[0.03] p-2.5">
                <p className="text-[10px] text-[#94A3B8]">Cover Art</p>
                <p className="font-mono font-semibold tabular-nums mt-0.5 text-[#F1F5F9]">
                  {formatBytes(dataStats.artworkBytes)}
                </p>
              </div>
              <div className="rounded-xl bg-white/[0.03] p-2.5">
                <p className="text-[10px] text-[#94A3B8]">Streaming</p>
                <p className="font-mono font-semibold tabular-nums mt-0.5 text-[#F1F5F9]">
                  {formatBytes(dataStats.streamBytes)}
                </p>
              </div>
              <div className="rounded-xl bg-[#E5B980]/12 p-2.5">
                <p className="text-[10px] text-[#E5B980]">Dihemat Lokal</p>
                <p className="font-mono font-semibold tabular-nums text-[#E5B980] mt-0.5">
                  {formatBytes(dataStats.savedByLocalBytes)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
              <button
                type="button"
                role="switch"
                aria-checked={extraDataSaver}
                onClick={onToggleExtraDataSaver}
                className={`min-h-[40px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                  extraDataSaver
                    ? 'bg-[#E5B980] text-[#0A0C10]'
                    : 'bg-white/[0.06] text-[#F1F5F9] hover:bg-white/[0.12]'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>
                  Mode Hemat Ekstra (Sembunyikan Gambar): {extraDataSaver ? 'ON' : 'OFF'}
                </span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClearApiCache}
                  className="min-h-[38px] px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-xs text-[#94A3B8] hover:text-[#F1F5F9] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Cache</span>
                </button>
                <button
                  type="button"
                  onClick={onResetSessionData}
                  className="min-h-[38px] px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-xs text-[#94A3B8] hover:text-[#F1F5F9] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {cacheClearedMsg && (
              <p className="font-mono text-[11px] text-[#E5B980]">{cacheClearedMsg}</p>
            )}

            <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-3">
              <span className="text-xs text-[#94A3B8]">Install PWA ke HP / Desktop</span>
              <div className="w-auto">
                <PWAInstallButton variant="panel" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
