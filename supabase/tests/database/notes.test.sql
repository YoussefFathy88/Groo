-- Notes (1A): private notes on tasks and habits. A friend who can read a shared habit must
-- never read its note. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

create schema scratch;
create table scratch.ids (k text primary key, v text not null);
grant usage on schema scratch to authenticated;
grant all on scratch.ids to authenticated;

insert into auth.users (id, email) values
  ('61111111-1111-1111-1111-111111111111', 'note-a@test.dev'),
  ('62222222-2222-2222-2222-222222222222', 'note-b@test.dev'),
  ('63333333-3333-3333-3333-333333333333', 'note-c@test.dev');

insert into public.habits (id, user_id, name, icon, daily_target, category_key) values
  ('6aaaaaaa-0000-0000-0000-000000000001', '61111111-1111-1111-1111-111111111111', 'Run', 'run', 1, 'sport'),
  ('6aaaaaaa-0000-0000-0000-000000000002', '61111111-1111-1111-1111-111111111111', 'Read', 'read', 1, null),
  ('6bbbbbbb-0000-0000-0000-000000000001', '62222222-2222-2222-2222-222222222222', 'Quran', 'book', 1, 'quran'),
  ('6ccccccc-0000-0000-0000-000000000001', '63333333-3333-3333-3333-333333333333', 'Stranger habit', 'run', 1, null);

-- A makes a group, B joins; A shares Run with it.
set local role authenticated;
set local request.jwt.claims = '{"sub":"61111111-1111-1111-1111-111111111111","role":"authenticated"}';
insert into scratch.ids select 'g', g.id::text from public.create_group('Squad') g;
insert into scratch.ids select 'code', invite_code from public.groups;
insert into public.group_habits (group_id, habit_id)
  select v::uuid, '6aaaaaaa-0000-0000-0000-000000000001' from scratch.ids where k = 'g';
set local request.jwt.claims = '{"sub":"62222222-2222-2222-2222-222222222222","role":"authenticated"}';
select public.join_group((select v from scratch.ids where k = 'code'));
insert into public.group_habits (group_id, habit_id)
  select v::uuid, '6bbbbbbb-0000-0000-0000-000000000001' from scratch.ids where k = 'g';

-- ===== A: habit notes CRUD =====
set local request.jwt.claims = '{"sub":"61111111-1111-1111-1111-111111111111","role":"authenticated"}';
insert into public.habit_notes (habit_id, note)
  values ('6aaaaaaa-0000-0000-0000-000000000001', E'5 km before work\nstretch after');
select is((select user_id from public.habit_notes where habit_id = '6aaaaaaa-0000-0000-0000-000000000001'),
  '61111111-1111-1111-1111-111111111111'::uuid, 'new habit note belongs to A');
select is((select note from public.habit_notes where habit_id = '6aaaaaaa-0000-0000-0000-000000000001'),
  E'5 km before work\nstretch after', 'A reads own note with its line break');

-- Upsert as PostgREST sends it (every sent column in SET) edits the note.
insert into public.habit_notes (habit_id, note, updated_at)
  values ('6aaaaaaa-0000-0000-0000-000000000001', '6 km now', now())
  on conflict (habit_id) do update set habit_id = excluded.habit_id, note = excluded.note, updated_at = excluded.updated_at;
select is((select note from public.habit_notes where habit_id = '6aaaaaaa-0000-0000-0000-000000000001'),
  '6 km now', 'A can edit own note (upsert)');

select throws_ok($$ insert into public.habit_notes (habit_id, note) values ('6aaaaaaa-0000-0000-0000-000000000002', '') $$,
  '23514', null, 'empty note rejected');
select throws_ok($$ insert into public.habit_notes (habit_id, note) values ('6aaaaaaa-0000-0000-0000-000000000002', ' padded ') $$,
  '23514', null, 'untrimmed note rejected');
select throws_ok($$ insert into public.habit_notes (habit_id, note) values ('6aaaaaaa-0000-0000-0000-000000000002', repeat('x', 2001)) $$,
  '23514', null, 'note over 2000 chars rejected');
select lives_ok($$ insert into public.habit_notes (habit_id, note) values ('6aaaaaaa-0000-0000-0000-000000000002', repeat('x', 2000)) $$,
  '2000 chars is fine');
select throws_ok(
  $$ insert into public.habit_notes (habit_id, note) values ('6bbbbbbb-0000-0000-0000-000000000001', 'mine now') $$,
  '42501', null, 'A cannot add a note to B''s habit');
select throws_ok(
  $$ insert into public.habit_notes (habit_id, note, user_id) values ('6aaaaaaa-0000-0000-0000-000000000002', 'x', '62222222-2222-2222-2222-222222222222') $$,
  '42501', null, 'A cannot set user_id (not granted)');
delete from public.habit_notes where habit_id = '6aaaaaaa-0000-0000-0000-000000000002';
select is((select count(*)::int from public.habit_notes), 1, 'A can delete own note');
-- Moving her note onto someone else's habit is refused (a group friend's, then a stranger's).
select throws_ok(
  $$ update public.habit_notes set habit_id = '6bbbbbbb-0000-0000-0000-000000000001' where habit_id = '6aaaaaaa-0000-0000-0000-000000000001' $$,
  '42501', null, 'A cannot move her note onto a group friend''s habit');
select throws_ok(
  $$ update public.habit_notes set habit_id = '6ccccccc-0000-0000-0000-000000000001' where habit_id = '6aaaaaaa-0000-0000-0000-000000000001' $$,
  '42501', null, 'A cannot move her note onto a stranger''s habit');

-- ===== B: friend in the group sees the shared habit but never its note =====
set local request.jwt.claims = '{"sub":"62222222-2222-2222-2222-222222222222","role":"authenticated"}';
select is((select count(*)::int from public.habits where id = '6aaaaaaa-0000-0000-0000-000000000001'), 1,
  'B can see A''s shared habit');
select is((select count(*)::int from public.habit_notes), 0, 'B cannot read the note of A''s shared habit');
update public.habit_notes set note = 'hacked' where habit_id = '6aaaaaaa-0000-0000-0000-000000000001';
delete from public.habit_notes where habit_id = '6aaaaaaa-0000-0000-0000-000000000001';
select throws_ok(
  $$ insert into public.habit_notes (habit_id, note) values ('6aaaaaaa-0000-0000-0000-000000000001', 'take over') $$,
  '42501', null, 'B cannot take over A''s note row (not her habit)');
-- A row B owns but pointing at A's habit is refused too.
select throws_ok(
  $$ insert into public.habit_notes (habit_id, note) values ('6aaaaaaa-0000-0000-0000-000000000002', 'on your habit') $$,
  '42501', null, 'B cannot add a note to A''s habit');

-- ===== A through an AI client (client_id claim): habit notes are read only for AI =====
-- (Task notes are a plain task column: AI clients may edit them like other task fields.)
set local request.jwt.claims = '{"sub":"61111111-1111-1111-1111-111111111111","role":"authenticated","client_id":"test-client"}';
select is((select note from public.habit_notes where habit_id = '6aaaaaaa-0000-0000-0000-000000000001'),
  '6 km now', 'AI client can read own note; B''s attempts changed nothing');
select throws_ok(
  $$ insert into public.habit_notes (habit_id, note) values ('6aaaaaaa-0000-0000-0000-000000000002', 'ai note') $$,
  '42501', null, 'AI client cannot add a habit note');
update public.habit_notes set note = 'ai edit' where habit_id = '6aaaaaaa-0000-0000-0000-000000000001';
delete from public.habit_notes where habit_id = '6aaaaaaa-0000-0000-0000-000000000001';

-- ===== Back to A =====
set local request.jwt.claims = '{"sub":"61111111-1111-1111-1111-111111111111","role":"authenticated"}';
select is((select note from public.habit_notes where habit_id = '6aaaaaaa-0000-0000-0000-000000000001'),
  '6 km now', 'AI client could not edit or delete the note');

-- Deleting the habit deletes its note.
delete from public.habits where id = '6aaaaaaa-0000-0000-0000-000000000001';
reset role;
select is((select count(*)::int from public.habit_notes where habit_id = '6aaaaaaa-0000-0000-0000-000000000001'), 0,
  'deleting the habit deletes its note');

-- ===== Task notes =====
set local role authenticated;
set local request.jwt.claims = '{"sub":"61111111-1111-1111-1111-111111111111","role":"authenticated"}';
insert into public.tasks (id, title, note) values ('a6000000-0000-0000-0000-000000000001', 'Call mama', E'ask about\nSunday');
select is((select note from public.tasks where id = 'a6000000-0000-0000-0000-000000000001'), E'ask about\nSunday', 'A adds a task with a note');
update public.tasks set note = null where id = 'a6000000-0000-0000-0000-000000000001';
select ok((select note is null from public.tasks where id = 'a6000000-0000-0000-0000-000000000001'), 'A clears the task note');
update public.tasks set note = 'bring cake' where id = 'a6000000-0000-0000-0000-000000000001';
select is((select note from public.tasks where id = 'a6000000-0000-0000-0000-000000000001'), 'bring cake', 'A edits the task note');
select throws_ok($$ update public.tasks set note = '' where id = 'a6000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'empty task note rejected');
select throws_ok($$ update public.tasks set note = repeat('x', 2001) where id = 'a6000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'task note over 2000 chars rejected');

set local request.jwt.claims = '{"sub":"62222222-2222-2222-2222-222222222222","role":"authenticated"}';
select is((select count(*)::int from public.tasks), 0, 'B cannot see A''s task or its note');

-- Signed-out visitors: no access at all.
set local role anon;
select throws_ok($$ select * from public.habit_notes $$, '42501', null, 'anon cannot read habit notes');

-- Deleting the account deletes its notes.
reset role;
delete from auth.users where id = '61111111-1111-1111-1111-111111111111';
select is((select count(*)::int from public.habit_notes where user_id = '61111111-1111-1111-1111-111111111111'), 0,
  'account delete removes its habit notes');

select * from finish();
rollback;
