-- Notes (2026-12-01, 1A): one optional plain-text note on each task and each habit.
-- Private: never shown to friends, even on a shared habit.
--
-- Habits can be read by group mates ("read habits shared with me"), so a habit note is NOT a
-- column on habits: it lives in its own owner-only table. Tasks are owner-only already, so a
-- task note is a plain column. Both: max 2000 characters, trimmed by the app (the DB refuses
-- untrimmed or empty notes too); no note = no row / null.

-- Task notes -----------------------------------------------------------------------------
alter table public.tasks
  add column note text
  check (note is null or (note = btrim(note) and char_length(note) between 1 and 2000));

-- Same column grants pattern as the other task fields (user_id still never writable). AI clients
-- may edit a task note like any other task field (decision "Notes (1A)"); only habit notes are
-- read-only for them (below).
grant insert (note) on public.tasks to authenticated;
grant update (note) on public.tasks to authenticated;

-- Habit notes ----------------------------------------------------------------------------
create table public.habit_notes (
  habit_id uuid primary key references public.habits (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  note text not null check (note = btrim(note) and char_length(note) between 1 and 2000),
  updated_at timestamptz not null default now()
);
-- RLS filters on user_id and the app reads by it.
create index habit_notes_user_id_idx on public.habit_notes (user_id);

alter table public.habit_notes enable row level security;

-- Start from zero, then grant only what the app needs. No anon access at all.
revoke all on public.habit_notes from public, anon, authenticated;
grant select, delete on public.habit_notes to authenticated;
grant insert (habit_id, note, updated_at) on public.habit_notes to authenticated;
-- habit_id too: PostgREST upserts (what the app sends) set every sent column on conflict.
grant update (habit_id, note, updated_at) on public.habit_notes to authenticated;

-- Owner only. Writing also needs the habit to be the caller's own (no notes on a friend's habit).
create policy "read own habit notes"
  on public.habit_notes for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "add notes to own habits"
  on public.habit_notes for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.habits h
      where h.id = habit_id and h.user_id = (select auth.uid())
    )
  );

create policy "edit own habit notes"
  on public.habit_notes for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.habits h
      where h.id = habit_id and h.user_id = (select auth.uid())
    )
  );

create policy "delete own habit notes"
  on public.habit_notes for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- AI clients (OAuth tokens with a client_id claim, like Claude / ChatGPT) may read their own
-- notes, but never write them: they cannot change habits either (server hardening, D5A).
create policy "AI clients cannot add habit notes"
  on public.habit_notes as restrictive for insert
  to authenticated
  with check ((select auth.jwt() ->> 'client_id') is null);
create policy "AI clients cannot change habit notes"
  on public.habit_notes as restrictive for update
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);
create policy "AI clients cannot delete habit notes"
  on public.habit_notes as restrictive for delete
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);
