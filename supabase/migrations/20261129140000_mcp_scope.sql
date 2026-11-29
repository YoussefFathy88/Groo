-- MCP scope (2026-11-29, D5A): AI clients (Claude, ChatGPT) reach only the caller's own
-- habits, check-ins, profile and tasks. No groups, cheers, nudges or revives in v1.
--
-- Tokens from the Supabase OAuth 2.1 server carry a `client_id` claim; the app's own
-- sessions do not [Official: supabase.com/docs/guides/auth/oauth-server/token-security].
-- RESTRICTIVE policies are AND-ed with the permissive ones, so the app keeps working as before.

-- Group tables: closed to AI clients ---------------------------------------------------
create policy "no AI clients on groups"
  on public.groups as restrictive for all
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);

create policy "no AI clients on group members"
  on public.group_members as restrictive for all
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);

create policy "no AI clients on group habits"
  on public.group_habits as restrictive for all
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);

create policy "no AI clients on reactions"
  on public.reactions as restrictive for all
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);

create policy "no AI clients on revives"
  on public.revives as restrictive for all
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);

-- Personal tables: AI clients see only the caller's own rows (not what friends share). ------
create policy "AI clients: own profile only"
  on public.profiles as restrictive for all
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null or id = (select auth.uid()))
  with check ((select auth.jwt() ->> 'client_id') is null or id = (select auth.uid()));

create policy "AI clients: own habits only"
  on public.habits as restrictive for all
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null or user_id = (select auth.uid()))
  with check ((select auth.jwt() ->> 'client_id') is null or user_id = (select auth.uid()));

create policy "AI clients: own check-ins only"
  on public.check_ins as restrictive for all
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null or user_id = (select auth.uid()))
  with check ((select auth.jwt() ->> 'client_id') is null or user_id = (select auth.uid()));

-- Tasks are already owner-only (no sharing), so AI clients reach exactly the caller's tasks.

-- Group RPCs (security definer, so RLS does not stop them): refuse AI clients. ------------
create function private.refuse_ai_client()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if (select auth.jwt() ->> 'client_id') is not null then
    raise exception 'groups are not available to connected apps' using errcode = '42501';
  end if;
end;
$$;
revoke execute on function private.refuse_ai_client() from public, anon;
grant execute on function private.refuse_ai_client() to authenticated;

-- Bodies below are the 20261126120000_groups.sql versions plus the first `perform` line.
create or replace function public.create_group(group_name text)
returns public.groups
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  g public.groups;
begin
  perform private.refuse_ai_client();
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

create or replace function public.join_group(code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  gid uuid;
begin
  perform private.refuse_ai_client();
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

create or replace function public.leave_group(group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  perform private.refuse_ai_client();
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  delete from public.group_members m
  where m.group_id = leave_group.group_id and m.user_id = me;
end;
$$;

create or replace function public.regenerate_invite_code(group_id uuid)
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
  perform private.refuse_ai_client();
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
