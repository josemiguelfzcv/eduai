-- Lesson reliability: a section is kept only once it passes Lyceo's checks, and a section that couldn't be made to
-- pass is kept as a failed draft, so the student sees an accurate state and a retry starts from the draft.
-- Additive only: no existing row or column changes. Rows written before this migration have status null, and Lyceo
-- checks them again the next time they are read.
--
-- Apply to staging first. Not for production without explicit approval.

alter table public.lesson_sections
  add column if not exists status text check (status in ('complete', 'failed')),
  add column if not exists attempts smallint not null default 1 check (attempts between 0 and 50),
  -- What the checks found: [{code, message}], errors first. Kept small.
  add column if not exists problems jsonb not null default '[]'::jsonb
    check (jsonb_typeof(problems) = 'array' and pg_column_size(problems) < 8000),
  add column if not exists checked_at timestamptz;

-- The lesson's plan beyond its outline (lesson-v2): the concepts it teaches, with the result at the core of each and
-- the mistakes students make with it, and the lecture's notation. Null for lessons planned before.
alter table public.material_lessons
  add column if not exists plan jsonb check (plan is null or (jsonb_typeof(plan) = 'object' and pg_column_size(plan) < 200000));
