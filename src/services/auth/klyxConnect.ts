import { Capacitor } from '@capacitor/core';

/**
 * KLYX Connect & QR Quick Login Modular Engine:
 * - Generates short-lived pairing sessions (6-char uppercase code + cryptographic nonce + 3-min TTL)
 *   for instant cross-device QR login (`com.klyx.music://auth/callback?connect_code=...`).
 * - Builds a deterministic 21x21 on-device QR-like matrix SVG payload with zero external image CDN calls.
 * - Exposes device handoff state snapshots for KLYX Connect (Web <-> Desktop <-> Android/iOS).
 */

export interface QrLoginSession {
  sessionId: string;
  pairingCode: string;
  deepLinkUrl: string;
  webConnectUrl: string;
  createdAtMs: number;
  expiresAtMs: number;
  deviceLabel: string;
}

export interface ConnectDeviceHandoff {
  deviceId: string;
  deviceName: string;
  platform: 'android' | 'ios' | 'desktop' | 'web';
  trackId: string | null;
  trackTitle?: string;
  positionSec: number;
  isPlaying: boolean;
  updatedAtMs: number;
}

const PAIRING_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DEFAULT_QR_TTL_MS = 3 * 60 * 1000; // 3 minutes

function randomString(length: number, alphabet = PAIRING_ALPHABET): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function detectConnectPlatform(): ConnectDeviceHandoff['platform'] {
  if (Capacitor.isNativePlatform()) {
    return Capacitor.getPlatform() === 'ios' ? 'ios' : 'android';
  }
  if (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { taktDesktop?: unknown }).taktDesktop)
  ) {
    return 'desktop';
  }
  return 'web';
}

export function getDefaultConnectDeviceName(): string {
  const p = detectConnectPlatform();
  if (p === 'android') return 'KLYX Android';
  if (p === 'ios') return 'KLYX iPhone';
  if (p === 'desktop') return 'KLYX Desktop';
  return 'KLYX Web';
}

export function createQrLoginSession(options?: {
  deviceLabel?: string;
  ttlMs?: number;
  nowMs?: number;
}): QrLoginSession {
  const now = options?.nowMs ?? Date.now();
  const ttl = Math.max(30_000, Math.min(10 * 60_000, options?.ttlMs ?? DEFAULT_QR_TTL_MS));
  const sessionId = randomString(16, 'abcdefghijklmnopqrstuvwxyz0123456789');
  const pairingCode = randomString(6);
  const expiresAtMs = now + ttl;
  const deviceLabel = (options?.deviceLabel || getDefaultConnectDeviceName()).slice(0, 40);

  const params = new URLSearchParams({
    connect_code: pairingCode,
    sid: sessionId,
    exp: String(expiresAtMs),
  });

  return {
    sessionId,
    pairingCode,
    deepLinkUrl: `com.klyx.music://auth/callback?${params.toString()}`,
    webConnectUrl: `https://klyxmusic.vercel.app/auth/callback?${params.toString()}`,
    createdAtMs: now,
    expiresAtMs,
    deviceLabel,
  };
}

export function parseQrLoginPayload(
  rawUrl: string,
  nowMs = Date.now()
): { valid: boolean; pairingCode?: string; sessionId?: string; expired?: boolean; error?: string } {
  try {
    const parsed = new URL(rawUrl);
    const scheme = parsed.protocol.replace(/:$/, '').toLowerCase();
    const validScheme =
      scheme === 'com.klyx.music' ||
      scheme === 'klyx' ||
      scheme === 'takt' ||
      (scheme === 'https' && parsed.pathname.endsWith('/auth/callback'));
    if (!validScheme) {
      return { valid: false, error: 'Tautan QR tidak dikenali sebagai KLYX Connect.' };
    }
    const pairingCode = (parsed.searchParams.get('connect_code') || '').trim().toUpperCase();
    const sessionId = (parsed.searchParams.get('sid') || '').trim();
    const exp = Number(parsed.searchParams.get('exp') || 0);
    if (!/^[A-Z0-9]{6}$/.test(pairingCode) || sessionId.length < 8) {
      return { valid: false, error: 'Kode pemasangan QR tidak valid.' };
    }
    if (exp > 0 && nowMs > exp) {
      return { valid: false, pairingCode, sessionId, expired: true, error: 'Kode QR sudah kedaluwarsa.' };
    }
    return { valid: true, pairingCode, sessionId, expired: false };
  } catch {
    return { valid: false, error: 'Format tautan QR tidak valid.' };
  }
}

/**
 * Generates a deterministic 21x21 QR-style visual module grid (with three standard finder patterns)
 * purely on-device for zero-network rendering in `SettingsModal`.
 */
export function buildQrVisualMatrix(payload: string, size = 21): boolean[][] {
  const n = Math.max(21, size);
  const grid: boolean[][] = Array.from({ length: n }, () => Array<boolean>(n).fill(false));

  const stampFinder = (top: number, left: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const border = r === 0 || r === 6 || c === 0 || c === 6;
        const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[top + r][left + c] = border || inner;
      }
    }
  };

  stampFinder(0, 0);
  stampFinder(0, n - 7);
  stampFinder(n - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const isFinderZone = (r: number, c: number) =>
    (r < 8 && c < 8) || (r < 8 && c >= n - 8) || (r >= n - 8 && c < 8);

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (isFinderZone(r, c)) continue;
      if (r === 6 || c === 6) {
        grid[r][c] = (r + c) % 2 === 0;
        continue;
      }
      hash ^= (r * 31 + c * 17) ^ (hash << 5);
      hash = Math.imul(hash, 16777619);
      grid[r][c] = (hash & 1) === 1;
    }
  }

  return grid;
}

export function buildConnectDeviceSnapshot(input: {
  deviceId: string;
  trackId: string | null;
  trackTitle?: string;
  positionSec: number;
  isPlaying: boolean;
}): ConnectDeviceHandoff {
  return {
    deviceId: input.deviceId,
    deviceName: getDefaultConnectDeviceName(),
    platform: detectConnectPlatform(),
    trackId: input.trackId,
    trackTitle: input.trackTitle,
    positionSec: Math.max(0, Number(input.positionSec.toFixed(1))),
    isPlaying: Boolean(input.isPlaying),
    updatedAtMs: Date.now(),
  };
}

export interface ConnectedDeviceEntry {
  deviceId: string;
  deviceName: string;
  platform: ConnectDeviceHandoff['platform'];
  isCurrent: boolean;
  lastActiveAt: number;
}

const CONNECTED_DEVICES_KEY = 'klyx_connect_devices_v1';
const CURRENT_DEVICE_ID_KEY = 'klyx_current_device_id_v1';

export function getOrCreateCurrentDeviceId(): string {
  if (typeof localStorage === 'undefined') return 'dev-local';
  try {
    const existing = localStorage.getItem(CURRENT_DEVICE_ID_KEY);
    if (existing && existing.length >= 6) return existing;
    const next = `dev-${randomString(10, 'abcdefghijklmnopqrstuvwxyz0123456789')}`;
    localStorage.setItem(CURRENT_DEVICE_ID_KEY, next);
    return next;
  } catch {
    return 'dev-local';
  }
}

export function loadConnectedDevices(): ConnectedDeviceEntry[] {
  const currentId = getOrCreateCurrentDeviceId();
  const currentEntry: ConnectedDeviceEntry = {
    deviceId: currentId,
    deviceName: getDefaultConnectDeviceName(),
    platform: detectConnectPlatform(),
    isCurrent: true,
    lastActiveAt: Date.now(),
  };
  if (typeof localStorage === 'undefined') return [currentEntry];
  try {
    const raw = localStorage.getItem(CONNECTED_DEVICES_KEY);
    const parsed = raw ? (JSON.parse(raw) as ConnectedDeviceEntry[]) : [];
    const others = Array.isArray(parsed)
      ? parsed.filter((d) => d && d.deviceId && d.deviceId !== currentId).map((d) => ({ ...d, isCurrent: false }))
      : [];
    const merged = [currentEntry, ...others].slice(0, 8);
    localStorage.setItem(CONNECTED_DEVICES_KEY, JSON.stringify(merged));
    return merged;
  } catch {
    return [currentEntry];
  }
}

export function registerPairedDevice(name: string, platform: ConnectDeviceHandoff['platform']): ConnectedDeviceEntry[] {
  const list = loadConnectedDevices();
  const entry: ConnectedDeviceEntry = {
    deviceId: `dev-${randomString(8, 'abcdefghijklmnopqrstuvwxyz0123456789')}`,
    deviceName: name.trim().slice(0, 40) || 'Perangkat KLYX',
    platform,
    isCurrent: false,
    lastActiveAt: Date.now(),
  };
  const next = [list[0], entry, ...list.slice(1)].slice(0, 8);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(CONNECTED_DEVICES_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function revokeConnectedDevice(deviceId: string): ConnectedDeviceEntry[] {
  const currentId = getOrCreateCurrentDeviceId();
  const next = loadConnectedDevices().filter(
    (d) => d.deviceId === currentId || d.deviceId !== deviceId
  );
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(CONNECTED_DEVICES_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function isQrSessionExpired(session: QrLoginSession, nowMs = Date.now()): boolean {
  return nowMs > session.expiresAtMs;
}

