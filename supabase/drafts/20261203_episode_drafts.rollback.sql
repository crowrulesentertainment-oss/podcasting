-- DRAFT ONLY — rollback for Phase 2.4 server-side episode drafts.
-- Run only if the Phase 2.4 migration was applied and the feature is disabled.
begin;
revoke all on function public.cr_save_episode_draft(uuid,jsonb,timestamptz,bigint) from public, anon, authenticated;
revoke all on function public.cr_get_episode_draft(uuid) from public, anon, authenticated;
revoke all on function public.cr_rebase_episode_draft(uuid,bigint,timestamptz) from public, anon, authenticated;
revoke all on function public.cr_delete_episode_draft(uuid) from public, anon, authenticated;
revoke all on function public.cr_list_episode_draft_versions(uuid) from public, anon, authenticated;
revoke all on function public.cr_restore_episode_draft_version(uuid,bigint,bigint,timestamptz) from public, anon, authenticated;
drop function if exists public.cr_save_episode_draft(uuid,jsonb,timestamptz,bigint);
drop function if exists public.cr_get_episode_draft(uuid);
drop function if exists public.cr_rebase_episode_draft(uuid,bigint,timestamptz);
drop function if exists public.cr_delete_episode_draft(uuid);
drop function if exists public.cr_list_episode_draft_versions(uuid);
drop function if exists public.cr_restore_episode_draft_version(uuid,bigint,bigint,timestamptz);
drop table if exists private.cr_episode_draft_versions;
drop table if exists private.cr_episode_drafts;
commit;
