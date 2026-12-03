# Phase 2.4 — Safe Server-Side Draft Persistence

**Status:** SQL and API contract drafted; not applied to Supabase.
**Branch:** `podcasting-2027`
**Production database changes:** none.

## Why this phase is separate

The current episode editor stores browser-local drafts. A read-only audit of the live schema confirmed that authenticated users have broad table/column update privileges on `podcast_episodes`, and the creator update policy authorizes anyone accepted by `private.can_manage_podcast(podcast_id)`. That helper treats the podcast creator and `podcast_creators.can_manage = true` collaborators as managers; it does not constrain updateable columns.

Episode UPDATE triggers also run audit capture, badge evaluation, profile-stat refresh, and (for lifecycle/status changes) notification/points workflows. Direct client updates are therefore not a suitably narrow draft-save interface.

## Proposed architecture

The SQL draft introduces `private.cr_episode_drafts`, keyed by episode and authenticated user. Draft content is stored separately from the production episode row, so saving editorial work does not execute episode lifecycle triggers.

Three authenticated RPCs form the client contract:

- `cr_save_episode_draft(episode_id, payload, base_episode_updated_at, expected_version)`
- `cr_get_episode_draft(episode_id)`
- `cr_delete_episode_draft(episode_id)`

The RPCs verify authentication, confirm the episode exists, and call the existing `private.can_manage_podcast()` authorization helper. Each user's draft is private to that user even when multiple managers can edit the same show.

## Server-enforced draft field allowlist

The payload must contain exactly these six fields:

| Field | Type | Validation |
|---|---|---|
| `title` | string | Required, 1–160 characters |
| `description` | string | Required string |
| `show_notes` | string | Required string |
| `transcript` | string | Required string |
| `tags` | string array | Up to 50 tags, 60 characters each |
| `chapters` | JSON array | Up to 200 entries |

The function rejects unknown or missing fields, non-matching types, and payloads larger than 128 KB. Chapter objects remain flexible JSON for compatibility with the existing chapter representation; a later chapter-schema phase should formalize timestamps and labels.

The private draft table has RLS enabled with no client policies and no direct grants to `anon`, `authenticated`, or `public`; the narrow RPCs are the only intended access path. The RPCs revoke the default `PUBLIC` execute privilege and explicitly grant execution only to `authenticated`. Verify the function owner and its private-schema/table privileges in the isolated environment.

The draft API does not accept `status`, `production_stage`, `is_published`, `published_at`, `scheduled_at`, `release_date`, `access_level`, `audio_url`, `video_url`, `media_asset_id`, monetization fields, counters, or `podcast_id`.

## Concurrency

Each user's draft has a monotonically increasing `version`. A first save must use expected version `0`; it inserts only if no draft row exists. Later saves update only the exact expected version. A nonzero stale version can never create a replacement row. The episode row is locked for the duration of the save so an episode UPDATE cannot slip between the timestamp check and draft write. A save must also include the server episode's `updated_at` timestamp that the editor originally loaded. If either value has changed, the save fails with SQLSTATE `40001` instead of silently overwriting newer work.

The client should reload the episode and draft, show a conflict message, and require a deliberate user decision before retrying.

## Deployment and security gates

Files under `supabase/drafts/` are design artifacts only. Do not move them into `supabase/migrations/` or apply them until:

1. The migration has been reviewed in a disposable Supabase project.
2. The exact chapter JSON contract is agreed.
3. The function owner and private-schema privileges are verified.
4. Creator, manager, non-member, anonymous, and admin-only JWT tests pass.
5. Concurrent-save and stale-episode tests pass.
6. The new table and RPCs are confirmed absent from public table grants.
7. Browser integration is feature-flagged until the RPCs are deployed and tested.

No existing table grants, RLS policies, triggers, functions, Storage policies, Auth settings, or production data were changed in this phase.

### Hardening review (Phase 2.7)

The SQL draft now locks the episode row while validating its base timestamp and writing the draft. Initial version-0 insertion uses `ON CONFLICT DO NOTHING`; subsequent saves use a conditional UPDATE. This closes the prior edge case where a stale nonzero version could create a new draft if the row had been deleted. The private draft table enables RLS with no client policies, and the verification script checks the RPC execute ACLs and function owner. Creator Studio now preserves the browser-local recovery copy if remote discard fails.

## Files

- `supabase/drafts/20261203_episode_drafts.sql`
- `supabase/drafts/20261203_episode_drafts.rollback.sql`
- `supabase/drafts/20261203_episode_drafts.verify.sql`

## Next milestone — Phase 2.5

After explicit approval to apply the reviewed database migration, integrate the three RPCs into Creator Studio behind a disabled-by-default feature flag, then test authenticated role access, conflict handling, save/reload/discard, and browser-local fallback. Keep publishing and scheduling in separate workflows.
