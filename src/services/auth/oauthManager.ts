/**
 * Milestone 4.1: OAuth 2.0 PKCE Manager for Google (Drive + YT Music), Spotify & Supabase.
 * Guest / local-first mode remains 100% functional even when all client IDs are empty.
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
  const src = env || (typeof import.meta !== 'undefined' ? (import.meta.env as Record<string, string | undefined>) : {});
  return {
    googleConfigured: Boolean(src.VITE_GOOGLE_CLIENT_ID?.trim()),
    spotifyConfigured: Boolean(src.VITE_SPOTIFY_CLIENT_ID?.trim()),
    supabaseConfigured: Boolean(src.VITE_SUPABASE_URL?.trim() && src.VITE_SUPABASE_ANON_KEY?.trim()),
  };
}

export function buildGoogleOAuthUrl(options: {
  clientId: string;
  redirectUri: string;
  pkce: PkcePair;
  includeLockerScope?: boolean;
  includeYouTubeScope?: boolean;
}): string {
  const scopes = ['openid', 'email', 'profile', 'https://www.googleapis.com/auth/drive.appdata'];
  if (options.includeLockerScope) scopes.push('https://www.googleapis.com/auth/drive.file');
  if (options.includeYouTubeScope) scopes.push('https://www.googleapis.com/auth/youtube.readonly');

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
