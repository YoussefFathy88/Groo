# Groo Academy in Groo's database

Groo Academy (paid course site, `Workshops\Groo Academy`) shares Groo's Supabase project and accounts (Joe, 2026-12-19 2A, 2026-12-20 2A). Its migrations and pgTAP tests live here with the prefix `academy_`. Its decisions are in `Workshops\Groo Academy\docs\decisions.md`.

- `20261224120000_academy_core.sql`: `academy_enrollments` (who has the course, read-only for students) and `academy_lesson_progress`.
- `20261225120000_academy_course_editor.sql`: the course as one document per course (`academy_courses`: private draft + published copy), `academy_settings` (WhatsApp number), 6 `academy_*` functions, the course itself as seed (5 modules, 25 lessons). Spec: `Workshops\Groo Academy\docs\course-editor.md`.
  - The notes (`goal`, `shows`, `quiz`) are only in the draft, and only `academy_admin_course` returns it (admins, never AI clients).
  - `lesson_key` in the progress table is now the permanent lesson id. Old '1.3' keys are deleted. A student can only start a lesson that is published and visible, so a made-up or hidden key cannot block saving.
  - **Never put real notes in this repo: it is public.** The seed has empty notes and the tests use made-up ones. The real notes are loaded after the migration from Groo Academy's `docs/course-seed.json`, through `academy_admin_save_course` (as an admin), then publish.
  - A lesson that is published or has progress cannot be dropped from the draft: hide it, publish, then delete it if nobody used it.
  - New course: create its `academy_courses` row before enrolling anyone. Without the row, lesson ids are not checked, and a made-up one would block saving later.
  - Editing the seed in the migration after it is live changes nothing: edit on `/admin/course`.
- `20261227100000_academy_lesson_opens.sql`: `academy_lesson_opens` records the first and last time a student opened a lesson. It accepts the same permanent lesson IDs as `academy_lesson_progress`. Only the server role has table access.
- **Status 2026-12-26: all three migrations are local only, on branch `academy-base`.** Pushing these migrations to the production branch applies them live and requires Joe's approval.

## Live step
- Avoid :00, :15, :30 and :45 (the reminder job writes to `profiles`). The migrations give up after 5 s if a table is busy; run them again.
- After: check that all five tables have RLS on and are not in the Realtime publication, and that anon gets 401 from `academy_admin_course`.
- Joe must be in `private.admins` to edit (`supabase/seed-admin.sql`), and the WhatsApp number is empty until he saves it on the page.

## Rollback
As a new migration, never by deleting the applied file. Put the old site back first.

**Editor only.** Deletes the draft, the published course and the WhatsApp number: export `draft`, `published` and the number from the LIVE database to a private file outside this repo first, and check the file (`npm run outline` reads only the local database, so it does not save live edits).
```sql
set lock_timeout = '5s';
drop trigger academy_lesson_progress_known_lesson on public.academy_lesson_progress;
drop function public.academy_course(text), public.academy_public_settings(), public.academy_admin_course(text),
  public.academy_admin_save_course(text, integer, jsonb), public.academy_admin_publish_course(text, integer),
  public.academy_admin_set_whatsapp(text), private.academy_lesson_progress_known_lesson(),
  private.academy_missing_kept_lessons(text, jsonb), private.academy_kept_lessons(text), private.academy_public_copy(jsonb),
  private.academy_course_problem(jsonb), private.academy_title_blank(jsonb), private.academy_title_ok(jsonb),
  private.academy_has_keys(jsonb, text[]);
drop table public.academy_courses, public.academy_settings;
drop index public.academy_lesson_progress_course_lesson_idx;
-- Only when going back to the old site with its '1.3' lesson keys (deletes all progress):
delete from public.academy_lesson_progress;
alter table public.academy_lesson_progress drop constraint academy_lesson_progress_lesson_key_check;
alter table public.academy_lesson_progress add constraint academy_lesson_progress_lesson_key_check
  check (lesson_key ~ '^(0|[1-9][0-9]?)\.[1-9][0-9]?$');
comment on column public.academy_lesson_progress.lesson_key is null;
```

**Core too** (after the editor part). Deletes all enrollments, progress and lesson opens, so export first once real students exist.
```sql
set lock_timeout = '5s';
drop table public.academy_lesson_opens;
drop table public.academy_lesson_progress;
drop table public.academy_enrollments;
drop function private.academy_lesson_progress_guard();
```
