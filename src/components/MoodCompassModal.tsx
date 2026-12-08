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
      className="fixed inset-0 z-[92] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-3xl bg-[#090909] border border-white/[0.10] p-5 sm:p-6 space-y-5 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Compass className="w-5 h-5 text-[#FFFFFF]" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#FFFFFF]">ReFourX Mood Compass</h2>
              <p className="text-xs text-white/55">
                Geser titik perasaanmu untuk meracik antrean lagu secara instan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Mood Compass"
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-white/75 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
          {/* Interactive 2D Compass Pad */}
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
              style={{
                background:
                  'radial-gradient(circle at 75% 25%, rgba(255, 255, 255,0.22), transparent 52%), radial-gradient(circle at 25% 75%, rgba(90,120,210,0.20), transparent 55%), #121814',
              }}
              className="relative aspect-square w-full rounded-3xl border border-white/[0.12] overflow-hidden touch-none cursor-crosshair select-none"
            >
              {/* Crosshair Axes */}
              <div className="absolute inset-y-0 left-1/2 w-px bg-white/10" />
              <div className="absolute inset-x-0 top-1/2 h-px bg-white/10" />

              {/* Axis Labels */}
              <span className="absolute top-3 left-1/2 -translate-x-1/2 text-[11px] font-bold text-[#FFFFFF]">
                Bahagia
              </span>
              <span className="absolute bottom-3 left-1/2 -translate-x-1/2 text-[11px] font-bold text-white/60">
                Melankolis
              </span>
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-white/60">
                Tenang
              </span>
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-[#FFFFFF]">
                Energik
              </span>

              {/* Draggable Puck */}
              <div
                style={{
                  left: `${((arousal + 1) / 2) * 100}%`,
                  top: `${((1 - valence) / 2) * 100}%`,
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[#FFFFFF] border-4 border-[#090909] shadow-[0_0_24px_rgba(255, 255, 255,0.65)] transition-transform"
              />
            </div>

            <div className="flex items-center justify-between px-1 text-xs">
              <span className="font-bold text-[#FFFFFF]">{quadrantText}</span>
              <span className="font-mono text-white/50">
                Energi {Math.round(((arousal + 1) / 2) * 100)}% · Cerah {Math.round(((valence + 1) / 2) * 100)}%
              </span>
            </div>
          </div>

          {/* Instant Curated Queue + Flow Sessions */}
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-[#FFFFFF] inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#FFFFFF]" />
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
                  className="h-8 px-3.5 rounded-full bg-[#FFFFFF] text-[#090909] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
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
                    className="w-full rounded-xl bg-[#141414] hover:bg-[#1D1D1D] border border-white/[0.06] px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#FFFFFF] truncate">{track.title}</p>
                      <p className="text-[11px] text-white/55 truncate">{track.artist}</p>
                    </div>
                    <span className="font-mono text-[10px] text-[#FFFFFF] shrink-0">
                      {bpm} BPM
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Flow Sessions (Warm-up -> Peak -> Cool-down) */}
            <div className="rounded-2xl bg-[#141414] border border-white/[0.08] p-3.5 space-y-2.5">
              <p className="text-xs font-bold text-[#FFFFFF] inline-flex items-center gap-1.5">
                <Timer className="w-3.5 h-3.5 text-[#FFFFFF]" />
                <span>Mulai Flow Session (Kurva Energi Otomatis)</span>
              </p>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleStartFlow('focus-25', 'Flow Fokus 25 Menit')}
                  className="rounded-xl bg-[#090909] hover:bg-[#FFFFFF] hover:text-[#090909] border border-white/[0.08] p-2.5 text-center space-y-1 text-[#FFFFFF] transition-colors cursor-pointer"
                >
                  <Zap className="w-4 h-4 mx-auto text-[#FFFFFF]" />
                  <p className="text-[11px] font-bold">25 mnt Fokus</p>
                </button>
                <button
                  type="button"
                  onClick={() => handleStartFlow('workout-45', 'Flow Olahraga 45 Menit')}
                  className="rounded-xl bg-[#090909] hover:bg-[#FFFFFF] hover:text-[#090909] border border-white/[0.08] p-2.5 text-center space-y-1 text-[#FFFFFF] transition-colors cursor-pointer"
                >
                  <Flame className="w-4 h-4 mx-auto text-[#FFFFFF]" />
                  <p className="text-[11px] font-bold">45 mnt Olahraga</p>
                </button>
                <button
                  type="button"
                  onClick={() => handleStartFlow('sleep-30', 'Flow Tidur 30 Menit')}
                  className="rounded-xl bg-[#090909] hover:bg-[#FFFFFF] hover:text-[#090909] border border-white/[0.08] p-2.5 text-center space-y-1 text-[#FFFFFF] transition-colors cursor-pointer"
                >
                  <Moon className="w-4 h-4 mx-auto text-[#FFFFFF]" />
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
