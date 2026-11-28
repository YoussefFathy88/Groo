-- Tasks (2026-11-29, D1A/D2A/D4A): one private to-do list per user.
-- A task with a day shows on Today; no day = "Later". No points, no streaks, never shared.

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- The app trims; the DB refuses untrimmed or empty titles too.
  title text not null check (title = btrim(title) and char_length(title) between 1 and 120),
  due_date date, -- a local date, never a time. null = Later
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index tasks_user_id_due_date_idx on public.tasks (user_id, due_date);

-- Row Level Security: owner only. Tasks are never visible to group mates.
alter table public.tasks enable row level security;

-- Start from zero, then grant only what the app needs. No anon access at all.
revoke all on public.tasks from public, anon, authenticated;
grant select, delete on public.tasks to authenticated;
-- The app may pick the id (so optimistic rows keep it); user_id always comes from auth.uid().
grant insert (id, title, due_date, done_at) on public.tasks to authenticated;
grant update (title, due_date, done_at) on public.tasks to authenticated;

create policy "read own tasks"
  on public.tasks for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "add own tasks"
  on public.tasks for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "edit own tasks"
  on public.tasks for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "delete own tasks"
  on public.tasks for delete
  to authenticated
  using ((select auth.uid()) = user_id);
