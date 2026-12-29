-- Groo Academy payments: settings, coupons, payments, receipts and who may do what.
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(257);

-- 1 admin, 2 student A, 3 student B, 4 revoked student, 5 student C. Everything here is made up.
create function pg_temp.uid(n int) returns uuid language sql as $$
  select ('a' || n || '000000-0000-0000-0000-000000000000')::uuid;
$$;
-- Sets who the next statements are; pair with "set local role".
create function pg_temp.claims(n int, p_client text default null) returns void language sql as $$
  select set_config('request.jwt.claims', case when n is null then '{"role":"anon"}' else
    jsonb_strip_nulls(jsonb_build_object('sub', pg_temp.uid(n), 'role', 'authenticated',
      'client_id', p_client))::text end, true);
$$;
-- A receipt path in student n's folder.
create function pg_temp.path(n int, p_file text) returns text language sql as $$
  select pg_temp.uid(n) || '/' || p_file;
$$;
create function pg_temp.pay(n int, p_file text, p_coupon text default null, p_amount int default 1500,
  p_reference text default null) returns jsonb language sql as $$
  select public.academy_submit_payment('pay-test', p_coupon, p_amount,
    coalesce(p_reference, 'REF-' || n || '-' || p_file), pg_temp.path(n, p_file));
$$;
-- A payment's id by receipt file (security definer: students cannot read the table).
create function pg_temp.pid(n int, p_file text) returns uuid language sql security definer as $$
  select id from public.academy_payments where receipt_path = pg_temp.path(n, p_file);
$$;

insert into auth.users (id, email)
select pg_temp.uid(n), 'pay-' || n || '@test.dev' from generate_series(1, 5) n;
insert into private.admins (user_id) values (pg_temp.uid(1));
insert into public.academy_enrollments (user_id, course_key, revoked_at)
values (pg_temp.uid(4), 'pay-test', now());

with doc as (select $doc$ {"title": {"ar": "a", "en": "a"}, "modules": [
  {"id": "m-one", "title": {"ar": "a", "en": "a"}, "hidden": false, "lessons": [
    {"id": "l-one", "title": {"ar": "a", "en": "a"}, "minutes": 1, "hidden": false, "goal": "", "shows": "", "quiz": ""}]}
]} $doc$::jsonb as d)
insert into public.academy_courses (course_key, draft, published, published_version, published_at)
select 'pay-test', d, private.academy_public_copy(d), 1, now() from doc
union all
select 'pay-draft', d, null, null, null from doc;

insert into storage.objects (bucket_id, name)
select 'academy-receipts', pg_temp.path(n, f)
from generate_series(2, 5) n,
  unnest(array['one.jpg', 'two.png', 'three.webp', 'four.jpeg', 'five.jpg', 'six.jpg']) f;

-- ===== Shape and grants =====
select results_eq('select price_egp, instapay_address, instapay_name, checkout_open from public.academy_settings',
  $$ values (1500, null::text, null::text, false) $$, 'settings start closed at 1500');
select throws_ok('update public.academy_settings set checkout_open = true', '23514', null,
  'checkout cannot open without InstaPay details, even in SQL');
select ok((select relrowsecurity from pg_class where oid = t::regclass), 'RLS on: ' || t)
from (values ('public.academy_coupons'), ('public.academy_payments')) x(t);
select is((select count(*)::int from pg_policies where tablename in ('academy_coupons', 'academy_payments')), 0,
  'no policies on the tables');
select table_privs_are('public', t, r, '{}'::text[], r || ': nothing on ' || t)
from (values ('academy_coupons'), ('academy_payments')) x(t),
  (values ('anon'), ('authenticated'), ('service_role')) y(r);
select ok(not has_any_column_privilege(r, t, 'select, insert, update'), r || ': no column grants on ' || t)
from (values ('public.academy_coupons'), ('public.academy_payments')) x(t),
  (values ('anon'), ('authenticated'), ('service_role')) y(r);

create temp table funcs (f text) on commit drop;
insert into funcs values
  ('public.academy_quote(text, text)'),
  ('public.academy_submit_payment(text, text, integer, text, text)'),
  ('public.academy_my_payment(text)'),
  ('public.academy_admin_payments(text)'),
  ('public.academy_admin_approve_payment(uuid)'),
  ('public.academy_admin_reject_payment(uuid, text)'),
  ('public.academy_admin_refund_payment(uuid)'),
  ('public.academy_admin_coupons()'),
  ('public.academy_admin_save_coupon(text, integer, integer, date, boolean, jsonb)'),
  ('public.academy_admin_payment_settings()'),
  ('public.academy_admin_set_payment_settings(integer, text, text, boolean, jsonb)');
select is(has_function_privilege(r, f, 'execute'), r = 'authenticated', r || ' execute: ' || f)
from funcs, (values ('anon'), ('authenticated'), ('service_role')) y(r);
select ok((select prosecdef and proconfig = array['search_path=""'] from pg_proc where oid = f::regprocedure),
  'security definer, empty search_path: ' || f) from funcs;
select is((select count(*)::int from funcs, pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.oid = funcs.f::regprocedure and a.grantee = 0), 0, 'nothing is open to PUBLIC');
select ok(not has_function_privilege(r, f, 'execute'), r || ' cannot call ' || f)
from (values ('private.academy_payment_lock(uuid, text)'), ('private.academy_coupon_problem(text)'),
    ('private.academy_reference_key(text)'), ('private.academy_payment_for_student(public.academy_payments)')) x(f),
  (values ('anon'), ('authenticated'), ('service_role')) y(r);

select results_eq($$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'academy-receipts' $$,
  $$ values (false, 5242880::bigint, array['image/jpeg', 'image/png', 'image/webp']) $$, 'private bucket, 5 MB, images only');
select policies_are('storage', 'objects', array['academy receipts: students add to their own folder',
  'academy receipts: only admins read', 'academy receipts: admins delete old ones']);

select is(has_function_privilege(r, 'private.academy_may_upload_receipt()', 'execute'), r = 'authenticated',
  r || ' execute: the upload helper')
from (values ('anon'), ('authenticated'), ('service_role')) y(r);

-- ===== Checkout closed =====
set local role anon;
select pg_temp.claims(null);
select is(public.academy_public_settings(), '{"whatsapp_number": null, "price_egp": 1500, "checkout_open": false}'::jsonb,
  'visitors see the price and that checkout is closed');
select throws_ok($$ select public.academy_quote('pay-test') $$, '42501', null, 'anon: no quote');
select throws_ok($$ select pg_temp.pay(2, 'one.jpg') $$, '42501', null, 'anon: no submit');
select throws_ok($$ select public.academy_my_payment('pay-test') $$, '42501', null, 'anon: no payment');
select throws_ok($$ select public.academy_admin_payments() $$, '42501', null, 'anon: no admin list');
set local role authenticated;
select pg_temp.claims(2);
select throws_ok($$ select public.academy_quote('pay-test') $$, 'P0001', 'checkout_closed', 'closed: no quote');
select throws_ok($$ select pg_temp.pay(2, 'one.jpg') $$, 'P0001', 'checkout_closed', 'closed: no submit');
select is(public.academy_my_payment('pay-test'), null, 'no payment yet');
select throws_ok(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'academy-receipts',
  pg_temp.path(2, 'closed.jpg')), '42501', null, 'closed: no upload');

-- ===== Only admins run the admin functions =====
create temp table admin_calls (c text) on commit drop;
insert into admin_calls values
  ($$ select public.academy_admin_payments() $$),
  ($$ select public.academy_admin_approve_payment(gen_random_uuid()) $$),
  ($$ select public.academy_admin_reject_payment(gen_random_uuid(), 'no') $$),
  ($$ select public.academy_admin_refund_payment(gen_random_uuid()) $$),
  ($$ select public.academy_admin_coupons() $$),
  ($$ select public.academy_admin_save_coupon('HACK', 1, null, null, true, null) $$),
  ($$ select public.academy_admin_payment_settings() $$),
  ($$ select public.academy_admin_set_payment_settings(1, 'x', 'x', true, null) $$);
grant select on admin_calls to authenticated;
select pg_temp.claims(2);
select throws_ok(c, '42501', 'admins only', 'student: ' || c) from admin_calls;
select pg_temp.claims(4);
select throws_ok(c, '42501', 'admins only', 'revoked student: ' || c) from admin_calls;
select pg_temp.claims(1, 'test-client');
select throws_ok(c, '42501', 'admins only', 'AI client of the admin: ' || c) from admin_calls;

-- ===== Admin: settings and coupons =====
select pg_temp.claims(1);
select throws_ok($$ select public.academy_admin_set_payment_settings(1500, '  ', 'Test Name', true, null) $$, 'P0001', 'not_ready',
  'cannot open without an address');
select throws_ok($$ select public.academy_admin_set_payment_settings(1500, 'test@instapay', null, true, null) $$, 'P0001', 'not_ready',
  'cannot open without a name');
select throws_ok($$ select public.academy_admin_set_payment_settings(0, null, null, false, null) $$, 'P0001', 'invalid_value', 'price 0');
select throws_ok($$ select public.academy_admin_set_payment_settings(null, null, null, false, null) $$, 'P0001', 'invalid_value', 'no price');
select throws_ok($$ select public.academy_admin_set_payment_settings(1500, null, null, null, null) $$, 'P0001', 'invalid_value', 'null switch');
select throws_ok($$ select public.academy_admin_set_payment_settings(1500, repeat('a', 101), 'n', true, null) $$, 'P0001', 'invalid_value',
  'address too long');
select is(public.academy_admin_set_payment_settings(1500, ' test@instapay ', 'Test Name', true,
  public.academy_admin_payment_settings()), 'saved', 'open checkout');
select is(public.academy_admin_payment_settings(),
  '{"price_egp": 1500, "instapay_address": "test@instapay", "instapay_name": "Test Name", "checkout_open": true}'::jsonb,
  'settings saved, trimmed');

select is(public.academy_admin_save_coupon(' early ', 1000, null, null, true, null), 'saved', 'a new coupon');
select is(public.academy_admin_save_coupon('LAST', 900, 1, (now() at time zone 'Africa/Cairo')::date, true, null), 'saved', 'ends today');
select is(public.academy_admin_save_coupon('OLD', 900, null, (now() at time zone 'Africa/Cairo')::date - 1, true, null), 'saved', 'ended');
select is(public.academy_admin_save_coupon('OFF', 900, null, null, false, null), 'saved', 'stopped');
select is(public.academy_admin_save_coupon('HIGH', 2000, null, null, true, null), 'saved', 'above the price');
select throws_ok(format('select public.academy_admin_save_coupon(%s, null)', args), 'P0001', 'invalid_value', 'bad coupon: ' || args)
from (values ($$ 'AB', 900, null, null, true $$), ($$ 'BAD CODE', 900, null, null, true $$), ($$ null, 900, null, null, true $$),
  ($$ 'ZERO', 0, null, null, true $$), ($$ 'NOPRICE', null, null, null, true $$), ($$ 'USES', 900, 0, null, true $$),
  ($$ 'FOREVER', 900, null, 'infinity', true $$), ($$ 'NOFLAG', 900, null, null, null $$)) x(args);

-- Saving over something else: nothing is written.
create temp table loaded on commit drop as select public.academy_admin_payment_settings() as settings;
select is(public.academy_admin_set_payment_settings(1600, 'new@instapay', 'Test Name', true, (select settings from loaded)),
  'saved', 'settings: saved over what was loaded');
select is(public.academy_admin_set_payment_settings(1700, 'test@instapay', 'Test Name', true, (select settings from loaded)),
  'changed', 'settings: stale values are refused');
select is(public.academy_admin_set_payment_settings(1700, 'test@instapay', 'Test Name', false, null),
  'changed', 'settings: nothing loaded is refused');
select is(public.academy_admin_set_payment_settings(1700, 'test@instapay', 'Test Name', true,
  public.academy_admin_payment_settings() - 'checkout_open'), 'changed', 'settings: a missing field is refused');
select is(public.academy_admin_payment_settings()->>'instapay_address', 'new@instapay', 'the old address did not come back');
select is(public.academy_admin_set_payment_settings(1600, ' new@instapay ', 'Test Name', true, (select settings from loaded)),
  'saved', 'settings: a repeated request that is already there');
select is(public.academy_admin_set_payment_settings(1500, 'test@instapay', 'Test Name', true,
  public.academy_admin_payment_settings()), 'saved', 'settings: back');

select is(public.academy_admin_save_coupon('CAS', 800, null, null, true, null), 'saved', 'coupon: created');
select is(public.academy_admin_save_coupon(' cas ', 1, null, null, true, null), 'exists', 'coupon: the code exists');
select is(public.academy_admin_save_coupon('CAS', 700, 5, '2030-01-31', true,
  '{"price_egp": 800, "max_uses": null, "ends_on": null, "active": true}'), 'saved', 'coupon: saved over what was loaded (nulls)');
select is(public.academy_admin_save_coupon('CAS', 600, 5, '2030-01-31', true,
  '{"price_egp": 800, "max_uses": null, "ends_on": null, "active": true}'), 'changed', 'coupon: stale values are refused');
select is(public.academy_admin_save_coupon('CAS', 700, null, null, false,
  '{"price_egp": 700, "max_uses": 5, "ends_on": "2030-01-31", "active": true}'), 'saved', 'coupon: back to nulls, with a date loaded');
select is(public.academy_admin_save_coupon('CAS', 700, null, null, true, '{"price_egp": 700}'), 'changed',
  'coupon: missing fields are refused');
select is(public.academy_admin_save_coupon('GONE', 700, null, null, true,
  '{"price_egp": 700, "max_uses": null, "ends_on": null, "active": true}'), 'changed', 'coupon: loaded but not there');
select results_eq($$ select c->>'price_egp', c->>'active' from jsonb_array_elements(public.academy_admin_coupons()) c
  where c->>'code' = 'CAS' $$, $$ values ('700', 'false') $$, 'coupon: only the accepted writes are there');
select is((select count(*)::int from jsonb_array_elements(public.academy_admin_coupons()) c where c->>'code' = 'GONE'), 0,
  'coupon: a change never creates one');

-- ===== Quote =====
set local role anon;
select pg_temp.claims(null);
select is(public.academy_public_settings(), '{"whatsapp_number": null, "price_egp": 1500, "checkout_open": true}'::jsonb,
  'visitors see that checkout is open, no InstaPay details');
set local role authenticated;
select pg_temp.claims(2);
select is(public.academy_quote('pay-test'),
  '{"list_price_egp": 1500, "amount_egp": 1500, "coupon": null, "instapay_address": "test@instapay", "instapay_name": "Test Name"}'::jsonb,
  'quote');
select is(public.academy_quote('pay-test', ' early ') -> 'amount_egp', '1000'::jsonb, 'coupon price');
select is(public.academy_quote('pay-test', 'HIGH') -> 'amount_egp', '1500'::jsonb, 'a coupon never raises the price');
select is(public.academy_quote('pay-test', '') -> 'amount_egp', '1500'::jsonb, 'empty coupon is no coupon');
select throws_ok($$ select public.academy_quote('pay-draft') $$, 'P0001', 'not_found', 'unpublished course');
select throws_ok($$ select public.academy_quote(null) $$, 'P0001', 'not_found', 'no course');
create function pg_temp.coupon_detail(p_sql text) returns text language plpgsql as $$
declare v text;
begin
  execute p_sql;
  return 'no error';
exception when sqlstate 'P0001' then
  get stacked diagnostics v = pg_exception_detail;
  return sqlerrm || ':' || v;
end;
$$;
select is(pg_temp.coupon_detail(format('select public.academy_quote(%L, %L)', 'pay-test', code)), 'invalid_coupon:' || why,
  'quote refuses ' || code)
from (values ('NOPE', 'unknown'), ('OFF', 'inactive'), ('OLD', 'expired')) x(code, why);
select is(pg_temp.coupon_detail(format('select pg_temp.pay(2, %L, %L, 900)', 'one.jpg', code)), 'invalid_coupon:' || why,
  'submit refuses ' || code)
from (values ('NOPE', 'unknown'), ('OFF', 'inactive'), ('OLD', 'expired')) x(code, why);
select pg_temp.claims(2, 'test-client');
select throws_ok($$ select public.academy_quote('pay-test') $$, '42501', null, 'AI client: no quote');
select throws_ok($$ select pg_temp.pay(2, 'one.jpg') $$, '42501', null, 'AI client: no submit');
select throws_ok($$ select public.academy_my_payment('pay-test') $$, '42501', null, 'AI client: no payment');

-- ===== Submit refusals =====
select pg_temp.claims(2);
select throws_ok(format('select public.academy_submit_payment(%L, null, 1500, %L, %L)', 'pay-test', r, pg_temp.path(2, 'one.jpg')),
  'P0001', 'invalid_reference', 'bad reference: ' || coalesce(r, 'null'))
from (values (null), ('123'), ('  12  '), ('----'), (repeat('1', 65))) x(r);
select throws_ok(format('select public.academy_submit_payment(%L, null, 1500, %L, %L)', 'pay-test', 'REF-1234', p),
  'P0001', 'invalid_receipt', 'bad receipt: ' || coalesce(p, 'null'))
from (values (null), (pg_temp.path(3, 'one.jpg')), (pg_temp.path(2, 'missing.jpg')), (pg_temp.path(2, 'a/b.jpg')),
  (pg_temp.path(2, '../' || pg_temp.path(3, 'one.jpg'))), (pg_temp.path(2, 'one.pdf')), ('one.jpg')) x(p);
select throws_ok($$ select public.academy_submit_payment('pay-draft', null, 1500, 'REF-1234', pg_temp.path(2, 'one.jpg')) $$,
  'P0001', 'not_found', 'submit: unpublished course');
select is(pg_temp.coupon_detail($$ select pg_temp.pay(2, 'one.jpg', null, 1) $$), 'price_changed:1500', 'a lower amount is refused');
select is(pg_temp.coupon_detail($$ select pg_temp.pay(2, 'one.jpg', 'EARLY', 1500) $$), 'price_changed:1000', 'amount without the coupon');
select throws_ok($$ select pg_temp.pay(2, 'one.jpg', null, null) $$, 'P0001', 'price_changed', 'no amount');

-- ===== The last use of a coupon =====
select is(pg_temp.pay(2, 'one.jpg', 'last', 900, '  1234 5678 ') - 'id' - 'created_at',
  '{"status": "pending", "list_price_egp": 1500, "amount_egp": 900, "coupon": "LAST", "reference": "1234 5678",
    "reason": null, "decided_at": null, "refunded_at": null}'::jsonb, 'A submits with the last use');
select throws_ok($$ select pg_temp.pay(2, 'two.png') $$, 'P0001', 'already_pending', 'one pending at a time');
select pg_temp.claims(3);
select is(pg_temp.coupon_detail($$ select pg_temp.pay(3, 'one.jpg', 'LAST', 900) $$), 'invalid_coupon:used_up', 'B cannot use it');
select is(pg_temp.coupon_detail($$ select public.academy_quote('pay-test', 'LAST') $$), 'invalid_coupon:used_up', 'nor be quoted it');
-- B types A's reference in Arabic digits: accepted, but flagged.
select is(pg_temp.pay(3, 'one.jpg', null, 1500, '١٢٣٤-٥٦٧٨') ->> 'status', 'pending', 'a used reference is accepted');
select is(public.academy_my_payment('pay-test') ->> 'reference', '١٢٣٤-٥٦٧٨', 'B sees only B''s payment');
select pg_temp.claims(5);
select is(public.academy_my_payment('pay-test'), null, 'another student sees nothing');

select pg_temp.claims(1);
select is((select count(*)::int from jsonb_array_elements(public.academy_admin_payments('pending')) e
  where e -> 'duplicate_reference' = 'true'), 2, 'both copies of one reference are flagged');
select is((select e ->> 'email' from jsonb_array_elements(public.academy_admin_payments()) e
  where e ->> 'id' = pg_temp.pid(2, 'one.jpg')::text), 'pay-2@test.dev', 'the list has the email');
select is(public.academy_admin_payments('approved'), '[]'::jsonb, 'filtered by status');
select is((select c -> 'uses' from jsonb_array_elements(public.academy_admin_coupons()) c where c ->> 'code' = 'LAST'),
  '1'::jsonb, 'a pending payment uses the coupon');

-- ===== Reject =====
select throws_ok(format('select public.academy_admin_reject_payment(%L, %L)', pg_temp.pid(2, 'one.jpg'), r),
  'P0001', 'invalid_reason', 'bad reason: ' || coalesce(r, 'null'))
from (values (null), ('   '), (repeat('x', 501))) x(r);
select is(public.academy_admin_reject_payment(pg_temp.pid(2, 'one.jpg'), ' wrong amount '), 'rejected', 'reject');
select is(public.academy_admin_reject_payment(pg_temp.pid(2, 'one.jpg'), 'other'), 'rejected', 'twice does nothing');
select throws_ok($$ select public.academy_admin_approve_payment(pg_temp.pid(2, 'one.jpg')) $$, 'P0001', 'not_pending',
  'approve after reject is refused');
select throws_ok($$ select public.academy_admin_refund_payment(pg_temp.pid(2, 'one.jpg')) $$, 'P0001', 'not_approved',
  'a rejected payment cannot be refunded');
select throws_ok($$ select public.academy_admin_refund_payment(pg_temp.pid(3, 'one.jpg')) $$, 'P0001', 'not_approved',
  'a pending payment cannot be refunded');
select throws_ok(format('select public.%s', f), 'P0001', 'not_found', 'unknown payment: ' || f)
from (values ('academy_admin_approve_payment(gen_random_uuid())'), ('academy_admin_reject_payment(gen_random_uuid(), ''x'')'),
  ('academy_admin_refund_payment(null)')) x(f);
select pg_temp.claims(2);
select is(public.academy_my_payment('pay-test') ->> 'reason', 'wrong amount', 'A reads the reason');
select throws_ok($$ select pg_temp.pay(2, 'one.jpg') $$, 'P0001', 'invalid_receipt', 'a receipt is used once');
-- Rejection freed the coupon; A sends again.
select is(pg_temp.pay(2, 'two.png', 'LAST', 900) ->> 'status', 'pending', 'A sends again with the freed coupon');

-- ===== Approve =====
select pg_temp.claims(1);
select is(public.academy_admin_approve_payment(pg_temp.pid(2, 'two.png')), 'approved', 'approve');
reset role;
select results_eq($$ select p.status, p.decided_by, e.revoked_at from public.academy_payments p
    join public.academy_enrollments e using (user_id, course_key) where p.id = pg_temp.pid(2, 'two.png') $$,
  $$ values ('approved', pg_temp.uid(1), null::timestamptz) $$, 'approved and open');
create temp table before on commit drop as select p.decided_at, e.opened_at from public.academy_payments p
  join public.academy_enrollments e using (user_id, course_key) where p.id = pg_temp.pid(2, 'two.png');
set local role authenticated;
select is(public.academy_admin_approve_payment(pg_temp.pid(2, 'two.png')), 'approved', 'approve twice');
reset role;
select results_eq($$ select p.decided_at, e.opened_at from public.academy_payments p
    join public.academy_enrollments e using (user_id, course_key) where p.id = pg_temp.pid(2, 'two.png') $$,
  'select * from before', 'the second approval changed nothing');
set local role authenticated;
select throws_ok($$ select public.academy_admin_reject_payment(pg_temp.pid(2, 'two.png'), 'x') $$, 'P0001', 'not_pending',
  'an approved payment cannot be rejected');
select pg_temp.claims(2);
select throws_ok($$ select pg_temp.pay(2, 'three.webp') $$, 'P0001', 'already_open', 'no paying twice for an open course');
select is(public.academy_my_payment('pay-test') ->> 'status', 'approved', 'A sees approved');
select pg_temp.claims(3);
select is(pg_temp.coupon_detail($$ select public.academy_quote('pay-test', 'LAST') $$), 'invalid_coupon:used_up',
  'an approved payment keeps the coupon used');

-- Approving twice never reopens a course that was closed since.
reset role;
update public.academy_enrollments set revoked_at = now() where user_id = pg_temp.uid(2) and course_key = 'pay-test';
set local role authenticated;
select pg_temp.claims(1);
select is(public.academy_admin_approve_payment(pg_temp.pid(2, 'two.png')), 'approved', 'approve again after a revoke');
reset role;
select ok((select revoked_at is not null from public.academy_enrollments
  where user_id = pg_temp.uid(2) and course_key = 'pay-test'), 'still closed');
update public.academy_enrollments set revoked_at = null where user_id = pg_temp.uid(2) and course_key = 'pay-test';

-- ===== Refund =====
set local role authenticated;
select pg_temp.claims(1);
select is(public.academy_admin_refund_payment(pg_temp.pid(2, 'two.png')), 'refunded', 'refund');
reset role;
select ok((select revoked_at is not null from public.academy_enrollments
  where user_id = pg_temp.uid(2) and course_key = 'pay-test'), 'the course is closed');
set local role authenticated;
select is(public.academy_admin_refund_payment(pg_temp.pid(2, 'two.png')), 'already_refunded', 'refund twice');
select throws_ok($$ select public.academy_admin_approve_payment(pg_temp.pid(2, 'two.png')) $$, 'P0001', 'not_pending',
  'approve after refund is refused');
select pg_temp.claims(3);
select is(public.academy_quote('pay-test', 'LAST') -> 'amount_egp', '900'::jsonb, 'a refund frees the coupon');

-- ===== Paying again after a refund =====
select pg_temp.claims(2);
select is(pg_temp.pay(2, 'three.webp') ->> 'status', 'pending', 'A pays again');
select pg_temp.claims(1);
select is(public.academy_admin_approve_payment(pg_temp.pid(2, 'three.webp')), 'approved', 'approve the new one');
reset role;
select ok((select revoked_at is null from public.academy_enrollments
  where user_id = pg_temp.uid(2) and course_key = 'pay-test'), 'open again');
-- Closed by hand, paid again, then the older approved payment is refunded: the newer one stays.
update public.academy_enrollments set revoked_at = now() where user_id = pg_temp.uid(2) and course_key = 'pay-test';
set local role authenticated;
select pg_temp.claims(2);
select is(pg_temp.pay(2, 'four.jpeg') ->> 'status', 'pending', 'pays once more');
select pg_temp.claims(1);
select is(public.academy_admin_approve_payment(pg_temp.pid(2, 'four.jpeg')), 'approved', 'approved');
select is(public.academy_admin_refund_payment(pg_temp.pid(2, 'three.webp')), 'refunded', 'refund the older one');
reset role;
select ok((select revoked_at is null from public.academy_enrollments
  where user_id = pg_temp.uid(2) and course_key = 'pay-test'), 'the newer payment keeps the course open');
set local role authenticated;
select is(public.academy_admin_refund_payment(pg_temp.pid(2, 'four.jpeg')), 'refunded', 'refund the newer one');
reset role;
select ok((select revoked_at is not null from public.academy_enrollments
  where user_id = pg_temp.uid(2) and course_key = 'pay-test'), 'now closed');

-- A revoked student may pay, and approval opens the course again.
set local role authenticated;
select pg_temp.claims(4);
select is(pg_temp.pay(4, 'one.jpg', 'EARLY', 1000) ->> 'status', 'pending', 'a revoked student pays');
select pg_temp.claims(1);
select is(public.academy_admin_approve_payment(pg_temp.pid(4, 'one.jpg')), 'approved', 'approve');
reset role;
select ok((select revoked_at is null from public.academy_enrollments
  where user_id = pg_temp.uid(4) and course_key = 'pay-test'), 'reopened');

-- ===== Deleting accounts =====
reset role;
select throws_ok(format('delete from auth.users where id = %L', pg_temp.uid(2)), '23503', null,
  'a user with a payment cannot be deleted');
select lives_ok(format('delete from auth.users where id = %L', pg_temp.uid(5)), 'a user without payments can');
select is((select count(*)::int from public.profiles where id = pg_temp.uid(5)), 0, 'and is gone');

-- ===== The tables themselves =====
set local role authenticated;
select pg_temp.claims(2);
select throws_ok(q, '42501', null, 'student: ' || q)
from (values ('select * from public.academy_payments'), ('select * from public.academy_coupons'),
  ($$ update public.academy_payments set status = 'approved' $$)) x(q);

-- ===== Receipts =====
select lives_ok(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'academy-receipts',
  pg_temp.path(2, 'new_1-a.jpg')), 'a student adds to their own folder');
select throws_ok(format('insert into storage.objects (bucket_id, name) values (%L, %L)', b, p), '42501', null,
  'student cannot add ' || b || '/' || p)
from (values ('academy-receipts', pg_temp.path(3, 'x.jpg')), ('academy-receipts', 'x.jpg'),
  ('academy-receipts', pg_temp.path(2, 'sub/x.jpg')), ('academy-receipts', pg_temp.path(2, 'x.svg')),
  ('other-bucket', pg_temp.path(2, 'x.jpg'))) x(b, p);
select is((select count(*)::int from storage.objects), 0, 'a student reads no receipt, not even their own');
-- Student 2 has 7 files now.
select lives_ok(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'academy-receipts',
  pg_temp.path(2, f)), 'upload ' || f) from (values ('n8.jpg'), ('n9.jpg')) x(f);
select lives_ok(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'academy-receipts',
  pg_temp.path(2, 'n10.jpg')), 'allowed with 9 files there');
select throws_ok(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'academy-receipts',
  pg_temp.path(2, 'n11.jpg')), '42501', null, 'refused with 10 files there');
select pg_temp.claims(3);
select is((select count(*)::int from storage.objects), 0, 'another student reads nothing');
select pg_temp.claims(4);
select is((select count(*)::int from storage.objects), 0, 'a revoked student reads nothing');
select pg_temp.claims(2, 'test-client');
select throws_ok(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'academy-receipts',
  pg_temp.path(2, 'ai.jpg')), '42501', null, 'AI client cannot add');
select pg_temp.claims(1, 'test-client');
select is((select count(*)::int from storage.objects), 0, 'AI client of the admin reads nothing');
set local role anon;
select pg_temp.claims(null);
select is((select count(*)::int from storage.objects), 0, 'anon reads nothing');
select throws_ok(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'academy-receipts',
  pg_temp.path(2, 'anon.jpg')), '42501', null, 'anon cannot add');
set local role authenticated;
select pg_temp.claims(1);
select is((select count(*)::int from storage.objects where bucket_id = 'academy-receipts'), 28, 'the admin reads all');

select * from finish();
rollback;
