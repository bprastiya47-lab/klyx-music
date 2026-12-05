import { useEffect, useState } from 'react';
import {
  getSupabaseConfig,
  supabase,
  type SupabaseAuthSession,
} from '../social/supabaseClient';
import { getOAuthToken, getVaultDiagnostics } from './tokenVault';

/**
 * TAKT v5 Authoritative Auth State Machine (R3, R4, L-D).
 * - Prevents flashing the login screen while persistent vault session is restoring.
 * - 8-second restore timeout: if offline and a refresh token exists in vault,
 *   transitions cleanly to `signedIn` with `offlineWithStoredSession: true`.
 */

export type AuthStatus = 'restoring' | 'signedIn' | 'signedOut';

export interface AuthStateSnapshot {
  status: AuthStatus;
  session: SupabaseAuthSession | null;
  userId: string | null;
  offlineWithStoredSession: boolean;
  reason: string | null;
  vaultWarning: string | null;
}

type Listener = (snapshot: AuthStateSnapshot) => void;

const RESTORE_TIMEOUT_MS = 8_000;
const listeners = new Set<Listener>();

let state: AuthStateSnapshot = {
  status: 'restoring',
  session: null,
  userId: null,
  offlineWithStoredSession: false,
  reason: null,
  vaultWarning: null,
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

export async function bootstrapAuthState(
  env?: Record<string, string | undefined>
): Promise<AuthStateSnapshot> {
  if (!authSubUnsub) {
    const sub = supabase.auth.onAuthStateChange((event, session, reason) => {
      const vaultDiag = getVaultDiagnostics();
      if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') && session?.user?.id) {
        emit({
          status: 'signedIn',
          session,
          userId: session.user.id,
          offlineWithStoredSession: false,
          reason: null,
          vaultWarning: vaultDiag.warning,
        });
      } else if (event === 'SIGNED_OUT') {
        emit({
          status: 'signedOut',
          session: null,
          userId: null,
          offlineWithStoredSession: false,
          reason: reason || null,
          vaultWarning: vaultDiag.warning,
        });
      }
    });
    authSubUnsub = () => sub.data.subscription.unsubscribe();
  }

  if (bootstrapped && state.status !== 'restoring') {
    return state;
  }
  bootstrapped = true;

  const cfg = getSupabaseConfig(env);
  const vaultDiag = getVaultDiagnostics();

  if (!cfg) {
    emit({
      status: 'signedOut',
      session: null,
      userId: null,
      offlineWithStoredSession: false,
      reason: null,
      vaultWarning: vaultDiag.warning,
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
  });

  const stored = await getOAuthToken('supabase').catch(() => null);
  if (!stored) {
    emit({
      status: 'signedOut',
      session: null,
      userId: null,
      offlineWithStoredSession: false,
      reason: null,
      vaultWarning: getVaultDiagnostics().warning,
    });
    return state;
  }

  const timeoutPromise = new Promise<'timeout'>((resolve) => {
    setTimeout(() => resolve('timeout'), RESTORE_TIMEOUT_MS);
  });

  const result = await Promise.race([supabase.auth.getSession(env), timeoutPromise]);
  const updatedVaultDiag = getVaultDiagnostics();

  if (result === 'timeout') {
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline && stored.refreshToken) {
      emit({
        status: 'signedIn',
        session: state.session,
        userId: state.userId || 'offline-stored',
        offlineWithStoredSession: true,
        reason: 'Offline — sesi tersimpan akan disegarkan saat kembali daring.',
        vaultWarning: updatedVaultDiag.warning,
      });
    } else if (stored.refreshToken) {
      emit({
        status: 'signedIn',
        session: state.session,
        userId: state.userId || 'offline-stored',
        offlineWithStoredSession: true,
        reason: 'Pemulihan sesi lambat — memakai sesi tersimpan sementara.',
        vaultWarning: updatedVaultDiag.warning,
      });
    } else {
      emit({
        status: 'signedOut',
        session: null,
        userId: null,
        offlineWithStoredSession: false,
        reason: 'Pemulihan sesi melewati batas waktu.',
        vaultWarning: updatedVaultDiag.warning,
      });
    }
    return state;
  }

  if (result.data.session?.user?.id) {
    emit({
      status: 'signedIn',
      session: result.data.session,
      userId: result.data.session.user.id,
      offlineWithStoredSession: false,
      reason: null,
      vaultWarning: updatedVaultDiag.warning,
    });
    return state;
  }

  if (result.offlineWithStoredSession && stored.refreshToken) {
    emit({
      status: 'signedIn',
      session: null,
      userId: 'offline-stored',
      offlineWithStoredSession: true,
      reason: 'Offline — sesi tersimpan. Data sosial memakai cache hingga kembali daring.',
      vaultWarning: updatedVaultDiag.warning,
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
  };
}
