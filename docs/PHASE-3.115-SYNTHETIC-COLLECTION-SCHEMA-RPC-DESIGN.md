# Phase 3.115 — Synthetic Listener Collection Schema and RPC Design

**Branch:** `main`  
**Status:** Candidate design and disposable PostgreSQL fixture only  
**Production decision:** **NO-GO — do not apply**

## Candidate model

This phase translates the verified production catalog relationship into an isolated design candidate. It uses the verified `public.podcasts.id uuid` key, while all fixture objects live inside the disposable `phase3115` schema.

- `collections`: owner UUID, name, monotonically increasing revision, soft-delete timestamp.
- `collection_shows`: collection UUID + show UUID primary key, ordered positions, deferred unique position constraint; show FK points to the show catalog key, not episode IDs.
- `operations`: owner + operation UUID idempotency key, canonical JSONB request, and exact stored response.
- Catalog membership is published-only; a draft show cannot be added.
- Collection membership is owner-scoped with RLS; a separate operation ledger is not directly available to anonymous users.

## RPC contract

`phase3115.apply_operation(collection_id, operation_id, expected_revision, action, payload)` is a `SECURITY INVOKER` transactional function. It authenticates with `auth.uid()`, locks the idempotency key, compares the canonical request, locks the collection row, checks owner and revision, applies the requested mutation, increments revision, and stores the response in the same transaction.

Supported actions: `item.add`, `item.remove`, `item.reorder`, `collection.rename`, and `collection.delete`.

- Exact retry with the same owner, operation ID, and request returns the stored response.
- Reusing an operation ID with a different payload is rejected.
- A stale revision returns a conflict snapshot without applying a mutation.
- Reorder requires every existing show exactly once.
- Delete is a soft delete; existing membership remains available for explicit recovery/audit policy.
- Function execution is granted only to `authenticated`; PUBLIC and anon execute are revoked.

## Disposable verification

The SQL fixture uses fixed synthetic UUIDs, a synthetic `auth.uid()`, a transaction, and final `ROLLBACK`. CI must execute it only against disposable PostgreSQL. It covers successful add, exact idempotent retry, stale revision conflict, published-only membership, cross-account RLS isolation, and cross-owner write rejection.

## Important limitations and review items

This is not a deployable production migration. It deliberately does not create extensions, alter existing tables, modify existing grants, or touch the hosted project. Before a real migration is considered:

1. Verify the Data API exposed-schema setting and RPC schema exposure path.
2. Confirm exact PostgreSQL/Supabase role behavior and function ownership/search path on a clean Supabase-compatible disposable instance.
3. Decide whether collection deletion should retain memberships and how tombstones/operation rows are retained and pruned.
4. Define rate limits, payload size limits, operation-ledger retention, and audit strategy.
5. Verify concurrent idempotency and collection-revision locking with multi-session tests.
6. Review RLS policies and grants against the production schema without changing existing objects.
7. Build a rollback plan and obtain explicit approval before any production migration.

**No production SQL, RLS, grants, migrations, Data API settings, frontend integration, or activation were changed.**
