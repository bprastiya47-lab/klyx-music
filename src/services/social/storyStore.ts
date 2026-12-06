/**
 * KLYX Playable Song-Clip Stories Store.
 * Persists user & community Song-Clip Stories locally in `localStorage` (works in Guest Mode)
 * and syncs best-effort to Supabase `klyx_stories` when configured and signed in.
 */

import type { Track } from '../../types/music';
import { getSupabaseConfig, getValidAccessToken } from './supabaseClient';

export type StoryCardTemplateId =
  | 'album-glass'
  | 'vinyl-turntable'
  | 'ios-island'
  | 'wrapped-stats';

export interface StoryReplyItem {
  id: string;
  sender: string;
  text: string;
  createdAt: number;
}

export interface KlyxStoryItem {
  id: string;
  authorName: string;
  authorAvatarUrl?: string | null;
  isOwn?: boolean;
  track: Track;
  clipStartSec: number;
  clipDurationSec: 15 | 30;
  template: StoryCardTemplateId;
  caption: string;
  sticker?: string;
  backgroundImageUrl?: string | null;
  lyricHighlight?: string;
  wrappedSummaryBadge?: string;
  createdAt: number;
  expiresAt: number;
  reactions: Record<string, number>;
  replies: StoryReplyItem[];
}

const STORIES_LOCAL_STORAGE_ID = 'takt_klyx_stories_v1';
const STORY_TTL_MS = 24 * 60 * 60 * 1000;
let memoryFallbackStories: KlyxStoryItem[] = [];

const COMMUNITY_SEED_STORIES: KlyxStoryItem[] = [
  {
    id: 'seed-story-1',
    authorName: 'Raka · Lingkar Malam',
    authorAvatarUrl: null,
    isOwn: false,
    track: {
      id: 'yt-seed-story-1',
      videoId: 'JGwWNGJdvx8',
      title: 'Shape of You',
      artist: 'Ed Sheeran',
      genre: 'Global Pop',
      duration: 233,
      artworkUrl: 'https://i.ytimg.com/vi/JGwWNGJdvx8/hqdefault.jpg',
      streamUrl: null,
      source: 'youtube',
    },
    clipStartSec: 54,
    clipDurationSec: 15,
    template: 'ios-island',
    caption: 'Hook paling nagih buat kerja malam',
    sticker: '🔥 On Repeat',
    lyricHighlight: "I'm in love with the shape of you",
    createdAt: Date.now() - 2 * 60 * 60 * 1000,
    expiresAt: Date.now() + 22 * 60 * 60 * 1000,
    reactions: { '🔥': 14, '❤️': 9 },
    replies: [],
  },
  {
    id: 'seed-story-2',
    authorName: 'Nadia · Indie Club',
    authorAvatarUrl: null,
    isOwn: false,
    track: {
      id: 'yt-seed-story-2',
      videoId: 'fHI8X4OXluQ',
      title: 'Blinding Lights',
      artist: 'The Weeknd',
      genre: 'Global Pop',
      duration: 200,
      artworkUrl: 'https://i.ytimg.com/vi/fHI8X4OXluQ/hqdefault.jpg',
      streamUrl: null,
      source: 'youtube',
    },
    clipStartSec: 42,
    clipDurationSec: 30,
    template: 'vinyl-turntable',
    caption: 'Night drive wajib putar ini 🌃',
    sticker: '🎧 Night Drive',
    lyricHighlight: "Ooh, I'm blinded by the lights",
    createdAt: Date.now() - 4 * 60 * 60 * 1000,
    expiresAt: Date.now() + 20 * 60 * 60 * 1000,
    reactions: { '⚡': 11, '🔥': 7 },
    replies: [],
  },
  {
    id: 'seed-story-3',
    authorName: 'Dito · Koplo FM',
    authorAvatarUrl: null,
    isOwn: false,
    track: {
      id: 'yt-seed-story-3',
      videoId: 'kPa7bsKwL-c',
      title: 'Die With A Smile',
      artist: 'Lady Gaga & Bruno Mars',
      genre: 'Global Pop',
      duration: 251,
      artworkUrl: 'https://i.ytimg.com/vi/kPa7bsKwL-c/hqdefault.jpg',
      streamUrl: null,
      source: 'youtube',
    },
    clipStartSec: 65,
    clipDurationSec: 15,
    template: 'album-glass',
    caption: 'Bagian reff ini merinding banget',
    sticker: '✨ Anthem',
    lyricHighlight: "If the world was ending, I'd wanna be next to you",
    createdAt: Date.now() - 5 * 60 * 60 * 1000,
    expiresAt: Date.now() + 19 * 60 * 60 * 1000,
    reactions: { '❤️': 18, '🥹': 6 },
    replies: [],
  },
];

function readUserStories(): KlyxStoryItem[] {
  const now = Date.now();
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
      return memoryFallbackStories.filter((s) => s && s.id && s.track && s.expiresAt > now);
    }
    const raw = localStorage.getItem(STORIES_LOCAL_STORAGE_ID);
    if (!raw) {
      return memoryFallbackStories.filter((s) => s && s.id && s.track && s.expiresAt > now);
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return (parsed as KlyxStoryItem[]).filter((s) => s && s.id && s.track && s.expiresAt > now);
  } catch {
    return memoryFallbackStories.filter((s) => s && s.id && s.track && s.expiresAt > now);
  }
}

function writeUserStories(stories: KlyxStoryItem[]): void {
  const trimmed = stories.slice(0, 40);
  memoryFallbackStories = trimmed;
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.setItem !== 'function') {
      return;
    }
    localStorage.setItem(STORIES_LOCAL_STORAGE_ID, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors; memoryFallbackStories keeps session state intact
  }
}

export function loadKlyxStories(): KlyxStoryItem[] {
  const userStories = readUserStories();
  const userIds = new Set(userStories.map((s) => s.id));
  const merged = [
    ...userStories,
    ...COMMUNITY_SEED_STORIES.filter((s) => !userIds.has(s.id)),
  ];
  return merged.sort((a, b) => {
    if (a.isOwn && !b.isOwn) return -1;
    if (!a.isOwn && b.isOwn) return 1;
    return b.createdAt - a.createdAt;
  });
}

async function syncStoryToSupabaseBestEffort(story: KlyxStoryItem): Promise<void> {
  try {
    const cfg = getSupabaseConfig();
    if (!cfg) return;
    const token = await getValidAccessToken();
    if (!token) return;
    await fetch(`${cfg.url}/rest/v1/klyx_stories`, {
      method: 'POST',
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        id: story.id,
        author_name: story.authorName,
        track_id: story.track.id,
        track_title: story.track.title,
        track_artist: story.track.artist,
        track_artwork_url: story.track.artworkUrl,
        clip_start_sec: story.clipStartSec,
        clip_duration_sec: story.clipDurationSec,
        template: story.template,
        caption: story.caption,
        lyric_highlight: story.lyricHighlight || null,
        created_at: new Date(story.createdAt).toISOString(),
        expires_at: new Date(story.expiresAt).toISOString(),
      }),
    }).catch(() => {});
  } catch {
    // Non-blocking cloud sync
  }
}

export function postKlyxStory(input: {
  authorName: string;
  authorAvatarUrl?: string | null;
  track: Track;
  clipStartSec: number;
  clipDurationSec: 15 | 30;
  template: StoryCardTemplateId;
  caption: string;
  sticker?: string;
  backgroundImageUrl?: string | null;
  lyricHighlight?: string;
  wrappedSummaryBadge?: string;
}): KlyxStoryItem {
  const now = Date.now();
  const story: KlyxStoryItem = {
    id: `story-${now}-${Math.random().toString(36).slice(2, 7)}`,
    authorName: input.authorName.trim() || 'Pendengar KLYX',
    authorAvatarUrl: input.authorAvatarUrl ?? null,
    isOwn: true,
    track: input.track,
    clipStartSec: Math.max(0, Math.round(input.clipStartSec)),
    clipDurationSec: input.clipDurationSec,
    template: input.template,
    caption: input.caption.replace(/[<>]/g, '').trim().slice(0, 140),
    sticker: input.sticker?.trim().slice(0, 40) || undefined,
    backgroundImageUrl: input.backgroundImageUrl ?? null,
    lyricHighlight: input.lyricHighlight?.trim().slice(0, 140) || undefined,
    wrappedSummaryBadge: input.wrappedSummaryBadge?.trim().slice(0, 80) || undefined,
    createdAt: now,
    expiresAt: now + STORY_TTL_MS,
    reactions: {},
    replies: [],
  };

  const existing = readUserStories();
  writeUserStories([story, ...existing]);
  void syncStoryToSupabaseBestEffort(story);
  return story;
}

export function reactToKlyxStory(storyId: string, emoji: string): KlyxStoryItem[] {
  const existing = readUserStories();
  const idx = existing.findIndex((s) => s.id === storyId);
  if (idx >= 0) {
    const next = [...existing];
    const target = { ...next[idx], reactions: { ...next[idx].reactions } };
    target.reactions[emoji] = (target.reactions[emoji] || 0) + 1;
    next[idx] = target;
    writeUserStories(next);
  } else {
    const seed = COMMUNITY_SEED_STORIES.find((s) => s.id === storyId);
    if (seed) {
      const cloned: KlyxStoryItem = {
        ...seed,
        reactions: { ...seed.reactions, [emoji]: (seed.reactions[emoji] || 0) + 1 },
      };
      writeUserStories([cloned, ...existing]);
    }
  }
  return loadKlyxStories();
}

export function replyToKlyxStory(
  storyId: string,
  sender: string,
  text: string
): KlyxStoryItem[] {
  const cleanText = text.replace(/[<>]/g, '').trim().slice(0, 180);
  if (!cleanText) return loadKlyxStories();
  const reply: StoryReplyItem = {
    id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sender: sender.trim() || 'Pendengar KLYX',
    text: cleanText,
    createdAt: Date.now(),
  };

  const existing = readUserStories();
  const idx = existing.findIndex((s) => s.id === storyId);
  if (idx >= 0) {
    const next = [...existing];
    next[idx] = { ...next[idx], replies: [...next[idx].replies, reply].slice(-20) };
    writeUserStories(next);
  } else {
    const seed = COMMUNITY_SEED_STORIES.find((s) => s.id === storyId);
    if (seed) {
      writeUserStories([{ ...seed, replies: [...seed.replies, reply] }, ...existing]);
    }
  }
  return loadKlyxStories();
}

export function deleteKlyxStory(storyId: string): KlyxStoryItem[] {
  const existing = readUserStories().filter((s) => s.id !== storyId);
  writeUserStories(existing);
  return loadKlyxStories();
}
