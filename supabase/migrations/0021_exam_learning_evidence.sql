-- Exam Readiness publishes evidence into the same course record read by Study Plan,
-- Student Memory and the Knowledge Tree. This is an append-only projection of
-- released observations, not another mastery score or a backfill of invented grades.
alter table public.study_sessions drop constraint if exists study_sessions_mode_check;
alter table public.study_sessions add constraint study_sessions_mode_check
  check (mode in ('quick_check', 'guided_review', 'learn_from_scratch', 'exam_practice'));

create table private.exam_learning_sessions (
  deadline_id bigint not null references public.deadlines(id) on delete cascade,
  course_id bigint not null references public.academy_courses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  study_session_id bigint not null unique references public.study_sessions(id) on delete cascade,
  primary key (deadline_id, course_id)
);

-- Never trust a knowledgeSkillId in a supplied document. Resolve a new scope/index
-- against the student's own course catalogue, then keep that association even if
-- the student subsequently renames, hides or merges the canonical skill.
create table private.exam_learning_skills (
  deadline_id bigint not null references public.deadlines(id) on delete cascade,
  course_id bigint not null references public.academy_courses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  scope_key text not null,
  skill_index integer not null check (skill_index >= 0),
  fingerprint text not null,
  skill_id bigint not null,
  primary key (deadline_id, course_id, scope_key, skill_index, fingerprint),
  foreign key (skill_id, user_id, course_id)
    references public.skills(id, user_id, academy_course_id) on delete cascade
);

-- The observation identity excludes mutable bookmarks, feedback and blueprint
-- indices. Re-saving or moving an old observation to a different scope cannot
-- award it twice or silently transfer its evidence to a different skill.
create table private.exam_learning_observations (
  deadline_id bigint not null references public.deadlines(id) on delete cascade,
  course_id bigint not null references public.academy_courses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  observation_key text not null,
  event_id bigint not null unique references public.session_events(id) on delete cascade,
  primary key (deadline_id, observation_key)
);

revoke all on private.exam_learning_sessions, private.exam_learning_skills,
  private.exam_learning_observations from public, anon, authenticated, lyceo_server;
alter table private.exam_learning_sessions enable row level security;
alter table private.exam_learning_skills enable row level security;
alter table private.exam_learning_observations enable row level security;

create function private.project_exam_learning(student uuid, exam bigint, course bigint, document jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  result jsonb := document;
  skills jsonb;
  skill jsonb;
  observation jsonb;
  grading jsonb;
  asked jsonb;
  snapshot jsonb;
  entry record;
  v_name text;
  v_scope_key text;
  v_fingerprint text;
  v_observation_key text;
  canonical bigint;
  session_id bigint;
  event_id bigint;
  linked integer := 0;
  v_skill_index integer;
  kind text;
  verdict text;
  facet text;
  grader text;
  grader_version text;
  item_id text;
  observed_at timestamptz;
  invalid_time boolean;
  assisted boolean;
  retried boolean;
  clarification boolean;
  repeated boolean;
  needs_review boolean;
  double_graded boolean;
  rubric_total integer;
  rubric_met integer;
begin
  -- The outer save owns the lease and row lock. This additional check protects
  -- the helper itself and holds the deadline/course still for this transaction.
  perform 1 from public.deadlines d join public.academy_courses c on c.id = d.course_id
    where d.id = exam and d.user_id = student and d.course_id = course
      and c.user_id = student and d.kind in ('exam', 'quiz') for share of d, c;
  if not found then
    raise exception 'exam is not in this student''s course' using errcode = '42501';
  end if;
  if document -> 'approved' is distinct from 'true'::jsonb
      or jsonb_typeof(document #> '{blueprint,skills}') is distinct from 'array' then
    return result;
  end if;

  skills := document #> '{blueprint,skills}';
  v_scope_key := md5(coalesce(document ->> 'scope', ''));
  for entry in select value, ordinality from jsonb_array_elements(skills) with ordinality loop
    if jsonb_typeof(entry.value) is distinct from 'object' then continue; end if;
    v_skill_index := entry.ordinality - 1;
    skill := entry.value - 'knowledgeSkillId';
    result := jsonb_set(result, array['blueprint', 'skills', v_skill_index::text], skill);
    v_name := btrim(skill ->> 'name');
    -- A truncated label could match an unrelated existing concept. Keep an
    -- invalid legacy label private and report the incomplete link instead.
    if jsonb_typeof(skill -> 'name') is distinct from 'string'
        or char_length(v_name) not between 1 and 120 then continue; end if;
    -- The exam extractor can return homonyms under different topics, while the
    -- course catalogue has one active name. Leave that ambiguity visible rather
    -- than awarding one concept the evidence for both.
    if exists(select 1 from jsonb_array_elements(skills) with ordinality other
      where other.ordinality <> entry.ordinality
        and lower(btrim(other.value ->> 'name')) = lower(v_name)
        and lower(btrim(coalesce(other.value ->> 'topic', '')))
          <> lower(btrim(coalesce(skill ->> 'topic', '')))) then continue; end if;
    v_fingerprint := md5(jsonb_build_array(v_scope_key, v_skill_index, lower(v_name),
      skill ->> 'topic', skill ->> 'context', skill ->> 'source', skill ->> 'quote')::text);
    select m.skill_id into canonical from private.exam_learning_skills m
      where m.deadline_id = exam and m.course_id = course and m.user_id = student
        and m.scope_key = v_scope_key and m.skill_index = v_skill_index and m.fingerprint = v_fingerprint;
    if not found then
      -- Exactly the normalisation enforced by skills_unique_name. No fuzzy
      -- matching, other-course matches or prerequisite credit is performed.
      select s.id into canonical from public.skills s
        where s.user_id = student and s.academy_course_id = course and s.status = 'active'
          and lower(btrim(s.name)) = lower(v_name);
      if not found then
        insert into public.skills(user_id, academy_course_id, name, objective, unit)
          values(student, course, v_name, left(skill ->> 'context', 300), left(skill ->> 'topic', 120))
          on conflict do nothing returning id into canonical;
        if canonical is null then
          select s.id into canonical from public.skills s
            where s.user_id = student and s.academy_course_id = course and s.status = 'active'
              and lower(btrim(s.name)) = lower(v_name);
        end if;
      end if;
      insert into private.exam_learning_skills(deadline_id, course_id, user_id,
        scope_key, skill_index, fingerprint, skill_id)
        values(exam, course, student, v_scope_key, v_skill_index, v_fingerprint, canonical);
    end if;
    linked := linked + 1;
    result := jsonb_set(result, array['blueprint', 'skills', v_skill_index::text, 'knowledgeSkillId'], to_jsonb(canonical));
  end loop;
  result := jsonb_set(result, '{blueprint,knowledgeSync}', jsonb_build_object(
    'linkedSkills', linked, 'totalSkills', jsonb_array_length(skills),
    'status', case when linked = jsonb_array_length(skills) then 'complete' else 'partial' end,
    'policyVersion', 'exam-learning-v1'));

  if jsonb_typeof(document -> 'history') is distinct from 'array' then return result; end if;
  select m.study_session_id into session_id from private.exam_learning_sessions m
    where m.deadline_id = exam and m.course_id = course and m.user_id = student;

  -- Only history is published. Neither answer keys nor stagedGrades are read.
  -- A mock observation additionally needs its completed result and no running
  -- mock, so a premature copy into history still cannot leak interim grades.
  for entry in select value from jsonb_array_elements(document -> 'history') loop
    observation := entry.value;
    if jsonb_typeof(observation) is distinct from 'object' then continue; end if;
    if nullif(observation ->> 'mockId', '') is not null and (
      (document -> 'mock' is not null and document -> 'mock' <> 'null'::jsonb)
      or not exists(select 1 from jsonb_array_elements(
        case when jsonb_typeof(document -> 'results') = 'array' then document -> 'results' else '[]'::jsonb end
      ) r where r.value ->> 'id' = observation ->> 'mockId')
    ) then continue; end if;
    if jsonb_typeof(observation -> 'skill') is distinct from 'number'
        or (observation ->> 'skill') !~ '^[0-9]{1,9}$' then continue; end if;
    v_skill_index := (observation ->> 'skill')::integer;
    if v_skill_index >= jsonb_array_length(skills) then continue; end if;

    kind := observation ->> 'kind';
    if kind is null then
      kind := case
        when observation ->> 'mockId' is not null and observation ? 'answer'
          and btrim(coalesce(observation ->> 'answer', '')) = '' then 'omission'
        when observation -> 'assisted' = 'true'::jsonb
          and btrim(coalesce(observation ->> 'answer', '')) = ''
          and nullif(observation ->> 'correction', '') is not null then 'solution_view'
        else 'response' end;
    end if;
    if kind not in ('response', 'solution_view', 'omission') then continue; end if;
    v_observation_key := md5(jsonb_build_array(
      nullif(observation ->> 'questionId', ''), observation ->> 'at', kind, observation ->> 'mockId',
      case when nullif(observation ->> 'questionId', '') is null then observation ->> 'prompt' end,
      case when nullif(observation ->> 'questionId', '') is null then observation ->> 'answer' end
    )::text);
    if exists(select 1 from private.exam_learning_observations o
      where o.deadline_id = exam and o.observation_key = v_observation_key) then continue; end if;

    skill := skills -> v_skill_index;
    v_fingerprint := md5(jsonb_build_array(v_scope_key, v_skill_index, lower(btrim(skill ->> 'name')),
      skill ->> 'topic', skill ->> 'context', skill ->> 'source', skill ->> 'quote')::text);
    select m.skill_id into canonical from private.exam_learning_skills m
      where m.deadline_id = exam and m.course_id = course and m.user_id = student
        and m.scope_key = v_scope_key and m.skill_index = v_skill_index and m.fingerprint = v_fingerprint;
    if not found then continue; end if;

    invalid_time := false;
    begin
      if coalesce(observation ->> 'at', '') !~ '^\d{4}-\d{2}-\d{2}T' then
        raise invalid_datetime_format;
      end if;
      observed_at := (observation ->> 'at')::timestamptz;
      if not isfinite(observed_at) then raise invalid_datetime_format; end if;
    exception when invalid_datetime_format or datetime_field_overflow then
      observed_at := now();
      invalid_time := true;
    end;
    facet := case when observation ->> 'facet' in ('conceptual', 'procedural', 'application')
      then observation ->> 'facet' else null end;
    grading := observation -> 'grading';
    grader := case when grading ->> 'grader' in ('rule', 'model') then grading ->> 'grader' else null end;
    grader_version := nullif(left(grading ->> 'graderVersion', 80), '');
    double_graded := case when jsonb_typeof(grading -> 'doubleGraded') = 'boolean'
      then (grading ->> 'doubleGraded')::boolean else null end;
    needs_review := kind <> 'response' or grader is null or grader_version is null or invalid_time
      or facet is null or coalesce(observation ->> 'level' not in ('foundation', 'exam'), true)
      or grading -> 'needsReview' is distinct from 'false'::jsonb;
    verdict := case when kind = 'response' and observation ->> 'verdict' in ('correct', 'partial', 'incorrect', 'unclear')
      then observation ->> 'verdict' else 'unclear' end;
    -- A solution view or omission supplies no evidence of a knowledge failure.
    assisted := observation -> 'assisted' is distinct from 'false'::jsonb;
    retried := coalesce(observation -> 'retry' = 'true'::jsonb, false);
    clarification := coalesce(observation -> 'clarification' = 'true'::jsonb, false);
    repeated := coalesce(observation -> 'repeated' = 'true'::jsonb, false);

    rubric_total := null;
    rubric_met := null;
    if jsonb_typeof(observation -> 'criteria') = 'array' then
      if jsonb_array_length(observation -> 'criteria') between 1 and 10 then
        select count(*), count(*) filter (where c.value -> 'met' = 'true'::jsonb)
          into rubric_total, rubric_met from jsonb_array_elements(observation -> 'criteria') c;
      end if;
    end if;

    if session_id is null then
      insert into public.study_sessions(user_id, academy_course_id, mode, status, started_at, last_active_at, ended_at)
        values(student, course, 'exam_practice', 'completed', observed_at, observed_at, observed_at)
        returning id into session_id;
      insert into private.exam_learning_sessions(deadline_id, course_id, user_id, study_session_id)
        values(exam, course, student, session_id);
    end if;
    -- A student need not have opened the dashboard/profile before practicing.
    insert into public.users(id, email)
      select u.id, u.email from auth.users u where u.id = student on conflict(id) do nothing;

    item_id := 'exam-' || v_observation_key;
    asked := jsonb_build_object('id', item_id, 'type', 'question', 'skill_id', canonical,
      'prompt', observation ->> 'prompt', 'format', 'short_text',
      'difficulty', case when observation ->> 'level' = 'exam' then 3 else 1 end,
      'facet', coalesce(facet, 'conceptual'));
    snapshot := jsonb_build_object('asked', asked, 'exam', jsonb_build_object(
      'id', exam, 'courseId', course, 'scope', document ->> 'scope', 'skillIndex', v_skill_index,
      'skillFingerprint', v_fingerprint, 'skill', skill - 'knowledgeSkillId',
      'questionId', observation ->> 'questionId', 'kind', kind, 'mockId', observation ->> 'mockId',
      'phase', observation ->> 'phase', 'level', observation ->> 'level', 'facet', facet,
      'assisted', assisted, 'retry', retried, 'clarification', clarification, 'repeated', repeated,
      'grading', grading, 'criteria', observation -> 'criteria', 'credit', observation -> 'credit',
      'feedback', observation ->> 'feedback', 'observedAt', observation ->> 'at', 'invalidTime', invalid_time,
      'projectionPolicyVersion', 'exam-learning-v1'));
    -- Inconclusive answers reveal no solution. Worked-example actions retain
    -- the solution the student explicitly opened, without a negative verdict.
    if (kind = 'solution_view' or (kind = 'response' and verdict <> 'unclear' and not needs_review))
        and nullif(observation ->> 'correction', '') is not null then
      snapshot := snapshot || jsonb_build_object('solution', observation ->> 'correction');
    end if;
    insert into public.session_events(user_id, course_id, segment_index, question, answer, correct, created_at,
      skill_id, study_session_id, item_id, source, item, difficulty, facet, hints_used, explained_before, novel,
      attempt_mode, teaching_round, verdict, rubric_met, rubric_total, grader, grader_version, double_graded, needs_review)
      values(student, null, null, left(observation ->> 'prompt', 2000), left(observation ->> 'answer', 6000),
        case when verdict = 'unclear' or needs_review then null else verdict = 'correct' end, observed_at,
        canonical, session_id, item_id, case when observation ->> 'mockId' is not null then 'reassessment' else 'practice' end,
        snapshot, case when observation ->> 'level' = 'exam' then 3 else 1 end, coalesce(facet, 'conceptual'),
        0, kind = 'solution_view', not repeated and not retried,
        case when kind = 'response' and not assisted and not repeated and (not retried or clarification)
          then 'independent' else 'assisted' end,
        0, verdict, rubric_met, rubric_total, grader, grader_version, double_graded, needs_review)
      returning id into event_id;
    insert into private.exam_learning_observations(deadline_id, course_id, user_id, observation_key, event_id)
      values(exam, course, student, v_observation_key, event_id);
    update public.study_sessions s
      set skill_ids = case when canonical = any(s.skill_ids) then s.skill_ids else array_append(s.skill_ids, canonical) end,
          items = s.items || jsonb_build_array(asked), started_at = least(s.started_at, observed_at),
          last_active_at = greatest(s.last_active_at, observed_at), ended_at = greatest(s.ended_at, observed_at)
      where s.id = session_id and s.user_id = student and s.academy_course_id = course;
  end loop;
  return result;
end $$;
-- Even the server role cannot project an arbitrary document independently of a
-- successful save. Only the security-definer function below calls this helper.
revoke all on function private.project_exam_learning(uuid,bigint,bigint,jsonb)
  from public, anon, authenticated, lyceo_server;

create or replace function private.exam_practice_step(
  student uuid, exam bigint, course bigint, op text, expected integer, ticket uuid, payload jsonb
) returns table(version integer, document jsonb)
language plpgsql security definer set search_path = '' as $$
declare
  saved_document jsonb;
begin
  if not exists(select 1 from public.deadlines d join public.academy_courses c on c.id = d.course_id
      where d.id=exam and d.user_id=student and d.course_id=course and c.user_id=student
        and d.kind in ('exam','quiz')) then return; end if;
  if op = 'read' then
    return query select p.revision, p.state from private.exam_practice p
      where p.deadline_id=exam and p.course_id=course and p.user_id=student;
  elsif op = 'claim' and ticket is not null then
    insert into private.exam_practice(deadline_id,course_id,user_id) values(exam,course,student)
      on conflict(deadline_id) do nothing;
    update private.exam_practice p set course_id=course, revision=0,state=null,lease=null,lease_until=null
      where p.deadline_id=exam and p.user_id=student and p.course_id<>course;
    return query update private.exam_practice p set lease=ticket, lease_until=now()+interval '4 minutes'
      where p.deadline_id=exam and p.user_id=student and p.course_id=course and p.revision=expected
        and (p.lease is null or p.lease_until<now()) returning p.revision,p.state;
  elsif op = 'save' then
    -- Serialize the lease check, projection and document revision. A replaced
    -- lease or stale revision returns nothing and publishes no evidence.
    perform 1 from private.exam_practice p
      where p.deadline_id=exam and p.user_id=student and p.course_id=course
        and p.revision=expected and p.lease=ticket for update;
    if not found then return; end if;
    saved_document := private.project_exam_learning(student, exam, course, payload);
    return query update private.exam_practice p
      set state=saved_document, revision=p.revision+1, lease=null, lease_until=null
      where p.deadline_id=exam and p.user_id=student and p.course_id=course
        and p.revision=expected and p.lease=ticket returning p.revision,p.state;
  elsif op = 'release' then
    update private.exam_practice p set lease=null,lease_until=null
      where p.deadline_id=exam and p.user_id=student and p.course_id=course and p.lease=ticket;
  end if;
end $$;
revoke all on function private.exam_practice_step(uuid,bigint,bigint,text,integer,uuid,jsonb)
  from public, anon, authenticated;
grant execute on function private.exam_practice_step(uuid,bigint,bigint,text,integer,uuid,jsonb) to lyceo_server;
comment on function private.exam_practice_step(uuid,bigint,bigint,text,integer,uuid,jsonb)
  is 'lyceo:exam-learning-v1';
