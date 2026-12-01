-- Task reminders (2A): column rules, owner only, AI clients, who is due (timezones, window), marking.
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

insert into auth.users (id, email) values
  ('71111111-1111-1111-1111-111111111111', 'trem-a@test.dev'),
  ('72222222-2222-2222-2222-222222222222', 'trem-b@test.dev'),
  ('73333333-3333-3333-3333-333333333333', 'trem-cairo@test.dev');

insert into public.tasks (id, user_id, title, due_date) values
  ('c7000000-0000-0000-0000-000000000001', '71111111-1111-1111-1111-111111111111', 'A task', '2026-03-29'),
  ('c7000000-0000-0000-0000-000000000002', '71111111-1111-1111-1111-111111111111', 'A later', null),
  ('c7000000-0000-0000-0000-000000000003', '72222222-2222-2222-2222-222222222222', 'B task', '2026-03-29');

-- ===== As the owner ========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"71111111-1111-1111-1111-111111111111","role":"authenticated"}';

update public.tasks set remind_at = '09:30' where id = 'c7000000-0000-0000-0000-000000000001';
select is((select remind_at from public.tasks where id = 'c7000000-0000-0000-0000-000000000001'),
  '09:30'::time, 'owner can set a reminder time');
select throws_ok($$ update public.tasks set remind_at = '09:10' where id = 'c7000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'only 15-minute steps');
select throws_ok($$ update public.tasks set remind_at = '09:30:05' where id = 'c7000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'no seconds');
select throws_ok($$ update public.tasks set reminder_sent_at = now() where id = 'c7000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'owner cannot write reminder_sent_at (server only)');

-- No reminder without a day: the trigger clears it (insert and update).
update public.tasks set remind_at = '10:00' where id = 'c7000000-0000-0000-0000-000000000002';
select is((select remind_at from public.tasks where id = 'c7000000-0000-0000-0000-000000000002'),
  null, 'a task without a day keeps no reminder');
insert into public.tasks (id, title, due_date, remind_at)
  values ('c7000000-0000-0000-0000-000000000004', 'New with time', '2026-03-30', '07:00');
select is((select remind_at from public.tasks where id = 'c7000000-0000-0000-0000-000000000004'),
  '07:00'::time, 'owner can add a task with a reminder');
update public.tasks set due_date = null where id = 'c7000000-0000-0000-0000-000000000004';
select is((select remind_at from public.tasks where id = 'c7000000-0000-0000-0000-000000000004'),
  null, 'clearing the day clears the reminder');

-- B's task is invisible and unchangeable for A.
update public.tasks set remind_at = '08:00' where id = 'c7000000-0000-0000-0000-000000000003';
select throws_ok($$ select * from public.task_reminders_due() $$, '42501', null, 'users cannot list due task reminders');
select throws_ok($$ select public.mark_task_reminded(array['c7000000-0000-0000-0000-000000000001'::uuid]) $$,
  '42501', null, 'users cannot mark task reminders');

-- ===== AI client: may set a reminder like any task field (D5A: add / edit tasks) ===============
set local request.jwt.claims = '{"sub":"71111111-1111-1111-1111-111111111111","role":"authenticated","client_id":"test-client"}';
update public.tasks set remind_at = '09:45' where id = 'c7000000-0000-0000-0000-000000000001';
select is((select remind_at from public.tasks where id = 'c7000000-0000-0000-0000-000000000001'),
  '09:45'::time, 'AI client can change the reminder of the owner''s task');
select throws_ok($$ update public.tasks set reminder_sent_at = now() where id = 'c7000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'AI client cannot write reminder_sent_at');
update public.tasks set remind_at = '09:30' where id = 'c7000000-0000-0000-0000-000000000003';

set local role anon;
select throws_ok($$ select * from public.task_reminders_due() $$, '42501', null, 'anon cannot list due task reminders');
select throws_ok($$ update public.tasks set remind_at = '08:00' $$, '42501', null, 'anon cannot set reminders');

-- ===== As the server ===========================================================================
reset role;
select is((select remind_at from public.tasks where id = 'c7000000-0000-0000-0000-000000000003'),
  null, 'A (app or AI client) could not set B''s reminder');

update public.profiles set timezone = 'Europe/Berlin', locale = 'en' where id = '71111111-1111-1111-1111-111111111111';
update public.profiles set timezone = 'Africa/Cairo' where id = '73333333-3333-3333-3333-333333333333';
-- A has a device; the morning reminder stays off (task reminders work without it). Cairo has none.
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values
  ('71111111-1111-1111-1111-111111111111', 'https://fcm.googleapis.com/fcm/send/trem-a', 'p-a', 'a-a');
select is((select reminder_time from public.profiles where id = '71111111-1111-1111-1111-111111111111'),
  null, 'A''s morning reminder is off');

-- A task (Berlin, CEST after the 2026-03-29 DST switch): 09:30 local = 07:30 UTC.
update public.tasks set remind_at = '09:30', due_date = '2026-03-29' where id = 'c7000000-0000-0000-0000-000000000001';
insert into public.tasks (id, user_id, title, due_date, remind_at, done_at, note) values
  ('c7000000-0000-0000-0000-000000000005', '71111111-1111-1111-1111-111111111111', 'Done one', '2026-03-29', '09:30', '2026-03-29 05:00Z', null),
  ('c7000000-0000-0000-0000-000000000006', '71111111-1111-1111-1111-111111111111', 'Secret note', '2026-03-29', '09:30', null, 'never in a push'),
  ('c7000000-0000-0000-0000-000000000007', '73333333-3333-3333-3333-333333333333', 'Cairo, no device', '2026-03-29', '09:30', null, null);

select is((select count(*)::int from public.task_reminders_due('2026-03-29 07:15Z')),
  0, 'not due before its time');
select is((select array_agg(task_id order by title) from public.task_reminders_due('2026-03-29 07:30Z')),
  array['c7000000-0000-0000-0000-000000000001', 'c7000000-0000-0000-0000-000000000006']::uuid[],
  'due at its time: open tasks of users with a device (done no, no device no)');
select is((select title from public.task_reminders_due('2026-03-29 07:30Z') where task_id = 'c7000000-0000-0000-0000-000000000006'),
  'Secret note', 'returns the title only (no note column at all)');
select is((select locale from public.task_reminders_due('2026-03-29 07:30Z') limit 1), 'en', 'returns the owner''s language');
select is((select subscriptions from public.task_reminders_due('2026-03-29 07:30Z') limit 1),
  '[{"endpoint":"https://fcm.googleapis.com/fcm/send/trem-a","p256dh":"p-a","auth":"a-a"}]'::jsonb,
  'includes the owner''s devices');
select is((select count(*)::int from public.task_reminders_due('2026-03-29 09:29Z')),
  2, 'a missed run still catches up within 2 hours');
select is((select count(*)::int from public.task_reminders_due('2026-03-29 09:30Z')),
  0, 'never more than 2 hours late');
select is((select count(*)::int from public.task_reminders_due('2026-03-28 07:30Z')),
  0, 'not on another day');

-- Marking: only tasks whose reminder was reached.
select is(public.mark_task_reminded(array['c7000000-0000-0000-0000-000000000001'::uuid], '2026-03-29 07:30Z'),
  1, 'marks a sent reminder');
select is((select count(*)::int from public.task_reminders_due('2026-03-29 07:45Z')),
  1, 'a sent reminder is not sent again');
select is(public.mark_task_reminded(array['c7000000-0000-0000-0000-000000000006'::uuid], '2026-03-29 07:00Z'),
  0, 'does not mark a reminder whose time is still ahead (moved later meanwhile)');

-- Changing the time or the day sends it again; other edits do not.
update public.tasks set title = 'A task renamed' where id = 'c7000000-0000-0000-0000-000000000001';
select isnt((select reminder_sent_at from public.tasks where id = 'c7000000-0000-0000-0000-000000000001'),
  null, 'renaming keeps the sent mark');
update public.tasks set remind_at = '10:00' where id = 'c7000000-0000-0000-0000-000000000001';
select is((select reminder_sent_at from public.tasks where id = 'c7000000-0000-0000-0000-000000000001'),
  null, 'changing the time clears the sent mark');
select is((select count(*)::int from public.task_reminders_due('2026-03-29 08:00Z') where task_id = 'c7000000-0000-0000-0000-000000000001'),
  1, 'the new time fires');
select public.mark_task_reminded(array['c7000000-0000-0000-0000-000000000001'::uuid], '2026-03-29 08:00Z');
update public.tasks set due_date = '2026-03-30' where id = 'c7000000-0000-0000-0000-000000000001';
select is((select reminder_sent_at from public.tasks where id = 'c7000000-0000-0000-0000-000000000001'),
  null, 'changing the day clears the sent mark');
select is((select count(*)::int from public.task_reminders_due('2026-03-30 08:00Z') where task_id = 'c7000000-0000-0000-0000-000000000001'),
  1, 'fires on the new day');

-- Done tasks never send.
update public.tasks set done_at = '2026-03-30 07:00Z' where id = 'c7000000-0000-0000-0000-000000000001';
select is((select count(*)::int from public.task_reminders_due('2026-03-30 08:00Z') where task_id = 'c7000000-0000-0000-0000-000000000001'),
  0, 'a done task never sends');

-- Last slot of the day across UTC midnight: New York 23:45 EDT on 2026-03-29 = 03:45 UTC on the 30th.
update public.profiles set timezone = 'America/New_York' where id = '73333333-3333-3333-3333-333333333333';
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values
  ('73333333-3333-3333-3333-333333333333', 'https://web.push.apple.com/trem-ny', 'p-ny', 'a-ny');
update public.tasks set remind_at = '23:45' where id = 'c7000000-0000-0000-0000-000000000007';
select is((select count(*)::int from public.task_reminders_due('2026-03-30 03:30Z') where task_id = 'c7000000-0000-0000-0000-000000000007'),
  0, 'New York: 23:30 local is not due yet');
select is((select count(*)::int from public.task_reminders_due('2026-03-30 03:45Z') where task_id = 'c7000000-0000-0000-0000-000000000007'),
  1, 'New York: 23:45 local on its day is due (UTC already the next day)');

-- Bad timezone name falls back to UTC (one broken profile never breaks the run).
update public.profiles set timezone = 'Not/A_Zone' where id = '73333333-3333-3333-3333-333333333333';
select is((select count(*)::int from public.task_reminders_due('2026-03-29 23:45Z') where task_id = 'c7000000-0000-0000-0000-000000000007'),
  1, 'a broken timezone falls back to UTC');

-- Constraint as a last guard (the trigger clears it first on normal writes).
select throws_ok($$ alter table public.tasks disable trigger tasks_reminder_reset;
  update public.tasks set due_date = null where id = 'c7000000-0000-0000-0000-000000000007' $$,
  '23514', null, 'the DB refuses a reminder without a day');

select * from finish();
rollback;
