import type { Track } from '../../../types/music';
import {
  buildQrVisualMatrix,
  createQrLoginSession,
  detectConnectPlatform,
  getDefaultConnectDeviceName,
  getOrCreateCurrentDeviceId,
  parseQrLoginPayload,
  registerPairedDevice,
  type ConnectDeviceHandoff,
  type QrLoginSession,
} from '../../../services/auth/klyxConnect';
import {
  exportAudioTrackFile,
  shareMediaFileOnly,
  type AudioExportFormat,
  type AudioExportMode,
} from '../../../services/social/audioShareExporter';
import {
  connectSupabaseRealtimeChannel,
  isSupabaseConfigured,
  type RealtimeChannelHandle,
} from '../../../services/social/supabaseClient';
import { inferMusicalGenreLabel } from '../../../services/wrappedStore';

/**
 * KLYX v9 Social, File-Only Media Share, KLYX Blend & Connect QR Engine (Features 43-50)
 * - Strictly enforces ZERO URL/link sharing for Wrapped & Audio exports (`assertFileOnlySharePayload`).
 * - Provides real voice-note PCM waveform peak extraction & WhatsApp-grade swipe-to-reply helpers.
 * - Computes deterministic KLYX Blend Taste Match % & interleaved playlist for mutual listeners.
 * - Runs a hybrid Supabase Realtime + local BroadcastChannel bridge for KLYX Connect QR instant
 *   desktop login and cross-device playback remote control (works seamlessly offline or without env vars).
 */

export type ChatReadReceiptStatus = 'sent' | 'delivered' | 'read';

export interface FileOnlyShareCheckResult {
  ok: boolean;
  reason?: string;
}

const ALLOWED_MEDIA_MIME_PREFIXES = ['image/', 'video/', 'audio/'] as const;

/**
 * Enforces the KLYX v9 File-Only Media Share invariant (Features 43 & 44):
 * Rejects any attempt to pass external URLs or link strings and requires a real media File.
 */
export function assertFileOnlySharePayload(payload: {
  file?: File | null;
  url?: unknown;
  text?: unknown;
}): FileOnlyShareCheckResult {
  if (payload.url !== undefined && payload.url !== null && String(payload.url).trim() !== '') {
    return {
      ok: false,
      reason: 'Berbagi URL/tautan dilarang — hanya file media asli yang diperbolehkan.',
    };
  }
  if (typeof payload.text === 'string' && /https?:\/\//i.test(payload.text)) {
    return {
      ok: false,
      reason: 'Teks berisi tautan web dilarang dalam mode berbagi media asli.',
    };
  }
  if (!payload.file || typeof payload.file.size !== 'number' || payload.file.size <= 0) {
    return { ok: false, reason: 'File media asli tidak ditemukan atau kosong.' };
  }
  const mime = (payload.file.type || '').toLowerCase();
  const validMime = ALLOWED_MEDIA_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix));
  if (!validMime) {
    return {
      ok: false,
      reason: `Tipe file "${mime || 'unknown'}" bukan media gambar/video/audio yang valid.`,
    };
  }
  return { ok: true };
}

/**
 * Exports a 15-30s clip (with cosine fade) or full audio track with embedded ID3v2/RIFF metadata
 * and dispatches it strictly as a real media file via `shareMediaFileOnly` (ZERO URLs).
 */
export async function exportAndShareTrackAudioFileV9(options: {
  track: Track;
  audioUrl?: string | null;
  mode: AudioExportMode;
  startSec?: number;
  clipDurationSec?: number;
  fadeSec?: number;
  preferredFormat?: AudioExportFormat;
}): Promise<{
  ok: boolean;
  method?: 'capacitor-native' | 'web-share-files' | 'download';
  fileName?: string;
  hasId3Metadata?: boolean;
  message: string;
}> {
  const exported = await exportAudioTrackFile({
    track: options.track,
    audioUrl: options.audioUrl,
    mode: options.mode,
    startSec: options.startSec ?? 0,
    clipDurationSec: options.clipDurationSec ?? 20,
    fadeSec: options.fadeSec ?? 1.2,
    preferredFormat: options.preferredFormat,
  });

  if (!exported) {
    return {
      ok: false,
      message: 'Audio sumber belum tersedia untuk diekspor sebagai file.',
    };
  }

  const guard = assertFileOnlySharePayload({ file: exported.file });
  if (!guard.ok) {
    return { ok: false, message: guard.reason || 'Validasi file media gagal.' };
  }

  const shared = await shareMediaFileOnly(
    exported.file,
    `${options.track.title} — ${options.track.artist}`
  );
  return {
    ok: shared.ok,
    method: shared.method,
    fileName: exported.file.name,
    hasId3Metadata: exported.hasId3Metadata,
    message: shared.message,
  };
}

/**
 * Computes normalized waveform bars (0.15..1.0) from raw PCM samples for WhatsApp-style voice notes.
 */
export function computeVoiceWaveformPeaks(
  samples: Float32Array | readonly number[],
  barCount = 24
): number[] {
  const safeCount = Math.max(8, Math.min(48, Math.round(barCount)));
  if (!samples || samples.length === 0) {
    return Array.from({ length: safeCount }, (_, i) =>
      Number((0.24 + 0.56 * Math.abs(Math.sin(i * 0.65 + 0.5))).toFixed(2))
    );
  }

  const blockSize = Math.max(1, Math.floor(samples.length / safeCount));
  const rawPeaks: number[] = [];
  let maxPeak = 0.001;

  for (let b = 0; b < safeCount; b++) {
    const start = b * blockSize;
    const end = Math.min(samples.length, start + blockSize);
    let sumSq = 0;
    let count = 0;
    for (let i = start; i < end; i++) {
      const v = Number(samples[i]) || 0;
      sumSq += v * v;
      count += 1;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    if (rms > maxPeak) maxPeak = rms;
    rawPeaks.push(rms);
  }

  return rawPeaks.map((p) => Number(Math.max(0.15, Math.min(1, p / maxPeak)).toFixed(2)));
}

/**
 * Evaluates a horizontal swipe gesture for WhatsApp-style swipe-right-to-reply.
 */
export function resolveSwipeReplyGesture(
  dx: number,
  dy: number,
  thresholdPx = 48
): boolean {
  return dx >= thresholdPx && Math.abs(dy) < 40;
}

// ============================================================================
// HYBRID BROADCAST CHANNEL SYNC BUS (OFFLINE / NO-ENV-VAR FALLBACK)
// ============================================================================

export interface LocalSocialSyncBus {
  post: (event: string, payload: Record<string, unknown>) => void;
  close: () => void;
}

export function createLocalSocialSyncBus(
  topic: string,
  onEvent: (event: string, payload: Record<string, unknown>) => void
): LocalSocialSyncBus {
  const safeTopic = `klyx-v9-rt:${topic}`;
  if (typeof BroadcastChannel === 'undefined') {
    return {
      post: () => {},
      close: () => {},
    };
  }

  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(safeTopic);
    channel.onmessage = (ev: MessageEvent) => {
      const data = ev.data as { event?: string; payload?: Record<string, unknown> } | null;
      if (data && typeof data.event === 'string' && data.payload && typeof data.payload === 'object') {
        onEvent(data.event, data.payload);
      }
    };
  } catch {
    channel = null;
  }

  return {
    post: (event, payload) => {
      try {
        channel?.postMessage({ event, payload });
      } catch {
        // Channel already closed or unsupported
      }
    },
    close: () => {
      try {
        channel?.close();
      } catch {
        // Ignore close error
      }
      channel = null;
    },
  };
}

// ============================================================================
// KLYX BLEND — TASTE MATCH % & INTERLEAVED COLLABORATIVE PLAYLIST (FEATURE 48)
// ============================================================================

export interface KlyxBlendResult {
  blendTitle: string;
  blendSubtitle: string;
  tasteMatchPct: number;
  sharedArtists: string[];
  sharedGenres: string[];
  tracks: Track[];
  compatibilityLabel: string;
}

function normalizeNameKey(raw: string): string {
  return (raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function buildKlyxBlendPlaylist(input: {
  userAName: string;
  userATracks: readonly Track[];
  userBName: string;
  userBTracks: readonly Track[];
  maxTracks?: number;
}): KlyxBlendResult {
  const maxTracks = Math.max(4, Math.min(30, input.maxTracks ?? 16));
  const cleanA = (input.userAName || 'Kamu').trim().slice(0, 24);
  const cleanB = (input.userBName || 'Teman').trim().slice(0, 24);

  const artistsA = new Map<string, string>();
  const artistsB = new Map<string, string>();
  const genresA = new Set<string>();
  const genresB = new Set<string>();

  for (const t of input.userATracks) {
    const k = normalizeNameKey(t.artist);
    if (k) artistsA.set(k, t.artist.trim());
    genresA.add(inferMusicalGenreLabel(t.genre, t.title, t.artist));
  }
  for (const t of input.userBTracks) {
    const k = normalizeNameKey(t.artist);
    if (k) artistsB.set(k, t.artist.trim());
    genresB.add(inferMusicalGenreLabel(t.genre, t.title, t.artist));
  }

  const sharedArtists: string[] = [];
  for (const [k, label] of artistsA.entries()) {
    if (artistsB.has(k)) sharedArtists.push(label);
  }

  const sharedGenres: string[] = [];
  for (const g of genresA.values()) {
    if (genresB.has(g)) sharedGenres.push(g);
  }

  const unionArtists = new Set([...artistsA.keys(), ...artistsB.keys()]).size || 1;
  const unionGenres = new Set([...genresA.values(), ...genresB.values()]).size || 1;
  const artistRatio = sharedArtists.length / unionArtists;
  const genreRatio = sharedGenres.length / unionGenres;

  // Deterministic weighted taste match (24%..99%)
  const rawScore = 24 + artistRatio * 48 + genreRatio * 27;
  const tasteMatchPct = Math.max(15, Math.min(99, Math.round(rawScore)));

  const compatibilityLabel =
    tasteMatchPct >= 82
      ? 'Frekuensi Kembar'
      : tasteMatchPct >= 62
        ? 'Harmoni Kuat'
        : tasteMatchPct >= 42
          ? 'Eksplorasi Saling Melengkapi'
          : 'Kontras Segar';

  // Interleave tracks: prioritize shared-artist tracks first, then alternate A & B
  const sharedArtistKeys = new Set(sharedArtists.map(normalizeNameKey));
  const prioritizedA = [...input.userATracks].sort((x, y) => {
    const xs = sharedArtistKeys.has(normalizeNameKey(x.artist)) ? 1 : 0;
    const ys = sharedArtistKeys.has(normalizeNameKey(y.artist)) ? 1 : 0;
    return ys - xs;
  });
  const prioritizedB = [...input.userBTracks].sort((x, y) => {
    const xs = sharedArtistKeys.has(normalizeNameKey(x.artist)) ? 1 : 0;
    const ys = sharedArtistKeys.has(normalizeNameKey(y.artist)) ? 1 : 0;
    return ys - xs;
  });

  const blended: Track[] = [];
  const seenIds = new Set<string>();
  const maxLen = Math.max(prioritizedA.length, prioritizedB.length);
  for (let i = 0; i < maxLen && blended.length < maxTracks; i++) {
    const candA = prioritizedA[i];
    if (candA && !seenIds.has(candA.id) && blended.length < maxTracks) {
      seenIds.add(candA.id);
      blended.push(candA);
    }
    const candB = prioritizedB[i];
    if (candB && !seenIds.has(candB.id) && blended.length < maxTracks) {
      seenIds.add(candB.id);
      blended.push(candB);
    }
  }

  return {
    blendTitle: `${cleanA} × ${cleanB}`,
    blendSubtitle:
      sharedArtists.length > 0
        ? `Disatukan oleh ${sharedArtists.slice(0, 2).join(' & ')}`
        : sharedGenres.length > 0
          ? `Selaras di warna ${sharedGenres[0]}`
          : 'Campuran unik dua selera musik',
    tasteMatchPct,
    sharedArtists: sharedArtists.slice(0, 6),
    sharedGenres: sharedGenres.slice(0, 4),
    tracks: blended,
    compatibilityLabel,
  };
}

// ============================================================================
// KLYX CONNECT QR INSTANT LOGIN & CROSS-DEVICE REMOTE CONTROL (FEATURES 49-50)
// ============================================================================

export type KlyxRemoteAction = 'play' | 'pause' | 'next' | 'prev' | 'seek' | 'handoff';

export interface KlyxConnectRemoteCommand {
  commandId: string;
  action: KlyxRemoteAction;
  senderDeviceId: string;
  senderDeviceName: string;
  targetDeviceId?: string;
  trackId?: string | null;
  trackTitle?: string;
  positionSec?: number;
  sentAtMs: number;
}

export interface KlyxConnectQrApproval {
  sessionId: string;
  pairingCode: string;
  approvedByDeviceId: string;
  approvedByDeviceName: string;
  approvedByPlatform: ConnectDeviceHandoff['platform'];
  approvedByUserName: string;
  approvedAtMs: number;
}

export interface KlyxConnectBridge {
  mode: 'supabase+local' | 'local-only';
  sendRemoteCommand: (
    action: KlyxRemoteAction,
    extra?: { trackId?: string | null; trackTitle?: string; positionSec?: number; targetDeviceId?: string }
  ) => KlyxConnectRemoteCommand;
  approveQrSession: (
    rawInput: string,
    approverName: string,
    expectedSession?: QrLoginSession | null
  ) => { ok: boolean; approval?: KlyxConnectQrApproval; error?: string };
  close: () => void;
}

export function validateAndApproveQrPairing(input: {
  rawInput: string;
  approverName: string;
  expectedSession?: QrLoginSession | null;
  nowMs?: number;
}): { ok: boolean; approval?: KlyxConnectQrApproval; error?: string } {
  const now = input.nowMs ?? Date.now();
  const trimmed = (input.rawInput || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Masukkan kode 6 karakter atau pindai tautan QR KLYX Connect.' };
  }

  let pairingCode = '';
  let sessionId = '';

  if (trimmed.includes('://')) {
    const parsed = parseQrLoginPayload(trimmed, now);
    if (!parsed.valid || !parsed.pairingCode || !parsed.sessionId) {
      return { ok: false, error: parsed.error || 'Tautan QR tidak valid.' };
    }
    pairingCode = parsed.pairingCode;
    sessionId = parsed.sessionId;
  } else {
    const cleanCode = trimmed.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^[A-Z0-9]{6}$/.test(cleanCode)) {
      return { ok: false, error: 'Kode pairing harus terdiri dari 6 karakter huruf/angka.' };
    }
    if (input.expectedSession) {
      if (now > input.expectedSession.expiresAtMs) {
        return { ok: false, error: 'Sesi QR sudah kedaluwarsa. Buat kode QR baru.' };
      }
      if (cleanCode !== input.expectedSession.pairingCode) {
        return { ok: false, error: 'Kode pairing tidak cocok dengan sesi QR aktif.' };
      }
      sessionId = input.expectedSession.sessionId;
    } else {
      sessionId = `manual-${cleanCode.toLowerCase()}`;
    }
    pairingCode = cleanCode;
  }

  const deviceName = getDefaultConnectDeviceName();
  const platform = detectConnectPlatform();
  registerPairedDevice(`${input.approverName.trim().slice(0, 20) || 'Perangkat'} · ${deviceName}`, platform);

  const approval: KlyxConnectQrApproval = {
    sessionId,
    pairingCode,
    approvedByDeviceId: getOrCreateCurrentDeviceId(),
    approvedByDeviceName: deviceName,
    approvedByPlatform: platform,
    approvedByUserName: (input.approverName || 'Pendengar KLYX').trim().slice(0, 32),
    approvedAtMs: now,
  };

  return { ok: true, approval };
}

export function createKlyxConnectBridge(options: {
  channelKey: string;
  onRemoteCommand?: (cmd: KlyxConnectRemoteCommand) => void;
  onQrApproved?: (approval: KlyxConnectQrApproval) => void;
}): KlyxConnectBridge {
  const selfDeviceId = getOrCreateCurrentDeviceId();
  const safeChannel = (options.channelKey || 'default').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'default';

  const handleIncoming = (event: string, payload: Record<string, unknown>) => {
    if (event === 'remote-cmd' && payload.commandId) {
      const cmd = payload as unknown as KlyxConnectRemoteCommand;
      if (cmd.senderDeviceId === selfDeviceId) return;
      options.onRemoteCommand?.(cmd);
    } else if (event === 'qr-approved' && payload.pairingCode) {
      options.onQrApproved?.(payload as unknown as KlyxConnectQrApproval);
    }
  };

  const localBus = createLocalSocialSyncBus(`connect:${safeChannel}`, handleIncoming);
  let supaChannel: RealtimeChannelHandle | null = null;
  const useSupabase = isSupabaseConfigured();

  if (useSupabase) {
    supaChannel = connectSupabaseRealtimeChannel({
      topic: `klyx-connect:${safeChannel}`,
      presenceKey: selfDeviceId,
      onBroadcast: handleIncoming,
    });
  }

  return {
    mode: useSupabase ? 'supabase+local' : 'local-only',
    sendRemoteCommand: (action, extra) => {
      const cmd: KlyxConnectRemoteCommand = {
        commandId: `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        action,
        senderDeviceId: selfDeviceId,
        senderDeviceName: getDefaultConnectDeviceName(),
        targetDeviceId: extra?.targetDeviceId,
        trackId: extra?.trackId ?? null,
        trackTitle: extra?.trackTitle,
        positionSec: extra?.positionSec,
        sentAtMs: Date.now(),
      };
      const record = cmd as unknown as Record<string, unknown>;
      localBus.post('remote-cmd', record);
      supaChannel?.sendBroadcast('remote-cmd', record);
      return cmd;
    },
    approveQrSession: (rawInput, approverName, expectedSession) => {
      const res = validateAndApproveQrPairing({
        rawInput,
        approverName,
        expectedSession,
      });
      if (res.ok && res.approval) {
        const record = res.approval as unknown as Record<string, unknown>;
        localBus.post('qr-approved', record);
        supaChannel?.sendBroadcast('qr-approved', record);
        options.onQrApproved?.(res.approval);
      }
      return res;
    },
    close: () => {
      localBus.close();
      supaChannel?.close();
      supaChannel = null;
    },
  };
}

export { buildQrVisualMatrix, createQrLoginSession };
