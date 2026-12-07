-- KLYX v8 Social, DM Media Attachments, Custom Chat Wallpapers, Rich Presence & Lingkar Collaborative Queue
-- Idempotent migration: safe to re-run in Supabase SQL Editor. Enforces composite indexes & strict RLS.

-- ============================================================================
-- 1. COMPOSITE INDEXES FOR HIGH-THROUGHPUT REALTIME SOCIAL QUERIES
-- ============================================================================
create index if not exists idx_dm_messages_thread_created
  on public.dm_messages (thread_id, created_at desc);

create index if not exists idx_dm_messages_sender_created
  on public.dm_messages (sender_id, created_at desc);

create index if not exists idx_dm_members_user_thread
  on public.dm_members (user_id, thread_id);

create index if not exists idx_follows_following_follower
  on public.follows (following_id, follower_id);

create index if not exists idx_music_notes_author_expires
  on public.music_notes (author_id, expires_at desc);

create index if not exists idx_lingkar_rooms_visibility_updated
  on public.lingkar_rooms (visibility, updated_at desc);

create index if not exists idx_streaks_users_interaction
  on public.streaks (user_a, user_b, last_interaction_at desc);

-- ============================================================================
-- 2. CUSTOM CHAT WALLPAPERS (PER-USER / PER-THREAD BLUR & BRIGHTNESS PREFS)
-- ============================================================================
create table if not exists public.chat_wallpapers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  thread_id uuid references public.dm_threads(id) on delete cascade,
  wallpaper_url text check (wallpaper_url is null or char_length(wallpaper_url) <= 2048),
  blur_px int not null default 4 check (blur_px between 0 and 24),
  brightness_pct int not null default 55 check (brightness_pct between 20 and 100),
  updated_at timestamptz not null default now(),
  unique (user_id, thread_id)
);

create index if not exists idx_chat_wallpapers_user_thread
  on public.chat_wallpapers (user_id, thread_id);

alter table public.chat_wallpapers enable row level security;

drop policy if exists "chat_wallpapers_select_own" on public.chat_wallpapers;
create policy "chat_wallpapers_select_own" on public.chat_wallpapers
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "chat_wallpapers_insert_own" on public.chat_wallpapers;
create policy "chat_wallpapers_insert_own" on public.chat_wallpapers
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "chat_wallpapers_update_own" on public.chat_wallpapers;
create policy "chat_wallpapers_update_own" on public.chat_wallpapers
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "chat_wallpapers_delete_own" on public.chat_wallpapers;
create policy "chat_wallpapers_delete_own" on public.chat_wallpapers
  for delete to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- 3. LINGKAR COLLABORATIVE QUEUE & VOTE-SKIP AUDIT TABLE
-- ============================================================================
create table if not exists public.lingkar_queue_votes (
  room_id uuid not null references public.lingkar_rooms(id) on delete cascade,
  queue_item_id text not null check (char_length(queue_item_id) between 1 and 96),
  user_id uuid not null references public.profiles(id) on delete cascade,
  vote_kind text not null default 'upvote' check (vote_kind in ('upvote', 'skip')),
  created_at timestamptz not null default now(),
  primary key (room_id, queue_item_id, user_id, vote_kind)
);

create index if not exists idx_lingkar_queue_votes_room_item
  on public.lingkar_queue_votes (room_id, queue_item_id, vote_kind);

alter table public.lingkar_queue_votes enable row level security;

drop policy if exists "lingkar_votes_select_discoverable" on public.lingkar_queue_votes;
create policy "lingkar_votes_select_discoverable" on public.lingkar_queue_votes
  for select to authenticated
  using (
    exists (
      select 1 from public.lingkar_rooms r
      where r.id = room_id
        and (
          r.visibility = 'public'
          or r.host_id = auth.uid()
          or exists (
            select 1 from public.follows f1
            join public.follows f2
              on f1.follower_id = f2.following_id and f1.following_id = f2.follower_id
            where f1.follower_id = auth.uid() and f1.following_id = r.host_id
          )
        )
    )
  );

drop policy if exists "lingkar_votes_insert_own" on public.lingkar_queue_votes;
create policy "lingkar_votes_insert_own" on public.lingkar_queue_votes
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "lingkar_votes_delete_own" on public.lingkar_queue_votes;
create policy "lingkar_votes_delete_own" on public.lingkar_queue_votes
  for delete to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- 4. HARDENED DM MESSAGES RLS (OWN DELETE + STRICT MEMBER UPDATE CHECK)
-- ============================================================================
drop policy if exists "dm_messages_update_reactions_member" on public.dm_messages;
create policy "dm_messages_update_reactions_member" on public.dm_messages
  for update to authenticated
  using (
    exists (
      select 1 from public.dm_members m
      where m.thread_id = thread_id and m.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.dm_members m
      where m.thread_id = thread_id and m.user_id = auth.uid()
    )
  );

drop policy if exists "dm_messages_delete_own" on public.dm_messages;
create policy "dm_messages_delete_own" on public.dm_messages
  for delete to authenticated
  using (auth.uid() = sender_id);
