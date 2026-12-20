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
  const boostRatio = Math.max(
    0,
    Math.min(1, (boostPercent - BOOST_MIN_PERCENT) / (BOOST_MAX_PERCENT - BOOST_MIN_PERCENT))
  );
  const arcRadius = 72;
  const arcCircumference = 2 * Math.PI * arcRadius;
  const arcSweep = arcCircumference * 0.75; // 270deg hardware rotary gauge
  const arcDashOffset = arcSweep * (1 - boostRatio);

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
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#0F1410] border border-white/[0.08] text-[#F4F7F4] shadow-2xl"
          >
            {/* Header */}
            <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-[#0F1410]/95 backdrop-blur-md border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#121713] border border-[#C4F135]/35 flex items-center justify-center text-[#C4F135]">
                  <Volume2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 id="klyx-booster-title" className="font-display text-base font-bold leading-tight text-[#F4F7F4]">
                    Volume Booster
                  </h2>
                  <p className="text-[11px] font-mono text-[#8E9690]">
                    100% – 400% · Limiter anti-distorsi
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup Volume Booster"
                className="w-10 h-10 rounded-full bg-[#121713] border border-white/[0.08] hover:bg-[#171D19] flex items-center justify-center text-[#F4F7F4] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* YouTube IFrame or unsupported hardware notice (K21 / K20) */}
              {unsupportedReason && (
                <div className="rounded-2xl bg-[#F59E0B]/10 border border-[#F59E0B]/35 p-4 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
                    <p className="text-xs text-amber-100 leading-relaxed">{unsupportedReason}</p>
                  </div>
                  {onSwitchToBoostableSource && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(8);
                        onSwitchToBoostableSource();
                      }}
                      className="w-full min-h-[44px] px-4 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Putar sumber yang bisa di-boost</span>
                    </button>
                  )}
                </div>
              )}

              {/* Rotary Hardware Dial + Numeric Readout + Limiter Meter */}
              <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-5 text-center space-y-3.5">
                <div className="relative mx-auto w-44 h-44 flex items-center justify-center">
                  <svg viewBox="0 0 180 180" className="w-full h-full">
                    <circle
                      cx="90"
                      cy="90"
                      r={arcRadius}
                      fill="none"
                      stroke="rgba(255,255,255,0.08)"
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={`${arcSweep} ${arcCircumference}`}
                      transform="rotate(135 90 90)"
                    />
                    <circle
                      cx="90"
                      cy="90"
                      r={arcRadius}
                      fill="none"
                      stroke={isHighZone ? '#F59E0B' : '#C4F135'}
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={`${arcSweep} ${arcCircumference}`}
                      strokeDashoffset={arcDashOffset}
                      transform="rotate(135 90 90)"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span
                      className={`font-display text-4xl font-extrabold tracking-tight tabular-nums ${
                        isHighZone ? 'text-[#F59E0B]' : 'text-[#C4F135]'
                      }`}
                    >
                      {boostPercent}%
                    </span>
                    <span className="font-mono text-xs tabular-nums text-[#8E9690] mt-0.5">
                      +{gainDb.toFixed(1)} dB
                    </span>
                    {isHighZone && (
                      <span className="mt-1 px-2 py-0.5 rounded-full bg-[#F59E0B]/15 border border-[#F59E0B]/40 font-mono text-[9.5px] font-bold uppercase text-[#F59E0B]">
                        &gt;200% Hati-Hati
                      </span>
                    )}
                  </div>
                </div>

                {/* Limiter active status */}
                <div className="flex items-center justify-center gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-mono text-[11px] ${
                      limiterActive
                        ? 'bg-[#F59E0B]/15 border-[#F59E0B]/40 text-[#F59E0B]'
                        : 'bg-[#0B0F0C] border-white/[0.08] text-[#8E9690]'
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
                <div className="pt-1 space-y-2">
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
                  <div className="flex justify-between text-[10.5px] font-mono tabular-nums text-[#636C66] px-0.5">
                    <span>100%</span>
                    <span>200%</span>
                    <span className="text-[#F59E0B]/80">300%</span>
                    <span className="text-[#F59E0B]">400%</span>
                  </div>
                </div>

                {/* Presets + Reset */}
                <div className="grid grid-cols-4 gap-2 pt-1">
                  {BOOSTER_PRESETS.map((preset) => {
                    const active = boostPercent === preset;
                    const highPreset = preset > BOOST_WARNING_THRESHOLD_PERCENT;
                    return (
                      <button
                        key={preset}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => {
                          triggerHaptic(6);
                          requestBoostChange(preset);
                        }}
                        className={`min-h-[44px] rounded-xl font-mono text-xs font-bold transition-colors cursor-pointer disabled:opacity-40 border ${
                          active
                            ? highPreset
                              ? 'bg-[#F59E0B] border-[#F59E0B] text-[#0B0F0C]'
                              : 'bg-[#C4F135] border-[#C4F135] text-[#0B0F0C]'
                            : 'bg-[#0F1410] border-white/[0.08] hover:bg-[#171D19] text-[#F4F7F4]'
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
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8E9690] hover:text-[#F4F7F4] min-h-[40px] px-3 cursor-pointer"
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
                  className="rounded-2xl bg-[#F59E0B]/12 border border-[#F59E0B]/45 p-4 space-y-3"
                >
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="w-5 h-5 text-[#F59E0B] shrink-0 mt-0.5" />
                    <div className="text-xs text-amber-100 leading-relaxed">
                      <p className="font-bold text-[#F59E0B]">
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
                      className="relative flex-1 min-h-[46px] rounded-full bg-[#F59E0B]/20 border border-[#F59E0B]/60 text-amber-100 text-xs font-bold overflow-hidden select-none cursor-pointer"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 bg-[#F59E0B]/45 transition-[width] duration-75"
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
                      className="min-h-[46px] px-3.5 rounded-full bg-[#121713] border border-white/[0.08] text-xs font-semibold text-[#8E9690] cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              )}

              {/* Per-track memory & preferences (K22 / K21) */}
              <div className="rounded-2xl bg-[#121713] border border-white/[0.08] divide-y divide-white/[0.08]">
                {currentTrackId && onToggleSavePerTrack && (
                  <div className="p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#F4F7F4] flex items-center gap-1.5">
                        <Bookmark className="w-3.5 h-3.5 text-[#C4F135] shrink-0" />
                        <span>Ingat untuk lagu ini</span>
                      </p>
                      <p className="text-[11px] text-[#8E9690] truncate">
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
                          : 'bg-[#0F1410] border border-white/[0.08] text-[#8E9690]'
                      }`}
                    >
                      {perTrackSavedPercent !== null ? 'Tersimpan' : 'Simpan'}
                    </button>
                  </div>
                )}

                <div className="p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#F4F7F4]">
                      Ingat level saat aplikasi dibuka
                    </p>
                    <p className="text-[11px] text-[#8E9690]">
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
                    <p className="text-xs font-semibold text-[#F4F7F4]">
                      Utamakan sumber yang bisa di-boost
                    </p>
                    <p className="text-[11px] text-[#8E9690]">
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
