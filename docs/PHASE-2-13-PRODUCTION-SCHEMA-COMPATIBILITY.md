# Phase 2.13 — Production Schema Compatibility Audit

**Status:** Read-only production schema audit completed; disposable integration fixture corrected to mirror the live authorization helper.
**Branch:** `podcasting-2027`
**Production changes:** none.

## Findings from the live schema

Read-only catalog queries against the connected CrowRules Podcasting project confirmed:

- The draft table and all three `cr_*_episode_draft` RPCs are absent.
- `podcast_episodes`, `podcasts`, `podcast_creators`, and `members` exist and have RLS enabled.
- `private.can_manage_podcast(uuid)` is a SECURITY DEFINER SQL function owned by `postgres`.
- Creator authorization uses `podcasts.creator_id = private.ensure_podcast_creator()`.
- `private.ensure_podcast_creator()` resolves the authenticated user through `members.user_id` joined to `creators.member_id`, and ignores inactive creator profiles.
- Collaborator authorization uses `podcast_creators.user_id = auth.uid()` and `can_manage = true`.
- The helper and creator resolver are production-owned functions; neither has been changed.

## Compatibility correction

The previous disposable fixture used a simplified permission table. That tested optimistic concurrency but did not prove compatibility with the production authorization relationship.

`tests/postgres/bootstrap.sql` now defines a production-shaped minimal schema for members, creators, podcasts, podcast collaborators, and episodes. Its test-only creator resolver and authorization helper mirror the live predicates. The fixture seeds a creator, a distinct manager collaborator, and an outsider.

## Remaining deployment gates

The fixture does not reproduce every production grant, trigger, RLS policy, Supabase JWT verification detail, or account state. Before rollout:

1. Run the updated PostgreSQL 16 integration workflow.
2. Verify RPC ownership and effective private-schema/table privileges in a separately approved Supabase test project.
3. Test real JWTs for creator, manager, outsider, anonymous, inactive creator, and admin-only identities.
4. Formalize chapter JSON validation.
5. Review function security, ACLs, and rollback.
6. Obtain explicit approval before applying any migration to production.

The draft SQL remains under `supabase/drafts/`; the remote-draft feature flag remains disabled. No production schema, user data, grants, policies, triggers, Auth settings, or Storage settings were modified.
