-- Phase 2.29 rollback — remove workspace audit and access-review RPCs.
begin;
drop function if exists public.cr_get_podcast_workspace_access_review(uuid);
drop function if exists public.cr_list_podcast_workspace_audit_events(uuid,timestamptz,text,text,integer);
commit;
