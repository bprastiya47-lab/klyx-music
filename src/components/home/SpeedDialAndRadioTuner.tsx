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
      {/* SMART FILTERS QUICK CHIP BAR */}
      <div
        role="tablist"
        aria-label="Smart Filters Beranda"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none"
      >
        {HOME_SMART_FILTERS.map((chip) => {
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
              className={`h-8 px-3 rounded-full text-[11.5px] font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 border ${
                active
                  ? 'bg-[#C4F135] text-[#0B0D0C] border-[#C4F135]'
                  : 'bg-[#141716]/90 text-white/75 border-white/[0.08] hover:border-white/25 hover:text-white'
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
          className={`h-8 px-3 rounded-full text-[11.5px] font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 border ml-auto ${
            tunerOpen
              ? 'bg-emerald-500/20 text-[#C4F135] border-[#C4F135]/50'
              : 'bg-[#141716]/90 text-white/80 border-white/[0.1] hover:border-[#C4F135]/40'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Radio Tuner</span>
        </button>
      </div>

      {/* RADIO TUNER COLLAPSIBLE PANEL */}
      {tunerOpen && (
        <section
          aria-label="Radio Tuner Cerdas"
          className="rounded-2xl bg-[#111513]/95 border border-[#C4F135]/25 p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 text-[#C4F135]" />
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                  Radio Tuner Adaptif
                </h3>
                <p className="text-[11px] text-white/55">
                  {tunedRadioPreview.summaryLabel} · {tunedRadioPreview.tracks.length} trek siap
                  ({tunedRadioPreview.familiarCount} familiar, {tunedRadioPreview.discoveryCount} baru)
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={tunedRadioPreview.tracks.length === 0}
              onClick={handleLaunchTunedRadio}
              className="h-9 px-4 rounded-full bg-[#C4F135] hover:bg-[#d2fa53] text-[#0B0D0C] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Putar Radio Sekarang</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <label className="space-y-1.5 block">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-white/75 font-medium inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-[#C4F135]" />
                  Eksplorasi Baru ↔ Familiar
                </span>
                <span className="font-mono text-[#C4F135]">{familiarityRatio}% Familiar</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={familiarityRatio}
                onChange={(e) => setFamiliarityRatio(Number(e.target.value))}
                aria-label="Rasio Lagu Familiar dan Eksplorasi Baru"
                className="w-full accent-[#C4F135] cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-white/45">
                <span>100% Baru</span>
                <span>Seimbang</span>
                <span>100% Familiar</span>
              </div>
            </label>

            <label className="space-y-1.5 block">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-white/75 font-medium inline-flex items-center gap-1">
                  <Zap className="w-3 h-3 text-emerald-300" />
                  Tingkat Energi
                </span>
                <span className="font-mono text-emerald-300">
                  {energyLevel}% (Rata-rata {tunedRadioPreview.avgEnergy}%)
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
                className="w-full accent-[#34D399] cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-white/45">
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
        <section aria-label="Speed Dial 3x3" className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <div>
              <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#C4F135]">
                SPEED DIAL 3×3
              </p>
              <h2 className="font-display text-sm sm:text-base font-bold text-white leading-tight">
                Putar Instan 1 Klik
              </h2>
            </div>
            <span className="text-[11px] font-mono text-white/45">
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
                  className={`group relative rounded-xl overflow-hidden border text-left transition-all cursor-pointer flex items-center gap-2 p-1.5 sm:p-2 ${
                    isActive
                      ? 'bg-[#C4F135]/15 border-[#C4F135]/55'
                      : 'bg-[#141716]/85 border-white/[0.07] hover:border-white/25 hover:bg-[#1a1f1d]'
                  }`}
                >
                  <div className="relative w-10 h-10 sm:w-11 sm:h-11 rounded-lg overflow-hidden shrink-0">
                    <TrackArtwork
                      track={track}
                      extraDataSaver={extraDataSaver}
                      size="sm"
                      className="w-full h-full"
                    />
                    <div
                      className={`absolute inset-0 flex items-center justify-center bg-black/45 transition-opacity ${
                        isActive && isPlaying ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      <Play className="w-3.5 h-3.5 text-[#C4F135] fill-current" />
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-[11.5px] sm:text-xs font-semibold truncate leading-tight ${
                        isActive ? 'text-[#C4F135]' : 'text-white'
                      }`}
                    >
                      {cleanDisplayTitle(track.title)}
                    </p>
                    <p className="text-[10px] sm:text-[11px] text-white/55 truncate mt-0.5">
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
