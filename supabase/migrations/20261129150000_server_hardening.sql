-- Server hardening (2026-11-29, reviewer findings on reminders + MCP). Plan: docs/server-plan.md.
--  1. AI tokens (client_id claim) may only do what the MCP server does (D5A): read own data,
--     log habits, add tasks, edit/complete tasks. No devices, no profile/habit changes, no deletes.
--  2. Push endpoints only on the known Web Push services (no SSRF from the reminder sender).
--  4. Friends can't read anyone's reminder time.
--  5. A timezone change re-baselines the reminder (never twice, never skipped).
--  6. register_push_subscription(): a shared browser moves to the person who subscribes last.

-- 1. AI clients: writes limited to logging and tasks ----------------------------------------
-- RESTRICTIVE policies are AND-ed with the permissive ones; the app's own sessions (no
-- client_id) are unchanged. Tokens from the Supabase OAuth server carry client_id.
create policy "no AI clients on push subscriptions"
  on public.push_subscriptions as restrictive for all
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);

create policy "AI clients cannot add profiles"
  on public.profiles as restrictive for insert
  to authenticated
  with check ((select auth.jwt() ->> 'client_id') is null);
create policy "AI clients cannot change profiles"
  on public.profiles as restrictive for update
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);
create policy "AI clients cannot delete profiles"
  on public.profiles as restrictive for delete
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);

create policy "AI clients cannot add habits"
  on public.habits as restrictive for insert
  to authenticated
  with check ((select auth.jwt() ->> 'client_id') is null);
create policy "AI clients cannot change habits"
  on public.habits as restrictive for update
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);
create policy "AI clients cannot delete habits"
  on public.habits as restrictive for delete
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);

-- The consent screen says "it can't delete anything": logging only ever adds (+1).
create policy "AI clients cannot delete check-ins"
  on public.check_ins as restrictive for delete
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);

create policy "AI clients cannot delete tasks"
  on public.tasks as restrictive for delete
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);

-- For security definer RPCs (RLS does not stop them). Generic wording, unlike
-- private.refuse_ai_client() which is about groups.
create function private.refuse_connected_app()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if (select auth.jwt() ->> 'client_id') is not null then
    raise exception 'not available to connected apps' using errcode = '42501';
  end if;
end;
$$;
revoke execute on function private.refuse_connected_app() from public, anon;
grant execute on function private.refuse_connected_app() to authenticated;

-- 2. Push endpoints: known Web Push services only ---------------------------------------------
-- Parsed by hand on purpose: https, then the host (lowercase letters, digits, dots, dashes
-- only, so no userinfo "@", no ":port", no "%"-escapes or backslashes), then / ? # or the end.
-- Host = an exact service host or a subdomain of a service domain.
create function private.is_push_endpoint(url text)
returns boolean
language sql
immutable
strict
set search_path = ''
as $$
  select coalesce((
    select h = 'fcm.googleapis.com'
        or h = 'web.push.apple.com'
        or h like '%.push.services.mozilla.com'
        or h like '%.notify.windows.com'
    from (select substring(url from '^https://([a-z0-9.-]+)(?:[/?#]|$)') as h) parsed
    where url !~ '[[:space:]\\]'
      and char_length(url) <= 1000
      and h !~ '\.\.|^\.|\.$'
  ), false);
$$;
revoke execute on function private.is_push_endpoint(text) from public, anon;
grant execute on function private.is_push_endpoint(text) to authenticated, service_role;

-- Drop rows saved under the old "^https://" check that are not on a push service.
delete from public.push_subscriptions s where not private.is_push_endpoint(s.endpoint);

alter table public.push_subscriptions
  drop constraint push_subscriptions_endpoint_check,
  add constraint push_subscriptions_endpoint_check check (private.is_push_endpoint(endpoint));

-- 6. Shared browser: the endpoint moves to whoever subscribes on it last ------------------------
-- The app calls this instead of inserting. Plain inserts are closed, so every device goes
-- through the same checks.
create function public.register_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  new_id uuid;
begin
  perform private.refuse_connected_app();
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not coalesce(private.is_push_endpoint(p_endpoint), false) then
    raise exception 'not a web push endpoint' using errcode = '22023';
  end if;
  -- This browser now belongs to the caller: drop it from whoever had it (maybe the caller).
  -- If the 5-device cap below fails, the whole call rolls back and that row comes back.
  delete from public.push_subscriptions s where s.endpoint = p_endpoint;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (me, p_endpoint, p_p256dh, p_auth) -- the limit trigger still checks max 5 per user
  returning id into new_id;
  return new_id;
end;
$$;
revoke execute on function public.register_push_subscription(text, text, text) from public, anon;
grant execute on function public.register_push_subscription(text, text, text) to authenticated;

revoke insert on public.push_subscriptions from authenticated;

-- 4. Reminder settings are private ---------------------------------------------------------
-- Friends read each other's profile rows (name, avatar, timezone). Column grants leave out
-- reminder_time and last_reminded_on for everyone; the owner reads their time through
-- get_my_reminder_time(). The app never selects * on profiles.
revoke select on public.profiles from authenticated;
grant select (id, display_name, avatar, locale, timezone, created_at) on public.profiles to authenticated;

create function public.get_my_reminder_time()
returns time
language sql
stable
security definer
set search_path = ''
as $$
  select pr.reminder_time from public.profiles pr where pr.id = (select auth.uid());
$$;
revoke execute on function public.get_my_reminder_time() from public, anon;
grant execute on function public.get_my_reminder_time() to authenticated;

-- 5. Timezone change re-baselines the reminder ----------------------------------------------
-- reminder_time changed: same rule as before (a time already passed today starts tomorrow;
-- moved to a time still ahead today fires today).
-- Only timezone changed (travel, or the phone's zone synced): last_reminded_on was a day in
-- the old zone. If today's slot already passed in the new zone, count today as done (no
-- second reminder a few hours after the last one). If it is still ahead, keep the day (so
-- today's reminder already sent in the old zone is not sent again), unless that day is after
-- the new local today: an eastern "tomorrow" would skip real mornings, so move it to yesterday.
create or replace function private.set_reminder_baseline()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  local_now timestamp;
begin
  if new.reminder_time is null then
    return new;
  end if;
  if new.reminder_time is distinct from old.reminder_time then
    local_now := private.local_now(new.timezone, now());
    if local_now::time >= new.reminder_time then
      new.last_reminded_on := local_now::date;
    elsif new.last_reminded_on >= local_now::date then
      new.last_reminded_on := null;
    end if;
  elsif new.timezone is distinct from old.timezone then
    local_now := private.local_now(new.timezone, now());
    if local_now::time >= new.reminder_time then
      new.last_reminded_on := local_now::date;
    elsif new.last_reminded_on > local_now::date then
      new.last_reminded_on := local_now::date - 1;
    end if;
  end if;
  return new;
end;
$$;

drop trigger profiles_set_reminder_baseline on public.profiles;
create trigger profiles_set_reminder_baseline
  before update of reminder_time, timezone on public.profiles
  for each row execute function private.set_reminder_baseline();
