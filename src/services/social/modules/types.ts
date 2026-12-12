import type { StreakTier } from '../dmAndStreak';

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
    positionSec?: number;
    isPlaying?: boolean;
  } | null;
  privacy_show_listening: boolean;
  is_private?: boolean;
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
  kind: 'track' | 'moment' | 'voice' | 'studio' | 'lingkar' | 'photo' | 'audio-file';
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
  voiceWaveform?: number[];
  photoDataUrl?: string;
  photoCaption?: string;
  audioDataUrl?: string;
  audioFileName?: string;
  audioMime?: string;
  audioDurationSec?: number;
  audioSizeBytes?: number;
  audioMode?: 'clip' | 'full';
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
  pin_hash?: string | null;
  created_at: string;
}

export interface SupabaseLingkarQueueVoteRow {
  room_code: string;
  item_id: string;
  voter_id: string;
  vote_kind: 'upvote' | 'skip';
  created_at: string;
}

export interface SupabaseFetchOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  prefer?: string;
  token?: string;
  env?: Record<string, string | undefined>;
}

export type SupabaseFetchFn = <T>(
  path: string,
  options?: SupabaseFetchOptions
) => Promise<{ data: T | null; error: string | null; status?: number }>;

export interface SupabaseSocialTransport {
  supabaseFetch: SupabaseFetchFn;
  isSupabaseConfigured: (env?: Record<string, string | undefined>) => boolean;
}
