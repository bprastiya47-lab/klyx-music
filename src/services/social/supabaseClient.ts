import { getOAuthToken } from '../auth/tokenVault';
import type { Track } from '../../types/music';
import { computeStreakTier, sanitizeDmText, type StreakTier } from './dmAndStreak';

/**
 * TAKT v4.4 Lightweight Zero-Dependency Supabase REST + Realtime WebSocket Client.
 * - Automatically activates when VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY are configured.
 * - Uses tokens strictly from tokenVault (S15) — NEVER stores tokens in localStorage.
 * - Enforces S17 plain-text sanitization before every DM/Note write.
 */

export interface SupabaseEnvConfig {
  url: string;
  anonKey: string;
}

export interface SocialProfile {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  current_track_json: {
    id: string;
    title: string;
    artist: string;
    artworkUrl?: string | null;
    videoId?: string;
  } | null;
  privacy_show_listening: boolean;
  updated_at: string;
}

export interface SupabaseMusicNoteRow {
  id: string;
  author_id: string;
  note_text: string;
  track_ref: {
    id: string;
    title: string;
    artist: string;
    artworkUrl?: string | null;
    videoId?: string;
    duration?: number;
  } | null;
  created_at: string;
  expires_at: string;
  author?: SocialProfile;
}

export interface DmAttachment {
  kind: 'track' | 'moment' | 'voice' | 'studio' | 'lingkar';
  track?: {
    id: string;
    title: string;
    artist: string;
    artworkUrl?: string | null;
    videoId?: string;
    duration?: number;
  };
  momentSec?: number;
  voiceDataUrl?: string;
  voiceDurationSec?: number;
  roomCode?: string;
  roomTitle?: string;
}

export interface SupabaseDmMessageRow {
  id: string;
  thread_id: string;
  sender_id: string;
  body: string | null;
  reply_to_id: string | null;
  reactions: Record<string, string>;
  attachment: DmAttachment | null;
  created_at: string;
}

export interface SupabaseStreakRow {
  id: string;
  user_a: string;
  user_b: string;
  current_count: number;
  longest_count: number;
  last_interaction_at: string;
  freeze_remaining: number;
  tier: StreakTier;
}

export interface SupabaseLingkarRoomRow {
  id: string;
  room_code: string;
  host_id: string;
  title: string;
  visibility: 'public' | 'mutual' | 'invite';
  state_json: Record<string, unknown>;
  queue_json: unknown[];
  voice_enabled: boolean;
  created_at: string;
}

export interface SupabaseSessionUser {
  id: string;
  email: string;
  accessToken: string;
}

export function getSupabaseConfig(
  env?: Record<string, string | undefined>
): SupabaseEnvConfig | null {
  const src =
    env ||
    (typeof import.meta !== 'undefined'
      ? (import.meta.env as Record<string, string | undefined>)
      : {});
  const url = src.VITE_SUPABASE_URL?.trim().replace(/\/+$/, '');
  const anonKey = src.VITE_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  if (!url.startsWith('https://')) return null;
  return { url, anonKey };
}

export function isSupabaseConfigured(env?: Record<string, string | undefined>): boolean {
  return getSupabaseConfig(env) !== null;
}

async function getAccessToken(): Promise<string | null> {
  try {
    const tok = await getOAuthToken('google');
    if (!tok || !tok.accessToken) return null;
    if (tok.expiresAtMs && tok.expiresAtMs < Date.now() - 10_000) return null;
    return tok.accessToken;
  } catch {
    return null;
  }
}

async function supabaseFetch<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    prefer?: string;
    token?: string;
  } = {}
): Promise<{ data: T | null; error: string | null }> {
  const cfg = getSupabaseConfig();
  if (!cfg) return { data: null, error: 'Layanan sosial belum dikonfigurasi.' };

  const token = options.token || (await getAccessToken());
  if (!token) return { data: null, error: 'Silakan masuk terlebih dahulu.' };

  const headers: Record<string, string> = {
    apikey: cfg.anonKey,
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.prefer) {
    headers.Prefer = options.prefer;
  }

  try {
    const res = await fetch(`${cfg.url}${path}`, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return { data: null, error: errText.slice(0, 180) || `HTTP ${res.status}` };
    }
    if (res.status === 204) return { data: null, error: null };
    const text = await res.text();
    if (!text) return { data: null, error: null };
    return { data: JSON.parse(text) as T, error: null };
  } catch {
    return { data: null, error: 'Koneksi ke server sosial terputus.' };
  }
}

export async function getSupabaseSession(): Promise<SupabaseSessionUser | null> {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  const token = await getAccessToken();
  if (!token) return null;

  const { data } = await supabaseFetch<{ id?: string; email?: string }>('/auth/v1/user', { token });
  if (!data?.id) return null;
  return {
    id: data.id,
    email: data.email || '',
    accessToken: token,
  };
}

export async function upsertOwnProfile(
  userId: string,
  payload: {
    username: string;
    display_name: string;
    avatar_url?: string | null;
    current_track_json?: SocialProfile['current_track_json'];
  }
): Promise<{ data: SocialProfile | null; error: string | null }> {
  const cleanUser = payload.username
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .slice(0, 24);
  const safeUsername = cleanUser.length >= 3 ? cleanUser : `takt_${userId.slice(0, 6)}`;
  const res = await supabaseFetch<SocialProfile[]>('/rest/v1/profiles?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=representation',
    body: {
      id: userId,
      username: safeUsername,
      display_name: payload.display_name.slice(0, 40) || 'Pendengar TAKT',
      avatar_url: payload.avatar_url || null,
      current_track_json: payload.current_track_json ?? null,
      updated_at: new Date().toISOString(),
    },
  });
  return { data: res.data?.[0] || null, error: res.error };
}

export async function updateListeningPresence(
  userId: string,
  track: Track | null
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  await supabaseFetch(`/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    body: {
      current_track_json: track
        ? {
            id: track.id,
            title: track.title,
            artist: track.artist,
            artworkUrl: track.artworkUrl,
            videoId: track.videoId,
          }
        : null,
      updated_at: new Date().toISOString(),
    },
  });
}

export async function searchProfiles(query: string): Promise<SocialProfile[]> {
  const clean = query.trim().replace(/^@/, '').replace(/[^a-zA-Z0-9_ ]/g, '').slice(0, 24);
  if (!clean) {
    const res = await supabaseFetch<SocialProfile[]>(
      '/rest/v1/profiles?select=*&order=updated_at.desc&limit=20'
    );
    return res.data || [];
  }
  const res = await supabaseFetch<SocialProfile[]>(
    `/rest/v1/profiles?select=*&or=(username.ilike.*${encodeURIComponent(clean)}*,display_name.ilike.*${encodeURIComponent(clean)}*)&limit=20`
  );
  return res.data || [];
}

export async function listFollows(
  userId: string
): Promise<{ followingIds: string[]; followerIds: string[]; mutualIds: string[] }> {
  const res = await supabaseFetch<Array<{ follower_id: string; following_id: string }>>(
    `/rest/v1/follows?select=follower_id,following_id&or=(follower_id.eq.${encodeURIComponent(userId)},following_id.eq.${encodeURIComponent(userId)})`
  );
  const rows = res.data || [];
  const following = new Set<string>();
  const followers = new Set<string>();
  for (const r of rows) {
    if (r.follower_id === userId) following.add(r.following_id);
    if (r.following_id === userId) followers.add(r.follower_id);
  }
  const mutualIds = [...following].filter((id) => followers.has(id));
  return {
    followingIds: [...following],
    followerIds: [...followers],
    mutualIds,
  };
}

export async function followUser(followerId: string, targetUserId: string): Promise<boolean> {
  const res = await supabaseFetch('/rest/v1/follows', {
    method: 'POST',
    prefer: 'resolution=ignore-duplicates',
    body: { follower_id: followerId, following_id: targetUserId },
  });
  return !res.error;
}

export async function unfollowUser(followerId: string, targetUserId: string): Promise<boolean> {
  const res = await supabaseFetch(
    `/rest/v1/follows?follower_id=eq.${encodeURIComponent(followerId)}&following_id=eq.${encodeURIComponent(targetUserId)}`,
    { method: 'DELETE' }
  );
  return !res.error;
}

export async function listActiveMusicNotes(): Promise<SupabaseMusicNoteRow[]> {
  const nowIso = new Date().toISOString();
  const res = await supabaseFetch<SupabaseMusicNoteRow[]>(
    `/rest/v1/music_notes?select=*,author:profiles(*)&expires_at=gt.${encodeURIComponent(nowIso)}&order=created_at.desc&limit=30`
  );
  return res.data || [];
}

export async function publishMusicNote(
  authorId: string,
  rawText: string,
  track?: Track | null
): Promise<{ ok: boolean; note?: SupabaseMusicNoteRow; error?: string }> {
  const checked = sanitizeDmText(rawText, 100);
  if (!checked.ok) return { ok: false, error: checked.reason };

  const res = await supabaseFetch<SupabaseMusicNoteRow[]>('/rest/v1/music_notes', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      author_id: authorId,
      note_text: checked.text,
      track_ref: track
        ? {
            id: track.id,
            title: track.title,
            artist: track.artist,
            artworkUrl: track.artworkUrl,
            videoId: track.videoId,
            duration: track.duration,
          }
        : null,
      expires_at: new Date(Date.now() + 24 * 3600_000).toISOString(),
    },
  });
  if (res.error) return { ok: false, error: res.error };
  return { ok: true, note: res.data?.[0] };
}

export async function getOrCreateDirectThread(
  selfId: string,
  peerId: string
): Promise<string | null> {
  const myMemberships = await supabaseFetch<Array<{ thread_id: string }>>(
    `/rest/v1/dm_members?select=thread_id&user_id=eq.${encodeURIComponent(selfId)}`
  );
  const threadIds = (myMemberships.data || []).map((m) => m.thread_id);
  if (threadIds.length > 0) {
    const peerCheck = await supabaseFetch<Array<{ thread_id: string }>>(
      `/rest/v1/dm_members?select=thread_id&user_id=eq.${encodeURIComponent(peerId)}&thread_id=in.(${threadIds.join(',')})`
    );
    if (peerCheck.data && peerCheck.data.length > 0) {
      return peerCheck.data[0].thread_id;
    }
  }

  const created = await supabaseFetch<Array<{ id: string }>>('/rest/v1/dm_threads', {
    method: 'POST',
    prefer: 'return=representation',
    body: {},
  });
  const newThreadId = created.data?.[0]?.id;
  if (!newThreadId) return null;

  await supabaseFetch('/rest/v1/dm_members', {
    method: 'POST',
    body: [
      { thread_id: newThreadId, user_id: selfId },
      { thread_id: newThreadId, user_id: peerId },
    ],
  });
  return newThreadId;
}

export async function listThreadMessages(threadId: string): Promise<SupabaseDmMessageRow[]> {
  const res = await supabaseFetch<SupabaseDmMessageRow[]>(
    `/rest/v1/dm_messages?select=*&thread_id=eq.${encodeURIComponent(threadId)}&order=created_at.asc&limit=100`
  );
  return res.data || [];
}

export async function sendDirectMessage(params: {
  threadId: string;
  senderId: string;
  body: string;
  replyToId?: string | null;
  attachment?: DmAttachment | null;
}): Promise<{ ok: boolean; message?: SupabaseDmMessageRow; error?: string }> {
  const hasAttachment = Boolean(params.attachment);
  let cleanBody = '';
  if (params.body.trim().length > 0) {
    const checked = sanitizeDmText(params.body, 1000);
    if (!checked.ok) return { ok: false, error: checked.reason };
    cleanBody = checked.text;
  } else if (!hasAttachment) {
    return { ok: false, error: 'Pesan kosong.' };
  }

  const res = await supabaseFetch<SupabaseDmMessageRow[]>('/rest/v1/dm_messages', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      thread_id: params.threadId,
      sender_id: params.senderId,
      body: cleanBody || null,
      reply_to_id: params.replyToId || null,
      attachment: params.attachment || null,
    },
  });
  if (res.error) return { ok: false, error: res.error };
  return { ok: true, message: res.data?.[0] };
}

export async function updateMessageReaction(
  messageId: string,
  reactions: Record<string, string>
): Promise<boolean> {
  const res = await supabaseFetch(`/rest/v1/dm_messages?id=eq.${encodeURIComponent(messageId)}`, {
    method: 'PATCH',
    body: { reactions },
  });
  return !res.error;
}

export async function listUserStreaks(userId: string): Promise<SupabaseStreakRow[]> {
  const res = await supabaseFetch<SupabaseStreakRow[]>(
    `/rest/v1/streaks?select=*&or=(user_a.eq.${encodeURIComponent(userId)},user_b.eq.${encodeURIComponent(userId)})`
  );
  return res.data || [];
}

export async function touchMutualStreak(
  userId1: string,
  userId2: string,
  useFreeze = false
): Promise<SupabaseStreakRow | null> {
  const [user_a, user_b] = userId1 < userId2 ? [userId1, userId2] : [userId2, userId1];
  const existing = await supabaseFetch<SupabaseStreakRow[]>(
    `/rest/v1/streaks?select=*&user_a=eq.${encodeURIComponent(user_a)}&user_b=eq.${encodeURIComponent(user_b)}`
  );
  const current = existing.data?.[0];
  const nowIso = new Date().toISOString();
  const todayUtc = nowIso.slice(0, 10);

  let nextCount = 1;
  let longest = 1;
  let freezeRemaining = 1;

  if (current) {
    const lastDay = current.last_interaction_at.slice(0, 10);
    const diffDays = Math.round(
      (Date.parse(`${todayUtc}T00:00:00Z`) - Date.parse(`${lastDay}T00:00:00Z`)) / 86_400_000
    );
    freezeRemaining = current.freeze_remaining;
    if (diffDays === 0) {
      nextCount = current.current_count;
    } else if (diffDays === 1) {
      nextCount = current.current_count + 1;
    } else if ((diffDays === 2 || useFreeze) && freezeRemaining > 0) {
      freezeRemaining -= 1;
      nextCount = Math.max(1, current.current_count + 1);
    } else {
      nextCount = 1;
    }
    longest = Math.max(current.longest_count, nextCount);
  }

  const tier = computeStreakTier(nextCount);
  const saved = await supabaseFetch<SupabaseStreakRow[]>(
    '/rest/v1/streaks?on_conflict=user_a,user_b',
    {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: {
        user_a,
        user_b,
        current_count: nextCount,
        longest_count: longest,
        last_interaction_at: nowIso,
        freeze_remaining: freezeRemaining,
        tier,
      },
    }
  );
  return saved.data?.[0] || null;
}

export async function createLingkarRoomDb(params: {
  roomCode: string;
  hostId: string;
  title: string;
  visibility: 'public' | 'mutual' | 'invite';
}): Promise<SupabaseLingkarRoomRow | null> {
  const res = await supabaseFetch<SupabaseLingkarRoomRow[]>('/rest/v1/lingkar_rooms', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      room_code: params.roomCode,
      host_id: params.hostId,
      title: params.title.slice(0, 60) || 'Lingkar Dengar Bareng',
      visibility: params.visibility,
      voice_enabled: true,
    },
  });
  return res.data?.[0] || null;
}

export async function listPublicLingkarRooms(): Promise<SupabaseLingkarRoomRow[]> {
  const res = await supabaseFetch<SupabaseLingkarRoomRow[]>(
    '/rest/v1/lingkar_rooms?select=*&order=updated_at.desc&limit=15'
  );
  return res.data || [];
}

// ============================================================================
// SUPABASE REALTIME PHOENIX WEBSOCKET CHANNEL (Broadcast + Presence)
// ============================================================================

export interface RealtimeChannelHandle {
  sendBroadcast: (event: string, payload: Record<string, unknown>) => void;
  trackPresence: (state: Record<string, unknown>) => void;
  close: () => void;
}

export function connectSupabaseRealtimeChannel(options: {
  topic: string;
  presenceKey: string;
  onBroadcast?: (event: string, payload: Record<string, unknown>) => void;
  onPresenceSync?: (members: Array<Record<string, unknown>>) => void;
  onStatusChange?: (status: 'connecting' | 'connected' | 'offline') => void;
}): RealtimeChannelHandle {
  const cfg = getSupabaseConfig();
  if (!cfg || typeof WebSocket === 'undefined') {
    options.onStatusChange?.('offline');
    return {
      sendBroadcast: () => {},
      trackPresence: () => {},
      close: () => {},
    };
  }

  options.onStatusChange?.('connecting');
  const wsBase = cfg.url.replace(/^https:\/\//, 'wss://');
  const wsUrl = `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(cfg.anonKey)}&vsn=1.0.0`;
  const fullTopic = `realtime:${options.topic}`;

  let ws: WebSocket | null = null;
  let heartbeatTimer: number | null = null;
  let refCounter = 1;
  let closed = false;
  let presenceMap: Record<string, Array<Record<string, unknown>>> = {};

  const emitPresenceList = () => {
    const list: Array<Record<string, unknown>> = [];
    for (const metas of Object.values(presenceMap)) {
      if (metas.length > 0) list.push(metas[0]);
    }
    options.onPresenceSync?.(list);
  };

  const sendFrame = (topic: string, event: string, payload: Record<string, unknown>) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ topic, event, payload, ref: String(refCounter++) }));
  };

  try {
    ws = new WebSocket(wsUrl);
    ws.onopen = () => {
      if (closed) {
        ws?.close();
        return;
      }
      sendFrame(fullTopic, 'phx_join', {
        config: {
          broadcast: { self: false, ack: false },
          presence: { key: options.presenceKey },
        },
      });
      options.onStatusChange?.('connected');
      heartbeatTimer = window.setInterval(() => {
        sendFrame('phoenix', 'heartbeat', {});
      }, 25_000);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as {
          event?: string;
          payload?: Record<string, unknown>;
        };
        if (msg.event === 'broadcast' && msg.payload) {
          const bEvent = String(msg.payload.event || '');
          const bPayload = (msg.payload.payload as Record<string, unknown>) || {};
          if (bEvent) options.onBroadcast?.(bEvent, bPayload);
        } else if (msg.event === 'presence_state' && msg.payload) {
          const nextMap: Record<string, Array<Record<string, unknown>>> = {};
          for (const [k, val] of Object.entries(msg.payload)) {
            const metas = (val as { metas?: Array<Record<string, unknown>> })?.metas;
            if (Array.isArray(metas)) nextMap[k] = metas;
          }
          presenceMap = nextMap;
          emitPresenceList();
        } else if (msg.event === 'presence_diff' && msg.payload) {
          const joins = (msg.payload.joins as Record<string, { metas?: Array<Record<string, unknown>> }>) || {};
          const leaves = (msg.payload.leaves as Record<string, unknown>) || {};
          for (const k of Object.keys(leaves)) delete presenceMap[k];
          for (const [k, val] of Object.entries(joins)) {
            if (Array.isArray(val?.metas)) presenceMap[k] = val.metas;
          }
          emitPresenceList();
        }
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onclose = () => {
      if (heartbeatTimer !== null) {
        window.clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      if (!closed) options.onStatusChange?.('offline');
    };

    ws.onerror = () => {
      options.onStatusChange?.('offline');
    };
  } catch {
    options.onStatusChange?.('offline');
  }

  return {
    sendBroadcast: (event, payload) => {
      sendFrame(fullTopic, 'broadcast', { type: 'broadcast', event, payload });
    },
    trackPresence: (state) => {
      sendFrame(fullTopic, 'presence', { type: 'presence', event: 'track', payload: state });
    },
    close: () => {
      closed = true;
      if (heartbeatTimer !== null) {
        window.clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      try {
        ws?.close();
      } catch {
        // Ignore
      }
    },
  };
}
