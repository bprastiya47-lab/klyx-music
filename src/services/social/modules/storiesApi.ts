import type { Track } from '../../../types/music';
import { sanitizeDmText } from '../dmAndStreak';
import type { SupabaseMusicNoteRow, SupabaseSocialTransport } from './types';

export function createStoriesApi(transport: SupabaseSocialTransport) {
  const { supabaseFetch } = transport;

  async function listActiveMusicNotes(): Promise<SupabaseMusicNoteRow[]> {
    const nowIso = new Date().toISOString();
    const res = await supabaseFetch<SupabaseMusicNoteRow[]>(
      `/rest/v1/music_notes?select=*,author:profiles(*)&expires_at=gt.${encodeURIComponent(nowIso)}&order=created_at.desc&limit=30`
    );
    return res.data || [];
  }

  async function publishMusicNote(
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

  return {
    listActiveMusicNotes,
    publishMusicNote,
  };
}
