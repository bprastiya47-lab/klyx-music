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
 * TAKT v5.3 Monochrome Splash Intro (~0.95s, tap anywhere to skip).
 * Pure #090909 background + sharp white geometric monogram + clean fade. Zero neon, zero gray box.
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

    const timer = window.setTimeout(finish, reducedMotion ? 200 : 950);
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
          key="takt-monochrome-splash"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          onClick={handleSkip}
          role="presentation"
          aria-label="TAKT"
          className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-[#090909] select-none overflow-hidden cursor-pointer"
        >
          <div className="relative z-10 flex flex-col items-center gap-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.88 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            >
              <TaktBeatMark size={72} />
            </motion.div>

            <motion.span
              initial={{ opacity: 0, y: 5, letterSpacing: '0.28em' }}
              animate={{ opacity: 1, y: 0, letterSpacing: '0.22em' }}
              transition={{ delay: 0.14, duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
              className="font-display text-2xl font-bold text-white pl-[0.22em]"
            >
              TAKT
            </motion.span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
