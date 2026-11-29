-- Admin metrics, cheaper (2026-11-29, G2 review fix). Same output as 20261129180000_admin_metrics.sql,
-- same counting rules (see that file), but:
--  * activity is read only for the last 37 days (30 shown days + the 7-day D7 window), using
--    index-friendly timestamp filters, and boiled down once to one row per (user, day);
--  * D1 / D7 and daily active users are joins on that small set, not one subquery per row.

-- Indexes for the activity window. A check-in's updated_at is never before its created_at
-- (default now(), then the touch trigger), so one index on updated_at finds every recent row.
create index if not exists check_ins_updated_at_idx on public.check_ins (updated_at);
create index if not exists tasks_created_at_idx on public.tasks (created_at);
create index if not exists tasks_done_at_idx on public.tasks (done_at) where done_at is not null;

create or replace function public.admin_metrics()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'UTC')::date;
  first_day date := today - 36;
  since timestamptz := (today - 36)::timestamp at time zone 'UTC';
  waitlist_total bigint;
  waitlist_confirmed bigint;
  result jsonb;
begin
  if (select auth.jwt() ->> 'client_id') is not null then
    raise exception 'not available to connected apps' using errcode = '42501';
  end if;
  if not exists (select 1 from private.admins a where a.user_id = (select auth.uid())) then
    raise exception 'admins only' using errcode = '42501';
  end if;

  if exists (
    select 1 from pg_catalog.pg_attribute
    where attrelid = 'public.waitlist'::regclass and attname = 'confirmed_at' and not attisdropped
  ) then
    execute 'select count(*), count(*) filter (where confirmed_at is not null) from public.waitlist'
      into waitlist_total, waitlist_confirmed;
  else
    select count(*) into waitlist_total from public.waitlist;
    waitlist_confirmed := null;
  end if;

  with recent_check_ins as (
    select c.user_id, c.created_at, c.updated_at from public.check_ins c where c.updated_at >= since
  ),
  raw_activity as (
    select r.user_id, (r.created_at at time zone 'UTC')::date as day from recent_check_ins r
    union all
    select r.user_id, (r.updated_at at time zone 'UTC')::date from recent_check_ins r
    union all
    select t.user_id, (t.created_at at time zone 'UTC')::date from public.tasks t where t.created_at >= since
    union all
    select t.user_id, (t.done_at at time zone 'UTC')::date from public.tasks t where t.done_at >= since
  ),
  -- One row per (user, day), computed once.
  activity as materialized (
    select distinct a.user_id, a.day from raw_activity a where a.day >= first_day
  ),
  users as (
    select u.id, (u.created_at at time zone 'UTC')::date as signup_day from auth.users u
  ),
  new_users as (
    select u.id, u.signup_day from users u where u.signup_day >= today - 29
  ),
  returns as (
    select
      n.id,
      bool_or(a.day = n.signup_day + 1) as d1,
      bool_or(a.day between n.signup_day + 1 and n.signup_day + 7) as d7
    from new_users n
    join activity a on a.user_id = n.id and a.day between n.signup_day + 1 and n.signup_day + 7
    group by n.id
  ),
  cohorts as (
    select
      n.signup_day as day,
      count(*) as signups,
      count(*) filter (where r.d1) as d1,
      count(*) filter (where r.d7) as d7
    from new_users n
    left join returns r on r.id = n.id
    group by n.signup_day
  ),
  days as (
    select d::date as day from generate_series(today - 29, today, interval '1 day') d
  ),
  dau as (
    select a.day, count(*) as users from activity a where a.day >= today - 29 group by a.day
  ),
  active_groups as (
    select m.group_id
    from public.group_members m
    where exists (
      select 1 from public.check_ins c
      where c.user_id = m.user_id and c.created_at >= now() - interval '7 days'
    )
    group by m.group_id
    having count(*) >= 2
  )
  select jsonb_build_object(
    'generated_at', now(),
    'total_users', (select count(*) from users),
    'signups_by_day', (
      select jsonb_agg(jsonb_build_object('day', d.day, 'count', coalesce(c.signups, 0)) order by d.day)
      from days d left join cohorts c on c.day = d.day
    ),
    'cohorts', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', c.day,
        'signups', c.signups,
        'd1_returned', c.d1,
        'd7_returned', c.d7,
        'd1_ready', c.day + 1 < today,
        'd7_ready', c.day + 7 < today
      ) order by c.day), '[]'::jsonb)
      from cohorts c
    ),
    'daily_active', (
      select jsonb_agg(jsonb_build_object('day', d.day, 'count', coalesce(x.users, 0)) order by d.day)
      from days d left join dau x on x.day = d.day
    ),
    'active_groups', (select count(*) from active_groups),
    'total_groups', (select count(*) from public.groups),
    'total_habits', (select count(*) from public.habits where archived_at is null),
    'total_check_ins', (select count(*) from public.check_ins),
    'total_tasks', (select count(*) from public.tasks),
    'waitlist_total', waitlist_total,
    'waitlist_confirmed', waitlist_confirmed
  ) into result;

  return result;
end;
$$;
revoke execute on function public.admin_metrics() from public, anon;
grant execute on function public.admin_metrics() to authenticated;
