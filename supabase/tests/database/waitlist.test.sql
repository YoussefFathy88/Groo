-- Waitlist rules (base table 20261126130000 + double opt-in 20261129170000). Run: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

-- Nobody but the Edge Function (service role) can touch the waitlist ------------------------
select hasnt_function('public', 'join_waitlist', 'the old public join RPC is gone');

set local role anon;
select throws_ok($$select public.waitlist_request('a@test.dev', 'en', 'landing', 'ip1', repeat('a', 43))$$,
  '42501', null, 'anon cannot call waitlist_request');
select throws_ok($$select public.waitlist_confirm(repeat('a', 43))$$, '42501', null, 'anon cannot call waitlist_confirm');
select throws_ok($$select * from public.waitlist$$, '42501', null, 'anon cannot read');
select throws_ok($$insert into public.waitlist (email) values ('x@y.zz')$$, '42501', null, 'anon cannot insert directly');
select throws_ok($$select private.cleanup_waitlist()$$, '42501', null, 'anon cannot run the cleanup');
reset role;

set local role authenticated;
select throws_ok($$select public.waitlist_request('a@test.dev', 'en', 'landing', 'ip1', repeat('a', 43))$$,
  '42501', null, 'authenticated cannot call waitlist_request');
select throws_ok($$select public.waitlist_confirm(repeat('a', 43))$$, '42501', null, 'authenticated cannot call waitlist_confirm');
select throws_ok($$delete from public.waitlist$$, '42501', null, 'authenticated cannot delete');
reset role;

-- Request (as the function) -------------------------------------------------------------------
set local role service_role;
select is(public.waitlist_request('  Fan@Test.DEV ', 'en', 'landing', 'ipA', 'tok-fan-1-' || repeat('x', 30)),
  'send', 'a new email gets a confirmation');
select throws_ok($$select public.waitlist_request('not-an-email', 'en', 'landing', 'ipA', repeat('a', 43))$$,
  '22023', 'invalid email', 'bad email rejected');
select throws_ok($$select public.waitlist_request(null, 'en', 'landing', 'ipA', repeat('a', 43))$$,
  '22023', 'invalid email', 'null email rejected');
select throws_ok($$select public.waitlist_request('ok@test.dev', 'en', 'landing', 'ipA', 'short')$$,
  '22023', 'invalid token', 'short token rejected');
reset role;

select is((select count(*)::int from public.waitlist where email = 'fan@test.dev'), 1, 'stored lowercased');
select is((select confirm_token_hash from public.waitlist where email = 'fan@test.dev'),
  encode(sha256(convert_to('tok-fan-1-' || repeat('x', 30), 'UTF8')), 'hex'), 'only the SHA-256 of the token is stored');
select is((select count(*)::int from public.waitlist where confirm_token_hash like '%tok-fan%'), 0, 'the raw token is nowhere');
select ok((select confirmed_at is null and confirm_sent_at is not null from public.waitlist where email = 'fan@test.dev'),
  'not confirmed yet, sent time set');

-- A second request replaces the token (only the newest link works)
set local role service_role;
select is(public.waitlist_request('fan@test.dev', 'ar', 'landing', 'ipB', 'tok-fan-2-' || repeat('x', 30)), 'send', 'second request sends again');
select is(public.waitlist_confirm('tok-fan-1-' || repeat('x', 30)), 'invalid', 'the older link no longer works');
select is(public.waitlist_confirm('nope-' || repeat('z', 40)), 'invalid', 'unknown token is invalid');
select is(public.waitlist_confirm('short'), 'invalid', 'short token is invalid');
select is(public.waitlist_confirm('tok-fan-2-' || repeat('x', 30)), 'confirmed', 'the newest link confirms');
select is(public.waitlist_confirm('tok-fan-2-' || repeat('x', 30)), 'already', 'clicking again is friendly');
reset role;
select ok((select confirmed_at is not null from public.waitlist where email = 'fan@test.dev'), 'row is confirmed');
select is((select locale from public.waitlist where email = 'fan@test.dev'), 'ar', 'locale follows the latest request');

set local role service_role;
select is(public.waitlist_request('fan@test.dev', 'en', 'landing', 'ipC', 'tok-fan-3-' || repeat('x', 30)),
  'confirmed', 'a confirmed person is never emailed again');
reset role;

-- Rate limits ------------------------------------------------------------------------------------
set local role service_role;
select is(public.waitlist_request('s1@test.dev', 'en', 'landing', 'ipSpam', repeat('1', 40)), 'send', 'ip try 1');
select is(public.waitlist_request('s2@test.dev', 'en', 'landing', 'ipSpam', repeat('2', 40)), 'send', 'ip try 2');
select is(public.waitlist_request('s3@test.dev', 'en', 'landing', 'ipSpam', repeat('3', 40)), 'send', 'ip try 3');
select is(public.waitlist_request('s4@test.dev', 'en', 'landing', 'ipSpam', repeat('4', 40)), 'send', 'ip try 4');
select is(public.waitlist_request('s5@test.dev', 'en', 'landing', 'ipSpam', repeat('5', 40)), 'send', 'ip try 5');
select is(public.waitlist_request('s6@test.dev', 'en', 'landing', 'ipSpam', repeat('6', 40)), 'rate_limited', 'ip try 6 in an hour is refused');
-- Per email: 3 per hour, from different IPs (fan@test.dev already has 3 tries above)
select is(public.waitlist_request('fan@test.dev', 'en', 'landing', 'ipD', repeat('7', 40)), 'rate_limited', 'email try 4 in an hour is refused');
reset role;

-- Cleanup: unconfirmed rows 7 days after their last email; old attempts; legacy rows kept --------
insert into public.waitlist (email, confirm_token_hash, confirm_sent_at)
values ('old@test.dev', repeat('b', 64), now() - interval '8 days');
insert into public.waitlist (email, created_at) values ('legacy@test.dev', now() - interval '30 days');
update private.waitlist_attempts set created_at = now() - interval '2 days' where ip_hash = 'ipSpam';
select private.cleanup_waitlist();
select is((select array_agg(email order by email) from public.waitlist where email in ('old@test.dev', 'legacy@test.dev', 'fan@test.dev', 's1@test.dev')),
  array['fan@test.dev', 'legacy@test.dev', 's1@test.dev'], 'old unconfirmed row deleted; confirmed, fresh and legacy rows kept');
select is((select count(*)::int from private.waitlist_attempts where ip_hash = 'ipSpam'), 0, 'attempts older than a day deleted');
select is((select count(*)::int from cron.job where jobname = 'waitlist-cleanup' and schedule = '17 3 * * *'), 1, 'cleanup runs daily');

select * from finish();
rollback;
