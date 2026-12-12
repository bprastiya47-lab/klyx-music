import { readSafeStorage, writeSafeStorage } from '../../utils/safeStorage';

const DISCORD_RPC_PREF_KEY = 'refourx_discord_rpc_v1';
const LEGACY_DISCORD_RPC_KEY = 'klyx_discord_rpc_enabled';

export interface DiscordRpcConfig {
  enabled: boolean;
  showRemainingTime: boolean;
}

export interface DiscordTrackInput {
  title?: string;
  artist?: string;
  durationSec?: number;
  currentTimeSec?: number;
  isPlaying?: boolean;
}

export interface SafeDiscordPresencePayload {
  title: string;
  artist: string;
  remainingSec: number;
}

const DEFAULT_CONFIG: DiscordRpcConfig = {
  enabled: false,
  showRemainingTime: true,
};

/**
 * Strips emails, URLs, tokens, control characters, and excessive lengths so
 * Discord Rich Presence never leaks PII or private account metadata.
 */
function sanitizePublicLabel(raw: string | undefined, maxLen = 120): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted]')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/(?:bearer|token|key|secret)[=:\s]+\S+/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function loadDiscordRpcConfig(): DiscordRpcConfig {
  try {
    const raw = readSafeStorage(DISCORD_RPC_PREF_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DiscordRpcConfig>;
      return {
        enabled: Boolean(parsed.enabled),
        showRemainingTime: parsed.showRemainingTime !== false,
      };
    }
    const legacy = readSafeStorage(LEGACY_DISCORD_RPC_KEY);
    if (legacy === '1' || legacy === 'true') {
      return { enabled: true, showRemainingTime: true };
    }
  } catch {
    // Fallback to defaults
  }
  return { ...DEFAULT_CONFIG };
}

export function saveDiscordRpcConfig(patch: Partial<DiscordRpcConfig>): DiscordRpcConfig {
  const next: DiscordRpcConfig = {
    ...loadDiscordRpcConfig(),
    ...patch,
  };
  writeSafeStorage(DISCORD_RPC_PREF_KEY, JSON.stringify(next));
  writeSafeStorage(LEGACY_DISCORD_RPC_KEY, next.enabled ? '1' : '0');
  if (!next.enabled) {
    void clearDiscordPresence();
  }
  return next;
}

export function buildSafeDiscordPresencePayload(
  track: DiscordTrackInput,
  config: DiscordRpcConfig = loadDiscordRpcConfig()
): SafeDiscordPresencePayload | null {
  if (!config.enabled || !track.isPlaying) return null;
  const title = sanitizePublicLabel(track.title, 120);
  if (!title) return null;
  const artist = sanitizePublicLabel(track.artist, 120);
  const duration = Math.max(0, Number(track.durationSec) || 0);
  const current = Math.max(0, Number(track.currentTimeSec) || 0);
  const remainingSec =
    config.showRemainingTime && duration > current
      ? Math.min(7200, Math.round(duration - current))
      : 0;
  return { title, artist, remainingSec };
}

export async function syncDiscordPresence(track: DiscordTrackInput): Promise<boolean> {
  if (typeof window === 'undefined' || !window.taktDesktop?.setDiscordPresence) {
    return false;
  }
  const config = loadDiscordRpcConfig();
  const payload = buildSafeDiscordPresencePayload(track, config);
  if (!payload) {
    await clearDiscordPresence();
    return false;
  }
  try {
    return await window.taktDesktop.setDiscordPresence(payload);
  } catch {
    return false;
  }
}

export async function clearDiscordPresence(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.taktDesktop?.clearDiscordPresence) {
    return false;
  }
  try {
    return await window.taktDesktop.clearDiscordPresence();
  } catch {
    return false;
  }
}
