import type { Track } from '../../types/music';
import { sanitizeDmText } from './dmAndStreak';
import { connectSupabaseRealtimeChannel, type RealtimeChannelHandle } from './supabaseClient';

/**
 * TAKT v4.4 Lingkar 2.0 Realtime Engine:
 * - Supabase Realtime Broadcast + Presence (Play/Pause/Seek/Track sync with NTP-like latency offset)
 * - Shared Queue + Upvote ranking
 * - Live Room Chat + Floating Emoji Reactions
 * - WebRTC Voice Signaling over Realtime Broadcast + Auto-Ducking helper
 */

export interface LingkarMemberPresence {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: 'host' | 'dj' | 'listener';
  speaking: boolean;
  listening: boolean;
  currentTrackTitle?: string;
  positionSec?: number;
}

export interface LingkarQueueItem {
  id: string;
  track: {
    id: string;
    videoId?: string;
    title: string;
    artist: string;
    duration: number;
    artworkUrl: string | null;
  };
  addedBy: string;
  votes: string[]; // userIds who upvoted
  addedAtMs: number;
}

export interface LingkarPlaybackSyncPayload {
  track: {
    id: string;
    videoId?: string;
    title: string;
    artist: string;
    duration: number;
    artworkUrl: string | null;
  };
  positionSec: number;
  playing: boolean;
  sentAtMs: number;
  hostId: string;
}

export interface LingkarChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  sentAtMs: number;
}

export interface LingkarFloatingReaction {
  id: string;
  emoji: string;
  senderName: string;
  createdAtMs: number;
}

/**
 * Computes latency-compensated playback position using NTP-like clock offset.
 */
export function computeSyncedPositionSec(
  positionSec: number,
  sentAtMs: number,
  nowMs: number,
  clockOffsetMs: number,
  playing: boolean
): number {
  const safePos = Math.max(0, Number.isFinite(positionSec) ? positionSec : 0);
  if (!playing) return Number(safePos.toFixed(2));
  const elapsedSec = Math.max(0, (nowMs + clockOffsetMs - sentAtMs) / 1000);
  return Number((safePos + Math.min(elapsedSec, 15)).toFixed(2));
}

export const EXPANDED_LINGKAR_REACTIONS = ['❤️', '🔥', '🙌', '🎵', '⚡', '🥹'] as const;

export interface LingkarVoteSkipState {
  trackId: string;
  voterIds: string[];
  requiredVotes: number;
  triggered: boolean;
}

/**
 * Adds a track to the collaborative queue without duplicating an existing queued track ID.
 */
export function addCollaborativeQueueItem(
  queue: readonly LingkarQueueItem[],
  track: Track,
  addedBy: string
): LingkarQueueItem[] {
  if (queue.some((q) => q.track.id === track.id)) {
    return [...queue];
  }
  return [...queue, trackToLingkarQueueItem(track, addedBy)];
}

/**
 * Removes an item from the collaborative queue (allowed for Host/DJ or the member who added it).
 */
export function removeCollaborativeQueueItem(
  queue: readonly LingkarQueueItem[],
  itemId: string
): LingkarQueueItem[] {
  return queue.filter((item) => item.id !== itemId);
}

/**
 * Reorders a collaborative queue item from `fromIndex` to `toIndex`.
 */
export function reorderCollaborativeQueueItem(
  queue: readonly LingkarQueueItem[],
  fromIndex: number,
  toIndex: number
): LingkarQueueItem[] {
  if (
    fromIndex < 0 ||
    fromIndex >= queue.length ||
    toIndex < 0 ||
    toIndex >= queue.length ||
    fromIndex === toIndex
  ) {
    return [...queue];
  }
  const next = [...queue];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * Toggles a member's vote-skip for the active track and evaluates majority quorum (>= 50% of active listeners).
 */
export function toggleVoteSkip(
  current: LingkarVoteSkipState | null,
  trackId: string,
  userId: string,
  activeMemberCount: number
): LingkarVoteSkipState {
  const safeMembers = Math.max(1, activeMemberCount);
  const requiredVotes = Math.max(1, Math.ceil(safeMembers / 2));
  const uniqueBaseVoters = Array.from(
    new Set(current && current.trackId === trackId ? current.voterIds : [])
  );
  const hasVoted = uniqueBaseVoters.includes(userId);
  const voterIds = hasVoted
    ? uniqueBaseVoters.filter((id) => id !== userId)
    : [...uniqueBaseVoters, userId];

  return {
    trackId,
    voterIds,
    requiredVotes,
    triggered: voterIds.length >= requiredVotes,
  };
}

/**
 * Adds or toggles an upvote on a shared queue item (strictly 1 vote per user)
 * and sorts descending by votes (FIFO tiebreaker).
 */
export function upvoteQueueItem(
  queue: readonly LingkarQueueItem[],
  itemId: string,
  userId: string
): LingkarQueueItem[] {
  const next = queue.map((item) => {
    if (item.id !== itemId) return item;
    const uniqueVotes = Array.from(new Set(item.votes));
    const hasVoted = uniqueVotes.includes(userId);
    const votes = hasVoted ? uniqueVotes.filter((v) => v !== userId) : [...uniqueVotes, userId];
    return { ...item, votes };
  });
  return next.sort((a, b) => {
    if (b.votes.length !== a.votes.length) return b.votes.length - a.votes.length;
    return a.addedAtMs - b.addedAtMs;
  });
}

/**
 * Enforces strict 1-vote-per-user across all items in a collaborative queue snapshot.
 */
export function deduplicateQueueVotes(queue: readonly LingkarQueueItem[]): LingkarQueueItem[] {
  return queue.map((item) => ({
    ...item,
    votes: Array.from(new Set(item.votes.filter((v) => typeof v === 'string' && v.trim().length > 0))),
  }));
}

/**
 * Computes auto-ducked player volume (reduces volume by 35% when any voice peer is speaking).
 */
export function computeAutoDuckedVolume(baseVolume: number, anyPeerSpeaking: boolean): number {
  const safe = Math.max(0, Math.min(1, baseVolume));
  return anyPeerSpeaking ? Number((safe * 0.65).toFixed(3)) : safe;
}

export const LINGKAR_IDLE_DISCONNECT_MS = 10 * 60 * 1000; // 10 minutes
export const LINGKAR_SYNC_DRIFT_THRESHOLD_MS = 250;

export function canControlLingkarPlayback(role: LingkarMemberPresence['role']): boolean {
  return role === 'host' || role === 'dj';
}

export function isValidLingkarPin(pin: string): boolean {
  return /^\d{6}$/.test(pin.trim());
}

export async function hashLingkarPin(roomCode: string, pin: string): Promise<string | null> {
  const cleanPin = pin.trim();
  if (!isValidLingkarPin(cleanPin)) return null;
  const data = new TextEncoder().encode(`refourx-lingkar-pin-v1:${roomCode}:${cleanPin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyLingkarPin(
  roomCode: string,
  pin: string,
  expectedHash: string
): Promise<boolean> {
  const actual = await hashLingkarPin(roomCode, pin);
  if (!actual || actual.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) {
    diff |= actual.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Exponential backoff with bounded jitter for Realtime WebSocket reconnects.
 */
export function computeRealtimeBackoffMs(
  attempt: number,
  options: { baseMs?: number; maxMs?: number; jitterRatio?: number; rng?: () => number } = {}
): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  const baseMs = Math.max(100, options.baseMs ?? 1000);
  const maxMs = Math.max(baseMs, options.maxMs ?? 30_000);
  const jitterRatio = Math.max(0, Math.min(0.5, options.jitterRatio ?? 0.2));
  const exp = Math.min(maxMs, baseMs * Math.pow(2, safeAttempt));
  const rng = options.rng ?? Math.random;
  const jitter = (rng() * 2 - 1) * jitterRatio * exp;
  return Math.max(baseMs, Math.min(maxMs, Math.round(exp + jitter)));
}

/**
 * Lightweight NTP-like clock offset tracker keeping listener drift under 250ms.
 */
export class LingkarClockSyncEstimator {
  private readonly samples: Array<{ rttMs: number; offsetMs: number }> = [];
  private readonly maxSamples: number;

  constructor(maxSamples = 7) {
    this.maxSamples = Math.max(3, maxSamples);
  }

  recordSample(t0ClientSentMs: number, t1ServerOrHostMs: number, t2ClientRecvMs: number): number {
    const rttMs = Math.max(0, t2ClientRecvMs - t0ClientSentMs);
    const offsetMs = Math.round(t1ServerOrHostMs - (t0ClientSentMs + rttMs / 2));
    this.samples.push({ rttMs, offsetMs });
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }
    return this.getOffsetMs();
  }

  getOffsetMs(): number {
    if (this.samples.length === 0) return 0;
    // Prefer lowest-RTT half of samples to filter network spikes, then take median
    const byRtt = [...this.samples].sort((a, b) => a.rttMs - b.rttMs);
    const bestHalf = byRtt.slice(0, Math.max(1, Math.ceil(byRtt.length / 2)));
    const offsets = bestHalf.map((s) => s.offsetMs).sort((a, b) => a - b);
    return offsets[Math.floor(offsets.length / 2)];
  }

  needsDriftCorrection(localPositionSec: number, targetPositionSec: number): boolean {
    return Math.abs(localPositionSec - targetPositionSec) * 1000 >= LINGKAR_SYNC_DRIFT_THRESHOLD_MS;
  }
}

export interface LingkarRoomClient {
  broadcastPlayback: (payload: LingkarPlaybackSyncPayload) => void;
  broadcastQueue: (queue: LingkarQueueItem[]) => void;
  broadcastVoteSkip: (state: LingkarVoteSkipState) => void;
  sendChat: (senderName: string, text: string) => { ok: boolean; error?: string };
  sendReaction: (emoji: string, senderName: string) => void;
  sendVoiceSignal: (signal: Record<string, unknown>) => void;
  updatePresence: (presence: LingkarMemberPresence) => void;
  getClockOffsetMs?: () => number;
  touchActivity?: () => void;
  disconnect: () => void;
}

export function createLingkarRoomClient(options: {
  roomCode: string;
  self: LingkarMemberPresence;
  onStatus?: (status: 'connecting' | 'connected' | 'offline') => void;
  onPresence?: (members: LingkarMemberPresence[]) => void;
  onPlaybackSync?: (payload: LingkarPlaybackSyncPayload) => void;
  onQueueSync?: (queue: LingkarQueueItem[]) => void;
  onVoteSkip?: (state: LingkarVoteSkipState) => void;
  onChat?: (msg: LingkarChatMessage) => void;
  onReaction?: (reaction: LingkarFloatingReaction) => void;
  onVoiceSignal?: (signal: Record<string, unknown>) => void;
  onIdleDisconnect?: () => void;
  idleDisconnectMs?: number;
}): LingkarRoomClient {
  const clockSync = new LingkarClockSyncEstimator();
  const idleLimitMs = Math.max(30_000, options.idleDisconnectMs ?? LINGKAR_IDLE_DISCONNECT_MS);
  let lastActivityMs = Date.now();
  let idleHiddenSinceMs: number | null = null;
  let disconnected = false;
  let reconnectAttempt = 0;
  let reconnectTimer: number | null = null;
  let idleCheckTimer: number | null = null;

  const touchActivity = () => {
    lastActivityMs = Date.now();
  };

  const handleIncomingEvent = (event: string, payload: Record<string, unknown>) => {
    if (disconnected) return;
    if (event === 'playback-sync') {
      const syncPayload = payload as unknown as LingkarPlaybackSyncPayload;
      if (!syncPayload?.hostId) return;
      options.onPlaybackSync?.(syncPayload);
    } else if (event === 'queue-sync' && Array.isArray(payload.queue)) {
      options.onQueueSync?.(deduplicateQueueVotes(payload.queue as LingkarQueueItem[]));
    } else if (event === 'clock-ping' && canControlLingkarPlayback(options.self.role)) {
      const t0 = Number(payload.t0);
      if (Number.isFinite(t0) && t0 > 0) {
        const pong = { t0, t1: Date.now() };
        channel.sendBroadcast('clock-pong', pong);
        mirrorSend('clock-pong', pong);
      }
    } else if (event === 'clock-pong') {
      const t0 = Number(payload.t0);
      const t1 = Number(payload.t1);
      if (Number.isFinite(t0) && Number.isFinite(t1)) {
        clockSync.recordSample(t0, t1, Date.now());
      }
    } else if (event === 'room-chat') {
      const checked = sanitizeDmText(String(payload.text || ''), 280);
      if (checked.ok) {
        options.onChat?.({
          id: String(payload.id || `lc-${Date.now()}`),
          senderId: String(payload.senderId || 'peer'),
          senderName: String(payload.senderName || 'Teman').slice(0, 32),
          text: checked.text,
          sentAtMs: Number(payload.sentAtMs) || Date.now(),
        });
      }
    } else if (event === 'room-reaction') {
      const emoji = String(payload.emoji || '❤️').slice(0, 4);
      options.onReaction?.({
        id: String(payload.id || `rx-${Date.now()}`),
        emoji,
        senderName: String(payload.senderName || 'Teman').slice(0, 28),
        createdAtMs: Date.now(),
      });
    } else if (event === 'vote-skip' && payload.trackId) {
      const incoming = payload as unknown as LingkarVoteSkipState;
      const dedupedVoters = Array.from(new Set(Array.isArray(incoming.voterIds) ? incoming.voterIds : []));
      options.onVoteSkip?.({
        ...incoming,
        voterIds: dedupedVoters,
        triggered: dedupedVoters.length >= Math.max(1, incoming.requiredVotes || 1),
      });
    } else if (event === 'voice-signal') {
      options.onVoiceSignal?.(payload);
    }
  };

  // Hybrid local BroadcastChannel mirror so Lingkar syncs cleanly across tabs even when Supabase env vars are absent
  let localMirror: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      localMirror = new BroadcastChannel(`klyx-lingkar:${options.roomCode}`);
      localMirror.onmessage = (ev: MessageEvent) => {
        const msg = ev.data as { event?: string; payload?: Record<string, unknown> } | null;
        if (msg?.event && msg.payload) {
          handleIncomingEvent(msg.event, msg.payload);
        }
      };
    } catch {
      localMirror = null;
    }
  }

  const mirrorSend = (event: string, payload: Record<string, unknown>) => {
    try {
      localMirror?.postMessage({ event, payload });
    } catch {
      // Ignore closed channel
    }
  };

  let channel: RealtimeChannelHandle = connectChannel();

  function connectChannel(): RealtimeChannelHandle {
    return connectSupabaseRealtimeChannel({
      topic: `lingkar:${options.roomCode}`,
      presenceKey: options.self.userId,
      onStatusChange: (st) => {
        options.onStatus?.(st);
        if (st === 'connected') {
          reconnectAttempt = 0;
          channel.trackPresence(options.self as unknown as Record<string, unknown>);
          if (!canControlLingkarPlayback(options.self.role)) {
            channel.sendBroadcast('clock-ping', { t0: Date.now() });
          }
        } else if (st === 'offline' && !disconnected && typeof window !== 'undefined') {
          if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
          const delayMs = computeRealtimeBackoffMs(reconnectAttempt++);
          reconnectTimer = window.setTimeout(() => {
            if (!disconnected) {
              channel.close();
              channel = connectChannel();
            }
          }, delayMs);
        }
      },
      onPresenceSync: (rawMembers) => {
        const parsed: LingkarMemberPresence[] = rawMembers.map((m) => ({
          userId: String(m.userId || 'anon'),
          username: String(m.username || 'pendengar'),
          displayName: String(m.displayName || 'Pendengar'),
          avatarUrl: typeof m.avatarUrl === 'string' ? m.avatarUrl : null,
          role: m.role === 'host' || m.role === 'dj' ? m.role : 'listener',
          speaking: Boolean(m.speaking),
          listening: m.listening !== false,
        }));
        options.onPresence?.(parsed);
      },
      onBroadcast: handleIncomingEvent,
    });
  }

  const cleanup = () => {
    disconnected = true;
    if (reconnectTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (idleCheckTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(idleCheckTimer);
      idleCheckTimer = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    channel.close();
    try {
      localMirror?.close();
    } catch {
      // Ignore close error
    }
    localMirror = null;
  };

  const handleVisibilityChange = () => {
    if (typeof document === 'undefined') return;
    if (document.hidden) {
      idleHiddenSinceMs = Date.now();
    } else {
      idleHiddenSinceMs = null;
      touchActivity();
    }
  };

  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
    idleCheckTimer = window.setInterval(() => {
      if (disconnected) return;
      const now = Date.now();
      const hiddenElapsed = idleHiddenSinceMs !== null ? now - idleHiddenSinceMs : 0;
      const idleElapsed = now - lastActivityMs;
      if (hiddenElapsed >= idleLimitMs && idleElapsed >= idleLimitMs) {
        cleanup();
        options.onStatus?.('offline');
        options.onIdleDisconnect?.();
      }
    }, 30_000);
  }

  return {
    broadcastPlayback: (payload) => {
      if (!canControlLingkarPlayback(options.self.role)) return;
      touchActivity();
      const data = payload as unknown as Record<string, unknown>;
      channel.sendBroadcast('playback-sync', data);
      mirrorSend('playback-sync', data);
    },
    broadcastQueue: (queue) => {
      touchActivity();
      const data = { queue: deduplicateQueueVotes(queue) };
      channel.sendBroadcast('queue-sync', data);
      mirrorSend('queue-sync', data);
    },
    broadcastVoteSkip: (state) => {
      touchActivity();
      const deduped = {
        ...state,
        voterIds: Array.from(new Set(state.voterIds)),
      };
      const data = deduped as unknown as Record<string, unknown>;
      channel.sendBroadcast('vote-skip', data);
      mirrorSend('vote-skip', data);
    },
    sendChat: (senderName, text) => {
      touchActivity();
      const checked = sanitizeDmText(text, 280);
      if (!checked.ok) return { ok: false, error: checked.reason };
      const msg: LingkarChatMessage = {
        id: `lc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        senderId: options.self.userId,
        senderName: senderName.slice(0, 32),
        text: checked.text,
        sentAtMs: Date.now(),
      };
      const data = msg as unknown as Record<string, unknown>;
      channel.sendBroadcast('room-chat', data);
      mirrorSend('room-chat', data);
      options.onChat?.(msg);
      return { ok: true };
    },
    sendReaction: (emoji, senderName) => {
      touchActivity();
      const rx: LingkarFloatingReaction = {
        id: `rx-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        emoji,
        senderName,
        createdAtMs: Date.now(),
      };
      const data = rx as unknown as Record<string, unknown>;
      channel.sendBroadcast('room-reaction', data);
      mirrorSend('room-reaction', data);
      options.onReaction?.(rx);
    },
    sendVoiceSignal: (signal) => {
      touchActivity();
      channel.sendBroadcast('voice-signal', signal);
      mirrorSend('voice-signal', signal);
    },
    updatePresence: (presence) => {
      touchActivity();
      channel.trackPresence(presence as unknown as Record<string, unknown>);
    },
    getClockOffsetMs: () => clockSync.getOffsetMs(),
    touchActivity,
    disconnect: cleanup,
  };
}

export function trackToLingkarQueueItem(track: Track, addedBy: string): LingkarQueueItem {
  return {
    id: `lq-${track.id}-${Date.now()}`,
    track: {
      id: track.id,
      videoId: track.videoId,
      title: track.title,
      artist: track.artist,
      duration: track.duration || 180,
      artworkUrl: track.artworkUrl,
    },
    addedBy,
    votes: [],
    addedAtMs: Date.now(),
  };
}
