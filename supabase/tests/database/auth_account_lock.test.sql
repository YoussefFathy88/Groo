-- Account email and password rules. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

-- The test runner may not act as Supabase Auth. The email rule is therefore copied, with its own
-- condition, to a temporary table and answers to the runner's role there.
create function pg_temp.auth_write(statement text)
returns void
language plpgsql
as $$
begin
  execute statement;
end;
$$;

select is((select count(*) from auth.users where encrypted_password is null or encrypted_password = ''),
  0::bigint, 'existing users have no blank password hashes');

select is(has_function_privilege(role_name, function_name, 'execute'), role_name = 'postgres',
  role_name || ' execute on ' || function_name)
from (values ('postgres'), ('anon'), ('authenticated'), ('service_role'), ('supabase_auth_admin')) as roles(role_name)
cross join (values ('private.reject_auth_email_change()'), ('private.fill_auth_password_hash()')) as functions(function_name);

create temp table account_lock_hashes as
select
  extensions.crypt('signup fixture', extensions.gen_salt('bf', 4)) as signup,
  extensions.crypt('recovery fixture', extensions.gen_salt('bf', 4)) as recovery;

select lives_ok(format($$ select pg_temp.auth_write($write$
  insert into auth.users (id, email, encrypted_password) values
    ('accc0000-0000-0000-0000-000000000001', 'account-lock-email@example.test', %L),
    ('accc0000-0000-0000-0000-000000000002', 'account-lock-google@example.test', null),
    ('accc0000-0000-0000-0000-000000000003', 'account-lock-invite@example.test', '')
  $write$) $$, signup), 'Auth can create users with or without a password')
from account_lock_hashes;

select is((select encrypted_password::text from auth.users where id = 'accc0000-0000-0000-0000-000000000001'),
  (select signup from account_lock_hashes), 'signup keeps the supplied hash exactly');
select matches((select encrypted_password::text from auth.users where id = 'accc0000-0000-0000-0000-000000000002'),
  '^\$2[aby]\$10\$[./A-Za-z0-9]{53}$', 'a null password on insert gets a bcrypt hash at cost 10');
select matches((select encrypted_password::text from auth.users where id = 'accc0000-0000-0000-0000-000000000003'),
  '^\$2[aby]\$10\$[./A-Za-z0-9]{53}$', 'an empty password on insert gets a bcrypt hash at cost 10');

select matches(pg_get_triggerdef(oid), 'CURRENT_USER = ''supabase_auth_admin''', 'the email rule is for Supabase Auth only')
from pg_trigger where tgrelid = 'auth.users'::regclass and tgname = 'groo_auth_email_lock' and tgenabled = 'O';
create temp table lock_users (like auth.users);
insert into lock_users select * from auth.users where id = 'accc0000-0000-0000-0000-000000000001';
do $$
begin
  execute (
    select replace(replace(pg_get_triggerdef(oid), 'ON auth.users', 'ON pg_temp.lock_users'),
      '''supabase_auth_admin''', quote_literal(current_user))
    from pg_trigger where tgrelid = 'auth.users'::regclass and tgname = 'groo_auth_email_lock');
end;
$$;

select throws_ok($$ select pg_temp.auth_write($write$
  update lock_users set email = 'account-lock-other@example.test'
  where id = 'accc0000-0000-0000-0000-000000000001'
  $write$) $$, '42501', 'Changing an account email address through Supabase Auth is disabled.',
  'Auth cannot change the primary email');
select throws_ok($$ select pg_temp.auth_write($write$
  update lock_users set email_change = 'account-lock-other@example.test'
  where id = 'accc0000-0000-0000-0000-000000000001'
  $write$) $$, '42501', 'Changing an account email address through Supabase Auth is disabled.',
  'Auth cannot set a different pending email');
select lives_ok($$ select pg_temp.auth_write($write$
  update lock_users set email = email, email_change = email_change
  where id = 'accc0000-0000-0000-0000-000000000001'
  $write$) $$, 'Auth can retain the same email values');
select lives_ok($$ select pg_temp.auth_write($write$
  update lock_users set email = upper(email), email_change = lower(email)
  where id = 'accc0000-0000-0000-0000-000000000001'
  $write$) $$, 'Auth can change email case and store the same primary address as pending');
select lives_ok($$ select pg_temp.auth_write($write$
  update lock_users set email_change = null where id = 'accc0000-0000-0000-0000-000000000001'
  $write$) $$, 'Auth can clear a pending email to null');

select lives_ok($$
  update auth.users set email = 'account-lock-support@example.test', email_change = 'account-lock-pending@example.test'
  where id = 'accc0000-0000-0000-0000-000000000001'
  $$, 'the SQL editor role can update both email columns');
alter table lock_users disable trigger groo_auth_email_lock;
update lock_users set email_change = 'account-lock-pending@example.test';
alter table lock_users enable trigger groo_auth_email_lock;
select lives_ok($$ select pg_temp.auth_write($write$
  update lock_users set email_change = upper(email_change) where id = 'accc0000-0000-0000-0000-000000000001'
  $write$) $$, 'Auth can change the case of an existing pending email');
select lives_ok($$ select pg_temp.auth_write($write$
  update lock_users set email_change = '' where id = 'accc0000-0000-0000-0000-000000000001'
  $write$) $$, 'Auth can clear a pending email to an empty string');

select lives_ok($$ select pg_temp.auth_write($write$
  update auth.users set last_sign_in_at = now(), updated_at = now() where id = 'accc0000-0000-0000-0000-000000000001'
  $write$) $$, 'Auth can update sign-in timestamps');
select is((select encrypted_password::text from auth.users where id = 'accc0000-0000-0000-0000-000000000001'),
  (select signup from account_lock_hashes), 'email and sign-in updates preserve the password hash');

select lives_ok(format($$ select pg_temp.auth_write($write$
  update auth.users set encrypted_password = %L where id = 'accc0000-0000-0000-0000-000000000002'
  $write$) $$, recovery), 'Auth can set a password during recovery')
from account_lock_hashes;
select is((select encrypted_password::text from auth.users where id = 'accc0000-0000-0000-0000-000000000002'),
  (select recovery from account_lock_hashes), 'recovery keeps the supplied hash exactly');

select lives_ok($$ select pg_temp.auth_write($write$
  update auth.users set encrypted_password = null where id = 'accc0000-0000-0000-0000-000000000002'
  $write$) $$, 'Auth can write a null password value');
select matches((select encrypted_password::text from auth.users where id = 'accc0000-0000-0000-0000-000000000002'),
  '^\$2[aby]\$10\$[./A-Za-z0-9]{53}$', 'a null password on update gets a bcrypt hash at cost 10');
select lives_ok($$
  update auth.users set encrypted_password = '' where id = 'accc0000-0000-0000-0000-000000000003'
  $$, 'a SQL editor write can set an empty password value');
select matches((select encrypted_password::text from auth.users where id = 'accc0000-0000-0000-0000-000000000003'),
  '^\$2[aby]\$10\$[./A-Za-z0-9]{53}$', 'an empty password on update gets a bcrypt hash at cost 10');

select * from finish();
rollback;
