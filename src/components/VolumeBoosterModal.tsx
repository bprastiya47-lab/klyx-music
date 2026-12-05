import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Bookmark,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import {
  BOOST_MAX_PERCENT,
  BOOST_MIN_PERCENT,
  BOOST_STEP_PERCENT,
  BOOST_WARNING_THRESHOLD_PERCENT,
  BOOSTER_PRESETS,
  boostPercentToDecibels,
  clampBoostPercent,
  requiresHighBoostConfirmation,
} from '../player/volumeBooster';
import { triggerHaptic } from '../utils/appPreferences';

interface VolumeBoosterModalProps {
  open: boolean;
  onClose: () => void;
  boostPercent: number;
  onChangeBoostPercent: (percent: number) => void;
  limiterActive: boolean;
  unsupportedReason: string | null;
  onSwitchToBoostableSource?: () => void;
  currentTrackId?: string | null;
  currentTrackTitle?: string | null;
  perTrackSavedPercent?: number | null;
  onToggleSavePerTrack?: (save: boolean) => void;
  boostRemember: boolean;
  onToggleBoostRemember: () => void;
  preferBoostableSource: boolean;
  onTogglePreferBoostableSource: () => void;
  highBoostConfirmed: boolean;
  onConfirmHighBoost: () => void;
}

const HOLD_CONFIRM_MS = 1100;

export const VolumeBoosterModal: React.FC<VolumeBoosterModalProps> = ({
  open,
  onClose,
  boostPercent,
  onChangeBoostPercent,
  limiterActive,
  unsupportedReason,
  onSwitchToBoostableSource,
  currentTrackId = null,
  currentTrackTitle = null,
  perTrackSavedPercent = null,
  onToggleSavePerTrack,
  boostRemember,
  onToggleBoostRemember,
  preferBoostableSource,
  onTogglePreferBoostableSource,
  highBoostConfirmed,
  onConfirmHighBoost,
}) => {
  const [pendingHighTarget, setPendingHighTarget] = useState<number | null>(null);
  const [holdProgress, setHoldProgress] = useState(0);
  const holdStartRef = useRef<number | null>(null);
  const holdRafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) {
      setPendingHighTarget(null);
      setHoldProgress(0);
      if (holdRafRef.current) cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
      holdStartRef.current = null;
    }
  }, [open]);

  const stopHold = () => {
    holdStartRef.current = null;
    if (holdRafRef.current) {
      cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    setHoldProgress(0);
  };

  const requestBoostChange = (rawTarget: number) => {
    const target = clampBoostPercent(rawTarget);
    if (requiresHighBoostConfirmation(target, highBoostConfirmed)) {
      setPendingHighTarget(target);
      onChangeBoostPercent(BOOST_WARNING_THRESHOLD_PERCENT);
      return;
    }
    setPendingHighTarget(null);
    onChangeBoostPercent(target);
  };

  const startHoldConfirm = () => {
    if (pendingHighTarget === null) return;
    holdStartRef.current = performance.now();
    const tick = (now: number) => {
      if (holdStartRef.current === null) return;
      const elapsed = now - holdStartRef.current;
      const pct = Math.min(1, elapsed / HOLD_CONFIRM_MS);
      setHoldProgress(pct);
      if (pct >= 1) {
        triggerHaptic(24);
        onConfirmHighBoost();
        const target = pendingHighTarget;
        setPendingHighTarget(null);
        stopHold();
        onChangeBoostPercent(target);
        return;
      }
      holdRafRef.current = requestAnimationFrame(tick);
    };
    holdRafRef.current = requestAnimationFrame(tick);
  };

  const gainDb = boostPercentToDecibels(boostPercent);
  const isHighZone = boostPercent > BOOST_WARNING_THRESHOLD_PERCENT;
  const isDisabled = Boolean(unsupportedReason);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[85] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="klyx-booster-title"
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#111612] border border-white/10 text-[#F4F7F4] shadow-2xl"
          >
            {/* Header */}
            <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-[#111612]/95 backdrop-blur-md border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-[#C4F135]/15 border border-[#C4F135]/30 flex items-center justify-center text-[#C4F135]">
                  <Volume2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 id="klyx-booster-title" className="font-display text-base font-bold leading-tight">
                    Volume Booster
                  </h2>
                  <p className="text-[11px] text-white/55">
                    100% – 400% dengan limiter anti-distorsi
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup Volume Booster"
                className="w-10 h-10 rounded-full bg-white/[0.07] hover:bg-white/[0.14] flex items-center justify-center text-white/80 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* YouTube IFrame or unsupported hardware notice (K21 / K20) */}
              {unsupportedReason && (
                <div className="rounded-2xl bg-amber-500/10 border border-amber-400/30 p-4 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                    <p className="text-xs text-amber-100 leading-relaxed">{unsupportedReason}</p>
                  </div>
                  {onSwitchToBoostableSource && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(8);
                        onSwitchToBoostableSource();
                      }}
                      className="w-full min-h-[44px] px-4 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Putar sumber yang bisa di-boost</span>
                    </button>
                  )}
                </div>
              )}

              {/* Big numeric readout + Limiter meter */}
              <div className="rounded-2xl bg-[#151B16] border border-white/[0.08] p-5 text-center space-y-3">
                <div className="flex items-baseline justify-center gap-2">
                  <span
                    className={`font-display text-5xl font-extrabold tracking-tight takt-tabular ${
                      isHighZone ? 'text-amber-300' : 'text-[#C4F135]'
                    }`}
                  >
                    {boostPercent}%
                  </span>
                  <span className="font-mono text-xs text-white/55">
                    +{gainDb.toFixed(1)} dB
                  </span>
                </div>

                {/* Limiter active status */}
                <div className="flex items-center justify-center gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border ${
                      limiterActive
                        ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                        : 'bg-white/[0.05] border-white/10 text-white/60'
                    }`}
                  >
                    <Zap className="w-3 h-3" />
                    <span>
                      {limiterActive
                        ? 'Limiter aktif — menahan puncak distorsi'
                        : 'Limiter siap (-3 dB, rasio 20:1)'}
                    </span>
                  </span>
                </div>

                {/* Slider 100..400 step 10 */}
                <div className="pt-2 space-y-2">
                  <input
                    type="range"
                    aria-label="Persentase Volume Booster"
                    min={BOOST_MIN_PERCENT}
                    max={BOOST_MAX_PERCENT}
                    step={BOOST_STEP_PERCENT}
                    disabled={isDisabled}
                    value={boostPercent}
                    onChange={(e) => requestBoostChange(Number(e.target.value))}
                    className="w-full takt-range disabled:opacity-40"
                  />
                  <div className="flex justify-between text-[10.5px] font-mono text-white/45 px-0.5">
                    <span>100%</span>
                    <span>200%</span>
                    <span className="text-amber-300/80">300%</span>
                    <span className="text-amber-300">400%</span>
                  </div>
                </div>

                {/* Presets + Reset */}
                <div className="grid grid-cols-4 gap-2 pt-1">
                  {BOOSTER_PRESETS.map((preset) => {
                    const active = boostPercent === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => {
                          triggerHaptic(6);
                          requestBoostChange(preset);
                        }}
                        className={`min-h-[44px] rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-40 ${
                          active
                            ? 'bg-[#C4F135] text-[#0B0F0C]'
                            : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/85'
                        }`}
                      >
                        {preset}%
                      </button>
                    );
                  })}
                </div>

                {boostPercent > BOOST_MIN_PERCENT && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      setPendingHighTarget(null);
                      onChangeBoostPercent(BOOST_MIN_PERCENT);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/70 hover:text-white min-h-[40px] px-3 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset ke 100%</span>
                  </button>
                )}
              </div>

              {/* Hold-to-confirm safety dialog above 200% (K22) */}
              {pendingHighTarget !== null && (
                <div
                  role="alert"
                  className="rounded-2xl bg-amber-500/12 border border-amber-400/40 p-4 space-y-3"
                >
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                    <div className="text-xs text-amber-100 leading-relaxed">
                      <p className="font-bold text-amber-200">
                        Peringatan pendengaran &amp; speaker (&gt;200%)
                      </p>
                      <p className="mt-1">
                        Level {pendingHighTarget}% sangat keras. Tahan tombol di bawah untuk
                        mengonfirmasi sekali di sesi ini.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onPointerDown={startHoldConfirm}
                      onPointerUp={stopHold}
                      onPointerLeave={stopHold}
                      onPointerCancel={stopHold}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          startHoldConfirm();
                        }
                      }}
                      onKeyUp={stopHold}
                      className="relative flex-1 min-h-[46px] rounded-full bg-amber-400/20 border border-amber-300/60 text-amber-100 text-xs font-bold overflow-hidden select-none cursor-pointer"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 bg-amber-400/45 transition-[width] duration-75"
                        style={{ width: `${Math.round(holdProgress * 100)}%` }}
                      />
                      <span className="relative z-10">
                        {holdProgress > 0
                          ? `Menahan... ${Math.round(holdProgress * 100)}%`
                          : `Tahan untuk aktifkan ${pendingHighTarget}%`}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        stopHold();
                        setPendingHighTarget(null);
                      }}
                      className="min-h-[46px] px-3.5 rounded-full bg-white/[0.08] text-xs font-semibold text-white/80 cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              )}

              {/* Per-track memory & preferences (K22 / K21) */}
              <div className="rounded-2xl bg-[#151B16] border border-white/[0.08] divide-y divide-white/[0.07]">
                {currentTrackId && onToggleSavePerTrack && (
                  <div className="p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                        <Bookmark className="w-3.5 h-3.5 text-[#C4F135] shrink-0" />
                        <span>Ingat untuk lagu ini</span>
                      </p>
                      <p className="text-[11px] text-white/50 truncate">
                        {currentTrackTitle || 'Lagu aktif'}
                        {perTrackSavedPercent ? ` (tersimpan ${perTrackSavedPercent}%)` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={perTrackSavedPercent !== null}
                      onClick={() => {
                        triggerHaptic(6);
                        onToggleSavePerTrack(perTrackSavedPercent === null);
                      }}
                      className={`min-h-[36px] px-3 rounded-full text-xs font-bold cursor-pointer shrink-0 ${
                        perTrackSavedPercent !== null
                          ? 'bg-[#C4F135] text-[#0B0F0C]'
                          : 'bg-white/[0.08] text-white/75'
                      }`}
                    >
                      {perTrackSavedPercent !== null ? 'Tersimpan' : 'Simpan'}
                    </button>
                  </div>
                )}

                <div className="p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-white">
                      Ingat level saat aplikasi dibuka
                    </p>
                    <p className="text-[11px] text-white/50">
                      Bawaan mati — kembali ke 100% agar telinga aman
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={boostRemember}
                    onClick={() => {
                      triggerHaptic(6);
                      onToggleBoostRemember();
                    }}
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                      boostRemember ? 'bg-[#C4F135]' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-[#0B0F0C] transition-transform ${
                        boostRemember ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-white">
                      Utamakan sumber yang bisa di-boost
                    </p>
                    <p className="text-[11px] text-white/50">
                      Saat Booster &gt; 100%, dahulukan stream audio langsung
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={preferBoostableSource}
                    onClick={() => {
                      triggerHaptic(6);
                      onTogglePreferBoostableSource();
                    }}
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                      preferBoostableSource ? 'bg-[#C4F135]' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-[#0B0F0C] transition-transform ${
                        preferBoostableSource ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
