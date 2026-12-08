-- Phase 3.160 — disposable SECURITY INVOKER server engine against the v5 playlist table shape.
-- Synthetic PostgreSQL only. NEVER apply to hosted Supabase.
-- Phase 3.150 — isolated synthetic PostgreSQL transaction engine.
-- CI-only fixture. NEVER apply to hosted Supabase.
\set ON_ERROR_STOP on
create schema phase3160;
create schema phase3160_private;
create schema phase3160_auth;
revoke all on schema phase3160_auth,phase3160_private from public,anon;
grant usage on schema phase3160,phase3160_auth,phase3160_private to authenticated;

create function phase3160_auth.uid() returns uuid
language sql stable set search_path=pg_catalog
as $f$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
revoke all on function phase3160_auth.uid() from public,anon;
grant execute on function phase3160_auth.uid() to authenticated;

create table phase3160.shows(id uuid primary key,title text not null);
create table phase3160.episodes(
 id uuid primary key,show_id uuid not null references phase3160.shows(id),
 title text not null,published boolean not null
);
create table phase3160.cr_podcast_playlists_v5(
 id uuid primary key default gen_random_uuid(), user_id uuid not null,
 name text not null check(length(btrim(name)) between 1 and 60), description text,
 is_public boolean not null default true, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), revision bigint not null default 1 check(revision>0), deleted_at timestamptz
);
create table phase3160.cr_podcast_playlist_items_v5(
 playlist_id uuid not null references phase3160.cr_podcast_playlists_v5(id) on delete cascade,
 episode_id uuid not null references phase3160.episodes(id) on delete cascade,
 position integer not null default 0, added_at timestamptz not null default now(),
 primary key(playlist_id,episode_id)
);
create table phase3160_private.operations(
 user_id uuid not null,operation_id uuid not null,playlist_id uuid,
 request jsonb not null,response jsonb not null,created_at timestamptz not null default clock_timestamp(),
 primary key(user_id,operation_id)
);

alter table phase3160.shows enable row level security;
alter table phase3160.episodes enable row level security;
alter table phase3160.cr_podcast_playlists_v5 enable row level security;
alter table phase3160.cr_podcast_playlist_items_v5 enable row level security;
alter table phase3160_private.operations enable row level security;

create policy show_read on phase3160.shows for select to authenticated using(true);
create policy episode_read on phase3160.episodes for select to authenticated using(published);
create policy playlist_owner on phase3160.cr_podcast_playlists_v5 for all to authenticated
 using(user_id=(select phase3160_auth.uid()) and (select phase3160_auth.uid()) is not null)
 with check(user_id=(select phase3160_auth.uid()) and (select phase3160_auth.uid()) is not null);
create policy playlist_public_read on phase3160.cr_podcast_playlists_v5 for select to anon,authenticated using(is_public and deleted_at is null);
create policy item_owner on phase3160.cr_podcast_playlist_items_v5 for all to authenticated
 using(exists(select 1 from phase3160.cr_podcast_playlists_v5 p where p.id=playlist_id and p.user_id=(select phase3160_auth.uid()) and p.deleted_at is null))
 with check(exists(select 1 from phase3160.cr_podcast_playlists_v5 p where p.id=playlist_id and p.user_id=(select phase3160_auth.uid()) and p.deleted_at is null)
 and exists(select 1 from phase3160.episodes e where e.id=episode_id and e.published));
create policy item_public_read on phase3160.cr_podcast_playlist_items_v5 for select to anon,authenticated using(exists(select 1 from phase3160.cr_podcast_playlists_v5 p where p.id=playlist_id and p.is_public and p.deleted_at is null));
create policy operation_owner on phase3160_private.operations for all to authenticated
 using(user_id=(select phase3160_auth.uid()) and (select phase3160_auth.uid()) is not null)
 with check(user_id=(select phase3160_auth.uid()) and (select phase3160_auth.uid()) is not null);

revoke all on schema phase3160 from public,anon;
grant usage on schema phase3160 to authenticated;
grant select on phase3160.shows,phase3160.episodes to authenticated;
grant select on phase3160.cr_podcast_playlists_v5,phase3160.cr_podcast_playlist_items_v5 to anon;
grant select,insert,update on phase3160.cr_podcast_playlists_v5 to authenticated;
grant select,insert,update,delete on phase3160.cr_podcast_playlist_items_v5 to authenticated;
grant select,insert on phase3160_private.operations to authenticated;

create function phase3160.create_playlist(p_operation_id uuid,p_payload jsonb)
returns jsonb language plpgsql security invoker
set search_path=pg_catalog,phase3160,phase3160_private,phase3160_auth
as $$
declare
 v_owner uuid:=phase3160_auth.uid();v_prior phase3160_private.operations%rowtype;
 v_request jsonb;v_id uuid;v_response jsonb;v_name text;
begin
 if v_owner is null then raise exception 'unauthenticated' using errcode='28000';end if;
 if p_operation_id is null or p_payload is null or jsonb_typeof(p_payload)<>'object'
 or (select count(*) from jsonb_object_keys(p_payload))<>3
 or not(p_payload ?& array['name','description','is_public'])
 or jsonb_typeof(p_payload->'name')<>'string'
 or (p_payload->>'name') is null
 or jsonb_typeof(p_payload->'is_public')<>'boolean'
 or (jsonb_typeof(p_payload->'description') not in ('string','null')) then
  raise exception 'invalid_request' using errcode='22023';
 end if;
 v_name:=btrim(p_payload->>'name');
 if length(v_name) not between 1 and 60 or (p_payload->>'description' is not null and length(p_payload->>'description')>500) then
  raise exception 'invalid_request' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text||':'||p_operation_id::text,0));
 v_request:=jsonb_build_object('protocol','episode-playlist-sync/v1','action','playlist.create','payload',p_payload);
 select * into v_prior from phase3160_private.operations where user_id=v_owner and operation_id=p_operation_id;
 if found then
  if v_prior.request<>v_request then raise exception 'idempotency_key_reused' using errcode='22023';end if;
  return v_prior.response;
 end if;
 v_id:=gen_random_uuid();
 insert into phase3160.cr_podcast_playlists_v5(id,user_id,name,description,is_public)
 values(v_id,v_owner,v_name,p_payload->>'description',(p_payload->>'is_public')::boolean);
 v_response:=jsonb_build_object('protocol','episode-playlist-sync/v1','operation_id',p_operation_id,
 'status','acknowledged','revision',1,'playlist_id',v_id);
 insert into phase3160_private.operations(user_id,operation_id,playlist_id,request,response)
 values(v_owner,p_operation_id,v_id,v_request,v_response);
 return v_response;
end $$;
revoke all on function phase3160.create_playlist(uuid,jsonb) from public,anon;
grant execute on function phase3160.create_playlist(uuid,jsonb) to authenticated;

create function phase3160.apply_operation(
 p_operation_id uuid,p_playlist_id uuid,p_expected_revision bigint,p_action text,p_payload jsonb
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,phase3160,phase3160_private,phase3160_auth
as $$
declare
 v_owner uuid:=phase3160_auth.uid();v_playlist phase3160.cr_podcast_playlists_v5%rowtype;
 v_prior phase3160_private.operations%rowtype;v_request jsonb;v_response jsonb;
 v_episode uuid;v_ids uuid[];v_count integer;v_changed boolean:=false;
 v_name text;v_description text;v_public boolean;v_snapshot jsonb;
begin
 if v_owner is null then raise exception 'unauthenticated' using errcode='28000';end if;
 if p_action is null then raise exception 'invalid_request' using errcode='22023';end if;
 if p_operation_id is null or p_playlist_id is null or p_expected_revision is null or p_expected_revision<1
 or p_action not in ('playlist.update','episode.add','episode.remove','episode.reorder','playlist.delete')
 or p_payload is null or jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>8192 then
  raise exception 'invalid_request' using errcode='22023';
 end if;
 if p_action='playlist.update' then
  if (select count(*) from jsonb_object_keys(p_payload))<>3 or not(p_payload ?& array['name','description','is_public'])
   or jsonb_typeof(p_payload->'name')<>'string' or jsonb_typeof(p_payload->'is_public')<>'boolean'
   or jsonb_typeof(p_payload->'description') not in ('string','null') then
   raise exception 'invalid_request' using errcode='22023';end if;
  v_name:=btrim(p_payload->>'name');v_description:=p_payload->>'description';v_public:=(p_payload->>'is_public')::boolean;
  if length(v_name) not between 1 and 60 or (v_description is not null and length(v_description)>500) then
   raise exception 'invalid_request' using errcode='22023';end if;
 elsif p_action in ('episode.add','episode.remove') then
  if (select count(*) from jsonb_object_keys(p_payload))<>1 or not(p_payload ? 'episode_id') or jsonb_typeof(p_payload->'episode_id')<>'string' then
   raise exception 'invalid_request' using errcode='22023';end if;
  begin v_episode:=(p_payload->>'episode_id')::uuid;exception when invalid_text_representation then
   raise exception 'invalid_request' using errcode='22023';end;
 elsif p_action='episode.reorder' then
  if (select count(*) from jsonb_object_keys(p_payload))<>1 or not(p_payload ? 'ordered_episode_ids')
   or jsonb_typeof(p_payload->'ordered_episode_ids')<>'array'
   or jsonb_array_length(p_payload->'ordered_episode_ids')>500 then
   raise exception 'invalid_request' using errcode='22023';end if;
  begin select coalesce(array_agg(value::uuid order by ordinality),'{}'::uuid[]) into v_ids
   from jsonb_array_elements_text(p_payload->'ordered_episode_ids') with ordinality;
  exception when invalid_text_representation then raise exception 'invalid_request' using errcode='22023';end;
 elsif p_action='playlist.delete' then
  if (select count(*) from jsonb_object_keys(p_payload))<>0 then raise exception 'invalid_request' using errcode='22023';end if;
 end if;

 perform pg_advisory_xact_lock(hashtextextended(v_owner::text||':'||p_operation_id::text,0));
 v_request:=jsonb_build_object('protocol','episode-playlist-sync/v1','playlist_id',p_playlist_id,
 'expected_revision',p_expected_revision,'action',p_action,'payload',p_payload);
 select * into v_prior from phase3160_private.operations where user_id=v_owner and operation_id=p_operation_id;
 if found then
  if v_prior.request<>v_request then raise exception 'idempotency_key_reused' using errcode='22023';end if;
  return v_prior.response;
 end if;

 select * into v_playlist from phase3160.cr_podcast_playlists_v5 where id=p_playlist_id and user_id=v_owner for update;
 if not found then raise exception 'forbidden_or_not_found' using errcode='P1502';end if;
 if v_playlist.deleted_at is not null then raise exception 'playlist_deleted' using errcode='P1501';end if;

 if v_playlist.revision<>p_expected_revision then
  select jsonb_build_object('playlist_id',p_playlist_id,'name',v_playlist.name,'description',v_playlist.description,
   'is_public',v_playlist.is_public,'ordered_episode_ids',
   coalesce((select jsonb_agg(episode_id order by position) from phase3160.cr_podcast_playlist_items_v5 where playlist_id=p_playlist_id),'[]'::jsonb))
   into v_snapshot;
  return jsonb_build_object('protocol','episode-playlist-sync/v1','operation_id',p_operation_id,
   'status','conflict','revision',v_playlist.revision,'server_snapshot',v_snapshot);
 end if;

 if p_action='episode.add' then
  if not exists(select 1 from phase3160.episodes where id=v_episode and published) then
   raise exception 'episode_unavailable' using errcode='22023';end if;
  if not exists(select 1 from phase3160.cr_podcast_playlist_items_v5 where playlist_id=p_playlist_id and episode_id=v_episode) then
   select count(*) into v_count from phase3160.cr_podcast_playlist_items_v5 where playlist_id=p_playlist_id;
   if v_count>=500 then raise exception 'playlist_capacity_reached' using errcode='22023';end if;
   insert into phase3160.cr_podcast_playlist_items_v5(playlist_id,episode_id,position) values(p_playlist_id,v_episode,v_count);
   v_changed:=true;
  end if;
 elsif p_action='episode.remove' then
  delete from phase3160.cr_podcast_playlist_items_v5 where playlist_id=p_playlist_id and episode_id=v_episode;
  v_changed:=found;
  if v_changed then
   with ordered as(select episode_id,row_number() over(order by position)-1 as new_position
    from phase3160.cr_podcast_playlist_items_v5 where playlist_id=p_playlist_id)
   update phase3160.cr_podcast_playlist_items_v5 i set position=o.new_position
    from ordered o where i.playlist_id=p_playlist_id and i.episode_id=o.episode_id;
  end if;
 elsif p_action='episode.reorder' then
  select count(*) into v_count from phase3160.cr_podcast_playlist_items_v5 where playlist_id=p_playlist_id;
  if coalesce(array_length(v_ids,1),0)<>v_count
   or (select count(distinct x) from unnest(v_ids) x)<>v_count
   or exists(select 1 from unnest(v_ids) x where not exists(
     select 1 from phase3160.cr_podcast_playlist_items_v5 i where i.playlist_id=p_playlist_id and i.episode_id=x)) then
   raise exception 'reorder_membership_mismatch' using errcode='22023';end if;
  select exists(select 1 from unnest(v_ids) with ordinality u(id,n)
   join phase3160.cr_podcast_playlist_items_v5 i on i.playlist_id=p_playlist_id and i.episode_id=u.id
   where i.position<>u.n-1) into v_changed;
  if v_changed then
   update phase3160.cr_podcast_playlist_items_v5 i set position=u.n-1
    from unnest(v_ids) with ordinality u(id,n)
    where i.playlist_id=p_playlist_id and i.episode_id=u.id;
  end if;
 elsif p_action='playlist.update' then
  v_changed:=v_playlist.name<>v_name or v_playlist.description is distinct from v_description or v_playlist.is_public<>v_public;
  if v_changed then update phase3160.cr_podcast_playlists_v5 set name=v_name,description=v_description,is_public=v_public,updated_at=clock_timestamp() where id=p_playlist_id;end if;
 elsif p_action='playlist.delete' then
  update phase3160.cr_podcast_playlists_v5 set deleted_at=clock_timestamp() where id=p_playlist_id;
  v_changed:=true;
 end if;

 if v_changed then
  update phase3160.cr_podcast_playlists_v5 set revision=revision+1 where id=p_playlist_id returning * into v_playlist;
 end if;
 v_response:=jsonb_build_object('protocol','episode-playlist-sync/v1','operation_id',p_operation_id,
  'status','acknowledged','revision',v_playlist.revision,'playlist_id',p_playlist_id);
 insert into phase3160_private.operations(user_id,operation_id,playlist_id,request,response)
 values(v_owner,p_operation_id,p_playlist_id,v_request,v_response);
 return v_response;
end $$;
revoke all on function phase3160.apply_operation(uuid,uuid,bigint,text,jsonb) from public,anon;
grant execute on function phase3160.apply_operation(uuid,uuid,bigint,text,jsonb) to authenticated;

insert into phase3160.shows values('15010000-0000-4000-8000-000000000001','Synthetic show');
insert into phase3160.episodes values
 ('15020000-0000-4000-8000-000000000001','15010000-0000-4000-8000-000000000001','Episode one',true),
 ('15020000-0000-4000-8000-000000000002','15010000-0000-4000-8000-000000000001','Episode two',true),
 ('15020000-0000-4000-8000-000000000003','15010000-0000-4000-8000-000000000001','Draft episode',false);
insert into phase3160.episodes(id,show_id,title,published)
select ('16120000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 '15010000-0000-4000-8000-000000000001','Stress episode '||n,true
from generate_series(1,501) n;

-- Exercise all actions and security boundaries under the authenticated role.
set role authenticated;
select set_config('request.jwt.claim.sub','15000000-0000-4000-8000-000000000001',false);
do $test$
declare
 c jsonb; r jsonb; pid uuid; op uuid:='15030000-0000-4000-8000-000000000001';
 e1 uuid:='15020000-0000-4000-8000-000000000001';e2 uuid:='15020000-0000-4000-8000-000000000002';
begin
 c:=phase3160.create_playlist(op,'{"name":"Road stories","description":null,"is_public":false}'::jsonb);
 pid:=(c->>'playlist_id')::uuid;
 if c->>'status'<>'acknowledged' or c->>'revision'<>'1' then raise exception 'create failed';end if;
 if phase3160.create_playlist(op,'{"name":"Road stories","description":null,"is_public":false}'::jsonb)<>c then raise exception 'create replay changed response';end if;
 if (select count(*) from phase3160.cr_podcast_playlists_v5 where id=pid)<>1 then raise exception 'create replay duplicated playlist';end if;
 begin perform phase3160.create_playlist(op,'{"name":"Different","description":null,"is_public":false}'::jsonb);raise exception 'create idempotency mismatch accepted';
 exception when sqlstate '22023' then null;end;

 r:=phase3160.apply_operation('15030000-0000-4000-8000-000000000002',pid,1,'episode.add',jsonb_build_object('episode_id',e1));
 if r->>'revision'<>'2' then raise exception 'add failed';end if;
 r:=phase3160.apply_operation('15030000-0000-4000-8000-000000000003',pid,2,'episode.add',jsonb_build_object('episode_id',e1));
 if r->>'revision'<>'2' then raise exception 'duplicate membership changed revision';end if;
 r:=phase3160.apply_operation('15030000-0000-4000-8000-000000000004',pid,2,'episode.add',jsonb_build_object('episode_id',e2));
 if r->>'revision'<>'3' then raise exception 'second add failed';end if;
 r:=phase3160.apply_operation('15030000-0000-4000-8000-000000000005',pid,3,'episode.reorder',jsonb_build_object('ordered_episode_ids',jsonb_build_array(e2,e1)));
 if r->>'revision'<>'4' then raise exception 'reorder failed';end if;
 r:=phase3160.apply_operation('15030000-0000-4000-8000-000000000006',pid,1,'episode.remove',jsonb_build_object('episode_id',e1));
 if r->>'status'<>'conflict' or r->>'revision'<>'4' or not(r ? 'server_snapshot') then raise exception 'stale revision did not return canonical conflict';end if;
 r:=phase3160.apply_operation('15030000-0000-4000-8000-000000000007',pid,4,'playlist.update','{"name":"Road stories 2","description":"Updated","is_public":true}'::jsonb);
 if r->>'revision'<>'5' then raise exception 'metadata update failed';end if;
 r:=phase3160.apply_operation('15030000-0000-4000-8000-000000000008',pid,5,'episode.remove',jsonb_build_object('episode_id',e1));
 if r->>'revision'<>'6' then raise exception 'remove failed';end if;
 r:=phase3160.apply_operation('15030000-0000-4000-8000-000000000009',pid,6,'episode.remove',jsonb_build_object('episode_id',e1));
 if r->>'revision'<>'6' then raise exception 'nonmember remove changed revision';end if;
 begin perform phase3160.apply_operation('15030000-0000-4000-8000-00000000000a',pid,6,'episode.add',jsonb_build_object('episode_id','15020000-0000-4000-8000-000000000003'));raise exception 'draft episode accepted';
 exception when sqlstate '22023' then null;end;
  r:=phase3160.apply_operation('15030000-0000-4000-8000-00000000000b',pid,6,'playlist.delete','{}'::jsonb);
 if r->>'revision'<>'7' then raise exception 'delete failed';end if;
 begin perform phase3160.apply_operation('15030000-0000-4000-8000-00000000000c',pid,7,'episode.add',jsonb_build_object('episode_id',e2));raise exception 'write after delete accepted';
 exception when others then if SQLSTATE<>'P1501' then raise;end if;end;
end $test$;

-- A second authenticated principal cannot see or mutate the first owner's playlist.
select set_config('request.jwt.claim.sub','15000000-0000-4000-8000-000000000002',false);
do $isolation$
declare pid uuid;
begin
 if exists(select 1 from phase3160.cr_podcast_playlists_v5 where name='Road stories 2') then raise exception 'RLS leaked another owner playlist';end if;
 begin
  perform phase3160.apply_operation('15030000-0000-4000-8000-000000000020',
   '15000000-0000-4000-8000-000000000001',1,'playlist.delete','{}'::jsonb);
  raise exception 'cross-owner mutation accepted';
 exception when others then if SQLSTATE<>'P1502' then raise;end if;end;
end $isolation$;

reset role;
do $privileges$
begin
 if has_function_privilege('anon','phase3160.create_playlist(uuid,jsonb)','EXECUTE') then raise exception 'anon can execute create';end if;
 if has_function_privilege('anon','phase3160.apply_operation(uuid,uuid,bigint,text,jsonb)','EXECUTE') then raise exception 'anon can execute mutation';end if;
end $privileges$;

-- Dedicated race/capacity playlists; committed only in this disposable CI database.
insert into phase3160.cr_podcast_playlists_v5(id,user_id,name,description,is_public)
values
 ('16110000-0000-4000-8000-000000000001','16100000-0000-4000-8000-000000000001','Race playlist',null,false),
 ('16110000-0000-4000-8000-000000000002','16100000-0000-4000-8000-000000000001','Delete race',null,false),
 ('16110000-0000-4000-8000-000000000003','16100000-0000-4000-8000-000000000001','Capacity playlist',null,false),
 ('16110000-0000-4000-8000-000000000004','16100000-0000-4000-8000-000000000002','Second owner',null,false);
insert into phase3160.cr_podcast_playlist_items_v5(playlist_id,episode_id,position)
select '16110000-0000-4000-8000-000000000003',
 ('16120000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,n-1
from generate_series(1,500) n;
