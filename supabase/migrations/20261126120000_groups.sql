-- Slice 2: groups. Groups, members, shared habits, cheers/nudges, revives.
-- Streaks, points and leaderboards stay computed in the app (src/lib), never stored.
-- Members see each other's profiles, and the habits + check-ins (+ revives) that are shared
-- to a common group. Nothing else of a friend is visible.

-- Helpers live in a schema the API does not expose. ---------------------------
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- The user's local "today", from the profile timezone (same rule as check_ins.logged_on).
create function private.user_today(uid uuid)
returns date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tz text;
begin
  select p.timezone into tz from public.profiles p where p.id = uid;
  begin
    return (now() at time zone coalesce(tz, 'UTC'))::date;
  exception when others then
    return (now() at time zone 'UTC')::date;
  end;
end;
$$;

-- 8 characters from 32 letters/digits without look-alikes (no 0/O, 1/I). 32^8 ~ 10^12 codes,
-- so guessing a live code is impractical. 8 fully random bytes from pgcrypto (schema
-- `extensions` on local and live Supabase); a v4 uuid would not do, its byte 6 holds the version.
create function private.new_invite_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- 32 chars, so byte % 32 is unbiased
  bytes bytea := extensions.gen_random_bytes(8);
  code text := '';
begin
  for i in 0..7 loop
    code := code || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
  end loop;
  return code;
end;
$$;

-- Groups ------------------------------------------------------------------------
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  invite_code text not null unique check (invite_code ~ '^[A-Z2-9]{8}$'),
  created_at timestamptz not null default now()
);
-- The owner is the member with role 'owner' (single source of truth, no owner column),
-- so deleting the owner's account never deletes the group: ownership moves on.

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  show_on_leaderboard boolean not null default false, -- leaderboards are opt-in
  primary key (group_id, user_id)
);
create index group_members_user_id_idx on public.group_members (user_id);
-- At most one owner per group; the hand-over trigger below keeps it at exactly one.
create unique index group_members_one_owner_idx on public.group_members (group_id) where role = 'owner';
-- Finds the longest-standing member for the hand-over.
create index group_members_group_id_joined_at_idx on public.group_members (group_id, joined_at);

-- Max 50 members, enforced even outside the RPCs. Locks the group row so two joins cannot race.
create function private.check_group_size()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.groups g where g.id = new.group_id for update;
  if (select count(*) from public.group_members m where m.group_id = new.group_id) >= 50 then
    raise exception 'group is full (50 members)' using errcode = 'P0001', hint = 'group_full';
  end if;
  return new;
end;
$$;
revoke execute on function private.check_group_size() from public, anon, authenticated;

create trigger group_members_max_50
  before insert on public.group_members
  for each row execute function private.check_group_size();

-- Whenever a membership goes (leaving, or the account being deleted): if it was the owner,
-- the longest-standing member becomes owner. The last member out deletes the group.
create function private.after_member_removed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  heir uuid;
begin
  perform 1 from public.groups g where g.id = old.group_id for update;
  if not found then
    return null; -- the group itself is being deleted
  end if;

  select m.user_id into heir from public.group_members m
  where m.group_id = old.group_id
  order by m.joined_at, m.user_id
  limit 1;

  if heir is null then
    delete from public.groups g where g.id = old.group_id;
  elsif old.role = 'owner'
    and not exists (select 1 from public.group_members m where m.group_id = old.group_id and m.role = 'owner') then
    update public.group_members m set role = 'owner' where m.group_id = old.group_id and m.user_id = heir;
  end if;
  return null;
end;
$$;
revoke execute on function private.after_member_removed() from public, anon, authenticated;

create trigger group_members_hand_over
  after delete on public.group_members
  for each row execute function private.after_member_removed();

-- Shared habits ----------------------------------------------------------------------
-- A member shares their own habit. The composite keys make the DB itself refuse someone
-- else's habit, and drop the shares when the member leaves the group.
alter table public.habits add constraint habits_id_user_id_key unique (id, user_id);

create table public.group_habits (
  group_id uuid not null,
  habit_id uuid not null,
  user_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (group_id, habit_id),
  foreign key (group_id, user_id) references public.group_members (group_id, user_id) on delete cascade,
  foreign key (habit_id, user_id) references public.habits (id, user_id) on delete cascade
);
create index group_habits_habit_id_user_id_idx on public.group_habits (habit_id, user_id);
create index group_habits_group_id_user_id_idx on public.group_habits (group_id, user_id);

-- Cheers and nudges -----------------------------------------------------------------
create table public.reactions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  from_user uuid not null default auth.uid(),
  to_user uuid not null,
  kind text not null check (kind in ('cheer', 'nudge')),
  local_date date not null, -- the sender's local day; set by the server
  created_at timestamptz not null default now(),
  check (from_user <> to_user),
  foreign key (group_id, from_user) references public.group_members (group_id, user_id) on delete cascade,
  foreign key (group_id, to_user) references public.group_members (group_id, user_id) on delete cascade
);
-- One cheer and one nudge per friend per day, across all shared groups.
create unique index reactions_once_per_day_idx on public.reactions (from_user, to_user, local_date, kind);
create index reactions_to_user_local_date_idx on public.reactions (to_user, local_date);
create index reactions_group_id_from_user_idx on public.reactions (group_id, from_user);
create index reactions_group_id_to_user_idx on public.reactions (group_id, to_user);

create function private.set_reaction_date()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.local_date := private.user_today(new.from_user);
  new.created_at := now();
  return new;
end;
$$;
revoke execute on function private.set_reaction_date() from public, anon, authenticated;

create trigger reactions_set_date
  before insert on public.reactions
  for each row execute function private.set_reaction_date();

-- Revives: save a day that was logged too late for the group streak. -------------------
create table public.revives (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  habit_id uuid not null,
  local_date date not null, -- the day saved
  used_on date not null, -- the user's local day the revive was used; set by the server
  created_at timestamptz not null default now(),
  unique (habit_id, local_date),
  foreign key (habit_id, user_id) references public.habits (id, user_id) on delete cascade
);
create index revives_user_id_used_on_idx on public.revives (user_id, used_on);

-- 3 revives per calendar month (of the user's local day), and only for a late log
-- that missed the 2-day group window.
create function private.check_revive()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date;
begin
  -- Only for your own habit, checked first so nobody can probe another user's late logs.
  if new.user_id is distinct from (select auth.uid()) or not exists (
    select 1 from public.habits h where h.id = new.habit_id and h.user_id = (select auth.uid())
  ) then
    raise exception 'you can only revive your own habit' using errcode = '42501';
  end if;

  -- Serialize revives per user so the monthly count cannot race.
  perform 1 from public.profiles p where p.id = new.user_id for no key update;
  today := private.user_today(new.user_id);

  new.used_on := today;
  new.created_at := now();

  if not exists (
    select 1 from public.check_ins c
    where c.habit_id = new.habit_id
      and c.local_date = new.local_date
      and c.logged_on - c.local_date > 2
  ) then
    raise exception 'only a check-in logged more than 2 days late can be revived'
      using errcode = 'P0001', hint = 'revive_not_needed';
  end if;

  if (
    select count(*) from public.revives r
    where r.user_id = new.user_id
      and r.used_on >= date_trunc('month', today)::date
      and r.used_on < (date_trunc('month', today) + interval '1 month')::date
  ) >= 3 then
    raise exception 'no revives left this month' using errcode = 'P0001', hint = 'no_revives_left';
  end if;
  return new;
end;
$$;
revoke execute on function private.check_revive() from public, anon, authenticated;

create trigger revives_check
  before insert on public.revives
  for each row execute function private.check_revive();

-- RLS lookups (security definer: they read group_members without recursing into its policy). --
create function private.my_group_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.group_id from public.group_members m where m.user_id = (select auth.uid());
$$;

create function private.co_member_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select distinct other.user_id
  from public.group_members me
  join public.group_members other on other.group_id = me.group_id
  where me.user_id = (select auth.uid());
$$;

-- Habits shared to any group the caller belongs to.
create function private.shared_habit_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select distinct gh.habit_id
  from public.group_habits gh
  join public.group_members me on me.group_id = gh.group_id
  where me.user_id = (select auth.uid());
$$;

create function private.my_owned_group_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.group_id from public.group_members m where m.user_id = (select auth.uid()) and m.role = 'owner';
$$;

revoke execute on function private.user_today(uuid), private.new_invite_code() from public, anon, authenticated;
revoke execute on function
  private.my_group_ids(), private.my_owned_group_ids(), private.co_member_ids(), private.shared_habit_ids()
  from public, anon;
grant execute on function
  private.my_group_ids(), private.my_owned_group_ids(), private.co_member_ids(), private.shared_habit_ids()
  to authenticated;

-- RPCs (the only way to create, join or leave a group) ---------------------------------
create function public.create_group(group_name text)
returns public.groups
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  g public.groups;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  loop
    begin
      insert into public.groups (name, invite_code)
      values (btrim(group_name), private.new_invite_code())
      returning * into g;
      exit;
    exception when unique_violation then
      -- Code collision (very rare): try a new one.
    end;
  end loop;
  insert into public.group_members (group_id, user_id, role) values (g.id, me, 'owner');
  return g;
end;
$$;

-- Join by code. Case, spaces and dashes are ignored. Joining twice is a no-op.
create function public.join_group(code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  gid uuid;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select g.id into gid from public.groups g
  where g.invite_code = upper(regexp_replace(coalesce(code, ''), '[^A-Za-z0-9]', '', 'g'));
  if gid is null then
    raise exception 'invite code not found' using errcode = 'P0002', hint = 'code_not_found';
  end if;
  if exists (select 1 from public.group_members m where m.group_id = gid and m.user_id = me) then
    return gid; -- already a member (checked first, so a full group still opens for its members)
  end if;
  insert into public.group_members (group_id, user_id, role)
  values (gid, me, 'member')
  on conflict (group_id, user_id) do nothing;
  return gid;
end;
$$;

-- Leave a group. Your shares and reactions there go too. Ownership hand-over and deleting an
-- empty group happen in the group_members_hand_over trigger.
create function public.leave_group(group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  delete from public.group_members m
  where m.group_id = leave_group.group_id and m.user_id = me;
end;
$$;

-- Owner only: a new code makes the old link stop working.
create function public.regenerate_invite_code(group_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  gid uuid := regenerate_invite_code.group_id;
  new_code text;
begin
  if not exists (
    select 1 from public.group_members m where m.group_id = gid and m.user_id = me and m.role = 'owner'
  ) then
    raise exception 'only the group owner can change the code' using errcode = '42501';
  end if;
  loop
    begin
      update public.groups g set invite_code = private.new_invite_code()
      where g.id = gid
      returning g.invite_code into new_code;
      exit;
    exception when unique_violation then
    end;
  end loop;
  return new_code;
end;
$$;

revoke execute on function
  public.create_group(text), public.join_group(text), public.leave_group(uuid), public.regenerate_invite_code(uuid)
  from public, anon;
grant execute on function
  public.create_group(text), public.join_group(text), public.leave_group(uuid), public.regenerate_invite_code(uuid)
  to authenticated;

-- Row Level Security -----------------------------------------------------------------
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_habits enable row level security;
alter table public.reactions enable row level security;
alter table public.revives enable row level security;

revoke all on public.groups, public.group_members, public.group_habits, public.reactions, public.revives
  from anon, authenticated;

grant select on public.groups to authenticated;
grant update (name) on public.groups to authenticated;
grant select on public.group_members to authenticated;
grant update (show_on_leaderboard) on public.group_members to authenticated;
grant select, delete on public.group_habits to authenticated;
grant insert (group_id, habit_id) on public.group_habits to authenticated;
grant select on public.reactions to authenticated;
grant insert (group_id, to_user, kind) on public.reactions to authenticated;
grant select on public.revives to authenticated;
grant insert (habit_id, local_date) on public.revives to authenticated;

-- groups
create policy "members read their groups"
  on public.groups for select
  to authenticated
  using (id in (select private.my_group_ids()));

create policy "owner renames the group"
  on public.groups for update
  to authenticated
  using (id in (select private.my_owned_group_ids()))
  with check (id in (select private.my_owned_group_ids()));

-- group_members
create policy "members read co-members"
  on public.group_members for select
  to authenticated
  using (group_id in (select private.my_group_ids()));

create policy "member sets own leaderboard opt-in"
  on public.group_members for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- group_habits
create policy "members read group shares"
  on public.group_habits for select
  to authenticated
  using (group_id in (select private.my_group_ids()));

create policy "member shares own habit"
  on public.group_habits for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and group_id in (select private.my_group_ids())
    and exists (select 1 from public.habits h where h.id = habit_id and h.user_id = (select auth.uid()))
  );

create policy "member unshares own habit"
  on public.group_habits for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- reactions: sender and receiver see them.
create policy "read own reactions"
  on public.reactions for select
  to authenticated
  using ((select auth.uid()) in (from_user, to_user));

create policy "react to a co-member"
  on public.reactions for insert
  to authenticated
  with check (
    (select auth.uid()) = from_user
    and group_id in (select private.my_group_ids())
  );

-- revives: own, plus revives on habits shared with me (they change the group streak friends see).
create policy "read own and shared revives"
  on public.revives for select
  to authenticated
  using ((select auth.uid()) = user_id or habit_id in (select private.shared_habit_ids()));

create policy "use own revive"
  on public.revives for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.habits h where h.id = habit_id and h.user_id = (select auth.uid()))
  );

-- Existing tables: co-members may read what is shared with them. ------------------------
create policy "read co-members' profiles"
  on public.profiles for select
  to authenticated
  using (id in (select private.co_member_ids()));

create policy "read habits shared with me"
  on public.habits for select
  to authenticated
  using (id in (select private.shared_habit_ids()));

create policy "read check-ins of habits shared with me"
  on public.check_ins for select
  to authenticated
  using (habit_id in (select private.shared_habit_ids()));
