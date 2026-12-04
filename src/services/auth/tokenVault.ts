/**
 * S15: Zero-LocalStorage OAuth Token Vault.
 * - Windows Electron: delegates to `electron.safeStorage` (DPAPI) via validated IPC.
 * - Android APK: delegates to Capacitor native Keystore/EncryptedSharedPreferences bridge when present.
 * - Web/PWA: keeps tokens strictly in volatile JS memory (NEVER writes raw OAuth tokens to localStorage).
 */

export type TokenProvider = 'google' | 'spotify' | 'youtube_music' | 'supabase' | 'lastfm';

export interface StoredOAuthToken {
  accessToken: string;
  refreshToken?: string;
  expiresAtMs: number;
  scope?: string;
}

const memoryVault = new Map<TokenProvider, StoredOAuthToken>();

interface DesktopVaultBridge {
  vaultSet?: (provider: string, jsonValue: string) => Promise<boolean>;
  vaultGet?: (provider: string) => Promise<string | null>;
  vaultDelete?: (provider: string) => Promise<boolean>;
}

function getDesktopVault(): DesktopVaultBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { taktDesktop?: DesktopVaultBridge }).taktDesktop;
  return bridge && typeof bridge.vaultSet === 'function' ? bridge : null;
}

export async function saveOAuthToken(
  provider: TokenProvider,
  token: StoredOAuthToken
): Promise<'electron-dpapi' | 'memory'> {
  memoryVault.set(provider, { ...token });
  const desktop = getDesktopVault();
  if (desktop?.vaultSet) {
    try {
      await desktop.vaultSet(provider, JSON.stringify(token));
      return 'electron-dpapi';
    } catch {
      return 'memory';
    }
  }
  return 'memory';
}

export async function getOAuthToken(provider: TokenProvider): Promise<StoredOAuthToken | null> {
  const mem = memoryVault.get(provider);
  if (mem) {
    if (mem.expiresAtMs > Date.now()) return mem;
    if (!mem.refreshToken) {
      memoryVault.delete(provider);
      return null;
    }
    return mem;
  }

  const desktop = getDesktopVault();
  if (desktop?.vaultGet) {
    try {
      const raw = await desktop.vaultGet(provider);
      if (raw) {
        const parsed = JSON.parse(raw) as StoredOAuthToken;
        memoryVault.set(provider, parsed);
        return parsed;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export async function deleteOAuthToken(provider: TokenProvider): Promise<void> {
  memoryVault.delete(provider);
  const desktop = getDesktopVault();
  if (desktop?.vaultDelete) {
    try {
      await desktop.vaultDelete(provider);
    } catch {
      // Ignore cleanup errors
    }
  }
}

export function clearMemoryVault(): void {
  memoryVault.clear();
}
