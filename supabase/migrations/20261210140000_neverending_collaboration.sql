-- NeverEnding collaborative podcast foundation.
-- Applied to the CrowRules Podcasting Supabase project on 2026-12-10.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table if not exists public.neverending_projects (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade,
 podcast_id uuid references public.podcasts(id) on delete set null, episode_id uuid references public.episodes(id) on delete set null,
 title text not null check(char_length(title) between 1 and 160), premise text not null default '', genre text not null default 'Fiction',
 visibility text not null default 'private' check(visibility in('private','public','unlisted')),
 status text not null default 'draft' check(status in('draft','active','paused','completed','archived')),
 contribution_target_minutes integer not null default 5 check(contribution_target_minutes between 1 and 60),
 current_master_path text, current_master_version integer not null default 0 check(current_master_version>=0),
 total_duration_seconds integer not null default 0 check(total_duration_seconds>=0), segment_count integer not null default 0 check(segment_count>=0),
 handoff_note text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.neverending_members(
 project_id uuid not null references public.neverending_projects(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null default 'contributor' check(role in('owner','editor','story_director','contributor','listener')),
 invited_by uuid references auth.users(id) on delete set null, joined_at timestamptz not null default now(),primary key(project_id,user_id)
);
create table if not exists public.neverending_turns(
 id uuid primary key default gen_random_uuid(),project_id uuid not null references public.neverending_projects(id) on delete cascade,
 turn_number integer not null check(turn_number>0),assigned_user_id uuid references auth.users(id) on delete set null,
 status text not null default 'available' check(status in('available','claimed','recording','submitted','changes_requested','completed','skipped')),
 handoff_note text,due_at timestamptz,claimed_at timestamptz,completed_at timestamptz,created_at timestamptz not null default now(),
 unique(project_id,turn_number),unique(id,project_id)
);
create table if not exists public.neverending_segments(
 id uuid primary key default gen_random_uuid(),project_id uuid not null references public.neverending_projects(id) on delete cascade,
 turn_id uuid not null,creator_id uuid not null references auth.users(id) on delete restrict,
 segment_number integer not null check(segment_number>0),title text not null default 'Voice contribution',audio_path text not null,
 mime_type text,duration_seconds integer not null default 0 check(duration_seconds>=0),handoff_note text,
 status text not null default 'submitted' check(status in('submitted','in_review','approved','rejected','changes_requested','published')),
 review_note text,reviewed_by uuid references auth.users(id) on delete set null,reviewed_at timestamptz,
 created_at timestamptz not null default now(),unique(project_id,segment_number),
 foreign key(turn_id,project_id) references public.neverending_turns(id,project_id) on delete cascade
);
create table if not exists public.neverending_reviews(
 id uuid primary key default gen_random_uuid(),segment_id uuid not null references public.neverending_segments(id) on delete cascade,
 reviewer_id uuid not null references auth.users(id) on delete restrict,
 decision text not null check(decision in('approved','changes_requested','rejected')),note text,created_at timestamptz not null default now()
);
create table if not exists public.neverending_versions(
 id uuid primary key default gen_random_uuid(),project_id uuid not null references public.neverending_projects(id) on delete cascade,
 version_number integer not null check(version_number>0),master_audio_path text not null,
 duration_seconds integer not null default 0 check(duration_seconds>=0),included_segment_ids uuid[] not null default '{}',
 assembly_status text not null default 'queued' check(assembly_status in('queued','processing','published','failed')),
 assembly_key text not null unique,error_message text,created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),published_at timestamptz,unique(project_id,version_number)
);
create table if not exists public.neverending_story_notes(
 id uuid primary key default gen_random_uuid(),project_id uuid not null references public.neverending_projects(id) on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade,
 note_type text not null default 'continuity' check(note_type in('continuity','character','location','plot','handoff','editorial')),
 title text not null,body text not null,is_private boolean not null default false,created_at timestamptz not null default now()
);
create table if not exists public.neverending_activity(
 id bigint generated always as identity primary key,project_id uuid not null references public.neverending_projects(id) on delete cascade,
 actor_id uuid references auth.users(id) on delete set null,event_type text not null,details jsonb not null default '{}',created_at timestamptz not null default now()
);
create index if not exists neverending_projects_public_idx on public.neverending_projects(status,visibility,created_at desc);
create index if not exists neverending_members_user_idx on public.neverending_members(user_id,project_id);
create index if not exists neverending_turns_queue_idx on public.neverending_turns(project_id,status,turn_number);
create index if not exists neverending_segments_project_idx on public.neverending_segments(project_id,segment_number);
create index if not exists neverending_activity_project_idx on public.neverending_activity(project_id,created_at desc);

create or replace function private.neverending_is_member(p_project_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.neverending_projects p where p.id=p_project_id and p.owner_id=(select auth.uid()))
 or exists(select 1 from public.neverending_members m where m.project_id=p_project_id and m.user_id=(select auth.uid()))
$$;
create or replace function private.neverending_is_owner(p_project_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.neverending_projects p where p.id=p_project_id and p.owner_id=(select auth.uid()))
$$;
create or replace function private.neverending_can_edit(p_project_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.neverending_projects p where p.id=p_project_id and p.owner_id=(select auth.uid()))
 or exists(select 1 from public.neverending_members m where m.project_id=p_project_id and m.user_id=(select auth.uid()) and m.role in('editor','story_director'))
$$;
revoke all on function private.neverending_is_member(uuid) from public;
revoke all on function private.neverending_is_owner(uuid) from public;
revoke all on function private.neverending_can_edit(uuid) from public;
grant execute on function private.neverending_is_member(uuid) to authenticated;
grant execute on function private.neverending_is_owner(uuid) to authenticated;
grant execute on function private.neverending_can_edit(uuid) to authenticated;

alter table public.neverending_projects enable row level security;
alter table public.neverending_members enable row level security;
alter table public.neverending_turns enable row level security;
alter table public.neverending_segments enable row level security;
alter table public.neverending_reviews enable row level security;
alter table public.neverending_versions enable row level security;
alter table public.neverending_story_notes enable row level security;
alter table public.neverending_activity enable row level security;

drop policy if exists "NeverEnding projects readable" on public.neverending_projects;
create policy "NeverEnding projects readable" on public.neverending_projects for select to authenticated using(owner_id=(select auth.uid()) or private.neverending_is_member(id) or (visibility='public' and status in('active','completed')));
drop policy if exists "NeverEnding projects create own" on public.neverending_projects;
create policy "NeverEnding projects create own" on public.neverending_projects for insert to authenticated with check(owner_id=(select auth.uid()));
drop policy if exists "NeverEnding projects owner update" on public.neverending_projects;
create policy "NeverEnding projects owner update" on public.neverending_projects for update to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
drop policy if exists "NeverEnding members readable" on public.neverending_members;
create policy "NeverEnding members readable" on public.neverending_members for select to authenticated using(user_id=(select auth.uid()) or private.neverending_is_owner(project_id) or private.neverending_can_edit(project_id));
drop policy if exists "NeverEnding owner adds members" on public.neverending_members;
create policy "NeverEnding owner adds members" on public.neverending_members for insert to authenticated with check(private.neverending_is_owner(project_id) and invited_by=(select auth.uid()) and role<>'owner');
drop policy if exists "NeverEnding owner removes members" on public.neverending_members;
create policy "NeverEnding owner removes members" on public.neverending_members for delete to authenticated using(private.neverending_is_owner(project_id) and user_id<>(select auth.uid()));
drop policy if exists "NeverEnding turns readable" on public.neverending_turns;
create policy "NeverEnding turns readable" on public.neverending_turns for select to authenticated using(private.neverending_is_member(project_id));
drop policy if exists "NeverEnding editors manage turns" on public.neverending_turns;
create policy "NeverEnding editors manage turns" on public.neverending_turns for all to authenticated using(private.neverending_can_edit(project_id)) with check(private.neverending_can_edit(project_id));
drop policy if exists "NeverEnding segments readable" on public.neverending_segments;
create policy "NeverEnding segments readable" on public.neverending_segments for select to authenticated using(private.neverending_is_member(project_id) or exists(select 1 from public.neverending_projects p where p.id=project_id and p.visibility='public' and p.status in('active','completed') and status in('approved','published')));
drop policy if exists "NeverEnding assigned creator submits" on public.neverending_segments;
create policy "NeverEnding assigned creator submits" on public.neverending_segments for insert to authenticated with check(creator_id=(select auth.uid()) and status='submitted' and exists(select 1 from public.neverending_turns t where t.id=turn_id and t.project_id=project_id and t.assigned_user_id=(select auth.uid()) and t.status in('claimed','recording','changes_requested')));
drop policy if exists "NeverEnding creator edits unreviewed submission" on public.neverending_segments;
create policy "NeverEnding creator edits unreviewed submission" on public.neverending_segments for update to authenticated using(creator_id=(select auth.uid()) and status in('submitted','changes_requested')) with check(creator_id=(select auth.uid()) and status in('submitted','changes_requested'));
drop policy if exists "NeverEnding editors review segments" on public.neverending_segments;
create policy "NeverEnding editors review segments" on public.neverending_segments for update to authenticated using(private.neverending_can_edit(project_id)) with check(private.neverending_can_edit(project_id));
drop policy if exists "NeverEnding reviews readable" on public.neverending_reviews;
create policy "NeverEnding reviews readable" on public.neverending_reviews for select to authenticated using(exists(select 1 from public.neverending_segments s where s.id=segment_id and private.neverending_is_member(s.project_id)));
drop policy if exists "NeverEnding editors add reviews" on public.neverending_reviews;
create policy "NeverEnding editors add reviews" on public.neverending_reviews for insert to authenticated with check(reviewer_id=(select auth.uid()) and exists(select 1 from public.neverending_segments s where s.id=segment_id and private.neverending_can_edit(s.project_id)));
drop policy if exists "NeverEnding versions readable" on public.neverending_versions;
create policy "NeverEnding versions readable" on public.neverending_versions for select to authenticated using(private.neverending_is_member(project_id) or exists(select 1 from public.neverending_projects p where p.id=project_id and p.visibility='public' and p.status in('active','completed') and assembly_status='published'));
drop policy if exists "NeverEnding editors manage versions" on public.neverending_versions;
create policy "NeverEnding editors manage versions" on public.neverending_versions for all to authenticated using(private.neverending_can_edit(project_id)) with check(private.neverending_can_edit(project_id));
drop policy if exists "NeverEnding notes readable" on public.neverending_story_notes;
create policy "NeverEnding notes readable" on public.neverending_story_notes for select to authenticated using((not is_private and private.neverending_is_member(project_id)) or author_id=(select auth.uid()) or private.neverending_can_edit(project_id));
drop policy if exists "NeverEnding members add notes" on public.neverending_story_notes;
create policy "NeverEnding members add notes" on public.neverending_story_notes for insert to authenticated with check(author_id=(select auth.uid()) and private.neverending_is_member(project_id));
drop policy if exists "NeverEnding activity readable" on public.neverending_activity;
create policy "NeverEnding activity readable" on public.neverending_activity for select to authenticated using(private.neverending_is_member(project_id));
drop policy if exists "NeverEnding members log activity" on public.neverending_activity;
create policy "NeverEnding members log activity" on public.neverending_activity for insert to authenticated with check(actor_id=(select auth.uid()) and private.neverending_is_member(project_id));

revoke all on public.neverending_projects,public.neverending_members,public.neverending_turns,public.neverending_segments,public.neverending_reviews,public.neverending_versions,public.neverending_story_notes,public.neverending_activity from anon;\nrevoke all on sequence public.neverending_activity_id_seq from anon;\ngrant select,insert,update,delete on public.neverending_projects,public.neverending_members,public.neverending_turns,public.neverending_segments,public.neverending_reviews,public.neverending_versions,public.neverending_story_notes,public.neverending_activity to authenticated;
grant usage,select on sequence public.neverending_activity_id_seq to authenticated;

create or replace function public.neverending_claim_turn(p_turn_id uuid) returns public.neverending_turns
language plpgsql security definer set search_path='' as $$
declare v_turn public.neverending_turns;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 update public.neverending_turns t set assigned_user_id=(select auth.uid()),status='claimed',claimed_at=now()
 where t.id=p_turn_id and t.status='available' and t.assigned_user_id is null and private.neverending_is_member(t.project_id)
 returning t.* into v_turn;
 if v_turn.id is null then raise exception 'This turn is no longer available or you are not a project member'; end if;
 return v_turn;
end;$$;
revoke all on function public.neverending_claim_turn(uuid) from public;
grant execute on function public.neverending_claim_turn(uuid) to authenticated;\nrevoke execute on function public.neverending_claim_turn(uuid) from anon;

create or replace function public.neverending_review_segment(p_segment_id uuid,p_decision text,p_note text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_segment public.neverending_segments; v_next integer;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 if p_decision not in('approved','changes_requested','rejected') then raise exception 'Invalid review decision'; end if;
 select * into v_segment from public.neverending_segments where id=p_segment_id for update;
 if v_segment.id is null or not private.neverending_can_edit(v_segment.project_id) then raise exception 'Not authorized to review this contribution'; end if;
 if v_segment.status not in('submitted','in_review','changes_requested') then raise exception 'Contribution is not awaiting review'; end if;
 update public.neverending_segments set status=p_decision,review_note=p_note,reviewed_by=(select auth.uid()),reviewed_at=now() where id=p_segment_id;
 insert into public.neverending_reviews(segment_id,reviewer_id,decision,note) values(p_segment_id,(select auth.uid()),p_decision,p_note);
 if p_decision='approved' then
  update public.neverending_turns set status='completed',completed_at=now() where id=v_segment.turn_id;
  select coalesce(max(turn_number),0)+1 into v_next from public.neverending_turns where project_id=v_segment.project_id;
  insert into public.neverending_turns(project_id,turn_number,status,handoff_note) values(v_segment.project_id,v_next,'available',v_segment.handoff_note);
  update public.neverending_projects set segment_count=(select count(*) from public.neverending_segments where project_id=v_segment.project_id and status in('approved','published')),updated_at=now() where id=v_segment.project_id;
 elsif p_decision='changes_requested' then update public.neverending_turns set status='changes_requested' where id=v_segment.turn_id;
 else update public.neverending_turns set status='skipped' where id=v_segment.turn_id; end if;
 insert into public.neverending_activity(project_id,actor_id,event_type,details) values(v_segment.project_id,(select auth.uid()),'segment_reviewed',jsonb_build_object('segment_id',p_segment_id,'decision',p_decision));
 return jsonb_build_object('ok',true,'decision',p_decision);
end;$$;
revoke all on function public.neverending_review_segment(uuid,text,text) from public;
grant execute on function public.neverending_review_segment(uuid,text,text) to authenticated;\nrevoke execute on function public.neverending_review_segment(uuid,text,text) from anon;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('neverending-audio','neverending-audio',false,104857600,array['audio/mpeg','audio/mp4','audio/aac','audio/wav','audio/webm','audio/ogg','audio/flac'])
on conflict(id) do update set public=false,file_size_limit=104857600,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "NeverEnding audio upload to own project folder" on storage.objects;
create policy "NeverEnding audio upload to own project folder" on storage.objects for insert to authenticated with check(bucket_id='neverending-audio' and (storage.foldername(name))[2]=(select auth.uid())::text and private.neverending_is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists "NeverEnding audio read by project members" on storage.objects;
create policy "NeverEnding audio read by project members" on storage.objects for select to authenticated using(bucket_id='neverending-audio' and private.neverending_is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists "NeverEnding audio delete own unapproved files" on storage.objects;
create policy "NeverEnding audio delete own unapproved files" on storage.objects for delete to authenticated using(bucket_id='neverending-audio' and (storage.foldername(name))[2]=(select auth.uid())::text and exists(select 1 from public.neverending_segments s where s.audio_path=name and s.creator_id=(select auth.uid()) and s.status in('submitted','changes_requested')));

-- Idempotent assembly queue: approved source segments wait here for the dedicated audio worker.
create table if not exists public.neverending_assembly_jobs(
 id uuid primary key default gen_random_uuid(),project_id uuid not null references public.neverending_projects(id) on delete cascade,
 segment_id uuid not null references public.neverending_segments(id) on delete cascade,
 base_version integer not null default 0,target_version integer not null check(target_version>0),
 idempotency_key text not null unique,status text not null default 'queued' check(status in('queued','processing','completed','failed')),
 attempt_count integer not null default 0,last_error text,created_at timestamptz not null default now(),
 claimed_at timestamptz,completed_at timestamptz,unique(segment_id)
);
create index if not exists neverending_assembly_queue_idx on public.neverending_assembly_jobs(status,created_at);
alter table public.neverending_assembly_jobs enable row level security;
drop policy if exists "NeverEnding editors view assembly queue" on public.neverending_assembly_jobs;
create policy "NeverEnding editors view assembly queue" on public.neverending_assembly_jobs for select to authenticated using(private.neverending_can_edit(project_id));
revoke all on public.neverending_assembly_jobs from anon;
grant select on public.neverending_assembly_jobs to authenticated;

create or replace function public.neverending_review_segment(p_segment_id uuid,p_decision text,p_note text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_segment public.neverending_segments; v_next integer; v_base integer;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 if p_decision not in ('approved','changes_requested','rejected') then raise exception 'Invalid review decision'; end if;
 select * into v_segment from public.neverending_segments where id=p_segment_id for update;
 if v_segment.id is null or not private.neverending_can_edit(v_segment.project_id) then raise exception 'Not authorized to review this contribution'; end if;
 if v_segment.status not in ('submitted','in_review','changes_requested') then raise exception 'Contribution is not awaiting review'; end if;
 update public.neverending_segments set status=p_decision,review_note=p_note,reviewed_by=(select auth.uid()),reviewed_at=now() where id=p_segment_id;
 insert into public.neverending_reviews(segment_id,reviewer_id,decision,note) values(p_segment_id,(select auth.uid()),p_decision,p_note);
 if p_decision='approved' then
  update public.neverending_turns set status='completed',completed_at=now() where id=v_segment.turn_id;
  select coalesce(max(turn_number),0)+1 into v_next from public.neverending_turns where project_id=v_segment.project_id;
  insert into public.neverending_turns(project_id,turn_number,status,handoff_note) values(v_segment.project_id,v_next,'available',v_segment.handoff_note);
  select current_master_version into v_base from public.neverending_projects where id=v_segment.project_id;
  insert into public.neverending_assembly_jobs(project_id,segment_id,base_version,target_version,idempotency_key)
  values(v_segment.project_id,p_segment_id,v_base,v_base+1,v_segment.project_id::text||':'||(v_base+1)::text||':'||p_segment_id::text)
  on conflict(segment_id) do nothing;
  update public.neverending_projects set segment_count=(select count(*) from public.neverending_segments where project_id=v_segment.project_id and status in('approved','published')),updated_at=now() where id=v_segment.project_id;
 elsif p_decision='changes_requested' then
  update public.neverending_turns set status='changes_requested' where id=v_segment.turn_id;
 else
  update public.neverending_turns set status='skipped' where id=v_segment.turn_id;
 end if;
 insert into public.neverending_activity(project_id,actor_id,event_type,details)
 values(v_segment.project_id,(select auth.uid()),'segment_reviewed',jsonb_build_object('segment_id',p_segment_id,'decision',p_decision));
 return jsonb_build_object('ok',true,'decision',p_decision);
end;
$$;
revoke all on function public.neverending_review_segment(uuid,text,text) from public,anon;
grant execute on function public.neverending_review_segment(uuid,text,text) to authenticated;

-- A creator gets one official segment per relay turn. Resubmission revises that segment.
create unique index if not exists neverending_segments_one_per_turn on public.neverending_segments(turn_id);
create or replace function private.neverending_mark_turn_submitted()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 update public.neverending_turns set status='submitted'
 where id=new.turn_id and status in('claimed','recording','changes_requested');
 return new;
end;
$$;
revoke all on function private.neverending_mark_turn_submitted() from public;
drop trigger if exists neverending_segment_submission_turn_status on public.neverending_segments;
create trigger neverending_segment_submission_turn_status
after insert or update of status on public.neverending_segments
for each row when(new.status='submitted')
execute function private.neverending_mark_turn_submitted();
