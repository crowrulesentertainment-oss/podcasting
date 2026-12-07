# Phase 3.60 — Disposable PostgreSQL Implementation and Rollback Rehearsal

**Scope:** CI-only PostgreSQL 17 schema; no hosted staging or production access.

## What is exercised

The SQL fixture builds a disposable `phase360` schema mirroring the proposed private collection data model:
- owner-scoped collections with revisions and tombstones;
- ordered show membership with unique collection positions;
- per-owner operation ledger with stable operation IDs and request hashes;
- RLS on all three tables, child ownership through the parent, and minimum role grants;
- a `SECURITY INVOKER` transaction function with a fixed search path, verified `auth.uid()` principal, advisory idempotency lock, replay handling, revision conflicts, atomic writes, and tombstones.

The fixture is intentionally named `phase360` rather than `private` so it can run in the shared disposable CI database without colliding with existing schemas. It is a behavioral rehearsal, not a production migration.

## Assertions

- Catalog checks verify indexes, RLS, anon denial, and authenticated-only function execution.
- Two synthetic authenticated principals prove collection and child-row isolation.
- Operations cover add, exact replay, stale revision conflict, full reorder, rename, item removal with contiguous-position compaction, delete/tombstone, changed-payload idempotency rejection, and injected transaction rollback.
- The shell harness confirms the schema no longer exists after the SQL transaction rolls back, rehearsing DDL rollback as well as data rollback.

The `auth.uid()` shim uses a test session setting. It models the database identity boundary but does not perform JWT cryptographic verification; real Supabase Auth verification remains a separate staging gate.

## Safety and limitations

- No migration is added under `supabase/migrations`; the SQL is under `supabase/tests` and only runs against the PostgreSQL 17 CI service.
- No Supabase project, hosted branch, Data API setting, Auth setting, Edge Function, secret, or production table is changed.
- The synthetic show key is text; the real catalog FK remains unselected until a fresh catalog audit identifies the canonical show primary key.
- Concurrency stress across separate sessions remains covered by Phase 3.57's dedicated race harness; this phase focuses on DDL, RLS, function behavior, and rollback.
- The function's exception paths are deliberately generic in this fixture. The Edge Function must map SQLSTATEs to safe contract envelopes without leaking database diagnostics.

**Release status: NO-GO.** A separately authorized staging environment and two real Auth users are still required before production implementation can be considered.
