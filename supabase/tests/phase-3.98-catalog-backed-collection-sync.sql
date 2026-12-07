-- Phase 3.98 — catalog-backed collection sync transaction contract.
-- Synthetic disposable PostgreSQL fixture only. Never apply to hosted Supabase.
\set ON_ERROR_STOP on
begin;
create schema phase398;
create or replace function auth.uid()
returns uuid language sql stable set search_path=pg_catalog
as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;

create table phase398.podcasts(
 id uuid primary key, creator_id uuid not null, title text not null,
 status text not null check(status in ('draft','published'))
);
create table phase398.collections(
 id uuid primary key, owner_id uuid not null, name text not null,
 revision bigint not null default 1 check(revision>0),
 deleted_at timestamptz
);
create table phase398.collection_shows(
 collection_id uuid not null references phase398.collections(id) on delete cascade,
 show_id uuid not null references phase398.podcasts(id) on delete restrict,
 position integer not null check(position>=0),
 primary key(collection_id,show_id),
 unique(collection_id,position) deferrable initially deferred
);
create table phase398.operations(
 owner_id uuid not null, operation_id uuid not null,
 collection_id uuid not null, request_hash text not null,
 response jsonb not null, created_at timestamptz not null default clock_timestamp(),
 primary key(owner_id,operation_id)
);

alter table phase398.podcasts enable row level security;
alter table phase398.collections enable row level security;
alter table phase398.collection_shows enable row level security;
alter table phase398.operations enable row level security;

create policy podcast_public_or_creator on phase398.podcasts for select to anon,authenticated
 using(status='published' or creator_id=(select auth.uid()));
create policy collection_owner_all on phase398.collections for all to authenticated
 using((select auth.uid()) is not null and owner_id=(select auth.uid()))
 with check((select auth.uid()) is not null and owner_id=(select auth.uid()));
create policy collection_shows_owner_all on phase398.collection_shows for all to authenticated
 using(exists(select 1 from phase398.collections c where c.id=collection_id and c.owner_id=(select auth.uid())))
 with check(exists(select 1 from phase398.collections c where c.id=collection_id and c.owner_id=(select auth.uid()))
  and exists(select 1 from phase398.podcasts p where p.id=show_id and p.status='published'));
create policy operations_owner_all on phase398.operations for all to authenticated
 using(owner_id=(select auth.uid()) and (select auth.uid()) is not null)
 with check(owner_id=(select auth.uid()) and (select auth.uid()) is not null);

revoke all on schema phase398 from public,anon;
grant usage on schema phase398 to authenticated;
grant select on phase398.podcasts to authenticated;
grant select,insert,update on phase398.collections to authenticated;
grant select,insert,update,delete on phase398.collection_shows to authenticated;
grant select,insert on phase398.operations to authenticated;

create function phase398.apply_operation(
 p_collection_id uuid,p_operation_id uuid,p_expected_revision bigint,
 p_action text,p_payload jsonb default '{}'::jsonb
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,phase398,auth
as $$
declare
 v_owner uuid:=auth.uid();
 v_collection phase398.collections%rowtype;
 v_existing phase398.operations%rowtype;
 v_hash text;
 v_response jsonb;
 v_show uuid;
 v_position integer;
 v_ids uuid[];
 v_count integer;
begin
 if v_owner is null then raise exception 'unauthenticated' using errcode='28000'; end if;
 if p_collection_id is null or p_operation_id is null or p_expected_revision is null
   or p_expected_revision<1 or p_action is null or p_action not in ('item.add','item.remove','item.reorder','collection.rename','collection.delete')
   or jsonb_typeof(coalesce(p_payload,'{}'::jsonb))<>'object' then
   raise exception 'invalid request' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text||':'||p_operation_id::text,0));
 v_hash:=md5(jsonb_build_object('collectionId',p_collection_id,'expectedRevision',p_expected_revision,
  'action',p_action,'payload',coalesce(p_payload,'{}'::jsonb))::text);
 select * into v_existing from phase398.operations where owner_id=v_owner and operation_id=p_operation_id;
 if found then
  if v_existing.request_hash<>v_hash then raise exception 'idempotency key payload mismatch' using errcode='22023'; end if;
  return v_existing.response;
 end if;
 select * into v_collection from phase398.collections where id=p_collection_id for update;
 if not found or v_collection.deleted_at is not null then
  raise exception 'collection unavailable' using errcode='P0002';
 end if;
 if v_collection.revision<>p_expected_revision then
  v_response:=jsonb_build_object('status','conflict','revision',v_collection.revision,
   'shows',(select coalesce(jsonb_agg(jsonb_build_object('showId',show_id,'position',position) order by position),'[]'::jsonb)
    from phase398.collection_shows where collection_id=p_collection_id));
 else
  if p_action='item.add' then
   begin v_show:=(p_payload->>'show_id')::uuid; exception when others then raise exception 'invalid show id' using errcode='22023'; end;
   if (p_payload->>'position') !~ '^[0-9]+$' then raise exception 'invalid position' using errcode='22023'; end if;
   v_position:=(p_payload->>'position')::integer;
   if not exists(select 1 from phase398.podcasts p where p.id=v_show and p.status='published') then
    raise exception 'published show unavailable' using errcode='P0002';
   end if;
   select count(*) into v_count from phase398.collection_shows where collection_id=p_collection_id;
   if v_position>v_count then raise exception 'position out of range' using errcode='22023'; end if;
   update phase398.collection_shows set position=position+1 where collection_id=p_collection_id and position>=v_position;
   insert into phase398.collection_shows(collection_id,show_id,position) values(p_collection_id,v_show,v_position);
  elsif p_action='item.remove' then
   begin v_show:=(p_payload->>'show_id')::uuid; exception when others then raise exception 'invalid show id' using errcode='22023'; end;
   delete from phase398.collection_shows where collection_id=p_collection_id and show_id=v_show;
   if not found then raise exception 'show not in collection' using errcode='P0002'; end if;
   with ranked as(select show_id,row_number() over(order by position)-1 new_position
    from phase398.collection_shows where collection_id=p_collection_id)
   update phase398.collection_shows s set position=r.new_position from ranked r
    where s.collection_id=p_collection_id and s.show_id=r.show_id;
  elsif p_action='item.reorder' then
   if jsonb_typeof(p_payload->'show_ids')<>'array' then raise exception 'invalid reorder' using errcode='22023'; end if;
   begin select array_agg(value::uuid) into v_ids from jsonb_array_elements_text(p_payload->'show_ids'); exception when others then raise exception 'invalid reorder ids' using errcode='22023'; end;
   select count(*) into v_count from phase398.collection_shows where collection_id=p_collection_id;
   if coalesce(array_length(v_ids,1),0)<>v_count or
     (select count(distinct x) from unnest(v_ids) x)<>v_count or
     exists(select 1 from unnest(v_ids) x where not exists(select 1 from phase398.collection_shows s where s.collection_id=p_collection_id and s.show_id=x)) then
    raise exception 'reorder must contain every saved show exactly once' using errcode='22023';
   end if;
   set constraints all deferred;
   update phase398.collection_shows s set position=u.ordinality-1
    from unnest(v_ids) with ordinality u(show_id,ordinality)
    where s.collection_id=p_collection_id and s.show_id=u.show_id;
  elsif p_action='collection.rename' then
   if length(btrim(coalesce(p_payload->>'name',''))) not between 1 and 80 then raise exception 'invalid name' using errcode='22023'; end if;
   update phase398.collections set name=btrim(p_payload->>'name') where id=p_collection_id;
  elsif p_action='collection.delete' then
   update phase398.collections set deleted_at=clock_timestamp() where id=p_collection_id;
  end if;
  update phase398.collections set revision=revision+1 where id=p_collection_id returning revision into v_collection.revision;
  v_response:=jsonb_build_object('status','acknowledged','revision',v_collection.revision);
 end if;
 insert into phase398.operations(owner_id,operation_id,collection_id,request_hash,response)
 values(v_owner,p_operation_id,p_collection_id,v_hash,v_response);
 return v_response;
end $$;
revoke all on function phase398.apply_operation(uuid,uuid,bigint,text,jsonb) from public,anon;
grant execute on function phase398.apply_operation(uuid,uuid,bigint,text,jsonb) to authenticated;

insert into phase398.podcasts values
 ('39810000-0000-4000-8000-000000000001','39820000-0000-4000-8000-000000000002','Published One','published'),
 ('39810000-0000-4000-8000-000000000002','39820000-0000-4000-8000-000000000002','Published Two','published'),
 ('39810000-0000-4000-8000-000000000003','39820000-0000-4000-8000-000000000002','Draft Show','draft');
insert into phase398.collections(id,owner_id,name) values
 ('39830000-0000-4000-8000-000000000001','39820000-0000-4000-8000-000000000001','Alice Saved Shows'),
 ('39830000-0000-4000-8000-000000000002','39820000-0000-4000-8000-000000000002','Bob Saved Shows');

set local role authenticated;
select set_config('request.jwt.claim.sub','39820000-0000-4000-8000-000000000001',true);
do $$
declare r jsonb; n integer; rev bigint;
begin
 r:=phase398.apply_operation('39830000-0000-4000-8000-000000000001','39840000-0000-4000-8000-000000000001',1,'item.add',
  '{"show_id":"39810000-0000-4000-8000-000000000001","position":0}');
 if r->>'status'<>'acknowledged' or r->>'revision'<>'2' then raise exception 'first add failed: %',r; end if;
 -- Exact retry returns the original acknowledgement without a duplicate membership.
 r:=phase398.apply_operation('39830000-0000-4000-8000-000000000001','39840000-0000-4000-8000-000000000001',1,'item.add',
  '{"show_id":"39810000-0000-4000-8000-000000000001","position":0}');
 if r->>'revision'<>'2' or (select count(*) from phase398.collection_shows where collection_id='39830000-0000-4000-8000-000000000001')<>1 then
  raise exception 'idempotent retry changed collection state'; end if;
 begin
  perform phase398.apply_operation('39830000-0000-4000-8000-000000000001','39840000-0000-4000-8000-000000000001',1,'item.add',
   '{"show_id":"39810000-0000-4000-8000-000000000002","position":1}');
  raise exception 'reused idempotency key with different payload was accepted';
 exception when invalid_parameter_value then null; end;
 r:=phase398.apply_operation('39830000-0000-4000-8000-000000000001','39840000-0000-4000-8000-000000000002',2,'item.add',
  '{"show_id":"39810000-0000-4000-8000-000000000002","position":1}');
 if r->>'revision'<>'3' then raise exception 'second add failed: %',r; end if;
 r:=phase398.apply_operation('39830000-0000-4000-8000-000000000001','39840000-0000-4000-8000-000000000003',3,'item.reorder',
  '{"show_ids":["39810000-0000-4000-8000-000000000002","39810000-0000-4000-8000-000000000001"]}');
 if r->>'revision'<>'4' then raise exception 'reorder failed: %',r; end if;
 if (select show_id from phase398.collection_shows where collection_id='39830000-0000-4000-8000-000000000001' and position=0)
  <>'39810000-0000-4000-8000-000000000002'::uuid then raise exception 'reorder did not persist requested order'; end if;
 r:=phase398.apply_operation('39830000-0000-4000-8000-000000000001','39840000-0000-4000-8000-000000000004',4,'item.remove',
  '{"show_id":"39810000-0000-4000-8000-000000000002"}');
 if r->>'revision'<>'5' then raise exception 'remove failed: %',r; end if;
 if (select count(*) from phase398.collection_shows where collection_id='39830000-0000-4000-8000-000000000001')<>1 then raise exception 'remove did not remove one membership'; end if;
 r:=phase398.apply_operation('39830000-0000-4000-8000-000000000001','39840000-0000-4000-8000-000000000005',5,'collection.rename','{"name":"Alice Favorites"}');
 if r->>'revision'<>'6' or (select name from phase398.collections where id='39830000-0000-4000-8000-000000000001')<>'Alice Favorites' then raise exception 'rename failed'; end if;
 r:=phase398.apply_operation('39830000-0000-4000-8000-000000000001','39840000-0000-4000-8000-000000000007',4,'item.add',
  '{"show_id":"39810000-0000-4000-8000-000000000001","position":1}');
 if r->>'status'<>'conflict' or r->>'revision'<>'6' then raise exception 'stale revision did not return current conflict state: %',r; end if;
 r:=phase398.apply_operation('39830000-0000-4000-8000-000000000001','39840000-0000-4000-8000-000000000006',6,'item.add',
  '{"show_id":"39810000-0000-4000-8000-000000000003","position":1}');
 raise exception 'draft show unexpectedly added';
exception when no_data_found then null;
end $$;
rollback;
