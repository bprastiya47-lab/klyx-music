import type {
  SupabaseLingkarQueueVoteRow,
  SupabaseLingkarRoomRow,
  SupabaseSocialTransport,
} from './types';

export function createLingkarApi(transport: SupabaseSocialTransport) {
  const { supabaseFetch } = transport;

  async function createLingkarRoomDb(params: {
    roomCode: string;
    hostId: string;
    title: string;
    visibility: 'public' | 'mutual' | 'invite';
    pinHash?: string | null;
  }): Promise<SupabaseLingkarRoomRow | null> {
    const body: Record<string, unknown> = {
      room_code: params.roomCode,
      host_id: params.hostId,
      title: params.title.slice(0, 60) || 'Lingkar Dengar Bareng',
      visibility: params.visibility,
      voice_enabled: true,
    };
    if (params.pinHash) {
      body.pin_hash = params.pinHash;
    }
    const res = await supabaseFetch<SupabaseLingkarRoomRow[]>('/rest/v1/lingkar_rooms', {
      method: 'POST',
      prefer: 'return=representation',
      body,
    });
    return res.data?.[0] || null;
  }

  async function listPublicLingkarRooms(): Promise<SupabaseLingkarRoomRow[]> {
    const res = await supabaseFetch<SupabaseLingkarRoomRow[]>(
      '/rest/v1/lingkar_rooms?select=*&order=updated_at.desc&limit=15'
    );
    return res.data || [];
  }

  async function castLingkarQueueVoteDb(params: {
    roomCode: string;
    itemId: string;
    voterId: string;
    voteKind?: 'upvote' | 'skip';
  }): Promise<{ ok: boolean; error: string | null }> {
    const res = await supabaseFetch<SupabaseLingkarQueueVoteRow[]>('/rest/v1/lingkar_queue_votes', {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates',
      body: {
        room_code: params.roomCode,
        item_id: params.itemId.slice(0, 128),
        voter_id: params.voterId,
        vote_kind: params.voteKind || 'upvote',
      },
    });
    return { ok: !res.error, error: res.error };
  }

  return {
    createLingkarRoomDb,
    listPublicLingkarRooms,
    castLingkarQueueVoteDb,
  };
}
