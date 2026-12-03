# Phase 2.20 — Draft Version History, Restore Points & Editorial Audit Trail

**Status:** Implemented on the development branch; CI verification pending.
**Production:** No changes. SQL remains in the inactive draft migration folder.

## Private version snapshots

Added `private.cr_episode_draft_versions`, linked to each user's private episode draft. Snapshots are created for:
- Every successful save
- Explicit stale-draft rebase
- Restore operations

The history records the version, approved editorial payload, episode base revision, event type, and timestamp. The table has RLS enabled, no client policies, and no direct client grants. It is accessed only through authenticated, ownership-checked RPCs.

The migration seeds one baseline snapshot for drafts that already exist when the migration is eventually applied. Earlier revisions from before version history existed cannot be reconstructed.

## Retention and deletion

Each user/episode pair retains the latest 25 versions. Older snapshots are pruned after a new save, rebase, or restore. Deleting a draft or episode cascades to its history, matching the existing explicit discard and episode-deletion behavior.

## Creator Studio

The remote-draft editor now displays a private version history with:
- Version number and event type
- Save timestamp
- Saved episode title
- A restore action for earlier versions

Restoring uses a guarded RPC that checks the current episode timestamp and exact current draft version. It writes the selected historical payload as a **new** version rather than moving the version counter backwards. The browser-local recovery copy is not overwritten by restore.

## RPCs

- `cr_list_episode_draft_versions(uuid)` returns up to 25 snapshots for the authenticated user's own draft.
- `cr_restore_episode_draft_version(uuid,bigint,bigint,timestamptz)` restores a selected snapshot only when the current episode and draft versions still match.

Both functions are SECURITY DEFINER with a pinned `pg_catalog` search path, owned by postgres, and executable only by authenticated users. The PostgreSQL ACL suite checks all six draft RPCs.

## Verification

Disposable PostgreSQL regression coverage includes snapshot creation, rebase events, restore-as-new-version, stale-version rejection, per-user isolation, and cascade cleanup. Playwright coverage verifies history display, restore, and preservation of the browser recovery copy.

## Safety boundaries

- Restoring a draft does not publish or modify the episode.
- No production Supabase migration was applied.
- No active migration file was added.
- Remote drafts remain feature-flagged off.
- Retention is capped at 25 versions per user per episode.
