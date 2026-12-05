import { useAuthState, type AuthStateSnapshot } from './authState';
import type { EntryChoice } from './entryGate';
import { getAuthProviderStatus } from './oauthManager';
import { BRAND } from '../../brand/brand';

/**
 * Single Feature-Access Decision Engine (I15–I22).
 *
 * Guarantees:
 * - Every gated screen (`social`, `sync`, `spotifyImport`, `settingsAccount`) derives
 *   access from the exact same `AuthStateSnapshot`.
 * - `showAuthPrompt` is TRUE **ONLY** when `reason === 'GUEST'` (user is signedOut/guest).
 * - A signed-in user NEVER gets `showAuthPrompt === true` — if a feature is unavailable
 *   while signed in, `reason` explains why (`NOT_CONFIGURED`, `OFFLINE`,
 *   `TOKEN_REFRESHING`, or `PROVIDER_LINK_NEEDED`) without asking to log in again.
 */

export type GatedFeature = 'social' | 'sync' | 'spotifyImport' | 'settingsAccount';

export type FeatureAccessReason =
  | 'OK'
  | 'GUEST'
  | 'RESTORING'
  | 'NOT_CONFIGURED'
  | 'OFFLINE'
  | 'TOKEN_REFRESHING'
  | 'PROVIDER_LINK_NEEDED';

export interface FeatureAccessDecision {
  feature: GatedFeature;
  allowed: boolean;
  reason: FeatureAccessReason;
  showAuthPrompt: boolean;
  showSkeleton: boolean;
  linkProvider?: 'spotify' | 'google';
  explanation: string;
}

export interface EvaluateFeatureAccessInput {
  feature: GatedFeature;
  auth: AuthStateSnapshot;
  entryChoice?: EntryChoice;
  isOnline?: boolean;
  spotifyConfigured?: boolean;
  googleConfigured?: boolean;
}

export const ALL_GATED_FEATURES: readonly GatedFeature[] = [
  'social',
  'sync',
  'spotifyImport',
  'settingsAccount',
];

export function evaluateFeatureAccess(input: EvaluateFeatureAccessInput): FeatureAccessDecision {
  const { feature, auth } = input;
  const isOnline =
    typeof input.isOnline === 'boolean'
      ? input.isOnline
      : typeof navigator !== 'undefined'
        ? navigator.onLine !== false
        : true;

  // 1. Always show skeleton while restoring (never flash login prompt — I17)
  if (auth.status === 'restoring') {
    return {
      feature,
      allowed: false,
      reason: 'RESTORING',
      showAuthPrompt: false,
      showSkeleton: true,
      explanation: 'Memulihkan sesi masuk tersimpan...',
    };
  }

  // 2. Signed out / Guest mode — ONLY place where showAuthPrompt can be true (I18)
  if (auth.status === 'signedOut') {
    if (feature === 'social' && !auth.supabaseConfigured) {
      return {
        feature,
        allowed: false,
        reason: 'NOT_CONFIGURED',
        showAuthPrompt: false,
        showSkeleton: false,
        explanation: `Layanan ${BRAND.features.social} belum dikonfigurasi pada build ini.`,
      };
    }
    if (feature === 'spotifyImport' && input.spotifyConfigured === false) {
      return {
        feature,
        allowed: false,
        reason: 'NOT_CONFIGURED',
        showAuthPrompt: false,
        showSkeleton: false,
        explanation:
          'Mode pribadi Spotify belum dikonfigurasi pada build ini. Gunakan impor Berkas (CSV/JSON) atau Tempel Teks.',
      };
    }

    const guestMessageByFeature: Record<GatedFeature, string> = {
      social: `Kamu sedang di Mode Tamu. Masuk untuk memakai ${BRAND.features.social}, DM, dan Lingkar online.`,
      sync: 'Kamu sedang di Mode Tamu. Masuk untuk menyinkronkan playlist lintas perangkat.',
      spotifyImport:
        'Mode pribadi Spotify memerlukan akun Spotify terdaftar (maks. 5 pengguna di Development Mode). Untuk kebanyakan pengguna, pakai impor Berkas atau Tempel Teks.',
      settingsAccount: `Kamu sedang memakai ${BRAND.name} tanpa akun (Mode Tamu). Semua fitur pemutar lokal berjalan penuh.`,
    };

    return {
      feature,
      allowed: false,
      reason: 'GUEST',
      showAuthPrompt: true,
      showSkeleton: false,
      explanation: guestMessageByFeature[feature],
    };
  }

  // 3. Signed in — NEVER set showAuthPrompt: true! (I16, I19)
  if (auth.tokenRefreshing) {
    return {
      feature,
      allowed: false,
      reason: 'TOKEN_REFRESHING',
      showAuthPrompt: false,
      showSkeleton: false,
      explanation: 'Sesi Anda sedang disegarkan. Tunggu sebentar atau tekan Segarkan Sesi.',
    };
  }

  if (feature === 'settingsAccount') {
    return {
      feature,
      allowed: true,
      reason: 'OK',
      showAuthPrompt: false,
      showSkeleton: false,
      explanation: 'Akun aktif.',
    };
  }

  if (feature === 'social') {
    if (!auth.supabaseConfigured || auth.standaloneSignedIn) {
      return {
        feature,
        allowed: false,
        reason: 'NOT_CONFIGURED',
        showAuthPrompt: false,
        showSkeleton: false,
        explanation: `Kamu sudah masuk, namun server ${BRAND.features.social} (Supabase) belum dikonfigurasi pada build ini.`,
      };
    }
    if (auth.offlineWithStoredSession || !isOnline) {
      return {
        feature,
        allowed: true,
        reason: 'OFFLINE',
        showAuthPrompt: false,
        showSkeleton: false,
        explanation:
          'Sedang offline — sesi tetap aktif dan data sosial menampilkan cache lokal hingga koneksi kembali.',
      };
    }
    return {
      feature,
      allowed: true,
      reason: 'OK',
      showAuthPrompt: false,
      showSkeleton: false,
      explanation: `${BRAND.features.social} aktif dengan sesi tersimpan.`,
    };
  }

  if (feature === 'spotifyImport') {
    if (!isOnline) {
      return {
        feature,
        allowed: false,
        reason: 'OFFLINE',
        showAuthPrompt: false,
        showSkeleton: false,
        explanation:
          'Koneksi internet diperlukan untuk membaca playlist pribadi Spotify. Impor Berkas/Tempel tetap berjalan offline.',
      };
    }
    if (auth.providers.spotify) {
      return {
        feature,
        allowed: true,
        reason: 'OK',
        showAuthPrompt: false,
        showSkeleton: false,
        explanation: 'Terhubung dengan Spotify — memakai token sesi aktif tanpa masuk ulang.',
      };
    }
    if (input.spotifyConfigured === false) {
      return {
        feature,
        allowed: false,
        reason: 'NOT_CONFIGURED',
        showAuthPrompt: false,
        showSkeleton: false,
        explanation:
          'Integrasi Spotify belum dikonfigurasi pada build ini. Gunakan impor Berkas (CSV/JSON) atau Tempel Teks.',
      };
    }
    return {
      feature,
      allowed: false,
      reason: 'PROVIDER_LINK_NEEDED',
      showAuthPrompt: false,
      showSkeleton: false,
      linkProvider: 'spotify',
      explanation:
        'Akunmu sudah masuk. Tautkan akun Spotify satu ketukan hanya untuk membaca playlist privat milikmu (bukan masuk ulang). Impor Berkas & Tempel Teks tidak membutuhkan ini.',
    };
  }

  // feature === 'sync'
  if (!isOnline) {
    return {
      feature,
      allowed: false,
      reason: 'OFFLINE',
      showAuthPrompt: false,
      showSkeleton: false,
      explanation: 'Sedang offline — sinkronisasi Google Drive akan berjalan setelah koneksi kembali.',
    };
  }
  if (auth.providers.google) {
    return {
      feature,
      allowed: true,
      reason: 'OK',
      showAuthPrompt: false,
      showSkeleton: false,
      explanation: 'Sinkronisasi Google Drive siap digunakan.',
    };
  }
  if (input.googleConfigured === false) {
    return {
      feature,
      allowed: false,
      reason: 'NOT_CONFIGURED',
      showAuthPrompt: false,
      showSkeleton: false,
      explanation: 'Integrasi Google Drive belum dikonfigurasi pada build ini.',
    };
  }
  return {
    feature,
    allowed: false,
    reason: 'PROVIDER_LINK_NEEDED',
    showAuthPrompt: false,
    showSkeleton: false,
    linkProvider: 'google',
    explanation:
      'Akunmu sudah masuk. Tautkan Google satu ketukan untuk mengaktifkan Auto-Sync Google Drive (bukan masuk ulang).',
  };
}

export function evaluateAllFeatureAccess(
  auth: AuthStateSnapshot,
  opts?: { isOnline?: boolean; spotifyConfigured?: boolean; googleConfigured?: boolean }
): Record<GatedFeature, FeatureAccessDecision> {
  const providerStatus = getAuthProviderStatus();
  const spotifyConfigured = opts?.spotifyConfigured ?? providerStatus.spotifyConfigured;
  const googleConfigured = opts?.googleConfigured ?? providerStatus.googleConfigured;

  return {
    social: evaluateFeatureAccess({
      feature: 'social',
      auth,
      isOnline: opts?.isOnline,
      spotifyConfigured,
      googleConfigured,
    }),
    sync: evaluateFeatureAccess({
      feature: 'sync',
      auth,
      isOnline: opts?.isOnline,
      spotifyConfigured,
      googleConfigured,
    }),
    spotifyImport: evaluateFeatureAccess({
      feature: 'spotifyImport',
      auth,
      isOnline: opts?.isOnline,
      spotifyConfigured,
      googleConfigured,
    }),
    settingsAccount: evaluateFeatureAccess({
      feature: 'settingsAccount',
      auth,
      isOnline: opts?.isOnline,
      spotifyConfigured,
      googleConfigured,
    }),
  };
}

export function useFeatureAccess(feature: GatedFeature): FeatureAccessDecision {
  const auth = useAuthState();
  const providerStatus = getAuthProviderStatus();
  return evaluateFeatureAccess({
    feature,
    auth,
    spotifyConfigured: providerStatus.spotifyConfigured,
    googleConfigured: providerStatus.googleConfigured,
  });
}
