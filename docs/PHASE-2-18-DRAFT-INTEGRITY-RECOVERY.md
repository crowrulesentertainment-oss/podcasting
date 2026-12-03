# Phase 2.18 — Episode Draft Integrity, Stale-State Detection & Recovery

**Status:** Implemented on the development branch; CI verification pending.
**Production:** No changes.

## Stale revision detection

The private draft read RPC now returns:
- `base_episode_updated_at`: the episode revision against which the draft was written.
- `current_episode_updated_at`: the current episode revision.
- `is_stale`: whether those revisions differ.

This makes stale state explicit instead of requiring the browser to infer it from incomplete data.

## Creator Studio safeguards

When a remote draft is stale:
- The server copy is not silently loaded over the current episode content.
- The editor displays a clear stale-revision warning.
- Remote saving is blocked to prevent an old draft from overwriting work based on a newer episode revision.
- Browser recovery remains available and continues to be saved locally.
- The server draft is preserved until the user intentionally resolves or discards it.

The existing save RPC also independently rejects stale episode timestamps with SQLSTATE `40001`; browser checks are an additional safety layer, not the security boundary.

## Database regression coverage

The disposable PostgreSQL regression suite now verifies:
1. Updating the underlying episode causes the read RPC to return `is_stale = true`.
2. Both base and current timestamps are exposed.
3. A save against the old episode timestamp fails with SQLSTATE `40001`.
4. Deleting an episode cascades to its private draft row.

These checks execute inside the existing isolated transaction-based test suite.

## Safety and limitations

The draft table's foreign key uses `ON DELETE CASCADE`, so episode deletion removes associated drafts by design. The new UI does not automatically rebase a stale draft; it preserves both copies and blocks unsafe saving. A deliberate compare/rebase workflow is a future step.

The migration remains under `supabase/drafts/`, outside active migrations. No production Supabase data, policies, Auth, or Storage were changed. Remote drafts remain disabled.
