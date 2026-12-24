import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bookmark,
  BookOpen,
  Check,
  Download,
  ListFilter,
  MessageCircle,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { AudioPlayerController } from '../hooks/useAudioPlayer';
import { usePlaybackClock } from '../player/playbackClockStore';
import {
  getElasticPlayerMotionProps,
  isReducedMotionPreferred,
} from './transitions/RefourxPageTransition';
import { LyricQuoteCardModal } from './LyricQuoteCardModal';
import { StudioLyricsEditorModal } from './StudioLyricsEditorModal';
import { TrackArtwork } from './TrackArtwork';
import { AdaptiveAmbientBackdrop } from './lyrics/AdaptiveAmbientBackdrop';
import { BorderlessLyricScroller } from './lyrics/BorderlessLyricScroller';
import { ChordDiagramModal } from './lyrics/ChordStripOverlay';
import {
  ProgressiveLyricToolbar,
  type CoverDisplayMode,
  type LyricFontScale,
  type LyricTextAlign,
} from './lyrics/ProgressiveLyricToolbar';
import type { ChordInstrumentType } from '../features/v9/learning/PianoChordDiagramSvg';
import {
  deleteVocabFlashcard,
  detectLyricScript,
  getPronunciationScriptLabel,
  loadVocabDeck,
  lookupLyricWordMeaning,
  saveVocabFlashcard,
  useBilingualLyrics,
  type VocabFlashcard,
  type WordMeaningLookup,
} from '../services/lyrics/bilingualEngine';
import {
  getTrackLyricOffsetSec,
  saveUserTrackLyrics,
  setTrackLyricOffsetSec,
} from '../services/lyrics/lyricsStore';
import { cleanDisplayTrackTitle } from '../services/lyrics/match';
import type { LyricLine, LyricOrigin } from '../services/lyrics/types';
import { computeBpmAutoScrollPxPerSec } from '../features/v9/learning/chordAndLanguageTrainer';
import {
  buildKaraokeLinesFromLyrics,
  clampTransposeSemitones,
  computeCapoFret,
  deleteTimedMoment,
  detectTrackKeyAndBpm,
  getTrackTimedMoments,
  saveTimedMoment,
  type TimedMoment,
} from '../services/lyricsAndChords';
import {
  computeEffectiveLyricTimeSec,
  computeSeekTimeForLyricSec,
  findActiveLyricIndex,
} from '../services/lyricsEngine';
import { triggerHaptic } from '../utils/appPreferences';
import { formatDuration } from '../utils/dataTracker';
import { readSafeStorage, writeSafeStorage } from '../utils/safeStorage';
import type { Track } from '../types/music';

export interface LyricsFullscreenViewProps {
  open: boolean;
  player: AudioPlayerController;
  initialTranspose?: number;
  onClose: () => void;
  onCreateLyricCard?: (lines: string[]) => void;
  onShareMomentToDm?: (moment: TimedMoment) => void;
  onMomentsChanged?: () => void;
  /** Optional ReFourX v13 Sprint 4A editorial enhancements */
  batterySaver?: boolean;
  isOfflineSaved?: boolean;
  onDownloadTrack?: (track: Track) => void;
}

const PREF_FONT_KEY = 'rfx_lyrics_font_scale_v13';
const PREF_ALIGN_KEY = 'rfx_lyrics_text_align_v13';
const PREF_AMOLED_KEY = 'rfx_lyrics_amoled_v13';
const PREF_COVER_KEY = 'rfx_lyrics_cover_mode_v13';

function loadFontScale(): LyricFontScale {
  const v = readSafeStorage(PREF_FONT_KEY);
  return v === 'sm' || v === 'md' || v === 'lg' || v === 'xl' ? v : 'lg';
}

function loadTextAlign(): LyricTextAlign {
  return readSafeStorage(PREF_ALIGN_KEY) === 'center' ? 'center' : 'left';
}

function loadCoverMode(): CoverDisplayMode {
  const v = readSafeStorage(PREF_COVER_KEY);
  return v === 'edge' || v === 'vinyl' ? v : 'modern';
}

export const LyricsFullscreenView: React.FC<LyricsFullscreenViewProps> = ({
  open,
  player,
  initialTranspose = 0,
  onClose,
  onCreateLyricCard,
  onShareMomentToDm,
  onMomentsChanged,
  batterySaver = false,
  isOfflineSaved = false,
  onDownloadTrack,
}) => {
  const track = player.currentTrack;

  // Editorial display preferences
  const [tunerExpanded, setTunerExpanded] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [fontScale, setFontScale] = useState<LyricFontScale>(loadFontScale);
  const [textAlign, setTextAlign] = useState<LyricTextAlign>(loadTextAlign);
  const [amoledMode, setAmoledMode] = useState<boolean>(
    () => readSafeStorage(PREF_AMOLED_KEY) === '1'
  );
  const [coverMode, setCoverMode] = useState<CoverDisplayMode>(loadCoverMode);

  // Chords, Transpose & Capo
  const [showChords, setShowChords] = useState(false);
  const [transpose, setTranspose] = useState<number>(() =>
    clampTransposeSemitones(initialTranspose)
  );
  const [capoFret, setCapoFret] = useState<number>(() => computeCapoFret(initialTranspose));
  const [chordInstrument, setChordInstrument] = useState<ChordInstrumentType>('guitar');
  const [activeChordModal, setActiveChordModal] = useState<string | null>(null);
  const [bpmAutoScroll, setBpmAutoScroll] = useState(false);

  // Bilingual, pronunciation & learning
  const [showTranslation, setShowTranslation] = useState(false);
  const [showPronunciation, setShowPronunciation] = useState(false);
  const [studyMode, setStudyMode] = useState(false);
  const [languageLearnMode, setLanguageLearnMode] = useState(false);
  const [wordPopover, setWordPopover] = useState<{
    lookup: WordMeaningLookup;
    lineText: string;
  } | null>(null);
  const [vocabDeck, setVocabDeck] = useState<VocabFlashcard[]>(() => loadVocabDeck());
  const [vocabDrawerOpen, setVocabDrawerOpen] = useState(false);

  // Cards, Studio Editor, Version Switcher & Timed Moments
  const [selectingForCard, setSelectingForCard] = useState(false);
  const [selectedCardIndices, setSelectedCardIndices] = useState<Set<number>>(new Set());
  const [quoteCardLines, setQuoteCardLines] = useState<string[] | null>(null);
  const [studioEditorOpen, setStudioEditorOpen] = useState(false);
  const [localOverrideLines, setLocalOverrideLines] = useState<LyricLine[] | null>(null);
  const [versionSheetOpen, setVersionSheetOpen] = useState(false);
  const [manualQuery, setManualQuery] = useState('');
  const [manualSearching, setManualSearching] = useState(false);
  const [momentSheetOpen, setMomentSheetOpen] = useState(false);
  const [momentNote, setMomentNote] = useState('');
  const [moments, setMoments] = useState<TimedMoment[]>([]);

  // Isolated external clock + RAF loop for 60fps word karaoke highlighting without App re-renders
  const clockSnapshot = usePlaybackClock();
  const [liveTimeSec, setLiveTimeSec] = useState<number>(clockSnapshot.currentTime || player.currentTime);
  const hideTimerRef = useRef<number | null>(null);
  const appliedSavedOffsetTrackRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || player.isPlaying) return;
    setLiveTimeSec(clockSnapshot.currentTime);
  }, [open, player.isPlaying, clockSnapshot.currentTime]);

  // Sync initialTranspose changes
  useEffect(() => {
    setTranspose(clampTransposeSemitones(initialTranspose));
    setCapoFret(computeCapoFret(initialTranspose));
  }, [initialTranspose]);

  // Reset per-track local overrides & hydrate saved per-track lyric sync offset
  useEffect(() => {
    if (!track) return;
    setLocalOverrideLines(null);
    setMoments(getTrackTimedMoments(track.id));
    setManualQuery(cleanDisplayTrackTitle(track.title, track.artist));

    if (appliedSavedOffsetTrackRef.current !== track.id) {
      appliedSavedOffsetTrackRef.current = track.id;
      const savedSec = getTrackLyricOffsetSec(track.id);
      if (Math.abs(savedSec) >= 0.05) {
        const targetMs = Math.round(savedSec * 1000);
        const deltaMs = targetMs - player.lyricOffsetMs;
        if (Math.abs(deltaMs) >= 50) {
          player.adjustLyricOffset(deltaMs);
        }
      }
    }
  }, [track, player]);

  // Smooth clock loop while open & playing
  useEffect(() => {
    if (!open) return;
    setLiveTimeSec(player.getPlaybackTime());
    if (!player.isPlaying) return;
    let rafId = 0;
    const tick = () => {
      setLiveTimeSec(player.getPlaybackTime());
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [open, player, player.isPlaying]);

  // Subtle auto-dim toolbar when idle on pointer/touch
  const bumpControlsVisibility = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 4500);
  }, []);

  useEffect(() => {
    if (!open) return;
    bumpControlsVisibility();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeChordModal) setActiveChordModal(null);
        else if (wordPopover) setWordPopover(null);
        else if (studioEditorOpen) setStudioEditorOpen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    };
  }, [open, activeChordModal, wordPopover, studioEditorOpen, onClose, bumpControlsVisibility]);

  // Build karaoke lines from either local studio edit or player.lyrics
  const karaokeLines = useMemo(() => {
    if (!track) return [];
    const durSec = player.duration || track.duration || 180;
    if (localOverrideLines && localOverrideLines.length > 0) {
      return buildKaraokeLinesFromLyrics(
        {
          synced: localOverrideLines.map((l) => ({
            time: l.time,
            text: l.text,
          })),
          plain: localOverrideLines.map((l) => l.text).join('\n'),
        },
        durSec,
        track.id
      );
    }
    return buildKaraokeLinesFromLyrics(player.lyrics, durSec, track.id);
  }, [localOverrideLines, player.lyrics, player.duration, track]);

  const bilingualInputLines = useMemo(
    () => karaokeLines.map((l) => ({ time: l.startSec, text: l.text })),
    [karaokeLines]
  );

  const { lines: bilingualLines } = useBilingualLyrics(bilingualInputLines, {
    enabled: showTranslation || showPronunciation,
    showTranslation,
    showRomanization: showPronunciation,
    targetLang: 'id',
  });

  const detectedScript = useMemo(() => {
    for (const line of karaokeLines) {
      const s = detectLyricScript(line.text);
      if (s !== 'latin') return s;
    }
    return 'latin' as const;
  }, [karaokeLines]);

  const pronunciationLabel = useMemo(() => {
    if (!detectedScript || detectedScript === 'latin') return 'Cara Baca';
    return getPronunciationScriptLabel(detectedScript);
  }, [detectedScript]);

  const keyBpmInfo = useMemo(() => {
    if (!track) return null;
    return detectTrackKeyAndBpm(
      track.id,
      karaokeLines,
      player.duration || track.duration || 180
    );
  }, [karaokeLines, player.duration, track]);

  const effectiveTimeSec = computeEffectiveLyricTimeSec(liveTimeSec, player.lyricOffsetMs);
  const activeLineIdx = useMemo(
    () =>
      findActiveLyricIndex(
        karaokeLines.map((l) => ({ time: l.startSec, text: l.text })),
        effectiveTimeSec
      ),
    [karaokeLines, effectiveTimeSec]
  );

  if (!open || !track) return null;

  const displayTitle = cleanDisplayTrackTitle(track.title, track.artist);
  const singVocalPct = Math.round((player.dspPro?.vocalDucking ?? 0) * 100);
  const enhanceDialogueActive = Boolean(player.dspPro?.enhanceDialogueEnabled);
  const progressPct =
    player.duration > 0 ? Math.min(100, Math.max(0, (liveTimeSec / player.duration) * 100)) : 0;

  const handleAdjustOffset = (deltaMs: number) => {
    triggerHaptic(5);
    player.adjustLyricOffset(deltaMs);
    const nextSec = (player.lyricOffsetMs + deltaMs) / 1000;
    setTrackLyricOffsetSec(track.id, nextSec);
  };

  const handleResetOffset = () => {
    triggerHaptic(5);
    player.resetLyricOffset();
    setTrackLyricOffsetSec(track.id, 0);
  };

  const handleChangeSingVocalReducer = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, pct));
    player.updateDspPro({ vocalDucking: clamped / 100 });
  };

  const handleToggleEnhanceDialogue = () => {
    triggerHaptic(6);
    if (enhanceDialogueActive) {
      player.updateDspPro({ enhanceDialogueEnabled: false });
    } else {
      player.applyDspFxPreset('enhance-dialogue');
    }
  };

  const handleTapWord = (word: string, lineText: string) => {
    const lookup = lookupLyricWordMeaning(word);
    if (lookup) {
      setWordPopover({ lookup, lineText });
    }
  };

  const handleSaveWordToDeck = () => {
    if (!wordPopover) return;
    const next = saveVocabFlashcard({
      word: wordPopover.lookup.word,
      phonetic: wordPopover.lookup.phonetic,
      meaning: wordPopover.lookup.meaning,
      exampleLine: wordPopover.lineText,
      trackTitle: displayTitle,
      script: wordPopover.lookup.script,
    });
    setVocabDeck(next);
    setWordPopover(null);
  };

  const handleToggleCardLine = (idx: number) => {
    setSelectedCardIndices((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else if (next.size < 4) next.add(idx);
      return next;
    });
  };

  const handleConfirmCardSelection = () => {
    const chosen = Array.from(selectedCardIndices)
      .sort((a, b) => a - b)
      .map((i) => karaokeLines[i]?.text)
      .filter((t): t is string => Boolean(t));
    setSelectingForCard(false);
    setSelectedCardIndices(new Set());
    if (chosen.length === 0) return;
    setQuoteCardLines(chosen);
  };

  const handleSaveMoment = () => {
    const note = momentNote.trim() || karaokeLines[activeLineIdx]?.text || displayTitle;
    const saved = saveTimedMoment({
      trackId: track.id,
      title: displayTitle,
      artist: track.artist,
      positionSec: Math.round(liveTimeSec),
      note,
    });
    setMoments(getTrackTimedMoments(track.id));
    setMomentNote('');
    setMomentSheetOpen(false);
    onMomentsChanged?.();
    if (onShareMomentToDm) {
      // keep saved locally; user can share via button in moments list
      void saved;
    }
  };

  const handleApplyStudioLines = (
    editedLines: LyricLine[],
    origin: LyricOrigin,
    plainText?: string | null
  ) => {
    setLocalOverrideLines(editedLines);
    void saveUserTrackLyrics(track.id, player.duration || track.duration, {
      lines: editedLines,
      plainText: plainText ?? editedLines.map((l) => l.text).join('\n'),
      syncedRaw: null,
      origin,
      originLabel: 'Studio Lirik Pengguna',
      confidence: 'high',
      isSynced: editedLines.length > 0,
      isApproximate: false,
    });
    setStudioEditorOpen(false);
  };

  const handleManualLyricsSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = manualQuery.trim();
    if (!q) return;
    setManualSearching(true);
    try {
      await player.searchLyricsManual(q);
    } finally {
      setManualSearching(false);
    }
  };

  const studioInitialLines: LyricLine[] = karaokeLines.map((l) => ({
    time: l.startSec,
    text: l.text,
    words: l.words?.map((w) => ({
      word: w.word,
      startSec: w.startSec,
      endSec: w.endSec,
    })),
  }));

  const candidates = player.lyrics?.candidates ?? [];

  return (
    <motion.div
      key="rfx-lyrics-fullscreen-editorial"
      {...getElasticPlayerMotionProps(isReducedMotionPreferred())}
      onMouseMove={bumpControlsVisibility}
      onTouchStart={bumpControlsVisibility}
      role="dialog"
      aria-modal="true"
      aria-label={`Lirik layar penuh: ${displayTitle}`}
      className="fixed inset-0 z-[65] flex flex-col overflow-hidden bg-[#0B0F0C] text-white"
    >
      {/* 1. Adaptive Atmospheric Backdrop + Film Grain (pauses on batterySaver / reduced motion / AMOLED) */}
      <AdaptiveAmbientBackdrop
        ambientColor={player.ambientColor}
        amoledMode={amoledMode}
        batterySaver={batterySaver}
        isPlaying={player.isPlaying}
        coverUrl={track.artworkUrl ?? undefined}
      />

      {/* 2. Editorial Header: Cover Preview (Modern / Edge / Vinyl Matte) + Cleaned Title + Sleek Tonal Actions */}
      <header
        className="relative z-20 shrink-0 px-4 sm:px-6 pb-3 flex items-center justify-between gap-3"
        style={{ paddingTop: 'max(14px, env(safe-area-inset-top, 14px))' }}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {track.artworkUrl && (
            <div
              className={`shrink-0 overflow-hidden transition-all duration-300 ${
                coverMode === 'vinyl'
                  ? `w-12 h-12 rounded-full p-1.5 bg-[repeating-radial-gradient(circle_at_center,#171D19_0px,#171D19_2px,#0B0F0C_3px,#0B0F0C_5px)] border border-white/15 ${
                      player.isPlaying && !batterySaver ? 'animate-[spin_14s_linear_infinite]' : ''
                    }`
                  : coverMode === 'edge'
                    ? 'w-14 h-12 rounded-lg shadow-[0_10px_28px_rgba(0,0,0,0.55)]'
                    : 'w-12 h-12 rounded-xl border border-white/12 shadow-lg'
              }`}
            >
              <img
                src={track.artworkUrl}
                alt={displayTitle}
                className={`w-full h-full object-cover ${
                  coverMode === 'vinyl' ? 'rounded-full' : ''
                }`}
              />
            </div>
          )}

          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-white truncate">
              {displayTitle}
            </h2>
            <p className="text-xs text-white/65 truncate flex items-center gap-1.5">
              <span className="truncate">{track.artist}</span>
              {keyBpmInfo && (
                <span className="hidden sm:inline font-mono text-[10.5px] text-white/45">
                  · {keyBpmInfo.rootKey} · ~{keyBpmInfo.bpm} BPM
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Sleek Tonal Media Actions (Ganti Sumber / Simpan Offline / Kosakata / Tutup) */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              void player.playAlternateVersion();
            }}
            title="Ganti sumber audio alternatif"
            className="hidden sm:inline-flex h-8 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-medium text-white/80 hover:text-white items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Ganti Sumber</span>
          </button>

          {onDownloadTrack && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                if (!isOfflineSaved) onDownloadTrack(track);
              }}
              title={isOfflineSaved ? 'Tersimpan Offline' : 'Simpan Offline'}
              className={`hidden md:inline-flex h-8 px-2.5 rounded-xl text-[11px] font-medium items-center gap-1.5 transition-colors cursor-pointer ${
                isOfflineSaved
                  ? 'bg-[#C4F135]/16 text-[#C4F135]'
                  : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/80 hover:text-white'
              }`}
            >
              {isOfflineSaved ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
              <span>{isOfflineSaved ? 'Offline' : 'Simpan'}</span>
            </button>
          )}

          {vocabDeck.length > 0 && (
            <button
              type="button"
              onClick={() => setVocabDrawerOpen(true)}
              title="Kartu Kosakata Tersimpan"
              className="h-8 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-mono text-[#C4F135] inline-flex items-center gap-1 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{vocabDeck.length}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              onClose();
            }}
            aria-label="Tutup layar penuh lirik"
            className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* 3. Progressive Disclosure Tuner & Sync Toolbar */}
      <ProgressiveLyricToolbar
        expanded={tunerExpanded}
        onToggleExpanded={() => setTunerExpanded((v) => !v)}
        controlsVisible={controlsVisible}
        lyricOffsetMs={player.lyricOffsetMs}
        onAdjustOffset={handleAdjustOffset}
        onResetOffset={handleResetOffset}
        showChords={showChords}
        onToggleChords={() => setShowChords((v) => !v)}
        transpose={transpose}
        onChangeTranspose={(delta) =>
          setTranspose((prev) => clampTransposeSemitones(prev + delta))
        }
        capoFret={capoFret}
        onChangeCapoFret={setCapoFret}
        chordInstrument={chordInstrument}
        onChangeChordInstrument={setChordInstrument}
        keyBpmInfo={keyBpmInfo}
        singVocalReducer={singVocalPct}
        onChangeSingVocalReducer={handleChangeSingVocalReducer}
        enhanceDialogueActive={enhanceDialogueActive}
        onToggleEnhanceDialogue={handleToggleEnhanceDialogue}
        fontScale={fontScale}
        onChangeFontScale={(s) => {
          setFontScale(s);
          writeSafeStorage(PREF_FONT_KEY, s);
        }}
        textAlign={textAlign}
        onChangeTextAlign={(a) => {
          setTextAlign(a);
          writeSafeStorage(PREF_ALIGN_KEY, a);
        }}
        amoledMode={amoledMode}
        onToggleAmoledMode={() => {
          setAmoledMode((prev) => {
            const next = !prev;
            writeSafeStorage(PREF_AMOLED_KEY, next ? '1' : '0');
            return next;
          });
        }}
        coverMode={coverMode}
        onChangeCoverMode={(m) => {
          setCoverMode(m);
          writeSafeStorage(PREF_COVER_KEY, m);
        }}
        showTranslation={showTranslation}
        onToggleTranslation={() => setShowTranslation((v) => !v)}
        showPronunciation={showPronunciation}
        onTogglePronunciation={() => setShowPronunciation((v) => !v)}
        pronunciationLabel={pronunciationLabel}
        languageLearnMode={languageLearnMode}
        onToggleLanguageLearnMode={() => setLanguageLearnMode((v) => !v)}
        studyMode={studyMode}
        onToggleStudyMode={() => setStudyMode((v) => !v)}
        onOpenStudioEditor={() => setStudioEditorOpen(true)}
        onOpenVersionPicker={() => setVersionSheetOpen(true)}
        versionCount={candidates.length}
        onStartSelectForCard={() => {
          setSelectingForCard((v) => !v);
          setSelectedCardIndices(new Set());
        }}
        onPinMoment={() => setMomentSheetOpen(true)}
        onToggleBpmAutoScroll={() => setBpmAutoScroll((v) => !v)}
        bpmAutoScroll={bpmAutoScroll}
      />

      {/* Selection banner for Kartu Lirik */}
      {selectingForCard && (
        <div className="relative z-20 mx-4 sm:mx-6 mb-2 px-4 py-2.5 rounded-2xl bg-[#C4F135]/14 border border-[#C4F135]/40 flex items-center justify-between gap-3">
          <span className="text-xs text-white">
            Pilih hingga 4 baris lirik ({selectedCardIndices.size}/4 terpilih)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectingForCard(false);
                setSelectedCardIndices(new Set());
              }}
              className="h-8 px-3 rounded-xl bg-white/[0.08] text-xs text-white/80 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={selectedCardIndices.size === 0}
              onClick={handleConfirmCardSelection}
              className="h-8 px-3.5 rounded-xl bg-[#C4F135] text-[#0B0F0C] text-xs font-bold disabled:opacity-40 cursor-pointer"
            >
              Buat Kartu
            </button>
          </div>
        </div>
      )}

      {/* 4. Borderless Editorial Lyrics Canvas — Always 2-Column Split on Desktop (lg+) */}
      {(() => {
        const srHz = player.getAnalyserNode?.()?.context?.sampleRate;
        const srLabel =
          typeof srHz === 'number' && Number.isFinite(srHz) && srHz > 0
            ? `${(srHz / 1000).toFixed(srHz % 1000 === 0 ? 0 : 1)}kHz`
            : '48kHz';
        return (
        <div className="relative z-10 flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-12">
          {/* Desktop Left Column: Dark Editorial Cover, Real Audio Telemetry & #C4F135 Transport */}
          <aside className="hidden lg:flex lg:col-span-5 flex-col items-center justify-center px-10 py-8 border-r border-white/[0.08] bg-[#0B0F0C]/65 backdrop-blur-md">
            <div className="w-full max-w-[340px] space-y-6">
              <div className="aspect-square w-full rounded-2xl overflow-hidden bg-[#121713] border border-white/[0.10] shadow-2xl">
                <TrackArtwork
                  track={track}
                  extraDataSaver={batterySaver}
                  isOfflineSaved={isOfflineSaved}
                  isActive={player.isPlaying}
                  size="lg"
                  className="w-full h-full object-cover rounded-none"
                />
              </div>

              <div className="text-center space-y-1">
                <h2 className="font-display text-2xl font-bold tracking-tight text-[#F4F7F4] truncate">
                  {displayTitle}
                </h2>
                <p className="text-sm text-[#8E9690] truncate">{track.artist}</p>
                <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-[#636C66] tabular-nums pt-0.5">
                  {keyBpmInfo ? `${keyBpmInfo.rootKey} · ~${keyBpmInfo.bpm} BPM · ` : ''}
                  {srLabel} · GAPLESS
                </p>
              </div>

              {/* Desktop Scrub Bar (#C4F135) */}
              <div className="space-y-1.5">
                <div className="relative h-4 flex items-center">
                  <div className="w-full h-1 rounded-full bg-white/[0.12] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#C4F135] transition-[width] duration-100 ease-linear"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={player.duration || 100}
                    step={0.5}
                    value={Math.min(liveTimeSec, player.duration || 100)}
                    onChange={(e) => player.seekTo(parseFloat(e.target.value))}
                    aria-label="Geser posisi lagu desktop"
                    className="takt-range absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </div>
                <div className="flex items-center justify-between font-mono text-[11px] text-[#8E9690] tabular-nums">
                  <span>{formatDuration(liveTimeSec)}</span>
                  <span>{formatDuration(player.duration)}</span>
                </div>
              </div>

              {/* Desktop 5-Icon Transport Controls (Shuffle · Prev · #C4F135 Play · Next · Repeat) */}
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    player.toggleShuffle();
                  }}
                  aria-label="Mode acak"
                  aria-pressed={player.shuffle}
                  className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                    player.shuffle ? 'text-[#C4F135]' : 'text-[#8E9690] hover:text-[#F4F7F4]'
                  }`}
                >
                  <Shuffle className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    void player.prevTrack();
                  }}
                  aria-label="Lagu sebelumnya"
                  className="w-11 h-11 rounded-full bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] text-[#F4F7F4] flex items-center justify-center cursor-pointer transition-colors"
                >
                  <SkipBack className="w-5 h-5 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    void player.togglePlayPause();
                  }}
                  aria-label={player.isPlaying ? 'Jeda' : 'Putar'}
                  className="w-14 h-14 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] active:scale-95 transition-all flex items-center justify-center cursor-pointer"
                >
                  {player.isPlaying ? (
                    <Pause className="w-6 h-6 fill-current" />
                  ) : (
                    <Play className="w-6 h-6 fill-current ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    void player.nextTrack();
                  }}
                  aria-label="Lagu berikutnya"
                  className="w-11 h-11 rounded-full bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] text-[#F4F7F4] flex items-center justify-center cursor-pointer transition-colors"
                >
                  <SkipForward className="w-5 h-5 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    player.cycleRepeat();
                  }}
                  aria-label={`Ulang: ${player.repeat}`}
                  className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                    player.repeat !== 'off' ? 'text-[#C4F135]' : 'text-[#8E9690] hover:text-[#F4F7F4]'
                  }`}
                >
                  {player.repeat === 'one' ? (
                    <Repeat1 className="w-4 h-4" />
                  ) : (
                    <Repeat className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </aside>

          {/* Right Column (Desktop) / Main Stage (Mobile): Borderless Synced Lyrics & Chords */}
          <div className="lg:col-span-7 flex-1 min-h-0 flex flex-col">
            {player.lyricsLoading ? (
              <div className="relative z-10 flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
                <Sparkles className="w-7 h-7 text-[#C4F135] animate-pulse" />
                <p className="text-sm text-white/75">Mencari lirik sinkron untuk {displayTitle}…</p>
              </div>
            ) : karaokeLines.length === 0 ? (
              <div className="relative z-10 flex-1 flex flex-col items-center justify-center gap-4 px-6 text-center max-w-md mx-auto">
                <p className="font-display text-xl font-bold text-white/90">
                  {player.lyrics?.instrumental
                    ? 'Trek Instrumental'
                    : 'Lirik belum ditemukan untuk lagu ini'}
                </p>
                <p className="text-xs text-white/60 leading-relaxed">
                  {player.lyrics?.instrumental
                    ? 'Nikmati komposisi instrumental ini, atau buka Studio Lirik untuk menambahkan catatan sendiri.'
                    : 'Cari versi lirik secara manual atau tempel lirik di Studio Lirik (mendukung Tap-to-Sync & transkripsi lokal).'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVersionSheetOpen(true)}
                    className="h-9 px-4 rounded-xl bg-white/10 hover:bg-white/18 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Cari Manual</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudioEditorOpen(true)}
                    className="h-9 px-4 rounded-xl bg-[#C4F135] text-[#0B0F0C] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Buka Studio Lirik</span>
                  </button>
                </div>
              </div>
            ) : (
            <div className="relative z-10 flex-1 min-h-0 flex flex-col">
              <BorderlessLyricScroller
                lines={karaokeLines}
                bilingualLines={bilingualLines}
                activeLineIdx={activeLineIdx}
                effectiveTimeSec={effectiveTimeSec}
                fontScale={fontScale}
                textAlign={textAlign}
                showChords={showChords}
                transposeSemitones={transpose}
                capoFret={capoFret}
                showTranslation={showTranslation}
                showPronunciation={showPronunciation}
                studyMode={studyMode}
                languageLearnMode={languageLearnMode}
                selectingForCard={selectingForCard}
                selectedCardLineIndices={selectedCardIndices}
                bpmAutoScroll={bpmAutoScroll}
                bpmScrollPxPerSec={computeBpmAutoScrollPxPerSec(
                  keyBpmInfo?.bpm ?? 96,
                  Math.max(900, karaokeLines.length * 64),
                  player.duration || track.duration || 180
                )}
                isPlaying={player.isPlaying}
                onSeekToLine={(lineSec) => {
                  triggerHaptic(5);
                  const seekTarget = computeSeekTimeForLyricSec(lineSec, player.lyricOffsetMs);
                  player.seekTo(seekTarget);
                }}
                onSelectChord={(chordName) => setActiveChordModal(chordName)}
                onTapWord={handleTapWord}
                onToggleCardLine={handleToggleCardLine}
              />
            </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* 5. Mobile Dark Editorial Transport Footer (Desktop uses left split panel) */}
      <footer
        className="relative z-20 lg:hidden shrink-0 px-5 sm:px-8 pt-3 pb-5 bg-[#0F1410]/95 backdrop-blur-xl border-t border-white/[0.08]"
        style={{ paddingBottom: 'max(18px, env(safe-area-inset-bottom, 18px))' }}
      >
        <div className="w-full space-y-3">
          {/* Compact Active Lyric + Chord Peek Card */}
          {karaokeLines.length > 0 && karaokeLines[activeLineIdx] && (
            <div className="rounded-xl bg-[#121713] border border-white/[0.08] px-3.5 py-2 flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-[#F4F7F4] truncate">
                {karaokeLines[activeLineIdx].text}
              </p>
              {showChords && karaokeLines[activeLineIdx].chords && karaokeLines[activeLineIdx].chords!.length > 0 && (
                <span className="font-mono text-[10px] font-bold text-[#C4F135] bg-[#C4F135]/12 border border-[#C4F135]/30 px-2 py-0.5 rounded-md shrink-0">
                  {karaokeLines[activeLineIdx].chords!.slice(0, 3).join(' · ')}
                </span>
              )}
            </div>
          )}

          {/* Sleek hairline progress bar (#C4F135) */}
          <div className="space-y-1">
            <div className="relative h-4 flex items-center">
              <div className="w-full h-1 rounded-full bg-white/[0.12] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#C4F135] transition-[width] duration-100 ease-linear"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={player.duration || 100}
                step={0.5}
                value={Math.min(liveTimeSec, player.duration || 100)}
                onChange={(e) => player.seekTo(parseFloat(e.target.value))}
                aria-label="Geser posisi lagu"
                className="takt-range absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>
            <div className="flex items-center justify-between font-mono text-[10.5px] text-[#8E9690] tabular-nums">
              <span>{formatDuration(liveTimeSec)}</span>
              <span className="text-[10px] uppercase text-[#636C66]">
                {(() => {
                  const srHz = player.getAnalyserNode?.()?.context?.sampleRate;
                  return typeof srHz === 'number' && Number.isFinite(srHz) && srHz > 0
                    ? `${(srHz / 1000).toFixed(srHz % 1000 === 0 ? 0 : 1)}kHz · GAPLESS`
                    : '48kHz · GAPLESS';
                })()}
              </span>
              <span>{formatDuration(player.duration)}</span>
            </div>
          </div>

          <div className="flex items-center justify-center gap-6">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                void player.prevTrack();
              }}
              aria-label="Lagu sebelumnya"
              className="w-10 h-10 rounded-full bg-[#121713] border border-white/[0.08] text-[#F4F7F4] flex items-center justify-center cursor-pointer"
            >
              <SkipBack className="w-5 h-5 fill-current" />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                void player.togglePlayPause();
              }}
              aria-label={player.isPlaying ? 'Jeda' : 'Putar'}
              className="w-13 h-13 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] active:scale-95 transition-all flex items-center justify-center cursor-pointer"
            >
              {player.isPlaying ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                void player.nextTrack();
              }}
              aria-label="Lagu berikutnya"
              className="w-10 h-10 rounded-full bg-[#121713] border border-white/[0.08] text-[#F4F7F4] flex items-center justify-center cursor-pointer"
            >
              <SkipForward className="w-5 h-5 fill-current" />
            </button>
          </div>
        </div>
      </footer>

      {/* Interactive Chord Diagram Modal (Guitar / Ukulele / Piano) */}
      <ChordDiagramModal
        chordName={activeChordModal}
        instrument={chordInstrument}
        onChangeInstrument={setChordInstrument}
        keyBpmInfo={keyBpmInfo}
        capoFret={capoFret}
        onClose={() => setActiveChordModal(null)}
      />

      {/* Tap-Word Vocabulary Popover */}
      <AnimatePresence>
        {wordPopover && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="fixed inset-x-4 bottom-24 z-[74] max-w-sm mx-auto rounded-2xl bg-[#0F1410]/96 border border-white/15 p-4 backdrop-blur-xl shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-base font-bold text-[#C4F135]">{wordPopover.lookup.word}</p>
                {wordPopover.lookup.phonetic && (
                  <p className="text-xs font-mono text-white/60">{wordPopover.lookup.phonetic}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setWordPopover(null)}
                aria-label="Tutup arti kata"
                className="w-7 h-7 rounded-full bg-white/[0.08] flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="mt-2 text-sm text-white/90">{wordPopover.lookup.meaning}</p>
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={handleSaveWordToDeck}
                className="h-8 px-3 rounded-xl bg-[#C4F135] text-[#0B0F0C] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>Simpan ke Kartu Kosakata</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Saved Vocabulary Flashcards Drawer */}
      {vocabDrawerOpen && (
        <div
          className="fixed inset-0 z-[74] bg-black/72 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setVocabDrawerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[75vh] flex flex-col rounded-3xl bg-[#0F1410] border border-white/14 p-5"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-base font-bold">
                Kartu Kosakata ({vocabDeck.length})
              </h3>
              <button
                type="button"
                onClick={() => setVocabDrawerOpen(false)}
                className="w-8 h-8 rounded-full bg-white/[0.08] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-2 no-scrollbar">
              {vocabDeck.map((card) => (
                <div
                  key={card.id}
                  className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-3 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#C4F135]">{card.word}</p>
                    {card.phonetic && (
                      <p className="text-[11px] font-mono text-white/55">{card.phonetic}</p>
                    )}
                    <p className="text-xs text-white/85 mt-0.5">{card.meaning}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setVocabDeck(deleteVocabFlashcard(card.id))}
                    aria-label={`Hapus kosakata ${card.word}`}
                    className="w-7 h-7 rounded-lg text-white/45 hover:text-rose-400 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Version Switcher & Manual Search Sheet */}
      {versionSheetOpen && (
        <div
          className="fixed inset-0 z-[74] bg-black/72 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setVersionSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[#0F1410] border border-white/14 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ListFilter className="w-4 h-4 text-[#C4F135]" />
                <h3 className="font-display text-base font-bold">Cari &amp; Pilih Versi Lirik</h3>
              </div>
              <button
                type="button"
                onClick={() => setVersionSheetOpen(false)}
                className="w-8 h-8 rounded-full bg-white/[0.08] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleManualLyricsSearch} className="flex items-center gap-2">
              <input
                type="text"
                value={manualQuery}
                onChange={(e) => setManualQuery(e.target.value)}
                placeholder="Judul lagu / artis..."
                className="flex-1 h-9 rounded-xl bg-black/50 border border-white/15 px-3 text-xs text-white"
              />
              <button
                type="submit"
                disabled={manualSearching}
                className="h-9 px-3.5 rounded-xl bg-[#C4F135] text-[#0B0F0C] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {manualSearching ? 'Mencari…' : 'Cari'}
              </button>
            </form>

            {candidates.length > 0 && (
              <div className="max-h-60 overflow-y-auto space-y-1.5 no-scrollbar">
                {candidates.map((cand, idx) => (
                  <button
                    key={`${cand.trackName}-${idx}`}
                    type="button"
                    onClick={() => {
                      player.selectLyricsCandidate(idx);
                      setVersionSheetOpen(false);
                    }}
                    className="w-full text-left rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.07] px-3 py-2.5 cursor-pointer"
                  >
                    <p className="text-xs font-semibold text-white truncate">{cand.trackName}</p>
                    <p className="text-[11px] text-white/55 truncate">
                      {cand.artistName} · {cand.syncedLyrics ? 'Sinkron' : 'Teks Polos'}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Timed Moment Pin Sheet */}
      {momentSheetOpen && (
        <div
          className="fixed inset-0 z-[74] bg-black/72 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setMomentSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[#0F1410] border border-white/14 p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">
                Pin Momen @ {formatDuration(liveTimeSec)}
              </h3>
              <button
                type="button"
                onClick={() => setMomentSheetOpen(false)}
                className="w-8 h-8 rounded-full bg-white/[0.08] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={momentNote}
              onChange={(e) => setMomentNote(e.target.value)}
              placeholder={karaokeLines[activeLineIdx]?.text || 'Catatan momen lirik…'}
              className="w-full h-10 rounded-xl bg-black/50 border border-white/15 px-3 text-xs text-white"
            />
            <button
              type="button"
              onClick={handleSaveMoment}
              className="w-full h-9 rounded-xl bg-[#C4F135] text-[#0B0F0C] text-xs font-bold cursor-pointer"
            >
              Simpan Pin Momen
            </button>
            {moments.length > 0 && (
              <div className="max-h-44 overflow-y-auto space-y-1.5 pt-2 border-t border-white/10 no-scrollbar">
                {moments.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl bg-white/[0.04] px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        player.seekTo(m.positionSec);
                        setMomentSheetOpen(false);
                      }}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <p className="text-[10.5px] font-mono text-[#C4F135]">
                        {formatDuration(m.positionSec)}
                      </p>
                      <p className="text-xs text-white/85 truncate">{m.note}</p>
                    </button>
                    {onShareMomentToDm && (
                      <button
                        type="button"
                        onClick={() => onShareMomentToDm(m)}
                        aria-label="Kirim momen ke DM"
                        className="w-7 h-7 rounded-lg bg-white/[0.06] text-white/75 hover:text-[#C4F135] flex items-center justify-center cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        deleteTimedMoment(m.id);
                        setMoments(getTrackTimedMoments(track.id));
                        onMomentsChanged?.();
                      }}
                      aria-label="Hapus momen"
                      className="w-7 h-7 rounded-lg text-white/45 hover:text-rose-400 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Studio Lyrics Editor Modal (Tap-to-Sync, Import/Export LRC/SRT/VTT/TTML, Printable View, Whisper WebGPU) */}
      <StudioLyricsEditorModal
        open={studioEditorOpen}
        initialMode={karaokeLines.length > 0 ? 'editor' : 'tap'}
        trackTitle={displayTitle}
        artist={track.artist}
        clipStartSec={0}
        clipEndSec={player.duration || track.duration || 180}
        lines={studioInitialLines}
        origin={localOverrideLines ? 'manual' : 'lrclib-synced'}
        isUserEdited={Boolean(localOverrideLines)}
        hasAutoSource={Boolean(player.lyrics)}
        playback={{
          isPlaying: player.isPlaying,
          getPlaybackTime: player.getPlaybackTime,
          seekTo: player.seekTo,
          togglePlayPause: player.togglePlayPause,
          getActiveAudioUrl: player.getActiveAudioUrl,
        }}
        onApply={handleApplyStudioLines}
        onResetToSource={() => {
          setLocalOverrideLines(null);
          setStudioEditorOpen(false);
        }}
        onClose={() => setStudioEditorOpen(false)}
      />

      {/* Aesthetic Lyric Quote Card Modal */}
      {quoteCardLines && (
        <LyricQuoteCardModal
          open={Boolean(quoteCardLines)}
          track={track}
          lines={quoteCardLines}
          ambientColor={player.ambientColor}
          onClose={() => setQuoteCardLines(null)}
          onOpenFullStudio={
            onCreateLyricCard
              ? (lines) => {
                  setQuoteCardLines(null);
                  onCreateLyricCard(lines);
                }
              : undefined
          }
        />
      )}
    </motion.div>
  );
};
