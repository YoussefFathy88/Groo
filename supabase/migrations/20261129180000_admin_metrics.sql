-- Admin dashboard (2026-11-29, G2): our own numbers from our own database, no outside analytics.
-- Only admins (private.admins) can read them, only as aggregates: no names, no emails, no ids.
-- Nobody is made admin here. Add Joee by hand (supabase/seed-admin.sql).
--
-- How the numbers are counted (all days are UTC calendar days):
--  * Activity = a check-in created or changed (created_at / updated_at), or a task added or
--    marked done (created_at / done_at). An undone check-in (row deleted) leaves no trace.
--  * Signup day = auth.users.created_at (UTC date).
--  * D1 return: the user had activity on signup day + 1.
--    D7 return: the user had activity on any day from signup day + 1 to + 7.
--    A cohort counts for D1 / D7 only once that window has fully passed (d1_ready / d7_ready).
--  * Daily active users: distinct users with activity that day.
--  * Active group: 2 or more members who logged a check-in in the last 7 days.

create table private.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
-- Not exposed: the API does not serve schema private, and nobody gets table rights.
alter table private.admins enable row level security;
revoke all on private.admins from public, anon, authenticated;

-- True only for an admin using the app's own session. AI tokens (client_id claim) get false.
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.jwt() ->> 'client_id') is null
    and exists (select 1 from private.admins a where a.user_id = (select auth.uid()));
$$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create function public.admin_metrics()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'UTC')::date;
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

  -- Waitlist: confirmed vs not once double opt-in adds confirmed_at; total until then.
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

  with activity as (
    select c.user_id, (c.created_at at time zone 'UTC')::date as day from public.check_ins c
    union
    select c.user_id, (c.updated_at at time zone 'UTC')::date from public.check_ins c
    union
    select t.user_id, (t.created_at at time zone 'UTC')::date from public.tasks t
    union
    select t.user_id, (t.done_at at time zone 'UTC')::date from public.tasks t where t.done_at is not null
  ),
  users as (
    select u.id, (u.created_at at time zone 'UTC')::date as signup_day from auth.users u
  ),
  days as (
    select d::date as day from generate_series(today - 29, today, interval '1 day') d
  ),
  cohorts as (
    select
      u.signup_day as day,
      count(*) as signups,
      count(*) filter (
        where exists (select 1 from activity a where a.user_id = u.id and a.day = u.signup_day + 1)
      ) as d1,
      count(*) filter (
        where exists (
          select 1 from activity a
          where a.user_id = u.id and a.day between u.signup_day + 1 and u.signup_day + 7
        )
      ) as d7
    from users u
    where u.signup_day >= today - 29
    group by u.signup_day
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
      select jsonb_agg(jsonb_build_object(
        'day', d.day,
        'count', (select count(distinct a.user_id) from activity a where a.day = d.day)
      ) order by d.day)
      from days d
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
