-- RLS and rules for Slice 2 (groups). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(65);

-- Scratch table to pass ids between roles (rolled back at the end).
create schema scratch;
create table scratch.ids (k text primary key, v text not null);
grant usage on schema scratch to authenticated, anon;
grant all on scratch.ids to authenticated, anon;

-- Users: A (owner), B (friend), C (outsider). Signing up creates their profiles.
insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.dev', '{"full_name":"Aya"}'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.dev', '{"full_name":"Badr"}'),
  ('33333333-3333-3333-3333-333333333333', 'c@test.dev', '{"full_name":"Carim"}');

-- A: prayer (to share) + a private habit. B: one habit.
insert into public.habits (id, user_id, name, icon, daily_target, category_key) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Prayer', 'mosque', 5, 'prayer'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Diary', 'book', 1, null),
  ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Run', 'run', 1, 'sport');

-- A's check-ins. Days 5-8 back were logged today, so they are late for the group.
insert into public.check_ins (habit_id, user_id, local_date, count) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', current_date, 3),
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', current_date - 5, 5),
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', current_date - 6, 5),
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', current_date - 7, 5),
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', current_date - 8, 5),
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', current_date, 1);

-- ===== A creates a group =====
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

insert into scratch.ids select 'g', g.id::text from public.create_group('  Gym bros ') g;
insert into scratch.ids select 'code', invite_code from public.groups;

select is((select name from public.groups), 'Gym bros', 'create_group trims the name');
select matches((select v from scratch.ids where k = 'code'), '^[A-HJ-NP-Z2-9]{8}$', 'invite code is 8 readable characters');
select is((select role from public.group_members where user_id = '11111111-1111-1111-1111-111111111111'), 'owner', 'creator is the owner');
select is((select show_on_leaderboard from public.group_members), false, 'leaderboard is opt-in (default off)');
select throws_ok($$ select public.create_group('   ') $$, '23514', null, 'group name cannot be blank');
select throws_ok($$ select public.create_group(repeat('x', 41)) $$, '23514', null, 'group name max 40 characters');

select lives_ok(
  $$ insert into public.group_habits (group_id, habit_id) select v::uuid, 'aaaaaaaa-0000-0000-0000-000000000001' from scratch.ids where k = 'g' $$,
  'A shares own habit with the group');
-- The app shares with upsert(ignoreDuplicates): PostgREST sends ON CONFLICT DO NOTHING.
select lives_ok(
  $$ insert into public.group_habits (group_id, habit_id) select v::uuid, 'aaaaaaaa-0000-0000-0000-000000000001' from scratch.ids where k = 'g'
     on conflict (group_id, habit_id) do nothing $$,
  'sharing the same habit again (on conflict do nothing) passes for a member');
select is((select count(*)::int from public.group_habits), 1, 'the duplicate share adds no row');
select throws_ok(
  $$ insert into public.group_habits (group_id, habit_id) select v::uuid, 'bbbbbbbb-0000-0000-0000-000000000001' from scratch.ids where k = 'g' $$,
  '42501', null, 'A cannot share someone else''s habit');
select throws_ok(
  $$ insert into public.group_members (group_id, user_id) select v::uuid, '33333333-3333-3333-3333-333333333333' from scratch.ids where k = 'g' $$,
  '42501', null, 'members are added only through join_group');

-- ===== B joins =====
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

select is(
  (select public.join_group(lower(substr(v, 1, 4)) || '-' || lower(substr(v, 5)) || ' ') from scratch.ids where k = 'code'),
  (select v::uuid from scratch.ids where k = 'g'),
  'B joins by code (case, dash and spaces ignored)');
select lives_ok($$ select public.join_group((select v from scratch.ids where k = 'code')) $$, 'joining twice is fine');
select is((select count(*)::int from public.group_members), 2, 'joining twice adds no second row');
select is((select role from public.group_members where user_id = '22222222-2222-2222-2222-222222222222'), 'member', 'joiner is a member');
select throws_ok($$ select public.join_group('ZZZZZZZZ') $$, 'P0002', null, 'unknown code is refused');

select is((select count(*)::int from public.groups), 1, 'B sees the group');
select is((select count(*)::int from public.profiles), 2, 'B sees co-member profiles');
select is((select count(*)::int from public.habits where user_id = '11111111-1111-1111-1111-111111111111'), 1, 'B sees only A''s shared habit');
select is((select count(*)::int from public.check_ins where user_id = '11111111-1111-1111-1111-111111111111'), 5, 'B sees check-ins of the shared habit only');
select is((select timezone from public.profiles where id = '11111111-1111-1111-1111-111111111111'), 'UTC', 'B can read A''s timezone (needed for A''s "today")');

-- Cheers and nudges.
select lives_ok(
  $$ insert into public.reactions (group_id, to_user, kind) select v::uuid, '11111111-1111-1111-1111-111111111111', 'nudge' from scratch.ids where k = 'g' $$,
  'B nudges A');
select throws_ok(
  $$ insert into public.reactions (group_id, to_user, kind) select v::uuid, '11111111-1111-1111-1111-111111111111', 'nudge' from scratch.ids where k = 'g' $$,
  '23505', null, 'only one nudge per friend per day');
select lives_ok(
  $$ insert into public.reactions (group_id, to_user, kind) select v::uuid, '11111111-1111-1111-1111-111111111111', 'cheer' from scratch.ids where k = 'g' $$,
  'B cheers A the same day');
select throws_ok(
  $$ insert into public.reactions (group_id, to_user, kind) select v::uuid, '22222222-2222-2222-2222-222222222222', 'cheer' from scratch.ids where k = 'g' $$,
  '23514', null, 'B cannot cheer self');
select throws_ok(
  $$ insert into public.reactions (group_id, to_user, kind) select v::uuid, '33333333-3333-3333-3333-333333333333', 'cheer' from scratch.ids where k = 'g' $$,
  '23503', null, 'B cannot react to a non-member');
select is((select local_date from public.reactions where kind = 'nudge'), current_date, 'the server sets the reaction day');

-- Opt-in, owner-only rename.
update public.group_members set show_on_leaderboard = true;
reset role;
select is(
  (select count(*)::int from public.group_members where show_on_leaderboard
     and user_id in ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', '33333333-3333-3333-3333-333333333333')),
  1, 'B can change only own leaderboard opt-in');
set local role authenticated;
update public.groups set name = 'hacked';
select is((select name from public.groups), 'Gym bros', 'B cannot rename the group');
select throws_ok(
  $$ select public.regenerate_invite_code((select v::uuid from scratch.ids where k = 'g')) $$,
  '42501', null, 'only the owner can change the code');
select throws_ok(
  $$ insert into public.revives (habit_id, local_date) values ('aaaaaaaa-0000-0000-0000-000000000001', current_date - 5) $$,
  '42501', null, 'B cannot use a revive on A''s habit');
select throws_ok(
  $$ insert into public.revives (habit_id, local_date) values ('aaaaaaaa-0000-0000-0000-000000000001', current_date) $$,
  '42501', null, 'B cannot probe A''s late logs through revives');
select throws_ok(
  $$ update public.group_members set role = 'owner' where user_id = '11111111-1111-1111-1111-111111111111' $$,
  '42501', null, 'B cannot change a role');
select throws_ok(
  $$ update public.group_members set joined_at = now() - interval '1 year' $$,
  '42501', null, 'B cannot change joined_at');
delete from public.group_habits where habit_id = 'aaaaaaaa-0000-0000-0000-000000000001';
select is((select count(*)::int from public.group_habits), 1, 'B cannot unshare A''s habit');

-- ===== C (outsider) =====
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

select is((select count(*)::int from public.groups), 0, 'non-member sees no groups');
select is((select count(*)::int from public.group_members), 0, 'non-member sees no members');
select is((select count(*)::int from public.group_habits), 0, 'non-member sees no shares');
select is((select count(*)::int from public.habits) + (select count(*)::int from public.check_ins), 0, 'non-member sees no habits or check-ins');
select is((select count(*)::int from public.profiles), 1, 'non-member sees only own profile');
select is((select count(*)::int from public.reactions), 0, 'non-member cannot read reactions between A and B');
select throws_ok(
  $$ insert into public.reactions (group_id, to_user, kind) select v::uuid, '11111111-1111-1111-1111-111111111111', 'nudge' from scratch.ids where k = 'g' $$,
  '42501', null, 'non-member cannot nudge');

-- ===== A: revives =====
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select throws_ok(
  $$ insert into public.revives (habit_id, local_date) values ('aaaaaaaa-0000-0000-0000-000000000001', current_date) $$,
  'P0001', null, 'an on-time day needs no revive');
insert into public.revives (habit_id, local_date) values
  ('aaaaaaaa-0000-0000-0000-000000000001', current_date - 5),
  ('aaaaaaaa-0000-0000-0000-000000000001', current_date - 6),
  ('aaaaaaaa-0000-0000-0000-000000000001', current_date - 7);
select is((select count(*)::int from public.revives where used_on = current_date), 3, '3 revives in a month, used_on set by the server');
update public.groups set name = 'Gym friends';
select is((select name from public.groups), 'Gym friends', 'the owner can rename the group');
select throws_ok(
  $$ insert into public.revives (habit_id, local_date) values ('aaaaaaaa-0000-0000-0000-000000000001', current_date - 8) $$,
  'P0001', null, 'a 4th revive in the same month is refused');

set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';
select is((select count(*)::int from public.revives), 3, 'B sees revives on A''s shared habit');

-- ===== 50 members max =====
reset role;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'u' || i || '@test.dev'
from generate_series(1, 48) i;
insert into public.group_members (group_id, user_id)
select (select v::uuid from scratch.ids where k = 'g'), ('00000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid
from generate_series(1, 48) i;

set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';
select throws_ok($$ select public.join_group((select v from scratch.ids where k = 'code')) $$, 'P0001', null, 'a full group (50) refuses new members');

-- ===== Leaving =====
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';
insert into public.group_habits (group_id, habit_id) select v::uuid, 'bbbbbbbb-0000-0000-0000-000000000001' from scratch.ids where k = 'g';
select lives_ok($$ select public.leave_group((select v::uuid from scratch.ids where k = 'g')) $$, 'B leaves the group');
select is((select count(*)::int from public.groups), 0, 'after leaving, B no longer sees the group');
select is((select count(*)::int from public.habits where user_id = '11111111-1111-1111-1111-111111111111'), 0, 'after leaving, B no longer sees A''s habits');
reset role;
select is((select count(*)::int from public.group_habits where habit_id = 'bbbbbbbb-0000-0000-0000-000000000001'), 0, 'leaving removes the member''s shares');

-- Owner A changes the code, then leaves: ownership moves to the longest member.
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
insert into scratch.ids select 'code2', public.regenerate_invite_code((select v::uuid from scratch.ids where k = 'g'));
select isnt((select v from scratch.ids where k = 'code2'), (select v from scratch.ids where k = 'code'), 'owner gets a new invite code');
select lives_ok($$ select public.leave_group((select v::uuid from scratch.ids where k = 'g')) $$, 'the owner leaves the group');
reset role;
select is(
  (select array_agg(user_id::text) from public.group_members where group_id = (select v::uuid from scratch.ids where k = 'g') and role = 'owner'),
  array['00000000-0000-0000-0000-000000000001'],
  'when the owner leaves, the longest-standing member becomes the one owner');

-- Owner account deleted: the group stays and is handed over; the last one out deletes it.
set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';
insert into scratch.ids select 'gc', g.id::text from public.create_group('Trio') g;
insert into scratch.ids select 'codec', invite_code from public.groups where id = (select v::uuid from scratch.ids where k = 'gc');
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';
select lives_ok($$ select public.join_group((select v from scratch.ids where k = 'codec')) $$, 'B joins C''s group');
reset role;
delete from auth.users where id = '33333333-3333-3333-3333-333333333333';
select is(
  (select user_id from public.group_members where group_id = (select v::uuid from scratch.ids where k = 'gc') and role = 'owner'),
  '22222222-2222-2222-2222-222222222222'::uuid,
  'deleting the owner''s account hands the group to the next member');
set local role authenticated;
select lives_ok($$ select public.leave_group((select v::uuid from scratch.ids where k = 'gc')) $$, 'the last member leaves');
reset role;
select is((select count(*)::int from public.groups where id = (select v::uuid from scratch.ids where k = 'gc')), 0, 'last member leaving deletes the group');

set local role anon;
select throws_ok($$ select public.create_group('x') $$, '42501', null, 'signed-out visitors cannot create groups');
select throws_ok($$ select * from public.groups $$, '42501', null, 'anon cannot read groups');
select throws_ok($$ select * from public.group_members $$, '42501', null, 'anon cannot read group members');
select throws_ok($$ select * from public.group_habits $$, '42501', null, 'anon cannot read shares');
select throws_ok($$ select * from public.reactions $$, '42501', null, 'anon cannot read reactions');
select throws_ok($$ select * from public.revives $$, '42501', null, 'anon cannot read revives');

select * from finish();
rollback;
