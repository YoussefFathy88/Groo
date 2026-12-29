-- Groo Academy payment emails: who may ask for one, claiming it before it is sent, and what the
-- admin sees. The function academy-emails sends them; the database decides what may be sent, once.
-- Nothing here sends or waits for mail: approving, rejecting and submitting do not depend on it.
-- This repo is public: never put a real address, name or student in this file or its tests.

set lock_timeout = '5s';

-- One row per email that was tried. Sent = the *_email_at column of the payment; a row with an
-- error failed; a row without one is being sent, or was lost on the way (older than 90 seconds).
create table public.academy_payment_emails (
  payment_id uuid not null references public.academy_payments (id) on delete cascade,
  kind text not null check (kind in ('received', 'admin', 'opened', 'rejected')),
  claim uuid not null,
  claimed_at timestamptz not null,
  -- refused: the provider said no. unconfirmed: no answer, it may or may not have left.
  -- limited: held back by the cap on student-triggered emails; nothing was sent.
  error text check (error in ('not_configured', 'refused', 'unconfirmed', 'limited')),
  primary key (payment_id, kind)
);
comment on table public.academy_payment_emails is
  'Attempts to send payment emails. Reached only through the academy_* functions.';
alter table public.academy_payment_emails enable row level security;
revoke all on public.academy_payment_emails from public, anon, authenticated, service_role;

-- Helpers ------------------------------------------------------------------------------------
-- The emails that fit what the payment is now. A rejection the student already answered with a new
-- payment has none: "please send again" would be wrong by then.
create function private.academy_email_kinds(p public.academy_payments)
returns text[]
language sql
stable
set search_path = ''
as $$
  select case
    when p.status = 'pending' then array['received', 'admin']
    when p.status = 'approved' then array['opened']
    when p.status = 'rejected' and not exists (
      select 1 from public.academy_payments n
      where n.user_id = p.user_id and n.course_key = p.course_key and n.created_at > p.created_at)
      then array['rejected']
    else array[]::text[]
  end;
$$;

create function private.academy_email_sent_at(p public.academy_payments, p_kind text)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select case p_kind
    when 'received' then p.received_email_at when 'admin' then p.admin_email_at
    when 'opened' then p.opened_email_at when 'rejected' then p.rejected_email_at end;
$$;

-- sent, sending, not_sent, not_configured, refused, unconfirmed or limited.
create function private.academy_email_state(p public.academy_payments, p_kind text)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when private.academy_email_sent_at(p, p_kind) is not null then 'sent'
    else coalesce(
      (select coalesce(e.error,
          case when e.claimed_at > now() - interval '90 seconds' then 'sending' else 'unconfirmed' end)
        from public.academy_payment_emails e where e.payment_id = p.id and e.kind = p_kind),
      -- Nobody asked yet: right after the event it is on its way, later it was never sent.
      case when coalesce(p.decided_at, p.created_at) > now() - interval '2 minutes'
        then 'sending' else 'not_sent' end)
  end;
$$;

revoke execute on function
  private.academy_email_kinds(public.academy_payments),
  private.academy_email_sent_at(public.academy_payments, text),
  private.academy_email_state(public.academy_payments, text)
from public, anon, authenticated, service_role;

-- Who is asking ------------------------------------------------------------------------------
-- Runs as the caller, so the token is checked by the API before this does.
create function public.academy_email_allowed(p_payment_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and (auth.jwt() ->> 'client_id') is null then
    if public.is_admin() then
      return 'admin';
    end if;
    if exists (select 1 from public.academy_payments p
      where p.id = p_payment_id and p.user_id = auth.uid()) then
      return 'student';
    end if;
  end if;
  -- The same answer for somebody else's payment and for none.
  raise exception 'not allowed' using errcode = '42501';
end;
$$;
comment on function public.academy_email_allowed(uuid) is
  'Signed-in users: admin, or student for the own payment. Everybody else is refused.';

-- The email function only (service_role) -----------------------------------------------------
-- Takes the right to send one email. status: claimed (with claim and what to write), sent,
-- busy (being sent now), failed (only p_retry, an admin asking on purpose, tries again),
-- wrong_state, not_found.
-- received and admin can be set off by anybody who signs up (an address is not proven), so they
-- share a cap: it keeps the owner's inbox, strangers and the provider's daily quota (shared with
-- password emails) safe. Over it the email is held as 'limited' until an admin sends it.
-- opened and rejected follow an admin's decision and are never capped.
create function public.academy_email_claim(p_payment_id uuid, p_kind text, p_retry boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  -- The cap. Change it here.
  c_alerts_per_hour constant integer := 10;  -- new-payment emails to the owner
  c_student_per_day constant integer := 60;  -- received and admin together, over all payments
  v_payment public.academy_payments;
  v_try public.academy_payment_emails;
  v_claim uuid := gen_random_uuid();
  v_alerts integer := 0;
  v_day integer := 0;
begin
  -- Two calls for one payment take turns here.
  select p.* into v_payment from public.academy_payments p where p.id = p_payment_id
  for no key update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if p_kind is null or p_kind <> all (private.academy_email_kinds(v_payment)) then
    return jsonb_build_object('status', 'wrong_state');
  end if;
  if private.academy_email_sent_at(v_payment, p_kind) is not null then
    return jsonb_build_object('status', 'sent');
  end if;
  select e.* into v_try from public.academy_payment_emails e
  where e.payment_id = p_payment_id and e.kind = p_kind;
  if v_try.payment_id is not null then
    if v_try.error is null and v_try.claimed_at > clock_timestamp() - interval '90 seconds' then
      return jsonb_build_object('status', 'busy');
    end if;
    if p_retry is not true then
      return jsonb_build_object('status', 'failed', 'error', coalesce(v_try.error, 'unconfirmed'));
    end if;
  end if;
  if p_kind in ('received', 'admin') then
    -- Claims for different payments take turns here, so two cannot both take the last place.
    perform pg_advisory_xact_lock(hashtextextended('academy_email_cap', 0));
    select count(*) filter (where e.kind = 'admin' and e.claimed_at > clock_timestamp() - interval '1 hour'),
      count(*)
    into v_alerts, v_day
    from public.academy_payment_emails e
    where e.kind in ('received', 'admin') and e.error is distinct from 'limited'
      and e.claimed_at > clock_timestamp() - interval '1 day';
    if v_try.payment_id is null and p_retry is not true
      and (v_day >= c_student_per_day or (p_kind = 'admin' and v_alerts >= c_alerts_per_hour)) then
      insert into public.academy_payment_emails (payment_id, kind, claim, claimed_at, error)
      values (p_payment_id, p_kind, v_claim, clock_timestamp(), 'limited');
      return jsonb_build_object('status', 'failed', 'error', 'limited');
    end if;
  end if;
  insert into public.academy_payment_emails (payment_id, kind, claim, claimed_at)
  values (p_payment_id, p_kind, v_claim, clock_timestamp())
  on conflict (payment_id, kind) do update
  set claim = excluded.claim, claimed_at = excluded.claimed_at, error = null;
  return jsonb_build_object('status', 'claimed', 'claim', v_claim, 'payment', (
    select jsonb_build_object(
      'email', u.email,
      'name', pr.display_name,
      'course', coalesce(c.published -> 'title' ->> 'ar', c.published -> 'title' ->> 'en'),
      'amount_egp', v_payment.amount_egp,
      'coupon', v_payment.coupon_code,
      'reference', v_payment.reference,
      'reason', v_payment.reason,
      -- This alert may be the last one for a while: it says so. (A payment has two of the day's
      -- places, hence the day's cap minus one.)
      'more_waiting', p_kind = 'admin'
        and (v_alerts + 1 >= c_alerts_per_hour or v_day + 1 >= c_student_per_day - 1))
    from auth.users u
    join public.profiles pr on pr.id = u.id
    left join public.academy_courses c on c.course_key = v_payment.course_key
    where u.id = v_payment.user_id));
end;
$$;
comment on function public.academy_email_claim(uuid, text, boolean) is
  'academy-emails only: claims one payment email and returns what it needs.';

-- It left. True whoever claimed it last.
create function public.academy_email_sent(p_payment_id uuid, p_kind text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update public.academy_payments p set
    received_email_at = case when p_kind = 'received' then coalesce(p.received_email_at, clock_timestamp()) else p.received_email_at end,
    admin_email_at = case when p_kind = 'admin' then coalesce(p.admin_email_at, clock_timestamp()) else p.admin_email_at end,
    opened_email_at = case when p_kind = 'opened' then coalesce(p.opened_email_at, clock_timestamp()) else p.opened_email_at end,
    rejected_email_at = case when p_kind = 'rejected' then coalesce(p.rejected_email_at, clock_timestamp()) else p.rejected_email_at end
  where p.id = p_payment_id;
  update public.academy_payment_emails e set error = null
  where e.payment_id = p_payment_id and e.kind = p_kind;
end;
$$;
comment on function public.academy_email_sent(uuid, text) is 'academy-emails only: marks one email as sent.';

-- It did not leave, or nobody knows. Only the latest claim may say so.
create function public.academy_email_failed(p_payment_id uuid, p_kind text, p_claim uuid, p_error text)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.academy_payment_emails e set error = p_error
  where e.payment_id = p_payment_id and e.kind = p_kind and e.claim = p_claim;
$$;
comment on function public.academy_email_failed(uuid, text, uuid, text) is
  'academy-emails only: records why one claimed email did not go.';

-- What the admin sees ------------------------------------------------------------------------
create function private.academy_admin_payment_row(p public.academy_payments)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select (to_jsonb(p) - 'reference_groups') || jsonb_build_object(
    'email', u.email,
    'name', pr.display_name,
    'same_transfer', d.found -> 'others',
    'same_transfer_ids', d.found -> 'ids',
    'same_transfer_total', d.found -> 'total',
    'duplicate_reference', d.found -> 'ids' <> '[]'::jsonb,
    -- The student's page showed another InstaPay address than today's: the money may be there.
    'old_address', case when p.shown_address is distinct from (select s.instapay_address from public.academy_settings s)
      then p.shown_address end,
    'emails', coalesce((
      select jsonb_object_agg(k, private.academy_email_state(p, k))
      from unnest(private.academy_email_kinds(p)) as k), '{}'::jsonb))
  from public.profiles pr
  join auth.users u on u.id = pr.id
  cross join lateral (select private.academy_same_transfer(p) as found offset 0) d
  where pr.id = p.user_id;
$$;
revoke execute on function private.academy_admin_payment_row(public.academy_payments)
  from public, anon, authenticated, service_role;

create or replace function public.academy_admin_payments(p_status text default null, p_search text default null)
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
    select coalesce(jsonb_agg(private.academy_admin_payment_row(x)
      order by case when p_status = 'pending' then x.created_at end, x.created_at desc), '[]'::jsonb)
    from private.academy_payments_to_show(p_status, p_search) x
  );
end;
$$;

-- Payments with an email that did not go, newest first (at most 20), whatever their status.
create function public.academy_admin_email_problems()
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
    select coalesce(jsonb_agg(private.academy_admin_payment_row(x.p) order by (x.p).created_at desc), '[]'::jsonb)
    from (
      select p from public.academy_payments p
      where exists (select 1 from unnest(private.academy_email_kinds(p)) as k
        where private.academy_email_state(p, k) not in ('sent', 'sending'))
      order by p.created_at desc
      limit 20
    ) x
  );
end;
$$;
comment on function public.academy_admin_email_problems() is
  'Admins only: payments with an email that did not go (at most 20).';

revoke execute on function
  public.academy_email_allowed(uuid),
  public.academy_email_claim(uuid, text, boolean),
  public.academy_email_sent(uuid, text),
  public.academy_email_failed(uuid, text, uuid, text),
  public.academy_admin_email_problems()
from public, anon, authenticated, service_role;
grant execute on function
  public.academy_email_allowed(uuid),
  public.academy_admin_email_problems()
to authenticated;
grant execute on function
  public.academy_email_claim(uuid, text, boolean),
  public.academy_email_sent(uuid, text),
  public.academy_email_failed(uuid, text, uuid, text)
to service_role;

reset lock_timeout;
