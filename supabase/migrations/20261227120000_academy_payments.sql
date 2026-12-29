-- Groo Academy payments: price and InstaPay settings, coupons, payments, private receipts.
-- The money moves outside the site (InstaPay, refunds too); the database only records it and opens
-- or closes the course. It computes every amount: the browser sends a coupon code, never a price.
-- Tables are reached only through the academy_* functions. All of them refuse AI clients
-- (tokens with a client_id claim).
-- Errors the site handles (P0001): checkout_closed, not_found, already_open, already_pending,
-- invalid_coupon, price_changed, invalid_reference, invalid_receipt, not_pending, not_approved,
-- invalid_reason, invalid_value, not_ready. DETAIL says more where it helps.
-- This repo is public: never put a real payment address, name or student in this file or its tests.

set lock_timeout = '5s';

-- Settings -----------------------------------------------------------------------------------
alter table public.academy_settings
  add column price_egp integer not null default 1500 check (price_egp between 1 and 100000),
  add column instapay_address text check (char_length(instapay_address) between 1 and 100),
  add column instapay_name text check (char_length(instapay_name) between 1 and 100),
  add column checkout_open boolean not null default false,
  -- Never open with nowhere to send the money.
  add constraint academy_settings_checkout_ready
    check (not checkout_open or (instapay_address is not null and instapay_name is not null));

-- Coupons ------------------------------------------------------------------------------------
create table public.academy_coupons (
  code text primary key check (code ~ '^[A-Z0-9-]{3,30}$'),
  price_egp integer not null check (price_egp between 1 and 100000),
  -- Null = no limit. Pending and approved payments use one up.
  max_uses integer check (max_uses between 1 and 100000),
  -- Last day it works, Cairo time. Null = no end.
  ends_on date check (isfinite(ends_on)),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
comment on table public.academy_coupons is
  'Coupons: a fixed price in EGP. Stopped with active = false, never deleted.';

-- Payments -----------------------------------------------------------------------------------
-- What one transfer reference looks like to the duplicate check: Latin digits, no spaces or signs.
create function private.academy_reference_key(p_reference text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(
    upper(translate(p_reference, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789')),
    '[^0-9A-Z]', '', 'g');
$$;
-- Only the digits of it, so that "IPN 1234567890" and "1234567890" are seen as one transfer.
create function private.academy_reference_digits(p_reference text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(private.academy_reference_key(p_reference), '[^0-9]', '', 'g');
$$;
-- The separate numbers of it, 6 digits or more, split at letters and spaces: "Ref 1234567890 1500"
-- still holds 1234567890.
create function private.academy_reference_groups(p_reference text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(distinct n), '{}')
  from (
    select regexp_replace(part, '[^0-9]', '', 'g') as n
    from regexp_split_to_table(
      translate(p_reference, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'),
      '[[:alpha:][:space:]\u00a0\u2007\u202f]+') as part
  ) x
  where length(n) >= 6;
$$;

create table public.academy_payments (
  id uuid primary key default gen_random_uuid(),
  -- A money record: deleting the account is refused until its payments and receipts are handled.
  user_id uuid not null references public.profiles (id) on delete restrict,
  course_key text not null
    check (char_length(course_key) <= 40 and course_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  list_price_egp integer not null check (list_price_egp >= 1),
  amount_egp integer not null check (amount_egp between 1 and list_price_egp),
  coupon_code text references public.academy_coupons (code),
  -- The InstaPay transfer reference as the student typed it.
  reference text not null check (char_length(reference) between 4 and 64),
  -- Kept ready for the duplicate check and the search.
  reference_key text not null generated always as (private.academy_reference_key(reference)) stored,
  reference_digits text not null generated always as (private.academy_reference_digits(reference)) stored,
  reference_groups text[] not null generated always as (private.academy_reference_groups(reference)) stored,
  -- The InstaPay address the student's page showed. Sent by the browser: only ever shown to the admin.
  shown_address text check (char_length(shown_address) between 1 and 100),
  -- Object name in the academy-receipts bucket: <user id>/<file>.
  receipt_path text not null unique check (char_length(receipt_path) <= 200),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'refunded')),
  reason text check (char_length(reason) between 1 and 500),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.profiles (id) on delete set null,
  refunded_at timestamptz,
  refunded_by uuid references public.profiles (id) on delete set null,
  -- When each email left; null = not sent.
  received_email_at timestamptz,
  admin_email_at timestamptz,
  opened_email_at timestamptz,
  rejected_email_at timestamptz,
  check ((status = 'pending') = (decided_at is null)),
  check ((status = 'rejected') = (reason is not null)),
  check ((status = 'refunded') = (refunded_at is not null))
);
comment on table public.academy_payments is
  'One row per transfer a student reported. Reached only through the academy_* functions.';

create unique index academy_payments_one_pending_idx
  on public.academy_payments (user_id, course_key) where status = 'pending';
create index academy_payments_user_course_idx
  on public.academy_payments (user_id, course_key, created_at desc);
create index academy_payments_coupon_idx
  on public.academy_payments (coupon_code) where status in ('pending', 'approved');
-- For the duplicate check.
create index academy_payments_reference_key_idx on public.academy_payments (reference_key);
create index academy_payments_reference_digits_idx on public.academy_payments (reference_digits);
create index academy_payments_reference_length_idx on public.academy_payments ((length(reference_digits)));
create index academy_payments_reference_groups_idx on public.academy_payments using gin (reference_groups)
  with (fastupdate = off); -- few writes, and the duplicate check must never read a waiting list
create index academy_payments_status_idx on public.academy_payments (status, created_at desc);

-- RLS on and no policies: nothing for anon or authenticated, even if a grant slips in later.
alter table public.academy_coupons enable row level security;
alter table public.academy_payments enable row level security;
revoke all on public.academy_coupons, public.academy_payments
  from public, anon, authenticated, service_role;

-- Receipts -----------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('academy-receipts', 'academy-receipts', false, 5242880,
  array['image/jpeg', 'image/png', 'image/webp']);

-- The most receipt files one folder (one student) can hold.
create function private.academy_receipt_limit()
returns integer
language sql
immutable
set search_path = ''
as $$ select 10 $$;
revoke execute on function private.academy_receipt_limit() from public, anon, authenticated, service_role;

-- For the upload policy: checkout is open and the caller's folder is not full. This is the early
-- refusal only; the trigger below is the hard limit. Signed-in users may run it (the policy runs as
-- them); the API does not serve schema private.
create function private.academy_may_upload_receipt()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.academy_settings s where s.checkout_open)
    and (select count(*) from storage.objects o
      where o.bucket_id = 'academy-receipts'
        and starts_with(o.name, auth.uid()::text || '/')) < private.academy_receipt_limit();
$$;
revoke execute on function private.academy_may_upload_receipt() from public, anon, service_role;
grant execute on function private.academy_may_upload_receipt() to authenticated;

-- The hard limit. The policy above is checked before the file is stored, so uploads sent together all
-- pass it, and signed upload links skip it. Here the inserts of one folder take turns.
create function private.academy_receipt_limit_guard()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_folder text := split_part(new.name, '/', 1);
begin
  perform pg_advisory_xact_lock(hashtextextended('academy_receipts:' || v_folder, 0));
  -- An upsert of a file that is already there adds nothing.
  if exists (select 1 from storage.objects o
      where o.bucket_id = new.bucket_id and o.name = new.name) then
    return new;
  end if;
  if (select count(*) from storage.objects o
      where o.bucket_id = new.bucket_id
        and starts_with(o.name, v_folder || '/')) >= private.academy_receipt_limit() then
    raise exception 'too many receipt files' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function private.academy_receipt_limit_guard()
  from public, anon, authenticated, service_role;

create trigger academy_receipt_limit
  before insert on storage.objects
  for each row
  when (new.bucket_id = 'academy-receipts')
  execute function private.academy_receipt_limit_guard();

-- No update or delete policy: a receipt cannot be replaced after it was sent.
create policy "academy receipts: students add to their own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'academy-receipts'
    and (select auth.jwt() ->> 'client_id') is null
    and (select private.academy_may_upload_receipt())
    and name ~ ('^' || (select auth.uid())::text || '/[A-Za-z0-9_-]{1,80}\.(jpg|jpeg|png|webp)$')
  );

create policy "academy receipts: only admins read"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'academy-receipts' and (select public.is_admin()));

-- Helpers (schema private: not served by the API) --------------------------------------------
-- Makes everything that decides about one student and course wait its turn.
create function private.academy_payment_lock(p_user uuid, p_course_key text)
returns void
language sql
volatile
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('academy_payment:' || p_user || ':' || p_course_key, 0));
$$;

-- Null when the coupon works today, else why not.
create function private.academy_coupon_problem(p_code text)
returns text
language sql
volatile
set search_path = ''
as $$
  select coalesce((
    select case
      when not c.active then 'inactive'
      when c.ends_on < (now() at time zone 'Africa/Cairo')::date then 'expired'
      when c.max_uses <= (select count(*) from public.academy_payments p
        where p.coupon_code = c.code and p.status in ('pending', 'approved')) then 'used_up'
      else 'ok'
    end
    from public.academy_coupons c where c.code = p_code
  ), 'unknown');
$$;

-- A new reference and an approval take turns (held to the end of the transaction): an approval never
-- misses a payment that is being sent at the same moment.
create function private.academy_reference_lock()
returns void
language sql
volatile
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('academy_references', 0));
$$;

-- Other payments that look like the same transfer: the same reference, or a number of one (all its
-- digits, or one of its groups, 6 or more) inside the other's digits. The student's own rejected tries
-- do not count. ids and total: all of them. others: at most 3 to show, approved first.
create function private.academy_same_transfer(p public.academy_payments)
returns jsonb
language plpgsql
stable
set search_path = ''
-- One plan for every value: planning again for each payment of the list costs more than the lookups.
set plan_cache_mode = force_generic_plan
as $$
declare
  v_id uuid := p.id;
  v_user uuid := p.user_id;
  v_key text := p.reference_key;
  v_digits text := p.reference_digits;
  v_length integer := length(p.reference_digits);
  -- This payment's numbers: all its digits, and each group.
  v_numbers text[] := array(
    select distinct n from unnest(p.reference_groups || p.reference_digits) n where length(n) >= 6);
  v_shortest integer := (select min(length(n)) from unnest(v_numbers) n);
  -- Every run of 6 or more digits inside this reference: another number equal to such a run is inside it.
  -- Looked up by index, so the list does not compare every payment with every other.
  v_runs text[] := array(
    select distinct substr(v_digits, i, n)
    from generate_series(6, v_length) n, generate_series(1, v_length - n + 1) i);
begin
  return (
    with found as materialized (
      select d.id, d.user_id, d.status, d.created_at, d.amount_egp
      -- Separate lookups, each by its index; union keeps a payment once.
      from (
        select k.id, k.user_id, k.status, k.created_at, k.amount_egp from public.academy_payments k where k.reference_key = v_key
        union
        select r.id, r.user_id, r.status, r.created_at, r.amount_egp from public.academy_payments r where r.reference_digits = any(v_runs)
        union
        select g.id, g.user_id, g.status, g.created_at, g.amount_egp from public.academy_payments g where g.reference_groups && v_runs
        union
        -- One of these numbers inside a longer one.
        select l.id, l.user_id, l.status, l.created_at, l.amount_egp from public.academy_payments l
        where length(l.reference_digits) between v_shortest + 1 and 64
          and exists (select 1 from unnest(v_numbers) n where strpos(l.reference_digits, n) > 0)
      ) d
      where d.id <> v_id
        and (d.user_id <> v_user or d.status <> 'rejected')
    )
    select jsonb_build_object(
      'total', (select count(*) from found),
      'ids', coalesce((select jsonb_agg(f.id) from found f), '[]'::jsonb),
      'others', coalesce((
        select jsonb_agg(jsonb_build_object('id', x.id, 'name', pr.display_name, 'email', u.email,
            'status', x.status, 'created_at', x.created_at, 'amount_egp', x.amount_egp)
          order by x.status = 'approved' desc, x.created_at desc)
        from (select * from found f order by f.status = 'approved' desc, f.created_at desc limit 3) x
        join public.profiles pr on pr.id = x.user_id
        join auth.users u on u.id = x.user_id), '[]'::jsonb))
  );
end;
$$;

-- Which payments the admin list shows, at most 500: waiting ones oldest first (the oldest is never the
-- one cut off), everything else newest first. A search looks in name, email and id, takes every sign as
-- written, and in the reference, where both sides lose their spaces and signs.
create function private.academy_payments_to_show(p_status text, p_search text)
returns setof public.academy_payments
language sql
stable
set search_path = ''
as $$
  select p.*
  from public.academy_payments p
  join public.profiles pr on pr.id = p.user_id
  join auth.users u on u.id = p.user_id
  cross join (select left(btrim(coalesce(p_search, '')), 100) as q) s
  where (p_status is null or p.status = p_status)
    and (s.q = ''
      or p.id::text = lower(s.q)
      or strpos(lower(pr.display_name), lower(s.q)) > 0
      or strpos(lower(u.email), lower(s.q)) > 0
      -- Compared as the duplicate check sees it, whatever signs checkout accepted.
      or (length(private.academy_reference_key(s.q)) >= 3
        and strpos(p.reference_key, private.academy_reference_key(s.q)) > 0))
  order by case when p_status = 'pending' then p.created_at end, p.created_at desc
  limit 500;
$$;

-- What the student may know about a payment.
create function private.academy_payment_for_student(p public.academy_payments)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id, 'status', p.status, 'list_price_egp', p.list_price_egp, 'amount_egp', p.amount_egp,
    'coupon', p.coupon_code, 'reference', p.reference, 'reason', p.reason,
    'created_at', p.created_at, 'decided_at', p.decided_at, 'refunded_at', p.refunded_at);
$$;

revoke execute on function
  private.academy_payment_lock(uuid, text),
  private.academy_coupon_problem(text),
  private.academy_reference_key(text),
  private.academy_reference_digits(text),
  private.academy_reference_groups(text),
  private.academy_reference_lock(),
  private.academy_same_transfer(public.academy_payments),
  private.academy_payments_to_show(text, text),
  private.academy_payment_for_student(public.academy_payments)
from public, anon, authenticated, service_role;

-- Public settings ----------------------------------------------------------------------------
-- Adds the price and whether checkout is open. The InstaPay details are only in academy_quote.
create or replace function public.academy_public_settings()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'whatsapp_number', (select s.whatsapp_number from public.academy_settings s),
    'price_egp', (select s.price_egp from public.academy_settings s),
    'checkout_open', coalesce((select s.checkout_open from public.academy_settings s), false));
$$;

-- Student functions --------------------------------------------------------------------------
create function public.academy_quote(p_course_key text, p_coupon text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_settings public.academy_settings;
  v_code text := nullif(upper(btrim(p_coupon)), '');
  v_amount integer;
  v_problem text;
begin
  if auth.uid() is null or (auth.jwt() ->> 'client_id') is not null then
    raise exception 'signed-in students only' using errcode = '42501';
  end if;
  select s.* into v_settings from public.academy_settings s;
  if v_settings.checkout_open is not true then
    raise exception 'checkout_closed' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.academy_courses c
    where c.course_key = p_course_key and c.published is not null) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  v_amount := v_settings.price_egp;
  if v_code is not null then
    v_problem := private.academy_coupon_problem(v_code);
    if v_problem <> 'ok' then
      raise exception 'invalid_coupon' using errcode = 'P0001', detail = v_problem;
    end if;
    -- A coupon never costs more than the normal price.
    select least(c.price_egp, v_amount) into v_amount from public.academy_coupons c where c.code = v_code;
  end if;
  return jsonb_build_object(
    'list_price_egp', v_settings.price_egp, 'amount_egp', v_amount, 'coupon', v_code,
    'instapay_address', v_settings.instapay_address, 'instapay_name', v_settings.instapay_name);
end;
$$;
comment on function public.academy_quote(text, text) is
  'Signed-in students: what to pay and where, with an optional coupon.';

create function public.academy_submit_payment(
  p_course_key text, p_coupon text, p_amount integer, p_reference text, p_receipt_path text,
  p_shown_address text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_settings public.academy_settings;
  v_code text := nullif(upper(btrim(p_coupon)), '');
  v_reference text := btrim(p_reference);
  v_amount integer;
  v_problem text;
  v_payment public.academy_payments;
begin
  if v_user is null or (auth.jwt() ->> 'client_id') is not null then
    raise exception 'signed-in students only' using errcode = '42501';
  end if;
  if v_reference is null or char_length(v_reference) not between 4 and 64
     or char_length(private.academy_reference_key(v_reference)) < 4 then
    raise exception 'invalid_reference' using errcode = 'P0001';
  end if;
  -- The student's own folder, and the file is really there.
  if p_receipt_path is null
     or p_receipt_path !~ ('^' || v_user::text || '/[A-Za-z0-9_-]{1,80}\.(jpg|jpeg|png|webp)$')
     or not exists (select 1 from storage.objects o
       where o.bucket_id = 'academy-receipts' and o.name = p_receipt_path) then
    raise exception 'invalid_receipt' using errcode = 'P0001';
  end if;

  -- From here on, an approval, a refund or a second tab of the same student waits.
  perform private.academy_payment_lock(v_user, p_course_key);

  select s.* into v_settings from public.academy_settings s;
  if v_settings.checkout_open is not true then
    raise exception 'checkout_closed' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.academy_courses c
    where c.course_key = p_course_key and c.published is not null) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.academy_enrollments e
    where e.user_id = v_user and e.course_key = p_course_key and e.revoked_at is null) then
    raise exception 'already_open' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.academy_payments p
    where p.user_id = v_user and p.course_key = p_course_key and p.status = 'pending') then
    raise exception 'already_pending' using errcode = 'P0001';
  end if;

  v_amount := v_settings.price_egp;
  if v_code is not null then
    -- Lock the coupon first, then count: two students cannot both take the last use.
    perform 1 from public.academy_coupons c where c.code = v_code for update;
    v_problem := private.academy_coupon_problem(v_code);
    if v_problem <> 'ok' then
      raise exception 'invalid_coupon' using errcode = 'P0001', detail = v_problem;
    end if;
    select least(c.price_egp, v_amount) into v_amount from public.academy_coupons c where c.code = v_code;
  end if;
  -- The student saw, and sent, this amount.
  if p_amount is distinct from v_amount then
    raise exception 'price_changed' using errcode = 'P0001', detail = v_amount::text;
  end if;

  perform private.academy_reference_lock();
  begin
    insert into public.academy_payments
      (user_id, course_key, list_price_egp, amount_egp, coupon_code, reference, receipt_path, shown_address)
    values (v_user, p_course_key, v_settings.price_egp, v_amount, v_code, v_reference, p_receipt_path,
      nullif(left(btrim(p_shown_address), 100), ''))
    returning * into v_payment;
  exception when unique_violation then
    -- The pending check above holds under the lock, so this is a receipt already sent.
    raise exception 'invalid_receipt' using errcode = 'P0001', detail = 'already used';
  end;
  return private.academy_payment_for_student(v_payment);
end;
$$;
comment on function public.academy_submit_payment(text, text, integer, text, text, text) is
  'Signed-in students: reports a transfer. One pending payment per student and course.';

create function public.academy_my_payment(p_course_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or (auth.jwt() ->> 'client_id') is not null then
    raise exception 'signed-in students only' using errcode = '42501';
  end if;
  return (
    select private.academy_payment_for_student(p)
    from public.academy_payments p
    where p.user_id = auth.uid() and p.course_key = p_course_key
    order by p.created_at desc, p.decided_at desc nulls first
    limit 1
  );
end;
$$;
comment on function public.academy_my_payment(text) is
  'Signed-in students: their latest payment for the course, or null.';

-- Admin: payments ----------------------------------------------------------------------------
create function public.academy_admin_payments(p_status text default null, p_search text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.is_admin() is not true then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg((to_jsonb(p) - 'reference_groups') || jsonb_build_object(
        'email', u.email,
        'name', pr.display_name,
        'same_transfer', d.found -> 'others',
        'same_transfer_ids', d.found -> 'ids',
        'same_transfer_total', d.found -> 'total',
        'duplicate_reference', d.found -> 'ids' <> '[]'::jsonb)
      order by case when p_status = 'pending' then p.created_at end, p.created_at desc), '[]'::jsonb)
    from private.academy_payments_to_show(p_status, p_search) p
    join public.profiles pr on pr.id = p.user_id
    join auth.users u on u.id = p.user_id
    cross join lateral (select private.academy_same_transfer(p) as found offset 0) d
  );
end;
$$;
comment on function public.academy_admin_payments(text, text) is
  'Admins only: at most 500 payments (waiting: oldest first, else newest first), searchable, with email, name and the other payments that look like the same transfer.';

create function public.academy_admin_approve_payment(p_payment_id uuid, p_seen uuid[] default '{}')
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_payment public.academy_payments;
begin
  if public.is_admin() is not true then
    raise exception 'admins only' using errcode = '42501';
  end if;
  select p.* into v_payment from public.academy_payments p where p.id = p_payment_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  perform private.academy_payment_lock(v_payment.user_id, v_payment.course_key);
  select p.* into v_payment from public.academy_payments p where p.id = p_payment_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  -- Twice does nothing, and never reopens a course closed since.
  if v_payment.status = 'approved' then
    return 'approved';
  end if;
  if v_payment.status <> 'pending' then
    raise exception 'not_pending' using errcode = 'P0001', detail = v_payment.status;
  end if;
  -- A match the admin was not shown (p_seen: the ones shown and ticked): nothing is approved.
  perform private.academy_reference_lock();
  if exists (select 1
    from jsonb_array_elements_text(private.academy_same_transfer(v_payment) -> 'ids') m
    where m::uuid <> all (coalesce(p_seen, '{}'::uuid[]))) then
    return 'new_match';
  end if;
  update public.academy_payments
  set status = 'approved', decided_at = clock_timestamp(), decided_by = auth.uid()
  where id = p_payment_id;
  insert into public.academy_enrollments (user_id, course_key)
  values (v_payment.user_id, v_payment.course_key)
  on conflict (user_id, course_key) do update set revoked_at = null;
  return 'approved';
end;
$$;
comment on function public.academy_admin_approve_payment(uuid, uuid[]) is
  'Admins only: approves a pending payment and opens the course in the same transaction. new_match, and nothing written, when another payment looks like the same transfer and is not in p_seen.';

create function public.academy_admin_reject_payment(p_payment_id uuid, p_reason text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_payment public.academy_payments;
  v_reason text := btrim(p_reason);
begin
  if public.is_admin() is not true then
    raise exception 'admins only' using errcode = '42501';
  end if;
  select p.* into v_payment from public.academy_payments p where p.id = p_payment_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  perform private.academy_payment_lock(v_payment.user_id, v_payment.course_key);
  select p.* into v_payment from public.academy_payments p where p.id = p_payment_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if v_payment.status = 'rejected' then
    return 'rejected';
  end if;
  if v_payment.status <> 'pending' then
    raise exception 'not_pending' using errcode = 'P0001', detail = v_payment.status;
  end if;
  if v_reason is null or char_length(v_reason) not between 1 and 500 then
    raise exception 'invalid_reason' using errcode = 'P0001';
  end if;
  update public.academy_payments
  set status = 'rejected', reason = v_reason, decided_at = clock_timestamp(), decided_by = auth.uid()
  where id = p_payment_id;
  return 'rejected';
end;
$$;
comment on function public.academy_admin_reject_payment(uuid, text) is
  'Admins only: rejects a pending payment with a reason the student sees.';

create function public.academy_admin_refund_payment(p_payment_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_payment public.academy_payments;
begin
  if public.is_admin() is not true then
    raise exception 'admins only' using errcode = '42501';
  end if;
  select p.* into v_payment from public.academy_payments p where p.id = p_payment_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  perform private.academy_payment_lock(v_payment.user_id, v_payment.course_key);
  select p.* into v_payment from public.academy_payments p where p.id = p_payment_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  -- Only the call that wrote it hears 'refunded': whoever comes second must check for a double transfer.
  if v_payment.status = 'refunded' then
    return 'already_refunded';
  end if;
  if v_payment.status <> 'approved' then
    raise exception 'not_approved' using errcode = 'P0001', detail = v_payment.status;
  end if;
  update public.academy_payments
  set status = 'refunded', refunded_at = clock_timestamp(), refunded_by = auth.uid()
  where id = p_payment_id;
  -- Close the course, unless the student paid again after this payment.
  update public.academy_enrollments e
  set revoked_at = now()
  where e.user_id = v_payment.user_id and e.course_key = v_payment.course_key and e.revoked_at is null
    and not exists (
      select 1 from public.academy_payments p
      where p.user_id = v_payment.user_id and p.course_key = v_payment.course_key
        and p.status = 'approved' and p.decided_at > v_payment.decided_at);
  return 'refunded';
end;
$$;
comment on function public.academy_admin_refund_payment(uuid) is
  'Admins only: records a refund made in InstaPay and closes the course. refunded or already_refunded.';

-- Admin: coupons and settings ----------------------------------------------------------------
create function public.academy_admin_coupons()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.is_admin() is not true then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('uses', (
      select count(*) from public.academy_payments p
      where p.coupon_code = c.code and p.status in ('pending', 'approved'))
    ) order by c.created_at desc, c.code), '[]'::jsonb)
    from public.academy_coupons c
  );
end;
$$;
comment on function public.academy_admin_coupons() is 'Admins only: all coupons with their uses.';

-- Both saves check and write in one step: p_loaded is what the page showed. Something else there now
-- = nothing is written, so a late or repeated request can never put an old value back.
create function public.academy_admin_save_coupon(
  p_code text, p_price_egp integer, p_max_uses integer, p_ends_on date, p_active boolean, p_loaded jsonb)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text := upper(btrim(p_code));
  v_coupon public.academy_coupons;
  v_now jsonb;
begin
  if public.is_admin() is not true then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if v_code is null or v_code !~ '^[A-Z0-9-]{3,30}$'
     or p_price_egp is null or p_price_egp not between 1 and 100000
     or p_max_uses not between 1 and 100000
     or not isfinite(p_ends_on)
     or p_active is null then
    raise exception 'invalid_value' using errcode = 'P0001';
  end if;
  -- A new coupon: the code must not be there.
  if p_loaded is null or p_loaded = 'null'::jsonb then
    insert into public.academy_coupons (code, price_egp, max_uses, ends_on, active)
    values (v_code, p_price_egp, p_max_uses, p_ends_on, p_active)
    on conflict (code) do nothing;
    return case when found then 'saved' else 'exists' end;
  end if;
  select c.* into v_coupon from public.academy_coupons c where c.code = v_code for update;
  if not found then
    return 'changed';
  end if;
  v_now := jsonb_build_object('price_egp', v_coupon.price_egp, 'max_uses', v_coupon.max_uses,
    'ends_on', v_coupon.ends_on, 'active', v_coupon.active);
  -- Already as wanted: an earlier try arrived.
  if v_now = jsonb_build_object('price_egp', p_price_egp, 'max_uses', p_max_uses,
    'ends_on', p_ends_on, 'active', p_active) then
    return 'saved';
  end if;
  if v_now is distinct from p_loaded then
    return 'changed';
  end if;
  update public.academy_coupons
  set price_egp = p_price_egp, max_uses = p_max_uses, ends_on = p_ends_on, active = p_active
  where code = v_code;
  return 'saved';
end;
$$;
comment on function public.academy_admin_save_coupon(text, integer, integer, date, boolean, jsonb) is
  'Admins only: creates a coupon (p_loaded null) or changes it if it is still as loaded. saved, changed or exists.';

create function public.academy_admin_payment_settings()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.is_admin() is not true then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object('price_egp', s.price_egp, 'instapay_address', s.instapay_address,
      'instapay_name', s.instapay_name, 'checkout_open', s.checkout_open)
    from public.academy_settings s
  );
end;
$$;
comment on function public.academy_admin_payment_settings() is
  'Admins only: price, InstaPay details and whether checkout is open.';

create function public.academy_admin_set_payment_settings(
  p_price_egp integer, p_instapay_address text, p_instapay_name text, p_checkout_open boolean, p_loaded jsonb)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_address text := nullif(btrim(p_instapay_address), '');
  v_name text := nullif(btrim(p_instapay_name), '');
  v_settings public.academy_settings;
  v_now jsonb;
begin
  if public.is_admin() is not true then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_price_egp is null or p_price_egp not between 1 and 100000 or p_checkout_open is null
     or char_length(v_address) > 100 or char_length(v_name) > 100 then
    raise exception 'invalid_value' using errcode = 'P0001';
  end if;
  if p_checkout_open and (v_address is null or v_name is null) then
    raise exception 'not_ready' using errcode = 'P0001';
  end if;
  select s.* into v_settings from public.academy_settings s where s.id for update;
  v_now := jsonb_build_object('price_egp', v_settings.price_egp, 'instapay_address', v_settings.instapay_address,
    'instapay_name', v_settings.instapay_name, 'checkout_open', v_settings.checkout_open);
  -- Already as wanted: an earlier try arrived.
  if v_now = jsonb_build_object('price_egp', p_price_egp, 'instapay_address', v_address,
    'instapay_name', v_name, 'checkout_open', p_checkout_open) then
    return 'saved';
  end if;
  if v_now is distinct from p_loaded then
    return 'changed';
  end if;
  update public.academy_settings
  set price_egp = p_price_egp, instapay_address = v_address, instapay_name = v_name,
    checkout_open = p_checkout_open
  where id;
  return 'saved';
end;
$$;
comment on function public.academy_admin_set_payment_settings(integer, text, text, boolean, jsonb) is
  'Admins only: sets price, InstaPay details and open or closed, if they are still as loaded. saved or changed.';

-- New functions start open to everyone: close first, then open to signed-in users.
-- Each admin function refuses anybody who is not an admin.
revoke execute on function
  public.academy_quote(text, text),
  public.academy_submit_payment(text, text, integer, text, text, text),
  public.academy_my_payment(text),
  public.academy_admin_payments(text, text),
  public.academy_admin_approve_payment(uuid, uuid[]),
  public.academy_admin_reject_payment(uuid, text),
  public.academy_admin_refund_payment(uuid),
  public.academy_admin_coupons(),
  public.academy_admin_save_coupon(text, integer, integer, date, boolean, jsonb),
  public.academy_admin_payment_settings(),
  public.academy_admin_set_payment_settings(integer, text, text, boolean, jsonb)
from public, anon, authenticated, service_role;
grant execute on function
  public.academy_quote(text, text),
  public.academy_submit_payment(text, text, integer, text, text, text),
  public.academy_my_payment(text),
  public.academy_admin_payments(text, text),
  public.academy_admin_approve_payment(uuid, uuid[]),
  public.academy_admin_reject_payment(uuid, text),
  public.academy_admin_refund_payment(uuid),
  public.academy_admin_coupons(),
  public.academy_admin_save_coupon(text, integer, integer, date, boolean, jsonb),
  public.academy_admin_payment_settings(),
  public.academy_admin_set_payment_settings(integer, text, text, boolean, jsonb)
to authenticated;

reset lock_timeout;
