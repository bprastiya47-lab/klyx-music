import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import {
  buildAuthorizeUrl,
  getAuthDiagnostics,
  getSupabaseConfig,
  getValidAccessToken,
  isAuthorizedSupabaseUrl,
  normalizeSupabaseUrl,
  refreshSession,
  resetSupabaseMemoryStateForTests,
  savePendingPkce,
  supabase,
  supabaseFetch,
} from '../social/supabaseClient';
import {
  clearAllVaultTokens,
  clearMemoryVault,
  getOAuthToken,
  saveOAuthToken,
} from '../auth/tokenVault';
import {
  bootstrapAuthState,
  getAuthStateSnapshot,
  resetAuthStateForTests,
} from '../auth/authState';
import {
  getOAuthRedirectUri,
  getSpotifyOAuthRedirectUri,
  handleOAuthCallback,
  isVercelPreviewOrigin,
  signOutUser,
} from '../auth/oauthManager';

const TEST_ENV = {
  VITE_SUPABASE_URL: 'https://projref.supabase.co/rest/v1/',
  VITE_SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.sig',
};

describe('TAKT v5 Tahap 1 & 2: Cross-Platform Auth, Persistent Vault, Refresh Mutex & Social Session', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    resetSupabaseMemoryStateForTests();
    resetAuthStateForTests();
    await clearAllVaultTokens();
    clearMemoryVault();
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    resetSupabaseMemoryStateForTests();
    resetAuthStateForTests();
    await clearAllVaultTokens();
  });

  it('auth: authorize URL contains apikey and normalized base', () => {
    expect(normalizeSupabaseUrl('https://x.supabase.co/rest/v1/')).toBe('https://x.supabase.co');
    expect(normalizeSupabaseUrl('https://x.supabase.co/auth/v1?foo=1#bar')).toBe('https://x.supabase.co');
    expect(normalizeSupabaseUrl('http://x.supabase.co')).toBeNull();
    expect(normalizeSupabaseUrl('https://127.0.0.1/rest/v1')).toBeNull();

    const cfg = getSupabaseConfig(TEST_ENV)!;
    expect(cfg.url).toBe('https://projref.supabase.co');
    expect(cfg.rawUrlWasNormalized).toBe(true);

    const url = buildAuthorizeUrl(cfg, {
      provider: 'google',
      redirectTo: 'takt://auth',
      codeChallenge: 'challenge-abc',
      state: 'state-123',
    });

    const parsed = new URL(url);
    expect(parsed.origin).toBe('https://projref.supabase.co');
    expect(parsed.pathname).toBe('/auth/v1/authorize');
    expect(parsed.searchParams.get('apikey')).toBe(TEST_ENV.VITE_SUPABASE_ANON_KEY);
    expect(parsed.searchParams.get('provider')).toBe('google');
    expect(parsed.searchParams.get('redirect_to')).toBe('takt://auth');
    expect(parsed.searchParams.get('state')).toBe('state-123');

    // Host restriction security check (R26)
    expect(isAuthorizedSupabaseUrl(url, TEST_ENV)).toBe(true);
    expect(isAuthorizedSupabaseUrl('https://evil.example/auth/v1/authorize?apikey=1', TEST_ENV)).toBe(false);
    expect(() =>
      buildAuthorizeUrl(
        { url: 'http://evil.example', anonKey: 'abc' },
        { provider: 'google', redirectTo: 'takt://auth', codeChallenge: 'c' }
      )
    ).toThrow();
  });

  it('R5: WebCrypto AES-GCM + IndexedDB vault persists tokens across memory clears (simulated app restart)', async () => {
    const backend = await saveOAuthToken('supabase', {
      accessToken: 'sb.jwt.persisted-token',
      refreshToken: 'sb.refresh.persisted-123',
      expiresAtMs: Date.now() + 3600_000,
    });
    expect(backend).toBe('web-idb-crypto');

    // Simulate closing and reopening the app (volatile JS memory wiped)
    clearMemoryVault();

    const restored = await getOAuthToken('supabase');
    expect(restored?.accessToken).toBe('sb.jwt.persisted-token');
    expect(restored?.refreshToken).toBe('sb.refresh.persisted-123');

    // S15: Never writes tokens into localStorage
    if (typeof localStorage !== 'undefined') {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)!;
        const v = localStorage.getItem(k) || '';
        expect(v).not.toContain('sb.jwt.persisted-token');
        expect(v).not.toContain('sb.refresh.persisted-123');
      }
    }
  });

  it('L-C: getValidAccessToken NEVER falls back to Google OAuth token', async () => {
    await saveOAuthToken('google', {
      accessToken: 'ya29.google-only-token',
      expiresAtMs: Date.now() + 3600_000,
    });
    const token = await getValidAccessToken(TEST_ENV);
    expect(token).toBeNull();
  });

  it('R6: refreshSession deduplicates concurrent callers into ONE network request and persists before notifying', async () => {
    await saveOAuthToken('supabase', {
      accessToken: 'expired-jwt',
      refreshToken: 'refresh-v1',
      expiresAtMs: Date.now() - 5_000,
    });

    let fetchCount = 0;
    globalThis.fetch = vi.fn(async () => {
      fetchCount += 1;
      await new Promise((r) => setTimeout(r, 25));
      return new Response(
        JSON.stringify({
          access_token: 'fresh-jwt-v2',
          refresh_token: 'refresh-v2',
          expires_in: 3600,
          user: { id: 'user-1', email: 'test@takt.audio' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const [r1, r2] = await Promise.all([refreshSession(TEST_ENV), refreshSession(TEST_ENV)]);
    expect(fetchCount).toBe(1);
    expect(r1.session?.access_token).toBe('fresh-jwt-v2');
    expect(r2.session?.access_token).toBe('fresh-jwt-v2');

    // Vault has new token persisted
    clearMemoryVault();
    const persisted = await getOAuthToken('supabase');
    expect(persisted?.accessToken).toBe('fresh-jwt-v2');
    expect(persisted?.refreshToken).toBe('refresh-v2');
  });

  it('R6: transient network failure keeps stored token intact, while invalid_grant wipes vault cleanly', async () => {
    await saveOAuthToken('supabase', {
      accessToken: 'expired-jwt',
      refreshToken: 'refresh-still-valid',
      expiresAtMs: Date.now() - 5_000,
    });

    // 1. Network failure -> token MUST survive
    globalThis.fetch = vi.fn(async () => {
      throw new Error('ECONNRESET');
    }) as typeof fetch;
    const netRes = await refreshSession(TEST_ENV);
    expect(netRes.fatal).toBe(false);
    expect((await getOAuthToken('supabase'))?.refreshToken).toBe('refresh-still-valid');

    // 2. Fatal refresh_token_already_used -> vault MUST be cleared
    globalThis.fetch = vi.fn(async () => {
      return new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'refresh_token_already_used' }), {
        status: 400,
      });
    }) as typeof fetch;
    const fatalRes = await refreshSession(TEST_ENV);
    expect(fatalRes.fatal).toBe(true);
    expect(await getOAuthToken('supabase')).toBeNull();
  });

  it('R26: OAuth callback rejects missing PKCE verifier, wrong state, and verifier reuse', async () => {
    const consoleSpy = vi.spyOn(console, 'log');

    // Missing verifier
    const noVerifier = await handleOAuthCallback('takt://auth?code=abc123&state=fake', TEST_ENV);
    expect(noVerifier.handled).toBe(true);
    expect(noVerifier.error).toBe(true);

    // Save valid PKCE record
    await savePendingPkce({
      verifier: 'super-secret-verifier-1234567890123456789012345',
      state: 'expected-state-xyz',
      provider: 'google',
      redirectTo: 'takt://auth',
      createdAt: Date.now(),
      kind: 'supabase',
    });

    // Wrong state -> rejected AND verifier consumed (single-use)
    const wrongState = await handleOAuthCallback('takt://auth?code=abc123&state=tampered', TEST_ENV);
    expect(wrongState.handled).toBe(true);
    expect(wrongState.error).toBe(true);
    expect(wrongState.message).toMatch(/state/i);

    // Replay with original state -> rejected because verifier was single-use
    const replay = await handleOAuthCallback('takt://auth?code=abc123&state=expected-state-xyz', TEST_ENV);
    expect(replay.error).toBe(true);

    // Verify no token/key logged
    for (const call of consoleSpy.mock.calls) {
      const joined = call.map(String).join(' ');
      expect(joined).not.toContain(TEST_ENV.VITE_SUPABASE_ANON_KEY);
      expect(joined).not.toContain('super-secret-verifier');
    }
  });

  it('R3/R4/Tahap 2: social REST refreshes expired token once on 401 and restores permanently after simulated restart', async () => {
    await saveOAuthToken('supabase', {
      accessToken: 'stale-jwt-1',
      refreshToken: 'refresh-permanent-1',
      expiresAtMs: Date.now() + 300_000,
    });

    let restCalls = 0;
    let refreshCalls = 0;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/auth/v1/token?grant_type=refresh_token')) {
        refreshCalls += 1;
        return new Response(
          JSON.stringify({
            access_token: 'fresh-jwt-2',
            refresh_token: 'refresh-permanent-2',
            expires_in: 3600,
            user: { id: 'uid-99', email: 'fan@takt.audio' },
          }),
          { status: 200 }
        );
      }
      if (url.includes('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: 'uid-99', email: 'fan@takt.audio' }), { status: 200 });
      }
      if (url.includes('/rest/v1/profiles')) {
        restCalls += 1;
        const authHeader = (init?.headers as Record<string, string>)?.Authorization || '';
        if (authHeader === 'Bearer stale-jwt-1') {
          return new Response('Unauthorized', { status: 401 });
        }
        return new Response(JSON.stringify([{ id: 'uid-99', username: 'fan' }]), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    const res = await supabaseFetch<Array<{ id: string }>>('/rest/v1/profiles?select=*', {
      env: TEST_ENV,
    });
    expect(res.error).toBeNull();
    expect(res.data?.[0]?.id).toBe('uid-99');
    expect(refreshCalls).toBe(1);
    expect(restCalls).toBe(2);

    // Simulate full app restart: clear in-memory auth & vault cache, keep IndexedDB intact
    resetSupabaseMemoryStateForTests();
    resetAuthStateForTests();
    clearMemoryVault();

    const restoredState = await bootstrapAuthState(TEST_ENV);
    expect(restoredState.status).toBe('signedIn');
    expect(restoredState.userId).toBe('uid-99');
    expect(getAuthStateSnapshot().status).toBe('signedIn');

    // Diagnostics never leak raw tokens or anon keys (R10, R26)
    const diag = await getAuthDiagnostics(TEST_ENV);
    const serialized = JSON.stringify(diag);
    expect(diag.supabaseHost).toBe('projref.supabase.co');
    expect(diag.keyType).toBe('jwt-anon');
    expect(diag.apikeyIncludedInAuthorize).toBe(true);
    expect(serialized).not.toContain('fresh-jwt-2');
    expect(serialized).not.toContain('refresh-permanent-2');
    expect(serialized).not.toContain(TEST_ENV.VITE_SUPABASE_ANON_KEY);

    // R9: signOut wipes all vault storage
    await signOutUser();
    clearMemoryVault();
    expect(await getOAuthToken('supabase')).toBeNull();
  });

  it('R8: Electron and Android redirect URI both resolve to takt://auth and security.cjs validates protocol URLs', async () => {
    expect(getOAuthRedirectUri(true, false)).toBe('takt://auth');
    expect(getOAuthRedirectUri(false, true)).toBe('takt://auth');
    expect(getOAuthRedirectUri(false, false)).toBe('https://klyxmusic.vercel.app/auth/callback');
    expect(getSpotifyOAuthRedirectUri(true, false)).toBe('takt://auth');
    expect(getSpotifyOAuthRedirectUri(false, false, {})).toBe(
      'https://klyxmusic.vercel.app/auth/callback'
    );
    expect(
      getSpotifyOAuthRedirectUri(false, false, {
        VITE_SPOTIFY_REDIRECT_URI: 'http://127.0.0.1:5173/auth/callback',
      })
    ).toBe('http://127.0.0.1:5173/auth/callback');
    expect(isVercelPreviewOrigin('klyxmusic.vercel.app')).toBe(false);
    expect(isVercelPreviewOrigin('music.customdomain.id')).toBe(false);
    expect(isVercelPreviewOrigin('klyxmusic-git-feat-oauth-user.vercel.app')).toBe(true);

    const sec = await import('../../../electron/security.cjs');
    expect(sec.isValidTaktAuthCallbackUrl('takt://auth?code=123&state=abc')).toBe(true);
    expect(sec.isValidTaktAuthCallbackUrl('takt://evil?code=123')).toBe(false);
    expect(sec.isValidTaktAuthCallbackUrl('javascript:alert(1)')).toBe(false);
    expect(sec.isValidTaktAuthCallbackUrl('takt://auth?x=' + 'a'.repeat(5000))).toBe(false);
    expect(
      sec.extractTaktAuthUrlFromArgv(['takt.exe', '--foo', 'takt://auth?code=ok&state=s1'])
    ).toBe('takt://auth?code=ok&state=s1');
  });
});
