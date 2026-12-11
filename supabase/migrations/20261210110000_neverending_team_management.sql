create or replace function public.neverending_manage_member(p_project_id uuid,p_user_id uuid,p_action text,p_role text default null)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if not exists(select 1 from public.neverending_projects p where p.id=p_project_id and p.owner_id=(select auth.uid())) then raise exception 'Only the project owner can manage the team'; end if;
 if p_user_id=(select owner_id from public.neverending_projects where id=p_project_id) then raise exception 'The project owner role cannot be changed'; end if;
 if p_action='role' then
  if p_role not in ('editor','story_director','contributor','listener') then raise exception 'Invalid team role'; end if;
  update public.neverending_members set role=p_role where project_id=p_project_id and user_id=p_user_id and invitation_status='accepted';
  if not found then raise exception 'Active team member not found'; end if;
 elsif p_action='remove' then
  delete from public.neverending_members where project_id=p_project_id and user_id=p_user_id and invitation_status='accepted';
  if not found then raise exception 'Active team member not found'; end if;
 else raise exception 'Invalid team action'; end if;
end;
$$;
revoke all on function public.neverending_manage_member(uuid,uuid,text,text) from public,anon;
grant execute on function public.neverending_manage_member(uuid,uuid,text,text) to authenticated;