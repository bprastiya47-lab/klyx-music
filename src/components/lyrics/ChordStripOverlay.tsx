import React from 'react';
import { Guitar, Music2, Piano, X } from 'lucide-react';
import {
  computeCapoChords,
  getGuitarChordDiagram,
  getUkuleleChordDiagram,
  transposeChord,
  type TrackKeyBpmInfo,
} from '../../services/lyricsAndChords';
import { getPianoChordDiagram } from '../../features/v9/learning/chordAndLanguageTrainer';
import {
  GuitarChordDiagramSvg,
  PianoChordDiagramSvg,
  UkuleleChordDiagramSvg,
  type ChordInstrumentType,
} from '../../features/v9/learning/PianoChordDiagramSvg';

export interface ChordStripInlineProps {
  chords: readonly string[];
  transposeSemitones: number;
  capoFret: number;
  isActiveLine: boolean;
  onSelectChord: (chordName: string) => void;
}

/**
 * Compact, borderless chord strip floating cleanly above each lyric line.
 * Applies transpose (-6..+6) and optional Capo shape transposition.
 */
export const ChordStripInline: React.FC<ChordStripInlineProps> = ({
  chords,
  transposeSemitones,
  capoFret,
  isActiveLine,
  onSelectChord,
}) => {
  if (!chords.length) return null;

  const transposed = chords.map((ch) => transposeChord(ch, transposeSemitones));
  const rendered = capoFret > 0 ? computeCapoChords(transposed, capoFret) : transposed;

  return (
    <div
      className={`mb-1.5 flex flex-wrap items-center gap-1.5 ${
        isActiveLine ? 'opacity-100' : 'opacity-65'
      }`}
    >
      {rendered.map((chord, idx) => (
        <button
          key={`${chord}-${idx}`}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelectChord(chord);
          }}
          title={`Lihat diagram akor ${chord}`}
          className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-bold tracking-tight border transition-colors cursor-pointer ${
            isActiveLine
              ? 'bg-[#C4F135]/14 border-[#C4F135]/35 text-[#C4F135] hover:bg-[#C4F135]/24'
              : 'bg-[#121713] border-white/[0.08] text-[#8E9690] hover:bg-[#171D19] hover:text-[#F4F7F4]'
          }`}
        >
          {chord}
        </button>
      ))}
    </div>
  );
};

export interface ChordDiagramModalProps {
  chordName: string | null;
  instrument: ChordInstrumentType;
  onChangeInstrument: (instrument: ChordInstrumentType) => void;
  keyBpmInfo?: TrackKeyBpmInfo | null;
  capoFret?: number;
  onClose: () => void;
}

/**
 * Interactive Guitar / Ukulele / Piano chord diagram overlay opened when tapping any chord badge.
 */
export const ChordDiagramModal: React.FC<ChordDiagramModalProps> = ({
  chordName,
  instrument,
  onChangeInstrument,
  keyBpmInfo,
  capoFret = 0,
  onClose,
}) => {
  if (!chordName) return null;

  const guitarDiagram = getGuitarChordDiagram(chordName);
  const ukuleleDiagram = getUkuleleChordDiagram(chordName);
  const pianoDiagram = getPianoChordDiagram(chordName);

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/72 backdrop-blur-md p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Diagram akor ${chordName}`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl bg-[#0F1410] border border-white/[0.08] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.8)]"
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <p className="text-[10.5px] font-mono uppercase tracking-[0.16em] text-[#8E9690]">
              Diagram Akor
            </p>
            <h3 className="text-2xl font-display font-bold text-[#C4F135] mt-0.5">
              {chordName}
            </h3>
            {keyBpmInfo && (
              <p className="text-[11px] font-mono tabular-nums text-[#8E9690] mt-1">
                Kunci {keyBpmInfo.rootKey} · ~{keyBpmInfo.bpm} BPM
                {capoFret > 0 ? ` · Capo Fret ${capoFret}` : ''}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup diagram akor"
            className="w-9 h-9 rounded-full bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Instrument switcher: Guitar · Ukulele · Piano */}
        <div
          role="tablist"
          aria-label="Pilih instrumen diagram akor"
          className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#0B0F0C] border border-white/[0.08] mb-4"
        >
          {(
            [
              ['guitar', 'Gitar', Guitar],
              ['ukulele', 'Ukulele', Music2],
              ['piano', 'Piano', Piano],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = instrument === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeInstrument(id)}
                className={`h-9 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#C4F135] text-[#0B0F0C] font-bold'
                    : 'text-[#8E9690] hover:text-[#F4F7F4] hover:bg-[#121713]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col items-center justify-center rounded-2xl bg-[#121713] border border-white/[0.08] py-4 px-3">
          {instrument === 'guitar' && <GuitarChordDiagramSvg diagram={guitarDiagram} />}
          {instrument === 'ukulele' && <UkuleleChordDiagramSvg diagram={ukuleleDiagram} />}
          {instrument === 'piano' && <PianoChordDiagramSvg diagram={pianoDiagram} />}
        </div>

        <p className="mt-3 text-[11px] text-white/55 text-center leading-relaxed">
          {instrument === 'guitar' &&
            `Senar E-A-D-G-B-e · ${guitarDiagram.barre ? `Barre fret ${guitarDiagram.baseFret}` : 'Posisi terbuka'}`}
          {instrument === 'ukulele' &&
            `Tuning standar G-C-E-A · Fret dasar ${ukuleleDiagram.baseFret}`}
          {instrument === 'piano' && `Tuts aktif: ${pianoDiagram.noteLabels.join(' – ')}`}
        </p>
      </div>
    </div>
  );
};
