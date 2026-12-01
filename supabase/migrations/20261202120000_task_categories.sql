-- Task categories (2026-12-01, 1A): optional categories on tasks.
-- Defaults Work / Study / Family for everyone; users add their own (name + 1 of 6 colors), max 12.
-- A task without a category shows under "Other". Private: owner only, like tasks.

-- Categories ---------------------------------------------------------------------------------
-- key: set only for the 3 defaults ('work', 'study', 'family'). name null on a default = the app
-- shows its translated name; renaming a default sets name. A user category always has a name.
create table public.task_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text check (key in ('work', 'study', 'family')),
  name text check (name is null or (name = btrim(name) and char_length(name) between 1 and 20)),
  -- One of the 6 color keys of the app palette (src/lib/taskCategories.ts).
  color text not null check (color in ('green', 'blue', 'purple', 'orange', 'pink', 'teal')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint task_categories_name_or_key check (key is not null or name is not null),
  -- Target of the tasks foreign key below: a task may only use its owner's category.
  constraint task_categories_id_user_key unique (id, user_id)
);
-- No two categories of one user with the same name (a default counts by its key until renamed).
create unique index task_categories_user_name_idx
  on public.task_categories (user_id, lower(coalesce(name, key)));
-- Each default at most once per user (also makes the seeding below safe to re-run).
create unique index task_categories_user_default_idx
  on public.task_categories (user_id, key) where key is not null;

alter table public.task_categories enable row level security;

-- Start from zero, then grant only what the app needs. No anon access at all.
revoke all on public.task_categories from public, anon, authenticated;
grant select, delete on public.task_categories to authenticated;
-- The app may pick the id (optimistic rows keep it). user_id and key are never writable.
grant insert (id, name, color) on public.task_categories to authenticated;
grant update (name, color) on public.task_categories to authenticated;

create policy "read own task categories"
  on public.task_categories for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "add own task categories"
  on public.task_categories for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "edit own task categories"
  on public.task_categories for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "delete own task categories"
  on public.task_categories for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- AI clients (OAuth tokens with a client_id claim) may read categories and put a task in one
-- (a task field, D5A), but never add, change or delete categories (like habit notes).
create policy "AI clients cannot add task categories"
  on public.task_categories as restrictive for insert
  to authenticated
  with check ((select auth.jwt() ->> 'client_id') is null);
create policy "AI clients cannot change task categories"
  on public.task_categories as restrictive for update
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);
create policy "AI clients cannot delete task categories"
  on public.task_categories as restrictive for delete
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);

-- Max 12 per user, and updated_at on every change.
create function private.task_categories_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- One user's adds run one at a time, so two quick adds can't pass 12 together.
    perform pg_advisory_xact_lock(hashtextextended('task_categories:' || new.user_id::text, 0));
    if (select count(*) from public.task_categories c where c.user_id = new.user_id) >= 12 then
      raise exception 'too many task categories' using errcode = '54000';
    end if;
  else
    new.updated_at := now();
  end if;
  return new;
end;
$$;
revoke execute on function private.task_categories_guard() from public, anon, authenticated;

create trigger task_categories_guard
  before insert or update on public.task_categories
  for each row execute function private.task_categories_guard();

-- Defaults -----------------------------------------------------------------------------------
-- Work / Study / Family for every new profile (a profile is made for each new auth user).
create function private.seed_task_categories()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.task_categories (user_id, key, color)
  values (new.id, 'work', 'blue'), (new.id, 'study', 'purple'), (new.id, 'family', 'orange')
  on conflict do nothing;
  return new;
end;
$$;
revoke execute on function private.seed_task_categories() from public, anon, authenticated;

create trigger profiles_seed_task_categories
  after insert on public.profiles
  for each row execute function private.seed_task_categories();

-- Everyone who already has a profile.
insert into public.task_categories (user_id, key, color)
select p.id, d.key, d.color
from public.profiles p
cross join (values ('work', 'blue', 1), ('study', 'purple', 2), ('family', 'orange', 3)) as d (key, color, ord)
order by p.id, d.ord
on conflict do nothing;

-- Tasks get an optional category -------------------------------------------------------------
-- Composite foreign key: the category must belong to the task's owner. Deleting a category moves
-- its tasks to "Other" (only category_id is set to null; user_id stays).
alter table public.tasks
  add column category_id uuid,
  add constraint tasks_category_fk foreign key (category_id, user_id)
    references public.task_categories (id, user_id) on delete set null (category_id);
create index tasks_category_id_idx on public.tasks (category_id) where category_id is not null;

-- A task field like the others: the owner and AI clients may set it.
grant insert (category_id) on public.tasks to authenticated;
grant update (category_id) on public.tasks to authenticated;

-- Task reminder push shows the category ------------------------------------------------------
-- Same function as 20261201150000_task_reminders.sql plus the task's category (key + name), so
-- the push says "Work · ...". The return type changes, so drop and create again.
drop function public.task_reminders_due(timestamptz);
create function public.task_reminders_due(p_at timestamptz default now())
returns table (
  task_id uuid,
  user_id uuid,
  locale text,
  title text,
  category_key text,
  category_name text,
  subscriptions jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    t.id,
    t.user_id,
    pr.locale,
    t.title,
    c.key,
    c.name,
    (
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)
             order by s.created_at)
      from public.push_subscriptions s
      where s.user_id = t.user_id
    )
  from public.tasks t
  join public.profiles pr on pr.id = t.user_id
  left join public.task_categories c on c.id = t.category_id and c.user_id = t.user_id
  cross join lateral (select private.local_now(pr.timezone, p_at) as local_now) l
  where t.remind_at is not null
    and t.done_at is null
    and t.reminder_sent_at is null
    -- Every timezone's local day is within one day of UTC; the 2-hour window adds one more.
    and t.due_date between (p_at at time zone 'UTC')::date - 2 and (p_at at time zone 'UTC')::date + 1
    and t.due_date + t.remind_at <= l.local_now
    and l.local_now - (t.due_date + t.remind_at) < interval '2 hours'
    and exists (select 1 from public.push_subscriptions s where s.user_id = t.user_id)
  order by t.due_date, t.remind_at, t.created_at;
$$;
revoke execute on function public.task_reminders_due(timestamptz) from public, anon, authenticated;
grant execute on function public.task_reminders_due(timestamptz) to service_role;
