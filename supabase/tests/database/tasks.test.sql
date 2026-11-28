-- Tasks: private to-do list. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, email) values
  ('41111111-1111-1111-1111-111111111111', 'task-a@test.dev'),
  ('42222222-2222-2222-2222-222222222222', 'task-b@test.dev');

-- Act as user A.
set local role authenticated;
set local request.jwt.claims = '{"sub":"41111111-1111-1111-1111-111111111111","role":"authenticated"}';

insert into public.tasks (id, title, due_date)
values ('a5000000-0000-0000-0000-000000000001', 'Call mama', current_date);
insert into public.tasks (title) values ('Read about Rust');

select is((select user_id from public.tasks where id = 'a5000000-0000-0000-0000-000000000001'),
  '41111111-1111-1111-1111-111111111111'::uuid, 'new task belongs to A');
select is((select count(*)::int from public.tasks), 2, 'A sees own 2 tasks');
select ok((select done_at is null from public.tasks where id = 'a5000000-0000-0000-0000-000000000001'), 'new task is not done');

select throws_ok($$ insert into public.tasks (title) values ('') $$, '23514', null, 'empty title rejected');
select throws_ok($$ insert into public.tasks (title) values ('  padded  ') $$, '23514', null, 'untrimmed title rejected');
select throws_ok($$ insert into public.tasks (title) values (repeat('x', 121)) $$, '23514', null, 'title over 120 chars rejected');
select lives_ok($$ insert into public.tasks (title) values (repeat('x', 120)) $$, '120 chars is fine');

select throws_ok(
  $$ insert into public.tasks (title, user_id) values ('x', '42222222-2222-2222-2222-222222222222') $$,
  '42501', null, 'A cannot set user_id (not granted)');

update public.tasks set done_at = now() where id = 'a5000000-0000-0000-0000-000000000001';
select ok((select done_at is not null from public.tasks where id = 'a5000000-0000-0000-0000-000000000001'), 'A can complete a task');
update public.tasks set title = 'Call mama tonight', due_date = null where id = 'a5000000-0000-0000-0000-000000000001';
select is((select title from public.tasks where id = 'a5000000-0000-0000-0000-000000000001'), 'Call mama tonight', 'A can rename and clear the day');

-- Act as user B.
set local request.jwt.claims = '{"sub":"42222222-2222-2222-2222-222222222222","role":"authenticated"}';

select is((select count(*)::int from public.tasks), 0, 'B cannot see A''s tasks');
update public.tasks set title = 'hacked' where id = 'a5000000-0000-0000-0000-000000000001';
delete from public.tasks where id = 'a5000000-0000-0000-0000-000000000001';
select throws_ok(
  $$ insert into public.tasks (id, title) values ('a5000000-0000-0000-0000-000000000001', 'steal') $$,
  '23505', null, 'B cannot take over A''s task id');

-- Back to A: nothing changed.
set local request.jwt.claims = '{"sub":"41111111-1111-1111-1111-111111111111","role":"authenticated"}';
select is((select title from public.tasks where id = 'a5000000-0000-0000-0000-000000000001'), 'Call mama tonight', 'B cannot rename A''s task');
select is((select count(*)::int from public.tasks), 3, 'B cannot delete A''s tasks');

delete from public.tasks where id = 'a5000000-0000-0000-0000-000000000001';
select is((select count(*)::int from public.tasks), 2, 'A can delete own task');

-- Signed-out visitors: no access at all.
set local role anon;
select throws_ok($$ select * from public.tasks $$, '42501', null, 'anon cannot read tasks');
select throws_ok($$ insert into public.tasks (title) values ('x') $$, '42501', null, 'anon cannot add tasks');

-- Deleting the account deletes its tasks.
reset role;
delete from auth.users where id = '41111111-1111-1111-1111-111111111111';
select is((select count(*)::int from public.tasks where user_id = '41111111-1111-1111-1111-111111111111'), 0, 'account delete removes its tasks');

select * from finish();
rollback;
