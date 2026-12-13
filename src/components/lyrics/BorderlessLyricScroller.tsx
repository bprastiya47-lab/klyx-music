import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, Check, Sparkles } from 'lucide-react';
import type { KaraokeLine } from '../../services/lyricsAndChords';
import type { BilingualLyricLine } from '../../services/lyrics/bilingualEngine';
import type { LyricFontScale, LyricTextAlign } from './ProgressiveLyricToolbar';
import { ChordStripInline } from './ChordStripOverlay';

export interface BorderlessLyricScrollerProps {
  lines: KaraokeLine[];
  bilingualLines: BilingualLyricLine[];
  activeLineIdx: number;
  effectiveTimeSec: number;
  fontScale: LyricFontScale;
  textAlign: LyricTextAlign;
  showChords: boolean;
  transposeSemitones: number;
  capoFret: number;
  showTranslation: boolean;
  showPronunciation: boolean;
  studyMode: boolean;
  languageLearnMode: boolean;
  selectingForCard: boolean;
  selectedCardLineIndices: Set<number>;
  bpmAutoScroll?: boolean;
  bpmScrollPxPerSec?: number;
  isPlaying?: boolean;
  onSeekToLine: (timeSec: number) => void;
  onSelectChord: (chordName: string) => void;
  onTapWord?: (word: string, lineText: string) => void;
  onToggleCardLine?: (lineIdx: number) => void;
}

const FONT_SCALE_ACTIVE: Record<LyricFontScale, string> = {
  sm: 'text-xl sm:text-2xl leading-[1.35]',
  md: 'text-2xl sm:text-[30px] leading-[1.3]',
  lg: 'text-[28px] sm:text-[36px] leading-[1.24]',
  xl: 'text-[34px] sm:text-[44px] leading-[1.18]',
};

const FONT_SCALE_INACTIVE: Record<LyricFontScale, string> = {
  sm: 'text-lg sm:text-xl leading-[1.4]',
  md: 'text-xl sm:text-2xl leading-[1.36]',
  lg: 'text-2xl sm:text-[28px] leading-[1.3]',
  xl: 'text-[28px] sm:text-[34px] leading-[1.25]',
};

/**
 * Borderless Editorial Lyric Scroller:
 * - Zero rigid boxes around lyric lines.
 * - Crisp, luminous active line with word-level karaoke highlight when Enhanced LRC/TTML word spans exist.
 * - Distance-stepped opacity & gentle depth blur on surrounding lines for magazine-grade legibility.
 * - Automatic active-line centering that gracefully yields when the user scrolls manually,
 *   revealing a floating "Kembali ke Baris Aktif" return pill.
 */
export const BorderlessLyricScroller: React.FC<BorderlessLyricScrollerProps> = ({
  lines,
  bilingualLines,
  activeLineIdx,
  effectiveTimeSec,
  fontScale,
  textAlign,
  showChords,
  transposeSemitones,
  capoFret,
  showTranslation,
  showPronunciation,
  studyMode,
  languageLearnMode,
  selectingForCard,
  selectedCardLineIndices,
  bpmAutoScroll = false,
  bpmScrollPxPerSec = 26,
  isPlaying = false,
  onSeekToLine,
  onSelectChord,
  onTapWord,
  onToggleCardLine,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [userScrolling, setUserScrolling] = useState(false);
  const resumeTimerRef = useRef<number | null>(null);

  const triggerManualScrollMode = () => {
    setUserScrolling(true);
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
    }
    resumeTimerRef.current = window.setTimeout(() => {
      setUserScrolling(false);
    }, 6500);
  };

  useEffect(() => {
    return () => {
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
      }
    };
  }, []);

  // Auto-center active line smoothly unless user is manually browsing
  useEffect(() => {
    if (userScrolling || bpmAutoScroll) return;
    const el = lineRefs.current[activeLineIdx];
    if (!el || typeof el.scrollIntoView !== 'function') return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [activeLineIdx, userScrolling, bpmAutoScroll]);

  // Optional BPM-paced teleprompter auto-scroll for guitarists/ukulele players
  useEffect(() => {
    if (!bpmAutoScroll || !isPlaying || userScrolling) return;
    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      const box = containerRef.current;
      if (box) {
        box.scrollTop += bpmScrollPxPerSec * dt;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [bpmAutoScroll, isPlaying, userScrolling, bpmScrollPxPerSec]);

  const handleReturnToActive = () => {
    setUserScrolling(false);
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    const el = lineRefs.current[activeLineIdx];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const alignClass = textAlign === 'center' ? 'text-center items-center' : 'text-left items-start';

  return (
    <div className="relative z-10 flex-1 min-h-0 flex flex-col">
      <div
        ref={containerRef}
        onWheel={triggerManualScrollMode}
        onTouchMove={triggerManualScrollMode}
        className="flex-1 overflow-y-auto no-scrollbar px-6 sm:px-10 md:px-14 py-[18vh] space-y-6 sm:space-y-7 scroll-smooth"
        style={{
          maskImage:
            'linear-gradient(180deg, transparent 0%, black 11%, black 88%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(180deg, transparent 0%, black 11%, black 88%, transparent 100%)',
        }}
      >
        <div className="max-w-3xl mx-auto w-full space-y-6 sm:space-y-7">
          {lines.map((line, idx) => {
            const isActive = idx === activeLineIdx;
            const distance = Math.abs(idx - activeLineIdx);
            const bilingual = bilingualLines[idx];
            const isSelectedForCard = selectedCardLineIndices.has(idx);

            // Distance-stepped visual depth (active crisp, surrounding gentle opacity + subtle depth blur)
            let depthClass = 'opacity-100';
            if (!isActive && !selectingForCard && !userScrolling) {
              if (distance === 1) depthClass = 'opacity-58 hover:opacity-85';
              else if (distance === 2) depthClass = 'opacity-36 blur-[0.45px] hover:opacity-75 hover:blur-0';
              else depthClass = 'opacity-22 blur-[0.95px] hover:opacity-70 hover:blur-0';
            } else if (!isActive) {
              depthClass = 'opacity-60 hover:opacity-90';
            }

            const hasWordTimings = Array.isArray(line.words) && line.words.length > 0;
            const translationText = bilingual?.translation || null;
            const pronunciationText = bilingual?.pronunciation || bilingual?.romanized || null;

            return (
              <div
                key={`${line.startSec}-${idx}`}
                ref={(node) => {
                  lineRefs.current[idx] = node;
                }}
                onClick={() => {
                  if (selectingForCard && onToggleCardLine) {
                    onToggleCardLine(idx);
                    return;
                  }
                  onSeekToLine(line.startSec);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (selectingForCard && onToggleCardLine) {
                      onToggleCardLine(idx);
                    } else {
                      onSeekToLine(line.startSec);
                    }
                  }
                }}
                className={`group flex flex-col ${alignClass} transition-all duration-300 ease-out cursor-pointer select-none rounded-2xl ${
                  isSelectedForCard
                    ? 'bg-[#C4F135]/12 px-4 py-3 -mx-4 ring-1 ring-[#C4F135]/45'
                    : 'py-0.5'
                } ${depthClass}`}
              >
                {selectingForCard && (
                  <span
                    className={`mb-1.5 inline-flex items-center gap-1 text-[10.5px] font-mono uppercase tracking-wider ${
                      isSelectedForCard ? 'text-[#C4F135]' : 'text-white/45'
                    }`}
                  >
                    <Check className="w-3 h-3" />
                    <span>{isSelectedForCard ? 'Dipilih untuk Kartu Lirik' : 'Ketuk untuk pilih'}</span>
                  </span>
                )}

                {showChords && line.chords && line.chords.length > 0 && (
                  <ChordStripInline
                    chords={line.chords}
                    transposeSemitones={transposeSemitones}
                    capoFret={capoFret}
                    isActiveLine={isActive}
                    onSelectChord={onSelectChord}
                  />
                )}

                {/* Side-by-side Study Mode vs Single-Column Editorial Flow */}
                <div
                  className={
                    studyMode && showTranslation && translationText
                      ? 'w-full grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-6 items-baseline'
                      : 'w-full'
                  }
                >
                  <div>
                    <p
                      className={`font-display font-bold tracking-tight transition-all duration-300 ${
                        isActive
                          ? `${FONT_SCALE_ACTIVE[fontScale]} text-white drop-shadow-[0_4px_24px_rgba(255,255,255,0.16)]`
                          : `${FONT_SCALE_INACTIVE[fontScale]} text-white/85`
                      }`}
                    >
                      {hasWordTimings && isActive ? (
                        line.words!.map((w, wIdx) => {
                          const wordEnd = w.endSec > w.startSec ? w.endSec : w.startSec + 0.45;
                          const sung = effectiveTimeSec >= wordEnd;
                          const singing =
                            effectiveTimeSec >= w.startSec && effectiveTimeSec < wordEnd;
                          return (
                            <span
                              key={`${w.startSec}-${wIdx}`}
                              onClick={
                                languageLearnMode && onTapWord
                                  ? (e) => {
                                      e.stopPropagation();
                                      onTapWord(w.word, line.text);
                                    }
                                  : undefined
                              }
                              className={`inline-block mr-[0.26em] transition-all duration-150 ${
                                singing
                                  ? 'text-[#C4F135] scale-[1.03] drop-shadow-[0_0_16px_rgba(196,241,53,0.45)]'
                                  : sung
                                    ? 'text-white'
                                    : 'text-white/48'
                              } ${languageLearnMode ? 'underline decoration-dotted decoration-white/30 underline-offset-4' : ''}`}
                            >
                              {w.word}
                            </span>
                          );
                        })
                      ) : languageLearnMode && onTapWord ? (
                        line.text.split(/(\s+)/).map((token, tIdx) =>
                          /^\s+$/.test(token) ? (
                            <span key={tIdx}>{token}</span>
                          ) : (
                            <span
                              key={tIdx}
                              onClick={(e) => {
                                e.stopPropagation();
                                onTapWord(token, line.text);
                              }}
                              className="hover:text-[#C4F135] underline decoration-dotted decoration-white/25 underline-offset-4 transition-colors"
                            >
                              {token}
                            </span>
                          )
                        )
                      ) : (
                        line.text
                      )}
                    </p>

                    {showPronunciation && pronunciationText && (
                      <p
                        className={`mt-1.5 font-mono text-[12.5px] sm:text-[13.5px] tracking-wide ${
                          isActive ? 'text-[#C4F135]/90' : 'text-white/50'
                        }`}
                      >
                        {pronunciationText}
                      </p>
                    )}

                    {!studyMode && showTranslation && translationText && (
                      <p
                        className={`mt-1.5 text-sm sm:text-base font-medium leading-relaxed ${
                          isActive ? 'text-white/80' : 'text-white/45'
                        }`}
                      >
                        {translationText}
                      </p>
                    )}
                  </div>

                  {studyMode && showTranslation && translationText && (
                    <p
                      className={`text-sm sm:text-base font-medium leading-relaxed md:border-l md:border-white/10 md:pl-5 ${
                        isActive ? 'text-white/85' : 'text-white/45'
                      }`}
                    >
                      {translationText}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Floating "Kembali ke Baris Aktif" pill when user scrolls manually */}
      {userScrolling && lines.length > 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center">
          <button
            type="button"
            onClick={handleReturnToActive}
            className="pointer-events-auto h-9 px-4 rounded-full bg-[#111513]/92 hover:bg-[#19201C] border border-[#C4F135]/45 text-[#C4F135] text-xs font-semibold inline-flex items-center gap-1.5 shadow-[0_10px_30px_rgba(0,0,0,0.65)] backdrop-blur-xl transition-transform active:scale-95 cursor-pointer"
          >
            <ArrowDown className="w-3.5 h-3.5" />
            <span>Kembali ke Baris Aktif</span>
          </button>
        </div>
      )}

      {/* Subtle word-tap hint when language learning mode is toggled on */}
      {languageLearnMode && !userScrolling && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center">
          <span className="px-3 py-1 rounded-full bg-black/55 backdrop-blur-md text-[11px] text-white/70 inline-flex items-center gap-1.5">
            <Sparkles className="w-3 h-3 text-[#C4F135]" />
            <span>Ketuk kata pada lirik untuk arti &amp; kartu kosakata</span>
          </span>
        </div>
      )}
    </div>
  );
};
