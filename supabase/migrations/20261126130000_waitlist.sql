-- Slice 5: waitlist for the Android / iPhone apps (landing page).
-- Nobody can read this table from the app. People join only through join_waitlist().
-- Note: no rate limiting here (the free plan has none for RPCs). Add a Cloudflare rule or
-- Turnstile before the audience test if spam shows up.

create table public.waitlist (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email) and char_length(email) <= 254),
  locale text not null default 'ar' check (locale in ('ar', 'en')),
  source text not null default 'landing' check (char_length(source) <= 40),
  created_at timestamptz not null default now()
);

alter table public.waitlist enable row level security;
-- No policies on purpose: with RLS on and no policy, direct access is denied for everyone.
revoke all on public.waitlist from public, anon, authenticated;

-- Join the waitlist. Idempotent: a duplicate email is a silent success (no "already signed up" leak).
create function public.join_waitlist(p_email text, p_locale text default 'ar', p_source text default 'landing')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if char_length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$' then
    raise exception 'invalid email' using errcode = '22023';
  end if;

  insert into public.waitlist (email, locale, source)
  values (
    v_email,
    case when p_locale in ('ar', 'en') then p_locale else 'ar' end,
    left(coalesce(nullif(btrim(p_source), ''), 'landing'), 40)
  )
  on conflict (email) do nothing;
end;
$$;

revoke execute on function public.join_waitlist(text, text, text) from public;
grant execute on function public.join_waitlist(text, text, text) to anon, authenticated;
