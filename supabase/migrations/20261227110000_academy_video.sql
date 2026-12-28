-- Groo Academy video access: which lessons are free, and who may watch a lesson.
-- academy_open_lesson is the one place that decides; it also records the open in
-- academy_lesson_opens. All three functions refuse AI clients (tokens with a client_id claim).

set lock_timeout = '5s';

-- Free lessons -------------------------------------------------------------------------------
create table public.academy_free_lessons (
  course_key text not null
    check (char_length(course_key) <= 40 and course_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  -- Permanent course lesson ID, like 'intro-me'.
  lesson_key text not null
    check (char_length(lesson_key) <= 40 and lesson_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  primary key (course_key, lesson_key)
);
comment on table public.academy_free_lessons is
  'Lessons anyone may watch without an account. Reached only through the academy_* functions.';

-- RLS on and no policies: nothing for anon or authenticated, even if a grant slips in later.
alter table public.academy_free_lessons enable row level security;
revoke all on public.academy_free_lessons from public, anon, authenticated, service_role;

-- Opened lessons stay in the draft --------------------------------------------------------
-- Replaces the course editor's version, adding opens: deleting an opened lesson would drop its
-- minutes from the refund count. Lessons that must stay: any student has a progress row or an open
-- for it (revoked students too), or students can see it now. To delete a published lesson nobody
-- used: hide, publish, delete. create or replace keeps the privileges (closed to the API roles).
create or replace function private.academy_kept_lessons(p_course_key text)
returns table (lesson_id text)
language sql
stable
set search_path = ''
as $$
  select p.lesson_key from public.academy_lesson_progress p where p.course_key = p_course_key
  union
  select o.lesson_key from public.academy_lesson_opens o where o.course_key = p_course_key
  union
  select l.e ->> 'id'
  from public.academy_courses c, jsonb_array_elements(c.published -> 'modules') m(e),
    jsonb_array_elements(m.e -> 'lessons') l(e)
  where c.course_key = p_course_key;
$$;

-- May the caller watch this lesson? ----------------------------------------------------------
-- The order matters:
--   1. not in the published course (hidden and draft-only lessons too): unknown_lesson, for everyone
--   2. the caller has the course: ok, and the open is recorded. This comes before "free" on
--      purpose: the refund rule counts opened lessons, so a student's free lessons count too
--   3. the lesson is free: free (nothing is recorded)
--   4. nobody is signed in: signed_out
--   5. otherwise: not_open
create function public.academy_open_lesson(p_course_key text, p_lesson_key text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if (auth.jwt() ->> 'client_id') is not null then
    raise exception 'not for AI clients' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.academy_courses c
    where c.course_key = p_course_key
      and jsonb_path_exists(c.published, '$.modules[*].lessons[*] ? (@.id == $id)',
        jsonb_build_object('id', p_lesson_key))
  ) then
    return 'unknown_lesson';
  end if;

  if exists (
    select 1 from public.academy_enrollments e
    where e.user_id = v_user and e.course_key = p_course_key and e.revoked_at is null
  ) then
    insert into public.academy_lesson_opens as o (user_id, course_key, lesson_key)
    values (v_user, p_course_key, p_lesson_key)
    on conflict (user_id, course_key, lesson_key)
      do update set last_opened_at = greatest(o.last_opened_at, excluded.last_opened_at);
    return 'ok';
  end if;

  if exists (
    select 1 from public.academy_free_lessons f
    where f.course_key = p_course_key and f.lesson_key = p_lesson_key
  ) then
    return 'free';
  end if;

  if v_user is null then
    return 'signed_out';
  end if;
  return 'not_open';
end;
$$;
comment on function public.academy_open_lesson(text, text) is
  'Public: ok, free, signed_out, not_open or unknown_lesson. On ok, records the lesson open.';

-- Free lesson list ---------------------------------------------------------------------------
-- Visitors get only lessons in the published course, so ids of hidden or unfinished lessons do not
-- leak. An admin gets every marked lesson, for the switches in the course editor.
create function public.academy_free_lessons_list(p_course_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (auth.jwt() ->> 'client_id') is not null then
    raise exception 'not for AI clients' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(f.lesson_key order by f.lesson_key), '[]'::jsonb)
    from public.academy_free_lessons f
    where f.course_key = p_course_key
      and (public.is_admin() is true or exists (
        select 1 from public.academy_courses c
        where c.course_key = f.course_key
          and jsonb_path_exists(c.published, '$.modules[*].lessons[*] ? (@.id == $id)',
            jsonb_build_object('id', f.lesson_key))
      ))
  );
end;
$$;
comment on function public.academy_free_lessons_list(text) is
  'Public: ids of the free lessons in the published course. Admins get every marked lesson.';

-- Admin --------------------------------------------------------------------------------------
create function public.academy_admin_set_free_lesson(p_course_key text, p_lesson_key text, p_free boolean)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if public.is_admin() is not true then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_free is null then
    raise exception 'invalid_value' using errcode = 'P0001';
  end if;
  -- Unmarking always works, also for a lesson that has since left the course.
  if not p_free then
    delete from public.academy_free_lessons f
    where f.course_key = p_course_key and f.lesson_key = p_lesson_key;
    return false;
  end if;
  -- The draft, so a lesson can be marked before it is published.
  if not exists (
    select 1 from public.academy_courses c
    where c.course_key = p_course_key
      and jsonb_path_exists(c.draft, '$.modules[*].lessons[*] ? (@.id == $id)',
        jsonb_build_object('id', p_lesson_key))
  ) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  insert into public.academy_free_lessons (course_key, lesson_key)
  values (p_course_key, p_lesson_key)
  on conflict do nothing;
  return true;
end;
$$;
comment on function public.academy_admin_set_free_lesson(text, text, boolean) is
  'Admins only: marks or unmarks a free lesson. Returns the new state.';

-- New functions start open to everyone: close first, then open to the right roles.
revoke execute on function
  public.academy_open_lesson(text, text),
  public.academy_free_lessons_list(text),
  public.academy_admin_set_free_lesson(text, text, boolean)
from public, anon, authenticated, service_role;
grant execute on function public.academy_open_lesson(text, text), public.academy_free_lessons_list(text)
  to anon, authenticated;
-- Signed-in users may call it; it refuses anybody who is not an admin.
grant execute on function public.academy_admin_set_free_lesson(text, text, boolean) to authenticated;

-- Seed: the two free lessons (course numbers 1.1 and 2.5). Marking does not need a published course.
insert into public.academy_free_lessons (course_key, lesson_key)
values ('ai-content-company', 'intro-me'), ('ai-content-company', 'reach-mistake');

reset lock_timeout;
