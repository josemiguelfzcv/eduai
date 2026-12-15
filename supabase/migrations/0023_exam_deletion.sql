-- Deleting an exam also removes the observations it contributed to course mastery.
-- The projection maps point TO public study sessions, so their existing foreign-key
-- cascades alone would leave those sessions and their evidence behind.
create function private.remove_exam_learning()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- A save locks the practice row before checking its deadline. A deadline delete
  -- already owns the deadline row: fail promptly if a save owns the practice row
  -- instead of creating a lock cycle. The entire deletion then rolls back and can
  -- be retried. A persisted model-work lease is not a row lock and is safe to remove.
  perform 1 from private.exam_practice p
    where p.deadline_id = old.id and p.user_id = old.user_id
    for update nowait;

  -- Keep the course's reusable skills, source materials and unrelated sessions.
  -- Include every projected course for this deadline: it may have moved courses
  -- since an older observation was recorded. Never infer ownership from a title.
  delete from public.study_sessions s
    using private.exam_learning_sessions m
    where m.deadline_id = old.id and m.user_id = old.user_id
      and s.id = m.study_session_id and s.user_id = m.user_id
      and s.academy_course_id = m.course_id and s.mode = 'exam_practice';
  -- Deleting the sessions cascades to their events and projection maps. The
  -- deadline's existing cascades clear practice state, PDF caches and other maps.
  return old;
end $$;
revoke all on function private.remove_exam_learning()
  from public, anon, authenticated, lyceo_server;

create trigger remove_exam_learning
  before delete on public.deadlines
  for each row execute function private.remove_exam_learning();

-- This entry point both verifies ownership and guarantees that the cleanup
-- migration exists before a new client can offer deletion. A missing, foreign or
-- already-deleted exam is the same no-op; retries cannot expose another account.
create function private.delete_exam(student uuid, exam bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from public.deadlines d
    where d.id = exam and d.user_id = student and d.kind in ('exam', 'quiz')
      and exists(select 1 from public.academy_courses c
        where c.id = d.course_id and c.user_id = student);
  return found;
end $$;
revoke all on function private.delete_exam(uuid,bigint) from public, anon, authenticated;
grant execute on function private.delete_exam(uuid,bigint) to lyceo_server;
comment on function private.delete_exam(uuid,bigint) is 'lyceo:exam-deletion-v1';
