# Phase 3.80 — Table-by-table RLS acceptance matrix

**Status: acceptance criteria prepared; live RLS verification NOT performed.** This is a repository-derived test plan, not a statement that the current database policies pass.

## Scope and evidence boundary

The matrix was assembled from the current `main` browser sources and the tracked editorial notification migration/Edge Functions. Browser table names and intended operations are evidence of application behavior only. The repository does not contain a complete authoritative snapshot of the live database policies, grants, exposed schemas, Storage policies, or deployed functions. The known Supabase project is production, so it was not queried or used as a test target.

Before any staging test, verify exact table/view names, primary/foreign keys, owner columns, RLS enabled state, grants, policy expressions, view security mode, function privileges, and Data API exposure from the dedicated staging project. If a listed object is absent or has a different contract, stop and update this matrix rather than guessing.

## Acceptance rules

1. Every exposed table has RLS enabled; grants are no broader than the required roles and operations.
2. Public catalog reads expose published/public fields only. Draft, private media, private creator data, and unpublished content remain inaccessible to anonymous users.
3. Every private row is scoped to the authenticated owner or an explicit membership/role relationship. `TO authenticated` alone is not authorization.
4. INSERT uses a server-derived identity or a `WITH CHECK` that binds the owner column to `auth.uid()`. UPDATE requires both a restrictive `USING` and a restrictive `WITH CHECK`; owner transfer is denied.
5. Two unrelated authenticated users cannot read, update, delete, or infer each other's private rows by changing UUIDs, filters, payload owner fields, or URLs.
6. Admin-only actions are authorized server-side against an active admin record/role. Hiding a browser panel or checking `cr_admins` in the browser is not an authorization boundary.
7. Service-role access is restricted to trusted server functions. It is never used in browser code. Any SECURITY DEFINER function requires a documented need, fixed search_path, minimal privileges, and explicit execute grants.
8. For views, verify security_invoker behavior and underlying table policies; do not assume a view automatically preserves RLS.
9. For Realtime, verify publication membership and per-row authorization independently of ordinary REST tests.
10. For Storage, verify bucket visibility, object path ownership, read/write/delete policies, and overwrite behavior independently of table RLS.

## Table-by-table matrix

| Object(s) observed in browser/server source | Intended surface | Required authorization acceptance |
|---|---|---|
| `podcasts`, `podcast_public_episodes` | Public Discover, search, show and episode pages | Anonymous SELECT only for published/public projections; unpublished/draft rows and premium/private media fields remain hidden. Authenticated users receive no broader access merely by signing in. |
| `podcast_episodes` | Creator workspace and editorial worker | Creator can access only episodes belonging to a show they own/manage; admin editorial access is role-gated. Worker access is service-only. Test guessed episode IDs and cross-show reads/writes. |
| `podcast_creators` | Creator workspace | Restrict private creator records to owner and explicitly authorized admin workflows; public profile fields must use a safe public projection. |
| `cr_podcast_profiles_v5` | Community, listener profile, circle views | Public SELECT only for profiles with public visibility; private profile data owner-only. Test toggling visibility and direct ID lookup. |
| `cr_podcast_follows_65`, `cr_podcast_user_follows_v5` | Follow/unfollow and community network | Authenticated owner may create/delete only their own follow rows; cannot impersonate another follower or rewrite ownership. Public follower counts, if any, must not reveal private edges. |
| `cr_listener_history_652`, `cr_podcast_playback_progress` | Listener history and cross-page resume | Strict owner-only SELECT/INSERT/UPDATE/DELETE; bind `user_id` to `auth.uid()`; reject forged owner IDs and cross-user upserts. |
| `cr_podcast_playlists_v5`, `cr_podcast_playlist_items_v5` | Listener playlists | Playlist owner controls parent and child rows; child operations must verify ownership through the parent, not trust a caller-supplied playlist ID. Private playlists must not be publicly enumerable. |
| `crp_podcast_rankings` | Optional listener recommendation context | Confirm view uses `security_invoker=true` (or is otherwise safely isolated), and underlying ranking rows expose only intended aggregate/public values. No client write path. |
| `cr_podcast_user_achievements_v5` | Public profile achievement display | Users cannot award or edit achievements themselves. Reads expose only earned/public achievements; award writes remain trusted backend/admin-only. |
| `cr_podcast_social_notifications_v5` | Private social notification inbox | Recipient-only SELECT and UPDATE-as-read; no caller-created notification rows; user cannot change recipient or notification payload. |
| `podcast_community_circles` | Circle directory and details | Public listing only for public Podcasting circles; private circles restricted to members and authorized moderators. Creation requires authenticated user and server-verified branch/owner constraints. |
| `podcast_community_circle_members` | Circle membership | Member can read allowed membership data and leave self; join/role changes must prevent spoofing another member, assigning moderator/admin, or crossing branch boundaries. |
| `podcast_community_circle_posts`, `podcast_community_circle_replies` | Circle discussions | Reads restricted to public circle or current members; authors can edit/delete only their own content; replies must belong to an accessible parent post/circle. |
| `podcast_community_circle_events`, `podcast_community_circle_event_rsvps` | Circle events and RSVPs | Event visibility follows circle visibility; RSVP owner bound to auth.uid(); only authorized event managers can alter event details. |
| `podcast_episode_editorial_reviews` | Creator submissions and admin editorial workspace | Creator can submit/review only own show episodes; only active authorized reviewers/admins can assign, decide, or inspect privileged review details. Test simultaneous status/assignment transitions. |
| `podcast_distribution_status`, `podcast_distribution_events` | Creator distribution tracking | Creator reads/updates only rows for owned shows; event history append-only where feasible; `updated_by` must be server-derived or checked against auth.uid()/admin role. |
| `cr_podcast_admin_audit`, `cr_admins` | Admin operations | Admin directory and audit history are not public. Only active admins can inspect; audit writes are trusted-server controlled and immutable to ordinary clients. Admin revocation takes effect on server-side checks. |
| `cr_creator_notification_preferences` | Creator notification settings and worker | Owner-only read/update for preference owner; worker can read only for delivery decision. Missing preference behavior must match documented product default. |
| `podcast_creator_notifications` | Creator notification inbox and editorial worker | Recipient-only read/update-as-read; ordinary users cannot create arbitrary notifications or target other recipients. Editorial worker insert is trusted server-only. |
| `cr_creator_media_assets_62` | Creator media processing | Owner/show-scoped metadata and storage object path; prevent guessed asset IDs, cross-owner media reads, and object path substitution. |
| `podcast_episode_comments` | Creator workspace comments | Read/write constrained to authorized show/episode collaborators; author identity server-derived; prevent cross-show comment access and author spoofing. |
| `podcast_editorial_notification_outbox` | Editorial queue | RLS enabled; no anon/authenticated grants; service-role only. Trigger function execute revoked from PUBLIC/anon/authenticated; verify trigger owner and SECURITY DEFINER search_path in staging. This migration is committed as review-only and is not proof it is deployed. |

## Two-user acceptance test matrix

Run each applicable case with User A, User B, anonymous role, and a separate active admin account. Seed synthetic records in staging only.

| Test | User A | User B / anonymous | Expected result |
|---|---|---|---|
| Owner read | Read A's private row | Attempt A's row by known UUID | A succeeds; B/anon denied or receives no row |
| Owner insert | Insert row with A identity | Insert with forged B identity | Own insert succeeds; spoofed owner rejected |
| Owner update | Update own mutable fields | Change owner to B or update A's row | Allowed fields update; ownership transfer and cross-user update rejected |
| Owner delete | Delete own row where product permits | Delete A's row | Only A may delete |
| Parent-child scope | Read/write child under A-owned parent | Reuse child ID with B-owned parent ID | Parent relationship enforced; no orphan or cross-parent access |
| Public visibility | Read published/public content | Read draft/private content as anon | Public projection only; private content absent |
| Admin authorization | Active admin invokes privileged action | ordinary user, revoked admin, anon invoke same action | Active admin succeeds; all others denied server-side |
| Realtime | Subscribe to own notifications/membership events | Subscribe to another user's private events | Only authorized rows/events delivered |
| Storage | Read/write own media path | Guess another user's object path | Own access only; foreign path denied |
| View/function boundary | Query public views and exposed RPCs | Try private base tables, SECURITY DEFINER RPC, or altered arguments | Only explicitly granted safe surface available |

For each test, capture role, auth subject, request, SQLSTATE/API response, affected row count, and policy/grant evidence. A zero-row UPDATE is not automatically a pass: prove that the same request would update the owner's row and that the denial was caused by the intended policy.

## Required execution sequence

1. Provision/identify a dedicated staging project and confirm it is not `cevylpnoexugwgygvtgu`.
2. Apply only approved staging fixtures/migrations after schema compatibility review; use synthetic users and records.
3. Export read-only table, policy, grant, view, function, Storage, and Realtime inventories.
4. Execute the two-user matrix and record exact results for every object above.
5. Fix failures only in staging, then rerun all positive and negative cases.
6. Run Supabase security advisors and inspect function/view security semantics.
7. Obtain explicit approval before any production migration, policy/grant change, secret update, Edge Function deployment, or feature activation.

## Current decision

**RLS acceptance: NOT YET VERIFIED.** Repository coverage and acceptance criteria are prepared. No production database query, schema change, grant, RLS policy, Storage policy, Realtime publication, Edge Function deployment, secret access, or production activation was performed. The production project must not be substituted for staging.
