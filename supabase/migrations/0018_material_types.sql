-- Expand the existing type check in a single statement, including every original value.
alter table public.materials
  drop constraint if exists materials_role_check,
  drop constraint if exists materials_role_with_assessments,
  add constraint materials_role_with_assessments check (role in (
    'lecture', 'assignment', 'reading', 'other',
    'exam', 'midterm', 'final', 'quiz',
    'practice', 'practice_midterm', 'practice_final', 'practice_quiz'
  ));
