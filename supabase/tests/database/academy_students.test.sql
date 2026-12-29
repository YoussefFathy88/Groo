-- Groo Academy: students list, refund numbers, deleting old receipts.
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(65);

-- 1 admin, 2..7 students. Everything here is made up.
create function pg_temp.uid(n int) returns uuid language sql as $$
  select ('b' || n || '000000-0000-0000-0000-000000000000')::uuid;
$$;
create function pg_temp.claims(n int, p_client text default null) returns void language sql as $$
  select set_config('request.jwt.claims', case when n is null then '{"role":"anon"}' else
    jsonb_strip_nulls(jsonb_build_object('sub', pg_temp.uid(n), 'role', 'authenticated',
      'client_id', p_client))::text end, true);
$$;
create function pg_temp.path(n int, p_file text) returns text language sql as $$
  select pg_temp.uid(n) || '/' || p_file;
$$;
create function pg_temp.upload(n int, p_file text, p_age interval default '0') returns void language sql as $$
  insert into storage.objects (bucket_id, name, created_at)
  values ('academy-receipts', pg_temp.path(n, p_file), now() - p_age);
$$;
-- A payment written directly, decided "p_ago" before now. Its file is uploaded first, as the site
-- does; a test that wants an older or no file calls pg_temp.bare.
create function pg_temp.bare(n int, p_file text, p_status text, p_ago interval, p_amount int default 1500,
  p_course text default 'stu-test', p_refunded interval default null) returns uuid language sql as $$
  insert into public.academy_payments (user_id, course_key, list_price_egp, amount_egp, reference,
    receipt_path, status, created_at, decided_at, refunded_at, reason)
  values (pg_temp.uid(n), p_course, 1500, p_amount, 'REF-' || n || '-' || p_file, pg_temp.path(n, p_file),
    p_status, now() - p_ago - interval '1 minute', case when p_status <> 'pending' then now() - p_ago end,
    case when p_status = 'refunded' then now() - coalesce(p_refunded, p_ago) end,
    case when p_status = 'rejected' then 'no' end)
  returning id;
$$;
create function pg_temp.paid(n int, p_file text, p_status text, p_ago interval, p_amount int default 1500,
  p_course text default 'stu-test', p_refunded interval default null) returns uuid language plpgsql as $$
begin
  insert into storage.objects (bucket_id, name) values ('academy-receipts', pg_temp.path(n, p_file));
  return pg_temp.bare(n, p_file, p_status, p_ago, p_amount, p_course, p_refunded);
end;
$$;
-- The admin's view of one student; rule of the newest approved payment.
create function pg_temp.student(n int) returns jsonb language sql as $$
  select public.academy_admin_student('stu-test', pg_temp.uid(n));
$$;
create function pg_temp.rule(n int) returns jsonb language sql as $$
  select p -> 'rule' from jsonb_array_elements(pg_temp.student(n) -> 'payments') p
  where p ->> 'status' = 'approved' order by p ->> 'decided_at' desc limit 1;
$$;
create function pg_temp.row(n int) returns jsonb language sql as $$
  select s from jsonb_array_elements(public.academy_admin_students('stu-test') -> 'students') s
  where s ->> 'user_id' = pg_temp.uid(n)::text;
$$;
create function pg_temp.opens(n int, p_lesson text, p_ago interval) returns void language sql as $$
  insert into public.academy_lesson_opens (user_id, course_key, lesson_key, first_opened_at, last_opened_at)
  values (pg_temp.uid(n), 'stu-test', p_lesson, now() - p_ago, now() - p_ago);
$$;

insert into auth.users (id, email, raw_user_meta_data)
select pg_temp.uid(n), 'stu-' || n || '@test.dev',
  jsonb_build_object('full_name', (array['Admin','Mona Test','Sara Test','Omar 100%','Hand Test','Pending Test','No Course'])[n])
from generate_series(1, 7) n;
update public.profiles set display_name =
  (array['Admin','Mona Test','Sara Test','Omar 100%','Hand Test','Pending Test','No Course'])[right(left(id::text, 2), 1)::int]
where id::text like 'b_000000-%';
insert into private.admins (user_id) values (pg_temp.uid(1));

-- 100 published minutes: a 25, b 24, c 1, d 50. "zero" has no minutes.
with doc as (select $doc$ {"title": {"ar": "a", "en": "a"}, "modules": [
  {"id": "m-one", "title": {"ar": "a", "en": "a"}, "hidden": false, "lessons": [
    {"id": "a", "title": {"ar": "ا", "en": "A"}, "minutes": 25, "hidden": false},
    {"id": "b", "title": {"ar": "ب", "en": "B"}, "minutes": 24, "hidden": false}]},
  {"id": "m-two", "title": {"ar": "a", "en": "a"}, "hidden": false, "lessons": [
    {"id": "c", "title": {"ar": "ج", "en": "C"}, "minutes": 1, "hidden": false},
    {"id": "d", "title": {"ar": "د", "en": "D"}, "minutes": 50, "hidden": false},
    {"id": "zero", "title": {"ar": "ص", "en": "Zero"}, "hidden": false}]}
]} $doc$::jsonb as d)
insert into public.academy_courses (course_key, draft, published, published_version, published_at)
select k, d, d, 1, now() from doc, unnest(array['stu-test', 'stu-other']) k;

-- 2: paid 1 day ago. 3: refunded then paid again. 4: paid, closed by hand. 5: opened by hand.
-- 6: a waiting payment only. 7: nothing.
insert into public.academy_enrollments (user_id, course_key, opened_at, revoked_at) values
  (pg_temp.uid(2), 'stu-test', now() - interval '1 day', null),
  (pg_temp.uid(3), 'stu-test', now() - interval '200 days', null),
  (pg_temp.uid(4), 'stu-test', now() - interval '5 days', now() - interval '1 hour'),
  (pg_temp.uid(5), 'stu-test', now() - interval '2 days', null);
select pg_temp.paid(2, 'two.jpg', 'approved', '1 day', 1200);
select pg_temp.paid(3, 'old.jpg', 'refunded', '200 days', 1500, 'stu-test', '199 days');
select pg_temp.paid(3, 'new.jpg', 'approved', '2 hours', 900);
select pg_temp.paid(4, 'four.jpg', 'approved', '5 days');
select pg_temp.paid(6, 'six.jpg', 'pending', '100 days');

-- 2: opens a (before approval: not counted), b, c, a hidden one.
select pg_temp.opens(2, 'a', '2 days'), pg_temp.opens(2, 'b', '1 hour'), pg_temp.opens(2, 'c', '1 hour'),
  pg_temp.opens(2, 'gone', '1 hour'), pg_temp.opens(2, 'zero', '1 hour');
-- 3: opened d for the refunded payment only; a for the new one.
select pg_temp.opens(3, 'd', '199 days 12 hours'), pg_temp.opens(3, 'a', '1 hour');
insert into public.academy_lesson_progress (user_id, course_key, lesson_key, completed_at)
values (pg_temp.uid(2), 'stu-test', 'b', now()), (pg_temp.uid(2), 'stu-test', 'c', null);

-- ===== Grants and refusals =====
create temp table funcs (f text, call text) on commit drop;
insert into funcs values
  ('public.academy_admin_students(text, text)', $$ select public.academy_admin_students('stu-test') $$),
  ('public.academy_admin_student(text, uuid)', $$ select public.academy_admin_student('stu-test', pg_temp.uid(2)) $$),
  ('public.academy_admin_old_receipts()', $$ select public.academy_admin_old_receipts() $$),
  ('public.academy_admin_receipts_left(text[])', $$ select public.academy_admin_receipts_left(array['a']) $$);
grant select on funcs to authenticated, anon;
select is(has_function_privilege(r, f, 'execute'), r = 'authenticated', r || ' execute: ' || f)
from funcs, unnest(array['anon', 'authenticated', 'service_role']) r;

set local role authenticated;
select pg_temp.claims(2);
select throws_ok(call, '42501', 'admins only', 'student refused: ' || f) from funcs;
select pg_temp.claims(1, 'ai-app');
select throws_ok(call, '42501', 'admins only', 'AI client refused: ' || f) from funcs;

-- ===== The list =====
select pg_temp.claims(1);
select is((select array_agg(s ->> 'name' order by n) from jsonb_array_elements(
    public.academy_admin_students('stu-test') -> 'students') with ordinality t(s, n)),
  array['Sara Test', 'Mona Test', 'Hand Test', 'Omar 100%']::text[], 'who has or had it, newest first');
select is(public.academy_admin_students('stu-test') ->> 'total', '4', 'total');
select is(pg_temp.row(2) - 'user_id' - 'since' - 'last_activity',
  '{"has_payments": true, "name": "Mona Test", "email": "stu-2@test.dev", "open": true, "closed_at": null, "paid_egp": 1200, "refunded_egp": null, "lessons_done": 1}'::jsonb,
  'a paid student''s row');
select is(pg_temp.row(5) ->> 'paid_egp', null, 'opened by hand: nothing paid');
select is(pg_temp.row(5) ->> 'has_payments', 'false', 'and no history');
select is(pg_temp.row(4) ->> 'open', 'false', 'closed by hand');
select is(pg_temp.row(3) ->> 'refunded_egp', '1500', 'the earlier refund is known');
select ok((pg_temp.row(2) ->> 'last_activity')::timestamptz = now(), 'last activity: newest of progress and opens');
select is(public.academy_admin_students('stu-test', ' MONA ') ->> 'total', '1', 'search by name, any case');
select is(public.academy_admin_students('stu-test', 'stu-4@') ->> 'total', '1', 'search by email');
select is(public.academy_admin_students('stu-test', '%') ->> 'total', '1', 'signs are only text');

-- ===== The refund rule =====
select is(pg_temp.rule(2) ->> 'opened_minutes', '25', 'b + c + zero; a was opened before the approval');
select is((select array_agg(l ->> 'number') from jsonb_array_elements(pg_temp.rule(2) -> 'opened') l),
  array['1.2', '2.1', '2.3'], 'the opened lessons, in course order');
select is(pg_temp.rule(2) ->> 'unpublished_opened', '1', 'a hidden lesson is not counted, and said');
select is(pg_temp.rule(2) ->> 'inside', 'false', 'exactly 25% is outside');
select is(pg_temp.rule(2) ->> 'within_days', 'true', 'but within the days');
select is(pg_temp.rule(3) ->> 'opened_minutes', '25', 'paid again: only opens since the new approval');
select is(jsonb_array_length(pg_temp.student(3) -> 'payments'), 2, 'both payments listed');
select ok(not exists (select 1 from jsonb_array_elements(pg_temp.student(3) -> 'payments') p
  where p ->> 'status' = 'refunded' and p ? 'rule'), 'no rule for a refunded payment');
select is(pg_temp.rule(4) ->> 'inside', 'false', '5 days: outside');
select is(pg_temp.rule(4) ->> 'stays_open', 'false', 'no later payment');
select is(pg_temp.student(5) -> 'payments', '[]'::jsonb, 'by hand: no payment to refund');
select is(pg_temp.student(7), null, 'neither enrolled nor paying');

reset role;
delete from public.academy_lesson_opens where user_id = pg_temp.uid(2) and lesson_key in ('a', 'c');
update public.academy_payments set decided_at = now() - interval '72 hours'
where receipt_path = pg_temp.path(2, 'two.jpg');
set local role authenticated;
select pg_temp.claims(1);
select is(pg_temp.rule(2) ->> 'inside', 'true', 'exactly 72 hours and 24%: inside');
reset role;
update public.academy_payments set decided_at = now() - interval '72 hours 1 second'
where receipt_path = pg_temp.path(2, 'two.jpg');
set local role authenticated;
select pg_temp.claims(1);
select is(pg_temp.rule(2) ->> 'inside', 'false', 'a second later: outside');

-- ===== Refund, then pay again =====
select is(public.academy_admin_refund_payment(
  (pg_temp.student(3) -> 'payments' -> 0 ->> 'id')::uuid), 'refunded', 'refund');
select is(pg_temp.student(3) ->> 'open', 'false', 'the course is closed');
reset role;
select is((select count(*)::int from public.academy_lesson_opens where user_id = pg_temp.uid(3)), 2,
  'the opens stay');

-- ===== Old receipts =====
-- 2: decided 72 h ago (keep). 3 old.jpg: refunded 199 days ago (go). 3 new.jpg: refunded now (keep).
-- 4: 5 days (keep). 6: pending, 100 days old (never). Plus files nobody sent.
update storage.objects set created_at = now() - interval '100 days' where name like 'b_000000-%';
update storage.objects set created_at = now() - interval '200 days' where name = pg_temp.path(3, 'old.jpg');
select pg_temp.upload(7, 'unsent.jpg', '25 hours');
select pg_temp.upload(7, 'fresh.jpg', '23 hours 30 minutes');
select pg_temp.paid(4, 'ninety.jpg', 'rejected', '89 days');
update storage.objects set created_at = now() - interval '100 days' where name = pg_temp.path(4, 'ninety.jpg');

set local role authenticated;
select pg_temp.claims(1);
select is(public.academy_admin_old_receipts(), jsonb_build_object(
  'decided', jsonb_build_array(pg_temp.path(3, 'old.jpg')),
  'unsent', jsonb_build_array(pg_temp.path(7, 'unsent.jpg')),
  'decided_total', 1, 'unsent_total', 1), 'only the old decided and the old unsent');

-- What the Storage API does for a remove: it deletes as the caller, under these policies.
set local storage.allow_delete_query = 'true';
create function pg_temp.remove_all() returns int language sql as $$
  with gone as (delete from storage.objects where bucket_id = 'academy-receipts'
    and name like 'b_000000-%' returning 1)
  select count(*)::int from gone;
$$;
select pg_temp.claims(2);
select is(pg_temp.remove_all(), 0, 'a student deletes nothing, not even their own');
select is((select count(*)::int from storage.objects where bucket_id = 'academy-receipts'
  and name like 'b_000000-%'), 0, 'and lists nothing');
select pg_temp.claims(7);
select is(pg_temp.remove_all(), 0, 'an ordinary account deletes nothing');
select pg_temp.claims(1, 'ai-app');
select is(pg_temp.remove_all(), 0, 'an AI client with the admin''s sign-in deletes nothing');
set local role anon;
select pg_temp.claims(null);
select is(pg_temp.remove_all(), 0, 'a visitor deletes nothing');
set local role authenticated;
select pg_temp.claims(1);
select is(pg_temp.remove_all(), 2, 'the admin deletes exactly the two old files');
select is((public.academy_admin_old_receipts() ->> 'decided_total')::int, 0, 'nothing left');
select is((select p ->> 'receipt_deleted' from jsonb_array_elements(public.academy_admin_payments()) p
  where p ->> 'receipt_path' = pg_temp.path(3, 'old.jpg')), 'true', 'the row stays and says it is gone');
select is((select p ->> 'receipt_deleted' from jsonb_array_elements(public.academy_admin_payments()) p
  where p ->> 'receipt_path' = pg_temp.path(6, 'six.jpg')), 'false', 'the waiting one is there');

-- ===== The files of one round, and uploads a payment may still use =====
select is(public.academy_admin_receipts_left(array[pg_temp.path(3, 'old.jpg'), pg_temp.path(6, 'six.jpg'), 'no/such.jpg']),
  jsonb_build_array(pg_temp.path(6, 'six.jpg')), 'only what still exists');

reset role;
select throws_ok($$ select pg_temp.bare(7, 'fresh.jpg', 'pending', '0') $$, 'P0001', 'invalid_receipt',
  'an upload older than 23 hours is refused');
select throws_ok($$ select pg_temp.bare(7, 'unsent.jpg', 'pending', '0') $$, 'P0001', 'invalid_receipt',
  'a file the cleanup removed is refused');
select pg_temp.upload(7, 'now.jpg');
select lives_ok($$ select pg_temp.bare(7, 'now.jpg', 'pending', '0') $$, 'a new one is accepted');

-- ===== Rejected payments and a course opened by hand: there is still a history =====
select pg_temp.paid(5, 'no.jpg', 'rejected', '3 days');
set local role authenticated;
select pg_temp.claims(1);
select is(pg_temp.row(5) ->> 'has_payments', 'true', 'rejected only, opened by hand: history');
select is(jsonb_array_length(pg_temp.student(5) -> 'payments'), 1, 'and it is shown');
select is(public.academy_admin_refund_payment(
  (pg_temp.student(3) -> 'payments' -> 0 ->> 'id')::uuid), 'already_refunded', 'a second refund says so');

select * from finish();
rollback;
