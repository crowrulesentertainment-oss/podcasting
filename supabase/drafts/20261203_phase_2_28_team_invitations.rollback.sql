-- Phase 2.28 rollback — remove invite and membership lifecycle objects.
begin;
drop function if exists public.cr_revoke_podcast_workspace_member(uuid,uuid);
drop function if exists public.cr_accept_podcast_workspace_invitation(uuid);
drop function if exists public.cr_cancel_podcast_workspace_invitation(uuid,uuid);
drop function if exists public.cr_list_podcast_workspace_invitations(uuid);
drop function if exists public.cr_create_podcast_workspace_invitation(uuid,text,text);
drop table if exists private.cr_podcast_workspace_membership_events;
drop table if exists private.cr_podcast_workspace_invitations;
commit;
