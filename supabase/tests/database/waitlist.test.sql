-- Waitlist rules. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

set local role anon;

select lives_ok($$select public.join_waitlist('  Fan@Test.DEV ', 'en', 'landing')$$, 'anon can join');
select lives_ok($$select public.join_waitlist('fan@test.dev', 'ar', 'landing')$$, 'duplicate (any case) is a silent success');
select throws_ok($$select public.join_waitlist('not-an-email')$$, '22023', 'invalid email', 'bad email rejected');
select throws_ok($$select public.join_waitlist('')$$, '22023', 'invalid email', 'empty email rejected');
select throws_ok($$select public.join_waitlist(null)$$, '22023', 'invalid email', 'null email rejected');
select throws_ok($$select * from public.waitlist$$, '42501', null, 'anon cannot read');
select throws_ok($$insert into public.waitlist (email) values ('x@y.zz')$$, '42501', null, 'anon cannot insert directly');

reset role;
select is((select count(*)::int from public.waitlist where email = 'fan@test.dev'), 1, 'one row, lowercased, no duplicate');
select is((select locale from public.waitlist where email = 'fan@test.dev'), 'en', 'first locale is kept');

set local role authenticated;
select lives_ok($$select public.join_waitlist('user@test.dev', 'xx', '')$$, 'authenticated can join; odd locale/source fall back');
select throws_ok($$delete from public.waitlist$$, '42501', null, 'authenticated cannot delete');

select * from finish();
rollback;
