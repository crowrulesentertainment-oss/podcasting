-- Phase 2.57 — two-account listener saved/queue isolation.
-- Candidate-only synthetic tables; all DDL/data is rolled back in this file.
\set ON_ERROR_STOP on
begin;

create schema candidate_listener;
grant usage on schema candidate_listener to anon, authenticated;

create table candidate_listener.saved_episodes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  episode_id uuid not null,
  created_at timestamptz not null default now(),
  unique(user_id,episode_id)
);
create table candidate_listener.queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  episode_id uuid not null,
  position integer not null,
  added_at timestamptz not null default now(),
  unique(user_id,episode_id)
);

alter table candidate_listener.saved_episodes enable row level security;
alter table candidate_listener.queue enable row level security;
create policy saved_owner_only on candidate_listener.saved_episodes
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy queue_owner_only on candidate_listener.queue
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select,insert,update,delete on candidate_listener.saved_episodes to authenticated;
grant select,insert,update,delete on candidate_listener.queue to authenticated;

-- User A writes their own saved item and queue row.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
insert into candidate_listener.saved_episodes(user_id,episode_id)
values ('00000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001');
insert into candidate_listener.queue(user_id,episode_id,position)
values ('00000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001',0);
reset role;

-- User B sees no A rows, cannot insert as A, and cannot update/delete A rows.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
do $phase257$
declare n integer;
begin
  select count(*) into n from candidate_listener.saved_episodes;
  if n<>0 then raise exception 'User B read User A saved episodes.'; end if;
  select count(*) into n from candidate_listener.queue;
  if n<>0 then raise exception 'User B read User A queue.'; end if;

  begin
    insert into candidate_listener.saved_episodes(user_id,episode_id)
    values ('00000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002');
    raise exception 'User B inserted a saved row for User A.';
  exception when insufficient_privilege then null; end;

  begin
    insert into candidate_listener.queue(user_id,episode_id,position)
    values ('00000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002',1);
    raise exception 'User B inserted a queue row for User A.';
  exception when insufficient_privilege then null; end;

  update candidate_listener.saved_episodes set episode_id='10000000-0000-0000-0000-000000000099'
    where user_id='00000000-0000-0000-0000-000000000002';
  if found then raise exception 'User B updated User A saved row.'; end if;
  delete from candidate_listener.queue where user_id='00000000-0000-0000-0000-000000000002';
  if found then raise exception 'User B deleted User A queue row.'; end if;

  insert into candidate_listener.saved_episodes(user_id,episode_id)
  values (auth.uid(),'10000000-0000-0000-0000-000000000003');
  insert into candidate_listener.queue(user_id,episode_id,position)
  values (auth.uid(),'10000000-0000-0000-0000-000000000003',0);
  select count(*) into n from candidate_listener.saved_episodes;
  if n<>1 then raise exception 'User B cannot read own saved row.'; end if;
  select count(*) into n from candidate_listener.queue;
  if n<>1 then raise exception 'User B cannot read own queue row.'; end if;
end
$phase257$;
reset role;

-- A switches back and still sees only their own rows.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $phase257$
declare n integer;
begin
  select count(*) into n from candidate_listener.saved_episodes;
  if n<>1 then raise exception 'User A saved rows were mixed with User B.'; end if;
  select count(*) into n from candidate_listener.queue;
  if n<>1 then raise exception 'User A queue rows were mixed with User B.'; end if;
end
$phase257$;
reset role;

rollback;
select 'PASS: two-account listener saved/queue isolation and cross-account write denial.';
