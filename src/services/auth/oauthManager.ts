import { Capacitor } from '@capacitor/core';
import { pickNativeGoogleAccount } from '../../player/engine/nativeAndroid';
import {
  extractProfileMetaFromSession,
  getSupabaseSession,
  hasPendingSupabasePkce,
  isSupabaseConfigured,
  supabase,
  upsertOwnProfile,
} from '../social/supabaseClient';
import { scanImageFileMagicBytes } from '../security/mediaFileGuard';
import { deleteOAuthToken, saveOAuthToken } from './tokenVault';

/**
 * Milestone 4.1 & Sprint 1 (v4.2): OAuth 2.0 PKCE Manager for Google (Drive + YT Music),
 * Spotify & Supabase. Guest / local-first mode remains 100% functional even without keys.
 * S15 Invariant: OAuth tokens are NEVER stored in localStorage — ONLY in tokenVault.
 */

export interface PkcePair {
  verifier: string;
  challenge: string;
  state: string;
}

export interface AuthProviderStatus {
  googleConfigured: boolean;
  spotifyConfigured: boolean;
  supabaseConfigured: boolean;
}

export interface UserAuthProfile {
  name: string;
  email: string;
  avatarUrl: string | null;
  providers: {
    google?: boolean;
    spotify?: boolean;
  };
  syncedAt?: number;
}

const PROFILE_STORAGE_KEY = 'takt_user_profile_v1';
const PENDING_PKCE_KEY = 'takt_oauth_pending_v1';

interface PendingOAuthSession {
  provider: 'google' | 'spotify';
  verifier: string;
  state: string;
  redirectUri: string;
  createdAt: number;
}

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
  const supabaseConfigured = Boolean(src.VITE_SUPABASE_URL?.trim() && src.VITE_SUPABASE_ANON_KEY?.trim());
  return {
    googleConfigured: Boolean(src.VITE_GOOGLE_CLIENT_ID?.trim() || src.VITE_SUPABASE_URL?.trim()),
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
  // Google rejects drive.file + youtube.readonly together (Error 400: invalid_request).
  // Enforce incremental authorization: at most ONE optional extra scope per request!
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
    scope: 'playlist-read-private playlist-read-collaborative user-library-read',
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

/**
 * Validates (S16 magic bytes), center-crops to 256x256 square, and compresses
 * a user-selected gallery image to a lightweight <80KB WebP/JPEG data URL.
 */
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

    // Try WebP first, fall back to JPEG, ensuring < 80 KB payload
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
  fallbackName = 'Pendengar TAKT'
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

  // Sync to Supabase profiles.avatar_url when logged in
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
  await Promise.allSettled([
    supabase.auth.signOut(),
    deleteOAuthToken('supabase'),
    deleteOAuthToken('google'),
    deleteOAuthToken('spotify'),
  ]);
  saveUserAuthProfile(null);
}

/**
 * Returns the OAuth redirect URI.
 * IMPORTANT: Vite uses `base: './'`, so redirecting to `/auth/callback` causes relative
 * `./assets/*.js` requests to 404 (black screen). We MUST redirect to the root URL `/`
 * on web and the custom scheme `takt://auth` on Capacitor native Android.
 */
export function getOAuthRedirectUri(isNative = Capacitor.isNativePlatform()): string {
  if (isNative) return 'takt://auth';
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/`;
  }
  return 'https://takt-music.vercel.app/';
}

export async function startOAuthLogin(
  provider: 'google' | 'spotify',
  options?: { googleExtraScope?: 'locker' | 'youtube' }
): Promise<{ started: boolean; message?: string }> {
  const env =
    typeof import.meta !== 'undefined' ? (import.meta.env as Record<string, string | undefined>) : {};
  const isNative = Capacitor.isNativePlatform();
  const redirectUri = getOAuthRedirectUri(isNative);

  if (provider === 'google') {
    const googleClientId = env.VITE_GOOGLE_CLIENT_ID?.trim();
    const supabaseReady = isSupabaseConfigured(env);

    // On native Android, offer the native Google Account Picker first to pre-fill login_hint
    let loginHint: string | undefined;
    if (isNative) {
      const picked = await pickNativeGoogleAccount();
      if (picked?.email) {
        loginHint = picked.email;
      }
    }

    // PRIMARY PATH: Unify Google Login through Supabase Auth whenever Supabase is configured
    // so TAKT Sosial, DM, Lingkar, Profiles & Google Drive Sync activate immediately!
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
        message: 'Akun Google belum dikonfigurasi pada build ini. Anda tetap dapat menikmati TAKT secara penuh tanpa masuk.',
      };
    }

    const pkce = await generatePkcePair();
    try {
      sessionStorage.setItem(
        PENDING_PKCE_KEY,
        JSON.stringify({
          provider: 'google',
          verifier: pkce.verifier,
          state: pkce.state,
          redirectUri,
          createdAt: Date.now(),
        } satisfies PendingOAuthSession)
      );
    } catch {
      // Ignore sessionStorage restrictions
    }

    const url = buildGoogleOAuthUrl({
      clientId: googleClientId,
      redirectUri,
      pkce,
      extraScope: options?.googleExtraScope,
      loginHint,
    });
    if (isNative) window.open(url, '_blank', 'noopener,noreferrer');
    else window.location.assign(url);
    return { started: true };
  }

  // Spotify Login: PRIMARY PATH via Supabase Auth when configured (unlocks TAKT Sosial + provider_token for playlist sync)
  if (isSupabaseConfigured(env)) {
    const res = await supabase.auth.signInWithOAuth({
      provider: 'spotify',
      options: {
        redirectTo: redirectUri,
        scopes: 'playlist-read-private playlist-read-collaborative user-library-read user-read-email',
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
  try {
    sessionStorage.setItem(
      PENDING_PKCE_KEY,
      JSON.stringify({
        provider: 'spotify',
        verifier: pkce.verifier,
        state: pkce.state,
        redirectUri,
        createdAt: Date.now(),
      } satisfies PendingOAuthSession)
    );
  } catch {
    // Ignore
  }

  const url = buildSpotifyOAuthUrl({ clientId: spotifyClientId, redirectUri, pkce });
  if (isNative) window.open(url, '_blank', 'noopener,noreferrer');
  else window.location.assign(url);
  return { started: true };
}

/**
 * Handles /auth/callback redirect from Google OAuth, Supabase Auth, or Spotify PKCE.
 * Stores tokens strictly in tokenVault (S15) and returns updated display profile.
 */
export async function handleOAuthCallback(
  urlStr: string
): Promise<{ handled: boolean; profile?: UserAuthProfile; message?: string }> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(urlStr);
  } catch {
    return { handled: false };
  }

  const isCallbackPath =
    parsedUrl.pathname.endsWith('/auth/callback') || parsedUrl.protocol === 'takt:';
  const hashParams = new URLSearchParams(parsedUrl.hash.replace(/^#/, ''));
  const queryParams = parsedUrl.searchParams;

  const accessTokenFromHash = hashParams.get('access_token');
  const code = queryParams.get('code');
  const state = queryParams.get('state');
  const oauthError = queryParams.get('error') || hashParams.get('error');

  if (oauthError) {
    const desc =
      queryParams.get('error_description') ||
      hashParams.get('error_description') ||
      oauthError;
    return {
      handled: true,
      message: `Login dibatalkan atau gagal (${desc.slice(0, 80)}).`,
    };
  }

  if (!isCallbackPath && !accessTokenFromHash && !code) {
    return { handled: false };
  }

  const env =
    typeof import.meta !== 'undefined' ? (import.meta.env as Record<string, string | undefined>) : {};
  const existingProfile = loadUserAuthProfile();

  // Case 1: Supabase / Implicit hash access_token (#access_token=...)
  if (accessTokenFromHash) {
    if (isSupabaseConfigured(env)) {
      const { data, error } = await supabase.auth.setSessionFromHash(hashParams);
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
      if (error) {
        return { handled: true, message: `Gagal memverifikasi sesi login (${error}).` };
      }
    }

    const expiresIn = Number(hashParams.get('expires_in') || 3600);
    await saveOAuthToken('google', {
      accessToken: accessTokenFromHash,
      expiresAtMs: Date.now() + expiresIn * 1000,
    });
    const nextProfile: UserAuthProfile = {
      name: existingProfile?.name || 'Pendengar TAKT',
      email: existingProfile?.email || '',
      avatarUrl: existingProfile?.avatarUrl || null,
      providers: { ...(existingProfile?.providers || {}), google: true },
      syncedAt: Date.now(),
    };
    saveUserAuthProfile(nextProfile);
    return { handled: true, profile: nextProfile, message: `Berhasil masuk sebagai ${nextProfile.name}.` };
  }

  // Case 2: PKCE Authorization Code (?code=...) — Supabase PKCE first, then Spotify / standalone Google
  if (code) {
    let pending: PendingOAuthSession | null = null;
    try {
      const raw = sessionStorage.getItem(PENDING_PKCE_KEY);
      if (raw) pending = JSON.parse(raw) as PendingOAuthSession;
    } catch {
      pending = null;
    }

    const isSpotifyCallback = pending?.provider === 'spotify';
    if (!isSpotifyCallback && isSupabaseConfigured(env) && (hasPendingSupabasePkce() || !pending)) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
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
      if (error) {
        return { handled: true, message: `Gagal menukar kode login (${error}).` };
      }
    }

    try {
      sessionStorage.removeItem(PENDING_PKCE_KEY);
    } catch {
      // Ignore
    }

    if (!pending || (state && pending.state !== state)) {
      return { handled: true, message: 'Sesi otorisasi tidak cocok atau kedaluwarsa. Silakan coba masuk lagi.' };
    }

    if (pending.provider === 'spotify') {
      const clientId = env.VITE_SPOTIFY_CLIENT_ID?.trim();
      if (!clientId) return { handled: true, message: 'Client ID Spotify tidak tersedia.' };
      try {
        const tokenRes = await fetch('https://accounts.spotify.com/api/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: clientId,
            grant_type: 'authorization_code',
            code,
            redirect_uri: pending.redirectUri,
            code_verifier: pending.verifier,
          }),
        });
        if (tokenRes.ok) {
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
          return { handled: true, profile: nextProfile, message: 'Spotify berhasil dihubungkan.' };
        }
      } catch {
        return { handled: true, message: 'Gagal menyelesaikan otorisasi Spotify.' };
      }
    }

    // Google PKCE code received
    const nextProfile: UserAuthProfile = {
      name: existingProfile?.name || 'Akun Google TAKT',
      email: existingProfile?.email || 'Terhubung via Google',
      avatarUrl: existingProfile?.avatarUrl || null,
      providers: { ...(existingProfile?.providers || {}), google: true },
      syncedAt: Date.now(),
    };
    saveUserAuthProfile(nextProfile);
    return { handled: true, profile: nextProfile, message: 'Akun Google berhasil dihubungkan.' };
  }

  return { handled: false };
}
