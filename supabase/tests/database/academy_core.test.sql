-- Groo Academy core: enrollments are read-only for students, progress needs an open course.
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(57);

insert into auth.users (id, email) values
  ('81111111-1111-1111-1111-111111111111', 'academy-a@test.dev'),
  ('82222222-2222-2222-2222-222222222222', 'academy-b@test.dev');

-- ===== Shape and grants =====
select col_is_pk('public', 'academy_enrollments', array['user_id', 'course_key'], 'enrollments key');
select col_is_pk('public', 'academy_lesson_progress', array['user_id', 'course_key', 'lesson_key'], 'progress key');
select ok((select bool_and(relrowsecurity) from pg_class where oid in
  ('public.academy_enrollments'::regclass, 'public.academy_lesson_progress'::regclass)), 'RLS is on for both');
select table_privs_are('public', 'academy_enrollments', 'anon', '{}'::text[], 'anon: nothing on enrollments');
select table_privs_are('public', 'academy_lesson_progress', 'anon', '{}'::text[], 'anon: nothing on progress');
select ok(not has_any_column_privilege('anon', 'public.academy_enrollments', 'select, insert, update'),
  'anon: no column grants on enrollments');
select ok(not has_any_column_privilege('anon', 'public.academy_lesson_progress', 'select, insert, update'),
  'anon: no column grants on progress');
select table_privs_are('public', 'academy_enrollments', 'authenticated', array['SELECT'],
  'students: only select on enrollments');
select ok(not has_any_column_privilege('authenticated', 'public.academy_enrollments', 'insert, update'),
  'students: no column write grants on enrollments');
select table_privs_are('public', 'academy_lesson_progress', 'authenticated', array['SELECT'],
  'students: no table-wide write or delete on progress');
select ok(not has_column_privilege('authenticated', 'public.academy_lesson_progress', 'updated_at', 'insert, update'),
  'students: updated_at is not writable');

-- ===== service_role opens courses =====
set local role service_role;
select lives_ok($$ insert into public.academy_enrollments (user_id, course_key) values
  ('81111111-1111-1111-1111-111111111111', 'claude-basics'),
  ('82222222-2222-2222-2222-222222222222', 'claude-basics'),
  ('82222222-2222-2222-2222-222222222222', 'only-b') $$, 'service_role can open a course');
select throws_ok($$ insert into public.academy_enrollments (user_id, course_key)
  values ('81111111-1111-1111-1111-111111111111', 'Bad Key') $$, '23514', null, 'course_key must be a slug');
select throws_ok($$ insert into public.academy_enrollments (user_id, course_key)
  values ('81111111-1111-1111-1111-111111111111', repeat('a', 41)) $$, '23514', null, 'course_key max 40');
insert into public.academy_lesson_progress (user_id, course_key, lesson_key, last_second)
  values ('82222222-2222-2222-2222-222222222222', 'claude-basics', 'lesson-1-1', 50);

-- ===== A: enrollments =====
set local role authenticated;
set local request.jwt.claims = '{"sub":"81111111-1111-1111-1111-111111111111","role":"authenticated"}';
select results_eq('select user_id, course_key from public.academy_enrollments',
  $$ values ('81111111-1111-1111-1111-111111111111'::uuid, 'claude-basics') $$, 'A sees only her enrollment');
select throws_ok($$ insert into public.academy_enrollments (user_id, course_key)
  values ('81111111-1111-1111-1111-111111111111', 'only-b') $$, '42501', null, 'A cannot enroll herself');
select throws_ok($$ update public.academy_enrollments set revoked_at = null $$, '42501', null,
  'A cannot change an enrollment');
select throws_ok($$ delete from public.academy_enrollments $$, '42501', null, 'A cannot delete an enrollment');

-- ===== A: progress =====
select lives_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key, last_second)
  values ('claude-basics', 'lesson-1-3', 10) $$, 'A can add progress in her open course');
select is((select user_id from public.academy_lesson_progress where lesson_key = 'lesson-1-3'),
  '81111111-1111-1111-1111-111111111111'::uuid, 'user_id defaults to the signed-in student');
select is((select count(*)::int from public.academy_lesson_progress), 1, 'A does not see B''s progress');

-- The SQL shape PostgREST runs for a supabase-js upsert: every sent column is set.
reset role;
alter table public.academy_lesson_progress disable trigger academy_lesson_progress_guard;
update public.academy_lesson_progress set updated_at = '2000-01-01'
  where user_id = '81111111-1111-1111-1111-111111111111';
alter table public.academy_lesson_progress enable trigger academy_lesson_progress_guard;
set local role authenticated;
select lives_ok($$ insert into public.academy_lesson_progress (user_id, course_key, lesson_key, last_second, completed_at)
  values ('81111111-1111-1111-1111-111111111111', 'claude-basics', 'lesson-1-3', 99, now())
  on conflict (user_id, course_key, lesson_key) do update set
    user_id = excluded.user_id, course_key = excluded.course_key, lesson_key = excluded.lesson_key,
    last_second = excluded.last_second, completed_at = excluded.completed_at $$,
  'upsert on an existing row works');
select ok((select last_second = 99 and completed_at is not null from public.academy_lesson_progress where lesson_key = 'lesson-1-3'),
  'upsert saved the new values');
select ok((select updated_at > '2000-01-02' from public.academy_lesson_progress where lesson_key = 'lesson-1-3'),
  'updated_at moves on update');
select lives_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key, last_second)
  values ('claude-basics', 'lesson-1-4', 5)
  on conflict (user_id, course_key, lesson_key) do update set
    course_key = excluded.course_key, lesson_key = excluded.lesson_key, last_second = excluded.last_second $$,
  'upsert of a new row works (no user_id sent)');

select throws_ok($$ update public.academy_lesson_progress set lesson_key = 'lesson-9-9' where lesson_key = 'lesson-1-3' $$,
  '42501', 'lesson progress keys cannot change', 'lesson_key cannot change');
select throws_ok($$ update public.academy_lesson_progress set course_key = 'only-b' where lesson_key = 'lesson-1-3' $$,
  '42501', 'lesson progress keys cannot change', 'course_key cannot change');
select throws_ok($$ update public.academy_lesson_progress set user_id = '82222222-2222-2222-2222-222222222222' where lesson_key = 'lesson-1-3' $$,
  '42501', 'lesson progress keys cannot change', 'user_id cannot change');
select throws_ok($$ update public.academy_lesson_progress set updated_at = now() $$, '42501', null, 'updated_at refused');
select throws_ok($$ delete from public.academy_lesson_progress $$, '42501', null, 'A cannot delete progress');

select throws_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key, last_second)
  values ('claude-basics', 'lesson-1-5', -1) $$, '23514', null, 'negative second rejected');
select throws_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key, last_second)
  values ('claude-basics', 'lesson-1-5', 86401) $$, '23514', null, 'second over a day rejected');
select throws_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key)
  values ('claude-basics', 'Intro Me') $$, '23514', null, 'lesson_key format checked');
select throws_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key)
  values ('claude-basics', repeat('a', 41)) $$, '23514', null, 'lesson_key length checked');
select throws_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key)
  values ('claude-basics', '1.3') $$, '23514', null, 'the old number keys are refused');
select lives_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key)
  values ('claude-basics', repeat('a', 40)) $$, 'a 40 character id is a valid key');
select throws_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key, completed_at)
  values ('claude-basics', 'lesson-1-5', 'infinity') $$, '23514', null, 'completed_at is a real date');

-- Another student's rows, and a course only the other student has.
select throws_ok($$ insert into public.academy_lesson_progress (user_id, course_key, lesson_key)
  values ('82222222-2222-2222-2222-222222222222', 'claude-basics', 'lesson-1-2') $$, '42501', null, 'A cannot add a row for B');
select throws_ok($$ insert into public.academy_lesson_progress (user_id, course_key, lesson_key, last_second)
  values ('82222222-2222-2222-2222-222222222222', 'claude-basics', 'lesson-1-1', 1)
  on conflict (user_id, course_key, lesson_key) do update set last_second = excluded.last_second $$,
  '42501', null, 'A cannot upsert over B''s row');
update public.academy_lesson_progress set last_second = 1 where user_id = '82222222-2222-2222-2222-222222222222';
-- No WHERE on purpose: a WHERE also applies the select policy, which would hide a broken update policy.
savepoint no_where;
update public.academy_lesson_progress set last_second = 1;
reset role;
select is((select last_second from public.academy_lesson_progress
  where user_id = '82222222-2222-2222-2222-222222222222' and lesson_key = 'lesson-1-1'), 50,
  'an update without WHERE never reaches B''s row');
rollback to savepoint no_where;
select throws_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key)
  values ('only-b', 'lesson-1-1') $$, '42501', null, 'no progress without an enrollment');
reset role;
select is((select last_second from public.academy_lesson_progress
  where user_id = '82222222-2222-2222-2222-222222222222' and lesson_key = 'lesson-1-1'), 50, 'B''s row is untouched');

-- ===== AI client =====
set local role authenticated;
set local request.jwt.claims = '{"sub":"81111111-1111-1111-1111-111111111111","role":"authenticated","client_id":"test-client"}';
select is_empty('select 1 from public.academy_enrollments', 'AI client sees no enrollments');
select is_empty('select 1 from public.academy_lesson_progress', 'AI client sees no progress');
select throws_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key)
  values ('claude-basics', 'lesson-2-1') $$, '42501', null, 'AI client cannot add progress');
select is_empty($$ update public.academy_lesson_progress set last_second = 7 returning 1 $$,
  'AI client cannot update progress');

reset role;
select is((select count(*)::int from pg_policies where schemaname = 'public'
  and tablename in ('academy_enrollments', 'academy_lesson_progress') and permissive = 'RESTRICTIVE' and cmd = 'ALL'
  and qual like '%client_id%IS NULL%' and with_check like '%client_id%IS NULL%'), 2, 'both tables block AI clients themselves');

-- ===== anon =====
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok('select * from public.academy_enrollments', '42501', null, 'anon cannot read enrollments');
select throws_ok('select * from public.academy_lesson_progress', '42501', null, 'anon cannot read progress');
select throws_ok($$ insert into public.academy_lesson_progress (user_id, course_key, lesson_key)
  values ('81111111-1111-1111-1111-111111111111', 'claude-basics', 'lesson-2-1') $$, '42501', null, 'anon cannot write progress');

-- ===== Revoke =====
set local role service_role;
update public.academy_enrollments set revoked_at = now()
  where user_id = '81111111-1111-1111-1111-111111111111';
set local role authenticated;
set local request.jwt.claims = '{"sub":"81111111-1111-1111-1111-111111111111","role":"authenticated"}';
select throws_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key)
  values ('claude-basics', 'lesson-2-1') $$, '42501', null, 'no new progress after revoke');
select is_empty($$ update public.academy_lesson_progress set last_second = 7 returning 1 $$,
  'no progress update after revoke');
select throws_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key, last_second)
  values ('claude-basics', 'lesson-1-3', 7)
  on conflict (user_id, course_key, lesson_key) do update set last_second = excluded.last_second $$,
  '42501', null, 'no upsert after revoke');
select is((select last_second from public.academy_lesson_progress where lesson_key = 'lesson-1-3'), 99,
  'old progress stays readable and unchanged after revoke');

-- Opening it again brings the same row back.
set local role service_role;
update public.academy_enrollments set revoked_at = null
  where user_id = '81111111-1111-1111-1111-111111111111';
set local role authenticated;
select lives_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key)
  values ('claude-basics', 'lesson-2-1') $$, 'progress works again after the course is reopened');

-- ===== Account delete =====
reset role;
delete from auth.users where id = '81111111-1111-1111-1111-111111111111';
select is_empty($$ select 1 from public.academy_enrollments where user_id = '81111111-1111-1111-1111-111111111111' $$,
  'deleting the account removes enrollments');
select is_empty($$ select 1 from public.academy_lesson_progress where user_id = '81111111-1111-1111-1111-111111111111' $$,
  'deleting the account removes progress');

select * from finish();
rollback;
