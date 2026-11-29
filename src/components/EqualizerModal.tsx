import React from 'react';
import { EyeOff, Power, RotateCcw, Trash2, X } from 'lucide-react';
import type { AudioPlayerController } from '../hooks/useAudioPlayer';
import { EQ_BANDS, EQ_PRESETS, type DataUsageStats } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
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
  const xs = [40, 145, 250, 355, 460];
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
      className="fixed inset-0 z-[72] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-md p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Equalizer 5-Band & Data Saver"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-3xl max-h-[90vh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] bg-[#101612] border-t sm:border border-white/[0.10] shadow-[0_30px_90px_rgba(0,0,0,0.8)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Panel Header */}
        <div className="sticky top-0 z-10 px-5 sm:px-6 py-4 bg-[#101612]/95 backdrop-blur-xl border-b border-white/[0.06] flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-[20px] sm:text-2xl font-bold text-[#F5F7F5]">
              Equalizer 5-Band &amp; Data Saver
            </h2>
            <p className="font-mono text-[11px] text-[#9EA89F] mt-0.5">
              {player.dspMode === 'live'
                ? 'Web Audio DSP Aktif · 60Hz – 14kHz'
                : 'Mode Full Audio Stream aktif'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                player.setEqEnabled(!player.eqEnabled);
              }}
              className={`h-9 px-3.5 rounded-full font-mono text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                player.eqEnabled
                  ? 'bg-[var(--takt-accent)] text-[#0B0F0C]'
                  : 'bg-[#141B16] border border-white/[0.08] text-[#9EA89F] hover:text-[#F5F7F5]'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span>{player.eqEnabled ? 'AKTIF' : 'BYPASS'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Equalizer"
              className="w-9 h-9 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] flex items-center justify-center text-white/75 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-6 pb-8">
          {/* Preset Selector */}
          <div className="flex flex-wrap items-center gap-2">
            {EQ_PRESETS.map((preset) => {
              const active = player.eqEnabled && player.eqPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    player.applyEqPreset(preset.id);
                  }}
                  className={`min-h-[36px] px-4 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--takt-accent)] text-[#0B0F0C] font-semibold'
                      : 'bg-[#141B16] border border-white/[0.08] text-white/75 hover:text-white'
                  }`}
                >
                  {preset.name}
                </button>
              );
            })}
          </div>

          {/* Parametric Frequency Curve Plot */}
          <div className="rounded-[20px] bg-[#080C09] border border-white/[0.07] p-3">
            <svg viewBox="0 0 500 100" className="w-full h-20 block">
              <line x1="0" y1="25" x2="500" y2="25" stroke="rgba(245,247,245,0.06)" />
              <line
                x1="0"
                y1="50"
                x2="500"
                y2="50"
                stroke="rgba(245,247,245,0.16)"
                strokeDasharray="3 3"
              />
              <line x1="0" y1="75" x2="500" y2="75" stroke="rgba(245,247,245,0.06)" />
              <path
                d={curvePath}
                fill="none"
                stroke={player.eqEnabled ? 'var(--takt-accent)' : '#5E665F'}
                strokeWidth="2.4"
              />
              {player.eqGains.map((g, i) => {
                const xs = [40, 145, 250, 355, 460];
                const cy = 50 - ((player.eqEnabled ? g : 0) / 12) * 38;
                return (
                  <circle
                    key={EQ_BANDS[i].label}
                    cx={xs[i]}
                    cy={cy}
                    r="4.5"
                    fill="#080C09"
                    stroke={player.eqEnabled ? 'var(--takt-accent)' : '#5E665F'}
                    strokeWidth="2.2"
                  />
                );
              })}
            </svg>
          </div>

          {/* 5 Vertical Studio Faders */}
          <div className="grid grid-cols-5 gap-2 sm:gap-3">
            {EQ_BANDS.map((band, idx) => {
              const gain = player.eqGains[idx];
              return (
                <div
                  key={band.label}
                  className="rounded-[20px] bg-[#141B16] border border-white/[0.07] py-3 px-1 flex flex-col items-center"
                >
                  <span
                    className={`font-mono text-[11px] tabular-nums font-medium ${
                      gain !== 0 && player.eqEnabled ? 'text-[var(--takt-accent)]' : 'text-[#9EA89F]'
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
                  <span className="font-mono text-[11px] text-[#F5F7F5]">{band.label}</span>
                </div>
              );
            })}
          </div>

          {/* Live 60 FPS Studio Spectrum */}
          <div className="rounded-[18px] overflow-hidden border border-white/[0.07]">
            <SpectrumVisualizer
              getAnalyserNode={player.getAnalyserNode}
              isPlaying={player.isPlaying}
              dspMode={player.dspMode}
              eqGains={player.eqGains}
              eqEnabled={player.eqEnabled}
              height={68}
              barCount={36}
            />
          </div>

          {/* Data Saver Telemetry */}
          <div className="pt-5 border-t border-white/[0.06] space-y-4">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#F5F7F5]">Data Saver Engine</h3>
                <p className="font-mono text-[11px] text-[#9EA89F] mt-0.5">
                  preload=&quot;none&quot; · Cache API 30m · Thumbnail terkompresi
                </p>
              </div>
              <span className="font-mono text-base font-semibold tabular-nums text-[var(--takt-accent)]">
                {formatBytes(totalSession)}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-2xl bg-[#141B16] border border-white/[0.06] p-3">
                <p className="text-[11px] text-[#9EA89F]">API &amp; Lirik</p>
                <p className="font-mono text-sm tabular-nums mt-1 text-[#F5F7F5]">
                  {formatBytes(dataStats.apiBytes)}
                </p>
              </div>
              <div className="rounded-2xl bg-[#141B16] border border-white/[0.06] p-3">
                <p className="text-[11px] text-[#9EA89F]">Cover Art</p>
                <p className="font-mono text-sm tabular-nums mt-1 text-[#F5F7F5]">
                  {formatBytes(dataStats.artworkBytes)}
                </p>
              </div>
              <div className="rounded-2xl bg-[#141B16] border border-white/[0.06] p-3">
                <p className="text-[11px] text-[#9EA89F]">Streaming</p>
                <p className="font-mono text-sm tabular-nums mt-1 text-[#F5F7F5]">
                  {formatBytes(dataStats.streamBytes)}
                </p>
              </div>
              <div className="rounded-2xl bg-[var(--takt-accent-soft)] border border-[var(--takt-accent)]/25 p-3">
                <p className="text-[11px] text-[var(--takt-accent)]">Dihemat Lokal</p>
                <p className="font-mono text-sm tabular-nums text-[var(--takt-accent)] mt-1">
                  {formatBytes(dataStats.savedByLocalBytes)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                role="switch"
                aria-checked={extraDataSaver}
                onClick={onToggleExtraDataSaver}
                className={`min-h-[40px] px-4 rounded-full text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
                  extraDataSaver
                    ? 'bg-[var(--takt-accent)] text-[#0B0F0C] font-semibold'
                    : 'bg-[#141B16] border border-white/[0.08] text-[#F5F7F5] hover:border-white/20'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>
                  Hemat Ekstra (Sampul 0-Byte SVG): {extraDataSaver ? 'ON' : 'OFF'}
                </span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClearApiCache}
                  className="min-h-[38px] px-3.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-white/80 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Cache</span>
                </button>
                <button
                  type="button"
                  onClick={onResetSessionData}
                  className="min-h-[38px] px-3.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-white/80 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {cacheClearedMsg && (
              <p className="font-mono text-[11px] text-[var(--takt-accent)]">{cacheClearedMsg}</p>
            )}

            <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
              <span className="text-xs text-[#9EA89F]">Install PWA ke HP / Desktop</span>
              <PWAInstallButton variant="panel" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
