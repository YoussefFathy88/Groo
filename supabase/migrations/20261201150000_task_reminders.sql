-- Task reminders (2026-12-01, 2A): a task can get an optional reminder time (15-minute steps).
-- A web push with the task text arrives at that time on the task's day. The morning reminder
-- (20261129130000_reminders.sql) stays as it is.
-- Flow: same pg_cron job every 15 min -> send-reminders Edge Function -> public.task_reminders_due()
-- -> Web Push -> public.mark_task_reminded().

-- remind_at: local wall-clock time in the owner's profile timezone, on the task's due_date.
--   null = no reminder. A reminder needs a day (the app picks today / tomorrow when there is none).
-- reminder_sent_at: when the push went out. Written by the server only (no grant).
alter table public.tasks
  add column remind_at time(0)
    check (remind_at is null or (extract(minute from remind_at)::int % 15 = 0
      and extract(second from remind_at) = 0)),
  add column reminder_sent_at timestamptz,
  add constraint tasks_remind_at_needs_day check (remind_at is null or due_date is not null);

-- The owner may set it like any other task field. AI clients (client_id tokens) may too: they may
-- already add and edit tasks (D5A, server hardening), and a reminder only reaches the owner's own
-- devices. The MCP server does not expose it in v1.
grant insert (remind_at) on public.tasks to authenticated;
grant update (remind_at) on public.tasks to authenticated;

-- Clearing the day clears the reminder (no reminder without a day; also covers the MCP server and
-- older app builds that only send due_date). Changing the day or the time sends it again.
create function private.task_reminder_reset()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.due_date is null then
    new.remind_at := null;
  end if;
  if tg_op = 'UPDATE'
     and (new.due_date is distinct from old.due_date or new.remind_at is distinct from old.remind_at) then
    new.reminder_sent_at := null;
  end if;
  return new;
end;
$$;
revoke execute on function private.task_reminder_reset() from public, anon, authenticated;

create trigger tasks_reminder_reset
  before insert or update of due_date, remind_at on public.tasks
  for each row execute function private.task_reminder_reset();

-- The sender only ever looks at open, unsent reminders: keep that set small and indexed.
create index tasks_reminder_due_idx on public.tasks (due_date)
  where remind_at is not null and done_at is null and reminder_sent_at is null;

-- Which task reminders are due now -----------------------------------------------------------
-- Same window rule as the morning reminder: the task's day + time was reached in the owner's
-- timezone less than 2 hours ago, the task is open, not sent yet, and the owner has a device.
-- Works whether or not the morning reminder is on. The task note is never returned.
create function public.task_reminders_due(p_at timestamptz default now())
returns table (
  task_id uuid,
  user_id uuid,
  locale text,
  title text,
  subscriptions jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    t.id,
    t.user_id,
    pr.locale,
    t.title,
    (
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)
             order by s.created_at)
      from public.push_subscriptions s
      where s.user_id = t.user_id
    )
  from public.tasks t
  join public.profiles pr on pr.id = t.user_id
  cross join lateral (select private.local_now(pr.timezone, p_at) as local_now) l
  where t.remind_at is not null
    and t.done_at is null
    and t.reminder_sent_at is null
    -- Every timezone's local day is within one day of UTC; the 2-hour window adds one more.
    and t.due_date between (p_at at time zone 'UTC')::date - 2 and (p_at at time zone 'UTC')::date + 1
    and t.due_date + t.remind_at <= l.local_now
    and l.local_now - (t.due_date + t.remind_at) < interval '2 hours'
    and exists (select 1 from public.push_subscriptions s where s.user_id = t.user_id)
  order by t.due_date, t.remind_at, t.created_at;
$$;
revoke execute on function public.task_reminders_due(timestamptz) from public, anon, authenticated;
grant execute on function public.task_reminders_due(timestamptz) to service_role;

-- After a run: mark the sent ones. Only tasks whose reminder is still reached (the owner may have
-- moved it later while the push was going out; that new time then still fires).
create function public.mark_task_reminded(p_task_ids uuid[], p_at timestamptz default now())
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  with updated as (
    update public.tasks t
    set reminder_sent_at = p_at
    from public.profiles pr
    where pr.id = t.user_id
      and t.id = any (p_task_ids)
      and t.reminder_sent_at is null
      and t.remind_at is not null
      and t.due_date + t.remind_at <= private.local_now(pr.timezone, p_at)
    returning 1
  )
  select count(*)::int from updated;
$$;
revoke execute on function public.mark_task_reminded(uuid[], timestamptz) from public, anon, authenticated;
grant execute on function public.mark_task_reminded(uuid[], timestamptz) to service_role;
