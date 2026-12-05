import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bootstrapAuthState,
  getAuthStateSnapshot,
  notifyAuthProviderLinked,
  resetAuthStateForTests,
  setAuthTokenRefreshing,
  type AuthStateSnapshot,
} from '../auth/authState';
import {
  ALL_GATED_FEATURES,
  evaluateAllFeatureAccess,
  evaluateFeatureAccess,
  type GatedFeature,
} from '../auth/featureAccess';
import { clearAllVaultTokens, saveOAuthToken } from '../auth/tokenVault';

function makeAuthSnapshot(overrides: Partial<AuthStateSnapshot> = {}): AuthStateSnapshot {
  return {
    status: 'signedIn',
    session: null,
    userId: 'user-1',
    offlineWithStoredSession: false,
    reason: null,
    vaultWarning: null,
    providers: { google: true, spotify: false, email: false },
    supabaseConfigured: true,
    tokenRefreshing: false,
    standaloneSignedIn: false,
    ...overrides,
  };
}

function collectTsxFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsxFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.tsx')) {
      results.push(full);
    }
  }
  return results;
}

describe('Satu Pintu Satu Sesi — Auth Decision Matrix & Regression (I15–I22)', () => {
  beforeEach(async () => {
    resetAuthStateForTests();
    await clearAllVaultTokens();
    vi.restoreAllMocks();
  });

  afterEach(async () => {
    resetAuthStateForTests();
    await clearAllVaultTokens();
  });

  it('I17: while restoring, EVERY gated feature renders skeleton and NEVER shows AuthPrompt', () => {
    const restoringAuth = makeAuthSnapshot({ status: 'restoring', userId: null });
    for (const feature of ALL_GATED_FEATURES) {
      const decision = evaluateFeatureAccess({ feature, auth: restoringAuth });
      expect(decision.reason).toBe('RESTORING');
      expect(decision.showSkeleton).toBe(true);
      expect(decision.showAuthPrompt).toBe(false);
      expect(decision.allowed).toBe(false);
    }
  });

  it('I16 & I19: signed-in user NEVER gets showAuthPrompt=true across ANY feature or failure state', () => {
    const signedInScenarios: Array<{ name: string; auth: AuthStateSnapshot; isOnline: boolean; spotifyCfg: boolean; googleCfg: boolean }> = [
      {
        name: 'Google + Supabase online',
        auth: makeAuthSnapshot({ providers: { google: true, spotify: false, email: false } }),
        isOnline: true,
        spotifyCfg: true,
        googleCfg: true,
      },
      {
        name: 'Spotify + Supabase online',
        auth: makeAuthSnapshot({ providers: { google: false, spotify: true, email: false } }),
        isOnline: true,
        spotifyCfg: true,
        googleCfg: true,
      },
      {
        name: 'Email OTP + Supabase online',
        auth: makeAuthSnapshot({ providers: { google: false, spotify: false, email: true } }),
        isOnline: true,
        spotifyCfg: true,
        googleCfg: true,
      },
      {
        name: 'Signed in while offline with stored session',
        auth: makeAuthSnapshot({ offlineWithStoredSession: true }),
        isOnline: false,
        spotifyCfg: true,
        googleCfg: true,
      },
      {
        name: 'Signed in while token is refreshing',
        auth: makeAuthSnapshot({ tokenRefreshing: true }),
        isOnline: true,
        spotifyCfg: true,
        googleCfg: true,
      },
      {
        name: 'Signed in standalone without Supabase configured',
        auth: makeAuthSnapshot({
          supabaseConfigured: false,
          standaloneSignedIn: true,
          providers: { google: false, spotify: true, email: false },
        }),
        isOnline: true,
        spotifyCfg: true,
        googleCfg: false,
      },
      {
        name: 'Signed in with no optional providers configured',
        auth: makeAuthSnapshot({ providers: { google: false, spotify: false, email: true } }),
        isOnline: true,
        spotifyCfg: false,
        googleCfg: false,
      },
    ];

    for (const scenario of signedInScenarios) {
      for (const feature of ALL_GATED_FEATURES) {
        const decision = evaluateFeatureAccess({
          feature,
          auth: scenario.auth,
          isOnline: scenario.isOnline,
          spotifyConfigured: scenario.spotifyCfg,
          googleConfigured: scenario.googleCfg,
        });
        expect(decision.showAuthPrompt, `${scenario.name} / ${feature}`).toBe(false);
        expect(decision.reason, `${scenario.name} / ${feature}`).not.toBe('GUEST');
      }
    }
  });

  it('I18: Guest (signedOut) sees AuthPrompt when service is configured, and NOT_CONFIGURED when unconfigured', () => {
    const guestWithBackend = makeAuthSnapshot({
      status: 'signedOut',
      userId: null,
      providers: { google: false, spotify: false, email: false },
      supabaseConfigured: true,
    });
    for (const feature of ALL_GATED_FEATURES) {
      const decision = evaluateFeatureAccess({
        feature,
        auth: guestWithBackend,
        spotifyConfigured: true,
      });
      expect(decision.reason).toBe('GUEST');
      expect(decision.showAuthPrompt).toBe(true);
      expect(decision.showSkeleton).toBe(false);
    }

    const guestNoBackend = makeAuthSnapshot({
      status: 'signedOut',
      userId: null,
      supabaseConfigured: false,
    });
    const socialNoBackend = evaluateFeatureAccess({
      feature: 'social',
      auth: guestNoBackend,
    });
    expect(socialNoBackend.reason).toBe('NOT_CONFIGURED');
    expect(socialNoBackend.showAuthPrompt).toBe(false);
  });

  it('I20: Spotify login reuses token directly for spotifyImport; Google/Email gets 1-tap PROVIDER_LINK_NEEDED (not login)', () => {
    const spotifyUser = makeAuthSnapshot({
      providers: { google: false, spotify: true, email: false },
    });
    const spotifyDecision = evaluateFeatureAccess({
      feature: 'spotifyImport',
      auth: spotifyUser,
      isOnline: true,
      spotifyConfigured: true,
    });
    expect(spotifyDecision.allowed).toBe(true);
    expect(spotifyDecision.reason).toBe('OK');
    expect(spotifyDecision.showAuthPrompt).toBe(false);

    const googleUser = makeAuthSnapshot({
      providers: { google: true, spotify: false, email: false },
    });
    const googleSpotifyDecision = evaluateFeatureAccess({
      feature: 'spotifyImport',
      auth: googleUser,
      isOnline: true,
      spotifyConfigured: true,
    });
    expect(googleSpotifyDecision.allowed).toBe(false);
    expect(googleSpotifyDecision.reason).toBe('PROVIDER_LINK_NEEDED');
    expect(googleSpotifyDecision.linkProvider).toBe('spotify');
    expect(googleSpotifyDecision.showAuthPrompt).toBe(false);
  });

  it('I19: Signed in with tokenRefreshing returns TOKEN_REFRESHING (never GUEST/AuthPrompt)', () => {
    const auth = makeAuthSnapshot({ tokenRefreshing: true });
    const d = evaluateFeatureAccess({ feature: 'social', auth, isOnline: true });
    expect(d.reason).toBe('TOKEN_REFRESHING');
    expect(d.showAuthPrompt).toBe(false);
  });

  it('I16 & I21: Restart persistence — standalone Spotify vault token survives app restart as signedIn without re-prompting login', async () => {
    await saveOAuthToken('spotify', {
      accessToken: 'sp_test_access_token_xyz',
      refreshToken: 'sp_test_refresh_token_xyz',
      expiresAtMs: Date.now() + 3_600_000,
      scope: 'playlist-read-private playlist-read-collaborative',
    });

    // Simulate cold restart with Supabase unconfigured
    resetAuthStateForTests();
    const snap = await bootstrapAuthState({});
    expect(snap.status).toBe('signedIn');
    expect(snap.standaloneSignedIn).toBe(true);
    expect(snap.providers.spotify).toBe(true);

    // Spotify import immediately allowed without login; Social explains NOT_CONFIGURED without login
    const all = evaluateAllFeatureAccess(snap, {
      isOnline: true,
      spotifyConfigured: true,
      googleConfigured: false,
    });
    expect(all.spotifyImport.allowed).toBe(true);
    expect(all.spotifyImport.showAuthPrompt).toBe(false);
    expect(all.social.reason).toBe('NOT_CONFIGURED');
    expect(all.social.showAuthPrompt).toBe(false);
  });

  it('I15 & I20: notifyAuthProviderLinked updates existing signedIn session with Spotify immediately', async () => {
    await saveOAuthToken('google', {
      accessToken: 'goog_tok',
      expiresAtMs: Date.now() + 3_600_000,
    });
    resetAuthStateForTests();
    await bootstrapAuthState({});
    expect(getAuthStateSnapshot().status).toBe('signedIn');
    expect(getAuthStateSnapshot().providers.spotify).toBe(false);

    notifyAuthProviderLinked('spotify');
    expect(getAuthStateSnapshot().providers.spotify).toBe(true);

    setAuthTokenRefreshing(true);
    expect(getAuthStateSnapshot().tokenRefreshing).toBe(true);
    setAuthTokenRefreshing(false);
    expect(getAuthStateSnapshot().tokenRefreshing).toBe(false);
  });

  it('I22: evaluateAllFeatureAccess returns diagnostics for all 4 gated screens with zero secret/token leakage', () => {
    const auth = makeAuthSnapshot({
      providers: { google: true, spotify: true, email: false },
    });
    const matrix = evaluateAllFeatureAccess(auth, {
      isOnline: true,
      spotifyConfigured: true,
      googleConfigured: true,
    });
    const keys = Object.keys(matrix).sort();
    expect(keys).toEqual((['settingsAccount', 'social', 'spotifyImport', 'sync'] as GatedFeature[]).sort());
    const serialized = JSON.stringify(matrix);
    expect(serialized).not.toMatch(/access_token|refresh_token|Bearer\s+/i);
  });

  it('I18 & I21 (Static Guard): ONLY src/components/AuthPrompt.tsx may render "Masuk dengan" login buttons', () => {
    const componentsDir = path.resolve(process.cwd(), 'src/components');
    const files = collectTsxFiles(componentsDir);
    const offenders: string[] = [];

    for (const file of files) {
      const rel = path.relative(process.cwd(), file).replace(/\\/g, '/');
      if (rel === 'src/components/AuthPrompt.tsx') continue;
      const content = fs.readFileSync(file, 'utf8');
      if (/Masuk dengan\s+(Google|Spotify|Email)/i.test(content)) {
        offenders.push(rel);
      }
    }

    expect(offenders).toEqual([]);
  });
});
