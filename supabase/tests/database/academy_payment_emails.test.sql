-- Groo Academy payment emails: who may ask, claiming once, marks, failures and what the admin sees.
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(89);

-- 1 admin, 2 student A, 3 student B. Everything here is made up.
create function pg_temp.uid(n int) returns uuid language sql as $$
  select ('b' || n || '000000-0000-0000-0000-000000000000')::uuid;
$$;
create function pg_temp.pid(n int) returns uuid language sql as $$
  select ('c' || n || '000000-0000-0000-0000-000000000000')::uuid;
$$;
create function pg_temp.claims(n int, p_client text default null) returns void language sql as $$
  select set_config('request.jwt.claims', case when n is null then '{"role":"anon"}' else
    jsonb_strip_nulls(jsonb_build_object('sub', pg_temp.uid(n), 'role', 'authenticated',
      'client_id', p_client))::text end, true);
$$;
-- The function's view of one claim.
create function pg_temp.claim(n int, p_kind text, p_retry boolean default false) returns jsonb language sql as $$
  select public.academy_email_claim(pg_temp.pid(n), p_kind, p_retry);
$$;
create function pg_temp.claim_status(n int, p_kind text, p_retry boolean default false) returns text language sql as $$
  select pg_temp.claim(n, p_kind, p_retry) ->> 'status';
$$;
-- What the admin list says about one payment (security definer: reads as the test owner).
create function pg_temp.state(n int, p_kind text) returns text language sql security definer as $$
  select private.academy_email_state(p, p_kind) from public.academy_payments p where p.id = pg_temp.pid(n);
$$;

insert into auth.users (id, email, raw_user_meta_data)
select pg_temp.uid(n), 'mail-' || n || '@test.dev', jsonb_build_object('full_name', 'Person ' || n)
from generate_series(1, 3) n;
insert into private.admins (user_id) values (pg_temp.uid(1));
-- The local database may hold other payments; all of this is rolled back.
delete from public.academy_payments;

-- A payment needs its uploaded file.
insert into storage.objects (bucket_id, name)
select 'academy-receipts', 'x/' || n || '.png' from generate_series(1, 4) n
union all select 'academy-receipts', 'cap' || n || '/r.png' from generate_series(101, 180) n;

-- 1: A pending. 2: B approved. 3: B rejected, long ago.
insert into public.academy_payments
  (id, user_id, course_key, list_price_egp, amount_egp, reference, receipt_path, status, reason, created_at, decided_at)
values
  (pg_temp.pid(1), pg_temp.uid(2), 'mail-test', 1500, 1500, 'MAIL-1111', 'x/1.png', 'pending', null, now(), null),
  (pg_temp.pid(2), pg_temp.uid(3), 'mail-test', 1500, 1500, 'MAIL-2222', 'x/2.png', 'approved', null, now() - interval '1 day', now() - interval '1 day'),
  (pg_temp.pid(3), pg_temp.uid(3), 'mail-other', 1500, 1500, 'MAIL-3333', 'x/3.png', 'rejected', 'no such transfer', now() - interval '1 day', now() - interval '1 day');

-- Closed to everybody but their one caller ----------------------------------------------------
select ok(not has_table_privilege('service_role', 'public.academy_payment_emails', 'select,insert,update,delete'), 'no table for service_role');
select ok(not has_table_privilege('authenticated', 'public.academy_payment_emails', 'select,insert,update,delete'), 'no table for students');
select ok(not has_table_privilege('service_role', 'public.academy_payments', 'select,update'), 'still no payments table for service_role');
select ok(not has_function_privilege(r, 'public.academy_email_claim(uuid, text, boolean)', 'execute'), r || ' cannot claim')
from unnest(array['anon', 'authenticated']) r;
select ok(not has_function_privilege(r, 'public.academy_email_sent(uuid, text)', 'execute'), r || ' cannot mark sent')
from unnest(array['anon', 'authenticated']) r;
select ok(not has_function_privilege(r, 'public.academy_email_failed(uuid, text, uuid, text)', 'execute'), r || ' cannot mark failed')
from unnest(array['anon', 'authenticated']) r;
select ok(has_function_privilege('service_role', f, 'execute'), 'service_role runs ' || f)
from unnest(array['public.academy_email_claim(uuid, text, boolean)', 'public.academy_email_sent(uuid, text)',
  'public.academy_email_failed(uuid, text, uuid, text)']) f;
select ok(not has_function_privilege('anon', 'public.academy_email_allowed(uuid)', 'execute'), 'signed out cannot ask');
select ok(not has_function_privilege('anon', 'public.academy_admin_email_problems()', 'execute'), 'signed out cannot list problems');
select ok((select bool_and(p.prosecdef and p.proconfig @> array['search_path=""']) from pg_proc p
  where p.proname in ('academy_email_allowed', 'academy_email_claim', 'academy_email_sent', 'academy_email_failed',
    'academy_admin_email_problems', 'academy_admin_payments') and p.pronamespace = 'public'::regnamespace),
  'definer with an empty search_path');

-- Who is asking ------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.claims(2);
select is(public.academy_email_allowed(pg_temp.pid(1)), 'student', 'the own payment');
select throws_ok($$ select public.academy_email_allowed(pg_temp.pid(2)) $$, '42501', null, 'another student''s payment');
select throws_ok($$ select public.academy_email_allowed(pg_temp.pid(9)) $$, '42501', null, 'no such payment, same answer');
select pg_temp.claims(1);
select is(public.academy_email_allowed(pg_temp.pid(2)), 'admin', 'an admin');
select pg_temp.claims(1, 'ai-client');
select throws_ok($$ select public.academy_email_allowed(pg_temp.pid(2)) $$, '42501', null, 'an AI client of the admin');
select pg_temp.claims(2, 'ai-client');
select throws_ok($$ select public.academy_email_allowed(pg_temp.pid(1)) $$, '42501', null, 'an AI client of the student');
select pg_temp.claims(null);
select throws_ok($$ select public.academy_email_allowed(pg_temp.pid(1)) $$, '42501', null, 'no user in the token');
select pg_temp.claims(2);
select throws_ok($$ select public.academy_admin_email_problems() $$, '42501', null, 'students get no problem list');
reset role;

-- Claiming -----------------------------------------------------------------------------------
set local role service_role;
select is(pg_temp.claim_status(1, 'opened'), 'wrong_state', 'pending is not opened');
select is(pg_temp.claim_status(1, 'rejected'), 'wrong_state', 'pending is not rejected');
select is(pg_temp.claim_status(2, 'received'), 'wrong_state', 'approved gets no received');
select is(pg_temp.claim_status(2, 'admin'), 'wrong_state', 'approved gets no new-payment mail');
select is(pg_temp.claim_status(2, 'rejected'), 'wrong_state', 'approved is not rejected');
select is(pg_temp.claim_status(3, 'opened'), 'wrong_state', 'rejected is not opened');
select is(pg_temp.claim_status(1, 'nonsense'), 'wrong_state', 'an unknown kind');
select is(pg_temp.claim_status(1, null), 'wrong_state', 'no kind');
select is(pg_temp.claim_status(9, 'received'), 'not_found', 'no such payment');

create temp table got as select pg_temp.claim(1, 'received') as c;
select is((select c ->> 'status' from got), 'claimed', 'the first call claims');
select is((select c -> 'payment' ->> 'email' from got), 'mail-2@test.dev', 'recipient from the database');
select is((select c -> 'payment' ->> 'amount_egp' from got), '1500', 'amount from the database');
select is((select c -> 'payment' ->> 'reference' from got), 'MAIL-1111', 'reference from the database');
select is(pg_temp.claim_status(1, 'received'), 'busy', 'the second call does not');
select is(pg_temp.claim_status(1, 'received', true), 'busy', 'not even for the admin while it is fresh');
select is(pg_temp.claim_status(1, 'admin'), 'claimed', 'the other email is its own');
select is(pg_temp.state(1, 'received'), 'sending', 'the admin sees it on its way');

-- Failing and trying again.
select lives_ok($$ select public.academy_email_failed(pg_temp.pid(1), 'received', gen_random_uuid(), 'refused') $$, 'a stale claim says nothing');
select is(pg_temp.state(1, 'received'), 'sending', 'still on its way');
select lives_ok($$ select public.academy_email_failed(pg_temp.pid(1), 'received', (select (c ->> 'claim')::uuid from got), 'refused') $$, 'the claimer records the refusal');
select is(pg_temp.state(1, 'received'), 'refused', 'the admin sees it');
select is(pg_temp.claim(1, 'received') ->> 'error', 'refused', 'a student call does not try again');
select is(pg_temp.claim_status(1, 'received', true), 'claimed', 'the admin does');
select is(pg_temp.state(1, 'received'), 'sending', 'on its way again');
select throws_ok($$ select public.academy_email_failed(pg_temp.pid(1), 'received',
  (select claim from public.academy_payment_emails limit 1), 'other') $$, '42501', null, 'service_role reads no table');
reset role;

-- A send that never came back.
update public.academy_payment_emails set claimed_at = now() - interval '2 minutes' where payment_id = pg_temp.pid(1) and kind = 'received';
select is(pg_temp.state(1, 'received'), 'unconfirmed', 'a lost send is unconfirmed');
set local role service_role;
select is(pg_temp.claim_status(1, 'received'), 'failed', 'not retried by itself');
select is(pg_temp.claim_status(1, 'received', true), 'claimed', 'the admin may');
select lives_ok($$ select public.academy_email_sent(pg_temp.pid(1), 'received') $$, 'mark it sent');
select is(pg_temp.claim_status(1, 'received', true), 'sent', 'never twice');
reset role;
select is(pg_temp.state(1, 'received'), 'sent', 'the admin sees it sent');
select ok((select received_email_at is not null and admin_email_at is null and opened_email_at is null
  and rejected_email_at is null from public.academy_payments where id = pg_temp.pid(1)), 'only its own mark');

-- Never asked.
select is(pg_temp.state(1, 'admin'), 'sending', 'claimed a moment ago');
select is(pg_temp.state(2, 'opened'), 'not_sent', 'long decided and never asked');
update public.academy_payments set decided_at = now() where id = pg_temp.pid(2);
select is(pg_temp.state(2, 'opened'), 'sending', 'just decided: on its way');
update public.academy_payments set decided_at = now() - interval '1 hour' where id = pg_temp.pid(2);

-- What the admin reads ------------------------------------------------------------------------
set local role authenticated;
select pg_temp.claims(1);
select is((select x -> 'emails' from jsonb_array_elements(public.academy_admin_payments('approved')) x where (x ->> 'id')::uuid = pg_temp.pid(2)),
  '{"opened": "not_sent"}'::jsonb, 'approved: the opened email only');
select is((select x -> 'emails' from jsonb_array_elements(public.academy_admin_payments('pending')) x where (x ->> 'id')::uuid = pg_temp.pid(1)),
  '{"received": "sent", "admin": "sending"}'::jsonb, 'pending: received and new payment');
select ok((select x ? 'email' and x ? 'name' and x ? 'duplicate_reference' from jsonb_array_elements(public.academy_admin_payments()) x limit 1), 'the list keeps its fields');
select is((select array_agg((x ->> 'id')::uuid order by x ->> 'id') from jsonb_array_elements(public.academy_admin_email_problems()) x
  where x ->> 'course_key' like 'mail-%'), array[pg_temp.pid(2), pg_temp.pid(3)], 'only those that did not go');
reset role;

-- A rejection the student answered with a new payment has no email left to send, and the new one
-- has its own.
insert into public.academy_payments (id, user_id, course_key, list_price_egp, amount_egp, reference, receipt_path)
values (pg_temp.pid(4), pg_temp.uid(3), 'mail-other', 1500, 1500, 'MAIL-4444', 'x/4.png');
set local role service_role;
select is(pg_temp.claim_status(3, 'rejected', true), 'wrong_state', 'the old rejection is over');
select is(pg_temp.claim_status(4, 'received'), 'claimed', 'the new payment has its own');
select is(pg_temp.claim_status(4, 'admin'), 'claimed', 'and its own new-payment mail');
reset role;
set local role authenticated;
select pg_temp.claims(1);
select is((select x -> 'emails' from jsonb_array_elements(public.academy_admin_payments('rejected')) x where (x ->> 'id')::uuid = pg_temp.pid(3)),
  '{}'::jsonb, 'nothing shown for it');
reset role;

-- Approving does not care about emails.
set local role authenticated;
select pg_temp.claims(1);
select is(public.academy_admin_approve_payment(pg_temp.pid(1)), 'approved', 'approve while an email is claimed');
reset role;

-- The cap on the student-triggered emails --------------------------------------------------
-- Payments 101..180, all pending, each of its own student.
insert into auth.users (id, email)
select ('d0000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'cap-' || n || '@test.dev' from generate_series(101, 180) n;
insert into public.academy_payments (id, user_id, course_key, list_price_egp, amount_egp, reference, receipt_path)
select ('e0000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, ('d0000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid,
  'mail-test', 1500, 1500, 'CAP-' || n, 'cap' || n || '/r.png'
from generate_series(101, 180) n;
delete from public.academy_payment_emails;
create function pg_temp.cap(n int, p_kind text, p_retry boolean default false) returns jsonb language sql as $$
  select public.academy_email_claim(('e0000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, p_kind, p_retry);
$$;
create temp table cap_got (n int, c jsonb);
grant all on cap_got to service_role;

set local role service_role;
insert into cap_got select n, pg_temp.cap(n, 'admin') from generate_series(101, 110) n;
select is((select count(*)::int from cap_got where c ->> 'status' = 'claimed'), 10, 'ten owner alerts an hour');
select is((select array_agg(n order by n) from cap_got where (c -> 'payment' ->> 'more_waiting')::boolean), array[110], 'only the tenth says more may wait');
select ok(exists (select 1 from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() and granted), 'counting holds a shared lock until commit');
select is(pg_temp.cap(111, 'admin') ->> 'error', 'limited', 'the eleventh is held');
select is(pg_temp.cap(111, 'admin') ->> 'error', 'limited', 'and stays held when asked again');
select is(pg_temp.cap(111, 'received') ->> 'status', 'claimed', 'the student email has its own room');
reset role;
select is((select private.academy_email_state(p, 'admin') from public.academy_payments p where p.reference = 'CAP-111'), 'limited', 'the admin sees limited');
select ok((select status = 'pending' and admin_email_at is null and decided_at is null from public.academy_payments where reference = 'CAP-111'), 'the payment is untouched');
set local role authenticated;
select pg_temp.claims(1);
select is((select x -> 'emails' ->> 'admin' from jsonb_array_elements(public.academy_admin_payments('pending')) x where x ->> 'reference' = 'CAP-111'), 'limited', 'also in the list');
select ok((select bool_or(x ->> 'reference' = 'CAP-111') from jsonb_array_elements(public.academy_admin_email_problems()) x), 'and among the problems');
reset role;
set local role service_role;
select is(pg_temp.cap(111, 'admin', true) ->> 'status', 'claimed', 'the admin can still send it');
reset role;
-- An hour later there is room for alerts again, but what was held stays held until the admin sends it.
update public.academy_payment_emails set claimed_at = claimed_at - interval '2 hours';
set local role service_role;
select is(pg_temp.cap(112, 'admin') ->> 'status', 'claimed', 'a new hour');
reset role;

-- The day's cap, both kinds together. 59 counted rows, held ones do not count.
delete from public.academy_payment_emails;
insert into public.academy_payment_emails (payment_id, kind, claim, claimed_at)
select ('e0000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'received', gen_random_uuid(), now() - interval '2 hours'
from generate_series(101, 159) n;
insert into public.academy_payment_emails (payment_id, kind, claim, claimed_at, error)
select ('e0000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'received', gen_random_uuid(), now(), 'limited'
from generate_series(160, 165) n;
set local role service_role;
select is(pg_temp.cap(170, 'received') ->> 'status', 'claimed', 'the sixtieth of the day');
select is(pg_temp.cap(171, 'received') ->> 'error', 'limited', 'the sixty-first is held');
select is(pg_temp.cap(171, 'admin') ->> 'error', 'limited', 'owner alerts share the day');
reset role;
-- Decisions are never capped.
set local role authenticated;
select pg_temp.claims(1);
select is(public.academy_admin_approve_payment('e0000000-0000-0000-0000-000000000172'), 'approved', 'approving at the cap');
select is(public.academy_admin_reject_payment('e0000000-0000-0000-0000-000000000173', 'no such transfer'), 'rejected', 'rejecting at the cap');
reset role;
set local role service_role;
select is(pg_temp.cap(172, 'opened') ->> 'status', 'claimed', 'course opened is never capped');
select is(pg_temp.cap(173, 'rejected') ->> 'status', 'claimed', 'nor is a rejection');
reset role;
-- The last alert of a day that is filling up.
delete from public.academy_payment_emails;
insert into public.academy_payment_emails (payment_id, kind, claim, claimed_at)
select ('e0000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'received', gen_random_uuid(), now() - interval '2 hours'
from generate_series(101, 158) n;
set local role service_role;
select is(pg_temp.cap(174, 'admin') -> 'payment' ->> 'more_waiting', 'true', 'near the end of the day it says so too');
reset role;
update public.academy_payment_emails set claimed_at = now() - interval '25 hours';
set local role service_role;
select is(pg_temp.cap(175, 'received') ->> 'status', 'claimed', 'a new day');
select is(pg_temp.cap(175, 'admin') -> 'payment' ->> 'more_waiting', 'false', 'and a quiet one says nothing');
reset role;

select * from finish();
rollback;
