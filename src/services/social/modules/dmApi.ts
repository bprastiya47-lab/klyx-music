import { computeStreakTier, isUserBlocked, sanitizeDmText } from '../dmAndStreak';
import type {
  DmAttachment,
  SupabaseDmMessageRow,
  SupabaseSocialTransport,
  SupabaseStreakRow,
} from './types';

export function createDmApi(transport: SupabaseSocialTransport) {
  const { supabaseFetch } = transport;

  async function getOrCreateDirectThread(selfId: string, peerId: string): Promise<string | null> {
    if (isUserBlocked(peerId)) return null;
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

  async function listThreadMessages(
    threadId: string,
    options?: { beforeCreatedAt?: string; limit?: number }
  ): Promise<SupabaseDmMessageRow[]> {
    const limit = Math.max(1, Math.min(100, options?.limit ?? 100));
    const cursorClause = options?.beforeCreatedAt
      ? `&created_at=lt.${encodeURIComponent(options.beforeCreatedAt)}&order=created_at.desc`
      : '&order=created_at.asc';
    const res = await supabaseFetch<SupabaseDmMessageRow[]>(
      `/rest/v1/dm_messages?select=*&thread_id=eq.${encodeURIComponent(threadId)}${cursorClause}&limit=${limit}`
    );
    const rows = res.data || [];
    return options?.beforeCreatedAt ? [...rows].reverse() : rows;
  }

  async function sendDirectMessage(params: {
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

  async function updateMessageReaction(
    messageId: string,
    reactions: Record<string, string>
  ): Promise<boolean> {
    const res = await supabaseFetch(`/rest/v1/dm_messages?id=eq.${encodeURIComponent(messageId)}`, {
      method: 'PATCH',
      body: { reactions },
    });
    return !res.error;
  }

  async function listUserStreaks(userId: string): Promise<SupabaseStreakRow[]> {
    const res = await supabaseFetch<SupabaseStreakRow[]>(
      `/rest/v1/streaks?select=*&or=(user_a.eq.${encodeURIComponent(userId)},user_b.eq.${encodeURIComponent(userId)})`
    );
    return res.data || [];
  }

  async function touchMutualStreak(
    userId1: string,
    userId2: string,
    useFreeze = false
  ): Promise<SupabaseStreakRow | null> {
    const [user_a, user_b] = userId1 < userId2 ? [userId1, userId2] : [userId2, userId1];
    const existing = await supabaseFetch<SupabaseStreakRow[]>(
      `/rest/v1/streaks?select=*&user_a=eq.${encodeURIComponent(user_a)}&user_b=eq.${encodeURIComponent(user_b)}`
    );
    const current = existing.data?.[0];
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const todayUtc = nowIso.slice(0, 10);

    let nextCount = 1;
    let longest = 1;
    let freezeRemaining = 1;

    if (current) {
      const lastDay = current.last_interaction_at.slice(0, 10);
      const diffDays = Math.round(
        (Date.parse(`${todayUtc}T00:00:00Z`) - Date.parse(`${lastDay}T00:00:00Z`)) / 86_400_000
      );
      const nextDayGraceDeadlineMs = Date.parse(`${lastDay}T00:00:00Z`) + 2 * 86_400_000 + 6 * 3_600_000;
      const withinSixHourGrace = diffDays === 2 && nowMs <= nextDayGraceDeadlineMs;

      freezeRemaining = current.freeze_remaining;
      if (diffDays === 0) {
        nextCount = current.current_count;
      } else if (diffDays === 1 || withinSixHourGrace) {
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

  return {
    getOrCreateDirectThread,
    listThreadMessages,
    sendDirectMessage,
    updateMessageReaction,
    listUserStreaks,
    touchMutualStreak,
  };
}
