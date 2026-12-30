-- Groo Academy lesson materials: notes, prompts to copy and links under a lesson video.
-- They live in their own table, never inside the course document: the published course is public,
-- and paid lessons' materials must reach paying students only. academy_lesson_materials is the one
-- place that decides who gets them; reading them does not count as opening the lesson.
-- All four functions refuse AI clients (tokens with a client_id claim).
-- This repo is public: never put a real prompt, name or number in this file or its tests.

set lock_timeout = '5s';

create table public.academy_lesson_materials (
  course_key text not null
    check (char_length(course_key) <= 40 and course_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  -- Permanent course lesson ID, like 'intro-me'.
  lesson_key text not null
    check (char_length(lesson_key) <= 40 and lesson_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  blocks jsonb not null default '[]'::jsonb check (jsonb_typeof(blocks) = 'array'),
  visible boolean not null default false,
  version integer not null default 1 check (version >= 1),
  updated_at timestamptz not null default now(),
  primary key (course_key, lesson_key)
);
comment on table public.academy_lesson_materials is
  'Notes, prompts and links per lesson. Reached only through the academy_* functions.';
comment on column public.academy_lesson_materials.visible is 'False = only the admin sees them.';

-- RLS on and no policies: nothing for anon or authenticated, even if a grant slips in later.
alter table public.academy_lesson_materials enable row level security;
revoke all on public.academy_lesson_materials from public, anon, authenticated, service_role;

-- Shape ---------------------------------------------------------------------------------------
-- Null when the blocks are valid, else the place of the first problem. Types are tested step by
-- step before any value is read, so odd JSON gives an answer here and never a cast error.
create function private.academy_materials_problem(p_blocks jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  -- Something to read: not only spaces or invisible characters (as in academy_title_blank).
  c_visible constant text := '[^\s\u0001-\u001F\u007F-\u00A0\u00AD\u034F\u061C\u115F\u1160\u1680\u17B4\u17B5\u180B-\u180F\u2000-\u200F\u2028-\u202F\u205F-\u206F\u2800\u3000\u3164\uFE00-\uFE0F\uFEFF\uFFA0\U000E0000-\U000E0FFF]';
  v_block jsonb;
  v_keys text[];
  v_kind text;
  v_key text;
  v_ids text[] := '{}';
  v_at text;
  n integer := 0;
begin
  if p_blocks is null or jsonb_typeof(p_blocks) <> 'array' then return 'blocks'; end if;
  if octet_length(p_blocks::text) > 200 * 1024 then return 'size'; end if;
  if jsonb_array_length(p_blocks) > 40 then return 'blocks: more than 40'; end if;

  for v_block in select e from jsonb_array_elements(p_blocks) with ordinality t(e, i) order by i loop
    v_at := 'blocks[' || n || ']';
    n := n + 1;
    if jsonb_typeof(v_block) <> 'object' or jsonb_typeof(v_block -> 'kind') is distinct from 'string' then
      return v_at;
    end if;
    v_kind := v_block ->> 'kind';
    v_keys := case v_kind
      when 'note' then array['id', 'kind', 'title', 'text']
      when 'prompt' then array['id', 'kind', 'title', 'text', 'file_name']
      when 'link' then array['id', 'kind', 'title', 'url']
    end;
    if v_keys is null then return v_at || '.kind'; end if;
    -- Exactly the keys of this kind, all of them text.
    if not private.academy_has_keys(v_block, v_keys) then return v_at; end if;
    foreach v_key in array v_keys loop
      if jsonb_typeof(v_block -> v_key) <> 'string' then return v_at || '.' || v_key; end if;
    end loop;

    if v_block ->> 'id' !~ '^[a-z0-9-]{1,40}$' then return v_at || '.id'; end if;
    if v_block ->> 'id' = any (v_ids) then return v_at || '.id: used twice'; end if;
    v_ids := v_ids || (v_block ->> 'id');
    if char_length(v_block ->> 'title') > 120 then return v_at || '.title'; end if;

    if v_kind = 'link' then
      if v_block ->> 'title' !~ c_visible then return v_at || '.title'; end if;
      if char_length(v_block ->> 'url') > 2000
         or v_block ->> 'url' !~ '^https://[^\s\u0001-\u001F\u007F-\u00A0\u1680\u2000-\u200F\u2028-\u202F\u205F-\u206F\u3000\uFEFF]+$'
      then return v_at || '.url'; end if;
    else
      if char_length(v_block ->> 'text') > 20000 or v_block ->> 'text' !~ c_visible then
        return v_at || '.text';
      end if;
      if v_kind = 'prompt' and v_block ->> 'file_name' <> ''
         and v_block ->> 'file_name' !~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$'
      then return v_at || '.file_name'; end if;
    end if;
  end loop;
  return null;
end;
$$;
revoke execute on function private.academy_materials_problem(jsonb)
  from public, anon, authenticated, service_role;

-- Students ------------------------------------------------------------------------------------
-- The blocks, or null. The same null for a lesson that does not exist, is hidden, has nothing to
-- show or is not the caller's, so the answer says nothing about what is there.
create function public.academy_lesson_materials(p_course_key text, p_lesson_key text)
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
    select m.blocks
    from public.academy_lesson_materials m
    where m.course_key = p_course_key and m.lesson_key = p_lesson_key and m.visible
      and exists (
        select 1 from public.academy_courses c
        where c.course_key = m.course_key
          and jsonb_path_exists(c.published, '$.modules[*].lessons[*] ? (@.id == $id)',
            jsonb_build_object('id', m.lesson_key))
      )
      and (
        exists (
          select 1 from public.academy_enrollments e
          where e.user_id = auth.uid() and e.course_key = m.course_key and e.revoked_at is null
        )
        or exists (
          select 1 from public.academy_free_lessons f
          where f.course_key = m.course_key and f.lesson_key = m.lesson_key
        )
      )
  );
end;
$$;
comment on function public.academy_lesson_materials(text, text) is
  'Public: a lesson''s materials for a student of the course, or anyone when the lesson is free. Else null. Records nothing.';

-- Admin ---------------------------------------------------------------------------------------
create function public.academy_admin_lesson_materials(p_course_key text, p_lesson_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (auth.jwt() ->> 'client_id') is not null or public.is_admin() is not true then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return coalesce(
    (select jsonb_build_object('blocks', m.blocks, 'visible', m.visible, 'version', m.version)
     from public.academy_lesson_materials m
     where m.course_key = p_course_key and m.lesson_key = p_lesson_key),
    jsonb_build_object('blocks', '[]'::jsonb, 'visible', false, 'version', 0)
  );
end;
$$;
comment on function public.academy_admin_lesson_materials(text, text) is
  'Admins only: materials, visibility and version of a lesson. Version 0 = nothing saved.';

create function public.academy_admin_materials_summary(p_course_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (auth.jwt() ->> 'client_id') is not null or public.is_admin() is not true then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'lesson_key', m.lesson_key, 'count', jsonb_array_length(m.blocks), 'visible', m.visible
    ) order by m.lesson_key), '[]'::jsonb)
    from public.academy_lesson_materials m
    where m.course_key = p_course_key
  );
end;
$$;
comment on function public.academy_admin_materials_summary(text) is
  'Admins only: how many materials each lesson has and whether students see them.';

create function public.academy_admin_save_lesson_materials(
  p_course_key text, p_lesson_key text, p_version integer, p_blocks jsonb, p_visible boolean)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_version integer;
  v_problem text;
begin
  if (auth.jwt() ->> 'client_id') is not null or public.is_admin() is not true then
    raise exception 'admins only' using errcode = '42501';
  end if;
  -- Before the lock, so a big value does not hold it.
  v_problem := private.academy_materials_problem(p_blocks);
  if v_problem is not null or p_visible is null then
    raise exception 'invalid_materials' using errcode = 'P0001', detail = coalesce(v_problem, 'visible');
  end if;
  -- The draft, so materials can be written before the lesson is published.
  if not exists (
    select 1 from public.academy_courses c
    where c.course_key = p_course_key
      and jsonb_path_exists(c.draft, '$.modules[*].lessons[*] ? (@.id == $id)',
        jsonb_build_object('id', p_lesson_key))
  ) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  select m.version into v_version
  from public.academy_lesson_materials m
  where m.course_key = p_course_key and m.lesson_key = p_lesson_key
  for update;
  if not found then
    if p_version is distinct from 0 then
      raise exception 'version_conflict' using errcode = 'P0001';
    end if;
    -- Two first saves at once: the second one waits here, inserts nothing and is told.
    insert into public.academy_lesson_materials (course_key, lesson_key, blocks, visible)
    values (p_course_key, p_lesson_key, p_blocks, p_visible)
    on conflict do nothing
    returning version into v_version;
    if not found then
      raise exception 'version_conflict' using errcode = 'P0001';
    end if;
    return v_version;
  end if;
  if v_version is distinct from p_version then
    raise exception 'version_conflict' using errcode = 'P0001';
  end if;
  update public.academy_lesson_materials m
  set blocks = p_blocks, visible = p_visible, version = m.version + 1, updated_at = now()
  where m.course_key = p_course_key and m.lesson_key = p_lesson_key
  returning m.version into v_version;
  return v_version;
end;
$$;
comment on function public.academy_admin_save_lesson_materials(text, text, integer, jsonb, boolean) is
  'Admins only: saves a lesson''s materials if p_version is still the current one (0 = first save). Returns the new version.';

-- New functions start open to everyone: close first, then open to the right roles.
revoke execute on function
  public.academy_lesson_materials(text, text),
  public.academy_admin_lesson_materials(text, text),
  public.academy_admin_materials_summary(text),
  public.academy_admin_save_lesson_materials(text, text, integer, jsonb, boolean)
from public, anon, authenticated, service_role;
grant execute on function public.academy_lesson_materials(text, text) to anon, authenticated;
-- Signed-in users may call these; they refuse anybody who is not an admin.
grant execute on function
  public.academy_admin_lesson_materials(text, text),
  public.academy_admin_materials_summary(text),
  public.academy_admin_save_lesson_materials(text, text, integer, jsonb, boolean)
to authenticated;

reset lock_timeout;
