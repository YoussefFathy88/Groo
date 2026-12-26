-- Groo Academy course editor: Joe edits the course on the site (/admin/course), students read the
-- published copy. Spec: Groo Academy docs/course-editor.md.
-- The draft holds private planning notes (goal, shows, quiz). They leave the database only through
-- academy_admin_course, which checks public.is_admin(): admins only, never an AI client's token.
-- Errors the page handles (P0001): version_conflict, lesson_in_use, not_ready, invalid_course,
-- invalid_number, not_found. DETAIL says where.
-- This repo is public: never put a real planning note in this file or its tests.

-- Changing the progress check locks that table: give up fast instead of queueing.
set lock_timeout = '5s';

-- Lesson progress uses permanent lesson ids --------------------------------------------------
-- Was "module.lesson" ('1.3'), which changed meaning when lessons moved. No old row fits the new
-- format; there are only local test rows.
alter table public.academy_lesson_progress drop constraint academy_lesson_progress_lesson_key_check;
delete from public.academy_lesson_progress where lesson_key !~ '^[a-z0-9]+(-[a-z0-9]+)*$';
alter table public.academy_lesson_progress add constraint academy_lesson_progress_lesson_key_check
  check (char_length(lesson_key) <= 40 and lesson_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
comment on column public.academy_lesson_progress.lesson_key is
  'Permanent lesson id from the course document, not the number students see.';
-- "Which lessons were used in this course" runs on every save.
create index academy_lesson_progress_course_lesson_idx
  on public.academy_lesson_progress (course_key, lesson_key);

-- Tables -------------------------------------------------------------------------------------
create table public.academy_courses (
  course_key text primary key
    check (char_length(course_key) <= 40 and course_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  draft jsonb not null check (jsonb_typeof(draft) = 'object'),
  draft_version integer not null default 1 check (draft_version >= 1),
  published jsonb check (jsonb_typeof(published) = 'object'),
  published_version integer check (published_version between 1 and draft_version),
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint academy_courses_published_together
    check (num_nulls(published, published_version, published_at) in (0, 3))
);
comment on table public.academy_courses is
  'One row per course. Reached only through the academy_* functions.';
comment on column public.academy_courses.draft is
  'What the admin edits. PRIVATE: has planning notes (goal, shows, quiz) and hidden items.';
comment on column public.academy_courses.published is
  'What students see: no notes, no hidden items. Written only by publishing.';
comment on column public.academy_courses.published_version is 'The draft_version that was published.';
comment on column public.academy_courses.updated_at is 'Last draft save.';

create table public.academy_settings (
  id boolean primary key default true check (id),
  whatsapp_number text check (whatsapp_number ~ '^201[0125][0-9]{8}$')
);
comment on table public.academy_settings is
  'One row of site settings. Reached only through the academy_* functions.';
comment on column public.academy_settings.whatsapp_number is
  'Egyptian mobile, digits only (201XXXXXXXXX). Null = the site uses its own setting.';

-- RLS on and no policies: nothing for anon or authenticated, even if a grant slips in later.
alter table public.academy_courses enable row level security;
alter table public.academy_settings enable row level security;
revoke all on public.academy_courses, public.academy_settings
  from public, anon, authenticated, service_role;
-- Read only, so nothing skips the checks in the save and publish functions.
grant select on public.academy_courses, public.academy_settings to service_role;

-- Helpers (schema private: not served by the API) --------------------------------------------
-- True only for an object with exactly these keys.
create function private.academy_has_keys(p_value jsonb, p_keys text[])
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_value is null or jsonb_typeof(p_value) <> 'object' then
    return false;
  end if;
  return p_value ?& p_keys
    and (select count(*) from jsonb_object_keys(p_value)) = cardinality(p_keys);
end;
$$;

-- True only for {"ar": text, "en": text}, each at most 120 characters. Empty is fine in a draft.
create function private.academy_title_ok(p_value jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  if not private.academy_has_keys(p_value, array['ar', 'en']) then
    return false;
  end if;
  return jsonb_typeof(p_value -> 'ar') = 'string' and jsonb_typeof(p_value -> 'en') = 'string'
    and char_length(p_value ->> 'ar') <= 120 and char_length(p_value ->> 'en') <= 120;
end;
$$;

-- True when either language has nothing to read (only spaces or invisible characters).
create function private.academy_title_blank(p_title jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_title ->> 'ar', '') !~ '[^\s\u0001-\u001F\u007F-\u00A0\u00AD\u034F\u061C\u115F\u1160\u1680\u17B4\u17B5\u180B-\u180F\u2000-\u200F\u2028-\u202F\u205F-\u206F\u2800\u3000\u3164\uFE00-\uFE0F\uFEFF\uFFA0\U000E0000-\U000E0FFF]'
    or coalesce(p_title ->> 'en', '') !~ '[^\s\u0001-\u001F\u007F-\u00A0\u00AD\u034F\u061C\u115F\u1160\u1680\u17B4\u17B5\u180B-\u180F\u2000-\u200F\u2028-\u202F\u205F-\u206F\u2800\u3000\u3164\uFE00-\uFE0F\uFEFF\uFFA0\U000E0000-\U000E0FFF]';
$$;

-- Null when the document is valid, else the place of the first problem. Types are tested step by
-- step before any value is read, so odd JSON gives an answer here and never a cast error.
create function private.academy_course_problem(p_course jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_module jsonb;
  v_lesson jsonb;
  v_note text;
  v_ids text[] := '{}';
  v_lessons integer := 0;
  v_at text;
  m integer := 0;
  l integer;
begin
  if p_course is null then return 'course'; end if;
  if octet_length(p_course::text) > 300 * 1024 then return 'size'; end if;
  if not private.academy_has_keys(p_course, array['title', 'modules']) then return 'course'; end if;
  if not private.academy_title_ok(p_course -> 'title') then return 'title'; end if;
  if jsonb_typeof(p_course -> 'modules') <> 'array' then return 'modules'; end if;
  if jsonb_array_length(p_course -> 'modules') > 20 then return 'modules: more than 20'; end if;

  for v_module in select e from jsonb_array_elements(p_course -> 'modules') with ordinality t(e, n) order by n loop
    v_at := 'modules[' || m || ']';
    m := m + 1;
    if not private.academy_has_keys(v_module, array['id', 'title', 'hidden', 'lessons']) then return v_at; end if;
    if jsonb_typeof(v_module -> 'id') <> 'string' or char_length(v_module ->> 'id') > 40
       or v_module ->> 'id' !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then return v_at || '.id'; end if;
    if v_module ->> 'id' = any (v_ids) then return v_at || '.id: used twice'; end if;
    v_ids := v_ids || (v_module ->> 'id');
    if not private.academy_title_ok(v_module -> 'title') then return v_at || '.title'; end if;
    if jsonb_typeof(v_module -> 'hidden') <> 'boolean' then return v_at || '.hidden'; end if;
    if jsonb_typeof(v_module -> 'lessons') <> 'array' then return v_at || '.lessons'; end if;
    v_lessons := v_lessons + jsonb_array_length(v_module -> 'lessons');
    if v_lessons > 150 then return 'lessons: more than 150'; end if;

    l := 0;
    for v_lesson in select e from jsonb_array_elements(v_module -> 'lessons') with ordinality t(e, n) order by n loop
      v_at := 'modules[' || (m - 1) || '].lessons[' || l || ']';
      l := l + 1;
      if not private.academy_has_keys(v_lesson,
        array['id', 'title', 'minutes', 'hidden', 'goal', 'shows', 'quiz']) then return v_at; end if;
      if jsonb_typeof(v_lesson -> 'id') <> 'string' or char_length(v_lesson ->> 'id') > 40
         or v_lesson ->> 'id' !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then return v_at || '.id'; end if;
      if v_lesson ->> 'id' = any (v_ids) then return v_at || '.id: used twice'; end if;
      v_ids := v_ids || (v_lesson ->> 'id');
      if not private.academy_title_ok(v_lesson -> 'title') then return v_at || '.title'; end if;
      -- The text test refuses fractions, signs and huge numbers before the cast.
      if jsonb_typeof(v_lesson -> 'minutes') <> 'number' or v_lesson ->> 'minutes' !~ '^[0-9]{1,3}$' then
        return v_at || '.minutes';
      end if;
      if (v_lesson ->> 'minutes')::integer not between 1 and 180 then return v_at || '.minutes'; end if;
      if jsonb_typeof(v_lesson -> 'hidden') <> 'boolean' then return v_at || '.hidden'; end if;
      foreach v_note in array array['goal', 'shows', 'quiz'] loop
        if jsonb_typeof(v_lesson -> v_note) <> 'string' or char_length(v_lesson ->> v_note) > 1000 then
          return v_at || '.' || v_note;
        end if;
      end loop;
    end loop;
  end loop;
  return null;
end;
$$;

-- The students' copy: visible items only, built from named fields. A field added to the draft
-- later stays private until it is named here.
create function private.academy_public_copy(p_course jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'title', jsonb_build_object('ar', p_course #>> '{title,ar}', 'en', p_course #>> '{title,en}'),
    'modules', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.e ->> 'id',
        'title', jsonb_build_object('ar', m.e #>> '{title,ar}', 'en', m.e #>> '{title,en}'),
        'hidden', false,
        'lessons', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', l.e ->> 'id',
            'title', jsonb_build_object('ar', l.e #>> '{title,ar}', 'en', l.e #>> '{title,en}'),
            'minutes', (l.e ->> 'minutes')::integer,
            'hidden', false
          ) order by l.n)
          from jsonb_array_elements(m.e -> 'lessons') with ordinality l(e, n)
          where l.e -> 'hidden' = 'false'::jsonb
        ), '[]'::jsonb)
      ) order by m.n)
      from jsonb_array_elements(p_course -> 'modules') with ordinality m(e, n)
      where m.e -> 'hidden' = 'false'::jsonb
    ), '[]'::jsonb)
  );
$$;

-- Lessons that must stay in the draft: any student has a progress row for it (revoked students
-- too), or students can see it now. To delete a published lesson nobody used: hide, publish, delete.
create function private.academy_kept_lessons(p_course_key text)
returns table (lesson_id text)
language sql
stable
set search_path = ''
as $$
  select p.lesson_key from public.academy_lesson_progress p where p.course_key = p_course_key
  union
  select l.e ->> 'id'
  from public.academy_courses c, jsonb_array_elements(c.published -> 'modules') m(e),
    jsonb_array_elements(m.e -> 'lessons') l(e)
  where c.course_key = p_course_key;
$$;

-- The kept lessons this document lacks, or null.
create function private.academy_missing_kept_lessons(p_course_key text, p_course jsonb)
returns text
language sql
stable
set search_path = ''
as $$
  select string_agg(k.lesson_id, ', ' order by k.lesson_id)
  from private.academy_kept_lessons(p_course_key) k
  where k.lesson_id <> all (array(
    select l.e ->> 'id'
    from jsonb_array_elements(p_course -> 'modules') m(e), jsonb_array_elements(m.e -> 'lessons') l(e)
  ));
$$;

-- A student can only start a lesson that students can see: one in the published copy (hidden lessons
-- and draft-only lessons are not in it). Without this, a made-up or hidden lesson_key would count as a
-- used lesson and block saving or deleting. Rows that already exist can still be saved after their
-- lesson is hidden. The row lock makes "first student starts it" and "admin deletes it" wait for each
-- other. After insert: row security has already passed; a row's keys cannot be changed afterwards
-- (academy_lesson_progress_guard).
create function private.academy_lesson_progress_known_lesson()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_published jsonb;
begin
  select c.published into v_published
  from public.academy_courses c
  where c.course_key = new.course_key
  for key share;
  if found and not coalesce(jsonb_path_exists(v_published, '$.modules[*].lessons[*] ? (@.id == $id)',
    jsonb_build_object('id', new.lesson_key)), false) then
    raise exception 'unknown lesson' using errcode = '23503';
  end if;
  return null;
end;
$$;
create trigger academy_lesson_progress_known_lesson
  after insert on public.academy_lesson_progress
  for each row execute function private.academy_lesson_progress_known_lesson();

revoke execute on function
  private.academy_has_keys(jsonb, text[]),
  private.academy_title_ok(jsonb),
  private.academy_title_blank(jsonb),
  private.academy_course_problem(jsonb),
  private.academy_public_copy(jsonb),
  private.academy_kept_lessons(text),
  private.academy_missing_kept_lessons(text, jsonb),
  private.academy_lesson_progress_known_lesson()
from public, anon, authenticated, service_role;

-- Site functions -----------------------------------------------------------------------------
create function public.academy_course(p_course_key text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select c.published from public.academy_courses c where c.course_key = p_course_key;
$$;
comment on function public.academy_course(text) is
  'The published course (no notes, no hidden items), or null. Public.';

create function public.academy_public_settings()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('whatsapp_number', (select s.whatsapp_number from public.academy_settings s));
$$;
comment on function public.academy_public_settings() is 'Settings every visitor may see. Public.';

-- Admin functions ----------------------------------------------------------------------------
create function public.academy_admin_course(p_course_key text)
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
    select jsonb_build_object(
      'draft', c.draft,
      'draft_version', c.draft_version,
      'published_version', c.published_version,
      'published_at', c.published_at,
      'used_lessons', (
        select coalesce(jsonb_agg(k.lesson_id order by k.lesson_id), '[]'::jsonb)
        from private.academy_kept_lessons(c.course_key) k
      ),
      'whatsapp_number', (select s.whatsapp_number from public.academy_settings s)
    )
    from public.academy_courses c
    where c.course_key = p_course_key
  );
end;
$$;
comment on function public.academy_admin_course(text) is
  'Admins only: the draft with its private notes, versions, WhatsApp number, and used_lessons: lessons with progress or published now, which cannot be deleted.';

create function public.academy_admin_save_course(p_course_key text, p_version integer, p_draft jsonb)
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
  if public.is_admin() is not true then
    raise exception 'admins only' using errcode = '42501';
  end if;
  -- Before the lock, so a big document does not hold it.
  v_problem := private.academy_course_problem(p_draft);
  if v_problem is not null then
    raise exception 'invalid_course' using errcode = 'P0001', detail = v_problem;
  end if;

  select c.draft_version into v_version
  from public.academy_courses c where c.course_key = p_course_key for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if v_version is distinct from p_version then
    raise exception 'version_conflict' using errcode = 'P0001';
  end if;
  v_problem := private.academy_missing_kept_lessons(p_course_key, p_draft);
  if v_problem is not null then
    raise exception 'lesson_in_use' using errcode = 'P0001', detail = v_problem;
  end if;

  update public.academy_courses c
  set draft = p_draft, draft_version = c.draft_version + 1, updated_at = now()
  where c.course_key = p_course_key
  returning c.draft_version into v_version;
  return v_version;
end;
$$;
comment on function public.academy_admin_save_course(text, integer, jsonb) is
  'Admins only: replaces the draft if p_version is still the current one. Returns the new version. A lesson with progress or published now cannot be dropped (lesson_in_use, ids in DETAIL).';

create function public.academy_admin_publish_course(p_course_key text, p_version integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_course public.academy_courses;
  v_public jsonb;
  v_problem text;
begin
  if public.is_admin() is not true then
    raise exception 'admins only' using errcode = '42501';
  end if;
  select c.* into v_course
  from public.academy_courses c where c.course_key = p_course_key for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if v_course.draft_version is distinct from p_version then
    raise exception 'version_conflict' using errcode = 'P0001';
  end if;
  -- The draft was checked when saved; this covers a draft changed by hand in SQL.
  v_problem := private.academy_course_problem(v_course.draft);
  if v_problem is not null then
    raise exception 'invalid_course' using errcode = 'P0001', detail = v_problem;
  end if;
  v_problem := private.academy_missing_kept_lessons(p_course_key, v_course.draft);
  if v_problem is not null then
    raise exception 'lesson_in_use' using errcode = 'P0001', detail = v_problem;
  end if;

  v_public := private.academy_public_copy(v_course.draft);
  if jsonb_array_length(v_public -> 'modules') = 0 then
    raise exception 'not_ready' using errcode = 'P0001', detail = 'no visible module';
  end if;
  if private.academy_title_blank(v_public -> 'title') then
    raise exception 'not_ready' using errcode = 'P0001', detail = 'course title';
  end if;
  select string_agg(x.id, ', ') into v_problem
  from (
    select m.e ->> 'id' as id
    from jsonb_array_elements(v_public -> 'modules') m(e)
    where private.academy_title_blank(m.e -> 'title') or jsonb_array_length(m.e -> 'lessons') = 0
    union all
    select l.e ->> 'id'
    from jsonb_array_elements(v_public -> 'modules') m(e), jsonb_array_elements(m.e -> 'lessons') l(e)
    where private.academy_title_blank(l.e -> 'title')
  ) x;
  if v_problem is not null then
    raise exception 'not_ready' using errcode = 'P0001', detail = v_problem;
  end if;

  update public.academy_courses c
  set published = v_public, published_version = c.draft_version, published_at = now()
  where c.course_key = p_course_key
  returning c.* into v_course;
  return jsonb_build_object(
    'published_version', v_course.published_version,
    'published_at', v_course.published_at
  );
end;
$$;
comment on function public.academy_admin_publish_course(text, integer) is
  'Admins only: copies the draft to the students'' copy, without notes and hidden items.';

create function public.academy_admin_set_whatsapp(p_number text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_number text;
begin
  if public.is_admin() is not true then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_number !~ '^201[0125][0-9]{8}$' then
    raise exception 'invalid_number' using errcode = 'P0001';
  end if;
  insert into public.academy_settings as s (id, whatsapp_number) values (true, p_number)
  on conflict (id) do update set whatsapp_number = excluded.whatsapp_number
  returning s.whatsapp_number into v_number;
  return v_number;
end;
$$;
comment on function public.academy_admin_set_whatsapp(text) is
  'Admins only: sets the WhatsApp number (201XXXXXXXXX); null clears it.';

-- New functions start open to everyone: close first, then open to the right roles.
revoke execute on function
  public.academy_course(text),
  public.academy_public_settings(),
  public.academy_admin_course(text),
  public.academy_admin_save_course(text, integer, jsonb),
  public.academy_admin_publish_course(text, integer),
  public.academy_admin_set_whatsapp(text)
from public, anon, authenticated, service_role;
grant execute on function public.academy_course(text), public.academy_public_settings()
  to anon, authenticated;
-- Signed-in users may call these; each one refuses anybody who is not an admin.
grant execute on function
  public.academy_admin_course(text),
  public.academy_admin_save_course(text, integer, jsonb),
  public.academy_admin_publish_course(text, integer),
  public.academy_admin_set_whatsapp(text)
to authenticated;

-- Seed ---------------------------------------------------------------------------------------
insert into public.academy_settings (id) values (true);

-- Copied by script from Groo Academy docs/course-seed.json, with every note emptied: this repo is
-- public. The real notes are loaded afterwards with academy_admin_save_course (docs/academy.md).
insert into public.academy_courses (course_key, draft, draft_version, published, published_version, published_at)
select 'ai-content-company', s.draft, 1, private.academy_public_copy(s.draft), 1, now()
from (select $course${
  "title": {
    "ar": "شركة AI لصناعة المحتوى",
    "en": "AI Content Creation Company"
  },
  "modules": [
    {
      "id": "fundamentals",
      "title": {
        "ar": "الأساسيات",
        "en": "Fundamentals"
      },
      "hidden": false,
      "lessons": [
        {
          "id": "intro-me",
          "title": {
            "ar": "مين أنا؟",
            "en": "Introduction to me"
          },
          "minutes": 5,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "intro-course",
          "title": {
            "ar": "هنعمل إيه في الكورس؟",
            "en": "Introduction to the course"
          },
          "minutes": 5,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "llms",
          "title": {
            "ar": "يعني إيه LLM؟",
            "en": "What's an LLM?"
          },
          "minutes": 8,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "ai-agents",
          "title": {
            "ar": "يعني إيه AI agent؟",
            "en": "What's an AI agent?"
          },
          "minutes": 7,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "first-agent",
          "title": {
            "ar": "اعمل أول AI agent ليك",
            "en": "How to create your AI agent"
          },
          "minutes": 10,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "agent-rules",
          "title": {
            "ar": "قواعد الـAI agent",
            "en": "AI agent rules"
          },
          "minutes": 7,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "agent-skill",
          "title": {
            "ar": "الـskill بتاعة الـAI agent",
            "en": "AI agent skill"
          },
          "minutes": 8,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "agent-mcps",
          "title": {
            "ar": "وصّل الـAI agent بالعالم (MCPs)",
            "en": "Connect your AI agent with the world (MCPs)"
          },
          "minutes": 8,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        }
      ]
    },
    {
      "id": "video-editor",
      "title": {
        "ar": "موظف المونتاج",
        "en": "Video Editor Agent"
      },
      "hidden": false,
      "lessons": [
        {
          "id": "montage-start",
          "title": {
            "ar": "المونتاج بالـAI: البداية",
            "en": "Montage with AI: get started"
          },
          "minutes": 8,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "montage-faster",
          "title": {
            "ar": "المونتاج بالـAI: مونتاج أسرع",
            "en": "Montage with AI: faster montage"
          },
          "minutes": 10,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "montage-edit",
          "title": {
            "ar": "المونتاج بالـAI: إزاي تعدّل على مونتاج الـAI",
            "en": "Montage with AI: how to edit on AI montage"
          },
          "minutes": 10,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "montage-different",
          "title": {
            "ar": "المونتاج بالـAI: خلّي مونتاجك مختلف",
            "en": "Montage with AI: how to make your montage different"
          },
          "minutes": 9,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "reach-mistake",
          "title": {
            "ar": "الغلطة اللي قتلت الـreach",
            "en": "The mistake that killed my reach"
          },
          "minutes": 6,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        }
      ]
    },
    {
      "id": "social-media",
      "title": {
        "ar": "موظف السوشيال",
        "en": "Social Media Agent"
      },
      "hidden": false,
      "lessons": [
        {
          "id": "buffer-mcp",
          "title": {
            "ar": "وصّل الـagent بـBuffer MCP",
            "en": "Social media agent: connect your AI agent to Buffer MCP"
          },
          "minutes": 8,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "meta-apis",
          "title": {
            "ar": "وصّل الـagent بـMeta APIs",
            "en": "Social media agent: connect your AI agent with Meta APIs"
          },
          "minutes": 10,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "publish-prompt",
          "title": {
            "ar": "انشر فيديوهاتك بـprompt واحد",
            "en": "Social media agent: publish your videos by prompting"
          },
          "minutes": 9,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "platform-versions",
          "title": {
            "ar": "كل منصة ليها نسختها",
            "en": "Every platform gets its own version"
          },
          "minutes": 5,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "comment-to-client",
          "title": {
            "ar": "من كومنت لعميل",
            "en": "From comment to client"
          },
          "minutes": 10,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        }
      ]
    },
    {
      "id": "content-strategist",
      "title": {
        "ar": "موظف المحتوى",
        "en": "Content Strategist Agent"
      },
      "hidden": false,
      "lessons": [
        {
          "id": "train-on-videos",
          "title": {
            "ar": "درّب الـagent على كل فيديوهاتك (Whisper / ElevenLabs)",
            "en": "Train your agent on all your videos (Whisper / ElevenLabs)"
          },
          "minutes": 9,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "video-analytics",
          "title": {
            "ar": "وصّل الـagent بأرقام فيديوهاتك",
            "en": "Connect your agent with video analytics"
          },
          "minutes": 9,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "idea-hook-script",
          "title": {
            "ar": "فكرة + hook + script",
            "en": "Idea + hook + script"
          },
          "minutes": 10,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "save-share-cta",
          "title": {
            "ar": "Save + Share + CTA",
            "en": "Save + Share + CTA"
          },
          "minutes": 6,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        }
      ]
    },
    {
      "id": "your-company",
      "title": {
        "ar": "شركتك",
        "en": "Build Your Company of Agents"
      },
      "hidden": false,
      "lessons": [
        {
          "id": "one-company",
          "title": {
            "ar": "وصّل كل الـagents في شركة واحدة",
            "en": "Connect all your agents in a single company"
          },
          "minutes": 10,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "company-learns",
          "title": {
            "ar": "الشركة بتتعلم لوحدها",
            "en": "The company learns by itself"
          },
          "minutes": 8,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        },
        {
          "id": "final-project",
          "title": {
            "ar": "المشروع الأخير",
            "en": "The final project"
          },
          "minutes": 8,
          "hidden": false,
          "goal": "",
          "shows": "",
          "quiz": ""
        }
      ]
    }
  ]
}$course$::jsonb as draft) s;

do $$
declare
  v_problem text;
begin
  select private.academy_course_problem(c.draft) into v_problem
  from public.academy_courses c where c.course_key = 'ai-content-company';
  if v_problem is not null then
    raise exception 'seed course is not valid: %', v_problem;
  end if;
end;
$$;

reset lock_timeout;
