-- Groo Academy: the admin's students list, the numbers behind a refund, and deleting old receipts.
-- A refund itself is academy_admin_refund_payment (academy payments). The money moves outside.
-- This repo is public: never put a real address, name or student in this file or its tests.

set lock_timeout = '5s';

-- The lessons students see now, in order, with their numbers.
create function private.academy_published_lessons(p_course_key text)
returns table (lesson_key text, module_n bigint, lesson_n bigint, title jsonb, minutes integer)
language sql
stable
set search_path = ''
as $$
  select l.e ->> 'id', m.n, l.n, l.e -> 'title', coalesce((l.e ->> 'minutes')::integer, 0)
  from public.academy_courses c,
    jsonb_array_elements(c.published -> 'modules') with ordinality m(e, n),
    jsonb_array_elements(m.e -> 'lessons') with ordinality l(e, n)
  where c.course_key = p_course_key;
$$;
revoke execute on function private.academy_published_lessons(text)
  from public, anon, authenticated, service_role;

-- Students -----------------------------------------------------------------------------------
-- Everybody with an enrollment row, open or closed, newest first, at most 100 (total says how many
-- there are). One query: the counts are read only for the rows that are returned.
create function public.academy_admin_students(p_course_key text, p_search text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_search text := lower(btrim(coalesce(p_search, '')));
begin
  if public.is_admin() is not true then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return (
    with lessons as materialized (
      select l.lesson_key from private.academy_published_lessons(p_course_key) l
    ),
    found as materialized (
      select e.user_id, e.revoked_at, pr.display_name, u.email, a.amount_egp as paid_egp,
        -- Open and paid: since that approval. Else since the course was first opened.
        coalesce(case when e.revoked_at is null then a.decided_at end, e.opened_at) as since
      from public.academy_enrollments e
      join public.profiles pr on pr.id = e.user_id
      join auth.users u on u.id = e.user_id
      left join lateral (
        select p.amount_egp, p.decided_at from public.academy_payments p
        where p.user_id = e.user_id and p.course_key = e.course_key and p.status = 'approved'
        order by p.decided_at desc limit 1
      ) a on true
      where e.course_key = p_course_key
        -- Not LIKE: what Joe types is only text.
        and (v_search = '' or strpos(lower(coalesce(pr.display_name, '')), v_search) > 0
          or strpos(lower(coalesce(u.email, '')), v_search) > 0)
    ),
    page as (
      select * from found f order by f.since desc, f.user_id limit 100
    )
    select jsonb_build_object(
      'total', (select count(*) from found),
      'lessons', (select count(*) from lessons),
      'students', coalesce((
        select jsonb_agg(jsonb_build_object(
          'user_id', s.user_id,
          'name', s.display_name,
          'email', s.email,
          'since', s.since,
          'open', s.revoked_at is null,
          'closed_at', s.revoked_at,
          'paid_egp', s.paid_egp,
          -- Any payment at all, rejected ones too: there is a history to show.
          'has_payments', exists (select 1 from public.academy_payments p
            where p.user_id = s.user_id and p.course_key = p_course_key),
          'refunded_egp', (select p.amount_egp from public.academy_payments p
            where p.user_id = s.user_id and p.course_key = p_course_key and p.status = 'refunded'
            order by p.refunded_at desc limit 1),
          'lessons_done', (select count(*) from public.academy_lesson_progress g
            join lessons l on l.lesson_key = g.lesson_key
            where g.user_id = s.user_id and g.course_key = p_course_key and g.completed_at is not null),
          'last_activity', greatest(
            (select max(g.updated_at) from public.academy_lesson_progress g
              where g.user_id = s.user_id and g.course_key = p_course_key),
            (select max(o.last_opened_at) from public.academy_lesson_opens o
              where o.user_id = s.user_id and o.course_key = p_course_key))
        ) order by s.since desc, s.user_id)
        from page s), '[]'::jsonb))
  );
end;
$$;
comment on function public.academy_admin_students(text, text) is
  'Admins only: who has or had the course, newest first (at most 100, with the total), by name or email.';

-- One student: every payment, and for an approved one the numbers of the refund rule.
-- The rule (within 72 hours of the approval AND under 25% of the published minutes opened since it)
-- is information: it blocks nothing.
create function public.academy_admin_student(p_course_key text, p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_enrollment public.academy_enrollments;
  v_total integer;
  v_payments jsonb;
begin
  if public.is_admin() is not true then
    raise exception 'admins only' using errcode = '42501';
  end if;
  select e.* into v_enrollment from public.academy_enrollments e
    where e.user_id = p_user_id and e.course_key = p_course_key;
  select coalesce(sum(l.minutes), 0) into v_total from private.academy_published_lessons(p_course_key) l;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', p.id, 'status', p.status, 'amount_egp', p.amount_egp, 'reference', p.reference,
      'created_at', p.created_at, 'decided_at', p.decided_at, 'refunded_at', p.refunded_at)
    || case when p.status <> 'approved' then '{}'::jsonb else jsonb_build_object('rule', (
      select jsonb_build_object(
        'as_of', now(),
        'opened', o.opened,
        'opened_minutes', o.minutes,
        -- Opened since the approval, but no longer in the published course: not counted.
        'unpublished_opened', (select count(*) from public.academy_lesson_opens x
          where x.user_id = p.user_id and x.course_key = p.course_key and x.last_opened_at >= p.decided_at
            and not exists (select 1 from private.academy_published_lessons(p_course_key) l
              where l.lesson_key = x.lesson_key)),
        'within_days', now() - p.decided_at <= interval '72 hours',
        'under_share', case when v_total > 0 then o.minutes * 4 < v_total end,
        -- Null = cannot be counted (a course with no minutes).
        'inside', case
          when now() - p.decided_at > interval '72 hours' then false
          when v_total > 0 then o.minutes * 4 < v_total
        end,
        -- A later approved payment keeps the course open after this one is refunded.
        'stays_open', exists (select 1 from public.academy_payments n
          where n.user_id = p.user_id and n.course_key = p.course_key and n.status = 'approved'
            and n.decided_at > p.decided_at))
      from (
        select coalesce(sum(l.minutes), 0) as minutes,
          coalesce(jsonb_agg(jsonb_build_object(
            'id', l.lesson_key, 'number', l.module_n || '.' || l.lesson_n, 'title', l.title,
            'minutes', l.minutes) order by l.module_n, l.lesson_n), '[]'::jsonb) as opened
        from private.academy_published_lessons(p_course_key) l
        join public.academy_lesson_opens x
          on x.lesson_key = l.lesson_key and x.user_id = p.user_id and x.course_key = p.course_key
        where x.last_opened_at >= p.decided_at
      ) o
    )) end
    order by p.created_at desc), '[]'::jsonb) into v_payments
  from public.academy_payments p
  where p.user_id = p_user_id and p.course_key = p_course_key;

  if v_enrollment.user_id is null and v_payments = '[]'::jsonb then
    return null;
  end if;
  return jsonb_build_object(
    'open', v_enrollment.user_id is not null and v_enrollment.revoked_at is null,
    'total_minutes', v_total,
    'payments', v_payments);
end;
$$;
comment on function public.academy_admin_student(text, uuid) is
  'Admins only: one student''s payments, with the refund rule''s numbers for approved ones.';

-- Old receipts -------------------------------------------------------------------------------
-- May this file go? A decided payment's receipt 90 days after the last decision; a file that no
-- payment names a day after its upload. A pending payment's receipt: never.
create function private.academy_receipt_deletable(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.academy_payments p where p.receipt_path = p_name) then
      exists (select 1 from public.academy_payments p
        where p.receipt_path = p_name and p.status <> 'pending'
          and greatest(p.decided_at, p.refunded_at) < now() - interval '90 days')
    else
      exists (select 1 from storage.objects o
        where o.bucket_id = 'academy-receipts' and o.name = p_name
          and o.created_at < now() - interval '24 hours')
  end;
$$;
revoke execute on function private.academy_receipt_deletable(text) from public, anon, service_role;
grant execute on function private.academy_receipt_deletable(text) to authenticated;

-- The Storage API deletes as the signed-in admin, so this is the whole right.
create policy "academy receipts: admins delete old ones"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'academy-receipts'
    and (select auth.jwt() ->> 'client_id') is null
    and (select public.is_admin())
    and private.academy_receipt_deletable(name)
  );

-- So that a pending payment never loses its receipt to the cleanup: a payment needs a file uploaded
-- less than 23 hours ago (the cleanup starts at 24). Old or already gone = the site uploads again.
create function private.academy_receipt_fresh()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from storage.objects o
    where o.bucket_id = 'academy-receipts' and o.name = new.receipt_path
      and o.created_at >= now() - interval '23 hours') then
    raise exception 'invalid_receipt' using errcode = 'P0001', detail = 'old or missing upload';
  end if;
  return new;
end;
$$;
revoke execute on function private.academy_receipt_fresh() from public, anon, authenticated, service_role;
create trigger academy_payments_receipt_fresh
  before insert on public.academy_payments
  for each row execute function private.academy_receipt_fresh();

-- At most 500 of each per time; the totals say what is left.
create function public.academy_admin_old_receipts()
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
    with old as materialized (
      select o.name, o.created_at,
        exists (select 1 from public.academy_payments p where p.receipt_path = o.name) as paid
      from storage.objects o
      where o.bucket_id = 'academy-receipts' and private.academy_receipt_deletable(o.name)
    )
    select jsonb_build_object(
      'decided', coalesce((select jsonb_agg(x.name) from (
        select name from old where paid order by created_at limit 500) x), '[]'::jsonb),
      'unsent', coalesce((select jsonb_agg(x.name) from (
        select name from old where not paid order by created_at limit 500) x), '[]'::jsonb),
      'decided_total', (select count(*) from old where paid),
      'unsent_total', (select count(*) from old where not paid))
  );
end;
$$;
comment on function public.academy_admin_old_receipts() is
  'Admins only: receipt files that may be deleted. The files are deleted through the Storage API.';

-- Which of these files are still there: how a cleanup is counted.
create function public.academy_admin_receipts_left(p_paths text[])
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
    select coalesce(jsonb_agg(o.name), '[]'::jsonb) from storage.objects o
    where o.bucket_id = 'academy-receipts' and o.name = any(p_paths)
  );
end;
$$;
comment on function public.academy_admin_receipts_left(text[]) is
  'Admins only: which of these receipt files still exist.';

-- The admin's payment rows now say when the picture is gone.
create or replace function private.academy_admin_payment_row(p public.academy_payments)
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
      from unnest(private.academy_email_kinds(p)) as k), '{}'::jsonb),
    'receipt_deleted', not exists (select 1 from storage.objects o
      where o.bucket_id = 'academy-receipts' and o.name = p.receipt_path))
  from public.profiles pr
  join auth.users u on u.id = pr.id
  cross join lateral (select private.academy_same_transfer(p) as found offset 0) d
  where pr.id = p.user_id;
$$;

revoke execute on function
  public.academy_admin_students(text, text),
  public.academy_admin_student(text, uuid),
  public.academy_admin_old_receipts(),
  public.academy_admin_receipts_left(text[])
from public, anon, authenticated, service_role;
grant execute on function
  public.academy_admin_students(text, text),
  public.academy_admin_student(text, uuid),
  public.academy_admin_old_receipts(),
  public.academy_admin_receipts_left(text[])
to authenticated;

reset lock_timeout;
