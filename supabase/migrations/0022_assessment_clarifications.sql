-- 0022 · An inconclusive assessment stays pending, and the whole accepted answer is saved.
--
-- Do not rewrite earlier observations or reopen questions whose solutions have already been revealed.
-- New unclear / needs-review attempts never reveal a solution or end the question automatically, regardless of
-- how many times the grader could not decide. Hints, explanations, ownership checks and row locking are unchanged.
-- CREATE OR REPLACE preserves the existing function owner and its execute grant; no new privileges are added.

create or replace function private.record_attempt(p_user uuid, p_session bigint, p_item text, p_attempt jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.study_sessions;
  v_key private.item_keys;
  v_public jsonb;
  v_verdict text := p_attempt ->> 'verdict';
  v_needs_review boolean := coalesce((p_attempt ->> 'needs_review')::boolean, false);
  v_hints smallint := coalesce((p_attempt ->> 'hints_used')::smallint, 0);
  v_explained boolean := coalesce((p_attempt ->> 'explained_before')::boolean, false);
  v_round smallint := coalesce((p_attempt ->> 'teaching_round')::smallint, 0);
  v_follows bigint := (p_attempt ->> 'follows_event_id')::bigint;
  v_source text := coalesce(p_attempt ->> 'source', 'quick_check');
  v_unclear integer;
  v_final integer;
  v_reveals boolean;
  v_novel boolean;
  v_mode text;
  v_id bigint;
begin
  select * into v_session from public.study_sessions s where s.id = p_session and s.user_id = p_user for update;
  if not found then
    raise exception 'session % is not this student''s', p_session using errcode = '42501';
  end if;
  if v_session.status <> 'active' then
    raise exception 'session % is closed', p_session using errcode = '55000';
  end if;
  select * into v_key from private.item_keys k
   where k.study_session_id = p_session and k.item_id = p_item and k.user_id = p_user;
  if not found then
    raise exception 'item % is not a question in session %', p_item, p_session using errcode = '42501';
  end if;
  -- A shown explanation or hint remains help, including when the student clarifies a pending answer.
  v_explained := v_explained or exists (
    select 1 from jsonb_array_elements(v_session.items) e
     where e.value ->> 'type' = 'explanation' and (e.value ->> 'skill_id')::bigint = v_key.skill_id
  );
  v_hints := greatest(v_hints, v_key.hints_revealed);
  if v_verdict is null or v_verdict not in ('correct', 'partial', 'incorrect', 'unclear') then
    raise exception 'unknown verdict %', v_verdict using errcode = '22023';
  end if;
  if char_length(coalesce(p_attempt ->> 'answer', '')) > 4000 then
    raise exception 'study answers must be at most 4000 characters' using errcode = '22023';
  end if;
  -- An assessment requiring review cannot become a student success or failure, even if a caller passes one.
  if v_needs_review then v_verdict := 'unclear'; end if;
  if v_source not in ('quick_check', 'practice', 'reassessment') then
    raise exception 'unknown source %', v_source using errcode = '22023';
  end if;
  if v_round > 0 and not v_explained then
    raise exception 'a practice round always follows an explanation' using errcode = '22023';
  end if;
  if v_follows is not null and not exists (
    select 1 from public.session_events e
     where e.id = v_follows and e.study_session_id = p_session and e.user_id = p_user
  ) then
    raise exception 'event % is not in this session', v_follows using errcode = '42501';
  end if;

  -- A prior final answer or an already exposed solution still closes the question. This also respects legacy
  -- observations: removing their stored solution would not make the student unsee it.
  select count(*) filter (where e.verdict = 'unclear' and not (e.item ? 'solution')),
         count(*) filter (where e.verdict <> 'unclear' or e.item ? 'solution')
    into v_unclear, v_final
    from public.session_events e where e.study_session_id = p_session and e.item_id = p_item;
  if v_final > 0 then
    raise exception 'item % was already answered', p_item using errcode = '23505';
  end if;
  v_reveals := v_verdict <> 'unclear' and not v_needs_review;
  -- A clarification is the same question, but stays independent if no hint or explanation was shown.
  v_novel := v_unclear = 0;
  v_mode := case when v_hints = 0 and not v_explained and v_round = 0 then 'independent' else 'assisted' end;
  select e.value into v_public from jsonb_array_elements(v_session.items) e where e.value ->> 'id' = p_item limit 1;

  insert into public.users (id, email)
  select u.id, u.email from auth.users u where u.id = p_user
  on conflict (id) do nothing;

  insert into public.session_events (
    user_id, course_id, segment_index, question, answer, correct, time_to_answer_seconds,
    skill_id, study_session_id, item_id, source, item, difficulty, facet, hints_used, explained_before, novel,
    attempt_mode, teaching_round, follows_event_id, verdict, rubric_met, rubric_total, grader, grader_version,
    double_graded, needs_review, grade_confidence, error_tag
  ) values (
    p_user, null, null, left(v_public ->> 'prompt', 2000), p_attempt ->> 'answer',
    case when v_verdict = 'unclear' then null else v_verdict = 'correct' end,
    (p_attempt ->> 'time_to_answer_seconds')::integer,
    v_key.skill_id, p_session, p_item, v_source,
    case when v_reveals then jsonb_build_object('asked', v_public, 'solution', v_key.key -> 'solution')
         else jsonb_build_object('asked', v_public) end,
    v_key.difficulty, v_key.facet, v_hints, v_explained, v_novel, v_mode, v_round, v_follows, v_verdict,
    case when v_verdict = 'unclear' then null else (p_attempt ->> 'rubric_met')::smallint end,
    case when v_verdict = 'unclear' then null else (p_attempt ->> 'rubric_total')::smallint end,
    p_attempt ->> 'grader', left(p_attempt ->> 'grader_version', 80),
    (p_attempt ->> 'double_graded')::boolean, v_needs_review,
    (p_attempt ->> 'grade_confidence')::real,
    case when v_verdict = 'unclear' then null else left(p_attempt ->> 'error_tag', 80) end
  )
  returning id into v_id;

  if v_reveals then
    update private.item_keys set revealed_at = coalesce(revealed_at, now())
     where study_session_id = p_session and item_id = p_item;
  end if;
  update public.study_sessions
     set last_active_at = now(),
         active_seconds = least(86400, greatest(active_seconds,
                                                coalesce((p_attempt ->> 'active_seconds')::integer, active_seconds)))
   where id = p_session;
  return v_id;
end
$$;
comment on function private.record_attempt(uuid,bigint,text,jsonb)
  is 'lyceo:assessment-clarification-v1';
