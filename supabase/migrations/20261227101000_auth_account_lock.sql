set lock_timeout = '5s';

create function private.reject_auth_email_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Changing an account email address through Supabase Auth is disabled.'
    using errcode = '42501';
end;
$$;
revoke execute on function private.reject_auth_email_change()
  from public, anon, authenticated, service_role, supabase_auth_admin;

-- The role in the trigger condition is the database role executing the update.
create trigger groo_auth_email_lock
  after update of email, email_change on auth.users
  for each row
  when (
    current_user = 'supabase_auth_admin'
    and (
      pg_catalog.lower(new.email) is distinct from pg_catalog.lower(old.email)
      or (
        nullif(new.email_change, '') is not null
        and pg_catalog.lower(new.email_change) is distinct from pg_catalog.lower(old.email_change)
        and pg_catalog.lower(new.email_change) is distinct from pg_catalog.lower(old.email)
      )
    )
  )
  execute function private.reject_auth_email_change();

-- Use the function owner's access to pgcrypto for the generated password hash.
create function private.fill_auth_password_hash()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.encrypted_password := extensions.crypt(
    pg_catalog.encode(extensions.gen_random_bytes(32), 'hex'),
    extensions.gen_salt('bf', 10)
  );
  return new;
end;
$$;
revoke execute on function private.fill_auth_password_hash()
  from public, anon, authenticated, service_role, supabase_auth_admin;

create trigger groo_auth_password_hash
  before insert or update of encrypted_password on auth.users
  for each row
  when (new.encrypted_password is null or new.encrypted_password = '')
  execute function private.fill_auth_password_hash();

-- Apply the same password trigger to existing rows with blank hashes.
update auth.users
set encrypted_password = encrypted_password
where encrypted_password is null or encrypted_password = '';

reset lock_timeout;
