-- 0012 · Attributed model invocations and conservative accounting for unknown consumption.
-- Deploy after 0011, then opt the app in with LYCEO_USAGE_ATTEMPTS=1. Existing function signatures remain valid.
-- A failed request is not evidence of a free request. Unknown costs retain a budget reservation, not a fabricated
-- expense; they stop occupying an in-flight slot and can later be reconciled from provider evidence.

alter table private.ai_usage
  add column if not exists material_id bigint references public.materials(id) on delete set null,
  add column if not exists lesson_id bigint references public.material_lessons(id) on delete set null,
  add column if not exists section_id text check (section_id is null or section_id ~ '^[a-z0-9-]{1,40}$'),
  add column if not exists job_id uuid references private.generation_jobs(id) on delete set null,
  add column if not exists job_attempt_id uuid,
  add column if not exists attempt_id uuid,
  add column if not exists provider_request_id text check (provider_request_id is null or char_length(provider_request_id) <= 256),
  add column if not exists provider_response_id text check (provider_response_id is null or char_length(provider_response_id) <= 256),
  add column if not exists accounting_version smallint not null default 1,
  add column if not exists budget_reserved_usd numeric(10,6) not null default 0 check (budget_reserved_usd >= 0),
  add column if not exists reconciled_at timestamptz;

create unique index if not exists ai_usage_attempt_idx on private.ai_usage(attempt_id) where attempt_id is not null;
create index if not exists ai_usage_material_idx on private.ai_usage(material_id, created_at) where material_id is not null;
create index if not exists ai_usage_job_idx on private.ai_usage(job_id, created_at) where job_id is not null;

-- Reconciliation is an append-only audit trail accessible only through trusted functions.
create table if not exists private.usage_reconciliations (
  id bigint generated always as identity primary key,
  usage_id bigint not null references private.ai_usage(id) on delete cascade,
  reconciliation_key text not null check (char_length(reconciliation_key) between 1 and 200),
  previous_cost_usd numeric(10,6),
  previous_reserved_usd numeric(10,6) not null,
  cost_usd numeric(10,6) not null check (cost_usd >= 0),
  created_at timestamptz not null default now(),
  unique(usage_id, reconciliation_key)
);
alter table private.usage_reconciliations enable row level security;
revoke all on private.usage_reconciliations from public, anon, authenticated, lyceo_server;

create or replace function private.usage_reserve_attributed(
  p_user uuid, p_task text, p_provider text, p_model text, p_estimate_usd numeric, p_price_version text,
  p_study_session bigint default null, p_material bigint default null, p_lesson bigint default null,
  p_section text default null, p_job uuid default null, p_job_attempt uuid default null, p_attempt uuid default null
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  if p_material is not null and not exists (
    select 1 from public.materials m where m.id = p_material and m.user_id = p_user
  ) then raise exception 'material is not this student''s' using errcode = '42501'; end if;
  if p_lesson is not null and not exists (
    select 1 from public.material_lessons l where l.id = p_lesson and l.user_id = p_user
      and (p_material is null or l.material_id = p_material)
  ) then raise exception 'lesson is not this student''s material' using errcode = '42501'; end if;
  if p_job is not null and not exists (
    select 1 from private.generation_jobs j where j.id = p_job and j.user_id = p_user
      and (p_material is null or j.material_id = p_material)
      and (p_lesson is null or j.lesson_id is null or j.lesson_id = p_lesson)
      and (p_job_attempt is null or j.lease_token = p_job_attempt)
  ) then raise exception 'job is not this student''s current attempt' using errcode = '42501'; end if;
  if p_job_attempt is not null and p_job is null then
    raise exception 'job attempt requires a job' using errcode = '22023';
  end if;
  v_id := private.usage_reserve(p_user, p_task, p_provider, p_model, p_estimate_usd, p_price_version, p_study_session);
  update private.ai_usage set material_id = p_material, lesson_id = p_lesson, section_id = p_section,
    job_id = p_job, job_attempt_id = p_job_attempt, attempt_id = p_attempt,
    budget_reserved_usd = estimate_usd, accounting_version = 2
  where id = v_id;
  return v_id;
end $$;

-- Replace the original function so older application releases also get safe unknown-cost semantics after migration.
create or replace function private.usage_settle(
  p_id bigint, p_ok boolean, p_cost_usd numeric default null,
  p_input_tokens integer default null, p_output_tokens integer default null,
  p_cache_read_tokens integer default null, p_cache_write_tokens integer default null,
  p_characters integer default null, p_seconds numeric default null,
  p_latency_ms integer default null, p_cached boolean default false
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_row private.ai_usage;
begin
  if p_cost_usd is not null and (p_cost_usd < 0 or p_cost_usd > 50) then
    raise exception 'cost out of range' using errcode = '22023';
  end if;
  if least(p_input_tokens, p_output_tokens, p_cache_read_tokens, p_cache_write_tokens, p_characters, p_latency_ms) < 0
     or p_seconds < 0 then raise exception 'negative usage' using errcode = '22023'; end if;
  update private.ai_usage
    set status = case when p_ok then 'settled' else 'failed' end,
      cost_usd = p_cost_usd, input_tokens = p_input_tokens, output_tokens = p_output_tokens,
      cache_read_tokens = p_cache_read_tokens, cache_write_tokens = p_cache_write_tokens,
      characters = p_characters, seconds = p_seconds, latency_ms = p_latency_ms,
      cached = coalesce(p_cached, false), settled_at = now(), accounting_version = 2,
      budget_reserved_usd = case when p_cost_usd is null then estimate_usd else 0 end
    where id = p_id and status = 'reserved'
    returning * into v_row;
  if not found then return false; end if;

  -- Unknown: leave the budget reserved. Status is terminal, so the call no longer occupies an in-flight slot.
  -- Known zero: release the reservation, just as for any other measured cost.
  if p_cost_usd is not null then
    update private.usage_days
      set reserved_usd = greatest(reserved_usd - v_row.estimate_usd, 0), spent_usd = spent_usd + p_cost_usd
      where bucket = 'everyone' and day = v_row.day;
    if v_row.scope = 'visitor' or v_row.user_id is not null then
      update private.usage_days
        set reserved_usd = greatest(reserved_usd - v_row.estimate_usd, 0), spent_usd = spent_usd + p_cost_usd
        where bucket = coalesce(v_row.user_id::text, 'visitor') and day = v_row.day;
    end if;
  end if;
  return true;
end $$;

create or replace function private.usage_settle_attributed(
  p_id bigint, p_ok boolean, p_cost_usd numeric default null,
  p_input_tokens integer default null, p_output_tokens integer default null,
  p_cache_read_tokens integer default null, p_cache_write_tokens integer default null,
  p_characters integer default null, p_seconds numeric default null, p_latency_ms integer default null,
  p_cached boolean default false, p_provider_request text default null, p_provider_response text default null
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_changed boolean;
begin
  v_changed := private.usage_settle(p_id, p_ok, p_cost_usd, p_input_tokens, p_output_tokens,
    p_cache_read_tokens, p_cache_write_tokens, p_characters, p_seconds, p_latency_ms, p_cached);
  if v_changed then
    update private.ai_usage set provider_request_id = p_provider_request, provider_response_id = p_provider_response
      where id = p_id;
  end if;
  return v_changed;
end $$;

-- Reconcile from provider evidence, including a previously orphaned reservation. Cost and budget movements happen
-- together under a row lock. Repeating the same key and cost is a no-op; a different cost under that key is rejected.
-- New keys allow a later correction and adjust the previously accounted amount, rather than charging twice.
create or replace function private.usage_reconcile(
  p_user uuid, p_id bigint, p_cost_usd numeric, p_key text, p_ok boolean,
  p_input_tokens integer default null, p_output_tokens integer default null,
  p_cache_read_tokens integer default null, p_cache_write_tokens integer default null,
  p_characters integer default null, p_seconds numeric default null,
  p_provider_request text default null, p_provider_response text default null
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_row private.ai_usage;
  v_pending numeric;
  v_charged numeric;
  v_prior numeric;
begin
  if p_cost_usd is null or p_cost_usd < 0 or p_cost_usd > 50 or p_key is null
     or char_length(btrim(p_key)) = 0 or char_length(p_key) > 200 then
    raise exception 'reconciliation requires a valid cost and evidence key' using errcode = '22023';
  end if;
  -- The ledger and daily totals store six decimal places. Compare and adjust at that same precision, so replaying
  -- provider evidence with more digits is idempotent and corrections never accumulate sub-microdollar differences.
  p_cost_usd := round(p_cost_usd, 6);
  if least(p_input_tokens, p_output_tokens, p_cache_read_tokens, p_cache_write_tokens, p_characters) < 0
     or p_seconds < 0 then raise exception 'negative usage' using errcode = '22023'; end if;
  select * into v_row from private.ai_usage where id = p_id for update;
  if not found or v_row.user_id is distinct from p_user or (p_user is null and v_row.scope <> 'visitor') then
    raise exception 'usage is not this student''s' using errcode = '42501';
  end if;
  select cost_usd into v_prior from private.usage_reconciliations where usage_id = p_id and reconciliation_key = p_key;
  if found then
    if v_prior <> p_cost_usd then raise exception 'reconciliation key already has a different cost' using errcode = '22023'; end if;
    return false;
  end if;
  -- Version 1 historical rows were accounted under the old semantics. Preserve that history until reconciled;
  -- do not retroactively fabricate actual charges or rebill old failed requests during migration.
  v_pending := case when v_row.status = 'reserved' then v_row.estimate_usd
    when v_row.accounting_version = 2 then v_row.budget_reserved_usd else 0 end;
  v_charged := case when v_row.status = 'reserved' then 0
    when v_row.cost_usd is not null then v_row.cost_usd
    when v_row.accounting_version = 1 and v_row.status = 'settled' then v_row.estimate_usd else 0 end;
  insert into private.usage_reconciliations(usage_id, reconciliation_key, previous_cost_usd, previous_reserved_usd, cost_usd)
    values(p_id, p_key, v_row.cost_usd, v_pending, p_cost_usd);
  update private.usage_days
    set reserved_usd = greatest(reserved_usd - v_pending, 0), spent_usd = greatest(spent_usd + p_cost_usd - v_charged, 0)
    where bucket = 'everyone' and day = v_row.day;
  if v_row.scope = 'visitor' or v_row.user_id is not null then
    update private.usage_days
      set reserved_usd = greatest(reserved_usd - v_pending, 0), spent_usd = greatest(spent_usd + p_cost_usd - v_charged, 0)
      where bucket = coalesce(v_row.user_id::text, 'visitor') and day = v_row.day;
  end if;
  update private.ai_usage set cost_usd = p_cost_usd, budget_reserved_usd = 0, accounting_version = 2,
    status = case when p_ok then 'settled' else 'failed' end, settled_at = coalesce(settled_at, now()), reconciled_at = now(),
    input_tokens = coalesce(p_input_tokens, input_tokens), output_tokens = coalesce(p_output_tokens, output_tokens),
    cache_read_tokens = coalesce(p_cache_read_tokens, cache_read_tokens), cache_write_tokens = coalesce(p_cache_write_tokens, cache_write_tokens),
    characters = coalesce(p_characters, characters), seconds = coalesce(p_seconds, seconds),
    provider_request_id = coalesce(p_provider_request, provider_request_id), provider_response_id = coalesce(p_provider_response, provider_response_id)
    where id = p_id;
  return true;
end $$;

revoke all on function private.usage_reserve_attributed(uuid,text,text,text,numeric,text,bigint,bigint,bigint,text,uuid,uuid,uuid) from public, anon, authenticated;
revoke all on function private.usage_settle(bigint,boolean,numeric,integer,integer,integer,integer,integer,numeric,integer,boolean) from public, anon, authenticated;
revoke all on function private.usage_settle_attributed(bigint,boolean,numeric,integer,integer,integer,integer,integer,numeric,integer,boolean,text,text) from public, anon, authenticated;
revoke all on function private.usage_reconcile(uuid,bigint,numeric,text,boolean,integer,integer,integer,integer,integer,numeric,text,text) from public, anon, authenticated;
grant execute on function private.usage_reserve_attributed(uuid,text,text,text,numeric,text,bigint,bigint,bigint,text,uuid,uuid,uuid) to lyceo_server;
grant execute on function private.usage_settle(bigint,boolean,numeric,integer,integer,integer,integer,integer,numeric,integer,boolean) to lyceo_server;
grant execute on function private.usage_settle_attributed(bigint,boolean,numeric,integer,integer,integer,integer,integer,numeric,integer,boolean,text,text) to lyceo_server;
grant execute on function private.usage_reconcile(uuid,bigint,numeric,text,boolean,integer,integer,integer,integer,integer,numeric,text,text) to lyceo_server;
