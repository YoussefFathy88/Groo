-- Groo Academy video access: free lessons, who may watch, and which opens are recorded.
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(65);

insert into auth.users (id, email) values
  ('91111111-1111-1111-1111-111111111111', 'video-admin@test.dev'),
  ('92222222-2222-2222-2222-222222222222', 'video-paid@test.dev'),
  ('93333333-3333-3333-3333-333333333333', 'video-unpaid@test.dev'),
  ('94444444-4444-4444-4444-444444444444', 'video-revoked@test.dev');
insert into private.admins (user_id) values ('91111111-1111-1111-1111-111111111111');

-- ===== Seed =====
select results_eq($$ select course_key, lesson_key from public.academy_free_lessons
    where course_key = 'ai-content-company' order by lesson_key $$,
  $$ values ('ai-content-company', 'intro-me'), ('ai-content-company', 'reach-mistake') $$, 'seed: two free lessons');
select is((select count(*)::int from public.academy_free_lessons f, public.academy_courses c,
    jsonb_path_query(c.draft, '$.modules[*].lessons[*]') l
  where c.course_key = f.course_key and l ->> 'id' = f.lesson_key and f.course_key = 'ai-content-company'), 2,
  'seed: both ids are lessons of the course');

-- ===== Shape and grants =====
select col_is_pk('public', 'academy_free_lessons', array['course_key', 'lesson_key'], 'free lessons key');
select ok((select relrowsecurity from pg_class where oid = 'public.academy_free_lessons'::regclass), 'RLS is on');
select is((select count(*)::int from pg_policies where tablename = 'academy_free_lessons'), 0, 'no policies');
select table_privs_are('public', 'academy_free_lessons', 'anon', '{}'::text[], 'anon: nothing');
select table_privs_are('public', 'academy_free_lessons', 'authenticated', '{}'::text[], 'students: nothing');
select table_privs_are('public', 'academy_free_lessons', 'service_role', '{}'::text[], 'service_role: nothing');
select ok(not has_any_column_privilege(r, 'public.academy_free_lessons', 'select, insert, update'), r || ': no column grants')
from (values ('anon'), ('authenticated'), ('service_role')) x(r);
select is(has_function_privilege(r, f, 'execute'), r = 'authenticated' or (r = 'anon' and f !~ 'admin'), r || ' execute: ' || f)
from (values ('public.academy_open_lesson(text, text)'), ('public.academy_free_lessons_list(text)'),
    ('public.academy_admin_set_free_lesson(text, text, boolean)')) x(f),
  (values ('anon'), ('authenticated')) y(r);
select ok((select prosecdef and proconfig = array['search_path=""'] from pg_proc where oid = f::regprocedure),
  'security definer, empty search_path: ' || f)
from (values ('public.academy_open_lesson(text, text)'), ('public.academy_free_lessons_list(text)'),
  ('public.academy_admin_set_free_lesson(text, text, boolean)')) x(f);
select is((select count(*)::int from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.proname in ('academy_open_lesson', 'academy_free_lessons_list', 'academy_admin_set_free_lesson')
  and a.grantee = 0), 0, 'nothing is open to PUBLIC');

-- ===== Test courses =====
-- 'video-test': free-a, paid-b, hidden-c, hidden module (in-hidden), new-d only in the draft.
-- 'video-draft': never published.
with doc as (select $doc$ {"title": {"ar": "a", "en": "a"}, "modules": [
  {"id": "m-one", "title": {"ar": "a", "en": "a"}, "hidden": false, "lessons": [
    {"id": "free-a", "title": {"ar": "a", "en": "a"}, "minutes": 1, "hidden": false, "goal": "", "shows": "", "quiz": ""},
    {"id": "paid-b", "title": {"ar": "a", "en": "a"}, "minutes": 1, "hidden": false, "goal": "", "shows": "", "quiz": ""},
    {"id": "hidden-c", "title": {"ar": "a", "en": "a"}, "minutes": 1, "hidden": true, "goal": "", "shows": "", "quiz": ""}]},
  {"id": "m-two", "title": {"ar": "a", "en": "a"}, "hidden": true, "lessons": [
    {"id": "in-hidden", "title": {"ar": "a", "en": "a"}, "minutes": 1, "hidden": false, "goal": "", "shows": "", "quiz": ""}]}
]} $doc$::jsonb as d)
insert into public.academy_courses (course_key, draft, published, published_version, published_at)
select 'video-test', jsonb_insert(d, '{modules,0,lessons,-1}',
    '{"id": "new-d", "title": {"ar": "a", "en": "a"}, "minutes": 1, "hidden": false, "goal": "", "shows": "", "quiz": ""}', true),
  private.academy_public_copy(d), 1, now() from doc
union all
select 'video-draft', d, null, null, null from doc;
insert into public.academy_free_lessons (course_key, lesson_key) values
  ('video-test', 'free-a'), ('video-test', 'hidden-c'), ('video-draft', 'free-a');
insert into public.academy_enrollments (user_id, course_key, revoked_at) values
  ('92222222-2222-2222-2222-222222222222', 'video-test', null),
  ('92222222-2222-2222-2222-222222222222', 'video-draft', null),
  ('94444444-4444-4444-4444-444444444444', 'video-test', now());

-- lesson, expected state; run once per kind of caller.
create temp table cases (who text, course text, lesson text, state text) on commit drop;
insert into cases
select w.who, l.course, l.lesson,
  case when l.kind = 'unknown' then 'unknown_lesson' when w.who = 'paid' then 'ok'
    when l.kind = 'free' then 'free' else w.locked end
from (values ('anon', 'signed_out'), ('unpaid', 'not_open'), ('revoked', 'not_open'), ('paid', null)) w(who, locked),
  (values ('video-test', 'free-a', 'free'), ('video-test', 'paid-b', 'locked'), ('video-test', 'hidden-c', 'unknown'),
    ('video-test', 'in-hidden', 'unknown'), ('video-test', 'new-d', 'unknown'), ('video-test', '1.1', 'unknown'),
    ('video-test', null, 'unknown'), ('video-draft', 'free-a', 'unknown'), ('nope', 'free-a', 'unknown'),
    (null, 'free-a', 'unknown')) l(course, lesson, kind);
grant select on cases to anon, authenticated;

create function pg_temp.wrong(p_who text) returns text language sql as $$
  select string_agg(coalesce(course, 'null') || '/' || coalesce(lesson, 'null') || ' gave ' || coalesce(got, '<NULL>'), ', ')
  from (select course, lesson, state, public.academy_open_lesson(course, lesson) as got
    from cases where who = p_who) x
  where got is distinct from state;
$$;

-- ===== Visitors and students without the course =====
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is(pg_temp.wrong('anon'), null, 'anon: every state');
select is(public.academy_free_lessons_list('video-test'), '["free-a"]'::jsonb, 'anon list: published lessons only');
select is(public.academy_free_lessons_list('video-draft'), '[]'::jsonb, 'anon list: unpublished course is empty');
select is(public.academy_free_lessons_list(null), '[]'::jsonb, 'anon list: no course');
select throws_ok($$ select public.academy_admin_set_free_lesson('video-test', 'paid-b', true) $$, '42501', null,
  'anon cannot mark a lesson free');
select throws_ok('select * from public.academy_free_lessons', '42501', null, 'anon cannot read the table');

set local role authenticated;
set local request.jwt.claims = '{"sub":"93333333-3333-3333-3333-333333333333","role":"authenticated"}';
select is(pg_temp.wrong('unpaid'), null, 'unpaid: every state');
select is(public.academy_free_lessons_list('video-test'), '["free-a"]'::jsonb, 'student list: published lessons only');
select throws_ok($$ select public.academy_admin_set_free_lesson('video-test', 'paid-b', true) $$, '42501', 'admins only',
  'a student cannot mark a lesson free');
select throws_ok($$ insert into public.academy_free_lessons values ('video-test', 'paid-b') $$, '42501', null,
  'a student cannot write the table');

set local request.jwt.claims = '{"sub":"94444444-4444-4444-4444-444444444444","role":"authenticated"}';
select is(pg_temp.wrong('revoked'), null, 'revoked: every state');
reset role;
select is((select count(*)::int from public.academy_lesson_opens where course_key like 'video-%'), 0,
  'nothing is recorded without the course');

-- ===== A student with the course =====
set local role authenticated;
set local request.jwt.claims = '{"sub":"92222222-2222-2222-2222-222222222222","role":"authenticated"}';
-- video-draft is enrolled but unpublished, so still unknown_lesson.
select is(pg_temp.wrong('paid'), null, 'paid: every state');
select is(public.academy_open_lesson('video-test', 'paid-b'), 'ok', 'opening again is still ok');
reset role;
select results_eq($$ select lesson_key from public.academy_lesson_opens
    where user_id = '92222222-2222-2222-2222-222222222222' order by lesson_key $$,
  $$ values ('free-a'), ('paid-b') $$, 'one row per lesson, the free one too, unknown ones not');

update public.academy_lesson_opens set first_opened_at = now() - interval '2 days', last_opened_at = now() - interval '1 day'
where user_id = '92222222-2222-2222-2222-222222222222';
set local role authenticated;
select is(public.academy_open_lesson('video-test', 'paid-b'), 'ok', 'a later open');
reset role;
select ok((select first_opened_at = now() - interval '2 days' and last_opened_at = now() from public.academy_lesson_opens
  where user_id = '92222222-2222-2222-2222-222222222222' and lesson_key = 'paid-b'), 'first open kept, last open moved');

update public.academy_enrollments set revoked_at = now() where user_id = '92222222-2222-2222-2222-222222222222';
set local role authenticated;
select is(public.academy_open_lesson('video-test', 'paid-b'), 'not_open', 'refused right after a revoke');

-- ===== AI clients (of a student with the course, and of the admin) =====
reset role;
update public.academy_enrollments set revoked_at = null
where user_id = '92222222-2222-2222-2222-222222222222';
delete from public.academy_lesson_opens;
set local role authenticated;
set local request.jwt.claims = '{"sub":"92222222-2222-2222-2222-222222222222","role":"authenticated","client_id":"test-client"}';
select throws_ok($$ select public.academy_open_lesson('video-test', 'paid-b') $$, '42501', null, 'AI client: no paid lesson');
select throws_ok($$ select public.academy_open_lesson('video-test', 'free-a') $$, '42501', null, 'AI client: no free lesson');
select throws_ok($$ select public.academy_free_lessons_list('video-test') $$, '42501', null, 'AI client: no list');
set local request.jwt.claims = '{"sub":"91111111-1111-1111-1111-111111111111","role":"authenticated","client_id":"test-client"}';
select throws_ok($$ select public.academy_admin_set_free_lesson('video-test', 'paid-b', true) $$, '42501', 'admins only',
  'AI client of the admin cannot mark');
reset role;
select is((select count(*)::int from public.academy_lesson_opens), 0, 'AI client: nothing recorded');

-- ===== Admin =====
set local role authenticated;
set local request.jwt.claims = '{"sub":"91111111-1111-1111-1111-111111111111","role":"authenticated"}';
select is(public.academy_open_lesson('video-test', 'paid-b'), 'not_open', 'an admin without the course: not_open');
select is(public.academy_free_lessons_list('video-test'), '["free-a", "hidden-c"]'::jsonb, 'admin list: every marked lesson');
select is(public.academy_admin_set_free_lesson('video-test', 'new-d', true), true, 'a draft lesson can be marked');
select is(public.academy_admin_set_free_lesson('video-test', 'paid-b', true), true, 'mark');
select is(public.academy_admin_set_free_lesson('video-test', 'paid-b', true), true, 'marking twice is fine');
select is(public.academy_free_lessons_list('video-test'), '["free-a", "hidden-c", "new-d", "paid-b"]'::jsonb, 'marked');
select throws_ok($$ select public.academy_admin_set_free_lesson('video-test', 'nope', true) $$, 'P0001', 'not_found', 'unknown lesson');
select throws_ok($$ select public.academy_admin_set_free_lesson('nope', 'free-a', true) $$, 'P0001', 'not_found', 'unknown course');
select throws_ok($$ select public.academy_admin_set_free_lesson('video-test', 'free-a', null) $$, 'P0001', 'invalid_value', 'null switch');
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is(public.academy_open_lesson('video-test', 'paid-b'), 'free', 'a marked lesson is free');
select is(public.academy_open_lesson('video-test', 'new-d'), 'unknown_lesson', 'marked but unpublished stays unknown');
set local role authenticated;
set local request.jwt.claims = '{"sub":"91111111-1111-1111-1111-111111111111","role":"authenticated"}';
select is(public.academy_admin_set_free_lesson('video-test', 'paid-b', false), false, 'unmark');
select is(public.academy_admin_set_free_lesson('video-test', 'gone', false), false, 'unmarking a missing lesson is fine');
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is(public.academy_open_lesson('video-test', 'paid-b'), 'signed_out', 'unmarked: locked again');

-- ===== Opened lessons cannot be deleted =====
-- new-d is draft only. Give it an open, then hidden-c stays never opened.
reset role;
select ok(not has_function_privilege(r, 'private.academy_kept_lessons(text)', 'execute'), r || ' cannot call kept_lessons')
from (values ('anon'), ('authenticated'), ('service_role')) x(r);
insert into public.academy_lesson_opens (user_id, course_key, lesson_key)
values ('92222222-2222-2222-2222-222222222222', 'video-test', 'new-d');
create temp table drafts on commit drop as
select c.draft_version as v,
  jsonb_set(c.draft, '{modules,0,lessons}', (select jsonb_agg(l order by n)
    from jsonb_array_elements(c.draft #> '{modules,0,lessons}') with ordinality t(l, n) where l ->> 'id' <> 'new-d')) as no_opened,
  jsonb_set(c.draft, '{modules,0,lessons}', (select jsonb_agg(l order by n)
    from jsonb_array_elements(c.draft #> '{modules,0,lessons}') with ordinality t(l, n) where l ->> 'id' <> 'hidden-c')) as no_unused
from public.academy_courses c where c.course_key = 'video-test';
grant select on drafts to authenticated;
set local role authenticated;
set local request.jwt.claims = '{"sub":"91111111-1111-1111-1111-111111111111","role":"authenticated"}';
select ok(public.academy_admin_course('video-test') -> 'used_lessons' ? 'new-d', 'an opened lesson is listed as used');
select ok(not public.academy_admin_course('video-test') -> 'used_lessons' ? 'hidden-c', 'a never opened one is not');
select throws_ok($$ select public.academy_admin_save_course('video-test', (select v from drafts), (select no_opened from drafts)) $$,
  'P0001', 'lesson_in_use', 'an opened, unpublished lesson cannot be deleted');
select lives_ok($$ select public.academy_admin_save_course('video-test', (select v from drafts), (select no_unused from drafts)) $$,
  'a never opened lesson can be deleted');

select * from finish();
rollback;
