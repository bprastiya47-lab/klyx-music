import React, { useEffect, useState } from 'react';
import { CloudRain, Coffee, Play, Square, Timer } from 'lucide-react';
import {
  advanceStudyPomodoroTick,
  getStudyModeStatus,
  startSmartStudySession,
  stopSmartStudySession,
  subscribeStudyMode,
  type StudyFocusMinutes,
  type StudyModeStatus,
} from '../../audio/ambienceSynth';
import { triggerHaptic } from '../../utils/appPreferences';

interface SmartStudyPomodoroBarProps {
  /** Optional callback to start a calm lo-fi/study track if playback is idle. */
  onEnsureChillPlayback?: () => void;
}

function formatClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mm = Math.floor(safe / 60);
  const ss = safe % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

/**
 * Smart Study Session (Pomodoro Musik 25/50 menit) integrated directly into the player:
 * Synchronizes deep-focus blocks with rain ambience from `ambienceSynth.ts` and calm music playback.
 */
export const SmartStudyPomodoroBar: React.FC<SmartStudyPomodoroBarProps> = ({
  onEnsureChillPlayback,
}) => {
  const [status, setStatus] = useState<StudyModeStatus>(() => getStudyModeStatus());
  const [expanded, setExpanded] = useState(false);
  const [rainEnabled, setRainEnabled] = useState(true);

  useEffect(() => subscribeStudyMode(setStatus), []);

  useEffect(() => {
    if (!status.active) return;
    const id = window.setInterval(() => {
      advanceStudyPomodoroTick();
    }, 1000);
    return () => window.clearInterval(id);
  }, [status.active]);

  const handleStart = (minutes: StudyFocusMinutes) => {
    triggerHaptic(8);
    startSmartStudySession(minutes, rainEnabled ? 'rain' : 'silent');
    onEnsureChillPlayback?.();
    setExpanded(true);
  };

  const handleStop = () => {
    triggerHaptic(6);
    stopSmartStudySession();
  };

  const handleToggleRain = () => {
    triggerHaptic(5);
    const nextRain = !rainEnabled;
    setRainEnabled(nextRain);
    if (status.active) {
      startSmartStudySession(status.focusDurationMinutes, nextRain ? 'rain' : 'silent');
    }
  };

  if (!expanded && !status.active) {
    return (
      <button
        type="button"
        onClick={() => {
          triggerHaptic(5);
          setExpanded(true);
        }}
        className="h-7 px-2.5 rounded-lg bg-[#141716] border border-white/10 hover:border-white/20 text-[11px] font-medium text-zinc-300 hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
      >
        <Timer className="w-3.5 h-3.5 text-[#C4F135]" />
        <span>Sesi Fokus 25/50m</span>
      </button>
    );
  }

  return (
    <div
      data-testid="smart-study-pomodoro"
      className="w-full mt-2 rounded-2xl bg-[#111513] border border-white/[0.08] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
    >
      <div className="flex items-center gap-2 min-w-0">
        {status.phase === 'break' ? (
          <Coffee className="w-4 h-4 text-[#C4F135] shrink-0" />
        ) : (
          <Timer className="w-4 h-4 text-[#C4F135] shrink-0" />
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-white">
              {status.active
                ? status.phase === 'focus'
                  ? `Fokus ${status.focusDurationMinutes}m`
                  : 'Istirahat Singkat'
                : 'Pomodoro Fokus'}
            </span>
            <span className="rfx-numeric-mono text-xs font-bold text-[#C4F135]">
              {formatClock(status.remainingSec)}
            </span>
          </div>
          {status.completedSessions > 0 && (
            <p className="text-[10.5px] text-white/50">
              {status.completedSessions} sesi fokus selesai
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        <button
          type="button"
          onClick={handleToggleRain}
          aria-pressed={rainEnabled}
          aria-label="Suara hujan latar fokus"
          className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 border transition-colors cursor-pointer ${
            rainEnabled
              ? 'bg-[#C4F135]/15 border-[#C4F135]/40 text-[#C4F135]'
              : 'bg-white/[0.04] border-white/10 text-white/60 hover:text-white'
          }`}
        >
          <CloudRain className="w-3.5 h-3.5" />
          <span>Hujan</span>
        </button>

        {!status.active ? (
          <>
            <button
              type="button"
              onClick={() => handleStart(25)}
              className="min-h-[32px] px-2.5 rounded-lg bg-[#C4F135] text-[#0B0F0C] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>25m</span>
            </button>
            <button
              type="button"
              onClick={() => handleStart(50)}
              className="min-h-[32px] px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white text-[11px] font-semibold cursor-pointer"
            >
              50m
            </button>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="min-h-[32px] px-2 rounded-lg text-[11px] text-white/45 hover:text-white cursor-pointer"
            >
              Tutup
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={handleStop}
            className="min-h-[32px] px-2.5 rounded-lg bg-white/[0.08] hover:bg-red-500/20 text-white hover:text-red-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Square className="w-3 h-3 fill-current" />
            <span>Hentikan</span>
          </button>
        )}
      </div>
    </div>
  );
};
