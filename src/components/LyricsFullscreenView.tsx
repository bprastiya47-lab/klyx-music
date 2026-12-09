import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  BellOff,
  Bookmark,
  BookOpen,
  Check,
  Clock,
  Guitar,
  Languages,
  ListFilter,
  MessageCircle,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Type,
  Volume2,
  X,
} from 'lucide-react';
import type { AudioPlayerController } from '../hooks/useAudioPlayer';
import { BeatMicroAura, LiveMiniWaveform } from './BeatReactiveVisuals';
import { LyricQuoteCardModal } from './LyricQuoteCardModal';
import {
  advanceStudyPomodoroTick,
  getSharedAmbienceSynth,
  getStudyModeStatus,
  POMODORO_FOCUS_SEC,
  subscribeStudyMode,
  updateStudyModeStatus,
  type StudyModeStatus,
} from '../audio/ambienceSynth';
import {
  computeVerseLoopBounds,
  deleteVocabFlashcard,
  loadVocabDeck,
  lookupLyricWordMeaning,
  markVocabReviewed,
  romanizeLyricLine,
  saveVocabFlashcard,
  type VocabFlashcard,
  type WordMeaningLookup,
} from '../services/lyrics/bilingualEngine';
import { saveUserTrackLyrics } from '../services/lyrics/lyricsStore';
import {
  computeBpmAutoScrollPxPerSec,
  getPianoChordDiagram,
  oneClickPasteAutoSyncFromUrl,
  V9_SPEED_TRAINER_PRESETS,
} from '../features/v9/learning/chordAndLanguageTrainer';
import { PianoChordDiagramSvg } from '../features/v9/learning/PianoChordDiagramSvg';
import {
  buildKaraokeLinesFromLyrics,
  computeCapoFret,
  deleteTimedMoment,
  getGuitarChordDiagram,
  getTrackTimedMoments,
  saveTimedMoment,
  translateLyricLine,
  transposeChord,
  type GuitarChordDiagram,
  type TimedMoment,
} from '../services/lyricsAndChords';
import {
  cleanLyricQueryTitle,
  computeEffectiveLyricTimeSec,
  computeSeekTimeForLyricSec,
  findActiveLyricIndex,
  formatOffsetLabel,
  isLikelyRemixTrack,
} from '../services/lyricsEngine';
import {
  deleteSongMemoryPin,
  getSongMemoryPin,
  saveSongMemoryPin,
  type SongMemoryPin,
} from '../player/dspPro';
import { triggerHaptic } from '../utils/appPreferences';
import { formatDuration } from '../utils/dataTracker';

interface LyricsFullscreenViewProps {
  open: boolean;
  player: AudioPlayerController;
  initialTranspose?: number;
  onClose: () => void;
  onCreateLyricCard?: (lines: string[]) => void;
  onShareMomentToDm?: (moment: TimedMoment) => void;
  onMomentsChanged?: () => void;
}

const STRING_LABELS = ['E', 'A', 'D', 'G', 'B', 'e'] as const;

const ChordDiagramSvg: React.FC<{ diagram: GuitarChordDiagram }> = ({ diagram }) => {
  const numFrets = 5;
  const startX = 28;
  const startY = 34;
  const stringGap = 24;
  const fretGap = 24;
  const width = startX * 2 + stringGap * 5;
  const height = startY + fretGap * numFrets + 28;

  const minFret = diagram.baseFret;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-44 h-48 mx-auto select-none"
      role="img"
      aria-label={`Diagram jari gitar chord ${diagram.name}`}
    >
      {/* Nut or base fret indicator */}
      {minFret === 1 ? (
        <rect
          x={startX - 1}
          y={startY - 4}
          width={stringGap * 5 + 2}
          height={5}
          rx={2}
          fill="#FFFFFF"
        />
      ) : (
        <text
          x={10}
          y={startY + fretGap * 0.65}
          fill="#FFFFFF"
          fontSize="11"
          fontFamily="monospace"
          fontWeight="700"
        >
          {minFret}fr
        </text>
      )}

      {/* Horizontal fret wires */}
      {Array.from({ length: numFrets + 1 }).map((_, f) => (
        <line
          key={`fret-${f}`}
          x1={startX}
          y1={startY + f * fretGap}
          x2={startX + stringGap * 5}
          y2={startY + f * fretGap}
          stroke="rgba(237,235,227,0.22)"
          strokeWidth={f === 0 ? 1.8 : 1.1}
        />
      ))}

      {/* Vertical strings */}
      {Array.from({ length: 6 }).map((_, s) => (
        <line
          key={`str-${s}`}
          x1={startX + s * stringGap}
          y1={startY}
          x2={startX + s * stringGap}
          y2={startY + fretGap * numFrets}
          stroke="rgba(237,235,227,0.32)"
          strokeWidth={1.6 - s * 0.14}
        />
      ))}

      {/* Optional Barre Bar */}
      {diagram.barre && (() => {
        const relFret = diagram.barre.fret - minFret + 1;
        if (relFret < 1 || relFret > numFrets) return null;
        const x1 = startX + diagram.barre.fromString * stringGap;
        const x2 = startX + diagram.barre.toString * stringGap;
        const y = startY + (relFret - 0.5) * fretGap;
        return (
          <rect
            x={x1 - 8}
            y={y - 8}
            width={x2 - x1 + 16}
            height={16}
            rx={8}
            fill="#FFFFFF"
            fillOpacity={0.92}
          />
        );
      })()}

      {/* Open/Muted markers & Finger Dots */}
      {diagram.frets.map((fret, sIdx) => {
        const cx = startX + sIdx * stringGap;
        if (fret < 0) {
          return (
            <text
              key={`top-${sIdx}`}
              x={cx}
              y={startY - 12}
              textAnchor="middle"
              fill="rgba(237,235,227,0.5)"
              fontSize="12"
              fontWeight="700"
            >
              ×
            </text>
          );
        }
        if (fret === 0) {
          return (
            <circle
              key={`top-${sIdx}`}
              cx={cx}
              cy={startY - 15}
              r={4.5}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="1.6"
            />
          );
        }
        const relFret = fret - minFret + 1;
        if (relFret < 1 || relFret > numFrets) return null;
        const cy = startY + (relFret - 0.5) * fretGap;
        const finger = diagram.fingers[sIdx];
        return (
          <g key={`dot-${sIdx}`}>
            <circle cx={cx} cy={cy} r={8.5} fill="#FFFFFF" />
            {finger > 0 && (
              <text
                x={cx}
                y={cy + 3.5}
                textAnchor="middle"
                fill="#090909"
                fontSize="10"
                fontWeight="800"
              >
                {finger}
              </text>
            )}
          </g>
        );
      })}

      {/* String tuning labels */}
      {STRING_LABELS.map((lbl, idx) => (
        <text
          key={`lbl-${idx}`}
          x={startX + idx * stringGap}
          y={startY + fretGap * numFrets + 18}
          textAnchor="middle"
          fill="rgba(237,235,227,0.45)"
          fontSize="10"
          fontFamily="monospace"
        >
          {lbl}
        </text>
      ))}
    </svg>
  );
};

export const LyricsFullscreenView: React.FC<LyricsFullscreenViewProps> = ({
  open,
  player,
  initialTranspose = 0,
  onClose,
  onCreateLyricCard,
  onShareMomentToDm,
  onMomentsChanged,
}) => {
  const track = player.currentTrack;

  const [chordMode, setChordMode] = useState(false);
  const [transpose, setTranspose] = useState(initialTranspose);
  const [selectedChord, setSelectedChord] = useState<string | null>(null);
  const [chordInstrument, setChordInstrument] = useState<'guitar' | 'piano'>('guitar');
  const [bpmAutoScroll, setBpmAutoScroll] = useState(false);
  const [sideBySideBilingual, setSideBySideBilingual] = useState(false);
  const [pastedLyricsDraft, setPastedLyricsDraft] = useState('');
  const [autoSyncBusy, setAutoSyncBusy] = useState(false);
  const [locallySyncedLrc, setLocallySyncedLrc] = useState<string | null>(null);
  const lyricsStreamRef = useRef<HTMLDivElement | null>(null);
  const [showTranslation, setShowTranslation] = useState(false);
  const [translationLang, setTranslationLang] = useState<'id' | 'en'>('id');
  const [showRomanization, setShowRomanization] = useState(false);

  // Language Learning Mode (Tap-Word Dictionary + Flashcards + A-B Verse Loop + Pitch-Preserved Tempo)
  const [languageLearnMode, setLanguageLearnMode] = useState(false);
  const [tappedWordInfo, setTappedWordInfo] = useState<
    (WordMeaningLookup & { exampleLine: string }) | null
  >(null);
  const [vocabDeck, setVocabDeck] = useState<VocabFlashcard[]>(() => loadVocabDeck());
  const [vocabDrawerOpen, setVocabDrawerOpen] = useState(false);
  const [abLoop, setAbLoop] = useState<{ startSec: number; endSec: number; lineIndex: number } | null>(null);

  // Study Mode (Pomodoro 25/5 + Ambience Synth + Social Notification Blocker)
  const [studyPanelOpen, setStudyPanelOpen] = useState(false);
  const [studyStatus, setStudyStatus] = useState<StudyModeStatus>(() => getStudyModeStatus());

  // Song Memory Pin (personal note pinned directly to the active track)
  const [memoryPin, setMemoryPin] = useState<SongMemoryPin | null>(null);
  const [memoryPinOpen, setMemoryPinOpen] = useState(false);
  const [memoryPinDraft, setMemoryPinDraft] = useState('');

  useEffect(() => {
    return subscribeStudyMode(setStudyStatus);
  }, []);

  useEffect(() => {
    if (!studyStatus.active) return;
    const timer = window.setInterval(() => {
      advanceStudyPomodoroTick();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [studyStatus.active]);

  // Line selection (1..4 lines) for 1-Tap Kartu Lirik & ReFourX Studio
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [quoteCardLines, setQuoteCardLines] = useState<string[] | null>(null);
  const longPressTimerRef = useRef<number | null>(null);

  // Timed Moments
  const [moments, setMoments] = useState<TimedMoment[]>([]);
  const [momentComposerOpen, setMomentComposerOpen] = useState(false);
  const [momentNote, setMomentNote] = useState('');
  const [momentFeedback, setMomentFeedback] = useState<string | null>(null);

  // Manual scroll pause + "Kembali ke Baris Aktif" + LRCLIB version switcher
  const [userScrolling, setUserScrolling] = useState(false);
  const [versionPickerOpen, setVersionPickerOpen] = useState(false);
  const manualScrollTimerRef = useRef<number | null>(null);

  // High-precision rAF clock synced directly to media element / YouTube iframe getPlaybackTime()
  const [liveTimeSec, setLiveTimeSec] = useState(player.currentTime);
  const [manualQuery, setManualQuery] = useState('');
  const [manualSearchFeedback, setManualSearchFeedback] = useState<string | null>(null);

  const activeLineRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLiveTimeSec(player.getPlaybackTime());
  }, [player, player.currentTime, player.isPlaying]);

  useEffect(() => {
    if (!open || !player.isPlaying) return;
    const interval = window.setInterval(() => {
      const t = player.getPlaybackTime();
      if (Number.isFinite(t)) setLiveTimeSec(t);
    }, 100);
    return () => window.clearInterval(interval);
  }, [open, player, player.isPlaying]);

  // Enforce A-B Verse Loop during playback when active
  useEffect(() => {
    if (!open || !abLoop || !player.isPlaying) return;
    if (liveTimeSec >= abLoop.endSec) {
      player.seekTo(abLoop.startSec);
    }
  }, [abLoop, liveTimeSec, open, player, player.isPlaying]);

  useEffect(() => {
    setTranspose(initialTranspose);
  }, [initialTranspose]);

  useEffect(() => {
    if (!open || !track) return;
    setMoments(getTrackTimedMoments(track.id));
    setSelectedIndices([]);
    setSelectMode(false);
    setSelectedChord(null);
    setUserScrolling(false);
    setVersionPickerOpen(false);
    setManualQuery(cleanLyricQueryTitle(track.title, track.artist));
    setManualSearchFeedback(null);
    setAbLoop(null);
    setTappedWordInfo(null);
    setLocallySyncedLrc(null);
    setPastedLyricsDraft('');
    const existingPin = getSongMemoryPin(track.id);
    setMemoryPin(existingPin);
    setMemoryPinDraft(existingPin?.note || '');
    setMemoryPinOpen(false);
  }, [open, track]);

  useEffect(() => {
    return () => {
      if (manualScrollTimerRef.current) window.clearTimeout(manualScrollTimerRef.current);
    };
  }, []);

  const karaokeLines = useMemo(() => {
    if (!track) return [];
    const effectiveLyrics = locallySyncedLrc
      ? {
          ...(player.lyrics || { plain: null, instrumental: false, source: 'user-paste' }),
          rawLrc: locallySyncedLrc,
          synced: locallySyncedLrc
            .split(/\r?\n/)
            .map((ln) => {
              const m = ln.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
              return m ? { time: Number(m[1]) * 60 + Number(m[2]), text: m[3] } : null;
            })
            .filter((x): x is { time: number; text: string } => Boolean(x && x.text)),
        }
      : player.lyrics;
    return buildKaraokeLinesFromLyrics(effectiveLyrics, player.duration, `${track.id}-${track.title}`);
  }, [locallySyncedLrc, player.duration, player.lyrics, track]);

  // BPM-synchronized smooth auto-scroll for guitar/piano chord playing
  useEffect(() => {
    if (!open || !bpmAutoScroll || !player.isPlaying || userScrolling) return;
    const el = lyricsStreamRef.current;
    if (!el) return;
    const timer = window.setInterval(() => {
      const scrollable = Math.max(120, el.scrollHeight - el.clientHeight);
      const pxPerSec = computeBpmAutoScrollPxPerSec(112, scrollable, player.duration || 180);
      el.scrollTop = Math.min(scrollable, el.scrollTop + pxPerSec * 0.1);
    }, 100);
    return () => window.clearInterval(timer);
  }, [bpmAutoScroll, open, player.duration, player.isPlaying, userScrolling]);

  const effectiveLyricTime = computeEffectiveLyricTimeSec(liveTimeSec, player.lyricOffsetMs);

  const activeLineIndex = useMemo(() => {
    return findActiveLyricIndex(karaokeLines, liveTimeSec, player.lyricOffsetMs);
  }, [karaokeLines, liveTimeSec, player.lyricOffsetMs]);

  useEffect(() => {
    if (!open || activeLineIndex < 0 || selectMode || userScrolling) return;
    activeLineRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  }, [activeLineIndex, open, selectMode, userScrolling]);

  const handleManualScrollIntent = () => {
    setUserScrolling(true);
    if (manualScrollTimerRef.current) window.clearTimeout(manualScrollTimerRef.current);
    manualScrollTimerRef.current = window.setTimeout(() => {
      setUserScrolling(false);
    }, 9000);
  };

  const handleResumeAutoScroll = () => {
    if (manualScrollTimerRef.current) window.clearTimeout(manualScrollTimerRef.current);
    setUserScrolling(false);
    activeLineRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  if (!open || !track) return null;

  const toggleSelectLine = (idx: number) => {
    setSelectedIndices((prev) => {
      if (prev.includes(idx)) {
        const next = prev.filter((i) => i !== idx);
        if (next.length === 0) setSelectMode(false);
        return next;
      }
      if (prev.length >= 4) return prev;
      return [...prev, idx].sort((a, b) => a - b);
    });
  };

  const handleLinePointerDown = (idx: number) => {
    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      triggerHaptic(12);
      setSelectMode(true);
      setSelectedIndices((prev) => (prev.includes(idx) ? prev : [...prev, idx].slice(0, 4).sort((a, b) => a - b)));
    }, 450);
  };

  const handleLinePointerUp = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleSaveMoment = () => {
    const pos = Math.floor(player.currentTime);
    const saved = saveTimedMoment({
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      positionSec: pos,
      note: momentNote.trim() || `Momen favorit di ${formatDuration(pos)}`,
    });
    setMoments(getTrackTimedMoments(track.id));
    setMomentNote('');
    setMomentComposerOpen(false);
    setMomentFeedback(`Momen disimpan (${formatDuration(saved.positionSec)})`);
    onMomentsChanged?.();
    window.setTimeout(() => setMomentFeedback(null), 2600);
  };

  const handleDeleteMoment = (id: string) => {
    deleteTimedMoment(id);
    setMoments(getTrackTimedMoments(track.id));
    onMomentsChanged?.();
  };

  const handleOpenInstantLyricCard = () => {
    const picked = selectedIndices
      .map((i) => karaokeLines[i]?.text)
      .filter((txt): txt is string => Boolean(txt))
      .slice(0, 4);
    if (picked.length === 0) return;
    triggerHaptic(8);
    setQuoteCardLines(picked);
  };

  const handleCreateStudioCard = () => {
    const picked = selectedIndices
      .map((i) => karaokeLines[i]?.text)
      .filter((txt): txt is string => Boolean(txt));
    if (picked.length === 0) return;
    triggerHaptic(8);
    onCreateLyricCard?.(picked);
  };

  const progressPct =
    player.duration > 0 ? Math.min(100, (player.currentTime / player.duration) * 100) : 0;

  const activeChordDiagram = selectedChord ? getGuitarChordDiagram(selectedChord) : null;

  return (
    <motion.div
      key="takt-lyrics-fullscreen-v43"
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 24 }}
      transition={{ duration: 0.22 }}
      className="fixed inset-0 z-[65] isolate bg-[#080909] bg-gradient-to-b from-[#151C18] via-[#0A0C0B] to-[#080909] opacity-100 flex flex-col text-[#FFFFFF] pt-safe pb-safe overflow-x-hidden max-w-[100vw] w-full overscroll-contain overscroll-x-none"
      role="dialog"
      aria-modal="true"
      aria-label="Lirik Karaoke dan Chord"
    >
      {/* Top Header with subtle beat-reactive micro-aura & live mini-waveform */}
      <div className="relative overflow-hidden px-4 sm:px-6 pt-4 pb-3 bg-[#151C18] border-b border-white/10 shrink-0 space-y-3">
        <BeatMicroAura
          getAnalyserNode={player.getAnalyserNode}
          isPlaying={player.isPlaying}
          accentColor={player.ambientColor || 'var(--klyx-accent-primary, #C4F135)'}
          className="!-inset-x-6 !-top-8 !bottom-0 opacity-20"
        />
        <div className="relative z-10 flex items-center justify-between gap-3 max-w-3xl mx-auto w-full">
          <div className="min-w-0 flex items-center gap-2.5">
            <LiveMiniWaveform
              getAnalyserNode={player.getAnalyserNode}
              isPlaying={player.isPlaying}
              className="mt-0.5"
            />
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#FFFFFF] truncate">
                {track.title}
              </h2>
              <p className="text-xs text-white/60 truncate">{track.artist}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup layar lirik"
            className="w-10 h-10 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-[#FFFFFF] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Clean Feature Toggles — Internal Horizontal Scroll Strip (touch-action: pan-x) */}
        <div
          className="flex items-center gap-2 max-w-3xl mx-auto w-full min-w-0 overflow-x-auto no-scrollbar overscroll-x-contain pb-0.5 [&>*]:shrink-0"
          style={{ touchAction: 'pan-x' }}
        >
          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              setChordMode((v) => !v);
            }}
            className={`h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              chordMode
                ? 'bg-[#FFFFFF] text-[#090909]'
                : 'bg-white/[0.07] text-white/80 hover:bg-white/[0.12]'
            }`}
          >
            <Guitar className="w-3.5 h-3.5" />
            <span>Mode Chord</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              if (!showTranslation) {
                setShowTranslation(true);
              } else if (translationLang === 'id') {
                setTranslationLang('en');
              } else {
                setShowTranslation(false);
                setTranslationLang('id');
              }
            }}
            className={`h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              showTranslation
                ? 'bg-[#FFFFFF] text-[#090909]'
                : 'bg-white/[0.07] text-white/80 hover:bg-white/[0.12]'
            }`}
          >
            <Languages className="w-3.5 h-3.5" />
            <span>
              Terjemahan {showTranslation ? `(${translationLang.toUpperCase()})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              setShowRomanization((v) => !v);
            }}
            className={`h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              showRomanization
                ? 'bg-[#FFFFFF] text-[#090909]'
                : 'bg-white/[0.07] text-white/80 hover:bg-white/[0.12]'
            }`}
          >
            <Type className="w-3.5 h-3.5" />
            <span>Romanisasi</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              setLanguageLearnMode((v) => {
                const next = !v;
                if (next) {
                  setShowRomanization(true);
                  setShowTranslation(true);
                } else {
                  setAbLoop(null);
                  setTappedWordInfo(null);
                }
                return next;
              });
            }}
            className={`h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              languageLearnMode
                ? 'bg-[#C4F135] text-[#0B0F0C]'
                : 'bg-white/[0.07] text-white/80 hover:bg-white/[0.12]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Belajar Bahasa</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              setMemoryPinOpen((v) => !v);
            }}
            className={`h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              memoryPin || memoryPinOpen
                ? 'bg-[var(--klyx-accent-primary,#C4F135)]/20 border border-[var(--klyx-accent-primary,#C4F135)]/50 text-[var(--klyx-accent-primary,#C4F135)]'
                : 'bg-white/[0.07] text-white/80 hover:bg-white/[0.12]'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>{memoryPin ? 'Pin Memori ✓' : 'Pin Memori'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              setStudyPanelOpen((v) => !v);
            }}
            className={`h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              studyStatus.active || studyPanelOpen
                ? 'bg-[#C4F135]/20 border border-[#C4F135]/50 text-[#C4F135]'
                : 'bg-white/[0.07] text-white/80 hover:bg-white/[0.12]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>
              {studyStatus.active
                ? `Fokus ${Math.floor(studyStatus.remainingSec / 60)}:${String(studyStatus.remainingSec % 60).padStart(2, '0')}`
                : 'Mode Belajar'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              setSelectMode((v) => {
                if (v) setSelectedIndices([]);
                return !v;
              });
            }}
            className={`h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              selectMode
                ? 'bg-white/20 border border-[#FFFFFF] text-[#FFFFFF]'
                : 'bg-white/[0.07] text-white/80 hover:bg-white/[0.12]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#FFFFFF]" />
            <span>{selectMode ? `Kartu Lirik (${selectedIndices.length}/4)` : 'Kartu Lirik'}</span>
          </button>

          {player.lyrics?.candidates && player.lyrics.candidates.length > 1 && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                setVersionPickerOpen((v) => !v);
              }}
              className={`h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                versionPickerOpen
                  ? 'bg-[#FFFFFF] text-[#090909]'
                  : 'bg-white/[0.07] text-white/80 hover:bg-white/[0.12]'
              }`}
            >
              <ListFilter className="w-3.5 h-3.5" />
              <span>Pilih Versi Lirik Lain ({player.lyrics.candidates.length})</span>
            </button>
          )}

          {/* Real-Time Lyric Sync Offset Calibration (-0.5s / Sync 0.0s / +0.5s) */}
          <div className="inline-flex items-center gap-1 px-2 h-8 rounded-full bg-black/40 border border-white/10 text-[11px] font-mono tabular-nums">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(5);
                player.adjustLyricOffset(-500);
              }}
              aria-label="Majukan sinkronisasi lirik 0.5 detik"
              className="px-1.5 h-6 rounded-full bg-white/[0.07] hover:bg-white/20 text-white/85 hover:text-white font-semibold cursor-pointer"
            >
              -0.5s
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(5);
                player.resetLyricOffset();
              }}
              title="Reset offset lirik ke 0.0s"
              aria-label="Reset offset lirik"
              className={`px-2 h-6 rounded-full font-bold cursor-pointer whitespace-nowrap ${
                player.lyricOffsetMs !== 0
                  ? 'bg-[#B8F21D] text-[#060606]'
                  : 'text-white/80 hover:text-white'
              }`}
            >
              Sync {formatOffsetLabel(player.lyricOffsetMs)}
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(5);
                player.adjustLyricOffset(500);
              }}
              aria-label="Tunda sinkronisasi lirik 0.5 detik"
              className="px-1.5 h-6 rounded-full bg-white/[0.07] hover:bg-white/20 text-white/85 hover:text-white font-semibold cursor-pointer"
            >
              +0.5s
            </button>
          </div>

          {chordMode && (
            <div className="ml-auto inline-flex items-center gap-1.5 px-3 h-8 rounded-full bg-black/40 border border-white/10 text-xs font-mono">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(5);
                  setBpmAutoScroll((v) => !v);
                }}
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold cursor-pointer ${
                  bpmAutoScroll ? 'bg-[#C4F135] text-[#0B0F0C]' : 'text-white/70 hover:text-white'
                }`}
              >
                Auto-Scroll BPM
              </button>
              <span className="text-white/60">Nada</span>
              <button
                type="button"
                onClick={() => setTranspose((v) => v - 1)}
                aria-label="Turunkan setengah nada"
                className="w-6 h-6 rounded-full bg-white/10 hover:bg-[#FFFFFF] hover:text-[#090909] flex items-center justify-center font-bold cursor-pointer"
              >
                −
              </button>
              <span className="min-w-[26px] text-center text-[#FFFFFF] font-bold">
                {transpose > 0 ? `+${transpose}` : transpose}
              </span>
              <button
                type="button"
                onClick={() => setTranspose((v) => v + 1)}
                aria-label="Naikkan setengah nada"
                className="w-6 h-6 rounded-full bg-white/10 hover:bg-[#FFFFFF] hover:text-[#090909] flex items-center justify-center font-bold cursor-pointer"
              >
                +
              </button>
              <span className="pl-1 text-white/60">Capo {computeCapoFret(transpose)}</span>
            </div>
          )}
        </div>

        {/* Song Memory Pin Banner / Editor */}
        {(memoryPinOpen || memoryPin) && (
          <div className="max-w-3xl mx-auto w-full rounded-2xl bg-[#111513] border border-[var(--klyx-accent-primary,#C4F135)]/30 p-3 space-y-2">
            {memoryPinOpen ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={memoryPinDraft}
                  onChange={(e) => setMemoryPinDraft(e.target.value.slice(0, 200))}
                  placeholder="Tulis catatan memori pribadi untuk lagu ini..."
                  className="flex-1 min-w-[180px] h-8 px-3 rounded-xl bg-black/50 border border-white/15 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-[var(--klyx-accent-primary,#C4F135)]"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      const saved = saveSongMemoryPin(track.id, memoryPinDraft);
                      setMemoryPin(saved);
                      setMemoryPinOpen(false);
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    const saved = saveSongMemoryPin(track.id, memoryPinDraft);
                    setMemoryPin(saved);
                    setMemoryPinOpen(false);
                  }}
                  className="h-8 px-3 rounded-full bg-[var(--klyx-accent-primary,#C4F135)] text-[#0B0F0C] text-[11px] font-bold cursor-pointer"
                >
                  Simpan Pin
                </button>
                {memoryPin && (
                  <button
                    type="button"
                    onClick={() => {
                      deleteSongMemoryPin(track.id);
                      setMemoryPin(null);
                      setMemoryPinDraft('');
                      setMemoryPinOpen(false);
                    }}
                    className="h-8 px-2.5 rounded-full bg-white/10 text-rose-300 text-[11px] font-semibold cursor-pointer"
                  >
                    Hapus
                  </button>
                )}
              </div>
            ) : (
              memoryPin && (
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-white/85 italic truncate">
                    &ldquo;{memoryPin.note}&rdquo;
                  </p>
                  <button
                    type="button"
                    onClick={() => setMemoryPinOpen(true)}
                    className="text-[11px] font-semibold text-[var(--klyx-accent-primary,#C4F135)] shrink-0 cursor-pointer"
                  >
                    Ubah Pin
                  </button>
                </div>
              )
            )}
          </div>
        )}

        {/* Language Learning Interactive Toolbar: A-B Verse Loop, Pitch-Preserved Tempo & Flashcards */}
        {languageLearnMode && (
          <div className="max-w-3xl mx-auto w-full rounded-2xl bg-[#101412] border border-[#C4F135]/25 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  if (abLoop) {
                    setAbLoop(null);
                    return;
                  }
                  const targetIdx = activeLineIndex >= 0 ? activeLineIndex : 0;
                  const bounds = computeVerseLoopBounds(karaokeLines, targetIdx, player.duration);
                  if (bounds) {
                    setAbLoop({ ...bounds, lineIndex: targetIdx });
                    player.seekTo(bounds.startSec);
                  }
                }}
                className={`h-7 px-2.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                  abLoop
                    ? 'bg-[#C4F135] text-[#0B0F0C]'
                    : 'bg-white/[0.08] text-white/85 hover:bg-white/[0.14]'
                }`}
              >
                <Repeat className="w-3 h-3" />
                <span>
                  {abLoop
                    ? `Loop A-B (${formatDuration(abLoop.startSec)}–${formatDuration(abLoop.endSec)})`
                    : 'Ulangi Bait (A-B)'}
                </span>
              </button>

              <div className="inline-flex items-center rounded-full bg-white/[0.06] p-0.5 border border-white/10">
                {V9_SPEED_TRAINER_PRESETS.map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => {
                      triggerHaptic(4);
                      player.setPlaybackRate(spd);
                    }}
                    title="Ubah kecepatan tanpa mengubah nada (pitch-preserved 0.6x–1.25x)"
                    className={`px-2 py-0.5 rounded-full font-mono text-[10.5px] font-bold cursor-pointer ${
                      Math.abs(player.playbackRate - spd) < 0.02
                        ? 'bg-[#C4F135] text-[#0B0F0C]'
                        : 'text-white/75 hover:text-white'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic(5);
                  setSideBySideBilingual((v) => !v);
                  setShowTranslation(true);
                }}
                className={`h-7 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                  sideBySideBilingual
                    ? 'bg-white text-[#0B0F0C] font-bold'
                    : 'bg-white/[0.08] text-white/80 hover:bg-white/[0.14]'
                }`}
              >
                Bilingual Sejajar
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(5);
                setVocabDrawerOpen((v) => !v);
              }}
              className="h-7 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Bookmark className="w-3 h-3 text-[#C4F135]" />
              <span>Dek Kosakata ({vocabDeck.length})</span>
            </button>
          </div>
        )}

        {/* Study Mode Panel: Pomodoro 25/5 + Ambience Synth (Rain/Cafe/White Noise) + Social Blocker */}
        {studyPanelOpen && (
          <div className="max-w-3xl mx-auto w-full rounded-2xl bg-[#111513] border border-white/12 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-full bg-[#C4F135]/15 text-[#C4F135] font-mono text-[10px] font-bold uppercase">
                  {studyStatus.phase === 'focus' ? 'Pomodoro Fokus 25m' : 'Istirahat 5m'}
                </span>
                <span className="font-mono text-base font-extrabold text-white tabular-nums">
                  {String(Math.floor(studyStatus.remainingSec / 60)).padStart(2, '0')}:
                  {String(studyStatus.remainingSec % 60).padStart(2, '0')}
                </span>
                <span className="text-[10.5px] text-white/50">
                  Sesi selesai: {studyStatus.completedSessions}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    const synth = getSharedAmbienceSynth();
                    const nextActive = !studyStatus.active;
                    updateStudyModeStatus({ active: nextActive });
                    if (nextActive && studyStatus.ambiencePreset !== 'silent') {
                      synth.setChannelVolume(studyStatus.ambiencePreset, 45);
                    } else if (!nextActive) {
                      synth.stopAll();
                    }
                  }}
                  className="h-7 px-3 rounded-full bg-[#C4F135] text-[#0B0F0C] text-[11px] font-bold cursor-pointer"
                >
                  {studyStatus.active ? 'Jeda' : 'Mulai Fokus'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    getSharedAmbienceSynth().stopAll();
                    updateStudyModeStatus({
                      active: false,
                      phase: 'focus',
                      remainingSec: POMODORO_FOCUS_SEC,
                    });
                  }}
                  className="h-7 px-2.5 rounded-full bg-white/10 text-white/80 text-[11px] font-semibold cursor-pointer"
                >
                  Reset
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
              <div className="flex items-center gap-1.5 flex-wrap">
                <Volume2 className="w-3.5 h-3.5 text-white/50" />
                {(
                  [
                    { id: 'rain', label: 'Hujan' },
                    { id: 'cafe', label: 'Kafe' },
                    { id: 'white-noise', label: 'White Noise' },
                    { id: 'silent', label: 'Hening' },
                  ] as const
                ).map((amb) => (
                  <button
                    key={amb.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(4);
                      const synth = getSharedAmbienceSynth();
                      synth.stopAll();
                      updateStudyModeStatus({ ambiencePreset: amb.id });
                      if (amb.id !== 'silent') {
                        synth.setChannelVolume(amb.id, 45);
                      }
                    }}
                    className={`h-7 px-2.5 rounded-full text-[10.5px] font-semibold border cursor-pointer ${
                      studyStatus.ambiencePreset === amb.id
                        ? 'bg-white text-[#0B0F0C] border-white'
                        : 'bg-white/[0.05] text-white/75 border-white/10'
                    }`}
                  >
                    {amb.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() =>
                  updateStudyModeStatus({
                    blockSocialNotifications: !studyStatus.blockSocialNotifications,
                  })
                }
                className={`h-7 px-2.5 rounded-full text-[10.5px] font-semibold inline-flex items-center gap-1 border cursor-pointer ${
                  studyStatus.blockSocialNotifications
                    ? 'bg-amber-400/15 border-amber-300/40 text-amber-200'
                    : 'bg-white/[0.05] border-white/10 text-white/60'
                }`}
              >
                <BellOff className="w-3 h-3" />
                <span>
                  {studyStatus.blockSocialNotifications
                    ? 'Notifikasi Sosial Diblokir'
                    : 'Notifikasi Sosial Aktif'}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Tap-a-Word Meaning & Flashcard Save Popover */}
        {tappedWordInfo && (
          <div className="max-w-3xl mx-auto w-full rounded-2xl bg-[#161B17] border border-[#C4F135]/40 p-3 flex flex-wrap items-center justify-between gap-2 shadow-xl">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-display text-sm font-bold text-white">
                  {tappedWordInfo.word}
                </span>
                {tappedWordInfo.phonetic && (
                  <span className="font-mono text-xs text-[#C4F135]">
                    /{tappedWordInfo.phonetic}/
                  </span>
                )}
              </div>
              <p className="text-xs text-white/75">{tappedWordInfo.meaning}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  const updated = saveVocabFlashcard({
                    word: tappedWordInfo.word,
                    phonetic: tappedWordInfo.phonetic,
                    meaning: tappedWordInfo.meaning,
                    exampleLine: tappedWordInfo.exampleLine,
                    trackTitle: track.title,
                    script: tappedWordInfo.script,
                  });
                  setVocabDeck(updated);
                  setTappedWordInfo(null);
                }}
                className="h-8 px-3 rounded-full bg-[#C4F135] text-[#0B0F0C] text-[11px] font-bold cursor-pointer"
              >
                Simpan ke Flashcard
              </button>
              <button
                type="button"
                onClick={() => setTappedWordInfo(null)}
                className="w-8 h-8 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Saved Vocabulary Flashcard Deck Drawer */}
        {vocabDrawerOpen && (
          <div className="max-w-3xl mx-auto w-full rounded-2xl bg-[#111513] border border-white/12 p-3 space-y-2 max-h-48 overflow-y-auto">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white">
                Dek Kosakata / Flashcard ({vocabDeck.length})
              </span>
              <button
                type="button"
                onClick={() => setVocabDrawerOpen(false)}
                className="text-[11px] text-white/60 hover:text-white cursor-pointer"
              >
                Tutup
              </button>
            </div>
            {vocabDeck.length === 0 ? (
              <p className="text-[11px] text-white/50">
                Ketuk kata apa saja pada lirik saat mode Belajar Bahasa aktif untuk menyimpan kosakata baru.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {vocabDeck.slice(0, 12).map((card) => (
                  <div
                    key={card.id}
                    className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-2.5 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        {card.word}{' '}
                        {card.phonetic && (
                          <span className="font-mono text-[10px] text-[#C4F135]">
                            ({card.phonetic})
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-white/70 truncate">{card.meaning}</p>
                      <button
                        type="button"
                        onClick={() => setVocabDeck(markVocabReviewed(card.id))}
                        className="mt-1 text-[10px] font-mono text-[#C4F135] hover:underline cursor-pointer"
                      >
                        Tinjau ✓ ({card.reviewCount}x)
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setVocabDeck(deleteVocabFlashcard(card.id))}
                      aria-label="Hapus flashcard"
                      className="text-white/40 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {/* LRCLIB Alternate Lyrics Version Switcher */}
        {versionPickerOpen && player.lyrics?.candidates && player.lyrics.candidates.length > 1 && (
          <div className="max-w-3xl mx-auto w-full rounded-2xl bg-[#141414] border border-white/[0.12] p-2.5 space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-white/55 px-1.5">
              Pilih Versi Lirik (LRCLIB)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto no-scrollbar">
              {player.lyrics.candidates.map((cand, ci) => {
                const isCurrentVer = (player.lyrics?.activeCandidateIndex ?? 0) === ci;
                return (
                  <button
                    key={`${cand.id}-${ci}`}
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      player.selectLyricsCandidate(ci);
                      setVersionPickerOpen(false);
                    }}
                    className={`rounded-xl px-3 py-2 text-left border transition-colors cursor-pointer ${
                      isCurrentVer
                        ? 'bg-[#FFFFFF] text-[#090909] border-[#FFFFFF]'
                        : 'bg-[#090909] text-white/85 border-white/[0.10] hover:border-white/30'
                    }`}
                  >
                    <p className="text-xs font-bold truncate">{cand.trackName}</p>
                    <p
                      className={`text-[10.5px] truncate ${
                        isCurrentVer ? 'text-[#090909]/70' : 'text-white/55'
                      }`}
                    >
                      {cand.artistName}
                      {cand.syncedLyrics ? ' · Sync' : ' · Teks'}
                      {cand.duration ? ` · ${formatDuration(cand.duration)}` : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Main Synced Word-by-Word Karaoke Lyrics Stream */}
      <div
        ref={lyricsStreamRef}
        onWheel={handleManualScrollIntent}
        onTouchMove={handleManualScrollIntent}
        className="relative flex-1 overflow-y-auto px-5 sm:px-8 py-8 no-scrollbar"
      >
        {userScrolling && activeLineIndex >= 0 && (
          <div className="sticky top-2 z-20 flex justify-center pointer-events-none">
            <button
              type="button"
              onClick={handleResumeAutoScroll}
              className="pointer-events-auto h-8 px-3.5 rounded-full bg-[#FFFFFF] text-[#090909] text-xs font-bold shadow-xl inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowDown className="w-3.5 h-3.5" />
              <span>Kembali ke Baris Aktif</span>
            </button>
          </div>
        )}
        <div className="max-w-2xl mx-auto space-y-6 pb-20">
          {karaokeLines.length === 0 ? (
            <div className="py-16 text-center space-y-4 max-w-md mx-auto">
              <p className="text-base font-semibold text-white/80">
                {player.lyrics?.instrumental
                  ? 'Lagu instrumental — nikmati alunan musiknya.'
                  : isLikelyRemixTrack(track.title, track.artist)
                    ? 'Lirik tidak tersedia untuk versi remix ini — Cari Lirik Manual'
                    : 'Lirik belum tersedia untuk lagu ini — Cari Lirik Manual'}
              </p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setManualSearchFeedback(null);
                  const ok = await player.searchLyricsManual(manualQuery);
                  if (!ok) {
                    setManualSearchFeedback('Lirik tidak ditemukan untuk kata kunci tersebut.');
                  }
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={manualQuery}
                  onChange={(e) => setManualQuery(e.target.value)}
                  placeholder="Ketik judul asli lagu..."
                  className="flex-1 h-10 px-3.5 rounded-full bg-[#141414] border border-white/15 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-[#B8F21D]"
                />
                <button
                  type="submit"
                  disabled={player.lyricsLoading || manualQuery.trim().length < 2}
                  className="h-10 px-4 rounded-full bg-[#B8F21D] text-[#060606] text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {player.lyricsLoading ? 'Mencari...' : 'Cari Lirik'}
                </button>
              </form>
              {manualSearchFeedback && (
                <p className="text-xs text-amber-300">{manualSearchFeedback}</p>
              )}

              {/* Feature 21: 1-Click Paste-to-Auto-Sync Lyrics (RMS Vocal Onset Detection) */}
              {!player.lyrics?.instrumental && (
                <div className="rounded-2xl bg-[#111612] border border-white/12 p-3.5 text-left space-y-2.5">
                  <p className="text-xs font-bold text-[#F4F7F4]">
                    Tempel Lirik Mentah → Auto-Sync Vokal 1-Klik
                  </p>
                  <textarea
                    rows={4}
                    value={pastedLyricsDraft}
                    onChange={(e) => setPastedLyricsDraft(e.target.value)}
                    placeholder="Tempel teks lirik lagu di sini (tanpa timestamp), sistem akan mendeteksi puncak vokal otomatis..."
                    className="w-full rounded-xl bg-[#0B0F0C] border border-white/12 p-2.5 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-[#C4F135]"
                  />
                  <button
                    type="button"
                    disabled={autoSyncBusy || pastedLyricsDraft.trim().length < 8}
                    onClick={async () => {
                      triggerHaptic(8);
                      setAutoSyncBusy(true);
                      try {
                        const syncedRes = await oneClickPasteAutoSyncFromUrl(pastedLyricsDraft, {
                          audioUrl: player.getActiveAudioUrl(),
                          durationSec: player.duration || 180,
                        });
                        if (syncedRes.lines.length > 0) {
                          await saveUserTrackLyrics(
                            track.id,
                            player.duration || track.duration,
                            {
                              lines: syncedRes.lines,
                              plainText: pastedLyricsDraft,
                              syncedRaw: syncedRes.lrcText,
                              origin: 'pasted-aligned',
                              originLabel: 'Tempel & Auto-Sync Vokal',
                              confidence: syncedRes.usedAudioEnergy ? 'high' : 'medium',
                              isSynced: true,
                              isApproximate: !syncedRes.usedAudioEnergy,
                            }
                          );
                          setLocallySyncedLrc(syncedRes.lrcText);
                          setManualSearchFeedback(
                            syncedRes.usedAudioEnergy
                              ? `Berhasil menyinkronkan ${syncedRes.lines.length} baris dari puncak energi vokal!`
                              : `Berhasil menyinkronkan ${syncedRes.lines.length} baris otomatis!`
                          );
                        }
                      } finally {
                        setAutoSyncBusy(false);
                      }
                    }}
                    className="w-full h-9 rounded-xl bg-[#C4F135] disabled:opacity-45 text-[#0B0F0C] text-xs font-bold cursor-pointer"
                  >
                    {autoSyncBusy ? 'Mendeteksi Vokal & Menyinkronkan...' : 'Auto-Sync Timestamp 1-Klik'}
                  </button>
                </div>
              )}

              <p className="text-xs text-white/45">
                Kamu tetap bisa menandai momen favorit di bawah.
              </p>
            </div>
          ) : (
            karaokeLines.map((line, idx) => {
              const isActive = idx === activeLineIndex;
              const isPast = idx < activeLineIndex;
              const isSelected = selectedIndices.includes(idx);
              const displayChords = (line.chords || []).map((c) => transposeChord(c, transpose));

              return (
                <div
                  key={`kl-${line.startSec}-${idx}`}
                  ref={isActive ? activeLineRef : null}
                  onPointerDown={() => handleLinePointerDown(idx)}
                  onPointerUp={handleLinePointerUp}
                  onPointerLeave={handleLinePointerUp}
                  onClick={() => {
                    triggerHaptic(6);
                    if (selectMode) {
                      toggleSelectLine(idx);
                    } else {
                      player.seekTo(
                        computeSeekTimeForLyricSec(line.startSec, player.lyricOffsetMs)
                      );
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (selectMode) toggleSelectLine(idx);
                      else
                        player.seekTo(
                          computeSeekTimeForLyricSec(line.startSec, player.lyricOffsetMs)
                        );
                    }
                  }}
                  className={`group rounded-2xl px-4 py-3 transition-all duration-300 cursor-pointer select-none ${
                    isSelected
                      ? 'bg-[#FFFFFF]/18 border border-[#FFFFFF]/60'
                      : isActive
                        ? 'bg-white/[0.04]'
                        : 'hover:bg-white/[0.03]'
                  }`}
                >
                  {/* Synchronized Guitar Chords above lyric line */}
                  {chordMode && displayChords.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      {displayChords.map((ch, ci) => (
                        <button
                          key={`${ch}-${ci}`}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            triggerHaptic(8);
                            setSelectedChord(ch);
                          }}
                          className="px-2.5 py-0.5 rounded-lg bg-[#FFFFFF]/15 hover:bg-[#FFFFFF] border border-[#FFFFFF]/45 text-[#FFFFFF] hover:text-[#090909] font-mono text-xs font-bold transition-colors cursor-pointer"
                        >
                          {ch}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Word-by-Word Karaoke Line */}
                  <div className="flex items-start gap-3">
                    {selectMode && (
                      <span
                        className={`mt-1.5 w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-[#FFFFFF] border-[#FFFFFF] text-[#090909]'
                            : 'border-white/30'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                      </span>
                    )}

                    <p
                      className={`font-display leading-relaxed transition-all duration-300 origin-left ${
                        isActive
                          ? 'text-2xl sm:text-4xl font-bold tracking-tight text-[#FFFFFF]'
                          : isPast
                            ? 'text-lg sm:text-2xl font-medium text-zinc-500'
                            : 'text-lg sm:text-2xl font-medium text-zinc-400'
                      }`}
                    >
                      {languageLearnMode
                        ? line.text.split(/\s+/).filter(Boolean).map((tok, wi) => (
                            <button
                              key={`learn-w-${wi}`}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                triggerHaptic(5);
                                const info = lookupLyricWordMeaning(tok, translationLang);
                                setTappedWordInfo({ ...info, exampleLine: line.text });
                              }}
                              className="inline-block mr-[0.28em] rounded px-1 -mx-0.5 hover:bg-[#C4F135]/20 hover:text-[#C4F135] transition-colors cursor-pointer"
                            >
                              {tok}
                            </button>
                          ))
                        : isActive && line.words.length > 0
                          ? line.words.map((w, wi) => {
                              const lit = effectiveLyricTime >= w.startSec;
                              const activeWord =
                                effectiveLyricTime >= w.startSec && effectiveLyricTime <= w.endSec + 0.15;
                              return (
                                <span
                                  key={`w-${wi}`}
                                  className={`inline-block mr-[0.28em] transition-all duration-150 ${
                                    activeWord
                                      ? 'text-[#FFFFFF] scale-[1.03] drop-shadow-[0_0_14px_rgba(255, 255, 255,0.45)]'
                                      : lit
                                        ? 'text-[#FFFFFF]'
                                        : 'text-white/45'
                                  }`}
                                >
                                  {w.word}
                                </span>
                              );
                            })
                          : line.text}
                    </p>
                  </div>

                  {/* Phonetic Transliteration & Side-by-Side / Stacked Bilingual Translation */}
                  {sideBySideBilingual && showTranslation ? (
                    <div className="mt-2 pt-2 border-t border-white/[0.07] grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-sm">
                      <p className="italic text-[#C4F135]/90 font-mono">
                        {line.romanization || romanizeLyricLine(line.text) || line.text}
                      </p>
                      <p className="text-white/75 leading-relaxed sm:text-right">
                        {translateLyricLine(line.text, translationLang)}
                      </p>
                    </div>
                  ) : (
                    <>
                      {showRomanization && (line.romanization || romanizeLyricLine(line.text)) && (
                        <p className="mt-1 text-xs sm:text-sm italic text-[#C4F135]/85 font-mono">
                          {line.romanization || romanizeLyricLine(line.text)}
                        </p>
                      )}
                      {showTranslation && (
                        <p className="mt-1 text-xs sm:text-sm text-white/60 leading-relaxed">
                          {translateLyricLine(line.text, translationLang)}
                        </p>
                      )}
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Floating CTA when 1-4 lyric lines are selected */}
      <AnimatePresence>
        {selectedIndices.length > 0 && (
          <motion.div
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 20, opacity: 0 }}
            className="px-5 pb-3 max-w-2xl mx-auto w-full shrink-0"
          >
            <div className="rounded-2xl bg-[#131814] border border-white/20 p-3 flex flex-wrap items-center justify-between gap-2.5 shadow-2xl">
              <span className="text-xs text-[#FFFFFF] font-medium">
                {selectedIndices.length}/4 baris dipilih
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIndices([]);
                    setSelectMode(false);
                  }}
                  className="min-h-[40px] px-3 rounded-xl bg-white/10 text-xs text-white/80 hover:text-white cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleOpenInstantLyricCard}
                  className="min-h-[40px] px-4 rounded-xl bg-[#C4F135] hover:bg-[#d3fa5c] text-[#0B0F0C] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Kartu Lirik</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Saved Timed Moments Strip + Composer */}
      {(moments.length > 0 || momentComposerOpen || momentFeedback) && (
        <div className="px-5 pb-2 max-w-2xl mx-auto w-full shrink-0 space-y-2">
          {momentComposerOpen && (
            <div className="rounded-2xl bg-[#141414] border border-[#FFFFFF]/35 p-3 flex items-center gap-2">
              <span className="font-mono text-xs text-[#FFFFFF] shrink-0">
                {formatDuration(player.currentTime)}
              </span>
              <input
                type="text"
                value={momentNote}
                onChange={(e) => setMomentNote(e.target.value)}
                placeholder="Catatan singkat momen ini..."
                maxLength={120}
                className="flex-1 bg-transparent text-xs text-[#FFFFFF] placeholder:text-white/40 focus:outline-none"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveMoment();
                }}
              />
              <button
                type="button"
                onClick={handleSaveMoment}
                className="h-8 px-3 rounded-full bg-[#FFFFFF] text-[#090909] text-xs font-bold cursor-pointer"
              >
                Simpan
              </button>
            </div>
          )}

          {momentFeedback && (
            <p className="text-xs text-[#FFFFFF] font-medium text-center">{momentFeedback}</p>
          )}

          {moments.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {moments.map((m) => (
                <div
                  key={m.id}
                  className="shrink-0 rounded-full bg-[#161616] border border-white/10 pl-3 pr-2 py-1 flex items-center gap-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => player.seekTo(m.positionSec)}
                    className="inline-flex items-center gap-1.5 text-[#FFFFFF] hover:text-[#FFFFFF] cursor-pointer"
                  >
                    <span className="font-mono text-[#FFFFFF]">{formatDuration(m.positionSec)}</span>
                    <span className="max-w-[140px] truncate">{m.note}</span>
                  </button>
                  {onShareMomentToDm && (
                    <button
                      type="button"
                      onClick={() => onShareMomentToDm(m)}
                      aria-label="Bagikan momen ke ReFourX DM"
                      title="Bagikan ke ReFourX DM"
                      className="text-white/60 hover:text-[#FFFFFF] cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDeleteMoment(m.id)}
                    aria-label="Hapus momen"
                    className="text-white/40 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bottom Transport & Seekbar with Timed Moment Markers */}
      <div className="px-5 py-4 border-t border-white/10 bg-[#0B0D0C] shrink-0">
        <div className="max-w-2xl mx-auto space-y-3">
          {/* Seekbar with moment diamonds */}
          <div className="space-y-1">
            <div className="relative h-5 flex items-center">
              <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#FFFFFF] transition-[width] duration-100 ease-linear"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              {player.duration > 0 &&
                moments.map((m) => {
                  const pct = Math.max(0, Math.min(100, (m.positionSec / player.duration) * 100));
                  return (
                    <button
                      key={`mk-${m.id}`}
                      type="button"
                      onClick={() => player.seekTo(m.positionSec)}
                      title={`${formatDuration(m.positionSec)} — ${m.note}`}
                      style={{ left: `${pct}%` }}
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rotate-45 bg-[#FFFFFF] border border-[#090909] z-10 cursor-pointer"
                    />
                  );
                })}
              <input
                type="range"
                min={0}
                max={player.duration || 100}
                step={0.5}
                value={Math.min(player.currentTime, player.duration || 100)}
                onChange={(e) => player.seekTo(parseFloat(e.target.value))}
                aria-label="Geser posisi waktu lagu"
                className="takt-range absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>
            <div className="flex items-center justify-between font-mono text-[11px] text-white/55">
              <span>{formatDuration(player.currentTime)}</span>
              <span>{formatDuration(player.duration)}</span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                setMomentComposerOpen((v) => !v);
              }}
              className="h-10 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-[#FFFFFF] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Bookmark className="w-3.5 h-3.5 text-[#FFFFFF]" />
              <span>Tandai Momen</span>
            </button>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={player.prevTrack}
                aria-label="Lagu sebelumnya"
                className="w-10 h-10 rounded-full text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <SkipBack className="w-5 h-5 fill-current" />
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  player.togglePlayPause();
                }}
                aria-label={player.isPlaying ? 'Jeda' : 'Putar'}
                className="w-12 h-12 rounded-full bg-[#FFFFFF] text-[#090909] flex items-center justify-center shadow-lg cursor-pointer"
              >
                {player.isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={player.nextTrack}
                aria-label="Lagu berikutnya"
                className="w-10 h-10 rounded-full text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <SkipForward className="w-5 h-5 fill-current" />
              </button>
            </div>

            <div className="w-[110px] hidden sm:block" />
          </div>
        </div>
      </div>

      {/* Interactive Guitar Chord Fingering SVG Pop-up */}
      <AnimatePresence>
        {activeChordDiagram && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelectedChord(null)}
            className="fixed inset-0 z-[75] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.92, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs rounded-3xl bg-[#141414] border border-[#FFFFFF]/35 p-5 shadow-2xl space-y-3"
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-white/55">
                    {chordInstrument === 'guitar' ? 'Diagram Jari Gitar' : 'Diagram Tuts Piano'}
                  </p>
                  <h3 className="font-display text-2xl font-bold text-[#FFFFFF]">
                    {activeChordDiagram.name}
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="inline-flex rounded-full bg-white/[0.07] p-0.5 border border-white/10 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setChordInstrument('guitar')}
                      className={`px-2.5 py-1 rounded-full cursor-pointer ${
                        chordInstrument === 'guitar' ? 'bg-white text-[#090909] font-bold' : 'text-white/70'
                      }`}
                    >
                      Gitar
                    </button>
                    <button
                      type="button"
                      onClick={() => setChordInstrument('piano')}
                      className={`px-2.5 py-1 rounded-full cursor-pointer ${
                        chordInstrument === 'piano' ? 'bg-white text-[#090909] font-bold' : 'text-white/70'
                      }`}
                    >
                      Piano
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedChord(null)}
                    aria-label="Tutup diagram chord"
                    className="w-8 h-8 rounded-full bg-white/10 text-white/80 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {chordInstrument === 'guitar' ? (
                <>
                  <ChordDiagramSvg diagram={activeChordDiagram} />
                  <div className="flex items-center justify-between text-[11px] text-white/55 pt-1 border-t border-white/[0.08]">
                    <span>× Senar mati · ○ Lepas</span>
                    <span>Angka = Jari (1–4)</span>
                  </div>
                </>
              ) : (
                <PianoChordDiagramSvg diagram={getPianoChordDiagram(activeChordDiagram.name)} />
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* 1-Tap Multi-Ratio Lyric Quote Card Generator (9:16, 1:1, 4:5) */}
      <LyricQuoteCardModal
        open={Boolean(quoteCardLines && quoteCardLines.length > 0)}
        track={track}
        lines={quoteCardLines ?? []}
        ambientColor={player.ambientColor}
        onClose={() => setQuoteCardLines(null)}
        onOpenFullStudio={
          onCreateLyricCard
            ? () => {
                setQuoteCardLines(null);
                handleCreateStudioCard();
              }
            : undefined
        }
      />
    </motion.div>
  );
};
