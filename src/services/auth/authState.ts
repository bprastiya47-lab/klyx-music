import { useEffect, useState } from 'react';
import {
  extractProfileMetaFromSession,
  getSupabaseConfig,
  supabase,
  type SupabaseAuthSession,
} from '../social/supabaseClient';
import {
  getOAuthToken,
  getVaultDiagnostics,
  restoreAndRefreshSupabaseToken,
} from './tokenVault';

/**
 * KLYX Authoritative Auth State Machine (R3, R4, I15–I22).
 * Single source of truth for EVERY gated screen (Entry Gate, Social, Sync,
 * Spotify Import, Settings, Onboarding).
 *
 * Guarantees:
 * - Never flashes a login prompt while `status === 'restoring'`.
 * - Tracks connected providers (`google`, `spotify`, `email`) from both Supabase
 *   session metadata and `tokenVault` so Spotify import reuses an existing Spotify
 *   token without re-prompting login.
 * - Supports standalone Google/Spotify sessions when Supabase is not configured
 *   (`standaloneSignedIn: true`) so signed-in users never see login cards again
 *   while Social honestly reports `NOT_CONFIGURED`.
 */

export type AuthStatus = 'restoring' | 'signedIn' | 'signedOut';

export interface ActiveAuthProviders {
  google: boolean;
  discord?: boolean;
  spotify: boolean;
  email: boolean;
}

export interface AuthStateSnapshot {
  status: AuthStatus;
  session: SupabaseAuthSession | null;
  userId: string | null;
  offlineWithStoredSession: boolean;
  reason: string | null;
  vaultWarning: string | null;
  providers: ActiveAuthProviders;
  supabaseConfigured: boolean;
  tokenRefreshing: boolean;
  standaloneSignedIn: boolean;
}

type Listener = (snapshot: AuthStateSnapshot) => void;

export const RESTORE_TIMEOUT_MS = 2_500;
const listeners = new Set<Listener>();

function emptyProviders(): ActiveAuthProviders {
  return { google: false, discord: false, spotify: false, email: false };
}

let state: AuthStateSnapshot = {
  status: 'restoring',
  session: null,
  userId: null,
  offlineWithStoredSession: false,
  reason: null,
  vaultWarning: null,
  providers: emptyProviders(),
  supabaseConfigured: false,
  tokenRefreshing: false,
  standaloneSignedIn: false,
};

let bootstrapped = false;
let authSubUnsub: (() => void) | null = null;

function emit(next: AuthStateSnapshot): void {
  state = next;
  for (const fn of listeners) {
    try {
      fn(state);
    } catch {
      // Ignore individual subscriber errors
    }
  }
}

async function detectVaultProviders(
  session: SupabaseAuthSession | null,
  previous?: ActiveAuthProviders
): Promise<ActiveAuthProviders> {
  const [googleTok, discordTok, spotifyTok] = await Promise.all([
    getOAuthToken('google').catch(() => null),
    getOAuthToken('discord').catch(() => null),
    getOAuthToken('spotify').catch(() => null),
  ]);

  const providers: ActiveAuthProviders = {
    google: Boolean(previous?.google || googleTok?.accessToken),
    discord: Boolean(previous?.discord || discordTok?.accessToken),
    spotify: Boolean(previous?.spotify || spotifyTok?.accessToken),
    email: Boolean(previous?.email),
  };

  if (session) {
    const meta = extractProfileMetaFromSession(session);
    if (meta.provider === 'google') providers.google = true;
    else if (meta.provider === 'discord') providers.discord = true;
    else if (meta.provider === 'spotify') providers.spotify = true;
    else providers.email = true;

    const appProviders = session.user?.app_metadata?.providers;
    if (Array.isArray(appProviders)) {
      for (const p of appProviders) {
        if (p === 'google') providers.google = true;
        if (p === 'discord') providers.discord = true;
        if (p === 'spotify') providers.spotify = true;
        if (p === 'email') providers.email = true;
      }
    }
  }

  return providers;
}

export function getAuthStateSnapshot(): AuthStateSnapshot {
  return state;
}

export function subscribeAuthState(listener: Listener): () => void {
  listeners.add(listener);
  listener(state);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Updates authoritative authState after a standalone OAuth callback (when Supabase
 * is not configured) or after linking a secondary provider (e.g. Spotify from a
 * Google/Email session) so every screen immediately reflects the linked provider.
 */
export function notifyAuthProviderLinked(
  provider: 'google' | 'discord' | 'spotify',
  options?: { standalone?: boolean; userId?: string }
): void {
  const vaultDiag = getVaultDiagnostics();
  const nextProviders: ActiveAuthProviders = {
    ...state.providers,
    [provider]: true,
  };
  if (state.status === 'signedIn') {
    emit({
      ...state,
      providers: nextProviders,
      vaultWarning: vaultDiag.warning,
    });
    return;
  }
  if (options?.standalone) {
    emit({
      ...state,
      status: 'signedIn',
      userId: options.userId || `standalone-${provider}`,
      providers: nextProviders,
      standaloneSignedIn: true,
      offlineWithStoredSession: false,
      tokenRefreshing: false,
      reason: null,
      vaultWarning: vaultDiag.warning,
    });
  }
}

export function setAuthTokenRefreshing(refreshing: boolean): void {
  if (state.tokenRefreshing === refreshing) return;
  emit({ ...state, tokenRefreshing: refreshing });
}

export async function bootstrapAuthState(
  env?: Record<string, string | undefined>
): Promise<AuthStateSnapshot> {
  const cfg = getSupabaseConfig(env);
  const supabaseConfigured = Boolean(cfg);

  if (!authSubUnsub) {
    const sub = supabase.auth.onAuthStateChange((event, session, reason) => {
      const vaultDiag = getVaultDiagnostics();
      if (
        (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') &&
        session?.user?.id
      ) {
        const meta = extractProfileMetaFromSession(session);
        const optimisticProviders: ActiveAuthProviders = {
          google: state.providers.google || meta.provider === 'google',
          spotify: state.providers.spotify || meta.provider === 'spotify',
          email:
            state.providers.email ||
            session.user?.app_metadata?.provider === 'email' ||
            Boolean(session.user?.email && !meta.provider),
        };
        emit({
          status: 'signedIn',
          session,
          userId: session.user.id,
          offlineWithStoredSession: false,
          reason: null,
          vaultWarning: vaultDiag.warning,
          providers: optimisticProviders,
          supabaseConfigured: true,
          tokenRefreshing: false,
          standaloneSignedIn: false,
        });
        void detectVaultProviders(session, optimisticProviders).then((fullProviders) => {
          if (state.status === 'signedIn' && state.userId === session.user.id) {
            emit({ ...state, providers: fullProviders });
          }
        });
      } else if (event === 'SIGNED_OUT') {
        emit({
          status: 'signedOut',
          session: null,
          userId: null,
          offlineWithStoredSession: false,
          reason: reason || null,
          vaultWarning: vaultDiag.warning,
          providers: emptyProviders(),
          supabaseConfigured: Boolean(getSupabaseConfig(env)),
          tokenRefreshing: false,
          standaloneSignedIn: false,
        });
      }
    });
    authSubUnsub = () => sub.data.subscription.unsubscribe();
  }

  if (bootstrapped && state.status !== 'restoring') {
    return state;
  }
  bootstrapped = true;

  const vaultDiag = getVaultDiagnostics();

  if (!cfg) {
    const vaultProviders = await detectVaultProviders(null);
    if (vaultProviders.google || vaultProviders.spotify) {
      emit({
        status: 'signedIn',
        session: null,
        userId: vaultProviders.spotify ? 'standalone-spotify' : 'standalone-google',
        offlineWithStoredSession: false,
        reason: null,
        vaultWarning: getVaultDiagnostics().warning,
        providers: vaultProviders,
        supabaseConfigured: false,
        tokenRefreshing: false,
        standaloneSignedIn: true,
      });
      return state;
    }

    emit({
      status: 'signedOut',
      session: null,
      userId: null,
      offlineWithStoredSession: false,
      reason: null,
      vaultWarning: vaultDiag.warning,
      providers: emptyProviders(),
      supabaseConfigured: false,
      tokenRefreshing: false,
      standaloneSignedIn: false,
    });
    return state;
  }

  emit({
    status: 'restoring',
    session: state.session,
    userId: state.userId,
    offlineWithStoredSession: false,
    reason: null,
    vaultWarning: vaultDiag.warning,
    providers: state.providers,
    supabaseConfigured: true,
    tokenRefreshing: false,
    standaloneSignedIn: false,
  });

  const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;

  // Fast-path: read local encrypted token immediately before any network call
  const localStored = await getOAuthToken('supabase').catch(() => null);
  if (!localStored) {
    emit({
      status: 'signedOut',
      session: null,
      userId: null,
      offlineWithStoredSession: false,
      reason: null,
      vaultWarning: getVaultDiagnostics().warning,
      providers: emptyProviders(),
      supabaseConfigured: true,
      tokenRefreshing: false,
      standaloneSignedIn: false,
    });
    return state;
  }

  // Offline fast-path: skip network wait entirely and enter immediately with local stored session
  if (isOfflineNow) {
    const vaultProviders = await detectVaultProviders(state.session, state.providers);
    if (localStored.refreshToken) {
      emit({
        status: 'signedIn',
        session: state.session,
        userId: state.userId || 'offline-stored',
        offlineWithStoredSession: true,
        reason: 'Offline — sesi tersimpan. Data sosial memakai cache hingga kembali daring.',
        vaultWarning: getVaultDiagnostics().warning,
        providers: vaultProviders,
        supabaseConfigured: true,
        tokenRefreshing: false,
        standaloneSignedIn: false,
      });
    } else {
      emit({
        status: 'signedOut',
        session: null,
        userId: null,
        offlineWithStoredSession: false,
        reason: null,
        vaultWarning: getVaultDiagnostics().warning,
        providers: emptyProviders(),
        supabaseConfigured: true,
        tokenRefreshing: false,
        standaloneSignedIn: false,
      });
    }
    return state;
  }

  // Online fast-path: race vault proactive refresh + getSession against RESTORE_TIMEOUT_MS (2.5s)
  const restoreNetworkWork = (async () => {
    await restoreAndRefreshSupabaseToken(async () => {
      const refreshed = await supabase.auth.refreshSession(env);
      if (!refreshed.session?.access_token) return null;
      const s = refreshed.session;
      return {
        accessToken: s.access_token,
        refreshToken: s.refresh_token,
        expiresAtMs: s.expires_at ? s.expires_at * 1000 : Date.now() + (s.expires_in || 3600) * 1000,
      };
    });
    return supabase.auth.getSession(env);
  })();

  let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<'timeout'>((resolve) => {
    timeoutHandle = setTimeout(() => resolve('timeout'), RESTORE_TIMEOUT_MS);
  });

  const result = await Promise.race([restoreNetworkWork, timeoutPromise]);
  if (timeoutHandle !== null) clearTimeout(timeoutHandle);
  const updatedVaultDiag = getVaultDiagnostics();
  const stored = localStored;

  if (result === 'timeout') {
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const vaultProviders = await detectVaultProviders(state.session, state.providers);
    if (stored.refreshToken) {
      emit({
        status: 'signedIn',
        session: state.session,
        userId: state.userId || 'offline-stored',
        offlineWithStoredSession: isOffline,
        reason: isOffline
          ? 'Offline — sesi tersimpan akan disegarkan saat kembali daring.'
          : 'Pemulihan sesi berjalan di latar belakang.',
        vaultWarning: updatedVaultDiag.warning,
        providers: vaultProviders,
        supabaseConfigured: true,
        tokenRefreshing: !isOffline,
        standaloneSignedIn: false,
      });
      // Finish refreshing silently in background without blocking UI
      void restoreNetworkWork
        .then(async (bgRes) => {
          if (bgRes.data.session?.user?.id) {
            const bgProviders = await detectVaultProviders(bgRes.data.session, state.providers);
            emit({
              status: 'signedIn',
              session: bgRes.data.session,
              userId: bgRes.data.session.user.id,
              offlineWithStoredSession: false,
              reason: null,
              vaultWarning: getVaultDiagnostics().warning,
              providers: bgProviders,
              supabaseConfigured: true,
              tokenRefreshing: false,
              standaloneSignedIn: false,
            });
          } else {
            setAuthTokenRefreshing(false);
          }
        })
        .catch(() => {
          setAuthTokenRefreshing(false);
        });
    } else {
      emit({
        status: 'signedOut',
        session: null,
        userId: null,
        offlineWithStoredSession: false,
        reason: 'Pemulihan sesi melewati batas waktu.',
        vaultWarning: updatedVaultDiag.warning,
        providers: emptyProviders(),
        supabaseConfigured: true,
        tokenRefreshing: false,
        standaloneSignedIn: false,
      });
    }
    return state;
  }

  if (result.data.session?.user?.id) {
    const vaultProviders = await detectVaultProviders(result.data.session, state.providers);
    emit({
      status: 'signedIn',
      session: result.data.session,
      userId: result.data.session.user.id,
      offlineWithStoredSession: false,
      reason: null,
      vaultWarning: updatedVaultDiag.warning,
      providers: vaultProviders,
      supabaseConfigured: true,
      tokenRefreshing: false,
      standaloneSignedIn: false,
    });
    return state;
  }

  if (result.offlineWithStoredSession && stored.refreshToken) {
    const vaultProviders = await detectVaultProviders(null, state.providers);
    emit({
      status: 'signedIn',
      session: null,
      userId: 'offline-stored',
      offlineWithStoredSession: true,
      reason: 'Offline — sesi tersimpan. Data sosial memakai cache hingga kembali daring.',
      vaultWarning: updatedVaultDiag.warning,
      providers: vaultProviders,
      supabaseConfigured: true,
      tokenRefreshing: false,
      standaloneSignedIn: false,
    });
    return state;
  }

  emit({
    status: 'signedOut',
    session: null,
    userId: null,
    offlineWithStoredSession: false,
    reason: result.error || null,
    vaultWarning: updatedVaultDiag.warning,
    providers: emptyProviders(),
    supabaseConfigured,
    tokenRefreshing: false,
    standaloneSignedIn: false,
  });
  return state;
}

export function useAuthState(): AuthStateSnapshot {
  const [snap, setSnap] = useState<AuthStateSnapshot>(getAuthStateSnapshot);

  useEffect(() => {
    const unsub = subscribeAuthState(setSnap);
    void bootstrapAuthState();
    return unsub;
  }, []);

  return snap;
}

export function resetAuthStateForTests(): void {
  bootstrapped = false;
  if (authSubUnsub) {
    authSubUnsub();
    authSubUnsub = null;
  }
  state = {
    status: 'restoring',
    session: null,
    userId: null,
    offlineWithStoredSession: false,
    reason: null,
    vaultWarning: null,
    providers: emptyProviders(),
    supabaseConfigured: false,
    tokenRefreshing: false,
    standaloneSignedIn: false,
  };
}
