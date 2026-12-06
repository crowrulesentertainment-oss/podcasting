-- Phase 2.74 — live presence session ownership regression.
-- Self-contained synthetic fixture. The surrounding CI database is disposable.
\set ON_ERROR_STOP on
begin;

create table private.podcasting_live_presence_sessions (
  session_id uuid primary key,
  role text not null,
  user_id uuid,
  page_path text not null default '/',
  last_seen_at timestamptz not null default now(),
  country_code text
);

-- Model the pre-fix conflict behavior so the candidate draft replaces it.
create or replace function private.podcasting_touch_live_presence_impl(uuid,text,text)
returns void language plpgsql security definer set search_path to ''
as $old$
begin
  insert into private.podcasting_live_presence_sessions(session_id,role,user_id,page_path,last_seen_at)
  values($1,'guest',auth.uid(),left(coalesce($3,'/'),300),now())
  on conflict(session_id) do update set
    role=excluded.role,user_id=excluded.user_id,page_path=excluded.page_path,last_seen_at=now();
end;
$old$;
create or replace function private.podcasting_touch_live_presence_impl(uuid,text,text,text)
returns void language plpgsql security definer set search_path to ''
as $old$
begin
  insert into private.podcasting_live_presence_sessions(session_id,role,user_id,page_path,country_code,last_seen_at)
  values($1,'guest',auth.uid(),left(coalesce($3,'/'),300),$4,now())
  on conflict(session_id) do update set
    role=excluded.role,user_id=excluded.user_id,page_path=excluded.page_path,country_code=excluded.country_code,last_seen_at=now();
end;
$old$;

\ir ../../supabase/drafts/20261206_phase_2_74_live_presence_session_ownership.sql

grant usage on schema private to authenticated;
grant execute on function private.podcasting_touch_live_presence_impl(uuid,text,text) to authenticated;
grant execute on function private.podcasting_touch_live_presence_impl(uuid,text,text,text) to authenticated;

-- User A creates one session through each overload.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
select private.podcasting_touch_live_presence_impl(
 'a0000000-0000-0000-0000-000000000001','ignored','/user-a'
);
select private.podcasting_touch_live_presence_impl(
 'a0000000-0000-0000-0000-000000000002','ignored','/user-a-geo','US'
);
reset role;

-- User B attempts to overwrite both known session IDs.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
select private.podcasting_touch_live_presence_impl(
 'a0000000-0000-0000-0000-000000000001','ignored','/attacker'
);
select private.podcasting_touch_live_presence_impl(
 'a0000000-0000-0000-0000-000000000002','ignored','/attacker','GB'
);
reset role;

do $phase274$
begin
  if not exists (
    select 1 from private.podcasting_live_presence_sessions
    where session_id='a0000000-0000-0000-0000-000000000001'
      and user_id='00000000-0000-0000-0000-000000000002'
      and page_path='/user-a'
  ) then raise exception 'Three-argument presence session was taken over'; end if;

  if not exists (
    select 1 from private.podcasting_live_presence_sessions
    where session_id='a0000000-0000-0000-0000-000000000002'
      and user_id='00000000-0000-0000-0000-000000000002'
      and page_path='/user-a-geo' and country_code='US'
  ) then raise exception 'Four-argument presence session was taken over'; end if;
end
$phase274$;

-- The legitimate owner can still refresh their own sessions.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
select private.podcasting_touch_live_presence_impl(
 'a0000000-0000-0000-0000-000000000001','ignored','/user-a-refresh'
);
select private.podcasting_touch_live_presence_impl(
 'a0000000-0000-0000-0000-000000000002','ignored','/user-a-geo-refresh','CA'
);
reset role;

do $phase274$
begin
  if not exists (
    select 1 from private.podcasting_live_presence_sessions
    where session_id='a0000000-0000-0000-0000-000000000001'
      and user_id='00000000-0000-0000-0000-000000000002'
      and page_path='/user-a-refresh'
  ) then raise exception 'Legitimate owner could not refresh basic presence'; end if;

  if not exists (
    select 1 from private.podcasting_live_presence_sessions
    where session_id='a0000000-0000-0000-0000-000000000002'
      and user_id='00000000-0000-0000-0000-000000000002'
      and page_path='/user-a-geo-refresh' and country_code='CA'
  ) then raise exception 'Legitimate owner could not refresh geo presence'; end if;
end
$phase274$;

rollback;
select 'PASS: authenticated cross-account live-presence session takeover blocked for both overloads.';
