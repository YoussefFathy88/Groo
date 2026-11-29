-- AI check-in guard (20261129160000): connected apps log one at a time (+1); the app may
-- still set any count. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email, raw_user_meta_data) values
  ('71111111-1111-1111-1111-111111111111', 'guard-a@test.dev', '{"full_name":"Amal"}');
insert into public.habits (id, user_id, name, icon, daily_target) values
  ('7aaaaaaa-0000-0000-0000-000000000001', '71111111-1111-1111-1111-111111111111', 'Prayer', 'prayer', 5),
  ('7aaaaaaa-0000-0000-0000-000000000002', '71111111-1111-1111-1111-111111111111', 'Walk', 'walk', 1),
  ('7aaaaaaa-0000-0000-0000-000000000003', '71111111-1111-1111-1111-111111111111', 'Water', 'water', 8);
insert into public.check_ins (habit_id, user_id, local_date, count) values
  ('7aaaaaaa-0000-0000-0000-000000000001', '71111111-1111-1111-1111-111111111111', current_date - 1, 3);

-- ===== Through an OAuth app (client_id claim), like the MCP log_habit tool ================
set local role authenticated;
set local request.jwt.claims = '{"sub":"71111111-1111-1111-1111-111111111111","role":"authenticated","client_id":"test-client"}';

select lives_ok($$ insert into public.check_ins (habit_id, local_date, count)
  values ('7aaaaaaa-0000-0000-0000-000000000002', current_date - 1, 1) $$,
  'AI client can insert a new check-in (log_habit first tap)');
select lives_ok($$ update public.check_ins set count = 4
  where habit_id = '7aaaaaaa-0000-0000-0000-000000000001' and local_date = current_date - 1 and count = 3 $$,
  'AI client can raise a count (+1)');
select is((select count from public.check_ins
  where habit_id = '7aaaaaaa-0000-0000-0000-000000000001' and local_date = current_date - 1)::int,
  4, 'the +1 is saved');
select throws_ok($$ update public.check_ins set count = 2
  where habit_id = '7aaaaaaa-0000-0000-0000-000000000001' $$,
  '42501', 'connected apps log one at a time', 'AI client cannot lower a count');
select throws_ok($$ update public.check_ins set count = 4
  where habit_id = '7aaaaaaa-0000-0000-0000-000000000001' $$,
  '42501', 'connected apps log one at a time', 'AI client cannot rewrite the same count');
select throws_ok($$ update public.check_ins set count = 6
  where habit_id = '7aaaaaaa-0000-0000-0000-000000000001' $$,
  '42501', 'connected apps log one at a time', 'AI client cannot jump more than +1');
select throws_ok($$ insert into public.check_ins (habit_id, local_date, count)
  values ('7aaaaaaa-0000-0000-0000-000000000003', current_date - 1, 5) $$,
  '42501', 'connected apps log one at a time', 'AI client cannot insert a count above 1');
select is((select count(*) from public.check_ins
  where habit_id = '7aaaaaaa-0000-0000-0000-000000000003')::int, 0, 'refused insert saved nothing');
select throws_ok($$ update public.check_ins set count = 0
  where habit_id = '7aaaaaaa-0000-0000-0000-000000000001' $$,
  '42501', null, 'AI client cannot set a count to 0');
delete from public.check_ins where habit_id = '7aaaaaaa-0000-0000-0000-000000000001';
reset role;
select is((select count(*) from public.check_ins
  where habit_id = '7aaaaaaa-0000-0000-0000-000000000001')::int,
  1, 'AI client delete removes nothing');
select is((select count from public.check_ins
  where habit_id = '7aaaaaaa-0000-0000-0000-000000000001')::int,
  4, 'count unchanged after the refused writes');

-- ===== Normal app session (no client_id) ===================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"71111111-1111-1111-1111-111111111111","role":"authenticated"}';
select lives_ok($$ update public.check_ins set count = 2
  where habit_id = '7aaaaaaa-0000-0000-0000-000000000001' $$,
  'app can lower a count (long-press fix sheet)');
select lives_ok($$ update public.check_ins set count = 5
  where habit_id = '7aaaaaaa-0000-0000-0000-000000000001' $$,
  'app can raise a count');
select lives_ok($$ delete from public.check_ins where habit_id = '7aaaaaaa-0000-0000-0000-000000000002' $$,
  'app can undo (delete) a check-in');
reset role;
select is((select count(*) from public.check_ins
  where user_id = '71111111-1111-1111-1111-111111111111')::int,
  1, 'app delete worked');

select * from finish();
rollback;
