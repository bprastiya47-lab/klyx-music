import React, { useMemo } from 'react';
import { ChevronRight } from 'lucide-react';
import type { KaraokeLine } from '../../services/lyricsAndChords';

interface KaraokeSingleLineStripProps {
  lines: readonly KaraokeLine[];
  activeIndex: number;
  currentTimeSec: number;
  offsetMs?: number;
  instrumental?: boolean;
  onOpenFullLyrics: () => void;
}

/**
 * Single-line interactive synced karaoke lyric strip.
 * - Word-by-word progressive highlight synced to `currentTimeSec` (using word timestamps
 *   when present or smooth proportional interpolation across the active line window).
 * - Smooth vertical cross-fade (`rfx-karaoke-line-enter`, 320ms cubic-bezier) when lines advance.
 * - GPU-composited (`transform`, `opacity`) and respects `prefers-reduced-motion`.
 */
export const KaraokeSingleLineStrip: React.FC<KaraokeSingleLineStripProps> = ({
  lines,
  activeIndex,
  currentTimeSec,
  offsetMs = 0,
  instrumental = false,
  onOpenFullLyrics,
}) => {
  const safeIdx = activeIndex >= 0 && activeIndex < lines.length ? activeIndex : lines.length > 0 ? 0 : -1;
  const activeLine = safeIdx >= 0 ? lines[safeIdx] : null;
  const nextLine = safeIdx >= 0 && safeIdx + 1 < lines.length ? lines[safeIdx + 1] : null;

  const adjustedSec = currentTimeSec + offsetMs / 1000;

  const tokens = useMemo(() => {
    if (!activeLine || !activeLine.text.trim()) return [];
    const rawWords = activeLine.text.trim().split(/\s+/);
    const startSec = activeLine.startSec;
    const endSec =
      activeLine.endSec > startSec
        ? activeLine.endSec
        : nextLine && nextLine.startSec > startSec
          ? Math.min(nextLine.startSec, startSec + 8)
          : startSec + Math.max(2.6, rawWords.length * 0.42);
    const span = Math.max(0.4, endSec - startSec);
    const progress = Math.max(0, Math.min(1, (adjustedSec - startSec) / span));

    const wordList = activeLine.words;
    return rawWords.map((word, idx) => {
      if (wordList && wordList[idx]) {
        const wStart = wordList[idx].startSec;
        const wEnd = wordList[idx].endSec > wStart ? wordList[idx].endSec : wordList[idx + 1]?.startSec ?? endSec;
        const state: 'past' | 'active' | 'future' =
          adjustedSec >= wEnd ? 'past' : adjustedSec >= wStart ? 'active' : 'future';
        return { word, state };
      }
      const wStartPos = idx / rawWords.length;
      const wEndPos = (idx + 1) / rawWords.length;
      const state: 'past' | 'active' | 'future' =
        progress >= wEndPos
          ? 'past'
          : progress >= wStartPos
            ? 'active'
            : 'future';
      return { word, state };
    });
  }, [activeLine, adjustedSec, nextLine]);

  return (
    <button
      type="button"
      data-testid="karaoke-single-line-strip"
      onClick={onOpenFullLyrics}
      aria-label="Buka lirik sinkron layar penuh"
      className="group w-full rounded-2xl bg-white/[0.06] hover:bg-white/[0.10] border border-white/10 hover:border-sky-400/30 backdrop-blur-md px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors overflow-hidden"
    >
      <div className="min-w-0 flex-1 overflow-hidden">
        {tokens.length > 0 ? (
          <p
            key={`karaoke-line-${safeIdx}`}
            className="rfx-karaoke-line-enter text-[13.5px] sm:text-[14px] leading-snug truncate"
          >
            {tokens.map((tok, i) => (
              <span
                key={`${safeIdx}-${i}`}
                style={
                  tok.state === 'active'
                    ? { textShadow: '0 0 14px rgba(56, 189, 248, 0.55)' }
                    : undefined
                }
                className={`inline transition-colors duration-150 ${
                  tok.state === 'active'
                    ? 'text-[#38BDF8] font-semibold'
                    : tok.state === 'past'
                      ? 'text-white font-medium'
                      : 'text-white/45 font-normal'
                }`}
              >
                {tok.word}
                {i < tokens.length - 1 ? ' ' : ''}
              </span>
            ))}
          </p>
        ) : (
          <p className="text-[13px] text-slate-300/65 truncate">
            {instrumental
              ? 'Trek instrumental · Ketuk untuk buka Studio Lirik'
              : 'Ketuk untuk cari / muat lirik sinkron'}
          </p>
        )}
      </div>

      <ChevronRight
        className="w-4 h-4 text-slate-400 group-hover:text-[#38BDF8] group-hover:translate-x-0.5 transition-all shrink-0"
        aria-hidden="true"
      />
    </button>
  );
};
