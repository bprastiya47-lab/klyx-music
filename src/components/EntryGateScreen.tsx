import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Mail, ShieldCheck, UserRound } from 'lucide-react';
import { BRAND } from '../brand/brand';
import { KlyxMark, KlyxWordmark } from './TaktLogo';
import {
  completeManualOAuthCallback,
  startOAuthLogin,
  type UserAuthProfile,
} from '../services/auth/oauthManager';
import { supabase } from '../services/social/supabaseClient';
import { validateOtpCode } from '../services/auth/entryGate';
import { isDesktopElectronRuntime } from '../lib/api';
import { triggerHaptic } from '../utils/appPreferences';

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
  const [busyProvider, setBusyProvider] = useState<'google' | 'spotify' | 'otp' | null>(null);
  const [notice, setNotice] = useState<string | null>(authReason);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Email OTP state (inline 6-digit flow)
  const [emailStep, setEmailStep] = useState<'closed' | 'email' | 'code'>('closed');
  const [emailInput, setEmailInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  // Desktop manual fallback
  const [manualOpen, setManualOpen] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const isDesktop = isDesktopElectronRuntime();
  const headingRef = useRef<HTMLHeadingElement | null>(null);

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

  const handleOAuth = async (provider: 'google' | 'spotify') => {
    triggerHaptic(8);
    setErrorMsg(null);
    setNotice(null);
    setBusyProvider(provider);
    try {
      const res = await startOAuthLogin(provider);
      if (!res.started) {
        setErrorMsg(
          res.message ||
            `Masuk dengan ${provider === 'google' ? 'Google' : 'Spotify'} belum tersedia di perangkat ini.`
        );
      } else {
        setNotice(`Membuka halaman masuk ${provider === 'google' ? 'Google' : 'Spotify'}...`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memulai proses masuk.');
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
      if (res.handled && res.profile) {
        setNotice(res.message || 'Berhasil masuk!');
        onAuthenticated?.(res.profile);
      } else {
        setNotice(null);
        setErrorMsg(res.message || 'Tautan atau kode callback tidak dikenali.');
      }
    } catch (err) {
      setNotice(null);
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses callback.');
    }
  };

  return (
    <main
      role="main"
      aria-labelledby="klyx-entry-heading"
      className="relative min-h-[100dvh] w-full bg-[#0B0F0C] text-[#F4F7F4] flex flex-col items-center justify-between px-5 py-8 sm:py-12 overflow-y-auto"
    >
      {/* Subtle obsidian-lime radial atmosphere */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[420px]"
        style={{
          background:
            'radial-gradient(ellipse 80% 55% at 50% -10%, rgba(196, 241, 53, 0.16), transparent 70%)',
        }}
      />

      {/* Top spacer for balanced vertical rhythm */}
      <div className="w-full max-w-[400px] flex items-center justify-between text-[11px] font-mono tracking-[0.2em] uppercase text-white/45 relative z-10">
        <span>{BRAND.name} AUDIO</span>
        <span>v7.0</span>
      </div>

      {/* Center hero + action stack */}
      <div className="relative z-10 w-full max-w-[400px] my-auto py-8 flex flex-col items-center text-center">
        {/* Brand emblem + live spectrum pulse */}
        <div className="flex flex-col items-center gap-4 mb-6">
          <div className="w-20 h-20 rounded-[24px] bg-[#151B16] border border-[#C4F135]/20 shadow-[0_12px_40px_rgba(0,0,0,0.55)] flex items-center justify-center">
            <KlyxMark size={52} />
          </div>
          <KlyxWordmark height={24} />
          <div aria-hidden="true" className="flex items-end gap-1.5 h-6">
            {SPECTRUM_BARS.map((h, idx) => (
              <span
                key={idx}
                className={`w-1 rounded-full bg-[#C4F135]/80 takt-wave-${(idx % 4) + 1}`}
                style={{ height: `${Math.round(h * 0.72)}px` }}
              />
            ))}
          </div>
        </div>

        <h1
          id="klyx-entry-heading"
          ref={headingRef}
          tabIndex={-1}
          className="font-display text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#F4F7F4] leading-tight"
        >
          {BRAND.heroHeadline}
        </h1>
        <p className="mt-2.5 text-sm text-[#A1A8A3] max-w-[320px] leading-relaxed">
          {BRAND.tagline}
        </p>

        {/* Status / error banner */}
        {errorMsg && (
          <div
            role="alert"
            className="mt-5 w-full rounded-2xl bg-red-500/10 border border-red-400/30 px-4 py-3 text-left text-xs text-red-200 leading-relaxed"
          >
            {errorMsg}
          </div>
        )}
        {notice && !errorMsg && (
          <div
            role="status"
            aria-live="polite"
            className="mt-5 w-full rounded-2xl bg-[#C4F135]/10 border border-[#C4F135]/30 px-4 py-3 text-left text-xs text-[#E8F5B3] leading-relaxed"
          >
            {notice}
          </div>
        )}

        {/* Primary Auth Action Stack OR Inline Email OTP Form */}
        {emailStep === 'closed' ? (
          <div className="mt-7 w-full space-y-3">
            {/* Google Primary CTA */}
            <button
              type="button"
              disabled={busyProvider !== null}
              onClick={() => void handleOAuth('google')}
              className="w-full min-h-[52px] px-5 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] active:scale-[0.985] disabled:opacity-60 text-[#0B0F0C] text-sm font-bold inline-flex items-center justify-center gap-3 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4F135]"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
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
                {busyProvider === 'google' ? 'Menghubungkan Google...' : 'Lanjutkan dengan Google'}
              </span>
            </button>

            {/* Spotify Secondary CTA */}
            <button
              type="button"
              disabled={busyProvider !== null}
              onClick={() => void handleOAuth('spotify')}
              className="w-full min-h-[52px] px-5 rounded-full bg-[#151B16] hover:bg-[#1E2620] border border-white/15 active:scale-[0.985] disabled:opacity-60 text-[#F4F7F4] text-sm font-bold inline-flex items-center justify-center gap-3 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4F135]"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0 text-[#1DB954]" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M12 1.5C6.201 1.5 1.5 6.201 1.5 12S6.201 22.5 12 22.5 22.5 17.799 22.5 12 17.799 1.5 12 1.5zm4.815 15.146a.748.748 0 0 1-1.028.248c-2.815-1.72-6.36-2.108-10.535-1.155a.748.748 0 1 1-.334-1.458c4.568-1.044 8.487-.595 11.649 1.337a.748.748 0 0 1 .248 1.028zm1.466-3.26a.936.936 0 0 1-1.287.308c-3.223-1.981-8.136-2.555-11.948-1.398a.937.937 0 0 1-.544-1.792c4.355-1.322 9.768-.681 13.471 1.595a.936.936 0 0 1 .308 1.287zm.126-3.395C14.542 7.697 8.165 7.486 4.476 8.606a1.123 1.123 0 1 1-.651-2.15c4.234-1.285 11.278-1.037 15.729 1.605a1.123 1.123 0 0 1-1.147 1.93z"
                />
              </svg>
              <span>
                {busyProvider === 'spotify' ? 'Menghubungkan Spotify...' : 'Lanjutkan dengan Spotify'}
              </span>
            </button>

            {/* Email OTP CTA */}
            <button
              type="button"
              disabled={busyProvider !== null}
              onClick={() => {
                triggerHaptic(6);
                setErrorMsg(null);
                setEmailStep('email');
              }}
              className="w-full min-h-[52px] px-5 rounded-full bg-[#151B16] hover:bg-[#1E2620] border border-white/15 active:scale-[0.985] disabled:opacity-60 text-[#F4F7F4] text-sm font-bold inline-flex items-center justify-center gap-3 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4F135]"
            >
              <Mail className="w-4 h-4 shrink-0 text-[#C4F135]" aria-hidden="true" />
              <span>Lanjutkan dengan Email</span>
            </button>

            {/* Divider */}
            <div className="flex items-center gap-3 py-1" aria-hidden="true">
              <div className="h-px flex-1 bg-white/10" />
              <span className="text-[11px] font-medium uppercase tracking-widest text-white/45">
                atau
              </span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            {/* Guest Mode CTA — equally prominent, bold, zero dark pattern (K13/K15) */}
            <button
              type="button"
              data-testid="entry-continue-guest"
              onClick={() => {
                triggerHaptic(8);
                onContinueGuest();
              }}
              className="w-full min-h-[52px] px-5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border-2 border-white/30 active:scale-[0.985] text-[#F4F7F4] text-sm font-bold inline-flex items-center justify-center gap-2.5 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4F135]"
            >
              <UserRound className="w-4 h-4 shrink-0 text-[#C4F135]" aria-hidden="true" />
              <span>Lanjut tanpa akun (Tamu)</span>
            </button>

            {isDesktop && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setManualOpen((v) => !v)}
                  className="text-xs text-white/55 hover:text-white underline cursor-pointer min-h-[44px] px-2"
                >
                  {manualOpen
                    ? 'Tutup tempel tautan callback'
                    : 'Browser tidak kembali otomatis? Tempel tautan callback'}
                </button>
                {manualOpen && (
                  <form onSubmit={(e) => void handleManualCallback(e)} className="mt-2 flex gap-2">
                    <input
                      type="text"
                      value={manualInput}
                      onChange={(e) => setManualInput(e.target.value)}
                      placeholder="takt://auth?code=... atau klyx://auth?code=..."
                      aria-label="Tautan atau kode callback"
                      className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#151B16] border border-white/15 text-xs text-white focus:outline-none focus:border-[#C4F135]"
                    />
                    <button
                      type="submit"
                      className="min-h-[44px] px-4 rounded-xl bg-[#C4F135] text-[#0B0F0C] text-xs font-bold cursor-pointer"
                    >
                      Selesai
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        ) : (
          <form
            onSubmit={(e) => void (emailStep === 'email' ? handleSendOtp(e) : handleVerifyOtp(e))}
            className="mt-7 w-full rounded-3xl bg-[#151B16] border border-white/12 p-5 text-left space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setEmailStep('closed');
                  setErrorMsg(null);
                  setNotice(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/70 hover:text-white min-h-[44px] -ml-1 px-1 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Kembali</span>
              </button>
              <span className="text-xs font-semibold text-[#C4F135]">
                {emailStep === 'email' ? 'Langkah 1/2' : 'Langkah 2/2'}
              </span>
            </div>

            {emailStep === 'email' ? (
              <>
                <div>
                  <label htmlFor="klyx-entry-email" className="block text-xs font-semibold text-white/80 mb-1.5">
                    Alamat Email
                  </label>
                  <input
                    id="klyx-entry-email"
                    type="email"
                    required
                    autoFocus
                    autoComplete="email"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-[#0B0F0C] border border-white/15 text-sm text-white focus:outline-none focus:border-[#C4F135]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busyProvider === 'otp'}
                  className="w-full min-h-[48px] rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-sm font-bold cursor-pointer disabled:opacity-60"
                >
                  {busyProvider === 'otp' ? 'Mengirim kode...' : 'Kirim Kode 6 Digit'}
                </button>
              </>
            ) : (
              <>
                <div>
                  <label htmlFor="klyx-entry-otp" className="block text-xs font-semibold text-white/80 mb-1.5">
                    Kode 6 Digit dari {emailInput}
                  </label>
                  <input
                    id="klyx-entry-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    maxLength={8}
                    required
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/[^\d\s-]/g, ''))}
                    placeholder="123456"
                    className="w-full min-h-[52px] px-4 rounded-2xl bg-[#0B0F0C] border border-white/15 text-center font-mono text-lg tracking-[0.35em] text-white focus:outline-none focus:border-[#C4F135]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busyProvider === 'otp'}
                  className="w-full min-h-[48px] rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-sm font-bold cursor-pointer disabled:opacity-60"
                >
                  {busyProvider === 'otp' ? 'Memverifikasi...' : 'Verifikasi & Masuk'}
                </button>
                <div className="flex items-center justify-between text-xs text-white/60">
                  <button
                    type="button"
                    onClick={() => setEmailStep('email')}
                    className="hover:text-white underline min-h-[44px] cursor-pointer"
                  >
                    Ganti email
                  </button>
                  <button
                    type="button"
                    disabled={resendCooldown > 0 || busyProvider === 'otp'}
                    onClick={(e) => void handleSendOtp(e)}
                    className="hover:text-[#C4F135] disabled:opacity-45 min-h-[44px] cursor-pointer"
                  >
                    {resendCooldown > 0 ? `Kirim ulang (${resendCooldown}d)` : 'Kirim ulang kode'}
                  </button>
                </div>
              </>
            )}
          </form>
        )}
      </div>

      {/* Bottom privacy footnote */}
      <footer className="relative z-10 w-full max-w-[400px] pt-4 text-center">
        <p className="inline-flex items-center justify-center gap-1.5 text-[11.5px] text-white/55 leading-relaxed">
          <ShieldCheck className="w-3.5 h-3.5 text-[#C4F135] shrink-0" aria-hidden="true" />
          <span>
            Mode Tamu menyimpan playlist, riwayat, &amp; musik offline di perangkat ini tanpa akun.
          </span>
        </p>
      </footer>
    </main>
  );
};
