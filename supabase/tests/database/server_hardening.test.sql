-- Server hardening (20261129150000): AI token limits, push endpoint hosts, shared browser,
-- reminder privacy, timezone re-baseline. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(51);

create schema scratch;
create table scratch.ids (k text primary key, v text not null);
grant usage on schema scratch to authenticated;
grant all on scratch.ids to authenticated;

insert into auth.users (id, email, raw_user_meta_data) values
  ('61111111-1111-1111-1111-111111111111', 'hard-a@test.dev', '{"full_name":"Amal"}'),
  ('62222222-2222-2222-2222-222222222222', 'hard-b@test.dev', '{"full_name":"Bassem"}'),
  ('63333333-3333-3333-3333-333333333333', 'hard-tz@test.dev', '{}');

insert into public.habits (id, user_id, name, icon, daily_target) values
  ('6aaaaaaa-0000-0000-0000-000000000001', '61111111-1111-1111-1111-111111111111', 'Walk', 'walk', 1);
insert into public.check_ins (habit_id, user_id, local_date, count) values
  ('6aaaaaaa-0000-0000-0000-000000000001', '61111111-1111-1111-1111-111111111111', current_date - 1, 1);
insert into public.tasks (id, user_id, title) values
  ('6ccccccc-0000-0000-0000-000000000001', '61111111-1111-1111-1111-111111111111', 'Call mama');

-- ===== Push endpoint hosts (DB check) ====================================================
select ok(private.is_push_endpoint('https://fcm.googleapis.com/fcm/send/x'), 'FCM is a push service');
select ok(private.is_push_endpoint('https://updates.push.services.mozilla.com/wpush/v2/x'), 'Mozilla subdomain is a push service');
select ok(private.is_push_endpoint('https://wns2-par02p.notify.windows.com/w/?token=x'), 'Windows subdomain is a push service');
select ok(private.is_push_endpoint('https://web.push.apple.com/x'), 'Apple is a push service');

select throws_ok($$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values ('61111111-1111-1111-1111-111111111111', 'https://fcm.googleapis.com.evil.com/x', 'p', 'a') $$,
  '23514', null, 'look-alike host with a push host as prefix is refused');
select throws_ok($$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values ('61111111-1111-1111-1111-111111111111', 'https://evil.com/?fcm.googleapis.com', 'p', 'a') $$,
  '23514', null, 'push host only in the query is refused');
select throws_ok($$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values ('61111111-1111-1111-1111-111111111111', 'https://user@fcm.googleapis.com/x', 'p', 'a') $$,
  '23514', null, 'userinfo is refused');
select throws_ok($$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values ('61111111-1111-1111-1111-111111111111', 'https://fcm.googleapis.com@evil.com/x', 'p', 'a') $$,
  '23514', null, 'push host as userinfo of another host is refused');
select throws_ok($$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values ('61111111-1111-1111-1111-111111111111', 'https://fcm.googleapis.com:8443/x', 'p', 'a') $$,
  '23514', null, 'a port is refused');
select throws_ok($$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values ('61111111-1111-1111-1111-111111111111', E'https://evil.com\\@fcm.googleapis.com/', 'p', 'a') $$,
  '23514', null, 'backslash tricks are refused');
select throws_ok($$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values ('61111111-1111-1111-1111-111111111111', 'https://fcm%2Egoogleapis.com/x', 'p', 'a') $$,
  '23514', null, 'escaped hosts are refused');
select throws_ok($$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values ('61111111-1111-1111-1111-111111111111', 'https://push.services.mozilla.com/x', 'p', 'a') $$,
  '23514', null, 'a suffix domain itself is not a subdomain');
select throws_ok($$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values ('61111111-1111-1111-1111-111111111111', 'https://evilpush.services.mozilla.com/x', 'p', 'a') $$,
  '23514', null, 'suffix match needs the dot');
select throws_ok($$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values ('61111111-1111-1111-1111-111111111111', 'https://169.254.169.254/latest', 'p', 'a') $$,
  '23514', null, 'internal addresses are refused');

-- ===== A and B in one group (app sessions) ===============================================
insert into auth.sessions (id, user_id) values
  ('6aaaaaa0-0000-4000-8000-000000000001', '61111111-1111-1111-1111-111111111111'),
  ('6aaaaaa0-0000-4000-8000-000000000002', '62222222-2222-2222-2222-222222222222');

set local role authenticated;
set local request.jwt.claims = '{"sub":"61111111-1111-1111-1111-111111111111","role":"authenticated","session_id":"6aaaaaa0-0000-4000-8000-000000000001"}';
insert into scratch.ids select 'code', g.invite_code from public.create_group('Squad') g;
update public.profiles set reminder_time = '07:00' where id = '61111111-1111-1111-1111-111111111111';
select public.register_push_subscription('https://fcm.googleapis.com/fcm/send/shared', 'p-a', 'a-a');

select throws_ok($$ select public.register_push_subscription('https://fcm.googleapis.com.evil.com/x', 'p', 'a') $$,
  '22023', null, 'register refuses a look-alike host');
select throws_ok($$ select public.register_push_subscription('https://evil.com/?fcm.googleapis.com', 'p', 'a') $$,
  '22023', null, 'register refuses a push host in the query');
select throws_ok($$ select public.register_push_subscription(null, 'p', 'a') $$,
  '22023', null, 'register refuses a missing endpoint');

set local request.jwt.claims = '{"sub":"62222222-2222-2222-2222-222222222222","role":"authenticated","session_id":"6aaaaaa0-0000-4000-8000-000000000002"}';
select public.join_group((select v from scratch.ids where k = 'code'));

-- Reminder privacy: B sees A's name, never A's reminder settings.
select is((select display_name from public.profiles where id = '61111111-1111-1111-1111-111111111111'),
  'Amal', 'co-member still reads the name');
select throws_ok($$ select reminder_time from public.profiles where id = '61111111-1111-1111-1111-111111111111' $$,
  '42501', null, 'co-member cannot read reminder_time');
select throws_ok($$ select last_reminded_on from public.profiles $$,
  '42501', null, 'co-member cannot read last_reminded_on');
select throws_ok($$ select * from public.profiles $$,
  '42501', null, 'select * on profiles is closed (reminder columns)');
select is(public.get_my_reminder_time(), null, 'B''s own reminder (off), not A''s');

-- Shared browser: B subscribes on the browser A used; it moves to B.
select isnt(public.register_push_subscription('https://fcm.googleapis.com/fcm/send/shared', 'p-b', 'a-b'),
  null, 'B registers the shared browser');
select is((select count(*)::int from public.push_subscriptions), 1, 'B now has the shared browser');

set local request.jwt.claims = '{"sub":"61111111-1111-1111-1111-111111111111","role":"authenticated","session_id":"6aaaaaa0-0000-4000-8000-000000000001"}';
select is((select count(*)::int from public.push_subscriptions), 0, 'A no longer gets pushes on the shared browser');
select is(public.get_my_reminder_time(), '07:00'::time, 'owner reads own reminder time');
select public.register_push_subscription('https://fcm.googleapis.com/fcm/send/a' || n, 'p', 'a')
from generate_series(1, 5) n;

-- A has 5 devices now; taking the shared browser back would be a 6th.
select throws_ok($$ select public.register_push_subscription('https://fcm.googleapis.com/fcm/send/shared', 'p', 'a') $$,
  '54000', null, 'moving a browser still respects the 5-device cap');
reset role;
select is((select user_id from public.push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/shared'),
  '62222222-2222-2222-2222-222222222222'::uuid, 'a refused move leaves the browser with B');
set local role authenticated;

-- ===== A through an OAuth app (client_id claim) ==========================================
set local request.jwt.claims = '{"sub":"61111111-1111-1111-1111-111111111111","role":"authenticated","session_id":"6aaaaaa0-0000-4000-8000-000000000001","client_id":"test-client"}';

-- Devices: closed.
select is((select count(*)::int from public.push_subscriptions), 0, 'AI client: sees no devices');
select throws_ok($$ select public.register_push_subscription('https://fcm.googleapis.com/fcm/send/ai', 'p', 'a') $$,
  '42501', null, 'AI client: cannot register a device');
delete from public.push_subscriptions;

-- Profile: read yes, change no.
select is((select display_name from public.profiles), 'Amal', 'AI client: reads own profile');
update public.profiles set display_name = 'Hacked', timezone = 'Asia/Tokyo', reminder_time = '05:00';
select is(public.get_my_reminder_time(), '07:00'::time, 'AI client: reminder time unchanged');

-- Habits: read yes, add/change/delete no.
select is((select count(*)::int from public.habits), 1, 'AI client: reads own habits');
select throws_ok($$ insert into public.habits (name, icon, daily_target) values ('AI habit', 'star', 1) $$,
  '42501', null, 'AI client: cannot add a habit');
update public.habits set name = 'Renamed', daily_target = 9, archived_at = now();
delete from public.habits;

-- Check-ins: log yes, delete no.
select lives_ok($$ insert into public.check_ins (habit_id, local_date, count)
  values ('6aaaaaaa-0000-0000-0000-000000000001', current_date, 1) $$, 'AI client: can log');
delete from public.check_ins;

-- Tasks: add + edit yes, delete no.
select lives_ok($$ insert into public.tasks (title) values ('From Claude') $$, 'AI client: can add a task');
select lives_ok($$ update public.tasks set title = 'Call mama today', due_date = current_date, done_at = now()
  where id = '6ccccccc-0000-0000-0000-000000000001' $$, 'AI client: can edit and complete a task');
delete from public.tasks;

-- ===== Back in the app: nothing the AI client was refused happened ========================
set local request.jwt.claims = '{"sub":"61111111-1111-1111-1111-111111111111","role":"authenticated","session_id":"6aaaaaa0-0000-4000-8000-000000000001"}';
select is((select count(*)::int from public.push_subscriptions), 5, 'devices untouched by the AI client');
select is((select display_name || '/' || timezone from public.profiles where id = '61111111-1111-1111-1111-111111111111'),
  'Amal/UTC', 'profile untouched by the AI client');
select is((select name || '/' || daily_target || '/' || (archived_at is null)::text from public.habits
  where user_id = '61111111-1111-1111-1111-111111111111'), 'Walk/1/true', 'habit untouched by the AI client');
select is((select count(*)::int from public.check_ins where user_id = '61111111-1111-1111-1111-111111111111'),
  2, 'check-ins kept (and the AI log is there)');
select is((select count(*)::int from public.tasks), 2, 'tasks kept (and the AI task is there)');
select is((select title || '/' || (done_at is not null)::text from public.tasks where id = '6ccccccc-0000-0000-0000-000000000001'),
  'Call mama today/true', 'the AI client''s task edit shows in the app');
select lives_ok($$ select public.register_push_subscription('https://fcm.googleapis.com/fcm/send/a5', 'p', 'a') $$,
  'app session still registers devices');
select lives_ok($$ update public.profiles set display_name = 'Amal F' where id = '61111111-1111-1111-1111-111111111111' $$,
  'app session still edits the profile');
select is((select display_name from public.profiles where id = '61111111-1111-1111-1111-111111111111'),
  'Amal F', 'app profile edit saved');

-- ===== Timezone change re-baselines the reminder (as the server) ===========================
reset role;
-- Zones where it is about noon / 11:00 right now (Etc/GMT-N = UTC+N), so the test never
-- depends on the clock: 00:00 has always passed there, 23:45 is always still ahead.
insert into scratch.ids
select 'noon', case when o > 0 then 'Etc/GMT-' || o when o < 0 then 'Etc/GMT+' || -o else 'Etc/GMT' end
from (select 12 - extract(hour from now() at time zone 'UTC')::int as o) x;
insert into scratch.ids
select 'eleven', case when o > 0 then 'Etc/GMT-' || o when o < 0 then 'Etc/GMT+' || -o else 'Etc/GMT' end
from (select 11 - extract(hour from now() at time zone 'UTC')::int as o) x;

create function scratch.local_today(k text) returns date language sql as
  $$ select (now() at time zone (select v from scratch.ids where ids.k = local_today.k))::date $$;

-- Slot already passed in the new zone: today counts as done (no second reminder).
update public.profiles set timezone = 'UTC', reminder_time = '00:00' where id = '63333333-3333-3333-3333-333333333333';
update public.profiles set last_reminded_on = null where id = '63333333-3333-3333-3333-333333333333';
update public.profiles set timezone = (select v from scratch.ids where k = 'noon') where id = '63333333-3333-3333-3333-333333333333';
select is((select last_reminded_on from public.profiles where id = '63333333-3333-3333-3333-333333333333'),
  scratch.local_today('noon'), 'tz change after the slot passed: no second reminder today');

-- Slot still ahead, already reminded today in the old zone: kept (not sent again).
update public.profiles set reminder_time = '23:45' where id = '63333333-3333-3333-3333-333333333333';
update public.profiles set last_reminded_on = scratch.local_today('noon') where id = '63333333-3333-3333-3333-333333333333';
update public.profiles set timezone = (select v from scratch.ids where k = 'eleven') where id = '63333333-3333-3333-3333-333333333333';
select is((select last_reminded_on from public.profiles where id = '63333333-3333-3333-3333-333333333333'),
  scratch.local_today('noon'), 'tz change before the slot: today''s sent reminder still counts');

-- Old zone's day is after the new local today: moved back, so mornings are not skipped.
update public.profiles set last_reminded_on = scratch.local_today('eleven') + 1 where id = '63333333-3333-3333-3333-333333333333';
update public.profiles set timezone = (select v from scratch.ids where k = 'noon') where id = '63333333-3333-3333-3333-333333333333';
select is((select last_reminded_on from public.profiles where id = '63333333-3333-3333-3333-333333333333'),
  scratch.local_today('noon') - 1, 'tz change never leaves a future day that would skip a reminder');

-- Same zone again (sync with no change): nothing moves.
update public.profiles set last_reminded_on = date '2000-01-01' where id = '63333333-3333-3333-3333-333333333333';
update public.profiles set timezone = timezone where id = '63333333-3333-3333-3333-333333333333';
select is((select last_reminded_on from public.profiles where id = '63333333-3333-3333-3333-333333333333'),
  date '2000-01-01', 'unchanged timezone leaves the baseline alone');

-- Reminder off: a timezone change leaves the baseline alone.
update public.profiles set reminder_time = null where id = '63333333-3333-3333-3333-333333333333';
update public.profiles set timezone = 'UTC' where id = '63333333-3333-3333-3333-333333333333';
select is((select last_reminded_on from public.profiles where id = '63333333-3333-3333-3333-333333333333'),
  date '2000-01-01', 'reminder off: tz change changes nothing');

select * from finish();
rollback;
