-- DRAFT ONLY — NOT APPLIED TO THE CONNECTED SUPABASE PROJECT.
-- Phase 2.4: per-user server-side episode draft persistence.
-- This migration is intentionally kept outside supabase/migrations/.
--
-- Design:
--   * Store draft content separately from podcast_episodes so ordinary saves do
--     not fire episode lifecycle, badge, profile-stat, or release-notification triggers.
--   * Keep the table in the unexposed private schema; clients use narrow RPCs.
--   * Enforce creator/manager access with the existing private.can_manage_podcast().
--   * Accept only editorial draft fields; never accept publication, scheduling,
--     media, monetization, access-level, status, or podcast reassignment fields.
--   * Use both episode.updated_at and a per-user draft version for concurrency.

begin;

create table if not exists private.cr_episode_drafts (
  episode_id uuid not null references public.podcast_episodes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  draft_payload jsonb not null,
  base_episode_updated_at timestamptz not null,
  version bigint not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (episode_id, user_id),
  constraint cr_episode_drafts_payload_object check (jsonb_typeof(draft_payload) = 'object')
);

create table if not exists private.cr_episode_draft_versions (
  id bigint generated always as identity primary key,
  episode_id uuid not null,
  user_id uuid not null,
  version bigint not null check (version > 0),
  draft_payload jsonb not null check (jsonb_typeof(draft_payload) = 'object'),
  base_episode_updated_at timestamptz not null,
  event_type text not null check (event_type in ('save','rebase','restore')),
  created_at timestamptz not null default now(),
  constraint cr_episode_draft_versions_draft_fk
    foreign key (episode_id,user_id)
    references private.cr_episode_drafts(episode_id,user_id) on delete cascade,
  constraint cr_episode_draft_versions_version_unique
    unique (episode_id,user_id,version)
);

create index if not exists cr_episode_draft_versions_recent_idx
  on private.cr_episode_draft_versions(episode_id,user_id,version desc);

-- Existing drafts receive one baseline restore point. Older pre-history
-- revisions cannot be reconstructed, but the current saved copy is retained.
insert into private.cr_episode_draft_versions (
  episode_id,user_id,version,draft_payload,base_episode_updated_at,event_type,created_at
)
select d.episode_id,d.user_id,d.version,d.draft_payload,d.base_episode_updated_at,'save',d.updated_at
from private.cr_episode_drafts d
on conflict (episode_id,user_id,version) do nothing;

alter table private.cr_episode_draft_versions enable row level security;
revoke all on table private.cr_episode_draft_versions from public, anon, authenticated;

alter table private.cr_episode_drafts enable row level security;

-- No client policies are intentional: all access is through the narrow RPCs.
revoke all on table private.cr_episode_drafts from public, anon, authenticated;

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
  if not private.can_manage_podcast(v_podcast_id) then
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
  if not private.can_manage_podcast(v_podcast_id) then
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
  if not private.can_manage_podcast(v_podcast_id) then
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
  if not private.can_manage_podcast(v_podcast_id) then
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
  if not private.can_manage_podcast(v_podcast_id) then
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
  if not private.can_manage_podcast(v_podcast_id) then
    raise exception 'You do not have permission to delete this episode draft.' using errcode = '42501';
  end if;

  delete from private.cr_episode_drafts
  where episode_id = p_episode_id and user_id = v_user_id;
  return found;
end;
$function$;

-- Keep SECURITY DEFINER execution under the trusted Supabase database owner.
alter table private.cr_episode_drafts owner to postgres;
alter table private.cr_episode_draft_versions owner to postgres;
alter function public.cr_save_episode_draft(uuid,jsonb,timestamptz,bigint) owner to postgres;
alter function public.cr_get_episode_draft(uuid) owner to postgres;
alter function public.cr_rebase_episode_draft(uuid,bigint,timestamptz) owner to postgres;
alter function public.cr_delete_episode_draft(uuid) owner to postgres;
alter function public.cr_list_episode_draft_versions(uuid) owner to postgres;
alter function public.cr_restore_episode_draft_version(uuid,bigint,bigint,timestamptz) owner to postgres;

revoke all on function public.cr_save_episode_draft(uuid,jsonb,timestamptz,bigint) from public, anon, authenticated;
revoke all on function public.cr_get_episode_draft(uuid) from public, anon, authenticated;
revoke all on function public.cr_rebase_episode_draft(uuid,bigint,timestamptz) from public, anon, authenticated;
revoke all on function public.cr_delete_episode_draft(uuid) from public, anon, authenticated;
revoke all on function public.cr_list_episode_draft_versions(uuid) from public, anon, authenticated;
revoke all on function public.cr_restore_episode_draft_version(uuid,bigint,bigint,timestamptz) from public, anon, authenticated;
grant execute on function public.cr_save_episode_draft(uuid,jsonb,timestamptz,bigint) to authenticated;
grant execute on function public.cr_get_episode_draft(uuid) to authenticated;
grant execute on function public.cr_rebase_episode_draft(uuid,bigint,timestamptz) to authenticated;
grant execute on function public.cr_delete_episode_draft(uuid) to authenticated;
grant execute on function public.cr_list_episode_draft_versions(uuid) to authenticated;
grant execute on function public.cr_restore_episode_draft_version(uuid,bigint,bigint,timestamptz) to authenticated;

commit;
