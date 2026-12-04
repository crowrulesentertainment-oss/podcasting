-- Phase 2.26 rollback — removes only workspace role administration objects.
begin;
drop function if exists public.cr_set_podcast_workspace_role(uuid,uuid,text);
drop function if exists public.cr_list_podcast_workspace_roles(uuid);
drop table if exists private.cr_podcast_workspace_role_events;
drop table if exists private.cr_podcast_workspace_roles;
commit;
