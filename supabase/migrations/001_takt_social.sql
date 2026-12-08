-- TAKT v4.4 Social, DM, Mutualan, Streak Api & Lingkar 2.0 Schema (Supabase Free Tier + S18 Strict RLS)
-- Idempotent migration: safe to re-run in Supabase SQL Editor. All tables enforce Row-Level Security (RLS).

create extension if not exists "pgcrypto";

-- 1. User Profiles (@username, bio, live listening status)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null check (char_length(display_name) between 1 and 40),
  bio text default '' check (char_length(bio) <= 160),
  avatar_url text,
  current_track_json jsonb,
  privacy_show_listening boolean not null default true,
  updated_at timestamptz not null default now()
);

-- 2. Follows & Mutualan
create table if not exists public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

-- 3. Music Notes (24-hour ephemeral bubbles above DM inbox)
create table if not exists public.music_notes (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  note_text text not null check (char_length(note_text) between 1 and 100),
  track_ref jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

-- 4. DM Threads & Membership
create table if not exists public.dm_threads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.dm_members (
  thread_id uuid not null references public.dm_threads(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  primary key (thread_id, user_id)
);

-- 5. DM Messages (Plain-text + structured track/playlist/moment/voice attachment + optional E2EE)
create table if not exists public.dm_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.dm_threads(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text check (body is null or char_length(body) <= 1000),
  e2ee_ciphertext text,
  reply_to_id uuid references public.dm_messages(id) on delete set null,
  reactions jsonb not null default '{}'::jsonb,
  attachment jsonb,
  created_at timestamptz not null default now()
);

-- 6. Mutual Streaks (Streak Api 🔥)
create table if not exists public.streaks (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles(id) on delete cascade,
  user_b uuid not null references public.profiles(id) on delete cascade,
  current_count int not null default 0 check (current_count >= 0),
  longest_count int not null default 0 check (longest_count >= 0),
  last_interaction_at timestamptz not null default now(),
  freeze_remaining int not null default 1 check (freeze_remaining >= 0),
  tier text not null default 'flame',
  unique (user_a, user_b),
  check (user_a < user_b)
);

-- 7. Lingkar 2.0 Rooms (Discord Voice/Stage + Shared Queue + Reactions) & Quiz Sessions
create table if not exists public.lingkar_rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text unique not null check (char_length(room_code) >= 20),
  host_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default 'Lingkar Dengar Bareng',
  visibility text not null default 'mutual' check (visibility in ('public', 'mutual', 'invite')),
  state_json jsonb not null default '{}'::jsonb,
  queue_json jsonb not null default '[]'::jsonb,
  voice_enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- Idempotent Sprint 3 column upgrades for existing installations
alter table public.lingkar_rooms add column if not exists title text not null default 'Lingkar Dengar Bareng';
alter table public.lingkar_rooms add column if not exists visibility text not null default 'mutual';
alter table public.lingkar_rooms add column if not exists queue_json jsonb not null default '[]'::jsonb;
alter table public.lingkar_rooms add column if not exists voice_enabled boolean not null default true;
alter table public.lingkar_rooms add column if not exists updated_at timestamptz not null default now();

create table if not exists public.quiz_sessions (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  score_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- S18: STRICT ROW-LEVEL SECURITY (RLS) ON EVERY TABLE
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.follows enable row level security;
alter table public.music_notes enable row level security;
alter table public.dm_threads enable row level security;
alter table public.dm_members enable row level security;
alter table public.dm_messages enable row level security;
alter table public.streaks enable row level security;
alter table public.lingkar_rooms enable row level security;
alter table public.quiz_sessions enable row level security;

-- Profiles
drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated" on public.profiles
  for select to authenticated using (true);
drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (auth.uid() = id);
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Follows
drop policy if exists "follows_select_own_or_target" on public.follows;
create policy "follows_select_own_or_target" on public.follows
  for select to authenticated using (auth.uid() = follower_id or auth.uid() = following_id);
drop policy if exists "follows_insert_own" on public.follows;
create policy "follows_insert_own" on public.follows
  for insert to authenticated with check (auth.uid() = follower_id);
drop policy if exists "follows_delete_own" on public.follows;
create policy "follows_delete_own" on public.follows
  for delete to authenticated using (auth.uid() = follower_id);

-- Music Notes
drop policy if exists "notes_select_active" on public.music_notes;
create policy "notes_select_active" on public.music_notes
  for select to authenticated using (
    expires_at > now() and (
      auth.uid() = author_id
      or exists (
        select 1 from public.follows f1
        join public.follows f2 on f1.follower_id = f2.following_id and f1.following_id = f2.follower_id
        where f1.follower_id = auth.uid() and f1.following_id = author_id
      )
    )
  );
drop policy if exists "notes_insert_own" on public.music_notes;
create policy "notes_insert_own" on public.music_notes
  for insert to authenticated with check (auth.uid() = author_id);
drop policy if exists "notes_delete_own" on public.music_notes;
create policy "notes_delete_own" on public.music_notes
  for delete to authenticated using (auth.uid() = author_id);

-- DM Threads & Members
drop policy if exists "dm_threads_member_only" on public.dm_threads;
create policy "dm_threads_member_only" on public.dm_threads
  for select to authenticated using (
    exists (select 1 from public.dm_members m where m.thread_id = id and m.user_id = auth.uid())
  );
drop policy if exists "dm_threads_insert_authenticated" on public.dm_threads;
create policy "dm_threads_insert_authenticated" on public.dm_threads
  for insert to authenticated with check (true);

drop policy if exists "dm_members_member_only" on public.dm_members;
create policy "dm_members_member_only" on public.dm_members
  for select to authenticated using (
    user_id = auth.uid()
    or exists (select 1 from public.dm_members m where m.thread_id = thread_id and m.user_id = auth.uid())
  );
drop policy if exists "dm_members_insert_self_or_peer" on public.dm_members;
create policy "dm_members_insert_self_or_peer" on public.dm_members
  for insert to authenticated with check (
    user_id = auth.uid()
    or exists (select 1 from public.dm_members m where m.thread_id = thread_id and m.user_id = auth.uid())
  );
drop policy if exists "dm_members_update_own_read" on public.dm_members;
create policy "dm_members_update_own_read" on public.dm_members
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- DM Messages
drop policy if exists "dm_messages_select_member" on public.dm_messages;
create policy "dm_messages_select_member" on public.dm_messages
  for select to authenticated using (
    exists (select 1 from public.dm_members m where m.thread_id = thread_id and m.user_id = auth.uid())
  );
drop policy if exists "dm_messages_insert_member" on public.dm_messages;
create policy "dm_messages_insert_member" on public.dm_messages
  for insert to authenticated with check (
    auth.uid() = sender_id
    and exists (select 1 from public.dm_members m where m.thread_id = thread_id and m.user_id = auth.uid())
  );
drop policy if exists "dm_messages_update_reactions_member" on public.dm_messages;
create policy "dm_messages_update_reactions_member" on public.dm_messages
  for update to authenticated using (
    exists (select 1 from public.dm_members m where m.thread_id = thread_id and m.user_id = auth.uid())
  );

-- Streaks
drop policy if exists "streaks_participants_only" on public.streaks;
create policy "streaks_participants_only" on public.streaks
  for all to authenticated
  using (auth.uid() = user_a or auth.uid() = user_b)
  with check (auth.uid() = user_a or auth.uid() = user_b);

-- Lingkar Rooms: host manages; authenticated members can view public rooms or rooms by 128-bit code
drop policy if exists "lingkar_host_manage" on public.lingkar_rooms;
create policy "lingkar_host_manage" on public.lingkar_rooms
  for all to authenticated using (auth.uid() = host_id) with check (auth.uid() = host_id);
drop policy if exists "lingkar_select_discoverable" on public.lingkar_rooms;
create policy "lingkar_select_discoverable" on public.lingkar_rooms
  for select to authenticated using (
    visibility = 'public'
    or auth.uid() = host_id
    or exists (
      select 1 from public.follows f1
      join public.follows f2 on f1.follower_id = f2.following_id and f1.following_id = f2.follower_id
      where f1.follower_id = auth.uid() and f1.following_id = host_id
    )
  );

-- Quiz Sessions
drop policy if exists "quiz_host_manage" on public.quiz_sessions;
create policy "quiz_host_manage" on public.quiz_sessions
  for all to authenticated using (auth.uid() = host_id) with check (auth.uid() = host_id);

