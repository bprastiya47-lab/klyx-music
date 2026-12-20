-- ============================================================================
-- ReFourX v13 — Sprint 5C Supabase Schema & RLS Security Hardening
-- Migration: 003_refourx_hardening.sql
--
-- Goals:
-- 1. Composite & lookup indexes for DM pagination, expiring notes, and follow graph.
-- 2. Strict CHECK length constraints on messages, bio, notes, and Lingkar rooms
--    to block oversized payload spam at the database layer.
-- 3. Privacy & safety columns/tables: profiles.is_private, user_blocks,
--    lingkar_rooms.pin_hash, and lingkar_queue_votes (1 vote per user).
-- 4. Hardened RLS policies isolating private profiles, DM threads, blocked
--    senders, and vote integrity.
-- ============================================================================

-- 1. PERFORMANCE & PAGINATION INDEXES ----------------------------------------

create index if not exists idx_dm_messages_thread_created
  on public.dm_messages (thread_id, created_at desc);

create index if not exists idx_music_notes_expires_at
  on public.music_notes (expires_at);

create index if not exists idx_follows_follower_following
  on public.follows (follower_id, following_id);

-- 2. PRIVACY, BLOCKING & LINGKAR SECURITY COLUMNS ----------------------------

alter table public.profiles
  add column if not exists is_private boolean not null default false,
  add column if not exists bio text not null default '',
  add column if not exists incognito_listening boolean not null default false;

alter table public.lingkar_rooms
  add column if not exists pin_hash text;

create table if not exists public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null default '',
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint user_blocks_no_self check (blocker_id <> blocked_id),
  constraint user_blocks_reason_len check (char_length(reason) <= 160)
);

create index if not exists idx_user_blocks_blocked
  on public.user_blocks (blocked_id, blocker_id);

-- Upgrade legacy v8 lingkar_queue_votes (room_id/queue_item_id/user_id from 002)
-- to v13 schema (room_code/item_id/voter_id) idempotently before creating indexes/policies.
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'lingkar_queue_votes'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'lingkar_queue_votes'
      and column_name = 'room_code'
  ) then
    drop table public.lingkar_queue_votes cascade;
  end if;
end $$;

create table if not exists public.lingkar_queue_votes (
  room_code text not null references public.lingkar_rooms(room_code) on delete cascade,
  item_id text not null,
  voter_id uuid not null references public.profiles(id) on delete cascade,
  vote_kind text not null default 'upvote' check (vote_kind in ('upvote', 'skip')),
  created_at timestamptz not null default now(),
  primary key (room_code, item_id, voter_id, vote_kind),
  constraint lingkar_queue_votes_item_len check (char_length(item_id) between 1 and 128)
);

create index if not exists idx_lingkar_queue_votes_room
  on public.lingkar_queue_votes (room_code, item_id);

-- 3. CHECK LENGTH CONSTRAINTS (ANTI-PAYLOAD SPAM) ----------------------------

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_display_name_len'
  ) then
    alter table public.profiles
      add constraint profiles_display_name_len
      check (char_length(display_name) between 1 and 60);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'profiles_bio_len'
  ) then
    alter table public.profiles
      add constraint profiles_bio_len
      check (char_length(bio) <= 280);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'dm_messages_body_len'
  ) then
    alter table public.dm_messages
      add constraint dm_messages_body_len
      check (body is null or char_length(body) <= 1000);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'music_notes_text_len'
  ) then
    alter table public.music_notes
      add constraint music_notes_text_len
      check (char_length(note_text) between 1 and 120);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'lingkar_rooms_title_len'
  ) then
    alter table public.lingkar_rooms
      add constraint lingkar_rooms_title_len
      check (char_length(title) between 1 and 80);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'lingkar_rooms_pin_hash_len'
  ) then
    alter table public.lingkar_rooms
      add constraint lingkar_rooms_pin_hash_len
      check (pin_hash is null or char_length(pin_hash) between 16 and 128);
  end if;
end $$;

-- 4. HELPER FUNCTIONS FOR RLS ISOLATION --------------------------------------

create or replace function public.is_mutual_follow(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.follows f1
    where f1.follower_id = a and f1.following_id = b
  )
  and exists (
    select 1 from public.follows f2
    where f2.follower_id = b and f2.following_id = a
  );
$$;

create or replace function public.is_blocked_between(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_blocks ub
    where (ub.blocker_id = a and ub.blocked_id = b)
       or (ub.blocker_id = b and ub.blocked_id = a)
  );
$$;

-- 5. HARDENED RLS POLICIES ---------------------------------------------------

alter table public.user_blocks enable row level security;
alter table public.lingkar_queue_votes enable row level security;

-- 5a. Isolate private profiles (public profiles readable by authenticated users;
--     private profiles readable only by self or mutual followers, never if blocked).
drop policy if exists "profiles_read_all" on public.profiles;
drop policy if exists "profiles_read_scoped" on public.profiles;
create policy "profiles_read_scoped"
  on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or (
      not public.is_blocked_between(auth.uid(), id)
      and (
        is_private = false
        or public.is_mutual_follow(auth.uid(), id)
      )
    )
  );

-- Allow self account deletion cleanup on profiles
drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own"
  on public.profiles for delete to authenticated
  using (auth.uid() = id);

-- 5b. User blocks: only blocker can read/manage own block list
drop policy if exists "user_blocks_manage_own" on public.user_blocks;
create policy "user_blocks_manage_own"
  on public.user_blocks for all to authenticated
  using (auth.uid() = blocker_id)
  with check (auth.uid() = blocker_id and blocker_id <> blocked_id);

-- 5c. Tighten DM thread creation & membership so users cannot hijack arbitrary threads
--     or send messages into threads where the peer has blocked them.
create or replace function public.is_dm_thread_empty(p_thread_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.dm_members m
    where m.thread_id = p_thread_id
  );
$$;

create or replace function public.is_sole_dm_thread_member(p_thread_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.dm_members m
    where m.thread_id = p_thread_id
      and m.user_id = auth.uid()
  )
  and (
    select count(*) from public.dm_members c
    where c.thread_id = p_thread_id
  ) = 1;
$$;

drop policy if exists "dm_members_insert_auth" on public.dm_members;
drop policy if exists "dm_members_insert_self_or_peer" on public.dm_members;
drop policy if exists "dm_members_insert_strict_two_party" on public.dm_members;
create policy "dm_members_insert_strict_two_party"
  on public.dm_members for insert to authenticated
  with check (
    (
      user_id = auth.uid()
      and public.is_dm_thread_empty(dm_members.thread_id)
    )
    or
    (
      user_id <> auth.uid()
      and not public.is_blocked_between(auth.uid(), user_id)
      and public.is_sole_dm_thread_member(dm_members.thread_id)
    )
  );

drop policy if exists "dm_messages_insert_member" on public.dm_messages;
drop policy if exists "dm_messages_insert_member_unblocked" on public.dm_messages;
create policy "dm_messages_insert_member_unblocked"
  on public.dm_messages for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.dm_members m
      where m.thread_id = dm_messages.thread_id
        and m.user_id = auth.uid()
    )
    and not exists (
      select 1 from public.dm_members peer
      where peer.thread_id = dm_messages.thread_id
        and peer.user_id <> auth.uid()
        and public.is_blocked_between(auth.uid(), peer.user_id)
    )
  );

-- 5d. Music notes: hide notes from blocked users or private accounts unless mutual
drop policy if exists "notes_read_active" on public.music_notes;
drop policy if exists "notes_read_scoped" on public.music_notes;
create policy "notes_read_scoped"
  on public.music_notes for select to authenticated
  using (
    expires_at > now()
    and (
      author_id = auth.uid()
      or (
        not public.is_blocked_between(auth.uid(), author_id)
        and exists (
          select 1 from public.profiles p
          where p.id = music_notes.author_id
            and (p.is_private = false or public.is_mutual_follow(auth.uid(), p.id))
        )
      )
    )
  );

-- 5e. Lingkar queue votes: authenticated members can read votes and insert/delete ONLY their own vote
drop policy if exists "lingkar_votes_select_discoverable" on public.lingkar_queue_votes;
drop policy if exists "lingkar_votes_read" on public.lingkar_queue_votes;
create policy "lingkar_votes_read"
  on public.lingkar_queue_votes for select to authenticated
  using (true);

drop policy if exists "lingkar_votes_insert_own" on public.lingkar_queue_votes;
create policy "lingkar_votes_insert_own"
  on public.lingkar_queue_votes for insert to authenticated
  with check (auth.uid() = voter_id);

drop policy if exists "lingkar_votes_delete_own" on public.lingkar_queue_votes;
create policy "lingkar_votes_delete_own"
  on public.lingkar_queue_votes for delete to authenticated
  using (auth.uid() = voter_id);
