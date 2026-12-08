-- TEST FIXTURE ONLY — Phase 3.171 disposable PostgreSQL harness.
-- Never apply this file to production or a Supabase project.
create extension if not exists pgcrypto;
do $$ begin
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.podcast_episodes(id uuid primary key, is_published boolean not null default true);
create table public.cr_podcast_playlists_v5(
 id uuid primary key default gen_random_uuid(), user_id uuid not null,
 name text not null check(length(name) between 1 and 60),
 description text check(description is null or length(description)<=500),
 is_public boolean not null default false, revision integer not null default 1,
 deleted_at timestamptz, created_at timestamptz not null default now()
);
create table public.cr_podcast_playlist_items_v5(
 playlist_id uuid not null references public.cr_podcast_playlists_v5(id),
 episode_id uuid not null references public.podcast_episodes(id),
 position integer not null check(position>0),
 primary key(playlist_id,episode_id), unique(playlist_id,position) deferrable initially deferred
);
create table public.cr_podcast_playlist_operations_v1(
 owner_id uuid not null, operation_id uuid not null, request jsonb not null,
 response jsonb not null, created_at timestamptz not null default now(),
 primary key(owner_id,operation_id)
);
alter table public.cr_podcast_playlists_v5 enable row level security;
alter table public.cr_podcast_playlist_items_v5 enable row level security;
alter table public.cr_podcast_playlist_operations_v1 enable row level security;
alter table public.podcast_episodes enable row level security;
create policy playlist_owner on public.cr_podcast_playlists_v5 for all to authenticated
 using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy item_owner on public.cr_podcast_playlist_items_v5 for all to authenticated
 using(exists(select 1 from public.cr_podcast_playlists_v5 p where p.id=playlist_id and p.user_id=(select auth.uid())))
 with check(exists(select 1 from public.cr_podcast_playlists_v5 p where p.id=playlist_id and p.user_id=(select auth.uid())));
create policy ledger_owner on public.cr_podcast_playlist_operations_v1 for all to authenticated
 using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
create policy published_episodes on public.podcast_episodes for select to authenticated using(is_published);
grant usage on schema public,auth to authenticated;
grant execute on function auth.uid() to authenticated;
grant select on public.podcast_episodes to authenticated;
grant select,insert,update,delete on public.cr_podcast_playlists_v5,public.cr_podcast_playlist_items_v5,public.cr_podcast_playlist_operations_v1 to authenticated;
create or replace function public.apply_episode_playlist_operation(p_request jsonb)
returns jsonb language plpgsql security invoker set search_path=public,auth,pg_temp as $$
declare
 v_owner uuid:=auth.uid(); v_action text; v_op uuid; v_pid uuid; v_rev int;
 v_existing jsonb; v_response jsonb; v_name text; v_desc text; v_public boolean;
 v_episode uuid; v_ids uuid[]; v_count int; v_i int;
 v_playlist public.cr_podcast_playlists_v5%rowtype;
begin
 if v_owner is null then raise exception 'unauthenticated' using errcode='28000'; end if;
 if p_request is null or jsonb_typeof(p_request)<>'object' or p_request->>'protocol'<>'episode-playlist-sync/v1' then raise exception 'invalid_request' using errcode='22023'; end if;
 v_action:=p_request->>'action';
 if v_action not in ('playlist.create','playlist.update','episode.add','episode.remove','episode.reorder','playlist.delete') then raise exception 'invalid_action' using errcode='22023'; end if;
 if exists (
   select 1 from jsonb_object_keys(p_request) k(key)
   where k.key not in (
     case when v_action='playlist.create' then 'protocol' end,
     case when v_action='playlist.create' then 'operation_id' end,
     case when v_action='playlist.create' then 'action' end,
     case when v_action='playlist.create' then 'name' end,
     case when v_action='playlist.create' then 'description' end,
     case when v_action='playlist.create' then 'is_public' end,
     case when v_action<>'playlist.create' then 'protocol' end,
     case when v_action<>'playlist.create' then 'operation_id' end,
     case when v_action<>'playlist.create' then 'action' end,
     case when v_action<>'playlist.create' then 'playlist_id' end,
     case when v_action<>'playlist.create' then 'expected_revision' end,
     case when v_action='playlist.update' then 'name' end,
     case when v_action='playlist.update' then 'description' end,
     case when v_action='playlist.update' then 'is_public' end,
     case when v_action in ('episode.add','episode.remove') then 'episode_id' end,
     case when v_action='episode.reorder' then 'ordered_episode_ids' end
   )
 ) then raise exception 'unknown_or_forbidden_field' using errcode='22023'; end if;
 if v_action='playlist.create' and (not (p_request ? 'name') or not (p_request ? 'is_public') or not (p_request ? 'description')) then raise exception 'missing_required_field' using errcode='22023'; end if;
 if v_action='playlist.update' and (not (p_request ? 'name') or not (p_request ? 'is_public') or not (p_request ? 'description')) then raise exception 'missing_required_field' using errcode='22023'; end if;
 if v_action in ('episode.add','episode.remove') and not (p_request ? 'episode_id') then raise exception 'missing_required_field' using errcode='22023'; end if;
 if v_action='episode.reorder' and (not (p_request ? 'ordered_episode_ids') or jsonb_typeof(p_request->'ordered_episode_ids')<>'array') then raise exception 'missing_required_field' using errcode='22023'; end if;
 if v_action<>'playlist.create' and (not (p_request ? 'playlist_id') or not (p_request ? 'expected_revision')) then raise exception 'missing_required_field' using errcode='22023'; end if;
 if not (p_request ? 'operation_id') or length(p_request->>'operation_id')<>36 then raise exception 'invalid_operation_id' using errcode='22023'; end if;
 v_op:=(p_request->>'operation_id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text||':'||v_op::text,0));
 select response into v_existing from public.cr_podcast_playlist_operations_v1 where owner_id=v_owner and operation_id=v_op;
 if v_existing is not null then
   if (select request from public.cr_podcast_playlist_operations_v1 where owner_id=v_owner and operation_id=v_op)<>p_request then raise exception 'idempotency_key_reused' using errcode='22023'; end if;
   return v_existing;
 end if;
 if v_action='playlist.create' then
   v_name:=btrim(p_request->>'name'); v_desc:=p_request->>'description'; v_public:=(p_request->>'is_public')::boolean;
   if length(v_name) not between 1 and 60 or (v_desc is not null and length(v_desc)>500) then raise exception 'invalid_request' using errcode='22023'; end if;
   insert into public.cr_podcast_playlists_v5(user_id,name,description,is_public) values(v_owner,v_name,v_desc,v_public) returning * into v_playlist;
 else
   v_pid:=(p_request->>'playlist_id')::uuid; v_rev:=(p_request->>'expected_revision')::int;
   if v_rev<1 then raise exception 'invalid_request' using errcode='22023'; end if;
   select * into v_playlist from public.cr_podcast_playlists_v5 where id=v_pid and user_id=v_owner for update;
   if not found then raise exception 'forbidden_or_not_found' using errcode='42501'; end if;
   if v_playlist.deleted_at is not null then raise exception 'playlist_deleted' using errcode='22023'; end if;
   if v_playlist.revision<>v_rev then
     select coalesce(array_agg(episode_id order by position),'{}') into v_ids from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid;
     return jsonb_build_object('protocol','episode-playlist-sync/v1','operation_id',v_op,'status','conflict','revision',v_playlist.revision,'server_snapshot',jsonb_build_object('playlist_id',v_pid,'name',v_playlist.name,'description',v_playlist.description,'is_public',v_playlist.is_public,'ordered_episode_ids',to_jsonb(v_ids)));
   end if;
   case v_action
   when 'playlist.update' then
     v_name:=btrim(p_request->>'name'); v_desc:=p_request->>'description'; v_public:=(p_request->>'is_public')::boolean;
     if length(v_name) not between 1 and 60 or (v_desc is not null and length(v_desc)>500) then raise exception 'invalid_request' using errcode='22023'; end if;
     update public.cr_podcast_playlists_v5 set name=v_name,description=v_desc,is_public=v_public,revision=revision+1 where id=v_pid returning * into v_playlist;
   when 'episode.add' then
     v_episode:=(p_request->>'episode_id')::uuid;
     if not exists(select 1 from public.podcast_episodes where id=v_episode and is_published) then raise exception 'episode_unavailable' using errcode='22023'; end if;
     if not exists(select 1 from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid and episode_id=v_episode) then
       select coalesce(max(position),0)+1 into v_count from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid;
       if v_count>500 then raise exception 'playlist_full' using errcode='22023'; end if;
       insert into public.cr_podcast_playlist_items_v5 values(v_pid,v_episode,v_count);
       update public.cr_podcast_playlists_v5 set revision=revision+1 where id=v_pid returning * into v_playlist;
     end if;
   when 'episode.remove' then
     v_episode:=(p_request->>'episode_id')::uuid;
     delete from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid and episode_id=v_episode;
     if found then
       with ordered as (select episode_id,row_number() over(order by position)::int as pos from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid)
       update public.cr_podcast_playlist_items_v5 i set position=o.pos from ordered o where i.playlist_id=v_pid and i.episode_id=o.episode_id;
       update public.cr_podcast_playlists_v5 set revision=revision+1 where id=v_pid returning * into v_playlist;
     end if;
   when 'episode.reorder' then
     select array_agg(value::uuid) into v_ids from jsonb_array_elements_text(p_request->'ordered_episode_ids');
     if coalesce(array_length(v_ids,1),0)>500 or (select count(*) from unnest(v_ids))<>(select count(distinct x) from unnest(v_ids) x) then raise exception 'invalid_request' using errcode='22023'; end if;
     if (select coalesce(array_agg(episode_id order by episode_id),'{}') from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid)
        is distinct from (select coalesce(array_agg(x order by x),'{}') from unnest(v_ids) x) then raise exception 'invalid_reorder_set' using errcode='22023'; end if;
     set constraints all deferred;
     for v_i in 1..coalesce(array_length(v_ids,1),0) loop
       update public.cr_podcast_playlist_items_v5 set position=v_i where playlist_id=v_pid and episode_id=v_ids[v_i];
     end loop;
     if cardinality(v_ids)>0 then update public.cr_podcast_playlists_v5 set revision=revision+1 where id=v_pid returning * into v_playlist; end if;
   when 'playlist.delete' then
     update public.cr_podcast_playlists_v5 set deleted_at=now(),revision=revision+1 where id=v_pid returning * into v_playlist;
   else raise exception 'invalid_request' using errcode='22023';
   end case;
 end if;
 v_response:=jsonb_build_object('protocol','episode-playlist-sync/v1','operation_id',v_op,'status','acknowledged','revision',v_playlist.revision,'playlist_id',v_playlist.id);
 insert into public.cr_podcast_playlist_operations_v1(owner_id,operation_id,request,response) values(v_owner,v_op,p_request,v_response);
 return v_response;
end $$;
revoke all on function public.apply_episode_playlist_operation(jsonb) from public,anon;
grant execute on function public.apply_episode_playlist_operation(jsonb) to authenticated;
 then raise exception 'invalid_operation_id' using errcode='22023'; end if;
 v_op:=(p_request->>'operation_id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text||':'||v_op::text,0));
 select response into v_existing from public.cr_podcast_playlist_operations_v1 where owner_id=v_owner and operation_id=v_op;
 if v_existing is not null then
   if (select request from public.cr_podcast_playlist_operations_v1 where owner_id=v_owner and operation_id=v_op)<>p_request then raise exception 'idempotency_key_reused' using errcode='22023'; end if;
   return v_existing;
 end if;
 if v_action='playlist.create' then
   v_name:=btrim(p_request->>'name'); v_desc:=p_request->>'description'; v_public:=(p_request->>'is_public')::boolean;
   if length(v_name) not between 1 and 60 or (v_desc is not null and length(v_desc)>500) then raise exception 'invalid_request' using errcode='22023'; end if;
   insert into public.cr_podcast_playlists_v5(user_id,name,description,is_public) values(v_owner,v_name,v_desc,v_public) returning * into v_playlist;
 else
   v_pid:=(p_request->>'playlist_id')::uuid; v_rev:=(p_request->>'expected_revision')::int;
   if v_rev<1 then raise exception 'invalid_request' using errcode='22023'; end if;
   select * into v_playlist from public.cr_podcast_playlists_v5 where id=v_pid and user_id=v_owner for update;
   if not found then raise exception 'forbidden_or_not_found' using errcode='42501'; end if;
   if v_playlist.deleted_at is not null then raise exception 'playlist_deleted' using errcode='22023'; end if;
   if v_playlist.revision<>v_rev then
     select coalesce(array_agg(episode_id order by position),'{}') into v_ids from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid;
     return jsonb_build_object('protocol','episode-playlist-sync/v1','operation_id',v_op,'status','conflict','revision',v_playlist.revision,'server_snapshot',jsonb_build_object('playlist_id',v_pid,'name',v_playlist.name,'description',v_playlist.description,'is_public',v_playlist.is_public,'ordered_episode_ids',to_jsonb(v_ids)));
   end if;
   case v_action
   when 'playlist.update' then
     v_name:=btrim(p_request->>'name'); v_desc:=p_request->>'description'; v_public:=(p_request->>'is_public')::boolean;
     if length(v_name) not between 1 and 60 or (v_desc is not null and length(v_desc)>500) then raise exception 'invalid_request' using errcode='22023'; end if;
     update public.cr_podcast_playlists_v5 set name=v_name,description=v_desc,is_public=v_public,revision=revision+1 where id=v_pid returning * into v_playlist;
   when 'episode.add' then
     v_episode:=(p_request->>'episode_id')::uuid;
     if not exists(select 1 from public.podcast_episodes where id=v_episode and is_published) then raise exception 'episode_unavailable' using errcode='22023'; end if;
     if not exists(select 1 from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid and episode_id=v_episode) then
       select coalesce(max(position),0)+1 into v_count from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid;
       if v_count>500 then raise exception 'playlist_full' using errcode='22023'; end if;
       insert into public.cr_podcast_playlist_items_v5 values(v_pid,v_episode,v_count);
       update public.cr_podcast_playlists_v5 set revision=revision+1 where id=v_pid returning * into v_playlist;
     end if;
   when 'episode.remove' then
     v_episode:=(p_request->>'episode_id')::uuid;
     delete from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid and episode_id=v_episode;
     if found then
       with ordered as (select episode_id,row_number() over(order by position)::int as pos from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid)
       update public.cr_podcast_playlist_items_v5 i set position=o.pos from ordered o where i.playlist_id=v_pid and i.episode_id=o.episode_id;
       update public.cr_podcast_playlists_v5 set revision=revision+1 where id=v_pid returning * into v_playlist;
     end if;
   when 'episode.reorder' then
     select array_agg(value::uuid) into v_ids from jsonb_array_elements_text(p_request->'ordered_episode_ids');
     if coalesce(array_length(v_ids,1),0)>500 or (select count(*) from unnest(v_ids))<>(select count(distinct x) from unnest(v_ids) x) then raise exception 'invalid_request' using errcode='22023'; end if;
     if (select coalesce(array_agg(episode_id order by episode_id),'{}') from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid)
        is distinct from (select coalesce(array_agg(x order by x),'{}') from unnest(v_ids) x) then raise exception 'invalid_reorder_set' using errcode='22023'; end if;
     set constraints all deferred;
     for v_i in 1..coalesce(array_length(v_ids,1),0) loop
       update public.cr_podcast_playlist_items_v5 set position=v_i where playlist_id=v_pid and episode_id=v_ids[v_i];
     end loop;
     if cardinality(v_ids)>0 then update public.cr_podcast_playlists_v5 set revision=revision+1 where id=v_pid returning * into v_playlist; end if;
   when 'playlist.delete' then
     update public.cr_podcast_playlists_v5 set deleted_at=now(),revision=revision+1 where id=v_pid returning * into v_playlist;
   else raise exception 'invalid_request' using errcode='22023';
   end case;
 end if;
 v_response:=jsonb_build_object('protocol','episode-playlist-sync/v1','operation_id',v_op,'status','acknowledged','revision',v_playlist.revision,'playlist_id',v_playlist.id);
 insert into public.cr_podcast_playlist_operations_v1(owner_id,operation_id,request,response) values(v_owner,v_op,p_request,v_response);
 return v_response;
end $$;
revoke all on function public.apply_episode_playlist_operation(jsonb) from public,anon;
grant execute on function public.apply_episode_playlist_operation(jsonb) to authenticated;
 then raise exception 'invalid_operation_id' using errcode='22023'; end if;
 v_op:=(p_request->>'operation_id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text||':'||v_op::text,0));
 select response into v_existing from public.cr_podcast_playlist_operations_v1 where owner_id=v_owner and operation_id=v_op;
 if v_existing is not null then
   if (select request from public.cr_podcast_playlist_operations_v1 where owner_id=v_owner and operation_id=v_op)<>p_request then raise exception 'idempotency_key_reused' using errcode='22023'; end if;
   return v_existing;
 end if;
 if v_action='playlist.create' then
   v_name:=btrim(p_request->>'name'); v_desc:=p_request->>'description'; v_public:=(p_request->>'is_public')::boolean;
   if length(v_name) not between 1 and 60 or (v_desc is not null and length(v_desc)>500) then raise exception 'invalid_request' using errcode='22023'; end if;
   insert into public.cr_podcast_playlists_v5(user_id,name,description,is_public) values(v_owner,v_name,v_desc,v_public) returning * into v_playlist;
 else
   v_pid:=(p_request->>'playlist_id')::uuid; v_rev:=(p_request->>'expected_revision')::int;
   if v_rev<1 then raise exception 'invalid_request' using errcode='22023'; end if;
   select * into v_playlist from public.cr_podcast_playlists_v5 where id=v_pid and user_id=v_owner for update;
   if not found then raise exception 'forbidden_or_not_found' using errcode='42501'; end if;
   if v_playlist.deleted_at is not null then raise exception 'playlist_deleted' using errcode='22023'; end if;
   if v_playlist.revision<>v_rev then
     select coalesce(array_agg(episode_id order by position),'{}') into v_ids from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid;
     return jsonb_build_object('protocol','episode-playlist-sync/v1','operation_id',v_op,'status','conflict','revision',v_playlist.revision,'server_snapshot',jsonb_build_object('playlist_id',v_pid,'name',v_playlist.name,'description',v_playlist.description,'is_public',v_playlist.is_public,'ordered_episode_ids',to_jsonb(v_ids)));
   end if;
   case v_action
   when 'playlist.update' then
     v_name:=btrim(p_request->>'name'); v_desc:=p_request->>'description'; v_public:=(p_request->>'is_public')::boolean;
     if length(v_name) not between 1 and 60 or (v_desc is not null and length(v_desc)>500) then raise exception 'invalid_request' using errcode='22023'; end if;
     update public.cr_podcast_playlists_v5 set name=v_name,description=v_desc,is_public=v_public,revision=revision+1 where id=v_pid returning * into v_playlist;
   when 'episode.add' then
     v_episode:=(p_request->>'episode_id')::uuid;
     if not exists(select 1 from public.podcast_episodes where id=v_episode and is_published) then raise exception 'episode_unavailable' using errcode='22023'; end if;
     if not exists(select 1 from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid and episode_id=v_episode) then
       select coalesce(max(position),0)+1 into v_count from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid;
       if v_count>500 then raise exception 'playlist_full' using errcode='22023'; end if;
       insert into public.cr_podcast_playlist_items_v5 values(v_pid,v_episode,v_count);
       update public.cr_podcast_playlists_v5 set revision=revision+1 where id=v_pid returning * into v_playlist;
     end if;
   when 'episode.remove' then
     v_episode:=(p_request->>'episode_id')::uuid;
     delete from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid and episode_id=v_episode;
     if found then
       with ordered as (select episode_id,row_number() over(order by position)::int as pos from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid)
       update public.cr_podcast_playlist_items_v5 i set position=o.pos from ordered o where i.playlist_id=v_pid and i.episode_id=o.episode_id;
       update public.cr_podcast_playlists_v5 set revision=revision+1 where id=v_pid returning * into v_playlist;
     end if;
   when 'episode.reorder' then
     select array_agg(value::uuid) into v_ids from jsonb_array_elements_text(p_request->'ordered_episode_ids');
     if coalesce(array_length(v_ids,1),0)>500 or (select count(*) from unnest(v_ids))<>(select count(distinct x) from unnest(v_ids) x) then raise exception 'invalid_request' using errcode='22023'; end if;
     if (select coalesce(array_agg(episode_id order by episode_id),'{}') from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid)
        is distinct from (select coalesce(array_agg(x order by x),'{}') from unnest(v_ids) x) then raise exception 'invalid_reorder_set' using errcode='22023'; end if;
     set constraints all deferred;
     for v_i in 1..coalesce(array_length(v_ids,1),0) loop
       update public.cr_podcast_playlist_items_v5 set position=v_i where playlist_id=v_pid and episode_id=v_ids[v_i];
     end loop;
     if cardinality(v_ids)>0 then update public.cr_podcast_playlists_v5 set revision=revision+1 where id=v_pid returning * into v_playlist; end if;
   when 'playlist.delete' then
     update public.cr_podcast_playlists_v5 set deleted_at=now(),revision=revision+1 where id=v_pid returning * into v_playlist;
   else raise exception 'invalid_request' using errcode='22023';
   end case;
 end if;
 v_response:=jsonb_build_object('protocol','episode-playlist-sync/v1','operation_id',v_op,'status','acknowledged','revision',v_playlist.revision,'playlist_id',v_playlist.id);
 insert into public.cr_podcast_playlist_operations_v1(owner_id,operation_id,request,response) values(v_owner,v_op,p_request,v_response);
 return v_response;
end $$;
revoke all on function public.apply_episode_playlist_operation(jsonb) from public,anon;
grant execute on function public.apply_episode_playlist_operation(jsonb) to authenticated;
 then raise exception 'invalid_operation_id' using errcode='22023'; end if;
 v_op:=(p_request->>'operation_id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text||':'||v_op::text,0));
 select response into v_existing from public.cr_podcast_playlist_operations_v1 where owner_id=v_owner and operation_id=v_op;
 if v_existing is not null then
   if (select request from public.cr_podcast_playlist_operations_v1 where owner_id=v_owner and operation_id=v_op)<>p_request then raise exception 'idempotency_key_reused' using errcode='22023'; end if;
   return v_existing;
 end if;
 if v_action='playlist.create' then
   v_name:=btrim(p_request->>'name'); v_desc:=p_request->>'description'; v_public:=(p_request->>'is_public')::boolean;
   if length(v_name) not between 1 and 60 or (v_desc is not null and length(v_desc)>500) then raise exception 'invalid_request' using errcode='22023'; end if;
   insert into public.cr_podcast_playlists_v5(user_id,name,description,is_public) values(v_owner,v_name,v_desc,v_public) returning * into v_playlist;
 else
   v_pid:=(p_request->>'playlist_id')::uuid; v_rev:=(p_request->>'expected_revision')::int;
   if v_rev<1 then raise exception 'invalid_request' using errcode='22023'; end if;
   select * into v_playlist from public.cr_podcast_playlists_v5 where id=v_pid and user_id=v_owner for update;
   if not found then raise exception 'forbidden_or_not_found' using errcode='42501'; end if;
   if v_playlist.deleted_at is not null then raise exception 'playlist_deleted' using errcode='22023'; end if;
   if v_playlist.revision<>v_rev then
     select coalesce(array_agg(episode_id order by position),'{}') into v_ids from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid;
     return jsonb_build_object('protocol','episode-playlist-sync/v1','operation_id',v_op,'status','conflict','revision',v_playlist.revision,'server_snapshot',jsonb_build_object('playlist_id',v_pid,'name',v_playlist.name,'description',v_playlist.description,'is_public',v_playlist.is_public,'ordered_episode_ids',to_jsonb(v_ids)));
   end if;
   case v_action
   when 'playlist.update' then
     v_name:=btrim(p_request->>'name'); v_desc:=p_request->>'description'; v_public:=(p_request->>'is_public')::boolean;
     if length(v_name) not between 1 and 60 or (v_desc is not null and length(v_desc)>500) then raise exception 'invalid_request' using errcode='22023'; end if;
     update public.cr_podcast_playlists_v5 set name=v_name,description=v_desc,is_public=v_public,revision=revision+1 where id=v_pid returning * into v_playlist;
   when 'episode.add' then
     v_episode:=(p_request->>'episode_id')::uuid;
     if not exists(select 1 from public.podcast_episodes where id=v_episode and is_published) then raise exception 'episode_unavailable' using errcode='22023'; end if;
     if not exists(select 1 from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid and episode_id=v_episode) then
       select coalesce(max(position),0)+1 into v_count from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid;
       if v_count>500 then raise exception 'playlist_full' using errcode='22023'; end if;
       insert into public.cr_podcast_playlist_items_v5 values(v_pid,v_episode,v_count);
       update public.cr_podcast_playlists_v5 set revision=revision+1 where id=v_pid returning * into v_playlist;
     end if;
   when 'episode.remove' then
     v_episode:=(p_request->>'episode_id')::uuid;
     delete from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid and episode_id=v_episode;
     if found then
       with ordered as (select episode_id,row_number() over(order by position)::int as pos from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid)
       update public.cr_podcast_playlist_items_v5 i set position=o.pos from ordered o where i.playlist_id=v_pid and i.episode_id=o.episode_id;
       update public.cr_podcast_playlists_v5 set revision=revision+1 where id=v_pid returning * into v_playlist;
     end if;
   when 'episode.reorder' then
     select array_agg(value::uuid) into v_ids from jsonb_array_elements_text(p_request->'ordered_episode_ids');
     if coalesce(array_length(v_ids,1),0)>500 or (select count(*) from unnest(v_ids))<>(select count(distinct x) from unnest(v_ids) x) then raise exception 'invalid_request' using errcode='22023'; end if;
     if (select coalesce(array_agg(episode_id order by episode_id),'{}') from public.cr_podcast_playlist_items_v5 where playlist_id=v_pid)
        is distinct from (select coalesce(array_agg(x order by x),'{}') from unnest(v_ids) x) then raise exception 'invalid_reorder_set' using errcode='22023'; end if;
     set constraints all deferred;
     for v_i in 1..coalesce(array_length(v_ids,1),0) loop
       update public.cr_podcast_playlist_items_v5 set position=v_i where playlist_id=v_pid and episode_id=v_ids[v_i];
     end loop;
     if cardinality(v_ids)>0 then update public.cr_podcast_playlists_v5 set revision=revision+1 where id=v_pid returning * into v_playlist; end if;
   when 'playlist.delete' then
     update public.cr_podcast_playlists_v5 set deleted_at=now(),revision=revision+1 where id=v_pid returning * into v_playlist;
   else raise exception 'invalid_request' using errcode='22023';
   end case;
 end if;
 v_response:=jsonb_build_object('protocol','episode-playlist-sync/v1','operation_id',v_op,'status','acknowledged','revision',v_playlist.revision,'playlist_id',v_playlist.id);
 insert into public.cr_podcast_playlist_operations_v1(owner_id,operation_id,request,response) values(v_owner,v_op,p_request,v_response);
 return v_response;
end $$;
revoke all on function public.apply_episode_playlist_operation(jsonb) from public,anon;
grant execute on function public.apply_episode_playlist_operation(jsonb) to authenticated;
