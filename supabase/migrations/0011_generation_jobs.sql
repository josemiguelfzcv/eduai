-- 0011 · Durable claims around paid generation.
--
-- Additive and opt-in in the app (LYCEO_GENERATION_JOBS). Apply to staging before enabling it.
-- A unique result is not an exactly-once provider guarantee: a worker can disappear after the provider accepted a
-- request. Such a job becomes unknown, and is never retried merely because its lease expired. Only an explicit,
-- fenced resolution may authorize another paid request. Snapshots/results are private and cascade with their owner.
--
-- Every function checks the authenticated owner supplied by Lyceo's trusted server. No browser role can read the
-- table or call these functions; lyceo_server has function execution only, never direct table access.

create table if not exists private.generation_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  material_id bigint not null references public.materials (id) on delete cascade,
  lesson_id bigint references public.material_lessons (id) on delete cascade,
  task text not null check (task in ('lesson-plan', 'lesson-section', 'material-map', 'unit-check')),
  source_version text not null check (char_length(source_version) between 1 and 128),
  plan_version text not null default '' check (char_length(plan_version) <= 128),
  unit_id text not null default '' check (char_length(unit_id) <= 120),
  status text not null default 'claimed' check (status in ('claimed', 'running', 'retryable', 'unknown', 'completed')),
  -- The first claimant freezes the request. Later claims read this snapshot, never replace it with newer inputs.
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object' and octet_length(snapshot::text) <= 2000000),
  checkpoint jsonb check (checkpoint is null or (jsonb_typeof(checkpoint) = 'object' and octet_length(checkpoint::text) <= 1000000)),
  result jsonb check (result is null or (jsonb_typeof(result) = 'object' and octet_length(result::text) <= 1000000)),
  fence integer not null default 1 check (fence > 0),
  lease_token uuid,
  lease_seconds integer not null default 360 check (lease_seconds between 30 and 900),
  lease_expires_at timestamptz,
  provider_in_flight boolean not null default false,
  -- A non-atomic persistence phase can be uncertain even after the provider returned. Its expiry also blocks
  -- another revision from entering the lane until the write was explicitly completed or reviewed.
  retry_requires_review boolean not null default false,
  provider_started_at timestamptz,
  provider_finished_at timestamptz,
  error_code text check (char_length(error_code) <= 80),
  resolution text check (char_length(resolution) <= 500),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  check (status <> 'completed' or result is not null),
  check (status <> 'running' or provider_in_flight),
  check (status not in ('claimed', 'running') or (lease_token is not null and lease_expires_at is not null))
);
create unique index if not exists generation_jobs_identity
  on private.generation_jobs (user_id, material_id, coalesce(lesson_id, 0), task, source_version, plan_version, unit_id);
create index if not exists generation_jobs_material on private.generation_jobs (material_id);
create index if not exists generation_jobs_lesson on private.generation_jobs (lesson_id) where lesson_id is not null;
create index if not exists generation_jobs_expiring on private.generation_jobs (lease_expires_at)
  where status in ('claimed', 'running');
create index if not exists generation_jobs_active_lane
  on private.generation_jobs (user_id, material_id, coalesce(lesson_id, 0), task, unit_id)
  where status in ('claimed', 'running', 'unknown');
alter table private.generation_jobs enable row level security;
revoke all on private.generation_jobs from public, anon, authenticated, service_role, lyceo_server;

-- Locks and checks ownership. Expiry is a persisted transition, not permission to repeat an uncertain provider call.
-- Returning the row (including its lease token) is allowed only to the trusted server for this verified owner.
create or replace function private.generation_job_locked(p_user uuid, p_job uuid)
returns private.generation_jobs
language plpgsql security definer set search_path = ''
as $$
declare
  v private.generation_jobs;
begin
  select j.* into v from private.generation_jobs j
    join public.materials m on m.id = j.material_id and m.user_id = p_user
    where j.id = p_job and j.user_id = p_user
    for update of j;
  if not found then
    raise exception 'generation job is not this student''s' using errcode = '42501';
  end if;
  if v.status in ('claimed', 'running') and v.lease_expires_at <= clock_timestamp() then
    update private.generation_jobs
       set status = case when provider_in_flight or retry_requires_review then 'unknown' else 'retryable' end,
           lease_expires_at = null, error_code = 'lease-expired', updated_at = clock_timestamp()
     where id = v.id returning * into v;
  end if;
  return v;
end
$$;

create or replace function private.generation_job_claim(
  p_user uuid, p_material bigint, p_lesson bigint, p_task text, p_source_version text,
  p_plan_version text, p_unit text, p_snapshot jsonb, p_lease_seconds integer default 360
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v private.generation_jobs;
  v_id uuid;
begin
  if p_user is null or not exists (
    select 1 from public.materials m where m.id = p_material and m.user_id = p_user
  ) then
    raise exception 'material is not this student''s' using errcode = '42501';
  end if;
  if p_lesson is not null and not exists (
    select 1 from public.material_lessons l
      where l.id = p_lesson and l.material_id = p_material and l.user_id = p_user
  ) then
    raise exception 'lesson is not this student''s material' using errcode = '42501';
  end if;
  if p_task is null or p_task not in ('lesson-plan', 'lesson-section', 'material-map', 'unit-check')
     or p_source_version is null or char_length(p_source_version) not between 1 and 128
     or p_plan_version is null or char_length(p_plan_version) > 128
     or p_unit is null or char_length(p_unit) > 120
     or p_snapshot is null or jsonb_typeof(p_snapshot) <> 'object' or octet_length(p_snapshot::text) > 2000000
     or p_lease_seconds is null or p_lease_seconds not between 30 and 900 then
    raise exception 'invalid generation identity or snapshot' using errcode = '22023';
  end if;
  if p_task in ('lesson-section', 'unit-check') and (
    p_lesson is null or p_unit = '' or not exists (
      select 1 from public.material_lessons l, jsonb_array_elements(l.outline) s
        where l.id = p_lesson and s ->> 'id' = p_unit
    )
  ) then
    raise exception 'generation unit is not in this lesson' using errcode = '22023';
  end if;

  -- Identity includes versions, but work in the same unit must also be exclusive across revisions. Changing depth,
  -- prompt policy or a source hash while a worker runs is not permission to pay twice (nor to bypass unknown work).
  -- Hash collisions only serialize unrelated lanes briefly; no correctness depends on the hash being unique.
  perform pg_advisory_xact_lock(hashtextextended(
    jsonb_build_array(p_user, p_material, coalesce(p_lesson, 0), p_task, p_unit)::text, 0
  ));
  for v_id in
    select j.id from private.generation_jobs j
      where j.user_id = p_user and j.material_id = p_material
        and coalesce(j.lesson_id, 0) = coalesce(p_lesson, 0)
        and j.task = p_task and j.unit_id = p_unit
        and j.status in ('claimed', 'running', 'unknown')
      order by j.created_at, j.id
  loop
    v := private.generation_job_locked(p_user, v_id);
    if v.status in ('claimed', 'running', 'unknown') then
      return jsonb_build_object(
        'kind', case when v.status = 'unknown' then 'unknown' else 'pending' end,
        'job', to_jsonb(v) - 'lease_token'
      );
    end if;
  end loop;

  insert into private.generation_jobs
    (user_id, material_id, lesson_id, task, source_version, plan_version, unit_id, snapshot,
     lease_token, lease_seconds, lease_expires_at)
  values
    (p_user, p_material, p_lesson, p_task, p_source_version, p_plan_version, p_unit, p_snapshot,
     gen_random_uuid(), p_lease_seconds, clock_timestamp() + make_interval(secs => p_lease_seconds))
  on conflict do nothing returning * into v;
  if found then
    return jsonb_build_object('kind', 'acquired', 'job', to_jsonb(v) - 'lease_token', 'token', v.lease_token);
  end if;

  select j.id into v_id from private.generation_jobs j
    where j.user_id = p_user and j.material_id = p_material
      and coalesce(j.lesson_id, 0) = coalesce(p_lesson, 0)
      and j.task = p_task and j.source_version = p_source_version
      and j.plan_version = p_plan_version and j.unit_id = p_unit;
  -- The material/lesson may have been deleted concurrently. Never create a new paid request in that case.
  if v_id is null then
    raise exception 'generation target no longer exists' using errcode = '42501';
  end if;
  v := private.generation_job_locked(p_user, v_id);
  if v.status = 'retryable' then
    update private.generation_jobs
       set status = 'claimed', fence = fence + 1, lease_token = gen_random_uuid(),
           lease_seconds = p_lease_seconds,
           lease_expires_at = clock_timestamp() + make_interval(secs => p_lease_seconds),
           provider_in_flight = false, retry_requires_review = false, result = null, error_code = null, updated_at = clock_timestamp()
     where id = v.id returning * into v;
    return jsonb_build_object('kind', 'acquired', 'job', to_jsonb(v) - 'lease_token', 'token', v.lease_token);
  end if;
  return jsonb_build_object(
    'kind', case when v.status = 'completed' then 'completed' when v.status = 'unknown' then 'unknown' else 'pending' end,
    'job', to_jsonb(v) - 'lease_token'
  );
end
$$;

create or replace function private.generation_job_read(p_user uuid, p_job uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v private.generation_jobs;
begin
  v := private.generation_job_locked(p_user, p_job);
  return to_jsonb(v) - 'lease_token';
end
$$;

-- Exactly one begin for a provider phase. A repeated begin on the same lease is refused, so even the owner cannot
-- accidentally start two concurrent phases. The caller may begin a new phase only after a known-outcome checkpoint.
create or replace function private.generation_job_start(p_user uuid, p_job uuid, p_token uuid, p_fence integer)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare v private.generation_jobs;
begin
  v := private.generation_job_locked(p_user, p_job);
  if v.status <> 'claimed' or v.retry_requires_review or v.lease_token is distinct from p_token or v.fence is distinct from p_fence then return false; end if;
  update private.generation_jobs
     set status = 'running', provider_in_flight = true, provider_started_at = clock_timestamp(),
         provider_finished_at = null, updated_at = clock_timestamp()
   where id = v.id;
  return true;
end
$$;

create or replace function private.generation_job_heartbeat(p_user uuid, p_job uuid, p_token uuid, p_fence integer)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare v private.generation_jobs;
begin
  v := private.generation_job_locked(p_user, p_job);
  if v.status not in ('claimed', 'running') or v.lease_token is distinct from p_token or v.fence is distinct from p_fence then return false; end if;
  update private.generation_jobs
     set lease_expires_at = clock_timestamp() + make_interval(secs => lease_seconds), updated_at = clock_timestamp()
   where id = v.id;
  return true;
end
$$;

-- A partial checkpoint never clears an in-flight provider phase. outcome_known=true is an explicit assertion by
-- the trusted caller that the entire phase returned: e.g. a checked section ready to persist. Its recovery may then
-- use this checkpoint without paying again. Never set it merely because a stream emitted some text. retry_safe=false
-- separately guards an uncertain database write. Omitted, that guard is unchanged; clear it explicitly only after
-- the write completed, not merely because the provider response is known.
create or replace function private.generation_job_checkpoint(
  p_user uuid, p_job uuid, p_token uuid, p_fence integer, p_checkpoint jsonb,
  p_outcome_known boolean default false, p_retry_safe boolean default null
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare v private.generation_jobs;
begin
  if p_checkpoint is null or jsonb_typeof(p_checkpoint) <> 'object' or octet_length(p_checkpoint::text) > 1000000 then
    raise exception 'invalid generation checkpoint' using errcode = '22023';
  end if;
  v := private.generation_job_locked(p_user, p_job);
  if v.status not in ('claimed', 'running') or v.lease_token is distinct from p_token or v.fence is distinct from p_fence then return false; end if;
  update private.generation_jobs
     set checkpoint = p_checkpoint,
         status = case when coalesce(p_outcome_known, false) then 'claimed' else status end,
         provider_in_flight = case when coalesce(p_outcome_known, false) then false else provider_in_flight end,
         retry_requires_review = case when p_retry_safe is null then retry_requires_review else not p_retry_safe end,
         provider_finished_at = case when coalesce(p_outcome_known, false) then clock_timestamp() else provider_finished_at end,
         updated_at = clock_timestamp()
   where id = v.id;
  return true;
end
$$;

create or replace function private.generation_job_complete(
  p_user uuid, p_job uuid, p_token uuid, p_fence integer, p_result jsonb
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare v private.generation_jobs;
begin
  if p_result is null or jsonb_typeof(p_result) <> 'object' or octet_length(p_result::text) > 1000000 then
    raise exception 'invalid generation result' using errcode = '22023';
  end if;
  v := private.generation_job_locked(p_user, p_job);
  if v.status not in ('claimed', 'running') or v.lease_token is distinct from p_token or v.fence is distinct from p_fence then return false; end if;
  update private.generation_jobs
     set status = 'completed', result = p_result, provider_in_flight = false, retry_requires_review = false,
         provider_finished_at = case when provider_started_at is not null then clock_timestamp() else provider_finished_at end,
         lease_expires_at = null, completed_at = clock_timestamp(), updated_at = clock_timestamp(), error_code = null
   where id = v.id;
  return true;
end
$$;

-- safe_to_retry does not overrule an uncertain provider outcome. After a phase started, the caller must explicitly
-- establish outcome_known; otherwise this function persists unknown even when safe_to_retry was requested.
create or replace function private.generation_job_fail(
  p_user uuid, p_job uuid, p_token uuid, p_fence integer, p_safe_to_retry boolean,
  p_outcome_known boolean, p_result jsonb, p_checkpoint jsonb, p_error_code text
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v private.generation_jobs;
begin
  if (p_result is not null and (jsonb_typeof(p_result) <> 'object' or octet_length(p_result::text) > 1000000))
     or (p_checkpoint is not null and (jsonb_typeof(p_checkpoint) <> 'object' or octet_length(p_checkpoint::text) > 1000000))
     or char_length(p_error_code) > 80 then
    raise exception 'invalid generation failure' using errcode = '22023';
  end if;
  v := private.generation_job_locked(p_user, p_job);
  if v.status not in ('claimed', 'running') or v.lease_token is distinct from p_token or v.fence is distinct from p_fence then return null; end if;
  update private.generation_jobs
     set status = case when coalesce(p_safe_to_retry, false)
                               and (not provider_in_flight or coalesce(p_outcome_known, false))
                               and not retry_requires_review
                       then 'retryable' else 'unknown' end,
         provider_in_flight = provider_in_flight and not coalesce(p_outcome_known, false),
         provider_finished_at = case when coalesce(p_outcome_known, false) then clock_timestamp() else provider_finished_at end,
         result = p_result, checkpoint = coalesce(p_checkpoint, checkpoint), error_code = p_error_code,
         lease_expires_at = null, updated_at = clock_timestamp()
   where id = v.id returning * into v;
  return to_jsonb(v) - 'lease_token';
end
$$;

-- Deliberately separate from claim/retry: only a reviewed server action may resolve unknown. expected_fence rejects
-- stale confirmations, and incrementing the fence invalidates any original worker still trying to finish.
-- retry-confirmed means the caller has explicitly accepted that another request might repeat paid work.
create or replace function private.generation_job_resolve(
  p_user uuid, p_job uuid, p_expected_fence integer, p_action text, p_result jsonb, p_reason text
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v private.generation_jobs;
begin
  if p_action is null or p_action not in ('retry-confirmed', 'completed')
     or p_reason is null or char_length(btrim(p_reason)) not between 8 and 500
     or (p_action = 'completed' and p_result is null)
     or (p_result is not null and (jsonb_typeof(p_result) <> 'object' or octet_length(p_result::text) > 1000000)) then
    raise exception 'invalid explicit generation resolution' using errcode = '22023';
  end if;
  v := private.generation_job_locked(p_user, p_job);
  if v.status <> 'unknown' or v.fence is distinct from p_expected_fence then return null; end if;
  update private.generation_jobs
     set status = case when p_action = 'completed' then 'completed' else 'retryable' end,
         fence = fence + 1, lease_token = null, lease_expires_at = null, provider_in_flight = false, retry_requires_review = false,
         provider_finished_at = clock_timestamp(), result = case when p_action = 'completed' then p_result else null end,
         completed_at = case when p_action = 'completed' then clock_timestamp() else null end,
         resolution = p_reason, resolved_at = clock_timestamp(), error_code = null, updated_at = clock_timestamp()
   where id = v.id returning * into v;
  return to_jsonb(v) - 'lease_token';
end
$$;

revoke all on function private.generation_job_locked(uuid, uuid),
  private.generation_job_claim(uuid, bigint, bigint, text, text, text, text, jsonb, integer),
  private.generation_job_read(uuid, uuid), private.generation_job_start(uuid, uuid, uuid, integer),
  private.generation_job_heartbeat(uuid, uuid, uuid, integer),
  private.generation_job_checkpoint(uuid, uuid, uuid, integer, jsonb, boolean, boolean),
  private.generation_job_complete(uuid, uuid, uuid, integer, jsonb),
  private.generation_job_fail(uuid, uuid, uuid, integer, boolean, boolean, jsonb, jsonb, text),
  private.generation_job_resolve(uuid, uuid, integer, text, jsonb, text)
  from public, anon, authenticated, service_role;
grant execute on function private.generation_job_locked(uuid, uuid),
  private.generation_job_claim(uuid, bigint, bigint, text, text, text, text, jsonb, integer),
  private.generation_job_read(uuid, uuid), private.generation_job_start(uuid, uuid, uuid, integer),
  private.generation_job_heartbeat(uuid, uuid, uuid, integer),
  private.generation_job_checkpoint(uuid, uuid, uuid, integer, jsonb, boolean, boolean),
  private.generation_job_complete(uuid, uuid, uuid, integer, jsonb),
  private.generation_job_fail(uuid, uuid, uuid, integer, boolean, boolean, jsonb, jsonb, text),
  private.generation_job_resolve(uuid, uuid, integer, text, jsonb, text)
  to lyceo_server;
