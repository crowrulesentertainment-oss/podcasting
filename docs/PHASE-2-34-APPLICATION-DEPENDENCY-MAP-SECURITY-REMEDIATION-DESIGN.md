# Phase 2.34 — Existing Application Dependency Mapping & Security Remediation Design

**Status:** Initial dependency map completed; remediation remains design-only.  
**Branch:** `podcasting-2027`  
**Repository head audited:** `b99541d206cfb37467c2ff684aaefe49cdbdf61f`  
**Supabase project:** `cevylpnoexugwgygvtgu` (read-only inspection)

## Executive decision

**Production remains NO-GO. No production changes were made.** The safest path is to preserve the existing public catalog contract, keep creator and team operations behind authenticated authorization paths, and migrate media delivery to the already documented server-side playback/RSS pattern only after the deployed client inventory and object mapping are complete.

This phase maps the active `podcasting-2027` application and reconciles it with the earlier Phase 1.7 compatibility map. It does not assert that the full historical platform is deployed or that every legacy repository/client has been exhaustively scanned.

## 1. Current branch: observed callers and data contracts

| Surface | Current caller / behavior | Data touched | Security/compatibility implication |
|---|---|---|---|
| Public discovery | `assets/js/catalog.js` | `podcasts`, `podcast_episodes` | Explicit allow-list projections; published podcasts only; episodes require published status, `is_published`, `is_active`, and `access_level = free`. |
| Creator workspace | `assets/js/creator-workspace.js` | `podcasts`, `podcast_episodes` | Authenticated creator path; episode projection includes operational fields such as `production_stage`. Must remain distinct from public catalog. |
| Shared browser client | `assets/js/supabase-client.js` | Supabase Auth + PostgREST | One module-scoped client; publishable key only; exports shared client and sets `window.crSupabase` to the same instance. RLS remains the authorization boundary. |
| Audio dock | `assets/js/audio-player.js` | No direct table or Storage query | Accepts an explicitly supplied HTTPS URL via `cr:play-public-episode`; does not resolve private/premium media or create signed URLs. |
| Remote drafts/team UI | `assets/js/episode-draft-api.js` | RPCs listed below | All calls fail closed unless `window.CR_CONFIG.enableRemoteEpisodeDrafts === true`; source explicitly says reviewed DB migration must be deployed first. |
| Rankings / profile / RSS / media worker | Historical compatibility map | Ranking tables, creator/media records, RSS and Edge Functions | These remain legacy integration contracts requiring separate live deployment and caller verification; do not infer current branch deployment from historical documentation. |

### Public catalog projection

The current catalog deliberately excludes `audio_url`, `media_asset_id`, `author_email`, processing state, production stage, and private Storage paths. It requests only the public-facing fields required to render published shows and free episodes. This is the correct baseline to preserve while tightening table and column privileges.

### Creator workspace projection

Creator Studio has a broader operational projection and must not be reused by anonymous discovery. The application currently relies on RLS and authenticated creator/workspace authorization for that data. Before narrowing grants, test creator ownership, collaborators, invited editors, review participants, and admin support independently.

## 2. Remote RPC dependency inventory

The current branch's `episode-draft-api.js` references these candidate RPCs:

- Draft lifecycle: `cr_get_episode_draft`, `cr_save_episode_draft`, `cr_rebase_episode_draft`, `cr_list_episode_draft_versions`, `cr_restore_episode_draft_version`, `cr_delete_episode_draft`
- Editorial review: `cr_list_episode_draft_reviewers`, `cr_request_episode_draft_review`, `cr_list_episode_draft_reviews`, `cr_list_my_episode_draft_reviews`, `cr_add_episode_draft_review_comment`, `cr_decide_episode_draft_review`, `cr_cancel_episode_draft_review`
- Production tasks and comments: `cr_list_episode_production_tasks`, `cr_list_my_episode_production_tasks`, `cr_create_episode_production_task`, `cr_update_episode_production_task_status`, `cr_reassign_episode_production_task`, `cr_list_episode_production_task_comments`, `cr_add_episode_production_task_comment`, `cr_list_episode_production_task_members`, `cr_add_episode_production_task_comment_with_mentions`, `cr_list_episode_production_task_comments_with_mentions`
- Notifications and activity: `cr_list_my_episode_production_notifications`, `cr_mark_episode_production_notification_read`, `cr_list_episode_production_activity`, `cr_get_my_episode_production_notification_preferences`, `cr_update_my_episode_production_notification_preferences`
- Workspace access: `cr_list_podcast_workspace_roles`, `cr_set_podcast_workspace_role`, `cr_create_podcast_workspace_invitation`, `cr_list_podcast_workspace_invitations`, `cr_cancel_podcast_workspace_invitation`, `cr_accept_podcast_workspace_invitation`, `cr_revoke_podcast_workspace_member`, `cr_list_podcast_workspace_audit_events`, `cr_get_podcast_workspace_access_review`

**Live-backend compatibility finding:** a read-only production catalog query found **zero exact matches** for these 37 candidate RPC names in the inspected `public` and `private` schemas. This is consistent with the frontend's disabled-by-default feature gate and the branch documentation that the candidate migrations have not been deployed. It is not proof that no equivalent legacy RPC exists under another name. Do not enable the remote draft/team flag against production until a separate deployment and function-ACL review is approved.

The production inventory must continue to distinguish these candidate RPCs from unrelated project-wide functions whose names happen to contain “podcast.”

## 3. Storage and media delivery dependencies

### Current branch

- The current audio dock accepts only an explicit HTTPS URL.
- It does not call `storage.from(...)`, fetch a private object, or mint a signed URL.
- The current public catalog does not select audio URLs or private media asset identifiers.
- No direct `podcast-audio` bucket caller was identified in the inspected current-branch player/catalog modules.

### Historical integration contract to preserve pending revalidation

The Phase 1.7 compatibility map records a separate, earlier media architecture:

- Creator uploads and processing use private `crowrules-podcast-studio` and creator media-asset records.
- Secure episode playback uses the `podcast-episode-playback` Edge Function and short-lived signed URLs for authorized private derivatives.
- RSS feed, enclosure, and chapters are served through dedicated Edge Functions; enclosure generation performs asset/bucket/ownership checks.
- The worker uses a server-side secret and must never move privileged credentials into browser code.
- The legacy `podcast-audio` bucket contained a root-level `Tacoma Nights.mp3` object at the earlier inventory time; this does not establish its current object inventory or a reliable episode-ID path convention.

**Remediation constraint:** do not simply remove the broad Storage SELECT policy or assume every object path contains an episode UUID. First map each live episode's media reference, legacy URL, bucket, owner, and public/private/free/premium entitlement. Then test public playback, RSS enclosure clients, private creator preview, and premium denial using synthetic candidate objects.

## 4. Role-to-access compatibility matrix

| Actor | Public catalog | Creator/workspace rows | Draft/review/task RPCs | Audio delivery |
|---|---|---|---|---|
| Anonymous listener | Published public projection only | Deny | Deny | Only explicitly public/free media through reviewed public delivery |
| Signed-in listener | Same public projection plus separately authorized personal features | Deny unless also a creator/member | Deny unless explicitly assigned a workspace role | Same public/free path; private/premium requires entitlement authorization |
| Podcast owner | Public catalog | Own show and authorized operational fields | Owner/manager capabilities | Creator preview through short-lived authorized delivery |
| Editor/collaborator | Public catalog | Only assigned workspace scope | Role-scoped draft/review/task capabilities | Only media required for assigned work |
| Reviewer | Public catalog | Minimum episode/show context for assigned review | Assigned review actions only | No blanket media access |
| Premium subscriber | Public catalog plus entitled catalog metadata | No creator workspace access by subscription alone | Deny | Premium media only after server-side entitlement verification |
| Guest | Public catalog | No workspace access by guest status alone | Deny unless separately invited | Guest recordings remain private and separately authorized |
| Moderator/admin | Public catalog | Explicit support/admin procedures with audit | Explicit admin operations; no implicit broad access from UI role | No blanket object access; audited support workflow |
| Trusted worker | No browser session | Narrow server-side job scope | Only worker-specific functions | Server-side secret and narrowly scoped object operations |

This is a target access contract for remediation design, not a claim that all roles are currently implemented in the live database.

## 5. Confirmed live security findings retained from Phase 2.33

The prior read-only production audit found:
1. Anonymous SELECT grants include sensitive columns on `podcasts` and `podcast_episodes`, including author email/social links, audio URL, production stage, and YouTube processing status.
2. The public episode policy does not itself enforce `access_level = 'free'`.
3. The private `podcast-audio` bucket has an object SELECT policy for anon and authenticated scoped only to the bucket ID.
4. Project-wide advisor findings include SECURITY DEFINER views and functions that require individual inspection; no bulk revocation is safe.

The current catalog's client-side free/published filters are valuable but are not a substitute for database enforcement: callers can bypass browser code and query PostgREST directly.

## 6. Minimal remediation design — candidate only

1. **Public data projection:** introduce or retain a narrowly scoped public view/RPC with an explicit column allow-list and parent-podcast + published + active + free predicates. Verify view security-invoker behavior on PostgreSQL 17 and preserve only the exact anonymous read contract required by discovery/RSS.
2. **Sensitive column exposure:** remove anonymous access to private fields only after every deployed client, Edge Function, worker, RSS endpoint, and admin tool is mapped. Prefer explicit safe projections; do not revoke table SELECT wholesale if public catalog still depends on it.
3. **Episode publication policy:** enforce free/public eligibility in the database policy or safe public projection, including parent podcast publication state. Test draft, scheduled, inactive, premium, deleted, and orphaned records.
4. **Audio bucket:** replace bucket-wide object reads with object-level authorization only after object-to-episode mapping and RSS compatibility are verified. Preserve creator uploads, worker processing, signed previews, and legacy public feed enclosures as separate access paths.
5. **RPC ACLs:** candidate RPCs are currently absent under the exact names in production. Before activation, review each candidate function's SECURITY DEFINER status, owner, fixed search_path, EXECUTE grants, auth.uid() checks, workspace membership/role validation, and row ownership. Grant only to required roles; keep worker-only functions out of public schemas or public EXECUTE.
6. **Compatibility tests:** run anonymous discovery, authenticated listener, owner, editor, reviewer, revoked collaborator, premium subscriber, guest, admin, and trusted-worker scenarios against a disposable candidate DB. Include RSS parser/enclosure checks, signed URL expiry, Storage upload/upsert/delete, and rollback.

## 7. Scope limits and evidence gaps

- The current-branch source inspection covered the public catalog, creator workspace, shared browser client, audio dock, and RPC wrapper. It was not a line-by-line audit of every current-branch file.
- Organization-level GitHub code search is index-dependent and code-search results may reflect default branches rather than `podcasting-2027`. The installed CrowRules repository list includes multiple separate projects; no exhaustive recursive scan of all repositories and deployment artifacts was completed in this phase.
- The historical Phase 1.7 map is useful architecture evidence, not proof that those Edge Functions, worker schedules, buckets, or callers remain deployed.
- Current production Storage object inventory and all deployed RSS/Edge Function caller references still require a focused follow-up.
- The initial live RPC query covered the 37 exact candidate names only; it did not enumerate every RPC or infer equivalents.

## 8. Change log and safety

- Read-only inspection of current branch files and production PostgreSQL catalog.
- No production DDL/DML, grants, RLS, Storage policies/objects, Auth settings, Edge Functions, secrets, or feature flags changed.
- No candidate migration was applied and no remote feature was activated.
- This document is a design and dependency map, not authorization to deploy remediation.

## Next phase

**Phase 2.35 — Candidate Security Remediation Test Matrix & Disposable Database Compatibility Harness.** Build automated tests for public/private column visibility, free-vs-premium episode access, object-level audio authorization, and role-scoped RPC execution using synthetic fixtures only. Keep production untouched.
