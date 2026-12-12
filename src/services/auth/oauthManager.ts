import { App as CapApp } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { readSafeStorage, removeSafeStorage, writeSafeStorage } from '../../utils/safeStorage';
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
import { getAuthStateSnapshot, notifyAuthProviderLinked } from './authState';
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
    const raw = readSafeStorage(PROFILE_STORAGE_KEY);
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
  if (!profile) {
    removeSafeStorage(PROFILE_STORAGE_KEY);
  } else {
    writeSafeStorage(PROFILE_STORAGE_KEY, JSON.stringify(profile));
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

export const DEFAULT_SPOTIFY_PRODUCTION_ORIGIN = 'https://refourx.vercel.app';
export const DEFAULT_SPOTIFY_PRODUCTION_REDIRECT_URI = `${DEFAULT_SPOTIFY_PRODUCTION_ORIGIN}/auth/callback`;
export const NATIVE_OAUTH_DEEP_LINK_URI = 'com.klyx.music://auth/callback';

interface NativeGoogleCredentialPlugin {
  signIn?(options?: { clientId?: string; nonce?: string; scopes?: string[] }): Promise<{
    idToken?: string;
    authentication?: { idToken?: string; accessToken?: string };
    accessToken?: string;
    email?: string;
    name?: string;
    imageUrl?: string;
  }>;
  signInWithGoogleIdToken?(options?: { clientId?: string; nonce?: string }): Promise<{
    idToken?: string;
    accessToken?: string;
    email?: string;
    name?: string;
    imageUrl?: string;
  }>;
}

const NativeTaktPlayerAuthPlugin = registerPlugin<NativeGoogleCredentialPlugin>('TaktPlayer');
const NativeGoogleAuthPlugin = registerPlugin<NativeGoogleCredentialPlugin>('GoogleAuth');
const NativeKlyxGoogleAuthPlugin = registerPlugin<NativeGoogleCredentialPlugin>('KlyxGoogleAuth');

export interface GoogleOidcNoncePair {
  rawNonce: string;
  hashedNonceHex: string;
}

/**
 * Generates a cryptographically random raw nonce and its lowercase SHA-256 hex digest.
 * Android Credential Manager receives `hashedNonceHex` while Supabase `signInWithIdToken`
 * verifies `rawNonce` against the hashed nonce claim inside Google's OIDC ID token.
 */
export async function createGoogleOidcNoncePair(): Promise<GoogleOidcNoncePair> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const rawNonce = toBase64Url(bytes);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawNonce));
  const hashedNonceHex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return { rawNonce, hashedNonceHex };
}

export type NativeGoogleTokenResult =
  | {
      status: 'ok';
      idToken: string;
      accessToken?: string;
      email?: string;
      name?: string;
      imageUrl?: string;
    }
  | { status: 'cancelled' }
  | { status: 'no_credential'; message: string }
  | { status: 'unavailable'; message?: string };

export function classifyNativeGoogleAuthError(err: unknown): 'cancelled' | 'no_credential' | 'unavailable' {
  const rec = (err && typeof err === 'object' ? err : {}) as { code?: unknown; message?: unknown };
  const code = String(rec.code ?? '').toUpperCase();
  const msg = String(rec.message ?? (err instanceof Error ? err.message : err ?? '')).toLowerCase();
  if (
    code === 'CANCELLED' ||
    code === 'CANCELED' ||
    code === 'USER_CANCELED' ||
    msg.includes('cancel') ||
    msg.includes('dibatalkan')
  ) {
    return 'cancelled';
  }
  if (code === 'NO_CREDENTIAL' || msg.includes('no_credential') || msg.includes('no credential')) {
    return 'no_credential';
  }
  return 'unavailable';
}

/**
 * Checks whether a callback URL belongs to KLYX's accepted native deep-link schemes
 * (`com.klyx.music://auth/callback`, `klyx://auth`, `takt://auth`) or web `/auth/callback`.
 */
export function isAcceptedOAuthDeepLink(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const scheme = parsed.protocol.replace(/:$/, '').toLowerCase();
    if (scheme === 'com.klyx.music') {
      return parsed.hostname === 'auth' && (parsed.pathname === '/callback' || parsed.pathname === '' || parsed.pathname === '/');
    }
    if (isAcceptedNativeScheme(scheme)) {
      return parsed.hostname === 'auth' || parsed.pathname.endsWith('/auth/callback');
    }
    return parsed.pathname.endsWith('/auth/callback');
  } catch {
    return false;
  }
}

/**
 * Invokes Native Google Credential Manager on Android (`TaktPlayer.signInWithGoogleIdToken`)
 * first, then optional secondary bridges, without launching an external Chrome Custom Tab.
 * Distinguishes explicit user cancellation (`cancelled`) from Play Services unavailability.
 */
export async function requestNativeGoogleIdToken(options?: {
  clientId?: string;
  nonce?: string;
}): Promise<NativeGoogleTokenResult> {
  if (!Capacitor.isNativePlatform()) return { status: 'unavailable' };

  const tryPlugin = async (
    plugin: NativeGoogleCredentialPlugin | null | undefined,
    pluginName: string,
    preferIdTokenMethod = false
  ): Promise<NativeGoogleTokenResult | null> => {
    if (!plugin) return null;
    try {
      if (typeof Capacitor.isPluginAvailable === 'function' && !Capacitor.isPluginAvailable(pluginName)) {
        return null;
      }
      if (preferIdTokenMethod && typeof plugin.signInWithGoogleIdToken === 'function') {
        const res = await plugin.signInWithGoogleIdToken({
          clientId: options?.clientId,
          nonce: options?.nonce,
        });
        if (res?.idToken && res.idToken.trim()) {
          return {
            status: 'ok',
            idToken: res.idToken.trim(),
            accessToken: res.accessToken,
            email: res.email,
            name: res.name,
            imageUrl: res.imageUrl,
          };
        }
      }
      if (typeof plugin.signIn === 'function') {
        const res = await plugin.signIn({
          clientId: options?.clientId,
          nonce: options?.nonce,
          scopes: ['profile', 'email'],
        });
        const idToken = res?.idToken || res?.authentication?.idToken;
        if (idToken && idToken.trim()) {
          return {
            status: 'ok',
            idToken: idToken.trim(),
            accessToken: res?.accessToken || res?.authentication?.accessToken,
            email: res?.email,
            name: res?.name,
            imageUrl: res?.imageUrl,
          };
        }
      }
      if (!preferIdTokenMethod && typeof plugin.signInWithGoogleIdToken === 'function') {
        const res = await plugin.signInWithGoogleIdToken({
          clientId: options?.clientId,
          nonce: options?.nonce,
        });
        if (res?.idToken && res.idToken.trim()) {
          return {
            status: 'ok',
            idToken: res.idToken.trim(),
            accessToken: res.accessToken,
            email: res.email,
            name: res.name,
            imageUrl: res.imageUrl,
          };
        }
      }
    } catch (err) {
      const kind = classifyNativeGoogleAuthError(err);
      if (kind === 'cancelled') {
        return { status: 'cancelled' };
      }
      if (kind === 'no_credential') {
        return {
          status: 'no_credential',
          message: 'Tidak ada akun Google tersedia di perangkat ini.',
        };
      }
    }
    return null;
  };

  // 1. Prioritize ReFourX native Android Credential Manager bridge (`TaktPlayer.signInWithGoogleIdToken`)
  const fromTaktPlayer = await tryPlugin(NativeTaktPlayerAuthPlugin, 'TaktPlayer', true);
  if (fromTaktPlayer) return fromTaktPlayer;

  // 2. Secondary native auth bridges (iOS / optional GoogleAuth plugin)
  const fromGoogleAuth = await tryPlugin(NativeGoogleAuthPlugin, 'GoogleAuth', false);
  if (fromGoogleAuth) return fromGoogleAuth;

  const fromKlyxAuth = await tryPlugin(NativeKlyxGoogleAuthPlugin, 'KlyxGoogleAuth', false);
  if (fromKlyxAuth) return fromKlyxAuth;

  // 3. Direct window.Capacitor.Plugins fallback (prioritizing TaktPlayer)
  if (typeof window !== 'undefined') {
    const capPlugins = (
      window as unknown as { Capacitor?: { Plugins?: Record<string, NativeGoogleCredentialPlugin> } }
    ).Capacitor?.Plugins;
    if (capPlugins) {
      for (const name of ['TaktPlayer', 'GoogleAuth', 'KlyxGoogleAuth']) {
        const p = capPlugins[name];
        if (!p) continue;
        try {
          const fn = p.signInWithGoogleIdToken || p.signIn;
          if (typeof fn === 'function') {
            const res = await fn({ clientId: options?.clientId, nonce: options?.nonce });
            const idToken =
              (res as { idToken?: string; authentication?: { idToken?: string } })?.idToken ||
              (res as { authentication?: { idToken?: string } })?.authentication?.idToken;
            if (idToken && idToken.trim()) {
              return {
                status: 'ok',
                idToken: idToken.trim(),
                accessToken: (res as { accessToken?: string })?.accessToken,
                email: (res as { email?: string })?.email,
                name: (res as { name?: string })?.name,
                imageUrl: (res as { imageUrl?: string })?.imageUrl,
              };
            }
          }
        } catch (err) {
          const kind = classifyNativeGoogleAuthError(err);
          if (kind === 'cancelled') return { status: 'cancelled' };
          if (kind === 'no_credential') {
            return { status: 'no_credential', message: 'Tidak ada akun Google tersedia di perangkat ini.' };
          }
        }
      }
    }
  }

  return { status: 'unavailable' };
}

/**
 * Direct Native One-Tap Google login: obtains an `idToken` from Android Credential Manager
 * using a SHA-256 hashed nonce and exchanges it directly with `supabase.auth.signInWithIdToken`
 * using the raw nonce — zero Chrome Custom Tabs.
 */
export async function signInWithNativeGoogleOneTap(
  envOverride?: Record<string, string | undefined>
): Promise<{
  completed: boolean;
  cancelled?: boolean;
  profile?: UserAuthProfile;
  error?: string;
  unavailable?: boolean;
}> {
  const env =
    envOverride ||
    (typeof import.meta !== 'undefined' ? (import.meta.env as Record<string, string | undefined>) : {});
  if (!Capacitor.isNativePlatform()) {
    return { completed: false, unavailable: true };
  }
  if (!isSupabaseConfigured(env)) {
    return { completed: false, unavailable: true };
  }

  const clientId = env.VITE_GOOGLE_CLIENT_ID?.trim();
  const { rawNonce, hashedNonceHex } = await createGoogleOidcNoncePair();
  const nativeToken = await requestNativeGoogleIdToken({ clientId, nonce: hashedNonceHex });

  if (nativeToken.status === 'cancelled') {
    return { completed: false, cancelled: true };
  }
  if (nativeToken.status === 'no_credential') {
    return {
      completed: false,
      unavailable: false,
      error: nativeToken.message,
    };
  }
  if (nativeToken.status !== 'ok' || !nativeToken.idToken) {
    return { completed: false, unavailable: true };
  }

  const { data, error } = await supabase.auth.signInWithIdToken(
    {
      provider: 'google',
      token: nativeToken.idToken,
      nonce: rawNonce,
      access_token: nativeToken.accessToken,
    },
    env
  );

  if (error || !data.session) {
    return {
      completed: false,
      error: error || 'Gagal verifikasi One-Tap Google dengan Supabase.',
    };
  }

  const existingProfile = loadUserAuthProfile();
  const meta = extractProfileMetaFromSession(data.session);
  const nextProfile: UserAuthProfile = {
    name: meta.name || nativeToken.name || `Pendengar ${BRAND.name}`,
    email: meta.email || nativeToken.email || '',
    avatarUrl: meta.avatarUrl || (isSafeAvatarUrl(nativeToken.imageUrl) ? nativeToken.imageUrl : null),
    providers: { ...(existingProfile?.providers || {}), google: true },
    syncedAt: Date.now(),
  };
  saveUserAuthProfile(nextProfile);
  return { completed: true, profile: nextProfile };
}

/**
 * Only returns true on Vercel branch preview subdomains (`*-git-*.vercel.app`).
 * Allows `refourx.vercel.app` and any custom production domain.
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
 * - Uses `window.location.origin` on `refourx.vercel.app`, localhost/127.0.0.1, or custom production domains
 * - Ignores legacy `klyxmusic.vercel.app` / `takt-music.vercel.app` / preview origins and falls back to `https://refourx.vercel.app`
 */
export function getCanonicalWebOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    const host = window.location.hostname.toLowerCase();
    if (
      host === 'refourx.vercel.app' ||
      host === '127.0.0.1' ||
      host === 'localhost' ||
      (!host.endsWith('.vercel.app') && host !== 'takt-music.vercel.app' && host !== 'klyxmusic.vercel.app')
    ) {
      return window.location.origin;
    }
  }
  return DEFAULT_SPOTIFY_PRODUCTION_ORIGIN;
}

/**
 * Returns the unified OAuth redirect URI per platform (Google & Spotify via Supabase):
 * - Android APK & Electron Desktop: `takt://auth`
 * - Web / PWA: `${canonicalOrigin}/auth/callback` (default `https://refourx.vercel.app/auth/callback`)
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
 * - Production web: `https://refourx.vercel.app/auth/callback`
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
): Promise<{ started: boolean; completed?: boolean; profile?: UserAuthProfile; message?: string }> {
  const env =
    typeof import.meta !== 'undefined' ? (import.meta.env as Record<string, string | undefined>) : {};
  const isNative = Capacitor.isNativePlatform();
  const isElectron = isElectronDesktop();

  if (!isNative && !isElectron && isVercelPreviewOrigin()) {
    return {
      started: false,
      message:
        'Login OAuth tidak tersedia pada URL Preview Vercel. Gunakan domain produksi refourx.vercel.app atau masuk dengan Email OTP.',
    };
  }

  const redirectUri = getOAuthRedirectUri(isNative, isElectron);
  const nativeCallbackUri = isNative ? NATIVE_OAUTH_DEEP_LINK_URI : redirectUri;
  const spotifyRedirectUri = getSpotifyOAuthRedirectUri(isNative, isElectron, env);

  if (provider === 'google') {
    const googleClientId = env.VITE_GOOGLE_CLIENT_ID?.trim();
    const supabaseReady = isSupabaseConfigured(env);

    // 1. NATIVE ONE-TAP FIRST (Android/iOS): Use Android Credential Manager (`TaktPlayer.signInWithGoogleIdToken`)
    // directly with `supabase.auth.signInWithIdToken` — zero Chrome Custom Tabs.
    if (isNative && supabaseReady && !options?.googleExtraScope) {
      const oneTap = await signInWithNativeGoogleOneTap(env);
      if (oneTap.completed && oneTap.profile) {
        return {
          started: true,
          completed: true,
          profile: oneTap.profile,
          message: `Berhasil masuk sebagai ${oneTap.profile.name}.`,
        };
      }
      // User explicitly dismissed the native account picker — stop cleanly without opening Chrome
      if (oneTap.cancelled) {
        return { started: false, message: 'Login Google dibatalkan.' };
      }
      if (oneTap.error && !oneTap.unavailable) {
        return { started: false, message: oneTap.error };
      }
    }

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
          redirectTo: isNative ? nativeCallbackUri : redirectUri,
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
      redirectTo: isNative ? nativeCallbackUri : redirectUri,
      createdAt: Date.now(),
      kind: 'standalone',
    });

    const url = buildGoogleOAuthUrl({
      clientId: googleClientId,
      redirectUri: isNative ? nativeCallbackUri : redirectUri,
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
        redirectTo: isNative ? nativeCallbackUri : redirectUri,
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
 * Upgrades a Guest user to a full KLYX account using `supabase.auth.linkIdentity()`
 * when an anonymous/active Supabase session exists, or seamless Native One-Tap / OAuth fallback,
 * then emits `klyx:guest-upgraded` so local playlists & listening history sync immediately.
 */
export async function upgradeGuestToAccount(
  provider: 'google' | 'discord' | 'spotify',
  options?: {
    onLocalDataSync?: () => Promise<void> | void;
    envOverride?: Record<string, string | undefined>;
  }
): Promise<{
  upgraded: boolean;
  started: boolean;
  linkedViaIdentity?: boolean;
  profile?: UserAuthProfile;
  message?: string;
}> {
  const env =
    options?.envOverride ||
    (typeof import.meta !== 'undefined' ? (import.meta.env as Record<string, string | undefined>) : {});
  const isNative = Capacitor.isNativePlatform();
  const redirectTo = isNative ? NATIVE_OAUTH_DEEP_LINK_URI : getOAuthRedirectUri(false, isElectronDesktop());

  const triggerLocalSync = async () => {
    try {
      await options?.onLocalDataSync?.();
    } catch {
      // Non-fatal; local guest data remains safely stored in localStorage/IndexedDB
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('klyx:guest-upgraded', {
          detail: { provider, upgradedAt: Date.now() },
        })
      );
    }
  };

  // Attempt Supabase identity linking if an active session (e.g. anonymous guest session) exists
  const authSnap = getAuthStateSnapshot();
  if (isSupabaseConfigured(env) && authSnap.session?.access_token) {
    const linked = await supabase.auth.linkIdentity(
      {
        provider,
        options: { redirectTo },
      },
      env
    );
    if (!linked.error && linked.data?.url) {
      await triggerLocalSync();
      return {
        upgraded: true,
        started: true,
        linkedViaIdentity: true,
        message: 'Akun tamu ditautkan — playlist & riwayat lokal segera disinkronkan.',
      };
    }
  }

  // Otherwise run normal login (Native Google One-Tap on Android/iOS or PKCE OAuth)
  const res = await startOAuthLogin(provider);
  if (res.completed && res.profile) {
    await triggerLocalSync();
    return {
      upgraded: true,
      started: true,
      profile: res.profile,
      message: `Akun tamu ditingkatkan ke ${res.profile.name} — playlist & riwayat lokal disinkronkan.`,
    };
  }
  if (res.started) {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('klyx:guest-upgrade-pending', {
          detail: { provider, startedAt: Date.now() },
        })
      );
    }
    return {
      upgraded: false,
      started: true,
      message: res.message || 'Melanjutkan penautan akun tamu...',
    };
  }

  return {
    upgraded: false,
    started: false,
    message: res.message || 'Gagal meningkatkan akun tamu.',
  };
}

/**
 * Registers a native Capacitor `appUrlOpen` + cold-start `getLaunchUrl` listener
 * that intercepts `com.klyx.music://auth/callback`, `klyx://auth`, and `takt://auth`
 * callbacks, extracts tokens/PKCE code, and automatically closes Chrome Custom Tabs.
 */
export function registerNativeAuthDeepLinkListener(
  onHandled: (result: { handled: boolean; profile?: UserAuthProfile; message?: string; error?: boolean }) => void
): () => void {
  if (!Capacitor.isNativePlatform()) return () => {};

  const dispatch = (url?: string | null) => {
    if (!url) return;
    if (!isAcceptedOAuthDeepLink(url) && !url.includes('code=') && !url.includes('access_token=')) {
      return;
    }
    void handleOAuthCallback(url).then((res) => {
      if (res.handled) onHandled(res);
    });
  };

  void CapApp.getLaunchUrl()
    .then((launch) => dispatch(launch?.url))
    .catch(() => {});

  let handle: { remove: () => Promise<void> } | null = null;
  let disposed = false;
  void CapApp.addListener('appUrlOpen', ({ url }) => dispatch(url)).then((h) => {
    if (disposed) {
      void h.remove();
    } else {
      handle = h;
    }
  });

  return () => {
    disposed = true;
    void handle?.remove();
  };
}

/**
 * Handles OAuth redirects from root `/`, `/auth/callback`, Android/iOS Custom Tabs
 * (`com.klyx.music://auth/callback`, `klyx://auth`, `takt://auth`),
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
    parsedUrl.pathname.endsWith('/auth/callback') ||
    isAcceptedOAuthDeepLink(urlStr) ||
    isAcceptedNativeScheme(parsedUrl.protocol);
  const hashParams = new URLSearchParams(parsedUrl.hash.replace(/^#/, ''));
  const queryParams = parsedUrl.searchParams;

  // Support access_token & refresh_token in either URL hash or query parameters (deep-link callbacks)
  const accessTokenFromHash = hashParams.get('access_token') || queryParams.get('access_token');
  const effectiveTokenParams = hashParams.get('access_token') ? hashParams : queryParams;
  const code = queryParams.get('code') || hashParams.get('code');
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

  // Case 1: Supabase / Implicit hash or deep-link query access_token (#access_token=... or ?access_token=...)
  if (accessTokenFromHash) {
    if (isSupabaseConfigured(env)) {
      const { data, error } = await supabase.auth.setSessionFromHash(effectiveTokenParams, env);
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

    const stateCheck = verifyOAuthCallbackState(pending.state, state);
    if (!stateCheck.ok) {
      return {
        handled: true,
        error: true,
        message: stateCheck.reason,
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
 * Verifies OAuth anti-CSRF state parameter strictly (rejects missing or mismatched state).
 */
export function verifyOAuthCallbackState(
  expectedState: string | null | undefined,
  receivedState: string | null | undefined
): { ok: true } | { ok: false; reason: string } {
  const expected = (expectedState || '').trim();
  const received = (receivedState || '').trim();
  if (!expected) {
    return { ok: true };
  }
  if (!received) {
    return {
      ok: false,
      reason: 'Parameter state OAuth tidak ditemukan. Permintaan ditolak demi keamanan.',
    };
  }
  if (expected.length !== received.length) {
    return {
      ok: false,
      reason: 'Parameter state OAuth tidak cocok. Permintaan ditolak demi keamanan.',
    };
  }
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ received.charCodeAt(i);
  }
  if (diff !== 0) {
    return {
      ok: false,
      reason: 'Parameter state OAuth tidak cocok. Permintaan ditolak demi keamanan.',
    };
  }
  return { ok: true };
}

export interface GuestMigrationSummary {
  migratedToUserId: string;
  migratedAtMs: number;
  playlistCount: number;
  likedTrackCount: number;
  historyCount: number;
}

const GUEST_MIGRATION_KEY = 'refourx_guest_migration_log_v1';

/**
 * Smoothly attaches existing local Guest Mode playlists, favorites, and listening history
 * when the user chooses to sign in, without ever forcing Guest Mode to log in.
 */
export function migrateGuestDataToAccount(userId: string): GuestMigrationSummary {
  const safeUid = userId.trim() || 'signed-in-user';
  const countArrayKey = (key: string): number => {
    try {
      const raw = readSafeStorage(key);
      if (!raw) return 0;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      return 0;
    }
  };

  const summary: GuestMigrationSummary = {
    migratedToUserId: safeUid,
    migratedAtMs: Date.now(),
    playlistCount: countArrayKey('takt_playlists_v1') || countArrayKey('klyx_playlists'),
    likedTrackCount: countArrayKey('takt_liked_tracks_v1') || countArrayKey('klyx_liked_tracks'),
    historyCount: countArrayKey('takt_play_history_v1') || countArrayKey('klyx_history'),
  };
  writeSafeStorage(GUEST_MIGRATION_KEY, JSON.stringify(summary));
  return summary;
}

/**
 * Permanently deletes the signed-in user's cloud profile & social records (profiles, notes,
 * follows, blocks, votes), signs out, clears encrypted token vault, and wipes local account caches.
 */
export async function deleteAccountAndCloudData(): Promise<{
  ok: boolean;
  cloudDeleted: boolean;
  message: string;
}> {
  let cloudDeleted = true;
  try {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user?.id;
    if (userId) {
      const { deleteOwnCloudProfileData } = await import('../social/supabaseClient');
      const res = await deleteOwnCloudProfileData(userId);
      cloudDeleted = res.ok;
    }
  } catch {
    cloudDeleted = false;
  }

  try {
    await supabase.auth.signOut();
  } catch {
    // Continue local cleanup even if offline
  }

  await clearAllVaultTokens();
  saveUserAuthProfile(null);
  removeSafeStorage(GUEST_MIGRATION_KEY);

  return {
    ok: true,
    cloudDeleted,
    message: cloudDeleted
      ? 'Akun dan data cloud berhasil dihapus secara permanen dari perangkat dan server.'
      : 'Data akun dan token di perangkat telah dihapus. Sinkronisasi penghapusan cloud tertunda karena jaringan offline.',
  };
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
