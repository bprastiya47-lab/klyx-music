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
    title: 'Musik Multi-Sumber & TAKT Listen',
    desc: 'Cari dan putar musik global, Podcast, Radio Live, hingga kenali lagu di sekitarmu lewat mikrofon dengan TAKT Listen.',
  },
  {
    icon: Sparkles,
    title: 'Lirik Karaoke, Chord & TAKT Studio',
    desc: 'Bernyanyi dengan lirik per kata, lihat diagram jari gitar, atur Equalizer 10-Band, dan buat Story 9:16 langsung di perangkatmu.',
  },
  {
    icon: Flame,
    title: 'Mutualan, TAKT DM & Dengar Bareng',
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
      aria-label="Selamat Datang di TAKT"
      className="fixed inset-0 z-[96] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-3xl bg-[#0C100D] border border-white/[0.12] p-6 space-y-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            {STEPS.map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all ${
                  idx === step ? 'w-6 bg-[#B8E04A]' : 'w-2 bg-white/20'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={finishGuest}
            aria-label="Lewati panduan"
            className="text-xs text-white/55 hover:text-[#EDEBE3] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Lewati</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="text-center space-y-3 py-2">
          <div className="w-16 h-16 rounded-3xl bg-[#B8E04A]/15 border border-[#B8E04A]/35 flex items-center justify-center text-[#B8E04A] mx-auto">
            <Icon className="w-8 h-8" />
          </div>
          <h2 className="font-display text-xl font-bold text-[#EDEBE3]">{current.title}</h2>
          <p className="text-xs sm:text-sm text-white/65 leading-relaxed">{current.desc}</p>
        </div>

        {step < STEPS.length - 1 ? (
          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              setStep((s) => s + 1);
            }}
            className="w-full h-11 rounded-full bg-[#B8E04A] hover:bg-[#C8EB63] text-[#0C100D] text-xs font-bold cursor-pointer"
          >
            Lanjut ({step + 1}/{STEPS.length})
          </button>
        ) : (
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => void finishGoogle()}
              className="w-full h-11 rounded-full bg-[#B8E04A] hover:bg-[#C8EB63] text-[#0C100D] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Masuk dengan Google</span>
            </button>
            <button
              type="button"
              onClick={finishGuest}
              className="w-full h-10 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-[#EDEBE3] text-xs font-semibold cursor-pointer"
            >
              Lanjut Mode Tamu
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
