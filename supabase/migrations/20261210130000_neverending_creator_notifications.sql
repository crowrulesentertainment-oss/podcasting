alter table public.neverending_activity add column if not exists summary text, add column if not exists entity_id uuid;
update public.neverending_activity set summary=coalesce(summary,case event_type when 'contribution_submitted' then 'A creator submitted a new contribution for review.' when 'contribution_published' then 'A contribution was approved and published.' when 'review_requested' then 'A creator was asked to revise a contribution.' when 'contribution_rejected' then 'A contribution was not approved.' when 'team_invited' then 'A creator was invited to the project.' when 'team_joined' then 'A creator joined the project team.' when 'team_role_changed' then 'A team member role was updated.' when 'team_member_removed' then 'A creator was removed from the project team.' when 'team_note_posted' then 'A shared writers room note was posted.' else 'A project activity update was recorded.' end) where summary is null;
create table if not exists public.neverending_notifications(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,project_id uuid not null references public.neverending_projects(id) on delete cascade,activity_id bigint not null references public.neverending_activity(id) on delete cascade,created_at timestamptz not null default now(),read_at timestamptz,unique(user_id,activity_id));
create index if not exists neverending_notifications_inbox_idx on public.neverending_notifications(user_id,created_at desc);
alter table public.neverending_notifications enable row level security;
drop policy if exists neverending_notifications_select_own on public.neverending_notifications;
create policy neverending_notifications_select_own on public.neverending_notifications for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists neverending_notifications_update_own on public.neverending_notifications;
create policy neverending_notifications_update_own on public.neverending_notifications for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
revoke all on public.neverending_notifications from anon,authenticated;
grant select,update on public.neverending_notifications to authenticated;
create or replace function private.neverending_fanout_notification() returns trigger language plpgsql security definer set search_path='' as $$
declare v_creator uuid;
begin
 if new.actor_id is null then return new; end if;
 if new.event_type='team_invited' then
  insert into public.neverending_notifications(user_id,project_id,activity_id) select new.entity_id,new.project_id,new.id where new.entity_id is not null and new.entity_id<>new.actor_id on conflict do nothing;
 elsif new.event_type in ('contribution_submitted','team_joined') then
  insert into public.neverending_notifications(user_id,project_id,activity_id)
  select x.user_id,new.project_id,new.id from (select p.owner_id user_id from public.neverending_projects p where p.id=new.project_id union select m.user_id from public.neverending_members m where m.project_id=new.project_id and m.invitation_status='accepted' and m.role in ('editor','story_director')) x
  where x.user_id is not null and x.user_id<>new.actor_id on conflict do nothing;
 elsif new.event_type in ('contribution_published','review_requested','contribution_rejected') then
  select s.creator_id into v_creator from public.neverending_segments s where s.id=new.entity_id;
  insert into public.neverending_notifications(user_id,project_id,activity_id) select v_creator,new.project_id,new.id where v_creator is not null and v_creator<>new.actor_id on conflict do nothing;
 elsif new.event_type in ('team_role_changed','team_member_removed') then
  insert into public.neverending_notifications(user_id,project_id,activity_id) select new.entity_id,new.project_id,new.id where new.entity_id is not null and new.entity_id<>new.actor_id on conflict do nothing;
 elsif new.event_type='team_note_posted' then
  insert into public.neverending_notifications(user_id,project_id,activity_id) select m.user_id,new.project_id,new.id from public.neverending_members m where m.project_id=new.project_id and m.invitation_status='accepted' and m.user_id<>new.actor_id on conflict do nothing;
  insert into public.neverending_notifications(user_id,project_id,activity_id) select p.owner_id,new.project_id,new.id from public.neverending_projects p where p.id=new.project_id and p.owner_id<>new.actor_id on conflict do nothing;
 end if;
 return new;
end $$;
drop trigger if exists neverending_activity_notify on public.neverending_activity;
create trigger neverending_activity_notify after insert on public.neverending_activity for each row execute function private.neverending_fanout_notification();
do $$ begin if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='neverending_notifications') then alter publication supabase_realtime add table public.neverending_notifications; end if; end $$;