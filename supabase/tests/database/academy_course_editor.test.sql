-- Groo Academy course editor: private notes stay with admins, saves are checked, publishing strips.
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(259);

insert into auth.users (id, email) values
  ('91111111-1111-1111-1111-111111111111', 'editor-admin@test.dev'),
  ('92222222-2222-2222-2222-222222222222', 'editor-student@test.dev');
insert into private.admins (user_id) values ('91111111-1111-1111-1111-111111111111');

-- Start from the migration's own seed, whatever was edited in this local database (rolled back).
delete from public.academy_lesson_progress where course_key = 'ai-content-company';
delete from public.academy_courses;
update public.academy_settings set whatsapp_number = null;
do $$
begin
  execute (select s from supabase_migrations.schema_migrations m, unnest(m.statements) s
    where m.version = '20261225120000' and s ~ 'insert into public\.academy_courses \(');
end;
$$;

-- ===== Seed =====
select is((select count(*)::int from public.academy_courses), 1, 'seed: one course');
select is((select jsonb_array_length(draft -> 'modules') from public.academy_courses), 5, 'seed: 5 modules');
select is((select jsonb_array_length(jsonb_path_query_array(draft, '$.modules[*].lessons[*]')) from public.academy_courses),
  25, 'seed: 25 lessons');
select is((select jsonb_array_length(jsonb_path_query_array(published, '$.modules[*].lessons[*]')) from public.academy_courses),
  25, 'seed: 25 published lessons');
select ok((select draft_version = 1 and published_version = 1 and published_at is not null from public.academy_courses),
  'seed: versions equal');
select is((select private.academy_course_problem(draft) from public.academy_courses), null, 'seed: valid');
select is((select published from public.academy_courses),
  (select private.academy_public_copy(draft) from public.academy_courses), 'seed: published = stripped draft');
select is((select draft #>> '{modules,0,lessons,0,title,ar}' from public.academy_courses), 'مين أنا؟', 'seed: Arabic is intact');
select is((select count(*)::int from public.academy_courses, jsonb_path_query(draft, '$.modules[*].lessons[*]') l
  where l ->> 'goal' <> '' or l ->> 'shows' <> '' or l ->> 'quiz' <> ''), 0,
  'seed: every note is empty (this repo is public)');
-- Made-up notes for the tests below.
update public.academy_courses set draft = jsonb_set(draft, '{modules}', (
  select jsonb_agg(jsonb_set(m.e, '{lessons}', (
    select jsonb_agg(l.e || '{"goal": "zqnote one", "shows": "zqnote two", "quiz": "zqnote three"}' order by l.n)
    from jsonb_array_elements(m.e -> 'lessons') with ordinality l(e, n))) order by m.n)
  from jsonb_array_elements(draft -> 'modules') with ordinality m(e, n)));
select is((select count(*)::int from public.academy_settings), 1, 'one settings row');
select throws_ok($$ insert into public.academy_settings (id) values (false) $$, '23514', null, 'never a second settings row');

-- ===== Shape and grants =====
select ok((select bool_and(relrowsecurity) from pg_class where oid in
  ('public.academy_courses'::regclass, 'public.academy_settings'::regclass)), 'RLS is on for both');
select is((select count(*)::int from pg_policies where tablename in ('academy_courses', 'academy_settings')), 0,
  'no policies: nobody gets rows directly');
select is((select count(*)::int from pg_publication_tables where tablename in ('academy_courses', 'academy_settings')), 0,
  'not in Realtime');
select table_privs_are('public', t, r, p, r || ' on ' || t)
from (values ('academy_courses'), ('academy_settings')) a(t),
  (values ('anon', '{}'::text[]), ('authenticated', '{}'::text[]), ('service_role', array['SELECT'])) b(r, p);
select ok(not has_any_column_privilege(r, 'public.' || t, 'select, insert, update'), r || ': no column grants on ' || t)
from (values ('academy_courses'), ('academy_settings')) a(t), (values ('anon'), ('authenticated')) b(r);

select is(has_function_privilege('anon', f, 'execute'), f !~ 'admin', 'anon execute: ' || f)
from (values ('public.academy_course(text)'), ('public.academy_public_settings()'), ('public.academy_admin_course(text)'),
  ('public.academy_admin_save_course(text, integer, jsonb)'), ('public.academy_admin_publish_course(text, integer)'),
  ('public.academy_admin_set_whatsapp(text)')) x(f);
select ok(has_function_privilege('authenticated', p.oid, 'execute'), 'authenticated execute: ' || p.proname)
from pg_proc p where p.oid in (
  'public.academy_course(text)'::regprocedure, 'public.academy_public_settings()'::regprocedure,
    'public.academy_admin_course(text)'::regprocedure,
    'public.academy_admin_save_course(text, integer, jsonb)'::regprocedure,
    'public.academy_admin_publish_course(text, integer)'::regprocedure,
    'public.academy_admin_set_whatsapp(text)'::regprocedure) order by p.proname;
select is((select count(*)::int from pg_proc p where p.oid in (
    'public.academy_course(text)'::regprocedure, 'public.academy_public_settings()'::regprocedure,
      'public.academy_admin_course(text)'::regprocedure,
      'public.academy_admin_save_course(text, integer, jsonb)'::regprocedure,
      'public.academy_admin_publish_course(text, integer)'::regprocedure,
      'public.academy_admin_set_whatsapp(text)'::regprocedure)
  and p.prosecdef and p.proconfig = array['search_path=""']), 6, 'all 6 are security definer with an empty search_path');
select is((select count(*)::int from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.proname like 'academy\_%' and a.grantee = 0), 0, 'nothing is open to PUBLIC');
select is((select count(*)::int from pg_proc p, (values ('anon'), ('authenticated')) r(r)
  where p.pronamespace = 'private'::regnamespace and p.proname like 'academy\_%'
  -- Not the course editor's: the two receipt policy helpers, run by signed-in users.
  and p.proname not in ('academy_may_upload_receipt', 'academy_receipt_deletable')
  and has_function_privilege(r.r, p.oid, 'execute')), 0, 'helpers are closed to anon and students');

-- The page's safety rests on these row locks (two sessions cannot be tested here).
select ok(pg_get_functiondef(f::regprocedure) ~ (l || ';'), f || ' locks the course row')
from (values ('public.academy_admin_save_course(text, integer, jsonb)', 'c\.course_key = p_course_key for update'),
  ('public.academy_admin_publish_course(text, integer)', 'c\.course_key = p_course_key for update'),
  ('private.academy_lesson_progress_known_lesson()', 'c\.course_key = new\.course_key\s+for key share')) x(f, l);

-- ===== Everyone who is not an admin =====
create temp table calls (n int, q text) on commit drop;
insert into calls values
  (1, $$ select public.academy_admin_course('ai-content-company') $$),
  (2, $$ select public.academy_admin_save_course('ai-content-company', 1, '{}') $$),
  (3, $$ select public.academy_admin_publish_course('ai-content-company', 1) $$),
  (4, $$ select public.academy_admin_set_whatsapp('201000000000') $$),
  (5, $$ select 1 from public.academy_courses $$),
  (6, $$ select 1 from public.academy_settings $$),
  (7, $$ update public.academy_courses set draft_version = 9 $$),
  (8, $$ update public.academy_settings set whatsapp_number = null $$),
  (9, $$ delete from public.academy_courses $$),
  (10, $$ insert into public.academy_settings (id) values (true) $$);
grant select on calls to anon, authenticated;

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok(q, '42501', null, 'anon refused, call ' || n) from calls order by n;
select is(jsonb_array_length(public.academy_course('ai-content-company') -> 'modules'), 5, 'anon reads the published course');
select is(public.academy_public_settings(), '{"whatsapp_number": null, "price_egp": 1500, "checkout_open": false}'::jsonb, 'anon reads the public settings');
select is(public.academy_course('nope'), null, 'unknown course: null');
select is(public.academy_course(null), null, 'null course: null');

set local role authenticated;
set local request.jwt.claims = '{"sub":"92222222-2222-2222-2222-222222222222","role":"authenticated"}';
select throws_ok(q, '42501', null, 'student refused, call ' || n) from calls order by n;
select is(jsonb_array_length(public.academy_course('ai-content-company') -> 'modules'), 5, 'a student reads the published course');

-- An AI client signed in as the admin.
set local request.jwt.claims = '{"sub":"91111111-1111-1111-1111-111111111111","role":"authenticated","client_id":"test-client"}';
select throws_ok(q, '42501', null, 'AI client of the admin refused, call ' || n) from calls order by n;

-- No user at all, and the service role.
set local request.jwt.claims = '';
select throws_ok(q, '42501', 'admins only', 'no user refused, call ' || n) from calls where n <= 4 order by n;
set local role service_role;
select throws_ok($$ update public.academy_courses set draft_version = 9 $$, '42501', null, 'service_role cannot skip the checks');

-- ===== Admin =====
set local role authenticated;
set local request.jwt.claims = '{"sub":"91111111-1111-1111-1111-111111111111","role":"authenticated"}';
select throws_ok(q, '42501', null, 'even an admin has no table rights, call ' || n) from calls where n > 4 order by n;
select is((select array_agg(k order by k) from jsonb_object_keys(public.academy_admin_course('ai-content-company')) k),
  array['draft', 'draft_version', 'published_at', 'published_version', 'used_lessons', 'whatsapp_number'],
  'admin course: exactly these keys');
select ok(public.academy_admin_course('ai-content-company') #>> '{draft,modules,0,lessons,0,goal}' = 'zqnote one', 'the admin sees the notes');
select is(jsonb_array_length(public.academy_admin_course('ai-content-company') -> 'used_lessons'), 25,
  'used_lessons: all published lessons, even without progress');
select is(public.academy_admin_course('nope'), null, 'unknown course: null');

select is(public.academy_admin_save_course('ai-content-company', 1,
  jsonb_set(public.academy_admin_course('ai-content-company') -> 'draft', '{modules,0,title,en}', '"Basics"')), 2,
  'save returns the new version');
select is(public.academy_admin_course('ai-content-company') #>> '{draft,modules,0,title,en}', 'Basics', 'the draft changed');
select is(public.academy_course('ai-content-company') #>> '{modules,0,title,en}', 'Fundamentals', 'students still see the old title');
select is((public.academy_admin_course('ai-content-company') ->> 'published_version')::int, 1, 'published version unchanged');
select throws_ok($$ select public.academy_admin_save_course('ai-content-company', v,
  public.academy_admin_course('ai-content-company') -> 'draft') from (values ($$ || coalesce(v::text, 'null::int') || $$)) x(v) $$,
  'P0001', 'version_conflict', 'save with version ' || coalesce(v::text, 'null')) from (values (1), (3), (null)) x(v);
select throws_ok('select public.academy_admin_publish_course(''ai-content-company'', ' || v || ')',
  'P0001', 'version_conflict', 'publish with version ' || v) from (values ('1'), ('3'), ('null')) x(v);
select throws_ok($$ select public.academy_admin_save_course('nope', 1, public.academy_admin_course('ai-content-company') -> 'draft') $$,
  'P0001', 'not_found', 'save: unknown course');
select throws_ok($$ select public.academy_admin_publish_course('nope', 1) $$, 'P0001', 'not_found', 'publish: unknown course');

-- ===== Validation =====
-- As the table owner with the admin's claims, so each bad document goes through the real save.
reset role;
create temp table good on commit drop as select draft as d from public.academy_courses;
create temp table bad (n serial, what text, doc jsonb) on commit drop;
insert into bad (what, doc)
select w, x from good, lateral (values
  ('SQL null', null::jsonb), ('JSON null', 'null'), ('array', '[]'), ('string', '"x"'), ('empty object', '{}'),
  ('no title', d - 'title'), ('no modules', d - 'modules'), ('unknown key', d || '{"notes": "x"}'),
  ('title is text', jsonb_set(d, '{title}', '"x"')), ('title without en', d #- '{title,en}'),
  ('title with a third language', jsonb_set(d, '{title,fr}', '"x"')),
  ('title null', jsonb_set(d, '{title,ar}', 'null')), ('title number', jsonb_set(d, '{title,ar}', '5')),
  ('title 121 characters', jsonb_set(d, '{title,ar}', to_jsonb(repeat('م', 121)))),
  ('modules object', jsonb_set(d, '{modules}', '{}')), ('modules null', jsonb_set(d, '{modules}', 'null')),
  ('module null', jsonb_set(d, '{modules,0}', 'null')), ('module array', jsonb_set(d, '{modules,0}', '[]')),
  ('module without hidden', d #- '{modules,0,hidden}'), ('module without id', d #- '{modules,0,id}'),
  ('module unknown key', jsonb_set(d, '{modules,0,goal}', '"x"')),
  ('module hidden null', jsonb_set(d, '{modules,0,hidden}', 'null')),
  ('module hidden text', jsonb_set(d, '{modules,0,hidden}', '"false"')),
  ('module id number', jsonb_set(d, '{modules,0,id}', '7')), ('module id null', jsonb_set(d, '{modules,0,id}', 'null')),
  ('lessons object', jsonb_set(d, '{modules,0,lessons}', '{}')), ('lessons null', jsonb_set(d, '{modules,0,lessons}', 'null')),
  ('lesson null', jsonb_set(d, '{modules,0,lessons,0}', 'null')), ('lesson nested array', jsonb_set(d, '{modules,0,lessons,0}', '[[]]')),
  ('lesson without quiz', d #- '{modules,0,lessons,0,quiz}'),
  ('lesson quiz swapped for another key', jsonb_set(d #- '{modules,0,lessons,0,quiz}', '{modules,0,lessons,0,video}', '"x"')),
  ('lesson unknown key', jsonb_set(d, '{modules,0,lessons,0,video}', '"x"')),
  ('lesson title empty object', jsonb_set(d, '{modules,0,lessons,0,title}', '{}')),
  ('lesson hidden 0', jsonb_set(d, '{modules,0,lessons,0,hidden}', '0')),
  ('note null', jsonb_set(d, '{modules,0,lessons,0,goal}', 'null')),
  ('note object', jsonb_set(d, '{modules,0,lessons,0,shows}', '{"a": 1}')),
  ('note 1001 characters', jsonb_set(d, '{modules,0,lessons,0,quiz}', to_jsonb(repeat('x', 1001)))),
  ('same lesson twice in a module', jsonb_set(d, '{modules,0,lessons,1,id}', '"intro-me"')),
  ('same lesson in two modules', jsonb_set(d, '{modules,1,lessons,0,id}', '"intro-me"')),
  ('lesson id = module id', jsonb_set(d, '{modules,0,lessons,0,id}', '"fundamentals"')),
  ('same module twice', jsonb_set(d, '{modules,1,id}', '"fundamentals"')),
  ('21 modules', jsonb_set(d, '{modules}', (select jsonb_agg(jsonb_build_object('id', 'm' || i, 'title', d -> 'title',
    'hidden', false, 'lessons', '[]'::jsonb)) from generate_series(1, 21) i))),
  ('151 lessons', jsonb_set(d, '{modules,0,lessons}', (select jsonb_agg(jsonb_set(d #> '{modules,0,lessons,0}', '{id}',
    to_jsonb('x' || i))) from generate_series(1, 134) i))),
  ('over 300 KB', jsonb_set(d, '{modules,0,lessons}', (select jsonb_agg(d #> '{modules,0,lessons,0}'
    || jsonb_build_object('id', 'x' || i, 'goal', repeat('م', 1000), 'shows', repeat('م', 1000)))
    from generate_series(1, 100) i)))
) v(w, x);
insert into bad (what, doc) select 'minutes ' || m, jsonb_set(d, '{modules,0,lessons,0,minutes}', m::jsonb)
  from good, unnest(array['0', '181', '-5', '5.5', '5.0', '"5"', 'null', 'true', '[5]', '1e400', '99999999999']) m;
insert into bad (what, doc) select 'id ' || i::text, jsonb_set(d, '{modules,0,lessons,0,id}', to_jsonb(i))
  from good, unnest(array['', 'Intro', 'a b', '-a', 'a-', 'a--b', 'a_b', '1.3', 'درس', E'intro\n', repeat('a', 41)]) i;

select throws_ok(format('select public.academy_admin_save_course(''ai-content-company'', 2, (select doc from bad where n = %s))', n),
  'P0001', 'invalid_course', 'refused: ' || what) from bad order by n;
select is((select draft_version from public.academy_courses), 2, 'no refused save changed the version');
select is((select draft from public.academy_courses), (select d from good), 'no refused save changed the draft');

select is(private.academy_course_problem(x), null, 'allowed: ' || w) from good, lateral (values
  ('empty titles and notes', jsonb_set(jsonb_set(d, '{title}', '{"ar": "", "en": ""}'), '{modules,0,lessons,0,goal}', '""')),
  ('no modules', jsonb_set(d, '{modules}', '[]')),
  ('150 lessons', jsonb_set(d, '{modules,0,lessons}', (select jsonb_agg(jsonb_set(d #> '{modules,0,lessons,0}', '{id}',
    to_jsonb('x' || i))) from generate_series(1, 133) i))),
  ('20 modules', jsonb_set(d, '{modules}', (select jsonb_agg(jsonb_build_object('id', 'm' || i, 'title', d -> 'title',
    'hidden', false, 'lessons', '[]'::jsonb)) from generate_series(1, 20) i))),
  ('limits exactly', jsonb_set(jsonb_set(jsonb_set(jsonb_set(d, '{modules,0,lessons,0,minutes}', '180'), '{modules,0,lessons,1,minutes}', '1'),
    '{title,ar}', to_jsonb(repeat('م', 120))), '{modules,0,lessons,0,quiz}', to_jsonb(repeat('م', 1000)))),
  ('id of 40 characters', jsonb_set(d, '{modules,0,lessons,0,id}', to_jsonb(repeat('a', 40))))
) v(w, x);

-- ===== Publishing strips =====
-- Hide a lesson and a whole module, move a module, then publish.
update public.academy_courses set draft = jsonb_set(jsonb_set(draft, '{modules,0,lessons,1,hidden}', 'true'), '{modules,1,hidden}', 'true');
set local role authenticated;
select is((select array_agg(k order by k) from jsonb_object_keys(public.academy_admin_publish_course('ai-content-company', 2)) k),
  array['published_at', 'published_version'], 'publish returns the version and time');
select is((public.academy_admin_course('ai-content-company') ->> 'published_version')::int, 2, 'published version = draft version');
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is(public.academy_course('ai-content-company') #>> '{modules,0,title,en}', 'Basics', 'students see the new title');
select is(jsonb_path_query_array(public.academy_course('ai-content-company'), '$.modules[*].id'),
  '["fundamentals", "social-media", "content-strategist", "your-company"]'::jsonb, 'hidden module gone, order kept');
select is(jsonb_path_query_array(public.academy_course('ai-content-company'), '$.modules[0].lessons[*].id'),
  '["intro-me", "llms", "ai-agents", "first-agent", "agent-rules", "agent-skill", "agent-mcps"]'::jsonb,
  'hidden lesson gone, order kept');
select is((select array_agg(distinct k order by k) from jsonb_path_query(public.academy_course('ai-content-company'), '$.modules[*].lessons[*]') l,
  jsonb_object_keys(l) k), array['hidden', 'id', 'minutes', 'title'], 'published lessons have only these keys');
select is((select array_agg(distinct k order by k) from jsonb_path_query(public.academy_course('ai-content-company'), '$.modules[*]') m,
  jsonb_object_keys(m) k), array['hidden', 'id', 'lessons', 'title'], 'published modules have only these keys');
select ok(public.academy_course('ai-content-company')::text !~ 'goal|shows|quiz|zqnote', 'no note text anywhere in the public course');
reset role;
select ok(private.academy_public_copy(jsonb_set(jsonb_set(jsonb_set(jsonb_set(d, '{secret}', '"zz"'), '{title,secret}', '"zz"'),
  '{modules,0,secret}', '"zz"'), '{modules,0,lessons,0,secret}', '"zz"'))::text !~ 'secret|zz', 'an unknown field never becomes public') from good;

-- ===== not_ready =====
-- Nothing published, so the documents below may drop lessons.
update public.academy_courses set published = null, published_version = null, published_at = null;
set local request.jwt.claims = '{"sub":"91111111-1111-1111-1111-111111111111","role":"authenticated"}';
create temp table unready (n serial, what text, doc jsonb) on commit drop;
insert into unready (what, doc) select w, x from good, lateral (values
  ('no modules', jsonb_set(d, '{modules}', '[]')),
  ('all modules hidden', jsonb_set(d, '{modules}', jsonb_build_array(jsonb_set(d #> '{modules,0}', '{hidden}', 'true')))),
  ('visible module without lessons', jsonb_set(d, '{modules,0,lessons}', '[]')),
  ('visible module with only hidden lessons', jsonb_set(d, '{modules,0,lessons}',
    jsonb_build_array(jsonb_set(d #> '{modules,0,lessons,0}', '{hidden}', 'true')))),
  ('lesson without Arabic', jsonb_set(d, '{modules,0,lessons,0,title,ar}', '""')),
  ('lesson without English', jsonb_set(d, '{modules,4,lessons,2,title,en}', '"  "')),
  ('module title only invisible characters', jsonb_set(d, '{modules,0,title,en}', to_jsonb(E'\u200F\u00A0\u061C\u00AD'::text))),
  ('course without a title', jsonb_set(d, '{title,en}', '""'))
) v(w, x);
create function pg_temp.save_and_publish(p_doc jsonb) returns jsonb language plpgsql as $$
begin
  return public.academy_admin_publish_course('ai-content-company', public.academy_admin_save_course('ai-content-company',
    (select draft_version from public.academy_courses), p_doc));
end;
$$;
select throws_ok(format('select pg_temp.save_and_publish((select doc from unready where n = %s))', n),
  'P0001', 'not_ready', 'not ready: ' || what) from unready order by n;
select lives_ok($$ select pg_temp.save_and_publish((select jsonb_set(jsonb_set(d, '{modules,0,lessons,0,title,ar}', '""'),
  '{modules,0,lessons,0,hidden}', 'true') from good)) $$, 'a hidden lesson may lack a title');
update public.academy_courses set draft = jsonb_set(draft, '{modules,0,lessons,0,minutes}', '"5"');
select throws_ok($$ select public.academy_admin_publish_course('ai-content-company', (select draft_version from public.academy_courses)) $$,
  'P0001', 'invalid_course', 'publish checks a draft changed by hand');
update public.academy_courses set draft = (select d from good);

-- ===== Used lessons =====
update public.academy_courses set published = null, published_version = null, published_at = null;
insert into public.academy_enrollments (user_id, course_key) values
  ('92222222-2222-2222-2222-222222222222', 'ai-content-company'), ('92222222-2222-2222-2222-222222222222', 'other');
update public.academy_courses set (published, published_version, published_at) = (select private.academy_public_copy(d), 1, now() from good);
set local role authenticated;
set local request.jwt.claims = '{"sub":"92222222-2222-2222-2222-222222222222","role":"authenticated"}';
select lives_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key) values ('ai-content-company', 'llms'),
  ('ai-content-company', 'final-project') $$, 'a student starts real lessons');
select throws_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key) values ('ai-content-company', 'made-up') $$,
  '23503', 'unknown lesson', 'a made-up lesson cannot block the editor');
select throws_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key) values ('ai-content-company', 'fundamentals') $$,
  '23503', 'unknown lesson', 'a module id is not a lesson');
select lives_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key) values ('other', 'agent-rules') $$,
  'a course without a document is not checked');
reset role;
update public.academy_courses set published = null, published_version = null, published_at = null;
-- The student loses the course: the rows still count.
update public.academy_enrollments set revoked_at = now() where user_id = '92222222-2222-2222-2222-222222222222';
set local request.jwt.claims = '{"sub":"91111111-1111-1111-1111-111111111111","role":"authenticated"}';
select is(public.academy_admin_course('ai-content-company') -> 'used_lessons', '["final-project", "llms"]'::jsonb,
  'used lessons of this course only');
create function pg_temp.save(p_doc jsonb) returns integer language sql as $$
  select public.academy_admin_save_course('ai-content-company', (select draft_version from public.academy_courses), p_doc);
$$;
select throws_ok($$ select pg_temp.save((select d #- '{modules,0,lessons,2}' from good)) $$, 'P0001', 'lesson_in_use',
  'a used lesson cannot be deleted');
select throws_ok($$ select pg_temp.save((select d #- '{modules,4}' from good)) $$, 'P0001', 'lesson_in_use',
  'a module with a used lesson cannot be deleted');
select throws_ok($$ select pg_temp.save((select jsonb_set(d, '{modules,0,lessons,2,id}', '"llms-2"') from good)) $$,
  'P0001', 'lesson_in_use', 'a used lesson keeps its id');
select lives_ok($$ select pg_temp.save((select jsonb_set(d, '{modules,0,lessons,2,hidden}', 'true') #- '{modules,0,lessons,5}' from good)) $$,
  'hide a used lesson, delete one used only in another course');
select lives_ok($$ select pg_temp.save((select jsonb_insert(d #- '{modules,0,lessons,2}', '{modules,1,lessons,0}',
  d #> '{modules,0,lessons,2}') from good)) $$, 'move a used lesson to another module');
update public.academy_courses set draft = draft #- '{modules,4}';
select throws_ok($$ select public.academy_admin_publish_course('ai-content-company', (select draft_version from public.academy_courses)) $$,
  'P0001', 'lesson_in_use', 'publish checks used lessons too');

-- ===== Published lessons =====
-- Nobody used any lesson here: being published is enough to keep it in the draft.
delete from public.academy_lesson_progress where course_key = 'ai-content-company';
update public.academy_courses set draft = (select d from good);
select lives_ok($$ select pg_temp.save_and_publish((select d from good)) $$, 'publish all lessons');
create function pg_temp.save_error(p_doc jsonb) returns text language plpgsql as $$
declare v_detail text;
begin
  perform pg_temp.save(p_doc);
  return 'saved';
exception when raise_exception then
  get stacked diagnostics v_detail = pg_exception_detail;
  return sqlerrm || ': ' || v_detail;
end;
$$;
select is(pg_temp.save_error((select d #- '{modules,0,lessons,2}' #- '{modules,0,lessons,1}' from good)),
  'lesson_in_use: intro-course, llms', 'published lessons cannot be dropped, DETAIL lists them');
select lives_ok($$ select pg_temp.save((select jsonb_set(d, '{modules,0,lessons,2,hidden}', 'true') from good)) $$,
  'a published lesson can be hidden');
select is(pg_temp.save_error((select d #- '{modules,0,lessons,2}' from good)), 'lesson_in_use: llms',
  'hidden but not published yet: students still see it, so it stays');
select lives_ok($$ select public.academy_admin_publish_course('ai-content-company', (select draft_version from public.academy_courses)) $$,
  'publish without it');
select ok(not public.academy_admin_course('ai-content-company') -> 'used_lessons' ? 'llms', 'it is no longer in used_lessons');
-- A row from before the lesson was taken off the site.
create temp table now_published on commit drop as select published from public.academy_courses;
update public.academy_courses set (published, published_version, published_at) = (select private.academy_public_copy(d), 1, now() from good);
insert into public.academy_lesson_progress (user_id, course_key, lesson_key)
  values ('92222222-2222-2222-2222-222222222222', 'ai-content-company', 'llms');
update public.academy_courses set published = (select published from now_published);
select is(public.academy_admin_course('ai-content-company') -> 'used_lessons' @> '["llms", "intro-me"]', true,
  'used_lessons has both kinds: with progress and published');
select is(pg_temp.save_error((select d #- '{modules,0,lessons,2}' from good)), 'lesson_in_use: llms', 'hidden, but a student used it');
delete from public.academy_lesson_progress where course_key = 'ai-content-company';
select is(pg_temp.save_error((select d #- '{modules,0,lessons,2}' from good)), 'saved', 'hidden, published and unused: deleted');
update public.academy_courses set draft = draft #- '{modules,4}';
select throws_ok($$ select public.academy_admin_publish_course('ai-content-company', (select draft_version from public.academy_courses)) $$,
  'P0001', 'lesson_in_use', 'publish refuses a draft that lost published lessons');

-- ===== WhatsApp number =====
set local role authenticated;
select is(public.academy_admin_set_whatsapp('201012345678'), '201012345678', 'the admin saves the number');
select is(public.academy_admin_course('ai-content-company') ->> 'whatsapp_number', '201012345678', 'the admin reads it');
select throws_ok(format('select public.academy_admin_set_whatsapp(%L)', v), 'P0001', 'invalid_number', 'refused number: ' || v)
  from unnest(array['', '+201012345678', '01012345678', '201312345678', '20101234567', '2010123456789', E'201012345678\n', '٢٠١٠١٢٣٤٥٦٧٨']) v;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is(public.academy_public_settings(), '{"whatsapp_number": "201012345678", "price_egp": 1500, "checkout_open": false}'::jsonb, 'visitors get the number, price and switch, nothing else');
set local role authenticated;
set local request.jwt.claims = '{"sub":"91111111-1111-1111-1111-111111111111","role":"authenticated"}';
select is(public.academy_admin_set_whatsapp(null), null, 'null clears it');
select is(public.academy_public_settings() -> 'whatsapp_number', 'null'::jsonb, 'cleared');

-- ===== Students start only what they can see =====
reset role;
delete from public.academy_lesson_progress where course_key = 'ai-content-company';
update public.academy_enrollments set revoked_at = null where user_id = '92222222-2222-2222-2222-222222222222';
-- Draft: everything. Published: one lesson hidden, one module hidden.
update public.academy_courses set draft = (select d from good), (published_version, published_at, published) = (1, now(), (select private.academy_public_copy(
  jsonb_set(jsonb_set(d, '{modules,0,lessons,1,hidden}', 'true'), '{modules,1,hidden}', 'true')) from good));
create temp table pick on commit drop as select d #>> '{modules,0,lessons,0,id}' as seen, d #>> '{modules,0,lessons,1,id}' as hidden,
  d #>> '{modules,1,lessons,0,id}' as in_hidden_module, d #>> '{modules,0,lessons,2,id}' as later from good;
grant select on pick to authenticated;
set local role authenticated;
set local request.jwt.claims = '{"sub":"92222222-2222-2222-2222-222222222222","role":"authenticated"}';
select lives_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key) select 'ai-content-company', seen from pick $$,
  'a visible lesson can be started');
select throws_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key) select 'ai-content-company', hidden from pick $$,
  '23503', 'unknown lesson', 'a hidden lesson cannot be started');
select throws_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key) select 'ai-content-company', in_hidden_module from pick $$,
  '23503', 'unknown lesson', 'a lesson in a hidden module cannot be started');
select throws_ok($$ update public.academy_lesson_progress set lesson_key = (select hidden from pick)
  where course_key = 'ai-content-company' $$, '42501', 'lesson progress keys cannot change', 'a row cannot be moved to a hidden lesson');
insert into public.academy_lesson_progress (course_key, lesson_key) values ('other', 'made-up-elsewhere');
select throws_ok($$ update public.academy_lesson_progress set course_key = 'ai-content-company' where lesson_key = 'made-up-elsewhere' $$,
  '42501', 'lesson progress keys cannot change', 'a row cannot be moved in from another course');
reset role;
update public.academy_courses set published = null, published_version = null, published_at = null;
set local role authenticated;
select throws_ok($$ insert into public.academy_lesson_progress (course_key, lesson_key) select 'ai-content-company', later from pick $$,
  '23503', 'unknown lesson', 'a draft-only lesson cannot be started');
select lives_ok($$ update public.academy_lesson_progress set last_second = 5, lesson_key = lesson_key
  where course_key = 'ai-content-company' $$, 'a started lesson can still be saved after it is taken off the site');
select lives_ok($$ insert into public.academy_lesson_progress (user_id, course_key, lesson_key, last_second)
  select '92222222-2222-2222-2222-222222222222', 'ai-content-company', seen, 9 from pick
  on conflict (user_id, course_key, lesson_key) do update set last_second = excluded.last_second $$, 'also by upsert');
reset role;

-- ===== Titles that show nothing =====
select ok(private.academy_title_blank(jsonb_build_object('ar', chr(c), 'en', 'x')), 'blank title: character ' || to_hex(c))
from unnest(array[32, 160, 173, 847, 1564, 4447, 4448, 6158, 8203, 10240, 12288, 12644, 65039, 65279, 65440, 917569]) c;
select ok(not private.academy_title_blank(jsonb_build_object('ar', w, 'en', w)), 'readable title: ' || w)
from unnest(array['a', 'درس', '١', '🎬']) w;

select * from finish();
rollback;
