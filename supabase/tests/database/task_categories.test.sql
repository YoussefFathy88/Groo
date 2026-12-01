-- Task categories (1A): owner-only categories on tasks, defaults, max 12, AI read-only.
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(40);

insert into auth.users (id, email) values
  ('71111111-1111-1111-1111-111111111111', 'cat-a@test.dev'),
  ('72222222-2222-2222-2222-222222222222', 'cat-b@test.dev');

-- ===== Defaults seeded for new users (profile trigger) =====
select is(
  (select array_agg(key || ':' || color order by key) from public.task_categories
    where user_id = '71111111-1111-1111-1111-111111111111'),
  array['family:orange', 'study:purple', 'work:blue'],
  'a new user gets Work, Study, Family');
select is(
  (select count(*)::int from public.task_categories where user_id = '72222222-2222-2222-2222-222222222222'),
  3, 'every new user gets the 3 defaults');
select ok(
  (select bool_and(name is null) from public.task_categories where user_id = '71111111-1111-1111-1111-111111111111'),
  'defaults have no name (the app shows the translated one)');
-- The migration seeded everyone who already had a profile: no profile is left without defaults.
select is(
  (select count(*)::int from public.profiles p
    where not exists (select 1 from public.task_categories c where c.user_id = p.id and c.key = 'work')),
  0, 'existing profiles were seeded too');

-- Shape and safety.
select has_table('public', 'task_categories', 'task_categories exists');
select ok((select relrowsecurity from pg_class where oid = 'public.task_categories'::regclass), 'RLS is on');
select ok(not has_table_privilege('anon', 'public.task_categories', 'select'), 'anon cannot read categories');
select ok(not has_column_privilege('authenticated', 'public.task_categories', 'user_id', 'update'), 'user_id is not writable');
select ok(not has_column_privilege('authenticated', 'public.task_categories', 'key', 'insert'), 'key is not writable');
select ok(has_column_privilege('authenticated', 'public.tasks', 'category_id', 'update'), 'users may set a task category');

-- ===== A: CRUD on own categories =====
set local role authenticated;
set local request.jwt.claims = '{"sub":"71111111-1111-1111-1111-111111111111","role":"authenticated"}';

insert into public.task_categories (id, name, color)
  values ('7a000000-0000-0000-0000-000000000001', 'Gym', 'green');
select is((select user_id from public.task_categories where id = '7a000000-0000-0000-0000-000000000001'),
  '71111111-1111-1111-1111-111111111111'::uuid, 'new category belongs to A');
select is((select count(*)::int from public.task_categories), 4, 'A sees only her 4 categories');

select throws_ok($$ insert into public.task_categories (name, color) values ('', 'green') $$,
  '23514', null, 'empty name rejected');
select throws_ok($$ insert into public.task_categories (name, color) values (' Pad ', 'green') $$,
  '23514', null, 'untrimmed name rejected');
select throws_ok($$ insert into public.task_categories (name, color) values (repeat('x', 21), 'green') $$,
  '23514', null, 'name over 20 chars rejected');
select throws_ok($$ insert into public.task_categories (color) values ('green') $$,
  '23514', null, 'a user category needs a name');
select throws_ok($$ insert into public.task_categories (name, color) values ('Odd', 'red') $$,
  '23514', null, 'only the 6 palette colors');
select throws_ok($$ insert into public.task_categories (name, color) values ('gym', 'blue') $$,
  '23505', null, 'same name twice (any case) rejected');
select throws_ok($$ insert into public.task_categories (name, color) values ('WORK', 'blue') $$,
  '23505', null, 'a new category cannot reuse a default''s name');
select throws_ok(
  $$ insert into public.task_categories (name, color, user_id) values ('x', 'blue', '72222222-2222-2222-2222-222222222222') $$,
  '42501', null, 'A cannot set user_id (not granted)');

-- Rename + recolor a default.
update public.task_categories set name = 'Job', color = 'teal' where key = 'work';
select is((select name || ':' || color from public.task_categories where key = 'work'), 'Job:teal',
  'A can rename and recolor a default');
select throws_ok($$ update public.task_categories set name = 'gym' where key = 'study' $$,
  '23505', null, 'renaming a default to a name she already has is refused');

-- updated_at moves on every change (now() is fixed inside this test's transaction, so start old).
reset role;
update public.task_categories set updated_at = '2000-01-01'
  where user_id = '71111111-1111-1111-1111-111111111111' and key = 'study';
set local role authenticated;
update public.task_categories set color = 'pink' where key = 'study';
select ok((select updated_at > '2000-01-02' from public.task_categories where key = 'study'),
  'updated_at changes on update');

-- ===== Tasks in categories =====
insert into public.tasks (id, title, category_id)
  values ('7b000000-0000-0000-0000-000000000001', 'Leg day', '7a000000-0000-0000-0000-000000000001');
insert into public.tasks (id, title, category_id)
  select '7b000000-0000-0000-0000-000000000002', 'Call mama', id from public.task_categories where key = 'family';
select is((select category_id from public.tasks where id = '7b000000-0000-0000-0000-000000000001'),
  '7a000000-0000-0000-0000-000000000001'::uuid, 'a task can use her own category');

-- ===== B cannot see or touch A's categories, nor use them =====
set local request.jwt.claims = '{"sub":"72222222-2222-2222-2222-222222222222","role":"authenticated"}';
select is((select count(*)::int from public.task_categories), 3, 'B sees only his 3 defaults');
update public.task_categories set name = 'hacked' where id = '7a000000-0000-0000-0000-000000000001';
delete from public.task_categories where id = '7a000000-0000-0000-0000-000000000001';
select throws_ok(
  $$ insert into public.tasks (title, category_id) values ('Sneaky', '7a000000-0000-0000-0000-000000000001') $$,
  '23503', null, 'B cannot put a task in A''s category');
insert into public.tasks (id, title) values ('7b000000-0000-0000-0000-000000000009', 'B task');
select throws_ok(
  $$ update public.tasks set category_id = '7a000000-0000-0000-0000-000000000001' where id = '7b000000-0000-0000-0000-000000000009' $$,
  '23503', null, 'B cannot move his task into A''s category');

-- ===== AI client: read categories, set a task category, never write categories =====
set local request.jwt.claims = '{"sub":"71111111-1111-1111-1111-111111111111","role":"authenticated","client_id":"test-client"}';
select is((select name from public.task_categories where id = '7a000000-0000-0000-0000-000000000001'), 'Gym',
  'B''s update and delete did nothing; AI client can read A''s categories');
select throws_ok($$ insert into public.task_categories (name, color) values ('AI made', 'pink') $$,
  '42501', null, 'AI client cannot add a category');
update public.task_categories set name = 'AI renamed' where id = '7a000000-0000-0000-0000-000000000001';
delete from public.task_categories where id = '7a000000-0000-0000-0000-000000000001';
select is((select name from public.task_categories where id = '7a000000-0000-0000-0000-000000000001'), 'Gym',
  'AI client cannot rename or delete a category');
update public.tasks set category_id = null where id = '7b000000-0000-0000-0000-000000000002';
select ok((select category_id is null from public.tasks where id = '7b000000-0000-0000-0000-000000000002'),
  'AI client can change a task''s category like other task fields');
update public.tasks set category_id = (select id from public.task_categories where key = 'work')
  where id = '7b000000-0000-0000-0000-000000000002';
select is((select category_id from public.tasks where id = '7b000000-0000-0000-0000-000000000002'),
  (select id from public.task_categories where key = 'work'),
  'AI client can put a task in one of her own categories');

-- ===== Delete a category: its tasks move to Other =====
set local request.jwt.claims = '{"sub":"71111111-1111-1111-1111-111111111111","role":"authenticated"}';
delete from public.task_categories where id = '7a000000-0000-0000-0000-000000000001';
select is((select count(*)::int from public.task_categories where id = '7a000000-0000-0000-0000-000000000001'), 0,
  'A can delete her category');
select ok((select category_id is null from public.tasks where id = '7b000000-0000-0000-0000-000000000001'),
  'its task moved to Other (category_id null)');
select is((select user_id from public.tasks where id = '7b000000-0000-0000-0000-000000000001'),
  '71111111-1111-1111-1111-111111111111'::uuid, 'the task keeps its owner');
delete from public.task_categories where key = 'study';
select is((select count(*)::int from public.task_categories), 2, 'deleting a default is allowed');

-- ===== Max 12 per user =====
insert into public.task_categories (name, color)
  select 'Extra ' || i, 'green' from generate_series(1, 10) i;
select is((select count(*)::int from public.task_categories), 12, '12 categories is fine');
select throws_ok($$ insert into public.task_categories (name, color) values ('Thirteen', 'pink') $$,
  '54000', 'too many task categories', 'the 13th category is refused');

-- ===== Reminder push gets the category =====
reset role;
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values
  ('72222222-2222-2222-2222-222222222222', 'https://fcm.googleapis.com/fcm/send/cat-b', 'p-b', 'a-b');
update public.task_categories set name = 'Home' where user_id = '72222222-2222-2222-2222-222222222222' and key = 'family';
insert into public.tasks (id, user_id, title, due_date, remind_at, category_id)
  select '7b000000-0000-0000-0000-000000000010', '72222222-2222-2222-2222-222222222222', 'Dishes', '2026-03-29', '09:30', id
  from public.task_categories where user_id = '72222222-2222-2222-2222-222222222222' and key = 'family';
insert into public.tasks (id, user_id, title, due_date, remind_at, category_id)
  select '7b000000-0000-0000-0000-000000000011', '72222222-2222-2222-2222-222222222222', 'Report', '2026-03-29', '09:30', id
  from public.task_categories where user_id = '72222222-2222-2222-2222-222222222222' and key = 'work';
update public.tasks set due_date = '2026-03-29', remind_at = '09:30' where id = '7b000000-0000-0000-0000-000000000009';
select is(
  (select array_agg(title || ':' || coalesce(category_key, '-') || ':' || coalesce(category_name, '-') order by title)
    from public.task_reminders_due('2026-03-29 09:30Z')),
  array['B task:-:-', 'Dishes:family:Home', 'Report:work:-'],
  'due reminders carry the category key and name (none = Other)');

-- Deleting a user removes their categories (and tasks) without errors.
delete from auth.users where id = '71111111-1111-1111-1111-111111111111';
select is((select count(*)::int from public.task_categories where user_id = '71111111-1111-1111-1111-111111111111'), 0,
  'deleting a user removes their categories');

select * from finish();
rollback;
