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
        className="h-8 px-3 rounded-full bg-[#121713] border border-white/[0.08] hover:border-[#C4F135]/40 hover:bg-[#171D19] text-[11px] font-medium text-[#8E9690] hover:text-[#F4F7F4] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
      >
        <Timer className="w-3.5 h-3.5 text-[#C4F135]" />
        <span>Pomodoro</span>
        <span className="font-mono tabular-nums text-[#C4F135] font-semibold">25:00</span>
      </button>
    );
  }

  return (
    <div
      data-testid="smart-study-pomodoro"
      className="w-full mt-2 rounded-2xl bg-[#121713] border border-white/[0.08] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
    >
      <div className="flex items-center gap-2 min-w-0">
        {status.phase === 'break' ? (
          <Coffee className="w-4 h-4 text-[#C4F135] shrink-0" />
        ) : (
          <Timer className="w-4 h-4 text-[#C4F135] shrink-0" />
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#F4F7F4]">
              {status.active
                ? status.phase === 'focus'
                  ? `Fokus ${status.focusDurationMinutes}m`
                  : 'Istirahat Singkat'
                : 'Pomodoro Fokus'}
            </span>
            <span className="font-mono tabular-nums text-xs font-bold text-[#C4F135]">
              {formatClock(status.remainingSec)}
            </span>
          </div>
          {status.completedSessions > 0 && (
            <p className="text-[10.5px] font-mono tabular-nums text-[#8E9690]">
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
          className={`min-h-[32px] px-2.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1 border transition-colors cursor-pointer ${
            rainEnabled
              ? 'bg-[#C4F135]/12 border-[#C4F135]/40 text-[#C4F135]'
              : 'bg-[#0F1410] border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4]'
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
              className="min-h-[32px] px-3 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>25m</span>
            </button>
            <button
              type="button"
              onClick={() => handleStart(50)}
              className="min-h-[32px] px-3 rounded-full bg-[#0F1410] hover:bg-[#171D19] border border-white/[0.08] text-[#F4F7F4] text-[11px] font-semibold cursor-pointer transition-colors"
            >
              50m
            </button>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="min-h-[32px] px-2.5 rounded-full text-[11px] text-[#8E9690] hover:text-[#F4F7F4] cursor-pointer"
            >
              Tutup
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={handleStop}
            className="min-h-[32px] px-3 rounded-full bg-[#0F1410] hover:bg-red-500/20 border border-white/[0.08] text-[#F4F7F4] hover:text-red-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Square className="w-3 h-3 fill-current" />
            <span>Hentikan</span>
          </button>
        )}
      </div>
    </div>
  );
};
