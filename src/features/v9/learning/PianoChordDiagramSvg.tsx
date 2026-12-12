import React from 'react';
import type { PianoChordDiagram } from './chordAndLanguageTrainer';

const WHITE_KEYS_2_OCT: ReadonlyArray<{ semi: number; note: string }> = [
  { semi: 0, note: 'C' },
  { semi: 2, note: 'D' },
  { semi: 4, note: 'E' },
  { semi: 5, note: 'F' },
  { semi: 7, note: 'G' },
  { semi: 9, note: 'A' },
  { semi: 11, note: 'B' },
  { semi: 12, note: 'C' },
  { semi: 14, note: 'D' },
  { semi: 16, note: 'E' },
  { semi: 17, note: 'F' },
  { semi: 19, note: 'G' },
  { semi: 21, note: 'A' },
  { semi: 23, note: 'B' },
];

const BLACK_KEYS_2_OCT: ReadonlyArray<{ semi: number; whiteIndexLeft: number }> = [
  { semi: 1, whiteIndexLeft: 0 },
  { semi: 3, whiteIndexLeft: 1 },
  { semi: 6, whiteIndexLeft: 3 },
  { semi: 8, whiteIndexLeft: 4 },
  { semi: 10, whiteIndexLeft: 5 },
  { semi: 13, whiteIndexLeft: 7 },
  { semi: 15, whiteIndexLeft: 8 },
  { semi: 18, whiteIndexLeft: 10 },
  { semi: 20, whiteIndexLeft: 11 },
  { semi: 22, whiteIndexLeft: 12 },
];

export const PianoChordDiagramSvg: React.FC<{ diagram: PianoChordDiagram }> = ({ diagram }) => {
  const keyW = 18;
  const keyH = 82;
  const blackW = 11;
  const blackH = 50;
  const pad = 8;
  const totalW = pad * 2 + WHITE_KEYS_2_OCT.length * keyW;
  const totalH = keyH + 28;
  const active = new Set(diagram.activeSemitones);

  return (
    <div className="space-y-1.5">
      <svg
        viewBox={`0 0 ${totalW} ${totalH}`}
        className="w-full max-w-[268px] h-28 mx-auto select-none"
        role="img"
        aria-label={`Diagram tuts piano chord ${diagram.chordName}`}
      >
        {/* White keys */}
        {WHITE_KEYS_2_OCT.map((wk, idx) => {
          const isPressed = active.has(wk.semi);
          const x = pad + idx * keyW;
          return (
            <g key={`wk-${wk.semi}`}>
              <rect
                x={x + 0.6}
                y={6}
                width={keyW - 1.2}
                height={keyH}
                rx={3}
                fill={isPressed ? '#C4F135' : '#F4F7F4'}
                stroke="#0B0F0C"
                strokeWidth={1.1}
              />
              {isPressed && (
                <circle
                  cx={x + keyW / 2}
                  cy={keyH - 8}
                  r={3.5}
                  fill="#0B0F0C"
                />
              )}
            </g>
          );
        })}

        {/* Black keys */}
        {BLACK_KEYS_2_OCT.map((bk) => {
          const isPressed = active.has(bk.semi);
          const x = pad + (bk.whiteIndexLeft + 1) * keyW - blackW / 2;
          return (
            <g key={`bk-${bk.semi}`}>
              <rect
                x={x}
                y={6}
                width={blackW}
                height={blackH}
                rx={2.2}
                fill={isPressed ? '#C4F135' : '#111612'}
                stroke="#060907"
                strokeWidth={1}
              />
              {isPressed && (
                <circle
                  cx={x + blackW / 2}
                  cy={blackH - 6}
                  r={2.6}
                  fill="#0B0F0C"
                />
              )}
            </g>
          );
        })}
      </svg>
      <p className="text-center font-mono text-[11px] text-white/70">
        Nada: <span className="font-bold text-[var(--klyx-accent-primary,#C4F135)]">{diagram.noteLabels.join(' · ')}</span>
      </p>
    </div>
  );
};

export type ChordInstrumentType = 'guitar' | 'ukulele' | 'piano';

interface FretboardSvgProps {
  chordName: string;
  frets: readonly number[];
  fingers: readonly number[];
  baseFret: number;
  barre?: { fret: number; fromString: number; toString: number };
  stringLabels: readonly string[];
  instrumentLabel: string;
}

const FretboardChordSvg: React.FC<FretboardSvgProps> = ({
  chordName,
  frets,
  fingers,
  baseFret,
  barre,
  stringLabels,
  instrumentLabel,
}) => {
  const stringCount = frets.length;
  const fretCount = 4;
  const padX = 24;
  const padTop = 24;
  const stringSpacing = stringCount === 4 ? 26 : 18;
  const fretSpacing = 20;
  const boardW = (stringCount - 1) * stringSpacing;
  const boardH = fretCount * fretSpacing;
  const totalW = padX * 2 + boardW;
  const totalH = padTop + boardH + 22;

  return (
    <div className="space-y-1">
      <svg
        viewBox={`0 0 ${totalW} ${totalH}`}
        className="w-full max-w-[180px] h-28 mx-auto select-none"
        role="img"
        aria-label={`Diagram ${instrumentLabel} chord ${chordName}`}
      >
        {/* Nut or base fret indicator */}
        {baseFret <= 1 ? (
          <line
            x1={padX}
            y1={padTop}
            x2={padX + boardW}
            y2={padTop}
            stroke="#FFFFFF"
            strokeWidth={3.2}
            strokeLinecap="round"
          />
        ) : (
          <text
            x={padX - 10}
            y={padTop + fretSpacing * 0.72}
            fill="#C4F135"
            fontSize={10}
            fontWeight="700"
            textAnchor="end"
          >
            {baseFret}fr
          </text>
        )}

        {/* Horizontal fret wires */}
        {Array.from({ length: fretCount + 1 }, (_, fi) => (
          <line
            key={`f-${fi}`}
            x1={padX}
            y1={padTop + fi * fretSpacing}
            x2={padX + boardW}
            y2={padTop + fi * fretSpacing}
            stroke="rgba(255,255,255,0.22)"
            strokeWidth={1}
          />
        ))}

        {/* Vertical strings */}
        {frets.map((_, si) => {
          const x = padX + si * stringSpacing;
          return (
            <g key={`s-${si}`}>
              <line
                x1={x}
                y1={padTop}
                x2={x}
                y2={padTop + boardH}
                stroke="rgba(255,255,255,0.34)"
                strokeWidth={1.1}
              />
              <text
                x={x}
                y={padTop + boardH + 14}
                fill="rgba(255,255,255,0.55)"
                fontSize={9}
                textAnchor="middle"
              >
                {stringLabels[si] || ''}
              </text>
            </g>
          );
        })}

        {/* Optional barre bar */}
        {barre && (
          <rect
            x={padX + barre.fromString * stringSpacing - 5}
            y={padTop + (barre.fret - baseFret + 0.5) * fretSpacing - 5}
            width={(barre.toString - barre.fromString) * stringSpacing + 10}
            height={10}
            rx={5}
            fill="#C4F135"
            opacity={0.92}
          />
        )}

        {/* Muted / Open markers & Finger dots */}
        {frets.map((fret, si) => {
          const x = padX + si * stringSpacing;
          if (fret < 0) {
            return (
              <text
                key={`m-${si}`}
                x={x}
                y={padTop - 8}
                fill="rgba(255,255,255,0.55)"
                fontSize={10}
                textAnchor="middle"
              >
                ×
              </text>
            );
          }
          if (fret === 0) {
            return (
              <circle
                key={`o-${si}`}
                cx={x}
                cy={padTop - 11}
                r={3.2}
                fill="none"
                stroke="#C4F135"
                strokeWidth={1.4}
              />
            );
          }
          const relFret = fret - baseFret + 1;
          if (relFret < 1 || relFret > fretCount) return null;
          const cy = padTop + (relFret - 0.5) * fretSpacing;
          return (
            <g key={`d-${si}`}>
              <circle cx={x} cy={cy} r={6} fill="#C4F135" />
              {fingers[si] > 0 && (
                <text
                  x={x}
                  y={cy + 3.2}
                  fill="#0B0F0C"
                  fontSize={8.5}
                  fontWeight="800"
                  textAnchor="middle"
                >
                  {fingers[si]}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const GuitarChordDiagramSvg: React.FC<{
  diagram: {
    name: string;
    frets: readonly number[];
    fingers: readonly number[];
    baseFret: number;
    barre?: { fret: number; fromString: number; toString: number };
  };
}> = ({ diagram }) => (
  <FretboardChordSvg
    chordName={diagram.name}
    frets={diagram.frets}
    fingers={diagram.fingers}
    baseFret={diagram.baseFret}
    barre={diagram.barre}
    stringLabels={['E', 'A', 'D', 'G', 'B', 'e']}
    instrumentLabel="gitar"
  />
);

export const UkuleleChordDiagramSvg: React.FC<{
  diagram: {
    name: string;
    frets: readonly number[];
    fingers: readonly number[];
    baseFret: number;
    barre?: { fret: number; fromString: number; toString: number };
  };
}> = ({ diagram }) => (
  <FretboardChordSvg
    chordName={diagram.name}
    frets={diagram.frets}
    fingers={diagram.fingers}
    baseFret={diagram.baseFret}
    barre={diagram.barre}
    stringLabels={['G', 'C', 'E', 'A']}
    instrumentLabel="ukulele"
  />
);
