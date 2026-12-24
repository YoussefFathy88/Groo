-- Groo Academy core (slice 2): who has a course open, and where each student is in each lesson.
-- Private: owner only. Students can never open a course for themselves: only service_role / SQL
-- writes enrollments for now. AI clients (tokens with a client_id claim) get nothing here.

-- The foreign keys briefly lock public.profiles against writes: give up fast instead of queueing.
set lock_timeout = '5s';

-- Enrollments --------------------------------------------------------------------------------
-- Active = revoked_at is null: every access check must test that, not just that a row exists.
-- One row per student and course, so opening a course again after a revoke sets revoked_at to null.
create table public.academy_enrollments (
  user_id uuid not null references public.profiles (id) on delete cascade,
  course_key text not null
    check (char_length(course_key) <= 40 and course_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  opened_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (user_id, course_key)
);

alter table public.academy_enrollments enable row level security;

revoke all on public.academy_enrollments from public, anon, authenticated;
grant select on public.academy_enrollments to authenticated;
grant select, insert, update, delete on public.academy_enrollments to service_role;

create policy "read own enrollments"
  on public.academy_enrollments for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "no AI clients on enrollments"
  on public.academy_enrollments as restrictive for all
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);

-- Lesson progress ----------------------------------------------------------------------------
create table public.academy_lesson_progress (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  course_key text not null
    check (char_length(course_key) <= 40 and course_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  -- Module.lesson, like '0.1' or '1.3' (no leading zeros, so one lesson has one key).
  lesson_key text not null check (lesson_key ~ '^(0|[1-9][0-9]?)\.[1-9][0-9]?$'),
  -- Where the video stopped; a lesson is never longer than a day.
  last_second integer not null default 0 check (last_second between 0 and 86400),
  completed_at timestamptz check (isfinite(completed_at)),
  updated_at timestamptz not null default now(),
  primary key (user_id, course_key, lesson_key)
);

alter table public.academy_lesson_progress enable row level security;

revoke all on public.academy_lesson_progress from public, anon, authenticated;
grant select on public.academy_lesson_progress to authenticated;
grant insert (user_id, course_key, lesson_key, last_second, completed_at)
  on public.academy_lesson_progress to authenticated;
-- The key columns are here only because a supabase-js upsert sets every column it was sent
-- (on conflict do update set user_id = excluded.user_id, ...). The trigger below refuses a real
-- change to them. updated_at is never writable.
grant update (user_id, course_key, lesson_key, last_second, completed_at)
  on public.academy_lesson_progress to authenticated;
grant select, insert, update, delete on public.academy_lesson_progress to service_role;

create policy "read own lesson progress"
  on public.academy_lesson_progress for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "add own lesson progress in an open course"
  on public.academy_lesson_progress for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.academy_enrollments e
      where e.user_id = (select auth.uid())
        and e.course_key = academy_lesson_progress.course_key
        and e.revoked_at is null
    )
  );

create policy "update own lesson progress in an open course"
  on public.academy_lesson_progress for update
  to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.academy_enrollments e
      where e.user_id = (select auth.uid())
        and e.course_key = academy_lesson_progress.course_key
        and e.revoked_at is null
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.academy_enrollments e
      where e.user_id = (select auth.uid())
        and e.course_key = academy_lesson_progress.course_key
        and e.revoked_at is null
    )
  );

create policy "no AI clients on lesson progress"
  on public.academy_lesson_progress as restrictive for all
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);

-- A row never moves to another student, course or lesson; updated_at follows every change.
create function private.academy_lesson_progress_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.user_id, new.course_key, new.lesson_key)
     is distinct from (old.user_id, old.course_key, old.lesson_key) then
    raise exception 'lesson progress keys cannot change' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function private.academy_lesson_progress_guard() from public, anon, authenticated;

create trigger academy_lesson_progress_guard
  before update on public.academy_lesson_progress
  for each row execute function private.academy_lesson_progress_guard();

reset lock_timeout;
