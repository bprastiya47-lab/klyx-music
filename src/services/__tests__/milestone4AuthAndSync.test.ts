import { describe, expect, it } from 'vitest';
import { clearMemoryVault, deleteOAuthToken, getOAuthToken, saveOAuthToken } from '../auth/tokenVault';
import { buildGoogleOAuthUrl, buildSpotifyOAuthUrl, generatePkcePair, getAuthProviderStatus } from '../auth/oauthManager';
import { dedupeUnifiedLibrary, mergeCloudSnapshots } from '../cloudSync';

describe('Milestone 4: S15 Token Vault, OAuth PKCE & Cloud Sync Merge', () => {
  it('S15: tokenVault stores tokens strictly in-memory on Web and NEVER touches localStorage', async () => {
    clearMemoryVault();
    const backend = await saveOAuthToken('google', {
      accessToken: 'ya29.super-secret-token',
      expiresAtMs: Date.now() + 3600_000,
    });
    expect(backend).toBe('memory');
    const fetched = await getOAuthToken('google');
    expect(fetched?.accessToken).toBe('ya29.super-secret-token');

    await deleteOAuthToken('google');
    expect(await getOAuthToken('google')).toBeNull();
  });

  it('generates valid S256 PKCE pairs and builds Google/Spotify OAuth URLs safely', async () => {
    const pkce = await generatePkcePair();
    expect(pkce.verifier.length).toBeGreaterThanOrEqual(43);
    expect(pkce.challenge.length).toBe(43);
    expect(pkce.state.length).toBeGreaterThanOrEqual(16);

    // Default Google login ONLY requests safe base scopes (never combines drive.file + youtube.readonly)
    const gBaseUrl = buildGoogleOAuthUrl({
      clientId: 'test-google-client',
      redirectUri: 'https://takt-music.vercel.app/auth/callback',
      pkce,
    });
    expect(gBaseUrl).toContain('drive.appdata');
    expect(gBaseUrl).not.toContain('drive.file');
    expect(gBaseUrl).not.toContain('youtube.readonly');
    expect(gBaseUrl).toContain('code_challenge_method=S256');

    // Guard: even if both flags are passed, drive.file & youtube.readonly are NEVER combined (prevents Google Error 400)
    const gBothGuard = buildGoogleOAuthUrl({
      clientId: 'test-google-client',
      redirectUri: 'https://takt-music.vercel.app/auth/callback',
      pkce,
      includeLockerScope: true,
      includeYouTubeScope: true,
    });
    expect(gBothGuard.includes('drive.file') && gBothGuard.includes('youtube.readonly')).toBe(false);

    // Incremental YouTube scope works cleanly alone
    const gYtUrl = buildGoogleOAuthUrl({
      clientId: 'test-google-client',
      redirectUri: 'https://takt-music.vercel.app/auth/callback',
      pkce,
      extraScope: 'youtube',
    });
    expect(gYtUrl).toContain('youtube.readonly');
    expect(gYtUrl).not.toContain('drive.file');

    const sUrl = buildSpotifyOAuthUrl({
      clientId: 'test-spotify-client',
      redirectUri: 'https://takt-music.vercel.app/auth/callback',
      pkce,
    });
    expect(sUrl).toContain('accounts.spotify.com/authorize');

    expect(getAuthProviderStatus({}).googleConfigured).toBe(false);
  });

  it('merges cross-device cloud snapshots without losing playlists or tracks and dedupes unified library', () => {
    const merged = mergeCloudSnapshots(
      {
        schemaVersion: 1,
        updatedAt: 1000,
        playlists: [{ id: 'pl-1', name: 'Malam', updatedAt: 1000, trackIds: ['t1', 't2'] }],
        likedTrackIds: ['t1'],
      },
      {
        schemaVersion: 1,
        updatedAt: 2000,
        playlists: [
          { id: 'pl-1', name: 'Malam Tenang', updatedAt: 2000, trackIds: ['t2', 't3'] },
          { id: 'pl-2', name: 'Pagi', updatedAt: 1500, trackIds: ['t4'] },
        ],
        likedTrackIds: ['t3'],
      }
    );
    expect(merged.playlists.length).toBe(2);
    const pl1 = merged.playlists.find((p) => p.id === 'pl-1')!;
    expect(pl1.name).toBe('Malam Tenang');
    expect(pl1.trackIds).toEqual(['t1', 't2', 't3']);
    expect(merged.likedTrackIds).toEqual(['t1', 't3']);

    const deduped = dedupeUnifiedLibrary([
      { id: 'sp-1', title: 'Evaluasi', artist: 'Hindia', source: 'spotify' },
      { id: 'yt-1', title: 'Evaluasi', artist: 'Hindia', source: 'youtube', videoId: 'abc12345678' },
    ]);
    expect(deduped.length).toBe(1);
  });
});
