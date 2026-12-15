-- The exam blueprint, unpublished rubrics and evidence live under the verified student.
create table if not exists private.exam_practice (
  deadline_id bigint primary key references public.deadlines(id) on delete cascade,
  course_id bigint not null references public.academy_courses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  revision integer not null default 0,
  state jsonb check (state is null or jsonb_typeof(state) = 'object'),
  lease uuid,
  lease_until timestamptz
);
revoke all on private.exam_practice from public, anon, authenticated, lyceo_server;
alter table private.exam_practice enable row level security;

-- A version and a short-lived lease serialize paid work without holding a connection
-- while a model is running. A stale writer cannot publish a result after its lease is taken.
create or replace function private.exam_practice_step(
  student uuid, exam bigint, course bigint, op text, expected integer, ticket uuid, payload jsonb
) returns table(version integer, document jsonb)
language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.deadlines d where d.id=exam and d.user_id=student
      and d.course_id=course and d.kind in ('exam','quiz')) then return; end if;
  if op = 'read' then
    return query select p.revision, p.state from private.exam_practice p
      where p.deadline_id=exam and p.course_id=course and p.user_id=student;
  elsif op = 'claim' and ticket is not null then
    insert into private.exam_practice(deadline_id,course_id,user_id) values(exam,course,student)
      on conflict(deadline_id) do nothing;
    -- If the student moved the deadline, invalidate the old course plan.
    update private.exam_practice p set course_id=course, revision=0,state=null,lease=null,lease_until=null
      where p.deadline_id=exam and p.user_id=student and p.course_id<>course;
    return query update private.exam_practice p set lease=ticket, lease_until=now()+interval '4 minutes'
      where p.deadline_id=exam and p.user_id=student and p.course_id=course and p.revision=expected
        and (p.lease is null or p.lease_until<now()) returning p.revision,p.state;
  elsif op = 'save' then
    return query update private.exam_practice p set state=payload, revision=p.revision+1,lease=null,lease_until=null
      where p.deadline_id=exam and p.user_id=student and p.course_id=course and p.revision=expected and p.lease=ticket
      returning p.revision,p.state;
  elsif op = 'release' then
    update private.exam_practice p set lease=null,lease_until=null
      where p.deadline_id=exam and p.user_id=student and p.course_id=course and p.lease=ticket;
  end if;
end $$;
revoke all on function private.exam_practice_step(uuid,bigint,bigint,text,integer,uuid,jsonb) from public,anon,authenticated;
grant execute on function private.exam_practice_step(uuid,bigint,bigint,text,integer,uuid,jsonb) to lyceo_server;
