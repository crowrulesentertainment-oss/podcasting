alter table public.neverending_members add column if not exists invitation_status text not null default 'accepted' check(invitation_status in ('pending','accepted','declined'));
alter table public.neverending_members alter column invitation_status set default 'pending';
create index if not exists neverending_members_pending_user_idx on public.neverending_members(user_id,invitation_status) where invitation_status='pending';
create or replace function public.neverending_respond_invitation(p_project_id uuid,p_decision text)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if p_decision not in ('accepted','declined') then raise exception 'Invalid invitation decision'; end if;
 update public.neverending_members set invitation_status=p_decision,joined_at=case when p_decision='accepted' then now() else joined_at end
 where project_id=p_project_id and user_id=(select auth.uid()) and invitation_status='pending';
 if not found then raise exception 'Invitation not found or no longer pending'; end if;
end;
$$;
revoke all on function public.neverending_respond_invitation(uuid,text) from public,anon;
grant execute on function public.neverending_respond_invitation(uuid,text) to authenticated;
create or replace function private.neverending_is_member(p_project_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.neverending_projects p where p.id=p_project_id and p.owner_id=(select auth.uid())) or exists(select 1 from public.neverending_members m where m.project_id=p_project_id and m.user_id=(select auth.uid()) and m.invitation_status='accepted') $$;
create or replace function private.neverending_can_edit(p_project_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.neverending_projects p where p.id=p_project_id and p.owner_id=(select auth.uid())) or exists(select 1 from public.neverending_members m where m.project_id=p_project_id and m.user_id=(select auth.uid()) and m.invitation_status='accepted' and m.role in ('editor','story_director')) $$;