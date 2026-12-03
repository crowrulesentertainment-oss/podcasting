# Phase 2.19 — Guided Draft Comparison & Safe Rebase

**Status:** Implemented on the development branch; CI verification pending.
**Production:** No changes. The migration remains an inactive draft.

## Creator comparison

When a remote draft's base episode revision is stale, Creator Studio now presents expandable comparisons for each approved editorial field:
- Current episode content
- Preserved private server draft
- Preserved browser recovery copy, when available

Values are rendered as text, not HTML. The editor does not silently load the stale server draft.

## Explicit server-draft rebase

A creator can deliberately choose **Rebase server draft** after reviewing the comparison. This invokes the new `cr_rebase_episode_draft` RPC, which:
1. Requires an authenticated user and an episode they can manage.
2. Locks the current episode row while checking its revision.
3. Requires the exact expected draft version and exact previous base timestamp.
4. Refuses a request if the draft is no longer stale.
5. Advances the draft version and changes only its base episode timestamp.
6. Returns the new version and current base timestamp.

The draft payload itself is not changed by the rebase RPC. The editor then loads the server draft for review; a subsequent explicit Save persists any edits using the new version. Browser recovery remains in local storage until a later save replaces that recovery copy.

Concurrent changes cause SQLSTATE `40001`; the UI preserves the recovery copies and asks the creator to reload and compare again.

## Security and regression coverage

The new RPC is SECURITY DEFINER with `search_path = pg_catalog`, owned by postgres, executable only by authenticated users, and checked by the disposable PostgreSQL ACL suite. Direct access to the private draft table remains denied.

The PostgreSQL regression harness covers stale detection, explicit rebase, the version increment, and a successful subsequent save. Browser coverage compares all three sources, confirms browser recovery remains present before the rebase, and verifies the exact version/base values sent to the RPC.

## Safety boundaries

- No publishing or episode row content is changed by rebase.
- No production Supabase migration is applied.
- No active migration file is added; SQL remains in `supabase/drafts/`.
- Remote drafts remain feature-flagged off.
