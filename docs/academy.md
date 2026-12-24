# Groo Academy in Groo's database

Groo Academy (paid course site, `Workshops\Groo Academy`) shares Groo's Supabase project and accounts (Joe, 2026-12-19 2A, 2026-12-20 2A). Its migrations and pgTAP tests live here with the prefix `academy_`. Its decisions are in `Workshops\Groo Academy\docs\decisions.md`.

- `20261224120000_academy_core.sql`: `academy_enrollments` (who has the course, read-only for students) and `academy_lesson_progress`.
- **Status 2026-12-24: local only, on branch `academy-slice-2`.** Pushing the production branch applies migrations, so merging this branch there IS the live step: only with Joe's yes.

## Live step
- Avoid :00, :15, :30 and :45 (the reminder job writes to `profiles`). The migration gives up after 5 s if `profiles` is busy; run it again.
- After: check that both tables have RLS on and are not in the Realtime publication.

## Rollback
As a new migration, never by deleting the applied file. It deletes all enrollments and progress, so export first once real students exist.
```sql
set lock_timeout = '5s';
drop table public.academy_lesson_progress;
drop table public.academy_enrollments;
drop function private.academy_lesson_progress_guard();
```
