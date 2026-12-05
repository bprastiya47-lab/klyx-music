import React, { useState } from 'react';
import { AudioLines, Flame, LogIn, Sparkles, X } from 'lucide-react';
import { startOAuthLogin } from '../services/auth/oauthManager';
import { triggerHaptic } from '../utils/appPreferences';

const ONBOARDING_KEY = 'takt_onboarding_v5_done';

export function shouldShowOnboarding(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(ONBOARDING_KEY) !== '1';
  } catch {
    return false;
  }
}

export function markOnboardingDone(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(ONBOARDING_KEY, '1');
    }
  } catch {
    // Ignore
  }
}

interface OnboardingMiniModalProps {
  open: boolean;
  onDismiss: () => void;
}

const STEPS = [
  {
    icon: AudioLines,
    title: 'Musik Multi-Sumber & KLYX Listen',
    desc: 'Cari dan putar musik global, Podcast, Radio Live, hingga kenali lagu di sekitarmu lewat mikrofon dengan KLYX Listen.',
  },
  {
    icon: Sparkles,
    title: 'Lirik Karaoke, Chord & KLYX Studio',
    desc: 'Bernyanyi dengan lirik per kata, lihat diagram jari gitar, atur Equalizer 10-Band, dan buat Story 9:16 langsung di perangkatmu.',
  },
  {
    icon: Flame,
    title: 'Mutualan, KLYX DM & Dengar Bareng',
    desc: 'Kirim lagu ke teman, jaga Streak Api harian, nikmati Sonic Aura unikmu, dan buka ruang Lingkar Dengar Bareng secara real-time.',
  },
] as const;

export const OnboardingMiniModal: React.FC<OnboardingMiniModalProps> = ({
  open,
  onDismiss,
}) => {
  const [step, setStep] = useState(0);

  if (!open) return null;

  const current = STEPS[step];
  const Icon = current.icon;

  const finishGuest = () => {
    triggerHaptic(6);
    markOnboardingDone();
    onDismiss();
  };

  const finishGoogle = async () => {
    triggerHaptic(8);
    markOnboardingDone();
    onDismiss();
    await startOAuthLogin('google');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Selamat Datang di KLYX"
      className="fixed inset-0 z-[96] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-3xl bg-[#090909] border border-white/[0.12] p-6 space-y-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            {STEPS.map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all ${
                  idx === step ? 'w-6 bg-[#FFFFFF]' : 'w-2 bg-white/20'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={finishGuest}
            aria-label="Lewati panduan"
            className="text-xs text-white/55 hover:text-[#FFFFFF] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Lewati</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="text-center space-y-3 py-2">
          <div className="w-16 h-16 rounded-3xl bg-[#FFFFFF]/15 border border-[#FFFFFF]/35 flex items-center justify-center text-[#FFFFFF] mx-auto">
            <Icon className="w-8 h-8" />
          </div>
          <h2 className="font-display text-xl font-bold text-[#FFFFFF]">{current.title}</h2>
          <p className="text-xs sm:text-sm text-white/65 leading-relaxed">{current.desc}</p>
        </div>

        {step < STEPS.length - 1 ? (
          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              setStep((s) => s + 1);
            }}
            className="w-full h-11 rounded-full bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#090909] text-xs font-bold cursor-pointer"
          >
            Lanjut ({step + 1}/{STEPS.length})
          </button>
        ) : (
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => void finishGoogle()}
              className="w-full h-11 rounded-full bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#090909] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Masuk dengan Google</span>
            </button>
            <button
              type="button"
              onClick={finishGuest}
              className="w-full h-10 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-[#FFFFFF] text-xs font-semibold cursor-pointer"
            >
              Lanjut Mode Tamu
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
