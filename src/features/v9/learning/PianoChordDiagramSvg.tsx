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
