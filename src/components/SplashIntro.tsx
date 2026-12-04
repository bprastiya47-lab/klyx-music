import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { playTaktIntroChime } from '../audio/taktChime';
import { TaktBeatMark } from './TaktLogo';

interface SplashIntroProps {
  visible: boolean;
  soundEnabled?: boolean;
  onComplete: () => void;
}

const SPECTRUM_BAR_HEIGHTS = [14, 26, 36, 26, 14];

/**
 * TAKT v4.1 "OMEGA LIVE" — Centered Luxury Emblem Reveal (~1.15s, skippable, GPU-composited).
 * Replaces legacy curved-arc SVG with ambient emerald-lime glow, spring emblem reveal,
 * 5-bar harmonic pulse synced to procedural chime, and crisp TAKT · PRECISION AUDIO wordmark.
 */
export const SplashIntro: React.FC<SplashIntroProps> = ({
  visible,
  soundEnabled = true,
  onComplete,
}) => {
  const [exiting, setExiting] = useState(false);
  const onCompleteRef = useRef(onComplete);
  const completedRef = useRef(false);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    if (!visible) return;

    completedRef.current = false;
    setExiting(false);
    playTaktIntroChime({ enabled: soundEnabled });

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const exitStartMs = prefersReduced ? 280 : 880;
    const finishMs = prefersReduced ? 520 : 1180;

    const exitTimer = window.setTimeout(() => setExiting(true), exitStartMs);
    const finishTimer = window.setTimeout(() => {
      if (!completedRef.current) {
        completedRef.current = true;
        onCompleteRef.current();
      }
    }, finishMs);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(finishTimer);
    };
  }, [soundEnabled, visible]);

  const handleEarlyDismiss = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    setExiting(true);
    onCompleteRef.current();
  };

  if (!visible) return null;

  return (
    <div
      role="presentation"
      onClick={handleEarlyDismiss}
      className={`fixed inset-0 z-[80] bg-[#0C100D] flex flex-col items-center justify-center overflow-hidden select-none transition-[opacity,transform] duration-[300ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[opacity,transform] ${
        exiting ? 'opacity-0 scale-[1.03] pointer-events-none' : 'opacity-100 scale-100 cursor-pointer'
      }`}
    >
      {/* Ambient Emerald-Lime Radial Glow */}
      <div
        aria-hidden="true"
        className="absolute w-[380px] h-[380px] rounded-full pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, rgba(184, 224, 74, 0.18) 0%, rgba(18, 28, 20, 0.25) 48%, rgba(12, 16, 13, 0) 72%)',
        }}
      />

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleEarlyDismiss();
        }}
        aria-label="Lewati intro"
        className="absolute top-5 right-5 z-10 px-3.5 py-2 rounded-full bg-white/[0.06] border border-white/[0.10] text-xs font-medium text-[#EDEBE3]/65 hover:text-[#EDEBE3] transition-colors cursor-pointer"
      >
        Lewati
      </button>

      {/* Centered Flagship Emblem + 5-Bar Harmonic Pulse + Wordmark */}
      <div className="relative z-10 flex flex-col items-center gap-5 px-6">
        <motion.div
          initial={{ opacity: 0, scale: 0.78 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: 'spring', stiffness: 280, damping: 22 }}
          className="w-24 h-24 rounded-[28px] bg-[#141A15]/90 border border-white/[0.10] shadow-[0_18px_60px_rgba(0,0,0,0.65)] backdrop-blur-xl flex items-center justify-center"
        >
          <TaktBeatMark size={54} />
        </motion.div>

        <div className="flex items-end gap-1.5 h-9" aria-hidden="true">
          {SPECTRUM_BAR_HEIGHTS.map((h, i) => (
            <motion.span
              key={i}
              initial={{ scaleY: 0.25, opacity: 0.35 }}
              animate={{ scaleY: [0.35, 1, 0.55], opacity: [0.5, 1, 0.85] }}
              transition={{ duration: 0.75, delay: 0.08 + i * 0.06, ease: 'easeOut' }}
              style={{ height: h }}
              className="w-1.5 rounded-full bg-[#B8E04A] origin-bottom"
            />
          ))}
        </div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, delay: 0.16, ease: 'easeOut' }}
          className="text-center space-y-1"
        >
          <span className="block font-display text-[36px] sm:text-[42px] font-bold uppercase tracking-[0.16em] text-[#EDEBE3] leading-none">
            TAKT
          </span>
          <span className="block font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.34em] text-[#B8E04A]/85">
            PRECISION AUDIO
          </span>
        </motion.div>
      </div>
    </div>
  );
};
