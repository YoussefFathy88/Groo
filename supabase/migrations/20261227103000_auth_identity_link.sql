-- Reset prior credentials when an external identity is linked.
create function private.on_identity_linked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The first identity on a new account needs no cleanup.
  if not exists (
    select 1 from auth.identities i
    where i.user_id = new.user_id and i.id <> new.id
  ) then
    return null;
  end if;

  delete from auth.identities i
  where i.user_id = new.user_id and i.id <> new.id
    and (i.provider = 'email' or lower(i.email) is distinct from lower(new.email));

  update auth.users set encrypted_password = '' where id = new.user_id;
  delete from auth.one_time_tokens where user_id = new.user_id;
  delete from auth.sessions where user_id = new.user_id;

  return null;
end;
$$;

revoke execute on function private.on_identity_linked() from public, anon, authenticated;

create trigger on_identity_linked
  after insert on auth.identities
  for each row when (new.provider <> 'email')
  execute function private.on_identity_linked();
