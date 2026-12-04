import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { playTaktIntroChime } from '../audio/taktChime';
import { TaktBeatMark } from './TaktLogo';

interface SplashIntroProps {
  visible: boolean;
  soundEnabled?: boolean;
  onComplete: () => void;
}

/**
 * TAKT v4.2 Minimalist Luxury Splash Intro (~1.0s, tap anywhere to skip).
 * Clean Spotify/Apple Music-grade reveal: pure #0C100D canvas, ultra-subtle radial glow,
 * sharp Sonic Prism emblem scale-in + TAKT wordmark crossfade. Zero gray box, zero dots.
 */
export const SplashIntro: React.FC<SplashIntroProps> = ({
  visible,
  soundEnabled = true,
  onComplete,
}) => {
  const completedRef = useRef(false);

  useEffect(() => {
    if (!visible) return;
    completedRef.current = false;

    const finish = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      onComplete();
    };

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (soundEnabled) {
      playTaktIntroChime({ enabled: true });
    }

    const timer = window.setTimeout(finish, reducedMotion ? 220 : 1020);
    return () => window.clearTimeout(timer);
  }, [onComplete, soundEnabled, visible]);

  const handleSkip = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="takt-luxury-splash"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
          onClick={handleSkip}
          role="presentation"
          aria-label="TAKT"
          className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-[#0C100D] select-none overflow-hidden cursor-pointer"
        >
          {/* Ultra-subtle emerald-lime ambient halo behind emblem */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.72 }}
            animate={{ opacity: [0, 0.55, 0.32], scale: [0.72, 1.08, 1.0] }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute w-[260px] h-[260px] rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(184, 224, 74, 0.20) 0%, rgba(184, 224, 74, 0.04) 48%, transparent 74%)',
            }}
          />

          <div className="relative z-10 flex flex-col items-center gap-4">
            {/* Pure vector emblem — no gray container box */}
            <motion.div
              initial={{ opacity: 0, scale: 0.82 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.52, ease: [0.22, 1, 0.36, 1] }}
              style={{ filter: 'drop-shadow(0 0 28px rgba(184, 224, 74, 0.24))' }}
            >
              <TaktBeatMark size={74} />
            </motion.div>

            {/* Refined wordmark */}
            <motion.span
              initial={{ opacity: 0, y: 6, letterSpacing: '0.28em' }}
              animate={{ opacity: 1, y: 0, letterSpacing: '0.22em' }}
              transition={{ delay: 0.16, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className="font-display text-2xl font-bold text-[#EDEBE3] pl-[0.22em]"
            >
              TAKT
            </motion.span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
