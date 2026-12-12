import { BRAND } from '../../../brand/brand';
import type { Track } from '../../../types/music';
import { isIncognitoListeningEnabled } from '../dmAndStreak';
import type { SocialProfile, SupabaseSocialTransport } from './types';

export function createProfilesApi(transport: SupabaseSocialTransport) {
  const { supabaseFetch, isSupabaseConfigured } = transport;

  async function upsertOwnProfile(
    userId: string,
    payload: {
      username: string;
      display_name: string;
      avatar_url?: string | null;
      bio?: string;
      is_private?: boolean;
      current_track_json?: SocialProfile['current_track_json'];
    }
  ): Promise<{ data: SocialProfile | null; error: string | null }> {
    const cleanUser = payload.username
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .slice(0, 24);
    const safeUsername = cleanUser.length >= 3 ? cleanUser : `takt_${userId.slice(0, 6)}`;
    const body: Record<string, unknown> = {
      id: userId,
      username: safeUsername,
      display_name: payload.display_name.slice(0, 40) || `Pendengar ${BRAND.name}`,
      avatar_url: payload.avatar_url || null,
      current_track_json: isIncognitoListeningEnabled() ? null : (payload.current_track_json ?? null),
      updated_at: new Date().toISOString(),
    };
    if (typeof payload.bio === 'string') {
      body.bio = payload.bio.slice(0, 280);
    }
    if (typeof payload.is_private === 'boolean') {
      body.is_private = payload.is_private;
    }

    const res = await supabaseFetch<SocialProfile[]>('/rest/v1/profiles?on_conflict=id', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body,
    });
    return { data: res.data?.[0] || null, error: res.error };
  }

  async function updateListeningPresence(userId: string, track: Track | null): Promise<void> {
    if (!isSupabaseConfigured()) return;
    // Incognito Listening (Sesi Privat): never broadcast active track to friends
    if (isIncognitoListeningEnabled()) {
      await supabaseFetch(`/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        body: {
          current_track_json: null,
          updated_at: new Date().toISOString(),
        },
      });
      return;
    }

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

  async function searchProfiles(query: string): Promise<SocialProfile[]> {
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

  async function listFollows(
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

  async function followUser(followerId: string, targetUserId: string): Promise<boolean> {
    const res = await supabaseFetch('/rest/v1/follows', {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates',
      body: { follower_id: followerId, following_id: targetUserId },
    });
    return !res.error;
  }

  async function unfollowUser(followerId: string, targetUserId: string): Promise<boolean> {
    const res = await supabaseFetch(
      `/rest/v1/follows?follower_id=eq.${encodeURIComponent(followerId)}&following_id=eq.${encodeURIComponent(targetUserId)}`,
      { method: 'DELETE' }
    );
    return !res.error;
  }

  async function blockUserDb(blockerId: string, blockedId: string, reason = ''): Promise<boolean> {
    if (!blockerId || !blockedId || blockerId === blockedId) return false;
    const res = await supabaseFetch('/rest/v1/user_blocks', {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates',
      body: {
        blocker_id: blockerId,
        blocked_id: blockedId,
        reason: reason.slice(0, 160),
      },
    });
    return !res.error;
  }

  async function unblockUserDb(blockerId: string, blockedId: string): Promise<boolean> {
    if (!blockerId || !blockedId) return false;
    const res = await supabaseFetch(
      `/rest/v1/user_blocks?blocker_id=eq.${encodeURIComponent(blockerId)}&blocked_id=eq.${encodeURIComponent(blockedId)}`,
      { method: 'DELETE' }
    );
    return !res.error;
  }

  async function deleteOwnCloudProfileData(userId: string): Promise<{ ok: boolean; errors: string[] }> {
    if (!isSupabaseConfigured() || !userId) {
      return { ok: true, errors: [] };
    }
    const encoded = encodeURIComponent(userId);
    const errors: string[] = [];
    const steps: Array<[string, string]> = [
      ['music_notes', `/rest/v1/music_notes?author_id=eq.${encoded}`],
      ['follows', `/rest/v1/follows?follower_id=eq.${encoded}`],
      ['user_blocks', `/rest/v1/user_blocks?blocker_id=eq.${encoded}`],
      ['lingkar_queue_votes', `/rest/v1/lingkar_queue_votes?voter_id=eq.${encoded}`],
      ['profiles', `/rest/v1/profiles?id=eq.${encoded}`],
    ];
    for (const [label, path] of steps) {
      const res = await supabaseFetch(path, { method: 'DELETE' });
      if (res.error && res.status !== 404) {
        errors.push(`${label}: ${res.error}`);
      }
    }
    return { ok: errors.length === 0, errors };
  }

  return {
    upsertOwnProfile,
    updateListeningPresence,
    searchProfiles,
    listFollows,
    followUser,
    unfollowUser,
    blockUserDb,
    unblockUserDb,
    deleteOwnCloudProfileData,
  };
}
