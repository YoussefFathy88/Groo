-- Morning reminder: settings, push subscriptions, who is due (timezones, DST, 15-min slots).
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(48);

insert into auth.users (id, email) values
  ('51111111-1111-1111-1111-111111111111', 'rem-a@test.dev'),
  ('52222222-2222-2222-2222-222222222222', 'rem-b@test.dev'),
  ('53333333-3333-3333-3333-333333333333', 'rem-berlin@test.dev'),
  ('54444444-4444-4444-4444-444444444444', 'rem-cairo@test.dev'),
  ('55555555-5555-5555-5555-555555555555', 'rem-ny@test.dev'),
  ('56666666-6666-6666-6666-666666666666', 'rem-badtz@test.dev');

-- ===== Settings + subscriptions as a signed-in user =====================================
insert into auth.sessions (id, user_id) values
  ('5aaaaaa0-0000-4000-8000-000000000001', '51111111-1111-1111-1111-111111111111'),
  ('5aaaaaa0-0000-4000-8000-000000000002', '52222222-2222-2222-2222-222222222222');

set local role authenticated;
set local request.jwt.claims = '{"sub":"51111111-1111-1111-1111-111111111111","role":"authenticated","session_id":"5aaaaaa0-0000-4000-8000-000000000001"}';

select is(public.get_my_reminder_time(), null, 'reminder is off by default');

update public.profiles set reminder_time = '07:30' where id = '51111111-1111-1111-1111-111111111111';
select is(public.get_my_reminder_time(), '07:30'::time, 'A can set a reminder time');
select throws_ok($$ update public.profiles set reminder_time = '07:20' where id = '51111111-1111-1111-1111-111111111111' $$,
  '23514', null, 'only 15-minute steps');
select throws_ok($$ update public.profiles set reminder_time = '07:30:10' where id = '51111111-1111-1111-1111-111111111111' $$,
  '23514', null, 'no seconds');
select throws_ok($$ update public.profiles set last_reminded_on = '2000-01-01' where id = '51111111-1111-1111-1111-111111111111' $$,
  '42501', null, 'A cannot write last_reminded_on (server only)');

-- A slot already passed today (00:00 always is) starts tomorrow: today counts as reminded.
update public.profiles set reminder_time = '00:00' where id = '51111111-1111-1111-1111-111111111111';
reset role;
select is((select last_reminded_on from public.profiles where id = '51111111-1111-1111-1111-111111111111'),
  (now() at time zone 'UTC')::date, 'a time already passed today starts tomorrow');
set local role authenticated;
update public.profiles set reminder_time = null where id = '51111111-1111-1111-1111-111111111111';
select is(public.get_my_reminder_time(), null, 'A can turn the reminder off');

select isnt(public.register_push_subscription('https://fcm.googleapis.com/fcm/send/a1', 'p256-a1', 'auth-a1'),
  null, 'A registers a device');
select is((select user_id from public.push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/a1'),
  '51111111-1111-1111-1111-111111111111'::uuid, 'subscription belongs to A');
select is((select count(*)::int from public.push_subscriptions), 1, 'A sees own subscription');
select throws_ok($$ insert into public.push_subscriptions (endpoint, p256dh, auth)
  values ('https://fcm.googleapis.com/fcm/send/x', 'p', 'a') $$,
  '42501', null, 'plain inserts are closed (only through register_push_subscription)');
select throws_ok($$ select public.register_push_subscription('http://fcm.googleapis.com/x', 'p', 'a') $$,
  '22023', null, 'endpoint must be https on a push service');
select throws_ok($$ update public.push_subscriptions set p256dh = 'x' $$,
  '42501', null, 'no updates to subscriptions');
select throws_ok($$ update public.push_subscriptions set last_ok_at = now() $$,
  '42501', null, 'A cannot write last_ok_at');
select public.register_push_subscription('https://fcm.googleapis.com/fcm/send/a1', 'p256-a1b', 'auth-a1b');
select is((select p256dh from public.push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/a1'),
  'p256-a1b', 'registering the same browser again replaces its keys, one row');

select public.register_push_subscription('https://fcm.googleapis.com/fcm/send/a' || n, 'p', 'a')
from generate_series(2, 5) n;
select throws_ok($$ select public.register_push_subscription('https://fcm.googleapis.com/fcm/send/a6', 'p', 'a') $$,
  '54000', null, 'max 5 devices per user');
select lives_ok($$ select public.register_push_subscription('https://fcm.googleapis.com/fcm/send/a5', 'p', 'a') $$,
  'with 5 devices, an already saved one can still re-register');

select throws_ok($$ select * from public.reminders_due() $$, '42501', null, 'users cannot list who is due');
select throws_ok($$ select public.mark_reminded(array['51111111-1111-1111-1111-111111111111'::uuid]) $$,
  '42501', null, 'users cannot mark reminders');
select throws_ok($$ select private.invoke_send_reminders() $$, '42501', null, 'users cannot trigger the send');

-- B sees nothing of A and cannot remove A's devices.
set local request.jwt.claims = '{"sub":"52222222-2222-2222-2222-222222222222","role":"authenticated","session_id":"5aaaaaa0-0000-4000-8000-000000000002"}';
select is((select count(*)::int from public.push_subscriptions), 0, 'B cannot see A''s subscriptions');
delete from public.push_subscriptions;
update public.profiles set reminder_time = '09:00' where id = '51111111-1111-1111-1111-111111111111';

set local request.jwt.claims = '{"sub":"51111111-1111-1111-1111-111111111111","role":"authenticated","session_id":"5aaaaaa0-0000-4000-8000-000000000001"}';
select is((select count(*)::int from public.push_subscriptions), 5, 'B cannot remove A''s subscriptions');
select is(public.get_my_reminder_time(), null, 'B cannot set A''s reminder');
delete from public.push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/a5';
select is((select count(*)::int from public.push_subscriptions), 4, 'A can remove own subscription');

set local role anon;
select throws_ok($$ select * from public.push_subscriptions $$, '42501', null, 'anon cannot read subscriptions');
select throws_ok($$ insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://fcm.googleapis.com/a', 'p', 'a') $$,
  '42501', null, 'anon cannot add subscriptions');
select throws_ok($$ select public.register_push_subscription('https://fcm.googleapis.com/a', 'p', 'a') $$,
  '42501', null, 'anon cannot register a device');
select throws_ok($$ select * from public.reminders_due() $$, '42501', null, 'anon cannot list who is due');

-- ===== Who is due (as the server) ======================================================
reset role;

-- Berlin, 08:00. 2026-03-29 is the spring DST switch (CET +1 -> CEST +2 at 01:00 UTC).
update public.profiles set timezone = 'Europe/Berlin', reminder_time = '08:00', locale = 'en'
  where id = '53333333-3333-3333-3333-333333333333';
-- Cairo, 07:15, but no device: never due.
update public.profiles set timezone = 'Africa/Cairo', reminder_time = '07:15'
  where id = '54444444-4444-4444-4444-444444444444';
-- New York, 23:45 (last slot of the day).
update public.profiles set timezone = 'America/New_York', reminder_time = '23:45'
  where id = '55555555-5555-5555-5555-555555555555';
-- Broken timezone name: falls back to UTC.
update public.profiles set timezone = 'Not/A_Zone', reminder_time = '06:00'
  where id = '56666666-6666-6666-6666-666666666666';
-- The baseline trigger used the real clock; these tests use fixed instants, so start clean.
update public.profiles set last_reminded_on = null;

insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values
  ('53333333-3333-3333-3333-333333333333', 'https://fcm.googleapis.com/fcm/send/berlin', 'p-berlin', 'a-berlin'),
  ('55555555-5555-5555-5555-555555555555', 'https://web.push.apple.com/ny', 'p-ny', 'a-ny'),
  ('56666666-6666-6666-6666-666666666666', 'https://updates.push.services.mozilla.com/wpush/v2/bad', 'p-bad', 'a-bad');

insert into public.habits (id, user_id, name, icon, daily_target, created_at, archived_at) values
  ('b5000000-0000-0000-0000-000000000001', '53333333-3333-3333-3333-333333333333', 'Prayer', 'mosque', 5, '2026-01-01', null),
  ('b5000000-0000-0000-0000-000000000002', '53333333-3333-3333-3333-333333333333', 'Walk', 'walk', 1, '2026-01-02', null),
  ('b5000000-0000-0000-0000-000000000003', '53333333-3333-3333-3333-333333333333', 'Old', 'star', 1, '2026-01-03', '2026-02-01'),
  ('b5000000-0000-0000-0000-000000000004', '53333333-3333-3333-3333-333333333333', 'Read', 'book', 1, '2026-01-04', null);
insert into public.check_ins (habit_id, user_id, local_date, count) values
  ('b5000000-0000-0000-0000-000000000001', '53333333-3333-3333-3333-333333333333', '2026-03-29', 2), -- partial: still listed
  ('b5000000-0000-0000-0000-000000000002', '53333333-3333-3333-3333-333333333333', '2026-03-29', 1), -- full: not listed
  ('b5000000-0000-0000-0000-000000000004', '53333333-3333-3333-3333-333333333333', '2026-03-28', 1); -- yesterday only

insert into public.tasks (user_id, title, due_date, done_at, created_at) values
  ('53333333-3333-3333-3333-333333333333', 'Call mama', '2026-03-29', null, '2026-03-01'),
  ('53333333-3333-3333-3333-333333333333', 'Pay rent', '2026-03-28', null, '2026-03-01'), -- overdue: listed
  ('53333333-3333-3333-3333-333333333333', 'Done one', '2026-03-29', '2026-03-29 05:00Z', '2026-03-01'),
  ('53333333-3333-3333-3333-333333333333', 'Tomorrow', '2026-03-30', null, '2026-03-01'),
  ('53333333-3333-3333-3333-333333333333', 'Someday', null, null, '2026-03-01'),
  ('55555555-5555-5555-5555-555555555555', 'NY task', '2026-03-29', null, '2026-03-01');

-- 15-minute slot + DST: on 2026-03-29 Berlin 08:00 is 06:00 UTC; the day before it was 07:00 UTC.
select is((select count(*)::int from public.reminders_due('2026-03-29 05:45Z') where user_id = '53333333-3333-3333-3333-333333333333'),
  0, 'Berlin: 07:45 local (summer time) is not due yet');
select is((select count(*)::int from public.reminders_due('2026-03-29 06:00Z') where user_id = '53333333-3333-3333-3333-333333333333'),
  1, 'Berlin: 08:00 local right after the DST switch is due');
select is((select count(*)::int from public.reminders_due('2026-03-28 06:00Z') where user_id = '53333333-3333-3333-3333-333333333333'),
  0, 'Berlin: day before DST, 06:00 UTC is only 07:00 local');
select is((select count(*)::int from public.reminders_due('2026-03-28 07:00Z') where user_id = '53333333-3333-3333-3333-333333333333'),
  1, 'Berlin: day before DST, 07:00 UTC is 08:00 local');
select is((select count(*)::int from public.reminders_due('2026-03-29 07:59Z') where user_id = '53333333-3333-3333-3333-333333333333'),
  1, 'a missed cron run still catches up within 2 hours');
select is((select count(*)::int from public.reminders_due('2026-03-29 08:00Z') where user_id = '53333333-3333-3333-3333-333333333333'),
  0, 'never more than 2 hours late');

select is((select local_date from public.reminders_due('2026-03-29 06:00Z') where user_id = '53333333-3333-3333-3333-333333333333'),
  '2026-03-29'::date, 'local date is the user''s day');
select is((select habits from public.reminders_due('2026-03-29 06:00Z') where user_id = '53333333-3333-3333-3333-333333333333'),
  '[{"name":"Prayer","icon":"mosque","count":2,"target":5},{"name":"Read","icon":"book","count":0,"target":1}]'::jsonb,
  'lists habits not full today (partial yes, full no, archived no)');
select is((select tasks from public.reminders_due('2026-03-29 06:00Z') where user_id = '53333333-3333-3333-3333-333333333333'),
  '[{"title":"Pay rent","due_date":"2026-03-28"},{"title":"Call mama","due_date":"2026-03-29"}]'::jsonb,
  'lists open tasks due today or earlier, only the user''s own');
select is((select subscriptions from public.reminders_due('2026-03-29 06:00Z') where user_id = '53333333-3333-3333-3333-333333333333'),
  '[{"endpoint":"https://fcm.googleapis.com/fcm/send/berlin","p256dh":"p-berlin","auth":"a-berlin"}]'::jsonb,
  'includes the user''s devices');

select is((select count(*)::int from public.reminders_due('2026-03-29 05:15Z') where user_id = '54444444-4444-4444-4444-444444444444'),
  0, 'no device = never due');

-- New York 23:45 EDT on 2026-03-29 = 03:45 UTC on 2026-03-30.
select is((select local_date from public.reminders_due('2026-03-30 03:45Z') where user_id = '55555555-5555-5555-5555-555555555555'),
  '2026-03-29'::date, 'New York 23:45 is due on its own local day');
select is((select count(*)::int from public.reminders_due('2026-03-30 04:30Z') where user_id = '55555555-5555-5555-5555-555555555555'),
  0, 'the window does not wrap past midnight');

select is((select count(*)::int from public.reminders_due('2026-03-29 06:00Z') where user_id = '56666666-6666-6666-6666-666666666666'),
  1, 'a broken timezone falls back to UTC');

-- Once a day at most.
select is(public.mark_reminded(array['53333333-3333-3333-3333-333333333333'::uuid], '2026-03-29 06:00Z'), 1, 'mark_reminded marks one user');
select is((select last_reminded_on from public.profiles where id = '53333333-3333-3333-3333-333333333333'),
  '2026-03-29'::date, 'stores the local day');
select is((select count(*)::int from public.reminders_due('2026-03-29 06:15Z') where user_id = '53333333-3333-3333-3333-333333333333'),
  0, 'not sent twice the same day');
select is((select count(*)::int from public.reminders_due('2026-03-30 06:00Z') where user_id = '53333333-3333-3333-3333-333333333333'),
  1, 'due again the next morning');

-- Schedule.
select is((select count(*)::int from cron.job where jobname = 'send-reminders' and schedule = '*/15 * * * *'),
  1, 'cron runs every 15 minutes');

-- Deleting the account deletes its devices.
delete from auth.users where id = '51111111-1111-1111-1111-111111111111';
select is((select count(*)::int from public.push_subscriptions where user_id = '51111111-1111-1111-1111-111111111111'),
  0, 'account delete removes its subscriptions');

select * from finish();
rollback;
