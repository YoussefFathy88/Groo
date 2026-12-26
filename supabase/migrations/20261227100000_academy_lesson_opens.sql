-- Groo Academy: which lessons a student has opened, and when.
-- The one contract between the video track (writes it, inside academy_open_lesson) and the
-- payments track (reads it, for the students page). Nobody but the server side touches it:
-- students and AI clients get no rights, and the table has RLS on with no policy.

set lock_timeout = '5s';

create table public.academy_lesson_opens (
  user_id uuid not null references public.profiles (id) on delete cascade,
  course_key text not null
    check (char_length(course_key) <= 40 and course_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  -- Permanent course lesson ID, like 'intro-me' (same shape as academy_lesson_progress).
  lesson_key text not null
    check (char_length(lesson_key) <= 40 and lesson_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  first_opened_at timestamptz not null default now(),
  last_opened_at timestamptz not null default now(),
  primary key (user_id, course_key, lesson_key),
  check (last_opened_at >= first_opened_at)
);

alter table public.academy_lesson_opens enable row level security;

revoke all on public.academy_lesson_opens from public, anon, authenticated;
grant select, insert, update, delete on public.academy_lesson_opens to service_role;

reset lock_timeout;
