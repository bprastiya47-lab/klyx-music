import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import {
  clearAllVaultTokens,
  deleteOAuthToken,
  deleteRawVaultEntry,
  getOAuthToken,
  getRawVaultEntry,
  getVaultDiagnostics,
  saveOAuthToken,
  saveRawVaultEntry,
  type VaultBackendKind,
} from '../auth/tokenVault';
import { BRAND } from '../../brand/brand';
import type { Track } from '../../types/music';
import { computeStreakTier, sanitizeDmText, type StreakTier } from './dmAndStreak';

/**
 * TAKT v5 Supabase REST + Auth + Realtime WebSocket Client.
 * - Normalizes VITE_SUPABASE_URL (strips /rest/v1, /auth/v1, /realtime/v1, query, hash).
 * - Always attaches `apikey` to /auth/v1/authorize URL (fixes "No API key found in request").
 * - Persists tokens & PKCE verifier via S15 encrypted tokenVault (Keystore / DPAPI / WebCrypto IDB).
 * - Single-flight refreshSession() mutex, proactive 60s expiry refresh, online/visibility recovery.
 * - NEVER falls back to Google access token as Supabase Bearer JWT.
 * - NEVER logs raw tokens or anon keys.
 */

export interface SupabaseEnvConfig {
  url: string;
  anonKey: string;
  rawUrlWasNormalized?: boolean;
  keyType?: 'jwt-anon' | 'sb-publishable' | 'unknown';
}

export interface SocialProfile {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  current_track_json: {
    id: string;
    title: string;
    artist: string;
    artworkUrl?: string | null;
    videoId?: string;
    positionSec?: number;
    isPlaying?: boolean;
  } | null;
  privacy_show_listening: boolean;
  updated_at: string;
}

export interface SupabaseMusicNoteRow {
  id: string;
  author_id: string;
  note_text: string;
  track_ref: {
    id: string;
    title: string;
    artist: string;
    artworkUrl?: string | null;
    videoId?: string;
    duration?: number;
  } | null;
  created_at: string;
  expires_at: string;
  author?: SocialProfile;
}

export interface DmAttachment {
  kind: 'track' | 'moment' | 'voice' | 'studio' | 'lingkar' | 'photo' | 'audio-file';
  track?: {
    id: string;
    title: string;
    artist: string;
    artworkUrl?: string | null;
    videoId?: string;
    duration?: number;
  };
  momentSec?: number;
  voiceDataUrl?: string;
  voiceDurationSec?: number;
  voiceWaveform?: number[];
  photoDataUrl?: string;
  photoCaption?: string;
  audioDataUrl?: string;
  audioFileName?: string;
  audioMime?: string;
  audioDurationSec?: number;
  audioSizeBytes?: number;
  audioMode?: 'clip' | 'full';
  roomCode?: string;
  roomTitle?: string;
}

export interface SupabaseDmMessageRow {
  id: string;
  thread_id: string;
  sender_id: string;
  body: string | null;
  reply_to_id: string | null;
  reactions: Record<string, string>;
  attachment: DmAttachment | null;
  created_at: string;
}

export interface SupabaseStreakRow {
  id: string;
  user_a: string;
  user_b: string;
  current_count: number;
  longest_count: number;
  last_interaction_at: string;
  freeze_remaining: number;
  tier: StreakTier;
}

export interface SupabaseLingkarRoomRow {
  id: string;
  room_code: string;
  host_id: string;
  title: string;
  visibility: 'public' | 'mutual' | 'invite';
  state_json: Record<string, unknown>;
  queue_json: unknown[];
  voice_enabled: boolean;
  created_at: string;
}

export interface SupabaseSessionUser {
  id: string;
  email: string;
  accessToken: string;
  userMetadata?: {
    full_name?: string;
    name?: string;
    avatar_url?: string;
    picture?: string;
    preferred_username?: string;
  };
}

export type SupabaseAuthEvent =
  | 'INITIAL_SESSION'
  | 'SIGNED_IN'
  | 'SIGNED_OUT'
  | 'TOKEN_REFRESHED';

export interface SupabaseAuthSession {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  expires_at?: number;
  provider_token?: string | null;
  provider_refresh_token?: string | null;
  user: {
    id: string;
    email?: string;
    app_metadata?: {
      provider?: string;
      providers?: string[];
    };
    user_metadata?: {
      full_name?: string;
      name?: string;
      avatar_url?: string;
      picture?: string;
      preferred_username?: string;
    };
  };
}

export interface PendingPkceRecord {
  verifier: string;
  state: string;
  provider: 'google' | 'discord' | 'spotify';
  redirectTo: string;
  createdAt: number;
  kind: 'supabase' | 'standalone';
}

export interface AuthDiagnosticsSnapshot {
  platform: 'android' | 'electron' | 'ios-pwa' | 'web';
  vaultBackend: VaultBackendKind;
  vaultPersistent: boolean;
  vaultWarning: string | null;
  supabaseHost: string | null;
  supabasePathNormalized: boolean;
  keyType: 'jwt-anon' | 'sb-publishable' | 'unknown' | 'missing';
  apikeyIncludedInAuthorize: boolean;
  sessionStatus: 'active' | 'expired-refreshable' | 'none';
  expiresAtIso: string | null;
  lastFailedStep: string | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  updatedAtIso: string;
}

type AuthStateListener = (
  event: SupabaseAuthEvent,
  session: SupabaseAuthSession | null,
  reason?: string
) => void;

const PKCE_TTL_MS = 10 * 60 * 1000;
const REFRESH_MARGIN_MS = 60_000;
const authListeners = new Set<AuthStateListener>();
let activeAuthSession: SupabaseAuthSession | null = null;
let inFlightRefresh: Promise<{ session: SupabaseAuthSession | null; error: string | null; fatal: boolean }> | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
let lifecycleListenersBound = false;

let lastDiagError: { step: string | null; code: string | null; message: string | null } = {
  step: null,
  code: null,
  message: null,
};

function recordAuthDiagError(step: string, code: string, message: string): void {
  // Never store raw tokens or keys in diagnostics
  const sanitized = message
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED_JWT]')
    .replace(/sb_publishable_[A-Za-z0-9_-]+/g, '[REDACTED_KEY]')
    .replace(/(access_token|refresh_token|apikey)=([^&\s]+)/gi, '$1=[REDACTED]')
    .slice(0, 180);
  lastDiagError = { step, code: code.slice(0, 48), message: sanitized };
}

function clearAuthDiagError(): void {
  lastDiagError = { step: null, code: null, message: null };
}

function notifyAuthState(
  event: SupabaseAuthEvent,
  session: SupabaseAuthSession | null,
  reason?: string
): void {
  activeAuthSession = session;
  scheduleProactiveRefresh(session);
  for (const listener of authListeners) {
    try {
      listener(event, session, reason);
    } catch {
      // Ignore individual listener errors
    }
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createSupabasePkce(): Promise<{ verifier: string; challenge: string; state: string }> {
  const verifierBytes = crypto.getRandomValues(new Uint8Array(48));
  const stateBytes = crypto.getRandomValues(new Uint8Array(24));
  const verifier = toBase64Url(verifierBytes);
  const state = toBase64Url(stateBytes);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = toBase64Url(new Uint8Array(digest));
  return { verifier, challenge, state };
}

function isPrivateOrInvalidHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || !h.includes('.')) return true;
  if (
    h === 'localhost' ||
    h === '0.0.0.0' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    /^127\./.test(h) ||
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^169\.254\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
  ) {
    return true;
  }
  return false;
}

/**
 * Pure URL normalizer for Supabase project URLs (R2, L-A).
 * - Requires https://
 * - Rejects userinfo, private hosts, invalid hostnames
 * - Strips /rest/v1, /auth/v1, /realtime/v1, any trailing path, query, and hash
 */
export function normalizeSupabaseUrl(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('https://')) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (isPrivateOrInvalidHost(parsed.hostname)) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function classifySupabaseKeyType(
  key: string | undefined | null
): 'jwt-anon' | 'sb-publishable' | 'unknown' | 'missing' {
  if (!key || !key.trim()) return 'missing';
  const k = key.trim();
  if (k.startsWith('sb_publishable_')) return 'sb-publishable';
  if (k.split('.').length === 3 && k.startsWith('eyJ')) return 'jwt-anon';
  return 'unknown';
}

export function getSupabaseConfig(
  env?: Record<string, string | undefined>
): SupabaseEnvConfig | null {
  const src =
    env ||
    (typeof import.meta !== 'undefined'
      ? (import.meta.env as Record<string, string | undefined>)
      : {});
  const rawUrl = src.VITE_SUPABASE_URL?.trim();
  const anonKey = src.VITE_SUPABASE_ANON_KEY?.trim();
  if (!rawUrl || !anonKey) return null;
  const normalized = normalizeSupabaseUrl(rawUrl);
  if (!normalized) return null;
  const keyType = classifySupabaseKeyType(anonKey);
  return {
    url: normalized,
    anonKey,
    rawUrlWasNormalized: rawUrl.replace(/\/+$/, '') !== normalized,
    keyType: keyType === 'missing' ? 'unknown' : keyType,
  };
}

export function isSupabaseConfigured(env?: Record<string, string | undefined>): boolean {
  return getSupabaseConfig(env) !== null;
}

/**
 * Pure builder for Supabase OAuth authorize URL (R2, R26).
 * - Normalizes base URL so /rest/v1 etc. never breaks /auth/v1/authorize.
 * - ALWAYS attaches `apikey` query parameter (prevents "No API key found in request").
 * - Enforces that resulting URL host matches the configured Supabase host strictly.
 */
export function buildAuthorizeUrl(
  cfg: SupabaseEnvConfig,
  params: {
    provider: 'google' | 'discord' | 'spotify';
    redirectTo: string;
    codeChallenge: string;
    state?: string;
    scopes?: string;
    queryParams?: Record<string, string>;
  }
): string {
  const baseOrigin = normalizeSupabaseUrl(cfg.url);
  if (!baseOrigin) {
    throw new Error('URL Supabase tidak valid atau bukan HTTPS yang diizinkan.');
  }
  if (!cfg.anonKey || !cfg.anonKey.trim()) {
    throw new Error('Kunci publik Supabase (VITE_SUPABASE_ANON_KEY) tidak tersedia.');
  }

  const qp = new URLSearchParams({
    provider: params.provider,
    redirect_to: params.redirectTo,
    code_challenge: params.codeChallenge,
    code_challenge_method: 's256',
    apikey: cfg.anonKey.trim(),
  });
  if (params.state) {
    qp.set('state', params.state);
  }
  if (params.scopes) {
    qp.set('scopes', params.scopes);
  }
  if (params.queryParams) {
    for (const [k, v] of Object.entries(params.queryParams)) {
      if (v && k.toLowerCase() !== 'apikey') {
        qp.set(k, v);
      }
    }
  }

  const fullUrl = `${baseOrigin}/auth/v1/authorize?${qp.toString()}`;
  const verified = new URL(fullUrl);
  const expected = new URL(baseOrigin);
  if (verified.origin !== expected.origin || verified.pathname !== '/auth/v1/authorize') {
    throw new Error('Host tujuan otorisasi tidak cocok dengan Supabase terkonfigurasi.');
  }
  return fullUrl;
}

/**
 * Validates that a candidate authorize URL points ONLY to the configured Supabase host.
 */
export function isAuthorizedSupabaseUrl(
  rawUrl: string,
  env?: Record<string, string | undefined>
): boolean {
  const cfg = getSupabaseConfig(env);
  if (!cfg) return false;
  try {
    const target = new URL(rawUrl);
    const expected = new URL(cfg.url);
    return (
      target.protocol === 'https:' &&
      target.origin === expected.origin &&
      target.pathname === '/auth/v1/authorize' &&
      !target.username &&
      !target.password
    );
  } catch {
    return false;
  }
}

export async function savePendingPkce(record: PendingPkceRecord): Promise<void> {
  await saveRawVaultEntry('pkce_pending', JSON.stringify(record));
}

export async function loadPendingPkce(): Promise<PendingPkceRecord | null> {
  const raw = await getRawVaultEntry('pkce_pending');
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as PendingPkceRecord;
    if (!parsed?.verifier || !parsed?.state || !parsed?.createdAt) return null;
    if (Date.now() - parsed.createdAt > PKCE_TTL_MS) {
      await deleteRawVaultEntry('pkce_pending');
      return null;
    }
    return parsed;
  } catch {
    await deleteRawVaultEntry('pkce_pending');
    return null;
  }
}

export async function consumePendingPkce(): Promise<PendingPkceRecord | null> {
  const rec = await loadPendingPkce();
  await deleteRawVaultEntry('pkce_pending');
  return rec;
}

export async function hasPendingSupabasePkce(): Promise<boolean> {
  const rec = await loadPendingPkce();
  return Boolean(rec && rec.kind === 'supabase');
}

function resolveSessionProvider(
  session: SupabaseAuthSession,
  fallbackProvider?: 'google' | 'discord' | 'spotify'
): 'google' | 'discord' | 'spotify' {
  const appProv = session.user.app_metadata?.provider?.toLowerCase();
  if (appProv === 'discord') return 'discord';
  if (appProv === 'spotify') return 'spotify';
  if (appProv === 'google') return 'google';
  return fallbackProvider || 'google';
}

async function persistSessionTokens(
  session: SupabaseAuthSession,
  fallbackProvider?: 'google' | 'discord' | 'spotify'
): Promise<void> {
  const expiresAtMs = session.expires_at
    ? session.expires_at * 1000
    : Date.now() + (session.expires_in || 3600) * 1000;

  await saveOAuthToken('supabase', {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresAtMs,
  });

  if (session.provider_token) {
    const provider = resolveSessionProvider(session, fallbackProvider);
    await saveOAuthToken(provider, {
      accessToken: session.provider_token,
      refreshToken: session.provider_refresh_token || undefined,
      expiresAtMs,
      scope:
        provider === 'discord'
          ? 'identify email'
          : provider === 'spotify'
            ? 'playlist-read-private playlist-read-collaborative'
            : 'https://www.googleapis.com/auth/drive.appdata',
    });
  }
}

function scheduleProactiveRefresh(session: SupabaseAuthSession | null): void {
  if (refreshTimer) {
    clearTimeout(refreshTimer);
    refreshTimer = null;
  }
  if (!session?.refresh_token) return;
  const expiresAtMs = session.expires_at
    ? session.expires_at * 1000
    : Date.now() + (session.expires_in || 3600) * 1000;
  const delayMs = Math.max(5_000, expiresAtMs - Date.now() - REFRESH_MARGIN_MS);
  if (delayMs > 7 * 24 * 3600 * 1000) return;

  refreshTimer = setTimeout(() => {
    void refreshSession();
  }, delayMs);
}

function ensureLifecycleRecoveryListeners(): void {
  if (lifecycleListenersBound || typeof window === 'undefined') return;
  lifecycleListenersBound = true;

  const tryRecover = () => {
    void (async () => {
      const stored = await getOAuthToken('supabase');
      if (!stored?.refreshToken) return;
      if (stored.expiresAtMs <= Date.now() + REFRESH_MARGIN_MS) {
        await refreshSession();
      }
    })();
  };

  window.addEventListener('online', tryRecover);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        tryRecover();
      }
    });
  }
}

function isFatalRefreshError(status: number, bodyText: string): boolean {
  const lower = bodyText.toLowerCase();
  return (
    status === 400 ||
    status === 401 ||
    lower.includes('invalid_grant') ||
    lower.includes('refresh_token_already_used') ||
    lower.includes('refresh_token_not_found') ||
    lower.includes('invalid refresh token')
  );
}

/**
 * Single-flight Supabase session refresh (R6).
 * - Deduplicates concurrent callers into ONE network request.
 * - Persists new token to vault BEFORE updating memory & emitting TOKEN_REFRESHED.
 * - Cleans up session ONLY on fatal token errors (`invalid_grant`, `refresh_token_already_used`, etc.).
 * - Temporary network errors keep stored session intact.
 */
export async function refreshSession(
  env?: Record<string, string | undefined>
): Promise<{ session: SupabaseAuthSession | null; error: string | null; fatal: boolean }> {
  if (inFlightRefresh) return inFlightRefresh;

  inFlightRefresh = (async () => {
    const cfg = getSupabaseConfig(env);
    if (!cfg) {
      return { session: null, error: 'Supabase belum dikonfigurasi.', fatal: false };
    }
    const stored = await getOAuthToken('supabase');
    const refreshToken = activeAuthSession?.refresh_token || stored?.refreshToken;
    if (!refreshToken) {
      return { session: null, error: 'Refresh token tidak tersedia.', fatal: false };
    }

    try {
      const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: {
          apikey: cfg.anonKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        const fatal = isFatalRefreshError(res.status, errBody);
        recordAuthDiagError(
          'refresh_token',
          fatal ? 'INVALID_GRANT' : `HTTP_${res.status}`,
          fatal ? 'Sesi berakhir, silakan masuk lagi.' : `Refresh gagal sementara (HTTP ${res.status}).`
        );
        if (fatal) {
          await clearAllVaultTokens();
          notifyAuthState('SIGNED_OUT', null, 'Sesi berakhir, silakan masuk lagi.');
          return { session: null, error: 'Sesi berakhir, silakan masuk lagi.', fatal: true };
        }
        return { session: activeAuthSession, error: `Refresh gagal sementara (HTTP ${res.status}).`, fatal: false };
      }

      const refreshed = (await res.json()) as SupabaseAuthSession;
      if (!refreshed?.access_token || !refreshed?.user?.id) {
        recordAuthDiagError('refresh_token', 'MALFORMED_SESSION', 'Respons refresh tidak lengkap.');
        return { session: activeAuthSession, error: 'Respons refresh tidak lengkap.', fatal: false };
      }

      // Guarantee expires_at is populated
      if (!refreshed.expires_at) {
        refreshed.expires_at = Math.floor(Date.now() / 1000) + (refreshed.expires_in || 3600);
      }
      if (!refreshed.refresh_token) {
        refreshed.refresh_token = refreshToken;
      }

      // CRITICAL R6: Write new token to vault BEFORE updating memory/notifying listeners
      await persistSessionTokens(refreshed);
      clearAuthDiagError();
      notifyAuthState('TOKEN_REFRESHED', refreshed);
      return { session: refreshed, error: null, fatal: false };
    } catch {
      // Transient network error: preserve stored session & refresh token
      recordAuthDiagError('refresh_token', 'NETWORK_ERROR', 'Koneksi terputus saat memperbarui sesi.');
      return { session: activeAuthSession, error: 'Koneksi terputus saat memperbarui sesi.', fatal: false };
    }
  })().finally(() => {
    inFlightRefresh = null;
  });

  return inFlightRefresh;
}

/**
 * Single authoritative Supabase JWT accessor (L-C: NEVER falls back to Google OAuth token!).
 * Automatically triggers single-flight refresh if token is within 60s of expiry.
 */
export async function getValidAccessToken(
  env?: Record<string, string | undefined>
): Promise<string | null> {
  ensureLifecycleRecoveryListeners();

  if (activeAuthSession?.access_token) {
    const expMs = activeAuthSession.expires_at ? activeAuthSession.expires_at * 1000 : Infinity;
    if (expMs > Date.now() + REFRESH_MARGIN_MS) {
      return activeAuthSession.access_token;
    }
    if (activeAuthSession.refresh_token) {
      const ref = await refreshSession(env);
      if (ref.session?.access_token) return ref.session.access_token;
      if (ref.fatal) return null;
      if (expMs > Date.now() + 5_000) return activeAuthSession.access_token;
      return null;
    }
    if (expMs > Date.now() + 5_000) {
      return activeAuthSession.access_token;
    }
  }

  try {
    const sbTok = await getOAuthToken('supabase');
    if (!sbTok?.accessToken) return null;
    if (sbTok.expiresAtMs > Date.now() + REFRESH_MARGIN_MS) {
      return sbTok.accessToken;
    }
    if (sbTok.refreshToken) {
      const ref = await refreshSession(env);
      if (ref.session?.access_token) return ref.session.access_token;
      if (ref.fatal) return null;
    }
    if (sbTok.expiresAtMs > Date.now() + 5_000) {
      return sbTok.accessToken;
    }
    return null;
  } catch {
    return null;
  }
}

export function extractProfileMetaFromSession(session: SupabaseAuthSession): {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  username: string;
  provider: 'google' | 'discord' | 'spotify';
} {
  const meta = session.user.user_metadata || {};
  const email = session.user.email || '';
  const name = (meta.full_name || meta.name || email.split('@')[0] || `Pendengar ${BRAND.name}`).slice(0, 80);
  const rawAvatar = meta.avatar_url || meta.picture || null;
  const avatarUrl =
    typeof rawAvatar === 'string' && rawAvatar.startsWith('https://') ? rawAvatar : null;
  const rawUser = (meta.preferred_username || email.split('@')[0] || name)
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .slice(0, 20);
  const username = rawUser.length >= 3 ? rawUser : `takt_${session.user.id.slice(0, 6)}`;
  return {
    id: session.user.id,
    name,
    email,
    avatarUrl,
    username,
    provider: resolveSessionProvider(session),
  };
}

function detectPlatformKind(): AuthDiagnosticsSnapshot['platform'] {
  if (Capacitor.isNativePlatform()) return 'android';
  if (typeof window !== 'undefined' && (window as unknown as { taktDesktop?: unknown }).taktDesktop) {
    return 'electron';
  }
  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent || '';
    const isIos = /iPad|iPhone|iPod/.test(ua);
    const isStandalone =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(display-mode: standalone)').matches ||
        Boolean((navigator as unknown as { standalone?: boolean }).standalone));
    if (isIos && isStandalone) return 'ios-pwa';
  }
  return 'web';
}

export async function getAuthDiagnostics(
  env?: Record<string, string | undefined>
): Promise<AuthDiagnosticsSnapshot> {
  const cfg = getSupabaseConfig(env);
  const vaultDiag = getVaultDiagnostics();
  const stored = await getOAuthToken('supabase').catch(() => null);
  const expMs = activeAuthSession?.expires_at
    ? activeAuthSession.expires_at * 1000
    : stored?.expiresAtMs || null;
  const sessionStatus: AuthDiagnosticsSnapshot['sessionStatus'] =
    activeAuthSession?.access_token
      ? 'active'
      : stored?.refreshToken
        ? 'expired-refreshable'
        : stored?.accessToken
          ? 'active'
          : 'none';

  return {
    platform: detectPlatformKind(),
    vaultBackend: vaultDiag.backend,
    vaultPersistent: vaultDiag.persistent,
    vaultWarning: vaultDiag.warning,
    supabaseHost: cfg ? new URL(cfg.url).host : null,
    supabasePathNormalized: Boolean(cfg?.rawUrlWasNormalized),
    keyType: cfg?.keyType || 'missing',
    apikeyIncludedInAuthorize: true,
    sessionStatus,
    expiresAtIso: expMs ? new Date(expMs).toISOString() : null,
    lastFailedStep: lastDiagError.step,
    lastErrorCode: lastDiagError.code,
    lastErrorMessage: lastDiagError.message,
    updatedAtIso: new Date().toISOString(),
  };
}

/**
 * Resets in-memory auth state ONLY (keeps persistent vault intact) — used by tests to simulate app restart.
 */
export function resetSupabaseMemoryStateForTests(): void {
  activeAuthSession = null;
  inFlightRefresh = null;
  if (refreshTimer) {
    clearTimeout(refreshTimer);
    refreshTimer = null;
  }
  clearAuthDiagError();
}

export const supabase = {
  auth: {
    async signInWithOAuth(params: {
      provider: 'google' | 'discord' | 'spotify';
      options?: {
        redirectTo?: string;
        scopes?: string;
        queryParams?: Record<string, string>;
      };
    }): Promise<{ data: { url: string } | null; error: string | null }> {
      const cfg = getSupabaseConfig();
      if (!cfg) {
        const msg = 'Supabase belum dikonfigurasi pada build ini.';
        recordAuthDiagError('signInWithOAuth', 'NO_CONFIG', msg);
        return { data: null, error: msg };
      }

      const isNative = Capacitor.isNativePlatform();
      const desktopBridge =
        typeof window !== 'undefined'
          ? (window as unknown as { taktDesktop?: { openAuthUrl?: (u: string) => Promise<boolean> } }).taktDesktop
          : undefined;

      const webCanonicalOrigin =
        typeof window !== 'undefined' &&
        window.location?.origin &&
        !window.location.hostname.toLowerCase().endsWith('.vercel.app')
          ? window.location.origin
          : typeof window !== 'undefined' &&
              window.location?.hostname?.toLowerCase() === 'klyxmusic.vercel.app'
            ? window.location.origin
            : 'https://klyxmusic.vercel.app';

      const redirectTo =
        params.options?.redirectTo ||
        (isNative || desktopBridge ? 'takt://auth' : `${webCanonicalOrigin}/auth/callback`);

      const pkce = await createSupabasePkce();
      await savePendingPkce({
        verifier: pkce.verifier,
        state: pkce.state,
        provider: params.provider,
        redirectTo,
        createdAt: Date.now(),
        kind: 'supabase',
      });

      let url: string;
      try {
        url = buildAuthorizeUrl(cfg, {
          provider: params.provider,
          redirectTo,
          codeChallenge: pkce.challenge,
          state: pkce.state,
          scopes: params.options?.scopes,
          queryParams: params.options?.queryParams,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'URL otorisasi tidak valid.';
        recordAuthDiagError('buildAuthorizeUrl', 'INVALID_AUTH_URL', msg);
        return { data: null, error: msg };
      }

      clearAuthDiagError();

      if (typeof window !== 'undefined') {
        if (isNative) {
          try {
            await Browser.open({ url, presentationStyle: 'popover' });
          } catch {
            recordAuthDiagError('openBrowser', 'CUSTOM_TABS_FAILED', 'Gagal membuka Custom Tabs browser.');
            return { data: null, error: 'Gagal membuka browser sistem untuk masuk.' };
          }
        } else if (desktopBridge?.openAuthUrl) {
          try {
            await desktopBridge.openAuthUrl(url);
          } catch {
            recordAuthDiagError('openAuthUrl', 'ELECTRON_OPEN_FAILED', 'Gagal membuka browser sistem.');
            return { data: null, error: 'Gagal membuka browser default untuk masuk.' };
          }
        } else {
          window.location.assign(url);
        }
      }
      return { data: { url }, error: null };
    },

    async exchangeCodeForSession(
      authCode: string,
      returnedState?: string | null,
      env?: Record<string, string | undefined>
    ): Promise<{ data: { session: SupabaseAuthSession | null }; error: string | null }> {
      const cfg = getSupabaseConfig(env);
      if (!cfg) {
        const msg = 'Supabase belum dikonfigurasi.';
        recordAuthDiagError('exchangeCode', 'NO_CONFIG', msg);
        return { data: { session: null }, error: msg };
      }

      const pending = await consumePendingPkce();
      if (!pending || pending.kind !== 'supabase' || !pending.verifier) {
        const msg = 'Kode verifikasi PKCE tidak ditemukan atau sudah kedaluwarsa. Silakan ulangi login.';
        recordAuthDiagError('exchangeCode', 'MISSING_PKCE_VERIFIER', msg);
        return { data: { session: null }, error: msg };
      }

      // If state was returned on callback, verify exact match against stored PKCE state (R26)
      if (returnedState && pending.state && returnedState !== pending.state) {
        const msg = 'Parameter state OAuth tidak cocok. Permintaan ditolak demi keamanan.';
        recordAuthDiagError('exchangeCode', 'STATE_MISMATCH', msg);
        return { data: { session: null }, error: msg };
      }

      try {
        const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=pkce`, {
          method: 'POST',
          headers: {
            apikey: cfg.anonKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            auth_code: authCode,
            code_verifier: pending.verifier,
          }),
        });
        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          const msg = errText.slice(0, 160) || `HTTP ${res.status}`;
          recordAuthDiagError('exchangeCode', `HTTP_${res.status}`, msg);
          return { data: { session: null }, error: msg };
        }
        const session = (await res.json()) as SupabaseAuthSession;
        if (!session?.access_token || !session?.user?.id) {
          const msg = 'Respons sesi Supabase tidak lengkap.';
          recordAuthDiagError('exchangeCode', 'INCOMPLETE_SESSION', msg);
          return { data: { session: null }, error: msg };
        }
        if (!session.expires_at) {
          session.expires_at = Math.floor(Date.now() / 1000) + (session.expires_in || 3600);
        }
        await persistSessionTokens(session, pending.provider);
        clearAuthDiagError();
        notifyAuthState('SIGNED_IN', session);
        const meta = extractProfileMetaFromSession(session);
        void upsertOwnProfile(meta.id, {
          username: meta.username,
          display_name: meta.name,
          avatar_url: meta.avatarUrl,
        });
        return { data: { session }, error: null };
      } catch {
        const msg = 'Gagal menukar kode autentikasi Supabase. Periksa koneksi internet Anda.';
        recordAuthDiagError('exchangeCode', 'NETWORK_ERROR', msg);
        return { data: { session: null }, error: msg };
      }
    },

    async setSessionFromHash(
      hashParams: URLSearchParams,
      env?: Record<string, string | undefined>
    ): Promise<{ data: { session: SupabaseAuthSession | null }; error: string | null }> {
      const cfg = getSupabaseConfig(env);
      const accessToken = hashParams.get('access_token');
      if (!cfg || !accessToken) {
        const msg = 'Token sesi tidak tersedia.';
        recordAuthDiagError('setSessionFromHash', 'NO_TOKEN', msg);
        return { data: { session: null }, error: msg };
      }
      const refreshToken = hashParams.get('refresh_token') || undefined;
      const providerToken = hashParams.get('provider_token') || null;
      const providerRefreshToken = hashParams.get('provider_refresh_token') || null;
      const expiresIn = Number(hashParams.get('expires_in') || 3600);
      const pending = await consumePendingPkce();

      try {
        const res = await fetch(`${cfg.url}/auth/v1/user`, {
          headers: {
            apikey: cfg.anonKey,
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/json',
          },
        });
        if (!res.ok) {
          recordAuthDiagError('setSessionFromHash', `HTTP_${res.status}`, `Verifikasi gagal (HTTP ${res.status}).`);
          return { data: { session: null }, error: `HTTP ${res.status}` };
        }
        const user = (await res.json()) as SupabaseAuthSession['user'];
        if (!user?.id) {
          return { data: { session: null }, error: 'Profil pengguna tidak ditemukan.' };
        }
        const session: SupabaseAuthSession = {
          access_token: accessToken,
          refresh_token: refreshToken,
          expires_in: expiresIn,
          expires_at: Math.floor(Date.now() / 1000) + expiresIn,
          provider_token: providerToken,
          provider_refresh_token: providerRefreshToken,
          user,
        };
        await persistSessionTokens(session, pending?.provider);
        clearAuthDiagError();
        notifyAuthState('SIGNED_IN', session);
        const meta = extractProfileMetaFromSession(session);
        void upsertOwnProfile(meta.id, {
          username: meta.username,
          display_name: meta.name,
          avatar_url: meta.avatarUrl,
        });
        return { data: { session }, error: null };
      } catch {
        const msg = 'Gagal memverifikasi sesi Supabase.';
        recordAuthDiagError('setSessionFromHash', 'NETWORK_ERROR', msg);
        return { data: { session: null }, error: msg };
      }
    },

    /**
     * Native One-Tap Sign-In with Google ID Token (Android Credential Manager / iOS Google Sign-In SDK).
     * Exchanges the native OIDC `idToken` directly with Supabase GoTrue without opening Chrome Custom Tabs.
     */
    async signInWithIdToken(
      params: {
        provider: 'google' | 'apple';
        token: string;
        nonce?: string;
        access_token?: string;
      },
      env?: Record<string, string | undefined>
    ): Promise<{ data: { session: SupabaseAuthSession | null }; error: string | null }> {
      const cfg = getSupabaseConfig(env);
      if (!cfg) {
        const msg = 'Supabase belum dikonfigurasi pada build ini.';
        recordAuthDiagError('signInWithIdToken', 'NO_CONFIG', msg);
        return { data: { session: null }, error: msg };
      }
      const cleanToken = params.token?.trim();
      if (!cleanToken) {
        const msg = 'ID token Google tidak valid.';
        recordAuthDiagError('signInWithIdToken', 'MISSING_ID_TOKEN', msg);
        return { data: { session: null }, error: msg };
      }

      try {
        const body: Record<string, string> = {
          provider: params.provider,
          id_token: cleanToken,
        };
        if (params.nonce) body.nonce = params.nonce;
        if (params.access_token) body.access_token = params.access_token;

        const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=id_token`, {
          method: 'POST',
          headers: {
            apikey: cfg.anonKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          const msg = errText.slice(0, 160) || `Gagal masuk dengan ID token (HTTP ${res.status}).`;
          recordAuthDiagError('signInWithIdToken', `HTTP_${res.status}`, msg);
          return { data: { session: null }, error: msg };
        }
        const session = (await res.json()) as SupabaseAuthSession;
        if (!session?.access_token || !session?.user?.id) {
          const msg = 'Respons sesi Supabase tidak lengkap.';
          recordAuthDiagError('signInWithIdToken', 'INCOMPLETE_SESSION', msg);
          return { data: { session: null }, error: msg };
        }
        if (!session.expires_at) {
          session.expires_at = Math.floor(Date.now() / 1000) + (session.expires_in || 3600);
        }
        await persistSessionTokens(session, params.provider === 'google' ? 'google' : undefined);
        clearAuthDiagError();
        notifyAuthState('SIGNED_IN', session);
        const meta = extractProfileMetaFromSession(session);
        void upsertOwnProfile(meta.id, {
          username: meta.username,
          display_name: meta.name,
          avatar_url: meta.avatarUrl,
        });
        return { data: { session }, error: null };
      } catch {
        const msg = 'Koneksi gagal saat verifikasi ID token Google.';
        recordAuthDiagError('signInWithIdToken', 'NETWORK_ERROR', msg);
        return { data: { session: null }, error: msg };
      }
    },

    /**
     * Links an external OAuth identity to an existing Supabase user/guest session (GoTrue Identity Linking).
     */
    async linkIdentity(
      params: {
        provider: 'google' | 'discord' | 'spotify';
        options?: {
          redirectTo?: string;
          scopes?: string;
          queryParams?: Record<string, string>;
          skipBrowserRedirect?: boolean;
        };
      },
      env?: Record<string, string | undefined>
    ): Promise<{ data: { url: string; provider: string } | null; error: string | null }> {
      const cfg = getSupabaseConfig(env);
      if (!cfg) {
        return { data: null, error: 'Supabase belum dikonfigurasi pada build ini.' };
      }
      const accessToken = await getValidAccessToken(env);
      if (!accessToken) {
        return { data: null, error: 'Tidak ada sesi aktif untuk ditautkan.' };
      }
      const isNative = Capacitor.isNativePlatform();
      const redirectTo =
        params.options?.redirectTo ||
        (isNative ? 'com.klyx.music://auth/callback' : 'https://klyxmusic.vercel.app/auth/callback');

      const pkce = await createSupabasePkce();
      await savePendingPkce({
        verifier: pkce.verifier,
        state: pkce.state,
        provider: params.provider,
        redirectTo,
        createdAt: Date.now(),
        kind: 'supabase',
      });

      const query = new URLSearchParams({
        provider: params.provider,
        redirect_to: redirectTo,
        code_challenge: pkce.challenge,
        code_challenge_method: 's256',
        state: pkce.state,
        skip_http_redirect: 'true',
      });
      if (params.options?.scopes) query.set('scopes', params.options.scopes);
      if (params.options?.queryParams) {
        for (const [k, v] of Object.entries(params.options.queryParams)) {
          if (v) query.set(k, v);
        }
      }

      try {
        const res = await fetch(`${cfg.url}/auth/v1/user/identities/authorize?${query.toString()}`, {
          method: 'GET',
          headers: {
            apikey: cfg.anonKey,
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/json',
          },
        });
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          const msg = text.slice(0, 160) || `Gagal menautkan akun (HTTP ${res.status}).`;
          recordAuthDiagError('linkIdentity', `HTTP_${res.status}`, msg);
          return { data: null, error: msg };
        }
        const json = (await res.json().catch(() => null)) as { url?: string } | null;
        const url = json?.url;
        if (!url) {
          return { data: null, error: 'URL penautan identitas tidak dikembalikan server.' };
        }
        if (!params.options?.skipBrowserRedirect && typeof window !== 'undefined') {
          if (isNative) {
            await Browser.open({ url, presentationStyle: 'popover' });
          } else {
            window.location.assign(url);
          }
        }
        return { data: { url, provider: params.provider }, error: null };
      } catch {
        const msg = 'Koneksi gagal saat menautkan akun.';
        recordAuthDiagError('linkIdentity', 'NETWORK_ERROR', msg);
        return { data: null, error: msg };
      }
    },

    /**
     * Email & Password sign-in via Supabase GoTrue password grant.
     */
    async signInWithPassword(
      email: string,
      password: string,
      env?: Record<string, string | undefined>
    ): Promise<{ data: { session: SupabaseAuthSession | null }; error: string | null }> {
      const cfg = getSupabaseConfig(env);
      if (!cfg) {
        const msg = 'Supabase belum dikonfigurasi.';
        recordAuthDiagError('signInWithPassword', 'NO_CONFIG', msg);
        return { data: { session: null }, error: msg };
      }
      const cleanEmail = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return { data: { session: null }, error: 'Masukkan alamat email yang valid.' };
      }
      if (!password || password.length < 6) {
        return { data: { session: null }, error: 'Kata sandi minimal 6 karakter.' };
      }
      try {
        const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=password`, {
          method: 'POST',
          headers: {
            apikey: cfg.anonKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ email: cleanEmail, password }),
        });
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          const msg =
            res.status === 400 || res.status === 401
              ? 'Email atau kata sandi salah.'
              : text.slice(0, 140) || `Gagal masuk dengan email (HTTP ${res.status}).`;
          recordAuthDiagError('signInWithPassword', `HTTP_${res.status}`, msg);
          return { data: { session: null }, error: msg };
        }
        const session = (await res.json()) as SupabaseAuthSession;
        if (!session?.access_token || !session?.user?.id) {
          return { data: { session: null }, error: 'Respons login tidak lengkap.' };
        }
        if (!session.expires_at) {
          session.expires_at = Math.floor(Date.now() / 1000) + (session.expires_in || 3600);
        }
        await persistSessionTokens(session);
        clearAuthDiagError();
        notifyAuthState('SIGNED_IN', session);
        const meta = extractProfileMetaFromSession(session);
        void upsertOwnProfile(meta.id, {
          username: meta.username,
          display_name: meta.name,
          avatar_url: meta.avatarUrl,
        });
        return { data: { session }, error: null };
      } catch {
        const msg = 'Koneksi gagal saat masuk dengan email.';
        recordAuthDiagError('signInWithPassword', 'NETWORK_ERROR', msg);
        return { data: { session: null }, error: msg };
      }
    },

    /**
     * Email 6-digit OTP login (R8 fallback for iPhone PWA & universal backup).
     */
    async signInWithOtp(
      email: string,
      env?: Record<string, string | undefined>
    ): Promise<{ ok: boolean; error: string | null }> {
      const cfg = getSupabaseConfig(env);
      if (!cfg) {
        const msg = 'Supabase belum dikonfigurasi.';
        recordAuthDiagError('signInWithOtp', 'NO_CONFIG', msg);
        return { ok: false, error: msg };
      }
      const cleanEmail = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return { ok: false, error: 'Masukkan alamat email yang valid.' };
      }
      try {
        const res = await fetch(`${cfg.url}/auth/v1/otp`, {
          method: 'POST',
          headers: {
            apikey: cfg.anonKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ email: cleanEmail, create_user: true }),
        });
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          const msg =
            res.status === 429
              ? 'Batas kirim kode email tercapai. Coba lagi beberapa menit lagi.'
              : text.slice(0, 140) || `Gagal mengirim kode OTP (HTTP ${res.status}).`;
          recordAuthDiagError('signInWithOtp', `HTTP_${res.status}`, msg);
          return { ok: false, error: msg };
        }
        clearAuthDiagError();
        return { ok: true, error: null };
      } catch {
        const msg = 'Koneksi gagal saat mengirim kode OTP ke email.';
        recordAuthDiagError('signInWithOtp', 'NETWORK_ERROR', msg);
        return { ok: false, error: msg };
      }
    },

    async verifyOtp(
      email: string,
      token: string,
      env?: Record<string, string | undefined>
    ): Promise<{ data: { session: SupabaseAuthSession | null }; error: string | null }> {
      const cfg = getSupabaseConfig(env);
      if (!cfg) {
        return { data: { session: null }, error: 'Supabase belum dikonfigurasi.' };
      }
      const cleanEmail = email.trim().toLowerCase();
      const cleanToken = token.replace(/\s+/g, '');
      if (!/^\d{6,8}$/.test(cleanToken)) {
        return { data: { session: null }, error: 'Kode verifikasi harus berupa 6 digit angka.' };
      }
      try {
        const res = await fetch(`${cfg.url}/auth/v1/verify`, {
          method: 'POST',
          headers: {
            apikey: cfg.anonKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            email: cleanEmail,
            token: cleanToken,
            type: 'email',
          }),
        });
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          const msg = text.slice(0, 140) || `Kode OTP tidak valid atau kedaluwarsa (HTTP ${res.status}).`;
          recordAuthDiagError('verifyOtp', `HTTP_${res.status}`, msg);
          return { data: { session: null }, error: msg };
        }
        const session = (await res.json()) as SupabaseAuthSession;
        if (!session?.access_token || !session?.user?.id) {
          return { data: { session: null }, error: 'Respons verifikasi OTP tidak lengkap.' };
        }
        if (!session.expires_at) {
          session.expires_at = Math.floor(Date.now() / 1000) + (session.expires_in || 3600);
        }
        await persistSessionTokens(session);
        clearAuthDiagError();
        notifyAuthState('SIGNED_IN', session);
        const meta = extractProfileMetaFromSession(session);
        void upsertOwnProfile(meta.id, {
          username: meta.username,
          display_name: meta.name,
          avatar_url: meta.avatarUrl,
        });
        return { data: { session }, error: null };
      } catch {
        const msg = 'Koneksi gagal saat memverifikasi kode OTP.';
        recordAuthDiagError('verifyOtp', 'NETWORK_ERROR', msg);
        return { data: { session: null }, error: msg };
      }
    },

    async refreshSession(env?: Record<string, string | undefined>) {
      return refreshSession(env);
    },

    async getSession(
      env?: Record<string, string | undefined>
    ): Promise<{
      data: { session: SupabaseAuthSession | null };
      offlineWithStoredSession?: boolean;
      error?: string | null;
    }> {
      ensureLifecycleRecoveryListeners();

      if (activeAuthSession?.access_token && activeAuthSession.user?.id) {
        const expMs = activeAuthSession.expires_at ? activeAuthSession.expires_at * 1000 : Infinity;
        if (expMs > Date.now() + REFRESH_MARGIN_MS) {
          return { data: { session: activeAuthSession } };
        }
      }

      const cfg = getSupabaseConfig(env);
      if (!cfg) return { data: { session: null } };

      const stored = await getOAuthToken('supabase');
      if (!stored) return { data: { session: null } };

      // If expired or expiring within 60s and we have a refresh_token, refresh via mutex first
      if (stored.expiresAtMs <= Date.now() + REFRESH_MARGIN_MS && stored.refreshToken) {
        const ref = await refreshSession(env);
        if (ref.session?.access_token && ref.session?.user?.id) {
          return { data: { session: ref.session } };
        }
        if (ref.fatal) {
          return { data: { session: null }, error: ref.error };
        }
        // Network offline while holding a valid refresh token -> report offline stored session
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          return { data: { session: activeAuthSession }, offlineWithStoredSession: true };
        }
      }

      const token = stored.accessToken;
      if (!token) return { data: { session: null } };

      try {
        const res = await fetch(`${cfg.url}/auth/v1/user`, {
          headers: {
            apikey: cfg.anonKey,
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
        });
        if (res.status === 401 && stored.refreshToken) {
          const ref = await refreshSession(env);
          if (ref.session?.access_token && ref.session?.user?.id) {
            return { data: { session: ref.session } };
          }
          return { data: { session: null }, error: ref.error };
        }
        if (!res.ok) {
          recordAuthDiagError('getSession', `HTTP_${res.status}`, `Gagal memulihkan sesi (HTTP ${res.status}).`);
          return { data: { session: null } };
        }
        const user = (await res.json()) as SupabaseAuthSession['user'];
        if (!user?.id) return { data: { session: null } };
        const session: SupabaseAuthSession = {
          access_token: token,
          refresh_token: stored.refreshToken,
          expires_at: Math.floor(stored.expiresAtMs / 1000),
          user,
        };
        activeAuthSession = session;
        scheduleProactiveRefresh(session);
        clearAuthDiagError();
        return { data: { session } };
      } catch {
        // Offline / transient network error with stored refresh token: do NOT wipe vault
        recordAuthDiagError('getSession', 'NETWORK_ERROR', 'Offline saat memulihkan sesi.');
        return {
          data: { session: activeAuthSession },
          offlineWithStoredSession: Boolean(stored.refreshToken),
        };
      }
    },

    onAuthStateChange(callback: AuthStateListener): {
      data: { subscription: { unsubscribe: () => void } };
    } {
      authListeners.add(callback);
      if (activeAuthSession) {
        try {
          callback('INITIAL_SESSION', activeAuthSession);
        } catch {
          // Ignore
        }
      }
      return {
        data: {
          subscription: {
            unsubscribe: () => {
              authListeners.delete(callback);
            },
          },
        },
      };
    },

    async signOut(env?: Record<string, string | undefined>): Promise<void> {
      const cfg = getSupabaseConfig(env);
      const token = activeAuthSession?.access_token || (await getOAuthToken('supabase'))?.accessToken || null;
      if (cfg && token) {
        try {
          await fetch(`${cfg.url}/auth/v1/logout`, {
            method: 'POST',
            headers: {
              apikey: cfg.anonKey,
              Authorization: `Bearer ${token}`,
            },
          });
        } catch {
          // Best-effort server logout
        }
      }
      if (refreshTimer) {
        clearTimeout(refreshTimer);
        refreshTimer = null;
      }
      await clearAllVaultTokens();
      await Promise.allSettled([
        deleteOAuthToken('supabase'),
        deleteOAuthToken('google'),
        deleteOAuthToken('spotify'),
        deleteRawVaultEntry('pkce_pending'),
      ]);
      clearAuthDiagError();
      notifyAuthState('SIGNED_OUT', null);
    },
  },
};

export async function supabaseFetch<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    prefer?: string;
    token?: string;
    env?: Record<string, string | undefined>;
  } = {}
): Promise<{ data: T | null; error: string | null; status?: number }> {
  const cfg = getSupabaseConfig(options.env);
  if (!cfg) return { data: null, error: 'Layanan sosial belum dikonfigurasi.' };

  let token = options.token || (await getValidAccessToken(options.env));
  if (!token) return { data: null, error: 'Silakan masuk terlebih dahulu.' };

  const execute = async (bearerToken: string) => {
    const headers: Record<string, string> = {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${bearerToken}`,
      Accept: 'application/json',
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (options.prefer) {
      headers.Prefer = options.prefer;
    }
    return fetch(`${cfg.url}${path}`, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  };

  try {
    let res = await execute(token);

    // R4/Tahap 2.2: On 401, attempt ONE refresh and ONE retry
    if (res.status === 401 && !options.token) {
      const ref = await refreshSession(options.env);
      if (ref.session?.access_token) {
        token = ref.session.access_token;
        res = await execute(token);
      }
      if (res.status === 401) {
        await clearAllVaultTokens();
        notifyAuthState('SIGNED_OUT', null, 'Sesi berakhir, silakan masuk lagi.');
        return { data: null, error: 'Sesi berakhir, silakan masuk lagi.', status: 401 };
      }
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return { data: null, error: errText.slice(0, 180) || `HTTP ${res.status}`, status: res.status };
    }
    if (res.status === 204) return { data: null, error: null, status: 204 };
    const text = await res.text();
    if (!text) return { data: null, error: null, status: res.status };
    return { data: JSON.parse(text) as T, error: null, status: res.status };
  } catch {
    return { data: null, error: 'Koneksi ke server sosial terputus.' };
  }
}

export async function getSupabaseSession(
  env?: Record<string, string | undefined>
): Promise<SupabaseSessionUser | null> {
  const { data } = await supabase.auth.getSession(env);
  const s = data.session;
  if (!s?.user?.id || !s.access_token) return null;
  return {
    id: s.user.id,
    email: s.user.email || '',
    accessToken: s.access_token,
    userMetadata: s.user.user_metadata,
  };
}

export async function upsertOwnProfile(
  userId: string,
  payload: {
    username: string;
    display_name: string;
    avatar_url?: string | null;
    current_track_json?: SocialProfile['current_track_json'];
  }
): Promise<{ data: SocialProfile | null; error: string | null }> {
  const cleanUser = payload.username
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .slice(0, 24);
  const safeUsername = cleanUser.length >= 3 ? cleanUser : `takt_${userId.slice(0, 6)}`;
  const res = await supabaseFetch<SocialProfile[]>('/rest/v1/profiles?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=representation',
    body: {
      id: userId,
      username: safeUsername,
      display_name: payload.display_name.slice(0, 40) || `Pendengar ${BRAND.name}`,
      avatar_url: payload.avatar_url || null,
      current_track_json: payload.current_track_json ?? null,
      updated_at: new Date().toISOString(),
    },
  });
  return { data: res.data?.[0] || null, error: res.error };
}

export async function updateListeningPresence(
  userId: string,
  track: Track | null
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  await supabaseFetch(`/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    body: {
      current_track_json: track
        ? {
            id: track.id,
            title: track.title,
            artist: track.artist,
            artworkUrl: track.artworkUrl,
            videoId: track.videoId,
          }
        : null,
      updated_at: new Date().toISOString(),
    },
  });
}

export async function searchProfiles(query: string): Promise<SocialProfile[]> {
  const clean = query.trim().replace(/^@/, '').replace(/[^a-zA-Z0-9_ ]/g, '').slice(0, 24);
  if (!clean) {
    const res = await supabaseFetch<SocialProfile[]>(
      '/rest/v1/profiles?select=*&order=updated_at.desc&limit=20'
    );
    return res.data || [];
  }
  const res = await supabaseFetch<SocialProfile[]>(
    `/rest/v1/profiles?select=*&or=(username.ilike.*${encodeURIComponent(clean)}*,display_name.ilike.*${encodeURIComponent(clean)}*)&limit=20`
  );
  return res.data || [];
}

export async function listFollows(
  userId: string
): Promise<{ followingIds: string[]; followerIds: string[]; mutualIds: string[] }> {
  const res = await supabaseFetch<Array<{ follower_id: string; following_id: string }>>(
    `/rest/v1/follows?select=follower_id,following_id&or=(follower_id.eq.${encodeURIComponent(userId)},following_id.eq.${encodeURIComponent(userId)})`
  );
  const rows = res.data || [];
  const following = new Set<string>();
  const followers = new Set<string>();
  for (const r of rows) {
    if (r.follower_id === userId) following.add(r.following_id);
    if (r.following_id === userId) followers.add(r.follower_id);
  }
  const mutualIds = [...following].filter((id) => followers.has(id));
  return {
    followingIds: [...following],
    followerIds: [...followers],
    mutualIds,
  };
}

export async function followUser(followerId: string, targetUserId: string): Promise<boolean> {
  const res = await supabaseFetch('/rest/v1/follows', {
    method: 'POST',
    prefer: 'resolution=ignore-duplicates',
    body: { follower_id: followerId, following_id: targetUserId },
  });
  return !res.error;
}

export async function unfollowUser(followerId: string, targetUserId: string): Promise<boolean> {
  const res = await supabaseFetch(
    `/rest/v1/follows?follower_id=eq.${encodeURIComponent(followerId)}&following_id=eq.${encodeURIComponent(targetUserId)}`,
    { method: 'DELETE' }
  );
  return !res.error;
}

export async function listActiveMusicNotes(): Promise<SupabaseMusicNoteRow[]> {
  const nowIso = new Date().toISOString();
  const res = await supabaseFetch<SupabaseMusicNoteRow[]>(
    `/rest/v1/music_notes?select=*,author:profiles(*)&expires_at=gt.${encodeURIComponent(nowIso)}&order=created_at.desc&limit=30`
  );
  return res.data || [];
}

export async function publishMusicNote(
  authorId: string,
  rawText: string,
  track?: Track | null
): Promise<{ ok: boolean; note?: SupabaseMusicNoteRow; error?: string }> {
  const checked = sanitizeDmText(rawText, 100);
  if (!checked.ok) return { ok: false, error: checked.reason };

  const res = await supabaseFetch<SupabaseMusicNoteRow[]>('/rest/v1/music_notes', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      author_id: authorId,
      note_text: checked.text,
      track_ref: track
        ? {
            id: track.id,
            title: track.title,
            artist: track.artist,
            artworkUrl: track.artworkUrl,
            videoId: track.videoId,
            duration: track.duration,
          }
        : null,
      expires_at: new Date(Date.now() + 24 * 3600_000).toISOString(),
    },
  });
  if (res.error) return { ok: false, error: res.error };
  return { ok: true, note: res.data?.[0] };
}

export async function getOrCreateDirectThread(
  selfId: string,
  peerId: string
): Promise<string | null> {
  const myMemberships = await supabaseFetch<Array<{ thread_id: string }>>(
    `/rest/v1/dm_members?select=thread_id&user_id=eq.${encodeURIComponent(selfId)}`
  );
  const threadIds = (myMemberships.data || []).map((m) => m.thread_id);
  if (threadIds.length > 0) {
    const peerCheck = await supabaseFetch<Array<{ thread_id: string }>>(
      `/rest/v1/dm_members?select=thread_id&user_id=eq.${encodeURIComponent(peerId)}&thread_id=in.(${threadIds.join(',')})`
    );
    if (peerCheck.data && peerCheck.data.length > 0) {
      return peerCheck.data[0].thread_id;
    }
  }

  const created = await supabaseFetch<Array<{ id: string }>>('/rest/v1/dm_threads', {
    method: 'POST',
    prefer: 'return=representation',
    body: {},
  });
  const newThreadId = created.data?.[0]?.id;
  if (!newThreadId) return null;

  await supabaseFetch('/rest/v1/dm_members', {
    method: 'POST',
    body: [
      { thread_id: newThreadId, user_id: selfId },
      { thread_id: newThreadId, user_id: peerId },
    ],
  });
  return newThreadId;
}

export async function listThreadMessages(threadId: string): Promise<SupabaseDmMessageRow[]> {
  const res = await supabaseFetch<SupabaseDmMessageRow[]>(
    `/rest/v1/dm_messages?select=*&thread_id=eq.${encodeURIComponent(threadId)}&order=created_at.asc&limit=100`
  );
  return res.data || [];
}

export async function sendDirectMessage(params: {
  threadId: string;
  senderId: string;
  body: string;
  replyToId?: string | null;
  attachment?: DmAttachment | null;
}): Promise<{ ok: boolean; message?: SupabaseDmMessageRow; error?: string }> {
  const hasAttachment = Boolean(params.attachment);
  let cleanBody = '';
  if (params.body.trim().length > 0) {
    const checked = sanitizeDmText(params.body, 1000);
    if (!checked.ok) return { ok: false, error: checked.reason };
    cleanBody = checked.text;
  } else if (!hasAttachment) {
    return { ok: false, error: 'Pesan kosong.' };
  }

  const res = await supabaseFetch<SupabaseDmMessageRow[]>('/rest/v1/dm_messages', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      thread_id: params.threadId,
      sender_id: params.senderId,
      body: cleanBody || null,
      reply_to_id: params.replyToId || null,
      attachment: params.attachment || null,
    },
  });
  if (res.error) return { ok: false, error: res.error };
  return { ok: true, message: res.data?.[0] };
}

export async function updateMessageReaction(
  messageId: string,
  reactions: Record<string, string>
): Promise<boolean> {
  const res = await supabaseFetch(`/rest/v1/dm_messages?id=eq.${encodeURIComponent(messageId)}`, {
    method: 'PATCH',
    body: { reactions },
  });
  return !res.error;
}

export async function listUserStreaks(userId: string): Promise<SupabaseStreakRow[]> {
  const res = await supabaseFetch<SupabaseStreakRow[]>(
    `/rest/v1/streaks?select=*&or=(user_a.eq.${encodeURIComponent(userId)},user_b.eq.${encodeURIComponent(userId)})`
  );
  return res.data || [];
}

export async function touchMutualStreak(
  userId1: string,
  userId2: string,
  useFreeze = false
): Promise<SupabaseStreakRow | null> {
  const [user_a, user_b] = userId1 < userId2 ? [userId1, userId2] : [userId2, userId1];
  const existing = await supabaseFetch<SupabaseStreakRow[]>(
    `/rest/v1/streaks?select=*&user_a=eq.${encodeURIComponent(user_a)}&user_b=eq.${encodeURIComponent(user_b)}`
  );
  const current = existing.data?.[0];
  const nowIso = new Date().toISOString();
  const todayUtc = nowIso.slice(0, 10);

  let nextCount = 1;
  let longest = 1;
  let freezeRemaining = 1;

  if (current) {
    const lastDay = current.last_interaction_at.slice(0, 10);
    const diffDays = Math.round(
      (Date.parse(`${todayUtc}T00:00:00Z`) - Date.parse(`${lastDay}T00:00:00Z`)) / 86_400_000
    );
    freezeRemaining = current.freeze_remaining;
    if (diffDays === 0) {
      nextCount = current.current_count;
    } else if (diffDays === 1) {
      nextCount = current.current_count + 1;
    } else if ((diffDays === 2 || useFreeze) && freezeRemaining > 0) {
      freezeRemaining -= 1;
      nextCount = Math.max(1, current.current_count + 1);
    } else {
      nextCount = 1;
    }
    longest = Math.max(current.longest_count, nextCount);
  }

  const tier = computeStreakTier(nextCount);
  const saved = await supabaseFetch<SupabaseStreakRow[]>(
    '/rest/v1/streaks?on_conflict=user_a,user_b',
    {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: {
        user_a,
        user_b,
        current_count: nextCount,
        longest_count: longest,
        last_interaction_at: nowIso,
        freeze_remaining: freezeRemaining,
        tier,
      },
    }
  );
  return saved.data?.[0] || null;
}

export async function createLingkarRoomDb(params: {
  roomCode: string;
  hostId: string;
  title: string;
  visibility: 'public' | 'mutual' | 'invite';
}): Promise<SupabaseLingkarRoomRow | null> {
  const res = await supabaseFetch<SupabaseLingkarRoomRow[]>('/rest/v1/lingkar_rooms', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      room_code: params.roomCode,
      host_id: params.hostId,
      title: params.title.slice(0, 60) || 'Lingkar Dengar Bareng',
      visibility: params.visibility,
      voice_enabled: true,
    },
  });
  return res.data?.[0] || null;
}

export async function listPublicLingkarRooms(): Promise<SupabaseLingkarRoomRow[]> {
  const res = await supabaseFetch<SupabaseLingkarRoomRow[]>(
    '/rest/v1/lingkar_rooms?select=*&order=updated_at.desc&limit=15'
  );
  return res.data || [];
}

// ============================================================================
// SUPABASE REALTIME PHOENIX WEBSOCKET CHANNEL (Broadcast + Presence + Token Refresh)
// ============================================================================

export interface RealtimeChannelHandle {
  sendBroadcast: (event: string, payload: Record<string, unknown>) => void;
  trackPresence: (state: Record<string, unknown>) => void;
  close: () => void;
}

export function connectSupabaseRealtimeChannel(options: {
  topic: string;
  presenceKey: string;
  onBroadcast?: (event: string, payload: Record<string, unknown>) => void;
  onPresenceSync?: (members: Array<Record<string, unknown>>) => void;
  onStatusChange?: (status: 'connecting' | 'connected' | 'offline') => void;
  env?: Record<string, string | undefined>;
}): RealtimeChannelHandle {
  const cfg = getSupabaseConfig(options.env);
  if (!cfg || typeof WebSocket === 'undefined') {
    options.onStatusChange?.('offline');
    return {
      sendBroadcast: () => {},
      trackPresence: () => {},
      close: () => {},
    };
  }

  options.onStatusChange?.('connecting');
  const wsBase = cfg.url.replace(/^https:\/\//, 'wss://');
  const wsUrl = `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(cfg.anonKey)}&vsn=1.0.0`;
  const fullTopic = `realtime:${options.topic}`;

  let ws: WebSocket | null = null;
  let heartbeatTimer: number | null = null;
  let refCounter = 1;
  let closed = false;
  let lastPresenceState: Record<string, unknown> | null = null;
  let presenceMap: Record<string, Array<Record<string, unknown>>> = {};

  const emitPresenceList = () => {
    const list: Array<Record<string, unknown>> = [];
    for (const metas of Object.values(presenceMap)) {
      if (metas.length > 0) list.push(metas[0]);
    }
    options.onPresenceSync?.(list);
  };

  const sendFrame = (topic: string, event: string, payload: Record<string, unknown>) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ topic, event, payload, ref: String(refCounter++) }));
  };

  const openSocket = (accessToken: string | null) => {
    if (closed) return;
    if (heartbeatTimer !== null) {
      window.clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    try {
      ws?.close();
    } catch {
      // Ignore old socket close errors
    }

    try {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => {
        if (closed) {
          ws?.close();
          return;
        }
        sendFrame(fullTopic, 'phx_join', {
          config: {
            broadcast: { self: false, ack: false },
            presence: { key: options.presenceKey },
          },
          ...(accessToken ? { access_token: accessToken } : {}),
        });
        if (lastPresenceState) {
          sendFrame(fullTopic, 'presence', {
            type: 'presence',
            event: 'track',
            payload: lastPresenceState,
          });
        }
        options.onStatusChange?.('connected');
        heartbeatTimer = window.setInterval(() => {
          sendFrame('phoenix', 'heartbeat', {});
        }, 25_000);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            event?: string;
            payload?: Record<string, unknown>;
          };
          if (msg.event === 'broadcast' && msg.payload) {
            const bEvent = String(msg.payload.event || '');
            const bPayload = (msg.payload.payload as Record<string, unknown>) || {};
            if (bEvent) options.onBroadcast?.(bEvent, bPayload);
          } else if (msg.event === 'presence_state' && msg.payload) {
            const nextMap: Record<string, Array<Record<string, unknown>>> = {};
            for (const [k, val] of Object.entries(msg.payload)) {
              const metas = (val as { metas?: Array<Record<string, unknown>> })?.metas;
              if (Array.isArray(metas)) nextMap[k] = metas;
            }
            presenceMap = nextMap;
            emitPresenceList();
          } else if (msg.event === 'presence_diff' && msg.payload) {
            const joins =
              (msg.payload.joins as Record<string, { metas?: Array<Record<string, unknown>> }>) || {};
            const leaves = (msg.payload.leaves as Record<string, unknown>) || {};
            for (const k of Object.keys(leaves)) delete presenceMap[k];
            for (const [k, val] of Object.entries(joins)) {
              if (Array.isArray(val?.metas)) presenceMap[k] = val.metas;
            }
            emitPresenceList();
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (heartbeatTimer !== null) {
          window.clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (!closed) options.onStatusChange?.('offline');
      };

      ws.onerror = () => {
        options.onStatusChange?.('offline');
      };
    } catch {
      options.onStatusChange?.('offline');
    }
  };

  void getValidAccessToken().then((token) => {
    openSocket(token);
  });

  // Tahap 2.1: Push refreshed JWT to live Realtime channel or reconnect cleanly
  const authSub = supabase.auth.onAuthStateChange((event, session) => {
    if (closed) return;
    if (event === 'TOKEN_REFRESHED' && session?.access_token) {
      if (ws && ws.readyState === WebSocket.OPEN) {
        sendFrame(fullTopic, 'access_token', { access_token: session.access_token });
      } else {
        openSocket(session.access_token);
      }
    } else if (event === 'SIGNED_OUT') {
      try {
        ws?.close();
      } catch {
        // Ignore
      }
      options.onStatusChange?.('offline');
    }
  });

  return {
    sendBroadcast: (event, payload) => {
      sendFrame(fullTopic, 'broadcast', { type: 'broadcast', event, payload });
    },
    trackPresence: (state) => {
      lastPresenceState = state;
      sendFrame(fullTopic, 'presence', { type: 'presence', event: 'track', payload: state });
    },
    close: () => {
      closed = true;
      authSub.data.subscription.unsubscribe();
      if (heartbeatTimer !== null) {
        window.clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      try {
        ws?.close();
      } catch {
        // Ignore
      }
    },
  };
}
