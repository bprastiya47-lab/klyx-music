import React, { useMemo, useRef, useState } from 'react';
import { Compass, Flame, Moon, Play, Sparkles, Timer, X, Zap } from 'lucide-react';
import { BUILTIN_STUDIO_TRACKS } from '../audio/builtinCatalog';
import type { Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
import { analyzeTrackPsychology } from '../utils/musicPsychology';

interface MoodCompassModalProps {
  open: boolean;
  catalog: Track[];
  onClose: () => void;
  onPlayQueue: (tracks: Track[], flowLabel?: string) => void;
}

export type FlowSessionType = 'focus-25' | 'workout-45' | 'sleep-30';

/**
 * Pure helper: orders tracks into a warm-up -> peak -> cool-down energy arc for Flow Sessions.
 */
export function buildFlowSessionQueue(
  tracks: readonly Track[],
  sessionType: FlowSessionType
): Track[] {
  const scored = tracks.map((t) => ({
    track: t,
    p: analyzeTrackPsychology(t),
  }));

  if (sessionType === 'sleep-30') {
    // Gradually descend arousal from calm to deepest ambient
    return scored
      .sort((a, b) => b.p.arousal - a.p.arousal)
      .slice(-10)
      .reverse()
      .map((s) => s.track);
  }

  if (sessionType === 'workout-45') {
    // Warm-up (mid arousal) -> Peak (highest arousal) -> Cool-down (calm)
    const byEnergy = [...scored].sort((a, b) => a.p.arousal - b.p.arousal);
    if (byEnergy.length <= 3) return byEnergy.map((s) => s.track);
    const warmup = byEnergy.slice(1, 3);
    const peak = byEnergy.slice(-Math.min(5, Math.max(2, byEnergy.length - 3))).reverse();
    const cooldown = byEnergy.slice(0, 2);
    const seen = new Set<string>();
    return [...warmup, ...peak, ...cooldown]
      .map((s) => s.track)
      .filter((t) => {
        if (seen.has(t.id)) return false;
        seen.add(t.id);
        return true;
      });
  }

  // focus-25: steady medium-calm arousal, neutral-positive valence
  return scored
    .sort((a, b) => {
      const distA = Math.abs(a.p.arousal - 0.1) + Math.abs(a.p.valence - 0.2);
      const distB = Math.abs(b.p.arousal - 0.1) + Math.abs(b.p.valence - 0.2);
      return distA - distB;
    })
    .slice(0, 10)
    .map((s) => s.track);
}

/**
 * TAKT v5.0 Signature — Interactive 2D Mood Compass & Flow Session Architect.
 * X-axis: Tenang (-1) <-> Energik (+1)
 * Y-axis: Melankolis (-1) <-> Bahagia (+1)
 */
export const MoodCompassModal: React.FC<MoodCompassModalProps> = ({
  open,
  catalog,
  onClose,
  onPlayQueue,
}) => {
  const [arousal, setArousal] = useState(0.2); // X: -1..1
  const [valence, setValence] = useState(0.35); // Y: -1..1
  const padRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const pool = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of [...catalog, ...BUILTIN_STUDIO_TRACKS]) {
      if (!map.has(t.id)) map.set(t.id, t);
    }
    return [...map.values()];
  }, [catalog]);

  const matchedTracks = useMemo(() => {
    return pool
      .map((t) => {
        const p = analyzeTrackPsychology(t);
        const dist = Math.hypot(p.arousal - arousal, p.valence - valence);
        return { track: t, dist, bpm: p.estimatedBpm };
      })
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 8);
  }, [arousal, pool, valence]);

  if (!open) return null;

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    setArousal(Number((nx * 2 - 1).toFixed(2)));
    setValence(Number((1 - ny * 2).toFixed(2)));
  };

  const quadrantText =
    arousal >= 0 && valence >= 0
      ? 'Cerah & Berenergi'
      : arousal < 0 && valence >= 0
        ? 'Hangat & Tenang'
        : arousal < 0 && valence < 0
          ? 'Reflektif & Syahdu'
          : 'Intens & Dramatis';

  const handleStartFlow = (type: FlowSessionType, label: string) => {
    triggerHaptic(10);
    const q = buildFlowSessionQueue(pool, type);
    if (q.length > 0) {
      onPlayQueue(q, label);
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ReFourX Mood Compass"
      onClick={onClose}
      className="fixed inset-0 z-[92] bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 lg:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-none max-h-[94vh] overflow-y-auto rounded-3xl bg-[#0F1410] border border-white/[0.08] p-5 sm:p-6 lg:p-8 space-y-5 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#121713] border border-[#C4F135]/35 flex items-center justify-center text-[#C4F135]">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#F4F7F4]">ReFourX Mood Compass</h2>
              <p className="text-xs text-[#8E9690]">
                Geser titik perasaanmu untuk meracik antrean lagu secara instan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Mood Compass"
            className="w-9 h-9 rounded-full bg-[#121713] border border-white/[0.08] hover:bg-[#171D19] flex items-center justify-center text-[#F4F7F4] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
          {/* Interactive 2D Concentric Radar Pad (Dark Editorial Industrial — zero purple/blue slop) */}
          <div className="space-y-3">
            <div
              ref={padRef}
              onPointerDown={(e) => {
                draggingRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                updateFromPointer(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (draggingRef.current) updateFromPointer(e.clientX, e.clientY);
              }}
              onPointerUp={() => {
                draggingRef.current = false;
              }}
              className="relative aspect-square w-full rounded-2xl bg-[#0B0F0C] border border-white/[0.08] overflow-hidden touch-none cursor-crosshair select-none"
            >
              {/* Concentric Radar Rings */}
              <div className="pointer-events-none absolute inset-[14%] rounded-full border border-white/[0.06]" />
              <div className="pointer-events-none absolute inset-[30%] rounded-full border border-white/[0.08]" />
              <div className="pointer-events-none absolute inset-[44%] rounded-full border border-[#C4F135]/20" />
              {/* Crosshair Axes */}
              <div className="absolute inset-y-0 left-1/2 w-px bg-white/[0.08]" />
              <div className="absolute inset-x-0 top-1/2 h-px bg-white/[0.08]" />

              {/* Axis Labels */}
              <span className="absolute top-3 left-1/2 -translate-x-1/2 font-mono text-[10.5px] uppercase tracking-wider font-bold text-[#F4F7F4]">
                Bahagia
              </span>
              <span className="absolute bottom-3 left-1/2 -translate-x-1/2 font-mono text-[10.5px] uppercase tracking-wider font-bold text-[#8E9690]">
                Melankolis
              </span>
              <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono text-[10.5px] uppercase tracking-wider font-bold text-[#8E9690]">
                Tenang
              </span>
              <span className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[10.5px] uppercase tracking-wider font-bold text-[#C4F135]">
                Energik
              </span>

              {/* Draggable Precision Puck */}
              <div
                style={{
                  left: `${((arousal + 1) / 2) * 100}%`,
                  top: `${((1 - valence) / 2) * 100}%`,
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#C4F135] border-4 border-[#0B0F0C] ring-2 ring-[#C4F135]/50 transition-transform"
              />
            </div>

            <div className="flex items-center justify-between px-1 text-xs">
              <span className="font-bold text-[#C4F135]">{quadrantText}</span>
              <span className="font-mono tabular-nums text-[#8E9690]">
                Energi {Math.round(((arousal + 1) / 2) * 100)}% · Cerah {Math.round(((valence + 1) / 2) * 100)}%
              </span>
            </div>
          </div>

          {/* Instant Curated Queue + Flow Sessions */}
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-[#F4F7F4] inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#C4F135]" />
                  <span>Racikan Cocok ({matchedTracks.length} lagu)</span>
                </p>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    onPlayQueue(
                      matchedTracks.map((m) => m.track),
                      `Mood Compass: ${quadrantText}`
                    );
                    onClose();
                  }}
                  className="h-8 px-3.5 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Putar Semua</span>
                </button>
              </div>

              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {matchedTracks.map(({ track, bpm }) => (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => {
                      onPlayQueue([track, ...matchedTracks.map((m) => m.track).filter((x) => x.id !== track.id)]);
                      onClose();
                    }}
                    className="w-full rounded-xl bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#F4F7F4] truncate">{track.title}</p>
                      <p className="text-[11px] text-[#8E9690] truncate">{track.artist}</p>
                    </div>
                    <span className="font-mono tabular-nums text-[10px] text-[#C4F135] shrink-0">
                      {bpm} BPM
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Flow Sessions (Warm-up -> Peak -> Cool-down) */}
            <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-3.5 space-y-2.5">
              <p className="text-xs font-bold text-[#F4F7F4] inline-flex items-center gap-1.5">
                <Timer className="w-3.5 h-3.5 text-[#C4F135]" />
                <span>Mulai Flow Session (Kurva Energi Otomatis)</span>
              </p>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleStartFlow('focus-25', 'Flow Fokus 25 Menit')}
                  className="rounded-xl bg-[#0B0F0C] hover:bg-[#C4F135] hover:text-[#0B0F0C] border border-white/[0.08] p-2.5 text-center space-y-1 text-[#F4F7F4] transition-colors cursor-pointer group"
                >
                  <Zap className="w-4 h-4 mx-auto text-[#C4F135] group-hover:text-[#0B0F0C]" />
                  <p className="text-[11px] font-bold">25 mnt Fokus</p>
                </button>
                <button
                  type="button"
                  onClick={() => handleStartFlow('workout-45', 'Flow Olahraga 45 Menit')}
                  className="rounded-xl bg-[#0B0F0C] hover:bg-[#C4F135] hover:text-[#0B0F0C] border border-white/[0.08] p-2.5 text-center space-y-1 text-[#F4F7F4] transition-colors cursor-pointer group"
                >
                  <Flame className="w-4 h-4 mx-auto text-[#C4F135] group-hover:text-[#0B0F0C]" />
                  <p className="text-[11px] font-bold">45 mnt Olahraga</p>
                </button>
                <button
                  type="button"
                  onClick={() => handleStartFlow('sleep-30', 'Flow Tidur 30 Menit')}
                  className="rounded-xl bg-[#0B0F0C] hover:bg-[#C4F135] hover:text-[#0B0F0C] border border-white/[0.08] p-2.5 text-center space-y-1 text-[#F4F7F4] transition-colors cursor-pointer group"
                >
                  <Moon className="w-4 h-4 mx-auto text-[#C4F135] group-hover:text-[#0B0F0C]" />
                  <p className="text-[11px] font-bold">30 mnt Tidur</p>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
