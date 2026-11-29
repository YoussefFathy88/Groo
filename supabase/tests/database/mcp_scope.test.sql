-- MCP scope (D5A): tokens with a client_id claim (OAuth apps like Claude / ChatGPT) reach only
-- the caller's own habits, check-ins, profile and tasks. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

create schema scratch;
create table scratch.ids (k text primary key, v text not null);
grant usage on schema scratch to authenticated;
grant all on scratch.ids to authenticated;

insert into auth.users (id, email, raw_user_meta_data) values
  ('51111111-1111-1111-1111-111111111111', 'mcp-a@test.dev', '{"full_name":"Amal"}'),
  ('52222222-2222-2222-2222-222222222222', 'mcp-b@test.dev', '{"full_name":"Bassem"}');

insert into public.habits (id, user_id, name, icon, daily_target, category_key) values
  ('5aaaaaaa-0000-0000-0000-000000000001', '51111111-1111-1111-1111-111111111111', 'Prayer', 'mosque', 5, 'prayer'),
  ('5bbbbbbb-0000-0000-0000-000000000001', '52222222-2222-2222-2222-222222222222', 'Run', 'run', 1, 'sport');
insert into public.check_ins (habit_id, user_id, local_date, count) values
  ('5aaaaaaa-0000-0000-0000-000000000001', '51111111-1111-1111-1111-111111111111', current_date - 1, 2),
  ('5bbbbbbb-0000-0000-0000-000000000001', '52222222-2222-2222-2222-222222222222', current_date, 1);
insert into public.tasks (user_id, title) values ('51111111-1111-1111-1111-111111111111', 'Call mama');

-- A makes a group, B joins and shares Run; A and B cheer each other.
set local role authenticated;
set local request.jwt.claims = '{"sub":"51111111-1111-1111-1111-111111111111","role":"authenticated"}';
insert into scratch.ids select 'g', g.id::text from public.create_group('Squad') g;
insert into scratch.ids select 'code', invite_code from public.groups;

set local request.jwt.claims = '{"sub":"52222222-2222-2222-2222-222222222222","role":"authenticated"}';
select public.join_group((select v from scratch.ids where k = 'code'));
insert into public.group_habits (group_id, habit_id)
  select v::uuid, '5bbbbbbb-0000-0000-0000-000000000001' from scratch.ids where k = 'g';
insert into public.reactions (group_id, to_user, kind)
  select v::uuid, '51111111-1111-1111-1111-111111111111', 'nudge' from scratch.ids where k = 'g';

-- ===== A with the app's own session (no client_id): unchanged =====
set local request.jwt.claims = '{"sub":"51111111-1111-1111-1111-111111111111","role":"authenticated"}';
select is((select count(*)::int from public.groups), 1, 'app session: A sees the group');
select is((select count(*)::int from public.group_members), 2, 'app session: A sees both members');
select is((select count(*)::int from public.group_habits), 1, 'app session: A sees the shared habit');
select is((select count(*)::int from public.reactions), 1, 'app session: A sees the nudge');
select is((select count(*)::int from public.habits), 2, 'app session: A sees own + shared habit');
select is((select count(*)::int from public.check_ins), 2, 'app session: A sees own + shared check-ins');
select is((select count(*)::int from public.profiles), 2, 'app session: A sees own + co-member profile');

-- ===== A through an OAuth app (client_id claim) =====
set local request.jwt.claims = '{"sub":"51111111-1111-1111-1111-111111111111","role":"authenticated","client_id":"test-client"}';
select is((select count(*)::int from public.groups), 0, 'AI client: no groups');
select is((select count(*)::int from public.group_members), 0, 'AI client: no group members');
select is((select count(*)::int from public.group_habits), 0, 'AI client: no group shares');
select is((select count(*)::int from public.reactions), 0, 'AI client: no cheers or nudges');
select is((select count(*)::int from public.revives), 0, 'AI client: no revives');
select is((select count(*)::int from public.habits), 1, 'AI client: only own habit (friend''s shared one hidden)');
select is((select count(*)::int from public.check_ins), 1, 'AI client: only own check-ins');
select is((select count(*)::int from public.profiles), 1, 'AI client: only own profile');
select is((select count(*)::int from public.tasks), 1, 'AI client: own tasks');

select throws_ok($$ select public.create_group('AI group') $$, '42501', null, 'AI client cannot create a group');
select throws_ok(
  $$ select public.join_group((select v from scratch.ids where k = 'code')) $$,
  '42501', null, 'AI client cannot join a group');
select throws_ok(
  $$ select public.leave_group((select v::uuid from scratch.ids where k = 'g')) $$,
  '42501', null, 'AI client cannot leave a group');
select throws_ok(
  $$ select public.regenerate_invite_code((select v::uuid from scratch.ids where k = 'g')) $$,
  '42501', null, 'AI client cannot change the invite code');
select throws_ok(
  $$ insert into public.group_habits (group_id, habit_id)
     select v::uuid, '5aaaaaaa-0000-0000-0000-000000000001' from scratch.ids where k = 'g' $$,
  '42501', null, 'AI client cannot share a habit');
select throws_ok(
  $$ insert into public.reactions (group_id, to_user, kind)
     select v::uuid, '52222222-2222-2222-2222-222222222222', 'cheer' from scratch.ids where k = 'g' $$,
  '42501', null, 'AI client cannot cheer');

select lives_ok(
  $$ insert into public.check_ins (habit_id, local_date, count) values ('5aaaaaaa-0000-0000-0000-000000000001', current_date, 1) $$,
  'AI client can log own habit');
select lives_ok(
  $$ update public.check_ins set count = 2 where habit_id = '5aaaaaaa-0000-0000-0000-000000000001' and local_date = current_date $$,
  'AI client can add to own check-in');
select lives_ok($$ insert into public.tasks (title, due_date) values ('Buy dates', current_date) $$, 'AI client can add a task');
update public.check_ins set count = 1 where habit_id = '5bbbbbbb-0000-0000-0000-000000000001';

-- ===== Back to the app session: group still intact, friend's row untouched =====
set local request.jwt.claims = '{"sub":"51111111-1111-1111-1111-111111111111","role":"authenticated"}';
select is((select count(*)::int from public.group_members), 2, 'group untouched after AI attempts');
select is((select count(*)::int from public.reactions), 1, 'no cheer was added by the AI client');
select is(
  (select count from public.check_ins where habit_id = '5aaaaaaa-0000-0000-0000-000000000001' and local_date = current_date)::int,
  2, 'the AI client''s log shows in the app');
select is((select count(*)::int from public.tasks), 2, 'the AI client''s task shows in the app');
select lives_ok($$ select public.regenerate_invite_code((select v::uuid from scratch.ids where k = 'g')) $$,
  'app session still runs group RPCs');

select * from finish();
rollback;
