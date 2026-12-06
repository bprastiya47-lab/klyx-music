import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { pickNativeGoogleAccount } from '../../player/engine/nativeAndroid';
import {
  consumePendingPkce,
  extractProfileMetaFromSession,
  getSupabaseSession,
  hasPendingSupabasePkce,
  isSupabaseConfigured,
  savePendingPkce,
  supabase,
  upsertOwnProfile,
} from '../social/supabaseClient';
import { scanImageFileMagicBytes } from '../security/mediaFileGuard';
import { clearAllVaultTokens, saveOAuthToken } from './tokenVault';
import { notifyAuthProviderLinked } from './authState';
import { BRAND, isAcceptedNativeScheme, OAUTH_NATIVE_SCHEME } from '../../brand/brand';

/**
 * TAKT v5 Cross-Platform OAuth 2.0 PKCE Manager:
 * - Android APK: Custom Tabs via @capacitor/browser + takt://auth deep link + cold-start recovery.
 * - Windows Electron: OS browser via takt:open-auth-url + takt://auth protocol + single-instance.
 * - Web / PWA / iOS: PKCE persisted in encrypted tokenVault (survives WebView termination) + Email OTP fallback.
 * - S15 Invariant: OAuth tokens & PKCE verifiers are NEVER stored in localStorage or sessionStorage.
 */

export interface PkcePair {
  verifier: string;
  challenge: string;
  state: string;
}

export interface AuthProviderStatus {
  googleConfigured: boolean;
  discordConfigured: boolean;
  spotifyConfigured: boolean;
  supabaseConfigured: boolean;
}

export interface UserAuthProfile {
  name: string;
  email: string;
  avatarUrl: string | null;
  providers: {
    google?: boolean;
    discord?: boolean;
    spotify?: boolean;
  };
  syncedAt?: number;
}

const PROFILE_STORAGE_KEY = 'takt_user_profile_v1';

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function generatePkcePair(): Promise<PkcePair> {
  const verifierBytes = crypto.getRandomValues(new Uint8Array(48));
  const stateBytes = crypto.getRandomValues(new Uint8Array(16));
  const verifier = toBase64Url(verifierBytes);
  const state = toBase64Url(stateBytes);

  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = toBase64Url(new Uint8Array(digest));
  return { verifier, challenge, state };
}

export function getAuthProviderStatus(env?: Record<string, string | undefined>): AuthProviderStatus {
  const src =
    env ||
    (typeof import.meta !== 'undefined' ? (import.meta.env as Record<string, string | undefined>) : {});
  const supabaseConfigured = isSupabaseConfigured(src);
  return {
    googleConfigured: Boolean(src.VITE_GOOGLE_CLIENT_ID?.trim() || supabaseConfigured),
    discordConfigured: supabaseConfigured,
    spotifyConfigured: Boolean(src.VITE_SPOTIFY_CLIENT_ID?.trim() || supabaseConfigured),
    supabaseConfigured,
  };
}

export function buildGoogleOAuthUrl(options: {
  clientId: string;
  redirectUri: string;
  pkce: PkcePair;
  includeLockerScope?: boolean;
  includeYouTubeScope?: boolean;
  extraScope?: 'locker' | 'youtube';
  loginHint?: string;
}): string {
  const scopes = ['openid', 'email', 'profile', 'https://www.googleapis.com/auth/drive.appdata'];
  const requestedExtra =
    options.extraScope ||
    (options.includeLockerScope ? 'locker' : options.includeYouTubeScope ? 'youtube' : undefined);

  if (requestedExtra === 'locker') {
    scopes.push('https://www.googleapis.com/auth/drive.file');
  } else if (requestedExtra === 'youtube') {
    scopes.push('https://www.googleapis.com/auth/youtube.readonly');
  }

  const params = new URLSearchParams({
    client_id: options.clientId,
    redirect_uri: options.redirectUri,
    response_type: 'code',
    scope: scopes.join(' '),
    code_challenge: options.pkce.challenge,
    code_challenge_method: 'S256',
    state: options.pkce.state,
    access_type: 'offline',
    prompt: 'consent',
    ...(requestedExtra ? { include_granted_scopes: 'true' } : {}),
    ...(options.loginHint ? { login_hint: options.loginHint } : {}),
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export function buildSpotifyOAuthUrl(options: {
  clientId: string;
  redirectUri: string;
  pkce: PkcePair;
}): string {
  const params = new URLSearchParams({
    client_id: options.clientId,
    redirect_uri: options.redirectUri,
    response_type: 'code',
    scope: 'playlist-read-private playlist-read-collaborative',
    code_challenge: options.pkce.challenge,
    code_challenge_method: 'S256',
    state: options.pkce.state,
  });
  return `https://accounts.spotify.com/authorize?${params.toString()}`;
}

export function isSafeAvatarUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url) return false;
  if (url.startsWith('https://')) return url.length <= 2048;
  if (
    (url.startsWith('data:image/webp;base64,') ||
      url.startsWith('data:image/jpeg;base64,') ||
      url.startsWith('data:image/png;base64,')) &&
    url.length <= 120_000
  ) {
    return true;
  }
  return false;
}

export function loadUserAuthProfile(): UserAuthProfile | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserAuthProfile>;
    if (!parsed.name) return null;
    return {
      name: String(parsed.name).slice(0, 80),
      email: String(parsed.email || '').slice(0, 120),
      avatarUrl: isSafeAvatarUrl(parsed.avatarUrl) ? parsed.avatarUrl : null,
      providers: parsed.providers || {},
      syncedAt: typeof parsed.syncedAt === 'number' ? parsed.syncedAt : undefined,
    };
  } catch {
    return null;
  }
}

export async function processGalleryAvatarFile(
  file: File
): Promise<{ ok: boolean; dataUrl?: string; error?: string }> {
  if (!file || file.size === 0) {
    return { ok: false, error: 'Berkas foto tidak valid.' };
  }
  if (file.size > 15 * 1024 * 1024) {
    return { ok: false, error: 'Ukuran foto maksimal 15 MB.' };
  }

  const headBuf = await file.slice(0, 1024).arrayBuffer();
  const scan = scanImageFileMagicBytes(new Uint8Array(headBuf));
  if (!scan.safe) {
    return { ok: false, error: scan.reason || 'Format foto tidak didukung.' };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal memuat gambar.'));
      el.src = objectUrl;
    });

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { ok: false, error: 'Canvas tidak tersedia di perangkat ini.' };

    const minSide = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const sx = Math.round(((img.naturalWidth || img.width) - minSide) / 2);
    const sy = Math.round(((img.naturalHeight || img.height) - minSide) / 2);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

    let dataUrl = canvas.toDataURL('image/webp', 0.82);
    if (!dataUrl.startsWith('data:image/webp') || dataUrl.length > 105_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    }
    if (dataUrl.length > 105_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.64);
    }
    return { ok: true, dataUrl };
  } catch {
    return { ok: false, error: 'Gagal memproses foto profil.' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function updateUserAvatarFromGallery(
  file: File,
  existingProfile: UserAuthProfile | null,
  fallbackName = `Pendengar ${BRAND.name}`
): Promise<{ ok: boolean; profile?: UserAuthProfile; error?: string }> {
  const processed = await processGalleryAvatarFile(file);
  if (!processed.ok || !processed.dataUrl) {
    return { ok: false, error: processed.error || 'Gagal memperbarui foto profil.' };
  }

  const nextProfile: UserAuthProfile = {
    name: existingProfile?.name || fallbackName,
    email: existingProfile?.email || '',
    avatarUrl: processed.dataUrl,
    providers: existingProfile?.providers || {},
    syncedAt: Date.now(),
  };
  saveUserAuthProfile(nextProfile);

  if (isSupabaseConfigured()) {
    try {
      const session = await getSupabaseSession();
      if (session?.id) {
        const rawUser = (nextProfile.email.split('@')[0] || nextProfile.name)
          .toLowerCase()
          .replace(/[^a-z0-9_]/g, '_')
          .slice(0, 20);
        await upsertOwnProfile(session.id, {
          username: rawUser.length >= 3 ? rawUser : `takt_${session.id.slice(0, 6)}`,
          display_name: nextProfile.name,
          avatar_url: processed.dataUrl,
        });
      }
    } catch {
      // Local avatar is still saved cleanly
    }
  }

  return { ok: true, profile: nextProfile };
}

export function saveUserAuthProfile(profile: UserAuthProfile | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!profile) {
      localStorage.removeItem(PROFILE_STORAGE_KEY);
    } else {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function signOutUser(): Promise<void> {
  await Promise.allSettled([supabase.auth.signOut(), clearAllVaultTokens()]);
  saveUserAuthProfile(null);
}

function isElectronDesktop(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { taktDesktop?: unknown }).taktDesktop)
  );
}

export const DEFAULT_SPOTIFY_PRODUCTION_ORIGIN = 'https://klyxmusic.vercel.app';
export const DEFAULT_SPOTIFY_PRODUCTION_REDIRECT_URI = `${DEFAULT_SPOTIFY_PRODUCTION_ORIGIN}/auth/callback`;

/**
 * Only returns true on Vercel branch preview subdomains (`*-git-*.vercel.app`).
 * Allows `klyxmusic.vercel.app` and any custom production domain.
 */
export function isVercelPreviewOrigin(hostnameOverride?: string): boolean {
  const host = (
    hostnameOverride ??
    (typeof window !== 'undefined' ? window.location?.hostname || '' : '')
  ).toLowerCase();
  if (!host) return false;
  return /-git-.*\.vercel\.app$/i.test(host);
}

/**
 * Resolves the canonical web origin for OAuth redirects:
 * - Uses `window.location.origin` on `klyxmusic.vercel.app`, localhost/127.0.0.1, or custom production domains
 * - Ignores legacy `takt-music.vercel.app` / preview origins and falls back to `https://klyxmusic.vercel.app`
 */
export function getCanonicalWebOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    const host = window.location.hostname.toLowerCase();
    if (
      host === 'klyxmusic.vercel.app' ||
      host === '127.0.0.1' ||
      host === 'localhost' ||
      (!host.endsWith('.vercel.app') && host !== 'takt-music.vercel.app')
    ) {
      return window.location.origin;
    }
  }
  return DEFAULT_SPOTIFY_PRODUCTION_ORIGIN;
}

/**
 * Returns the unified OAuth redirect URI per platform (Google & Spotify via Supabase):
 * - Android APK & Electron Desktop: `takt://auth`
 * - Web / PWA: `${canonicalOrigin}/auth/callback` (default `https://klyxmusic.vercel.app/auth/callback`)
 */
export function getOAuthRedirectUri(
  isNative = Capacitor.isNativePlatform(),
  isElectron = isElectronDesktop()
): string {
  if (isNative || isElectron) return `${OAUTH_NATIVE_SCHEME}://auth`;
  return `${getCanonicalWebOrigin()}/auth/callback`;
}

/**
 * Returns the Spotify Web API OAuth `redirect_uri` aligned with the Spotify Developer Dashboard:
 * - Android APK & Electron Desktop: `takt://auth`
 * - Explicit `VITE_SPOTIFY_REDIRECT_URI` override when provided
 * - Local dev (`127.0.0.1` / `localhost`): `${window.location.origin}/auth/callback`
 * - Production web: `https://klyxmusic.vercel.app/auth/callback`
 */
export function getSpotifyOAuthRedirectUri(
  isNative = Capacitor.isNativePlatform(),
  isElectron = isElectronDesktop(),
  envOverride?: Record<string, string | undefined>
): string {
  if (isNative || isElectron) return `${OAUTH_NATIVE_SCHEME}://auth`;
  const env =
    envOverride ||
    (typeof import.meta !== 'undefined' ? (import.meta.env as Record<string, string | undefined>) : {});
  const explicit = env.VITE_SPOTIFY_REDIRECT_URI?.trim();
  if (explicit) return explicit;
  return `${getCanonicalWebOrigin()}/auth/callback`;
}

async function openExternalOAuthUrl(url: string, isNative: boolean): Promise<{ ok: boolean; error?: string }> {
  if (typeof window === 'undefined') return { ok: true };
  if (isNative) {
    try {
      await Browser.open({ url, presentationStyle: 'popover' });
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal membuka browser sistem (Custom Tabs).' };
    }
  }
  const desktop = (window as unknown as { taktDesktop?: { openAuthUrl?: (u: string) => Promise<boolean> } }).taktDesktop;
  if (desktop?.openAuthUrl) {
    try {
      await desktop.openAuthUrl(url);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal membuka browser sistem pada desktop.' };
    }
  }
  window.location.assign(url);
  return { ok: true };
}

export async function startOAuthLogin(
  provider: 'google' | 'discord' | 'spotify',
  options?: { googleExtraScope?: 'locker' | 'youtube' }
): Promise<{ started: boolean; message?: string }> {
  const env =
    typeof import.meta !== 'undefined' ? (import.meta.env as Record<string, string | undefined>) : {};
  const isNative = Capacitor.isNativePlatform();
  const isElectron = isElectronDesktop();

  if (!isNative && !isElectron && isVercelPreviewOrigin()) {
    return {
      started: false,
      message:
        'Login OAuth tidak tersedia pada URL Preview Vercel. Gunakan domain produksi klyxmusic.vercel.app atau masuk dengan Email OTP.',
    };
  }

  const redirectUri = getOAuthRedirectUri(isNative, isElectron);
  const spotifyRedirectUri = getSpotifyOAuthRedirectUri(isNative, isElectron, env);

  if (provider === 'google') {
    const googleClientId = env.VITE_GOOGLE_CLIENT_ID?.trim();
    const supabaseReady = isSupabaseConfigured(env);

    let loginHint: string | undefined;
    if (isNative) {
      const picked = await pickNativeGoogleAccount();
      if (picked?.email) {
        loginHint = picked.email;
      }
    }

    if (supabaseReady) {
      const scopes = ['https://www.googleapis.com/auth/drive.appdata'];
      if (options?.googleExtraScope === 'locker') {
        scopes.push('https://www.googleapis.com/auth/drive.file');
      } else if (options?.googleExtraScope === 'youtube') {
        scopes.push('https://www.googleapis.com/auth/youtube.readonly');
      }
      const queryParams: Record<string, string> = {
        access_type: 'offline',
        prompt: 'consent',
      };
      if (loginHint) queryParams.login_hint = loginHint;

      const res = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirectUri,
          scopes: scopes.join(' '),
          queryParams,
        },
      });
      if (res.error) {
        return { started: false, message: res.error };
      }
      return { started: true };
    }

    if (!googleClientId) {
      return {
        started: false,
        message: `Akun Google belum dikonfigurasi pada build ini. Anda tetap dapat menikmati ${BRAND.name} secara penuh tanpa masuk.`,
      };
    }

    const pkce = await generatePkcePair();
    await savePendingPkce({
      provider: 'google',
      verifier: pkce.verifier,
      state: pkce.state,
      redirectTo: redirectUri,
      createdAt: Date.now(),
      kind: 'standalone',
    });

    const url = buildGoogleOAuthUrl({
      clientId: googleClientId,
      redirectUri,
      pkce,
      extraScope: options?.googleExtraScope,
      loginHint,
    });
    const opened = await openExternalOAuthUrl(url, isNative);
    return opened.ok ? { started: true } : { started: false, message: opened.error };
  }

  if (provider === 'discord') {
    if (!isSupabaseConfigured(env)) {
      return {
        started: false,
        message: 'Login Discord membutuhkan konfigurasi Supabase pada build ini. Gunakan Google atau Email OTP.',
      };
    }
    const res = await supabase.auth.signInWithOAuth({
      provider: 'discord',
      options: {
        redirectTo: redirectUri,
        scopes: 'identify email',
      },
    });
    if (res.error) {
      return { started: false, message: res.error };
    }
    return { started: true };
  }

  if (isSupabaseConfigured(env)) {
    const res = await supabase.auth.signInWithOAuth({
      provider: 'spotify',
      options: {
        redirectTo: spotifyRedirectUri,
        scopes: 'playlist-read-private playlist-read-collaborative',
      },
    });
    if (res.error) {
      return { started: false, message: res.error };
    }
    return { started: true };
  }

  const spotifyClientId = env.VITE_SPOTIFY_CLIENT_ID?.trim();
  if (!spotifyClientId) {
    return {
      started: false,
      message: 'Integrasi Spotify belum dikonfigurasi pada build ini.',
    };
  }

  const pkce = await generatePkcePair();
  await savePendingPkce({
    provider: 'spotify',
    verifier: pkce.verifier,
    state: pkce.state,
    redirectTo: spotifyRedirectUri,
    createdAt: Date.now(),
    kind: 'standalone',
  });

  const url = buildSpotifyOAuthUrl({
    clientId: spotifyClientId,
    redirectUri: spotifyRedirectUri,
    pkce,
  });
  const opened = await openExternalOAuthUrl(url, isNative);
  return opened.ok ? { started: true } : { started: false, message: opened.error };
}

/**
 * Links Spotify or Google to an already signed-in session (I20 — PROVIDER_LINK_NEEDED).
 * Prefers direct PKCE when VITE_SPOTIFY_CLIENT_ID is set so linking Spotify for private
 * playlist reading never overwrites an existing Google/Email KLYX account session.
 */
export async function startLinkProvider(
  provider: 'spotify' | 'google' | 'discord',
  options?: { googleExtraScope?: 'locker' | 'youtube' }
): Promise<{ started: boolean; message?: string }> {
  const env =
    typeof import.meta !== 'undefined' ? (import.meta.env as Record<string, string | undefined>) : {};
  const isNative = Capacitor.isNativePlatform();
  const isElectron = isElectronDesktop();
  const spotifyRedirectUri = getSpotifyOAuthRedirectUri(isNative, isElectron, env);

  if (provider === 'spotify') {
    const spotifyClientId = env.VITE_SPOTIFY_CLIENT_ID?.trim();
    if (spotifyClientId) {
      const pkce = await generatePkcePair();
      await savePendingPkce({
        provider: 'spotify',
        verifier: pkce.verifier,
        state: pkce.state,
        redirectTo: spotifyRedirectUri,
        createdAt: Date.now(),
        kind: 'standalone',
      });
      const url = buildSpotifyOAuthUrl({
        clientId: spotifyClientId,
        redirectUri: spotifyRedirectUri,
        pkce,
      });
      const opened = await openExternalOAuthUrl(url, isNative);
      return opened.ok ? { started: true } : { started: false, message: opened.error };
    }
  }

  return startOAuthLogin(provider, options);
}

/**
 * Handles OAuth redirects from root `/`, `/auth/callback`, Android Custom Tabs `takt://auth`,
 * and Electron custom protocol `takt://auth`.
 * Enforces PKCE verifier & state checks (R7, R8, R26).
 */
export async function handleOAuthCallback(
  urlStr: string,
  envOverride?: Record<string, string | undefined>
): Promise<{ handled: boolean; profile?: UserAuthProfile; message?: string; error?: boolean }> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(urlStr);
  } catch {
    return { handled: false };
  }

  const isCallbackPath =
    parsedUrl.pathname.endsWith('/auth/callback') || isAcceptedNativeScheme(parsedUrl.protocol);
  const hashParams = new URLSearchParams(parsedUrl.hash.replace(/^#/, ''));
  const queryParams = parsedUrl.searchParams;

  const accessTokenFromHash = hashParams.get('access_token');
  const code = queryParams.get('code');
  const state = queryParams.get('state') || hashParams.get('state');
  const oauthError = queryParams.get('error') || hashParams.get('error');

  if (oauthError) {
    if (Capacitor.isNativePlatform()) {
      void Browser.close().catch(() => {});
    }
    const desc =
      queryParams.get('error_description') ||
      hashParams.get('error_description') ||
      oauthError;
    const isLegacySpotifyDisabled =
      /spotify/i.test(desc) ||
      (/provider is not enabled/i.test(desc) && !/google|discord/i.test(desc));
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      try {
        window.history.replaceState({}, document.title, '/');
      } catch {
        // ignore
      }
    }
    if (isLegacySpotifyDisabled) {
      return {
        handled: true,
        error: true,
        message:
          'Login Spotify sudah digantikan oleh Discord & Google. Untuk playlist Spotify, tempel tautan publik langsung di tab Playlist tanpa login.',
      };
    }
    return {
      handled: true,
      error: true,
      message: `Login dibatalkan atau gagal (${desc.slice(0, 100)}).`,
    };
  }

  if (!isCallbackPath && !accessTokenFromHash && !code) {
    return { handled: false };
  }

  if (Capacitor.isNativePlatform()) {
    void Browser.close().catch(() => {});
  }

  const env =
    envOverride ||
    (typeof import.meta !== 'undefined' ? (import.meta.env as Record<string, string | undefined>) : {});
  const existingProfile = loadUserAuthProfile();

  // Case 1: Supabase / Implicit hash access_token (#access_token=...)
  if (accessTokenFromHash) {
    if (isSupabaseConfigured(env)) {
      const { data, error } = await supabase.auth.setSessionFromHash(hashParams, env);
      if (data.session) {
        const meta = extractProfileMetaFromSession(data.session);
        const nextProfile: UserAuthProfile = {
          name: meta.name,
          email: meta.email,
          avatarUrl: meta.avatarUrl,
          providers: { ...(existingProfile?.providers || {}), [meta.provider]: true },
          syncedAt: Date.now(),
        };
        saveUserAuthProfile(nextProfile);
        return { handled: true, profile: nextProfile, message: `Berhasil masuk sebagai ${meta.name}.` };
      }
      return {
        handled: true,
        error: true,
        message: `Gagal memverifikasi sesi login (${error || 'token tidak valid'}).`,
      };
    }

    const expiresIn = Number(hashParams.get('expires_in') || 3600);
    await saveOAuthToken('google', {
      accessToken: accessTokenFromHash,
      expiresAtMs: Date.now() + expiresIn * 1000,
    });
    notifyAuthProviderLinked('google', { standalone: !isSupabaseConfigured(env) });
    const nextProfile: UserAuthProfile = {
      name: existingProfile?.name || `Pendengar ${BRAND.name}`,
      email: existingProfile?.email || '',
      avatarUrl: existingProfile?.avatarUrl || null,
      providers: { ...(existingProfile?.providers || {}), google: true },
      syncedAt: Date.now(),
    };
    saveUserAuthProfile(nextProfile);
    return { handled: true, profile: nextProfile, message: `Berhasil masuk sebagai ${nextProfile.name}.` };
  }

  // Case 2: PKCE Authorization Code (?code=...&state=...)
  if (code) {
    const supabasePending = await hasPendingSupabasePkce();

    if (isSupabaseConfigured(env) && supabasePending) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code, state, env);
      if (data.session) {
        const meta = extractProfileMetaFromSession(data.session);
        const nextProfile: UserAuthProfile = {
          name: meta.name,
          email: meta.email,
          avatarUrl: meta.avatarUrl,
          providers: { ...(existingProfile?.providers || {}), [meta.provider]: true },
          syncedAt: Date.now(),
        };
        saveUserAuthProfile(nextProfile);
        return { handled: true, profile: nextProfile, message: `Berhasil masuk sebagai ${meta.name}.` };
      }
      return {
        handled: true,
        error: true,
        message: error || 'Gagal menukar kode login.',
      };
    }

    const pending = await consumePendingPkce();
    if (!pending) {
      return {
        handled: true,
        error: true,
        message: 'Kode verifikasi PKCE tidak ditemukan atau sudah dipakai. Silakan mulai login ulang.',
      };
    }

    if (state && pending.state !== state) {
      return {
        handled: true,
        error: true,
        message: 'Parameter state OAuth tidak cocok. Permintaan ditolak demi keamanan.',
      };
    }

    if (pending.provider === 'spotify') {
      const clientId = env.VITE_SPOTIFY_CLIENT_ID?.trim();
      if (!clientId) return { handled: true, error: true, message: 'Client ID Spotify tidak tersedia.' };
      try {
        const tokenRes = await fetch('https://accounts.spotify.com/api/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: clientId,
            grant_type: 'authorization_code',
            code,
            redirect_uri: pending.redirectTo,
            code_verifier: pending.verifier,
          }),
        });
        if (!tokenRes.ok) {
          return {
            handled: true,
            error: true,
            message: `Gagal menukar kode Spotify (HTTP ${tokenRes.status}).`,
          };
        }
        const tok = (await tokenRes.json()) as {
          access_token: string;
          refresh_token?: string;
          expires_in?: number;
        };
        await saveOAuthToken('spotify', {
          accessToken: tok.access_token,
          refreshToken: tok.refresh_token,
          expiresAtMs: Date.now() + (tok.expires_in || 3600) * 1000,
        });
        let name = existingProfile?.name || 'Pengguna Spotify';
        let email = existingProfile?.email || '';
        let avatarUrl = existingProfile?.avatarUrl || null;
        const meRes = await fetch('https://api.spotify.com/v1/me', {
          headers: { Authorization: `Bearer ${tok.access_token}` },
        });
        if (meRes.ok) {
          const me = (await meRes.json()) as {
            display_name?: string;
            email?: string;
            images?: Array<{ url?: string }>;
          };
          name = me.display_name || name;
          email = me.email || email;
          const pic = me.images?.[0]?.url;
          if (pic?.startsWith('https://')) avatarUrl = pic;
        }
        const nextProfile: UserAuthProfile = {
          name,
          email,
          avatarUrl,
          providers: { ...(existingProfile?.providers || {}), spotify: true },
          syncedAt: Date.now(),
        };
        saveUserAuthProfile(nextProfile);
        notifyAuthProviderLinked('spotify', { standalone: !isSupabaseConfigured(env) });
        return { handled: true, profile: nextProfile, message: 'Spotify berhasil dihubungkan.' };
      } catch {
        return { handled: true, error: true, message: 'Gagal menyelesaikan otorisasi Spotify.' };
      }
    }

    const nextProfile: UserAuthProfile = {
      name: existingProfile?.name || `Akun Google ${BRAND.name}`,
      email: existingProfile?.email || 'Terhubung via Google',
      avatarUrl: existingProfile?.avatarUrl || null,
      providers: { ...(existingProfile?.providers || {}), google: true },
      syncedAt: Date.now(),
    };
    saveUserAuthProfile(nextProfile);
    notifyAuthProviderLinked('google', { standalone: !isSupabaseConfigured(env) });
    return { handled: true, profile: nextProfile, message: 'Akun Google berhasil dihubungkan.' };
  }

  return { handled: false };
}

/**
 * Manual fallback for Electron dev mode when OS `takt://` / `klyx://` protocol is not registered:
 * accepts either a full `takt://auth?...` / `klyx://auth?...` URL or a raw authorization code.
 */
export async function completeManualOAuthCallback(
  rawInput: string
): Promise<{ handled: boolean; profile?: UserAuthProfile; message?: string; error?: boolean }> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { handled: true, error: true, message: 'Tempel tautan callback atau kode otorisasi terlebih dahulu.' };
  }
  const urlStr =
    trimmed.startsWith('takt://') ||
    trimmed.startsWith('klyx://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://')
      ? trimmed
      : `${OAUTH_NATIVE_SCHEME}://auth?code=${encodeURIComponent(trimmed)}`;
  return handleOAuthCallback(urlStr);
}
