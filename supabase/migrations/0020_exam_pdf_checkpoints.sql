-- Read each exam PDF batch once. Course files keep their transcript with the material.
-- A PDF attached directly to an exam is identified by its bytes and belongs to that exam.
create table if not exists private.exam_pdf_checkpoints (
  student_id uuid not null references auth.users(id) on delete cascade,
  course_id bigint not null references public.academy_courses(id) on delete cascade,
  material_id bigint references public.materials(id) on delete cascade,
  exam_id bigint references public.deadlines(id) on delete cascade,
  source_key text not null,
  reader_version int not null,
  first_page int not null check (first_page >= 1),
  result jsonb,
  lease uuid,
  lease_until timestamptz,
  check ((material_id is null) <> (exam_id is null)),
  primary key (student_id, course_id, source_key, reader_version, first_page)
);
alter table private.exam_pdf_checkpoints enable row level security;
revoke all on private.exam_pdf_checkpoints from public, anon, authenticated, lyceo_server;

create or replace function private.exam_pdf_checkpoint(
  op text, student uuid, course bigint, material bigint, exam bigint, file_hash text,
  ver int, pg int, allow_partial boolean, ticket uuid, payload jsonb
) returns table(outcome text, page_number int, batch jsonb)
language plpgsql security definer set search_path = '' as $$
declare
  k text;
  row_data private.exam_pdf_checkpoints%rowtype;
begin
  if ticket is null or pg < 1 or ver < 1 then return; end if;
  if material is not null and exam is null and file_hash is null then
    if not exists (select 1 from public.materials m where m.id=material and m.user_id=student
        and m.academy_course_id=course and m.kind='pdf' and m.status in ('uploaded','extracted','mapped')
        and m.storage_key='materials/'||student::text||'/'||material::text) then return; end if;
    k := 'm/'||material::text;
  elsif material is null and exam is not null and file_hash ~ '^[a-f0-9]{64}$' then
    if not exists (select 1 from public.deadlines d where d.id=exam and d.user_id=student
        and d.course_id=course and d.kind in ('exam','quiz')) then return; end if;
    k := 'e/'||exam::text||'/'||file_hash;
  else
    return;
  end if;

  loop
    if op='claim' then
      insert into private.exam_pdf_checkpoints (student_id,course_id,material_id,exam_id,source_key,reader_version,first_page)
        values (student,course,material,exam,k,ver,pg) on conflict do nothing;
    end if;
    select * into row_data from private.exam_pdf_checkpoints c where
      (c.student_id,c.course_id,c.source_key,c.reader_version,c.first_page)=(student,course,k,ver,pg) for update;
    exit when found;
    -- A failed reader may have released and removed its empty row just as we claimed it.
    if op<>'claim' then return; end if;
  end loop;

  if op='claim' then
    if row_data.result is not null and (allow_partial or not (row_data.result ? 'nativeOnlyPages')) then
      -- The caller joins only consecutive batches. It stops at gaps or before a partial
      -- lecture batch if the student now needs a strict assessment transcript.
      return query select 'cached'::text,c.first_page,c.result from private.exam_pdf_checkpoints c where
        (c.student_id,c.course_id,c.source_key,c.reader_version)=(student,course,k,ver) and c.first_page>=pg
        and c.result is not null and (allow_partial or not (c.result ? 'nativeOnlyPages'))
        order by c.first_page limit 24;
      return;
    end if;
    if row_data.lease_until > now() then
      return query select 'busy'::text,pg,null::jsonb;
      return;
    end if;
    update private.exam_pdf_checkpoints c set lease=ticket, lease_until=now()+interval '4 minutes'
      where (c.student_id,c.course_id,c.source_key,c.reader_version,c.first_page)=(student,course,k,ver,pg);
    return query select 'claimed'::text,pg,null::jsonb;
  elsif row_data.lease=ticket then
    if op='save' and payload is not null then
      update private.exam_pdf_checkpoints c set result=payload,lease=null,lease_until=null
        where (c.student_id,c.course_id,c.source_key,c.reader_version,c.first_page)=(student,course,k,ver,pg);
      return query select 'saved'::text,pg,null::jsonb;
    elsif op='release' then
      if row_data.result is null then
        delete from private.exam_pdf_checkpoints c
          where (c.student_id,c.course_id,c.source_key,c.reader_version,c.first_page)=(student,course,k,ver,pg);
      else
        update private.exam_pdf_checkpoints c set lease=null,lease_until=null
          where (c.student_id,c.course_id,c.source_key,c.reader_version,c.first_page)=(student,course,k,ver,pg);
      end if;
    end if;
  end if;
end $$;
revoke all on function private.exam_pdf_checkpoint(text,uuid,bigint,bigint,bigint,text,int,int,boolean,uuid,jsonb) from public,anon,authenticated;
grant execute on function private.exam_pdf_checkpoint(text,uuid,bigint,bigint,bigint,text,int,int,boolean,uuid,jsonb) to lyceo_server;
