-- Waitlist abuse protection (Gate, decided 2026-11-26; built 2026-11-29).
--  * The app no longer writes to the waitlist. Only the Edge Function `join-waitlist` does,
--    with the service role, after Cloudflare Turnstile said "human".
--  * Double opt-in: a row is only a real signup once its confirmation link was opened
--    (confirmed_at). We store only the SHA-256 of the link's token, never the token.
--  * Rate limits: max 5 tries per IP per hour, max 3 per email per hour and 5 per day.
--    The IP is hashed (with a secret salt) inside the function; the DB never sees it.
--  * pg_cron, daily: unconfirmed rows 7 days after their last email are deleted, so we never
--    email someone who did not confirm. Rate-limit rows are kept for 1 day only.
--  * Rows from before this migration (no token) are kept as they are and never emailed by
--    this flow; they get a confirmation email only if they join again themselves.

-- 1. Columns ---------------------------------------------------------------------------------
alter table public.waitlist
  add column confirmed_at timestamptz,
  add column confirm_token_hash text unique check (confirm_token_hash ~ '^[0-9a-f]{64}$'),
  add column confirm_sent_at timestamptz;

-- The cleanup job looks for old unconfirmed rows.
create index waitlist_unconfirmed_sent_idx on public.waitlist (confirm_sent_at)
  where confirmed_at is null;

-- 2. Rate-limit log (private schema: not reachable through the Data API) ------------------
create table private.waitlist_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null check (char_length(ip_hash) <= 128),
  email text not null check (char_length(email) <= 254),
  created_at timestamptz not null default now()
);
create index waitlist_attempts_ip_idx on private.waitlist_attempts (ip_hash, created_at);
create index waitlist_attempts_email_idx on private.waitlist_attempts (email, created_at);
alter table private.waitlist_attempts enable row level security;
revoke all on private.waitlist_attempts from public, anon, authenticated;

-- 3. The old public RPC is gone: nobody can join without the function's checks -----------
drop function public.join_waitlist(text, text, text);

-- 4. Request: rate-limit, then store a fresh token hash. Returns what the function should do:
--    'send'         email the confirmation link (new token stored)
--    'confirmed'    already on the list: no email, silent success
--    'rate_limited' too many tries: no email
create function public.waitlist_request(
  p_email text,
  p_locale text,
  p_source text,
  p_ip_hash text,
  p_token text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_ip text := left(coalesce(nullif(btrim(p_ip_hash), ''), 'unknown'), 128);
  v_confirmed timestamptz;
begin
  if char_length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$' then
    raise exception 'invalid email' using errcode = '22023';
  end if;
  if p_token is null or char_length(p_token) < 32 or char_length(p_token) > 128 then
    raise exception 'invalid token' using errcode = '22023';
  end if;

  -- Rate limits count every try, also the refused ones.
  if (select count(*) from private.waitlist_attempts
        where ip_hash = v_ip and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from private.waitlist_attempts
        where email = v_email and created_at > now() - interval '1 hour') >= 3
     or (select count(*) from private.waitlist_attempts
        where email = v_email and created_at > now() - interval '1 day') >= 5 then
    insert into private.waitlist_attempts (ip_hash, email) values (v_ip, v_email);
    return 'rate_limited';
  end if;
  insert into private.waitlist_attempts (ip_hash, email) values (v_ip, v_email);

  select confirmed_at into v_confirmed from public.waitlist where email = v_email;
  if v_confirmed is not null then
    return 'confirmed';
  end if;

  insert into public.waitlist (email, locale, source, confirm_token_hash, confirm_sent_at)
  values (
    v_email,
    case when p_locale in ('ar', 'en') then p_locale else 'ar' end,
    left(coalesce(nullif(btrim(p_source), ''), 'landing'), 40),
    encode(sha256(convert_to(p_token, 'UTF8')), 'hex'),
    now()
  )
  on conflict (email) do update
    set confirm_token_hash = excluded.confirm_token_hash,
        confirm_sent_at = excluded.confirm_sent_at,
        locale = excluded.locale;
  return 'send';
end;
$$;

-- 5. Confirm: the link's token. Returns 'confirmed' (just now), 'already', or 'invalid'.
--    A link works for 7 days (after that the row is deleted anyway). Only the newest link works.
create function public.waitlist_confirm(p_token text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_row public.waitlist%rowtype;
begin
  if p_token is null or char_length(p_token) < 32 or char_length(p_token) > 128 then
    return 'invalid';
  end if;
  v_hash := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  select * into v_row from public.waitlist where confirm_token_hash = v_hash;
  if not found then
    return 'invalid';
  end if;
  if v_row.confirmed_at is not null then
    return 'already';
  end if;
  if v_row.confirm_sent_at < now() - interval '7 days' then
    return 'invalid';
  end if;
  update public.waitlist set confirmed_at = now() where id = v_row.id;
  return 'confirmed';
end;
$$;

-- Only the Edge Function (service role) may call these.
revoke execute on function public.waitlist_request(text, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.waitlist_confirm(text) from public, anon, authenticated;
grant execute on function public.waitlist_request(text, text, text, text, text) to service_role;
grant execute on function public.waitlist_confirm(text) to service_role;

-- 6. Daily cleanup --------------------------------------------------------------------------
create function private.cleanup_waitlist()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.waitlist
    where confirmed_at is null
      and confirm_sent_at is not null
      and confirm_sent_at < now() - interval '7 days';
  delete from private.waitlist_attempts where created_at < now() - interval '1 day';
$$;
revoke execute on function private.cleanup_waitlist() from public, anon, authenticated;

create extension if not exists pg_cron; -- already on since the reminders migration
select cron.schedule('waitlist-cleanup', '17 3 * * *', 'select private.cleanup_waitlist()');
