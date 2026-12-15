alter table public.materials
  drop constraint if exists materials_role_check,
  drop constraint if exists materials_role_with_assessments,
  drop constraint if exists materials_role_with_review_problems,
  add constraint materials_role_with_review_problems check (role in (
    'lecture', 'assignment', 'reading', 'other', 'review_problems',
    'exam', 'midterm', 'final', 'quiz',
    'practice', 'practice_midterm', 'practice_final', 'practice_quiz'
  ));
