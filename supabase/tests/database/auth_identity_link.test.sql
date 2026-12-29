-- Auth identity linking and credential cleanup.
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

insert into auth.users (id, email, encrypted_password, raw_user_meta_data) values
  ('11900000-0000-4000-8000-000000000001', 'new@example.test', null, '{"full_name":"Google Display Name"}'),
  ('11900000-0000-4000-8000-000000000002', 'linked@example.test', 'original-password-fixture', '{}'),
  ('11900000-0000-4000-8000-000000000003', 'other@example.test', 'other-password-fixture', '{}');

-- Give the first identity a clean account and seed an existing account with prior identities.
insert into auth.identities (user_id, provider, provider_id, identity_data) values
  ('11900000-0000-4000-8000-000000000001', 'google', 'google-new', '{"sub":"google-new","email":"new@example.test"}'),
  ('11900000-0000-4000-8000-000000000002', 'google', 'google-old', '{"sub":"google-old","email":"old@example.test"}');

insert into auth.identities (user_id, provider, provider_id, identity_data) values
  ('11900000-0000-4000-8000-000000000002', 'email', '11900000-0000-4000-8000-000000000002', '{"email":"linked@example.test"}'),
  ('11900000-0000-4000-8000-000000000003', 'email', '11900000-0000-4000-8000-000000000003', '{"email":"other@example.test"}');

select matches((select encrypted_password::text from auth.users where id = '11900000-0000-4000-8000-000000000001'),
  '^\$2[aby]\$10\$', 'an account without a password holds an unknown one');
select results_eq(
  $$select provider_id from auth.identities where user_id = '11900000-0000-4000-8000-000000000001'$$,
  $$values ('google-new'::text)$$, 'first Google identity is retained');
select is((select display_name from public.profiles where id = '11900000-0000-4000-8000-000000000001'),
  'Google Display Name', 'new Google user gets a profile with their name');

insert into auth.sessions (id, user_id) values
  ('11910000-0000-4000-8000-000000000002', '11900000-0000-4000-8000-000000000002'),
  ('11910000-0000-4000-8000-000000000003', '11900000-0000-4000-8000-000000000003');
insert into auth.refresh_tokens (token, user_id, session_id) values
  ('link-refresh-fixture', '11900000-0000-4000-8000-000000000002', '11910000-0000-4000-8000-000000000002'),
  ('other-refresh-fixture', '11900000-0000-4000-8000-000000000003', '11910000-0000-4000-8000-000000000003');
insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to) values
  ('11920000-0000-4000-8000-000000000002', '11900000-0000-4000-8000-000000000002', 'recovery_token', 'link-token-fixture', 'linked@example.test'),
  ('11920000-0000-4000-8000-000000000003', '11900000-0000-4000-8000-000000000003', 'recovery_token', 'other-token-fixture', 'other@example.test');

update auth.users
set email_change = 'pending@example.test',
    email_change_token_new = 'email-new-fixture',
    email_change_token_current = 'email-current-fixture',
    email_change_confirm_status = 1
where id = '11900000-0000-4000-8000-000000000002';

update auth.users
set email_change = 'other-pending@example.test',
    email_change_token_new = 'other-email-new-fixture',
    email_change_token_current = 'other-email-current-fixture',
    email_change_confirm_status = 1
where id = '11900000-0000-4000-8000-000000000003';

insert into auth.oauth_clients (
  id, registration_type, redirect_uris, grant_types, client_type, token_endpoint_auth_method
) values ('11930000-0000-4000-8000-000000000001', 'manual', 'https://client.example.test/callback',
  'authorization_code', 'public', 'none');
insert into auth.oauth_authorizations (
  id, authorization_id, client_id, user_id, redirect_uri, scope, state, status
) values
  ('11940000-0000-4000-8000-000000000002', 'linked-authorization', '11930000-0000-4000-8000-000000000001',
    '11900000-0000-4000-8000-000000000002', 'https://client.example.test/callback', 'openid', 'linked-state', 'approved'),
  ('11940000-0000-4000-8000-000000000003', 'other-authorization', '11930000-0000-4000-8000-000000000001',
    '11900000-0000-4000-8000-000000000003', 'https://client.example.test/callback', 'openid', 'other-state', 'approved');
insert into auth.oauth_consents (id, user_id, client_id, scopes) values
  ('11950000-0000-4000-8000-000000000002', '11900000-0000-4000-8000-000000000002', '11930000-0000-4000-8000-000000000001', 'openid'),
  ('11950000-0000-4000-8000-000000000003', '11900000-0000-4000-8000-000000000003', '11930000-0000-4000-8000-000000000001', 'openid');

insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
values ('11900000-0000-4000-8000-000000000003', 'https://fcm.googleapis.com/fcm/send/identity-other', 'key-fixture', 'auth-fixture');

set local role authenticated;
set local request.jwt.claims = '{"sub":"11900000-0000-4000-8000-000000000002","role":"authenticated","session_id":"11910000-0000-4000-8000-000000000002"}';
select isnt(public.register_push_subscription('https://fcm.googleapis.com/fcm/send/identity-linked', 'key-fixture', 'auth-fixture'),
  null, 'device registration succeeds with an active session');
reset role;

select is((select encrypted_password from auth.users where id = '11900000-0000-4000-8000-000000000002'),
  'original-password-fixture'::varchar, 'the account has its prior password before linking');
select results_eq(
  $$select provider_id from auth.identities where user_id = '11900000-0000-4000-8000-000000000002' order by provider$$,
  $$values ('11900000-0000-4000-8000-000000000002'::text), ('google-old'::text)$$,
  'the account has both prior identities before linking');

insert into auth.identities (user_id, provider, provider_id, identity_data) values
  ('11900000-0000-4000-8000-000000000002', 'google', 'google-linked', '{"sub":"google-linked","email":"linked@example.test"}');

select matches((select encrypted_password::text from auth.users where id = '11900000-0000-4000-8000-000000000002'),
  '^\$2[aby]\$10\$', 'linking replaces the prior password with an unknown one');
select is_empty($$select 1 from auth.sessions where user_id = '11900000-0000-4000-8000-000000000002'$$, 'linking removes prior sessions');
select is_empty($$select 1 from auth.refresh_tokens where session_id = '11910000-0000-4000-8000-000000000002'$$, 'session removal cascades to refresh tokens');
select is_empty($$select 1 from auth.one_time_tokens where user_id = '11900000-0000-4000-8000-000000000002'$$, 'linking removes outstanding one-time tokens');
select results_eq(
  $$select provider_id from auth.identities where user_id = '11900000-0000-4000-8000-000000000002'$$,
  $$values ('google-linked'::text)$$, 'linking keeps Google and removes the email and stale Google identities');

select is_empty($$select 1 from auth.oauth_authorizations where user_id = '11900000-0000-4000-8000-000000000002'$$,
  'linking removes prior OAuth authorizations');
select is_empty($$select 1 from auth.oauth_consents where user_id = '11900000-0000-4000-8000-000000000002'$$,
  'linking removes saved OAuth consents');
select is_empty($$select 1 from public.push_subscriptions where user_id = '11900000-0000-4000-8000-000000000002'$$,
  'linking removes prior reminder devices');
select ok((select email_change = '' and email_change_token_new = '' and email_change_token_current = ''
    and email_change_confirm_status = 0 from auth.users where id = '11900000-0000-4000-8000-000000000002'),
  'linking clears pending email change fields');

set local role authenticated;
set local request.jwt.claims = '{"sub":"11900000-0000-4000-8000-000000000002","role":"authenticated","session_id":"11910000-0000-4000-8000-000000000002"}';
select throws_ok(
  $$select public.register_push_subscription('https://fcm.googleapis.com/fcm/send/identity-linked', 'key-fixture', 'auth-fixture')$$,
  '42501', 'session is no longer active', 'device registration requires the session to still exist');
set local request.jwt.claims = '{"sub":"11900000-0000-4000-8000-000000000002","role":"authenticated","session_id":"11910000-0000-4000-8000-000000000003"}';
select throws_ok(
  $$select public.register_push_subscription('https://fcm.googleapis.com/fcm/send/identity-linked', 'key-fixture', 'auth-fixture')$$,
  '42501', 'session is no longer active', 'device registration requires a session owned by the user');
set local request.jwt.claims = '{"sub":"11900000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_ok(
  $$select public.register_push_subscription('https://fcm.googleapis.com/fcm/send/identity-linked', 'key-fixture', 'auth-fixture')$$,
  '42501', 'session is no longer active', 'device registration requires a session claim');
reset role;

select is((select encrypted_password from auth.users where id = '11900000-0000-4000-8000-000000000003'),
  'other-password-fixture'::varchar, 'another account keeps its password');
select isnt_empty($$select 1 from auth.identities where user_id = '11900000-0000-4000-8000-000000000003' and provider = 'email'$$, 'another account keeps its identity');
select isnt_empty($$select 1 from auth.sessions where id = '11910000-0000-4000-8000-000000000003'$$, 'another account keeps its session');
select isnt_empty($$select 1 from auth.refresh_tokens where session_id = '11910000-0000-4000-8000-000000000003'$$, 'another account keeps its refresh token');
select isnt_empty($$select 1 from auth.one_time_tokens where id = '11920000-0000-4000-8000-000000000003'$$, 'another account keeps its one-time token');

select isnt_empty($$select 1 from auth.oauth_authorizations where user_id = '11900000-0000-4000-8000-000000000003'$$,
  'another account keeps its OAuth authorization');
select isnt_empty($$select 1 from auth.oauth_consents where user_id = '11900000-0000-4000-8000-000000000003'$$,
  'another account keeps its OAuth consent');
select isnt_empty($$select 1 from public.push_subscriptions where user_id = '11900000-0000-4000-8000-000000000003'$$,
  'another account keeps its reminder device');
select ok((select email_change = 'other-pending@example.test' and email_change_token_new = 'other-email-new-fixture'
    and email_change_token_current = 'other-email-current-fixture' and email_change_confirm_status = 1
  from auth.users where id = '11900000-0000-4000-8000-000000000003'),
  'another account keeps its pending email change');

-- Restoring email credentials preserves the Google identity and the current session.
update auth.users set encrypted_password = 'new-password-fixture' where id = '11900000-0000-4000-8000-000000000002';
insert into auth.sessions (id, user_id) values ('11910000-0000-4000-8000-000000000004', '11900000-0000-4000-8000-000000000002');
insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to) values
  ('11920000-0000-4000-8000-000000000002', '11900000-0000-4000-8000-000000000002', 'recovery_token', 'new-token-fixture', 'linked@example.test');
insert into auth.identities (user_id, provider, provider_id, identity_data) values
  ('11900000-0000-4000-8000-000000000002', 'email', '11900000-0000-4000-8000-000000000002', '{"email":"linked@example.test"}');

select results_eq(
  $$select provider from auth.identities where user_id = '11900000-0000-4000-8000-000000000002' order by provider$$,
  $$values ('email'::text), ('google'::text)$$, 'adding an email identity keeps both identities');
select is((select encrypted_password from auth.users where id = '11900000-0000-4000-8000-000000000002'),
  'new-password-fixture'::varchar, 'adding an email identity keeps the new password');
select ok(
  exists (select 1 from auth.sessions where id = '11910000-0000-4000-8000-000000000004')
  and exists (select 1 from auth.one_time_tokens where id = '11920000-0000-4000-8000-000000000002'),
  'adding an email identity preserves the current session and one-time token');

set local role authenticated;
set local request.jwt.claims = '{"sub":"11900000-0000-4000-8000-000000000002","role":"authenticated","session_id":"11910000-0000-4000-8000-000000000004"}';
select isnt(public.register_push_subscription('https://fcm.googleapis.com/fcm/send/identity-linked', 'key-fixture', 'auth-fixture'),
  null, 'device registration succeeds again with a new session');
reset role;

select ok(not has_function_privilege('anon', 'private.on_identity_linked()', 'EXECUTE'), 'anon cannot execute the trigger function');
select ok(not has_function_privilege('authenticated', 'private.on_identity_linked()', 'EXECUTE'), 'authenticated cannot execute the trigger function');

select * from finish();
rollback;
