-- Groo Academy lesson opens: server side only (A writes it, B reads it).
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email) values
  ('91111111-1111-1111-1111-111111111111', 'opens-a@test.dev');

-- ===== Shape and grants =====
select col_is_pk('public', 'academy_lesson_opens', array['user_id', 'course_key', 'lesson_key'], 'opens key');
select ok((select relrowsecurity from pg_class where oid = 'public.academy_lesson_opens'::regclass), 'RLS is on');
select table_privs_are('public', 'academy_lesson_opens', 'anon', '{}'::text[], 'anon: nothing');
select table_privs_are('public', 'academy_lesson_opens', 'authenticated', '{}'::text[], 'students: nothing');
select ok(not has_any_column_privilege('anon', 'public.academy_lesson_opens', 'select, insert, update'),
  'anon: no column grants');
select ok(not has_any_column_privilege('authenticated', 'public.academy_lesson_opens', 'select, insert, update'),
  'students: no column grants');
select ok(has_table_privilege('service_role', 'public.academy_lesson_opens', 'select, insert, update, delete'),
  'service_role: full access');

-- ===== service_role writes =====
set local role service_role;
select lives_ok($$ insert into public.academy_lesson_opens (user_id, course_key, lesson_key)
  values ('91111111-1111-1111-1111-111111111111', 'claude-basics', '1.1') $$, 'a lesson open is recorded');
select throws_ok($$ insert into public.academy_lesson_opens (user_id, course_key, lesson_key)
  values ('91111111-1111-1111-1111-111111111111', 'claude-basics', '1.1') $$, '23505', null, 'one row per lesson');
select throws_ok($$ insert into public.academy_lesson_opens (user_id, course_key, lesson_key)
  values ('91111111-1111-1111-1111-111111111111', 'Bad Key', '1.1') $$, '23514', null, 'course_key must be a slug');
select throws_ok($$ insert into public.academy_lesson_opens (user_id, course_key, lesson_key)
  values ('91111111-1111-1111-1111-111111111111', 'claude-basics', 'lesson-1') $$, '23514', null, 'lesson_key shape');
select throws_ok($$ update public.academy_lesson_opens set last_opened_at = first_opened_at - interval '1 day' $$,
  '23514', null, 'last open cannot be before the first');
reset role;

-- ===== students and anon are locked out =====
set local role authenticated;
set local request.jwt.claims = '{"sub":"91111111-1111-1111-1111-111111111111","role":"authenticated"}';
select throws_ok('select * from public.academy_lesson_opens', '42501', null, 'a student cannot read opens');
select throws_ok($$ insert into public.academy_lesson_opens (user_id, course_key, lesson_key)
  values ('91111111-1111-1111-1111-111111111111', 'claude-basics', '1.2') $$, '42501', null, 'a student cannot write opens');
reset role;
set local role anon;
select throws_ok('select * from public.academy_lesson_opens', '42501', null, 'anon cannot read opens');
reset role;

select * from finish();
rollback;
