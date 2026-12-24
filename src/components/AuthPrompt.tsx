import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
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
 * THE ONE AND ONLY component in ReFourX that renders "Masuk dengan ..." sign-in buttons (I18, I21).
 *
 * Invariants:
 * - For any in-app feature (`social`, `sync`, `spotifyImport`, `settings`, `onboarding`):
 *   - When `authState.status === 'restoring'`: renders a calm skeleton, NEVER login buttons (I17).
 *   - When `authState.status === 'signedIn'`: renders `null` — NEVER asks a signed-in user to log in again (I16).
 *   - Only renders sign-in controls when `authState.status === 'signedOut'` (Guest).
 * - For `feature === 'front_door'`: renders full dark-glass editorial sign-in controls on the Front Door screen.
 * - Zero native HTML5 validation tooltips (`noValidate` on every `<form>`), custom kinetic error shake,
 *   Sonic Vault 6-digit OTP boxes, and ReFourX Vault Unlock morphing checkmark transition.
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
  oauthError?: string | null;
  onDismissOAuthError?: () => void;
  secondaryFooterSlot?: React.ReactNode;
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

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_RESEND_SECONDS = 60;
const VAULT_UNLOCK_DELAY_MS = 620;

const DiscordIcon: React.FC<{ className?: string }> = ({ className = 'w-[18px] h-[18px] shrink-0' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      fill="currentColor"
      d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"
    />
  </svg>
);

const GoogleIcon: React.FC<{ className?: string }> = ({ className = 'w-[17px] h-[17px] shrink-0' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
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
);

type EmailStep = 'closed' | 'password' | 'signup' | 'forgot' | 'email' | 'code';

export const AuthPrompt: React.FC<AuthPromptProps> = ({
  feature,
  title,
  description,
  footnote,
  compact = false,
  authReason = null,
  oauthError = null,
  onDismissOAuthError,
  secondaryFooterSlot,
  onAuthenticated,
  onBeforeStartOAuth,
  showDiscordButton,
  showSpotifyButton = true,
  showEmailButton = true,
}) => {
  const showDiscord = showDiscordButton ?? showSpotifyButton;
  const authState = useAuthState();
  const [busyProvider, setBusyProvider] = useState<'google' | 'discord' | 'email' | 'otp' | null>(null);
  const [lastProvider, setLastProvider] = useState<'google' | 'discord'>('discord');
  const [notice, setNotice] = useState<string | null>(authReason);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
    otp?: string;
  }>({});
  const [shakeNonce, setShakeNonce] = useState(0);
  const [vaultUnlocked, setVaultUnlocked] = useState(false);

  const redirectReleaseTimerRef = useRef<number | null>(null);
  const vaultUnlockTimerRef = useRef<number | null>(null);

  const [emailStep, setEmailStep] = useState<EmailStep>('closed');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [resendCooldown, setResendCooldown] = useState(0);
  const otpBoxRefs = useRef<Array<HTMLInputElement | null>>([]);

  const [manualOpen, setManualOpen] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const isDesktop = isDesktopElectronRuntime();

  useEffect(() => {
    if (authReason) setNotice(authReason);
  }, [authReason]);

  useEffect(() => {
    return () => {
      if (redirectReleaseTimerRef.current !== null) {
        window.clearTimeout(redirectReleaseTimerRef.current);
      }
      if (vaultUnlockTimerRef.current !== null) {
        window.clearTimeout(vaultUnlockTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [resendCooldown]);

  // Auto-focus first Sonic Vault OTP box when entering code step
  useEffect(() => {
    if (emailStep === 'code') {
      const id = window.setTimeout(() => {
        otpBoxRefs.current[0]?.focus();
      }, 60);
      return () => window.clearTimeout(id);
    }
  }, [emailStep]);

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

  const clearRedirectReleaseTimer = () => {
    if (redirectReleaseTimerRef.current !== null) {
      window.clearTimeout(redirectReleaseTimerRef.current);
      redirectReleaseTimerRef.current = null;
    }
  };

  const triggerKineticError = (
    bannerMessage: string | null,
    nextFields: { email?: string; password?: string; otp?: string } = {}
  ) => {
    triggerHaptic(18);
    setFieldErrors(nextFields);
    if (bannerMessage !== null) setErrorMsg(bannerMessage);
    setShakeNonce((n) => n + 1);
  };

  const triggerVaultUnlock = (profile?: UserAuthProfile | null) => {
    triggerHaptic(12);
    setErrorMsg(null);
    setFieldErrors({});
    setVaultUnlocked(true);
    setNotice('Akses Diterima • Menyiapkan ruangmu...');
    if (vaultUnlockTimerRef.current !== null) {
      window.clearTimeout(vaultUnlockTimerRef.current);
    }
    vaultUnlockTimerRef.current = window.setTimeout(() => {
      vaultUnlockTimerRef.current = null;
      onAuthenticated?.(profile ?? null);
    }, VAULT_UNLOCK_DELAY_MS);
  };

  const handleOAuth = async (provider: 'google' | 'discord') => {
    if (busyProvider !== null || vaultUnlocked) return;
    triggerHaptic(8);
    onBeforeStartOAuth?.();
    onDismissOAuthError?.();
    clearRedirectReleaseTimer();
    setErrorMsg(null);
    setFieldErrors({});
    setNotice(null);
    setLastProvider(provider);
    setBusyProvider(provider);
    const label = provider === 'google' ? 'Google' : 'Discord';
    let keepBusyForRedirect = false;
    try {
      const res = await startOAuthLogin(provider);
      if (res.completed && res.profile) {
        triggerVaultUnlock(res.profile);
      } else if (!res.started) {
        triggerKineticError(
          res.message ||
            `Masuk dengan ${label} belum tersedia saat ini. Periksa koneksi lalu coba lagi.`
        );
      } else {
        setNotice(`Menghubungkan ke ${label}...`);
        keepBusyForRedirect = true;
        redirectReleaseTimerRef.current = window.setTimeout(() => {
          setBusyProvider(null);
          redirectReleaseTimerRef.current = null;
        }, 2200);
      }
    } catch (err) {
      triggerKineticError(
        err instanceof Error
          ? err.message
          : `Gagal menghubungkan ke ${label}. Periksa koneksi internetmu.`
      );
    } finally {
      if (!keepBusyForRedirect) {
        setBusyProvider(null);
      }
    }
  };

  const handleRetryError = () => {
    setErrorMsg(null);
    setFieldErrors({});
    onDismissOAuthError?.();
    if (emailStep === 'closed') {
      void handleOAuth(lastProvider);
    }
  };

  const validateEmailField = (raw: string): string | null => {
    const cleaned = raw.trim();
    if (!cleaned) return 'Alamat email wajib diisi.';
    if (!EMAIL_RE.test(cleaned)) return 'Format email belum valid (contoh: nama@gmail.com).';
    return null;
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyProvider !== null || vaultUnlocked) return;
    const cleaned = emailInput.trim();
    const emailErr = validateEmailField(cleaned);
    const pwErr = !passwordInput
      ? 'Kata sandi wajib diisi.'
      : passwordInput.length < 6
        ? 'Kata sandi minimal 6 karakter.'
        : undefined;

    if (emailErr || pwErr) {
      triggerKineticError(null, {
        email: emailErr || undefined,
        password: pwErr,
      });
      return;
    }

    triggerHaptic(8);
    onDismissOAuthError?.();
    setErrorMsg(null);
    setFieldErrors({});
    setNotice(emailStep === 'signup' ? 'Membuat akun baru...' : 'Memeriksa kredensial...');
    setBusyProvider('email');
    try {
      if (emailStep === 'signup') {
        const res = await supabase.auth.signUp(cleaned, passwordInput);
        if (res.data.session) {
          setPasswordInput('');
          triggerVaultUnlock();
        } else if (!res.error && res.data.needsEmailConfirmation) {
          setPasswordInput('');
          setNotice(
            `Akun dibuat! Periksa inbox ${cleaned} untuk mengonfirmasi email, atau masuk memakai Kode OTP.`
          );
          setEmailStep('password');
        } else {
          setNotice(null);
          triggerKineticError(res.error || 'Pendaftaran akun gagal. Coba periksa email kamu.');
        }
      } else {
        const res = await supabase.auth.signInWithPassword(cleaned, passwordInput);
        if (res.data.session) {
          setPasswordInput('');
          triggerVaultUnlock();
        } else {
          setNotice(null);
          triggerKineticError(res.error || 'Email atau kata sandi belum cocok.', {
            password: 'Periksa kembali email atau kata sandi kamu.',
          });
        }
      }
    } catch (err) {
      setNotice(null);
      triggerKineticError(err instanceof Error ? err.message : 'Gagal masuk dengan email.');
    } finally {
      setBusyProvider(null);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyProvider !== null || vaultUnlocked) return;
    const cleaned = emailInput.trim();
    const emailErr = validateEmailField(cleaned);
    if (emailErr) {
      triggerKineticError(null, { email: emailErr });
      return;
    }
    triggerHaptic(8);
    onDismissOAuthError?.();
    setErrorMsg(null);
    setFieldErrors({});
    setNotice('Mengirim tautan reset kata sandi...');
    setBusyProvider('email');
    try {
      const res = await supabase.auth.resetPasswordForEmail(cleaned);
      if (res.ok) {
        setNotice(`Tautan reset sandi telah dikirim ke ${cleaned}. Periksa inbox atau folder Spam.`);
      } else {
        setNotice(null);
        triggerKineticError(res.error || 'Gagal mengirim tautan reset kata sandi.');
      }
    } catch (err) {
      setNotice(null);
      triggerKineticError(err instanceof Error ? err.message : 'Gagal mengirim reset sandi.');
    } finally {
      setBusyProvider(null);
    }
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (busyProvider !== null || vaultUnlocked) return;
    const cleaned = emailInput.trim();
    const emailErr = validateEmailField(cleaned);
    if (emailErr) {
      triggerKineticError(null, { email: emailErr });
      return;
    }
    triggerHaptic(8);
    onDismissOAuthError?.();
    setErrorMsg(null);
    setFieldErrors({});
    setNotice('Mengirim kode 6 digit ke Gmail / email kamu...');
    setBusyProvider('otp');
    try {
      const res = await supabase.auth.signInWithOtp(cleaned);
      if (res.ok) {
        setOtpDigits(['', '', '', '', '', '']);
        setEmailStep('code');
        setResendCooldown(OTP_RESEND_SECONDS);
        setNotice(`Kode 6 digit terkirim ke ${cleaned}.`);
      } else {
        setNotice(null);
        triggerKineticError(res.error || 'Gagal mengirim kode verifikasi. Periksa koneksi kamu.');
      }
    } catch (err) {
      setNotice(null);
      triggerKineticError(err instanceof Error ? err.message : 'Gagal mengirim kode OTP.');
    } finally {
      setBusyProvider(null);
    }
  };

  const verifyOtpCodeString = async (rawCode: string) => {
    if (busyProvider !== null || vaultUnlocked) return;
    const validation = validateOtpCode(rawCode);
    if (!validation.valid || validation.normalized.length < 6) {
      triggerKineticError(null, {
        otp: validation.error || 'Masukkan lengkap 6 digit angka dari email kamu.',
      });
      return;
    }
    triggerHaptic(10);
    onDismissOAuthError?.();
    setErrorMsg(null);
    setFieldErrors({});
    setNotice('Memverifikasi kode Sonic Vault...');
    setBusyProvider('otp');
    try {
      const res = await supabase.auth.verifyOtp(emailInput.trim(), validation.normalized);
      if (res.data.session) {
        triggerVaultUnlock();
      } else {
        setNotice(null);
        triggerKineticError(res.error || 'Kode salah atau kedaluwarsa. Coba kirim ulang.', {
          otp: 'Kode tidak cocok atau sudah kedaluwarsa.',
        });
      }
    } catch (err) {
      setNotice(null);
      triggerKineticError(err instanceof Error ? err.message : 'Verifikasi kode gagal.', {
        otp: 'Verifikasi kode gagal.',
      });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    await verifyOtpCodeString(otpDigits.join(''));
  };

  const handleOtpBoxChange = (idx: number, rawValue: string) => {
    const digitsOnly = rawValue.replace(/\D/g, '');
    setFieldErrors((prev) => (prev.otp ? { ...prev, otp: undefined } : prev));
    setErrorMsg(null);

    if (digitsOnly.length > 1) {
      // Smart paste / OS SMS-or-Gmail autofill (one-time-code)
      const chars = digitsOnly.slice(0, 6).split('');
      const next = ['', '', '', '', '', ''];
      for (let i = 0; i < chars.length; i++) next[i] = chars[i];
      setOtpDigits(next);
      const focusIdx = Math.min(chars.length, 5);
      otpBoxRefs.current[focusIdx]?.focus();
      if (chars.length === 6) {
        void verifyOtpCodeString(next.join(''));
      }
      return;
    }

    const next = [...otpDigits];
    next[idx] = digitsOnly;
    setOtpDigits(next);

    if (digitsOnly && idx < 5) {
      otpBoxRefs.current[idx + 1]?.focus();
    } else if (digitsOnly && idx === 5 && next.every((d) => d.length === 1)) {
      void verifyOtpCodeString(next.join(''));
    }
  };

  const handleOtpBoxKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (otpDigits[idx]) {
        const next = [...otpDigits];
        next[idx] = '';
        setOtpDigits(next);
      } else if (idx > 0) {
        e.preventDefault();
        const next = [...otpDigits];
        next[idx - 1] = '';
        setOtpDigits(next);
        otpBoxRefs.current[idx - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      e.preventDefault();
      otpBoxRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < 5) {
      e.preventDefault();
      otpBoxRefs.current[idx + 1]?.focus();
    }
  };

  const handleOtpBoxPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i++) next[i] = pasted[i];
    setOtpDigits(next);
    setFieldErrors((prev) => (prev.otp ? { ...prev, otp: undefined } : prev));
    otpBoxRefs.current[Math.min(pasted.length, 5)]?.focus();
    if (pasted.length === 6) {
      void verifyOtpCodeString(pasted);
    }
  };

  const handleManualCallback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    onDismissOAuthError?.();
    setErrorMsg(null);
    setNotice('Memproses tautan callback...');
    try {
      const res = await completeManualOAuthCallback(manualInput.trim());
      if (res.handled && !res.error) {
        setManualInput('');
        setManualOpen(false);
        triggerVaultUnlock(res.profile ?? null);
      } else {
        setNotice(null);
        triggerKineticError(res.message || 'Tautan callback tidak valid.');
      }
    } catch (err) {
      setNotice(null);
      triggerKineticError(err instanceof Error ? err.message : 'Gagal memproses callback manual.');
    }
  };

  const resolvedTitle =
    title ?? (feature !== 'front_door' ? DEFAULT_COPY[feature].title : undefined);
  const resolvedDesc =
    description ?? (feature !== 'front_door' ? DEFAULT_COPY[feature].description : undefined);
  const resolvedFootnote =
    footnote ?? (feature !== 'front_door' ? DEFAULT_COPY[feature].footnote : undefined);

  const isFrontDoor = feature === 'front_door';
  const activeError = errorMsg || oauthError;
  const countdownRatio = resendCooldown / OTP_RESEND_SECONDS;
  const ringRadius = 9;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - countdownRatio);

  // ReFourX Vault Unlock Success Card (Emerald/Cyan Sweep + Morphing SVG Checkmark)
  if (vaultUnlocked) {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="auth-vault-unlock"
        className="rfx-vault-unlock-sweep relative overflow-hidden rounded-2xl bg-[rgba(10,16,14,0.88)] border border-[#7DFF3B]/45 px-5 py-6 text-center shadow-[0_0_32px_rgba(125,255,59,0.16),inset_0_1px_0_rgba(125,255,59,0.22)]"
      >
        <div className="relative z-10 flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#7DFF3B]/20 to-[#38BDF8]/20 border border-[#7DFF3B]/50 flex items-center justify-center">
            <svg viewBox="0 0 28 28" className="w-6 h-6 text-[#7DFF3B]" fill="none" aria-hidden="true">
              <path
                d="M6.5 14.5L11.5 19.5L21.5 9"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="rfx-check-draw"
              />
            </svg>
          </div>
          <p className="text-sm font-semibold tracking-[-0.01em] text-[#F5F7FA]">
            Akses Diterima • Menyiapkan ruangmu...
          </p>
        </div>
      </div>
    );
  }

  const switchEmailMode = (next: EmailStep) => {
    triggerHaptic(5);
    setErrorMsg(null);
    setFieldErrors({});
    setNotice(null);
    setEmailStep(next);
  };

  const emailForm = (
    <form
      key={`email-form-${emailStep}-${shakeNonce}`}
      noValidate
      onSubmit={(e) => {
        if (emailStep === 'password' || emailStep === 'signup') {
          void handlePasswordSubmit(e);
        } else if (emailStep === 'forgot') {
          void handleForgotPassword(e);
        } else if (emailStep === 'code') {
          void handleVerifyOtp(e);
        } else {
          void handleSendOtp(e);
        }
      }}
      className={`rounded-2xl bg-white/[0.04] border border-white/[0.09] p-4 space-y-3.5 text-left backdrop-blur-md ${
        shakeNonce > 0 && (fieldErrors.email || fieldErrors.password || fieldErrors.otp)
          ? 'rfx-error-shake'
          : ''
      }`}
    >
      {/* Top Row: Back + Mode Tabs */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => switchEmailMode('closed')}
          className="min-h-[36px] inline-flex items-center gap-1.5 text-xs text-white/70 hover:text-white cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Kembali</span>
        </button>

        {/* Clean 2-tab editorial switcher: Sandi vs Kode OTP */}
        <div className="inline-flex items-center rounded-lg bg-white/[0.04] border border-white/[0.08] p-0.5">
          <button
            type="button"
            data-testid="auth-mode-password"
            onClick={() => switchEmailMode('password')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
              emailStep === 'password' || emailStep === 'signup' || emailStep === 'forgot'
                ? 'bg-white/[0.12] text-[#F5F7FA]'
                : 'text-white/55 hover:text-white/90'
            }`}
          >
            Sandi
          </button>
          <button
            type="button"
            data-testid="auth-mode-otp"
            onClick={() => switchEmailMode('email')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
              emailStep === 'email' || emailStep === 'code'
                ? 'bg-[#38BDF8]/20 text-[#7DD3FC]'
                : 'text-white/55 hover:text-white/90'
            }`}
          >
            OTP Gmail
          </button>
        </div>
      </div>

      {/* Sub-mode links for Email & Password: Masuk / Daftar / Lupa Sandi */}
      {(emailStep === 'password' || emailStep === 'signup' || emailStep === 'forgot') && (
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <div className="inline-flex items-center gap-3">
            <button
              type="button"
              data-testid="auth-submode-signin"
              onClick={() => switchEmailMode('password')}
              className={`font-semibold pb-0.5 border-b transition-colors cursor-pointer ${
                emailStep === 'password'
                  ? 'text-[#F5F7FA] border-[#F5F7FA]'
                  : 'text-white/50 border-transparent hover:text-white/80'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              data-testid="auth-submode-signup"
              onClick={() => switchEmailMode('signup')}
              className={`font-semibold pb-0.5 border-b transition-colors cursor-pointer ${
                emailStep === 'signup'
                  ? 'text-[#F5F7FA] border-[#F5F7FA]'
                  : 'text-white/50 border-transparent hover:text-white/80'
              }`}
            >
              Daftar Akun
            </button>
          </div>
          <button
            type="button"
            data-testid="auth-submode-forgot"
            onClick={() => switchEmailMode('forgot')}
            className={`font-medium transition-colors cursor-pointer ${
              emailStep === 'forgot' ? 'text-[#7DD3FC]' : 'text-white/50 hover:text-white/85'
            }`}
          >
            Lupa Sandi?
          </button>
        </div>
      )}

      {/* Email Field (always visible except during 6-box OTP entry where email chip is shown) */}
      {emailStep !== 'code' ? (
        <div className="space-y-2.5">
          <div>
            <label htmlFor={`klyx-otp-email-${feature}`} className="sr-only">
              Alamat Email
            </label>
            <input
              id={`klyx-otp-email-${feature}`}
              type="email"
              inputMode="email"
              autoComplete="email"
              aria-invalid={Boolean(fieldErrors.email)}
              value={emailInput}
              onChange={(e) => {
                setEmailInput(e.target.value);
                if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
              }}
              placeholder="nama@gmail.com"
              className={`w-full min-h-[44px] h-11 px-3.5 rounded-xl bg-[#07090D]/85 border text-sm text-[#F5F7FA] placeholder:text-white/35 focus:outline-none transition-all ${
                fieldErrors.email
                  ? 'border-[#FF4D4F] shadow-[0_0_0_3px_rgba(255,77,79,0.22)]'
                  : 'border-white/[0.12] focus:border-[#38BDF8] focus:ring-2 focus:ring-[#38BDF8]/30'
              }`}
            />
            {fieldErrors.email && (
              <p
                role="alert"
                data-testid="auth-field-error-email"
                className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-[#FF787A] font-medium"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0 animate-pulse" aria-hidden="true" />
                <span>{fieldErrors.email}</span>
              </p>
            )}
          </div>

          {(emailStep === 'password' || emailStep === 'signup') && (
            <div>
              <label htmlFor={`klyx-auth-password-${feature}`} className="sr-only">
                Kata Sandi
              </label>
              <div className="relative">
                <input
                  id={`klyx-auth-password-${feature}`}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={emailStep === 'signup' ? 'new-password' : 'current-password'}
                  aria-invalid={Boolean(fieldErrors.password)}
                  value={passwordInput}
                  onChange={(e) => {
                    setPasswordInput(e.target.value);
                    if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
                  }}
                  placeholder={emailStep === 'signup' ? 'Buat kata sandi (min. 6 karakter)' : 'Kata sandi'}
                  className={`w-full min-h-[44px] h-11 pl-3.5 pr-11 rounded-xl bg-[#07090D]/85 border text-sm text-[#F5F7FA] placeholder:text-white/35 focus:outline-none transition-all ${
                    fieldErrors.password
                      ? 'border-[#FF4D4F] shadow-[0_0_0_3px_rgba(255,77,79,0.22)]'
                      : 'border-white/[0.12] focus:border-[#38BDF8] focus:ring-2 focus:ring-[#38BDF8]/30'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg text-white/50 hover:text-white/90 inline-flex items-center justify-center cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {fieldErrors.password && (
                <p
                  role="alert"
                  data-testid="auth-field-error-password"
                  className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-[#FF787A] font-medium"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 animate-pulse" aria-hidden="true" />
                  <span>{fieldErrors.password}</span>
                </p>
              )}
            </div>
          )}
        </div>
      ) : (
        /* Sonic Vault 6-Digit OTP Box Array */
        <div className="space-y-3" data-testid="sonic-vault-otp">
          <div className="flex items-center justify-between gap-2 text-[11.5px] text-white/70">
            <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
              <ShieldCheck className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
              <span className="truncate">{emailInput.trim()}</span>
            </span>
            <button
              type="button"
              onClick={() => switchEmailMode('email')}
              className="text-[11px] font-medium text-[#7DD3FC] hover:text-white shrink-0 cursor-pointer"
            >
              Ganti email
            </button>
          </div>

          <div
            className="relative grid grid-cols-6 gap-1.5 sm:gap-2"
            role="group"
            aria-label="Kode verifikasi 6 digit"
          >
            {otpDigits.map((digit, idx) => (
              <input
                key={idx}
                ref={(el) => {
                  otpBoxRefs.current[idx] = el;
                }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                maxLength={6}
                aria-label={`Digit OTP ${idx + 1}`}
                aria-invalid={Boolean(fieldErrors.otp)}
                data-testid={`otp-box-${idx}`}
                value={digit}
                onChange={(e) => handleOtpBoxChange(idx, e.target.value)}
                onKeyDown={(e) => handleOtpBoxKeyDown(idx, e)}
                onPaste={handleOtpBoxPaste}
                className={`w-full min-w-[44px] min-h-[52px] h-[52px] rounded-xl bg-[#07090D]/90 border text-center font-mono text-lg font-bold tabular-nums text-[#F5F7FA] focus:outline-none transition-all ${
                  fieldErrors.otp
                    ? 'border-[#FF4D4F] shadow-[0_0_0_2px_rgba(255,77,79,0.25)]'
                    : digit
                      ? 'border-[#38BDF8]/70 bg-[#0D1622]/90 shadow-[0_0_16px_rgba(56,189,248,0.16)]'
                      : 'border-white/[0.13] focus:border-[#38BDF8] focus:ring-2 focus:ring-[#38BDF8]/40'
                }`}
              />
            ))}

            {/* Luminous scanning wave while verifying */}
            {busyProvider === 'otp' && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 -bottom-1.5 h-[2px] overflow-hidden rounded-full bg-white/10"
              >
                <div className="rfx-otp-scan h-full w-1/2 rounded-full bg-gradient-to-r from-transparent via-[#38BDF8] to-[#7DFF3B]" />
              </div>
            )}
          </div>

          {fieldErrors.otp && (
            <p
              role="alert"
              data-testid="auth-field-error-otp"
              className="inline-flex items-center gap-1.5 text-[11px] text-[#FF787A] font-medium"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0 animate-pulse" aria-hidden="true" />
              <span>{fieldErrors.otp}</span>
            </p>
          )}
        </div>
      )}

      <button
        type="submit"
        disabled={busyProvider !== null}
        data-testid="auth-email-submit"
        className="w-full min-h-[44px] h-11 rounded-xl bg-[#F5F7FA] hover:bg-white disabled:opacity-60 text-[#0A0C10] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.985] transition-all"
      >
        {(busyProvider === 'email' || busyProvider === 'otp') && (
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
        )}
        <span>
          {busyProvider === 'email' || busyProvider === 'otp'
            ? emailStep === 'code'
              ? 'Memverifikasi...'
              : 'Memproses...'
            : emailStep === 'password'
              ? 'Masuk'
              : emailStep === 'signup'
                ? 'Daftar Sekarang'
                : emailStep === 'forgot'
                  ? 'Kirim Tautan Reset'
                  : emailStep === 'code'
                    ? 'Verifikasi 6 Digit'
                    : 'Kirim Kode OTP ke Gmail'}
        </span>
      </button>

      {/* Circular SVG 60s Countdown + Resend Trigger */}
      {emailStep === 'code' && (
        <div className="flex items-center justify-center pt-0.5">
          <button
            type="button"
            disabled={resendCooldown > 0 || busyProvider !== null}
            data-testid="otp-resend-btn"
            onClick={() => void handleSendOtp()}
            className="min-h-[36px] px-3 rounded-lg inline-flex items-center gap-2 text-[11.5px] font-medium text-white/65 hover:text-white disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            {resendCooldown > 0 ? (
              <>
                <svg viewBox="0 0 24 24" className="w-4 h-4 -rotate-90 shrink-0" aria-hidden="true">
                  <circle
                    cx="12"
                    cy="12"
                    r={ringRadius}
                    fill="none"
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth="2.2"
                  />
                  <circle
                    cx="12"
                    cy="12"
                    r={ringRadius}
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringDashOffset}
                  />
                </svg>
                <span className="font-mono tabular-nums">
                  Kirim ulang kode dalam {resendCooldown} dtk
                </span>
              </>
            ) : (
              <>
                <KeyRound className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                <span>Kirim ulang kode 6 digit</span>
              </>
            )}
          </button>
        </div>
      )}
    </form>
  );

  const inlineErrorBanner = activeError ? (
    <div
      key={`err-banner-${shakeNonce}`}
      role="alert"
      data-testid="auth-inline-error"
      className="rfx-error-shake rounded-2xl bg-[rgba(255,77,79,0.12)] border border-[#FF4D4F]/30 px-3.5 py-3 text-left flex items-start justify-between gap-3"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <AlertCircle className="w-4 h-4 text-[#FF6B6E] shrink-0 mt-0.5 animate-pulse" aria-hidden="true" />
        <p className="text-xs text-[#FFD6D7] leading-relaxed break-words">{activeError}</p>
      </div>
      <button
        type="button"
        onClick={handleRetryError}
        className="shrink-0 min-h-[30px] px-2.5 py-1 rounded-lg bg-[#FF4D4F]/20 hover:bg-[#FF4D4F]/30 border border-[#FF4D4F]/35 text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
      >
        <RotateCcw className="w-3 h-3" aria-hidden="true" />
        <span>Coba Lagi</span>
      </button>
    </div>
  ) : null;

  // Front-Door Dark-Glass Editorial Layout (Google -> Discord -> Email & Password)
  if (isFrontDoor) {
    return (
      <div className="w-full space-y-3">
        {inlineErrorBanner}

        {emailStep === 'closed' ? (
          <div
            className="rfx-login-stagger space-y-2.5"
            style={{ '--rfx-stagger': 3 } as React.CSSProperties}
          >
            {/* 1. Primary Clean White: Continue with Google */}
            <button
              type="button"
              disabled={busyProvider !== null}
              aria-label="Continue with Google"
              aria-busy={busyProvider === 'google'}
              data-testid="login-google-cta"
              onClick={() => void handleOAuth('google')}
              className="w-full h-11 min-h-[44px] px-4 rounded-xl bg-[#F5F7FA] hover:bg-white disabled:opacity-70 disabled:cursor-wait text-[#0A0C10] text-[13.5px] font-semibold tracking-[-0.01em] inline-flex items-center justify-center gap-2.5 cursor-pointer active:scale-[0.985] shadow-[0_8px_24px_rgba(0,0,0,0.28)] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0C0E12] whitespace-nowrap"
            >
              {busyProvider === 'google' ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0 text-[#0A0C10]" aria-hidden="true" />
              ) : (
                <GoogleIcon className="w-[17px] h-[17px] shrink-0 text-[#0A0C10]" />
              )}
              <span>
                {busyProvider === 'google' ? 'Menghubungkan ke Google...' : 'Continue with Google'}
              </span>
            </button>

            {/* 2. Modern Blurple-Dark: Masuk dengan Discord */}
            {showDiscord && (
              <button
                type="button"
                disabled={busyProvider !== null}
                aria-label="Masuk dengan Discord"
                aria-busy={busyProvider === 'discord'}
                data-testid="login-discord-cta"
                onClick={() => void handleOAuth('discord')}
                className="rfx-discord-cta w-full h-11 min-h-[44px] px-4 rounded-xl text-white text-[13.5px] font-semibold tracking-[-0.01em] inline-flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-70 disabled:cursor-wait active:scale-[0.985] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#808CF8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0C0E12] whitespace-nowrap"
              >
                {busyProvider === 'discord' ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0 text-white" aria-hidden="true" />
                ) : (
                  <DiscordIcon className="w-[18px] h-[18px] shrink-0 text-white" />
                )}
                <span>
                  {busyProvider === 'discord'
                    ? 'Menghubungkan ke Discord...'
                    : 'Masuk dengan Discord'}
                </span>
              </button>
            )}

            {/* 3. Subtle Smoked Glass: Sign in with Email & Password / OTP */}
            {showEmailButton && (
              <button
                type="button"
                disabled={busyProvider !== null}
                aria-label="Sign in with Email & Password"
                data-testid="login-email-cta"
                onClick={() => {
                  triggerHaptic(6);
                  onDismissOAuthError?.();
                  setErrorMsg(null);
                  setFieldErrors({});
                  setNotice(null);
                  setEmailStep('password');
                }}
                className="w-full h-11 min-h-[44px] px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] disabled:opacity-60 border border-white/[0.08] hover:border-white/[0.15] text-[#EEF2F7] text-[13.5px] font-medium tracking-[-0.01em] inline-flex items-center justify-center gap-2.5 cursor-pointer active:scale-[0.985] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 whitespace-nowrap"
              >
                <Mail className="w-4 h-4 text-white/70 shrink-0" aria-hidden="true" />
                <span>Sign in with Email &amp; Password</span>
              </button>
            )}

            {secondaryFooterSlot}
          </div>
        ) : (
          emailForm
        )}

        {isDesktop && (
          <div className="pt-0.5 text-center">
            <button
              type="button"
              onClick={() => setManualOpen((v) => !v)}
              className="text-[11px] text-white/45 hover:text-white/85 underline underline-offset-2 cursor-pointer transition-colors"
            >
              {manualOpen
                ? 'Sembunyikan tempel tautan manual'
                : 'Browser tidak kembali otomatis? Tempel tautan callback'}
            </button>
            {manualOpen && (
              <form noValidate onSubmit={(e) => void handleManualCallback(e)} className="mt-2.5 flex gap-2">
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="takt://auth?code=... atau kode"
                  className="flex-1 min-h-[44px] h-11 px-3 rounded-xl bg-[#07090D] border border-white/[0.12] text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[#5865F2]"
                />
                <button
                  type="submit"
                  className="min-h-[44px] h-11 px-3.5 rounded-xl bg-[#F5F7FA] text-[#0A0C10] text-xs font-semibold cursor-pointer hover:bg-white transition-colors"
                >
                  Selesaikan
                </button>
              </form>
            )}
          </div>
        )}

        {!activeError && (notice || authState.reason) && (
          <p className="text-xs text-[#C8D3E1] text-center leading-relaxed">
            {notice || authState.reason}
          </p>
        )}
      </div>
    );
  }

  // Standard In-App Controls (Social, Sync, Settings, Onboarding Mini)
  const controls = (
    <div className="space-y-2.5">
      {inlineErrorBanner}
      {emailStep === 'closed' ? (
        <>
          <div className={compact ? 'grid grid-cols-2 gap-2' : 'space-y-2.5'}>
            {showDiscord && (
              <button
                type="button"
                disabled={busyProvider !== null}
                aria-label="Masuk dengan Discord"
                onClick={() => void handleOAuth('discord')}
                className="w-full min-h-[44px] h-11 sm:h-12 px-4 rounded-2xl bg-[#5865F2] hover:bg-[#6571F5] disabled:opacity-60 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5865F2]"
              >
                {busyProvider === 'discord' ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <DiscordIcon className="w-[18px] h-[18px] shrink-0 text-white" />
                )}
                <span>
                  {busyProvider === 'discord'
                    ? 'Menghubungkan ke Discord...'
                    : compact
                      ? 'Discord'
                      : 'Masuk dengan Discord'}
                </span>
              </button>
            )}

            <button
              type="button"
              disabled={busyProvider !== null}
              aria-label="Masuk dengan Google"
              onClick={() => void handleOAuth('google')}
              className="w-full min-h-[44px] h-11 sm:h-12 px-4 rounded-2xl bg-[#FFFFFF] hover:bg-white/90 disabled:opacity-60 text-[#060606] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4F135]"
            >
              <GoogleIcon className="w-[18px] h-[18px] shrink-0" />
              <span>
                {busyProvider === 'google'
                  ? 'Membuka Google...'
                  : compact
                    ? 'Google'
                    : 'Masuk dengan Google'}
              </span>
            </button>
          </div>

          {showEmailButton && (
            <button
              type="button"
              disabled={busyProvider !== null}
              aria-label="Masuk dengan Email"
              onClick={() => {
                triggerHaptic(6);
                setErrorMsg(null);
                setFieldErrors({});
                setNotice(null);
                setEmailStep('password');
              }}
              className="w-full min-h-[44px] h-11 px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] disabled:opacity-60 border border-white/10 text-xs sm:text-sm font-semibold text-white/90 inline-flex items-center justify-center gap-2 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4F135]"
            >
              <Mail className="w-4 h-4 text-[#C4F135]" aria-hidden="true" />
              <span>Masuk dengan Email</span>
            </button>
          )}
        </>
      ) : (
        emailForm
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
            <form noValidate onSubmit={(e) => void handleManualCallback(e)} className="mt-2 flex gap-2">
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

      {!activeError && (notice || authState.reason) && (
        <p className="text-xs text-[#C4F135] leading-relaxed">{notice || authState.reason}</p>
      )}
    </div>
  );

  if (feature === 'settings' || feature === 'onboarding') {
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
