import React, { useEffect, useState } from 'react';
import { ArrowLeft, Mail } from 'lucide-react';
import { BRAND } from '../brand/brand';
import { useAuthState } from '../services/auth/authState';
import { validateOtpCode } from '../services/auth/entryGate';
import {
  completeManualOAuthCallback,
  startOAuthLogin,
  type UserAuthProfile,
} from '../services/auth/oauthManager';
import { supabase } from '../services/social/supabaseClient';
import { isDesktopElectronRuntime } from '../lib/api';
import { triggerHaptic } from '../utils/appPreferences';

/**
 * THE ONE AND ONLY component in KLYX that renders "Masuk dengan ..." sign-in buttons (I18, I21).
 *
 * Invariants:
 * - For any in-app feature (`social`, `sync`, `spotifyImport`, `settings`, `onboarding`):
 *   - When `authState.status === 'restoring'`: renders a calm skeleton, NEVER login buttons (I17).
 *   - When `authState.status === 'signedIn'`: renders `null` — NEVER asks a signed-in user to log in again (I16).
 *   - Only renders sign-in controls when `authState.status === 'signedOut'` (Guest).
 * - For `feature === 'front_door'`: renders full sign-in controls on the Front Door screen.
 */

export type AuthPromptFeature =
  | 'front_door'
  | 'social'
  | 'sync'
  | 'spotifyImport'
  | 'settings'
  | 'onboarding';

export interface AuthPromptProps {
  feature: AuthPromptFeature;
  title?: string;
  description?: string;
  footnote?: string;
  compact?: boolean;
  authReason?: string | null;
  onAuthenticated?: (profile?: UserAuthProfile | null) => void;
  onBeforeStartOAuth?: () => void;
  showDiscordButton?: boolean;
  /** @deprecated Alias kept for backward compatibility; controls the Discord OAuth button */
  showSpotifyButton?: boolean;
  showEmailButton?: boolean;
}

const DEFAULT_COPY: Record<
  Exclude<AuthPromptFeature, 'front_door'>,
  { title: string; description: string; footnote?: string }
> = {
  social: {
    title: `Aktifkan ${BRAND.features.social} & Dengar Bersama`,
    description:
      'Kamu sedang di Mode Tamu. Masuk untuk mengirim lagu ke teman, menjaga Streak Api, dan membuka ruang Lingkar online.',
    footnote: `Tanpa masuk, kamu tetap bisa bermain ReFourX Quiz dan melihat Kalender Musik di tab atas.`,
  },
  sync: {
    title: 'Sinkronkan Playlist Lintas Perangkat',
    description:
      'Masuk satu kali untuk menyinkronkan playlist dan favoritmu ke Google Drive secara otomatis.',
  },
  spotifyImport: {
    title: 'Impor Spotify (Mode Pribadi)',
    description:
      'Hanya untuk pemilik aplikasi & maks. 5 akun uji terdaftar (kebijakan Spotify 2026). Untuk impor cepat tanpa login, gunakan tab Berkas atau Tempel Teks.',
  },
  settings: {
    title: 'Mode Tamu (Lokal)',
    description: `Sinkronkan playlist, riwayat dengar, dan ${BRAND.features.social} lintas perangkat.`,
  },
  onboarding: {
    title: `Masuk ke ${BRAND.name}`,
    description: 'Opsional — semua fitur pemutar lokal tetap berjalan penuh tanpa akun.',
  },
};

export const AuthPrompt: React.FC<AuthPromptProps> = ({
  feature,
  title,
  description,
  footnote,
  compact = false,
  authReason = null,
  onAuthenticated,
  onBeforeStartOAuth,
  showDiscordButton,
  showSpotifyButton = true,
  showEmailButton = true,
}) => {
  const showDiscord = showDiscordButton ?? showSpotifyButton;
  const authState = useAuthState();
  const [busyProvider, setBusyProvider] = useState<'google' | 'discord' | 'email' | 'otp' | null>(null);
  const [notice, setNotice] = useState<string | null>(authReason);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [emailStep, setEmailStep] = useState<'closed' | 'password' | 'email' | 'code'>('closed');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  const [manualOpen, setManualOpen] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const isDesktop = isDesktopElectronRuntime();

  useEffect(() => {
    if (authReason) setNotice(authReason);
  }, [authReason]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [resendCooldown]);

  // HARD GUARD (I16, I17): In-app screens NEVER show login controls while restoring or signedIn!
  if (feature !== 'front_door') {
    if (authState.status === 'restoring') {
      return (
        <div
          className="rounded-3xl bg-[#141414] border border-white/[0.08] p-6 space-y-4 animate-pulse"
          aria-busy="true"
          aria-label="Memulihkan sesi tersimpan"
        >
          <div className="h-5 w-44 rounded bg-white/10" />
          <div className="h-3.5 w-64 rounded bg-white/[0.06]" />
          <div className="h-11 rounded-2xl bg-white/[0.06]" />
          <p className="text-xs text-white/55">Memulihkan sesi tersimpan...</p>
        </div>
      );
    }
    if (authState.status === 'signedIn') {
      return null;
    }
  }

  const handleOAuth = async (provider: 'google' | 'discord') => {
    triggerHaptic(8);
    onBeforeStartOAuth?.();
    setErrorMsg(null);
    setNotice(null);
    setBusyProvider(provider);
    const label = provider === 'google' ? 'Google' : 'Discord';
    try {
      const res = await startOAuthLogin(provider);
      if (res.completed && res.profile) {
        setNotice(`Berhasil masuk sebagai ${res.profile.name}.`);
        onAuthenticated?.(res.profile);
      } else if (!res.started) {
        setErrorMsg(
          res.message ||
            `Masuk dengan ${label} belum tersedia di perangkat ini.`
        );
      } else {
        setNotice(`Membuka halaman masuk ${label}...`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memulai proses masuk.');
    } finally {
      setBusyProvider(null);
    }
  };

  const handlePasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = emailInput.trim();
    if (!cleaned || !cleaned.includes('@')) {
      setErrorMsg('Masukkan alamat email yang valid.');
      return;
    }
    if (!passwordInput || passwordInput.length < 6) {
      setErrorMsg('Kata sandi minimal 6 karakter.');
      return;
    }
    triggerHaptic(8);
    setErrorMsg(null);
    setNotice('Memeriksa akun...');
    setBusyProvider('email');
    try {
      const res = await supabase.auth.signInWithPassword(cleaned, passwordInput);
      if (res.data.session) {
        setPasswordInput('');
        setNotice('Berhasil masuk!');
        onAuthenticated?.();
      } else {
        setNotice(null);
        setErrorMsg(res.error || 'Email atau kata sandi salah.');
      }
    } catch (err) {
      setNotice(null);
      setErrorMsg(err instanceof Error ? err.message : 'Gagal masuk dengan email.');
    } finally {
      setBusyProvider(null);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = emailInput.trim();
    if (!cleaned || !cleaned.includes('@')) {
      setErrorMsg('Masukkan alamat email yang valid.');
      return;
    }
    triggerHaptic(8);
    setErrorMsg(null);
    setNotice('Mengirim kode 6 digit ke email Anda...');
    setBusyProvider('otp');
    try {
      const res = await supabase.auth.signInWithOtp(cleaned);
      if (res.ok) {
        setEmailStep('code');
        setResendCooldown(30);
        setNotice(`Kode 6 digit terkirim ke ${cleaned}.`);
      } else {
        setNotice(null);
        setErrorMsg(res.error || 'Gagal mengirim kode verifikasi. Periksa koneksi Anda.');
      }
    } catch (err) {
      setNotice(null);
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengirim kode OTP.');
    } finally {
      setBusyProvider(null);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateOtpCode(otpInput);
    if (!validation.valid) {
      setErrorMsg(validation.error || 'Kode verifikasi tidak valid.');
      return;
    }
    triggerHaptic(10);
    setErrorMsg(null);
    setNotice('Memverifikasi kode...');
    setBusyProvider('otp');
    try {
      const res = await supabase.auth.verifyOtp(emailInput.trim(), validation.normalized);
      if (res.data.session) {
        setNotice('Berhasil masuk!');
        onAuthenticated?.();
      } else {
        setNotice(null);
        setErrorMsg(res.error || 'Kode salah atau kedaluwarsa. Coba kirim ulang.');
      }
    } catch (err) {
      setNotice(null);
      setErrorMsg(err instanceof Error ? err.message : 'Verifikasi kode gagal.');
    } finally {
      setBusyProvider(null);
    }
  };

  const handleManualCallback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    setErrorMsg(null);
    setNotice('Memproses tautan callback...');
    try {
      const res = await completeManualOAuthCallback(manualInput.trim());
      if (res.handled && !res.error) {
        setManualInput('');
        setManualOpen(false);
        setNotice(res.message || 'Berhasil masuk!');
        onAuthenticated?.(res.profile ?? null);
      } else {
        setNotice(null);
        setErrorMsg(res.message || 'Tautan callback tidak valid.');
      }
    } catch (err) {
      setNotice(null);
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses callback manual.');
    }
  };

  const resolvedTitle =
    title ?? (feature !== 'front_door' ? DEFAULT_COPY[feature].title : undefined);
  const resolvedDesc =
    description ?? (feature !== 'front_door' ? DEFAULT_COPY[feature].description : undefined);
  const resolvedFootnote =
    footnote ?? (feature !== 'front_door' ? DEFAULT_COPY[feature].footnote : undefined);

  const isFrontDoor = feature === 'front_door';

  const controls = (
    <div className="space-y-2.5">
      {emailStep === 'closed' ? (
        <>
          <div className={compact ? 'grid grid-cols-2 gap-2' : 'space-y-2.5'}>
            <button
              type="button"
              disabled={busyProvider !== null}
              aria-label="Masuk dengan Google"
              onClick={() => void handleOAuth('google')}
              className="w-full min-h-[44px] h-11 sm:h-12 px-4 rounded-2xl bg-[#FFFFFF] hover:bg-white/90 disabled:opacity-60 text-[#060606] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8F21D]"
            >
              <svg viewBox="0 0 24 24" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.805 10.023h-9.79v3.954h5.616c-.242 1.298-.978 2.398-2.082 3.137v2.606h3.368c1.97-1.814 3.105-4.487 3.105-7.66 0-.707-.063-1.387-.217-2.037z"
                />
                <path
                  fill="currentColor"
                  d="M12.015 22c2.796 0 5.14-.927 6.854-2.512l-3.368-2.606c-.933.626-2.126.996-3.486.996-2.681 0-4.951-1.81-5.763-4.244H2.77v2.69C4.476 19.713 7.972 22 12.015 22z"
                />
                <path
                  fill="currentColor"
                  d="M6.252 13.634a6.06 6.06 0 0 1-.315-1.91c0-.664.114-1.309.315-1.91V7.124H2.77A10.005 10.005 0 0 0 1.75 11.724c0 1.613.386 3.14 1.02 4.6l3.482-2.69z"
                />
                <path
                  fill="currentColor"
                  d="M12.015 5.57c1.52 0 2.885.523 3.96 1.549l2.97-2.97C17.15 2.48 14.806 1.45 12.015 1.45 7.972 1.45 4.476 3.736 2.77 7.124l3.482 2.69c.812-2.434 3.082-4.244 5.763-4.244z"
                />
              </svg>
              <span>
                {busyProvider === 'google'
                  ? 'Membuka Google...'
                  : compact
                    ? 'Google'
                    : isFrontDoor
                      ? 'Continue with Google'
                      : 'Masuk dengan Google'}
              </span>
            </button>

            {showDiscord && (
              <button
                type="button"
                disabled={busyProvider !== null}
                aria-label="Masuk dengan Discord"
                onClick={() => void handleOAuth('discord')}
                className="w-full min-h-[44px] h-11 sm:h-12 px-4 rounded-2xl bg-white/10 hover:bg-[#5865F2]/25 hover:border-[#5865F2]/60 disabled:opacity-60 border border-white/10 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5865F2]"
              >
                <svg viewBox="0 0 24 24" className="w-[18px] h-[18px] shrink-0 text-[#5865F2]" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"
                  />
                </svg>
                <span>
                  {busyProvider === 'discord'
                    ? 'Membuka Discord...'
                    : compact
                      ? 'Discord'
                      : 'Masuk dengan Discord'}
                </span>
              </button>
            )}
          </div>

          {showEmailButton && (
            <button
              type="button"
              disabled={busyProvider !== null}
              aria-label="Masuk dengan Email"
              onClick={() => {
                triggerHaptic(6);
                setErrorMsg(null);
                setNotice(null);
                setEmailStep('password');
              }}
              className="w-full min-h-[44px] h-11 px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] disabled:opacity-60 border border-white/10 text-xs sm:text-sm font-semibold text-white/90 inline-flex items-center justify-center gap-2 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8F21D]"
            >
              <Mail className="w-4 h-4 text-[#B8F21D]" aria-hidden="true" />
              <span>{isFrontDoor ? 'Sign in with Email & Password' : 'Masuk dengan Email'}</span>
            </button>
          )}
        </>
      ) : (
        <form
          onSubmit={(e) =>
            void (emailStep === 'password'
              ? handlePasswordSignIn(e)
              : emailStep === 'code'
                ? handleVerifyOtp(e)
                : handleSendOtp(e))
          }
          className="rounded-2xl bg-[#060606]/70 border border-white/10 p-4 space-y-3 text-left backdrop-blur-md"
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setEmailStep('closed');
                setErrorMsg(null);
                setNotice(null);
              }}
              className="min-h-[36px] inline-flex items-center gap-1 text-xs text-white/65 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setNotice(null);
                setEmailStep(emailStep === 'password' ? 'email' : 'password');
              }}
              className="text-[11px] font-semibold text-[#B8F21D] hover:underline cursor-pointer"
            >
              {emailStep === 'password' ? 'Pakai Kode OTP 6 Digit' : 'Pakai Kata Sandi'}
            </button>
          </div>

          <div className="space-y-2">
            <label htmlFor={`klyx-otp-email-${feature}`} className="sr-only">
              Alamat Email
            </label>
            <input
              id={`klyx-otp-email-${feature}`}
              type="email"
              required
              autoComplete="email"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="nama@email.com"
              className="w-full min-h-[44px] h-11 px-3.5 rounded-xl bg-[#060606]/80 border border-white/15 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#B8F21D] focus:ring-2 focus:ring-[#B8F21D]/40 transition-shadow"
            />

            {emailStep === 'password' && (
              <>
                <label htmlFor={`klyx-auth-password-${feature}`} className="sr-only">
                  Kata Sandi
                </label>
                <input
                  id={`klyx-auth-password-${feature}`}
                  type="password"
                  required
                  minLength={6}
                  autoComplete="current-password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Kata sandi"
                  className="w-full min-h-[44px] h-11 px-3.5 rounded-xl bg-[#060606]/80 border border-white/15 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#B8F21D] focus:ring-2 focus:ring-[#B8F21D]/40 transition-shadow"
                />
              </>
            )}

            {emailStep === 'code' && (
              <>
                <label htmlFor={`klyx-otp-code-${feature}`} className="sr-only">
                  Kode verifikasi 6 digit
                </label>
                <input
                  id={`klyx-otp-code-${feature}`}
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  required
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value)}
                  placeholder="Masukkan kode 6 digit"
                  className="w-full min-h-[44px] h-11 px-3.5 rounded-xl bg-[#060606]/80 border border-white/15 text-sm font-mono tracking-[0.25em] text-white placeholder:tracking-normal placeholder:text-white/35 focus:outline-none focus:border-[#B8F21D] focus:ring-2 focus:ring-[#B8F21D]/40 transition-shadow"
                />
              </>
            )}
          </div>

          <button
            type="submit"
            disabled={busyProvider !== null}
            className="w-full min-h-[44px] h-11 rounded-xl bg-[#B8F21D] hover:bg-[#CAFA45] disabled:opacity-60 text-[#060606] text-xs sm:text-sm font-bold cursor-pointer transition-colors"
          >
            {busyProvider === 'email' || busyProvider === 'otp'
              ? 'Memproses...'
              : emailStep === 'password'
                ? 'Masuk'
                : emailStep === 'code'
                  ? 'Verifikasi Kode'
                  : 'Kirim Kode ke Email'}
          </button>

          {emailStep === 'code' && (
            <button
              type="button"
              disabled={resendCooldown > 0 || busyProvider !== null}
              onClick={(e) => void handleSendOtp(e as unknown as React.FormEvent)}
              className="w-full text-[11px] text-white/55 hover:text-white disabled:opacity-45 cursor-pointer"
            >
              {resendCooldown > 0 ? `Kirim ulang kode (${resendCooldown} dtk)` : 'Kirim ulang kode'}
            </button>
          )}
        </form>
      )}

      {isDesktop && (
        <div className="pt-0.5 text-center">
          <button
            type="button"
            onClick={() => setManualOpen((v) => !v)}
            className="text-[11px] text-white/50 hover:text-white underline cursor-pointer"
          >
            {manualOpen
              ? 'Sembunyikan tempel tautan manual'
              : 'Browser tidak kembali otomatis? Tempel tautan/kode callback'}
          </button>
          {manualOpen && (
            <form onSubmit={(e) => void handleManualCallback(e)} className="mt-2 flex gap-2">
              <input
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="takt://auth?code=... atau kode"
                className="flex-1 min-h-[44px] h-11 px-3 rounded-xl bg-[#0B0F0C] border border-white/15 text-xs text-white"
              />
              <button
                type="submit"
                className="min-h-[44px] h-11 px-3.5 rounded-xl bg-[#F4F7F4] text-[#0B0F0C] text-xs font-bold cursor-pointer"
              >
                Selesaikan
              </button>
            </form>
          )}
        </div>
      )}

      {errorMsg && (
        <p role="alert" className="text-xs text-rose-300 leading-relaxed">
          {errorMsg}
        </p>
      )}
      {!errorMsg && (notice || authState.reason) && (
        <p className="text-xs text-[#C4F135] leading-relaxed">{notice || authState.reason}</p>
      )}
    </div>
  );

  if (feature === 'front_door' || feature === 'settings' || feature === 'onboarding') {
    return controls;
  }

  return (
    <div
      data-auth-prompt={feature}
      className="rounded-3xl bg-[#141414] border border-white/[0.08] p-6 sm:p-8 text-center max-w-xl mx-auto space-y-5"
    >
      <div className="space-y-2">
        {resolvedTitle && (
          <h2 className="font-display text-lg sm:text-xl font-bold text-[#FFFFFF]">
            {resolvedTitle}
          </h2>
        )}
        {resolvedDesc && (
          <p className="text-xs sm:text-sm text-white/65 leading-relaxed">{resolvedDesc}</p>
        )}
      </div>
      <div className="max-w-sm mx-auto">{controls}</div>
      {resolvedFootnote && <p className="text-xs text-white/45">{resolvedFootnote}</p>}
    </div>
  );
};
