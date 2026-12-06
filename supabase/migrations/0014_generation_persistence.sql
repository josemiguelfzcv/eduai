-- 0013 · Public lesson persistence under the durable job's row lock.
--
-- Checking a lease and then writing through another connection leaves a race. These functions validate/fence the
-- job and write its plan or section in ONE transaction. A concurrent claim cannot replace that owner until the
-- transaction ends. If the response is lost after commit, the canonical row can be read again without another
-- provider call. They do not mark the job completed; the existing worker keeps its checkpoint and publishes the
-- canonical result through generation_job_complete. No direct table privileges are added.
--
-- Apply to staging before enabling LYCEO_GENERATION_JOBS; generation paths with the flag off remain unchanged.

create or replace function private.generation_plan_save(
  p_user uuid, p_job uuid, p_token uuid, p_fence integer, p_payload jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  j private.generation_jobs;
  kept public.material_lessons;
  v_depth text;
begin
  j := private.generation_job_locked(p_user, p_job);
  if j.status not in ('claimed', 'running') or j.lease_token is distinct from p_token
     or j.fence is distinct from p_fence then return null; end if;
  if j.task <> 'lesson-plan' or j.lesson_id is not null or j.unit_id <> '' then
    raise exception 'job is not a lesson plan' using errcode = '22023';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or jsonb_typeof(p_payload -> 'outline') is distinct from 'array'
     or jsonb_typeof(p_payload -> 'model') is distinct from 'string'
     or char_length(p_payload ->> 'model') not between 1 and 80
     or jsonb_typeof(p_payload -> 'promptVersion') is distinct from 'string'
     or char_length(p_payload ->> 'promptVersion') not between 1 and 40 then
    raise exception 'invalid generation plan payload' using errcode = '22023';
  end if;
  if jsonb_array_length(p_payload -> 'outline') not between 1 and 20
     or octet_length((p_payload -> 'outline')::text) > 200000
     or (p_payload -> 'plan' is not null and p_payload -> 'plan' <> 'null'::jsonb and (
       jsonb_typeof(p_payload -> 'plan') <> 'object' or pg_column_size(p_payload -> 'plan') >= 200000
     )) then
    raise exception 'generation plan exceeds its bounds' using errcode = '22023';
  end if;
  v_depth := p_payload ->> 'depth';
  if v_depth is not null and v_depth not in ('low', 'medium', 'high') then
    raise exception 'invalid generation depth' using errcode = '22023';
  end if;

  insert into public.material_lessons (user_id, material_id, outline, model, prompt_version, plan, depth)
  values (j.user_id, j.material_id, p_payload -> 'outline', p_payload ->> 'model', p_payload ->> 'promptVersion',
          nullif(p_payload -> 'plan', 'null'::jsonb), v_depth)
  on conflict (material_id) do nothing;
  select * into kept from public.material_lessons l where l.material_id = j.material_id and l.user_id = j.user_id;
  if not found then
    raise exception 'saved lesson is not this student''s' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'id', kept.id, 'outline', kept.outline, 'current_section', kept.current_section,
    'completed_sections', kept.completed_sections, 'position', kept.position, 'plan', kept.plan, 'depth', kept.depth
  );
end
$$;

create or replace function private.generation_section_save(
  p_user uuid, p_job uuid, p_token uuid, p_fence integer, p_payload jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  j private.generation_jobs;
  kept public.lesson_sections;
  v_depth text;
  v_attempts numeric;
begin
  j := private.generation_job_locked(p_user, p_job);
  if j.status not in ('claimed', 'running') or j.lease_token is distinct from p_token
     or j.fence is distinct from p_fence then return null; end if;
  if j.task <> 'lesson-section' or j.lesson_id is null or j.unit_id = '' then
    raise exception 'job is not a lesson section' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.material_lessons l
      where l.id = j.lesson_id and l.user_id = j.user_id and l.material_id = j.material_id
        and exists (select 1 from jsonb_array_elements(l.outline) s where s ->> 'id' = j.unit_id)
  ) then
    raise exception 'section is not in this student''s lesson' using errcode = '42501';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or jsonb_typeof(p_payload -> 'content') is distinct from 'string'
     or char_length(p_payload ->> 'content') not between 1 and 60000
     or jsonb_typeof(p_payload -> 'model') is distinct from 'string'
     or char_length(p_payload ->> 'model') not between 1 and 80
     or p_payload ->> 'status' is null or p_payload ->> 'status' not in ('complete', 'failed')
     or jsonb_typeof(p_payload -> 'attempts') is distinct from 'number'
     or jsonb_typeof(p_payload -> 'problems') is distinct from 'array' then
    raise exception 'invalid generation section payload' using errcode = '22023';
  end if;
  v_attempts := (p_payload ->> 'attempts')::numeric;
  if v_attempts < 0 or v_attempts > 50 or v_attempts <> trunc(v_attempts)
     or jsonb_array_length(p_payload -> 'problems') > 20 or pg_column_size(p_payload -> 'problems') >= 8000
     or exists (
       select 1 from jsonb_array_elements(p_payload -> 'problems') p
       where jsonb_typeof(p) <> 'object'
         or jsonb_typeof(p -> 'code') is distinct from 'string'
         or char_length(p ->> 'code') not between 1 and 80
         or jsonb_typeof(p -> 'message') is distinct from 'string'
         or char_length(p ->> 'message') > 300
         or p ->> 'level' is null or p ->> 'level' not in ('error', 'warning')
     ) then
    raise exception 'generation section exceeds its bounds' using errcode = '22023';
  end if;
  v_depth := p_payload ->> 'depth';
  if v_depth is not null and v_depth not in ('low', 'medium', 'high') then
    raise exception 'invalid generation depth' using errcode = '22023';
  end if;

  insert into public.lesson_sections as prior
    (lesson_id, section_id, user_id, content, model, status, attempts, problems, checked_at, depth)
  values
    (j.lesson_id, j.unit_id, j.user_id, p_payload ->> 'content', p_payload ->> 'model',
     p_payload ->> 'status', v_attempts::smallint, p_payload -> 'problems', clock_timestamp(), v_depth)
  on conflict (lesson_id, section_id) do update
    set content = excluded.content, model = excluded.model, status = excluded.status, attempts = excluded.attempts,
        problems = excluded.problems, checked_at = excluded.checked_at, depth = excluded.depth
    where prior.user_id = j.user_id and (prior.status is null or prior.status = 'failed');
  select * into kept from public.lesson_sections s
    where s.lesson_id = j.lesson_id and s.section_id = j.unit_id and s.user_id = j.user_id;
  if not found then
    raise exception 'saved section is not this student''s' using errcode = '42501';
  end if;
  if kept.status = 'complete' then
    update public.material_lessons set current_section = j.unit_id
      where id = j.lesson_id and user_id = j.user_id and current_section is null;
  end if;
  return jsonb_build_object('content', kept.content, 'status', kept.status);
end
$$;

revoke all on function private.generation_plan_save(uuid, uuid, uuid, integer, jsonb),
  private.generation_section_save(uuid, uuid, uuid, integer, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function private.generation_plan_save(uuid, uuid, uuid, integer, jsonb),
  private.generation_section_save(uuid, uuid, uuid, integer, jsonb) to lyceo_server;
