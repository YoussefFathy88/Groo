-- Admin dashboard (G2): only admins (app session) get aggregate numbers, never PII.
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

-- Start from an empty app (the local stack may hold demo data). Rolled back at the end.
delete from public.waitlist;
delete from public.groups;
delete from auth.users;

insert into auth.users (id, email, created_at) values
  ('a1111111-1111-1111-1111-111111111111', 'admin@test.dev', now() - interval '10 days'),
  ('a2222222-2222-2222-2222-222222222222', 'friend@test.dev', now() - interval '10 days'),
  ('a3333333-3333-3333-3333-333333333333', 'quiet@test.dev', now() - interval '10 days');
insert into private.admins (user_id) values ('a1111111-1111-1111-1111-111111111111');

insert into public.habits (id, user_id, name, icon, daily_target) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'Read', 'book', 1),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'a2222222-2222-2222-2222-222222222222', 'Run', 'run', 1);
-- Admin returns on day +1; friend on day +5 (D7 only); quiet never comes back.
insert into public.check_ins (habit_id, user_id, local_date, count) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', current_date - 1, 1),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'a2222222-2222-2222-2222-222222222222', current_date, 1);
-- Back-date the rows (the trigger would stamp now()).
alter table public.check_ins disable trigger check_ins_set_logged_on;
update public.check_ins set created_at = now() - interval '9 days', updated_at = now() - interval '9 days'
  where user_id = 'a1111111-1111-1111-1111-111111111111';
update public.check_ins set created_at = now() - interval '5 days', updated_at = now() - interval '5 days'
  where user_id = 'a2222222-2222-2222-2222-222222222222';
alter table public.check_ins enable trigger check_ins_set_logged_on;
-- Admin logs again today, so both group members logged in the last 7 days.
insert into public.check_ins (habit_id, user_id, local_date, count) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', current_date, 1);
insert into public.tasks (user_id, title) values ('a3333333-3333-3333-3333-333333333333', 'Later');
update public.tasks set created_at = now() - interval '10 days';

-- Admin and friend are in one group, both logged within 7 days.
insert into public.groups (id, name, invite_code) values ('a9999999-0000-0000-0000-000000000001', 'Squad', 'ABCDEFGH');
insert into public.group_members (group_id, user_id, role) values
  ('a9999999-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('a9999999-0000-0000-0000-000000000001', 'a2222222-2222-2222-2222-222222222222', 'member');
insert into public.waitlist (email) values ('w1@test.dev'), ('w2@test.dev');

-- An old task (60 days ago, outside the 37-day activity window) must not change any number but the total.
insert into public.tasks (user_id, title, created_at) values ('a3333333-3333-3333-3333-333333333333', 'Old', now() - interval '60 days');

-- ===== Structure =====
select has_index('public', 'check_ins', 'check_ins_updated_at_idx', 'index: check_ins.updated_at');
select has_index('public', 'tasks', 'tasks_created_at_idx', 'index: tasks.created_at');
select has_index('public', 'tasks', 'tasks_done_at_idx', 'index: tasks.done_at');
select ok(not has_table_privilege('authenticated', 'private.admins', 'select'), 'admins table: no select for signed-in users');
select ok(not has_table_privilege('anon', 'private.admins', 'select'), 'admins table: no select for anon');
select ok(not has_function_privilege('anon', 'public.admin_metrics()', 'execute'), 'anon cannot call admin_metrics');
select ok(not has_function_privilege('anon', 'public.is_admin()', 'execute'), 'anon cannot call is_admin');

-- ===== anon =====
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$ select public.admin_metrics() $$, '42501', null, 'anon: admin_metrics refused');
select throws_ok($$ select * from private.admins $$, '42501', null, 'anon: admins table refused');

-- ===== non-admin =====
set local role authenticated;
set local request.jwt.claims = '{"sub":"a2222222-2222-2222-2222-222222222222","role":"authenticated"}';
select is(public.is_admin(), false, 'non-admin: is_admin() is false');
select throws_ok($$ select public.admin_metrics() $$, '42501', 'admins only', 'non-admin: admin_metrics refused');
select throws_ok($$ select * from private.admins $$, '42501', null, 'non-admin: admins table refused');

-- ===== admin through an AI client (client_id claim) =====
set local request.jwt.claims = '{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated","client_id":"test-client"}';
select is(public.is_admin(), false, 'AI token: is_admin() is false even for an admin');
select throws_ok($$ select public.admin_metrics() $$, '42501', null, 'AI token: admin_metrics refused');

-- ===== admin, app session =====
set local request.jwt.claims = '{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}';
select is(public.is_admin(), true, 'admin: is_admin() is true');

create temp table m on commit drop as select public.admin_metrics() as j;
select is((select (j ->> 'total_users')::int from m), 3, 'admin: total users');
select is((select (j ->> 'active_groups')::int from m), 1, 'admin: 1 active group');
select is((select (j ->> 'total_check_ins')::int from m), 3, 'admin: total check-ins');
select is((select (j ->> 'total_tasks')::int from m), 2, 'admin: total tasks (old one included)');
select is((select (j ->> 'waitlist_total')::int from m), 2, 'admin: waitlist total');
select is((select jsonb_array_length(j -> 'signups_by_day') from m), 30, 'admin: 30 signup days');
select is(
  (select c from m, jsonb_array_elements(j -> 'cohorts') c where (c ->> 'signups')::int = 3),
  jsonb_build_object(
    'day', (now() at time zone 'UTC')::date - 10, 'signups', 3, 'd1_returned', 1, 'd7_returned', 2,
    'd1_ready', true, 'd7_ready', true
  ),
  'admin: cohort D1 = 1 of 3, D7 = 2 of 3'
);
select is(
  (select (d ->> 'count')::int from m, jsonb_array_elements(j -> 'daily_active') d
   where (d ->> 'day')::date = (now() at time zone 'UTC')::date - 5),
  1,
  'admin: 1 daily active user 5 days ago'
);

-- No PII anywhere in the result: no emails, no user ids.
select ok((select j::text not like '%@%' from m), 'no emails in the result');
select ok((select j::text not like '%a1111111%' and j::text not like '%a2222222%' from m), 'no user ids in the result');
select is(
  (select array_agg(k order by k) from m, jsonb_object_keys(j) k),
  array['active_groups', 'cohorts', 'daily_active', 'generated_at', 'signups_by_day', 'total_check_ins',
        'total_groups', 'total_habits', 'total_tasks', 'total_users', 'waitlist_confirmed', 'waitlist_total'],
  'only aggregate keys'
);

select * from finish();
rollback;
