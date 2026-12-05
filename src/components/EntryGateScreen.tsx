import React, { useRef } from 'react';
import { ShieldCheck, UserRound } from 'lucide-react';
import { BRAND } from '../brand/brand';
import { KlyxMark, KlyxWordmark } from './TaktLogo';
import type { UserAuthProfile } from '../services/auth/oauthManager';
import { triggerHaptic } from '../utils/appPreferences';
import { AuthPrompt } from './AuthPrompt';

interface EntryGateScreenProps {
  onContinueGuest: () => void;
  onAuthenticated?: (profile?: UserAuthProfile | null) => void;
  authReason?: string | null;
}

const SPECTRUM_BARS = [14, 24, 18, 30, 22, 16, 26];

export const EntryGateScreen: React.FC<EntryGateScreenProps> = ({
  onContinueGuest,
  onAuthenticated,
  authReason = null,
}) => {
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  return (
    <main
      aria-label={`Pintu Depan ${BRAND.name}`}
      className="min-h-screen w-full bg-[#0B0F0C] text-[#F4F7F4] flex flex-col items-center justify-center px-4 py-8 sm:px-6 relative overflow-hidden"
    >
      {/* Subtle ambient obsidian-green + muted lime radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 48% at 50% 18%, rgba(196, 241, 53, 0.11), transparent 70%), radial-gradient(ellipse 55% 45% at 50% 95%, rgba(18, 28, 21, 0.9), transparent 72%)',
        }}
      />

      <div className="relative z-10 w-full max-w-[400px] mx-auto flex flex-col items-center text-center space-y-6">
        {/* Brand Identity + Subtle Decorative Spectrum */}
        <div className="flex flex-col items-center space-y-3">
          <div className="w-16 h-16 rounded-2xl bg-[#131915] border border-[#C4F135]/25 flex items-center justify-center shadow-[0_0_32px_rgba(196,241,53,0.14)]">
            <KlyxMark size={44} />
          </div>
          <KlyxWordmark height={28} />
          <div
            aria-hidden="true"
            className="flex items-end justify-center gap-1 h-4 opacity-55"
          >
            {SPECTRUM_BARS.map((h, i) => (
              <span
                key={i}
                className="w-[3px] rounded-full bg-[#C4F135]"
                style={{ height: `${Math.round(h * 0.45)}px`, opacity: 0.45 + (i % 3) * 0.2 }}
              />
            ))}
          </div>
        </div>

        {/* Hero Headline */}
        <div className="space-y-1.5 px-1">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="font-display text-2xl sm:text-[26px] font-extrabold tracking-tight text-[#F4F7F4] leading-tight"
          >
            {BRAND.heroHeadline}
          </h1>
          <p className="text-xs sm:text-sm text-white/60 leading-relaxed">
            {BRAND.tagline}. Masuk untuk sosial &amp; sinkronisasi, atau langsung dengarkan sebagai Tamu.
          </p>
        </div>

        {/* Single Shared AuthPrompt Controls (I18, I21) */}
        <div className="w-full">
          <AuthPrompt
            feature="front_door"
            authReason={authReason}
            onAuthenticated={onAuthenticated}
          />
        </div>

        {/* Equally Prominent Guest Mode Button (K13, K14 — zero dark pattern!) */}
        <div className="w-full space-y-2.5 pt-1">
          <div className="flex items-center gap-3 text-[11px] text-white/35">
            <span className="h-px flex-1 bg-white/10" />
            <span>atau langsung putar</span>
            <span className="h-px flex-1 bg-white/10" />
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              onContinueGuest();
            }}
            className="w-full min-h-[48px] h-12 px-4 rounded-2xl bg-[#131915] hover:bg-[#1B241E] border border-[#C4F135]/45 text-[#C4F135] text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[#C4F135]"
          >
            <UserRound className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Lanjut tanpa akun (Tamu)</span>
          </button>

          <p className="text-[11px] text-white/45 inline-flex items-center justify-center gap-1.5 leading-snug">
            <ShieldCheck className="w-3.5 h-3.5 text-[#C4F135]/80 shrink-0" aria-hidden="true" />
            <span>Pemutar, offline, EQ, Booster, Studio &amp; Cam berjalan penuh tanpa akun.</span>
          </p>
        </div>
      </div>
    </main>
  );
};
