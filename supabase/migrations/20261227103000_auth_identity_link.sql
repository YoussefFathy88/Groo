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

  update auth.users
  set encrypted_password = '',
      email_change = '',
      email_change_token_new = '',
      email_change_token_current = '',
      email_change_confirm_status = 0
  where id = new.user_id;

  delete from auth.one_time_tokens where user_id = new.user_id;
  delete from auth.oauth_authorizations where user_id = new.user_id;
  delete from auth.oauth_consents where user_id = new.user_id;
  -- Device registration locks its session before writing a subscription.
  delete from auth.sessions where user_id = new.user_id;
  delete from public.push_subscriptions where user_id = new.user_id;

  return null;
end;
$$;

revoke execute on function private.on_identity_linked() from public, anon, authenticated;

create trigger on_identity_linked
  after insert on auth.identities
  for each row when (new.provider <> 'email')
  execute function private.on_identity_linked();

create or replace function public.register_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  new_id uuid;
begin
  perform private.refuse_connected_app();
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not exists (
    select 1
    from auth.sessions s
    where s.id = (auth.jwt() ->> 'session_id')::uuid and s.user_id = me
    for key share
  ) then
    raise exception 'session is no longer active' using errcode = '42501';
  end if;
  if not coalesce(private.is_push_endpoint(p_endpoint), false) then
    raise exception 'not a web push endpoint' using errcode = '22023';
  end if;
  -- This browser now belongs to the caller: drop it from whoever had it (maybe the caller).
  -- If the 5-device cap below fails, the whole call rolls back and that row comes back.
  delete from public.push_subscriptions s where s.endpoint = p_endpoint;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (me, p_endpoint, p_p256dh, p_auth) -- the limit trigger still checks max 5 per user
  returning id into new_id;
  return new_id;
end;
$$;
