-- Student-created rooms. The API supplies the authenticated account to trusted database routines.
create table private.study_rooms (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  invitation uuid not null unique default gen_random_uuid(),
  mode text not null check (mode in ('table', 'relay')),
  prompt text not null check (length(prompt) between 1 and 800),
  created_at timestamptz not null default now(),
  closed boolean not null default false
);
create table private.study_members (
  room_id uuid references private.study_rooms on delete cascade,
  user_id uuid references auth.users on delete cascade,
  seat bigint generated always as identity,
  nickname text not null check (length(nickname) between 1 and 60),
  primary key (room_id, user_id),
  unique (room_id, seat)
);
create index study_members_for_user on private.study_members(user_id, room_id);
create table private.study_moves (
  room_id uuid references private.study_rooms on delete cascade,
  request_id uuid not null,
  seat bigint not null,
  author_id uuid references auth.users on delete cascade,
  nickname text not null,
  body text not null check (length(body) <= 2000),
  passed boolean not null,
  seq bigint generated always as identity,
  primary key (room_id, request_id)
);
create index study_moves_order on private.study_moves(room_id, seq);
revoke all on private.study_rooms, private.study_members, private.study_moves from public, anon, authenticated;

-- Next seat follows the last move around the table; handles members joining after play starts.
create function private.next_study_seat(room uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select seat from private.study_members where room_id = room
  order by case when seat > coalesce((select m.seat from private.study_moves m
     where m.room_id = room order by seq desc limit 1), 0) then 0 else 1 end, seat limit 1
$$;
revoke all on function private.next_study_seat(uuid) from public, anon, authenticated;

create function private.open_study_room(actor uuid, room uuid, study_mode text, topic text, alias text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := actor;
begin
  if me is null then raise exception 'Sign in to create a room'; end if;
  insert into private.study_rooms(id, owner_id, mode, prompt)
    values (room, me, study_mode, btrim(topic)) on conflict (id) do nothing;
  if not exists(select 1 from private.study_rooms where id = room and owner_id = me)
    then raise exception 'Choose a new room'; end if;
  insert into private.study_members(room_id, user_id, nickname) values(room, me, btrim(alias))
    on conflict (room_id, user_id) do nothing;
  return room;
end $$;

create function private.join_study_room(actor uuid, token uuid, alias text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare room uuid;
begin
  select id into room from private.study_rooms where invitation = token and not closed for update;
  if room is null or actor is null then raise exception 'This invitation is unavailable'; end if;
  insert into private.study_members(room_id, user_id, nickname) values(room, actor, btrim(alias))
    on conflict (room_id, user_id) do nothing;
  return room;
end $$;

create function private.my_study_rooms(actor uuid) returns table(id uuid, prompt text, mode text, closed boolean)
language sql stable security definer set search_path = '' as $$
  select r.id, r.prompt, r.mode, r.closed from private.study_members m join private.study_rooms r on r.id = m.room_id
  where m.user_id = actor order by r.created_at desc
$$;

create function private.read_study_room(actor uuid, room uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',r.id,'prompt',r.prompt,'mode',r.mode,'closed',r.closed,
    'host',r.owner_id = actor,'invitation',case when r.owner_id = actor and not r.closed then r.invitation end,
    'mySeat',me.seat,'nextSeat',private.next_study_seat(r.id),
    'members',coalesce((select jsonb_agg(jsonb_build_object('seat',seat,'name',nickname) order by seat)
      from private.study_members where room_id = r.id),'[]'::jsonb),
    'moves',coalesce((select jsonb_agg(jsonb_build_object('id',seq,'name',nickname,'body',body,'passed',passed) order by seq)
      from private.study_moves where room_id = r.id),'[]'::jsonb))
  from private.study_rooms r join private.study_members me on me.room_id=r.id and me.user_id=actor
  where r.id=room
$$;

create function private.write_study_move(actor uuid, room uuid, request_key uuid, expected_last bigint, writing text, pass_turn boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare r private.study_rooms%rowtype; member private.study_members%rowtype; next_seat bigint;
begin
  select * into r from private.study_rooms where id=room for update;
  select * into member from private.study_members where user_id=actor and room_id=room;
  if member.seat is null or r.closed then raise exception 'This room is unavailable'; end if;
  if exists(select 1 from private.study_moves where room_id=room and request_id=request_key and author_id=actor) then return; end if;
  if r.mode='relay' then
    next_seat := private.next_study_seat(room);
    if expected_last is distinct from coalesce((select max(seq) from private.study_moves where room_id=room),0)
      then raise exception 'The turn changed. Read the latest step.'; end if;
    if member.seat <> next_seat and not (pass_turn and r.owner_id=actor)
      then raise exception 'Wait for your turn'; end if;
  else
    if pass_turn then raise exception 'An open table does not take turns'; end if;
    next_seat := member.seat;
  end if;
  if not pass_turn and coalesce(length(btrim(writing)),0)=0 then raise exception 'Write a contribution first'; end if;
  insert into private.study_moves(room_id, request_id, seat, author_id, nickname, body, passed)
    values(room, request_key, next_seat, member.user_id, member.nickname, case when pass_turn then '' else btrim(writing) end, pass_turn);
end $$;

create function private.close_study_room(actor uuid, room uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update private.study_rooms set closed=true where id=room and owner_id=actor;
  if not found then raise exception 'Only the host can end this session'; end if;
end $$;

revoke all on function private.open_study_room(uuid,uuid,text,text,text), private.join_study_room(uuid,uuid,text),
  private.my_study_rooms(uuid), private.read_study_room(uuid,uuid), private.write_study_move(uuid,uuid,uuid,bigint,text,boolean),
  private.close_study_room(uuid,uuid) from public, anon, authenticated;
grant execute on function private.next_study_seat(uuid), private.open_study_room(uuid,uuid,text,text,text), private.join_study_room(uuid,uuid,text),
  private.my_study_rooms(uuid), private.read_study_room(uuid,uuid), private.write_study_move(uuid,uuid,uuid,bigint,text,boolean),
  private.close_study_room(uuid,uuid) to lyceo_server;
