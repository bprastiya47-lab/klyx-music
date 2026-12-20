import React, { useMemo, useState } from 'react';
import { Play, Radio, SlidersHorizontal, Sparkles, Zap } from 'lucide-react';
import type { Track } from '../../types/music';
import { triggerHaptic } from '../../utils/appPreferences';
import {
  buildSpeedDialGrid,
  cleanDisplayTitle,
  HOME_SMART_FILTERS,
  loadTasteExclusions,
  resolveExcludedTasteTrackIds,
} from '../../utils/homeCuration';
import { buildTunedRadioQueue } from '../../features/v9/discovery/smartDiscoveryEngine';
import { loadWrappedEvents } from '../../services/wrappedStore';
import { TrackArtwork } from '../TrackArtwork';

export interface SpeedDialAndRadioTunerProps {
  recentlyPlayed: readonly Track[];
  catalogPool: readonly Track[];
  currentTrack: Track | null;
  isPlaying: boolean;
  extraDataSaver: boolean;
  activeSmartFilter: string;
  onSelectSmartFilter: (filterId: string) => void;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onTogglePlayPause: () => void;
  hideSmartFilterBar?: boolean;
}

export const SpeedDialAndRadioTuner: React.FC<SpeedDialAndRadioTunerProps> = ({
  recentlyPlayed,
  catalogPool,
  currentTrack,
  isPlaying,
  extraDataSaver,
  activeSmartFilter,
  onSelectSmartFilter,
  onPlayTrack,
  onTogglePlayPause,
  hideSmartFilterBar = false,
}) => {
  const [tunerOpen, setTunerOpen] = useState(false);
  const [familiarityRatio, setFamiliarityRatio] = useState(60);
  const [energyLevel, setEnergyLevel] = useState(55);

  const playCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const ev of loadWrappedEvents()) {
      if (ev?.trackId) {
        counts[ev.trackId] = (counts[ev.trackId] || 0) + 1;
      }
    }
    return counts;
  }, [recentlyPlayed.length]);

  const speedDialTracks = useMemo(
    () => buildSpeedDialGrid(recentlyPlayed, catalogPool, playCounts, 9),
    [recentlyPlayed, catalogPool, playCounts]
  );

  const tunedRadioPreview = useMemo(() => {
    const excludedIds = resolveExcludedTasteTrackIds(loadTasteExclusions());
    return buildTunedRadioQueue(
      {
        familiarityRatio,
        energyLevel,
        seedTrack: currentTrack || recentlyPlayed[0] || null,
        limit: 18,
      },
      {
        familiarPool: recentlyPlayed,
        discoveryPool: catalogPool,
        excludedFromTasteIds: excludedIds,
      }
    );
  }, [familiarityRatio, energyLevel, currentTrack, recentlyPlayed, catalogPool]);

  const handleLaunchTunedRadio = () => {
    if (tunedRadioPreview.tracks.length === 0) return;
    triggerHaptic(10);
    onPlayTrack(tunedRadioPreview.tracks[0], tunedRadioPreview.tracks);
  };

  return (
    <div className="space-y-3">
      {/* SMART FILTERS QUICK CHIP BAR (hidden on HomeView to prevent duplicate mood pills) */}
      <div
        role={hideSmartFilterBar ? undefined : 'tablist'}
        aria-label={hideSmartFilterBar ? undefined : 'Smart Filters Beranda'}
        className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
      >
        {!hideSmartFilterBar &&
          HOME_SMART_FILTERS.map((chip) => {
            const active = activeSmartFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  triggerHaptic(6);
                  onSelectSmartFilter(chip.id);
                }}
                className={`h-8 px-3.5 rounded-full text-[11.5px] font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 border ${
                  active
                    ? 'bg-[#C4F135] text-[#0B0F0C] border-transparent font-bold'
                    : 'bg-[#121713] text-[#8E9690] border-white/[0.08] hover:bg-[#171D19] hover:text-[#F4F7F4]'
                }`}
              >
                {chip.label}
              </button>
            );
          })}

        <button
          type="button"
          onClick={() => {
            triggerHaptic(6);
            setTunerOpen((prev) => !prev);
          }}
          aria-expanded={tunerOpen}
          className={`h-8 px-3.5 rounded-full text-[11.5px] font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 border ${
            hideSmartFilterBar ? '' : 'ml-auto'
          } ${
            tunerOpen
              ? 'bg-[#C4F135]/12 text-[#C4F135] border-[#C4F135]/45'
              : 'bg-[#121713] text-[#F4F7F4] border-white/[0.08] hover:border-[#C4F135]/40 hover:bg-[#171D19]'
          }`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[#C4F135]" aria-hidden="true" />
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#C4F135]" />
          <span>Radio Live Tuner</span>
        </button>
      </div>

      {/* HARDWARE RADIO LIVE TUNER PANEL */}
      {tunerOpen && (
        <section
          aria-label="Radio Tuner Cerdas"
          className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#0F1410] border border-white/[0.08] flex items-center justify-center text-[#C4F135]">
                <Radio className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-sm font-bold text-[#F4F7F4]">
                    Radio Live Tuner
                  </h3>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#C4F135]/12 border border-[#C4F135]/35 font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#C4F135]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#C4F135]" aria-hidden="true" />
                    LIVE
                  </span>
                </div>
                <p className="text-[11px] font-mono tabular-nums text-[#8E9690] mt-0.5">
                  {tunedRadioPreview.summaryLabel} · {tunedRadioPreview.tracks.length} trek (
                  {tunedRadioPreview.familiarCount} familiar, {tunedRadioPreview.discoveryCount} baru)
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={tunedRadioPreview.tracks.length === 0}
              onClick={handleLaunchTunedRadio}
              className="h-9 px-4 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Putar Radio</span>
            </button>
          </div>

          {/* Hardware Frequency Scale Dial */}
          <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.08] px-3.5 py-3 space-y-2">
            <div className="relative h-9 flex items-center justify-between px-1 overflow-hidden">
              {Array.from({ length: 37 }).map((_, i) => (
                <span
                  key={i}
                  aria-hidden="true"
                  className={`w-px rounded-full ${
                    i % 6 === 0
                      ? 'h-6 bg-white/30'
                      : i % 2 === 0
                        ? 'h-4 bg-white/15'
                        : 'h-2.5 bg-white/10'
                  }`}
                />
              ))}
              <div
                aria-hidden="true"
                className="absolute inset-y-0.5 w-[2px] rounded-full bg-[#C4F135] transition-[left] duration-150"
                style={{ left: `${Math.max(4, Math.min(96, familiarityRatio))}%` }}
              />
            </div>
            <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-[#636C66]">
              <span>88.0 FM</span>
              <span className="text-[#C4F135] font-semibold">
                {(88 + (familiarityRatio / 100) * 20).toFixed(1)} MHz · ENERGI {energyLevel}%
              </span>
              <span>108.0 FM</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-0.5">
            <label className="space-y-1.5 block">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#8E9690] font-medium inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-[#C4F135]" />
                  Eksplorasi Baru ↔ Familiar
                </span>
                <span className="font-mono tabular-nums text-[#C4F135]">{familiarityRatio}% Familiar</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={familiarityRatio}
                onChange={(e) => setFamiliarityRatio(Number(e.target.value))}
                aria-label="Rasio Lagu Familiar dan Eksplorasi Baru"
                className="w-full takt-range cursor-pointer"
              />
              <div className="flex justify-between text-[10px] font-mono text-[#636C66]">
                <span>100% Baru</span>
                <span>Seimbang</span>
                <span>100% Familiar</span>
              </div>
            </label>

            <label className="space-y-1.5 block">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#8E9690] font-medium inline-flex items-center gap-1">
                  <Zap className="w-3 h-3 text-[#C4F135]" />
                  Tingkat Energi
                </span>
                <span className="font-mono tabular-nums text-[#C4F135]">
                  {energyLevel}% (Avg {tunedRadioPreview.avgEnergy}%)
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={energyLevel}
                onChange={(e) => setEnergyLevel(Number(e.target.value))}
                aria-label="Tingkat Energi Radio"
                className="w-full takt-range cursor-pointer"
              />
              <div className="flex justify-between text-[10px] font-mono text-[#636C66]">
                <span>Tenang</span>
                <span>Sedang</span>
                <span>Energi Tinggi</span>
              </div>
            </label>
          </div>
        </section>
      )}

      {/* SPEED DIAL 3x3 RAIL */}
      {speedDialTracks.length > 0 && (
        <section aria-label="Speed Dial 3x3" className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <div>
              <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#C4F135]">
                SPEED DIAL 3×3
              </p>
              <h2 className="font-display text-sm sm:text-base font-bold text-[#F4F7F4] leading-tight">
                Putar Instan 1 Klik
              </h2>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-[#636C66]">
              {speedDialTracks.length} favorit teratas
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {speedDialTracks.map((track) => {
              const isActive = currentTrack?.id === track.id;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(7);
                    if (isActive) {
                      onTogglePlayPause();
                    } else {
                      onPlayTrack(track, speedDialTracks);
                    }
                  }}
                  className={`group relative rounded-xl overflow-hidden border text-left transition-colors cursor-pointer flex items-center gap-2 p-1.5 sm:p-2 ${
                    isActive
                      ? 'bg-[#C4F135]/10 border-[#C4F135]/50'
                      : 'bg-[#121713] border-white/[0.08] hover:border-white/[0.14] hover:bg-[#171D19]'
                  }`}
                >
                  <div className="relative w-10 h-10 sm:w-11 sm:h-11 rounded-lg overflow-hidden bg-[#0B0F0C] shrink-0">
                    <TrackArtwork
                      track={track}
                      extraDataSaver={extraDataSaver}
                      size="sm"
                      className="w-full h-full"
                    />
                    <div
                      className={`absolute inset-0 flex items-center justify-center bg-black/50 transition-opacity ${
                        isActive && isPlaying ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      <Play className="w-3.5 h-3.5 text-[#C4F135] fill-current" />
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-[11.5px] sm:text-xs font-semibold truncate leading-tight ${
                        isActive ? 'text-[#C4F135]' : 'text-[#F4F7F4]'
                      }`}
                    >
                      {cleanDisplayTitle(track.title)}
                    </p>
                    <p className="text-[10px] sm:text-[11px] text-[#8E9690] truncate mt-0.5">
                      {track.artist}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
