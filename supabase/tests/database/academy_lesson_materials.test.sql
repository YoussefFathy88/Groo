-- Groo Academy lesson materials: who gets them, what may be saved, and versions.
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email) values
  ('a1111111-1111-1111-1111-111111111111', 'mat-admin@test.dev'),
  ('a2222222-2222-2222-2222-222222222222', 'mat-paid@test.dev'),
  ('a3333333-3333-3333-3333-333333333333', 'mat-unpaid@test.dev'),
  ('a4444444-4444-4444-4444-444444444444', 'mat-revoked@test.dev'),
  ('a5555555-5555-5555-5555-555555555555', 'mat-refunded@test.dev'),
  ('a6666666-6666-6666-6666-666666666666', 'mat-other-course@test.dev');
insert into private.admins (user_id) values ('a1111111-1111-1111-1111-111111111111');

-- ===== Shape and grants =====
select col_is_pk('public', 'academy_lesson_materials', array['course_key', 'lesson_key'], 'key');
select ok((select relrowsecurity from pg_class where oid = 'public.academy_lesson_materials'::regclass), 'RLS is on');
select is((select count(*)::int from pg_policies where tablename = 'academy_lesson_materials'), 0, 'no policies');
select table_privs_are('public', 'academy_lesson_materials', r, '{}'::text[], r || ': no table privileges')
from (values ('anon'), ('authenticated'), ('service_role')) x(r);
select ok(not has_any_column_privilege(r, 'public.academy_lesson_materials', 'select, insert, update'), r || ': no column grants')
from (values ('anon'), ('authenticated'), ('service_role')) x(r);

create temp table fns (f text) on commit drop;
insert into fns values ('public.academy_lesson_materials(text, text)'),
  ('public.academy_admin_lesson_materials(text, text)'), ('public.academy_admin_materials_summary(text)'),
  ('public.academy_admin_save_lesson_materials(text, text, integer, jsonb, boolean)');
select is(has_function_privilege(r, f, 'execute'), r = 'authenticated' or (r = 'anon' and f !~ 'admin'), r || ' execute: ' || f)
from fns, (values ('anon'), ('authenticated'), ('service_role')) y(r)
where not (r = 'service_role');
select ok(not has_function_privilege('service_role', f, 'execute'), 'service_role cannot execute: ' || f) from fns;
select ok((select prosecdef and proconfig = array['search_path=""'] from pg_proc where oid = f::regprocedure),
  'security definer, empty search_path: ' || f) from fns;
select is((select count(*)::int from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.oid in (select f::regprocedure from fns) and a.grantee = 0), 0, 'nothing is open to PUBLIC');
select ok(not has_function_privilege(r, 'private.academy_materials_problem(jsonb)', 'execute'), r || ': no validator')
from (values ('anon'), ('authenticated'), ('service_role')) x(r);

-- ===== Test courses =====
-- 'mat-test': free-a, paid-b, shut-c (materials hidden), bare-e (none), hidden-d, new-f only in the
-- draft. 'mat-draft' was never published.
with doc as (select $doc$ {"title": {"ar": "a", "en": "a"}, "modules": [
  {"id": "m-one", "title": {"ar": "a", "en": "a"}, "hidden": false, "lessons": [
    {"id": "free-a", "title": {"ar": "a", "en": "a"}, "minutes": 1, "hidden": false, "goal": "", "shows": "", "quiz": ""},
    {"id": "paid-b", "title": {"ar": "a", "en": "a"}, "minutes": 1, "hidden": false, "goal": "", "shows": "", "quiz": ""},
    {"id": "shut-c", "title": {"ar": "a", "en": "a"}, "minutes": 1, "hidden": false, "goal": "", "shows": "", "quiz": ""},
    {"id": "hidden-d", "title": {"ar": "a", "en": "a"}, "minutes": 1, "hidden": true, "goal": "", "shows": "", "quiz": ""},
    {"id": "bare-e", "title": {"ar": "a", "en": "a"}, "minutes": 1, "hidden": false, "goal": "", "shows": "", "quiz": ""}]}
]} $doc$::jsonb as d)
insert into public.academy_courses (course_key, draft, published, published_version, published_at)
select 'mat-test', jsonb_insert(d, '{modules,0,lessons,-1}',
    '{"id": "new-f", "title": {"ar": "a", "en": "a"}, "minutes": 1, "hidden": false, "goal": "", "shows": "", "quiz": ""}', true),
  private.academy_public_copy(d), 1, now() from doc
union all
select 'mat-draft', d, null, null, null from doc;

create function pg_temp.sample(p_mark text) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('id', 'b-1', 'kind', 'prompt', 'title', 'Sample',
    'text', p_mark, 'file_name', 'sample.md'));
$$;
insert into public.academy_lesson_materials (course_key, lesson_key, blocks, visible)
select 'mat-test', k, pg_temp.sample('secret-' || k), k <> 'shut-c'
from unnest(array['free-a', 'paid-b', 'shut-c', 'hidden-d', 'new-f']) k
union all select 'mat-draft', 'free-a', pg_temp.sample('secret-draft'), true;
insert into public.academy_free_lessons (course_key, lesson_key) values
  ('mat-test', 'free-a'), ('mat-test', 'hidden-d'), ('mat-draft', 'free-a');
insert into public.academy_enrollments (user_id, course_key, revoked_at) values
  ('a2222222-2222-2222-2222-222222222222', 'mat-test', null),
  ('a2222222-2222-2222-2222-222222222222', 'mat-draft', null),
  ('a4444444-4444-4444-4444-444444444444', 'mat-test', now()),
  ('a6666666-6666-6666-6666-666666666666', 'mat-draft', null);
-- A refund takes the course away the same way the refund function does: the enrollment is revoked.
insert into public.academy_enrollments (user_id, course_key) values
  ('a5555555-5555-5555-5555-555555555555', 'mat-test');
update public.academy_enrollments set revoked_at = now() where user_id = 'a5555555-5555-5555-5555-555555555555';

select ok(position('secret-' in public.academy_course('mat-test')::text) = 0, 'the public course has no materials');
select ok(position('secret-' in (select draft::text from public.academy_courses where course_key = 'mat-test')) = 0,
  'nor has the draft');

-- Which lessons answer, for each kind of caller.
create temp table cases (who text, course text, lesson text, gets boolean) on commit drop;
insert into cases
select w.who, l.course, l.lesson, (l.kind = 'free') or (l.kind = 'paid' and w.who = 'paid')
from (values ('anon'), ('unpaid'), ('revoked'), ('refunded'), ('other-course'), ('admin'), ('paid')) w(who),
  (values ('mat-test', 'free-a', 'free'), ('mat-test', 'paid-b', 'paid'), ('mat-test', 'shut-c', 'none'),
    ('mat-test', 'bare-e', 'none'), ('mat-test', 'hidden-d', 'none'), ('mat-test', 'new-f', 'none'),
    ('mat-test', 'no-such', 'none'), ('mat-test', null, 'none'), ('mat-draft', 'free-a', 'none'),
    ('nope', 'free-a', 'none'), (null, 'free-a', 'none')) l(course, lesson, kind);
grant select on cases to anon, authenticated;

create function pg_temp.wrong(p_who text) returns text language sql as $$
  select string_agg(coalesce(course, 'null') || '/' || coalesce(lesson, 'null') || ' gave ' || coalesce(got::text, '<NULL>'), ', ')
  from (select course, lesson, gets, public.academy_lesson_materials(course, lesson) as got
    from cases where who = p_who) x
  where case when gets then got -> 0 ->> 'text' is distinct from 'secret-' || lesson else got is not null end;
$$;

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is(pg_temp.wrong('anon'), null, 'visitor: only the free lesson');
select throws_ok($$ select * from public.academy_lesson_materials $$, '42501', null, 'anon cannot read the table');
select throws_ok($$ select public.academy_admin_lesson_materials('mat-test', 'paid-b') $$, '42501', null, 'anon: no admin read');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a3333333-3333-3333-3333-333333333333","role":"authenticated"}';
select is(pg_temp.wrong('unpaid'), null, 'account without the course: only the free lesson');
select throws_ok($$ select * from public.academy_lesson_materials $$, '42501', null, 'students cannot read the table');
select throws_ok($$ insert into public.academy_lesson_materials (course_key, lesson_key) values ('mat-test', 'bare-e') $$,
  '42501', null, 'students cannot write the table');
select throws_ok($$ update public.academy_lesson_materials set visible = true $$, '42501', null, 'students cannot change the table');
select throws_ok($$ delete from public.academy_lesson_materials $$, '42501', null, 'students cannot empty the table');
select throws_ok($$ select public.academy_admin_lesson_materials('mat-test', 'paid-b') $$, '42501', null, 'student: no admin read');
select throws_ok($$ select public.academy_admin_materials_summary('mat-test') $$, '42501', null, 'student: no summary');
select throws_ok($$ select public.academy_admin_save_lesson_materials('mat-test', 'bare-e', 0, '[]', true) $$,
  '42501', null, 'student: no save');

set local request.jwt.claims = '{"sub":"a4444444-4444-4444-4444-444444444444","role":"authenticated"}';
select is(pg_temp.wrong('revoked'), null, 'revoked: only the free lesson');
set local request.jwt.claims = '{"sub":"a5555555-5555-5555-5555-555555555555","role":"authenticated"}';
select is(pg_temp.wrong('refunded'), null, 'refunded: only the free lesson');
set local request.jwt.claims = '{"sub":"a6666666-6666-6666-6666-666666666666","role":"authenticated"}';
select is(pg_temp.wrong('other-course'), null, 'student of another course: only the free lesson');
set local request.jwt.claims = '{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}';
select is(pg_temp.wrong('admin'), null, 'admin without the course sees what a visitor sees');
set local request.jwt.claims = '{"sub":"a2222222-2222-2222-2222-222222222222","role":"authenticated"}';
select is(pg_temp.wrong('paid'), null, 'student: paid and free, nothing hidden or unpublished');
reset role;
select is((select count(*)::int from public.academy_lesson_opens
  where user_id = 'a2222222-2222-2222-2222-222222222222'), 0, 'reading records no open');
select is((select provolatile::text from pg_proc where oid = 'public.academy_lesson_materials(text, text)'::regprocedure),
  's', 'the student read cannot write');

-- AI clients, also with a student's or the admin's own account.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a2222222-2222-2222-2222-222222222222","role":"authenticated","client_id":"x"}';
select throws_ok($$ select public.academy_lesson_materials('mat-test', 'paid-b') $$, '42501', 'not for AI clients', 'AI client: paid lesson');
select throws_ok($$ select public.academy_lesson_materials('mat-test', 'free-a') $$, '42501', 'not for AI clients', 'AI client: free lesson');
set local request.jwt.claims = '{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated","client_id":"x"}';
select throws_ok($$ select public.academy_admin_lesson_materials('mat-test', 'paid-b') $$, '42501', null, 'AI client: no admin read');
select throws_ok($$ select public.academy_admin_materials_summary('mat-test') $$, '42501', null, 'AI client: no summary');
select throws_ok($$ select public.academy_admin_save_lesson_materials('mat-test', 'bare-e', 0, '[]', true) $$,
  '42501', null, 'AI client: no save');

-- ===== Admin: read, save, versions =====
set local request.jwt.claims = '{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}';
select is(public.academy_admin_lesson_materials('mat-test', 'bare-e'),
  '{"blocks": [], "visible": false, "version": 0}'::jsonb, 'nothing saved: version 0, empty, hidden');
select is(public.academy_admin_lesson_materials('mat-test', 'shut-c') ->> 'visible', 'false', 'admin reads hidden materials');
select is(public.academy_admin_materials_summary('mat-test') -> 0,
  '{"lesson_key": "free-a", "count": 1, "visible": true}'::jsonb, 'summary row');
select is(jsonb_array_length(public.academy_admin_materials_summary('mat-test')), 5, 'summary: one row per saved lesson');
select is(public.academy_admin_materials_summary('nope'), '[]'::jsonb, 'summary: empty');

select throws_ok($$ select public.academy_admin_save_lesson_materials('mat-test', 'bare-e', 1, '[]', true) $$,
  'P0001', 'version_conflict', 'first save must say version 0');
select throws_ok($$ select public.academy_admin_save_lesson_materials('mat-test', 'bare-e', null, '[]', true) $$,
  'P0001', 'version_conflict', 'no version');
select is(public.academy_admin_save_lesson_materials('mat-test', 'bare-e', 0, pg_temp.sample('v1'), false), 1, 'first save: version 1');
select is(public.academy_lesson_materials('mat-test', 'bare-e'), null, 'saved but not shown: nothing');
select throws_ok($$ select public.academy_admin_save_lesson_materials('mat-test', 'bare-e', 0, '[]', true) $$,
  'P0001', 'version_conflict', 'saved meanwhile (the second of two first saves)');
select is(public.academy_admin_save_lesson_materials('mat-test', 'bare-e', 1, pg_temp.sample('v2'), true), 2, 'next save: version 2');
select throws_ok($$ select public.academy_admin_save_lesson_materials('mat-test', 'bare-e', 1, '[]', true) $$,
  'P0001', 'version_conflict', 'old version');
select is(public.academy_admin_lesson_materials('mat-test', 'bare-e') -> 'blocks' -> 0 ->> 'text', 'v2',
  'a refused save changes nothing');
select is(public.academy_admin_save_lesson_materials('mat-test', 'new-f', 1, '[]', true), 2,
  'a lesson only in the draft can be written');
select throws_ok($$ select public.academy_admin_save_lesson_materials('mat-test', 'no-such', 0, '[]', true) $$,
  'P0001', 'not_found', 'lesson not in the draft');
select throws_ok($$ select public.academy_admin_save_lesson_materials('mat-test', 'm-one', 0, '[]', true) $$,
  'P0001', 'not_found', 'a module is not a lesson');
select throws_ok($$ select public.academy_admin_save_lesson_materials('nope', 'free-a', 0, '[]', true) $$,
  'P0001', 'not_found', 'no such course');
select throws_ok($$ select public.academy_admin_save_lesson_materials('mat-test', 'free-a', 1, '[]', null) $$,
  'P0001', 'invalid_materials', 'visible is required');

-- ===== What may be saved =====
reset role;
create temp table shapes (name text, blocks jsonb, ok boolean) on commit drop;
create function pg_temp.note(p jsonb) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('id', 'n-1', 'kind', 'note', 'title', '', 'text', 'x') || p);
$$;
create function pg_temp.prompt(p jsonb) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('id', 'p-1', 'kind', 'prompt', 'title', '', 'text', 'x', 'file_name', '') || p);
$$;
create function pg_temp.link(p jsonb) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('id', 'l-1', 'kind', 'link', 'title', 't', 'url', 'https://example.test/a') || p);
$$;
create function pg_temp.many(p_n int, p_text text) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', 'n-' || i, 'kind', 'note', 'title', '', 'text', p_text)), '[]'::jsonb)
  from generate_series(1, p_n) i;
$$;
insert into shapes values
  ('empty list', '[]', true),
  ('a note', pg_temp.note('{}'), true),
  ('a prompt', pg_temp.prompt('{}'), true),
  ('a link', pg_temp.link('{}'), true),
  ('40 blocks', pg_temp.many(40, 'x'), true),
  ('41 blocks', pg_temp.many(41, 'x'), false),
  ('just under 200 KB', pg_temp.many(10, repeat('a', 20000)), true),
  ('over 200 KB', pg_temp.many(11, repeat('a', 20000)), false),
  ('over 200 KB in bytes', pg_temp.many(6, repeat('ب', 20000)), false),
  ('title 120', pg_temp.note(jsonb_build_object('title', repeat('ب', 120))), true),
  ('title 121', pg_temp.note(jsonb_build_object('title', repeat('a', 121))), false),
  ('text 20000', pg_temp.note(jsonb_build_object('text', repeat('ب', 20000))), true),
  ('text 20001', pg_temp.note(jsonb_build_object('text', repeat('a', 20001))), false),
  ('prompt text 20001', pg_temp.prompt(jsonb_build_object('text', repeat('a', 20001))), false),
  ('note: blank text', pg_temp.note(jsonb_build_object('text', E' \n\t\u200F\u00A0')), false),
  ('prompt: blank text', pg_temp.prompt('{"text": ""}'), false),
  ('file name', pg_temp.prompt('{"file_name": "CLAUDE.md"}'), true),
  ('file name 80', pg_temp.prompt(jsonb_build_object('file_name', repeat('a', 80))), true),
  ('file name 81', pg_temp.prompt(jsonb_build_object('file_name', repeat('a', 81))), false),
  ('file name: path', pg_temp.prompt('{"file_name": "../a.md"}'), false),
  ('file name: slash', pg_temp.prompt('{"file_name": "a/b.md"}'), false),
  ('file name: dot first', pg_temp.prompt('{"file_name": ".env"}'), false),
  ('file name: space', pg_temp.prompt('{"file_name": "a b.md"}'), false),
  ('file name: newline after', pg_temp.prompt('{"file_name": "a.md\n"}'), false),
  ('link: blank title', pg_temp.link('{"title": " "}'), false),
  ('link: http', pg_temp.link('{"url": "http://example.test"}'), false),
  ('link: javascript', pg_temp.link('{"url": "javascript:alert(1)"}'), false),
  ('link: nothing after https', pg_temp.link('{"url": "https://"}'), false),
  ('link: space', pg_temp.link('{"url": "https://example.test/a b"}'), false),
  ('link: trailing newline', pg_temp.link('{"url": "https://example.test/\n"}'), false),
  ('link: control char', pg_temp.link('{"url": "https://example.test/\u0007"}'), false),
  ('link: no-break space', pg_temp.link('{"url": "https://example.test/\u00a0"}'), false),
  ('link: url 2000', pg_temp.link(jsonb_build_object('url', 'https://' || repeat('a', 1992))), true),
  ('link: url 2001', pg_temp.link(jsonb_build_object('url', 'https://' || repeat('a', 1993))), false),
  ('unknown kind', pg_temp.note('{"kind": "video"}'), false),
  ('unknown key', pg_temp.note('{"extra": 1}'), false),
  ('note with url', pg_temp.note('{"url": "https://example.test"}'), false),
  ('note with file name', pg_temp.note('{"file_name": ""}'), false),
  ('prompt with url', pg_temp.prompt('{"url": ""}'), false),
  ('link with text', pg_temp.link('{"text": "x"}'), false),
  ('missing title', '[{"id": "n-1", "kind": "note", "text": "x"}]', false),
  ('missing file name', '[{"id": "p-1", "kind": "prompt", "title": "", "text": "x"}]', false),
  ('missing kind', '[{"id": "n-1", "title": "", "text": "x"}]', false),
  ('number for text', pg_temp.note('{"text": 1}'), false),
  ('null title', pg_temp.note('{"title": null}'), false),
  ('number for kind', pg_temp.note('{"kind": 1}'), false),
  ('id: capital', pg_temp.note('{"id": "A"}'), false),
  ('id: empty', pg_temp.note('{"id": ""}'), false),
  ('id 41', pg_temp.note(jsonb_build_object('id', repeat('a', 41))), false),
  ('ids twice', pg_temp.note('{}') || pg_temp.note('{}'), false),
  ('block is a string', '["x"]', false),
  ('block is null', '[null]', false),
  ('not a list', '{"a": 1}', false),
  ('a string', '"x"', false),
  ('json null', 'null', false),
  ('sql null', null, false);
select is(private.academy_materials_problem(blocks) is null, ok, 'shape: ' || name) from shapes;
grant select on shapes to authenticated;

-- Every wrong shape is refused by the save itself, with the one error the page knows.
create function pg_temp.accepted_or_other_error() returns text language plpgsql as $$
declare
  s record;
  bad text[] := '{}';
begin
  for s in select * from shapes where not ok loop
    begin
      perform public.academy_admin_save_lesson_materials('mat-test', 'free-a', 1, s.blocks, true);
      bad := bad || s.name;
    exception when others then
      if sqlstate <> 'P0001' or sqlerrm <> 'invalid_materials' then bad := bad || (s.name || ': ' || sqlerrm); end if;
    end;
  end loop;
  return nullif(array_to_string(bad, ', '), '');
end;
$$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}';
select is(pg_temp.accepted_or_other_error(), null, 'save refuses every wrong shape with invalid_materials');
select is(public.academy_admin_lesson_materials('mat-test', 'free-a') ->> 'version', '1', 'and nothing was saved');

reset role;
select * from finish();
rollback;
