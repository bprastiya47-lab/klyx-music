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
  const baseVoters = current && current.trackId === trackId ? current.voterIds : [];
  const hasVoted = baseVoters.includes(userId);
  const voterIds = hasVoted
    ? baseVoters.filter((id) => id !== userId)
    : [...baseVoters, userId];

  return {
    trackId,
    voterIds,
    requiredVotes,
    triggered: voterIds.length >= requiredVotes,
  };
}

/**
 * Adds or toggles an upvote on a shared queue item and sorts descending by votes (FIFO tiebreaker).
 */
export function upvoteQueueItem(
  queue: readonly LingkarQueueItem[],
  itemId: string,
  userId: string
): LingkarQueueItem[] {
  const next = queue.map((item) => {
    if (item.id !== itemId) return item;
    const hasVoted = item.votes.includes(userId);
    const votes = hasVoted ? item.votes.filter((v) => v !== userId) : [...item.votes, userId];
    return { ...item, votes };
  });
  return next.sort((a, b) => {
    if (b.votes.length !== a.votes.length) return b.votes.length - a.votes.length;
    return a.addedAtMs - b.addedAtMs;
  });
}

/**
 * Computes auto-ducked player volume (reduces volume by 35% when any voice peer is speaking).
 */
export function computeAutoDuckedVolume(baseVolume: number, anyPeerSpeaking: boolean): number {
  const safe = Math.max(0, Math.min(1, baseVolume));
  return anyPeerSpeaking ? Number((safe * 0.65).toFixed(3)) : safe;
}

export interface LingkarRoomClient {
  broadcastPlayback: (payload: LingkarPlaybackSyncPayload) => void;
  broadcastQueue: (queue: LingkarQueueItem[]) => void;
  broadcastVoteSkip: (state: LingkarVoteSkipState) => void;
  sendChat: (senderName: string, text: string) => { ok: boolean; error?: string };
  sendReaction: (emoji: string, senderName: string) => void;
  sendVoiceSignal: (signal: Record<string, unknown>) => void;
  updatePresence: (presence: LingkarMemberPresence) => void;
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
}): LingkarRoomClient {
  const handleIncomingEvent = (event: string, payload: Record<string, unknown>) => {
    if (event === 'playback-sync') {
      options.onPlaybackSync?.(payload as unknown as LingkarPlaybackSyncPayload);
    } else if (event === 'queue-sync' && Array.isArray(payload.queue)) {
      options.onQueueSync?.(payload.queue as LingkarQueueItem[]);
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
      options.onVoteSkip?.(payload as unknown as LingkarVoteSkipState);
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

  const channel: RealtimeChannelHandle = connectSupabaseRealtimeChannel({
    topic: `lingkar:${options.roomCode}`,
    presenceKey: options.self.userId,
    onStatusChange: (st) => {
      options.onStatus?.(st);
      if (st === 'connected') {
        channel.trackPresence(options.self as unknown as Record<string, unknown>);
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

  return {
    broadcastPlayback: (payload) => {
      const data = payload as unknown as Record<string, unknown>;
      channel.sendBroadcast('playback-sync', data);
      mirrorSend('playback-sync', data);
    },
    broadcastQueue: (queue) => {
      const data = { queue };
      channel.sendBroadcast('queue-sync', data);
      mirrorSend('queue-sync', data);
    },
    broadcastVoteSkip: (state) => {
      const data = state as unknown as Record<string, unknown>;
      channel.sendBroadcast('vote-skip', data);
      mirrorSend('vote-skip', data);
    },
    sendChat: (senderName, text) => {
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
      channel.sendBroadcast('voice-signal', signal);
      mirrorSend('voice-signal', signal);
    },
    updatePresence: (presence) => {
      channel.trackPresence(presence as unknown as Record<string, unknown>);
    },
    disconnect: () => {
      channel.close();
      try {
        localMirror?.close();
      } catch {
        // Ignore close error
      }
      localMirror = null;
    },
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
