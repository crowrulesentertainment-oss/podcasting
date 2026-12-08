# Phase 3.153 — Playlist Sync Contract Parity & Adversarial Testing

This milestone extends the disposable Phase 3.150 transaction engine with adversarial request tests. The fixture runs only in a fresh PostgreSQL 17 CI database and rolls back its transaction.

Coverage:
- Reject null and unknown operation names (the null action previously could pass a SQL three-valued IF condition).
- Reject zero revisions, malformed episode UUIDs, extra update keys, and duplicate reorder membership.
- Assert invalid requests neither mutate playlist revisions nor consume idempotency ledger entries.
- Assert reuse of an operation ID with a different action/payload is rejected without a second mutation.
- Retain SECURITY INVOKER, synthetic auth.uid(), RLS, and anon execute denial.

The disposable engine's action validator now explicitly rejects NULL, and create payloads have an 8 KiB bound. These tests do not establish parity with the production Supabase schema/RPC, which remains untouched and unapproved.
