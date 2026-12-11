create table if not exists public.neverending_activity (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.neverending_projects(id) on delete cascade,
 actor_id uuid references auth.users(id) on delete set null,
 event_type text not null check(event_type in ('contribution_submitted','contribution_published','review_requested','contribution_rejected','team_invited','team_joined','team_role_changed','team_member_removed','team_note_posted')),
 summary text not null check(length(summary)<=240),
 entity_id uuid,
 created_at timestamptz not null default now()
);
alter table public.neverending_activity enable row level security;
drop policy if exists "NeverEnding members read project activity" on public.neverending_activity;
create policy "NeverEnding members read project activity" on public.neverending_activity for select to authenticated using(private.neverending_is_member(project_id));
revoke all on public.neverending_activity from anon,authenticated;
grant select on public.neverending_activity to authenticated;
create index if not exists neverending_activity_project_time_idx on public.neverending_activity(project_id,created_at desc);
create or replace function private.neverending_log_activity()
returns trigger language plpgsql security definer set search_path=''
as $fn$
declare v_type text; v_summary text; v_project uuid; v_actor uuid; v_entity uuid;
begin
 if tg_table_name='neverending_segments' then
  v_project:=coalesce(new.project_id,old.project_id); v_entity:=coalesce(new.id,old.id); v_actor:=coalesce(new.creator_id,(select auth.uid()));
  if tg_op='INSERT' then
   if new.status not in ('submitted','in_review','published') then return new; end if;
   if new.status='published' then v_type:='contribution_published'; v_summary:='A creator contribution was published.';
   else v_type:='contribution_submitted'; v_summary:='A creator submitted a new contribution for review.'; end if;
  elsif tg_op='UPDATE' then
   if old.status is not distinct from new.status then return new; end if;
   if new.status='published' then v_type:='contribution_published'; v_summary:='A contribution was approved and published.';
   elsif new.status='changes_requested' then v_type:='review_requested'; v_summary:='A creator was asked to revise a contribution.';
   elsif new.status='rejected' then v_type:='contribution_rejected'; v_summary:='A contribution was not approved.';
   else return new; end if;
   v_actor:=coalesce((select auth.uid()),new.creator_id);
  else return new; end if;
 elsif tg_table_name='neverending_members' then
  v_project:=coalesce(new.project_id,old.project_id); v_entity:=coalesce(new.user_id,old.user_id); v_actor:=coalesce(new.invited_by,old.invited_by,(select auth.uid()));
  if tg_op='INSERT' then
   if new.invitation_status='pending' then v_type:='team_invited'; v_summary:='A creator was invited to the project.';
   elsif new.invitation_status='accepted' then v_type:='team_joined'; v_summary:='A creator joined the project team.';
   else return new; end if;
  elsif tg_op='UPDATE' then
   if old.invitation_status is distinct from new.invitation_status and new.invitation_status='accepted' then
    v_type:='team_joined'; v_summary:='A creator accepted an invitation and joined the team.';
   elsif old.role is distinct from new.role then
    v_type:='team_role_changed'; v_summary:='A team member role was updated.';
   else return new; end if;
   v_actor:=coalesce((select auth.uid()),new.invited_by);
  elsif tg_op='DELETE' then
   if old.invitation_status<>'accepted' then return old; end if;
   v_project:=old.project_id; v_entity:=old.user_id; v_actor:=(select auth.uid()); v_type:='team_member_removed'; v_summary:='A creator was removed from the project team.';
  else return null; end if;
 elsif tg_table_name='neverending_story_notes' then
  if tg_op<>'INSERT' or new.is_private then return new; end if;
  v_project:=new.project_id; v_entity:=new.id; v_actor:=new.author_id; v_type:='team_note_posted'; v_summary:='A shared writers room note was posted.';
 else return null; end if;
 insert into public.neverending_activity(project_id,actor_id,event_type,summary,entity_id) values(v_project,v_actor,v_type,v_summary,v_entity);
 if tg_op='DELETE' then return old; else return new; end if;
end;
$fn$;
drop trigger if exists neverending_segment_activity on public.neverending_segments;
create trigger neverending_segment_activity after insert or update of status on public.neverending_segments for each row execute function private.neverending_log_activity();
drop trigger if exists neverending_member_activity on public.neverending_members;
create trigger neverending_member_activity after insert or update of invitation_status,role or delete on public.neverending_members for each row execute function private.neverending_log_activity();
drop trigger if exists neverending_note_activity on public.neverending_story_notes;
create trigger neverending_note_activity after insert on public.neverending_story_notes for each row execute function private.neverending_log_activity();
do $$
begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime')
 and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='neverending_activity') then
  alter publication supabase_realtime add table public.neverending_activity;
 end if;
end $$;
