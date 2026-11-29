-- Morning reminder (2026-11-29, D3A + S1A/S5A): one daily web push at a time the user picks
-- (15-minute steps). It lists today's habits that are not full yet + today's open tasks.
-- Flow: pg_cron every 15 min -> private.invoke_send_reminders() -> pg_net POST to the
-- `send-reminders` Edge Function (shared secret) -> public.reminders_due() -> Web Push (VAPID)
-- -> public.mark_reminded(). Plan: docs/server-plan.md.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron; -- lives in pg_catalog, creates schema `cron`

-- Profile settings -----------------------------------------------------------------
-- reminder_time: local wall-clock time in the profile timezone. null = reminder off.
-- last_reminded_on: the user's local day of the last reminder. Written by the server only.
alter table public.profiles
  add column reminder_time time(0)
    check (reminder_time is null or (extract(minute from reminder_time)::int % 15 = 0
      and extract(second from reminder_time) = 0)),
  add column last_reminded_on date;

-- The user may change reminder_time (same column-grant pattern as the other profile fields).
-- last_reminded_on is not granted, so only the server (service_role / definer functions) writes it.
grant update (reminder_time) on public.profiles to authenticated;

create index profiles_reminder_time_idx on public.profiles (reminder_time)
  where reminder_time is not null;

-- Local wall-clock time for a timezone. A bad timezone name falls back to UTC
-- (same rule as check_ins.logged_on), so one broken profile never breaks the whole run.
create function private.local_now(tz text, at_time timestamptz)
returns timestamp
language plpgsql
stable
set search_path = ''
as $$
begin
  return at_time at time zone coalesce(tz, 'UTC');
exception when others then
  return at_time at time zone 'UTC';
end;
$$;
revoke execute on function private.local_now(text, timestamptz) from public, anon;
grant execute on function private.local_now(text, timestamptz) to authenticated; -- used by the trigger below

-- Turning the reminder on (or moving it) after today's slot has passed starts it tomorrow,
-- so nobody gets a "morning" reminder in the afternoon right after saving. Moving it to a
-- time still ahead today lets today's reminder come at the new time.
create function private.set_reminder_baseline()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  local_now timestamp;
begin
  if new.reminder_time is not null and new.reminder_time is distinct from old.reminder_time then
    local_now := private.local_now(new.timezone, now());
    if local_now::time >= new.reminder_time then
      new.last_reminded_on := local_now::date;
    elsif new.last_reminded_on >= local_now::date then
      -- Moved to a later time today: that time still fires today (the user expects it),
      -- even if an earlier pick or reminder already counted today.
      new.last_reminded_on := null;
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function private.set_reminder_baseline() from public, anon, authenticated;

create trigger profiles_set_reminder_baseline
  before update of reminder_time on public.profiles
  for each row execute function private.set_reminder_baseline();

-- Push subscriptions: one row per browser/device that said yes -------------------------
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 1 and 200),
  auth text not null check (char_length(auth) between 1 and 100),
  created_at timestamptz not null default now(),
  last_ok_at timestamptz -- last push the push service accepted (server only)
);
create index push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

-- Max 5 devices per user, so nobody can make the server post to a long list of URLs.
create function private.check_push_subscription_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('push_subscriptions'), hashtext(new.user_id::text));
  if (select count(*) from public.push_subscriptions s where s.user_id = new.user_id) >= 5 then
    raise exception 'too many push subscriptions' using errcode = '54000';
  end if;
  return new;
end;
$$;
revoke execute on function private.check_push_subscription_limit() from public, anon, authenticated;

create trigger push_subscriptions_limit
  before insert on public.push_subscriptions
  for each row execute function private.check_push_subscription_limit();

alter table public.push_subscriptions enable row level security;

-- Start from zero. Owner may read, add and remove; no update; no anon at all.
revoke all on public.push_subscriptions from public, anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;
grant insert (endpoint, p256dh, auth) on public.push_subscriptions to authenticated;

create policy "read own push subscriptions"
  on public.push_subscriptions for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "add own push subscriptions"
  on public.push_subscriptions for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "remove own push subscriptions"
  on public.push_subscriptions for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- Who is due now ----------------------------------------------------------------------
-- Due = has a device, reminder on, the slot was reached in their own timezone less than
-- 2 hours ago (cron runs every 15 min; the window catches a missed run but never sends a
-- "morning" reminder hours late), and not reminded yet on their local today.
-- Returns today's habits that are not full yet (count < target) and today's open tasks
-- (due today or earlier, like the Today screen), plus the devices to send to.
create function public.reminders_due(p_at timestamptz default now())
returns table (
  user_id uuid,
  locale text,
  local_date date,
  habits jsonb,
  tasks jsonb,
  subscriptions jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  with candidates as (
    select pr.id, pr.locale, pr.reminder_time, pr.last_reminded_on,
           private.local_now(pr.timezone, p_at) as local_now
    from public.profiles pr
    where pr.reminder_time is not null
      and exists (select 1 from public.push_subscriptions s where s.user_id = pr.id)
  ),
  due as (
    select c.id, c.locale, c.local_now::date as today
    from candidates c
    where c.local_now::time >= c.reminder_time
      and c.local_now::time - c.reminder_time < interval '2 hours' -- (time - time never wraps)
      and (c.last_reminded_on is null or c.last_reminded_on < c.local_now::date)
  )
  select
    d.id,
    d.locale,
    d.today,
    coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', h.name, 'icon', h.icon,
               'count', coalesce(ci.count, 0), 'target', h.daily_target)
             order by h.created_at)
      from public.habits h
      left join public.check_ins ci on ci.habit_id = h.id and ci.local_date = d.today
      where h.user_id = d.id
        and h.archived_at is null
        and coalesce(ci.count, 0) < h.daily_target
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object('title', t.title, 'due_date', t.due_date)
             order by t.due_date, t.created_at)
      from public.tasks t
      where t.user_id = d.id
        and t.done_at is null
        and t.due_date is not null
        and t.due_date <= d.today
    ), '[]'::jsonb),
    (
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)
             order by s.created_at)
      from public.push_subscriptions s
      where s.user_id = d.id
    )
  from due d;
$$;
revoke execute on function public.reminders_due(timestamptz) from public, anon, authenticated;
grant execute on function public.reminders_due(timestamptz) to service_role;

-- After a run: remember the local day each user was reminded on (so once a day at most).
create function public.mark_reminded(p_user_ids uuid[], p_at timestamptz default now())
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  with updated as (
    update public.profiles pr
    set last_reminded_on = private.local_now(pr.timezone, p_at)::date
    where pr.id = any (p_user_ids)
    returning 1
  )
  select count(*)::int from updated;
$$;
revoke execute on function public.mark_reminded(uuid[], timestamptz) from public, anon, authenticated;
grant execute on function public.mark_reminded(uuid[], timestamptz) to service_role;

-- Schedule ------------------------------------------------------------------------------
-- The cron job calls the Edge Function only when both Vault secrets exist:
--   reminders_function_url  e.g. https://<project>.supabase.co/functions/v1/send-reminders
--   reminders_secret        same value as the function's REMINDERS_SECRET
-- Without them (local stack, or live before the Gate) every run is a no-op.
create function private.invoke_send_reminders()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  fn_url text;
  secret text;
begin
  select ds.decrypted_secret into fn_url from vault.decrypted_secrets ds where ds.name = 'reminders_function_url';
  select ds.decrypted_secret into secret from vault.decrypted_secrets ds where ds.name = 'reminders_secret';
  if fn_url is null or secret is null then
    return null;
  end if;
  return net.http_post(
    url := fn_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-reminders-secret', secret),
    timeout_milliseconds := 30000
  );
end;
$$;
revoke execute on function private.invoke_send_reminders() from public, anon, authenticated;

-- Every 15 minutes, on the slot (:00, :15, :30, :45). Same name = replaces an older schedule.
select cron.schedule('send-reminders', '*/15 * * * *', 'select private.invoke_send_reminders()');
