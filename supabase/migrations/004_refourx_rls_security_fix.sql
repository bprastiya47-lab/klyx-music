-- ============================================================================
-- ReFourX v13.5 — Sprint Security Hardening (RLS Fix for DM Threads & Messages)
-- Migration: 004_refourx_rls_security_fix.sql
--
-- Self-contained & idempotent: safe to run in Supabase SQL Editor directly
-- after 001_takt_social.sql even if 002/003 have not been applied yet.
--
-- Fixes:
-- 0. Ensures `public.user_blocks` and `public.is_blocked_between(uuid, uuid)`
--    exist (idempotent with 003_refourx_hardening.sql).
-- 1. Adds recursion-free SECURITY DEFINER DM membership helpers and hardens
--    `dm_members` SELECT & INSERT policies so attackers cannot self-join or
--    hijack populated DM threads.
-- 2. Adds atomic SECURITY DEFINER RPC `create_direct_thread(peer_id uuid)`
--    checking block lists and preventing duplicate/hijacked threads.
-- 3. Fixes unqualified `thread_id` tautologies across `dm_messages` SELECT,
--    INSERT, and UPDATE policies, enforces `dm_messages_delete_own`, and adds
--    an immutable-columns trigger so peers can ONLY update `reactions`, never
--    `body`, `e2ee_ciphertext`, `reply_to_id`, `attachment`, `sender_id`,
--    `thread_id`, `id`, or `created_at`.
-- ============================================================================

-- 0. ENSURE BLOCK-LIST TABLE & HELPER EXIST (SELF-CONTAINED WITH 003) --------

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

alter table public.user_blocks enable row level security;

drop policy if exists "user_blocks_manage_own" on public.user_blocks;
create policy "user_blocks_manage_own"
  on public.user_blocks for all to authenticated
  using (auth.uid() = blocker_id)
  with check (auth.uid() = blocker_id and blocker_id <> blocked_id);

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

-- 1. RECURSION-FREE DM MEMBERSHIP HELPERS ------------------------------------

create or replace function public.is_dm_thread_member(p_thread_id uuid)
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
  );
$$;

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

-- 2. HARDEN dm_threads & dm_members RLS (NO RECURSION, NO SELF-JOIN HIJACK) --

drop policy if exists "dm_threads_member_only" on public.dm_threads;
create policy "dm_threads_member_only"
  on public.dm_threads for select to authenticated
  using (public.is_dm_thread_member(dm_threads.id));

drop policy if exists "dm_members_member_only" on public.dm_members;
create policy "dm_members_member_only"
  on public.dm_members for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_dm_thread_member(dm_members.thread_id)
  );

drop policy if exists "dm_members_insert_auth" on public.dm_members;
drop policy if exists "dm_members_insert_self_or_peer" on public.dm_members;
drop policy if exists "dm_members_insert_strict_two_party" on public.dm_members;

create policy "dm_members_insert_strict_two_party"
  on public.dm_members for insert to authenticated
  with check (
    -- Case A: Brand-new empty thread: caller may only insert themselves as first member
    (
      user_id = auth.uid()
      and public.is_dm_thread_empty(dm_members.thread_id)
    )
    or
    -- Case B: Caller is the sole existing member adding 1 unblocked peer (max 2 members)
    (
      user_id <> auth.uid()
      and not public.is_blocked_between(auth.uid(), user_id)
      and public.is_sole_dm_thread_member(dm_members.thread_id)
    )
  );

-- 3. ATOMIC RPC FOR SAFE 1-ON-1 DIRECT THREAD CREATION -----------------------

create or replace function public.create_direct_thread(peer_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_self uuid := auth.uid();
  v_existing_thread uuid;
  v_new_thread uuid;
begin
  if v_self is null then
    raise exception 'Authentication required';
  end if;
  if peer_id is null or peer_id = v_self then
    raise exception 'Invalid peer_id';
  end if;
  if public.is_blocked_between(v_self, peer_id) then
    raise exception 'Cannot create thread with blocked user';
  end if;

  -- Reuse existing 2-party thread between v_self and peer_id if present
  select m1.thread_id into v_existing_thread
  from public.dm_members m1
  join public.dm_members m2
    on m1.thread_id = m2.thread_id
  where m1.user_id = v_self
    and m2.user_id = peer_id
    and (
      select count(*) from public.dm_members mc
      where mc.thread_id = m1.thread_id
    ) = 2
  limit 1;

  if v_existing_thread is not null then
    return v_existing_thread;
  end if;

  insert into public.dm_threads default values
  returning id into v_new_thread;

  insert into public.dm_members (thread_id, user_id)
  values (v_new_thread, v_self), (v_new_thread, peer_id);

  return v_new_thread;
end;
$$;

revoke all on function public.create_direct_thread(uuid) from public;
grant execute on function public.create_direct_thread(uuid) to authenticated;

-- 4. FIX QUALIFIED dm_messages POLICIES (SELECT, INSERT, UPDATE, DELETE) -----

drop policy if exists "dm_messages_select_member" on public.dm_messages;
create policy "dm_messages_select_member" on public.dm_messages
  for select to authenticated
  using (
    exists (
      select 1 from public.dm_members m
      where m.thread_id = dm_messages.thread_id
        and m.user_id = auth.uid()
    )
  );

drop policy if exists "dm_messages_insert_member" on public.dm_messages;
drop policy if exists "dm_messages_insert_member_unblocked" on public.dm_messages;
create policy "dm_messages_insert_member_unblocked" on public.dm_messages
  for insert to authenticated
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

drop policy if exists "dm_messages_update_reactions_member" on public.dm_messages;
create policy "dm_messages_update_reactions_member" on public.dm_messages
  for update to authenticated
  using (
    exists (
      select 1 from public.dm_members m
      where m.thread_id = dm_messages.thread_id
        and m.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.dm_members m
      where m.thread_id = dm_messages.thread_id
        and m.user_id = auth.uid()
    )
  );

drop policy if exists "dm_messages_delete_own" on public.dm_messages;
create policy "dm_messages_delete_own" on public.dm_messages
  for delete to authenticated
  using (auth.uid() = sender_id);

-- 5. IMMUTABLE FIELDS TRIGGER ON dm_messages (REAL SCHEMA COLUMNS) -----------

create or replace function public.enforce_dm_message_immutable_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Immutable structural identifiers for ALL callers
  if new.id is distinct from old.id
     or new.thread_id is distinct from old.thread_id
     or new.sender_id is distinct from old.sender_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Immutable DM message metadata cannot be altered';
  end if;

  -- Non-sender thread members may ONLY modify `reactions`
  if auth.uid() is distinct from old.sender_id then
    if new.body is distinct from old.body
       or new.e2ee_ciphertext is distinct from old.e2ee_ciphertext
       or new.reply_to_id is distinct from old.reply_to_id
       or new.attachment is distinct from old.attachment then
      raise exception 'Only the original sender may edit DM message content';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_dm_messages_immutable_fields on public.dm_messages;
create trigger trg_dm_messages_immutable_fields
  before update on public.dm_messages
  for each row
  execute function public.enforce_dm_message_immutable_fields();
