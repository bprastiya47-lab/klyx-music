/**
 * Optional "Sumber Pribadi" (Private Source) client connector for advanced users.
 * Strictly requires HTTPS, rejects loopback/private/LAN hosts, and never leaks credentials.
 */

export interface PrivateSourceConfig {
  enabled: boolean;
  baseUrl: string;
  token: string;
}

const STORAGE_KEY = 'takt_private_source_v1';

function isPrivateOrLoopbackHost(host: string): boolean {
  const clean = host.toLowerCase().replace(/^\[|\]$/g, '');
  return (
    !clean ||
    clean === 'localhost' ||
    clean === '0.0.0.0' ||
    clean === '::1' ||
    clean.endsWith('.local') ||
    clean.endsWith('.internal') ||
    /^127\./.test(clean) ||
    /^10\./.test(clean) ||
    /^192\.168\./.test(clean) ||
    /^169\.254\./.test(clean) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(clean) ||
    clean.startsWith('fc') ||
    clean.startsWith('fd') ||
    clean.startsWith('fe80')
  );
}

export function validatePrivateSourceUrl(rawUrl: string): { valid: boolean; normalized?: string; reason?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { valid: false, reason: 'URL Sumber Pribadi wajib diisi.' };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return { valid: false, reason: 'Sumber Pribadi wajib menggunakan HTTPS.' };
    }
    if (parsed.username || parsed.password) {
      return { valid: false, reason: 'Jangan menyertakan kredensial pada URL.' };
    }
    if (isPrivateOrLoopbackHost(parsed.hostname)) {
      return { valid: false, reason: 'Host lokal/privat tidak diizinkan; gunakan domain HTTPS publik (mis. Cloudflare Tunnel).' };
    }
    return { valid: true, normalized: parsed.origin + parsed.pathname.replace(/\/+$/, '') };
  } catch {
    return { valid: false, reason: 'Format URL tidak valid.' };
  }
}

export function loadPrivateSourceConfig(): PrivateSourceConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { enabled: false, baseUrl: '', token: '' };
    const parsed = JSON.parse(raw) as Partial<PrivateSourceConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl : '',
      token: typeof parsed.token === 'string' ? parsed.token : '',
    };
  } catch {
    return { enabled: false, baseUrl: '', token: '' };
  }
}

export function savePrivateSourceConfig(config: PrivateSourceConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota
  }
}
