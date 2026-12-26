-- Groo Academy lesson opens: server side only (A writes it, B reads it).
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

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
  values ('91111111-1111-1111-1111-111111111111', 'ai-content-company', 'intro-me') $$, 'a lesson open is recorded');
select throws_ok($$ insert into public.academy_lesson_opens (user_id, course_key, lesson_key)
  values ('91111111-1111-1111-1111-111111111111', 'ai-content-company', 'intro-me') $$, '23505', null, 'one row per lesson');
select throws_ok($$ insert into public.academy_lesson_opens (user_id, course_key, lesson_key)
  values ('91111111-1111-1111-1111-111111111111', 'Bad Key', 'intro-me') $$, '23514', null, 'course_key must be a slug');
select throws_ok($$ insert into public.academy_lesson_opens (user_id, course_key, lesson_key)
  values ('91111111-1111-1111-1111-111111111111', 'ai-content-company', '1.1') $$, '23514', null, 'legacy module.lesson IDs are refused');
select throws_ok($$ insert into public.academy_lesson_opens (user_id, course_key, lesson_key)
  values ('91111111-1111-1111-1111-111111111111', 'ai-content-company', repeat('a', 41)) $$,
  '23514', null, 'lesson IDs are at most 40 characters');
select throws_ok($$ update public.academy_lesson_opens set last_opened_at = first_opened_at - interval '1 day' $$,
  '23514', null, 'last open cannot be before the first');

with seeded_opens as (
  insert into public.academy_lesson_opens (user_id, course_key, lesson_key)
  select '91111111-1111-1111-1111-111111111111', c.course_key, lesson.value ->> 'id'
  from public.academy_courses c
  cross join lateral jsonb_array_elements(c.draft -> 'modules') as module
  cross join lateral jsonb_array_elements(module.value -> 'lessons') as lesson
  where c.course_key = 'ai-content-company'
  on conflict (user_id, course_key, lesson_key) do update set last_opened_at = excluded.last_opened_at
  returning lesson_key
)
select is((select count(*) from seeded_opens), 25::bigint, 'all seeded lesson IDs can be recorded');
reset role;

-- ===== students and anon are locked out =====
set local role authenticated;
set local request.jwt.claims = '{"sub":"91111111-1111-1111-1111-111111111111","role":"authenticated"}';
select throws_ok('select * from public.academy_lesson_opens', '42501', null, 'a student cannot read opens');
select throws_ok($$ insert into public.academy_lesson_opens (user_id, course_key, lesson_key)
  values ('91111111-1111-1111-1111-111111111111', 'ai-content-company', 'llms') $$, '42501', null, 'a student cannot write opens');
reset role;
set local role anon;
select throws_ok('select * from public.academy_lesson_opens', '42501', null, 'anon cannot read opens');
reset role;

select * from finish();
rollback;
