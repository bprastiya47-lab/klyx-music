import React, { useMemo } from 'react';
import { Magnet, Volume2 } from 'lucide-react';
import { snapClipStartToNearestLyricLine } from '../../services/studio/aestheticUserVideoEngine';
import { triggerHaptic } from '../../utils/appPreferences';
import { formatDuration } from '../../utils/dataTracker';

export interface StudioAudioTrimmerBarProps {
  songDurationSec: number;
  clipStartSec: number;
  clipDurationSec: number;
  fadeInSec: number;
  fadeOutSec: number;
  lyricTimestampsSec?: readonly number[];
  durationOptions?: readonly number[];
  onChangeStartSec: (nextStartSec: number) => void;
  onChangeDurationSec?: (nextDurationSec: number) => void;
  onChangeFadeInSec: (nextSec: number) => void;
  onChangeFadeOutSec: (nextSec: number) => void;
  compact?: boolean;
}

const DEFAULT_SEGMENTS = [
  { id: 'intro', label: 'Intro', ratio: 0.05 },
  { id: 'verse', label: 'Verse', ratio: 0.22 },
  { id: 'chorus', label: 'Reff', ratio: 0.38 },
  { id: 'outro', label: 'Outro', ratio: 0.72 },
] as const;

/**
 * Shared audio trimmer bar for ReFourX Studio and SongClipStoryComposerModal.
 * Includes "Snap ke Awal Baris Lirik" and smooth audio fade-in/out (0.5–2.0s).
 */
export const StudioAudioTrimmerBar: React.FC<StudioAudioTrimmerBarProps> = ({
  songDurationSec,
  clipStartSec,
  clipDurationSec,
  fadeInSec,
  fadeOutSec,
  lyricTimestampsSec = [],
  durationOptions,
  onChangeStartSec,
  onChangeDurationSec,
  onChangeFadeInSec,
  onChangeFadeOutSec,
  compact = false,
}) => {
  const safeDuration = Math.max(10, songDurationSec);
  const maxStart = Math.max(0, safeDuration - clipDurationSec);
  const safeStart = Math.max(0, Math.min(maxStart, clipStartSec));
  const safeEnd = Math.min(safeDuration, safeStart + clipDurationSec);

  const hasSyncedLyrics = lyricTimestampsSec.length > 0;

  const nearestLyricSec = useMemo(() => {
    if (!hasSyncedLyrics) return null;
    return snapClipStartToNearestLyricLine(
      safeStart,
      lyricTimestampsSec.map((time) => ({ time, text: '' }))
    );
  }, [hasSyncedLyrics, lyricTimestampsSec, safeStart]);

  const handleSnapToLyric = () => {
    if (nearestLyricSec === null) return;
    triggerHaptic(6);
    onChangeStartSec(Math.max(0, Math.min(maxStart, Math.round(nearestLyricSec * 10) / 10)));
  };

  return (
    <div
      className={`rounded-xl bg-[#121713] border border-white/[0.08] ${
        compact ? 'p-2.5 space-y-2' : 'p-3 space-y-2.5'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-white/85 font-mono tabular-nums">
          {formatDuration(safeStart)} – {formatDuration(safeEnd)} ({Math.round(clipDurationSec)}d)
        </span>
        <div className="flex items-center gap-1.5">
          {hasSyncedLyrics && (
            <button
              type="button"
              onClick={handleSnapToLyric}
              className="h-7 px-2.5 rounded-lg bg-[#C4F135]/15 hover:bg-[#C4F135]/25 border border-[#C4F135]/40 text-[#C4F135] text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              title="Paskan awal klip ke awal baris lirik terdekat"
            >
              <Magnet className="w-3 h-3" />
              <span>Snap ke Awal Baris Lirik</span>
            </button>
          )}
          {durationOptions && onChangeDurationSec && (
            <div className="flex items-center gap-1">
              {durationOptions.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    triggerHaptic(4);
                    onChangeDurationSec(d);
                  }}
                  className={`h-7 px-2 rounded-lg text-[10.5px] font-bold cursor-pointer ${
                    clipDurationSec === d
                      ? 'bg-[#C4F135] text-[#090C0A]'
                      : 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14]'
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick song section jump buttons */}
      <div className="flex flex-wrap items-center gap-1.5">
        {DEFAULT_SEGMENTS.map((seg) => (
          <button
            key={seg.id}
            type="button"
            onClick={() => {
              triggerHaptic(4);
              onChangeStartSec(Math.min(maxStart, Math.round(safeDuration * seg.ratio)));
            }}
            className="h-6 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-[10.5px] font-medium text-white/80 cursor-pointer"
          >
            {seg.label}
          </button>
        ))}
      </div>

      {/* Start scrubber */}
      <input
        type="range"
        min={0}
        max={Math.max(1, Math.round(maxStart))}
        step={0.5}
        value={safeStart}
        onChange={(e) => onChangeStartSec(Number(e.target.value))}
        aria-label="Geser awal potongan lagu"
        className="w-full accent-[#C4F135] cursor-pointer"
      />

      {/* Audio Fade-In / Fade-Out (0.5 - 2.0s) */}
      <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-white/[0.07]">
        <label className="space-y-1 block">
          <div className="flex items-center justify-between text-[10px] text-white/60">
            <span className="inline-flex items-center gap-1">
              <Volume2 className="w-3 h-3 text-[#C4F135]" />
              Fade-in
            </span>
            <span className="font-mono text-white/85">{fadeInSec.toFixed(1)}s</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.1}
            value={fadeInSec}
            onChange={(e) => onChangeFadeInSec(Number(e.target.value))}
            aria-label="Durasi fade-in audio"
            className="w-full accent-[#C4F135] cursor-pointer"
          />
        </label>
        <label className="space-y-1 block">
          <div className="flex items-center justify-between text-[10px] text-white/60">
            <span>Fade-out</span>
            <span className="font-mono text-white/85">{fadeOutSec.toFixed(1)}s</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.1}
            value={fadeOutSec}
            onChange={(e) => onChangeFadeOutSec(Number(e.target.value))}
            aria-label="Durasi fade-out audio"
            className="w-full accent-[#C4F135] cursor-pointer"
          />
        </label>
      </div>
    </div>
  );
};
