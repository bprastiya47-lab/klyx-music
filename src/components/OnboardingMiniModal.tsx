import React, { useRef, useState } from 'react';
import { AudioLines, BookOpen, Check, Flame, Headphones, Sparkles, WifiOff, X } from 'lucide-react';
import { useAuthState } from '../services/auth/authState';
import { triggerHaptic } from '../utils/appPreferences';
import { useModalFocusTrap } from '../utils/a11yFocusTrap';
import {
  ONBOARDING_PRESETS,
  applyOnboardingPreset,
  getSavedOnboardingPreset,
  type OnboardingPresetId,
} from '../utils/onboardingPresets';
import { AuthPrompt } from './AuthPrompt';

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

const PRESET_ICONS: Record<OnboardingPresetId, React.ComponentType<{ className?: string }>> = {
  student: BookOpen,
  audiophile: Headphones,
  saver: WifiOff,
  creator: Sparkles,
};

const STEPS = [
  {
    icon: AudioLines,
    title: 'Pilih Gaya Dengar Cepat',
    desc: 'Sesuaikan ReFourX dalam satu ketukan — bisa diubah kapan saja di Pengaturan.',
  },
  {
    icon: Sparkles,
    title: 'Lirik Karaoke, Chord & ReFourX Studio',
    desc: 'Bernyanyi dengan lirik per kata, lihat diagram jari gitar, atur Equalizer 10-Band, dan buat Story 9:16 langsung di perangkatmu.',
  },
  {
    icon: Flame,
    title: 'Mutualan, ReFourX DM & Dengar Bareng',
    desc: 'Kirim lagu ke teman, jaga Streak Api harian, nikmati Sonic Aura unikmu, dan buka ruang Lingkar Dengar Bareng secara real-time.',
  },
] as const;

export const OnboardingMiniModal: React.FC<OnboardingMiniModalProps> = ({
  open,
  onDismiss,
}) => {
  const [step, setStep] = useState(0);
  const [selectedPreset, setSelectedPreset] = useState<OnboardingPresetId | null>(() =>
    getSavedOnboardingPreset()
  );
  const authState = useAuthState();
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const finishOnboarding = () => {
    triggerHaptic(6);
    markOnboardingDone();
    onDismiss();
  };

  useModalFocusTrap(open, dialogRef, finishOnboarding);

  if (!open) return null;

  const current = STEPS[step];
  const Icon = current.icon;

  const handleSelectPreset = (id: OnboardingPresetId) => {
    triggerHaptic(8);
    setSelectedPreset(id);
    applyOnboardingPreset(id);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Selamat Datang di ReFourX"
      className="fixed inset-0 z-[96] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div
        ref={dialogRef}
        className="w-full max-w-md rounded-3xl bg-[#0D110E] border border-white/[0.10] p-6 space-y-5 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            {STEPS.map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all ${
                  idx === step ? 'w-6 bg-[#C4F135]' : 'w-2 bg-white/20'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={finishOnboarding}
            aria-label="Lewati panduan"
            className="min-h-[44px] px-2 text-xs text-white/60 hover:text-[#FFFFFF] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Lewati</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="text-center space-y-2.5">
          <div className="w-14 h-14 rounded-2xl bg-[#161C18] border border-white/10 flex items-center justify-center text-[#C4F135] mx-auto">
            <Icon className="w-7 h-7" />
          </div>
          <h2 className="font-display text-xl font-bold text-[#FFFFFF]">{current.title}</h2>
          <p className="text-xs sm:text-sm text-white/65 leading-relaxed">{current.desc}</p>
        </div>

        {/* Step 0: 4 Quick Profile Presets */}
        {step === 0 && (
          <div className="grid grid-cols-2 gap-2.5">
            {ONBOARDING_PRESETS.map((preset) => {
              const PresetIcon = PRESET_ICONS[preset.id];
              const isSelected = selectedPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`min-h-[76px] p-3 rounded-2xl border text-left transition-colors cursor-pointer flex flex-col justify-between gap-1.5 ${
                    isSelected
                      ? 'bg-[#C4F135]/12 border-[#C4F135]/55 text-white'
                      : 'bg-[#141916] border-white/[0.08] text-white/80 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <PresetIcon
                      className={`w-4 h-4 shrink-0 ${
                        isSelected ? 'text-[#C4F135]' : 'text-white/60'
                      }`}
                    />
                    {isSelected && <Check className="w-3.5 h-3.5 text-[#C4F135]" />}
                  </div>
                  <div>
                    <p className="text-xs font-bold leading-tight">{preset.label}</p>
                    <p className="text-[10.5px] text-white/55 line-clamp-2 mt-0.5 leading-snug">
                      {preset.shortDesc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {step < STEPS.length - 1 ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={finishOnboarding}
              className="flex-1 min-h-[44px] rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-white/85 text-xs font-semibold cursor-pointer"
            >
              Langsung Putar
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                setStep((s) => s + 1);
              }}
              className="flex-1 min-h-[44px] rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-bold cursor-pointer"
            >
              Lanjut ({step + 1}/{STEPS.length})
            </button>
          </div>
        ) : authState.status === 'signedIn' ? (
          <button
            type="button"
            onClick={finishOnboarding}
            className="w-full min-h-[44px] rounded-full bg-[#C4F135] hover:bg-[#D2F754] text-[#0B0F0C] text-xs font-bold cursor-pointer"
          >
            Mulai Mendengarkan
          </button>
        ) : (
          <div className="space-y-2.5">
            <AuthPrompt
              feature="onboarding"
              compact
              showSpotifyButton={false}
              showEmailButton={false}
              onBeforeStartOAuth={() => {
                markOnboardingDone();
                onDismiss();
              }}
            />
            <button
              type="button"
              onClick={finishOnboarding}
              className="w-full min-h-[44px] rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-[#FFFFFF] text-xs font-semibold cursor-pointer"
            >
              Lanjut Mode Tamu
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
