-- NeverEnding creator mentions: only public shared notes can create mentions.
create or replace function private.neverending_log_activity()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
 v_type text; v_summary text; v_project uuid; v_actor uuid; v_entity uuid;
 v_username text; v_recipient uuid;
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
  else return coalesce(new,old); end if;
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
 if tg_table_name='neverending_story_notes' then
  for v_username in
   select distinct lower((matched.parts)[1])
   from regexp_matches(coalesce(new.title,'')||' '||coalesce(new.body,''),'@([A-Za-z0-9_]{2,30})','g') as matched(parts)
  loop
   select p.id into v_recipient from public.podcasting_profiles p
   where lower(p.username)=v_username and p.id<>v_actor
     and (exists(select 1 from public.neverending_members m where m.project_id=v_project and m.user_id=p.id and m.invitation_status='accepted')
       or exists(select 1 from public.neverending_projects pr where pr.id=v_project and pr.owner_id=p.id))
   limit 1;
   if v_recipient is not null then
    insert into public.neverending_activity(project_id,actor_id,event_type,summary,entity_id)
    values(v_project,v_actor,'creator_mentioned','You were mentioned in a shared note: '||left(coalesce(new.title,'Team note'),80),v_recipient);
   end if;
   v_recipient:=null;
  end loop;
 end if;
 if tg_op='DELETE' then return old; else return new; end if;
end;
$$;

create or replace function private.neverending_fanout_notification()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_creator uuid;
begin
 if new.actor_id is null then return new; end if;
 if new.event_type in ('creator_mentioned','team_invited','team_role_changed','team_member_removed') then
  insert into public.neverending_notifications(user_id,project_id,activity_id)
  select new.entity_id,new.project_id,new.id where new.entity_id is not null and new.entity_id<>new.actor_id
  on conflict(user_id,activity_id) do nothing;
 elsif new.event_type in ('contribution_submitted','team_joined') then
  insert into public.neverending_notifications(user_id,project_id,activity_id)
  select r.user_id,new.project_id,new.id from (
   select p.owner_id user_id from public.neverending_projects p where p.id=new.project_id
   union select m.user_id from public.neverending_members m where m.project_id=new.project_id and m.invitation_status='accepted' and m.role in ('editor','story_director')
  ) r where r.user_id is not null and r.user_id<>new.actor_id on conflict(user_id,activity_id) do nothing;
 elsif new.event_type in ('contribution_published','review_requested','contribution_rejected') then
  select s.creator_id into v_creator from public.neverending_segments s where s.id=new.entity_id;
  insert into public.neverending_notifications(user_id,project_id,activity_id)
  select v_creator,new.project_id,new.id where v_creator is not null and v_creator<>new.actor_id on conflict(user_id,activity_id) do nothing;
 elsif new.event_type='team_note_posted' then
  insert into public.neverending_notifications(user_id,project_id,activity_id)
  select m.user_id,new.project_id,new.id from public.neverending_members m where m.project_id=new.project_id and m.invitation_status='accepted' and m.user_id<>new.actor_id
  on conflict(user_id,activity_id) do nothing;
  insert into public.neverending_notifications(user_id,project_id,activity_id)
  select p.owner_id,new.project_id,new.id from public.neverending_projects p where p.id=new.project_id and p.owner_id<>new.actor_id
  on conflict(user_id,activity_id) do nothing;
 end if;
 return new;
end;
$$;
revoke all on function private.neverending_log_activity() from public,anon,authenticated;
revoke all on function private.neverending_fanout_notification() from public,anon,authenticated;
