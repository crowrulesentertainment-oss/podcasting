# Phase 3.79 — Production-Facing Browser Security Audit

**Status:** Static repository audit complete; regression tests added  
**Live database/RLS verification:** NOT PERFORMED  
**Production changes:** none

## Executive summary

The reviewed browser configuration contains a Supabase project URL and a publishable key, not a service-role/secret key. The shared browser client pins `@supabase/supabase-js@2.120.0` and enables persisted sessions, automatic token refresh, URL session detection, and PKCE.

Creator Studio obtains the current user with `supabase.auth.getUser()` before loading the workspace. Its show membership, media asset, notification, and other user-specific queries include the current user ID or show IDs derived from that user's membership query. This is useful client-side scoping, but it is not a security boundary: database grants and RLS must enforce ownership independently.

No live database, RLS policy, grant, view, storage policy, Auth setting, or Edge Function deployment was inspected or changed in this phase.

## Findings

### 1. Browser credentials

**Finding: no privileged Supabase credential was found in the reviewed browser JavaScript.**

- `assets/js/config.js` exposes the production project URL and a `sb_publishable_` key. A publishable key is intended for browser use; access must be controlled by grants and RLS.
- `assets/js/supabase-client.js` uses the public configuration and a pinned Supabase JS SDK version.
- The reviewed browser source does not contain `SUPABASE_SERVICE_ROLE_KEY`, `service_role`, or an `sb_secret_` key.
- The editorial notification Edge Functions read `SUPABASE_SERVICE_ROLE_KEY` from server-side environment variables. This is expected for their privileged server-side work, but those functions must only be deployed with protected secrets and reviewed access controls.

This is a repository scan, not a scan of GitHub Actions secrets, Pages environment variables, deployed bundles, or provider-side secret stores.

### 2. Authentication and session handling

**Finding: core Creator Studio authentication uses the SDK's verified user lookup; some UI-only screens use the locally stored session for display gating.**

- Shared client enables PKCE, session persistence, and automatic refresh.
- Creator Studio calls `auth.getUser()` before loading creator membership data.
- Notification and other listener UI pages use `auth.getSession()` to decide whether to render signed-in UI. This is acceptable as a presentation check only; it must not replace RLS or server-side authorization.
- The operations dashboard also checks the admin row in the browser for display gating. The Edge Function independently verifies the bearer token with `auth.getUser(token)` and checks active admin membership server-side.
- The remote episode-draft RPC feature flag remains false. Its RPCs must remain disabled until the server contracts and authorization policies are separately reviewed.

### 3. User and show data access

**Finding: several important client queries include user- or membership-derived filters; those filters alone do not prove isolation.**

Examples observed:
- Creator membership query filters `podcast_creators.user_id` to the authenticated user's ID.
- Creator show/episode queries use show IDs returned by that membership query.
- Creator media asset reads filter `owner_id` to the authenticated user's ID.
- Listener history, playback progress, follows, playlists, notification preferences, and notification inbox queries filter by the current user ID.
- Notification updates include both the record ID and the current user ID.

The browser can be modified by an attacker. RLS, table grants, function privileges, and storage policies must independently prevent changing IDs or calling the API directly to access another user's rows. These policies were not revalidated against the live project here.

### 4. Administrative writes

**Finding: administrator UI checks are not sufficient authorization by themselves.**

- Creator Studio checks for an active `cr_admins` row before rendering editorial administration.
- Editorial review updates are sent directly from the browser to Supabase.
- The Edge Function for notification operations performs its own verified-user and active-admin checks before using its server-side key.

The editorial review table's UPDATE policy, reviewer assignment constraints, audit logging, and all relevant grants still require a separate live read-only policy review. Do not rely on the hidden admin UI or client-side role checks as the enforcement layer.

### 5. Production writes and delivery

- The browser includes intentional product writes such as follows, reactions, comments, listener notification read state, creator notification preferences, and editorial review actions.
- The reviewed editorial notification operations function reports delivery channels as disabled; the worker is source code only and is not deployed by this phase.
- The remote episode-draft RPC feature flag is false.
- Static inspection cannot prove that other deployed database triggers, functions, or policies do not cause side effects. Production write paths require policy and trigger inspection before any activation.

### 6. Input and rendering observations

- Several reviewed interfaces build elements using `textContent` and DOM nodes rather than interpolating database content into `innerHTML`; this reduces common DOM injection risk.
- Some network responses and database error details are logged or surfaced in UI messages. Review logs and user-facing error handling before expanding administrative functionality.
- Auth redirect handling in `auth-page.js` uses a relative-path allowlist and falls back to Creator Studio when the supplied `next` value does not match. It does not intentionally accept an absolute external URL.

## Risk register

| Area | Static result | Remaining assurance |
|---|---|---|
| Browser key exposure | No service-role/secret key marker found in reviewed browser JS | Inspect deployed artifact and provider secrets separately |
| Session handling | PKCE and SDK session management enabled | Verify Auth settings and redirect allow-list |
| Creator membership | Current-user filter present | Confirm RLS and grants in database |
| Media ownership | Current-user owner filter present | Confirm Storage policies and table RLS |
| Listener private data | Current-user filters present | Verify two-user RLS tests against staging |
| Admin workbench | UI admin check present; operations endpoint checks server-side | Verify editorial review UPDATE policy and audit controls |
| Notification worker | Secret read server-side; source not deployed by this phase | Review secret rotation, worker invocation controls, and deployment approval |
| Production side effects | Product writes exist by design | Inspect triggers/functions and test with staging identities |

## Required follow-up before enabling remote sync or expanding admin features

1. Obtain an approved isolated staging project; do not substitute production.
2. Run the Phase 3.73 read-only inspection pack against staging.
3. Verify table RLS and grants for every private user/show table used by Creator Studio and Listener Studio.
4. Run adversarial two-user tests for read, insert, update, delete, and ownership reassignment.
5. Inspect Storage bucket policies and signed URL issuance for creator media.
6. Review editorial review UPDATE policies, admin audit triggers, and notification worker invocation/secret rotation.
7. Inspect GitHub Pages artifacts and GitHub environment secrets separately from this source scan.
8. Keep remote episode drafts, cross-device collections, worker deployment, and production activation disabled until their own gates pass.

## Explicit non-actions

No production SQL was run. No RLS, grants, triggers, functions, Auth settings, or Storage policies were changed. No Edge Function or worker was deployed. No secrets were read or changed. No production notification or email was sent. The protected countdown `index.html` was not modified.

## Phase conclusion

**Static browser-source audit: COMPLETE. Database authorization verification: OPEN. Production security certification: NOT CLAIMED.**
