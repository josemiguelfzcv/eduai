create table public.lyceum_learning_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  event_key text not null,
  course text not null check (length(course) between 1 and 80),
  lesson smallint not null check (lesson between -1 and 999),
  kind text not null check (kind in ('enroll', 'complete', 'review')),
  day date not null,
  primary key (user_id, event_key),
  check ((kind = 'enroll' and lesson = -1) or (kind <> 'enroll' and lesson >= 0))
);
alter table public.lyceum_learning_events enable row level security;
revoke all on public.lyceum_learning_events from public, anon, authenticated;
grant select, insert on public.lyceum_learning_events to authenticated;
create policy lyceum_read_own on public.lyceum_learning_events for select to authenticated using (user_id = (select auth.uid()));
create policy lyceum_add_own on public.lyceum_learning_events for insert to authenticated with check (user_id = (select auth.uid()));
