# Phase 3.98 — Catalog-backed collection sync transaction contract

**Status: synthetic disposable PostgreSQL acceptance fixture; not a production migration.**

This phase extends Phase 3.97 from relational constraints into a server-side transaction contract for catalog-backed saved-show collections.

Coverage planned in this fixture:
- Authenticated owner-scoped collection operations.
- Published-show validation before membership insert.
- Foreign-key-backed show membership.
- Ordered insert, remove, and reorder.
- Revision increments and stale-revision conflict responses.
- Idempotency ledger keyed by user and operation ID.
- Rename and soft-delete semantics.
- All changes run in one transaction and roll back after the acceptance checks.

The schema and RPC are isolated under `phase398` and are test-only. They do not claim to mirror the live Supabase schema or authorize a production migration. No hosted database or credentials are used.
