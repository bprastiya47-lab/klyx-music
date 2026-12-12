import React from 'react';
import {
  AlignCenter,
  AlignLeft,
  BookOpen,
  Disc3,
  Edit3,
  Globe,
  Guitar,
  Image as ImageIcon,
  Languages,
  ListChecks,
  Mic2,
  Moon,
  Pin,
  Radio,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Type,
  X,
} from 'lucide-react';
import type { ChordInstrumentType } from '../../features/v9/learning/PianoChordDiagramSvg';
import type { TrackKeyBpmInfo } from '../../services/lyricsAndChords';

export type LyricFontScale = 'sm' | 'md' | 'lg' | 'xl';
export type LyricTextAlign = 'left' | 'center';
export type CoverDisplayMode = 'modern' | 'edge' | 'vinyl';

export interface ProgressiveLyricToolbarProps {
  /** Whether the expanded Tuner & Sync drawer is open */
  expanded: boolean;
  onToggleExpanded: () => void;
  /** Subtle reveal flag controlled by pointer/touch activity */
  controlsVisible: boolean;
  // Sync offset
  lyricOffsetMs: number;
  onAdjustOffset: (deltaMs: number) => void;
  onResetOffset: () => void;
  // Chords, Transpose & Capo
  showChords: boolean;
  onToggleChords: () => void;
  transpose: number;
  onChangeTranspose: (delta: number) => void;
  capoFret: number;
  onChangeCapoFret: (fret: number) => void;
  chordInstrument: ChordInstrumentType;
  onChangeChordInstrument: (inst: ChordInstrumentType) => void;
  keyBpmInfo?: TrackKeyBpmInfo | null;
  // Sing Mode (vocal reducer 0..100%)
  singVocalReducer: number;
  onChangeSingVocalReducer: (pct: number) => void;
  // Enhance Dialogue toggle
  enhanceDialogueActive?: boolean;
  onToggleEnhanceDialogue?: () => void;
  // Typography, Layout & Focus
  fontScale: LyricFontScale;
  onChangeFontScale: (scale: LyricFontScale) => void;
  textAlign: LyricTextAlign;
  onChangeTextAlign: (align: LyricTextAlign) => void;
  amoledMode: boolean;
  onToggleAmoledMode: () => void;
  coverMode: CoverDisplayMode;
  onChangeCoverMode: (mode: CoverDisplayMode) => void;
  // Bilingual / Language / Learning / Actions
  showTranslation: boolean;
  onToggleTranslation: () => void;
  showPronunciation: boolean;
  onTogglePronunciation: () => void;
  pronunciationLabel?: string | null;
  languageLearnMode: boolean;
  onToggleLanguageLearnMode: () => void;
  studyMode: boolean;
  onToggleStudyMode: () => void;
  // Quick studio actions
  onOpenStudioEditor?: () => void;
  onOpenVersionPicker?: () => void;
  versionCount?: number;
  onStartSelectForCard?: () => void;
  onPinMoment?: () => void;
  onToggleBpmAutoScroll?: () => void;
  bpmAutoScroll?: boolean;
}

function formatOffsetSeconds(ms: number): string {
  const sec = ms / 1000;
  return `${sec >= 0 ? '+' : ''}${sec.toFixed(1)}s`;
}

/**
 * Progressive-disclosure Tuner & Sync toolbar for Fullscreen Lyrics.
 * Keeps the primary reading canvas borderless and serene; technical controls
 * (sync offset, transpose/capo, Sing Mode vocal reducer, font size, AMOLED, cover style)
 * unfold cleanly only when the user taps "Tuner & Sync".
 */
export const ProgressiveLyricToolbar: React.FC<ProgressiveLyricToolbarProps> = ({
  expanded,
  onToggleExpanded,
  controlsVisible,
  lyricOffsetMs,
  onAdjustOffset,
  onResetOffset,
  showChords,
  onToggleChords,
  transpose,
  onChangeTranspose,
  capoFret,
  onChangeCapoFret,
  chordInstrument,
  onChangeChordInstrument,
  keyBpmInfo,
  singVocalReducer,
  onChangeSingVocalReducer,
  enhanceDialogueActive = false,
  onToggleEnhanceDialogue,
  fontScale,
  onChangeFontScale,
  textAlign,
  onChangeTextAlign,
  amoledMode,
  onToggleAmoledMode,
  coverMode,
  onChangeCoverMode,
  showTranslation,
  onToggleTranslation,
  showPronunciation,
  onTogglePronunciation,
  pronunciationLabel,
  languageLearnMode,
  onToggleLanguageLearnMode,
  studyMode,
  onToggleStudyMode,
  onOpenStudioEditor,
  onOpenVersionPicker,
  versionCount = 0,
  onStartSelectForCard,
  onPinMoment,
  onToggleBpmAutoScroll,
  bpmAutoScroll = false,
}) => {
  const hasActiveTuning =
    lyricOffsetMs !== 0 ||
    showChords ||
    singVocalReducer > 0 ||
    amoledMode ||
    showTranslation ||
    showPronunciation ||
    languageLearnMode ||
    studyMode;

  return (
    <div
      className={`relative z-20 transition-opacity duration-300 ${
        controlsVisible || expanded ? 'opacity-100' : 'opacity-45 hover:opacity-100'
      }`}
    >
      {/* Compact single-row floating trigger strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={onToggleExpanded}
            aria-expanded={expanded}
            aria-label="Buka atau tutup Tuner dan Sinkronisasi Lirik"
            className={`h-8 px-3 rounded-xl text-[11.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
              expanded || hasActiveTuning
                ? 'bg-[#C4F135]/18 text-[#C4F135] border border-[#C4F135]/40'
                : 'bg-white/[0.06] text-white/85 hover:bg-white/[0.12] border border-white/[0.08]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Tuner &amp; Sync</span>
            {lyricOffsetMs !== 0 && (
              <span className="font-mono text-[10px] opacity-85">
                ({formatOffsetSeconds(lyricOffsetMs)})
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleTranslation}
            aria-pressed={showTranslation}
            className={`h-8 px-2.5 rounded-xl text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
              showTranslation
                ? 'bg-white/18 text-white'
                : 'bg-white/[0.05] text-white/70 hover:text-white hover:bg-white/[0.1]'
            }`}
          >
            <Languages className="w-3.5 h-3.5" />
            <span>Terjemahan</span>
          </button>

          <button
            type="button"
            onClick={onTogglePronunciation}
            aria-pressed={showPronunciation}
            className={`h-8 px-2.5 rounded-xl text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
              showPronunciation
                ? 'bg-white/18 text-white'
                : 'bg-white/[0.05] text-white/70 hover:text-white hover:bg-white/[0.1]'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{pronunciationLabel || 'Cara Baca'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleChords}
            aria-pressed={showChords}
            className={`h-8 px-2.5 rounded-xl text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
              showChords
                ? 'bg-[#C4F135]/20 text-[#C4F135]'
                : 'bg-white/[0.05] text-white/70 hover:text-white hover:bg-white/[0.1]'
            }`}
          >
            <Guitar className="w-3.5 h-3.5" />
            <span>
              Akor{keyBpmInfo ? ` ${keyBpmInfo.rootKey}` : ''}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenStudioEditor && (
            <button
              type="button"
              onClick={onOpenStudioEditor}
              title="Editor Lirik & Tap-to-Sync"
              className="h-8 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white/80 hover:text-white text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Studio Lirik</span>
            </button>
          )}
          {onStartSelectForCard && (
            <button
              type="button"
              onClick={onStartSelectForCard}
              title="Buat Kartu Lirik Estetik"
              className="h-8 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white/80 hover:text-white text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Kartu Lirik</span>
            </button>
          )}
        </div>
      </div>

      {/* Expandable Progressive Disclosure Drawer */}
      {expanded && (
        <div
          role="region"
          aria-label="Panel Tuner, Sinkronisasi, Akor, dan Tipografi Lirik"
          className="mx-4 sm:mx-6 mb-3 rounded-2xl bg-[#0C100E]/88 backdrop-blur-2xl border border-white/[0.11] p-3.5 sm:p-4 shadow-[0_18px_48px_rgba(0,0,0,0.65)] space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
            <div className="flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-[#C4F135]" />
              <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-white/75">
                Tuner &amp; Pengaturan Lirik
              </span>
            </div>
            <button
              type="button"
              onClick={onToggleExpanded}
              aria-label="Tutup panel Tuner"
              className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-white/70 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {/* 1. Sync Calibration (-0.5s / Sync / +0.5s) */}
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-white/65">
                <span>Sinkronisasi Waktu</span>
                <span className="font-mono text-[#C4F135]">
                  {formatOffsetSeconds(lyricOffsetMs)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onAdjustOffset(-500)}
                  className="flex-1 h-8 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-xs font-mono font-semibold text-white cursor-pointer"
                >
                  -0.5s
                </button>
                <button
                  type="button"
                  onClick={onResetOffset}
                  title="Reset ke 0.0s"
                  className="h-8 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] text-xs font-mono text-white/80 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>0.0s</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAdjustOffset(500)}
                  className="flex-1 h-8 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-xs font-mono font-semibold text-white cursor-pointer"
                >
                  +0.5s
                </button>
              </div>
            </div>

            {/* 2. Sing Mode (Vocal Reducer) & Enhance Dialogue */}
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-white/65">
                <span className="inline-flex items-center gap-1.5">
                  <Mic2 className="w-3.5 h-3.5 text-[#C4F135]" />
                  <span>Mode Nyanyi (Vokal)</span>
                </span>
                <span className="font-mono text-[#C4F135]">
                  {singVocalReducer > 0 ? `-${singVocalReducer}%` : 'Normal'}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={singVocalReducer}
                onChange={(e) => onChangeSingVocalReducer(Number(e.target.value))}
                aria-label="Level peredam vokal Mode Nyanyi"
                className="takt-range w-full"
              />
              {onToggleEnhanceDialogue && (
                <button
                  type="button"
                  onClick={onToggleEnhanceDialogue}
                  aria-pressed={enhanceDialogueActive}
                  className={`w-full h-7 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    enhanceDialogueActive
                      ? 'bg-[#C4F135]/20 text-[#C4F135] border border-[#C4F135]/40'
                      : 'bg-white/[0.05] text-white/75 hover:bg-white/[0.1]'
                  }`}
                >
                  <Radio className="w-3 h-3" />
                  <span>Perjelas Dialog (Podcast)</span>
                </button>
              )}
            </div>

            {/* 3. Chords, Transpose (-6..+6), Capo & Instrument */}
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-white/65">
                <span>Akor · Transpose &amp; Capo</span>
                <span className="font-mono text-white/80">
                  {transpose >= 0 ? `+${transpose}` : transpose} · Capo {capoFret}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeTranspose(-1)}
                  disabled={transpose <= -6}
                  aria-label="Turunkan nada"
                  className="h-7 px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] disabled:opacity-35 text-xs font-mono font-bold text-white cursor-pointer"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTranspose(1)}
                  disabled={transpose >= 6}
                  aria-label="Naikkan nada"
                  className="h-7 px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] disabled:opacity-35 text-xs font-mono font-bold text-white cursor-pointer"
                >
                  +
                </button>
                <select
                  aria-label="Pilih posisi Capo"
                  value={capoFret}
                  onChange={(e) => onChangeCapoFret(Number(e.target.value))}
                  className="h-7 flex-1 rounded-lg bg-black/50 border border-white/12 px-2 text-[11px] font-mono text-white"
                >
                  {[0, 1, 2, 3, 4, 5, 6, 7].map((fret) => (
                    <option key={fret} value={fret}>
                      {fret === 0 ? 'Tanpa Capo' : `Capo Fret ${fret}`}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Pilih instrumen diagram akor"
                  value={chordInstrument}
                  onChange={(e) => onChangeChordInstrument(e.target.value as ChordInstrumentType)}
                  className="h-7 rounded-lg bg-black/50 border border-white/12 px-2 text-[11px] text-white"
                >
                  <option value="guitar">Gitar</option>
                  <option value="ukulele">Ukulele</option>
                  <option value="piano">Piano</option>
                </select>
              </div>
            </div>
          </div>

          {/* Row 2: Typography Size, Alignment, Cover Mode & Focus Modes */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.07]">
            {/* Font scale */}
            <div className="inline-flex items-center gap-1 rounded-xl bg-white/[0.04] p-1">
              <Type className="w-3.5 h-3.5 text-white/50 ml-1.5 mr-0.5" />
              {(
                [
                  ['sm', 'Kecil'],
                  ['md', 'Sedang'],
                  ['lg', 'Besar'],
                  ['xl', 'Ekstra'],
                ] as const
              ).map(([size, label]) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => onChangeFontScale(size)}
                  className={`h-7 px-2 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                    fontScale === size
                      ? 'bg-[#C4F135] text-[#080B09] font-bold'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Alignment + AMOLED */}
            <div className="inline-flex items-center gap-1.5">
              <div className="inline-flex items-center rounded-xl bg-white/[0.04] p-1">
                <button
                  type="button"
                  onClick={() => onChangeTextAlign('left')}
                  aria-label="Rata kiri"
                  className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer ${
                    textAlign === 'left'
                      ? 'bg-white/18 text-white'
                      : 'text-white/55 hover:text-white'
                  }`}
                >
                  <AlignLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTextAlign('center')}
                  aria-label="Rata tengah"
                  className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer ${
                    textAlign === 'center'
                      ? 'bg-white/18 text-white'
                      : 'text-white/55 hover:text-white'
                  }`}
                >
                  <AlignCenter className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={onToggleAmoledMode}
                aria-pressed={amoledMode}
                className={`h-8 px-2.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  amoledMode
                    ? 'bg-white text-black'
                    : 'bg-white/[0.05] text-white/75 hover:text-white'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>AMOLED #000</span>
              </button>
            </div>

            {/* Cover Display Mode */}
            <div className="inline-flex items-center gap-1 rounded-xl bg-white/[0.04] p-1">
              {(
                [
                  ['modern', 'Modern', ImageIcon],
                  ['edge', 'Edge', Sparkles],
                  ['vinyl', 'Vinyl Matte', Disc3],
                ] as const
              ).map(([mode, label, Icon]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onChangeCoverMode(mode)}
                  className={`h-7 px-2 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                    coverMode === mode
                      ? 'bg-white/18 text-white font-semibold'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Row 3: Learning, Memory Pin, BPM Auto-Scroll & Version Switcher */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <button
              type="button"
              onClick={onToggleLanguageLearnMode}
              aria-pressed={languageLearnMode}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                languageLearnMode
                  ? 'bg-[#C4F135]/20 text-[#C4F135]'
                  : 'bg-white/[0.05] text-white/70 hover:text-white'
              }`}
            >
              <BookOpen className="w-3 h-3" />
              <span>Belajar Kosakata</span>
            </button>

            <button
              type="button"
              onClick={onToggleStudyMode}
              aria-pressed={studyMode}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                studyMode
                  ? 'bg-white/18 text-white'
                  : 'bg-white/[0.05] text-white/70 hover:text-white'
              }`}
            >
              <span>Berdampingan</span>
            </button>

            {onToggleBpmAutoScroll && (
              <button
                type="button"
                onClick={onToggleBpmAutoScroll}
                aria-pressed={bpmAutoScroll}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  bpmAutoScroll
                    ? 'bg-[#C4F135]/20 text-[#C4F135]'
                    : 'bg-white/[0.05] text-white/70 hover:text-white'
                }`}
              >
                <span>Gulir BPM</span>
              </button>
            )}

            {onPinMoment && (
              <button
                type="button"
                onClick={onPinMoment}
                className="h-7 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] text-[11px] font-medium text-white/75 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Pin className="w-3 h-3" />
                <span>Pin Momen</span>
              </button>
            )}

            {onOpenVersionPicker && versionCount > 1 && (
              <button
                type="button"
                onClick={onOpenVersionPicker}
                className="h-7 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] text-[11px] font-medium text-white/75 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ListChecks className="w-3 h-3" />
                <span>Versi Lirik ({versionCount})</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
