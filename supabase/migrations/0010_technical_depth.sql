-- Technical depth: how a lecture is taught (low: intuitive, medium: balanced, high: technical), chosen by the
-- student. It changes how the lesson presents its ideas, never which ideas it covers or which model writes it.
-- Additive only: no existing row or column changes, and nothing is backfilled. Lessons, sections and students from
-- before have null here, which Lyceo reads as the student's default, or Medium.
--
-- Apply to staging first. Not for production without explicit approval.

-- The student's own default, for the lectures they start next.
alter table public.users
  add column if not exists technical_depth text check (technical_depth in ('low', 'medium', 'high'));

-- The lecture's depth: what its sections not written yet are written at.
alter table public.material_lessons
  add column if not exists depth text check (depth in ('low', 'medium', 'high'));

-- The depth each section was written at, so a change applies forward and a written section is never rewritten for it.
alter table public.lesson_sections
  add column if not exists depth text check (depth in ('low', 'medium', 'high'));
