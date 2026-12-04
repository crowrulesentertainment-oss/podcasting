-- Phase 2.27 — role-aware authorization helpers and RPC replacements.
-- DRAFT ONLY. Apply after Phase 2.26 in disposable PostgreSQL CI.
begin;

create or replace function private.cr_podcast_workspace_has_permission(
  p_podcast_id uuid,p_user_id uuid,p_permission text
)
returns boolean language plpgsql stable security definer set search_path=pg_catalog
as $function$
declare v_role text;
begin
  if p_podcast_id is null or p_user_id is null or p_permission is null then return false; end if;
  if p_user_id is distinct from auth.uid() then return false; end if;
  if p_user_id=auth.uid() and private.can_manage_podcast(p_podcast_id) then return true; end if;
  if not private.cr_is_podcast_team_member(p_podcast_id,p_user_id) then return false; end if;
  select r.workspace_role into v_role from private.cr_podcast_workspace_roles r
    where r.podcast_id=p_podcast_id and r.user_id=p_user_id;
  v_role:=coalesce(v_role,'editor');
  return case p_permission
    when 'read_workspace' then v_role in ('producer','editor','reviewer','viewer')
    when 'edit_draft' then v_role in ('producer','editor')
    when 'request_review' then v_role in ('producer','editor')
    when 'manage_tasks' then v_role='producer'
    when 'update_assigned_task' then v_role in ('producer','editor')
    when 'review_assigned' then v_role in ('producer','editor','reviewer')
    when 'comment_task' then v_role in ('producer','editor','reviewer')
    when 'comment_review' then v_role in ('producer','editor','reviewer')
    else false
  end;
end;
$function$;
alter function private.cr_podcast_workspace_has_permission(uuid,uuid,text) owner to postgres;
revoke all on function private.cr_podcast_workspace_has_permission(uuid,uuid,text) from public,anon,authenticated;

create or replace function public.cr_save_episode_draft(
  p_episode_id uuid,
  p_payload jsonb,
  p_base_episode_updated_at timestamptz,
  p_expected_version bigint default 0
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_user_id uuid := auth.uid();
  v_podcast_id uuid;
  v_episode_updated_at timestamptz;
  v_version bigint;
  v_saved_at timestamptz;
  v_allowed_keys text[] := array['title','description','show_notes','transcript','tags','chapters'];
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if p_episode_id is null or p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'A valid episode and draft object are required.' using errcode = '22023';
  end if;
  if octet_length(p_payload::text) > 131072 then
    raise exception 'Draft content exceeds the 128 KB limit.' using errcode = '22001';
  end if;
  if (p_payload - v_allowed_keys) <> '{}'::jsonb
     or not (p_payload ?& v_allowed_keys) then
    raise exception 'Draft contains unsupported or missing fields.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_payload->'title') <> 'string'
     or length(btrim(p_payload->>'title')) < 1
     or length(p_payload->>'title') > 160 then
    raise exception 'Episode title must contain 1–160 characters.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_payload->'description') <> 'string'
     or jsonb_typeof(p_payload->'show_notes') <> 'string'
     or jsonb_typeof(p_payload->'transcript') <> 'string'
     or char_length(p_payload->>'description') > 5000
     or char_length(p_payload->>'show_notes') > 20000
     or char_length(p_payload->>'transcript') > 100000
     or jsonb_typeof(p_payload->'tags') <> 'array'
     or jsonb_typeof(p_payload->'chapters') <> 'array' then
    raise exception 'Draft fields have invalid types or exceed their text limits.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_payload->'tags') > 50
     or exists (
       select 1 from jsonb_array_elements(p_payload->'tags') as tag(value)
       where jsonb_typeof(tag.value) <> 'string'
          or length(btrim(tag.value #>> '{}')) < 1
          or length(btrim(tag.value #>> '{}')) > 60
     ) then
    raise exception 'Tags must be up to 50 non-empty strings, each no longer than 60 characters.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_payload->'chapters') > 200
     or exists (
       select 1
       from jsonb_array_elements(p_payload->'chapters') as chapter(value)
       where not (
         (jsonb_typeof(chapter.value) = 'string'
           and length(btrim(chapter.value #>> '{}')) >= 1 and length(chapter.value #>> '{}') <= 200)
         or
         (jsonb_typeof(chapter.value) = 'object'
           and (chapter.value - array['title','name','startTime','start_time','start']) = '{}'::jsonb
           and (
             (jsonb_typeof(chapter.value->'title') = 'string'
               and length(btrim(chapter.value->>'title')) >= 1 and length(chapter.value->>'title') <= 200)
             or (jsonb_typeof(chapter.value->'name') = 'string'
               and length(btrim(chapter.value->>'name')) >= 1 and length(chapter.value->>'name') <= 200)
             or (jsonb_typeof(chapter.value->'startTime') = 'string'
               and length(btrim(chapter.value->>'startTime')) >= 1 and length(chapter.value->>'startTime') <= 100)
             or (jsonb_typeof(chapter.value->'start_time') = 'string'
               and length(btrim(chapter.value->>'start_time')) >= 1 and length(chapter.value->>'start_time') <= 100)
             or (jsonb_typeof(chapter.value->'start') = 'string'
               and length(btrim(chapter.value->>'start')) >= 1 and length(chapter.value->>'start') <= 100)
             or (jsonb_typeof(chapter.value->'startTime') = 'number'
               and (chapter.value->>'startTime')::numeric >= 0)
             or (jsonb_typeof(chapter.value->'start_time') = 'number'
               and (chapter.value->>'start_time')::numeric >= 0)
             or (jsonb_typeof(chapter.value->'start') = 'number'
               and (chapter.value->>'start')::numeric >= 0)
           )
           and (not (chapter.value ? 'title') or
             (jsonb_typeof(chapter.value->'title') = 'string'
               and length(btrim(chapter.value->>'title')) between 1 and 200))
           and (not (chapter.value ? 'name') or
             (jsonb_typeof(chapter.value->'name') = 'string'
               and length(btrim(chapter.value->>'name')) between 1 and 200))
           and (not (chapter.value ? 'startTime') or
             (jsonb_typeof(chapter.value->'startTime') = 'string'
               and length(btrim(chapter.value->>'startTime')) between 1 and 100)
             or (jsonb_typeof(chapter.value->'startTime') = 'number'
               and (chapter.value->>'startTime')::numeric >= 0))
           and (not (chapter.value ? 'start_time') or
             (jsonb_typeof(chapter.value->'start_time') = 'string'
               and length(btrim(chapter.value->>'start_time')) between 1 and 100)
             or (jsonb_typeof(chapter.value->'start_time') = 'number'
               and (chapter.value->>'start_time')::numeric >= 0))
           and (not (chapter.value ? 'start') or
             (jsonb_typeof(chapter.value->'start') = 'string'
               and length(btrim(chapter.value->>'start')) between 1 and 100)
             or (jsonb_typeof(chapter.value->'start') = 'number'
               and (chapter.value->>'start')::numeric >= 0))
         )
       )
     ) then
    raise exception 'Chapters must contain at most 200 supported, non-empty strings or objects.' using errcode = '22023';
  end if;
  if p_expected_version is null or p_expected_version < 0 then
    raise exception 'Expected draft version is invalid.' using errcode = '22023';
  end if;

  -- Serialize draft saves against edits to the underlying episode row. This
  -- prevents an episode UPDATE from slipping between the timestamp check and
  -- the draft write.
  select e.podcast_id, e.updated_at
    into v_podcast_id, v_episode_updated_at
  from public.podcast_episodes e
  where e.id = p_episode_id
  for update;

  if not found then
    raise exception 'Episode not found.' using errcode = 'P0002';
  end if;
  if not private.cr_podcast_workspace_has_permission(v_podcast_id,v_user_id,'edit_draft') then
    raise exception 'You do not have permission to edit this episode.' using errcode = '42501';
  end if;
  if p_base_episode_updated_at is distinct from v_episode_updated_at then
    raise exception 'Episode changed on the server. Reload it before saving this draft.' using errcode = '40001';
  end if;

  if p_expected_version = 0 then
    -- Version zero means the caller believes no draft exists. Never let a
    -- stale nonzero version silently create a replacement row.
    insert into private.cr_episode_drafts (
      episode_id, user_id, draft_payload, base_episode_updated_at, version
    ) values (
      p_episode_id, v_user_id, p_payload, v_episode_updated_at, 1
    )
    on conflict (episode_id, user_id) do nothing
    returning version, updated_at into v_version, v_saved_at;
  else
    -- Existing drafts advance only from the exact version and episode base
    -- timestamp the client loaded. UPDATE rechecks the predicate after any
    -- concurrent writer releases its row lock.
    update private.cr_episode_drafts d
       set draft_payload = p_payload,
           base_episode_updated_at = v_episode_updated_at,
           version = d.version + 1,
           updated_at = now()
     where d.episode_id = p_episode_id
       and d.user_id = v_user_id
       and d.version = p_expected_version
       and d.base_episode_updated_at = v_episode_updated_at
    returning version, updated_at into v_version, v_saved_at;
  end if;

  if v_version is null then
    raise exception 'Draft version conflict. Reload the saved draft before retrying.' using errcode = '40001';
  end if;

  insert into private.cr_episode_draft_versions (
    episode_id,user_id,version,draft_payload,base_episode_updated_at,event_type
  )
  select d.episode_id,d.user_id,d.version,d.draft_payload,d.base_episode_updated_at,'save'
  from private.cr_episode_drafts d
  where d.episode_id=p_episode_id and d.user_id=v_user_id
  on conflict (episode_id,user_id,version) do nothing;

  delete from private.cr_episode_draft_versions h
  where h.episode_id=p_episode_id and h.user_id=v_user_id
    and h.version not in (
      select recent.version from private.cr_episode_draft_versions recent
      where recent.episode_id=p_episode_id and recent.user_id=v_user_id
      order by recent.version desc limit 25
    );

  return jsonb_build_object(
    'episode_id', p_episode_id,
    'version', v_version,
    'base_episode_updated_at', v_episode_updated_at,
    'saved_at', v_saved_at
  );
end;
$function$;

create or replace function public.cr_rebase_episode_draft(
  p_episode_id uuid,
  p_expected_version bigint,
  p_expected_base_episode_updated_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_user_id uuid := auth.uid();
  v_podcast_id uuid;
  v_episode_updated_at timestamptz;
  v_version bigint;
  v_saved_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if p_episode_id is null or p_expected_version is null or p_expected_version < 1
     or p_expected_base_episode_updated_at is null then
    raise exception 'A valid episode, draft version, and prior base revision are required.' using errcode = '22023';
  end if;

  select e.podcast_id, e.updated_at into v_podcast_id, v_episode_updated_at
  from public.podcast_episodes e where e.id = p_episode_id for update;
  if not found then
    raise exception 'Episode not found.' using errcode = 'P0002';
  end if;
  if not private.cr_podcast_workspace_has_permission(v_podcast_id,v_user_id,'edit_draft') then
    raise exception 'You do not have permission to rebase this episode draft.' using errcode = '42501';
  end if;
  if p_expected_base_episode_updated_at is not distinct from v_episode_updated_at then
    raise exception 'The draft is already based on the current episode revision.' using errcode = '22023';
  end if;

  update private.cr_episode_drafts d
     set base_episode_updated_at = v_episode_updated_at,
         version = d.version + 1,
         updated_at = now()
   where d.episode_id = p_episode_id
     and d.user_id = v_user_id
     and d.version = p_expected_version
     and d.base_episode_updated_at = p_expected_base_episode_updated_at
  returning version, updated_at into v_version, v_saved_at;

  if v_version is null then
    raise exception 'Draft changed before rebase. Reload and compare again.' using errcode = '40001';
  end if;

  insert into private.cr_episode_draft_versions (
    episode_id,user_id,version,draft_payload,base_episode_updated_at,event_type
  )
  select d.episode_id,d.user_id,d.version,d.draft_payload,d.base_episode_updated_at,'rebase'
  from private.cr_episode_drafts d
  where d.episode_id=p_episode_id and d.user_id=v_user_id
  on conflict (episode_id,user_id,version) do nothing;

  delete from private.cr_episode_draft_versions h
  where h.episode_id=p_episode_id and h.user_id=v_user_id
    and h.version not in (
      select recent.version from private.cr_episode_draft_versions recent
      where recent.episode_id=p_episode_id and recent.user_id=v_user_id
      order by recent.version desc limit 25
    );

  return jsonb_build_object(
    'episode_id', p_episode_id,
    'version', v_version,
    'base_episode_updated_at', v_episode_updated_at,
    'saved_at', v_saved_at
  );
end;
$function$;

create or replace function public.cr_get_episode_draft(p_episode_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_user_id uuid := auth.uid();
  v_podcast_id uuid;
  v_episode_updated_at timestamptz;
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  select e.podcast_id, e.updated_at into v_podcast_id, v_episode_updated_at
  from public.podcast_episodes e where e.id = p_episode_id;
  if not found then
    raise exception 'Episode not found.' using errcode = 'P0002';
  end if;
  if not private.cr_podcast_workspace_has_permission(v_podcast_id,v_user_id,'edit_draft') then
    raise exception 'You do not have permission to view this episode draft.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'payload', d.draft_payload,
    'version', d.version,
    'base_episode_updated_at', d.base_episode_updated_at,
    'current_episode_updated_at', v_episode_updated_at,
    'is_stale', d.base_episode_updated_at is distinct from v_episode_updated_at,
    'saved_at', d.updated_at
  ) into v_result
  from private.cr_episode_drafts d
  where d.episode_id = p_episode_id and d.user_id = v_user_id;

  return v_result;
end;
$function$;

create or replace function public.cr_list_episode_draft_versions(p_episode_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_user_id uuid := auth.uid();
  v_podcast_id uuid;
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  select e.podcast_id into v_podcast_id
  from public.podcast_episodes e where e.id=p_episode_id;
  if not found then
    raise exception 'Episode not found.' using errcode = 'P0002';
  end if;
  if not private.cr_podcast_workspace_has_permission(v_podcast_id,v_user_id,'edit_draft') then
    raise exception 'You do not have permission to view draft history.' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'version',h.version,
    'payload',h.draft_payload,
    'base_episode_updated_at',h.base_episode_updated_at,
    'event_type',h.event_type,
    'created_at',h.created_at
  ) order by h.version desc),'[]'::jsonb)
  into v_result
  from (
    select * from private.cr_episode_draft_versions
    where episode_id=p_episode_id and user_id=v_user_id
    order by version desc limit 25
  ) h;
  return v_result;
end;
$function$;

create or replace function public.cr_restore_episode_draft_version(
  p_episode_id uuid,
  p_source_version bigint,
  p_expected_version bigint,
  p_base_episode_updated_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_user_id uuid := auth.uid();
  v_podcast_id uuid;
  v_episode_updated_at timestamptz;
  v_source_payload jsonb;
  v_current_version bigint;
  v_new_version bigint;
  v_saved_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if p_episode_id is null or p_source_version is null or p_source_version < 1
     or p_expected_version is null or p_expected_version < 1
     or p_base_episode_updated_at is null then
    raise exception 'A valid episode, source version, current version, and base revision are required.' using errcode = '22023';
  end if;

  select e.podcast_id,e.updated_at into v_podcast_id,v_episode_updated_at
  from public.podcast_episodes e where e.id=p_episode_id for update;
  if not found then
    raise exception 'Episode not found.' using errcode = 'P0002';
  end if;
  if not private.cr_podcast_workspace_has_permission(v_podcast_id,v_user_id,'edit_draft') then
    raise exception 'You do not have permission to restore this draft.' using errcode = '42501';
  end if;
  if p_base_episode_updated_at is distinct from v_episode_updated_at then
    raise exception 'Episode changed. Reload before restoring draft history.' using errcode = '40001';
  end if;

  select d.version into v_current_version
  from private.cr_episode_drafts d
  where d.episode_id=p_episode_id and d.user_id=v_user_id
  for update;
  if not found or v_current_version <> p_expected_version then
    raise exception 'Current draft changed. Reload version history before restoring.' using errcode = '40001';
  end if;

  select h.draft_payload into v_source_payload
  from private.cr_episode_draft_versions h
  where h.episode_id=p_episode_id and h.user_id=v_user_id
    and h.version=p_source_version;
  if not found then
    raise exception 'Requested draft history version is no longer available.' using errcode = 'P0002';
  end if;

  update private.cr_episode_drafts d
     set draft_payload=v_source_payload,
         base_episode_updated_at=v_episode_updated_at,
         version=d.version+1,
         updated_at=now()
   where d.episode_id=p_episode_id and d.user_id=v_user_id
     and d.version=p_expected_version
  returning d.version,d.updated_at into v_new_version,v_saved_at;

  if v_new_version is null then
    raise exception 'Draft changed during restore. Reload and compare again.' using errcode = '40001';
  end if;

  insert into private.cr_episode_draft_versions(
    episode_id,user_id,version,draft_payload,base_episode_updated_at,event_type
  ) values (
    p_episode_id,v_user_id,v_new_version,v_source_payload,v_episode_updated_at,'restore'
  );

  delete from private.cr_episode_draft_versions h
  where h.episode_id=p_episode_id and h.user_id=v_user_id
    and h.version not in (
      select recent.version from private.cr_episode_draft_versions recent
      where recent.episode_id=p_episode_id and recent.user_id=v_user_id
      order by recent.version desc limit 25
    );

  return jsonb_build_object(
    'episode_id',p_episode_id,
    'version',v_new_version,
    'restored_from_version',p_source_version,
    'base_episode_updated_at',v_episode_updated_at,
    'saved_at',v_saved_at
  );
end;
$function$;

create or replace function public.cr_delete_episode_draft(p_episode_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_user_id uuid := auth.uid();
  v_podcast_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  select e.podcast_id into v_podcast_id
  from public.podcast_episodes e where e.id = p_episode_id;
  if not found then
    raise exception 'Episode not found.' using errcode = 'P0002';
  end if;
  if not private.cr_podcast_workspace_has_permission(v_podcast_id,v_user_id,'edit_draft') then
    raise exception 'You do not have permission to delete this episode draft.' using errcode = '42501';
  end if;

  delete from private.cr_episode_drafts
  where episode_id = p_episode_id and user_id = v_user_id;
  return found;
end;
$function$;

create or replace function public.cr_list_episode_draft_reviewers(p_episode_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_user_id uuid := auth.uid();
  v_podcast_id uuid;
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode='42501';
  end if;
  select e.podcast_id into v_podcast_id
  from public.podcast_episodes e where e.id=p_episode_id;
  if not found then
    raise exception 'Episode not found.' using errcode='P0002';
  end if;
  if not private.cr_podcast_workspace_has_permission(v_podcast_id,v_user_id,'request_review') then
    raise exception 'You do not have permission to request an editorial review.' using errcode='42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id',team.user_id,'display_name',team.display_name,'role',team.role
  ) order by team.display_name,team.user_id),'[]'::jsonb)
  into v_result
  from (
    select distinct candidates.user_id,
      coalesce(nullif(c.name,''),'Team member') as display_name,
      candidates.role
    from (
      select pc.user_id,pc.member_id,pc.role
      from public.podcast_creators pc where pc.podcast_id=v_podcast_id
      union all
      select m.user_id,c.member_id,'owner'::text
      from public.podcasts p
      join public.creators c on c.id=p.creator_id
      join public.members m on m.id=c.member_id
      where p.id=v_podcast_id
    ) candidates
    left join public.creators c on c.member_id=candidates.member_id
      and coalesce(c.is_active,true)=true
    where candidates.user_id is not null and candidates.user_id<>v_user_id
  ) team;
  return v_result;
end;
$function$;

create or replace function public.cr_request_episode_draft_review(
  p_episode_id uuid,
  p_reviewer_user_id uuid,
  p_expected_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_user_id uuid := auth.uid();
  v_podcast_id uuid;
  v_episode_updated_at timestamptz;
  v_draft private.cr_episode_drafts%rowtype;
  v_review private.cr_episode_draft_reviews%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode='42501';
  end if;
  if p_episode_id is null or p_reviewer_user_id is null or p_expected_version is null then
    raise exception 'Episode, reviewer, and expected version are required.' using errcode='22023';
  end if;
  if p_reviewer_user_id=v_user_id then
    raise exception 'Choose another member of the podcast team.' using errcode='22023';
  end if;

  select e.podcast_id,e.updated_at into v_podcast_id,v_episode_updated_at
  from public.podcast_episodes e where e.id=p_episode_id for update;
  if not found then
    raise exception 'Episode not found.' using errcode='P0002';
  end if;
  if not private.cr_podcast_workspace_has_permission(v_podcast_id,v_user_id,'request_review') then
    raise exception 'You do not have permission to request an editorial review.' using errcode='42501';
  end if;
  if not private.cr_is_podcast_team_member(v_podcast_id,p_reviewer_user_id) then
    raise exception 'Reviewer must be an active member of this podcast team.' using errcode='42501';
  end if;

  select * into v_draft
  from private.cr_episode_drafts d
  where d.episode_id=p_episode_id and d.user_id=v_user_id
  for update;
  if not found then
    raise exception 'Save a private draft before requesting review.' using errcode='P0002';
  end if;
  if v_draft.version<>p_expected_version
     or v_draft.base_episode_updated_at is distinct from v_episode_updated_at then
    raise exception 'Draft or episode changed. Refresh before requesting review.' using errcode='40001';
  end if;

  select * into v_review from private.cr_episode_draft_reviews r
  where r.episode_id=p_episode_id and r.draft_owner_id=v_user_id
    and r.draft_version=v_draft.version and r.reviewer_user_id=p_reviewer_user_id
    and r.status in ('pending','changes_requested')
  order by r.created_at desc limit 1;
  if found then
    return jsonb_build_object('review_id',v_review.id,'status',v_review.status,
      'draft_version',v_review.draft_version,'created_at',v_review.created_at);
  end if;

  insert into private.cr_episode_draft_reviews(
    episode_id,draft_owner_id,draft_version,draft_payload,reviewer_user_id,requested_by
  ) values (
    p_episode_id,v_user_id,v_draft.version,v_draft.draft_payload,p_reviewer_user_id,v_user_id
  )
  on conflict (episode_id,draft_owner_id,draft_version,reviewer_user_id)
    where status in ('pending','changes_requested')
  do nothing
  returning * into v_review;

  if not found then
    select * into v_review from private.cr_episode_draft_reviews r
    where r.episode_id=p_episode_id and r.draft_owner_id=v_user_id
      and r.draft_version=v_draft.version and r.reviewer_user_id=p_reviewer_user_id
      and r.status in ('pending','changes_requested')
    order by r.created_at desc limit 1;
  end if;

  return jsonb_build_object('review_id',v_review.id,'status',v_review.status,
    'draft_version',v_review.draft_version,'created_at',v_review.created_at);
end;
$function$;

create or replace function public.cr_list_episode_draft_reviews(p_episode_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_user_id uuid := auth.uid();
  v_podcast_id uuid;
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode='42501';
  end if;
  select e.podcast_id into v_podcast_id
  from public.podcast_episodes e where e.id=p_episode_id;
  if not found then
    raise exception 'Episode not found.' using errcode='P0002';
  end if;
  if not private.cr_podcast_workspace_has_permission(v_podcast_id,v_user_id,'read_workspace')
     or not exists (select 1 from private.cr_episode_drafts d
       where d.episode_id=p_episode_id and d.user_id=v_user_id) then
    raise exception 'You do not have permission to view these draft reviews.' using errcode='42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'review_id',r.id,'reviewer_user_id',r.reviewer_user_id,'draft_version',r.draft_version,
    'status',r.status,'decision_note',r.decision_note,'created_at',r.created_at,
    'updated_at',r.updated_at,'decided_at',r.decided_at,
    'comments',coalesce((
      select jsonb_agg(jsonb_build_object('author_user_id',c.author_user_id,
        'body',c.body,'created_at',c.created_at) order by c.created_at,c.id)
      from private.cr_episode_draft_review_comments c where c.review_id=r.id
    ),'[]'::jsonb)
  ) order by r.created_at desc),'[]'::jsonb)
  into v_result
  from (
    select * from private.cr_episode_draft_reviews
    where episode_id=p_episode_id and draft_owner_id=v_user_id
    order by created_at desc limit 100
  ) r;
  return v_result;
end;
$function$;

create or replace function public.cr_cancel_episode_draft_review(p_review_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_user_id uuid := auth.uid();
  v_review private.cr_episode_draft_reviews%rowtype;
  v_podcast_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode='42501';
  end if;
  select * into v_review from private.cr_episode_draft_reviews r
  where r.id=p_review_id for update;
  if not found then raise exception 'Review request not found.' using errcode='P0002'; end if;
  select e.podcast_id into v_podcast_id from public.podcast_episodes e
  where e.id=v_review.episode_id;
  if v_user_id<>v_review.draft_owner_id
     or not private.cr_podcast_workspace_has_permission(v_podcast_id,v_user_id,'request_review') then
    raise exception 'Only the draft owner may cancel this review.' using errcode='42501';
  end if;
  if v_review.status not in ('pending','changes_requested') then
    raise exception 'This review is no longer open.' using errcode='22023';
  end if;
  update private.cr_episode_draft_reviews set status='cancelled',updated_at=now()
  where id=p_review_id;
  return jsonb_build_object('review_id',p_review_id,'status','cancelled');
end;
$function$;

create or replace function public.cr_decide_episode_draft_review(
  p_review_id uuid,
  p_decision text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_user_id uuid := auth.uid();
  v_review private.cr_episode_draft_reviews%rowtype;
  v_podcast_id uuid;
  v_draft_version bigint;
  v_base_episode_updated_at timestamptz;
  v_episode_updated_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode='42501';
  end if;
  if p_decision is null or p_decision not in ('approved','changes_requested')
     or (p_note is not null and char_length(p_note)>2000) then
    raise exception 'Choose approved or changes requested and keep the note under 2000 characters.' using errcode='22023';
  end if;
  select * into v_review from private.cr_episode_draft_reviews r
  where r.id=p_review_id for update;
  if not found then raise exception 'Review request not found.' using errcode='P0002'; end if;
  select e.podcast_id,e.updated_at into v_podcast_id,v_episode_updated_at
  from public.podcast_episodes e where e.id=v_review.episode_id;
  if v_user_id<>v_review.reviewer_user_id
     or not private.cr_podcast_workspace_has_permission(v_podcast_id,v_user_id,'review_assigned') then
    raise exception 'Only the assigned, current team reviewer may decide this review.' using errcode='42501';
  end if;
  if v_review.status not in ('pending','changes_requested') then
    raise exception 'This review is no longer open.' using errcode='22023';
  end if;
  select d.version,d.base_episode_updated_at into v_draft_version,v_base_episode_updated_at
  from private.cr_episode_drafts d
  where d.episode_id=v_review.episode_id and d.user_id=v_review.draft_owner_id;
  if not found or v_draft_version<>v_review.draft_version
     or v_base_episode_updated_at is distinct from v_episode_updated_at then
    update private.cr_episode_draft_reviews
      set status='superseded',updated_at=now()
      where id=p_review_id;
    return jsonb_build_object('review_id',p_review_id,'status','superseded');
  end if;
  update private.cr_episode_draft_reviews
     set status=p_decision,decision_note=nullif(btrim(p_note),''),
         updated_at=now(),decided_at=now()
   where id=p_review_id;
  return jsonb_build_object('review_id',p_review_id,'status',p_decision);
end;
$function$;

create or replace function public.cr_create_episode_production_task(
  p_episode_id uuid,p_assigned_to uuid,p_title text,p_description text default '',
  p_task_type text default 'editorial',p_priority text default 'normal',
  p_due_at timestamptz default null,p_source_review_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare v_user_id uuid:=auth.uid(); v_podcast_id uuid; v_episode_updated_at timestamptz;
  v_current_draft_version bigint; v_base_episode_updated_at timestamptz;
  v_review private.cr_episode_draft_reviews%rowtype; v_task private.cr_episode_production_tasks%rowtype;
begin
  if v_user_id is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  if p_episode_id is null or p_assigned_to is null
     or p_title is null or char_length(btrim(p_title)) not between 1 and 120
     or coalesce(char_length(p_description),0)>3000
     or p_task_type is null or p_task_type not in ('editorial','recording','editing','artwork','show_notes','transcript','fact_check','publishing_prep','other')
     or p_priority is null or p_priority not in ('low','normal','high','urgent') then
    raise exception 'Check the task title, description, type, and priority.' using errcode='22023';
  end if;
  select e.podcast_id,e.updated_at into v_podcast_id,v_episode_updated_at from public.podcast_episodes e where e.id=p_episode_id for update;
  if not found then raise exception 'Episode not found.' using errcode='P0002'; end if;
  if not private.cr_podcast_workspace_has_permission(v_podcast_id,v_user_id,'manage_tasks') then
    raise exception 'Only podcast owners and managers may assign production tasks.' using errcode='42501';
  end if;
  if not private.cr_is_podcast_team_member(v_podcast_id,p_assigned_to) then
    raise exception 'Assignee must be a current member of this podcast team.' using errcode='42501';
  end if;
  if (select count(*) from private.cr_episode_production_tasks
      where episode_id=p_episode_id and status not in ('completed','cancelled'))>=100 then
    raise exception 'This episode has reached its 100 open-task limit.' using errcode='22023';
  end if;
  if p_source_review_id is not null then
    select * into v_review from private.cr_episode_draft_reviews r
      where r.id=p_source_review_id for update;
    if not found or v_review.episode_id<>p_episode_id
       or v_review.reviewer_user_id<>p_assigned_to
       or v_review.status not in ('pending','changes_requested') then
      raise exception 'Choose an open review assigned to the selected team member.' using errcode='22023';
    end if;
    select d.version,d.base_episode_updated_at into v_current_draft_version,v_base_episode_updated_at
      from private.cr_episode_drafts d
      where d.episode_id=p_episode_id and d.user_id=v_review.draft_owner_id;
    if not found or v_current_draft_version<>v_review.draft_version
       or v_base_episode_updated_at is distinct from v_episode_updated_at then
      raise exception 'The linked review is stale. Request a new review before assigning revision work.' using errcode='40001';
    end if;
  end if;
  insert into private.cr_episode_production_tasks(
    episode_id,created_by,assigned_to,source_review_id,draft_version,
    title,description,task_type,priority,due_at
  ) values (
    p_episode_id,v_user_id,p_assigned_to,p_source_review_id,
    case when p_source_review_id is null then null else v_review.draft_version end,
    btrim(p_title),coalesce(p_description,''),p_task_type,p_priority,p_due_at
  ) returning * into v_task;
  return jsonb_build_object('task_id',v_task.id,'status',v_task.status,
    'version',v_task.version,'assigned_to',v_task.assigned_to);
end;
$function$;

create or replace function public.cr_reassign_episode_production_task(
  p_task_id uuid,p_expected_version bigint,p_assigned_to uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare v_user_id uuid:=auth.uid(); v_task private.cr_episode_production_tasks%rowtype;
  v_podcast_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  select * into v_task from private.cr_episode_production_tasks t where t.id=p_task_id for update;
  if not found then raise exception 'Production task not found.' using errcode='P0002'; end if;
  select e.podcast_id into v_podcast_id from public.podcast_episodes e where e.id=v_task.episode_id;
  if not private.cr_podcast_workspace_has_permission(v_podcast_id,v_user_id,'manage_tasks') then
    raise exception 'Only podcast owners and managers may reassign production tasks.' using errcode='42501';
  end if;
  if p_expected_version is null or v_task.version<>p_expected_version then
    raise exception 'Task changed. Refresh before reassigning.' using errcode='40001';
  end if;
  if not private.cr_is_podcast_team_member(v_podcast_id,p_assigned_to) then
    raise exception 'Assignee must be a current member of this podcast team.' using errcode='42501';
  end if;
  if v_task.status in ('completed','cancelled') then
    raise exception 'Closed tasks cannot be reassigned.' using errcode='22023';
  end if;
  update private.cr_episode_production_tasks set assigned_to=p_assigned_to,
    version=version+1,updated_at=now() where id=p_task_id returning * into v_task;
  return jsonb_build_object('task_id',v_task.id,'assigned_to',v_task.assigned_to,'version',v_task.version);
end;
$function$;

create or replace function public.cr_update_episode_production_task_status(
  p_task_id uuid,p_expected_version bigint,p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare v_user_id uuid:=auth.uid(); v_task private.cr_episode_production_tasks%rowtype;
  v_podcast_id uuid; v_is_manager boolean;
begin
  if v_user_id is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  if p_status not in ('open','in_progress','blocked','completed','cancelled') then
    raise exception 'Choose a valid production task status.' using errcode='22023';
  end if;
  select * into v_task from private.cr_episode_production_tasks t where t.id=p_task_id for update;
  if not found then raise exception 'Production task not found.' using errcode='P0002'; end if;
  select e.podcast_id into v_podcast_id from public.podcast_episodes e where e.id=v_task.episode_id;
  v_is_manager:=private.can_manage_podcast(v_podcast_id);
  if not v_is_manager and (v_user_id<>v_task.assigned_to
      or not private.cr_podcast_workspace_has_permission(v_podcast_id,v_user_id,'update_assigned_task')) then
    raise exception 'Only the assigned current team member or a manager may update this task.' using errcode='42501';
  end if;
  if p_expected_version is null or v_task.version<>p_expected_version then
    raise exception 'Task changed. Refresh before updating.' using errcode='40001';
  end if;
  if p_status='cancelled' and not private.cr_podcast_workspace_has_permission(v_podcast_id,v_user_id,'manage_tasks') then
    raise exception 'Only a podcast manager may cancel an assigned task.' using errcode='42501';
  end if;
  if v_task.status in ('completed','cancelled') then
    raise exception 'Closed tasks cannot be changed.' using errcode='22023';
  end if;
  update private.cr_episode_production_tasks set status=p_status,
    version=version+1,updated_at=now() where id=p_task_id returning * into v_task;
  return jsonb_build_object('task_id',v_task.id,'status',v_task.status,'version',v_task.version);
end;
$function$;

create or replace function public.cr_add_episode_production_task_comment(p_task_id uuid,p_body text)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $function$
declare v_user_id uuid:=auth.uid(); v_podcast_id uuid; v_comment private.cr_episode_production_task_comments%rowtype;
begin
  if v_user_id is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 2000 then
    raise exception 'Comment must contain 1–2000 characters.' using errcode='22023';
  end if;
  select e.podcast_id into v_podcast_id
  from private.cr_episode_production_tasks t join public.podcast_episodes e on e.id=t.episode_id
  where t.id=p_task_id;
  if not found then raise exception 'Production task not found.' using errcode='P0002'; end if;
  if not private.cr_podcast_workspace_has_permission(v_podcast_id,v_user_id,'comment_task') then
    raise exception 'Only current podcast team members may comment on this task.' using errcode='42501';
  end if;
  if (select count(*) from private.cr_episode_production_task_comments where task_id=p_task_id)>=200 then
    raise exception 'This task has reached its discussion limit.' using errcode='22023';
  end if;
  insert into private.cr_episode_production_task_comments(task_id,author_user_id,body)
  values(p_task_id,v_user_id,btrim(p_body)) returning * into v_comment;
  return jsonb_build_object('comment_id',v_comment.id,'created_at',v_comment.created_at);
end;
$function$;

create or replace function public.cr_add_episode_production_task_comment_with_mentions(
  p_task_id uuid,p_body text,p_mentioned_user_ids uuid[] default '{}'::uuid[]
)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $function$
declare
  v_user_id uuid:=auth.uid();
  v_podcast_id uuid;
  v_comment private.cr_episode_production_task_comments%rowtype;
  v_target uuid;
  v_enabled boolean;
begin
  if v_user_id is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 2000 then
    raise exception 'Comment must contain 1–2000 characters.' using errcode='22023';
  end if;
  if coalesce(cardinality(p_mentioned_user_ids),0)>20 then
    raise exception 'A comment may mention at most 20 team members.' using errcode='22023';
  end if;
  select e.podcast_id into v_podcast_id
  from private.cr_episode_production_tasks t
  join public.podcast_episodes e on e.id=t.episode_id
  where t.id=p_task_id;
  if not found then raise exception 'Production task not found.' using errcode='P0002'; end if;
  if not private.cr_podcast_workspace_has_permission(v_podcast_id,v_user_id,'comment_task') then
    raise exception 'Only current podcast team members may comment on this task.' using errcode='42501';
  end if;
  if (select count(*) from private.cr_episode_production_task_comments where task_id=p_task_id)>=200 then
    raise exception 'This task has reached its discussion limit.' using errcode='22023';
  end if;
  if exists (
    select 1 from unnest(coalesce(p_mentioned_user_ids,'{}'::uuid[])) target(user_id)
    where target.user_id is null
       or (target.user_id<>v_user_id and not private.cr_is_podcast_team_member(v_podcast_id,target.user_id))
  ) then
    raise exception 'Every mentioned member must belong to this podcast team.' using errcode='42501';
  end if;
  insert into private.cr_episode_production_task_comments(task_id,author_user_id,body)
  values(p_task_id,v_user_id,btrim(p_body)) returning * into v_comment;
  for v_target in
    select distinct target.user_id
    from unnest(coalesce(p_mentioned_user_ids,'{}'::uuid[])) target(user_id)
    where target.user_id is not null and target.user_id<>v_user_id
  loop
    insert into private.cr_episode_production_task_comment_mentions(comment_id,mentioned_user_id)
    values(v_comment.id,v_target) on conflict do nothing;
    select coalesce(p.comment_mentioned,true) into v_enabled
    from (select 1) seed
    left join private.cr_episode_production_notification_preferences p on p.user_id=v_target;
    if coalesce(v_enabled,true) then
      insert into private.cr_episode_production_notifications(
        recipient_user_id,task_id,event_type,message
      ) values(v_target,p_task_id,'comment_mentioned',
        left('You were mentioned in a team discussion: '||
          (select title from private.cr_episode_production_tasks where id=p_task_id),240));
    end if;
  end loop;
  return jsonb_build_object('comment_id',v_comment.id,'created_at',v_comment.created_at,
    'mentioned_user_ids',coalesce((select jsonb_agg(m.mentioned_user_id)
      from private.cr_episode_production_task_comment_mentions m where m.comment_id=v_comment.id),'[]'::jsonb));
end;
$function$;

create or replace function public.cr_add_episode_draft_review_comment(
  p_review_id uuid,
  p_body text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_user_id uuid := auth.uid();
  v_review private.cr_episode_draft_reviews%rowtype;
  v_podcast_id uuid;
  v_comment private.cr_episode_draft_review_comments%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode='42501';
  end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 2000 then
    raise exception 'Review comments must contain 1–2000 characters.' using errcode='22023';
  end if;
  select * into v_review from private.cr_episode_draft_reviews r
  where r.id=p_review_id for update;
  if not found then raise exception 'Review request not found.' using errcode='P0002'; end if;
  select e.podcast_id into v_podcast_id from public.podcast_episodes e
  where e.id=v_review.episode_id;
  if not private.cr_podcast_workspace_has_permission(v_podcast_id,v_user_id,'comment_review')
     or (v_user_id<>v_review.draft_owner_id and v_user_id<>v_review.reviewer_user_id)
     or (v_user_id=v_review.draft_owner_id and not private.can_manage_podcast(v_podcast_id)) then
    raise exception 'You are not a participant in this editorial review.' using errcode='42501';
  end if;
  if v_review.status not in ('pending','changes_requested','approved') then
    raise exception 'This review is closed to additional comments.' using errcode='22023';
  end if;
  if (select count(*) from private.cr_episode_draft_review_comments c
      where c.review_id=p_review_id) >= 100 then
    raise exception 'This review has reached its 100-comment limit.' using errcode='22023';
  end if;
  insert into private.cr_episode_draft_review_comments(review_id,author_user_id,body)
  values(p_review_id,v_user_id,btrim(p_body)) returning * into v_comment;
  return jsonb_build_object('comment_id',v_comment.id,'created_at',v_comment.created_at);
end;
$function$;

create or replace function public.cr_list_episode_production_task_comments_with_mentions(p_task_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $function$
declare v_user_id uuid:=auth.uid(); v_podcast_id uuid; v_result jsonb;
begin
  if v_user_id is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  select e.podcast_id into v_podcast_id
  from private.cr_episode_production_tasks t
  join public.podcast_episodes e on e.id=t.episode_id
  where t.id=p_task_id;
  if not found then raise exception 'Production task not found.' using errcode='P0002'; end if;
  if not private.cr_podcast_workspace_has_permission(v_podcast_id,v_user_id,'read_workspace') then
    raise exception 'Only current podcast team members may view task discussions.' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'comment_id',c.id,'author_user_id',c.author_user_id,'body',c.body,
    'created_at',c.created_at,
    'mentioned_user_ids',coalesce((select jsonb_agg(m.mentioned_user_id order by m.mentioned_user_id)
      from private.cr_episode_production_task_comment_mentions m where m.comment_id=c.id),'[]'::jsonb)
  ) order by c.created_at asc,c.id asc),'[]'::jsonb)
  into v_result from (
    select * from private.cr_episode_production_task_comments
    where task_id=p_task_id order by created_at desc,id desc limit 50
  ) c;
  return v_result;
end;
$function$;
commit;
