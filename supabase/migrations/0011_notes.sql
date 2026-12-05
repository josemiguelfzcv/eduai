-- Note taking: a student's notes, and the handwriting on their pages.
--
-- Additive only: two new tables, with no function and no trigger, and nothing changed in what exists. The application before
-- this migration never reads them, and with this migration missing Note taking answers that it is not set up yet
-- while everything else works as before. Running it twice is safe.
--
-- Apply to staging first (npm run db:migrate:staging). Not for production without explicit approval.
--
-- What is kept, and how:
--   notes     one row a note: its topic, the day of the class, and where it is filed (a course; in it, with a
--             lecture, or as a lecture of its own). Its id is chosen by the student's device, so a note can be
--             started before the server has answered and is created once however often the request is repeated.
--             `version` counts the saves of these details: a device that saves over a newer version is refused.
--   note_ink  the handwriting, as a list that only grows: a stroke of ink, the erasing of one stroke, or a new page.
--             An entry's id is chosen by the device too, so one sent twice is kept once. Students can add entries
--             and read them; nothing changes or removes one, so moving a note (which changes only its row in
--             `notes`) cannot lose a stroke or a page, and two devices writing at once cannot overwrite each other.
--
-- Who reaches them: signed-in students, as `authenticated`, under the row-level security below (their own rows
-- only). Visitors get nothing. Lyceo's server role is given nothing here: the API acts as the student.

-- 1. A note's file.
create table if not exists public.notes (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  version integer not null default 1 check (version >= 1),
  topic text not null default '' check (char_length(topic) <= 160),
  class_date date not null,
  -- Where it is filed. Deleting a course, a lecture or a lesson keeps the note: it loses that link. A note left
  -- without a course is unfiled, whatever else its row still says: the API reads it so (lib/server/notes.ts).
  course_id bigint references public.academy_courses (id) on delete set null,
  material_id bigint references public.materials (id) on delete set null,
  lesson_id bigint references public.courses (id) on delete set null,
  -- It stands in its course's list of lectures as a lecture of its own.
  as_lecture boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A note goes with at most one lecture, and one that is a lecture of its own goes with none. (That an unfiled
  -- note goes with no lecture is the API's rule, not a constraint: a course's deletion has to be able to leave one.)
  constraint notes_one_lecture check (material_id is null or lesson_id is null),
  constraint notes_lecture_stands_alone check (not as_lecture or (material_id is null and lesson_id is null))
);

create index if not exists notes_user_date_idx on public.notes (user_id, class_date desc);
create index if not exists notes_course_idx on public.notes (course_id) where course_id is not null;
create index if not exists notes_material_idx on public.notes (material_id) where material_id is not null;
create index if not exists notes_lesson_idx on public.notes (lesson_id) where lesson_id is not null;

-- 2. A note's handwriting.
create table if not exists public.note_ink (
  id uuid primary key,
  note_id uuid not null references public.notes (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  page integer not null check (page between 1 and 9999),
  -- When the device wrote it, in milliseconds: the order strokes are drawn in.
  written_at bigint not null check (written_at between 0 and 8640000000000000),
  -- {"kind":"ink","ink":"forest","points":[[x,y,pressure],...]} | {"kind":"erase","target":"<entry id>"} | {"kind":"page"}.
  -- The API checks every field before it gets here; the database holds the shape and the size.
  -- (coalesce: a mark with no kind must fail the check, not leave it undecided.)
  mark jsonb not null check (
    jsonb_typeof(mark) = 'object'
    and coalesce(mark ->> 'kind', '') in ('ink', 'erase', 'page')
    and pg_column_size(mark) <= 200000
  ),
  created_at timestamptz not null default now()
);

-- A page's entries are read together; `created_at` then `id` is the order they are counted in.
create index if not exists note_ink_note_page_idx on public.note_ink (note_id, page, created_at, id);
create index if not exists note_ink_user_idx on public.note_ink (user_id);

-- 3. Each student sees and changes only their own notes, and can file one only under a course, a lecture or a
--    lesson that is theirs, the lecture or lesson being of that same course.
alter table public.notes enable row level security;
alter table public.note_ink enable row level security;

drop policy if exists "notes_owner" on public.notes;
create policy "notes_owner" on public.notes
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (course_id is null or exists (
      select 1 from public.academy_courses c where c.id = course_id and c.user_id = (select auth.uid())))
    and (material_id is null or exists (
      select 1 from public.materials m
      where m.id = material_id and m.user_id = (select auth.uid()) and m.academy_course_id = course_id))
    and (lesson_id is null or exists (
      select 1 from public.courses l
      where l.id = lesson_id and l.user_id = (select auth.uid()) and l.academy_course_id = course_id))
  );

-- Handwriting is read and added, never changed or removed: there is a policy for select and one for insert, and no
-- privilege for anything else (4).
drop policy if exists "note_ink_read" on public.note_ink;
create policy "note_ink_read" on public.note_ink
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "note_ink_add" on public.note_ink;
create policy "note_ink_add" on public.note_ink
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.notes n where n.id = note_id and n.user_id = (select auth.uid()))
  );

-- 4. Explicit privileges, whatever the project grants new tables by default. A note is never deleted by a student
--    through the API (there is no way to in the application yet), so DELETE is not granted on either table; an
--    account's deletion removes its notes through the foreign keys to auth.users.
revoke all on public.notes, public.note_ink from anon, authenticated;
grant select, insert, update on public.notes to authenticated;
grant select, insert on public.note_ink to authenticated;
